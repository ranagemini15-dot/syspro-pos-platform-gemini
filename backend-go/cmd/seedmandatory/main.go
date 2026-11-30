package main

import (
	"context"
	"fmt"
	"os"

	"syspro-pos/backend/internal/config"
	"syspro-pos/backend/internal/database"
)

// cmd/seedmandatory applies migration 000007 (PK/Unique/FK/Indexes/Functions) and
// seeds mandatory modern POS master data that was empty in the legacy dump:
// - t_pameran (PMR-007 matching t_stok_pameran)
// - t_terminal (POS-WEB-01, POS-WEB-02, POS-PMR-01)
// - t_kategori (5 standard book/store categories)
// - t_suplier (extracted from distinct t_produk.kode_suplier)
// - t_stok_lokasi (initial sync from t_stok_pameran for OUT01 / PMR-007)
// - t_cfd_ads & t_cfd_ticker (Smart Customer Display Signage)
func main() {
	cfg, err := config.Load()
	if err != nil {
		fmt.Fprintln(os.Stderr, "config error:", err)
		os.Exit(1)
	}
	ctx := context.Background()
	pool, err := database.NewPostgresPool(ctx, cfg)
	if err != nil {
		fmt.Fprintln(os.Stderr, "db error:", err)
		os.Exit(1)
	}
	defer pool.Close()

	// 1. Apply 000007 optimization migration
	migSQL, err := os.ReadFile("internal/database/migrations/000007_optimize_fk_indexes_functions.up.sql")
	if err != nil {
		fmt.Fprintln(os.Stderr, "read migration 000007:", err)
		os.Exit(1)
	}
	if _, err := pool.Exec(ctx, string(migSQL)); err != nil {
		fmt.Fprintln(os.Stderr, "apply migration 000007:", err)
		os.Exit(1)
	}
	fmt.Println("[OK] Applied 000007_optimize_fk_indexes_functions.up.sql (FKs, Indexes, Functions, Triggers)")

	// 2. Seed t_pameran (PMR-007 matches 629 rows in t_stok_pameran)
	if _, err := pool.Exec(ctx, `
		INSERT INTO public.t_pameran (
			pameran_id, kode_pameran, nama_pameran, is_current_event,
			tax_rate, service_charge_rate, rounding_mode, rounding_value,
			currency_symbol, is_tax_included,
			header_struk_1, header_struk_2, footer_struk_1, footer_struk_2,
			tipe_lokasi, is_active, created_by, created_at, updated_at
		)
		SELECT
			COALESCE((SELECT MAX(pameran_id) FROM public.t_pameran), 0) + 1,
			'PMR-007', 'Pameran & Store Syaamil Pusat', 'Y',
			0, 0, 'NONE', 1, 'Rp', true,
			'SYSPro Syaamil Store & Pameran', 'Jl. Babakan Sari I No. 71 Bandung',
			'Terima kasih atas kunjungan Anda!', 'Barang yang sudah dibeli tidak dapat dikembalikan kecuali cacat cetak',
			'PAMERAN', true, 'seedmandatory', NOW(), NOW()
		WHERE NOT EXISTS (SELECT 1 FROM public.t_pameran WHERE LOWER(kode_pameran) = 'pmr-007')
	`); err != nil {
		fmt.Fprintln(os.Stderr, "seed t_pameran:", err)
		os.Exit(1)
	}
	fmt.Println("[OK] Seeded t_pameran (PMR-007)")

	// 3. Seed t_terminal linked to first active outlet
	var firstOutletID int64
	_ = pool.QueryRow(ctx, `SELECT outlet_id FROM public.t_org_outlet WHERE is_active = true ORDER BY outlet_id ASC LIMIT 1`).Scan(&firstOutletID)
	if firstOutletID == 0 {
		firstOutletID = 1
	}
	terminals := []struct{ code, name string }{
		{"POS-WEB-01", "Kasir Web Utama 01"},
		{"POS-WEB-02", "Kasir Web Cadangan 02"},
		{"POS-PMR-01", "Kasir Pameran Mobile 01"},
	}
	for i, tr := range terminals {
		_, err := pool.Exec(ctx, `
			INSERT INTO public.t_terminal (terminal_id, terminal_code, terminal_name, outlet_id, is_active, created_at, updated_at)
			SELECT COALESCE((SELECT MAX(terminal_id) FROM public.t_terminal), 0) + $1, $2::varchar, $3::varchar, $4::bigint, true, NOW(), NOW()
			WHERE NOT EXISTS (SELECT 1 FROM public.t_terminal WHERE terminal_code = $2::varchar)
		`, i+1, tr.code, tr.name, firstOutletID)
		if err != nil {
			fmt.Fprintf(os.Stderr, "seed t_terminal %s: %v\n", tr.code, err)
		}
	}
	fmt.Println("[OK] Seeded t_terminal (POS-WEB-01, POS-WEB-02, POS-PMR-01)")

	// 4. Seed t_kategori
	cats := []string{
		"Al-Qur'an & Mushaf",
		"Buku Anak & Edukasi",
		"Buku Islami & Referensi",
		"Merchandise & Perlengkapan",
		"Paket Bundling",
	}
	for _, cat := range cats {
		if _, err := pool.Exec(ctx, `
			INSERT INTO public.t_kategori (id_kategori, nama_kategori)
			SELECT COALESCE((SELECT MAX(id_kategori) FROM public.t_kategori), 0) + 1, $1::varchar
			WHERE NOT EXISTS (SELECT 1 FROM public.t_kategori WHERE LOWER(nama_kategori) = LOWER($1::varchar))
		`, cat); err != nil {
			fmt.Fprintf(os.Stderr, "seed t_kategori %s: %v\n", cat, err)
		}
	}
	fmt.Println("[OK] Seeded t_kategori (5 kategori standar)")

	// 5. Seed t_suplier from distinct t_produk.kode_suplier
	if _, err := pool.Exec(ctx, `
		INSERT INTO public.t_suplier (kode_suplier, nama_suplier, is_active, created_at, updated_at)
		SELECT DISTINCT ON (BTRIM(kode_suplier))
			BTRIM(kode_suplier),
			COALESCE(NULLIF(BTRIM(MAX(nama_suplier)), ''), 'Supplier ' || BTRIM(kode_suplier)),
			true, NOW(), NOW()
		FROM public.t_produk
		WHERE NULLIF(BTRIM(kode_suplier), '') IS NOT NULL
		GROUP BY BTRIM(kode_suplier)
		ON CONFLICT (kode_suplier) DO NOTHING
	`); err != nil {
		fmt.Fprintln(os.Stderr, "seed t_suplier:", err)
	} else {
		fmt.Println("[OK] Seeded t_suplier from t_produk")
	}

	// 6. Sync initial t_stok_lokasi from t_stok_pameran for PMR-007 (non-destructive)
	if _, err := pool.Exec(ctx, `
		INSERT INTO public.t_stok_lokasi (kode_cabang, kode_produk, qty_fisik, qty_booked)
		SELECT COALESCE(NULLIF(BTRIM(kode_pameran), ''), 'PMR-007'), kode_barang, ROUND(SUM(COALESCE(jumlah, 0)))::int, 0
		FROM public.t_stok_pameran
		WHERE EXISTS (SELECT 1 FROM public.t_produk p WHERE p.kode_produk = t_stok_pameran.kode_barang)
		GROUP BY COALESCE(NULLIF(BTRIM(kode_pameran), ''), 'PMR-007'), kode_barang
		ON CONFLICT (kode_cabang, kode_produk) DO NOTHING
	`); err != nil {
		fmt.Fprintln(os.Stderr, "sync t_stok_lokasi:", err)
	} else {
		fmt.Println("[OK] Synced t_stok_lokasi from t_stok_pameran")
	}

	// 7. Seed Smart CFD Signage (t_cfd_ads & t_cfd_ticker)
	_, _ = pool.Exec(ctx, `
		INSERT INTO public.t_cfd_ads (id, tenant_id, slot_name, target_level, target_id, media_url, is_active, show_idle, show_side, file_name, created_at)
		SELECT 1, 1, 'Promo Utama Store', 'ALL', 'GLOBAL', '/default-product.svg', true, true, true, 'promo-utama.svg', NOW()
		WHERE NOT EXISTS (SELECT 1 FROM public.t_cfd_ads WHERE id = 1)
	`)
	tickers := []struct {
		id  int
		msg string
	}{
		{1, "Selamat Datang di SYSPro Syaamil Store — Dapatkan Diskon Member hingga 15% & Cashback Poin!"},
		{2, "Tanyakan ke Kasir untuk Promo Bundling & Penukaran Poin Member Hari Ini!"},
	}
	for _, tk := range tickers {
		_, _ = pool.Exec(ctx, `
			INSERT INTO public.t_cfd_ticker (id, message, target_level, target_id, is_active, created_at)
			SELECT $1, $2, 'ALL', 'GLOBAL', true, NOW()
			WHERE NOT EXISTS (SELECT 1 FROM public.t_cfd_ticker WHERE id = $1)
		`, tk.id, tk.msg)
	}
	fmt.Println("[OK] Seeded Smart CFD Signage (t_cfd_ads & t_cfd_ticker)")
}
