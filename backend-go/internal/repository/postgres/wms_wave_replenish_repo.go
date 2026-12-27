package postgres

import (
	"context"
	"errors"
	"fmt"
	"strconv"
	"strings"
	"time"

	"github.com/jackc/pgx/v5"

	"syspro-pos/backend/internal/database"
	"syspro-pos/backend/internal/domain"
	"syspro-pos/backend/internal/service"
)

func (r *WMSEnterpriseRepository) ListPickWaves(ctx context.Context, filter domain.WMSListFilter) ([]domain.WMSPickWave, error) {
	tenantID := domain.EffectiveTenantFilter(ctx)
	where := []string{"1=1"}
	args := []any{}
	if tenantID != nil {
		args = append(args, *tenantID)
		where = append(where, "w.tenant_id = $"+strconv.Itoa(len(args)))
	}
	if filter.WarehouseID != nil && *filter.WarehouseID > 0 {
		args = append(args, *filter.WarehouseID)
		where = append(where, "w.warehouse_id = $"+strconv.Itoa(len(args)))
	}
	if st := strings.ToUpper(strings.TrimSpace(filter.Status)); st != "" {
		args = append(args, st)
		where = append(where, "w.status = $"+strconv.Itoa(len(args)))
	}
	rows, err := r.db.Query(ctx, `
		SELECT
			w.wave_id, w.wave_no, w.tenant_id, w.entity_id, w.warehouse_id, COALESCE(wh.warehouse_name,''),
			w.strategy, w.source_doc_type, w.source_doc_id, COALESCE(w.source_doc_no,''),
			w.status, COALESCE(w.picker_name,''), COALESCE(w.packer_name,''), w.packed_packages,
			COALESCE(w.notes,''), COALESCE(w.created_by,''), w.created_at, w.updated_at,
			(SELECT COUNT(*) FROM public.t_wms_pick_wave_item i WHERE i.wave_id = w.wave_id)::int,
			(SELECT COUNT(*) FROM public.t_wms_pick_wave_item i WHERE i.wave_id = w.wave_id AND i.pick_status = 'SHORT')::int
		FROM public.t_wms_pick_wave w
		LEFT JOIN public.t_inv_warehouse wh ON wh.warehouse_id = w.warehouse_id
		WHERE `+strings.Join(where, " AND ")+`
		ORDER BY w.created_at DESC
		LIMIT 150`, args...)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	out := []domain.WMSPickWave{}
	for rows.Next() {
		var x domain.WMSPickWave
		if err := rows.Scan(
			&x.WaveID, &x.WaveNo, &x.TenantID, &x.EntityID, &x.WarehouseID, &x.WarehouseName,
			&x.Strategy, &x.SourceDocType, &x.SourceDocID, &x.SourceDocNo,
			&x.Status, &x.PickerName, &x.PackerName, &x.PackedPackages,
			&x.Notes, &x.CreatedBy, &x.CreatedAt, &x.UpdatedAt,
			&x.ItemCount, &x.ShortCount,
		); err != nil {
			return nil, err
		}
		out = append(out, x)
	}
	return out, rows.Err()
}

func (r *WMSEnterpriseRepository) GetPickWave(ctx context.Context, waveID int64) (*domain.WMSPickWave, error) {
	tenantID := domain.EffectiveTenantFilter(ctx)
	where := "w.wave_id = $1"
	args := []any{waveID}
	if tenantID != nil {
		args = append(args, *tenantID)
		where += " AND w.tenant_id = $2"
	}
	var x domain.WMSPickWave
	err := r.db.QueryRow(ctx, `
		SELECT
			w.wave_id, w.wave_no, w.tenant_id, w.entity_id, w.warehouse_id, COALESCE(wh.warehouse_name,''),
			w.strategy, w.source_doc_type, w.source_doc_id, COALESCE(w.source_doc_no,''),
			w.status, COALESCE(w.picker_name,''), COALESCE(w.packer_name,''), w.packed_packages,
			COALESCE(w.notes,''), COALESCE(w.created_by,''), w.created_at, w.updated_at
		FROM public.t_wms_pick_wave w
		LEFT JOIN public.t_inv_warehouse wh ON wh.warehouse_id = w.warehouse_id
		WHERE `+where, args...).Scan(
		&x.WaveID, &x.WaveNo, &x.TenantID, &x.EntityID, &x.WarehouseID, &x.WarehouseName,
		&x.Strategy, &x.SourceDocType, &x.SourceDocID, &x.SourceDocNo,
		&x.Status, &x.PickerName, &x.PackerName, &x.PackedPackages,
		&x.Notes, &x.CreatedBy, &x.CreatedAt, &x.UpdatedAt,
	)
	if errors.Is(err, pgx.ErrNoRows) {
		return nil, domain.ErrNotFound
	}
	if err != nil {
		return nil, err
	}
	rows, err := r.db.Query(ctx, `
		SELECT wave_item_id, wave_id, seq, kode_produk, nama_produk, location_id, COALESCE(location_code,''),
		       lot_id, batch_no, COALESCE(TO_CHAR(expiry_date,'YYYY-MM-DD'),''),
		       qty_requested::float8, qty_picked::float8, qty_packed::float8, pick_status
		FROM public.t_wms_pick_wave_item
		WHERE wave_id = $1
		ORDER BY seq ASC, wave_item_id ASC`, waveID)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	x.Items = []domain.WMSPickWaveItem{}
	for rows.Next() {
		var it domain.WMSPickWaveItem
		if err := rows.Scan(
			&it.WaveItemID, &it.WaveID, &it.Seq, &it.KodeProduk, &it.NamaProduk, &it.LocationID, &it.LocationCode,
			&it.LotID, &it.BatchNo, &it.ExpiryDate, &it.QtyRequested, &it.QtyPicked, &it.QtyPacked, &it.PickStatus,
		); err != nil {
			return nil, err
		}
		x.Items = append(x.Items, it)
	}
	x.ItemCount = len(x.Items)
	return &x, rows.Err()
}

func (r *WMSEnterpriseRepository) CreatePickWave(ctx context.Context, in domain.WMSPickWaveCreateInput, actor string) (*domain.WMSPickWave, error) {
	var waveID int64
	err := database.WithTx(ctx, r.db, pgx.TxOptions{}, func(tx pgx.Tx) error {
		wc, err := loadWarehouseOrgContext(ctx, tx, in.WarehouseID)
		if err != nil {
			return err
		}
		waveNo, err := nextERPDocNo(ctx, tx, wc.TenantID, "PICK", "PCK")
		if err != nil {
			return err
		}
		if err := tx.QueryRow(ctx, `
			INSERT INTO public.t_wms_pick_wave (
				wave_no, tenant_id, entity_id, warehouse_id, strategy,
				source_doc_type, source_doc_id, source_doc_no, status, notes, created_by
			)
			VALUES ($1,$2,$3,$4,$5,$6,$7,NULLIF($8,''),'RELEASED',NULLIF($9,''),$10)
			RETURNING wave_id`,
			waveNo, wc.TenantID, wc.EntityID, wc.WarehouseID, in.Strategy,
			in.SourceDocType, in.SourceDocID, strings.TrimSpace(in.SourceDocNo), strings.TrimSpace(in.Notes), actor,
		).Scan(&waveID); err != nil {
			return err
		}

		seq := 1
		for _, req := range in.Items {
			sku := strings.TrimSpace(req.KodeProduk)
			name, _, _ := lookupProductMetaTx(ctx, tx, sku)
			rows, err := tx.Query(ctx, `
				SELECT l.lot_id, l.location_id, COALESCE(loc.location_code,''), l.kode_produk,
				       COALESCE(p.nama_produk, l.kode_produk), l.batch_no,
				       COALESCE(TO_CHAR(l.expiry_date,'YYYY-MM-DD'),''), l.qc_status,
				       l.qty_on_hand::float8, l.qty_reserved::float8, l.received_at
				FROM public.t_wms_stock_lot l
				LEFT JOIN public.t_inv_location loc ON loc.location_id = l.location_id
				LEFT JOIN public.t_produk p ON p.kode_produk = l.kode_produk
				WHERE l.tenant_id = $1 AND l.warehouse_id = $2 AND l.kode_produk = $3
				  AND l.qc_status = 'AVAILABLE' AND (l.qty_on_hand - l.qty_reserved) > 0`,
				wc.TenantID, wc.WarehouseID, sku,
			)
			if err != nil {
				return err
			}
			var lots []domain.WMSStockLot
			for rows.Next() {
				var l domain.WMSStockLot
				if err := rows.Scan(&l.LotID, &l.LocationID, &l.LocationCode, &l.KodeProduk, &l.NamaProduk, &l.BatchNo, &l.ExpiryDate, &l.QCStatus, &l.QtyOnHand, &l.QtyReserved, &l.ReceivedAt); err != nil {
					rows.Close()
					return err
				}
				lots = append(lots, l)
			}
			rows.Close()

			allocs, shortQty := service.PlanPickAllocation(in.Strategy, req.QtyRequested, lots)
			for _, a := range allocs {
				if _, err := tx.Exec(ctx, `
					INSERT INTO public.t_wms_pick_wave_item (
						wave_id, seq, kode_produk, nama_produk, location_id, location_code,
						lot_id, batch_no, expiry_date, qty_requested, pick_status
					)
					VALUES ($1,$2,$3,$4,$5,NULLIF($6,''),$7,$8,$9::date,$10,'OPEN')`,
					waveID, seq, a.KodeProduk, a.NamaProduk, a.LocationID, a.LocationCode,
					a.LotID, a.BatchNo, wmsNullableDateArg(a.ExpiryDate), a.QtyRequested,
				); err != nil {
					return err
				}
				seq++
			}
			if shortQty > 0 {
				if _, err := tx.Exec(ctx, `
					INSERT INTO public.t_wms_pick_wave_item (
						wave_id, seq, kode_produk, nama_produk, batch_no, qty_requested, pick_status
					)
					VALUES ($1,$2,$3,$4,'',$5,'SHORT')`,
					waveID, seq, sku, name, shortQty,
				); err != nil {
					return err
				}
				seq++
			}
		}

		if in.SourceDocID != nil && *in.SourceDocID > 0 && in.SourceDocType != "MANUAL" {
			entID := wc.EntityID
			upsertDocLinkTx(ctx, tx, wc.TenantID, &entID, in.SourceDocType, strconv.FormatInt(*in.SourceDocID, 10), strings.TrimSpace(in.SourceDocNo), "PICK", strconv.FormatInt(waveID, 10), waveNo, "FULFILLS", 0, actor)
		}
		return nil
	})
	if err != nil {
		return nil, err
	}
	return r.GetPickWave(ctx, waveID)
}

func (r *WMSEnterpriseRepository) ConfirmPickWave(ctx context.Context, waveID int64, in domain.WMSPickConfirmInput, actor string) (*domain.WMSPickWave, error) {
	tenantID := domain.EffectiveTenantFilter(ctx)
	err := database.WithTx(ctx, r.db, pgx.TxOptions{}, func(tx pgx.Tx) error {
		where := "wave_id = $1"
		args := []any{waveID}
		if tenantID != nil {
			args = append(args, *tenantID)
			where += " AND tenant_id = $2"
		}
		var curStatus string
		if err := tx.QueryRow(ctx, `SELECT status FROM public.t_wms_pick_wave WHERE `+where+` FOR UPDATE`, args...).Scan(&curStatus); err != nil {
			if errors.Is(err, pgx.ErrNoRows) {
				return domain.ErrNotFound
			}
			return err
		}
		if curStatus == "CANCELLED" {
			return fmt.Errorf("%w: wave sudah dibatalkan", domain.ErrInvalidInput)
		}
		newStatus := "PICKING"
		switch in.Action {
		case "PICK":
			newStatus = "PICKING"
			_, _ = tx.Exec(ctx, `UPDATE public.t_wms_pick_wave_item SET qty_picked = qty_requested, pick_status = 'PICKED' WHERE wave_id = $1 AND pick_status <> 'SHORT'`, waveID)
		case "PACK":
			newStatus = "PACKED"
			_, _ = tx.Exec(ctx, `UPDATE public.t_wms_pick_wave_item SET qty_picked = CASE WHEN qty_picked = 0 THEN qty_requested ELSE qty_picked END, qty_packed = qty_requested, pick_status = 'PACKED' WHERE wave_id = $1 AND pick_status <> 'SHORT'`, waveID)
		case "COMPLETE":
			newStatus = "COMPLETED"
			_, _ = tx.Exec(ctx, `UPDATE public.t_wms_pick_wave_item SET qty_picked = CASE WHEN qty_picked = 0 THEN qty_requested ELSE qty_picked END, qty_packed = CASE WHEN qty_packed = 0 THEN qty_requested ELSE qty_packed END, pick_status = 'PACKED' WHERE wave_id = $1 AND pick_status <> 'SHORT'`, waveID)
		}
		_, err := tx.Exec(ctx, `
			UPDATE public.t_wms_pick_wave
			SET status = $2,
			    picker_name = COALESCE(NULLIF($3,''), picker_name, $6),
			    packer_name = CASE WHEN $2 IN ('PACKED','COMPLETED') THEN COALESCE(NULLIF($4,''), packer_name, $6) ELSE packer_name END,
			    packed_packages = CASE WHEN $5 > 0 THEN $5 ELSE packed_packages END,
			    updated_at = NOW()
			WHERE wave_id = $1`,
			waveID, newStatus, strings.TrimSpace(in.PickerName), strings.TrimSpace(in.PackerName), in.PackedPackages, actor,
		)
		return err
	})
	if err != nil {
		return nil, err
	}
	return r.GetPickWave(ctx, waveID)
}

func (r *WMSEnterpriseRepository) ListReplenishmentRules(ctx context.Context, warehouseID *int64, search string) ([]domain.WMSReplenishmentRule, error) {
	tenantID := domain.EffectiveTenantFilter(ctx)
	where := []string{"1=1"}
	args := []any{}
	if tenantID != nil {
		args = append(args, *tenantID)
		where = append(where, "r.tenant_id = $"+strconv.Itoa(len(args)))
	}
	if warehouseID != nil && *warehouseID > 0 {
		args = append(args, *warehouseID)
		where = append(where, "r.warehouse_id = $"+strconv.Itoa(len(args)))
	}
	if q := strings.TrimSpace(search); q != "" {
		args = append(args, "%"+q+"%")
		idx := "$" + strconv.Itoa(len(args))
		where = append(where, "(r.kode_produk ILIKE "+idx+" OR COALESCE(p.nama_produk,'') ILIKE "+idx+")")
	}
	rows, err := r.db.Query(ctx, `
		SELECT r.rule_id, r.tenant_id, r.entity_id, r.warehouse_id, COALESCE(w.warehouse_name,''),
		       r.kode_produk, COALESCE(p.nama_produk, r.kode_produk),
		       r.min_qty::float8, r.max_qty::float8, r.reorder_qty::float8,
		       COALESCE(r.preferred_supplier,''), r.is_active, COALESCE(r.updated_by,''), r.updated_at
		FROM public.t_wms_replenishment_rule r
		LEFT JOIN public.t_inv_warehouse w ON w.warehouse_id = r.warehouse_id
		LEFT JOIN public.t_produk p ON p.kode_produk = r.kode_produk
		WHERE `+strings.Join(where, " AND ")+`
		ORDER BY r.warehouse_id ASC, r.kode_produk ASC
		LIMIT 300`, args...)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	out := []domain.WMSReplenishmentRule{}
	for rows.Next() {
		var x domain.WMSReplenishmentRule
		if err := rows.Scan(
			&x.RuleID, &x.TenantID, &x.EntityID, &x.WarehouseID, &x.WarehouseName,
			&x.KodeProduk, &x.NamaProduk, &x.MinQty, &x.MaxQty, &x.ReorderQty,
			&x.PreferredSupplier, &x.IsActive, &x.UpdatedBy, &x.UpdatedAt,
		); err != nil {
			return nil, err
		}
		out = append(out, x)
	}
	return out, rows.Err()
}

func (r *WMSEnterpriseRepository) UpsertReplenishmentRule(ctx context.Context, in domain.WMSReplenishmentRuleInput, actor string) (*domain.WMSReplenishmentRule, error) {
	var out domain.WMSReplenishmentRule
	err := database.WithTx(ctx, r.db, pgx.TxOptions{}, func(tx pgx.Tx) error {
		wc, err := loadWarehouseOrgContext(ctx, tx, in.WarehouseID)
		if err != nil {
			return err
		}
		active := true
		if in.IsActive != nil {
			active = *in.IsActive
		}
		return tx.QueryRow(ctx, `
			INSERT INTO public.t_wms_replenishment_rule (
				tenant_id, entity_id, warehouse_id, kode_produk, min_qty, max_qty, reorder_qty,
				preferred_supplier, is_active, updated_by, updated_at
			)
			VALUES ($1,$2,$3,$4,$5,$6,$7,NULLIF($8,''),$9,$10,NOW())
			ON CONFLICT (tenant_id, warehouse_id, kode_produk) DO UPDATE SET
				min_qty = EXCLUDED.min_qty,
				max_qty = EXCLUDED.max_qty,
				reorder_qty = EXCLUDED.reorder_qty,
				preferred_supplier = EXCLUDED.preferred_supplier,
				is_active = EXCLUDED.is_active,
				updated_by = EXCLUDED.updated_by,
				updated_at = NOW()
			RETURNING rule_id, tenant_id, entity_id, warehouse_id, kode_produk,
			          min_qty::float8, max_qty::float8, reorder_qty::float8,
			          COALESCE(preferred_supplier,''), is_active, COALESCE(updated_by,''), updated_at`,
			wc.TenantID, wc.EntityID, wc.WarehouseID, in.KodeProduk, in.MinQty, in.MaxQty, in.ReorderQty,
			strings.TrimSpace(in.PreferredSupplier), active, actor,
		).Scan(
			&out.RuleID, &out.TenantID, &out.EntityID, &out.WarehouseID, &out.KodeProduk,
			&out.MinQty, &out.MaxQty, &out.ReorderQty, &out.PreferredSupplier, &out.IsActive, &out.UpdatedBy, &out.UpdatedAt,
		)
	})
	if err != nil {
		return nil, err
	}
	return &out, nil
}

func (r *WMSEnterpriseRepository) DeleteReplenishmentRule(ctx context.Context, ruleID int64) error {
	tenantID := domain.EffectiveTenantFilter(ctx)
	where := "rule_id = $1"
	args := []any{ruleID}
	if tenantID != nil {
		args = append(args, *tenantID)
		where += " AND tenant_id = $2"
	}
	ct, err := r.db.Exec(ctx, `DELETE FROM public.t_wms_replenishment_rule WHERE `+where, args...)
	if err != nil {
		return err
	}
	if ct.RowsAffected() == 0 {
		return domain.ErrNotFound
	}
	return nil
}

func (r *WMSEnterpriseRepository) ScanReplenishmentSuggestions(ctx context.Context, warehouseID *int64) ([]domain.WMSReplenishmentSuggestion, error) {
	tenantID := domain.EffectiveTenantFilter(ctx)
	where := []string{"r.is_active = TRUE"}
	args := []any{}
	if tenantID != nil {
		args = append(args, *tenantID)
		where = append(where, "r.tenant_id = $"+strconv.Itoa(len(args)))
	}
	if warehouseID != nil && *warehouseID > 0 {
		args = append(args, *warehouseID)
		where = append(where, "r.warehouse_id = $"+strconv.Itoa(len(args)))
	}
	rows, err := r.db.Query(ctx, `
		SELECT
			r.rule_id, r.warehouse_id, COALESCE(w.warehouse_name,''), r.kode_produk, COALESCE(p.nama_produk, r.kode_produk),
			COALESCE(lot.on_hand, 0)::float8, COALESCE(lot.reserved, 0)::float8,
			r.min_qty::float8, r.max_qty::float8, r.reorder_qty::float8,
			COALESCE(p.harga_beli, 0)::float8, COALESCE(r.preferred_supplier,'')
		FROM public.t_wms_replenishment_rule r
		LEFT JOIN public.t_inv_warehouse w ON w.warehouse_id = r.warehouse_id
		LEFT JOIN public.t_produk p ON p.kode_produk = r.kode_produk
		LEFT JOIN (
			SELECT tenant_id, warehouse_id, kode_produk,
			       SUM(qty_on_hand) FILTER (WHERE qc_status = 'AVAILABLE') AS on_hand,
			       SUM(qty_reserved) AS reserved
			FROM public.t_wms_stock_lot
			GROUP BY tenant_id, warehouse_id, kode_produk
		) lot ON lot.tenant_id = r.tenant_id AND lot.warehouse_id = r.warehouse_id AND lot.kode_produk = r.kode_produk
		WHERE `+strings.Join(where, " AND ")+`
		ORDER BY r.warehouse_id ASC, r.kode_produk ASC`, args...)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	out := []domain.WMSReplenishmentSuggestion{}
	for rows.Next() {
		var x domain.WMSReplenishmentSuggestion
		if err := rows.Scan(
			&x.RuleID, &x.WarehouseID, &x.WarehouseName, &x.KodeProduk, &x.NamaProduk,
			&x.QtyOnHand, &x.QtyReserved, &x.MinQty, &x.MaxQty, &x.ReorderQty,
			&x.EstUnitCost, &x.PreferredSupplier,
		); err != nil {
			return nil, err
		}
		x.QtyATP = service.ComputeATP(x.QtyOnHand, x.QtyReserved)
		x.NeedsReorder, x.SuggestedOrderQty = service.ComputeReplenishmentSuggestion(x.QtyATP, x.MinQty, x.MaxQty, x.ReorderQty)
		x.EstLineTotal = round2O2C(x.SuggestedOrderQty * x.EstUnitCost)
		out = append(out, x)
	}
	return out, rows.Err()
}

func (r *WMSEnterpriseRepository) GeneratePRFromReplenishment(ctx context.Context, in domain.WMSReplenishPRInput, actor string) (*domain.WMSReplenishPRResult, error) {
	all, err := r.ScanReplenishmentSuggestions(ctx, &in.WarehouseID)
	if err != nil {
		return nil, err
	}
	filterSet := map[string]bool{}
	for _, k := range in.KodeProduks {
		if t := strings.TrimSpace(k); t != "" {
			filterSet[t] = true
		}
	}
	selected := []domain.WMSReplenishmentSuggestion{}
	for _, s := range all {
		if !s.NeedsReorder || s.SuggestedOrderQty <= 0 {
			continue
		}
		if len(filterSet) > 0 && !filterSet[s.KodeProduk] {
			continue
		}
		selected = append(selected, s)
	}
	if len(selected) == 0 {
		return nil, fmt.Errorf("%w: tidak ada SKU di bawah stok minimum yang perlu dibuatkan PR", domain.ErrInvalidInput)
	}

	var res domain.WMSReplenishPRResult
	err = database.WithTx(ctx, r.db, pgx.TxOptions{}, func(tx pgx.Tx) error {
		wc, err := loadWarehouseOrgContext(ctx, tx, in.WarehouseID)
		if err != nil {
			return err
		}
		prNo, err := nextERPDocNo(ctx, tx, wc.TenantID, "PR", "PR")
		if err != nil {
			return err
		}
		today := time.Now().Format("2006-01-02")
		total := 0.0
		for _, s := range selected {
			total += s.EstLineTotal
		}
		total = round2O2C(total)
		notes := strings.TrimSpace(in.Notes)
		if notes == "" {
			notes = "Auto-Replenishment Min/Max dari WMS Enterprise"
		}
		if err := tx.QueryRow(ctx, `
			INSERT INTO public.t_pur_requisition (
				pr_no, tenant_id, entity_id, branch_id, outlet_id, warehouse_id,
				pr_type, pr_date, requester_name, department, estimated_total, status, notes, created_by
			)
			VALUES ($1,$2,$3,$4,$5,$6,'STOCK',$7::date,$8,'WMS / Gudang',$9,'DRAFT',$10,$8)
			RETURNING pr_id`,
			prNo, wc.TenantID, wc.EntityID, wc.BranchID, wc.OutletID, wc.WarehouseID,
			today, actor, total, notes,
		).Scan(&res.PRID); err != nil {
			return err
		}
		for i, s := range selected {
			_, uom, _ := lookupProductMetaTx(ctx, tx, s.KodeProduk)
			if _, err := tx.Exec(ctx, `
				INSERT INTO public.t_pur_requisition_item (
					pr_id, seq, kode_produk, item_desc, uom, qty_requested, est_unit_cost, est_line_total, preferred_supplier
				)
				VALUES ($1,$2,$3,$4,$5,$6,$7,$8,NULLIF($9,''))`,
				res.PRID, i+1, s.KodeProduk, s.NamaProduk, uom, s.SuggestedOrderQty, s.EstUnitCost, s.EstLineTotal, s.PreferredSupplier,
			); err != nil {
				return err
			}
		}
		res.PRNo = prNo
		res.ItemCount = len(selected)
		res.EstimatedTotal = total
		return nil
	})
	if err != nil {
		return nil, err
	}
	return &res, nil
}
