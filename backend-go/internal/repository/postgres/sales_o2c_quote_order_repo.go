package postgres

import (
	"context"
	"errors"
	"fmt"
	"math"
	"strings"
	"time"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"

	"syspro-pos/backend/internal/database"
	"syspro-pos/backend/internal/domain"
	"syspro-pos/backend/internal/service"
)

// SalesO2CRepository manages the B2B Order-to-Cash lifecycle:
// Sales Quotation (SQ) -> Sales Order (SO) -> Delivery Order (DO) -> AR Invoice & Sales Return / CN.
type SalesO2CRepository struct {
	pool         *pgxpool.Pool
	workflowRepo *ERPWorkflowRepository
	accRepo      *AccountingRepository
}

func NewSalesO2CRepository(pool *pgxpool.Pool, wf *ERPWorkflowRepository, acc *AccountingRepository) *SalesO2CRepository {
	return &SalesO2CRepository{
		pool:         pool,
		workflowRepo: wf,
		accRepo:      acc,
	}
}

func round2O2C(v float64) float64 {
	return math.Round(v*100) / 100
}

func defaultDateStr(raw string) string {
	s := strings.TrimSpace(raw)
	if s == "" {
		return time.Now().Format("2006-01-02")
	}
	return s
}

func upsertDocLinkTx(ctx context.Context, tx pgx.Tx, tenantID int64, entityID *int64, srcType, srcID, srcNo, dstType, dstID, dstNo, linkType string, amount float64, actor string) {
	_, _ = tx.Exec(ctx, `
		INSERT INTO public.t_erp_doc_link (
			tenant_id, entity_id,
			source_doc_type, source_doc_id, source_doc_no,
			target_doc_type, target_doc_id, target_doc_no,
			link_type, amount, created_by
		) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11)
		ON CONFLICT (tenant_id, source_doc_type, source_doc_id, target_doc_type, target_doc_id, link_type)
		DO UPDATE SET amount = EXCLUDED.amount
	`, tenantID, entityID, srcType, srcID, srcNo, dstType, dstID, dstNo, linkType, amount, actor)
}

func lookupProductMetaTx(ctx context.Context, tx pgx.Tx, kodeProduk string) (name, uom string, hpp float64) {
	uom = "PCS"
	_ = tx.QueryRow(ctx, `
		SELECT COALESCE(nama_produk, ''), COALESCE(NULLIF(BTRIM(satuan), ''), 'PCS'), COALESCE(hpp, 0)::float8
		FROM public.t_produk
		WHERE kode_produk = $1
		LIMIT 1
	`, kodeProduk).Scan(&name, &uom, &hpp)
	if name == "" {
		name = kodeProduk
	}
	return
}

// ============================================================================
// SALES QUOTATION (SQ)
// ============================================================================

func (r *SalesO2CRepository) ListQuotations(ctx context.Context, f domain.O2CListFilter) ([]domain.SalesQuotation, error) {
	tenantID := resolveERPTenantID(ctx)
	limit := f.Limit
	if limit <= 0 || limit > 200 {
		limit = 50
	}
	conds := []string{"q.tenant_id = $1"}
	args := []any{tenantID}
	idx := 2
	if v := strings.ToUpper(strings.TrimSpace(f.Status)); v != "" {
		conds = append(conds, fmt.Sprintf("UPPER(q.status) = $%d", idx))
		args = append(args, v)
		idx++
	}
	if v := strings.TrimSpace(f.Search); v != "" {
		conds = append(conds, fmt.Sprintf("(q.quotation_no ILIKE $%d OR q.customer_name ILIKE $%d OR q.kode_customer ILIKE $%d)", idx, idx, idx))
		args = append(args, "%"+v+"%")
		idx++
	}
	args = append(args, limit)

	rows, err := r.pool.Query(ctx, `
		SELECT
			q.quotation_id, q.quotation_no, q.rev_no, q.tenant_id, q.entity_id, q.branch_id, q.outlet_id, q.warehouse_id,
			COALESCE(w.warehouse_name, ''),
			TO_CHAR(q.quotation_date, 'YYYY-MM-DD'),
			COALESCE(TO_CHAR(q.valid_until, 'YYYY-MM-DD'), ''),
			q.customer_id, q.kode_customer, q.customer_name, q.payment_term_days, q.currency_code,
			q.subtotal::float8, q.discount_amount::float8, q.tax_pct::float8, q.tax_amount::float8, q.grand_total::float8,
			q.status, q.converted_so_id, COALESCE(q.notes, ''), COALESCE(q.terms_and_conditions, ''),
			COALESCE(q.created_by, ''), q.created_at, q.updated_at,
			(SELECT COUNT(*)::int FROM public.t_sls_quotation_item qi WHERE qi.quotation_id = q.quotation_id)
		FROM public.t_sls_quotation q
		LEFT JOIN public.t_inv_warehouse w ON w.warehouse_id = q.warehouse_id
		WHERE `+strings.Join(conds, " AND ")+`
		ORDER BY q.quotation_date DESC, q.quotation_id DESC
		LIMIT $`+fmt.Sprintf("%d", idx), args...)
	if err != nil {
		return nil, err
	}
	defer rows.Close()

	out := []domain.SalesQuotation{}
	for rows.Next() {
		var it domain.SalesQuotation
		if err := rows.Scan(
			&it.QuotationID, &it.QuotationNo, &it.RevNo, &it.TenantID, &it.EntityID, &it.BranchID, &it.OutletID, &it.WarehouseID,
			&it.WarehouseName, &it.QuotationDate, &it.ValidUntil,
			&it.CustomerID, &it.KodeCustomer, &it.CustomerName, &it.PaymentTermDays, &it.CurrencyCode,
			&it.Subtotal, &it.DiscountAmount, &it.TaxPct, &it.TaxAmount, &it.GrandTotal,
			&it.Status, &it.ConvertedSOID, &it.Notes, &it.TermsAndConditions,
			&it.CreatedBy, &it.CreatedAt, &it.UpdatedAt, &it.ItemCount,
		); err != nil {
			return nil, err
		}
		out = append(out, it)
	}
	return out, rows.Err()
}

func (r *SalesO2CRepository) GetQuotation(ctx context.Context, quotationID int64) (*domain.SalesQuotation, error) {
	tenantID := resolveERPTenantID(ctx)
	var it domain.SalesQuotation
	err := r.pool.QueryRow(ctx, `
		SELECT
			q.quotation_id, q.quotation_no, q.rev_no, q.tenant_id, q.entity_id, q.branch_id, q.outlet_id, q.warehouse_id,
			COALESCE(w.warehouse_name, ''),
			TO_CHAR(q.quotation_date, 'YYYY-MM-DD'),
			COALESCE(TO_CHAR(q.valid_until, 'YYYY-MM-DD'), ''),
			q.customer_id, q.kode_customer, q.customer_name, q.payment_term_days, q.currency_code,
			q.subtotal::float8, q.discount_amount::float8, q.tax_pct::float8, q.tax_amount::float8, q.grand_total::float8,
			q.status, q.converted_so_id, COALESCE(q.notes, ''), COALESCE(q.terms_and_conditions, ''),
			COALESCE(q.created_by, ''), q.created_at, q.updated_at
		FROM public.t_sls_quotation q
		LEFT JOIN public.t_inv_warehouse w ON w.warehouse_id = q.warehouse_id
		WHERE q.quotation_id = $1 AND q.tenant_id = $2
	`, quotationID, tenantID).Scan(
		&it.QuotationID, &it.QuotationNo, &it.RevNo, &it.TenantID, &it.EntityID, &it.BranchID, &it.OutletID, &it.WarehouseID,
		&it.WarehouseName, &it.QuotationDate, &it.ValidUntil,
		&it.CustomerID, &it.KodeCustomer, &it.CustomerName, &it.PaymentTermDays, &it.CurrencyCode,
		&it.Subtotal, &it.DiscountAmount, &it.TaxPct, &it.TaxAmount, &it.GrandTotal,
		&it.Status, &it.ConvertedSOID, &it.Notes, &it.TermsAndConditions,
		&it.CreatedBy, &it.CreatedAt, &it.UpdatedAt,
	)
	if errors.Is(err, pgx.ErrNoRows) {
		return nil, domain.ErrNotFound
	}
	if err != nil {
		return nil, err
	}

	rows, err := r.pool.Query(ctx, `
		SELECT quotation_item_id, quotation_id, seq, kode_produk, nama_produk, uom,
		       qty::float8, unit_price::float8, discount_pct::float8, line_total::float8, COALESCE(notes, '')
		FROM public.t_sls_quotation_item
		WHERE quotation_id = $1
		ORDER BY seq ASC, quotation_item_id ASC
	`, quotationID)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	for rows.Next() {
		var l domain.SalesQuotationItem
		if err := rows.Scan(&l.QuotationItemID, &l.QuotationID, &l.Seq, &l.KodeProduk, &l.NamaProduk, &l.UOM,
			&l.Qty, &l.UnitPrice, &l.DiscountPct, &l.LineTotal, &l.Notes); err != nil {
			return nil, err
		}
		it.Items = append(it.Items, l)
	}
	it.ItemCount = len(it.Items)
	return &it, rows.Err()
}

func (r *SalesO2CRepository) CreateQuotation(ctx context.Context, in domain.SalesQuotationCreateInput, lineTotals []float64, subtotal, taxAmount, grandTotal float64, actor string) (*domain.SalesQuotation, error) {
	tenantID := resolveERPTenantID(ctx)
	var newID int64
	err := database.WithTx(ctx, r.pool, pgx.TxOptions{}, func(tx pgx.Tx) error {
		var entityID int64 = 1
		var branchID, outletID, whID *int64
		if in.WarehouseID > 0 {
			wc, err := loadWarehouseOrgContext(ctx, tx, in.WarehouseID)
			if err != nil {
				return err
			}
			tenantID = wc.TenantID
			entityID = wc.EntityID
			branchID = wc.BranchID
			outletID = wc.OutletID
			whID = &wc.WarehouseID
		} else {
			_ = tx.QueryRow(ctx, `SELECT entity_id FROM public.t_org_entity WHERE tenant_id = $1 ORDER BY entity_id ASC LIMIT 1`, tenantID).Scan(&entityID)
		}

		qNo, err := nextERPDocNo(ctx, tx, tenantID, "SQ", "SQ")
		if err != nil {
			return err
		}
		var validArg any
		if s := strings.TrimSpace(in.ValidUntil); s != "" {
			validArg = s
		}
		cc := strings.ToUpper(strings.TrimSpace(in.CurrencyCode))
		if cc == "" {
			cc = "IDR"
		}
		if err := tx.QueryRow(ctx, `
			INSERT INTO public.t_sls_quotation (
				quotation_no, tenant_id, entity_id, branch_id, outlet_id, warehouse_id,
				quotation_date, valid_until, customer_id, kode_customer, customer_name,
				payment_term_days, currency_code, subtotal, discount_amount, tax_pct, tax_amount, grand_total,
				status, notes, terms_and_conditions, created_by, updated_by
			) VALUES ($1,$2,$3,$4,$5,$6,$7::date,$8::date,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18,'DRAFT',NULLIF($19,''),NULLIF($20,''),$21,$21)
			RETURNING quotation_id
		`,
			qNo, tenantID, entityID, branchID, outletID, whID,
			defaultDateStr(in.QuotationDate), validArg, in.CustomerID, strings.TrimSpace(in.KodeCustomer), strings.TrimSpace(in.CustomerName),
			in.PaymentTermDays, cc, subtotal, in.DiscountAmount, in.TaxPct, taxAmount, grandTotal,
			strings.TrimSpace(in.Notes), strings.TrimSpace(in.TermsAndConditions), actor,
		).Scan(&newID); err != nil {
			return err
		}

		for i, l := range in.Items {
			name, uom, _ := lookupProductMetaTx(ctx, tx, strings.TrimSpace(l.KodeProduk))
			if strings.TrimSpace(l.NamaProduk) != "" {
				name = strings.TrimSpace(l.NamaProduk)
			}
			if strings.TrimSpace(l.UOM) != "" {
				uom = strings.TrimSpace(l.UOM)
			}
			if _, err := tx.Exec(ctx, `
				INSERT INTO public.t_sls_quotation_item (
					quotation_id, seq, kode_produk, nama_produk, uom, qty, unit_price, discount_pct, line_total, notes
				) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,NULLIF($10,''))
			`, newID, i+1, strings.TrimSpace(l.KodeProduk), name, uom, l.Qty, l.UnitPrice, l.DiscountPct, lineTotals[i], strings.TrimSpace(l.Notes)); err != nil {
				return err
			}
		}
		return nil
	})
	if err != nil {
		return nil, err
	}
	return r.GetQuotation(ctx, newID)
}

func (r *SalesO2CRepository) UpdateQuotationStatus(ctx context.Context, quotationID int64, status, actor string) (*domain.SalesQuotation, error) {
	tenantID := resolveERPTenantID(ctx)
	tag, err := r.pool.Exec(ctx, `
		UPDATE public.t_sls_quotation
		SET status = $1, updated_by = $2, updated_at = NOW()
		WHERE quotation_id = $3 AND tenant_id = $4 AND status <> 'CONVERTED'
	`, strings.ToUpper(strings.TrimSpace(status)), actor, quotationID, tenantID)
	if err != nil {
		return nil, err
	}
	if tag.RowsAffected() == 0 {
		return nil, fmt.Errorf("%w: penawaran tidak ditemukan atau sudah dikonversi", domain.ErrInvalidInput)
	}
	return r.GetQuotation(ctx, quotationID)
}

func (r *SalesO2CRepository) ConvertQuotationToSO(ctx context.Context, quotationID, warehouseID int64, actor string) (*domain.SalesOrder, error) {
	sq, err := r.GetQuotation(ctx, quotationID)
	if err != nil {
		return nil, err
	}
	if sq.Status == "CONVERTED" || sq.Status == "CANCELLED" || sq.Status == "REJECTED" {
		return nil, fmt.Errorf("%w: status penawaran (%s) tidak dapat dikonversi ke SO", domain.ErrInvalidInput, sq.Status)
	}
	targetWh := warehouseID
	if targetWh <= 0 && sq.WarehouseID != nil {
		targetWh = *sq.WarehouseID
	}
	if targetWh <= 0 {
		return nil, fmt.Errorf("%w: gudang tujuan pengiriman wajib dipilih", domain.ErrInvalidInput)
	}

	items := make([]domain.O2CLinePayload, 0, len(sq.Items))
	for _, it := range sq.Items {
		items = append(items, domain.O2CLinePayload{
			KodeProduk:  it.KodeProduk,
			NamaProduk:  it.NamaProduk,
			UOM:         it.UOM,
			Qty:         it.Qty,
			UnitPrice:   it.UnitPrice,
			DiscountPct: it.DiscountPct,
			Notes:       it.Notes,
		})
	}
	lineTotals, subtotal, taxAmount, grandTotal := service.CalcO2CTotals(items, sq.DiscountAmount, sq.TaxPct)
	qid := sq.QuotationID
	so, err := r.CreateSalesOrder(ctx, domain.SalesOrderCreateInput{
		QuotationID:     &qid,
		WarehouseID:     targetWh,
		OrderDate:       time.Now().Format("2006-01-02"),
		CustomerID:      sq.CustomerID,
		KodeCustomer:    sq.KodeCustomer,
		CustomerName:    sq.CustomerName,
		PaymentTermDays: sq.PaymentTermDays,
		CurrencyCode:    sq.CurrencyCode,
		DiscountAmount:  sq.DiscountAmount,
		TaxPct:          sq.TaxPct,
		Notes:           fmt.Sprintf("Konversi dari Penawaran %s. %s", sq.QuotationNo, sq.Notes),
		Items:           items,
	}, lineTotals, subtotal, taxAmount, grandTotal, actor)
	if err != nil {
		return nil, err
	}

	_ = database.WithTx(ctx, r.pool, pgx.TxOptions{}, func(tx pgx.Tx) error {
		_, _ = tx.Exec(ctx, `
			UPDATE public.t_sls_quotation
			SET status = 'CONVERTED', converted_so_id = $1, updated_by = $2, updated_at = NOW()
			WHERE quotation_id = $3 AND tenant_id = $4
		`, so.SOID, actor, sq.QuotationID, sq.TenantID)
		upsertDocLinkTx(ctx, tx, sq.TenantID, &so.EntityID, "SQ", fmt.Sprintf("%d", sq.QuotationID), sq.QuotationNo, "SO", fmt.Sprintf("%d", so.SOID), so.SONo, domain.ERPLinkConvertedTo, so.GrandTotal, actor)
		return nil
	})
	return so, nil
}

// ============================================================================
// SALES ORDER (SO)
// ============================================================================

func (r *SalesO2CRepository) ListSalesOrders(ctx context.Context, f domain.O2CListFilter) ([]domain.SalesOrder, error) {
	tenantID := resolveERPTenantID(ctx)
	limit := f.Limit
	if limit <= 0 || limit > 200 {
		limit = 50
	}
	conds := []string{"o.tenant_id = $1"}
	args := []any{tenantID}
	idx := 2
	if v := strings.ToUpper(strings.TrimSpace(f.Status)); v != "" {
		conds = append(conds, fmt.Sprintf("UPPER(o.status) = $%d", idx))
		args = append(args, v)
		idx++
	}
	if v := strings.TrimSpace(f.Search); v != "" {
		conds = append(conds, fmt.Sprintf("(o.so_no ILIKE $%d OR o.customer_name ILIKE $%d OR COALESCE(o.customer_po_no,'') ILIKE $%d)", idx, idx, idx))
		args = append(args, "%"+v+"%")
		idx++
	}
	args = append(args, limit)

	rows, err := r.pool.Query(ctx, `
		SELECT
			o.so_id, o.so_no, o.quotation_id, o.tenant_id, o.entity_id, o.branch_id, o.outlet_id, o.warehouse_id,
			COALESCE(w.warehouse_name, ''),
			TO_CHAR(o.order_date, 'YYYY-MM-DD'),
			COALESCE(TO_CHAR(o.expected_delivery_date, 'YYYY-MM-DD'), ''),
			o.customer_id, o.kode_customer, o.customer_name, COALESCE(o.customer_po_no, ''), COALESCE(o.shipping_address, ''),
			o.payment_term_days, o.currency_code,
			o.subtotal::float8, o.discount_amount::float8, o.tax_pct::float8, o.tax_amount::float8, o.grand_total::float8,
			o.credit_check_status, COALESCE(o.credit_check_note, ''), o.approval_request_id,
			o.status, COALESCE(o.notes, ''), COALESCE(o.confirmed_by, ''), o.confirmed_at,
			COALESCE(o.created_by, ''), o.created_at, o.updated_at,
			(SELECT COUNT(*)::int FROM public.t_sls_order_item oi WHERE oi.so_id = o.so_id)
		FROM public.t_sls_order o
		LEFT JOIN public.t_inv_warehouse w ON w.warehouse_id = o.warehouse_id
		WHERE `+strings.Join(conds, " AND ")+`
		ORDER BY o.order_date DESC, o.so_id DESC
		LIMIT $`+fmt.Sprintf("%d", idx), args...)
	if err != nil {
		return nil, err
	}
	defer rows.Close()

	out := []domain.SalesOrder{}
	for rows.Next() {
		var it domain.SalesOrder
		if err := rows.Scan(
			&it.SOID, &it.SONo, &it.QuotationID, &it.TenantID, &it.EntityID, &it.BranchID, &it.OutletID, &it.WarehouseID,
			&it.WarehouseName, &it.OrderDate, &it.ExpectedDeliveryDate,
			&it.CustomerID, &it.KodeCustomer, &it.CustomerName, &it.CustomerPONo, &it.ShippingAddress,
			&it.PaymentTermDays, &it.CurrencyCode,
			&it.Subtotal, &it.DiscountAmount, &it.TaxPct, &it.TaxAmount, &it.GrandTotal,
			&it.CreditCheckStatus, &it.CreditCheckNote, &it.ApprovalRequestID,
			&it.Status, &it.Notes, &it.ConfirmedBy, &it.ConfirmedAt,
			&it.CreatedBy, &it.CreatedAt, &it.UpdatedAt, &it.ItemCount,
		); err != nil {
			return nil, err
		}
		out = append(out, it)
	}
	return out, rows.Err()
}

func (r *SalesO2CRepository) GetSalesOrder(ctx context.Context, soID int64) (*domain.SalesOrder, error) {
	tenantID := resolveERPTenantID(ctx)
	var it domain.SalesOrder
	err := r.pool.QueryRow(ctx, `
		SELECT
			o.so_id, o.so_no, o.quotation_id, o.tenant_id, o.entity_id, o.branch_id, o.outlet_id, o.warehouse_id,
			COALESCE(w.warehouse_name, ''),
			TO_CHAR(o.order_date, 'YYYY-MM-DD'),
			COALESCE(TO_CHAR(o.expected_delivery_date, 'YYYY-MM-DD'), ''),
			o.customer_id, o.kode_customer, o.customer_name, COALESCE(o.customer_po_no, ''), COALESCE(o.shipping_address, ''),
			o.payment_term_days, o.currency_code,
			o.subtotal::float8, o.discount_amount::float8, o.tax_pct::float8, o.tax_amount::float8, o.grand_total::float8,
			o.credit_check_status, COALESCE(o.credit_check_note, ''), o.approval_request_id,
			o.status, COALESCE(o.notes, ''), COALESCE(o.confirmed_by, ''), o.confirmed_at,
			COALESCE(o.created_by, ''), o.created_at, o.updated_at
		FROM public.t_sls_order o
		LEFT JOIN public.t_inv_warehouse w ON w.warehouse_id = o.warehouse_id
		WHERE o.so_id = $1 AND o.tenant_id = $2
	`, soID, tenantID).Scan(
		&it.SOID, &it.SONo, &it.QuotationID, &it.TenantID, &it.EntityID, &it.BranchID, &it.OutletID, &it.WarehouseID,
		&it.WarehouseName, &it.OrderDate, &it.ExpectedDeliveryDate,
		&it.CustomerID, &it.KodeCustomer, &it.CustomerName, &it.CustomerPONo, &it.ShippingAddress,
		&it.PaymentTermDays, &it.CurrencyCode,
		&it.Subtotal, &it.DiscountAmount, &it.TaxPct, &it.TaxAmount, &it.GrandTotal,
		&it.CreditCheckStatus, &it.CreditCheckNote, &it.ApprovalRequestID,
		&it.Status, &it.Notes, &it.ConfirmedBy, &it.ConfirmedAt,
		&it.CreatedBy, &it.CreatedAt, &it.UpdatedAt,
	)
	if errors.Is(err, pgx.ErrNoRows) {
		return nil, domain.ErrNotFound
	}
	if err != nil {
		return nil, err
	}

	rows, err := r.pool.Query(ctx, `
		SELECT so_item_id, so_id, seq, kode_produk, nama_produk, uom,
		       qty_ordered::float8, qty_reserved::float8, qty_delivered::float8, qty_invoiced::float8,
		       unit_price::float8, discount_pct::float8, line_total::float8, unit_hpp_snapshot::float8, COALESCE(notes, '')
		FROM public.t_sls_order_item
		WHERE so_id = $1
		ORDER BY seq ASC, so_item_id ASC
	`, soID)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	for rows.Next() {
		var l domain.SalesOrderItem
		if err := rows.Scan(&l.SOItemID, &l.SOID, &l.Seq, &l.KodeProduk, &l.NamaProduk, &l.UOM,
			&l.QtyOrdered, &l.QtyReserved, &l.QtyDelivered, &l.QtyInvoiced,
			&l.UnitPrice, &l.DiscountPct, &l.LineTotal, &l.UnitHPPSnapshot, &l.Notes); err != nil {
			return nil, err
		}
		it.Items = append(it.Items, l)
	}
	it.ItemCount = len(it.Items)
	return &it, rows.Err()
}

func (r *SalesO2CRepository) CreateSalesOrder(ctx context.Context, in domain.SalesOrderCreateInput, lineTotals []float64, subtotal, taxAmount, grandTotal float64, actor string) (*domain.SalesOrder, error) {
	creditStatus := "OK"
	creditNote := "Tunai / tidak melewati batas kredit"
	if in.CustomerID != nil && *in.CustomerID > 0 && r.workflowRepo != nil {
		if cp, err := r.workflowRepo.GetCustomerCreditProfileByID(ctx, *in.CustomerID); err == nil {
			dec := service.EvaluateCreditDecision(cp.CreditLimit, in.PaymentTermDays, cp.OpenARBalance, grandTotal, cp.IsCreditHold, cp.CreditHoldReason)
			creditNote = dec.Reason
			if dec.IsCreditHold {
				creditStatus = "HOLD_BLOCKED"
			} else if dec.RequiresApprovalOverride {
				creditStatus = "OVER_LIMIT"
			}
		}
	}

	var newID int64
	err := database.WithTx(ctx, r.pool, pgx.TxOptions{}, func(tx pgx.Tx) error {
		wc, err := loadWarehouseOrgContext(ctx, tx, in.WarehouseID)
		if err != nil {
			return err
		}
		soNo, err := nextERPDocNo(ctx, tx, wc.TenantID, "SO", "SO")
		if err != nil {
			return err
		}
		var expArg any
		if s := strings.TrimSpace(in.ExpectedDeliveryDate); s != "" {
			expArg = s
		}
		cc := strings.ToUpper(strings.TrimSpace(in.CurrencyCode))
		if cc == "" {
			cc = "IDR"
		}
		if err := tx.QueryRow(ctx, `
			INSERT INTO public.t_sls_order (
				so_no, quotation_id, tenant_id, entity_id, branch_id, outlet_id, warehouse_id,
				order_date, expected_delivery_date, customer_id, kode_customer, customer_name,
				customer_po_no, shipping_address, payment_term_days, currency_code,
				subtotal, discount_amount, tax_pct, tax_amount, grand_total,
				credit_check_status, credit_check_note, status, notes, created_by, updated_by
			) VALUES ($1,$2,$3,$4,$5,$6,$7,$8::date,$9::date,$10,$11,$12,NULLIF($13,''),NULLIF($14,''),$15,$16,$17,$18,$19,$20,$21,$22,$23,'DRAFT',NULLIF($24,''),$25,$25)
			RETURNING so_id
		`,
			soNo, in.QuotationID, wc.TenantID, wc.EntityID, wc.BranchID, wc.OutletID, wc.WarehouseID,
			defaultDateStr(in.OrderDate), expArg, in.CustomerID, strings.TrimSpace(in.KodeCustomer), strings.TrimSpace(in.CustomerName),
			strings.TrimSpace(in.CustomerPONo), strings.TrimSpace(in.ShippingAddress), in.PaymentTermDays, cc,
			subtotal, in.DiscountAmount, in.TaxPct, taxAmount, grandTotal,
			creditStatus, creditNote, strings.TrimSpace(in.Notes), actor,
		).Scan(&newID); err != nil {
			return err
		}

		for i, l := range in.Items {
			name, uom, hpp := lookupProductMetaTx(ctx, tx, strings.TrimSpace(l.KodeProduk))
			if strings.TrimSpace(l.NamaProduk) != "" {
				name = strings.TrimSpace(l.NamaProduk)
			}
			if strings.TrimSpace(l.UOM) != "" {
				uom = strings.TrimSpace(l.UOM)
			}
			if _, err := tx.Exec(ctx, `
				INSERT INTO public.t_sls_order_item (
					so_id, seq, kode_produk, nama_produk, uom,
					qty_ordered, qty_reserved, qty_delivered, qty_invoiced,
					unit_price, discount_pct, line_total, unit_hpp_snapshot, notes
				) VALUES ($1,$2,$3,$4,$5,$6,0,0,0,$7,$8,$9,$10,NULLIF($11,''))
			`, newID, i+1, strings.TrimSpace(l.KodeProduk), name, uom, l.Qty, l.UnitPrice, l.DiscountPct, lineTotals[i], hpp, strings.TrimSpace(l.Notes)); err != nil {
				return err
			}
		}
		return nil
	})
	if err != nil {
		return nil, err
	}
	return r.GetSalesOrder(ctx, newID)
}

func (r *SalesO2CRepository) ConfirmSalesOrder(ctx context.Context, soID int64, actor string) (*domain.SalesOrder, error) {
	tenantID := resolveERPTenantID(ctx)
	err := database.WithTx(ctx, r.pool, pgx.TxOptions{}, func(tx pgx.Tx) error {
		var status, creditStatus, creditNote string
		if err := tx.QueryRow(ctx, `
			SELECT status, credit_check_status, COALESCE(credit_check_note, '')
			FROM public.t_sls_order
			WHERE so_id = $1 AND tenant_id = $2
			FOR UPDATE
		`, soID, tenantID).Scan(&status, &creditStatus, &creditNote); err != nil {
			if errors.Is(err, pgx.ErrNoRows) {
				return domain.ErrNotFound
			}
			return err
		}
		if status != "DRAFT" && status != "PENDING_APPROVAL" {
			return fmt.Errorf("%w: hanya SO berstatus DRAFT/PENDING_APPROVAL yang dapat dikonfirmasi (saat ini: %s)", domain.ErrInvalidInput, status)
		}
		if creditStatus == "HOLD_BLOCKED" {
			return fmt.Errorf("%w: SO diblokir karena Credit Hold (%s)", domain.ErrForbidden, creditNote)
		}
		if _, err := tx.Exec(ctx, `
			UPDATE public.t_sls_order_item SET qty_reserved = qty_ordered WHERE so_id = $1
		`, soID); err != nil {
			return err
		}
		_, err := tx.Exec(ctx, `
			UPDATE public.t_sls_order
			SET status = 'CONFIRMED', confirmed_by = $1, confirmed_at = NOW(), updated_by = $1, updated_at = NOW()
			WHERE so_id = $2 AND tenant_id = $3
		`, actor, soID, tenantID)
		return err
	})
	if err != nil {
		return nil, err
	}
	return r.GetSalesOrder(ctx, soID)
}

func (r *SalesO2CRepository) CancelSalesOrder(ctx context.Context, soID int64, actor string) (*domain.SalesOrder, error) {
	tenantID := resolveERPTenantID(ctx)
	tag, err := r.pool.Exec(ctx, `
		UPDATE public.t_sls_order
		SET status = 'CANCELLED', updated_by = $1, updated_at = NOW()
		WHERE so_id = $2 AND tenant_id = $3 AND status IN ('DRAFT','PENDING_APPROVAL','CONFIRMED')
	`, actor, soID, tenantID)
	if err != nil {
		return nil, err
	}
	if tag.RowsAffected() == 0 {
		return nil, fmt.Errorf("%w: SO tidak dapat dibatalkan karena sudah dikirim/ditagih", domain.ErrInvalidInput)
	}
	_, _ = r.pool.Exec(ctx, `UPDATE public.t_sls_order_item SET qty_reserved = 0 WHERE so_id = $1`, soID)
	return r.GetSalesOrder(ctx, soID)
}
