package postgres

import (
	"context"
	"errors"
	"fmt"
	"strings"
	"time"

	"github.com/jackc/pgx/v5"

	"syspro-pos/backend/internal/database"
	"syspro-pos/backend/internal/domain"
)

// ============================================================================
// DELIVERY ORDER (DO / SURAT JALAN)
// ============================================================================

func (r *SalesO2CRepository) ListDeliveryOrders(ctx context.Context, f domain.O2CListFilter) ([]domain.DeliveryOrder, error) {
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
		conds = append(conds, fmt.Sprintf("(d.do_no ILIKE $%d OR COALESCE(d.so_no,'') ILIKE $%d OR d.customer_name ILIKE $%d)", idx, idx, idx))
		args = append(args, "%"+v+"%")
		idx++
	}
	args = append(args, limit)

	rows, err := r.pool.Query(ctx, `
		SELECT
			d.do_id, d.do_no, d.so_id, COALESCE(d.so_no, ''), d.tenant_id, d.entity_id, d.branch_id, d.outlet_id, d.warehouse_id,
			COALESCE(w.warehouse_name, ''),
			TO_CHAR(d.do_date, 'YYYY-MM-DD'),
			d.customer_id, d.kode_customer, d.customer_name, COALESCE(d.shipping_address, ''),
			COALESCE(d.driver_name, ''), COALESCE(d.vehicle_no, ''), COALESCE(d.courier_name, ''), COALESCE(d.tracking_no, ''),
			COALESCE(d.pod_received_by, ''), d.pod_received_at, COALESCE(d.pod_attachment_uuid, ''),
			d.ar_invoice_id, COALESCE(d.ar_invoice_no, ''),
			d.total_qty::float8, d.total_cost_hpp::float8, d.status, d.shipped_at, COALESCE(d.shipped_by, ''),
			COALESCE(d.notes, ''), COALESCE(d.created_by, ''), d.created_at, d.updated_at
		FROM public.t_wms_delivery_order d
		LEFT JOIN public.t_inv_warehouse w ON w.warehouse_id = d.warehouse_id
		WHERE `+strings.Join(conds, " AND ")+`
		ORDER BY d.do_date DESC, d.do_id DESC
		LIMIT $`+fmt.Sprintf("%d", idx), args...)
	if err != nil {
		return nil, err
	}
	defer rows.Close()

	out := []domain.DeliveryOrder{}
	for rows.Next() {
		var it domain.DeliveryOrder
		if err := rows.Scan(
			&it.DOID, &it.DONo, &it.SOID, &it.SONo, &it.TenantID, &it.EntityID, &it.BranchID, &it.OutletID, &it.WarehouseID,
			&it.WarehouseName, &it.DODate,
			&it.CustomerID, &it.KodeCustomer, &it.CustomerName, &it.ShippingAddress,
			&it.DriverName, &it.VehicleNo, &it.CourierName, &it.TrackingNo,
			&it.PODReceivedBy, &it.PODReceivedAt, &it.PODAttachmentUUID,
			&it.ARInvoiceID, &it.ARInvoiceNo,
			&it.TotalQty, &it.TotalCostHPP, &it.Status, &it.ShippedAt, &it.ShippedBy,
			&it.Notes, &it.CreatedBy, &it.CreatedAt, &it.UpdatedAt,
		); err != nil {
			return nil, err
		}
		out = append(out, it)
	}
	return out, rows.Err()
}

func (r *SalesO2CRepository) GetDeliveryOrder(ctx context.Context, doID int64) (*domain.DeliveryOrder, error) {
	tenantID := resolveERPTenantID(ctx)
	var it domain.DeliveryOrder
	err := r.pool.QueryRow(ctx, `
		SELECT
			d.do_id, d.do_no, d.so_id, COALESCE(d.so_no, ''), d.tenant_id, d.entity_id, d.branch_id, d.outlet_id, d.warehouse_id,
			COALESCE(w.warehouse_name, ''),
			TO_CHAR(d.do_date, 'YYYY-MM-DD'),
			d.customer_id, d.kode_customer, d.customer_name, COALESCE(d.shipping_address, ''),
			COALESCE(d.driver_name, ''), COALESCE(d.vehicle_no, ''), COALESCE(d.courier_name, ''), COALESCE(d.tracking_no, ''),
			COALESCE(d.pod_received_by, ''), d.pod_received_at, COALESCE(d.pod_attachment_uuid, ''),
			d.ar_invoice_id, COALESCE(d.ar_invoice_no, ''),
			d.total_qty::float8, d.total_cost_hpp::float8, d.status, d.shipped_at, COALESCE(d.shipped_by, ''),
			COALESCE(d.notes, ''), COALESCE(d.created_by, ''), d.created_at, d.updated_at
		FROM public.t_wms_delivery_order d
		LEFT JOIN public.t_inv_warehouse w ON w.warehouse_id = d.warehouse_id
		WHERE d.do_id = $1 AND d.tenant_id = $2
	`, doID, tenantID).Scan(
		&it.DOID, &it.DONo, &it.SOID, &it.SONo, &it.TenantID, &it.EntityID, &it.BranchID, &it.OutletID, &it.WarehouseID,
		&it.WarehouseName, &it.DODate,
		&it.CustomerID, &it.KodeCustomer, &it.CustomerName, &it.ShippingAddress,
		&it.DriverName, &it.VehicleNo, &it.CourierName, &it.TrackingNo,
		&it.PODReceivedBy, &it.PODReceivedAt, &it.PODAttachmentUUID,
		&it.ARInvoiceID, &it.ARInvoiceNo,
		&it.TotalQty, &it.TotalCostHPP, &it.Status, &it.ShippedAt, &it.ShippedBy,
		&it.Notes, &it.CreatedBy, &it.CreatedAt, &it.UpdatedAt,
	)
	if errors.Is(err, pgx.ErrNoRows) {
		return nil, domain.ErrNotFound
	}
	if err != nil {
		return nil, err
	}

	rows, err := r.pool.Query(ctx, `
		SELECT do_item_id, do_id, so_item_id, location_id, kode_produk, nama_produk, uom,
		       COALESCE(batch_no, ''), COALESCE(TO_CHAR(expiry_date, 'YYYY-MM-DD'), ''),
		       qty_shipped::float8, unit_price::float8, unit_cost_hpp::float8, line_total::float8, COALESCE(notes, '')
		FROM public.t_wms_delivery_order_item
		WHERE do_id = $1
		ORDER BY do_item_id ASC
	`, doID)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	for rows.Next() {
		var l domain.DeliveryOrderItem
		if err := rows.Scan(&l.DOItemID, &l.DOID, &l.SOItemID, &l.LocationID, &l.KodeProduk, &l.NamaProduk, &l.UOM,
			&l.BatchNo, &l.ExpiryDate, &l.QtyShipped, &l.UnitPrice, &l.UnitCostHPP, &l.LineTotal, &l.Notes); err != nil {
			return nil, err
		}
		it.Items = append(it.Items, l)
	}
	return &it, rows.Err()
}

func (r *SalesO2CRepository) CreateDeliveryOrder(ctx context.Context, in domain.DeliveryOrderCreateInput, actor string) (*domain.DeliveryOrder, error) {
	so, err := r.GetSalesOrder(ctx, in.SOID)
	if err != nil {
		return nil, err
	}
	if so.Status != "CONFIRMED" && so.Status != "PARTIAL_DELIVERED" {
		return nil, fmt.Errorf("%w: DO hanya dapat dibuat dari SO berstatus CONFIRMED / PARTIAL_DELIVERED (saat ini: %s)", domain.ErrInvalidInput, so.Status)
	}

	soItemMap := map[int64]domain.SalesOrderItem{}
	for _, it := range so.Items {
		soItemMap[it.SOItemID] = it
	}

	// If no explicit items provided, ship all remaining qty from the SO.
	items := in.Items
	if len(items) == 0 {
		for _, it := range so.Items {
			rem := it.QtyOrdered - it.QtyDelivered
			if rem > 0 {
				id := it.SOItemID
				items = append(items, domain.DeliveryOrderItemInput{
					SOItemID:   &id,
					KodeProduk: it.KodeProduk,
					QtyShipped: rem,
				})
			}
		}
	}
	if len(items) == 0 {
		return nil, fmt.Errorf("%w: tidak ada sisa qty pada SO %s yang perlu dikirim", domain.ErrInvalidInput, so.SONo)
	}

	var newID int64
	err = database.WithTx(ctx, r.pool, pgx.TxOptions{}, func(tx pgx.Tx) error {
		doNo, err := nextERPDocNo(ctx, tx, so.TenantID, "DO", "DO")
		if err != nil {
			return err
		}
		shipAddr := strings.TrimSpace(in.ShippingAddress)
		if shipAddr == "" {
			shipAddr = so.ShippingAddress
		}
		var totQty, totHPP float64
		if err := tx.QueryRow(ctx, `
			INSERT INTO public.t_wms_delivery_order (
				do_no, so_id, so_no, tenant_id, entity_id, branch_id, outlet_id, warehouse_id,
				do_date, customer_id, kode_customer, customer_name, shipping_address,
				driver_name, vehicle_no, courier_name, tracking_no,
				total_qty, total_cost_hpp, status, notes, created_by
			) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9::date,$10,$11,$12,NULLIF($13,''),NULLIF($14,''),NULLIF($15,''),NULLIF($16,''),NULLIF($17,''),0,0,'DRAFT',NULLIF($18,''),$19)
			RETURNING do_id
		`,
			doNo, so.SOID, so.SONo, so.TenantID, so.EntityID, so.BranchID, so.OutletID, so.WarehouseID,
			defaultDateStr(in.DODate), so.CustomerID, so.KodeCustomer, so.CustomerName, shipAddr,
			strings.TrimSpace(in.DriverName), strings.TrimSpace(in.VehicleNo), strings.TrimSpace(in.CourierName), strings.TrimSpace(in.TrackingNo),
			strings.TrimSpace(in.Notes), actor,
		).Scan(&newID); err != nil {
			return err
		}

		for _, l := range items {
			if l.QtyShipped <= 0 {
				continue
			}
			var soIt *domain.SalesOrderItem
			if l.SOItemID != nil {
				if found, ok := soItemMap[*l.SOItemID]; ok {
					soIt = &found
				}
			}
			name, uom, hpp := lookupProductMetaTx(ctx, tx, strings.TrimSpace(l.KodeProduk))
			unitPrice := 0.0
			if soIt != nil {
				name = soIt.NamaProduk
				uom = soIt.UOM
				if soIt.UnitHPPSnapshot > 0 {
					hpp = soIt.UnitHPPSnapshot
				}
				rem := soIt.QtyOrdered - soIt.QtyDelivered
				if l.QtyShipped > rem+0.0001 {
					return fmt.Errorf("%w: qty kirim %s (%.2f) melebihi sisa SO (%.2f)", domain.ErrInvalidInput, soIt.KodeProduk, l.QtyShipped, rem)
				}
				unitPrice = round2O2C(soIt.UnitPrice * (1 - soIt.DiscountPct/100))
			}
			lineTotal := round2O2C(l.QtyShipped * unitPrice)
			totQty += l.QtyShipped
			totHPP += round2O2C(l.QtyShipped * hpp)

			locID, _ := resolveDefaultLocationID(ctx, tx, so.WarehouseID, l.LocationID)
			var expArg any
			if s := strings.TrimSpace(l.ExpiryDate); s != "" {
				expArg = s
			}
			if _, err := tx.Exec(ctx, `
				INSERT INTO public.t_wms_delivery_order_item (
					do_id, so_item_id, location_id, kode_produk, nama_produk, uom,
					batch_no, expiry_date, qty_shipped, unit_price, unit_cost_hpp, line_total, notes
				) VALUES ($1,$2,$3,$4,$5,$6,NULLIF($7,''),$8::date,$9,$10,$11,$12,NULLIF($13,''))
			`, newID, l.SOItemID, locID, strings.TrimSpace(l.KodeProduk), name, uom,
				strings.TrimSpace(l.BatchNo), expArg, l.QtyShipped, unitPrice, hpp, lineTotal, strings.TrimSpace(l.Notes)); err != nil {
				return err
			}
		}

		_, err = tx.Exec(ctx, `
			UPDATE public.t_wms_delivery_order SET total_qty = $1, total_cost_hpp = $2 WHERE do_id = $3
		`, totQty, totHPP, newID)
		return err
	})
	if err != nil {
		return nil, err
	}
	return r.GetDeliveryOrder(ctx, newID)
}

func (r *SalesO2CRepository) ShipDeliveryOrder(ctx context.Context, doID int64, actor string) (*domain.DeliveryOrder, error) {
	tenantID := resolveERPTenantID(ctx)
	err := database.WithTx(ctx, r.pool, pgx.TxOptions{}, func(tx pgx.Tx) error {
		var doNo, status string
		var soID *int64
		var soNo string
		var whID, entityID int64
		if err := tx.QueryRow(ctx, `
			SELECT do_no, status, so_id, COALESCE(so_no,''), warehouse_id, entity_id
			FROM public.t_wms_delivery_order
			WHERE do_id = $1 AND tenant_id = $2
			FOR UPDATE
		`, doID, tenantID).Scan(&doNo, &status, &soID, &soNo, &whID, &entityID); err != nil {
			if errors.Is(err, pgx.ErrNoRows) {
				return domain.ErrNotFound
			}
			return err
		}
		if status != "DRAFT" {
			return fmt.Errorf("%w: hanya DO DRAFT yang dapat dikirim (saat ini: %s)", domain.ErrInvalidInput, status)
		}

		wc, err := loadWarehouseOrgContext(ctx, tx, whID)
		if err != nil {
			return err
		}

		type shipItem struct {
			soItemID *int64
			locID    *int64
			code     string
			batch    string
			exp      *string
			qty      float64
			hpp      float64
		}
		rows, err := tx.Query(ctx, `
			SELECT so_item_id, location_id, kode_produk, COALESCE(batch_no,''),
			       CASE WHEN expiry_date IS NOT NULL THEN TO_CHAR(expiry_date,'YYYY-MM-DD') ELSE NULL END,
			       qty_shipped::float8, unit_cost_hpp::float8
			FROM public.t_wms_delivery_order_item
			WHERE do_id = $1
		`, doID)
		if err != nil {
			return err
		}
		var items []shipItem
		for rows.Next() {
			var s shipItem
			if err := rows.Scan(&s.soItemID, &s.locID, &s.code, &s.batch, &s.exp, &s.qty, &s.hpp); err != nil {
				rows.Close()
				return err
			}
			items = append(items, s)
		}
		rows.Close()

		for _, s := range items {
			if err := applyWarehouseStockDelta(ctx, tx, wc, s.locID, s.code, s.batch, s.exp, -s.qty, s.hpp, doNo, "Pengiriman DO "+doNo); err != nil {
				return err
			}
			if s.soItemID != nil {
				if _, err := tx.Exec(ctx, `
					UPDATE public.t_sls_order_item
					SET qty_delivered = qty_delivered + $1,
						qty_reserved = GREATEST(0, qty_reserved - $1)
					WHERE so_item_id = $2
				`, s.qty, *s.soItemID); err != nil {
					return err
				}
			}
		}

		_, _ = tx.Exec(ctx, `
			INSERT INTO public.t_inv_movement (
				tenant_id, entity_id, branch_id, outlet_id, movement_no, movement_date,
				movement_type, ref_doc_no, ref_doc_source, from_warehouse_id, status, remark, created_by
			) VALUES ($1,$2,$3,$4,$5,NOW(),'SALES_OUT',$6,'O2C_DO',$7,'POSTED',$8,$9)
		`, wc.TenantID, wc.EntityID, wc.BranchID, wc.OutletID, "MOV-DO-"+doNo, doNo, whID, truncateString("Pengiriman Surat Jalan "+doNo, 200), actor)

		if _, err := tx.Exec(ctx, `
			UPDATE public.t_wms_delivery_order
			SET status = 'SHIPPED', shipped_at = NOW(), shipped_by = $1, updated_at = NOW()
			WHERE do_id = $2
		`, actor, doID); err != nil {
			return err
		}

		if soID != nil {
			var remCount int
			_ = tx.QueryRow(ctx, `SELECT COUNT(*)::int FROM public.t_sls_order_item WHERE so_id = $1 AND qty_delivered < qty_ordered`, *soID).Scan(&remCount)
			nextSOStatus := "DELIVERED"
			if remCount > 0 {
				nextSOStatus = "PARTIAL_DELIVERED"
			}
			_, _ = tx.Exec(ctx, `UPDATE public.t_sls_order SET status = $1, updated_by = $2, updated_at = NOW() WHERE so_id = $3`, nextSOStatus, actor, *soID)
			upsertDocLinkTx(ctx, tx, tenantID, &entityID, "SO", fmt.Sprintf("%d", *soID), soNo, "DO", fmt.Sprintf("%d", doID), doNo, domain.ERPLinkFulfilledBy, 0, actor)
		}
		return nil
	})
	if err != nil {
		return nil, err
	}
	return r.GetDeliveryOrder(ctx, doID)
}

func (r *SalesO2CRepository) MarkDeliveryOrderDelivered(ctx context.Context, doID int64, in domain.DeliveryOrderPODInput, actor string) (*domain.DeliveryOrder, error) {
	tenantID := resolveERPTenantID(ctx)
	tag, err := r.pool.Exec(ctx, `
		UPDATE public.t_wms_delivery_order
		SET status = CASE WHEN status = 'INVOICED' THEN 'INVOICED' ELSE 'DELIVERED' END,
			pod_received_by = NULLIF($1, ''),
			pod_received_at = NOW(),
			pod_attachment_uuid = NULLIF($2, ''),
			notes = CASE WHEN $3 <> '' THEN COALESCE(notes || ' | ', '') || $3 ELSE notes END,
			updated_at = NOW()
		WHERE do_id = $4 AND tenant_id = $5 AND status IN ('SHIPPED','DELIVERED','INVOICED')
	`, strings.TrimSpace(in.PODReceivedBy), strings.TrimSpace(in.PODAttachmentUUID), strings.TrimSpace(in.Notes), doID, tenantID)
	if err != nil {
		return nil, err
	}
	if tag.RowsAffected() == 0 {
		return nil, fmt.Errorf("%w: DO harus berstatus SHIPPED untuk dikonfirmasi diterima (POD)", domain.ErrInvalidInput)
	}
	return r.GetDeliveryOrder(ctx, doID)
}

func (r *SalesO2CRepository) ConvertDOToARInvoice(ctx context.Context, doID int64, actor string) (*domain.FinARInvoice, error) {
	doDoc, err := r.GetDeliveryOrder(ctx, doID)
	if err != nil {
		return nil, err
	}
	if doDoc.ARInvoiceID != nil && *doDoc.ARInvoiceID > 0 {
		return nil, fmt.Errorf("%w: DO %s sudah ditagihkan pada AR Invoice %s", domain.ErrInvalidInput, doDoc.DONo, doDoc.ARInvoiceNo)
	}
	if doDoc.Status != "SHIPPED" && doDoc.Status != "DELIVERED" {
		return nil, fmt.Errorf("%w: hanya DO berstatus SHIPPED/DELIVERED yang dapat diterbitkan AR Invoice", domain.ErrInvalidInput)
	}
	if r.accRepo == nil {
		return nil, fmt.Errorf("modul akuntansi AR belum tersedia")
	}

	var revAccountID int64
	_ = r.pool.QueryRow(ctx, `
		SELECT account_id FROM public.t_acc_mapping
		WHERE entity_id = $1 AND COALESCE(outlet_id, 0) = 0 AND mapping_key = 'SALES_REVENUE' AND is_active = TRUE
		LIMIT 1
	`, doDoc.EntityID).Scan(&revAccountID)
	if revAccountID <= 0 {
		_ = r.pool.QueryRow(ctx, `
			SELECT account_id FROM public.t_acc_coa
			WHERE entity_id = $1 AND account_type = 'REVENUE' AND is_header = FALSE AND is_active = TRUE
			ORDER BY account_code ASC LIMIT 1
		`, doDoc.EntityID).Scan(&revAccountID)
	}
	if revAccountID <= 0 {
		return nil, fmt.Errorf("%w: akun pendapatan (SALES_REVENUE) belum dikonfigurasi untuk entitas #%d", domain.ErrInvalidInput, doDoc.EntityID)
	}

	lines := make([]domain.FinBillingLineInput, 0, len(doDoc.Items))
	for _, it := range doDoc.Items {
		if it.QtyShipped <= 0 || it.UnitPrice <= 0 {
			continue
		}
		lines = append(lines, domain.FinBillingLineInput{
			AccountID: revAccountID,
			ItemDesc:  fmt.Sprintf("%s — %s", it.KodeProduk, it.NamaProduk),
			Qty:       it.QtyShipped,
			UnitPrice: it.UnitPrice,
		})
	}
	if len(lines) == 0 {
		return nil, fmt.Errorf("%w: tidak ada baris bernilai > 0 pada DO %s untuk ditagihkan", domain.ErrInvalidInput, doDoc.DONo)
	}

	termDays := 30
	if doDoc.SOID != nil {
		if so, err := r.GetSalesOrder(ctx, *doDoc.SOID); err == nil && so.PaymentTermDays >= 0 {
			termDays = so.PaymentTermDays
		}
	}

	inv, err := r.accRepo.CreateARInvoice(ctx, nil, domain.FinARInvoiceCreateInput{
		EntityID:        doDoc.EntityID,
		BranchID:        doDoc.BranchID,
		OutletID:        doDoc.OutletID,
		CustomerCode:    doDoc.KodeCustomer,
		CustomerName:    doDoc.CustomerName,
		InvoiceDate:     time.Now().Format("2006-01-02"),
		PaymentTermDays: termDays,
		CurrencyCode:    "IDR",
		ExchangeRate:    1,
		ReferenceNo:     doDoc.DONo,
		Description:     fmt.Sprintf("Penagihan B2B atas Surat Jalan %s (SO: %s)", doDoc.DONo, doDoc.SONo),
		PostImmediate:   true,
		Lines:           lines,
	}, actor)
	if err != nil {
		return nil, err
	}

	_ = database.WithTx(ctx, r.pool, pgx.TxOptions{}, func(tx pgx.Tx) error {
		_, _ = tx.Exec(ctx, `UPDATE public.t_fin_ar_invoice SET so_id = $1, do_id = $2 WHERE invoice_id = $3`, doDoc.SOID, doDoc.DOID, inv.InvoiceID)
		_, _ = tx.Exec(ctx, `
			UPDATE public.t_wms_delivery_order
			SET ar_invoice_id = $1, ar_invoice_no = $2, status = 'INVOICED', updated_at = NOW()
			WHERE do_id = $3
		`, inv.InvoiceID, inv.InvoiceNo, doDoc.DOID)
		for _, it := range doDoc.Items {
			if it.SOItemID != nil {
				_, _ = tx.Exec(ctx, `UPDATE public.t_sls_order_item SET qty_invoiced = qty_invoiced + $1 WHERE so_item_id = $2`, it.QtyShipped, *it.SOItemID)
			}
		}
		if doDoc.SOID != nil {
			var remInv int
			_ = tx.QueryRow(ctx, `SELECT COUNT(*)::int FROM public.t_sls_order_item WHERE so_id = $1 AND qty_invoiced < qty_ordered`, *doDoc.SOID).Scan(&remInv)
			if remInv == 0 {
				_, _ = tx.Exec(ctx, `UPDATE public.t_sls_order SET status = 'INVOICED', updated_by = $1, updated_at = NOW() WHERE so_id = $2`, actor, *doDoc.SOID)
			}
		}
		upsertDocLinkTx(ctx, tx, doDoc.TenantID, &doDoc.EntityID, "DO", fmt.Sprintf("%d", doDoc.DOID), doDoc.DONo, "AR_INV", fmt.Sprintf("%d", inv.InvoiceID), inv.InvoiceNo, domain.ERPLinkBilledBy, inv.TotalBase, actor)
		return nil
	})
	return inv, nil
}

// ============================================================================
// SALES RETURN & CREDIT NOTE (CN)
// ============================================================================

func (r *SalesO2CRepository) ListSalesReturnCNs(ctx context.Context, f domain.O2CListFilter) ([]domain.SalesReturnCN, error) {
	tenantID := resolveERPTenantID(ctx)
	limit := f.Limit
	if limit <= 0 || limit > 200 {
		limit = 50
	}
	conds := []string{"c.tenant_id = $1"}
	args := []any{tenantID}
	idx := 2
	if v := strings.ToUpper(strings.TrimSpace(f.Status)); v != "" {
		conds = append(conds, fmt.Sprintf("UPPER(c.status) = $%d", idx))
		args = append(args, v)
		idx++
	}
	if v := strings.TrimSpace(f.Search); v != "" {
		conds = append(conds, fmt.Sprintf("(c.cn_no ILIKE $%d OR c.customer_name ILIKE $%d OR c.reason ILIKE $%d)", idx, idx, idx))
		args = append(args, "%"+v+"%")
		idx++
	}
	args = append(args, limit)

	rows, err := r.pool.Query(ctx, `
		SELECT
			c.return_id, c.cn_no, c.tenant_id, c.entity_id, c.branch_id, c.outlet_id, c.warehouse_id,
			COALESCE(w.warehouse_name, ''), c.so_id, c.do_id, c.ar_invoice_id,
			TO_CHAR(c.return_date, 'YYYY-MM-DD'),
			c.customer_id, c.kode_customer, c.customer_name, c.reason, c.restock_to_warehouse,
			c.subtotal::float8, c.tax_pct::float8, c.tax_amount::float8, c.total_credit_amount::float8,
			c.status, c.posted_at, COALESCE(c.posted_by, ''), COALESCE(c.created_by, ''), c.created_at, c.updated_at
		FROM public.t_sls_return_cn c
		LEFT JOIN public.t_inv_warehouse w ON w.warehouse_id = c.warehouse_id
		WHERE `+strings.Join(conds, " AND ")+`
		ORDER BY c.return_date DESC, c.return_id DESC
		LIMIT $`+fmt.Sprintf("%d", idx), args...)
	if err != nil {
		return nil, err
	}
	defer rows.Close()

	out := []domain.SalesReturnCN{}
	for rows.Next() {
		var it domain.SalesReturnCN
		if err := rows.Scan(
			&it.ReturnID, &it.CNNo, &it.TenantID, &it.EntityID, &it.BranchID, &it.OutletID, &it.WarehouseID,
			&it.WarehouseName, &it.SOID, &it.DOID, &it.ARInvoiceID,
			&it.ReturnDate, &it.CustomerID, &it.KodeCustomer, &it.CustomerName, &it.Reason, &it.RestockToWarehouse,
			&it.Subtotal, &it.TaxPct, &it.TaxAmount, &it.TotalCreditAmount,
			&it.Status, &it.PostedAt, &it.PostedBy, &it.CreatedBy, &it.CreatedAt, &it.UpdatedAt,
		); err != nil {
			return nil, err
		}
		out = append(out, it)
	}
	return out, rows.Err()
}

func (r *SalesO2CRepository) GetSalesReturnCN(ctx context.Context, returnID int64) (*domain.SalesReturnCN, error) {
	tenantID := resolveERPTenantID(ctx)
	var it domain.SalesReturnCN
	err := r.pool.QueryRow(ctx, `
		SELECT
			c.return_id, c.cn_no, c.tenant_id, c.entity_id, c.branch_id, c.outlet_id, c.warehouse_id,
			COALESCE(w.warehouse_name, ''), c.so_id, c.do_id, c.ar_invoice_id,
			TO_CHAR(c.return_date, 'YYYY-MM-DD'),
			c.customer_id, c.kode_customer, c.customer_name, c.reason, c.restock_to_warehouse,
			c.subtotal::float8, c.tax_pct::float8, c.tax_amount::float8, c.total_credit_amount::float8,
			c.status, c.posted_at, COALESCE(c.posted_by, ''), COALESCE(c.created_by, ''), c.created_at, c.updated_at
		FROM public.t_sls_return_cn c
		LEFT JOIN public.t_inv_warehouse w ON w.warehouse_id = c.warehouse_id
		WHERE c.return_id = $1 AND c.tenant_id = $2
	`, returnID, tenantID).Scan(
		&it.ReturnID, &it.CNNo, &it.TenantID, &it.EntityID, &it.BranchID, &it.OutletID, &it.WarehouseID,
		&it.WarehouseName, &it.SOID, &it.DOID, &it.ARInvoiceID,
		&it.ReturnDate, &it.CustomerID, &it.KodeCustomer, &it.CustomerName, &it.Reason, &it.RestockToWarehouse,
		&it.Subtotal, &it.TaxPct, &it.TaxAmount, &it.TotalCreditAmount,
		&it.Status, &it.PostedAt, &it.PostedBy, &it.CreatedBy, &it.CreatedAt, &it.UpdatedAt,
	)
	if errors.Is(err, pgx.ErrNoRows) {
		return nil, domain.ErrNotFound
	}
	if err != nil {
		return nil, err
	}

	rows, err := r.pool.Query(ctx, `
		SELECT return_item_id, return_id, do_item_id, location_id, kode_produk, nama_produk, uom,
		       qty_returned::float8, unit_price::float8, unit_cost_hpp::float8, line_total::float8, COALESCE(notes, '')
		FROM public.t_sls_return_cn_item
		WHERE return_id = $1
		ORDER BY return_item_id ASC
	`, returnID)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	for rows.Next() {
		var l domain.SalesReturnCNItem
		if err := rows.Scan(&l.ReturnItemID, &l.ReturnID, &l.DOItemID, &l.LocationID, &l.KodeProduk, &l.NamaProduk, &l.UOM,
			&l.QtyReturned, &l.UnitPrice, &l.UnitCostHPP, &l.LineTotal, &l.Notes); err != nil {
			return nil, err
		}
		it.Items = append(it.Items, l)
	}
	return &it, rows.Err()
}

func (r *SalesO2CRepository) CreateSalesReturnCN(ctx context.Context, in domain.SalesReturnCNCreateInput, actor string) (*domain.SalesReturnCN, error) {
	var newID int64
	err := database.WithTx(ctx, r.pool, pgx.TxOptions{}, func(tx pgx.Tx) error {
		wc, err := loadWarehouseOrgContext(ctx, tx, in.WarehouseID)
		if err != nil {
			return err
		}
		cnNo, err := nextERPDocNo(ctx, tx, wc.TenantID, "CN", "CN")
		if err != nil {
			return err
		}
		var subtotal float64
		for _, it := range in.Items {
			subtotal += round2O2C(it.QtyReturned * it.UnitPrice)
		}
		subtotal = round2O2C(subtotal)
		taxAmt := round2O2C(subtotal * in.TaxPct / 100)
		total := round2O2C(subtotal + taxAmt)

		if err := tx.QueryRow(ctx, `
			INSERT INTO public.t_sls_return_cn (
				cn_no, tenant_id, entity_id, branch_id, outlet_id, warehouse_id,
				so_id, do_id, ar_invoice_id, return_date, customer_id, kode_customer, customer_name,
				reason, restock_to_warehouse, subtotal, tax_pct, tax_amount, total_credit_amount,
				status, created_by
			) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10::date,$11,$12,$13,$14,$15,$16,$17,$18,$19,'DRAFT',$20)
			RETURNING return_id
		`,
			cnNo, wc.TenantID, wc.EntityID, wc.BranchID, wc.OutletID, wc.WarehouseID,
			in.SOID, in.DOID, in.ARInvoiceID, defaultDateStr(in.ReturnDate),
			in.CustomerID, strings.TrimSpace(in.KodeCustomer), strings.TrimSpace(in.CustomerName),
			strings.TrimSpace(in.Reason), in.RestockToWarehouse, subtotal, in.TaxPct, taxAmt, total, actor,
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
			if l.UnitCostHPP > 0 {
				hpp = l.UnitCostHPP
			}
			lineTotal := round2O2C(l.QtyReturned * l.UnitPrice)
			locID, _ := resolveDefaultLocationID(ctx, tx, wc.WarehouseID, l.LocationID)
			if _, err := tx.Exec(ctx, `
				INSERT INTO public.t_sls_return_cn_item (
					return_id, do_item_id, location_id, kode_produk, nama_produk, uom,
					qty_returned, unit_price, unit_cost_hpp, line_total, notes
				) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,NULLIF($11,''))
			`, newID, l.DOItemID, locID, strings.TrimSpace(l.KodeProduk), name, uom,
				l.QtyReturned, l.UnitPrice, hpp, lineTotal, strings.TrimSpace(l.Notes)); err != nil {
				return err
			}
		}
		return nil
	})
	if err != nil {
		return nil, err
	}
	return r.GetSalesReturnCN(ctx, newID)
}

func (r *SalesO2CRepository) PostSalesReturnCN(ctx context.Context, returnID int64, actor string) (*domain.SalesReturnCN, error) {
	tenantID := resolveERPTenantID(ctx)
	err := database.WithTx(ctx, r.pool, pgx.TxOptions{}, func(tx pgx.Tx) error {
		var cnNo, status string
		var whID, entityID int64
		var doID, arInvID *int64
		var restock bool
		var totalCredit float64
		if err := tx.QueryRow(ctx, `
			SELECT cn_no, status, warehouse_id, entity_id, do_id, ar_invoice_id, restock_to_warehouse, total_credit_amount::float8
			FROM public.t_sls_return_cn
			WHERE return_id = $1 AND tenant_id = $2
			FOR UPDATE
		`, returnID, tenantID).Scan(&cnNo, &status, &whID, &entityID, &doID, &arInvID, &restock, &totalCredit); err != nil {
			if errors.Is(err, pgx.ErrNoRows) {
				return domain.ErrNotFound
			}
			return err
		}
		if status != "DRAFT" {
			return fmt.Errorf("%w: hanya Credit Note DRAFT yang dapat diposting (saat ini: %s)", domain.ErrInvalidInput, status)
		}

		wc, err := loadWarehouseOrgContext(ctx, tx, whID)
		if err != nil {
			return err
		}

		if restock {
			rows, err := tx.Query(ctx, `
				SELECT location_id, kode_produk, qty_returned::float8, unit_cost_hpp::float8
				FROM public.t_sls_return_cn_item WHERE return_id = $1
			`, returnID)
			if err != nil {
				return err
			}
			type retRow struct {
				locID *int64
				code  string
				qty   float64
				hpp   float64
			}
			var rlist []retRow
			for rows.Next() {
				var rr retRow
				if err := rows.Scan(&rr.locID, &rr.code, &rr.qty, &rr.hpp); err != nil {
					rows.Close()
					return err
				}
				rlist = append(rlist, rr)
			}
			rows.Close()

			for _, rr := range rlist {
				if err := applyWarehouseStockDelta(ctx, tx, wc, rr.locID, rr.code, "", nil, rr.qty, rr.hpp, cnNo, "Retur Penjualan / CN "+cnNo); err != nil {
					return err
				}
			}
			_, _ = tx.Exec(ctx, `
				INSERT INTO public.t_inv_movement (
					tenant_id, entity_id, branch_id, outlet_id, movement_no, movement_date,
					movement_type, ref_doc_no, ref_doc_source, to_warehouse_id, status, remark, created_by
				) VALUES ($1,$2,$3,$4,$5,NOW(),'SALES_RETURN_IN',$6,'O2C_CN',$7,'POSTED',$8,$9)
			`, wc.TenantID, wc.EntityID, wc.BranchID, wc.OutletID, "MOV-CN-"+cnNo, cnNo, whID, truncateString("Retur Penjualan B2B "+cnNo, 200), actor)
		}

		if doID != nil {
			var doNo string
			_ = tx.QueryRow(ctx, `SELECT do_no FROM public.t_wms_delivery_order WHERE do_id = $1`, *doID).Scan(&doNo)
			if doNo != "" {
				upsertDocLinkTx(ctx, tx, tenantID, &entityID, "DO", fmt.Sprintf("%d", *doID), doNo, "CN", fmt.Sprintf("%d", returnID), cnNo, domain.ERPLinkReturnedBy, totalCredit, actor)
			}
		}

		if arInvID != nil {
			var invNo string
			_ = tx.QueryRow(ctx, `SELECT invoice_no FROM public.t_fin_ar_invoice WHERE invoice_id = $1`, *arInvID).Scan(&invNo)
			if invNo != "" {
				upsertDocLinkTx(ctx, tx, tenantID, &entityID, "AR_INV", fmt.Sprintf("%d", *arInvID), invNo, "CN", fmt.Sprintf("%d", returnID), cnNo, domain.ERPLinkReturnedBy, totalCredit, actor)
				_, _ = tx.Exec(ctx, `
					UPDATE public.t_acc_open_item
					SET settled_amount = LEAST(original_amount, settled_amount + $1),
						status = CASE WHEN settled_amount + $1 >= original_amount THEN 'SETTLED' ELSE 'PARTIAL' END,
						last_settled_at = NOW()
					WHERE tenant_id = $2 AND source_doc_no = $3 AND status IN ('OPEN','PARTIAL')
				`, totalCredit, tenantID, invNo)
			}
		}

		_, err = tx.Exec(ctx, `
			UPDATE public.t_sls_return_cn
			SET status = 'POSTED', posted_at = NOW(), posted_by = $1, updated_at = NOW()
			WHERE return_id = $2
		`, actor, returnID)
		return err
	})
	if err != nil {
		return nil, err
	}
	return r.GetSalesReturnCN(ctx, returnID)
}
