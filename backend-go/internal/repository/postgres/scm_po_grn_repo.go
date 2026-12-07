package postgres

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"math"
	"strings"
	"time"

	"github.com/jackc/pgx/v5"

	"syspro-pos/backend/internal/database"
	"syspro-pos/backend/internal/domain"
)

type warehouseOrgContext struct {
	WarehouseID   int64
	TenantID      int64
	EntityID      int64
	BranchID      *int64
	OutletID      *int64
	WarehouseCode string
	OutletCode    string
	AllowNegStock bool
}

func loadWarehouseOrgContext(ctx context.Context, tx pgx.Tx, warehouseID int64) (*warehouseOrgContext, error) {
	var wc warehouseOrgContext
	if err := tx.QueryRow(ctx, `
		SELECT
			w.warehouse_id,
			COALESCE(w.tenant_id, 1),
			COALESCE(w.entity_id, 0),
			w.branch_id,
			w.outlet_id,
			w.warehouse_code,
			COALESCE(o.outlet_code, w.warehouse_code),
			COALESCE(w.allow_negative_stock, FALSE)
		FROM public.t_inv_warehouse w
		LEFT JOIN public.t_org_outlet o ON o.outlet_id = w.outlet_id
		WHERE w.warehouse_id = $1`, warehouseID).Scan(
		&wc.WarehouseID, &wc.TenantID, &wc.EntityID, &wc.BranchID, &wc.OutletID,
		&wc.WarehouseCode, &wc.OutletCode, &wc.AllowNegStock,
	); err != nil {
		if errors.Is(err, pgx.ErrNoRows) {
			return nil, fmt.Errorf("%w: gudang tidak ditemukan (id=%d)", domain.ErrNotFound, warehouseID)
		}
		return nil, err
	}
	if tenantFilter := domain.EffectiveTenantFilter(ctx); tenantFilter != nil && *tenantFilter != wc.TenantID {
		return nil, fmt.Errorf("%w: akses gudang lintas tenant ditolak", domain.ErrForbidden)
	}
	if wc.EntityID <= 0 {
		return nil, fmt.Errorf("%w: gudang belum terikat ke Entitas (PT)", domain.ErrInvalidInput)
	}
	return &wc, nil
}

// nextERPDocNo atomically advances public.t_erp_doc_sequence using WIB period YYMM.
func nextERPDocNo(ctx context.Context, tx pgx.Tx, tenantID int64, docType, fallbackPrefix string) (string, error) {
	loc, _ := time.LoadLocation("Asia/Jakarta")
	if loc == nil {
		loc = time.FixedZone("WIB", 7*3600)
	}
	period := time.Now().In(loc).Format("0601")

	var seqID int64
	var prefix, curPeriod string
	var lastNum int64
	var padding int

	err := tx.QueryRow(ctx, `
		SELECT sequence_id, prefix, current_period, last_number, padding
		FROM public.t_erp_doc_sequence
		WHERE tenant_id = $1 AND entity_id IS NULL AND outlet_id IS NULL AND doc_type = $2
		FOR UPDATE`, tenantID, docType).Scan(&seqID, &prefix, &curPeriod, &lastNum, &padding)
	if errors.Is(err, pgx.ErrNoRows) {
		prefix = fallbackPrefix
		padding = 5
		lastNum = 1
		if err := tx.QueryRow(ctx, `
			INSERT INTO public.t_erp_doc_sequence (tenant_id, doc_type, prefix, period_format, current_period, last_number, padding)
			VALUES ($1, $2, $3, 'YYMM', $4, 1, 5)
			RETURNING sequence_id`, tenantID, docType, prefix, period).Scan(&seqID); err != nil {
			return "", err
		}
		return fmt.Sprintf("%s-%s-%0*d", prefix, period, padding, lastNum), nil
	}
	if err != nil {
		return "", err
	}

	if curPeriod != period {
		lastNum = 1
	} else {
		lastNum++
	}
	if padding < 3 {
		padding = 5
	}
	if _, err := tx.Exec(ctx, `
		UPDATE public.t_erp_doc_sequence
		SET current_period = $2, last_number = $3, updated_at = NOW()
		WHERE sequence_id = $1`, seqID, period, lastNum); err != nil {
		return "", err
	}
	return fmt.Sprintf("%s-%s-%0*d", prefix, period, padding, lastNum), nil
}

func resolveDefaultLocationID(ctx context.Context, tx pgx.Tx, warehouseID int64, requested *int64) (*int64, error) {
	if requested != nil && *requested > 0 {
		var ok int64
		if err := tx.QueryRow(ctx, `SELECT location_id FROM public.t_inv_location WHERE location_id = $1 AND warehouse_id = $2`, *requested, warehouseID).Scan(&ok); err == nil {
			return requested, nil
		}
	}
	var locID int64
	err := tx.QueryRow(ctx, `
		SELECT location_id FROM public.t_inv_location
		WHERE warehouse_id = $1 AND COALESCE(is_active, TRUE) = TRUE
		ORDER BY COALESCE(is_default, FALSE) DESC, location_id ASC
		LIMIT 1`, warehouseID).Scan(&locID)
	if errors.Is(err, pgx.ErrNoRows) {
		return nil, nil
	}
	if err != nil {
		return nil, err
	}
	return &locID, nil
}

// applyWarehouseStockDelta atomically updates both WMS (t_inv_stock_on_hand) and POS operational stock
// (t_stok_lokasi + t_stok_histori) inside the same DB transaction.
func applyWarehouseStockDelta(
	ctx context.Context,
	tx pgx.Tx,
	wc *warehouseOrgContext,
	locationID *int64,
	kodeProduk string,
	batchNo string,
	expiryDate *string,
	qtyDelta float64,
	unitCost float64,
	refDocNo string,
	remark string,
) error {
	locID, err := resolveDefaultLocationID(ctx, tx, wc.WarehouseID, locationID)
	if err != nil {
		return err
	}
	batchTrim := strings.TrimSpace(batchNo)

	// 1. Upsert public.t_inv_stock_on_hand (modern WMS ledger)
	var expArg any
	if expiryDate != nil && strings.TrimSpace(*expiryDate) != "" {
		expArg = strings.TrimSpace(*expiryDate)
	}
	var stockID int64
	var curQty float64
	err = tx.QueryRow(ctx, `
		SELECT stock_id, COALESCE(qty_on_hand, 0)::float8
		FROM public.t_inv_stock_on_hand
		WHERE warehouse_id = $1
		  AND COALESCE(location_id, 0) = COALESCE($2::bigint, 0)
		  AND kode_produk = $3
		  AND COALESCE(batch_no, '') = $4
		FOR UPDATE`, wc.WarehouseID, locID, kodeProduk, batchTrim).Scan(&stockID, &curQty)
	if errors.Is(err, pgx.ErrNoRows) {
		if qtyDelta < 0 && !wc.AllowNegStock {
			return fmt.Errorf("%w: stok produk %s di gudang %s tidak mencukupi (tersedia 0)", domain.ErrInvalidInput, kodeProduk, wc.WarehouseCode)
		}
		_, err = tx.Exec(ctx, `
			INSERT INTO public.t_inv_stock_on_hand (
				tenant_id, entity_id, warehouse_id, location_id, kode_produk,
				batch_no, expiry_date, qty_on_hand, qty_reserved, avg_cost, updated_at
			)
			VALUES ($1, $2, $3, $4, $5, NULLIF($6, ''), $7::date, $8, 0, $9, NOW())`,
			wc.TenantID, wc.EntityID, wc.WarehouseID, locID, kodeProduk,
			batchTrim, expArg, qtyDelta, unitCost,
		)
		if err != nil {
			return fmt.Errorf("insert t_inv_stock_on_hand (%s): %w", kodeProduk, err)
		}
	} else if err != nil {
		return err
	} else {
		newQty := curQty + qtyDelta
		if newQty < 0 && !wc.AllowNegStock {
			return fmt.Errorf("%w: stok produk %s di gudang %s tidak mencukupi (tersedia %.2f, diminta %.2f)", domain.ErrInvalidInput, kodeProduk, wc.WarehouseCode, curQty, math.Abs(qtyDelta))
		}
		_, err = tx.Exec(ctx, `
			UPDATE public.t_inv_stock_on_hand
			SET qty_on_hand = $2,
			    avg_cost    = CASE WHEN $3 > 0 AND $4 > 0 THEN $3 ELSE avg_cost END,
			    expiry_date = COALESCE($5::date, expiry_date),
			    updated_at  = NOW()
			WHERE stock_id = $1`, stockID, newQty, unitCost, qtyDelta, expArg)
		if err != nil {
			return fmt.Errorf("update t_inv_stock_on_hand (%s): %w", kodeProduk, err)
		}
	}

	// 2. Sync public.t_stok_lokasi (immediate POS cashier visibility)
	qtyInt := int(math.Round(qtyDelta))
	if qtyInt != 0 {
		_, err = tx.Exec(ctx, `
			INSERT INTO public.t_stok_lokasi (
				kode_cabang, kode_produk, qty_fisik, qty_booked,
				tenant_id, entity_id, branch_id, outlet_id, warehouse_id
			)
			VALUES ($1, $2, $3, 0, $4, $5, $6, $7, $8)
			ON CONFLICT (kode_cabang, kode_produk) DO UPDATE SET
				qty_fisik    = COALESCE(t_stok_lokasi.qty_fisik, 0) + EXCLUDED.qty_fisik,
				tenant_id    = COALESCE(t_stok_lokasi.tenant_id, EXCLUDED.tenant_id),
				entity_id    = COALESCE(t_stok_lokasi.entity_id, EXCLUDED.entity_id),
				branch_id    = COALESCE(t_stok_lokasi.branch_id, EXCLUDED.branch_id),
				outlet_id    = COALESCE(t_stok_lokasi.outlet_id, EXCLUDED.outlet_id),
				warehouse_id = COALESCE(t_stok_lokasi.warehouse_id, EXCLUDED.warehouse_id)`,
			wc.OutletCode, kodeProduk, qtyInt,
			wc.TenantID, wc.EntityID, wc.BranchID, wc.OutletID, wc.WarehouseID,
		)
		if err != nil {
			return fmt.Errorf("sync t_stok_lokasi (%s): %w", kodeProduk, err)
		}
	}

	// 3. Audit trail in public.t_stok_histori
	_, err = tx.Exec(ctx, `
		INSERT INTO public.t_stok_histori (
			histori_oid, tanggal, no_transaksi, kode_pameran,
			tenant_id, entity_id, branch_id, outlet_id, warehouse_id,
			kode_produk, jumlah, keterangan
		)
		VALUES (gen_random_uuid(), NOW(), $1, $2, $3, $4, $5, $6, $7, $8, $9, $10)`,
		refDocNo, wc.OutletCode,
		wc.TenantID, wc.EntityID, wc.BranchID, wc.OutletID, wc.WarehouseID,
		kodeProduk, qtyDelta, truncateString(remark, 150),
	)
	return err
}

// ListPurchaseOrders lists POs strictly isolated by tenant_id.
func (r *BackofficeRepository) ListPurchaseOrders(ctx context.Context, status string, entityID, warehouseID *int64, search string) ([]domain.PurchaseOrder, error) {
	where := []string{"1=1"}
	args := make([]any, 0, 6)
	idx := 1

	if tf := domain.EffectiveTenantFilter(ctx); tf != nil {
		where = append(where, fmt.Sprintf("po.tenant_id = $%d", idx))
		args = append(args, *tf)
		idx++
	}
	if st := strings.ToUpper(strings.TrimSpace(status)); st != "" && st != "ALL" {
		where = append(where, fmt.Sprintf("po.status = $%d", idx))
		args = append(args, st)
		idx++
	}
	if entityID != nil && *entityID > 0 {
		where = append(where, fmt.Sprintf("po.entity_id = $%d", idx))
		args = append(args, *entityID)
		idx++
	}
	if warehouseID != nil && *warehouseID > 0 {
		where = append(where, fmt.Sprintf("po.warehouse_id = $%d", idx))
		args = append(args, *warehouseID)
		idx++
	}
	if q := strings.TrimSpace(search); q != "" {
		like := "%" + q + "%"
		where = append(where, fmt.Sprintf("(po.po_no ILIKE $%d OR COALESCE(po.supplier_name,'') ILIKE $%d OR COALESCE(po.kode_suplier,'') ILIKE $%d)", idx, idx, idx))
		args = append(args, like)
		idx++
	}

	rows, err := r.pool.Query(ctx, `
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
			po.notes, po.approved_by, po.approved_at, po.created_by, po.created_at,
			COALESCE(agg.item_cnt, 0), COALESCE(agg.tot_ord, 0)::float8, COALESCE(agg.tot_rcv, 0)::float8
		FROM public.t_scm_purchase_order po
		LEFT JOIN public.t_org_entity e ON e.entity_id = po.entity_id
		LEFT JOIN public.t_inv_warehouse w ON w.warehouse_id = po.warehouse_id
		LEFT JOIN public.t_suplier s ON s.kode_suplier = po.kode_suplier
		LEFT JOIN LATERAL (
			SELECT COUNT(*)::int AS item_cnt,
			       COALESCE(SUM(qty_ordered), 0) AS tot_ord,
			       COALESCE(SUM(qty_received), 0) AS tot_rcv
			FROM public.t_scm_purchase_order_item i
			WHERE i.po_id = po.po_id
		) agg ON TRUE
		WHERE `+strings.Join(where, " AND ")+`
		ORDER BY po.created_at DESC, po.po_id DESC
		LIMIT 200`, args...)
	if err != nil {
		return nil, err
	}
	defer rows.Close()

	out := make([]domain.PurchaseOrder, 0)
	for rows.Next() {
		var p domain.PurchaseOrder
		if err := rows.Scan(
			&p.POID, &p.TenantID, &p.EntityID, &p.EntityName,
			&p.BranchID, &p.OutletID, &p.WarehouseID, &p.WarehouseCode, &p.WarehouseName,
			&p.PONo, &p.PODate, &p.ExpectedDate,
			&p.KodeSuplier, &p.SupplierName,
			&p.CurrencyCode, &p.PaymentTermDay,
			&p.Subtotal, &p.DiscountAmount, &p.TaxAmount, &p.GrandTotal,
			&p.Status,
			&p.SupplierAckStatus, &p.SupplierAckAt, &p.SupplierAckBy, &p.SupplierETADate, &p.SupplierAckNote,
			&p.Notes, &p.ApprovedBy, &p.ApprovedAt, &p.CreatedBy, &p.CreatedAt,
			&p.ItemCount, &p.TotalOrdered, &p.TotalReceived,
		); err != nil {
			return nil, err
		}
		out = append(out, p)
	}
	return out, rows.Err()
}

// GetPurchaseOrder returns a single PO with all its line items.
func (r *BackofficeRepository) GetPurchaseOrder(ctx context.Context, poID int64) (*domain.PurchaseOrder, error) {
	list, err := r.ListPurchaseOrders(ctx, "ALL", nil, nil, "")
	if err != nil {
		return nil, err
	}
	var found *domain.PurchaseOrder
	for i := range list {
		if list[i].POID == poID {
			found = &list[i]
			break
		}
	}
	if found == nil {
		return nil, domain.ErrNotFound
	}

	rows, err := r.pool.Query(ctx, `
		SELECT po_item_id, po_id, seq, kode_produk, COALESCE(nama_produk, kode_produk),
		       uom, qty_ordered::float8, qty_received::float8, unit_cost::float8,
		       discount_pct::float8, tax_pct::float8, line_total::float8, notes
		FROM public.t_scm_purchase_order_item
		WHERE po_id = $1
		ORDER BY seq ASC, po_item_id ASC`, poID)
	if err != nil {
		return nil, err
	}
	defer rows.Close()

	items := make([]domain.PurchaseOrderItem, 0)
	for rows.Next() {
		var it domain.PurchaseOrderItem
		if err := rows.Scan(
			&it.POItemID, &it.POID, &it.Seq, &it.KodeProduk, &it.NamaProduk,
			&it.UOM, &it.QtyOrdered, &it.QtyReceived, &it.UnitCost,
			&it.DiscountPct, &it.TaxPct, &it.LineTotal, &it.Notes,
		); err != nil {
			return nil, err
		}
		items = append(items, it)
	}
	found.Items = items
	return found, rows.Err()
}

// CreatePurchaseOrder creates a new PO with atomic ERP document numbering.
func (r *BackofficeRepository) CreatePurchaseOrder(ctx context.Context, in domain.PurchaseOrderCreateInput, actor string) (*domain.PurchaseOrder, error) {
	if in.WarehouseID <= 0 {
		return nil, fmt.Errorf("%w: gudang tujuan wajib dipilih", domain.ErrInvalidInput)
	}
	kodeSup := strings.TrimSpace(in.KodeSuplier)
	if kodeSup == "" {
		return nil, fmt.Errorf("%w: supplier wajib dipilih", domain.ErrInvalidInput)
	}
	if len(in.Items) == 0 {
		return nil, fmt.Errorf("%w: minimal 1 barang harus dimasukkan ke PO", domain.ErrInvalidInput)
	}
	if strings.TrimSpace(actor) == "" {
		actor = "SYSTEM"
	}

	poDate := strings.TrimSpace(in.PODate)
	if poDate == "" {
		poDate = time.Now().Format("2006-01-02")
	}
	var expDate any
	if s := strings.TrimSpace(in.ExpectedDate); s != "" {
		expDate = s
	}

	var newPOID int64
	err := database.WithTx(ctx, r.pool, pgx.TxOptions{}, func(tx pgx.Tx) error {
		wc, err := loadWarehouseOrgContext(ctx, tx, in.WarehouseID)
		if err != nil {
			return err
		}

		var supName string
		if err := tx.QueryRow(ctx, `SELECT COALESCE(nama_suplier, kode_suplier) FROM public.t_suplier WHERE kode_suplier = $1`, kodeSup).Scan(&supName); err != nil {
			if errors.Is(err, pgx.ErrNoRows) {
				return fmt.Errorf("%w: supplier (%s) tidak ditemukan", domain.ErrInvalidInput, kodeSup)
			}
			return err
		}

		poNo, err := nextERPDocNo(ctx, tx, wc.TenantID, "PO", "PO")
		if err != nil {
			return err
		}

		var subtotal float64
		type resolvedItem struct {
			code, name, uom, notes     string
			qty, cost, disc, tax, line float64
		}
		lines := make([]resolvedItem, 0, len(in.Items))
		for _, it := range in.Items {
			code := strings.TrimSpace(it.KodeProduk)
			if code == "" || it.QtyOrdered <= 0 {
				return fmt.Errorf("%w: kode produk dan qty (>0) wajib diisi", domain.ErrInvalidInput)
			}
			var prodName string
			var prodHPP float64
			if err := tx.QueryRow(ctx, `SELECT COALESCE(nama_produk, kode_produk), COALESCE(hpp, 0)::float8 FROM public.t_produk WHERE kode_produk = $1`, code).Scan(&prodName, &prodHPP); err != nil {
				return fmt.Errorf("%w: produk %s tidak ditemukan", domain.ErrInvalidInput, code)
			}
			cost := it.UnitCost
			if cost <= 0 {
				cost = prodHPP
			}
			gross := it.QtyOrdered * cost
			net := gross * (1 - it.DiscountPct/100) * (1 + it.TaxPct/100)
			subtotal += net
			uom := strings.TrimSpace(it.UOM)
			if uom == "" {
				uom = "PCS"
			}
			lines = append(lines, resolvedItem{
				code: code, name: prodName, uom: uom, notes: strings.TrimSpace(it.Notes),
				qty: it.QtyOrdered, cost: cost, disc: it.DiscountPct, tax: it.TaxPct, line: net,
			})
		}

		grandTotal := subtotal - in.DiscountAmount + in.TaxAmount
		if grandTotal < 0 {
			grandTotal = 0
		}
		status := "DRAFT"
		var approvedBy any
		var approvedAt any
		if in.AutoApprove {
			status = "APPROVED"
			approvedBy = actor
			approvedAt = time.Now()
		}

		if err := tx.QueryRow(ctx, `
			INSERT INTO public.t_scm_purchase_order (
				tenant_id, entity_id, branch_id, outlet_id, warehouse_id,
				po_no, po_date, expected_date, kode_suplier, supplier_name,
				payment_term_day, subtotal, discount_amount, tax_amount, grand_total,
				status, notes, approved_by, approved_at, created_by, updated_by
			)
			VALUES ($1,$2,$3,$4,$5,$6,$7::date,$8::date,$9,$10,$11,$12,$13,$14,$15,$16,NULLIF($17,''),$18,$19,$20,$20)
			RETURNING po_id`,
			wc.TenantID, wc.EntityID, wc.BranchID, wc.OutletID, wc.WarehouseID,
			poNo, poDate, expDate, kodeSup, supName,
			in.PaymentTermDay, subtotal, in.DiscountAmount, in.TaxAmount, grandTotal,
			status, strings.TrimSpace(in.Notes), approvedBy, approvedAt, actor,
		).Scan(&newPOID); err != nil {
			return err
		}

		for i, ln := range lines {
			if _, err := tx.Exec(ctx, `
				INSERT INTO public.t_scm_purchase_order_item (
					tenant_id, po_id, seq, kode_produk, nama_produk, uom,
					qty_ordered, qty_received, unit_cost, discount_pct, tax_pct, line_total, notes
				)
				VALUES ($1,$2,$3,$4,$5,$6,$7,0,$8,$9,$10,$11,NULLIF($12,''))`,
				wc.TenantID, newPOID, i+1, ln.code, ln.name, ln.uom,
				ln.qty, ln.cost, ln.disc, ln.tax, ln.line, ln.notes,
			); err != nil {
				return err
			}
		}
		return nil
	})
	if err != nil {
		return nil, err
	}
	return r.GetPurchaseOrder(ctx, newPOID)
}

// UpdatePurchaseOrderStatus transitions PO status (e.g. DRAFT -> APPROVED or CANCELLED).
func (r *BackofficeRepository) UpdatePurchaseOrderStatus(ctx context.Context, poID int64, status, actor string) (*domain.PurchaseOrder, error) {
	st := strings.ToUpper(strings.TrimSpace(status))
	if st != "APPROVED" && st != "SUBMITTED" && st != "CLOSED" && st != "CANCELLED" {
		return nil, fmt.Errorf("%w: status PO tidak valid (%s)", domain.ErrInvalidInput, st)
	}
	if strings.TrimSpace(actor) == "" {
		actor = "SYSTEM"
	}

	args := []any{poID, st, actor}
	where := "po_id = $1"
	if tf := domain.EffectiveTenantFilter(ctx); tf != nil {
		where += " AND tenant_id = $4"
		args = append(args, *tf)
	}

	ct, err := r.pool.Exec(ctx, `
		UPDATE public.t_scm_purchase_order
		SET status      = $2,
		    approved_by = CASE WHEN $2 = 'APPROVED' THEN $3 ELSE approved_by END,
		    approved_at = CASE WHEN $2 = 'APPROVED' THEN NOW() ELSE approved_at END,
		    updated_by  = $3,
		    updated_at  = NOW()
		WHERE `+where, args...)
	if err != nil {
		return nil, err
	}
	if ct.RowsAffected() == 0 {
		return nil, domain.ErrNotFound
	}
	return r.GetPurchaseOrder(ctx, poID)
}

// ListGoodsReceipts lists GRN receiving documents within tenant boundary.
func (r *BackofficeRepository) ListGoodsReceipts(ctx context.Context, entityID, warehouseID *int64, kodeSuplier, search string) ([]domain.GoodsReceipt, error) {
	where := []string{"1=1"}
	args := make([]any, 0, 6)
	idx := 1

	if tf := domain.EffectiveTenantFilter(ctx); tf != nil {
		where = append(where, fmt.Sprintf("g.tenant_id = $%d", idx))
		args = append(args, *tf)
		idx++
	}
	if entityID != nil && *entityID > 0 {
		where = append(where, fmt.Sprintf("g.entity_id = $%d", idx))
		args = append(args, *entityID)
		idx++
	}
	if warehouseID != nil && *warehouseID > 0 {
		where = append(where, fmt.Sprintf("g.warehouse_id = $%d", idx))
		args = append(args, *warehouseID)
		idx++
	}
	if sup := strings.TrimSpace(kodeSuplier); sup != "" {
		where = append(where, fmt.Sprintf("g.kode_suplier = $%d", idx))
		args = append(args, sup)
		idx++
	}
	if q := strings.TrimSpace(search); q != "" {
		like := "%" + q + "%"
		where = append(where, fmt.Sprintf("(g.grn_no ILIKE $%d OR COALESCE(g.supplier_doc_no,'') ILIKE $%d OR COALESCE(s.nama_suplier,'') ILIKE $%d OR COALESCE(se.entity_name,'') ILIKE $%d OR COALESCE(ir.request_no,'') ILIKE $%d)", idx, idx, idx, idx, idx))
		args = append(args, like)
		idx++
	}

	rows, err := r.pool.Query(ctx, `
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
		WHERE `+strings.Join(where, " AND ")+`
		ORDER BY g.grn_date DESC, g.created_at DESC, g.grn_id DESC
		LIMIT 500`, args...)
	if err != nil {
		return nil, err
	}
	defer rows.Close()

	out := make([]domain.GoodsReceipt, 0)
	for rows.Next() {
		var g domain.GoodsReceipt
		if err := rows.Scan(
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
		); err != nil {
			return nil, err
		}
		out = append(out, g)
	}
	return out, rows.Err()
}

// GetGoodsReceipt fetches a single GRN header with all its received line items.
func (r *BackofficeRepository) GetGoodsReceipt(ctx context.Context, grnID int64) (*domain.GoodsReceipt, error) {
	list, err := r.ListGoodsReceipts(ctx, nil, nil, "", "")
	if err != nil {
		return nil, err
	}
	var found *domain.GoodsReceipt
	for i := range list {
		if list[i].GRNID == grnID {
			found = &list[i]
			break
		}
	}
	if found == nil {
		return nil, domain.ErrNotFound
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
		ORDER BY i.grn_item_id ASC`, grnID)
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
	found.Items = items
	return found, rows.Err()
}

// CreateGoodsReceipt atomically receives goods from PO, Inventory Request, Internal Group Drop (Push),
// Exhibition/Event Support, or Direct Supplier — including auto-SKU creation from Excel/XML imports.
func (r *BackofficeRepository) CreateGoodsReceipt(ctx context.Context, in domain.GoodsReceiptCreateInput, actor string) (*domain.GoodsReceipt, error) {
	if len(in.Items) == 0 {
		return nil, fmt.Errorf("%w: minimal 1 item penerimaan harus diisi", domain.ErrInvalidInput)
	}
	if strings.TrimSpace(actor) == "" {
		actor = "SYSTEM"
	}
	grnDate := strings.TrimSpace(in.GRNDate)
	if grnDate == "" {
		grnDate = time.Now().Format("2006-01-02")
	}

	source := strings.ToUpper(strings.TrimSpace(in.ReceiptSource))
	if source == "" {
		switch {
		case in.POID != nil && *in.POID > 0:
			source = "FROM_PO"
		case in.RequestID != nil && *in.RequestID > 0:
			source = "INVENTORY_REQUEST"
		case in.EventID != nil && *in.EventID > 0:
			source = "EVENT_SUPPORT"
		case in.SourceEntityID != nil && *in.SourceEntityID > 0:
			source = "INTERNAL_PUSH"
		default:
			source = "DIRECT_SUPPLIER"
		}
	}
	validSources := map[string]bool{
		"FROM_PO": true, "INVENTORY_REQUEST": true, "INTERNAL_PUSH": true,
		"EVENT_SUPPORT": true, "DIRECT_SUPPLIER": true,
	}
	if !validSources[source] {
		return nil, fmt.Errorf("%w: sumber penerimaan GRN tidak valid (%s)", domain.ErrInvalidInput, source)
	}

	var newGRNID int64
	err := database.WithTx(ctx, r.pool, pgx.TxOptions{}, func(tx pgx.Tx) error {
		warehouseID := in.WarehouseID
		kodeSup := strings.TrimSpace(in.KodeSuplier)
		sourceEntityID := in.SourceEntityID
		eventID := in.EventID
		poID := in.POID
		supplierDocNo := strings.TrimSpace(in.SupplierDocNo)
		var asnNo string

		// Inherit PO, warehouse, supplier & SJ number from ASN when receiving via Scan QR e-Surat Jalan
		if in.ASNID != nil && *in.ASNID > 0 {
			var asnWh int64
			var asnPO *int64
			var asnSup, asnSJ, asnStatus string
			if err := tx.QueryRow(ctx, `
				SELECT warehouse_id, po_id, COALESCE(kode_suplier,''), asn_no, COALESCE(supplier_sj_no,''), status
				FROM public.t_scm_asn_shipment
				WHERE asn_id = $1 FOR UPDATE`, *in.ASNID).Scan(&asnWh, &asnPO, &asnSup, &asnNo, &asnSJ, &asnStatus); err != nil {
				return fmt.Errorf("%w: ASN / e-Surat Jalan tidak ditemukan", domain.ErrNotFound)
			}
			if asnStatus == "CANCELLED" || asnStatus == "RECEIVED" {
				return fmt.Errorf("%w: ASN %s berstatus %s tidak dapat diterima lagi", domain.ErrInvalidInput, asnNo, asnStatus)
			}
			if warehouseID <= 0 {
				warehouseID = asnWh
			}
			if poID == nil && asnPO != nil {
				poID = asnPO
			}
			if kodeSup == "" {
				kodeSup = asnSup
			}
			if supplierDocNo == "" {
				if asnSJ != "" {
					supplierDocNo = asnSJ
				} else {
					supplierDocNo = asnNo
				}
			}
		}

		// Inherit warehouse & supplier from PO when PO is referenced
		if poID != nil && *poID > 0 {
			var poWh int64
			var poSup, poStatus string
			if err := tx.QueryRow(ctx, `
				SELECT warehouse_id, COALESCE(kode_suplier,''), status
				FROM public.t_scm_purchase_order
				WHERE po_id = $1 FOR UPDATE`, *poID).Scan(&poWh, &poSup, &poStatus); err != nil {
				return fmt.Errorf("%w: PO tidak ditemukan", domain.ErrNotFound)
			}
			if poStatus == "CANCELLED" || poStatus == "CLOSED" {
				return fmt.Errorf("%w: PO berstatus %s tidak dapat diterima lagi", domain.ErrInvalidInput, poStatus)
			}
			if warehouseID <= 0 {
				warehouseID = poWh
			}
			if kodeSup == "" {
				kodeSup = poSup
			}
		}

		// Inherit warehouse, source entity, & event from Inventory Request when referenced
		if in.RequestID != nil && *in.RequestID > 0 {
			var irWh int64
			var irSrcEnt *int64
			var irEvt *int
			var irStatus string
			if err := tx.QueryRow(ctx, `
				SELECT request_warehouse_id, source_entity_id, event_id, status
				FROM public.t_scm_inventory_request
				WHERE request_id = $1 FOR UPDATE`, *in.RequestID).Scan(&irWh, &irSrcEnt, &irEvt, &irStatus); err != nil {
				return fmt.Errorf("%w: Inventory Request tidak ditemukan", domain.ErrNotFound)
			}
			if irStatus == "CANCELLED" {
				return fmt.Errorf("%w: Inventory Request yang dibatalkan tidak dapat diterima", domain.ErrInvalidInput)
			}
			if warehouseID <= 0 {
				warehouseID = irWh
			}
			if sourceEntityID == nil && irSrcEnt != nil {
				sourceEntityID = irSrcEnt
			}
			if eventID == nil && irEvt != nil {
				eventID = irEvt
			}
		}

		if warehouseID <= 0 {
			return fmt.Errorf("%w: gudang penerima wajib dipilih", domain.ErrInvalidInput)
		}

		wc, err := loadWarehouseOrgContext(ctx, tx, warehouseID)
		if err != nil {
			return err
		}
		grnNo, err := nextERPDocNo(ctx, tx, wc.TenantID, "GRN", "GRN")
		if err != nil {
			return err
		}

		var totalQty, totalCost float64
		hasDiscrepancy := false
		discParts := make([]string, 0)
		for _, it := range in.Items {
			if strings.TrimSpace(it.KodeProduk) == "" || (it.QtyReceived <= 0 && it.QtyDamaged <= 0) {
				return fmt.Errorf("%w: kode produk dan qty terima (>0) wajib diisi", domain.ErrInvalidInput)
			}
			totalQty += it.QtyReceived
			totalCost += it.QtyReceived * it.UnitCost
			if (it.QtyExpected > 0 && math.Abs(it.QtyReceived-it.QtyExpected) > 0.001) || it.QtyDamaged > 0 || strings.TrimSpace(it.DiscrepancyReason) != "" {
				hasDiscrepancy = true
				reason := strings.ToUpper(strings.TrimSpace(it.DiscrepancyReason))
				if reason == "" {
					if it.QtyDamaged > 0 {
						reason = "DAMAGED"
					} else if it.QtyReceived < it.QtyExpected {
						reason = "SHORTAGE"
					} else if it.QtyReceived > it.QtyExpected {
						reason = "OVERAGE"
					}
				}
				discParts = append(discParts, fmt.Sprintf("%s [%s: kirim %.0f, terima %.0f, rusak %.0f]", strings.TrimSpace(it.KodeProduk), reason, it.QtyExpected, it.QtyReceived, it.QtyDamaged))
			}
		}
		discSummary := strings.TrimSpace(in.DiscrepancySummary)
		if discSummary == "" && len(discParts) > 0 {
			discSummary = strings.Join(discParts, "; ")
		}
		if discSummary != "" {
			hasDiscrepancy = true
		}
		landedPerUnit := 0.0
		if totalQty > 0 && in.LandedCostAdd > 0 {
			landedPerUnit = in.LandedCostAdd / totalQty
		}

		if err := tx.QueryRow(ctx, `
			INSERT INTO public.t_scm_goods_receipt (
				tenant_id, entity_id, branch_id, outlet_id, warehouse_id,
				receipt_source, po_id, asn_id, asn_no, has_discrepancy, discrepancy_summary,
				request_id, source_entity_id, event_id,
				grn_no, grn_date, supplier_doc_no, kode_suplier,
				total_qty, total_cost, landed_cost_add, status, notes, received_by
			)
			VALUES ($1,$2,$3,$4,$5,$6,$7,$8,NULLIF($9,''),$10,NULLIF($11,''),$12,$13,$14,$15,$16::date,NULLIF($17,''),NULLIF($18,''),$19,$20,$21,'POSTED',NULLIF($22,''),$23)
			RETURNING grn_id`,
			wc.TenantID, wc.EntityID, wc.BranchID, wc.OutletID, wc.WarehouseID,
			source, poID, in.ASNID, asnNo, hasDiscrepancy, discSummary,
			in.RequestID, sourceEntityID, eventID,
			grnNo, grnDate, supplierDocNo, kodeSup,
			totalQty, totalCost, in.LandedCostAdd, strings.TrimSpace(in.Notes), actor,
		).Scan(&newGRNID); err != nil {
			return err
		}

		for _, it := range in.Items {
			code := strings.TrimSpace(it.KodeProduk)
			locID, err := resolveDefaultLocationID(ctx, tx, wc.WarehouseID, it.LocationID)
			if err != nil {
				return err
			}
			landedUnit := it.UnitCost + landedPerUnit

			// Auto-create SKU in t_produk if missing (seamless Excel/XML import from Group/Supplier)
			var exists bool
			_ = tx.QueryRow(ctx, `SELECT EXISTS(SELECT 1 FROM public.t_produk WHERE kode_produk = $1)`, code).Scan(&exists)
			if !exists {
				prodName := strings.TrimSpace(it.NamaProduk)
				if prodName == "" {
					prodName = code
				}
				barcode := strings.TrimSpace(it.KodeBarcode)
				if barcode == "" {
					barcode = code
				}
				satuan := strings.TrimSpace(it.Satuan)
				if satuan == "" {
					satuan = "PCS"
				}
				hargaJual := it.HargaJual
				if hargaJual <= 0 {
					hargaJual = landedUnit
				}
				if _, err := tx.Exec(ctx, `
					INSERT INTO public.t_produk (
						tenant_id, entity_id, kode_produk, nama_produk, kode_barcode, kode_isbn,
						satuan, kode_suplier, hpp, harga, diskon, status_aktif, created_at, updated_at
					)
					VALUES ($1, $2, $3, $4, $5, NULLIF($6,''), $7, NULLIF($8,''), $9, $10, 0, 'Y', NOW(), NOW())
					ON CONFLICT (kode_produk) DO NOTHING`,
					wc.TenantID, wc.EntityID, code, prodName, barcode, strings.TrimSpace(it.KodeISBN),
					satuan, kodeSup, landedUnit, hargaJual,
				); err != nil {
					return fmt.Errorf("auto-create produk (%s): %w", code, err)
				}
			}

			var expPtr *string
			var expArg any
			if s := strings.TrimSpace(it.ExpiryDate); s != "" {
				expPtr = &s
				expArg = s
			}

			discReason := strings.ToUpper(strings.TrimSpace(it.DiscrepancyReason))
			if discReason == "" && it.QtyExpected > 0 && math.Abs(it.QtyReceived-it.QtyExpected) > 0.001 {
				if it.QtyDamaged > 0 {
					discReason = "DAMAGED"
				} else if it.QtyReceived < it.QtyExpected {
					discReason = "SHORTAGE"
				} else {
					discReason = "OVERAGE"
				}
			}

			if _, err := tx.Exec(ctx, `
				INSERT INTO public.t_scm_goods_receipt_item (
					tenant_id, grn_id, po_item_id, asn_item_id, request_item_id, location_id, kode_produk,
					qty_expected, qty_received, qty_damaged, unit_cost, landed_unit_cost,
					batch_no, expiry_date, discrepancy_reason, discrepancy_note, discrepancy_photo_url, notes
				)
				VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,NULLIF($13,''),$14::date,NULLIF($15,''),NULLIF($16,''),NULLIF($17,''),NULLIF($18,''))`,
				wc.TenantID, newGRNID, it.POItemID, it.ASNItemID, it.RequestItemID, locID, code,
				it.QtyExpected, it.QtyReceived, it.QtyDamaged, it.UnitCost, landedUnit,
				strings.TrimSpace(it.BatchNo), expArg,
				discReason, strings.TrimSpace(it.DiscrepancyNote), strings.TrimSpace(it.DiscrepancyPhotoURL), strings.TrimSpace(it.Notes),
			); err != nil {
				return fmt.Errorf("insert grn item (%s): %w", code, err)
			}

			// Update ASN item qty_received if linked
			if it.ASNItemID != nil && *it.ASNItemID > 0 {
				_, _ = tx.Exec(ctx, `
					UPDATE public.t_scm_asn_shipment_item
					SET qty_received = qty_received + $2
					WHERE asn_item_id = $1`, *it.ASNItemID, it.QtyReceived)
			} else if in.ASNID != nil && *in.ASNID > 0 {
				_, _ = tx.Exec(ctx, `
					UPDATE public.t_scm_asn_shipment_item
					SET qty_received = qty_received + $3
					WHERE asn_id = $1 AND kode_produk = $2`, *in.ASNID, code, it.QtyReceived)
			}

			// Update PO item qty_received if linked
			if it.POItemID != nil && *it.POItemID > 0 {
				_, _ = tx.Exec(ctx, `
					UPDATE public.t_scm_purchase_order_item
					SET qty_received = qty_received + $2
					WHERE po_item_id = $1`, *it.POItemID, it.QtyReceived)
			} else if poID != nil && *poID > 0 {
				_, _ = tx.Exec(ctx, `
					UPDATE public.t_scm_purchase_order_item
					SET qty_received = qty_received + $3
					WHERE po_id = $1 AND kode_produk = $2`, *poID, code, it.QtyReceived)
			}

			// Update Inventory Request item qty_fulfilled if linked
			if it.RequestItemID != nil && *it.RequestItemID > 0 {
				_, _ = tx.Exec(ctx, `
					UPDATE public.t_scm_inventory_request_item
					SET qty_fulfilled = qty_fulfilled + $2
					WHERE request_item_id = $1`, *it.RequestItemID, it.QtyReceived)
			} else if in.RequestID != nil && *in.RequestID > 0 {
				_, _ = tx.Exec(ctx, `
					UPDATE public.t_scm_inventory_request_item
					SET qty_fulfilled = qty_fulfilled + $3
					WHERE request_id = $1 AND kode_produk = $2`, *in.RequestID, code, it.QtyReceived)
			}

			// Update HPP on t_produk if requested and landedUnit > 0
			if in.UpdateHPP && landedUnit > 0 {
				_, _ = tx.Exec(ctx, `UPDATE public.t_produk SET hpp = $2, updated_at = NOW() WHERE kode_produk = $1`, code, landedUnit)
			}

			// Mutate WMS + POS stock atomically (only good received qty > 0)
			if it.QtyReceived > 0 {
				if err := applyWarehouseStockDelta(
					ctx, tx, wc, locID, code, it.BatchNo, expPtr,
					it.QtyReceived, landedUnit, grnNo,
					fmt.Sprintf("GRN [%s] %s", source, grnNo),
				); err != nil {
					return err
				}
			}
		}

		// Recompute ASN fulfillment status if linked
		if in.ASNID != nil && *in.ASNID > 0 {
			var asnRemain int
			_ = tx.QueryRow(ctx, `
				SELECT COUNT(*) FROM public.t_scm_asn_shipment_item
				WHERE asn_id = $1 AND qty_received < qty_shipped`, *in.ASNID).Scan(&asnRemain)
			nextASNStatus := "RECEIVED"
			if asnRemain > 0 && !hasDiscrepancy {
				nextASNStatus = "PARTIAL_RECEIVED"
			}
			_, _ = tx.Exec(ctx, `
				UPDATE public.t_scm_asn_shipment
				SET status = $2, grn_id = $3, updated_at = NOW()
				WHERE asn_id = $1`, *in.ASNID, nextASNStatus, newGRNID)
		}

		// Recompute PO fulfillment status if linked
		if poID != nil && *poID > 0 {
			var remain int
			_ = tx.QueryRow(ctx, `
				SELECT COUNT(*) FROM public.t_scm_purchase_order_item
				WHERE po_id = $1 AND qty_received < qty_ordered`, *poID).Scan(&remain)
			nextPOStatus := "RECEIVED"
			if remain > 0 {
				nextPOStatus = "PARTIAL_RECEIVED"
			}
			_, _ = tx.Exec(ctx, `
				UPDATE public.t_scm_purchase_order
				SET status = $2, updated_by = $3, updated_at = NOW()
				WHERE po_id = $1`, *poID, nextPOStatus, actor)
		}

		// Recompute Inventory Request fulfillment status if linked
		if in.RequestID != nil && *in.RequestID > 0 {
			var remain int
			_ = tx.QueryRow(ctx, `
				SELECT COUNT(*) FROM public.t_scm_inventory_request_item
				WHERE request_id = $1 AND qty_fulfilled < qty_requested`, *in.RequestID).Scan(&remain)
			nextIRStatus := "FULFILLED"
			if remain > 0 {
				nextIRStatus = "PARTIAL_FULFILLED"
			}
			_, _ = tx.Exec(ctx, `
				UPDATE public.t_scm_inventory_request
				SET status = $2, updated_by = $3, updated_at = NOW()
				WHERE request_id = $1`, *in.RequestID, nextIRStatus, actor)
		}

		// Record WMS inventory movement header
		isInterco := sourceEntityID != nil && *sourceEntityID > 0 && *sourceEntityID != wc.EntityID
		_, _ = tx.Exec(ctx, `
			INSERT INTO public.t_inv_movement (
				tenant_id, entity_id, branch_id, outlet_id, movement_no, movement_date,
				movement_type, ref_doc_no, ref_doc_source, to_warehouse_id, status,
				is_intercompany, counterparty_entity_id, remark, created_by
			)
			VALUES ($1,$2,$3,$4,$5,NOW(),'GRN_IN',$6,$7,$8,'POSTED',$9,$10,$11,$12)`,
			wc.TenantID, wc.EntityID, wc.BranchID, wc.OutletID,
			"MOV-"+grnNo, grnNo, "SCM_GRN_"+source, wc.WarehouseID,
			isInterco, sourceEntityID,
			truncateString(fmt.Sprintf("Penerimaan [%s] %s", source, grnNo), 200), actor,
		)

		// Auto-record Inter-Company Settlement when receiving internal Group push/event support from another Entity (PT)
		grandVal := totalCost + in.LandedCostAdd
		if isInterco && grandVal > 0 {
			icNo, err := nextERPDocNo(ctx, tx, wc.TenantID, "IC_INV", "IC")
			if err == nil {
				_, _ = tx.Exec(ctx, `
					INSERT INTO public.t_erp_intercompany_tx (
						tenant_id, seller_entity_id, buyer_entity_id,
						seller_invoice_no, buyer_bill_no, tx_date,
						subtotal_amount, tax_amount, total_amount, settlement_status,
						notes, created_by
					)
					VALUES ($1,$2,$3,$4,$5,$6::date,$7,0,$7,'OPEN',$8,$9)
					ON CONFLICT (tenant_id, seller_invoice_no) DO NOTHING`,
					wc.TenantID, *sourceEntityID, wc.EntityID,
					icNo, grnNo, grnDate, grandVal,
					fmt.Sprintf("Penerimaan Internal Group [%s] %s", source, grnNo), actor,
				)
			}
		}

		// Enqueue Accounting GL Outbox idempotently
		payload, _ := json.Marshal(map[string]any{
			"grn_no":           grnNo,
			"receipt_source":   source,
			"kode_suplier":     kodeSup,
			"source_entity_id": sourceEntityID,
			"event_id":         eventID,
			"warehouse_id":     wc.WarehouseID,
			"total_qty":        totalQty,
			"total_cost":       totalCost,
			"landed_cost_add":  in.LandedCostAdd,
		})
		_, _ = tx.Exec(ctx, `
			INSERT INTO public.t_erp_journal_outbox (
				tenant_id, entity_id, branch_id, outlet_id,
				source_module, source_doc_no, posting_date,
				total_debit, total_credit, payload_json, status
			)
			VALUES ($1,$2,$3,$4,'GRN',$5,$6::date,$7,$7,$8::jsonb,'PENDING')
			ON CONFLICT (tenant_id, source_module, source_doc_no) DO NOTHING`,
			wc.TenantID, wc.EntityID, wc.BranchID, wc.OutletID,
			grnNo, grnDate, grandVal, string(payload),
		)

		return nil
	})
	if err != nil {
		return nil, err
	}
	return r.GetGoodsReceipt(ctx, newGRNID)
}
