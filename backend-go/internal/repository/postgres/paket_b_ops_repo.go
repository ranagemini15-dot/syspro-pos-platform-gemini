package postgres

import (
	"context"
	"fmt"
	"strings"
	"time"

	"github.com/jackc/pgx/v5"

	"syspro-pos/backend/internal/database"
	"syspro-pos/backend/internal/domain"
)

// CreateReturn records a Sales Return document into t_retur_master + t_retur_detail,
// restores stock in t_stok_lokasi / t_stok_pameran, and logs movement into t_stok_histori.
func (r *BackofficeRepository) CreateReturn(ctx context.Context, in domain.CreateReturnInput, actor string) (*domain.ReturRow, error) {
	if len(in.Items) == 0 {
		return nil, fmt.Errorf("%w: minimal 1 item retur wajib diisi", domain.ErrInvalidInput)
	}
	kodePameran := strings.TrimSpace(in.KodePameran)
	if kodePameran == "" {
		kodePameran = "STORE"
	}
	now := time.Now()
	prefix := fmt.Sprintf("RTR-%s-", now.Format("0601"))

	var remarkParts []string
	if strings.TrimSpace(in.KodePenjualan) != "" {
		remarkParts = append(remarkParts, "Ref:"+strings.TrimSpace(in.KodePenjualan))
	}
	if strings.TrimSpace(in.Remark) != "" {
		remarkParts = append(remarkParts, strings.TrimSpace(in.Remark))
	}
	finalRemark := truncateString(strings.Join(remarkParts, " | "), 200)
	if finalRemark == "" {
		finalRemark = "Retur penjualan"
	}

	var nomorRetur string
	err := database.WithTx(ctx, r.pool, pgx.TxOptions{}, func(tx pgx.Tx) error {
		snap := resolveOrgSnapshotByCode(ctx, tx, kodePameran)
		var count int64
		_ = tx.QueryRow(ctx, `SELECT COUNT(*) FROM public.t_retur_master WHERE nomor_retur LIKE $1`, prefix+"%").Scan(&count)
		nomorRetur = fmt.Sprintf("%s%04d", prefix, count+1)

		if _, err := tx.Exec(ctx, `
			INSERT INTO public.t_retur_master (nomor_retur, tanggal, remark, kode_pameran, tenant_id, entity_id, branch_id, outlet_id, user_entry, waktu)
			VALUES ($1, CURRENT_DATE, $2, $3, $4, $5, $6, $7, $8, NOW())
		`, nomorRetur, finalRemark, kodePameran, snap.TenantID, snap.EntityID, snap.BranchID, snap.OutletID, truncateString(actor, 50)); err != nil {
			return fmt.Errorf("insert t_retur_master: %w", err)
		}

		for idx, item := range in.Items {
			code := strings.TrimSpace(item.KodeProduk)
			if code == "" || item.Jumlah <= 0 {
				continue
			}
			if _, err := tx.Exec(ctx, `
				INSERT INTO public.t_retur_detail (nomor_retur, kode_produk, jumlah, seq)
				VALUES ($1, $2, $3, $4)
			`, nomorRetur, code, item.Jumlah, idx+1); err != nil {
				return fmt.Errorf("insert t_retur_detail (%s): %w", code, err)
			}

			// Restore stock in t_stok_lokasi (upsert) and also update t_stok_pameran if matching row exists.
			qtyInt := int(item.Jumlah)
			if qtyInt > 0 {
				_, _ = tx.Exec(ctx, `
					INSERT INTO public.t_stok_lokasi (kode_cabang, kode_produk, qty_fisik, qty_booked, tenant_id, entity_id, branch_id, outlet_id)
					VALUES ($1, $2, $3, 0, $4, $5, $6, $7)
					ON CONFLICT (kode_cabang, kode_produk) DO UPDATE SET
						qty_fisik = COALESCE(t_stok_lokasi.qty_fisik, 0) + EXCLUDED.qty_fisik,
						tenant_id = COALESCE(t_stok_lokasi.tenant_id, EXCLUDED.tenant_id),
						entity_id = COALESCE(t_stok_lokasi.entity_id, EXCLUDED.entity_id),
						branch_id = COALESCE(t_stok_lokasi.branch_id, EXCLUDED.branch_id),
						outlet_id = COALESCE(t_stok_lokasi.outlet_id, EXCLUDED.outlet_id)
				`, kodePameran, code, qtyInt, snap.TenantID, snap.EntityID, snap.BranchID, snap.OutletID)

				_, _ = tx.Exec(ctx, `
					UPDATE public.t_stok_pameran
					SET jumlah = COALESCE(jumlah, 0) + $2
					WHERE kode_barang = $1 AND ($3 = '' OR LOWER(COALESCE(kode_pameran, '')) = LOWER($3))
				`, code, item.Jumlah, kodePameran)
			}

			// Audit trail in t_stok_histori
			_, _ = tx.Exec(ctx, `
				INSERT INTO public.t_stok_histori (histori_oid, tanggal, no_transaksi, kode_pameran, tenant_id, entity_id, branch_id, outlet_id, kode_produk, jumlah, keterangan)
				VALUES (gen_random_uuid(), NOW(), $1, $2, $3, $4, $5, $6, $7, $8, $9)
			`, nomorRetur, kodePameran, snap.TenantID, snap.EntityID, snap.BranchID, snap.OutletID, code, item.Jumlah, truncateString("Retur Penjualan: "+finalRemark, 150))
		}
		return nil
	})
	if err != nil {
		return nil, err
	}

	return &domain.ReturRow{
		NomorRetur:  nomorRetur,
		Tanggal:     now.Format("2006-01-02"),
		KodePameran: kodePameran,
		Remark:      finalRemark,
		UserEntry:   actor,
	}, nil
}

// GetReturnDetails fetches line items from t_retur_detail joined with t_produk.
func (r *BackofficeRepository) GetReturnDetails(ctx context.Context, nomorRetur string) ([]domain.ReturnDetailRow, error) {
	rows, err := r.pool.Query(ctx, `
		SELECT COALESCE(d.nomor_retur, ''), COALESCE(d.kode_produk, ''),
		       COALESCE(p.nama_produk, d.kode_produk, ''), COALESCE(d.jumlah, 0)::float8, COALESCE(d.seq, 0)
		FROM public.t_retur_detail d
		LEFT JOIN public.t_produk p ON p.kode_produk = d.kode_produk
		WHERE d.nomor_retur = $1
		ORDER BY d.seq ASC, d.kode_produk ASC
	`, strings.TrimSpace(nomorRetur))
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	out := make([]domain.ReturnDetailRow, 0)
	for rows.Next() {
		var row domain.ReturnDetailRow
		if err := rows.Scan(&row.NomorRetur, &row.KodeProduk, &row.NamaProduk, &row.Jumlah, &row.Seq); err != nil {
			return nil, err
		}
		out = append(out, row)
	}
	return out, rows.Err()
}

// RecordStockOpname reconciles physical count against system stock in t_stok_lokasi / t_stok_pameran
// and records the exact variance in public.t_stok_histori.
func (r *BackofficeRepository) RecordStockOpname(ctx context.Context, in domain.StockOpnameInput, actor string) (*domain.StockOpnameResult, error) {
	cabang := strings.TrimSpace(in.KodeCabang)
	code := strings.TrimSpace(in.KodeProduk)
	if cabang == "" || code == "" {
		return nil, fmt.Errorf("%w: kode_cabang dan kode_produk wajib diisi", domain.ErrInvalidInput)
	}
	if in.QtyFisikBaru < 0 {
		return nil, fmt.Errorf("%w: qty_fisik_baru tidak boleh negatif", domain.ErrInvalidInput)
	}

	now := time.Now()
	noTrx := fmt.Sprintf("OPN-%s-%04d", now.Format("060102"), now.Unix()%10000)
	ket := strings.TrimSpace(in.Keterangan)
	if ket == "" {
		ket = fmt.Sprintf("Stok Opname oleh %s", actor)
	}

	var qtySistem float64
	err := database.WithTx(ctx, r.pool, pgx.TxOptions{}, func(tx pgx.Tx) error {
		// Read current system qty (t_stok_lokasi first, fallback t_stok_pameran)
		var foundLokasi bool
		var qLoc int
		if err := tx.QueryRow(ctx, `
			SELECT COALESCE(qty_fisik, 0) FROM public.t_stok_lokasi
			WHERE LOWER(kode_cabang) = LOWER($1) AND kode_produk = $2
			LIMIT 1
		`, cabang, code).Scan(&qLoc); err == nil {
			foundLokasi = true
			qtySistem = float64(qLoc)
		}
		if !foundLokasi {
			_ = tx.QueryRow(ctx, `
				SELECT COALESCE(SUM(jumlah), 0)::float8 FROM public.t_stok_pameran
				WHERE kode_barang = $1 AND LOWER(COALESCE(kode_pameran, '')) = LOWER($2)
			`, code, cabang).Scan(&qtySistem)
		}

		snap := resolveOrgSnapshotByCode(ctx, tx, cabang)

		// Upsert t_stok_lokasi with the reconciled physical count
		if _, err := tx.Exec(ctx, `
			INSERT INTO public.t_stok_lokasi (kode_cabang, kode_produk, qty_fisik, qty_booked, tenant_id, entity_id, branch_id, outlet_id)
			VALUES ($1, $2, $3, 0, $4, $5, $6, $7)
			ON CONFLICT (kode_cabang, kode_produk) DO UPDATE SET
				qty_fisik = EXCLUDED.qty_fisik,
				tenant_id = COALESCE(t_stok_lokasi.tenant_id, EXCLUDED.tenant_id),
				entity_id = COALESCE(t_stok_lokasi.entity_id, EXCLUDED.entity_id),
				branch_id = COALESCE(t_stok_lokasi.branch_id, EXCLUDED.branch_id),
				outlet_id = COALESCE(t_stok_lokasi.outlet_id, EXCLUDED.outlet_id)
		`, cabang, code, in.QtyFisikBaru, snap.TenantID, snap.EntityID, snap.BranchID, snap.OutletID); err != nil {
			return fmt.Errorf("upsert t_stok_lokasi opname: %w", err)
		}

		// Keep t_stok_pameran synchronized if an entry exists for this branch/pameran
		_, _ = tx.Exec(ctx, `
			UPDATE public.t_stok_pameran
			SET jumlah = $3
			WHERE kode_barang = $2 AND LOWER(COALESCE(kode_pameran, '')) = LOWER($1)
		`, cabang, code, float64(in.QtyFisikBaru))

		selisih := float64(in.QtyFisikBaru) - qtySistem
		if _, err := tx.Exec(ctx, `
			INSERT INTO public.t_stok_histori (histori_oid, tanggal, no_transaksi, kode_pameran, tenant_id, entity_id, branch_id, outlet_id, kode_produk, jumlah, keterangan)
			VALUES (gen_random_uuid(), NOW(), $1, $2, $3, $4, $5, $6, $7, $8, $9)
		`, noTrx, cabang, snap.TenantID, snap.EntityID, snap.BranchID, snap.OutletID, code, selisih, truncateString(fmt.Sprintf("Stok Opname (Sistem %.0f -> Fisik %d): %s", qtySistem, in.QtyFisikBaru, ket), 150)); err != nil {
			return fmt.Errorf("insert t_stok_histori opname: %w", err)
		}
		return nil
	})
	if err != nil {
		return nil, err
	}

	return &domain.StockOpnameResult{
		NoTransaksi:  noTrx,
		KodeCabang:   cabang,
		KodeProduk:   code,
		QtySistem:    qtySistem,
		QtyFisikBaru: float64(in.QtyFisikBaru),
		Selisih:      float64(in.QtyFisikBaru) - qtySistem,
		Keterangan:   ket,
	}, nil
}

// CreatePurchase records an incoming purchase/receiving invoice in t_pembelian + t_pembelian_detail,
// adds received quantities to t_stok_lokasi, and logs into t_stok_histori.
func (r *BackofficeRepository) CreatePurchase(ctx context.Context, in domain.CreatePurchaseInput, actor string) (*domain.PembelianRow, error) {
	cabang := strings.TrimSpace(in.KodeCabang)
	if cabang == "" || len(in.Items) == 0 {
		return nil, fmt.Errorf("%w: kode_cabang dan minimal 1 item pembelian wajib diisi", domain.ErrInvalidInput)
	}
	now := time.Now()
	noFaktur := strings.TrimSpace(in.NoFakturBeli)
	if noFaktur == "" {
		noFaktur = fmt.Sprintf("PO-%s-%04d", now.Format("060102"), now.Unix()%10000)
	}
	status := strings.ToUpper(strings.TrimSpace(in.Status))
	if status == "" {
		status = "LUNAS"
	}
	ket := strings.TrimSpace(in.Keterangan)

	var totalItem int
	var totalHarga float64
	for _, it := range in.Items {
		if strings.TrimSpace(it.KodeProduk) == "" || it.Qty <= 0 {
			continue
		}
		totalItem += it.Qty
		totalHarga += float64(it.Qty) * it.HargaBeli
	}

	err := database.WithTx(ctx, r.pool, pgx.TxOptions{}, func(tx pgx.Tx) error {
		snap := resolveOrgSnapshotByCode(ctx, tx, cabang)
		if _, err := tx.Exec(ctx, `
			INSERT INTO public.t_pembelian (no_faktur_beli, tanggal, kode_cabang, tenant_id, entity_id, branch_id, outlet_id, total_item, total_harga, status, keterangan, user_entry)
			VALUES ($1, NOW(), $2, $3, $4, $5, $6, $7, $8, $9, NULLIF($10, ''), $11)
		`, noFaktur, cabang, snap.TenantID, snap.EntityID, snap.BranchID, snap.OutletID, totalItem, totalHarga, status, ket, truncateString(actor, 50)); err != nil {
			return fmt.Errorf("insert t_pembelian: %w", err)
		}

		for _, it := range in.Items {
			code := strings.TrimSpace(it.KodeProduk)
			if code == "" || it.Qty <= 0 {
				continue
			}

			// Auto-register ke public.t_produk + generate EAN-8 jika kode_produk belum terdaftar
			if err := ensureProductExistsTx(ctx, tx, it); err != nil {
				return err
			}

			subtotal := float64(it.Qty) * it.HargaBeli
			if _, err := tx.Exec(ctx, `
				INSERT INTO public.t_pembelian_detail (no_faktur_beli, kode_produk, qty, harga_beli, subtotal)
				VALUES ($1, $2, $3, $4, $5)
			`, noFaktur, code, it.Qty, it.HargaBeli, subtotal); err != nil {
				return fmt.Errorf("insert t_pembelian_detail (%s): %w", code, err)
			}

			if _, err := tx.Exec(ctx, `
				INSERT INTO public.t_stok_lokasi (kode_cabang, kode_produk, qty_fisik, qty_booked, tenant_id, entity_id, branch_id, outlet_id)
				VALUES ($1, $2, $3, 0, $4, $5, $6, $7)
				ON CONFLICT (kode_cabang, kode_produk) DO UPDATE SET
					qty_fisik = COALESCE(t_stok_lokasi.qty_fisik, 0) + EXCLUDED.qty_fisik,
					tenant_id = COALESCE(t_stok_lokasi.tenant_id, EXCLUDED.tenant_id),
					entity_id = COALESCE(t_stok_lokasi.entity_id, EXCLUDED.entity_id),
					branch_id = COALESCE(t_stok_lokasi.branch_id, EXCLUDED.branch_id),
					outlet_id = COALESCE(t_stok_lokasi.outlet_id, EXCLUDED.outlet_id)
			`, cabang, code, it.Qty, snap.TenantID, snap.EntityID, snap.BranchID, snap.OutletID); err != nil {
				return fmt.Errorf("update t_stok_lokasi purchase: %w", err)
			}

			_, _ = tx.Exec(ctx, `
				INSERT INTO public.t_stok_histori (histori_oid, tanggal, no_transaksi, kode_pameran, tenant_id, entity_id, branch_id, outlet_id, kode_produk, jumlah, keterangan)
				VALUES (gen_random_uuid(), NOW(), $1, $2, $3, $4, $5, $6, $7, $8, $9)
			`, noFaktur, cabang, snap.TenantID, snap.EntityID, snap.BranchID, snap.OutletID, code, float64(it.Qty), truncateString("Pembelian Stok Masuk: "+ket, 150))
		}
		return nil
	})
	if err != nil {
		return nil, err
	}

	return &domain.PembelianRow{
		NoFakturBeli: noFaktur,
		Tanggal:      now.Format("2006-01-02"),
		KodeCabang:   cabang,
		TotalItem:    float64(totalItem),
		TotalHarga:   totalHarga,
		Status:       status,
		Keterangan:   ket,
		UserEntry:    actor,
	}, nil
}
