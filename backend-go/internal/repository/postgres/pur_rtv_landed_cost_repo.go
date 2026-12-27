package postgres

import (
	"context"
	"errors"
	"fmt"
	"strings"

	"github.com/jackc/pgx/v5"

	"syspro-pos/backend/internal/database"
	"syspro-pos/backend/internal/domain"
	"syspro-pos/backend/internal/service"
)

// ============================================================================
// PURCHASE RETURN (RTV) & AP DEBIT NOTE (DN)
// ============================================================================

func (r *ProcurementERPRepository) ListPurchaseReturnDNs(ctx context.Context, f domain.P2PListFilter) ([]domain.PurchaseReturnDN, error) {
	tenantID := resolveERPTenantID(ctx)
	limit := f.Limit
	if limit <= 0 || limit > 200 {
		limit = 50
	}
	conds := []string{"d.tenant_id = $1"}
	args := []any{tenantID}
	idx := 2
	if v := strings.ToUpper(strings.TrimSpace(f.Status)); v != "" {
		conds = append(conds, fmt.Sprintf("UPPER(d.status) = $%d", idx))
		args = append(args, v)
		idx++
	}
	if v := strings.TrimSpace(f.Search); v != "" {
		conds = append(conds, fmt.Sprintf("(d.dn_no ILIKE $%d OR d.supplier_name ILIKE $%d OR d.reason ILIKE $%d)", idx, idx, idx))
		args = append(args, "%"+v+"%")
		idx++
	}
	args = append(args, limit)

	rows, err := r.pool.Query(ctx, `
		SELECT
			d.rtv_id, d.dn_no, d.tenant_id, d.entity_id, d.branch_id, d.outlet_id, d.warehouse_id,
			COALESCE(w.warehouse_name, ''), d.po_id, d.grn_id, d.ap_bill_id,
			TO_CHAR(d.return_date, 'YYYY-MM-DD'),
			d.kode_suplier, d.supplier_name, d.reason, d.deduct_stock,
			d.subtotal::float8, d.tax_pct::float8, d.tax_amount::float8, d.total_debit_amount::float8,
			d.status, d.posted_at, COALESCE(d.posted_by, ''), COALESCE(d.created_by, ''), d.created_at, d.updated_at
		FROM public.t_pur_return_dn d
		LEFT JOIN public.t_inv_warehouse w ON w.warehouse_id = d.warehouse_id
		WHERE `+strings.Join(conds, " AND ")+`
		ORDER BY d.return_date DESC, d.rtv_id DESC
		LIMIT $`+fmt.Sprintf("%d", idx), args...)
	if err != nil {
		return nil, err
	}
	defer rows.Close()

	out := []domain.PurchaseReturnDN{}
	for rows.Next() {
		var it domain.PurchaseReturnDN
		if err := rows.Scan(
			&it.RTVID, &it.DNNo, &it.TenantID, &it.EntityID, &it.BranchID, &it.OutletID, &it.WarehouseID,
			&it.WarehouseName, &it.POID, &it.GRNID, &it.APBillID, &it.ReturnDate,
			&it.KodeSuplier, &it.SupplierName, &it.Reason, &it.DeductStock,
			&it.Subtotal, &it.TaxPct, &it.TaxAmount, &it.TotalDebitAmount,
			&it.Status, &it.PostedAt, &it.PostedBy, &it.CreatedBy, &it.CreatedAt, &it.UpdatedAt,
		); err != nil {
			return nil, err
		}
		out = append(out, it)
	}
	return out, rows.Err()
}

func (r *ProcurementERPRepository) GetPurchaseReturnDN(ctx context.Context, rtvID int64) (*domain.PurchaseReturnDN, error) {
	tenantID := resolveERPTenantID(ctx)
	var it domain.PurchaseReturnDN
	err := r.pool.QueryRow(ctx, `
		SELECT
			d.rtv_id, d.dn_no, d.tenant_id, d.entity_id, d.branch_id, d.outlet_id, d.warehouse_id,
			COALESCE(w.warehouse_name, ''), d.po_id, d.grn_id, d.ap_bill_id,
			TO_CHAR(d.return_date, 'YYYY-MM-DD'),
			d.kode_suplier, d.supplier_name, d.reason, d.deduct_stock,
			d.subtotal::float8, d.tax_pct::float8, d.tax_amount::float8, d.total_debit_amount::float8,
			d.status, d.posted_at, COALESCE(d.posted_by, ''), COALESCE(d.created_by, ''), d.created_at, d.updated_at
		FROM public.t_pur_return_dn d
		LEFT JOIN public.t_inv_warehouse w ON w.warehouse_id = d.warehouse_id
		WHERE d.rtv_id = $1 AND d.tenant_id = $2
	`, rtvID, tenantID).Scan(
		&it.RTVID, &it.DNNo, &it.TenantID, &it.EntityID, &it.BranchID, &it.OutletID, &it.WarehouseID,
		&it.WarehouseName, &it.POID, &it.GRNID, &it.APBillID, &it.ReturnDate,
		&it.KodeSuplier, &it.SupplierName, &it.Reason, &it.DeductStock,
		&it.Subtotal, &it.TaxPct, &it.TaxAmount, &it.TotalDebitAmount,
		&it.Status, &it.PostedAt, &it.PostedBy, &it.CreatedBy, &it.CreatedAt, &it.UpdatedAt,
	)
	if errors.Is(err, pgx.ErrNoRows) {
		return nil, domain.ErrNotFound
	}
	if err != nil {
		return nil, err
	}

	rows, err := r.pool.Query(ctx, `
		SELECT rtv_item_id, rtv_id, location_id, kode_produk, nama_produk, uom,
		       qty_returned::float8, unit_cost::float8, line_total::float8, COALESCE(notes, '')
		FROM public.t_pur_return_dn_item WHERE rtv_id = $1 ORDER BY rtv_item_id ASC
	`, rtvID)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	for rows.Next() {
		var l domain.PurchaseReturnDNItem
		if err := rows.Scan(&l.RTVItemID, &l.RTVID, &l.LocationID, &l.KodeProduk, &l.NamaProduk, &l.UOM,
			&l.QtyReturned, &l.UnitCost, &l.LineTotal, &l.Notes); err != nil {
			return nil, err
		}
		it.Items = append(it.Items, l)
	}
	return &it, rows.Err()
}

func (r *ProcurementERPRepository) CreatePurchaseReturnDN(ctx context.Context, in domain.PurchaseReturnDNCreateInput, actor string) (*domain.PurchaseReturnDN, error) {
	var newID int64
	err := database.WithTx(ctx, r.pool, pgx.TxOptions{}, func(tx pgx.Tx) error {
		wc, err := loadWarehouseOrgContext(ctx, tx, in.WarehouseID)
		if err != nil {
			return err
		}
		dnNo, err := nextERPDocNo(ctx, tx, wc.TenantID, "DN", "DN")
		if err != nil {
			return err
		}
		var subtotal float64
		for _, it := range in.Items {
			subtotal += round2O2C(it.QtyReturned * it.UnitCost)
		}
		subtotal = round2O2C(subtotal)
		taxAmt := round2O2C(subtotal * in.TaxPct / 100)
		total := round2O2C(subtotal + taxAmt)

		if err := tx.QueryRow(ctx, `
			INSERT INTO public.t_pur_return_dn (
				dn_no, tenant_id, entity_id, branch_id, outlet_id, warehouse_id,
				po_id, grn_id, ap_bill_id, return_date, kode_suplier, supplier_name,
				reason, deduct_stock, subtotal, tax_pct, tax_amount, total_debit_amount, status, created_by
			) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10::date,$11,$12,$13,$14,$15,$16,$17,$18,'DRAFT',$19)
			RETURNING rtv_id
		`,
			dnNo, wc.TenantID, wc.EntityID, wc.BranchID, wc.OutletID, wc.WarehouseID,
			in.POID, in.GRNID, in.APBillID, defaultDateStr(in.ReturnDate),
			strings.TrimSpace(in.KodeSuplier), strings.TrimSpace(in.SupplierName),
			strings.TrimSpace(in.Reason), in.DeductStock, subtotal, in.TaxPct, taxAmt, total, actor,
		).Scan(&newID); err != nil {
			return err
		}
		for _, l := range in.Items {
			name, uom, hpp := lookupProductMetaTx(ctx, tx, strings.TrimSpace(l.KodeProduk))
			if strings.TrimSpace(l.NamaProduk) != "" {
				name = strings.TrimSpace(l.NamaProduk)
			}
			if strings.TrimSpace(l.UOM) != "" {
				uom = strings.TrimSpace(l.UOM)
			}
			uc := l.UnitCost
			if uc <= 0 {
				uc = hpp
			}
			lt := round2O2C(l.QtyReturned * uc)
			locID, _ := resolveDefaultLocationID(ctx, tx, wc.WarehouseID, l.LocationID)
			if _, err := tx.Exec(ctx, `
				INSERT INTO public.t_pur_return_dn_item (
					rtv_id, location_id, kode_produk, nama_produk, uom, qty_returned, unit_cost, line_total, notes
				) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,NULLIF($9,''))
			`, newID, locID, strings.TrimSpace(l.KodeProduk), name, uom, l.QtyReturned, uc, lt, strings.TrimSpace(l.Notes)); err != nil {
				return err
			}
		}
		return nil
	})
	if err != nil {
		return nil, err
	}
	return r.GetPurchaseReturnDN(ctx, newID)
}

func (r *ProcurementERPRepository) PostPurchaseReturnDN(ctx context.Context, rtvID int64, actor string) (*domain.PurchaseReturnDN, error) {
	tenantID := resolveERPTenantID(ctx)
	err := database.WithTx(ctx, r.pool, pgx.TxOptions{}, func(tx pgx.Tx) error {
		var dnNo, status string
		var whID, entityID int64
		var grnID, apBillID *int64
		var deduct bool
		var totalDebit float64
		if err := tx.QueryRow(ctx, `
			SELECT dn_no, status, warehouse_id, entity_id, grn_id, ap_bill_id, deduct_stock, total_debit_amount::float8
			FROM public.t_pur_return_dn WHERE rtv_id = $1 AND tenant_id = $2 FOR UPDATE
		`, rtvID, tenantID).Scan(&dnNo, &status, &whID, &entityID, &grnID, &apBillID, &deduct, &totalDebit); err != nil {
			if errors.Is(err, pgx.ErrNoRows) {
				return domain.ErrNotFound
			}
			return err
		}
		if status != "DRAFT" {
			return fmt.Errorf("%w: hanya Debit Note DRAFT yang dapat diposting (saat ini: %s)", domain.ErrInvalidInput, status)
		}
		wc, err := loadWarehouseOrgContext(ctx, tx, whID)
		if err != nil {
			return err
		}
		if deduct {
			rows, err := tx.Query(ctx, `
				SELECT location_id, kode_produk, qty_returned::float8, unit_cost::float8
				FROM public.t_pur_return_dn_item WHERE rtv_id = $1
			`, rtvID)
			if err != nil {
				return err
			}
			type rtvRow struct {
				locID *int64
				code  string
				qty   float64
				cost  float64
			}
			var list []rtvRow
			for rows.Next() {
				var rr rtvRow
				if err := rows.Scan(&rr.locID, &rr.code, &rr.qty, &rr.cost); err != nil {
					rows.Close()
					return err
				}
				list = append(list, rr)
			}
			rows.Close()
			for _, rr := range list {
				if err := applyWarehouseStockDelta(ctx, tx, wc, rr.locID, rr.code, "", nil, -rr.qty, rr.cost, dnNo, "Retur Pembelian / DN "+dnNo); err != nil {
					return err
				}
			}
			_, _ = tx.Exec(ctx, `
				INSERT INTO public.t_inv_movement (
					tenant_id, entity_id, branch_id, outlet_id, movement_no, movement_date,
					movement_type, ref_doc_no, ref_doc_source, from_warehouse_id, status, remark, created_by
				) VALUES ($1,$2,$3,$4,$5,NOW(),'RTV_OUT',$6,'P2P_RTV',$7,'POSTED',$8,$9)
			`, wc.TenantID, wc.EntityID, wc.BranchID, wc.OutletID, "MOV-RTV-"+dnNo, dnNo, whID, truncateString("Retur Pembelian RTV "+dnNo, 200), actor)
		}
		if grnID != nil {
			var grnNo string
			_ = tx.QueryRow(ctx, `SELECT grn_no FROM public.t_scm_goods_receipt WHERE grn_id = $1`, *grnID).Scan(&grnNo)
			if grnNo != "" {
				upsertDocLinkTx(ctx, tx, tenantID, &entityID, "GRN", fmt.Sprintf("%d", *grnID), grnNo, "DN", fmt.Sprintf("%d", rtvID), dnNo, domain.ERPLinkReturnedBy, totalDebit, actor)
			}
		}
		if apBillID != nil {
			var billNo string
			_ = tx.QueryRow(ctx, `SELECT bill_no FROM public.t_fin_ap_bill WHERE bill_id = $1`, *apBillID).Scan(&billNo)
			if billNo != "" {
				upsertDocLinkTx(ctx, tx, tenantID, &entityID, "AP_BILL", fmt.Sprintf("%d", *apBillID), billNo, "DN", fmt.Sprintf("%d", rtvID), dnNo, domain.ERPLinkReturnedBy, totalDebit, actor)
				_, _ = tx.Exec(ctx, `
					UPDATE public.t_acc_open_item
					SET settled_amount = LEAST(original_amount, settled_amount + $1),
						status = CASE WHEN settled_amount + $1 >= original_amount THEN 'SETTLED' ELSE 'PARTIAL' END,
						last_settled_at = NOW()
					WHERE tenant_id = $2 AND source_doc_no = $3 AND status IN ('OPEN','PARTIAL')
				`, totalDebit, tenantID, billNo)
			}
		}
		_, err = tx.Exec(ctx, `UPDATE public.t_pur_return_dn SET status = 'POSTED', posted_at = NOW(), posted_by = $1, updated_at = NOW() WHERE rtv_id = $2`, actor, rtvID)
		return err
	})
	if err != nil {
		return nil, err
	}
	return r.GetPurchaseReturnDN(ctx, rtvID)
}

// ============================================================================
// LANDED COST ALLOCATION VOUCHER
// ============================================================================

func (r *ProcurementERPRepository) ListLandedCosts(ctx context.Context, f domain.P2PListFilter) ([]domain.LandedCostVoucher, error) {
	tenantID := resolveERPTenantID(ctx)
	limit := f.Limit
	if limit <= 0 || limit > 200 {
		limit = 50
	}
	conds := []string{"l.tenant_id = $1"}
	args := []any{tenantID}
	idx := 2
	if v := strings.ToUpper(strings.TrimSpace(f.Status)); v != "" {
		conds = append(conds, fmt.Sprintf("UPPER(l.status) = $%d", idx))
		args = append(args, v)
		idx++
	}
	if v := strings.TrimSpace(f.Search); v != "" {
		conds = append(conds, fmt.Sprintf("(l.lc_no ILIKE $%d OR COALESCE(l.grn_no,'') ILIKE $%d OR COALESCE(l.vendor_name,'') ILIKE $%d)", idx, idx, idx))
		args = append(args, "%"+v+"%")
		idx++
	}
	args = append(args, limit)

	rows, err := r.pool.Query(ctx, `
		SELECT
			l.landed_cost_id, l.lc_no, l.tenant_id, l.entity_id, l.warehouse_id, COALESCE(w.warehouse_name, ''),
			l.grn_id, COALESCE(l.grn_no, ''), TO_CHAR(l.cost_date, 'YYYY-MM-DD'),
			COALESCE(l.vendor_code, ''), COALESCE(l.vendor_name, ''),
			l.cost_category, l.allocation_method, l.total_cost::float8, l.status,
			COALESCE(l.notes, ''), l.posted_at, COALESCE(l.posted_by, ''), COALESCE(l.created_by, ''),
			l.created_at, l.updated_at
		FROM public.t_pur_landed_cost l
		LEFT JOIN public.t_inv_warehouse w ON w.warehouse_id = l.warehouse_id
		WHERE `+strings.Join(conds, " AND ")+`
		ORDER BY l.cost_date DESC, l.landed_cost_id DESC
		LIMIT $`+fmt.Sprintf("%d", idx), args...)
	if err != nil {
		return nil, err
	}
	defer rows.Close()

	out := []domain.LandedCostVoucher{}
	for rows.Next() {
		var it domain.LandedCostVoucher
		if err := rows.Scan(
			&it.LandedCostID, &it.LCNo, &it.TenantID, &it.EntityID, &it.WarehouseID, &it.WarehouseName,
			&it.GRNID, &it.GRNNo, &it.CostDate, &it.VendorCode, &it.VendorName,
			&it.CostCategory, &it.AllocationMethod, &it.TotalCost, &it.Status,
			&it.Notes, &it.PostedAt, &it.PostedBy, &it.CreatedBy, &it.CreatedAt, &it.UpdatedAt,
		); err != nil {
			return nil, err
		}
		out = append(out, it)
	}
	return out, rows.Err()
}

func (r *ProcurementERPRepository) GetLandedCost(ctx context.Context, lcID int64) (*domain.LandedCostVoucher, error) {
	tenantID := resolveERPTenantID(ctx)
	var it domain.LandedCostVoucher
	err := r.pool.QueryRow(ctx, `
		SELECT
			l.landed_cost_id, l.lc_no, l.tenant_id, l.entity_id, l.warehouse_id, COALESCE(w.warehouse_name, ''),
			l.grn_id, COALESCE(l.grn_no, ''), TO_CHAR(l.cost_date, 'YYYY-MM-DD'),
			COALESCE(l.vendor_code, ''), COALESCE(l.vendor_name, ''),
			l.cost_category, l.allocation_method, l.total_cost::float8, l.status,
			COALESCE(l.notes, ''), l.posted_at, COALESCE(l.posted_by, ''), COALESCE(l.created_by, ''),
			l.created_at, l.updated_at
		FROM public.t_pur_landed_cost l
		LEFT JOIN public.t_inv_warehouse w ON w.warehouse_id = l.warehouse_id
		WHERE l.landed_cost_id = $1 AND l.tenant_id = $2
	`, lcID, tenantID).Scan(
		&it.LandedCostID, &it.LCNo, &it.TenantID, &it.EntityID, &it.WarehouseID, &it.WarehouseName,
		&it.GRNID, &it.GRNNo, &it.CostDate, &it.VendorCode, &it.VendorName,
		&it.CostCategory, &it.AllocationMethod, &it.TotalCost, &it.Status,
		&it.Notes, &it.PostedAt, &it.PostedBy, &it.CreatedBy, &it.CreatedAt, &it.UpdatedAt,
	)
	if errors.Is(err, pgx.ErrNoRows) {
		return nil, domain.ErrNotFound
	}
	if err != nil {
		return nil, err
	}
	rows, err := r.pool.Query(ctx, `
		SELECT lc_item_id, landed_cost_id, grn_item_id, kode_produk, nama_produk,
		       qty_received::float8, base_value::float8, allocated_cost::float8, added_unit_cost::float8
		FROM public.t_pur_landed_cost_item WHERE landed_cost_id = $1 ORDER BY lc_item_id ASC
	`, lcID)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	for rows.Next() {
		var l domain.LandedCostItem
		if err := rows.Scan(&l.LCItemID, &l.LandedCostID, &l.GRNItemID, &l.KodeProduk, &l.NamaProduk,
			&l.QtyReceived, &l.BaseValue, &l.AllocatedCost, &l.AddedUnitCost); err != nil {
			return nil, err
		}
		it.Items = append(it.Items, l)
	}
	return &it, rows.Err()
}

func (r *ProcurementERPRepository) CreateLandedCost(ctx context.Context, in domain.LandedCostCreateInput, actor string) (*domain.LandedCostVoucher, error) {
	var newID int64
	err := database.WithTx(ctx, r.pool, pgx.TxOptions{}, func(tx pgx.Tx) error {
		var tenantID, entityID, whID int64
		var grnNo string
		if err := tx.QueryRow(ctx, `
			SELECT tenant_id, entity_id, warehouse_id, grn_no
			FROM public.t_scm_goods_receipt WHERE grn_id = $1
		`, in.GRNID).Scan(&tenantID, &entityID, &whID, &grnNo); err != nil {
			if errors.Is(err, pgx.ErrNoRows) {
				return fmt.Errorf("%w: GRN #%d tidak ditemukan", domain.ErrNotFound, in.GRNID)
			}
			return err
		}

		rows, err := tx.Query(ctx, `
			SELECT gi.grn_item_id, gi.kode_produk, COALESCE(p.nama_produk, gi.kode_produk),
			       gi.qty_received::float8, gi.unit_cost::float8
			FROM public.t_scm_goods_receipt_item gi
			LEFT JOIN public.t_produk p ON p.kode_produk = gi.kode_produk
			WHERE gi.grn_id = $1
			ORDER BY gi.grn_item_id ASC
		`, in.GRNID)
		if err != nil {
			return err
		}
		var baseItems []domain.LandedCostItem
		for rows.Next() {
			var giID int64
			var code, name string
			var qty, uc float64
			if err := rows.Scan(&giID, &code, &name, &qty, &uc); err != nil {
				rows.Close()
				return err
			}
			idCopy := giID
			baseItems = append(baseItems, domain.LandedCostItem{
				GRNItemID:   &idCopy,
				KodeProduk:  code,
				NamaProduk:  name,
				QtyReceived: qty,
				BaseValue:   round2O2C(qty * uc),
			})
		}
		rows.Close()
		if len(baseItems) == 0 {
			return fmt.Errorf("%w: GRN %s tidak memiliki item barang", domain.ErrInvalidInput, grnNo)
		}

		allocated := service.AllocateLandedCost(baseItems, in.TotalCost, in.AllocationMethod)
		lcNo, err := nextERPDocNo(ctx, tx, tenantID, "LC", "LC")
		if err != nil {
			return err
		}
		cat := strings.ToUpper(strings.TrimSpace(in.CostCategory))
		if cat == "" {
			cat = "FREIGHT"
		}
		if err := tx.QueryRow(ctx, `
			INSERT INTO public.t_pur_landed_cost (
				lc_no, tenant_id, entity_id, warehouse_id, grn_id, grn_no,
				cost_date, vendor_code, vendor_name, cost_category, allocation_method,
				total_cost, status, notes, created_by
			) VALUES ($1,$2,$3,$4,$5,$6,$7::date,NULLIF($8,''),NULLIF($9,''),$10,$11,$12,'DRAFT',NULLIF($13,''),$14)
			RETURNING landed_cost_id
		`,
			lcNo, tenantID, entityID, whID, in.GRNID, grnNo,
			defaultDateStr(in.CostDate), strings.TrimSpace(in.VendorCode), strings.TrimSpace(in.VendorName),
			cat, in.AllocationMethod, in.TotalCost, strings.TrimSpace(in.Notes), actor,
		).Scan(&newID); err != nil {
			return err
		}
		for _, it := range allocated {
			if _, err := tx.Exec(ctx, `
				INSERT INTO public.t_pur_landed_cost_item (
					landed_cost_id, grn_item_id, kode_produk, nama_produk,
					qty_received, base_value, allocated_cost, added_unit_cost
				) VALUES ($1,$2,$3,$4,$5,$6,$7,$8)
			`, newID, it.GRNItemID, it.KodeProduk, it.NamaProduk, it.QtyReceived, it.BaseValue, it.AllocatedCost, it.AddedUnitCost); err != nil {
				return err
			}
		}
		return nil
	})
	if err != nil {
		return nil, err
	}
	return r.GetLandedCost(ctx, newID)
}

func (r *ProcurementERPRepository) PostLandedCost(ctx context.Context, lcID int64, actor string) (*domain.LandedCostVoucher, error) {
	tenantID := resolveERPTenantID(ctx)
	err := database.WithTx(ctx, r.pool, pgx.TxOptions{}, func(tx pgx.Tx) error {
		var lcNo, grnNo, status string
		var entityID, whID, grnID int64
		var totalCost float64
		if err := tx.QueryRow(ctx, `
			SELECT lc_no, COALESCE(grn_no,''), status, entity_id, warehouse_id, grn_id, total_cost::float8
			FROM public.t_pur_landed_cost WHERE landed_cost_id = $1 AND tenant_id = $2 FOR UPDATE
		`, lcID, tenantID).Scan(&lcNo, &grnNo, &status, &entityID, &whID, &grnID, &totalCost); err != nil {
			if errors.Is(err, pgx.ErrNoRows) {
				return domain.ErrNotFound
			}
			return err
		}
		if status != "DRAFT" {
			return fmt.Errorf("%w: hanya Landed Cost DRAFT yang dapat diposting", domain.ErrInvalidInput)
		}

		rows, err := tx.Query(ctx, `
			SELECT grn_item_id, kode_produk, added_unit_cost::float8
			FROM public.t_pur_landed_cost_item WHERE landed_cost_id = $1
		`, lcID)
		if err != nil {
			return err
		}
		type lcRow struct {
			grnItemID *int64
			code      string
			addUnit   float64
		}
		var list []lcRow
		for rows.Next() {
			var lr lcRow
			if err := rows.Scan(&lr.grnItemID, &lr.code, &lr.addUnit); err != nil {
				rows.Close()
				return err
			}
			list = append(list, lr)
		}
		rows.Close()

		for _, lr := range list {
			if lr.grnItemID != nil && lr.addUnit > 0 {
				_, _ = tx.Exec(ctx, `
					UPDATE public.t_scm_goods_receipt_item
					SET landed_unit_cost = COALESCE(landed_unit_cost, unit_cost) + $1
					WHERE grn_item_id = $2
				`, lr.addUnit, *lr.grnItemID)
			}
			if lr.addUnit > 0 {
				_, _ = tx.Exec(ctx, `
					UPDATE public.t_inv_stock_on_hand
					SET avg_cost = COALESCE(avg_cost, 0) + $1, updated_at = NOW()
					WHERE warehouse_id = $2 AND kode_produk = $3
				`, lr.addUnit, whID, lr.code)
			}
		}

		_, _ = tx.Exec(ctx, `UPDATE public.t_scm_goods_receipt SET landed_cost_add = COALESCE(landed_cost_add, 0) + $1 WHERE grn_id = $2`, totalCost, grnID)
		_, _ = tx.Exec(ctx, `UPDATE public.t_pur_landed_cost SET status = 'POSTED', posted_at = NOW(), posted_by = $1, updated_at = NOW() WHERE landed_cost_id = $2`, actor, lcID)
		upsertDocLinkTx(ctx, tx, tenantID, &entityID, "GRN", fmt.Sprintf("%d", grnID), grnNo, "LC", fmt.Sprintf("%d", lcID), lcNo, domain.ERPLinkRelated, totalCost, actor)
		return nil
	})
	if err != nil {
		return nil, err
	}
	return r.GetLandedCost(ctx, lcID)
}
