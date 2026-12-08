package postgres

import (
	"context"
	"errors"
	"fmt"
	"math"
	"strings"

	"github.com/jackc/pgx/v5"

	"syspro-pos/backend/internal/database"
	"syspro-pos/backend/internal/domain"
)

func (r *BackofficeRepository) ListSCMOpnames(
	ctx context.Context,
	status string,
	warehouseID *int64,
	search string,
) ([]domain.SCMOpname, error) {
	where := []string{"1=1"}
	args := []any{}
	idx := 1

	if tf := domain.EffectiveTenantFilter(ctx); tf != nil {
		where = append(where, fmt.Sprintf("op.tenant_id = $%d", idx))
		args = append(args, *tf)
		idx++
	}
	if st := strings.ToUpper(strings.TrimSpace(status)); st != "" && st != "ALL" {
		where = append(where, fmt.Sprintf("UPPER(op.status) = $%d", idx))
		args = append(args, st)
		idx++
	}
	if warehouseID != nil && *warehouseID > 0 {
		where = append(where, fmt.Sprintf("op.warehouse_id = $%d", idx))
		args = append(args, *warehouseID)
		idx++
	}
	if q := strings.TrimSpace(search); q != "" {
		like := "%" + q + "%"
		where = append(where, fmt.Sprintf("(op.opname_no ILIKE $%d OR COALESCE(w.warehouse_name,'') ILIKE $%d OR COALESCE(op.notes,'') ILIKE $%d)", idx, idx, idx))
		args = append(args, like)
		idx++
	}

	rows, err := r.pool.Query(ctx, `
		SELECT
			op.opname_id, op.tenant_id, op.entity_id, COALESCE(e.entity_name, ''),
			op.branch_id, op.outlet_id, op.warehouse_id,
			COALESCE(w.warehouse_code, ''), COALESCE(w.warehouse_name, ''),
			COALESCE(o.outlet_code, w.warehouse_code, ''),
			op.opname_no, TO_CHAR(op.opname_date, 'YYYY-MM-DD'),
			COALESCE(op.opname_scope, 'FULL'),
			COALESCE(op.status, 'COUNTING'),
			COALESCE(op.blind_count, TRUE),
			op.filter_category, op.filter_classification, op.filter_supplier,
			COALESCE(op.total_items, 0), COALESCE(op.total_counted, 0), COALESCE(op.total_matched, 0),
			COALESCE(op.total_surplus_qty, 0)::float8, COALESCE(op.total_shortage_qty, 0)::float8,
			COALESCE(op.surplus_value, 0)::float8, COALESCE(op.shortage_value, 0)::float8,
			COALESCE(op.variance_value, 0)::float8,
			op.notes, op.created_by, op.counted_by,
			op.submitted_by, op.submitted_at,
			op.approved_by, op.posted_at,
			op.cancelled_by, op.cancelled_at, op.cancel_reason,
			op.created_at
		FROM public.t_scm_stock_opname op
		LEFT JOIN public.t_org_entity e ON e.entity_id = op.entity_id
		LEFT JOIN public.t_inv_warehouse w ON w.warehouse_id = op.warehouse_id
		LEFT JOIN public.t_org_outlet o ON o.outlet_id = w.outlet_id
		WHERE `+strings.Join(where, " AND ")+`
		ORDER BY op.created_at DESC, op.opname_id DESC
		LIMIT 200
	`, args...)
	if err != nil {
		return nil, fmt.Errorf("list t_scm_stock_opname: %w", err)
	}
	defer rows.Close()

	out := make([]domain.SCMOpname, 0)
	for rows.Next() {
		var op domain.SCMOpname
		if err := rows.Scan(
			&op.OpnameID, &op.TenantID, &op.EntityID, &op.EntityName,
			&op.BranchID, &op.OutletID, &op.WarehouseID,
			&op.WarehouseCode, &op.WarehouseName, &op.KodeCabang,
			&op.OpnameNo, &op.OpnameDate, &op.OpnameScope, &op.Status, &op.BlindCount,
			&op.FilterCategory, &op.FilterClassification, &op.FilterSupplier,
			&op.TotalItems, &op.TotalCounted, &op.TotalMatched,
			&op.TotalSurplusQty, &op.TotalShortageQty,
			&op.SurplusValue, &op.ShortageValue, &op.VarianceValue,
			&op.Notes, &op.CreatedBy, &op.CountedBy,
			&op.SubmittedBy, &op.SubmittedAt,
			&op.ApprovedBy, &op.PostedAt,
			&op.CancelledBy, &op.CancelledAt, &op.CancelReason,
			&op.CreatedAt,
		); err != nil {
			return nil, fmt.Errorf("scan t_scm_stock_opname: %w", err)
		}
		out = append(out, op)
	}
	return out, rows.Err()
}

func (r *BackofficeRepository) GetSCMOpname(ctx context.Context, opnameID int64) (*domain.SCMOpname, error) {
	list, err := r.ListSCMOpnames(ctx, "ALL", nil, "")
	if err != nil {
		return nil, err
	}
	var found *domain.SCMOpname
	for i := range list {
		if list[i].OpnameID == opnameID {
			found = &list[i]
			break
		}
	}
	if found == nil {
		return nil, domain.ErrNotFound
	}

	rows, err := r.pool.Query(ctx, `
		SELECT
			i.opname_item_id, i.opname_id, i.location_id, i.kode_produk,
			COALESCE(NULLIF(BTRIM(i.nama_produk), ''), p.nama_produk, i.kode_produk),
			COALESCE(NULLIF(BTRIM(i.kode_barcode), ''), BTRIM(p.kode_barcode), ''),
			COALESCE(NULLIF(BTRIM(i.category), ''), p.category, ''),
			COALESCE(NULLIF(BTRIM(i.stock_classification), ''), p.stock_classification, 'REGULAR'),
			COALESCE(NULLIF(BTRIM(i.kode_suplier), ''), p.kode_suplier, ''),
			COALESCE(NULLIF(BTRIM(i.satuan), ''), p.satuan, 'PCS'),
			i.batch_no,
			COALESCE(i.qty_system, 0)::float8,
			COALESCE(i.qty_counted, 0)::float8,
			COALESCE(i.qty_variance, 0)::float8,
			COALESCE(i.unit_cost_hpp, 0)::float8,
			COALESCE(i.variance_value, 0)::float8,
			COALESCE(i.is_counted, FALSE),
			i.reason, i.counted_by, i.counted_at
		FROM public.t_scm_stock_opname_item i
		LEFT JOIN public.t_produk p ON p.kode_produk = i.kode_produk
		WHERE i.opname_id = $1
		ORDER BY i.is_counted ASC, ABS(COALESCE(i.qty_variance, 0)) DESC, COALESCE(i.nama_produk, i.kode_produk) ASC
	`, opnameID)
	if err != nil {
		return nil, fmt.Errorf("query t_scm_stock_opname_item: %w", err)
	}
	defer rows.Close()

	items := make([]domain.SCMOpnameItem, 0)
	for rows.Next() {
		var it domain.SCMOpnameItem
		if err := rows.Scan(
			&it.OpnameItemID, &it.OpnameID, &it.LocationID, &it.KodeProduk,
			&it.NamaProduk, &it.KodeBarcode, &it.Category, &it.StockClassification,
			&it.KodeSuplier, &it.Satuan, &it.BatchNo,
			&it.QtySystem, &it.QtyCounted, &it.QtyVariance,
			&it.UnitCostHPP, &it.VarianceValue,
			&it.IsCounted, &it.Reason, &it.CountedBy, &it.CountedAt,
		); err != nil {
			return nil, fmt.Errorf("scan t_scm_stock_opname_item: %w", err)
		}
		items = append(items, it)
	}
	found.Items = items
	return found, rows.Err()
}

// CreateSCMOpname creates a new opname session and freezes the current system stock snapshot.
func (r *BackofficeRepository) CreateSCMOpname(ctx context.Context, in domain.SCMOpnameCreateInput, actor string) (*domain.SCMOpname, error) {
	if in.WarehouseID <= 0 {
		return nil, fmt.Errorf("%w: gudang opname wajib dipilih", domain.ErrInvalidInput)
	}
	if strings.TrimSpace(actor) == "" {
		actor = "SYSTEM"
	}
	opDate := resolveWIBDateString(in.OpnameDate)
	scope := strings.ToUpper(strings.TrimSpace(in.OpnameScope))
	switch scope {
	case "FULL", "CYCLE_FSN", "CYCLE_CATEGORY", "CYCLE_SUPPLIER", "CUSTOM":
	default:
		scope = "FULL"
	}

	catFilter := strings.TrimSpace(in.FilterCategory)
	clsFilter := ""
	if strings.TrimSpace(in.FilterClassification) != "" {
		clsFilter = domain.NormalizeStockClassification(in.FilterClassification)
	}
	supFilter := strings.ToUpper(strings.TrimSpace(in.FilterSupplier))

	customCodes := make([]string, 0, len(in.CustomProductCodes))
	for _, c := range in.CustomProductCodes {
		if t := strings.TrimSpace(c); t != "" {
			customCodes = append(customCodes, t)
		}
	}
	if scope == "CUSTOM" && len(customCodes) == 0 {
		return nil, fmt.Errorf("%w: pilih minimal 1 SKU untuk opname Custom", domain.ErrInvalidInput)
	}

	var newID int64
	err := database.WithTx(ctx, r.pool, pgx.TxOptions{}, func(tx pgx.Tx) error {
		wc, err := loadWarehouseOrgContext(ctx, tx, in.WarehouseID)
		if err != nil {
			return err
		}
		opNo, err := nextERPDocNo(ctx, tx, wc.TenantID, "OPN", "OPN")
		if err != nil {
			return fmt.Errorf("generate opname_no: %w", err)
		}

		if err := tx.QueryRow(ctx, `
			INSERT INTO public.t_scm_stock_opname (
				tenant_id, entity_id, branch_id, outlet_id, warehouse_id,
				opname_no, opname_date, opname_scope, status, blind_count,
				filter_category, filter_classification, filter_supplier,
				notes, created_by, created_at, updated_at
			)
			VALUES (
				$1, $2, $3, $4, $5,
				$6, $7::date, $8, 'COUNTING', $9,
				NULLIF($10, ''), NULLIF($11, ''), NULLIF($12, ''),
				NULLIF($13, ''), $14, NOW(), NOW()
			)
			RETURNING opname_id
		`,
			wc.TenantID, wc.EntityID, wc.BranchID, wc.OutletID, wc.WarehouseID,
			opNo, opDate, scope, in.BlindCount,
			catFilter, clsFilter, supFilter,
			strings.TrimSpace(in.Notes), truncateString(actor, 60),
		).Scan(&newID); err != nil {
			return fmt.Errorf("insert t_scm_stock_opname: %w", err)
		}

		// Freeze system stock snapshot for all matching SKUs in this warehouse
		tag, err := tx.Exec(ctx, `
			INSERT INTO public.t_scm_stock_opname_item (
				tenant_id, opname_id, kode_produk,
				nama_produk, kode_barcode, category, stock_classification, kode_suplier, satuan,
				qty_system, qty_counted, qty_variance, unit_cost_hpp, variance_value, is_counted
			)
			SELECT
				$1, $2, p.kode_produk,
				COALESCE(p.nama_produk, p.kode_produk),
				NULLIF(BTRIM(COALESCE(p.kode_barcode, '')), ''),
				NULLIF(BTRIM(COALESCE(p.category, '')), ''),
				COALESCE(NULLIF(BTRIM(p.stock_classification), ''), 'REGULAR'),
				NULLIF(UPPER(BTRIM(COALESCE(p.kode_suplier, ''))), ''),
				COALESCE(NULLIF(BTRIM(p.satuan), ''), 'PCS'),
				COALESCE(sl.qty_fisik, 0)::numeric,
				0,
				0,
				COALESCE(p.hpp, 0)::numeric,
				0,
				FALSE
			FROM public.t_produk p
			LEFT JOIN public.t_stok_lokasi sl
				ON sl.kode_produk = p.kode_produk
				AND (sl.warehouse_id = $3 OR LOWER(BTRIM(sl.kode_cabang)) = LOWER(BTRIM($4)))
			WHERE UPPER(BTRIM(COALESCE(p.status_aktif, 'Y'))) = 'Y'
			  AND (p.tenant_id IS NULL OR p.tenant_id = $1)
			  AND ($5 = '' OR LOWER(BTRIM(COALESCE(p.category, ''))) = LOWER($5))
			  AND ($6 = '' OR UPPER(COALESCE(NULLIF(BTRIM(p.stock_classification), ''), 'REGULAR')) = $6)
			  AND ($7 = '' OR UPPER(BTRIM(COALESCE(p.kode_suplier, ''))) = $7)
			  AND (cardinality($8::text[]) = 0 OR p.kode_produk = ANY($8::text[]))
			  AND ($9::boolean = TRUE OR COALESCE(sl.qty_fisik, 0) <> 0 OR cardinality($8::text[]) > 0)
		`,
			wc.TenantID, newID, wc.WarehouseID, wc.OutletCode,
			catFilter, clsFilter, supFilter, customCodes, in.IncludeZeroStock,
		)
		if err != nil {
			return fmt.Errorf("snapshot t_scm_stock_opname_item: %w", err)
		}
		if tag.RowsAffected() == 0 {
			return fmt.Errorf("%w: tidak ada SKU yang cocok dengan kriteria opname ini (aktifkan 'Sertakan Stok 0' bila gudang belum memiliki stok)", domain.ErrInvalidInput)
		}

		_, err = tx.Exec(ctx, `
			UPDATE public.t_scm_stock_opname
			SET total_items = $2, updated_at = NOW()
			WHERE opname_id = $1
		`, newID, tag.RowsAffected())
		return err
	})
	if err != nil {
		return nil, err
	}
	return r.GetSCMOpname(ctx, newID)
}

func recomputeOpnameHeaderTx(ctx context.Context, tx pgx.Tx, opnameID int64, actor string) error {
	_, err := tx.Exec(ctx, `
		WITH agg AS (
			SELECT
				COUNT(*)::int AS total_items,
				COUNT(*) FILTER (WHERE is_counted IS TRUE)::int AS total_counted,
				COUNT(*) FILTER (WHERE is_counted IS TRUE AND qty_variance = 0)::int AS total_matched,
				COALESCE(SUM(CASE WHEN is_counted IS TRUE AND qty_variance > 0 THEN qty_variance ELSE 0 END), 0) AS surplus_qty,
				COALESCE(SUM(CASE WHEN is_counted IS TRUE AND qty_variance < 0 THEN ABS(qty_variance) ELSE 0 END), 0) AS shortage_qty,
				COALESCE(SUM(CASE WHEN is_counted IS TRUE AND variance_value > 0 THEN variance_value ELSE 0 END), 0) AS surplus_val,
				COALESCE(SUM(CASE WHEN is_counted IS TRUE AND variance_value < 0 THEN ABS(variance_value) ELSE 0 END), 0) AS shortage_val,
				COALESCE(SUM(CASE WHEN is_counted IS TRUE THEN variance_value ELSE 0 END), 0) AS net_val
			FROM public.t_scm_stock_opname_item
			WHERE opname_id = $1
		)
		UPDATE public.t_scm_stock_opname op
		SET total_items        = agg.total_items,
		    total_counted      = agg.total_counted,
		    total_matched      = agg.total_matched,
		    total_surplus_qty  = agg.surplus_qty,
		    total_shortage_qty = agg.shortage_qty,
		    surplus_value      = agg.surplus_val,
		    shortage_value     = agg.shortage_val,
		    variance_value     = agg.net_val,
		    counted_by         = COALESCE(NULLIF($2, ''), op.counted_by),
		    updated_at         = NOW()
		FROM agg
		WHERE op.opname_id = $1
	`, opnameID, truncateString(actor, 60))
	return err
}

// SaveSCMOpnameCounts saves physical count updates (supports set & barcode increment modes).
func (r *BackofficeRepository) SaveSCMOpnameCounts(
	ctx context.Context,
	opnameID int64,
	in domain.SCMOpnameSaveCountsInput,
	actor string,
) (*domain.SCMOpname, error) {
	if len(in.Items) == 0 {
		return nil, fmt.Errorf("%w: tidak ada baris hitung yang dikirim", domain.ErrInvalidInput)
	}
	err := database.WithTx(ctx, r.pool, pgx.TxOptions{}, func(tx pgx.Tx) error {
		var status string
		var tenantID int64
		if err := tx.QueryRow(ctx, `SELECT status, tenant_id FROM public.t_scm_stock_opname WHERE opname_id = $1 FOR UPDATE`, opnameID).Scan(&status, &tenantID); err != nil {
			if errors.Is(err, pgx.ErrNoRows) {
				return domain.ErrNotFound
			}
			return err
		}
		if tf := domain.EffectiveTenantFilter(ctx); tf != nil && *tf != tenantID {
			return domain.ErrForbidden
		}
		if status != "COUNTING" && status != "SUBMITTED" {
			return fmt.Errorf("%w: sesi opname berstatus %s tidak dapat diubah lagi", domain.ErrInvalidInput, status)
		}

		for _, ln := range in.Items {
			code := strings.TrimSpace(ln.KodeProduk)
			if code == "" {
				continue
			}
			isCounted := true
			if ln.IsCounted != nil {
				isCounted = *ln.IsCounted
			}
			mode := strings.ToLower(strings.TrimSpace(ln.Mode))
			if mode == "increment" {
				delta := ln.Delta
				if delta == 0 {
					delta = ln.QtyCounted
				}
				_, err := tx.Exec(ctx, `
					UPDATE public.t_scm_stock_opname_item
					SET qty_counted    = GREATEST(0, CASE WHEN is_counted THEN qty_counted ELSE 0 END + $3),
					    qty_variance   = GREATEST(0, CASE WHEN is_counted THEN qty_counted ELSE 0 END + $3) - qty_system,
					    variance_value = ROUND(((GREATEST(0, CASE WHEN is_counted THEN qty_counted ELSE 0 END + $3) - qty_system) * unit_cost_hpp)::numeric, 2),
					    is_counted     = TRUE,
					    reason         = CASE WHEN $4 <> '' THEN $4 ELSE reason END,
					    counted_by     = $5,
					    counted_at     = NOW()
					WHERE opname_id = $1
					  AND (kode_produk = $2 OR LOWER(BTRIM(COALESCE(kode_barcode, ''))) = LOWER($2))
				`, opnameID, code, delta, strings.TrimSpace(ln.Reason), truncateString(actor, 60))
				if err != nil {
					return fmt.Errorf("increment opname count (%s): %w", code, err)
				}
			} else {
				qty := math.Max(0, ln.QtyCounted)
				_, err := tx.Exec(ctx, `
					UPDATE public.t_scm_stock_opname_item
					SET qty_counted    = $3,
					    qty_variance   = CASE WHEN $4 THEN ($3 - qty_system) ELSE 0 END,
					    variance_value = CASE WHEN $4 THEN ROUND((($3 - qty_system) * unit_cost_hpp)::numeric, 2) ELSE 0 END,
					    is_counted     = $4,
					    reason         = CASE WHEN $5 <> '' THEN $5 ELSE reason END,
					    counted_by     = $6,
					    counted_at     = CASE WHEN $4 THEN NOW() ELSE NULL END
					WHERE opname_id = $1 AND kode_produk = $2
				`, opnameID, code, qty, isCounted, strings.TrimSpace(ln.Reason), truncateString(actor, 60))
				if err != nil {
					return fmt.Errorf("save opname count (%s): %w", code, err)
				}
			}
		}

		return recomputeOpnameHeaderTx(ctx, tx, opnameID, actor)
	})
	if err != nil {
		return nil, err
	}
	return r.GetSCMOpname(ctx, opnameID)
}

func (r *BackofficeRepository) SubmitSCMOpname(ctx context.Context, opnameID int64, actor string) (*domain.SCMOpname, error) {
	err := database.WithTx(ctx, r.pool, pgx.TxOptions{}, func(tx pgx.Tx) error {
		var status string
		var tenantID int64
		var counted int
		if err := tx.QueryRow(ctx, `
			SELECT status, tenant_id, COALESCE(total_counted, 0)
			FROM public.t_scm_stock_opname WHERE opname_id = $1 FOR UPDATE
		`, opnameID).Scan(&status, &tenantID, &counted); err != nil {
			if errors.Is(err, pgx.ErrNoRows) {
				return domain.ErrNotFound
			}
			return err
		}
		if tf := domain.EffectiveTenantFilter(ctx); tf != nil && *tf != tenantID {
			return domain.ErrForbidden
		}
		if status != "COUNTING" {
			return fmt.Errorf("%w: hanya opname berstatus COUNTING yang dapat diajukan ke Review", domain.ErrInvalidInput)
		}
		if counted <= 0 {
			return fmt.Errorf("%w: belum ada 1 pun SKU yang dihitung fisiknya", domain.ErrInvalidInput)
		}
		if err := recomputeOpnameHeaderTx(ctx, tx, opnameID, actor); err != nil {
			return err
		}
		_, err := tx.Exec(ctx, `
			UPDATE public.t_scm_stock_opname
			SET status = 'SUBMITTED', submitted_by = $2, submitted_at = NOW(), updated_at = NOW()
			WHERE opname_id = $1
		`, opnameID, truncateString(actor, 60))
		return err
	})
	if err != nil {
		return nil, err
	}
	return r.GetSCMOpname(ctx, opnameID)
}

// PostSCMOpname atomically reconciles all counted variances into t_inv_stock_on_hand, t_stok_lokasi, and t_stok_histori.
func (r *BackofficeRepository) PostSCMOpname(ctx context.Context, opnameID int64, actor string) (*domain.SCMOpname, error) {
	var whID int64
	var opDate string
	err := database.WithTx(ctx, r.pool, pgx.TxOptions{}, func(tx pgx.Tx) error {
		var status, opNo string
		var tenantID int64
		if err := tx.QueryRow(ctx, `
			SELECT status, tenant_id, warehouse_id, opname_no, TO_CHAR(opname_date, 'YYYY-MM-DD')
			FROM public.t_scm_stock_opname WHERE opname_id = $1 FOR UPDATE
		`, opnameID).Scan(&status, &tenantID, &whID, &opNo, &opDate); err != nil {
			if errors.Is(err, pgx.ErrNoRows) {
				return domain.ErrNotFound
			}
			return err
		}
		if tf := domain.EffectiveTenantFilter(ctx); tf != nil && *tf != tenantID {
			return domain.ErrForbidden
		}
		if status != "COUNTING" && status != "SUBMITTED" {
			return fmt.Errorf("%w: opname berstatus %s tidak dapat diposting", domain.ErrInvalidInput, status)
		}

		wc, err := loadWarehouseOrgContext(ctx, tx, whID)
		if err != nil {
			return err
		}
		// Allow opname adjustment to reconcile down to 0 even if warehouse normally blocks negative sales
		wc.AllowNegStock = true

		rows, err := tx.Query(ctx, `
			SELECT kode_produk, location_id, COALESCE(batch_no, ''),
			       COALESCE(qty_variance, 0)::float8, COALESCE(unit_cost_hpp, 0)::float8,
			       COALESCE(reason, '')
			FROM public.t_scm_stock_opname_item
			WHERE opname_id = $1 AND is_counted IS TRUE AND COALESCE(qty_variance, 0) <> 0
		`, opnameID)
		if err != nil {
			return err
		}
		type adjLine struct {
			code   string
			locID  *int64
			batch  string
			delta  float64
			hpp    float64
			reason string
		}
		var adjs []adjLine
		for rows.Next() {
			var a adjLine
			if err := rows.Scan(&a.code, &a.locID, &a.batch, &a.delta, &a.hpp, &a.reason); err != nil {
				rows.Close()
				return err
			}
			adjs = append(adjs, a)
		}
		rows.Close()

		for _, a := range adjs {
			remark := fmt.Sprintf("Stock Opname %s", opNo)
			if strings.TrimSpace(a.reason) != "" {
				remark += " (" + strings.TrimSpace(a.reason) + ")"
			}
			if err := applyWarehouseStockDelta(
				ctx, tx, wc, a.locID, a.code, a.batch, nil,
				a.delta, a.hpp, opNo, remark,
			); err != nil {
				return err
			}
		}

		if err := recomputeOpnameHeaderTx(ctx, tx, opnameID, actor); err != nil {
			return err
		}
		_, err = tx.Exec(ctx, `
			UPDATE public.t_scm_stock_opname
			SET status = 'POSTED', approved_by = $2, posted_at = NOW(), updated_at = NOW()
			WHERE opname_id = $1
		`, opnameID, truncateString(actor, 60))
		return err
	})
	if err != nil {
		return nil, err
	}

	// Best-effort refresh daily snapshot for opname date so Daily Stock matches posted opname
	_, _ = r.FreezeDailyStockSnapshot(ctx, domain.DailyStockSnapshotInput{
		AsOfDate:    opDate,
		WarehouseID: &whID,
	}, actor)

	return r.GetSCMOpname(ctx, opnameID)
}

func (r *BackofficeRepository) CancelSCMOpname(ctx context.Context, opnameID int64, reason, actor string) (*domain.SCMOpname, error) {
	err := database.WithTx(ctx, r.pool, pgx.TxOptions{}, func(tx pgx.Tx) error {
		var status string
		var tenantID int64
		if err := tx.QueryRow(ctx, `SELECT status, tenant_id FROM public.t_scm_stock_opname WHERE opname_id = $1 FOR UPDATE`, opnameID).Scan(&status, &tenantID); err != nil {
			if errors.Is(err, pgx.ErrNoRows) {
				return domain.ErrNotFound
			}
			return err
		}
		if tf := domain.EffectiveTenantFilter(ctx); tf != nil && *tf != tenantID {
			return domain.ErrForbidden
		}
		if status == "POSTED" {
			return fmt.Errorf("%w: opname yang sudah POSTED tidak dapat dibatalkan", domain.ErrInvalidInput)
		}
		_, err := tx.Exec(ctx, `
			UPDATE public.t_scm_stock_opname
			SET status = 'CANCELLED', cancelled_by = $2, cancelled_at = NOW(),
			    cancel_reason = NULLIF($3, ''), updated_at = NOW()
			WHERE opname_id = $1
		`, opnameID, truncateString(actor, 60), strings.TrimSpace(reason))
		return err
	})
	if err != nil {
		return nil, err
	}
	return r.GetSCMOpname(ctx, opnameID)
}
