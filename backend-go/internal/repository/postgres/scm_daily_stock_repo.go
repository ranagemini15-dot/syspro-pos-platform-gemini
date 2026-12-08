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

func resolveWIBDateString(raw string) string {
	s := strings.TrimSpace(raw)
	if len(s) >= 10 {
		if _, err := time.Parse("2006-01-02", s[:10]); err == nil {
			return s[:10]
		}
	}
	loc, _ := time.LoadLocation("Asia/Jakarta")
	if loc == nil {
		loc = time.FixedZone("WIB", 7*3600)
	}
	return time.Now().In(loc).Format("2006-01-02")
}

// GetDailyStockReport calculates exact historical stock positions as of any date (Time-Travel).
// Formula: ClosingQty(D) = CurrentQty(t_stok_lokasi) - SUM(t_stok_histori.jumlah WHERE date(WIB) > D)
// If a frozen daily snapshot exists for (as_of_date, warehouse_id, kode_produk), it marks from_snapshot = true
// and returns the locked archival snapshot values for O(1) audit consistency.
func (r *BackofficeRepository) GetDailyStockReport(ctx context.Context, f domain.DailyStockFilter) (*domain.DailyStockResult, error) {
	asOf := resolveWIBDateString(f.AsOfDate)
	tenantFilter := domain.EffectiveTenantFilter(ctx)

	var entArg any
	if f.EntityID != nil && *f.EntityID > 0 {
		entArg = *f.EntityID
	}
	var whArg any
	if f.WarehouseID != nil && *f.WarehouseID > 0 {
		whArg = *f.WarehouseID
	}
	supFilter := strings.ToUpper(strings.TrimSpace(f.KodeSuplier))
	catFilter := strings.TrimSpace(f.Category)
	clsFilter := ""
	if strings.TrimSpace(f.Classification) != "" {
		clsFilter = domain.NormalizeStockClassification(f.Classification)
	}
	qTrim := strings.TrimSpace(f.Query)
	qLike := "%" + qTrim + "%"

	// Check if locked snapshot exists for this date/scope
	var hasLocked bool
	var lockedAt *time.Time
	var lockedBy *string
	_ = r.pool.QueryRow(ctx, `
		SELECT
			COUNT(*) > 0,
			MAX(updated_at),
			MAX(created_by)
		FROM public.t_scm_daily_stock_snapshot
		WHERE snapshot_date = $1::date
		  AND ($2::bigint IS NULL OR tenant_id = $2)
		  AND ($3::bigint IS NULL OR warehouse_id = $3)
	`, asOf, tenantFilter, whArg).Scan(&hasLocked, &lockedAt, &lockedBy)

	query := `
		WITH wh_map AS (
			SELECT
				w.warehouse_id,
				COALESCE(w.tenant_id, 1) AS tenant_id,
				w.entity_id,
				COALESCE(e.entity_name, '') AS entity_name,
				w.warehouse_code,
				w.warehouse_name,
				COALESCE(o.outlet_code, w.warehouse_code) AS kode_cabang
			FROM public.t_inv_warehouse w
			LEFT JOIN public.t_org_outlet o ON o.outlet_id = w.outlet_id
			LEFT JOIN public.t_org_entity e ON e.entity_id = w.entity_id
			WHERE COALESCE(w.is_active, TRUE) = TRUE
			  AND ($2::bigint IS NULL OR w.tenant_id IS NULL OR w.tenant_id = $2)
			  AND ($3::bigint IS NULL OR w.entity_id = $3)
			  AND ($4::bigint IS NULL OR w.warehouse_id = $4)
		),
		hist_agg AS (
			SELECT
				LOWER(BTRIM(COALESCE(h.kode_pameran, ''))) AS cab_key,
				h.kode_produk,
				COALESCE(SUM(CASE WHEN (h.tanggal AT TIME ZONE 'Asia/Jakarta')::date > $1::date THEN COALESCE(h.jumlah, 0) ELSE 0 END), 0)::float8 AS delta_after,
				COALESCE(SUM(CASE WHEN (h.tanggal AT TIME ZONE 'Asia/Jakarta')::date = $1::date AND COALESCE(h.jumlah, 0) > 0 THEN COALESCE(h.jumlah, 0) ELSE 0 END), 0)::float8 AS day_in,
				COALESCE(SUM(CASE WHEN (h.tanggal AT TIME ZONE 'Asia/Jakarta')::date = $1::date AND COALESCE(h.jumlah, 0) < 0 THEN ABS(COALESCE(h.jumlah, 0)) ELSE 0 END), 0)::float8 AS day_out
			FROM public.t_stok_histori h
			WHERE (h.tanggal AT TIME ZONE 'Asia/Jakarta')::date >= $1::date
			  AND ($2::bigint IS NULL OR h.tenant_id IS NULL OR h.tenant_id = $2)
			GROUP BY LOWER(BTRIM(COALESCE(h.kode_pameran, ''))), h.kode_produk
		),
		base_pairs AS (
			SELECT
				wm.warehouse_id,
				wm.warehouse_code,
				wm.warehouse_name,
				wm.kode_cabang,
				wm.entity_name,
				sl.kode_produk,
				COALESCE(sl.qty_fisik, 0)::float8 AS current_qty
			FROM wh_map wm
			INNER JOIN public.t_stok_lokasi sl
				ON (sl.warehouse_id = wm.warehouse_id OR LOWER(BTRIM(sl.kode_cabang)) = LOWER(BTRIM(wm.kode_cabang)))
			UNION
			SELECT
				wm.warehouse_id,
				wm.warehouse_code,
				wm.warehouse_name,
				wm.kode_cabang,
				wm.entity_name,
				snap.kode_produk,
				COALESCE(sl2.qty_fisik, 0)::float8 AS current_qty
			FROM wh_map wm
			INNER JOIN public.t_scm_daily_stock_snapshot snap
				ON snap.warehouse_id = wm.warehouse_id AND snap.snapshot_date = $1::date
			LEFT JOIN public.t_stok_lokasi sl2
				ON (sl2.warehouse_id = wm.warehouse_id OR LOWER(BTRIM(sl2.kode_cabang)) = LOWER(BTRIM(wm.kode_cabang)))
				AND sl2.kode_produk = snap.kode_produk
		),
		dedup_pairs AS (
			SELECT
				warehouse_id, warehouse_code, warehouse_name, kode_cabang, entity_name, kode_produk,
				MAX(current_qty)::float8 AS current_qty
			FROM base_pairs
			GROUP BY warehouse_id, warehouse_code, warehouse_name, kode_cabang, entity_name, kode_produk
		),
		computed AS (
			SELECT
				dp.warehouse_id,
				dp.warehouse_code,
				dp.warehouse_name,
				dp.kode_cabang,
				dp.entity_name,
				dp.kode_produk,
				COALESCE(BTRIM(p.kode_barcode), '') AS kode_barcode,
				COALESCE(p.nama_produk, dp.kode_produk) AS nama_produk,
				COALESCE(p.category, '') AS category,
				COALESCE(NULLIF(BTRIM(p.stock_classification), ''), 'REGULAR') AS stock_classification,
				COALESCE(UPPER(BTRIM(p.kode_suplier)), '') AS kode_suplier,
				COALESCE(NULLIF(BTRIM(p.nama_suplier), ''), s.nama_suplier, '') AS nama_suplier,
				COALESCE(NULLIF(BTRIM(p.satuan), ''), 'PCS') AS satuan,
				CASE
					WHEN snap.snapshot_id IS NOT NULL THEN snap.opening_qty::float8
					ELSE (dp.current_qty - COALESCE(ha.delta_after, 0) - (COALESCE(ha.day_in, 0) - COALESCE(ha.day_out, 0)))::float8
				END AS opening_qty,
				CASE
					WHEN snap.snapshot_id IS NOT NULL THEN snap.qty_in::float8
					ELSE COALESCE(ha.day_in, 0)::float8
				END AS qty_in,
				CASE
					WHEN snap.snapshot_id IS NOT NULL THEN snap.qty_out::float8
					ELSE COALESCE(ha.day_out, 0)::float8
				END AS qty_out,
				CASE
					WHEN snap.snapshot_id IS NOT NULL THEN snap.closing_qty::float8
					ELSE (dp.current_qty - COALESCE(ha.delta_after, 0))::float8
				END AS closing_qty,
				dp.current_qty::float8 AS current_qty,
				CASE
					WHEN snap.snapshot_id IS NOT NULL THEN snap.unit_hpp::float8
					ELSE COALESCE(p.hpp, 0)::float8
				END AS unit_hpp,
				CASE
					WHEN snap.snapshot_id IS NOT NULL THEN snap.unit_price::float8
					ELSE COALESCE(p.harga, 0)::float8
				END AS unit_price,
				(snap.snapshot_id IS NOT NULL) AS from_snapshot
			FROM dedup_pairs dp
			INNER JOIN public.t_produk p ON p.kode_produk = dp.kode_produk
			LEFT JOIN public.t_suplier s ON UPPER(BTRIM(s.kode_suplier)) = UPPER(BTRIM(COALESCE(p.kode_suplier, '')))
			LEFT JOIN hist_agg ha
				ON ha.cab_key = LOWER(BTRIM(dp.kode_cabang))
				AND ha.kode_produk = dp.kode_produk
			LEFT JOIN public.t_scm_daily_stock_snapshot snap
				ON snap.snapshot_date = $1::date
				AND snap.warehouse_id = dp.warehouse_id
				AND snap.kode_produk = dp.kode_produk
			WHERE ($5 = '' OR UPPER(BTRIM(COALESCE(p.kode_suplier, ''))) = $5)
			  AND ($6 = '' OR LOWER(BTRIM(COALESCE(p.category, ''))) = LOWER($6))
			  AND ($7 = '' OR UPPER(COALESCE(NULLIF(BTRIM(p.stock_classification), ''), 'REGULAR')) = $7)
			  AND (
				$8 = ''
				OR dp.kode_produk ILIKE $9
				OR COALESCE(p.nama_produk, '') ILIKE $9
				OR COALESCE(p.kode_barcode, '') ILIKE $9
				OR COALESCE(p.category, '') ILIKE $9
				OR COALESCE(p.nama_suplier, '') ILIKE $9
			  )
		)
		SELECT
			warehouse_id, warehouse_code, warehouse_name, kode_cabang, entity_name,
			kode_produk, kode_barcode, nama_produk, category, stock_classification,
			kode_suplier, nama_suplier, satuan,
			opening_qty, qty_in, qty_out, closing_qty, current_qty,
			(current_qty - closing_qty)::float8 AS delta_since_date,
			unit_hpp, unit_price,
			ROUND((closing_qty * unit_hpp)::numeric, 2)::float8 AS valuation_hpp,
			ROUND((closing_qty * unit_price)::numeric, 2)::float8 AS valuation_retail,
			from_snapshot
		FROM computed
		WHERE ($10::boolean = FALSE OR closing_qty <> 0 OR qty_in <> 0 OR qty_out <> 0)
		ORDER BY warehouse_code ASC, nama_produk ASC, kode_produk ASC
	`

	rows, err := r.pool.Query(ctx, query,
		asOf, tenantFilter, entArg, whArg,
		supFilter, catFilter, clsFilter, qTrim, qLike, f.OnlyNonZero,
	)
	if err != nil {
		return nil, fmt.Errorf("query daily stock report: %w", err)
	}
	defer rows.Close()

	items := make([]domain.DailyStockRow, 0, 256)
	var sum domain.DailyStockSummary
	for rows.Next() {
		var row domain.DailyStockRow
		if err := rows.Scan(
			&row.WarehouseID, &row.WarehouseCode, &row.WarehouseName, &row.KodeCabang, &row.EntityName,
			&row.KodeProduk, &row.KodeBarcode, &row.NamaProduk, &row.Category, &row.StockClassification,
			&row.KodeSuplier, &row.NamaSuplier, &row.Satuan,
			&row.OpeningQty, &row.QtyIn, &row.QtyOut, &row.ClosingQty, &row.CurrentQty,
			&row.DeltaSinceDate, &row.UnitHPP, &row.UnitPrice, &row.ValuationHPP, &row.ValuationRetail,
			&row.FromSnapshot,
		); err != nil {
			return nil, fmt.Errorf("scan daily stock row: %w", err)
		}
		sum.TotalSKUs++
		if row.ClosingQty > 0 {
			sum.PositiveStockSKUs++
		} else {
			sum.ZeroOrNegativeSKUs++
		}
		sum.TotalOpeningQty += row.OpeningQty
		sum.TotalQtyIn += row.QtyIn
		sum.TotalQtyOut += row.QtyOut
		sum.TotalClosingQty += row.ClosingQty
		sum.TotalCurrentQty += row.CurrentQty
		sum.TotalValuationHPP += row.ValuationHPP
		sum.TotalValuationRetail += row.ValuationRetail
		items = append(items, row)
	}
	if err := rows.Err(); err != nil {
		return nil, err
	}

	return &domain.DailyStockResult{
		AsOfDate:          asOf,
		HasLockedSnapshot: hasLocked,
		SnapshotLockedAt:  lockedAt,
		SnapshotLockedBy:  lockedBy,
		Summary:           sum,
		Items:             items,
	}, nil
}

// GetDailyStockLedger returns chronological stock movements for one SKU & branch up to asOfDate.
func (r *BackofficeRepository) GetDailyStockLedger(
	ctx context.Context,
	kodeCabang, kodeProduk, asOfDate string,
	limit int,
) ([]domain.DailyStockLedgerRow, error) {
	asOf := resolveWIBDateString(asOfDate)
	if limit <= 0 || limit > 300 {
		limit = 100
	}
	tenantFilter := domain.EffectiveTenantFilter(ctx)

	rows, err := r.pool.Query(ctx, `
		SELECT
			TO_CHAR(h.tanggal AT TIME ZONE 'Asia/Jakarta', 'YYYY-MM-DD HH24:MI'),
			COALESCE(h.no_transaksi, '-'),
			COALESCE(h.kode_pameran, ''),
			COALESCE(h.jumlah, 0)::float8,
			COALESCE(h.keterangan, '')
		FROM public.t_stok_histori h
		WHERE h.kode_produk = $1
		  AND ($2 = '' OR LOWER(BTRIM(COALESCE(h.kode_pameran, ''))) = LOWER(BTRIM($2)))
		  AND (h.tanggal AT TIME ZONE 'Asia/Jakarta')::date <= $3::date
		  AND ($4::bigint IS NULL OR h.tenant_id IS NULL OR h.tenant_id = $4)
		ORDER BY h.tanggal DESC
		LIMIT $5
	`, kodeProduk, strings.TrimSpace(kodeCabang), asOf, tenantFilter, limit)
	if err != nil {
		return nil, fmt.Errorf("query daily stock ledger: %w", err)
	}
	defer rows.Close()

	out := make([]domain.DailyStockLedgerRow, 0)
	for rows.Next() {
		var row domain.DailyStockLedgerRow
		if err := rows.Scan(&row.Tanggal, &row.NoTransaksi, &row.KodePameran, &row.Jumlah, &row.Keterangan); err != nil {
			return nil, err
		}
		out = append(out, row)
	}
	return out, rows.Err()
}

// FreezeDailyStockSnapshot locks the calculated stock balance as of asOfDate into t_scm_daily_stock_snapshot.
func (r *BackofficeRepository) FreezeDailyStockSnapshot(
	ctx context.Context,
	in domain.DailyStockSnapshotInput,
	actor string,
) (*domain.DailyStockSnapshotResult, error) {
	asOf := resolveWIBDateString(in.AsOfDate)
	report, err := r.GetDailyStockReport(ctx, domain.DailyStockFilter{
		AsOfDate:    asOf,
		WarehouseID: in.WarehouseID,
	})
	if err != nil {
		return nil, err
	}

	tenantID := effectiveWriteTenantID(ctx)
	var totalQty, totalVal float64

	err = database.WithTx(ctx, r.pool, pgx.TxOptions{}, func(tx pgx.Tx) error {
		// Cache warehouse org metadata
		whMeta := make(map[int64]*warehouseOrgContext)
		for _, item := range report.Items {
			wc, ok := whMeta[item.WarehouseID]
			if !ok {
				loaded, err := loadWarehouseOrgContext(ctx, tx, item.WarehouseID)
				if err != nil {
					return err
				}
				wc = loaded
				whMeta[item.WarehouseID] = wc
			}
			_, err := tx.Exec(ctx, `
				INSERT INTO public.t_scm_daily_stock_snapshot (
					tenant_id, entity_id, branch_id, outlet_id, warehouse_id, kode_cabang,
					snapshot_date, kode_produk,
					opening_qty, qty_in, qty_out, closing_qty,
					unit_hpp, unit_price, valuation_hpp, valuation_retail,
					is_locked, created_by, created_at, updated_at
				)
				VALUES (
					$1, $2, $3, $4, $5, $6,
					$7::date, $8,
					$9, $10, $11, $12,
					$13, $14, $15, $16,
					TRUE, $17, NOW(), NOW()
				)
				ON CONFLICT (snapshot_date, warehouse_id, kode_produk) DO UPDATE SET
					opening_qty      = EXCLUDED.opening_qty,
					qty_in           = EXCLUDED.qty_in,
					qty_out          = EXCLUDED.qty_out,
					closing_qty      = EXCLUDED.closing_qty,
					unit_hpp         = EXCLUDED.unit_hpp,
					unit_price       = EXCLUDED.unit_price,
					valuation_hpp    = EXCLUDED.valuation_hpp,
					valuation_retail = EXCLUDED.valuation_retail,
					is_locked        = TRUE,
					created_by       = EXCLUDED.created_by,
					updated_at       = NOW()
			`,
				wc.TenantID, wc.EntityID, wc.BranchID, wc.OutletID, item.WarehouseID, item.KodeCabang,
				asOf, item.KodeProduk,
				item.OpeningQty, item.QtyIn, item.QtyOut, item.ClosingQty,
				item.UnitHPP, item.UnitPrice, item.ValuationHPP, item.ValuationRetail,
				truncateString(actor, 60),
			)
			if err != nil {
				return fmt.Errorf("upsert daily snapshot (%s): %w", item.KodeProduk, err)
			}
			totalQty += item.ClosingQty
			totalVal += item.ValuationHPP
		}
		_ = tenantID
		return nil
	})
	if err != nil {
		return nil, err
	}

	return &domain.DailyStockSnapshotResult{
		AsOfDate:    asOf,
		SavedRows:   len(report.Items),
		TotalQty:    totalQty,
		TotalValHPP: totalVal,
	}, nil
}
