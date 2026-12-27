package postgres

import (
	"context"
	"errors"
	"fmt"
	"math"
	"strings"
	"time"

	"github.com/jackc/pgx/v5"

	"syspro-pos/backend/internal/database"
	"syspro-pos/backend/internal/domain"
	"syspro-pos/backend/internal/service"
)

// --- Warehouse Governance ---

func (r *ERPCoreDNARepository) ListWarehouseGovernance(ctx context.Context) ([]domain.WarehouseGovernanceItem, error) {
	where := []string{"1=1"}
	args := []any{}
	if tf := domain.EffectiveTenantFilter(ctx); tf != nil {
		args = append(args, *tf)
		where = append(where, fmt.Sprintf("COALESCE(w.tenant_id, 1) = $%d", len(args)))
	}

	rows, err := r.db.Query(ctx, `
		SELECT
			w.warehouse_id, w.entity_id, COALESCE(e.entity_name, ''), COALESCE(b.branch_name, ''),
			w.warehouse_code, w.warehouse_name, COALESCE(w.warehouse_type, 'STORE_STOCK'), COALESCE(w.is_active, TRUE),
			w.is_mrp_nettable, w.is_production_floor, w.is_goods_in_transit, w.is_consignment,
			COALESCE(w.partner_code, ''), COALESCE(w.project_code, ''),
			COALESCE(st.sku_cnt, 0), COALESCE(st.total_qty, 0)::float8
		FROM public.t_inv_warehouse w
		LEFT JOIN public.t_org_entity e ON e.entity_id = w.entity_id
		LEFT JOIN public.t_org_branch b ON b.branch_id = w.branch_id
		LEFT JOIN LATERAL (
			SELECT COUNT(DISTINCT s.kode_produk)::int AS sku_cnt, SUM(COALESCE(s.qty_on_hand, 0)) AS total_qty
			FROM public.t_inv_stock_on_hand s
			WHERE s.warehouse_id = w.warehouse_id AND COALESCE(s.qty_on_hand, 0) > 0
		) st ON TRUE
		WHERE `+strings.Join(where, " AND ")+`
		ORDER BY w.warehouse_id ASC`, args...)
	if err != nil {
		return nil, fmt.Errorf("list warehouse governance: %w", err)
	}
	defer rows.Close()

	out := make([]domain.WarehouseGovernanceItem, 0)
	for rows.Next() {
		var d domain.WarehouseGovernanceItem
		if err := rows.Scan(
			&d.WarehouseID, &d.EntityID, &d.EntityName, &d.BranchName,
			&d.WarehouseCode, &d.WarehouseName, &d.WarehouseType, &d.IsActive,
			&d.IsMRPNettable, &d.IsProductionFloor, &d.IsGoodsInTransit, &d.IsConsignment,
			&d.PartnerCode, &d.ProjectCode, &d.ActiveSKUCount, &d.TotalStockQty,
		); err != nil {
			return nil, err
		}
		out = append(out, d)
	}
	return out, rows.Err()
}

func (r *ERPCoreDNARepository) UpdateWarehouseGovernance(ctx context.Context, warehouseID int64, in domain.WarehouseGovernanceUpdateInput, actor string) (*domain.WarehouseGovernanceItem, error) {
	tID := dnaTenantWriteID(ctx)
	ct, err := r.db.Exec(ctx, `
		UPDATE public.t_inv_warehouse
		SET is_mrp_nettable = $2, is_production_floor = $3, is_goods_in_transit = $4,
		    is_consignment = $5, partner_code = $6, project_code = $7,
		    updated_by = $8, updated_at = NOW()
		WHERE warehouse_id = $1 AND COALESCE(tenant_id, 1) = $9`,
		warehouseID, in.IsMRPNettable, in.IsProductionFloor, in.IsGoodsInTransit,
		in.IsConsignment, in.PartnerCode, in.ProjectCode, actor, tID,
	)
	if err != nil {
		return nil, err
	}
	if ct.RowsAffected() == 0 {
		return nil, domain.ErrNotFound
	}
	list, err := r.ListWarehouseGovernance(ctx)
	if err != nil {
		return nil, err
	}
	for i := range list {
		if list[i].WarehouseID == warehouseID {
			return &list[i], nil
		}
	}
	return nil, domain.ErrNotFound
}

// --- WMS Assembly / Disassembly ---

func (r *ERPCoreDNARepository) ListWMSAssemblies(ctx context.Context, warehouseID *int64) ([]domain.WMSAssembly, error) {
	where := []string{"1=1"}
	args := []any{}
	if tf := domain.EffectiveTenantFilter(ctx); tf != nil {
		args = append(args, *tf)
		where = append(where, fmt.Sprintf("a.tenant_id = $%d", len(args)))
	}
	if warehouseID != nil && *warehouseID > 0 {
		args = append(args, *warehouseID)
		where = append(where, fmt.Sprintf("a.warehouse_id = $%d", len(args)))
	}

	rows, err := r.db.Query(ctx, `
		SELECT
			a.assembly_id, a.assembly_no, a.tenant_id, a.entity_id, a.warehouse_id, COALESCE(w.warehouse_name, ''),
			a.location_id, a.assembly_type, TO_CHAR(a.assembly_date, 'YYYY-MM-DD'),
			a.parent_kode_produk, a.parent_nama_produk, a.qty_parent::float8, a.unit_cost::float8, a.total_cost::float8,
			a.status, COALESCE(a.notes, ''), COALESCE(a.posted_by, ''), a.posted_at, COALESCE(a.created_by, ''), a.created_at
		FROM public.t_wms_assembly a
		LEFT JOIN public.t_inv_warehouse w ON w.warehouse_id = a.warehouse_id
		WHERE `+strings.Join(where, " AND ")+`
		ORDER BY a.assembly_id DESC
		LIMIT 200`, args...)
	if err != nil {
		return nil, err
	}
	defer rows.Close()

	out := make([]domain.WMSAssembly, 0)
	for rows.Next() {
		var d domain.WMSAssembly
		if err := rows.Scan(
			&d.AssemblyID, &d.AssemblyNo, &d.TenantID, &d.EntityID, &d.WarehouseID, &d.WarehouseName,
			&d.LocationID, &d.AssemblyType, &d.AssemblyDate,
			&d.ParentKodeProduk, &d.ParentNamaProduk, &d.QtyParent, &d.UnitCost, &d.TotalCost,
			&d.Status, &d.Notes, &d.PostedBy, &d.PostedAt, &d.CreatedBy, &d.CreatedAt,
		); err != nil {
			return nil, err
		}
		out = append(out, d)
	}
	return out, rows.Err()
}

func (r *ERPCoreDNARepository) GetWMSAssembly(ctx context.Context, assemblyID int64) (*domain.WMSAssembly, error) {
	var d domain.WMSAssembly
	where := "a.assembly_id = $1"
	args := []any{assemblyID}
	if tf := domain.EffectiveTenantFilter(ctx); tf != nil {
		args = append(args, *tf)
		where += " AND a.tenant_id = $2"
	}
	err := r.db.QueryRow(ctx, `
		SELECT
			a.assembly_id, a.assembly_no, a.tenant_id, a.entity_id, a.warehouse_id, COALESCE(w.warehouse_name, ''),
			a.location_id, a.assembly_type, TO_CHAR(a.assembly_date, 'YYYY-MM-DD'),
			a.parent_kode_produk, a.parent_nama_produk, a.qty_parent::float8, a.unit_cost::float8, a.total_cost::float8,
			a.status, COALESCE(a.notes, ''), COALESCE(a.posted_by, ''), a.posted_at, COALESCE(a.created_by, ''), a.created_at
		FROM public.t_wms_assembly a
		LEFT JOIN public.t_inv_warehouse w ON w.warehouse_id = a.warehouse_id
		WHERE `+where, args...).Scan(
		&d.AssemblyID, &d.AssemblyNo, &d.TenantID, &d.EntityID, &d.WarehouseID, &d.WarehouseName,
		&d.LocationID, &d.AssemblyType, &d.AssemblyDate,
		&d.ParentKodeProduk, &d.ParentNamaProduk, &d.QtyParent, &d.UnitCost, &d.TotalCost,
		&d.Status, &d.Notes, &d.PostedBy, &d.PostedAt, &d.CreatedBy, &d.CreatedAt,
	)
	if errors.Is(err, pgx.ErrNoRows) {
		return nil, domain.ErrNotFound
	}
	if err != nil {
		return nil, err
	}

	rows, err := r.db.Query(ctx, `
		SELECT item_id, assembly_id, seq, component_kode_produk, component_nama_produk,
		       qty_per_parent::float8, scrap_pct::float8, total_qty::float8, unit_cost::float8, total_cost::float8,
		       source_location_id, batch_no
		FROM public.t_wms_assembly_item
		WHERE assembly_id = $1
		ORDER BY seq ASC, item_id ASC`, assemblyID)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	d.Items = make([]domain.WMSAssemblyItem, 0)
	for rows.Next() {
		var it domain.WMSAssemblyItem
		if err := rows.Scan(&it.ItemID, &it.AssemblyID, &it.Seq, &it.ComponentKodeProduk, &it.ComponentNamaProduk,
			&it.QtyPerParent, &it.ScrapPct, &it.TotalQty, &it.UnitCost, &it.TotalCost, &it.SourceLocationID, &it.BatchNo); err != nil {
			return nil, err
		}
		d.Items = append(d.Items, it)
	}
	return &d, rows.Err()
}

func (r *ERPCoreDNARepository) CreateWMSAssembly(ctx context.Context, in domain.WMSAssemblyCreateInput, actor string) (*domain.WMSAssembly, error) {
	tID := dnaTenantWriteID(ctx)
	var newID int64

	err := database.WithTx(ctx, r.db, pgx.TxOptions{}, func(tx pgx.Tx) error {
		var entID int64
		if err := tx.QueryRow(ctx, `SELECT COALESCE(entity_id, 1) FROM public.t_inv_warehouse WHERE warehouse_id = $1 AND COALESCE(tenant_id, 1) = $2`, in.WarehouseID, tID).Scan(&entID); err != nil {
			return fmt.Errorf("%w: gudang tidak ditemukan", domain.ErrNotFound)
		}
		var parentName string
		_ = tx.QueryRow(ctx, `SELECT COALESCE(nama_produk, kode_produk) FROM public.t_produk WHERE UPPER(BTRIM(kode_produk)) = UPPER($1) LIMIT 1`, in.ParentKodeProduk).Scan(&parentName)
		if parentName == "" {
			parentName = in.ParentKodeProduk
		}

		unitCosts := make(map[string]float64, len(in.Items))
		compNames := make(map[string]string, len(in.Items))
		for _, it := range in.Items {
			sku := strings.ToUpper(strings.TrimSpace(it.ComponentKodeProduk))
			if sku == "" {
				continue
			}
			var avgCost float64
			var hpp float64
			var nm string
			_ = tx.QueryRow(ctx, `SELECT COALESCE(AVG(NULLIF(avg_cost,0)), 0)::float8 FROM public.t_inv_stock_on_hand WHERE warehouse_id = $1 AND UPPER(BTRIM(kode_produk)) = $2`, in.WarehouseID, sku).Scan(&avgCost)
			_ = tx.QueryRow(ctx, `SELECT COALESCE(hpp, 0)::float8, COALESCE(nama_produk, kode_produk) FROM public.t_produk WHERE UPPER(BTRIM(kode_produk)) = $1 LIMIT 1`, sku).Scan(&hpp, &nm)
			if avgCost > 0 {
				unitCosts[sku] = avgCost
			} else {
				unitCosts[sku] = hpp
			}
			if nm == "" {
				nm = sku
			}
			compNames[sku] = nm
		}

		items, totalCost, parentUnit := service.ComputeAssemblyTotals(in.QtyParent, in.Items, unitCosts)
		if len(items) == 0 {
			return fmt.Errorf("%w: minimal 1 komponen valid diperlukan", domain.ErrInvalidInput)
		}
		asmNo, err := nextERPDocNo(ctx, tx, tID, "ASM", "ASM")
		if err != nil {
			return err
		}
		asmDate := strings.TrimSpace(in.AssemblyDate)
		if asmDate == "" {
			asmDate = time.Now().Format("2006-01-02")
		}
		if err := tx.QueryRow(ctx, `
			INSERT INTO public.t_wms_assembly (
				assembly_no, tenant_id, entity_id, warehouse_id, location_id, assembly_type, assembly_date,
				parent_kode_produk, parent_nama_produk, qty_parent, unit_cost, total_cost, status, notes, created_by
			) VALUES ($1,$2,$3,$4,$5,$6,$7::date,$8,$9,$10,$11,$12,'DRAFT',NULLIF($13,''),$14)
			RETURNING assembly_id`,
			asmNo, tID, entID, in.WarehouseID, in.LocationID, in.AssemblyType, asmDate,
			in.ParentKodeProduk, parentName, in.QtyParent, parentUnit, totalCost, in.Notes, actor,
		).Scan(&newID); err != nil {
			return err
		}

		for _, it := range items {
			if _, err := tx.Exec(ctx, `
				INSERT INTO public.t_wms_assembly_item (
					assembly_id, seq, component_kode_produk, component_nama_produk,
					qty_per_parent, scrap_pct, total_qty, unit_cost, total_cost, source_location_id, batch_no
				) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11)`,
				newID, it.Seq, it.ComponentKodeProduk, compNames[it.ComponentKodeProduk],
				it.QtyPerParent, it.ScrapPct, it.TotalQty, it.UnitCost, it.TotalCost, it.SourceLocationID, it.BatchNo,
			); err != nil {
				return err
			}
		}
		return nil
	})
	if err != nil {
		return nil, err
	}
	return r.GetWMSAssembly(ctx, newID)
}

func adjustStockAndLotTx(ctx context.Context, tx pgx.Tx, tenantID, entityID, whID int64, locID *int64, sku, batchNo string, deltaQty, unitCost float64) error {
	// Critical: t_inv_stock_on_hand has no matching unique index for ON CONFLICT -> SELECT FOR UPDATE then UPDATE/INSERT
	var stockID int64
	var curQty, curCost float64
	err := tx.QueryRow(ctx, `
		SELECT stock_id, COALESCE(qty_on_hand, 0)::float8, COALESCE(avg_cost, 0)::float8
		FROM public.t_inv_stock_on_hand
		WHERE warehouse_id = $1
		  AND COALESCE(location_id, 0) = COALESCE($2::bigint, 0)
		  AND UPPER(BTRIM(COALESCE(kode_produk, ''))) = UPPER($3)
		  AND COALESCE(batch_no, '') = COALESCE($4, '')
		LIMIT 1 FOR UPDATE`, whID, locID, sku, batchNo).Scan(&stockID, &curQty, &curCost)

	if errors.Is(err, pgx.ErrNoRows) {
		newQty := curQty + deltaQty
		if _, err := tx.Exec(ctx, `
			INSERT INTO public.t_inv_stock_on_hand (
				tenant_id, entity_id, warehouse_id, location_id, kode_produk, batch_no,
				qty_on_hand, qty_reserved, avg_cost, updated_at
			) VALUES ($1,$2,$3,$4,$5,$6,$7,0,$8,NOW())`,
			tenantID, entityID, whID, locID, sku, batchNo, newQty, unitCost,
		); err != nil {
			return err
		}
	} else if err != nil {
		return err
	} else {
		newQty := curQty + deltaQty
		newCost := curCost
		if deltaQty > 0 && unitCost > 0 && newQty > 0 {
			newCost = math.Round(((math.Max(curQty, 0)*curCost)+(deltaQty*unitCost))/math.Max(newQty, 1)*100) / 100
		}
		if _, err := tx.Exec(ctx, `
			UPDATE public.t_inv_stock_on_hand
			SET qty_on_hand = $2, avg_cost = $3, updated_at = NOW()
			WHERE stock_id = $1`, stockID, newQty, newCost); err != nil {
			return err
		}
	}

	// Sync t_wms_stock_lot (has unique index uq_wms_stock_lot_key)
	_, err = tx.Exec(ctx, `
		INSERT INTO public.t_wms_stock_lot (
			tenant_id, entity_id, warehouse_id, location_id, kode_produk, batch_no,
			qc_status, qty_on_hand, qty_reserved, unit_cost, received_at, updated_at
		) VALUES ($1,$2,$3,$4,$5,$6,'AVAILABLE',$7,0,$8,NOW(),NOW())
		ON CONFLICT (tenant_id, warehouse_id, COALESCE(location_id, 0), kode_produk, batch_no) DO UPDATE
		SET qty_on_hand = public.t_wms_stock_lot.qty_on_hand + EXCLUDED.qty_on_hand,
		    unit_cost = CASE WHEN EXCLUDED.qty_on_hand > 0 AND EXCLUDED.unit_cost > 0 THEN EXCLUDED.unit_cost ELSE public.t_wms_stock_lot.unit_cost END,
		    updated_at = NOW()`,
		tenantID, entityID, whID, locID, sku, batchNo, deltaQty, unitCost)
	return err
}

func (r *ERPCoreDNARepository) PostWMSAssembly(ctx context.Context, assemblyID int64, actor string) (*domain.WMSAssembly, error) {
	tID := dnaTenantWriteID(ctx)
	err := database.WithTx(ctx, r.db, pgx.TxOptions{}, func(tx pgx.Tx) error {
		var entID, whID int64
		var locID *int64
		var asmType, status, parentSKU string
		var qtyParent, unitCost float64
		err := tx.QueryRow(ctx, `
			SELECT entity_id, warehouse_id, location_id, assembly_type, status, parent_kode_produk, qty_parent::float8, unit_cost::float8
			FROM public.t_wms_assembly
			WHERE assembly_id = $1 AND tenant_id = $2
			FOR UPDATE`, assemblyID, tID).Scan(&entID, &whID, &locID, &asmType, &status, &parentSKU, &qtyParent, &unitCost)
		if errors.Is(err, pgx.ErrNoRows) {
			return domain.ErrNotFound
		}
		if err != nil {
			return err
		}
		if status != "DRAFT" {
			return fmt.Errorf("%w: dokumen assembly berstatus %s tidak dapat diposting", domain.ErrInvalidInput, status)
		}

		rows, err := tx.Query(ctx, `
			SELECT component_kode_produk, total_qty::float8, unit_cost::float8, source_location_id, batch_no
			FROM public.t_wms_assembly_item WHERE assembly_id = $1 ORDER BY seq ASC`, assemblyID)
		if err != nil {
			return err
		}
		type compRow struct {
			sku     string
			qty     float64
			cost    float64
			locID   *int64
			batchNo string
		}
		comps := make([]compRow, 0)
		for rows.Next() {
			var c compRow
			if err := rows.Scan(&c.sku, &c.qty, &c.cost, &c.locID, &c.batchNo); err != nil {
				rows.Close()
				return err
			}
			comps = append(comps, c)
		}
		rows.Close()

		sign := 1.0
		if asmType == "DISASSEMBLY" {
			sign = -1.0
		}
		// ASSEMBLY: parent +qty, components -qty | DISASSEMBLY: parent -qty, components +qty
		if err := adjustStockAndLotTx(ctx, tx, tID, entID, whID, locID, parentSKU, "", sign*qtyParent, unitCost); err != nil {
			return err
		}
		for _, c := range comps {
			useLoc := c.locID
			if useLoc == nil {
				useLoc = locID
			}
			if err := adjustStockAndLotTx(ctx, tx, tID, entID, whID, useLoc, c.sku, c.batchNo, -sign*c.qty, c.cost); err != nil {
				return err
			}
		}

		_, err = tx.Exec(ctx, `
			UPDATE public.t_wms_assembly
			SET status = 'POSTED', posted_by = $2, posted_at = NOW(), updated_at = NOW()
			WHERE assembly_id = $1`, assemblyID, actor)
		return err
	})
	if err != nil {
		return nil, err
	}
	return r.GetWMSAssembly(ctx, assemblyID)
}

// --- Standard Cost Review & Rollup (SCT) ---

func (r *ERPCoreDNARepository) ListStdCostRuns(ctx context.Context, entityID *int64) ([]domain.FinStdCostRun, error) {
	where := []string{"1=1"}
	args := []any{}
	if tf := domain.EffectiveTenantFilter(ctx); tf != nil {
		args = append(args, *tf)
		where = append(where, fmt.Sprintf("tenant_id = $%d", len(args)))
	}
	if entityID != nil && *entityID > 0 {
		args = append(args, *entityID)
		where = append(where, fmt.Sprintf("entity_id = $%d", len(args)))
	}

	rows, err := r.db.Query(ctx, `
		SELECT run_id, run_no, tenant_id, entity_id, run_name, lookback_days, deviation_threshold_pct::float8,
		       status, total_items, high_variance_items, total_reval_impact::float8, journal_id,
		       COALESCE(notes, ''), COALESCE(posted_by, ''), posted_at, COALESCE(created_by, ''), created_at
		FROM public.t_fin_std_cost_run
		WHERE `+strings.Join(where, " AND ")+`
		ORDER BY run_id DESC LIMIT 100`, args...)
	if err != nil {
		return nil, err
	}
	defer rows.Close()

	out := make([]domain.FinStdCostRun, 0)
	for rows.Next() {
		var d domain.FinStdCostRun
		if err := rows.Scan(
			&d.RunID, &d.RunNo, &d.TenantID, &d.EntityID, &d.RunName, &d.LookbackDays, &d.DeviationThresholdPct,
			&d.Status, &d.TotalItems, &d.HighVarianceItems, &d.TotalRevalImpact, &d.JournalID,
			&d.Notes, &d.PostedBy, &d.PostedAt, &d.CreatedBy, &d.CreatedAt,
		); err != nil {
			return nil, err
		}
		out = append(out, d)
	}
	return out, rows.Err()
}

func (r *ERPCoreDNARepository) GetStdCostRun(ctx context.Context, runID int64) (*domain.FinStdCostRun, error) {
	where := "run_id = $1"
	args := []any{runID}
	if tf := domain.EffectiveTenantFilter(ctx); tf != nil {
		args = append(args, *tf)
		where += " AND tenant_id = $2"
	}
	var d domain.FinStdCostRun
	err := r.db.QueryRow(ctx, `
		SELECT run_id, run_no, tenant_id, entity_id, run_name, lookback_days, deviation_threshold_pct::float8,
		       status, total_items, high_variance_items, total_reval_impact::float8, journal_id,
		       COALESCE(notes, ''), COALESCE(posted_by, ''), posted_at, COALESCE(created_by, ''), created_at
		FROM public.t_fin_std_cost_run
		WHERE `+where, args...).Scan(
		&d.RunID, &d.RunNo, &d.TenantID, &d.EntityID, &d.RunName, &d.LookbackDays, &d.DeviationThresholdPct,
		&d.Status, &d.TotalItems, &d.HighVarianceItems, &d.TotalRevalImpact, &d.JournalID,
		&d.Notes, &d.PostedBy, &d.PostedAt, &d.CreatedBy, &d.CreatedAt,
	)
	if errors.Is(err, pgx.ErrNoRows) {
		return nil, domain.ErrNotFound
	}
	if err != nil {
		return nil, err
	}

	rows, err := r.db.Query(ctx, `
		SELECT item_id, run_id, kode_produk, nama_produk, product_line_code,
		       qty_on_hand::float8, qty_hist::float8, amt_hist::float8, current_cost::float8, calc_cost::float8,
		       deviation_pct::float8, variance_flag, decision, final_cost::float8, reval_impact::float8,
		       COALESCE(override_reason, ''), source_note
		FROM public.t_fin_std_cost_item
		WHERE run_id = $1
		ORDER BY CASE variance_flag WHEN 'HIGH_VARIANCE' THEN 1 WHEN 'NORMAL' THEN 2 ELSE 3 END, ABS(reval_impact) DESC, kode_produk ASC`, runID)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	d.Items = make([]domain.FinStdCostItem, 0)
	for rows.Next() {
		var it domain.FinStdCostItem
		if err := rows.Scan(&it.ItemID, &it.RunID, &it.KodeProduk, &it.NamaProduk, &it.ProductLineCode,
			&it.QtyOnHand, &it.QtyHist, &it.AmtHist, &it.CurrentCost, &it.CalcCost,
			&it.DeviationPct, &it.VarianceFlag, &it.Decision, &it.FinalCost, &it.RevalImpact,
			&it.OverrideReason, &it.SourceNote); err != nil {
			return nil, err
		}
		d.Items = append(d.Items, it)
	}
	return &d, rows.Err()
}

func (r *ERPCoreDNARepository) GenerateStdCostRun(ctx context.Context, in domain.FinStdCostRunCreateInput, actor string) (*domain.FinStdCostRun, error) {
	tID := dnaTenantWriteID(ctx)
	entID := r.resolveDefaultEntityID(ctx, tID, &in.EntityID)
	var runID int64

	err := database.WithTx(ctx, r.db, pgx.TxOptions{}, func(tx pgx.Tx) error {
		runNo, err := nextERPDocNo(ctx, tx, tID, "SCT", "SCT")
		if err != nil {
			return err
		}
		if err := tx.QueryRow(ctx, `
			INSERT INTO public.t_fin_std_cost_run (
				run_no, tenant_id, entity_id, run_name, lookback_days, deviation_threshold_pct, status, notes, created_by
			) VALUES ($1,$2,$3,$4,$5,$6,'DRAFT',NULLIF($7,''),$8)
			RETURNING run_id`,
			runNo, tID, entID, in.RunName, in.LookbackDays, in.DeviationThresholdPct, in.Notes, actor,
		).Scan(&runID); err != nil {
			return err
		}

		// Collect active products with stock on hand + GRN history fallback to stock avg_cost
		rows, err := tx.Query(ctx, `
			SELECT
				p.kode_produk,
				COALESCE(p.nama_produk, p.kode_produk),
				COALESCE(p.product_line_code, ''),
				COALESCE(p.hpp, 0)::float8 AS cur_hpp,
				COALESCE(soh.qty_on_hand, 0)::float8,
				COALESCE(soh.wavg_cost, 0)::float8,
				COALESCE(grn.qty_hist, 0)::float8,
				COALESCE(grn.amt_hist, 0)::float8
			FROM public.t_produk p
			LEFT JOIN LATERAL (
				SELECT SUM(COALESCE(s.qty_on_hand, 0)) AS qty_on_hand,
				       CASE WHEN SUM(GREATEST(COALESCE(s.qty_on_hand,0), 0)) > 0
				            THEN SUM(GREATEST(COALESCE(s.qty_on_hand,0), 0) * COALESCE(s.avg_cost,0)) / SUM(GREATEST(COALESCE(s.qty_on_hand,0), 0))
				            ELSE AVG(NULLIF(s.avg_cost, 0)) END AS wavg_cost
				FROM public.t_inv_stock_on_hand s
				WHERE UPPER(BTRIM(COALESCE(s.kode_produk,''))) = UPPER(BTRIM(p.kode_produk))
			) soh ON TRUE
			LEFT JOIN LATERAL (
				SELECT SUM(COALESCE(gi.qty_received, 0)) AS qty_hist,
				       SUM(COALESCE(gi.qty_received, 0) * COALESCE(NULLIF(gi.landed_unit_cost, 0), gi.unit_cost, 0)) AS amt_hist
				FROM public.t_scm_goods_receipt_item gi
				JOIN public.t_scm_goods_receipt g ON g.grn_id = gi.grn_id
				WHERE UPPER(BTRIM(COALESCE(gi.kode_produk,''))) = UPPER(BTRIM(p.kode_produk))
				  AND g.grn_date >= (CURRENT_DATE - $1::int)
				  AND COALESCE(g.status, '') <> 'CANCELLED'
			) grn ON TRUE
			WHERE COALESCE(p.status_aktif, 'Y') IN ('Y','1','A')
			  AND (COALESCE(soh.qty_on_hand, 0) > 0 OR COALESCE(grn.qty_hist, 0) > 0 OR COALESCE(p.hpp, 0) > 0)
			ORDER BY COALESCE(soh.qty_on_hand, 0) DESC, p.kode_produk ASC
			LIMIT 250`, in.LookbackDays)
		if err != nil {
			return err
		}
		type prodRow struct {
			sku, name, pl                      string
			curHPP, qtyOH, wavg, qHist, aHist float64
		}
		prods := make([]prodRow, 0)
		for rows.Next() {
			var pr prodRow
			if err := rows.Scan(&pr.sku, &pr.name, &pr.pl, &pr.curHPP, &pr.qtyOH, &pr.wavg, &pr.qHist, &pr.aHist); err != nil {
				rows.Close()
				return err
			}
			prods = append(prods, pr)
		}
		rows.Close()

		totalItems := 0
		highVar := 0
		totalImpact := 0.0
		for _, pr := range prods {
			calcCost := 0.0
			qtyHist := pr.qHist
			amtHist := pr.aHist
			sourceNote := "Riwayat GRN"
			if qtyHist > 0 && amtHist > 0 {
				calcCost = math.Round((amtHist/qtyHist)*100) / 100
			} else if pr.wavg > 0 {
				calcCost = math.Round(pr.wavg*100) / 100
				qtyHist = pr.qtyOH
				amtHist = math.Round(pr.qtyOH*calcCost*100) / 100
				sourceNote = "Moving Avg Stok (t_inv_stock_on_hand)"
			} else {
				sourceNote = "Tanpa riwayat GRN / Avg Cost"
			}
			devPct, flag, decision, finalCost, impact := service.ComputeStdCostMetrics(pr.curHPP, calcCost, in.DeviationThresholdPct, qtyHist, pr.qtyOH)
			if _, err := tx.Exec(ctx, `
				INSERT INTO public.t_fin_std_cost_item (
					run_id, kode_produk, nama_produk, product_line_code,
					qty_on_hand, qty_hist, amt_hist, current_cost, calc_cost,
					deviation_pct, variance_flag, decision, final_cost, reval_impact, source_note
				) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15)`,
				runID, pr.sku, pr.name, pr.pl,
				pr.qtyOH, qtyHist, amtHist, pr.curHPP, calcCost,
				devPct, flag, decision, finalCost, impact, sourceNote,
			); err != nil {
				return err
			}
			totalItems++
			if flag == "HIGH_VARIANCE" {
				highVar++
			}
			totalImpact += impact
		}

		_, err = tx.Exec(ctx, `
			UPDATE public.t_fin_std_cost_run
			SET total_items = $2, high_variance_items = $3, total_reval_impact = $4, updated_at = NOW()
			WHERE run_id = $1`, runID, totalItems, highVar, math.Round(totalImpact*100)/100)
		return err
	})
	if err != nil {
		return nil, err
	}
	return r.GetStdCostRun(ctx, runID)
}

func (r *ERPCoreDNARepository) UpdateStdCostItemDecision(ctx context.Context, runID, itemID int64, in domain.FinStdCostItemDecisionInput, _ string) (*domain.FinStdCostItem, error) {
	tID := dnaTenantWriteID(ctx)
	var updated domain.FinStdCostItem
	err := database.WithTx(ctx, r.db, pgx.TxOptions{}, func(tx pgx.Tx) error {
		var status string
		if err := tx.QueryRow(ctx, `SELECT status FROM public.t_fin_std_cost_run WHERE run_id = $1 AND tenant_id = $2 FOR UPDATE`, runID, tID).Scan(&status); err != nil {
			return domain.ErrNotFound
		}
		if status == "POSTED" || status == "CANCELLED" {
			return fmt.Errorf("%w: run berstatus %s tidak dapat diubah", domain.ErrInvalidInput, status)
		}
		var curCost, calcCost, qtyOH float64
		if err := tx.QueryRow(ctx, `SELECT current_cost::float8, calc_cost::float8, qty_on_hand::float8 FROM public.t_fin_std_cost_item WHERE item_id = $1 AND run_id = $2 FOR UPDATE`, itemID, runID).Scan(&curCost, &calcCost, &qtyOH); err != nil {
			return domain.ErrNotFound
		}
		finalCost := curCost
		switch in.Decision {
		case "APPROVE_CALC":
			finalCost = calcCost
		case "KEEP_CURRENT":
			finalCost = curCost
		case "MANUAL_OVERRIDE":
			finalCost = math.Round(*in.FinalCost*100) / 100
		}
		impact := math.Round((finalCost-curCost)*qtyOH*100) / 100

		if err := tx.QueryRow(ctx, `
			UPDATE public.t_fin_std_cost_item
			SET decision = $3, final_cost = $4, reval_impact = $5, override_reason = NULLIF($6, '')
			WHERE item_id = $1 AND run_id = $2
			RETURNING item_id, run_id, kode_produk, nama_produk, product_line_code,
			          qty_on_hand::float8, qty_hist::float8, amt_hist::float8, current_cost::float8, calc_cost::float8,
			          deviation_pct::float8, variance_flag, decision, final_cost::float8, reval_impact::float8,
			          COALESCE(override_reason, ''), source_note`,
			itemID, runID, in.Decision, finalCost, impact, in.OverrideReason,
		).Scan(&updated.ItemID, &updated.RunID, &updated.KodeProduk, &updated.NamaProduk, &updated.ProductLineCode,
			&updated.QtyOnHand, &updated.QtyHist, &updated.AmtHist, &updated.CurrentCost, &updated.CalcCost,
			&updated.DeviationPct, &updated.VarianceFlag, &updated.Decision, &updated.FinalCost, &updated.RevalImpact,
			&updated.OverrideReason, &updated.SourceNote); err != nil {
			return err
		}

		_, err := tx.Exec(ctx, `
			UPDATE public.t_fin_std_cost_run
			SET status = 'REVIEWING',
			    total_reval_impact = COALESCE((SELECT SUM(reval_impact) FROM public.t_fin_std_cost_item WHERE run_id = $1), 0),
			    updated_at = NOW()
			WHERE run_id = $1`, runID)
		return err
	})
	if err != nil {
		return nil, err
	}
	return &updated, nil
}

func (r *ERPCoreDNARepository) PostStdCostRun(ctx context.Context, runID int64, actor string) (*domain.FinStdCostRun, error) {
	tID := dnaTenantWriteID(ctx)
	err := database.WithTx(ctx, r.db, pgx.TxOptions{}, func(tx pgx.Tx) error {
		var entID int64
		var runNo, status string
		var totalImpact float64
		err := tx.QueryRow(ctx, `
			SELECT entity_id, run_no, status, total_reval_impact::float8
			FROM public.t_fin_std_cost_run
			WHERE run_id = $1 AND tenant_id = $2 FOR UPDATE`, runID, tID).Scan(&entID, &runNo, &status, &totalImpact)
		if errors.Is(err, pgx.ErrNoRows) {
			return domain.ErrNotFound
		}
		if err != nil {
			return err
		}
		if status == "POSTED" || status == "CANCELLED" {
			return fmt.Errorf("%w: run berstatus %s tidak dapat diposting ulang", domain.ErrInvalidInput, status)
		}

		// Update HPP on t_produk for approved/overridden items
		if _, err := tx.Exec(ctx, `
			UPDATE public.t_produk p
			SET hpp = i.final_cost, updated_at = NOW()
			FROM public.t_fin_std_cost_item i
			WHERE i.run_id = $1
			  AND UPPER(BTRIM(p.kode_produk)) = UPPER(BTRIM(i.kode_produk))
			  AND i.final_cost <> i.current_cost
			  AND i.decision <> 'KEEP_CURRENT'`, runID); err != nil {
			return err
		}

		var journalID *int64
		absImpact := math.Round(math.Abs(totalImpact)*100) / 100
		if absImpact >= 0.01 {
			// Resolve open period & INV_ACCT / INV_CRAV COA accounts (graceful if not configured)
			var periodID, invAccID, cravAccID int64
			_ = tx.QueryRow(ctx, `SELECT period_id FROM public.t_acc_period WHERE tenant_id = $1 AND entity_id = $2 AND status = 'OPEN' ORDER BY fiscal_year DESC, period_month DESC LIMIT 1`, tID, entID).Scan(&periodID)
			_ = tx.QueryRow(ctx, `SELECT account_id FROM public.t_acc_product_line_posting WHERE tenant_id = $1 AND entity_id = $2 AND posting_key = 'INV_ACCT' AND account_id IS NOT NULL LIMIT 1`, tID, entID).Scan(&invAccID)
			_ = tx.QueryRow(ctx, `SELECT account_id FROM public.t_acc_product_line_posting WHERE tenant_id = $1 AND entity_id = $2 AND posting_key = 'INV_CRAV' AND account_id IS NOT NULL LIMIT 1`, tID, entID).Scan(&cravAccID)
			if cravAccID == 0 {
				_ = tx.QueryRow(ctx, `SELECT account_id FROM public.t_acc_product_line_posting WHERE tenant_id = $1 AND entity_id = $2 AND posting_key = 'INV_DSCRP' AND account_id IS NOT NULL LIMIT 1`, tID, entID).Scan(&cravAccID)
			}

			if periodID > 0 && invAccID > 0 && cravAccID > 0 && invAccID != cravAccID {
				var jID int64
				jNo := fmt.Sprintf("JRN-SCT-%s", runNo)
				if err := tx.QueryRow(ctx, `
					INSERT INTO public.t_acc_journal_entry (
						journal_no, tenant_id, entity_id, period_id, journal_date, posting_date,
						journal_type, source_module, source_doc_id, source_doc_no, status,
						total_debit, total_credit, description, idempotency_key, created_by, posted_by, posted_at
					) VALUES ($1,$2,$3,$4,CURRENT_DATE,NOW(),'ADJUSTMENT','STD_COST',$5,$6,'POSTED',$7,$7,$8,$9,$10,$10,NOW())
					RETURNING journal_id`,
					jNo, tID, entID, periodID, fmt.Sprintf("%d", runID), runNo,
					absImpact, fmt.Sprintf("Revaluasi Persediaan Standard Cost Review %s", runNo),
					fmt.Sprintf("SCT-%d", runID), actor,
				).Scan(&jID); err == nil && jID > 0 {
					var drAcc, crAcc int64
					if totalImpact > 0 {
						drAcc, crAcc = invAccID, cravAccID
					} else {
						drAcc, crAcc = cravAccID, invAccID
					}
					_, _ = tx.Exec(ctx, `INSERT INTO public.t_acc_journal_line (journal_id, line_no, account_id, debit, credit, memo) VALUES ($1,1,$2,$4,0,$5),($1,2,$3,0,$4,$5)`,
						jID, drAcc, crAcc, absImpact, fmt.Sprintf("Revaluasi HPP %s", runNo))
					journalID = &jID
				}
			}
		}

		_, err = tx.Exec(ctx, `
			UPDATE public.t_fin_std_cost_run
			SET status = 'POSTED', journal_id = $2, posted_by = $3, posted_at = NOW(), updated_at = NOW()
			WHERE run_id = $1`, runID, journalID, actor)
		return err
	})
	if err != nil {
		return nil, err
	}
	return r.GetStdCostRun(ctx, runID)
}
