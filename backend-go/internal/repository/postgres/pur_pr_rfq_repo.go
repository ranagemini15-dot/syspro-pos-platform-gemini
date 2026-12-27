package postgres

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"strings"
	"time"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"

	"syspro-pos/backend/internal/database"
	"syspro-pos/backend/internal/domain"
)

// ProcurementERPRepository manages ERP Phase 3 P2P:
// Purchase Requisition (PR), RFQ & Vendor Comparison, Purchase Return/AP Debit Note (RTV/DN), and Landed Cost.
type ProcurementERPRepository struct {
	pool *pgxpool.Pool
}

func NewProcurementERPRepository(pool *pgxpool.Pool) *ProcurementERPRepository {
	return &ProcurementERPRepository{pool: pool}
}

// ============================================================================
// PURCHASE REQUISITION (PR)
// ============================================================================

func (r *ProcurementERPRepository) ListPRs(ctx context.Context, f domain.P2PListFilter) ([]domain.PurchaseRequisition, error) {
	tenantID := resolveERPTenantID(ctx)
	limit := f.Limit
	if limit <= 0 || limit > 200 {
		limit = 50
	}
	conds := []string{"p.tenant_id = $1"}
	args := []any{tenantID}
	idx := 2
	if v := strings.ToUpper(strings.TrimSpace(f.Status)); v != "" {
		conds = append(conds, fmt.Sprintf("UPPER(p.status) = $%d", idx))
		args = append(args, v)
		idx++
	}
	if v := strings.TrimSpace(f.Search); v != "" {
		conds = append(conds, fmt.Sprintf("(p.pr_no ILIKE $%d OR COALESCE(p.requester_name,'') ILIKE $%d OR COALESCE(p.department,'') ILIKE $%d)", idx, idx, idx))
		args = append(args, "%"+v+"%")
		idx++
	}
	args = append(args, limit)

	rows, err := r.pool.Query(ctx, `
		SELECT
			p.pr_id, p.pr_no, p.tenant_id, p.entity_id, p.branch_id, p.outlet_id, p.warehouse_id,
			COALESCE(w.warehouse_name, ''), p.pr_type,
			TO_CHAR(p.pr_date, 'YYYY-MM-DD'), COALESCE(TO_CHAR(p.needed_date, 'YYYY-MM-DD'), ''),
			COALESCE(p.requester_name, ''), COALESCE(p.department, ''), COALESCE(p.cost_center, ''),
			p.estimated_total::float8, p.status, p.approval_request_id, p.converted_po_id,
			COALESCE(p.notes, ''), COALESCE(p.approved_by, ''), p.approved_at,
			COALESCE(p.created_by, ''), p.created_at, p.updated_at,
			(SELECT COUNT(*)::int FROM public.t_pur_requisition_item pi WHERE pi.pr_id = p.pr_id)
		FROM public.t_pur_requisition p
		LEFT JOIN public.t_inv_warehouse w ON w.warehouse_id = p.warehouse_id
		WHERE `+strings.Join(conds, " AND ")+`
		ORDER BY p.pr_date DESC, p.pr_id DESC
		LIMIT $`+fmt.Sprintf("%d", idx), args...)
	if err != nil {
		return nil, err
	}
	defer rows.Close()

	out := []domain.PurchaseRequisition{}
	for rows.Next() {
		var it domain.PurchaseRequisition
		if err := rows.Scan(
			&it.PRID, &it.PRNo, &it.TenantID, &it.EntityID, &it.BranchID, &it.OutletID, &it.WarehouseID,
			&it.WarehouseName, &it.PRType, &it.PRDate, &it.NeededDate,
			&it.RequesterName, &it.Department, &it.CostCenter,
			&it.EstimatedTotal, &it.Status, &it.ApprovalRequestID, &it.ConvertedPOID,
			&it.Notes, &it.ApprovedBy, &it.ApprovedAt,
			&it.CreatedBy, &it.CreatedAt, &it.UpdatedAt, &it.ItemCount,
		); err != nil {
			return nil, err
		}
		out = append(out, it)
	}
	return out, rows.Err()
}

func (r *ProcurementERPRepository) GetPR(ctx context.Context, prID int64) (*domain.PurchaseRequisition, error) {
	tenantID := resolveERPTenantID(ctx)
	var it domain.PurchaseRequisition
	err := r.pool.QueryRow(ctx, `
		SELECT
			p.pr_id, p.pr_no, p.tenant_id, p.entity_id, p.branch_id, p.outlet_id, p.warehouse_id,
			COALESCE(w.warehouse_name, ''), p.pr_type,
			TO_CHAR(p.pr_date, 'YYYY-MM-DD'), COALESCE(TO_CHAR(p.needed_date, 'YYYY-MM-DD'), ''),
			COALESCE(p.requester_name, ''), COALESCE(p.department, ''), COALESCE(p.cost_center, ''),
			p.estimated_total::float8, p.status, p.approval_request_id, p.converted_po_id,
			COALESCE(p.notes, ''), COALESCE(p.approved_by, ''), p.approved_at,
			COALESCE(p.created_by, ''), p.created_at, p.updated_at
		FROM public.t_pur_requisition p
		LEFT JOIN public.t_inv_warehouse w ON w.warehouse_id = p.warehouse_id
		WHERE p.pr_id = $1 AND p.tenant_id = $2
	`, prID, tenantID).Scan(
		&it.PRID, &it.PRNo, &it.TenantID, &it.EntityID, &it.BranchID, &it.OutletID, &it.WarehouseID,
		&it.WarehouseName, &it.PRType, &it.PRDate, &it.NeededDate,
		&it.RequesterName, &it.Department, &it.CostCenter,
		&it.EstimatedTotal, &it.Status, &it.ApprovalRequestID, &it.ConvertedPOID,
		&it.Notes, &it.ApprovedBy, &it.ApprovedAt,
		&it.CreatedBy, &it.CreatedAt, &it.UpdatedAt,
	)
	if errors.Is(err, pgx.ErrNoRows) {
		return nil, domain.ErrNotFound
	}
	if err != nil {
		return nil, err
	}

	rows, err := r.pool.Query(ctx, `
		SELECT pr_item_id, pr_id, seq, kode_produk, item_desc, uom,
		       qty_requested::float8, qty_ordered_po::float8, est_unit_cost::float8, est_line_total::float8,
		       COALESCE(preferred_supplier, ''), COALESCE(notes, '')
		FROM public.t_pur_requisition_item
		WHERE pr_id = $1
		ORDER BY seq ASC, pr_item_id ASC
	`, prID)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	for rows.Next() {
		var l domain.PurchaseRequisitionItem
		if err := rows.Scan(&l.PRItemID, &l.PRID, &l.Seq, &l.KodeProduk, &l.ItemDesc, &l.UOM,
			&l.QtyRequested, &l.QtyOrderedPO, &l.EstUnitCost, &l.EstLineTotal,
			&l.PreferredSupplier, &l.Notes); err != nil {
			return nil, err
		}
		it.Items = append(it.Items, l)
	}
	it.ItemCount = len(it.Items)
	return &it, rows.Err()
}

func (r *ProcurementERPRepository) CreatePR(ctx context.Context, in domain.PurchaseRequisitionCreateInput, actor string) (*domain.PurchaseRequisition, error) {
	prType := strings.ToUpper(strings.TrimSpace(in.PRType))
	switch prType {
	case "STOCK", "OPEX", "CAPEX_ASSET", "EVENT":
	default:
		prType = "STOCK"
	}
	var newID int64
	err := database.WithTx(ctx, r.pool, pgx.TxOptions{}, func(tx pgx.Tx) error {
		wc, err := loadWarehouseOrgContext(ctx, tx, in.WarehouseID)
		if err != nil {
			return err
		}
		prNo, err := nextERPDocNo(ctx, tx, wc.TenantID, "PR", "PR")
		if err != nil {
			return err
		}
		var neededArg any
		if s := strings.TrimSpace(in.NeededDate); s != "" {
			neededArg = s
		}
		var estTotal float64
		for _, it := range in.Items {
			estTotal += round2O2C(it.QtyRequested * it.EstUnitCost)
		}
		estTotal = round2O2C(estTotal)

		if err := tx.QueryRow(ctx, `
			INSERT INTO public.t_pur_requisition (
				pr_no, tenant_id, entity_id, branch_id, outlet_id, warehouse_id,
				pr_type, pr_date, needed_date, requester_name, department, cost_center,
				estimated_total, status, notes, created_by, updated_by
			) VALUES ($1,$2,$3,$4,$5,$6,$7,$8::date,$9::date,NULLIF($10,''),NULLIF($11,''),NULLIF($12,''),$13,'DRAFT',NULLIF($14,''),$15,$15)
			RETURNING pr_id
		`,
			prNo, wc.TenantID, wc.EntityID, wc.BranchID, wc.OutletID, wc.WarehouseID,
			prType, defaultDateStr(in.PRDate), neededArg, strings.TrimSpace(in.RequesterName),
			strings.TrimSpace(in.Department), strings.TrimSpace(in.CostCenter), estTotal, strings.TrimSpace(in.Notes), actor,
		).Scan(&newID); err != nil {
			return err
		}

		for i, l := range in.Items {
			name, uom, hpp := lookupProductMetaTx(ctx, tx, strings.TrimSpace(l.KodeProduk))
			if strings.TrimSpace(l.ItemDesc) != "" {
				name = strings.TrimSpace(l.ItemDesc)
			}
			if strings.TrimSpace(l.UOM) != "" {
				uom = strings.TrimSpace(l.UOM)
			}
			estCost := l.EstUnitCost
			if estCost <= 0 {
				estCost = hpp
			}
			lineTotal := round2O2C(l.QtyRequested * estCost)
			if _, err := tx.Exec(ctx, `
				INSERT INTO public.t_pur_requisition_item (
					pr_id, seq, kode_produk, item_desc, uom, qty_requested, qty_ordered_po,
					est_unit_cost, est_line_total, preferred_supplier, notes
				) VALUES ($1,$2,$3,$4,$5,$6,0,$7,$8,NULLIF($9,''),NULLIF($10,''))
			`, newID, i+1, strings.TrimSpace(l.KodeProduk), name, uom, l.QtyRequested, estCost, lineTotal, strings.TrimSpace(l.PreferredSupplier), strings.TrimSpace(l.Notes)); err != nil {
				return err
			}
		}
		return nil
	})
	if err != nil {
		return nil, err
	}
	return r.GetPR(ctx, newID)
}

func (r *ProcurementERPRepository) ApprovePR(ctx context.Context, prID int64, actor string) (*domain.PurchaseRequisition, error) {
	tenantID := resolveERPTenantID(ctx)
	tag, err := r.pool.Exec(ctx, `
		UPDATE public.t_pur_requisition
		SET status = 'APPROVED', approved_by = $1, approved_at = NOW(), updated_by = $1, updated_at = NOW()
		WHERE pr_id = $2 AND tenant_id = $3 AND status IN ('DRAFT','SUBMITTED')
	`, actor, prID, tenantID)
	if err != nil {
		return nil, err
	}
	if tag.RowsAffected() == 0 {
		return nil, fmt.Errorf("%w: hanya PR DRAFT/SUBMITTED yang dapat disetujui", domain.ErrInvalidInput)
	}
	return r.GetPR(ctx, prID)
}

func (r *ProcurementERPRepository) CancelPR(ctx context.Context, prID int64, actor string) (*domain.PurchaseRequisition, error) {
	tenantID := resolveERPTenantID(ctx)
	tag, err := r.pool.Exec(ctx, `
		UPDATE public.t_pur_requisition
		SET status = 'CANCELLED', updated_by = $1, updated_at = NOW()
		WHERE pr_id = $2 AND tenant_id = $3 AND status IN ('DRAFT','SUBMITTED','APPROVED')
	`, actor, prID, tenantID)
	if err != nil {
		return nil, err
	}
	if tag.RowsAffected() == 0 {
		return nil, fmt.Errorf("%w: PR sudah dikonversi / dibatalkan", domain.ErrInvalidInput)
	}
	return r.GetPR(ctx, prID)
}

func createPOFromLinesTx(
	ctx context.Context,
	tx pgx.Tx,
	tenantID, entityID int64,
	branchID, outletID *int64,
	warehouseID int64,
	prID, rfqID *int64,
	kodeSuplier, supplierName string,
	termDays int,
	notes, actor string,
	items []struct {
		code, name, uom string
		qty, cost       float64
	},
) (int64, string, float64, error) {
	poNo, err := nextERPDocNo(ctx, tx, tenantID, "PO", "PO")
	if err != nil {
		return 0, "", 0, err
	}
	if strings.TrimSpace(supplierName) == "" {
		_ = tx.QueryRow(ctx, `SELECT nama_suplier FROM public.t_suplier WHERE kode_suplier = $1`, kodeSuplier).Scan(&supplierName)
		if supplierName == "" {
			supplierName = kodeSuplier
		}
	}
	var subtotal float64
	for _, it := range items {
		subtotal += round2O2C(it.qty * it.cost)
	}
	subtotal = round2O2C(subtotal)

	var poID int64
	if err := tx.QueryRow(ctx, `
		INSERT INTO public.t_scm_purchase_order (
			tenant_id, entity_id, branch_id, outlet_id, warehouse_id,
			pr_id, rfq_id,
			po_no, po_date, kode_suplier, supplier_name,
			payment_term_day, subtotal, discount_amount, tax_amount, grand_total,
			status, notes, approved_by, approved_at, created_by, updated_by
		) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9::date,$10,$11,$12,$13,0,0,$13,'APPROVED',NULLIF($14,''),$15,NOW(),$15,$15)
		RETURNING po_id
	`,
		tenantID, entityID, branchID, outletID, warehouseID,
		prID, rfqID,
		poNo, time.Now().Format("2006-01-02"), kodeSuplier, supplierName,
		termDays, subtotal, strings.TrimSpace(notes), actor,
	).Scan(&poID); err != nil {
		return 0, "", 0, err
	}
	for i, it := range items {
		lt := round2O2C(it.qty * it.cost)
		if _, err := tx.Exec(ctx, `
			INSERT INTO public.t_scm_purchase_order_item (
				tenant_id, po_id, seq, kode_produk, nama_produk, uom,
				qty_ordered, qty_received, unit_cost, discount_pct, tax_pct, line_total
			) VALUES ($1,$2,$3,$4,$5,$6,$7,0,$8,0,0,$9)
		`, tenantID, poID, i+1, it.code, it.name, it.uom, it.qty, it.cost, lt); err != nil {
			return 0, "", 0, err
		}
	}
	return poID, poNo, subtotal, nil
}

func (r *ProcurementERPRepository) ConvertPRToPO(ctx context.Context, prID int64, kodeSuplier, supplierName, actor string) (int64, string, error) {
	pr, err := r.GetPR(ctx, prID)
	if err != nil {
		return 0, "", err
	}
	if pr.Status != "APPROVED" {
		return 0, "", fmt.Errorf("%w: PR harus berstatus APPROVED sebelum dikonversi ke PO (saat ini: %s)", domain.ErrInvalidInput, pr.Status)
	}
	var poID int64
	var poNo string
	err = database.WithTx(ctx, r.pool, pgx.TxOptions{}, func(tx pgx.Tx) error {
		lines := make([]struct {
			code, name, uom string
			qty, cost       float64
		}, 0, len(pr.Items))
		for _, it := range pr.Items {
			lines = append(lines, struct {
				code, name, uom string
				qty, cost       float64
			}{it.KodeProduk, it.ItemDesc, it.UOM, it.QtyRequested, it.EstUnitCost})
		}
		var total float64
		var cerr error
		pid := pr.PRID
		poID, poNo, total, cerr = createPOFromLinesTx(
			ctx, tx, pr.TenantID, pr.EntityID, pr.BranchID, pr.OutletID, pr.WarehouseID,
			&pid, nil, strings.TrimSpace(kodeSuplier), strings.TrimSpace(supplierName), 30,
			fmt.Sprintf("Konversi dari PR %s. %s", pr.PRNo, pr.Notes), actor, lines,
		)
		if cerr != nil {
			return cerr
		}
		if _, err := tx.Exec(ctx, `UPDATE public.t_pur_requisition SET status = 'CONVERTED', converted_po_id = $1, updated_by = $2, updated_at = NOW() WHERE pr_id = $3`, poID, actor, pr.PRID); err != nil {
			return err
		}
		_, _ = tx.Exec(ctx, `UPDATE public.t_pur_requisition_item SET qty_ordered_po = qty_requested WHERE pr_id = $1`, pr.PRID)
		upsertDocLinkTx(ctx, tx, pr.TenantID, &pr.EntityID, "PR", fmt.Sprintf("%d", pr.PRID), pr.PRNo, "PO", fmt.Sprintf("%d", poID), poNo, domain.ERPLinkConvertedTo, total, actor)
		return nil
	})
	return poID, poNo, err
}

func (r *ProcurementERPRepository) ConvertPRToRFQ(ctx context.Context, prID int64, actor string) (*domain.PurchaseRFQ, error) {
	pr, err := r.GetPR(ctx, prID)
	if err != nil {
		return nil, err
	}
	if pr.Status != "APPROVED" {
		return nil, fmt.Errorf("%w: PR harus berstatus APPROVED sebelum dibuatkan RFQ", domain.ErrInvalidInput)
	}
	items := make([]domain.PurchaseRFQItemInput, 0, len(pr.Items))
	for _, it := range pr.Items {
		items = append(items, domain.PurchaseRFQItemInput{
			KodeProduk:   it.KodeProduk,
			ItemDesc:     it.ItemDesc,
			UOM:          it.UOM,
			QtyRequested: it.QtyRequested,
			Notes:        it.Notes,
		})
	}
	pid := pr.PRID
	rfq, err := r.CreateRFQ(ctx, domain.PurchaseRFQCreateInput{
		PRID:        &pid,
		WarehouseID: pr.WarehouseID,
		Title:       fmt.Sprintf("RFQ untuk %s (%s)", pr.PRNo, pr.Department),
		Notes:       pr.Notes,
		Items:       items,
	}, actor)
	if err != nil {
		return nil, err
	}
	_ = database.WithTx(ctx, r.pool, pgx.TxOptions{}, func(tx pgx.Tx) error {
		upsertDocLinkTx(ctx, tx, pr.TenantID, &pr.EntityID, "PR", fmt.Sprintf("%d", pr.PRID), pr.PRNo, "RFQ", fmt.Sprintf("%d", rfq.RFQID), rfq.RFQNo, domain.ERPLinkConvertedTo, pr.EstimatedTotal, actor)
		return nil
	})
	return rfq, nil
}

// ============================================================================
// RFQ & VENDOR COMPARISON
// ============================================================================

func (r *ProcurementERPRepository) ListRFQs(ctx context.Context, f domain.P2PListFilter) ([]domain.PurchaseRFQ, error) {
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
		conds = append(conds, fmt.Sprintf("(q.rfq_no ILIKE $%d OR q.title ILIKE $%d)", idx, idx))
		args = append(args, "%"+v+"%")
		idx++
	}
	args = append(args, limit)

	rows, err := r.pool.Query(ctx, `
		SELECT
			q.rfq_id, q.rfq_no, q.pr_id, q.tenant_id, q.entity_id, q.branch_id, q.outlet_id, q.warehouse_id,
			COALESCE(w.warehouse_name, ''),
			TO_CHAR(q.rfq_date, 'YYYY-MM-DD'), COALESCE(TO_CHAR(q.closing_date, 'YYYY-MM-DD'), ''),
			q.title, q.status, COALESCE(q.awarded_supplier_code, ''), q.awarded_po_id,
			COALESCE(q.notes, ''), COALESCE(q.created_by, ''), q.created_at, q.updated_at,
			(SELECT COUNT(*)::int FROM public.t_pur_rfq_quote rq WHERE rq.rfq_id = q.rfq_id)
		FROM public.t_pur_rfq q
		LEFT JOIN public.t_inv_warehouse w ON w.warehouse_id = q.warehouse_id
		WHERE `+strings.Join(conds, " AND ")+`
		ORDER BY q.rfq_date DESC, q.rfq_id DESC
		LIMIT $`+fmt.Sprintf("%d", idx), args...)
	if err != nil {
		return nil, err
	}
	defer rows.Close()

	out := []domain.PurchaseRFQ{}
	for rows.Next() {
		var it domain.PurchaseRFQ
		if err := rows.Scan(
			&it.RFQID, &it.RFQNo, &it.PRID, &it.TenantID, &it.EntityID, &it.BranchID, &it.OutletID, &it.WarehouseID,
			&it.WarehouseName, &it.RFQDate, &it.ClosingDate,
			&it.Title, &it.Status, &it.AwardedSupplierCode, &it.AwardedPOID,
			&it.Notes, &it.CreatedBy, &it.CreatedAt, &it.UpdatedAt, &it.QuoteCount,
		); err != nil {
			return nil, err
		}
		out = append(out, it)
	}
	return out, rows.Err()
}

func (r *ProcurementERPRepository) GetRFQ(ctx context.Context, rfqID int64) (*domain.PurchaseRFQ, error) {
	tenantID := resolveERPTenantID(ctx)
	var it domain.PurchaseRFQ
	err := r.pool.QueryRow(ctx, `
		SELECT
			q.rfq_id, q.rfq_no, q.pr_id, q.tenant_id, q.entity_id, q.branch_id, q.outlet_id, q.warehouse_id,
			COALESCE(w.warehouse_name, ''),
			TO_CHAR(q.rfq_date, 'YYYY-MM-DD'), COALESCE(TO_CHAR(q.closing_date, 'YYYY-MM-DD'), ''),
			q.title, q.status, COALESCE(q.awarded_supplier_code, ''), q.awarded_po_id,
			COALESCE(q.notes, ''), COALESCE(q.created_by, ''), q.created_at, q.updated_at
		FROM public.t_pur_rfq q
		LEFT JOIN public.t_inv_warehouse w ON w.warehouse_id = q.warehouse_id
		WHERE q.rfq_id = $1 AND q.tenant_id = $2
	`, rfqID, tenantID).Scan(
		&it.RFQID, &it.RFQNo, &it.PRID, &it.TenantID, &it.EntityID, &it.BranchID, &it.OutletID, &it.WarehouseID,
		&it.WarehouseName, &it.RFQDate, &it.ClosingDate,
		&it.Title, &it.Status, &it.AwardedSupplierCode, &it.AwardedPOID,
		&it.Notes, &it.CreatedBy, &it.CreatedAt, &it.UpdatedAt,
	)
	if errors.Is(err, pgx.ErrNoRows) {
		return nil, domain.ErrNotFound
	}
	if err != nil {
		return nil, err
	}

	iRows, err := r.pool.Query(ctx, `
		SELECT rfq_item_id, rfq_id, seq, kode_produk, item_desc, uom, qty_requested::float8, COALESCE(notes, '')
		FROM public.t_pur_rfq_item WHERE rfq_id = $1 ORDER BY seq ASC
	`, rfqID)
	if err != nil {
		return nil, err
	}
	for iRows.Next() {
		var l domain.PurchaseRFQItem
		if err := iRows.Scan(&l.RFQItemID, &l.RFQID, &l.Seq, &l.KodeProduk, &l.ItemDesc, &l.UOM, &l.QtyRequested, &l.Notes); err != nil {
			iRows.Close()
			return nil, err
		}
		it.Items = append(it.Items, l)
	}
	iRows.Close()

	qRows, err := r.pool.Query(ctx, `
		SELECT quote_id, rfq_id, kode_suplier, supplier_name, lead_time_days, payment_term_days,
		       total_quoted::float8, quote_items, COALESCE(notes, ''), is_winner, quoted_at
		FROM public.t_pur_rfq_quote WHERE rfq_id = $1 ORDER BY is_winner DESC, total_quoted ASC
	`, rfqID)
	if err != nil {
		return nil, err
	}
	defer qRows.Close()
	for qRows.Next() {
		var q domain.PurchaseRFQQuote
		var rawItems []byte
		if err := qRows.Scan(&q.QuoteID, &q.RFQID, &q.KodeSuplier, &q.SupplierName, &q.LeadTimeDays, &q.PaymentTermDays,
			&q.TotalQuoted, &rawItems, &q.Notes, &q.IsWinner, &q.QuotedAt); err != nil {
			return nil, err
		}
		_ = json.Unmarshal(rawItems, &q.QuoteItems)
		it.Quotes = append(it.Quotes, q)
	}
	it.QuoteCount = len(it.Quotes)
	return &it, qRows.Err()
}

func (r *ProcurementERPRepository) CreateRFQ(ctx context.Context, in domain.PurchaseRFQCreateInput, actor string) (*domain.PurchaseRFQ, error) {
	var newID int64
	err := database.WithTx(ctx, r.pool, pgx.TxOptions{}, func(tx pgx.Tx) error {
		wc, err := loadWarehouseOrgContext(ctx, tx, in.WarehouseID)
		if err != nil {
			return err
		}
		rfqNo, err := nextERPDocNo(ctx, tx, wc.TenantID, "RFQ", "RFQ")
		if err != nil {
			return err
		}
		var closeArg any
		if s := strings.TrimSpace(in.ClosingDate); s != "" {
			closeArg = s
		}
		if err := tx.QueryRow(ctx, `
			INSERT INTO public.t_pur_rfq (
				rfq_no, pr_id, tenant_id, entity_id, branch_id, outlet_id, warehouse_id,
				rfq_date, closing_date, title, status, notes, created_by
			) VALUES ($1,$2,$3,$4,$5,$6,$7,$8::date,$9::date,$10,'OPEN',NULLIF($11,''),$12)
			RETURNING rfq_id
		`,
			rfqNo, in.PRID, wc.TenantID, wc.EntityID, wc.BranchID, wc.OutletID, wc.WarehouseID,
			defaultDateStr(in.RFQDate), closeArg, strings.TrimSpace(in.Title), strings.TrimSpace(in.Notes), actor,
		).Scan(&newID); err != nil {
			return err
		}
		for i, l := range in.Items {
			name, uom, _ := lookupProductMetaTx(ctx, tx, strings.TrimSpace(l.KodeProduk))
			if strings.TrimSpace(l.ItemDesc) != "" {
				name = strings.TrimSpace(l.ItemDesc)
			}
			if strings.TrimSpace(l.UOM) != "" {
				uom = strings.TrimSpace(l.UOM)
			}
			if _, err := tx.Exec(ctx, `
				INSERT INTO public.t_pur_rfq_item (rfq_id, seq, kode_produk, item_desc, uom, qty_requested, notes)
				VALUES ($1,$2,$3,$4,$5,$6,NULLIF($7,''))
			`, newID, i+1, strings.TrimSpace(l.KodeProduk), name, uom, l.QtyRequested, strings.TrimSpace(l.Notes)); err != nil {
				return err
			}
		}
		return nil
	})
	if err != nil {
		return nil, err
	}
	return r.GetRFQ(ctx, newID)
}

func (r *ProcurementERPRepository) AddRFQQuote(ctx context.Context, rfqID int64, in domain.PurchaseRFQQuoteInput) (*domain.PurchaseRFQ, error) {
	rfq, err := r.GetRFQ(ctx, rfqID)
	if err != nil {
		return nil, err
	}
	if rfq.Status == "AWARDED" || rfq.Status == "CANCELLED" {
		return nil, fmt.Errorf("%w: RFQ sudah berstatus %s", domain.ErrInvalidInput, rfq.Status)
	}
	total := in.TotalQuoted
	if total <= 0 && len(in.QuoteItems) > 0 {
		for i := range in.QuoteItems {
			in.QuoteItems[i].LineTotal = round2O2C(in.QuoteItems[i].Qty * in.QuoteItems[i].UnitCost)
			total += in.QuoteItems[i].LineTotal
		}
		total = round2O2C(total)
	}
	rawItems, _ := json.Marshal(in.QuoteItems)
	if len(rawItems) == 0 || string(rawItems) == "null" {
		rawItems = []byte("[]")
	}
	_, err = r.pool.Exec(ctx, `
		INSERT INTO public.t_pur_rfq_quote (
			rfq_id, kode_suplier, supplier_name, lead_time_days, payment_term_days, total_quoted, quote_items, notes
		) VALUES ($1,$2,$3,$4,$5,$6,$7::jsonb,NULLIF($8,''))
	`, rfqID, strings.TrimSpace(in.KodeSuplier), strings.TrimSpace(in.SupplierName),
		in.LeadTimeDays, in.PaymentTermDays, total, string(rawItems), strings.TrimSpace(in.Notes))
	if err != nil {
		return nil, err
	}
	_, _ = r.pool.Exec(ctx, `UPDATE public.t_pur_rfq SET status = 'EVALUATING', updated_at = NOW() WHERE rfq_id = $1 AND status = 'OPEN'`, rfqID)
	return r.GetRFQ(ctx, rfqID)
}

func (r *ProcurementERPRepository) AwardRFQToPO(ctx context.Context, rfqID, quoteID int64, actor string) (int64, string, error) {
	rfq, err := r.GetRFQ(ctx, rfqID)
	if err != nil {
		return 0, "", err
	}
	if rfq.Status == "AWARDED" || rfq.Status == "CANCELLED" {
		return 0, "", fmt.Errorf("%w: RFQ sudah berstatus %s", domain.ErrInvalidInput, rfq.Status)
	}
	var winner *domain.PurchaseRFQQuote
	for i := range rfq.Quotes {
		if rfq.Quotes[i].QuoteID == quoteID {
			winner = &rfq.Quotes[i]
			break
		}
	}
	if winner == nil {
		return 0, "", fmt.Errorf("%w: penawaran vendor #%d tidak ditemukan pada RFQ ini", domain.ErrNotFound, quoteID)
	}

	costBySKU := map[string]float64{}
	for _, ql := range winner.QuoteItems {
		costBySKU[strings.ToUpper(strings.TrimSpace(ql.KodeProduk))] = ql.UnitCost
	}

	var poID int64
	var poNo string
	err = database.WithTx(ctx, r.pool, pgx.TxOptions{}, func(tx pgx.Tx) error {
		lines := make([]struct {
			code, name, uom string
			qty, cost       float64
		}, 0, len(rfq.Items))
		var totalQty float64
		for _, it := range rfq.Items {
			totalQty += it.QtyRequested
		}
		for _, it := range rfq.Items {
			uc := costBySKU[strings.ToUpper(strings.TrimSpace(it.KodeProduk))]
			if uc <= 0 && totalQty > 0 {
				uc = round2O2C(winner.TotalQuoted / totalQty)
			}
			lines = append(lines, struct {
				code, name, uom string
				qty, cost       float64
			}{it.KodeProduk, it.ItemDesc, it.UOM, it.QtyRequested, uc})
		}

		rid := rfq.RFQID
		var total float64
		var cerr error
		poID, poNo, total, cerr = createPOFromLinesTx(
			ctx, tx, rfq.TenantID, rfq.EntityID, rfq.BranchID, rfq.OutletID, rfq.WarehouseID,
			rfq.PRID, &rid, winner.KodeSuplier, winner.SupplierName, winner.PaymentTermDays,
			fmt.Sprintf("Awarded dari RFQ %s. %s", rfq.RFQNo, rfq.Notes), actor, lines,
		)
		if cerr != nil {
			return cerr
		}

		_, _ = tx.Exec(ctx, `UPDATE public.t_pur_rfq_quote SET is_winner = (quote_id = $1) WHERE rfq_id = $2`, quoteID, rfqID)
		_, _ = tx.Exec(ctx, `UPDATE public.t_pur_rfq SET status = 'AWARDED', awarded_supplier_code = $1, awarded_po_id = $2, updated_at = NOW() WHERE rfq_id = $3`, winner.KodeSuplier, poID, rfqID)
		if rfq.PRID != nil {
			_, _ = tx.Exec(ctx, `UPDATE public.t_pur_requisition SET status = 'CONVERTED', converted_po_id = $1, updated_at = NOW() WHERE pr_id = $2`, poID, *rfq.PRID)
		}
		upsertDocLinkTx(ctx, tx, rfq.TenantID, &rfq.EntityID, "RFQ", fmt.Sprintf("%d", rfq.RFQID), rfq.RFQNo, "PO", fmt.Sprintf("%d", poID), poNo, domain.ERPLinkConvertedTo, total, actor)
		return nil
	})
	return poID, poNo, err
}
