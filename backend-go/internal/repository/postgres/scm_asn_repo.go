package postgres

import (
	"context"
	"crypto/rand"
	"encoding/hex"
	"errors"
	"fmt"
	"strings"
	"time"

	"github.com/jackc/pgx/v5"

	"syspro-pos/backend/internal/database"
	"syspro-pos/backend/internal/domain"
)

func generateASNQRToken() string {
	b := make([]byte, 6)
	_, _ = rand.Read(b)
	return "SYSASN-" + strings.ToUpper(hex.EncodeToString(b))
}

// GetSupplierPODetail returns a full PO header + items strictly scoped to the authenticated supplier & tenant.
func (r *BackofficeRepository) GetSupplierPODetail(ctx context.Context, tenantID int64, supplierCode string, poID int64) (*domain.PurchaseOrder, error) {
	sup := strings.TrimSpace(supplierCode)
	if sup == "" || poID <= 0 {
		return nil, domain.ErrNotFound
	}
	var p domain.PurchaseOrder
	err := r.pool.QueryRow(ctx, `
		SELECT
			po.po_id, po.tenant_id, po.entity_id, COALESCE(e.entity_name, ''),
			po.branch_id, po.outlet_id, po.warehouse_id, COALESCE(w.warehouse_code,''), COALESCE(w.warehouse_name,''),
			po.po_no, TO_CHAR(po.po_date, 'YYYY-MM-DD'),
			CASE WHEN po.expected_date IS NOT NULL THEN TO_CHAR(po.expected_date, 'YYYY-MM-DD') ELSE NULL END,
			COALESCE(po.kode_suplier,''), COALESCE(po.supplier_name, s.nama_suplier, ''),
			po.currency_code, po.payment_term_day,
			po.subtotal::float8, po.discount_amount::float8, po.tax_amount::float8, po.grand_total::float8,
			po.status,
			COALESCE(po.supplier_ack_status, 'PENDING'),
			po.supplier_ack_at, po.supplier_ack_by,
			CASE WHEN po.supplier_eta_date IS NOT NULL THEN TO_CHAR(po.supplier_eta_date, 'YYYY-MM-DD') ELSE NULL END,
			po.supplier_ack_note,
			po.notes, po.approved_by, po.approved_at, po.created_by, po.created_at
		FROM public.t_scm_purchase_order po
		LEFT JOIN public.t_org_entity e ON e.entity_id = po.entity_id
		LEFT JOIN public.t_inv_warehouse w ON w.warehouse_id = po.warehouse_id
		LEFT JOIN public.t_suplier s ON s.kode_suplier = po.kode_suplier
		WHERE po.po_id = $1
		  AND UPPER(BTRIM(COALESCE(po.kode_suplier, ''))) = UPPER($2)
		  AND ($3::bigint <= 0 OR po.tenant_id = $3::bigint)
		  AND po.status <> 'DRAFT'
	`, poID, sup, tenantID).Scan(
		&p.POID, &p.TenantID, &p.EntityID, &p.EntityName,
		&p.BranchID, &p.OutletID, &p.WarehouseID, &p.WarehouseCode, &p.WarehouseName,
		&p.PONo, &p.PODate, &p.ExpectedDate,
		&p.KodeSuplier, &p.SupplierName,
		&p.CurrencyCode, &p.PaymentTermDay,
		&p.Subtotal, &p.DiscountAmount, &p.TaxAmount, &p.GrandTotal,
		&p.Status,
		&p.SupplierAckStatus, &p.SupplierAckAt, &p.SupplierAckBy, &p.SupplierETADate, &p.SupplierAckNote,
		&p.Notes, &p.ApprovedBy, &p.ApprovedAt, &p.CreatedBy, &p.CreatedAt,
	)
	if errors.Is(err, pgx.ErrNoRows) {
		return nil, domain.ErrNotFound
	}
	if err != nil {
		return nil, err
	}

	rows, err := r.pool.Query(ctx, `
		SELECT
			po_item_id, po_id, seq, kode_produk, nama_produk, uom,
			qty_ordered::float8, qty_received::float8, unit_cost::float8,
			discount_pct::float8, tax_pct::float8, line_total::float8, notes
		FROM public.t_scm_purchase_order_item
		WHERE po_id = $1
		ORDER BY seq ASC, po_item_id ASC
	`, poID)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	items := make([]domain.PurchaseOrderItem, 0)
	for rows.Next() {
		var it domain.PurchaseOrderItem
		if err := rows.Scan(
			&it.POItemID, &it.POID, &it.Seq, &it.KodeProduk, &it.NamaProduk, &it.UOM,
			&it.QtyOrdered, &it.QtyReceived, &it.UnitCost,
			&it.DiscountPct, &it.TaxPct, &it.LineTotal, &it.Notes,
		); err != nil {
			return nil, err
		}
		p.TotalOrdered += it.QtyOrdered
		p.TotalReceived += it.QtyReceived
		items = append(items, it)
	}
	p.ItemCount = len(items)
	p.Items = items
	return &p, rows.Err()
}

// AcknowledgeSupplierPO lets an authenticated B2B Supplier confirm/partial/reject a PO and commit an ETA date.
func (r *BackofficeRepository) AcknowledgeSupplierPO(ctx context.Context, tenantID int64, supplierCode string, poID int64, in domain.POAcknowledgeInput, actor string) (*domain.PurchaseOrder, error) {
	ack := strings.ToUpper(strings.TrimSpace(in.AckStatus))
	switch ack {
	case "ACKNOWLEDGED", "PARTIAL_ACK", "REJECTED":
	default:
		return nil, fmt.Errorf("%w: status konfirmasi harus ACKNOWLEDGED, PARTIAL_ACK, atau REJECTED", domain.ErrInvalidInput)
	}
	var etaArg any
	if s := strings.TrimSpace(in.ETADate); s != "" {
		if _, err := time.Parse("2006-01-02", s); err != nil {
			return nil, fmt.Errorf("%w: format tanggal ETA harus YYYY-MM-DD", domain.ErrInvalidInput)
		}
		etaArg = s
	}

	var curStatus string
	err := r.pool.QueryRow(ctx, `
		SELECT status FROM public.t_scm_purchase_order
		WHERE po_id = $1
		  AND UPPER(BTRIM(COALESCE(kode_suplier, ''))) = UPPER($2)
		  AND ($3::bigint <= 0 OR tenant_id = $3::bigint)
	`, poID, strings.TrimSpace(supplierCode), tenantID).Scan(&curStatus)
	if errors.Is(err, pgx.ErrNoRows) {
		return nil, domain.ErrNotFound
	}
	if err != nil {
		return nil, err
	}
	if curStatus == "DRAFT" || curStatus == "CANCELLED" || curStatus == "RECEIVED" {
		return nil, fmt.Errorf("%w: PO berstatus %s tidak dapat dikonfirmasi lagi", domain.ErrInvalidInput, curStatus)
	}

	_, err = r.pool.Exec(ctx, `
		UPDATE public.t_scm_purchase_order
		SET supplier_ack_status = $2,
		    supplier_ack_at     = NOW(),
		    supplier_ack_by     = $3,
		    supplier_eta_date   = COALESCE($4::date, supplier_eta_date),
		    supplier_ack_note   = NULLIF($5, ''),
		    updated_by          = $3,
		    updated_at          = NOW()
		WHERE po_id = $1
	`, poID, ack, truncateString(actor, 100), etaArg, strings.TrimSpace(in.Note))
	if err != nil {
		return nil, err
	}
	return r.GetSupplierPODetail(ctx, tenantID, supplierCode, poID)
}

// CreateSupplierASN creates an e-Surat Jalan (Advance Shipping Notice) with a unique QR token for a PO.
func (r *BackofficeRepository) CreateSupplierASN(ctx context.Context, tenantID int64, supplierCode string, in domain.ASNCreateInput, actor string) (*domain.ASNShipment, error) {
	sup := strings.TrimSpace(supplierCode)
	if sup == "" || in.POID <= 0 || len(in.Items) == 0 {
		return nil, fmt.Errorf("%w: PO dan minimal 1 item pengiriman wajib diisi", domain.ErrInvalidInput)
	}
	shipDate := strings.TrimSpace(in.ShipDate)
	if shipDate == "" {
		shipDate = time.Now().Format("2006-01-02")
	}
	var etaArg any
	if s := strings.TrimSpace(in.ETADate); s != "" {
		if _, err := time.Parse("2006-01-02", s); err != nil {
			return nil, fmt.Errorf("%w: format tanggal ETA harus YYYY-MM-DD", domain.ErrInvalidInput)
		}
		etaArg = s
	}
	colli := in.TotalColli
	if colli <= 0 {
		colli = 1
	}

	var newASNID int64
	err := database.WithTx(ctx, r.pool, pgx.TxOptions{}, func(tx pgx.Tx) error {
		var poTenant, poEntity, poWarehouse int64
		var poStatus, poSup string
		err := tx.QueryRow(ctx, `
			SELECT tenant_id, entity_id, warehouse_id, status, COALESCE(kode_suplier, '')
			FROM public.t_scm_purchase_order
			WHERE po_id = $1
			  AND UPPER(BTRIM(COALESCE(kode_suplier, ''))) = UPPER($2)
			  AND ($3::bigint <= 0 OR tenant_id = $3::bigint)
			FOR UPDATE
		`, in.POID, sup, tenantID).Scan(&poTenant, &poEntity, &poWarehouse, &poStatus, &poSup)
		if errors.Is(err, pgx.ErrNoRows) {
			return domain.ErrNotFound
		}
		if err != nil {
			return err
		}
		if poStatus == "DRAFT" || poStatus == "CANCELLED" || poStatus == "RECEIVED" {
			return fmt.Errorf("%w: PO berstatus %s tidak dapat dibuatkan e-Surat Jalan (ASN)", domain.ErrInvalidInput, poStatus)
		}

		// Load PO items for cost/name lookup
		type poLineInfo struct {
			POItemID   int64
			NamaProduk string
			UOM        string
			UnitCost   float64
		}
		poLineByCode := map[string]poLineInfo{}
		poLineByID := map[int64]poLineInfo{}
		pRows, err := tx.Query(ctx, `
			SELECT po_item_id, kode_produk, COALESCE(nama_produk, kode_produk), COALESCE(uom, 'PCS'), COALESCE(unit_cost, 0)::float8
			FROM public.t_scm_purchase_order_item WHERE po_id = $1
		`, in.POID)
		if err != nil {
			return err
		}
		for pRows.Next() {
			var info poLineInfo
			var code string
			if pRows.Scan(&info.POItemID, &code, &info.NamaProduk, &info.UOM, &info.UnitCost) == nil {
				poLineByCode[strings.ToUpper(strings.TrimSpace(code))] = info
				poLineByID[info.POItemID] = info
			}
		}
		pRows.Close()

		asnNo, err := nextERPDocNo(ctx, tx, poTenant, "ASN", "ASN")
		if err != nil {
			return err
		}
		qrToken := generateASNQRToken()

		var totalQty float64
		for _, it := range in.Items {
			if strings.TrimSpace(it.KodeProduk) == "" || it.QtyShipped <= 0 {
				return fmt.Errorf("%w: kode produk dan qty kirim (>0) wajib diisi", domain.ErrInvalidInput)
			}
			totalQty += it.QtyShipped
		}

		if err := tx.QueryRow(ctx, `
			INSERT INTO public.t_scm_asn_shipment (
				tenant_id, entity_id, warehouse_id, po_id, kode_suplier,
				asn_no, qr_token, supplier_sj_no, ship_date, eta_date,
				carrier_name, tracking_no, driver_name, driver_phone,
				total_qty, total_colli, status, notes, created_by
			)
			VALUES (
				$1,$2,$3,$4,$5,
				$6,$7,NULLIF($8,''),$9::date,$10::date,
				NULLIF($11,''),NULLIF($12,''),NULLIF($13,''),NULLIF($14,''),
				$15,$16,'SHIPPED',NULLIF($17,''),$18
			)
			RETURNING asn_id
		`,
			poTenant, poEntity, poWarehouse, in.POID, poSup,
			asnNo, qrToken, strings.TrimSpace(in.SupplierSJNo), shipDate, etaArg,
			strings.TrimSpace(in.CarrierName), strings.TrimSpace(in.TrackingNo),
			strings.TrimSpace(in.DriverName), strings.TrimSpace(in.DriverPhone),
			totalQty, colli, strings.TrimSpace(in.Notes), truncateString(actor, 100),
		).Scan(&newASNID); err != nil {
			return fmt.Errorf("insert t_scm_asn_shipment: %w", err)
		}

		for _, it := range in.Items {
			code := strings.TrimSpace(it.KodeProduk)
			var poItemID *int64 = it.POItemID
			var nama, uom string
			var unitCost float64

			if poItemID != nil && *poItemID > 0 {
				if info, ok := poLineByID[*poItemID]; ok {
					nama, uom, unitCost = info.NamaProduk, info.UOM, info.UnitCost
				}
			}
			if nama == "" {
				if info, ok := poLineByCode[strings.ToUpper(code)]; ok {
					idCopy := info.POItemID
					if poItemID == nil {
						poItemID = &idCopy
					}
					nama, uom, unitCost = info.NamaProduk, info.UOM, info.UnitCost
				}
			}
			var barcode string
			_ = tx.QueryRow(ctx, `
				SELECT COALESCE(nama_produk, $1), COALESCE(kode_barcode, ''), COALESCE(satuan, 'PCS'), COALESCE(hpp, 0)::float8
				FROM public.t_produk WHERE kode_produk = $1
			`, code).Scan(&nama, &barcode, &uom, &unitCost)
			if nama == "" {
				nama = code
			}
			if uom == "" {
				uom = "PCS"
			}
			// Prefer PO unit cost if matched
			if poItemID != nil {
				if info, ok := poLineByID[*poItemID]; ok && info.UnitCost > 0 {
					unitCost = info.UnitCost
				}
			}

			var expArg any
			if s := strings.TrimSpace(it.ExpiryDate); s != "" {
				expArg = s
			}
			if _, err := tx.Exec(ctx, `
				INSERT INTO public.t_scm_asn_shipment_item (
					tenant_id, asn_id, po_item_id, kode_produk, nama_produk, kode_barcode,
					uom, qty_shipped, qty_received, unit_cost, batch_no, expiry_date, notes
				)
				VALUES ($1,$2,$3,$4,$5,NULLIF($6,''),$7,$8,0,$9,NULLIF($10,''),$11::date,NULLIF($12,''))
			`,
				poTenant, newASNID, poItemID, code, nama, barcode,
				uom, it.QtyShipped, unitCost, strings.TrimSpace(it.BatchNo), expArg, strings.TrimSpace(it.Notes),
			); err != nil {
				return fmt.Errorf("insert t_scm_asn_shipment_item (%s): %w", code, err)
			}
		}

		// Auto-acknowledge PO if still PENDING when supplier dispatches goods
		_, _ = tx.Exec(ctx, `
			UPDATE public.t_scm_purchase_order
			SET supplier_ack_status = CASE WHEN COALESCE(supplier_ack_status, 'PENDING') = 'PENDING' THEN 'ACKNOWLEDGED' ELSE supplier_ack_status END,
			    supplier_ack_at     = COALESCE(supplier_ack_at, NOW()),
			    supplier_ack_by     = COALESCE(supplier_ack_by, $2),
			    supplier_eta_date   = COALESCE($3::date, supplier_eta_date),
			    updated_at          = NOW()
			WHERE po_id = $1
		`, in.POID, truncateString(actor, 100), etaArg)

		return nil
	})
	if err != nil {
		return nil, err
	}
	return r.GetSupplierASN(ctx, tenantID, sup, newASNID)
}

func (r *BackofficeRepository) queryASNs(ctx context.Context, whereSQL string, args []any, limit int) ([]domain.ASNShipment, error) {
	if limit <= 0 {
		limit = 100
	}
	rows, err := r.pool.Query(ctx, fmt.Sprintf(`
		SELECT
			a.asn_id, a.tenant_id, a.entity_id, COALESCE(e.entity_name, ''),
			a.warehouse_id, COALESCE(w.warehouse_code, ''), COALESCE(w.warehouse_name, ''),
			a.po_id, COALESCE(po.po_no, ''),
			a.kode_suplier, COALESCE(s.nama_suplier, a.kode_suplier),
			a.asn_no, a.qr_token, COALESCE(a.supplier_sj_no, ''),
			TO_CHAR(a.ship_date, 'YYYY-MM-DD'),
			COALESCE(TO_CHAR(a.eta_date, 'YYYY-MM-DD'), ''),
			COALESCE(a.carrier_name, ''), COALESCE(a.tracking_no, ''),
			COALESCE(a.driver_name, ''), COALESCE(a.driver_phone, ''),
			a.total_qty::float8,
			COALESCE((SELECT SUM(i.qty_received) FROM public.t_scm_asn_shipment_item i WHERE i.asn_id = a.asn_id), 0)::float8,
			a.total_colli,
			COALESCE((SELECT COUNT(*)::int FROM public.t_scm_asn_shipment_item i WHERE i.asn_id = a.asn_id), 0),
			a.status, COALESCE(a.notes, ''),
			a.grn_id, COALESCE(g.grn_no, ''),
			COALESCE(a.created_by, ''), a.created_at
		FROM public.t_scm_asn_shipment a
		LEFT JOIN public.t_org_entity e ON e.entity_id = a.entity_id
		LEFT JOIN public.t_inv_warehouse w ON w.warehouse_id = a.warehouse_id
		LEFT JOIN public.t_scm_purchase_order po ON po.po_id = a.po_id
		LEFT JOIN public.t_scm_goods_receipt g ON g.grn_id = a.grn_id
		LEFT JOIN public.t_suplier s ON s.kode_suplier = a.kode_suplier
		WHERE %s
		ORDER BY a.created_at DESC, a.asn_id DESC
		LIMIT %d
	`, whereSQL, limit), args...)
	if err != nil {
		return nil, err
	}
	defer rows.Close()

	out := make([]domain.ASNShipment, 0)
	for rows.Next() {
		var a domain.ASNShipment
		if err := rows.Scan(
			&a.ASNID, &a.TenantID, &a.EntityID, &a.EntityName,
			&a.WarehouseID, &a.WarehouseCode, &a.WarehouseName,
			&a.POID, &a.PONo,
			&a.KodeSuplier, &a.SupplierName,
			&a.ASNNo, &a.QRToken, &a.SupplierSJNo,
			&a.ShipDate, &a.ETADate,
			&a.CarrierName, &a.TrackingNo,
			&a.DriverName, &a.DriverPhone,
			&a.TotalQty, &a.TotalReceived, &a.TotalColli, &a.ItemCount,
			&a.Status, &a.Notes,
			&a.GRNID, &a.GRNNo,
			&a.CreatedBy, &a.CreatedAt,
		); err != nil {
			return nil, err
		}
		out = append(out, a)
	}
	return out, rows.Err()
}

func (r *BackofficeRepository) loadASNItems(ctx context.Context, asnID int64) ([]domain.ASNShipmentItem, error) {
	rows, err := r.pool.Query(ctx, `
		SELECT
			i.asn_item_id, i.asn_id, i.po_item_id,
			i.kode_produk, COALESCE(i.nama_produk, p.nama_produk, i.kode_produk),
			COALESCE(i.kode_barcode, p.kode_barcode, ''),
			COALESCE(i.uom, 'PCS'),
			i.qty_shipped::float8, i.qty_received::float8, i.unit_cost::float8,
			COALESCE(i.batch_no, ''),
			COALESCE(TO_CHAR(i.expiry_date, 'YYYY-MM-DD'), ''),
			COALESCE(i.notes, '')
		FROM public.t_scm_asn_shipment_item i
		LEFT JOIN public.t_produk p ON p.kode_produk = i.kode_produk
		WHERE i.asn_id = $1
		ORDER BY i.asn_item_id ASC
	`, asnID)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	items := make([]domain.ASNShipmentItem, 0)
	for rows.Next() {
		var it domain.ASNShipmentItem
		if err := rows.Scan(
			&it.ASNItemID, &it.ASNID, &it.POItemID,
			&it.KodeProduk, &it.NamaProduk, &it.KodeBarcode,
			&it.UOM, &it.QtyShipped, &it.QtyReceived, &it.UnitCost,
			&it.BatchNo, &it.ExpiryDate, &it.Notes,
		); err != nil {
			return nil, err
		}
		items = append(items, it)
	}
	return items, rows.Err()
}

func (r *BackofficeRepository) ListSupplierASNs(ctx context.Context, tenantID int64, supplierCode, search string) ([]domain.ASNShipment, error) {
	where := []string{"UPPER(BTRIM(COALESCE(a.kode_suplier, ''))) = UPPER($1)"}
	args := []any{strings.TrimSpace(supplierCode)}
	idx := 2
	if tenantID > 0 {
		where = append(where, fmt.Sprintf("a.tenant_id = $%d", idx))
		args = append(args, tenantID)
		idx++
	}
	if q := strings.TrimSpace(search); q != "" {
		like := "%" + q + "%"
		where = append(where, fmt.Sprintf("(a.asn_no ILIKE $%d OR a.qr_token ILIKE $%d OR COALESCE(a.supplier_sj_no,'') ILIKE $%d OR COALESCE(po.po_no,'') ILIKE $%d)", idx, idx, idx, idx))
		args = append(args, like)
	}
	return r.queryASNs(ctx, strings.Join(where, " AND "), args, 100)
}

func (r *BackofficeRepository) GetSupplierASN(ctx context.Context, tenantID int64, supplierCode string, asnID int64) (*domain.ASNShipment, error) {
	where := "a.asn_id = $1 AND UPPER(BTRIM(COALESCE(a.kode_suplier, ''))) = UPPER($2)"
	args := []any{asnID, strings.TrimSpace(supplierCode)}
	if tenantID > 0 {
		where += " AND a.tenant_id = $3"
		args = append(args, tenantID)
	}
	list, err := r.queryASNs(ctx, where, args, 1)
	if err != nil {
		return nil, err
	}
	if len(list) == 0 {
		return nil, domain.ErrNotFound
	}
	items, err := r.loadASNItems(ctx, list[0].ASNID)
	if err != nil {
		return nil, err
	}
	list[0].Items = items
	return &list[0], nil
}

func (r *BackofficeRepository) CancelSupplierASN(ctx context.Context, tenantID int64, supplierCode string, asnID int64, actor string) (*domain.ASNShipment, error) {
	var curStatus string
	err := r.pool.QueryRow(ctx, `
		SELECT status FROM public.t_scm_asn_shipment
		WHERE asn_id = $1
		  AND UPPER(BTRIM(COALESCE(kode_suplier, ''))) = UPPER($2)
		  AND ($3::bigint <= 0 OR tenant_id = $3::bigint)
	`, asnID, strings.TrimSpace(supplierCode), tenantID).Scan(&curStatus)
	if errors.Is(err, pgx.ErrNoRows) {
		return nil, domain.ErrNotFound
	}
	if err != nil {
		return nil, err
	}
	if curStatus != "SHIPPED" {
		return nil, fmt.Errorf("%w: ASN berstatus %s tidak dapat dibatalkan", domain.ErrInvalidInput, curStatus)
	}
	_, err = r.pool.Exec(ctx, `
		UPDATE public.t_scm_asn_shipment
		SET status = 'CANCELLED', updated_at = NOW()
		WHERE asn_id = $1
	`, asnID)
	if err != nil {
		return nil, err
	}
	return r.GetSupplierASN(ctx, tenantID, supplierCode, asnID)
}

// ListBackofficeASNs lists incoming supplier ASNs for warehouse/admin inside tenant boundary.
func (r *BackofficeRepository) ListBackofficeASNs(ctx context.Context, status, kodeSuplier, search string) ([]domain.ASNShipment, error) {
	where := []string{"1=1"}
	args := make([]any, 0, 5)
	idx := 1
	if tf := domain.EffectiveTenantFilter(ctx); tf != nil {
		where = append(where, fmt.Sprintf("a.tenant_id = $%d", idx))
		args = append(args, *tf)
		idx++
	}
	if st := strings.ToUpper(strings.TrimSpace(status)); st != "" && st != "ALL" {
		where = append(where, fmt.Sprintf("a.status = $%d", idx))
		args = append(args, st)
		idx++
	}
	if sup := strings.TrimSpace(kodeSuplier); sup != "" {
		where = append(where, fmt.Sprintf("UPPER(BTRIM(a.kode_suplier)) = UPPER($%d)", idx))
		args = append(args, sup)
		idx++
	}
	if q := strings.TrimSpace(search); q != "" {
		like := "%" + q + "%"
		where = append(where, fmt.Sprintf("(a.asn_no ILIKE $%d OR a.qr_token ILIKE $%d OR COALESCE(a.supplier_sj_no,'') ILIKE $%d OR COALESCE(po.po_no,'') ILIKE $%d OR COALESCE(s.nama_suplier,'') ILIKE $%d)", idx, idx, idx, idx, idx))
		args = append(args, like)
	}
	return r.queryASNs(ctx, strings.Join(where, " AND "), args, 150)
}

// LookupASNByCode resolves a scanned QR token (SYSASN-...), ASN number (ASN-...), or Supplier SJ number for Scan-to-Receive GRN.
func (r *BackofficeRepository) LookupASNByCode(ctx context.Context, code string) (*domain.ASNShipment, error) {
	clean := strings.TrimSpace(code)
	if clean == "" {
		return nil, fmt.Errorf("%w: kode QR / No. ASN wajib diisi", domain.ErrInvalidInput)
	}
	// Strip URL prefix if QR encodes a full path/string containing SYSASN-...
	if idx := strings.Index(strings.ToUpper(clean), "SYSASN-"); idx >= 0 {
		clean = clean[idx:]
		if sp := strings.IndexAny(clean, " \t\r\n/?&#"); sp > 0 {
			clean = clean[:sp]
		}
	}

	where := []string{"(UPPER(a.qr_token) = UPPER($1) OR UPPER(a.asn_no) = UPPER($1) OR UPPER(COALESCE(a.supplier_sj_no,'')) = UPPER($1))"}
	args := []any{clean}
	if tf := domain.EffectiveTenantFilter(ctx); tf != nil {
		where = append(where, "a.tenant_id = $2")
		args = append(args, *tf)
	}
	list, err := r.queryASNs(ctx, strings.Join(where, " AND "), args, 1)
	if err != nil {
		return nil, err
	}
	if len(list) == 0 {
		return nil, fmt.Errorf("%w: e-Surat Jalan / QR ASN '%s' tidak ditemukan", domain.ErrNotFound, clean)
	}
	items, err := r.loadASNItems(ctx, list[0].ASNID)
	if err != nil {
		return nil, err
	}
	list[0].Items = items
	return &list[0], nil
}

// GetSupplierGRNDetail returns a complete GRN + discrepancy notes & photo proofs strictly scoped to the supplier.
func (r *BackofficeRepository) GetSupplierGRNDetail(ctx context.Context, tenantID int64, supplierCode string, grnID int64) (*domain.GoodsReceipt, error) {
	sup := strings.TrimSpace(supplierCode)
	if sup == "" || grnID <= 0 {
		return nil, domain.ErrNotFound
	}
	var g domain.GoodsReceipt
	err := r.pool.QueryRow(ctx, `
		SELECT
			g.grn_id, g.tenant_id, g.entity_id, COALESCE(e.entity_name,''),
			g.branch_id, g.outlet_id, g.warehouse_id, COALESCE(w.warehouse_code,''), COALESCE(w.warehouse_name,''),
			COALESCE(g.receipt_source, 'DIRECT_SUPPLIER'),
			g.po_id, po.po_no,
			g.asn_id, g.asn_no,
			COALESCE(g.has_discrepancy, FALSE), g.discrepancy_summary,
			g.request_id, ir.request_no,
			g.source_entity_id, se.entity_name,
			g.event_id, ev.nama_event,
			g.grn_no, TO_CHAR(g.grn_date, 'YYYY-MM-DD'),
			g.supplier_doc_no, g.kode_suplier, COALESCE(s.nama_suplier, g.kode_suplier),
			g.total_qty::float8, g.total_cost::float8, g.landed_cost_add::float8,
			g.status, g.notes, g.received_by, g.created_at
		FROM public.t_scm_goods_receipt g
		LEFT JOIN public.t_org_entity e ON e.entity_id = g.entity_id
		LEFT JOIN public.t_org_entity se ON se.entity_id = g.source_entity_id
		LEFT JOIN public.t_inv_warehouse w ON w.warehouse_id = g.warehouse_id
		LEFT JOIN public.t_scm_purchase_order po ON po.po_id = g.po_id
		LEFT JOIN public.t_scm_inventory_request ir ON ir.request_id = g.request_id
		LEFT JOIN public.t_event ev ON ev.event_id = g.event_id
		LEFT JOIN public.t_suplier s ON s.kode_suplier = g.kode_suplier
		WHERE g.grn_id = $1
		  AND UPPER(BTRIM(COALESCE(g.kode_suplier, ''))) = UPPER($2)
		  AND ($3::bigint <= 0 OR g.tenant_id = $3::bigint)
	`, grnID, sup, tenantID).Scan(
		&g.GRNID, &g.TenantID, &g.EntityID, &g.EntityName,
		&g.BranchID, &g.OutletID, &g.WarehouseID, &g.WarehouseCode, &g.WarehouseName,
		&g.ReceiptSource,
		&g.POID, &g.PONo,
		&g.ASNID, &g.ASNNo,
		&g.HasDiscrepancy, &g.DiscrepancySummary,
		&g.RequestID, &g.RequestNo,
		&g.SourceEntityID, &g.SourceEntityName,
		&g.EventID, &g.EventName,
		&g.GRNNo, &g.GRNDate,
		&g.SupplierDocNo, &g.KodeSuplier, &g.SupplierName,
		&g.TotalQty, &g.TotalCost, &g.LandedCostAdd,
		&g.Status, &g.Notes, &g.ReceivedBy, &g.CreatedAt,
	)
	if errors.Is(err, pgx.ErrNoRows) {
		return nil, domain.ErrNotFound
	}
	if err != nil {
		return nil, err
	}

	rows, err := r.pool.Query(ctx, `
		SELECT
			i.grn_item_id, i.grn_id, i.po_item_id, i.asn_item_id, i.request_item_id, i.location_id, l.location_code,
			i.kode_produk, COALESCE(p.nama_produk, i.kode_produk),
			COALESCE(i.qty_expected, 0)::float8, i.qty_received::float8, COALESCE(i.qty_damaged, 0)::float8,
			i.unit_cost::float8, i.landed_unit_cost::float8,
			i.batch_no, CASE WHEN i.expiry_date IS NOT NULL THEN TO_CHAR(i.expiry_date, 'YYYY-MM-DD') ELSE NULL END,
			i.discrepancy_reason, i.discrepancy_note, i.discrepancy_photo_url,
			i.notes
		FROM public.t_scm_goods_receipt_item i
		LEFT JOIN public.t_inv_location l ON l.location_id = i.location_id
		LEFT JOIN public.t_produk p ON p.kode_produk = i.kode_produk
		WHERE i.grn_id = $1
		ORDER BY i.grn_item_id ASC
	`, grnID)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	items := make([]domain.GoodsReceiptItem, 0)
	for rows.Next() {
		var it domain.GoodsReceiptItem
		if err := rows.Scan(
			&it.GRNItemID, &it.GRNID, &it.POItemID, &it.ASNItemID, &it.RequestItemID, &it.LocationID, &it.LocationCode,
			&it.KodeProduk, &it.NamaProduk,
			&it.QtyExpected, &it.QtyReceived, &it.QtyDamaged,
			&it.UnitCost, &it.LandedUnitCost,
			&it.BatchNo, &it.ExpiryDate,
			&it.DiscrepancyReason, &it.DiscrepancyNote, &it.DiscrepancyPhotoURL,
			&it.Notes,
		); err != nil {
			return nil, err
		}
		items = append(items, it)
	}
	g.Items = items
	return &g, rows.Err()
}
