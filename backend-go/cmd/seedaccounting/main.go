package main

import (
	"bufio"
	"context"
	"flag"
	"fmt"
	"math"
	"net/url"
	"os"
	"sort"
	"strings"
	"time"

	"github.com/jackc/pgx/v5/pgxpool"

	"syspro-pos/backend/internal/domain"
	"syspro-pos/backend/internal/repository/postgres"
	"syspro-pos/backend/internal/service"
)

type entityInfo struct {
	EntityID   int64
	TenantID   int64
	EntityCode string
	EntityName string
}

func loadDotEnv(path string) map[string]string {
	m := map[string]string{}
	f, err := os.Open(path)
	if err != nil {
		return m
	}
	defer f.Close()
	sc := bufio.NewScanner(f)
	for sc.Scan() {
		line := strings.TrimSpace(strings.TrimPrefix(sc.Text(), "\uFEFF"))
		if line == "" || strings.HasPrefix(line, "#") {
			continue
		}
		k, v, ok := strings.Cut(line, "=")
		if !ok {
			continue
		}
		m[strings.TrimSpace(k)] = strings.Trim(strings.TrimSpace(v), `"'`)
	}
	return m
}

func envOr(m map[string]string, key, def string) string {
	if v := strings.TrimSpace(os.Getenv(key)); v != "" {
		return v
	}
	if v := strings.TrimSpace(m[key]); v != "" {
		return v
	}
	return def
}

func hasTable(ctx context.Context, pool *pgxpool.Pool, tbl string) bool {
	var reg *string
	_ = pool.QueryRow(ctx, `SELECT to_regclass('public.' || $1)::text`, tbl).Scan(&reg)
	return reg != nil && *reg != ""
}

func hasColumn(ctx context.Context, pool *pgxpool.Pool, tbl, col string) bool {
	var ok bool
	_ = pool.QueryRow(ctx, `
SELECT EXISTS(
SELECT 1 FROM information_schema.columns
WHERE table_schema = 'public' AND table_name = $1 AND column_name = $2
)
`, tbl, col).Scan(&ok)
	return ok
}

func queryCount(ctx context.Context, pool *pgxpool.Pool, sqlStr string, args ...any) int64 {
	var c int64
	_ = pool.QueryRow(ctx, sqlStr, args...).Scan(&c)
	return c
}

func collectHistoricalYears(ctx context.Context, pool *pgxpool.Pool) ([]int, string) {
	yearSet := map[int]bool{time.Now().Year(): true}
	var earliestDate string

	checks := []struct {
		tbl string
		col string
	}{
		{"t_penjualan_master", "tanggal"},
		{"t_goods_issue_master", "tanggal"},
		{"t_store_eod_closings", "business_date"},
		{"t_scm_goods_receipt", "grn_date"},
		{"t_scm_supplier_settlement", "period_end"},
		{"t_event_payment_confirmation", "transfer_date"},
		{"t_pic_commission_settlement", "period_end"},
	}

	for _, chk := range checks {
		if !hasTable(ctx, pool, chk.tbl) || !hasColumn(ctx, pool, chk.tbl, chk.col) {
			continue
		}
		var minD, maxD *string
		q := fmt.Sprintf(`
SELECT TO_CHAR(MIN(%s)::date, 'YYYY-MM-DD'), TO_CHAR(MAX(%s)::date, 'YYYY-MM-DD')
FROM public.%s
WHERE %s IS NOT NULL
`, chk.col, chk.col, chk.tbl, chk.col)
		if err := pool.QueryRow(ctx, q).Scan(&minD, &maxD); err == nil && minD != nil && *minD != "" {
			if earliestDate == "" || *minD < earliestDate {
				earliestDate = *minD
			}
			tMin, e1 := time.Parse("2006-01-02", *minD)
			tMax, e2 := time.Parse("2006-01-02", *maxD)
			if e1 == nil && e2 == nil {
				for y := tMin.Year(); y <= tMax.Year(); y++ {
					if y >= 2020 && y <= 2090 {
						yearSet[y] = true
					}
				}
			}
		}
	}

	years := make([]int, 0, len(yearSet))
	for y := range yearSet {
		years = append(years, y)
	}
	sort.Ints(years)
	if earliestDate == "" {
		earliestDate = time.Now().Format("2006-01-02")
	}
	return years, earliestDate
}

func main() {
	apply := flag.Bool("apply", false, "Terapkan backfill data historis ke database (default: dry-run/audit saja)")
	autopost := flag.Bool("autopost", false, "Jalankan batch AutoPostPendingBatch setelah backfill selesai")
	seedOpening := flag.Bool("seed-opening", false, "Buat jurnal Saldo Awal (Persediaan & Kas vs Modal Awal) secara idempoten")
	openingCash := flag.Float64("opening-cash", 0, "Nominal Kas Laci awal (1101.01) saat -seed-opening aktif")
	openingBank := flag.Float64("opening-bank", 0, "Nominal Bank Operasional awal (1102.01) saat -seed-opening aktif")
	openingInv := flag.Float64("opening-inventory", -1, "Nominal Persediaan awal (1301.01); -1 = estimasi otomatis dari t_stok_lokasi * HPP")
	allowProd := flag.Bool("allow-prod", false, "Override pengaman produksi (hanya jika benar-benar disengaja)")
	flag.Parse()

	m := loadDotEnv(".env")
	appEnv := envOr(m, "APP_ENV", "development")
	dbName := envOr(m, "DB_NAME", "db_syaamil_store_20240307_dev")
	if !*allowProd && (strings.EqualFold(appEnv, "production") || strings.EqualFold(appEnv, "prod") || strings.EqualFold(dbName, "db_syaamil_store_20240307_comp")) {
		fmt.Fprintf(os.Stderr, "[BLOCKED] Terdeteksi target produksi (%s / %s). Gunakan -allow-prod hanya jika sengaja.\n", appEnv, dbName)
		os.Exit(1)
	}

	dsn := envOr(m, "DB_URL", envOr(m, "DATABASE_URL", ""))
	if dsn == "" {
		u := &url.URL{
			Scheme: "postgres",
			User:   url.UserPassword(envOr(m, "DB_USER", "postgres"), envOr(m, "DB_PASSWORD", "")),
			Host:   fmt.Sprintf("%s:%s", envOr(m, "DB_HOST", "localhost"), envOr(m, "DB_PORT", "5432")),
			Path:   "/" + dbName,
		}
		q := u.Query()
		q.Set("sslmode", envOr(m, "DB_SSLMODE", "disable"))
		u.RawQuery = q.Encode()
		dsn = u.String()
	}

	ctx, cancel := context.WithTimeout(context.Background(), 3*time.Minute)
	defer cancel()

	pool, err := pgxpool.New(ctx, dsn)
	if err != nil {
		fmt.Fprintf(os.Stderr, "[FATAL] Koneksi DB gagal: %v\n", err)
		os.Exit(1)
	}
	defer pool.Close()

	modeLabel := "DRY-RUN (AUDIT READ-ONLY)"
	if *apply {
		modeLabel = "APPLY (BACKFILL AKTIF)"
	}
	fmt.Printf("============================================================\n")
	fmt.Printf("SYSPro POS — Accounting Historical Data Seed & Backfill\n")
	fmt.Printf("Mode : %s\n", modeLabel)
	fmt.Printf("DB   : %s:%d/%s\n", pool.Config().ConnConfig.Host, pool.Config().ConnConfig.Port, pool.Config().ConnConfig.Database)
	fmt.Printf("============================================================\n")

	// 0. Muat daftar entitas aktif yang sudah punya COA
	eRows, err := pool.Query(ctx, `
SELECT e.entity_id, COALESCE(e.tenant_id, 1), COALESCE(e.entity_code, ''), COALESCE(e.entity_name, '')
FROM public.t_org_entity e
WHERE EXISTS (SELECT 1 FROM public.t_acc_coa c WHERE c.entity_id = e.entity_id AND c.is_active = TRUE)
ORDER BY e.entity_id ASC
`)
	if err != nil {
		fmt.Fprintf(os.Stderr, "[FATAL] Gagal baca t_org_entity: %v\n", err)
		os.Exit(1)
	}
	var entities []entityInfo
	for eRows.Next() {
		var e entityInfo
		if eRows.Scan(&e.EntityID, &e.TenantID, &e.EntityCode, &e.EntityName) == nil {
			entities = append(entities, e)
		}
	}
	eRows.Close()
	if len(entities) == 0 {
		fmt.Fprintln(os.Stderr, "[FATAL] Belum ada entitas yang memiliki COA aktif di t_acc_coa. Jalankan migrasi 000087 terlebih dahulu.")
		os.Exit(1)
	}
	primaryEnt := entities[0]
	fmt.Printf("\n[INFO] Entitas akuntansi aktif: %d entitas (utama: #%d %s - %s)\n",
		len(entities), primaryEnt.EntityID, primaryEnt.EntityCode, primaryEnt.EntityName)

	// 1. Audit kelengkapan data historis saat ini
	years, earliestDate := collectHistoricalYears(ctx, pool)
	fmt.Printf("[INFO] Rentang tahun transaksi historis: %v (tanggal paling awal: %s)\n", years, earliestDate)

	outletsNoCashAcc := queryCount(ctx, pool, `
SELECT COUNT(*) FROM public.t_org_outlet o
INNER JOIN public.t_org_branch b ON b.branch_id = o.branch_id
WHERE o.cash_account_id IS NULL
  AND EXISTS (SELECT 1 FROM public.t_acc_coa c WHERE c.entity_id = b.entity_id AND c.account_code = '1101.01' AND c.is_active = TRUE)
`)

	hasBundleParent := hasColumn(ctx, pool, "t_penjualan_detail", "is_bundle_parent")
	hppFilter := `COALESCE(d.hpp_snapshot, 0) <= 0 AND COALESCE(p.hpp, 0) > 0`
	if hasBundleParent {
		hppFilter += ` AND COALESCE(d.is_bundle_parent, FALSE) = FALSE`
	}
	missingHPP := int64(0)
	if hasColumn(ctx, pool, "t_penjualan_detail", "hpp_snapshot") {
		missingHPP = queryCount(ctx, pool, `
SELECT COUNT(*)
FROM public.t_penjualan_detail d
INNER JOIN public.t_produk p ON p.kode_produk = d.kode_produk
WHERE `+hppFilter)
	}

	salesMissingEntity := int64(0)
	if hasColumn(ctx, pool, "t_penjualan_master", "entity_id") {
		salesMissingEntity = queryCount(ctx, pool, `SELECT COUNT(*) FROM public.t_penjualan_master WHERE entity_id IS NULL`)
	}
	salesVoidPending := queryCount(ctx, pool, `
SELECT COUNT(*) FROM public.t_penjualan_master
WHERE UPPER(COALESCE(status, '')) = 'C' AND COALESCE(gl_posting_status, 'PENDING') = 'PENDING'
`)
	grnMissingEntity := int64(0)
	if hasTable(ctx, pool, "t_scm_goods_receipt") && hasColumn(ctx, pool, "t_scm_goods_receipt", "entity_id") {
		grnMissingEntity = queryCount(ctx, pool, `SELECT COUNT(*) FROM public.t_scm_goods_receipt WHERE entity_id IS NULL`)
	}

	pendingSales := queryCount(ctx, pool, `SELECT COUNT(*) FROM public.t_penjualan_master WHERE COALESCE(gl_posting_status, 'PENDING') = 'PENDING' AND UPPER(COALESCE(status, 'N')) = 'N'`)
	pendingGI := int64(0)
	if hasTable(ctx, pool, "t_goods_issue_master") && hasColumn(ctx, pool, "t_goods_issue_master", "gl_posting_status") {
		pendingGI = queryCount(ctx, pool, `SELECT COUNT(*) FROM public.t_goods_issue_master WHERE status = 'APPROVED' AND COALESCE(gl_posting_status, 'PENDING') = 'PENDING'`)
	}
	pendingEOD := int64(0)
	if hasTable(ctx, pool, "t_store_eod_closings") && hasColumn(ctx, pool, "t_store_eod_closings", "gl_posting_status") {
		pendingEOD = queryCount(ctx, pool, `SELECT COUNT(*) FROM public.t_store_eod_closings WHERE COALESCE(gl_posting_status, 'PENDING') = 'PENDING'`)
	}
	pendingGRN := int64(0)
	if hasTable(ctx, pool, "t_scm_goods_receipt") && hasColumn(ctx, pool, "t_scm_goods_receipt", "gl_posting_status") {
		pendingGRN = queryCount(ctx, pool, `SELECT COUNT(*) FROM public.t_scm_goods_receipt WHERE COALESCE(gl_posting_status, 'PENDING') = 'PENDING' AND UPPER(COALESCE(status, 'POSTED')) IN ('POSTED','RECEIVED','COMPLETED','APPROVED')`)
	}
	pendingStl := int64(0)
	if hasTable(ctx, pool, "t_scm_supplier_settlement") && hasColumn(ctx, pool, "t_scm_supplier_settlement", "gl_posting_status") {
		pendingStl = queryCount(ctx, pool, `SELECT COUNT(*) FROM public.t_scm_supplier_settlement WHERE UPPER(COALESCE(status, '')) IN ('CLOSED','SUPPLIER_CONFIRMED','PAID') AND (COALESCE(gl_posting_status, 'PENDING') = 'PENDING' OR (UPPER(COALESCE(status, '')) = 'PAID' AND COALESCE(gl_pay_posting_status, 'PENDING') = 'PENDING'))`)
	}
	pendingDP := int64(0)
	if hasTable(ctx, pool, "t_event_payment_confirmation") && hasColumn(ctx, pool, "t_event_payment_confirmation", "gl_posting_status") {
		pendingDP = queryCount(ctx, pool, `SELECT COUNT(*) FROM public.t_event_payment_confirmation WHERE COALESCE(gl_posting_status, 'PENDING') = 'PENDING' AND UPPER(COALESCE(verification_status, '')) IN ('VERIFIED','APPROVED','PAID')`)
	}
	pendingComm := int64(0)
	if hasTable(ctx, pool, "t_pic_commission_settlement") && hasColumn(ctx, pool, "t_pic_commission_settlement", "gl_posting_status") {
		pendingComm = queryCount(ctx, pool, `SELECT COUNT(*) FROM public.t_pic_commission_settlement WHERE UPPER(COALESCE(status, '')) IN ('ACCRUED','APPROVED','PAID') AND (COALESCE(gl_posting_status, 'PENDING') = 'PENDING' OR (UPPER(COALESCE(status, '')) = 'PAID' AND COALESCE(gl_pay_posting_status, 'PENDING') = 'PENDING'))`)
	}

	var estStockVal float64
	if hasTable(ctx, pool, "t_stok_lokasi") {
		_ = pool.QueryRow(ctx, `
SELECT COALESCE(SUM(GREATEST(sl.qty_fisik, 0) * COALESCE(p.hpp, 0)), 0)::float8
FROM public.t_stok_lokasi sl
INNER JOIN public.t_produk p ON p.kode_produk = sl.kode_produk
`).Scan(&estStockVal)
	}

	fmt.Println("\n=== RINGKASAN AUDIT KELENGKAPAN DATA HISTORIS ===")
	fmt.Printf("  1. Outlet tanpa cash_account_id        : %d outlet\n", outletsNoCashAcc)
	fmt.Printf("  2. Detail jual hpp_snapshot = 0        : %d baris (bisa diisi dari t_produk.hpp)\n", missingHPP)
	fmt.Printf("  3. Faktur POS tanpa entity_id          : %d faktur\n", salesMissingEntity)
	fmt.Printf("  4. Faktur POS Void masih PENDING       : %d faktur\n", salesVoidPending)
	fmt.Printf("  5. GRN tanpa entity_id                 : %d dokumen\n", grnMissingEntity)
	fmt.Printf("  6. Estimasi nilai stok fisik saat ini  : Rp %.0f\n", estStockVal)
	fmt.Println("\n=== ANTREAN UNPOSTED TRANSAKSI HISTORIS (PENDING) ===")
	fmt.Printf("  - POS Sales (status='N')               : %d faktur\n", pendingSales)
	fmt.Printf("  - Goods Issue (APPROVED)               : %d dokumen\n", pendingGI)
	fmt.Printf("  - EOD Shift Closing                    : %d dokumen\n", pendingEOD)
	fmt.Printf("  - Pembelian / GRN                      : %d dokumen\n", pendingGRN)
	fmt.Printf("  - Konsinyasi / Supplier Settlement     : %d dokumen\n", pendingStl)
	fmt.Printf("  - DP Event Terverifikasi               : %d dokumen\n", pendingDP)
	fmt.Printf("  - Komisi PIC Event                     : %d dokumen\n", pendingComm)

	if !*apply {
		fmt.Println("\n[DRY-RUN SELESAI] Tidak ada data yang diubah.")
		fmt.Println("Jalankan perintah berikut untuk mengeksekusi:")
		fmt.Println("  1) Backfill saja (siapkan transaksi agar siap diposting dari UI):")
		fmt.Println("     go run ./cmd/seedaccounting -apply")
		fmt.Println("  2) Backfill + langsung Auto-Post seluruh transaksi historis ke GL:")
		fmt.Println("     go run ./cmd/seedaccounting -apply -autopost")
		fmt.Println("  3) Backfill + Saldo Awal (Persediaan/Kas vs Modal Awal) + Auto-Post:")
		fmt.Println("     go run ./cmd/seedaccounting -apply -seed-opening -autopost")
		return
	}

	// =========================================================================
	// EKSEKUSI APPLY (IDEMPOTEN)
	// =========================================================================
	repo := postgres.NewAccountingRepository(pool)
	svc := service.NewAccountingService(repo)
	roleDev := int64(99)
	devClaims := &domain.AuthClaims{UserID: 99, UserName: "seed-accounting", RoleID: &roleDev}

	fmt.Println("\n=== MENJALANKAN BACKFILL KELENGKAPAN AKUNTANSI ===")

	// Step A: Link t_org_outlet.cash_account_id -> 1101.01
	tag, err := pool.Exec(ctx, `
UPDATE public.t_org_outlet o
SET cash_account_id = c.account_id
FROM public.t_org_branch b
INNER JOIN public.t_acc_coa c
  ON c.entity_id = b.entity_id
 AND c.account_code = '1101.01'
 AND c.is_active = TRUE
WHERE o.branch_id = b.branch_id
  AND o.cash_account_id IS NULL
`)
	if err != nil {
		fmt.Fprintf(os.Stderr, "[ERROR] Link cash_account_id: %v\n", err)
		os.Exit(1)
	}
	fmt.Printf("  [OK] Step 1 — Link t_org_outlet.cash_account_id : %d outlet diperbarui\n", tag.RowsAffected())

	// Step B: Ensure t_acc_period untuk seluruh tahun transaksi historis & semua entitas
	periodCreatedRuns := 0
	for _, ent := range entities {
		for _, y := range years {
			if _, pErr := svc.EnsureYearPeriods(ctx, devClaims, ent.EntityID, y); pErr != nil {
				fmt.Fprintf(os.Stderr, "[ERROR] EnsureYearPeriods ent=%d year=%d: %v\n", ent.EntityID, y, pErr)
				os.Exit(1)
			}
			periodCreatedRuns++
		}
	}
	fmt.Printf("  [OK] Step 2 — Pastikan t_acc_period lengkap     : %d kombinasi entitas×tahun siap (tahun %v)\n", periodCreatedRuns, years)

	// Step C: Backfill t_penjualan_detail.hpp_snapshot dari t_produk.hpp
	if hasColumn(ctx, pool, "t_penjualan_detail", "hpp_snapshot") {
		tag, err = pool.Exec(ctx, `
UPDATE public.t_penjualan_detail d
SET hpp_snapshot = COALESCE(p.hpp, 0)
FROM public.t_produk p
WHERE p.kode_produk = d.kode_produk
  AND `+hppFilter)
		if err != nil {
			fmt.Fprintf(os.Stderr, "[ERROR] Backfill hpp_snapshot: %v\n", err)
			os.Exit(1)
		}
		fmt.Printf("  [OK] Step 3 — Backfill hpp_snapshot             : %d baris penjualan dilengkapi\n", tag.RowsAffected())
	}

	// Step D: Backfill dimensi organisasi t_penjualan_master & t_scm_goods_receipt
	if hasColumn(ctx, pool, "t_penjualan_master", "entity_id") {
		tag1, err := pool.Exec(ctx, `
UPDATE public.t_penjualan_master m
SET outlet_id = COALESCE(m.outlet_id, o.outlet_id),
    branch_id = COALESCE(m.branch_id, b.branch_id),
    entity_id = COALESCE(m.entity_id, e.entity_id),
    tenant_id = COALESCE(m.tenant_id, e.tenant_id)
FROM public.t_org_outlet o
INNER JOIN public.t_org_branch b ON b.branch_id = o.branch_id
INNER JOIN public.t_org_entity e ON e.entity_id = b.entity_id
WHERE m.entity_id IS NULL
  AND LOWER(BTRIM(o.outlet_code)) = LOWER(BTRIM(COALESCE(m.kode_pameran, '')))
`)
		if err != nil {
			fmt.Fprintf(os.Stderr, "[ERROR] Backfill entity penjualan via outlet: %v\n", err)
			os.Exit(1)
		}
		tag2, err := pool.Exec(ctx, `
UPDATE public.t_penjualan_master
SET entity_id = $1, tenant_id = COALESCE(tenant_id, $2)
WHERE entity_id IS NULL
`, primaryEnt.EntityID, primaryEnt.TenantID)
		if err != nil {
			fmt.Fprintf(os.Stderr, "[ERROR] Backfill entity penjualan fallback: %v\n", err)
			os.Exit(1)
		}
		fmt.Printf("  [OK] Step 4a — Backfill entity penjualan POS    : %d via outlet + %d fallback entitas #%d\n",
			tag1.RowsAffected(), tag2.RowsAffected(), primaryEnt.EntityID)
	}

	if hasTable(ctx, pool, "t_scm_goods_receipt") && hasColumn(ctx, pool, "t_scm_goods_receipt", "entity_id") {
		tag1, _ := pool.Exec(ctx, `
UPDATE public.t_scm_goods_receipt g
SET entity_id = b.entity_id,
    tenant_id = COALESCE(g.tenant_id, e.tenant_id)
FROM public.t_org_branch b
INNER JOIN public.t_org_entity e ON e.entity_id = b.entity_id
WHERE g.entity_id IS NULL AND g.branch_id = b.branch_id
`)
		tag2, _ := pool.Exec(ctx, `
UPDATE public.t_scm_goods_receipt
SET entity_id = $1, tenant_id = COALESCE(tenant_id, $2)
WHERE entity_id IS NULL
`, primaryEnt.EntityID, primaryEnt.TenantID)
		fmt.Printf("  [OK] Step 4b — Backfill entity GRN              : %d via cabang + %d fallback entitas #%d\n",
			tag1.RowsAffected(), tag2.RowsAffected(), primaryEnt.EntityID)
	}

	// Step E: Tandai faktur Void lama sebagai SKIPPED_VOID agar antrean bersih
	tagVoid, err := pool.Exec(ctx, `
UPDATE public.t_penjualan_master
SET gl_posting_status = 'SKIPPED_VOID', gl_posted_at = NOW()
WHERE UPPER(COALESCE(status, '')) = 'C'
  AND COALESCE(gl_posting_status, 'PENDING') = 'PENDING'
  AND gl_journal_id IS NULL
`)
	if err != nil {
		fmt.Fprintf(os.Stderr, "[ERROR] Normalisasi void pending: %v\n", err)
		os.Exit(1)
	}
	fmt.Printf("  [OK] Step 5 — Normalisasi faktur Void historis  : %d faktur ditandai SKIPPED_VOID\n", tagVoid.RowsAffected())

	// Step F: Opsional Jurnal Saldo Awal (Idempoten)
	if *seedOpening {
		invAmt := *openingInv
		if invAmt < 0 {
			invAmt = math.Round(estStockVal*100) / 100
		}
		cashAmt := math.Round(math.Max(*openingCash, 0)*100) / 100
		bankAmt := math.Round(math.Max(*openingBank, 0)*100) / 100
		totalOpen := math.Round((invAmt+cashAmt+bankAmt)*100) / 100

		docNo := fmt.Sprintf("OPEN-BAL-ENT-%d", primaryEnt.EntityID)
		var exists bool
		_ = pool.QueryRow(ctx, `
SELECT EXISTS(
SELECT 1 FROM public.t_acc_journal_entry
WHERE entity_id = $1 AND source_doc_no = $2 AND status <> 'REVERSED'
)
`, primaryEnt.EntityID, docNo).Scan(&exists)

		if exists {
			fmt.Printf("  [SKIP] Step 6 — Jurnal Saldo Awal %s sudah ada.\n", docNo)
		} else if totalOpen <= 0 {
			fmt.Printf("  [SKIP] Step 6 — Nominal saldo awal Rp 0 (pakai -opening-cash / -opening-inventory bila ingin isi manual).\n")
		} else {
			coa, cErr := svc.ListCOA(ctx, devClaims, primaryEnt.EntityID, "", "", false)
			if cErr != nil {
				fmt.Fprintf(os.Stderr, "[ERROR] Load COA saldo awal: %v\n", cErr)
				os.Exit(1)
			}
			byCode := map[string]int64{}
			for _, c := range coa {
				byCode[c.AccountCode] = c.AccountID
			}
			invID, cashID, bankID, eqID := byCode["1301.01"], byCode["1101.01"], byCode["1102.01"], byCode["3101.01"]
			if eqID == 0 || (invAmt > 0 && invID == 0) || (cashAmt > 0 && cashID == 0) || (bankAmt > 0 && bankID == 0) {
				fmt.Fprintf(os.Stderr, "[ERROR] Akun 1301.01 / 1101.01 / 3101.01 tidak lengkap di entity #%d\n", primaryEnt.EntityID)
				os.Exit(1)
			}
			openDate := earliestDate[:7] + "-01"
			lines := make([]domain.AccJournalLineInput, 0, 3)
			if invAmt > 0 {
				lines = append(lines, domain.AccJournalLineInput{
					AccountID: invID, Debit: invAmt, Memo: "Saldo Awal Persediaan Barang Dagang",
				})
			}
			if cashAmt > 0 {
				lines = append(lines, domain.AccJournalLineInput{
					AccountID: cashID, Debit: cashAmt, CashflowCategory: "FINANCING", Memo: "Saldo Awal Kas Laci / Operasional",
				})
			}
			if bankAmt > 0 {
				lines = append(lines, domain.AccJournalLineInput{
					AccountID: bankID, Debit: bankAmt, CashflowCategory: "FINANCING", Memo: "Saldo Awal Bank Operasional Utama",
				})
			}
			lines = append(lines, domain.AccJournalLineInput{
				AccountID: eqID, Credit: totalOpen, CashflowCategory: "FINANCING", Memo: "Modal Disetor / Ekuitas Saldo Awal",
			})

			j, jErr := svc.CreateManualJournal(ctx, devClaims, domain.AccJournalCreateInput{
				EntityID:      primaryEnt.EntityID,
				JournalDate:   openDate,
				JournalType:   "ADJUSTMENT",
				SourceDocNo:   docNo,
				Description:   fmt.Sprintf("Jurnal Saldo Awal Akuntansi Entitas %s (per %s)", primaryEnt.EntityCode, openDate),
				PostImmediate: true,
				Lines:         lines,
			})
			if jErr != nil {
				fmt.Fprintf(os.Stderr, "[ERROR] Buat Jurnal Saldo Awal: %v\n", jErr)
				os.Exit(1)
			}
			fmt.Printf("  [OK] Step 6 — Jurnal Saldo Awal %s terbentuk (tgl=%s, total=Rp %.0f)\n", j.JournalNo, openDate, totalOpen)
		}
	}

	// Step G: Opsional Auto-Post seluruh transaksi historis PENDING lintas 7 modul
	if *autopost {
		fmt.Println("\n=== MENJALANKAN AUTO-POST BATCH TRANSAKSI HISTORIS ===")
		var totSales, totVoid, totGI, totGIEx, totEOD, totGRN, totGRNEx, totStl, totStlPay, totDP, totComm, totCommPay, totFail int
		var sampleErrs []string

		for _, ent := range entities {
			for pass := 1; pass <= 50; pass++ {
				res, pErr := svc.AutoPostPendingBatch(ctx, devClaims, domain.AccAutoPostBatchInput{
					EntityID: ent.EntityID,
					Limit:    200,
				})
				if pErr != nil {
					fmt.Fprintf(os.Stderr, "  [WARN] AutoPost ent=%d pass=%d: %v\n", ent.EntityID, pass, pErr)
					break
				}
				totSales += res.SalesPosted
				totVoid += res.SalesSkippedVoid
				totGI += res.GoodsIssuesPosted
				totGIEx += res.GoodsIssuesExempt
				totEOD += res.EODPosted
				totGRN += res.GRNPosted
				totGRNEx += res.GRNExempt
				totStl += res.SupplierSettlementsPosted
				totStlPay += res.SupplierPaymentsPosted
				totDP += res.EventDPPosted
				totComm += res.PICCommissionsPosted
				totCommPay += res.PICCommissionPaymentsPosted
				totFail += res.FailedCount
				for _, eMsg := range res.Errors {
					if len(sampleErrs) < 10 {
						sampleErrs = append(sampleErrs, eMsg)
					}
				}
				progressed := res.SalesPosted + res.SalesSkippedVoid + res.GoodsIssuesPosted + res.GoodsIssuesExempt +
					res.EODPosted + res.EODZero + res.GRNPosted + res.GRNExempt +
					res.SupplierSettlementsPosted + res.SupplierPaymentsPosted +
					res.EventDPPosted + res.PICCommissionsPosted + res.PICCommissionPaymentsPosted
				if progressed == 0 {
					break
				}
			}
		}

		fmt.Printf("  - POS Sales Posted          : %d (Void skipped: %d)\n", totSales, totVoid)
		fmt.Printf("  - Goods Issue Posted        : %d (Exempt supplier: %d)\n", totGI, totGIEx)
		fmt.Printf("  - EOD Shift Posted          : %d\n", totEOD)
		fmt.Printf("  - Pembelian / GRN Posted    : %d (Exempt transfer/konsinyasi/0: %d)\n", totGRN, totGRNEx)
		fmt.Printf("  - Konsinyasi Supplier       : %d akrual, %d pelunasan\n", totStl, totStlPay)
		fmt.Printf("  - DP Event Posted           : %d\n", totDP)
		fmt.Printf("  - Komisi PIC Event          : %d akrual, %d pelunasan\n", totComm, totCommPay)
		fmt.Printf("  - Gagal Posting             : %d\n", totFail)
		if len(sampleErrs) > 0 {
			fmt.Println("  Contoh error (maks 10):")
			for _, se := range sampleErrs {
				fmt.Printf("    * %s\n", se)
			}
		}
	}

	// Step H: Verifikasi Keseimbangan Double-Entry & Neraca per Entitas
	fmt.Println("\n=== VERIFIKASI INTEGRITAS BUKU BESAR (DOUBLE-ENTRY) ===")
	var totalJournals int64
	var sumDr, sumCr float64
	_ = pool.QueryRow(ctx, `
SELECT COUNT(*), COALESCE(SUM(total_debit), 0)::float8, COALESCE(SUM(total_credit), 0)::float8
FROM public.t_acc_journal_entry
WHERE status IN ('POSTED', 'REVERSED')
`).Scan(&totalJournals, &sumDr, &sumCr)
	fmt.Printf("  Total Jurnal POSTED/REVERSED : %d jurnal | Debit=Rp %.2f | Kredit=Rp %.2f | Selisih=Rp %.2f\n",
		totalJournals, sumDr, sumCr, math.Abs(sumDr-sumCr))

	todayStr := time.Now().Format("2006-01-02")
	for _, ent := range entities {
		bs, bErr := svc.GetBalanceSheet(ctx, devClaims, ent.EntityID, todayStr)
		if bErr == nil && (bs.TotalAssets != 0 || bs.TotalLiabAndEquity != 0) {
			fmt.Printf("  Neraca Entitas #%d (%s) per %s : Assets=Rp %.0f | Liab+Eq=Rp %.0f | Balanced=%v\n",
				ent.EntityID, ent.EntityCode, todayStr, bs.TotalAssets, bs.TotalLiabAndEquity, bs.IsBalanced)
		}
	}
	fmt.Println("\n[SELESAI] Proses seed/backfill kelengkapan akuntansi tuntas.")
}
