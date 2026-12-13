package postgres

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"math"
	"strconv"
	"strings"
	"time"

	"github.com/jackc/pgx/v5"

	"syspro-pos/backend/internal/database"
	"syspro-pos/backend/internal/domain"
)

func finResolveBranchFromOutletTx(ctx context.Context, tx pgx.Tx, branchID, outletID *int64) *int64 {
	if branchID != nil && *branchID > 0 {
		return branchID
	}
	if outletID != nil && *outletID > 0 {
		var bID int64
		if err := tx.QueryRow(ctx, `SELECT branch_id FROM public.t_org_outlet WHERE outlet_id = $1`, *outletID).Scan(&bID); err == nil && bID > 0 {
			return &bID
		}
	}
	return branchID
}

func finGenerateDocNoTx(ctx context.Context, tx pgx.Tx, tableName, colName string, entityID int64, prefixCode, dateStr string) (string, error) {
	t, err := time.Parse("2006-01-02", dateStr)
	if err != nil {
		t = time.Now()
	}
	prefix := fmt.Sprintf("%s-%s-", prefixCode, t.Format("0601"))
	var cnt int64
	if err := tx.QueryRow(ctx, fmt.Sprintf(`SELECT COUNT(*)::bigint FROM %s WHERE entity_id = $1 AND %s LIKE $2`, tableName, colName), entityID, prefix+"%").Scan(&cnt); err != nil {
		return "", err
	}
	for step := int64(1); step <= 30; step++ {
		cand := fmt.Sprintf("%s%05d", prefix, cnt+step)
		var exists bool
		_ = tx.QueryRow(ctx, fmt.Sprintf(`SELECT EXISTS(SELECT 1 FROM %s WHERE entity_id = $1 AND %s = $2)`, tableName, colName), entityID, cand).Scan(&exists)
		if !exists {
			return cand, nil
		}
	}
	return fmt.Sprintf("%s%d", prefix, time.Now().Unix()%100000), nil
}

func finWHTMappingKey(whtCode string) string {
	switch strings.ToUpper(strings.TrimSpace(whtCode)) {
	case "PPH21":
		return "WHT_PPH21_PAYABLE"
	case "PPH23":
		return "WHT_PPH23_PAYABLE"
	case "PPH4_2":
		return "WHT_PPH4_2_PAYABLE"
	default:
		return ""
	}
}

// ============================================================================
// AR INVOICE B2B / INSTITUSI / EVENT
// ============================================================================

func (r *AccountingRepository) ListARInvoices(ctx context.Context, f domain.FinDocListFilter) ([]domain.FinARInvoice, error) {
	_, entID, err := r.ResolveEntityContext(ctx, f.TenantID, f.EntityID)
	if err != nil {
		return nil, err
	}
	limit := f.Limit
	if limit <= 0 || limit > 300 {
		limit = 100
	}
	rows, err := r.pool.Query(ctx, `
SELECT
i.invoice_id, i.invoice_no, i.tenant_id, i.entity_id, i.branch_id, i.outlet_id,
i.customer_code, i.customer_name,
TO_CHAR(i.invoice_date, 'YYYY-MM-DD'), TO_CHAR(i.due_date, 'YYYY-MM-DD'), i.payment_term_days,
i.currency_code, i.exchange_rate::float8,
i.subtotal_foreign::float8, i.tax_foreign::float8, i.total_foreign::float8,
i.subtotal_base::float8, i.tax_base::float8, i.total_base::float8,
i.paid_foreign_amount::float8, i.paid_base_amount::float8,
i.event_id, i.booking_code, i.dp_applied_foreign::float8, i.dp_applied_base::float8,
GREATEST(0, i.total_foreign - i.dp_applied_foreign)::float8,
GREATEST(0, i.total_base - i.dp_applied_base)::float8,
i.tax_code, i.tax_rate::float8, i.event_code, i.reference_no, i.description, i.status,
i.journal_id, je.journal_no, i.reversal_journal_id, i.void_reason,
i.created_by, i.posted_by, i.posted_at, i.created_at
FROM public.t_fin_ar_invoice i
LEFT JOIN public.t_acc_journal_entry je ON je.journal_id = i.journal_id
WHERE i.entity_id = $1
  AND ($2::bigint IS NULL OR i.branch_id = $2::bigint)
  AND ($3::bigint IS NULL OR i.outlet_id = $3::bigint)
  AND ($4 = '' OR i.status = $4)
  AND ($5 = '' OR i.invoice_date >= $5::date)
  AND ($6 = '' OR i.invoice_date <= $6::date)
  AND ($7 = '' OR i.invoice_no ILIKE '%' || $7 || '%'
       OR i.customer_name ILIKE '%' || $7 || '%'
       OR i.customer_code ILIKE '%' || $7 || '%'
       OR COALESCE(i.booking_code, '') ILIKE '%' || $7 || '%'
       OR i.description ILIKE '%' || $7 || '%')
ORDER BY i.invoice_date DESC, i.invoice_id DESC
LIMIT $8
`, entID, f.BranchID, f.OutletID, strings.ToUpper(strings.TrimSpace(f.Status)),
		strings.TrimSpace(f.StartDate), strings.TrimSpace(f.EndDate), strings.TrimSpace(f.Search), limit)
	if err != nil {
		return nil, fmt.Errorf("list ar invoices: %w", err)
	}
	defer rows.Close()

	out := make([]domain.FinARInvoice, 0)
	for rows.Next() {
		var d domain.FinARInvoice
		if err := rows.Scan(
			&d.InvoiceID, &d.InvoiceNo, &d.TenantID, &d.EntityID, &d.BranchID, &d.OutletID,
			&d.CustomerCode, &d.CustomerName,
			&d.InvoiceDate, &d.DueDate, &d.PaymentTermDays,
			&d.CurrencyCode, &d.ExchangeRate,
			&d.SubtotalForeign, &d.TaxForeign, &d.TotalForeign,
			&d.SubtotalBase, &d.TaxBase, &d.TotalBase,
			&d.PaidForeignAmount, &d.PaidBaseAmount,
			&d.EventID, &d.BookingCode, &d.DPAppliedForeign, &d.DPAppliedBase, &d.NetARForeign, &d.NetARBase,
			&d.TaxCode, &d.TaxRate, &d.EventCode, &d.ReferenceNo, &d.Description, &d.Status,
			&d.JournalID, &d.JournalNo, &d.ReversalJournalID, &d.VoidReason,
			&d.CreatedBy, &d.PostedBy, &d.PostedAt, &d.CreatedAt,
		); err != nil {
			return nil, err
		}
		d.RemainingBase = accRound2(math.Max(0, d.NetARBase-d.PaidBaseAmount))
		out = append(out, d)
	}
	return out, rows.Err()
}

func (r *AccountingRepository) GetARInvoiceByID(ctx context.Context, tenantID *int64, invoiceID int64) (*domain.FinARInvoice, error) {
	var d domain.FinARInvoice
	err := r.pool.QueryRow(ctx, `
SELECT
i.invoice_id, i.invoice_no, i.tenant_id, i.entity_id, i.branch_id, i.outlet_id,
i.customer_code, i.customer_name,
TO_CHAR(i.invoice_date, 'YYYY-MM-DD'), TO_CHAR(i.due_date, 'YYYY-MM-DD'), i.payment_term_days,
i.currency_code, i.exchange_rate::float8,
i.subtotal_foreign::float8, i.tax_foreign::float8, i.total_foreign::float8,
i.subtotal_base::float8, i.tax_base::float8, i.total_base::float8,
i.paid_foreign_amount::float8, i.paid_base_amount::float8,
i.event_id, i.booking_code, i.dp_applied_foreign::float8, i.dp_applied_base::float8,
GREATEST(0, i.total_foreign - i.dp_applied_foreign)::float8,
GREATEST(0, i.total_base - i.dp_applied_base)::float8,
i.tax_code, i.tax_rate::float8, i.event_code, i.reference_no, i.description, i.status,
i.journal_id, je.journal_no, i.reversal_journal_id, i.void_reason,
i.created_by, i.posted_by, i.posted_at, i.created_at
FROM public.t_fin_ar_invoice i
LEFT JOIN public.t_acc_journal_entry je ON je.journal_id = i.journal_id
WHERE i.invoice_id = $1 AND ($2::bigint IS NULL OR i.tenant_id = $2::bigint)
`, invoiceID, tenantID).Scan(
		&d.InvoiceID, &d.InvoiceNo, &d.TenantID, &d.EntityID, &d.BranchID, &d.OutletID,
		&d.CustomerCode, &d.CustomerName,
		&d.InvoiceDate, &d.DueDate, &d.PaymentTermDays,
		&d.CurrencyCode, &d.ExchangeRate,
		&d.SubtotalForeign, &d.TaxForeign, &d.TotalForeign,
		&d.SubtotalBase, &d.TaxBase, &d.TotalBase,
		&d.PaidForeignAmount, &d.PaidBaseAmount,
		&d.EventID, &d.BookingCode, &d.DPAppliedForeign, &d.DPAppliedBase, &d.NetARForeign, &d.NetARBase,
		&d.TaxCode, &d.TaxRate, &d.EventCode, &d.ReferenceNo, &d.Description, &d.Status,
		&d.JournalID, &d.JournalNo, &d.ReversalJournalID, &d.VoidReason,
		&d.CreatedBy, &d.PostedBy, &d.PostedAt, &d.CreatedAt,
	)
	if err != nil {
		if errors.Is(err, pgx.ErrNoRows) {
			return nil, domain.ErrNotFound
		}
		return nil, err
	}
	d.RemainingBase = accRound2(math.Max(0, d.NetARBase-d.PaidBaseAmount))

	lRows, err := r.pool.Query(ctx, `
SELECT l.line_id, l.line_no, l.account_id, c.account_code, c.account_name,
       l.item_desc, l.qty::float8, l.unit_price::float8, l.foreign_amount::float8, l.base_amount::float8,
       l.event_code, l.cost_center
FROM public.t_fin_ar_invoice_line l
INNER JOIN public.t_acc_coa c ON c.account_id = l.account_id
WHERE l.invoice_id = $1
ORDER BY l.line_no ASC
`, invoiceID)
	if err != nil {
		return nil, err
	}
	defer lRows.Close()
	d.Lines = make([]domain.FinBillingLine, 0)
	for lRows.Next() {
		var l domain.FinBillingLine
		if err := lRows.Scan(
			&l.LineID, &l.LineNo, &l.AccountID, &l.AccountCode, &l.AccountName,
			&l.ItemDesc, &l.Qty, &l.UnitPrice, &l.ForeignAmount, &l.BaseAmount,
			&l.EventCode, &l.CostCenter,
		); err != nil {
			return nil, err
		}
		d.Lines = append(d.Lines, l)
	}
	return &d, lRows.Err()
}

func (r *AccountingRepository) CreateARInvoice(ctx context.Context, tenantID *int64, in domain.FinARInvoiceCreateInput, actor string) (*domain.FinARInvoice, error) {
	tID, entID, err := r.ResolveEntityContext(ctx, tenantID, in.EntityID)
	if err != nil {
		return nil, err
	}
	invDate := strings.TrimSpace(in.InvoiceDate)
	if _, err := time.Parse("2006-01-02", invDate); err != nil {
		return nil, fmt.Errorf("%w: format invoice_date harus YYYY-MM-DD", domain.ErrInvalidInput)
	}
	if len(in.Lines) == 0 {
		return nil, fmt.Errorf("%w: minimal 1 baris tagihan wajib diisi", domain.ErrInvalidInput)
	}
	termDays := in.PaymentTermDays
	if termDays <= 0 {
		termDays = 30
	}
	dueDate := accDueDateFromDays(invDate, termDays)

	taxRate := math.Max(0, math.Min(30, in.TaxRate))
	taxCode := strings.ToUpper(strings.TrimSpace(in.TaxCode))
	if taxCode == "" {
		if taxRate > 0 {
			taxCode = fmt.Sprintf("PPN_%.0f", taxRate)
		} else {
			taxCode = "NON_TAX"
		}
	}

	var invID int64
	err = database.WithTx(ctx, r.pool, pgx.TxOptions{}, func(tx pgx.Tx) error {
		brID := finResolveBranchFromOutletTx(ctx, tx, in.BranchID, in.OutletID)
		cc, rate, err := finResolveRateTx(ctx, tx, entID, in.CurrencyCode, invDate, in.ExchangeRate)
		if err != nil {
			return err
		}

		var subForeign, subBase float64
		for idx, l := range in.Lines {
			qty := l.Qty
			if qty <= 0 {
				qty = 1
			}
			fAmt := accRound2(qty * l.UnitPrice)
			if l.AccountID <= 0 || fAmt <= 0 {
				return fmt.Errorf("%w: baris #%d wajib memiliki akun pendapatan dan nominal > 0", domain.ErrInvalidInput, idx+1)
			}
			subForeign = accRound2(subForeign + fAmt)
			subBase = accRound2(subBase + accRound2(fAmt*rate))
		}
		taxForeign := accRound2(subForeign * taxRate / 100.0)
		totForeign := accRound2(subForeign + taxForeign)
		taxBase := accRound2(taxForeign * rate)
		totBase := accRound2(subBase + taxBase)

		dpForeign := accRound2(math.Max(0, in.DPAppliedForeign))
		if dpForeign > totForeign+0.01 {
			return fmt.Errorf("%w: potongan DP Event (%.2f) tidak boleh melebihi total tagihan (%.2f)", domain.ErrInvalidInput, dpForeign, totForeign)
		}
		if dpForeign > totForeign {
			dpForeign = totForeign
		}
		dpBase := accRound2(dpForeign * rate)
		if dpBase > totBase {
			dpBase = totBase
		}
		netARForeign := accRound2(math.Max(0, totForeign-dpForeign))
		netARBase := accRound2(math.Max(0, totBase-dpBase))

		invNo, err := finGenerateDocNoTx(ctx, tx, "public.t_fin_ar_invoice", "invoice_no", entID, "INV", invDate)
		if err != nil {
			return err
		}

		if err := tx.QueryRow(ctx, `
INSERT INTO public.t_fin_ar_invoice (
invoice_no, tenant_id, entity_id, branch_id, outlet_id,
event_id, booking_code,
customer_code, customer_name, invoice_date, due_date, payment_term_days,
currency_code, exchange_rate,
subtotal_foreign, tax_foreign, total_foreign,
subtotal_base, tax_base, total_base,
dp_applied_foreign, dp_applied_base, net_ar_foreign, net_ar_base,
tax_code, tax_rate, event_code, reference_no, description, status, created_by
)
VALUES (
$1, $2, $3, $4, $5,
$6, NULLIF($7, ''),
$8, $9, $10::date, $11::date, $12,
$13, $14,
$15, $16, $17,
$18, $19, $20,
$21, $22, $23, $24,
$25, $26, NULLIF($27, ''), NULLIF($28, ''), $29, 'DRAFT', $30
)
RETURNING invoice_id
`, invNo, tID, entID, brID, in.OutletID,
			in.EventID, strings.TrimSpace(in.BookingCode),
			strings.TrimSpace(in.CustomerCode), strings.TrimSpace(in.CustomerName), invDate, dueDate, termDays,
			cc, rate,
			subForeign, taxForeign, totForeign,
			subBase, taxBase, totBase,
			dpForeign, dpBase, netARForeign, netARBase,
			taxCode, taxRate, strings.TrimSpace(in.EventCode), strings.TrimSpace(in.ReferenceNo), strings.TrimSpace(in.Description), actor,
		).Scan(&invID); err != nil {
			return fmt.Errorf("insert ar invoice: %w", err)
		}

		for idx, l := range in.Lines {
			qty := l.Qty
			if qty <= 0 {
				qty = 1
			}
			fAmt := accRound2(qty * l.UnitPrice)
			bAmt := accRound2(fAmt * rate)
			ev := strings.TrimSpace(l.EventCode)
			if ev == "" {
				ev = strings.TrimSpace(in.EventCode)
			}
			if _, err := tx.Exec(ctx, `
INSERT INTO public.t_fin_ar_invoice_line (
invoice_id, line_no, account_id, item_desc, qty, unit_price, foreign_amount, base_amount, event_code, cost_center
)
VALUES ($1, $2, $3, $4, $5, $6, $7, $8, NULLIF($9, ''), NULLIF($10, ''))
`, invID, idx+1, l.AccountID, strings.TrimSpace(l.ItemDesc), qty, accRound2(l.UnitPrice), fAmt, bAmt, ev, strings.TrimSpace(l.CostCenter)); err != nil {
				return fmt.Errorf("insert ar invoice line: %w", err)
			}
		}

		if in.PostImmediate {
			if err := postARInvoiceTx(ctx, tx, invID, actor); err != nil {
				return err
			}
		}
		return nil
	})
	if err != nil {
		return nil, err
	}
	return r.GetARInvoiceByID(ctx, tenantID, invID)
}

func (r *AccountingRepository) PostARInvoice(ctx context.Context, tenantID *int64, invoiceID int64, actor string) (*domain.FinARInvoice, error) {
	if err := database.WithTx(ctx, r.pool, pgx.TxOptions{}, func(tx pgx.Tx) error {
		return postARInvoiceTx(ctx, tx, invoiceID, actor)
	}); err != nil {
		return nil, err
	}
	return r.GetARInvoiceByID(ctx, tenantID, invoiceID)
}

type finDPOffsetItem struct {
	OpenItemID int64   `json:"open_item_id"`
	Amount     float64 `json:"amount"`
}

func postARInvoiceTx(ctx context.Context, tx pgx.Tx, invoiceID int64, actor string) error {
	var tID, entID int64
	var brID, outID, evID *int64
	var invNo, custCode, custName, invDate, dueDate, cc, taxCode, eventCode, bookingCode, desc, status string
	var rate, subBase, taxBase, totForeign, totBase, taxRate float64
	var dpForeign, dpBase, netARForeign, netARBase float64

	if err := tx.QueryRow(ctx, `
SELECT tenant_id, entity_id, branch_id, outlet_id, event_id, COALESCE(booking_code, ''),
       invoice_no, customer_code, customer_name, TO_CHAR(invoice_date, 'YYYY-MM-DD'), TO_CHAR(due_date, 'YYYY-MM-DD'),
       currency_code, exchange_rate::float8,
       subtotal_base::float8, tax_base::float8, total_foreign::float8, total_base::float8,
       dp_applied_foreign::float8, dp_applied_base::float8,
       GREATEST(0, total_foreign - dp_applied_foreign)::float8,
       GREATEST(0, total_base - dp_applied_base)::float8,
       tax_code, tax_rate::float8, COALESCE(event_code, ''), description, status
FROM public.t_fin_ar_invoice
WHERE invoice_id = $1 FOR UPDATE
`, invoiceID).Scan(
		&tID, &entID, &brID, &outID, &evID, &bookingCode,
		&invNo, &custCode, &custName, &invDate, &dueDate,
		&cc, &rate,
		&subBase, &taxBase, &totForeign, &totBase,
		&dpForeign, &dpBase, &netARForeign, &netARBase,
		&taxCode, &taxRate, &eventCode, &desc, &status,
	); err != nil {
		if errors.Is(err, pgx.ErrNoRows) {
			return domain.ErrNotFound
		}
		return err
	}
	if status != "DRAFT" {
		return fmt.Errorf("%w: hanya AR Invoice DRAFT yang dapat diposting (status: %s)", domain.ErrInvalidInput, status)
	}

	arAccID, err := accResolveAccountWithFallbackTx(ctx, tx, entID, nil, "AR_TRADE", "PAYMENT_CLEARING", "")
	if err != nil {
		return err
	}

	jLines := make([]domain.AccJournalLineInput, 0, 8)
	if dpBase > 0.005 {
		dpAccID, err := accResolveMappedAccountTx(ctx, tx, entID, nil, "EVENT_DP_LIABILITY", "")
		if err != nil {
			return err
		}
		refDP := bookingCode
		if refDP == "" {
			refDP = eventCode
		}
		jLines = append(jLines, domain.AccJournalLineInput{
			AccountID: dpAccID, Debit: accRound2(dpBase), BranchID: brID, OutletID: outID,
			EventCode: eventCode, PartnerType: "CUSTOMER", PartnerID: custCode,
			Memo: fmt.Sprintf("Kompensasi Uang Muka DP Event %s (%s)", invNo, refDP),
		})
	}
	if netARBase > 0.005 {
		jLines = append(jLines, domain.AccJournalLineInput{
			AccountID: arAccID, Debit: accRound2(netARBase), BranchID: brID, OutletID: outID,
			EventCode: eventCode, PartnerType: "CUSTOMER", PartnerID: custCode,
			Memo: fmt.Sprintf("Piutang AR B2B %s — %s", invNo, custName),
		})
	}

	lRows, err := tx.Query(ctx, `
SELECT account_id, base_amount::float8, item_desc, COALESCE(event_code, ''), COALESCE(cost_center, '')
FROM public.t_fin_ar_invoice_line WHERE invoice_id = $1 ORDER BY line_no ASC
`, invoiceID)
	if err != nil {
		return err
	}
	for lRows.Next() {
		var accID int64
		var bAmt float64
		var itemDesc, lEv, lCC string
		if err := lRows.Scan(&accID, &bAmt, &itemDesc, &lEv, &lCC); err != nil {
			lRows.Close()
			return err
		}
		if lEv == "" {
			lEv = eventCode
		}
		jLines = append(jLines, domain.AccJournalLineInput{
			AccountID: accID, Credit: accRound2(bAmt), BranchID: brID, OutletID: outID,
			EventCode: lEv, CostCenter: lCC, PartnerType: "CUSTOMER", PartnerID: custCode,
			Memo: itemDesc,
		})
	}
	lRows.Close()

	if taxBase > 0.005 {
		vatAccID, err := accResolveMappedAccountTx(ctx, tx, entID, nil, "VAT_OUTPUT", "")
		if err != nil {
			return err
		}
		jLines = append(jLines, domain.AccJournalLineInput{
			AccountID: vatAccID, Credit: accRound2(taxBase), BranchID: brID, OutletID: outID,
			EventCode: eventCode, PartnerType: "CUSTOMER", PartnerID: custCode,
			TaxCode: taxCode, TaxRate: taxRate, TaxBaseAmount: accRound2(subBase),
			Memo: fmt.Sprintf("PPN Keluaran %s (%s)", invNo, taxCode),
		})
	}

	jID, err := accCreateJournalTx(ctx, tx, accInternalJournalParams{
		TenantID:       tID,
		EntityID:       entID,
		BranchID:       brID,
		OutletID:       outID,
		JournalDate:    invDate,
		JournalType:    "FIN_AR_INVOICE",
		SourceModule:   "FIN_AR_INVOICE",
		SourceDocID:    strconv.FormatInt(invoiceID, 10),
		SourceDocNo:    invNo,
		Description:    fmt.Sprintf("[AR %s] %s — %s", invNo, custName, desc),
		IdempotencyKey: "FIN_AR_INV:" + invNo,
		Actor:          actor,
		PostImmediate:  true,
		Lines:          jLines,
	})
	if err != nil {
		return err
	}

	if rate <= 0 {
		rate = 1
	}
	_, _ = tx.Exec(ctx, `UPDATE public.t_acc_journal_entry SET currency_code = $2, exchange_rate = $3 WHERE journal_id = $1`, jID, cc, rate)
	_, _ = tx.Exec(ctx, `UPDATE public.t_acc_journal_line SET currency_code = $2, exchange_rate = $3, foreign_debit = ROUND(debit / $3, 2), foreign_credit = ROUND(credit / $3, 2) WHERE journal_id = $1`, jID, cc, rate)

	offsetRecords := make([]finDPOffsetItem, 0)
	if dpBase > 0.005 {
		remOffset := accRound2(dpBase)
		keys := make([]string, 0, 3)
		for _, k := range []string{strings.ToUpper(strings.TrimSpace(bookingCode)), strings.ToUpper(strings.TrimSpace(eventCode)), strings.ToUpper(strings.TrimSpace(custCode))} {
			if k != "" {
				keys = append(keys, k)
			}
		}
		var evIDVal int64
		if evID != nil {
			evIDVal = *evID
		}
		dpRows, dpErr := tx.Query(ctx, `
SELECT oi.open_item_id, oi.remaining_amount::float8
FROM public.t_acc_open_item oi
WHERE oi.entity_id = $1
  AND oi.item_category = 'EVENT_DP'
  AND oi.status IN ('OPEN', 'PARTIAL')
  AND oi.remaining_amount > 0
  AND (
      UPPER(oi.source_doc_no) = ANY($2::text[])
      OR UPPER(oi.partner_id) = ANY($2::text[])
      OR ($3::bigint > 0 AND oi.source_doc_no IN (
          SELECT 'EVTDP-' || pc.confirmation_id::text
          FROM public.t_event_payment_confirmation pc
          WHERE pc.event_id = $3::bigint
      ))
  )
ORDER BY oi.doc_date ASC, oi.open_item_id ASC
FOR UPDATE
`, entID, keys, evIDVal)
		if dpErr == nil {
			type dpCand struct {
				id  int64
				rem float64
			}
			var cands []dpCand
			for dpRows.Next() {
				var x dpCand
				if dpRows.Scan(&x.id, &x.rem) == nil && x.rem > 0 {
					cands = append(cands, x)
				}
			}
			dpRows.Close()
			for _, c := range cands {
				if remOffset <= 0.005 {
					break
				}
				take := accRound2(math.Min(remOffset, c.rem))
				if take <= 0 {
					continue
				}
				_, _ = tx.Exec(ctx, `
UPDATE public.t_acc_open_item
SET settled_amount = LEAST(original_amount, ROUND(settled_amount + $2, 2)),
    foreign_settled_amount = LEAST(GREATEST(foreign_original_amount, original_amount), ROUND(foreign_settled_amount + $2, 2)),
    status = CASE WHEN original_amount - ROUND(settled_amount + $2, 2) <= 0.01 THEN 'SETTLED' ELSE 'PARTIAL' END,
    last_settled_at = NOW()
WHERE open_item_id = $1
`, c.id, take)
				offsetRecords = append(offsetRecords, finDPOffsetItem{OpenItemID: c.id, Amount: take})
				remOffset = accRound2(remOffset - take)
			}
		}
	}

	if netARBase > 0.005 {
		if err := accInsertOpenItemIfMissingTx(ctx, tx, tID, entID, "AR_TRADE", arAccID,
			"CUSTOMER", custCode, custName, "FIN_AR_INVOICE", invNo, jID, invDate, dueDate, accRound2(netARBase)); err != nil {
			return err
		}
		_, _ = tx.Exec(ctx, `
UPDATE public.t_acc_open_item
SET branch_id = $2, outlet_id = $3, currency_code = $4, exchange_rate = $5, foreign_original_amount = $6
WHERE entity_id = $1 AND source_module = 'FIN_AR_INVOICE' AND source_doc_no = $7
`, entID, brID, outID, cc, rate, accRound2(netARForeign), invNo)
	}

	nextStatus := "POSTED"
	if netARBase <= 0.005 {
		nextStatus = "PAID"
	}
	offsetJSON, _ := json.Marshal(offsetRecords)

	_, err = tx.Exec(ctx, `
UPDATE public.t_fin_ar_invoice
SET status = $2, journal_id = $3, dp_offset_detail = $4::jsonb,
    posted_by = $5, posted_at = NOW(), updated_at = NOW()
WHERE invoice_id = $1
`, invoiceID, nextStatus, jID, string(offsetJSON), actor)
	return err
}

func (r *AccountingRepository) VoidARInvoice(ctx context.Context, tenantID *int64, invoiceID int64, reason, actor string) (*domain.FinARInvoice, error) {
	rsn := strings.TrimSpace(reason)
	if rsn == "" {
		return nil, fmt.Errorf("%w: alasan pembatalan wajib diisi", domain.ErrInvalidInput)
	}
	cur, err := r.GetARInvoiceByID(ctx, tenantID, invoiceID)
	if err != nil {
		return nil, err
	}
	if cur.Status == "VOIDED" {
		return nil, fmt.Errorf("%w: invoice sudah berstatus VOIDED", domain.ErrInvalidInput)
	}
	if cur.PaidBaseAmount > 0.005 {
		return nil, fmt.Errorf("%w: invoice sudah menerima pembayaran sebesar %.2f; batalkan alokasi pembayaran terlebih dahulu", domain.ErrInvalidInput, cur.PaidBaseAmount)
	}

	var revID *int64
	if (cur.Status == "POSTED" || cur.Status == "PAID") && cur.JournalID != nil && *cur.JournalID > 0 {
		rev, err := r.ReverseJournal(ctx, tenantID, *cur.JournalID, domain.AccJournalReverseInput{
			Reason: fmt.Sprintf("Void AR Invoice %s: %s", cur.InvoiceNo, rsn),
		}, actor)
		if err != nil {
			return nil, err
		}
		if rev != nil && rev.ReversedByJournalID != nil {
			revID = rev.ReversedByJournalID
		}
	}

	err = database.WithTx(ctx, r.pool, pgx.TxOptions{}, func(tx pgx.Tx) error {
		var rawOffset []byte
		_ = tx.QueryRow(ctx, `SELECT COALESCE(dp_offset_detail, '[]'::jsonb) FROM public.t_fin_ar_invoice WHERE invoice_id = $1`, invoiceID).Scan(&rawOffset)
		if len(rawOffset) > 0 {
			var offs []finDPOffsetItem
			if json.Unmarshal(rawOffset, &offs) == nil {
				for _, of := range offs {
					if of.OpenItemID > 0 && of.Amount > 0 {
						_, _ = tx.Exec(ctx, `
UPDATE public.t_acc_open_item
SET settled_amount = GREATEST(0, ROUND(settled_amount - $2, 2)),
    foreign_settled_amount = GREATEST(0, ROUND(foreign_settled_amount - $2, 2)),
    status = CASE WHEN GREATEST(0, ROUND(settled_amount - $2, 2)) <= 0.01 THEN 'OPEN' ELSE 'PARTIAL' END
WHERE open_item_id = $1
`, of.OpenItemID, of.Amount)
					}
				}
			}
		}

		_, _ = tx.Exec(ctx, `UPDATE public.t_acc_open_item SET status = 'VOID' WHERE entity_id = $1 AND source_module = 'FIN_AR_INVOICE' AND source_doc_no = $2`, cur.EntityID, cur.InvoiceNo)
		_, err := tx.Exec(ctx, `
UPDATE public.t_fin_ar_invoice
SET status = 'VOIDED', reversal_journal_id = COALESCE($2, reversal_journal_id),
    void_reason = $3, voided_by = $4, voided_at = NOW(), updated_at = NOW()
WHERE invoice_id = $1
`, invoiceID, revID, rsn, actor)
		return err
	})
	if err != nil {
		return nil, err
	}
	return r.GetARInvoiceByID(ctx, tenantID, invoiceID)
}
func (r *AccountingRepository) PreviewAPBillThreeWayMatch(
	ctx context.Context,
	tenantID *int64,
	entityID int64,
	poID, grnID *int64,
	billAmount float64,
) (*domain.FinThreeWayMatchPreview, error) {
	_, entID, err := r.ResolveEntityContext(ctx, tenantID, entityID)
	if err != nil {
		return nil, err
	}
	out := &domain.FinThreeWayMatchPreview{
		POID:         poID,
		GRNID:        grnID,
		CurrencyCode: "IDR",
		MatchStatus:  "NON_PO",
	}

	if grnID != nil && *grnID > 0 {
		var linkedPO *int64
		var gCost, gLanded float64
		if err := r.pool.QueryRow(ctx, `
SELECT po_id, COALESCE(grn_no, ''), COALESCE(kode_suplier, ''),
       COALESCE(total_qty, 0)::float8, COALESCE(total_cost, 0)::float8, COALESCE(landed_cost_add, 0)::float8,
       COALESCE(gl_posting_status, 'PENDING')
FROM public.t_scm_goods_receipt
WHERE grn_id = $1 AND (entity_id IS NULL OR entity_id = $2)
`, *grnID, entID).Scan(&linkedPO, &out.GRNNo, &out.VendorCode, &out.GRNQtyTotal, &gCost, &gLanded, &out.GRNPostingStatus); err != nil {
			return nil, fmt.Errorf("%w: GRN #%d tidak ditemukan pada entitas ini", domain.ErrNotFound, *grnID)
		}
		out.GRNAmountTotal = accRound2(gCost + gLanded)
		out.GRNAlreadyAccrued = strings.EqualFold(out.GRNPostingStatus, "POSTED")
		if poID == nil && linkedPO != nil && *linkedPO > 0 {
			out.POID = linkedPO
			poID = linkedPO
		}
	}

	if poID != nil && *poID > 0 {
		var supCode, supName, curCode string
		if err := r.pool.QueryRow(ctx, `
SELECT COALESCE(po_no, ''), COALESCE(kode_suplier, ''), COALESCE(supplier_name, ''),
       COALESCE(NULLIF(currency_code, ''), 'IDR'), COALESCE(grand_total, 0)::float8
FROM public.t_scm_purchase_order
WHERE po_id = $1 AND (entity_id IS NULL OR entity_id = $2)
`, *poID, entID).Scan(&out.PONo, &supCode, &supName, &curCode, &out.POAmountTotal); err != nil {
			return nil, fmt.Errorf("%w: PO #%d tidak ditemukan pada entitas ini", domain.ErrNotFound, *poID)
		}
		if out.VendorCode == "" {
			out.VendorCode = supCode
		}
		out.VendorName = supName
		out.CurrencyCode = curCode
		_ = r.pool.QueryRow(ctx, `SELECT COALESCE(SUM(qty_ordered), 0)::float8 FROM public.t_scm_purchase_order_item WHERE po_id = $1`, *poID).Scan(&out.POQtyTotal)

		if grnID == nil {
			_ = r.pool.QueryRow(ctx, `
SELECT COALESCE(SUM(total_qty), 0)::float8, COALESCE(SUM(total_cost + COALESCE(landed_cost_add, 0)), 0)::float8
FROM public.t_scm_goods_receipt
WHERE po_id = $1 AND (entity_id IS NULL OR entity_id = $2) AND UPPER(COALESCE(status, '')) <> 'VOIDED'
`, *poID, entID).Scan(&out.GRNQtyTotal, &out.GRNAmountTotal)
		}
	}

	if out.VendorCode != "" && out.VendorName == "" {
		_ = r.pool.QueryRow(ctx, `SELECT COALESCE(nama_suplier, '') FROM public.t_suplier WHERE kode_suplier = $1 LIMIT 1`, out.VendorCode).Scan(&out.VendorName)
	}

	if (poID != nil && *poID > 0) || (grnID != nil && *grnID > 0) {
		_ = r.pool.QueryRow(ctx, `
SELECT COALESCE(SUM(subtotal_base + tax_base), 0)::float8
FROM public.t_fin_ap_bill
WHERE entity_id = $1 AND status <> 'VOIDED'
  AND (($2::bigint IS NOT NULL AND grn_id = $2::bigint)
       OR ($2::bigint IS NULL AND $3::bigint IS NOT NULL AND po_id = $3::bigint))
`, entID, grnID, poID).Scan(&out.AlreadyBilledAmount)

		baseline := out.GRNAmountTotal
		if baseline <= 0 {
			baseline = out.POAmountTotal
		}
		out.RemainingToBill = accRound2(math.Max(0, baseline-out.AlreadyBilledAmount))

		compareAmt := billAmount
		if compareAmt <= 0 {
			compareAmt = out.RemainingToBill
		}
		totalAfter := accRound2(out.AlreadyBilledAmount + compareAmt)
		out.VarianceAmount = accRound2(totalAfter - baseline)

		switch {
		case out.POQtyTotal > 0 && out.GRNQtyTotal > 0 && math.Abs(out.POQtyTotal-out.GRNQtyTotal) > 0.01:
			out.MatchStatus = "VARIANCE_QTY"
			out.Notes = fmt.Sprintf("Selisih kuantitas PO (%.2f) vs GRN diterima (%.2f).", out.POQtyTotal, out.GRNQtyTotal)
		case baseline > 0 && totalAfter > baseline+100:
			out.MatchStatus = "OVER_BILLED"
			out.Notes = fmt.Sprintf("Total tagihan (Rp %.2f) melebihi nilai barang diterima/PO (Rp %.2f).", totalAfter, baseline)
		case baseline > 0 && math.Abs(out.VarianceAmount) > 100:
			out.MatchStatus = "VARIANCE_PRICE"
			out.Notes = fmt.Sprintf("Terdapat selisih harga sebesar Rp %.2f terhadap nilai GRN/PO.", out.VarianceAmount)
		default:
			out.MatchStatus = "MATCHED"
			if out.GRNAlreadyAccrued {
				out.Notes = "3-Way Match cocok. GRN sudah ter-accrue di GL (2101.01), sehingga posting AP Bill tidak menggandakan Persediaan."
			} else {
				out.Notes = "3-Way Match cocok (PO = GRN = Vendor Bill)."
			}
		}
	}
	return out, nil
}

func (r *AccountingRepository) ListAPBills(ctx context.Context, f domain.FinDocListFilter) ([]domain.FinAPBill, error) {
	_, entID, err := r.ResolveEntityContext(ctx, f.TenantID, f.EntityID)
	if err != nil {
		return nil, err
	}
	limit := f.Limit
	if limit <= 0 || limit > 300 {
		limit = 100
	}
	rows, err := r.pool.Query(ctx, `
SELECT
b.bill_id, b.bill_no, b.tenant_id, b.entity_id, b.branch_id, b.outlet_id,
b.bill_category, b.vendor_code, b.vendor_name, b.vendor_invoice_no,
b.po_id, b.po_no, b.grn_id, b.grn_no, b.match_status,
b.po_total_amount::float8, b.grn_total_amount::float8, b.match_variance_amount::float8, b.grn_already_accrued,
TO_CHAR(b.bill_date, 'YYYY-MM-DD'), TO_CHAR(b.due_date, 'YYYY-MM-DD'), b.payment_term_days,
b.currency_code, b.exchange_rate::float8,
b.subtotal_foreign::float8, b.tax_foreign::float8, b.wht_code, b.wht_rate::float8, b.wht_foreign::float8, b.total_foreign::float8,
b.subtotal_base::float8, b.tax_base::float8, b.wht_base::float8, b.total_base::float8,
b.paid_foreign_amount::float8, b.paid_base_amount::float8,
b.tax_code, b.tax_rate::float8, b.event_code, b.description, b.status,
b.journal_id, je.journal_no, b.reversal_journal_id, b.void_reason,
b.created_by, b.posted_by, b.posted_at, b.created_at
FROM public.t_fin_ap_bill b
LEFT JOIN public.t_acc_journal_entry je ON je.journal_id = b.journal_id
WHERE b.entity_id = $1
  AND ($2::bigint IS NULL OR b.branch_id = $2::bigint)
  AND ($3::bigint IS NULL OR b.outlet_id = $3::bigint)
  AND ($4 = '' OR b.status = $4)
  AND ($5 = '' OR b.bill_date >= $5::date)
  AND ($6 = '' OR b.bill_date <= $6::date)
  AND ($7 = '' OR b.bill_no ILIKE '%' || $7 || '%'
       OR b.vendor_name ILIKE '%' || $7 || '%'
       OR COALESCE(b.vendor_invoice_no, '') ILIKE '%' || $7 || '%'
       OR b.description ILIKE '%' || $7 || '%')
ORDER BY b.bill_date DESC, b.bill_id DESC
LIMIT $8
`, entID, f.BranchID, f.OutletID, strings.ToUpper(strings.TrimSpace(f.Status)),
		strings.TrimSpace(f.StartDate), strings.TrimSpace(f.EndDate), strings.TrimSpace(f.Search), limit)
	if err != nil {
		return nil, fmt.Errorf("list ap bills: %w", err)
	}
	defer rows.Close()

	out := make([]domain.FinAPBill, 0)
	for rows.Next() {
		var d domain.FinAPBill
		if err := rows.Scan(
			&d.BillID, &d.BillNo, &d.TenantID, &d.EntityID, &d.BranchID, &d.OutletID,
			&d.BillCategory, &d.VendorCode, &d.VendorName, &d.VendorInvoiceNo,
			&d.POID, &d.PONo, &d.GRNID, &d.GRNNo, &d.MatchStatus,
			&d.POTotalAmount, &d.GRNTotalAmount, &d.MatchVarianceAmount, &d.GRNAlreadyAccrued,
			&d.BillDate, &d.DueDate, &d.PaymentTermDays,
			&d.CurrencyCode, &d.ExchangeRate,
			&d.SubtotalForeign, &d.TaxForeign, &d.WHTCode, &d.WHTRate, &d.WHTForeign, &d.TotalForeign,
			&d.SubtotalBase, &d.TaxBase, &d.WHTBase, &d.TotalBase,
			&d.PaidForeignAmount, &d.PaidBaseAmount,
			&d.TaxCode, &d.TaxRate, &d.EventCode, &d.Description, &d.Status,
			&d.JournalID, &d.JournalNo, &d.ReversalJournalID, &d.VoidReason,
			&d.CreatedBy, &d.PostedBy, &d.PostedAt, &d.CreatedAt,
		); err != nil {
			return nil, err
		}
		d.RemainingBase = accRound2(math.Max(0, d.TotalBase-d.PaidBaseAmount))
		out = append(out, d)
	}
	return out, rows.Err()
}

func (r *AccountingRepository) GetAPBillByID(ctx context.Context, tenantID *int64, billID int64) (*domain.FinAPBill, error) {
	var d domain.FinAPBill
	err := r.pool.QueryRow(ctx, `
SELECT
b.bill_id, b.bill_no, b.tenant_id, b.entity_id, b.branch_id, b.outlet_id,
b.bill_category, b.vendor_code, b.vendor_name, b.vendor_invoice_no,
b.po_id, b.po_no, b.grn_id, b.grn_no, b.match_status,
b.po_total_amount::float8, b.grn_total_amount::float8, b.match_variance_amount::float8, b.grn_already_accrued,
TO_CHAR(b.bill_date, 'YYYY-MM-DD'), TO_CHAR(b.due_date, 'YYYY-MM-DD'), b.payment_term_days,
b.currency_code, b.exchange_rate::float8,
b.subtotal_foreign::float8, b.tax_foreign::float8, b.wht_code, b.wht_rate::float8, b.wht_foreign::float8, b.total_foreign::float8,
b.subtotal_base::float8, b.tax_base::float8, b.wht_base::float8, b.total_base::float8,
b.paid_foreign_amount::float8, b.paid_base_amount::float8,
b.tax_code, b.tax_rate::float8, b.event_code, b.description, b.status,
b.journal_id, je.journal_no, b.reversal_journal_id, b.void_reason,
b.created_by, b.posted_by, b.posted_at, b.created_at
FROM public.t_fin_ap_bill b
LEFT JOIN public.t_acc_journal_entry je ON je.journal_id = b.journal_id
WHERE b.bill_id = $1 AND ($2::bigint IS NULL OR b.tenant_id = $2::bigint)
`, billID, tenantID).Scan(
		&d.BillID, &d.BillNo, &d.TenantID, &d.EntityID, &d.BranchID, &d.OutletID,
		&d.BillCategory, &d.VendorCode, &d.VendorName, &d.VendorInvoiceNo,
		&d.POID, &d.PONo, &d.GRNID, &d.GRNNo, &d.MatchStatus,
		&d.POTotalAmount, &d.GRNTotalAmount, &d.MatchVarianceAmount, &d.GRNAlreadyAccrued,
		&d.BillDate, &d.DueDate, &d.PaymentTermDays,
		&d.CurrencyCode, &d.ExchangeRate,
		&d.SubtotalForeign, &d.TaxForeign, &d.WHTCode, &d.WHTRate, &d.WHTForeign, &d.TotalForeign,
		&d.SubtotalBase, &d.TaxBase, &d.WHTBase, &d.TotalBase,
		&d.PaidForeignAmount, &d.PaidBaseAmount,
		&d.TaxCode, &d.TaxRate, &d.EventCode, &d.Description, &d.Status,
		&d.JournalID, &d.JournalNo, &d.ReversalJournalID, &d.VoidReason,
		&d.CreatedBy, &d.PostedBy, &d.PostedAt, &d.CreatedAt,
	)
	if err != nil {
		if errors.Is(err, pgx.ErrNoRows) {
			return nil, domain.ErrNotFound
		}
		return nil, err
	}
	d.RemainingBase = accRound2(math.Max(0, d.TotalBase-d.PaidBaseAmount))

	lRows, err := r.pool.Query(ctx, `
SELECT l.line_id, l.line_no, l.account_id, c.account_code, c.account_name,
       l.item_desc, l.qty::float8, l.unit_price::float8, l.foreign_amount::float8, l.base_amount::float8,
       l.event_code, l.cost_center
FROM public.t_fin_ap_bill_line l
INNER JOIN public.t_acc_coa c ON c.account_id = l.account_id
WHERE l.bill_id = $1
ORDER BY l.line_no ASC
`, billID)
	if err != nil {
		return nil, err
	}
	defer lRows.Close()
	d.Lines = make([]domain.FinBillingLine, 0)
	for lRows.Next() {
		var l domain.FinBillingLine
		if err := lRows.Scan(
			&l.LineID, &l.LineNo, &l.AccountID, &l.AccountCode, &l.AccountName,
			&l.ItemDesc, &l.Qty, &l.UnitPrice, &l.ForeignAmount, &l.BaseAmount,
			&l.EventCode, &l.CostCenter,
		); err != nil {
			return nil, err
		}
		d.Lines = append(d.Lines, l)
	}
	return &d, lRows.Err()
}

func (r *AccountingRepository) CreateAPBill(ctx context.Context, tenantID *int64, in domain.FinAPBillCreateInput, actor string) (*domain.FinAPBill, error) {
	tID, entID, err := r.ResolveEntityContext(ctx, tenantID, in.EntityID)
	if err != nil {
		return nil, err
	}
	billDate := strings.TrimSpace(in.BillDate)
	if _, err := time.Parse("2006-01-02", billDate); err != nil {
		return nil, fmt.Errorf("%w: format bill_date harus YYYY-MM-DD", domain.ErrInvalidInput)
	}
	if len(in.Lines) == 0 {
		return nil, fmt.Errorf("%w: minimal 1 baris tagihan vendor wajib diisi", domain.ErrInvalidInput)
	}
	cat := strings.ToUpper(strings.TrimSpace(in.BillCategory))
	if cat == "" {
		if (in.POID != nil && *in.POID > 0) || (in.GRNID != nil && *in.GRNID > 0) {
			cat = "SUPPLIER_PO"
		} else {
			cat = "OPEX"
		}
	}
	if cat != "SUPPLIER_PO" && cat != "OPEX" && cat != "CONSIGNMENT" {
		return nil, fmt.Errorf("%w: bill_category tidak valid (%s)", domain.ErrInvalidInput, cat)
	}
	termDays := in.PaymentTermDays
	if termDays <= 0 {
		termDays = 30
	}
	dueDate := accDueDateFromDays(billDate, termDays)

	taxRate := math.Max(0, math.Min(30, in.TaxRate))
	taxCode := strings.ToUpper(strings.TrimSpace(in.TaxCode))
	if taxCode == "" {
		if taxRate > 0 {
			taxCode = fmt.Sprintf("PPN_%.0f", taxRate)
		} else {
			taxCode = "NON_TAX"
		}
	}
	whtCode := strings.ToUpper(strings.TrimSpace(in.WHTCode))
	if whtCode == "" {
		whtCode = "NONE"
	}
	if whtCode != "NONE" && whtCode != "PPH21" && whtCode != "PPH23" && whtCode != "PPH4_2" {
		return nil, fmt.Errorf("%w: wht_code harus NONE, PPH21, PPH23, atau PPH4_2", domain.ErrInvalidInput)
	}
	whtRate := math.Max(0, math.Min(25, in.WHTRate))
	if whtCode == "NONE" {
		whtRate = 0
	}

	var preCalcSubForeign float64
	for _, l := range in.Lines {
		qty := l.Qty
		if qty <= 0 {
			qty = 1
		}
		preCalcSubForeign = accRound2(preCalcSubForeign + accRound2(qty*l.UnitPrice))
	}

	matchInfo := &domain.FinThreeWayMatchPreview{MatchStatus: "NON_PO"}
	if (in.POID != nil && *in.POID > 0) || (in.GRNID != nil && *in.GRNID > 0) {
		rateEst := in.ExchangeRate
		if rateEst <= 0 {
			rateEst = 1
		}
		m, mErr := r.PreviewAPBillThreeWayMatch(ctx, tenantID, entID, in.POID, in.GRNID, accRound2((preCalcSubForeign+accRound2(preCalcSubForeign*taxRate/100.0))*rateEst))
		if mErr != nil {
			return nil, mErr
		}
		matchInfo = m
	}

	var billID int64
	err = database.WithTx(ctx, r.pool, pgx.TxOptions{}, func(tx pgx.Tx) error {
		brID := finResolveBranchFromOutletTx(ctx, tx, in.BranchID, in.OutletID)
		cc, rate, err := finResolveRateTx(ctx, tx, entID, in.CurrencyCode, billDate, in.ExchangeRate)
		if err != nil {
			return err
		}

		var subForeign, subBase float64
		for idx, l := range in.Lines {
			qty := l.Qty
			if qty <= 0 {
				qty = 1
			}
			fAmt := accRound2(qty * l.UnitPrice)
			if l.AccountID <= 0 || fAmt <= 0 {
				return fmt.Errorf("%w: baris #%d wajib memiliki akun biaya/aset dan nominal > 0", domain.ErrInvalidInput, idx+1)
			}
			subForeign = accRound2(subForeign + fAmt)
			subBase = accRound2(subBase + accRound2(fAmt*rate))
		}
		taxForeign := accRound2(subForeign * taxRate / 100.0)
		whtForeign := accRound2(subForeign * whtRate / 100.0)
		totForeign := accRound2(subForeign + taxForeign - whtForeign)
		if totForeign <= 0 {
			return fmt.Errorf("%w: total bersih AP Bill harus > 0", domain.ErrInvalidInput)
		}
		taxBase := accRound2(taxForeign * rate)
		whtBase := accRound2(whtForeign * rate)
		totBase := accRound2(subBase + taxBase - whtBase)

		billNo, err := finGenerateDocNoTx(ctx, tx, "public.t_fin_ap_bill", "bill_no", entID, "BILL", billDate)
		if err != nil {
			return err
		}

		if err := tx.QueryRow(ctx, `
INSERT INTO public.t_fin_ap_bill (
bill_no, tenant_id, entity_id, branch_id, outlet_id,
bill_category, vendor_code, vendor_name, vendor_invoice_no,
po_id, po_no, grn_id, grn_no, match_status,
po_total_amount, grn_total_amount, match_variance_amount, grn_already_accrued,
bill_date, due_date, payment_term_days, currency_code, exchange_rate,
subtotal_foreign, tax_foreign, wht_code, wht_rate, wht_foreign, total_foreign,
subtotal_base, tax_base, wht_base, total_base,
tax_code, tax_rate, event_code, description, status, created_by
)
VALUES (
$1, $2, $3, $4, $5,
$6, $7, $8, NULLIF($9, ''),
$10, NULLIF($11, ''), $12, NULLIF($13, ''), $14,
$15, $16, $17, $18,
$19::date, $20::date, $21, $22, $23,
$24, $25, $26, $27, $28, $29,
$30, $31, $32, $33,
$34, $35, NULLIF($36, ''), $37, 'DRAFT', $38
)
RETURNING bill_id
`, billNo, tID, entID, brID, in.OutletID,
			cat, strings.TrimSpace(in.VendorCode), strings.TrimSpace(in.VendorName), strings.TrimSpace(in.VendorInvoiceNo),
			matchInfo.POID, matchInfo.PONo, matchInfo.GRNID, matchInfo.GRNNo, matchInfo.MatchStatus,
			matchInfo.POAmountTotal, matchInfo.GRNAmountTotal, matchInfo.VarianceAmount, matchInfo.GRNAlreadyAccrued,
			billDate, dueDate, termDays, cc, rate,
			subForeign, taxForeign, whtCode, whtRate, whtForeign, totForeign,
			subBase, taxBase, whtBase, totBase,
			taxCode, taxRate, strings.TrimSpace(in.EventCode), strings.TrimSpace(in.Description), actor,
		).Scan(&billID); err != nil {
			return fmt.Errorf("insert ap bill: %w", err)
		}

		for idx, l := range in.Lines {
			qty := l.Qty
			if qty <= 0 {
				qty = 1
			}
			fAmt := accRound2(qty * l.UnitPrice)
			bAmt := accRound2(fAmt * rate)
			ev := strings.TrimSpace(l.EventCode)
			if ev == "" {
				ev = strings.TrimSpace(in.EventCode)
			}
			if _, err := tx.Exec(ctx, `
INSERT INTO public.t_fin_ap_bill_line (
bill_id, line_no, account_id, item_desc, qty, unit_price, foreign_amount, base_amount, event_code, cost_center
)
VALUES ($1, $2, $3, $4, $5, $6, $7, $8, NULLIF($9, ''), NULLIF($10, ''))
`, billID, idx+1, l.AccountID, strings.TrimSpace(l.ItemDesc), qty, accRound2(l.UnitPrice), fAmt, bAmt, ev, strings.TrimSpace(l.CostCenter)); err != nil {
				return fmt.Errorf("insert ap bill line: %w", err)
			}
		}

		if in.PostImmediate {
			if err := postAPBillTx(ctx, tx, billID, actor); err != nil {
				return err
			}
		}
		return nil
	})
	if err != nil {
		return nil, err
	}
	return r.GetAPBillByID(ctx, tenantID, billID)
}

func (r *AccountingRepository) PostAPBill(ctx context.Context, tenantID *int64, billID int64, actor string) (*domain.FinAPBill, error) {
	if err := database.WithTx(ctx, r.pool, pgx.TxOptions{}, func(tx pgx.Tx) error {
		return postAPBillTx(ctx, tx, billID, actor)
	}); err != nil {
		return nil, err
	}
	return r.GetAPBillByID(ctx, tenantID, billID)
}

func postAPBillTx(ctx context.Context, tx pgx.Tx, billID int64, actor string) error {
	var tID, entID int64
	var brID, outID, grnID *int64
	var billNo, cat, vCode, vName, billDate, dueDate, cc, taxCode, whtCode, eventCode, desc, status string
	var rate, subBase, taxBase, whtBase, totForeign, totBase, taxRate float64
	var grnAccrued bool

	if err := tx.QueryRow(ctx, `
SELECT tenant_id, entity_id, branch_id, outlet_id, grn_id, grn_already_accrued,
       bill_no, bill_category, vendor_code, vendor_name,
       TO_CHAR(bill_date, 'YYYY-MM-DD'), TO_CHAR(due_date, 'YYYY-MM-DD'),
       currency_code, exchange_rate::float8,
       subtotal_base::float8, tax_base::float8, wht_base::float8, total_foreign::float8, total_base::float8,
       tax_code, tax_rate::float8, wht_code, COALESCE(event_code, ''), description, status
FROM public.t_fin_ap_bill
WHERE bill_id = $1 FOR UPDATE
`, billID).Scan(
		&tID, &entID, &brID, &outID, &grnID, &grnAccrued,
		&billNo, &cat, &vCode, &vName,
		&billDate, &dueDate,
		&cc, &rate,
		&subBase, &taxBase, &whtBase, &totForeign, &totBase,
		&taxCode, &taxRate, &whtCode, &eventCode, &desc, &status,
	); err != nil {
		if errors.Is(err, pgx.ErrNoRows) {
			return domain.ErrNotFound
		}
		return err
	}
	if status != "DRAFT" {
		return fmt.Errorf("%w: hanya AP Bill DRAFT yang dapat diposting (status: %s)", domain.ErrInvalidInput, status)
	}

	apMapKey := "AP_VENDOR_OPEX"
	openCat := "AP_VENDOR_OPEX"
	if cat == "SUPPLIER_PO" {
		apMapKey = "AP_SUPPLIER_OUTRIGHT"
		openCat = "AP_SUPPLIER"
	} else if cat == "CONSIGNMENT" {
		apMapKey = "AP_SUPPLIER_CONSIGNMENT"
		openCat = "AP_CONSIGNMENT"
	}
	apAccID, err := accResolveAccountWithFallbackTx(ctx, tx, entID, nil, apMapKey, "AP_SUPPLIER_OUTRIGHT", "")
	if err != nil {
		return err
	}

	var jID *int64
	if grnAccrued {
		// GRN sudah diposting ke GL (Dr Persediaan / Cr AP 2101.01) -> hanya posting PPN Masukan / PPh jika ada agar tidak double Persediaan
		var adjLines []domain.AccJournalLineInput
		if taxBase > 0.005 {
			vatInAcc, err := accResolveMappedAccountTx(ctx, tx, entID, nil, "VAT_INPUT", "")
			if err != nil {
				return err
			}
			adjLines = append(adjLines,
				domain.AccJournalLineInput{
					AccountID: vatInAcc, Debit: accRound2(taxBase), BranchID: brID, OutletID: outID,
					PartnerType: "SUPPLIER", PartnerID: vCode, TaxCode: taxCode, TaxRate: taxRate, TaxBaseAmount: accRound2(subBase),
					Memo: fmt.Sprintf("PPN Masukan AP Bill %s", billNo),
				},
				domain.AccJournalLineInput{
					AccountID: apAccID, Credit: accRound2(taxBase), BranchID: brID, OutletID: outID,
					PartnerType: "SUPPLIER", PartnerID: vCode,
					Memo: fmt.Sprintf("Penyesuaian PPN AP Bill %s", billNo),
				},
			)
		}
		if whtBase > 0.005 {
			wKey := finWHTMappingKey(whtCode)
			whtAcc, err := accResolveAccountWithFallbackTx(ctx, tx, entID, nil, wKey, "WHT_PPH23_PAYABLE", "")
			if err != nil {
				return err
			}
			adjLines = append(adjLines,
				domain.AccJournalLineInput{
					AccountID: apAccID, Debit: accRound2(whtBase), BranchID: brID, OutletID: outID,
					PartnerType: "SUPPLIER", PartnerID: vCode,
					Memo: fmt.Sprintf("Potongan %s atas AP Bill %s", whtCode, billNo),
				},
				domain.AccJournalLineInput{
					AccountID: whtAcc, Credit: accRound2(whtBase), BranchID: brID, OutletID: outID,
					PartnerType: "SUPPLIER", PartnerID: vCode,
					Memo: fmt.Sprintf("Utang %s AP Bill %s", whtCode, billNo),
				},
			)
		}
		if len(adjLines) >= 2 {
			id, err := accCreateJournalTx(ctx, tx, accInternalJournalParams{
				TenantID:       tID,
				EntityID:       entID,
				BranchID:       brID,
				OutletID:       outID,
				JournalDate:    billDate,
				JournalType:    "FIN_AP_BILL",
				SourceModule:   "FIN_AP_BILL",
				SourceDocID:    strconv.FormatInt(billID, 10),
				SourceDocNo:    billNo,
				Description:    fmt.Sprintf("[AP 3-Way Adj %s] %s — %s", billNo, vName, desc),
				IdempotencyKey: "FIN_AP_BILL:" + billNo,
				Actor:          actor,
				PostImmediate:  true,
				Lines:          adjLines,
			})
			if err != nil {
				return err
			}
			jID = &id
		}
	} else {
		jLines := make([]domain.AccJournalLineInput, 0, 8)
		lRows, err := tx.Query(ctx, `
SELECT account_id, base_amount::float8, item_desc, COALESCE(event_code, ''), COALESCE(cost_center, '')
FROM public.t_fin_ap_bill_line WHERE bill_id = $1 ORDER BY line_no ASC
`, billID)
		if err != nil {
			return err
		}
		for lRows.Next() {
			var accID int64
			var bAmt float64
			var itemDesc, lEv, lCC string
			if err := lRows.Scan(&accID, &bAmt, &itemDesc, &lEv, &lCC); err != nil {
				lRows.Close()
				return err
			}
			if lEv == "" {
				lEv = eventCode
			}
			jLines = append(jLines, domain.AccJournalLineInput{
				AccountID: accID, Debit: accRound2(bAmt), BranchID: brID, OutletID: outID,
				EventCode: lEv, CostCenter: lCC, PartnerType: "SUPPLIER", PartnerID: vCode,
				Memo: itemDesc,
			})
		}
		lRows.Close()

		if taxBase > 0.005 {
			vatInAcc, err := accResolveMappedAccountTx(ctx, tx, entID, nil, "VAT_INPUT", "")
			if err != nil {
				return err
			}
			jLines = append(jLines, domain.AccJournalLineInput{
				AccountID: vatInAcc, Debit: accRound2(taxBase), BranchID: brID, OutletID: outID,
				EventCode: eventCode, PartnerType: "SUPPLIER", PartnerID: vCode,
				TaxCode: taxCode, TaxRate: taxRate, TaxBaseAmount: accRound2(subBase),
				Memo: fmt.Sprintf("PPN Masukan %s (%s)", billNo, taxCode),
			})
		}

		jLines = append(jLines, domain.AccJournalLineInput{
			AccountID: apAccID, Credit: accRound2(totBase), BranchID: brID, OutletID: outID,
			EventCode: eventCode, PartnerType: "SUPPLIER", PartnerID: vCode,
			Memo: fmt.Sprintf("Utang AP Bill %s — %s", billNo, vName),
		})

		if whtBase > 0.005 {
			wKey := finWHTMappingKey(whtCode)
			whtAcc, err := accResolveAccountWithFallbackTx(ctx, tx, entID, nil, wKey, "WHT_PPH23_PAYABLE", "")
			if err != nil {
				return err
			}
			jLines = append(jLines, domain.AccJournalLineInput{
				AccountID: whtAcc, Credit: accRound2(whtBase), BranchID: brID, OutletID: outID,
				EventCode: eventCode, PartnerType: "SUPPLIER", PartnerID: vCode,
				Memo: fmt.Sprintf("Utang Potongan %s (%s)", whtCode, billNo),
			})
		}

		id, err := accCreateJournalTx(ctx, tx, accInternalJournalParams{
			TenantID:       tID,
			EntityID:       entID,
			BranchID:       brID,
			OutletID:       outID,
			JournalDate:    billDate,
			JournalType:    "FIN_AP_BILL",
			SourceModule:   "FIN_AP_BILL",
			SourceDocID:    strconv.FormatInt(billID, 10),
			SourceDocNo:    billNo,
			Description:    fmt.Sprintf("[AP %s] %s — %s", billNo, vName, desc),
			IdempotencyKey: "FIN_AP_BILL:" + billNo,
			Actor:          actor,
			PostImmediate:  true,
			Lines:          jLines,
		})
		if err != nil {
			return err
		}
		jID = &id

		if rate <= 0 {
			rate = 1
		}
		_, _ = tx.Exec(ctx, `UPDATE public.t_acc_journal_entry SET currency_code = $2, exchange_rate = $3 WHERE journal_id = $1`, id, cc, rate)
		_, _ = tx.Exec(ctx, `UPDATE public.t_acc_journal_line SET currency_code = $2, exchange_rate = $3, foreign_debit = ROUND(debit / $3, 2), foreign_credit = ROUND(credit / $3, 2) WHERE journal_id = $1`, id, cc, rate)

		if err := accInsertOpenItemIfMissingTx(ctx, tx, tID, entID, openCat, apAccID,
			"SUPPLIER", vCode, vName, "FIN_AP_BILL", billNo, id, billDate, dueDate, accRound2(totBase)); err != nil {
			return err
		}
		_, _ = tx.Exec(ctx, `
UPDATE public.t_acc_open_item
SET branch_id = $2, outlet_id = $3, currency_code = $4, exchange_rate = $5, foreign_original_amount = $6
WHERE entity_id = $1 AND source_module = 'FIN_AP_BILL' AND source_doc_no = $7
`, entID, brID, outID, cc, rate, accRound2(totForeign), billNo)

		if grnID != nil && *grnID > 0 {
			_, _ = tx.Exec(ctx, `
UPDATE public.t_scm_goods_receipt
SET gl_journal_id = COALESCE(gl_journal_id, $2),
    gl_posting_status = CASE WHEN COALESCE(gl_posting_status, 'PENDING') = 'PENDING' THEN 'POSTED' ELSE gl_posting_status END,
    gl_posted_at = COALESCE(gl_posted_at, NOW())
WHERE grn_id = $1
`, *grnID, id)
		}
	}

	_, err = tx.Exec(ctx, `
UPDATE public.t_fin_ap_bill
SET status = 'POSTED', journal_id = COALESCE($2, journal_id), posted_by = $3, posted_at = NOW(), updated_at = NOW()
WHERE bill_id = $1
`, billID, jID, actor)
	return err
}

func (r *AccountingRepository) VoidAPBill(ctx context.Context, tenantID *int64, billID int64, reason, actor string) (*domain.FinAPBill, error) {
	rsn := strings.TrimSpace(reason)
	if rsn == "" {
		return nil, fmt.Errorf("%w: alasan pembatalan wajib diisi", domain.ErrInvalidInput)
	}
	cur, err := r.GetAPBillByID(ctx, tenantID, billID)
	if err != nil {
		return nil, err
	}
	if cur.Status == "VOIDED" {
		return nil, fmt.Errorf("%w: AP Bill sudah berstatus VOIDED", domain.ErrInvalidInput)
	}
	if cur.PaidBaseAmount > 0.005 {
		return nil, fmt.Errorf("%w: AP Bill sudah memiliki pembayaran sebesar %.2f; batalkan alokasi pembayaran terlebih dahulu", domain.ErrInvalidInput, cur.PaidBaseAmount)
	}

	var revID *int64
	if cur.Status == "POSTED" && cur.JournalID != nil && *cur.JournalID > 0 {
		rev, err := r.ReverseJournal(ctx, tenantID, *cur.JournalID, domain.AccJournalReverseInput{
			Reason: fmt.Sprintf("Void AP Bill %s: %s", cur.BillNo, rsn),
		}, actor)
		if err != nil {
			return nil, err
		}
		if rev != nil && rev.ReversedByJournalID != nil {
			revID = rev.ReversedByJournalID
		}
	}

	err = database.WithTx(ctx, r.pool, pgx.TxOptions{}, func(tx pgx.Tx) error {
		_, _ = tx.Exec(ctx, `UPDATE public.t_acc_open_item SET status = 'VOID' WHERE entity_id = $1 AND source_module = 'FIN_AP_BILL' AND source_doc_no = $2`, cur.EntityID, cur.BillNo)
		_, err := tx.Exec(ctx, `
UPDATE public.t_fin_ap_bill
SET status = 'VOIDED', reversal_journal_id = COALESCE($2, reversal_journal_id),
    void_reason = $3, voided_by = $4, voided_at = NOW(), updated_at = NOW()
WHERE bill_id = $1
`, billID, revID, rsn, actor)
		return err
	})
	if err != nil {
		return nil, err
	}
	return r.GetAPBillByID(ctx, tenantID, billID)
}
