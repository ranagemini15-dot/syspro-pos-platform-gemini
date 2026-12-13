package postgres

import (
	"context"
	"fmt"
	"math"
	"strings"

	"syspro-pos/backend/internal/domain"
)

// ListAPReceiptCandidates mengembalikan daftar PO Receipt (GRN) dan Purchase Order (PO)
// yang aktif beserta status 3-Way Match / sisa yang belum ditagih untuk ditarik ke AP Vendor Bill.
func (r *AccountingRepository) ListAPReceiptCandidates(
	ctx context.Context,
	tenantID *int64,
	entityID int64,
	vendorCode, search string,
	limit int,
) (*domain.FinAPReceiptCandidatesResponse, error) {
	tID, entID, err := r.ResolveEntityContext(ctx, tenantID, entityID)
	if err != nil {
		return nil, err
	}
	if limit <= 0 || limit > 250 {
		limit = 120
	}
	vCode := strings.TrimSpace(vendorCode)
	q := strings.TrimSpace(search)

	res := &domain.FinAPReceiptCandidatesResponse{
		GRNs: []domain.FinAPGRNCandidate{},
		POs:  []domain.FinAPPOCandidate{},
	}

	// 1. Kandidat PO Receipt / GRN (public.t_scm_goods_receipt)
	gRows, err := r.pool.Query(ctx, `
SELECT
g.grn_id::bigint,
COALESCE(BTRIM(g.grn_no), ''),
COALESCE(TO_CHAR(g.grn_date, 'YYYY-MM-DD'), ''),
g.po_id,
COALESCE(BTRIM(po.po_no), ''),
COALESCE(BTRIM(g.kode_suplier), COALESCE(BTRIM(po.kode_suplier), '')),
COALESCE(NULLIF(BTRIM(s.nama_suplier), ''), NULLIF(BTRIM(po.supplier_name), ''), BTRIM(g.kode_suplier), ''),
COALESCE(BTRIM(g.supplier_doc_no), ''),
COALESCE(BTRIM(g.receipt_source), 'PO_SUPPLIER'),
COALESCE(NULLIF(BTRIM(po.currency_code), ''), 'IDR'),
COALESCE(po.payment_term_day, 30),
COALESCE(g.total_qty, 0)::float8,
COALESCE(g.total_cost, 0)::float8,
COALESCE(g.landed_cost_add, 0)::float8,
COALESCE(po.grand_total, 0)::float8,
COALESCE(BTRIM(g.status), 'POSTED'),
COALESCE(BTRIM(g.gl_posting_status), 'PENDING'),
COALESCE((
SELECT SUM(b.subtotal_base + b.tax_base)::float8
FROM public.t_fin_ap_bill b
WHERE b.entity_id = $1
  AND b.status <> 'VOIDED'
  AND b.grn_id = g.grn_id
), 0)::float8 AS already_billed
FROM public.t_scm_goods_receipt g
LEFT JOIN public.t_scm_purchase_order po ON po.po_id = g.po_id
LEFT JOIN public.t_suplier s
ON UPPER(BTRIM(COALESCE(s.kode_suplier, ''))) = UPPER(BTRIM(COALESCE(NULLIF(g.kode_suplier, ''), po.kode_suplier, '')))
WHERE (g.entity_id IS NULL OR g.entity_id = $1)
  AND (g.tenant_id IS NULL OR g.tenant_id = $2)
  AND UPPER(COALESCE(g.status, 'POSTED')) NOT IN ('VOIDED', 'CANCELLED', 'DRAFT')
  AND ($3 = '' OR UPPER(BTRIM(COALESCE(NULLIF(g.kode_suplier, ''), po.kode_suplier, ''))) = UPPER($3))
  AND ($4 = ''
       OR g.grn_no ILIKE '%' || $4 || '%'
       OR COALESCE(po.po_no, '') ILIKE '%' || $4 || '%'
       OR COALESCE(g.supplier_doc_no, '') ILIKE '%' || $4 || '%'
       OR COALESCE(g.kode_suplier, '') ILIKE '%' || $4 || '%'
       OR COALESCE(s.nama_suplier, '') ILIKE '%' || $4 || '%')
ORDER BY g.grn_date DESC NULLS LAST, g.grn_id DESC
LIMIT $5
`, entID, tID, vCode, q, limit)
	if err != nil {
		return nil, fmt.Errorf("list ap grn candidates: %w", err)
	}
	for gRows.Next() {
		var c domain.FinAPGRNCandidate
		if err := gRows.Scan(
			&c.GRNID, &c.GRNNo, &c.GRNDate, &c.POID, &c.PONo,
			&c.KodeSuplier, &c.SupplierName, &c.SupplierDocNo, &c.ReceiptSource,
			&c.CurrencyCode, &c.PaymentTermDay,
			&c.TotalQty, &c.TotalCost, &c.LandedCostAdd, &c.POTotalAmount,
			&c.Status, &c.GLPostingStatus, &c.AlreadyBilledAmount,
		); err != nil {
			gRows.Close()
			return nil, err
		}
		c.GRNTotalAmount = accRound2(c.TotalCost + c.LandedCostAdd)
		c.AlreadyBilledAmount = accRound2(c.AlreadyBilledAmount)
		c.RemainingToBill = accRound2(math.Max(0, c.GRNTotalAmount-c.AlreadyBilledAmount))
		c.GRNAlreadyAccrued = strings.EqualFold(c.GLPostingStatus, "POSTED")
		res.GRNs = append(res.GRNs, c)
	}
	gRows.Close()
	if err := gRows.Err(); err != nil {
		return nil, err
	}

	// 2. Kandidat Purchase Order (public.t_scm_purchase_order)
	pRows, err := r.pool.Query(ctx, `
SELECT
po.po_id::bigint,
COALESCE(BTRIM(po.po_no), ''),
COALESCE(TO_CHAR(po.po_date, 'YYYY-MM-DD'), ''),
COALESCE(BTRIM(po.kode_suplier), ''),
COALESCE(NULLIF(BTRIM(s.nama_suplier), ''), NULLIF(BTRIM(po.supplier_name), ''), BTRIM(po.kode_suplier), ''),
COALESCE(NULLIF(BTRIM(po.currency_code), ''), 'IDR'),
COALESCE(po.payment_term_day, 30),
COALESCE(po.grand_total, 0)::float8,
COALESCE(BTRIM(po.status), 'APPROVED'),
COALESCE((
SELECT SUM(COALESCE(g.total_cost, 0) + COALESCE(g.landed_cost_add, 0))::float8
FROM public.t_scm_goods_receipt g
WHERE g.po_id = po.po_id
  AND UPPER(COALESCE(g.status, 'POSTED')) NOT IN ('VOIDED', 'CANCELLED', 'DRAFT')
), 0)::float8 AS grn_total,
COALESCE((
SELECT COUNT(*)::int
FROM public.t_scm_goods_receipt g
WHERE g.po_id = po.po_id
  AND UPPER(COALESCE(g.status, 'POSTED')) NOT IN ('VOIDED', 'CANCELLED', 'DRAFT')
), 0) AS grn_count,
COALESCE((
SELECT SUM(b.subtotal_base + b.tax_base)::float8
FROM public.t_fin_ap_bill b
WHERE b.entity_id = $1
  AND b.status <> 'VOIDED'
  AND b.po_id = po.po_id
), 0)::float8 AS already_billed
FROM public.t_scm_purchase_order po
LEFT JOIN public.t_suplier s
ON UPPER(BTRIM(COALESCE(s.kode_suplier, ''))) = UPPER(BTRIM(COALESCE(po.kode_suplier, '')))
WHERE (po.entity_id IS NULL OR po.entity_id = $1)
  AND (po.tenant_id IS NULL OR po.tenant_id = $2)
  AND UPPER(COALESCE(po.status, 'APPROVED')) NOT IN ('VOIDED', 'CANCELLED', 'DRAFT')
  AND ($3 = '' OR UPPER(BTRIM(COALESCE(po.kode_suplier, ''))) = UPPER($3))
  AND ($4 = ''
       OR po.po_no ILIKE '%' || $4 || '%'
       OR COALESCE(po.kode_suplier, '') ILIKE '%' || $4 || '%'
       OR COALESCE(po.supplier_name, '') ILIKE '%' || $4 || '%'
       OR COALESCE(s.nama_suplier, '') ILIKE '%' || $4 || '%')
ORDER BY po.po_date DESC NULLS LAST, po.po_id DESC
LIMIT $5
`, entID, tID, vCode, q, limit)
	if err != nil {
		return nil, fmt.Errorf("list ap po candidates: %w", err)
	}
	for pRows.Next() {
		var p domain.FinAPPOCandidate
		if err := pRows.Scan(
			&p.POID, &p.PONo, &p.PODate, &p.KodeSuplier, &p.SupplierName,
			&p.CurrencyCode, &p.PaymentTermDay, &p.GrandTotal, &p.Status,
			&p.GRNTotalAmount, &p.GRNCount, &p.AlreadyBilledAmount,
		); err != nil {
			pRows.Close()
			return nil, err
		}
		p.GrandTotal = accRound2(p.GrandTotal)
		p.GRNTotalAmount = accRound2(p.GRNTotalAmount)
		p.AlreadyBilledAmount = accRound2(p.AlreadyBilledAmount)
		baseline := p.GRNTotalAmount
		if baseline <= 0 {
			baseline = p.GrandTotal
		}
		p.RemainingToBill = accRound2(math.Max(0, baseline-p.AlreadyBilledAmount))
		res.POs = append(res.POs, p)
	}
	pRows.Close()
	if err := pRows.Err(); err != nil {
		return nil, err
	}

	return res, nil
}
