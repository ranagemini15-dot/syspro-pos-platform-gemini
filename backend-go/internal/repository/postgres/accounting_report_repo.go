package postgres

import (
	"context"
	"fmt"
	"math"
	"strings"

	"syspro-pos/backend/internal/domain"
)

func (r *AccountingRepository) GetTrialBalance(ctx context.Context, tenantID *int64, entityID int64, startDate, endDate string, outletID *int64) ([]domain.AccTrialBalanceRow, error) {
	_, entID, err := r.ResolveEntityContext(ctx, tenantID, entityID)
	if err != nil {
		return nil, err
	}
	rows, err := r.pool.Query(ctx, `
WITH period_open AS (
SELECT b.account_id, (b.opening_debit - b.opening_credit)::float8 AS open_net
FROM public.t_acc_period_balance b
INNER JOIN public.t_acc_period p ON p.period_id = b.period_id
WHERE $4::bigint IS NULL
  AND b.entity_id = $1
  AND b.outlet_id = 0
  AND p.start_date = $2::date
  AND (b.opening_debit <> 0 OR b.opening_credit <> 0)
),
has_po AS (
SELECT EXISTS(SELECT 1 FROM period_open) AS ok
),
journal_open AS (
SELECT l.account_id, COALESCE(SUM(l.debit - l.credit), 0)::float8 AS open_net
FROM public.t_acc_journal_line l
INNER JOIN public.t_acc_journal_entry j ON j.journal_id = l.journal_id
WHERE j.entity_id = $1 AND j.status IN ('POSTED', 'REVERSED')
  AND j.journal_date < $2::date
  AND ($4::bigint IS NULL OR l.outlet_id = $4::bigint)
GROUP BY l.account_id
),
opening AS (
SELECT
c.account_id,
CASE WHEN (SELECT ok FROM has_po)
     THEN COALESCE(po.open_net, 0)::float8
     ELSE COALESCE(jo.open_net, 0)::float8
END AS open_net
FROM public.t_acc_coa c
LEFT JOIN period_open po ON po.account_id = c.account_id
LEFT JOIN journal_open jo ON jo.account_id = c.account_id
WHERE c.entity_id = $1 AND c.is_header = FALSE
),
period_mv AS (
SELECT l.account_id, COALESCE(SUM(l.debit), 0)::float8 AS p_debit, COALESCE(SUM(l.credit), 0)::float8 AS p_credit
FROM public.t_acc_journal_line l
INNER JOIN public.t_acc_journal_entry j ON j.journal_id = l.journal_id
WHERE j.entity_id = $1 AND j.status IN ('POSTED', 'REVERSED')
  AND j.journal_date BETWEEN $2::date AND $3::date
  AND ($4::bigint IS NULL OR l.outlet_id = $4::bigint)
GROUP BY l.account_id
)
SELECT
c.account_id, c.account_code, c.account_name, c.account_type, c.normal_balance,
COALESCE(o.open_net, 0)::float8, COALESCE(pm.p_debit, 0)::float8, COALESCE(pm.p_credit, 0)::float8
FROM public.t_acc_coa c
LEFT JOIN opening o ON o.account_id = c.account_id
LEFT JOIN period_mv pm ON pm.account_id = c.account_id
WHERE c.entity_id = $1 AND c.is_header = FALSE
  AND (COALESCE(o.open_net, 0) <> 0 OR COALESCE(pm.p_debit, 0) <> 0 OR COALESCE(pm.p_credit, 0) <> 0)
ORDER BY c.account_code ASC
`, entID, startDate, endDate, outletID)
	if err != nil {
		return nil, fmt.Errorf("trial balance: %w", err)
	}
	defer rows.Close()

	out := make([]domain.AccTrialBalanceRow, 0)
	for rows.Next() {
		var row domain.AccTrialBalanceRow
		if err := rows.Scan(
			&row.AccountID, &row.AccountCode, &row.AccountName, &row.AccountType, &row.NormalBalance,
			&row.OpeningBalance, &row.PeriodDebit, &row.PeriodCredit,
		); err != nil {
			return nil, err
		}
		netEnd := accRound2(row.OpeningBalance + row.PeriodDebit - row.PeriodCredit)
		if netEnd >= 0 {
			row.EndingDebit = netEnd
		} else {
			row.EndingCredit = accRound2(-netEnd)
		}
		out = append(out, row)
	}
	return out, rows.Err()
}

func (r *AccountingRepository) GetGeneralLedger(ctx context.Context, tenantID *int64, entityID, accountID int64, startDate, endDate string) (float64, []domain.AccGeneralLedgerRow, error) {
	_, entID, err := r.ResolveEntityContext(ctx, tenantID, entityID)
	if err != nil {
		return 0, nil, err
	}
	var normalBal string
	if err := r.pool.QueryRow(ctx, `SELECT normal_balance FROM public.t_acc_coa WHERE account_id = $1 AND entity_id = $2`, accountID, entID).Scan(&normalBal); err != nil {
		return 0, nil, domain.ErrNotFound
	}
	var openingNet float64
	var hasPeriodOpening bool
	_ = r.pool.QueryRow(ctx, `
SELECT EXISTS(
SELECT 1
FROM public.t_acc_period_balance b
INNER JOIN public.t_acc_period p ON p.period_id = b.period_id
WHERE b.entity_id = $1 AND b.outlet_id = 0 AND p.start_date = $2::date
  AND (b.opening_debit <> 0 OR b.opening_credit <> 0)
)
`, entID, startDate).Scan(&hasPeriodOpening)

	if hasPeriodOpening {
		_ = r.pool.QueryRow(ctx, `
SELECT COALESCE(b.opening_debit - b.opening_credit, 0)::float8
FROM public.t_acc_period_balance b
INNER JOIN public.t_acc_period p ON p.period_id = b.period_id
WHERE b.entity_id = $1 AND b.account_id = $2 AND b.outlet_id = 0 AND p.start_date = $3::date
LIMIT 1
`, entID, accountID, startDate).Scan(&openingNet)
	} else {
		_ = r.pool.QueryRow(ctx, `
SELECT COALESCE(SUM(l.debit - l.credit), 0)::float8
FROM public.t_acc_journal_line l
INNER JOIN public.t_acc_journal_entry j ON j.journal_id = l.journal_id
WHERE j.entity_id = $1 AND l.account_id = $2
  AND j.status IN ('POSTED', 'REVERSED') AND j.journal_date < $3::date
`, entID, accountID, startDate).Scan(&openingNet)
	}

	if normalBal == "CREDIT" {
		openingNet = accRound2(-openingNet)
	}

	rows, err := r.pool.Query(ctx, `
SELECT
j.journal_id, j.journal_no, TO_CHAR(j.journal_date, 'YYYY-MM-DD'),
j.journal_type, j.source_module, COALESCE(j.source_doc_no, ''),
j.description, COALESCE(l.memo, ''), COALESCE(l.event_code, ''),
COALESCE(l.partner_id, ''), l.debit::float8, l.credit::float8
FROM public.t_acc_journal_line l
INNER JOIN public.t_acc_journal_entry j ON j.journal_id = l.journal_id
WHERE j.entity_id = $1 AND l.account_id = $2
  AND j.status IN ('POSTED', 'REVERSED')
  AND j.journal_date BETWEEN $3::date AND $4::date
ORDER BY j.journal_date ASC, j.journal_id ASC, l.line_no ASC
`, entID, accountID, startDate, endDate)
	if err != nil {
		return openingNet, nil, fmt.Errorf("general ledger: %w", err)
	}
	defer rows.Close()

	running := openingNet
	out := make([]domain.AccGeneralLedgerRow, 0)
	for rows.Next() {
		var row domain.AccGeneralLedgerRow
		if err := rows.Scan(
			&row.JournalID, &row.JournalNo, &row.JournalDate,
			&row.JournalType, &row.SourceModule, &row.SourceDocNo,
			&row.Description, &row.Memo, &row.EventCode,
			&row.PartnerID, &row.Debit, &row.Credit,
		); err != nil {
			return openingNet, nil, err
		}
		if normalBal == "CREDIT" {
			running = accRound2(running + row.Credit - row.Debit)
		} else {
			running = accRound2(running + row.Debit - row.Credit)
		}
		row.RunningBalance = running
		out = append(out, row)
	}
	return openingNet, out, rows.Err()
}

func (r *AccountingRepository) GetProfitLoss(ctx context.Context, tenantID *int64, entityID int64, startDate, endDate string, outletID *int64, eventCode string) (*domain.AccProfitLossReport, error) {
	_, entID, err := r.ResolveEntityContext(ctx, tenantID, entityID)
	if err != nil {
		return nil, err
	}
	rows, err := r.pool.Query(ctx, `
SELECT
c.account_id, c.account_code, c.account_name, c.account_type, c.report_group,
COALESCE(SUM(l.debit), 0)::float8 AS sum_d, COALESCE(SUM(l.credit), 0)::float8 AS sum_c
FROM public.t_acc_journal_line l
INNER JOIN public.t_acc_journal_entry j ON j.journal_id = l.journal_id
INNER JOIN public.t_acc_coa c ON c.account_id = l.account_id
WHERE j.entity_id = $1 AND j.status IN ('POSTED', 'REVERSED')
  AND j.journal_type <> 'CLOSING'
  AND COALESCE(j.source_module, '') <> 'PERIOD_REOPEN'
  AND j.journal_date BETWEEN $2::date AND $3::date
  AND c.account_type IN ('REVENUE', 'COGS', 'EXPENSE', 'OTHER_INCOME', 'OTHER_EXPENSE')
  AND ($4::bigint IS NULL OR l.outlet_id = $4::bigint)
  AND ($5 = '' OR LOWER(COALESCE(l.event_code, '')) = LOWER($5))
GROUP BY c.account_id, c.account_code, c.account_name, c.account_type, c.report_group
ORDER BY c.account_code ASC
`, entID, startDate, endDate, outletID, strings.TrimSpace(eventCode))
	if err != nil {
		return nil, fmt.Errorf("profit loss: %w", err)
	}
	defer rows.Close()

	rep := &domain.AccProfitLossReport{
		EntityID: entID, StartDate: startDate, EndDate: endDate,
		Revenues: []domain.AccReportLineItem{}, COGS: []domain.AccReportLineItem{},
		Expenses: []domain.AccReportLineItem{}, Others: []domain.AccReportLineItem{},
	}
	for rows.Next() {
		var it domain.AccReportLineItem
		var sumD, sumC float64
		if err := rows.Scan(&it.AccountID, &it.AccountCode, &it.AccountName, &it.AccountType, &it.ReportGroup, &sumD, &sumC); err != nil {
			return nil, err
		}
		switch it.AccountType {
		case "REVENUE":
			it.Amount = accRound2(sumC - sumD)
			rep.Revenues = append(rep.Revenues, it)
			rep.TotalRevenue = accRound2(rep.TotalRevenue + it.Amount)
		case "COGS":
			it.Amount = accRound2(sumD - sumC)
			rep.COGS = append(rep.COGS, it)
			rep.TotalCOGS = accRound2(rep.TotalCOGS + it.Amount)
		case "EXPENSE":
			it.Amount = accRound2(sumD - sumC)
			rep.Expenses = append(rep.Expenses, it)
			rep.TotalExpense = accRound2(rep.TotalExpense + it.Amount)
		default:
			it.Amount = accRound2(sumC - sumD)
			rep.Others = append(rep.Others, it)
			rep.TotalOtherNet = accRound2(rep.TotalOtherNet + it.Amount)
		}
	}
	rep.GrossProfit = accRound2(rep.TotalRevenue - rep.TotalCOGS)
	rep.NetProfit = accRound2(rep.GrossProfit - rep.TotalExpense + rep.TotalOtherNet)
	return rep, rows.Err()
}

func (r *AccountingRepository) GetBalanceSheet(ctx context.Context, tenantID *int64, entityID int64, asOfDate string) (*domain.AccBalanceSheetReport, error) {
	_, entID, err := r.ResolveEntityContext(ctx, tenantID, entityID)
	if err != nil {
		return nil, err
	}
	rows, err := r.pool.Query(ctx, `
SELECT
c.account_id, c.account_code, c.account_name, c.account_type, c.report_group,
COALESCE(SUM(l.debit), 0)::float8 AS sum_d, COALESCE(SUM(l.credit), 0)::float8 AS sum_c
FROM public.t_acc_journal_line l
INNER JOIN public.t_acc_journal_entry j ON j.journal_id = l.journal_id
INNER JOIN public.t_acc_coa c ON c.account_id = l.account_id
WHERE j.entity_id = $1 AND j.status IN ('POSTED', 'REVERSED') AND j.journal_date <= $2::date
GROUP BY c.account_id, c.account_code, c.account_name, c.account_type, c.report_group
ORDER BY c.account_code ASC
`, entID, asOfDate)
	if err != nil {
		return nil, fmt.Errorf("balance sheet: %w", err)
	}
	defer rows.Close()

	rep := &domain.AccBalanceSheetReport{
		EntityID: entID, AsOfDate: asOfDate,
		Assets: []domain.AccReportLineItem{}, Liabilities: []domain.AccReportLineItem{}, Equities: []domain.AccReportLineItem{},
	}
	for rows.Next() {
		var it domain.AccReportLineItem
		var sumD, sumC float64
		if err := rows.Scan(&it.AccountID, &it.AccountCode, &it.AccountName, &it.AccountType, &it.ReportGroup, &sumD, &sumC); err != nil {
			return nil, err
		}
		switch it.AccountType {
		case "ASSET":
			it.Amount = accRound2(sumD - sumC)
			if it.Amount != 0 {
				rep.Assets = append(rep.Assets, it)
				rep.TotalAssets = accRound2(rep.TotalAssets + it.Amount)
			}
		case "LIABILITY":
			it.Amount = accRound2(sumC - sumD)
			if it.Amount != 0 {
				rep.Liabilities = append(rep.Liabilities, it)
				rep.TotalLiabilities = accRound2(rep.TotalLiabilities + it.Amount)
			}
		case "EQUITY":
			it.Amount = accRound2(sumC - sumD)
			if it.Amount != 0 {
				rep.Equities = append(rep.Equities, it)
				rep.TotalEquity = accRound2(rep.TotalEquity + it.Amount)
			}
		default:
			rep.CurrentPeriodProfit = accRound2(rep.CurrentPeriodProfit + (sumC - sumD))
		}
	}
	rep.TotalLiabAndEquity = accRound2(rep.TotalLiabilities + rep.TotalEquity + rep.CurrentPeriodProfit)
	rep.IsBalanced = math.Abs(rep.TotalAssets-rep.TotalLiabAndEquity) <= 0.05
	return rep, rows.Err()
}

func (r *AccountingRepository) GetCashFlowSummary(ctx context.Context, tenantID *int64, entityID int64, startDate, endDate string) ([]domain.AccCashFlowRow, error) {
	_, entID, err := r.ResolveEntityContext(ctx, tenantID, entityID)
	if err != nil {
		return nil, err
	}
	rows, err := r.pool.Query(ctx, `
SELECT
COALESCE(NULLIF(l.cashflow_category, ''), c.cashflow_category, 'OPERATING') AS cf_cat,
c.account_code, c.account_name,
COALESCE(SUM(l.debit), 0)::float8 AS cash_in, COALESCE(SUM(l.credit), 0)::float8 AS cash_out
FROM public.t_acc_journal_line l
INNER JOIN public.t_acc_journal_entry j ON j.journal_id = l.journal_id
INNER JOIN public.t_acc_coa c ON c.account_id = l.account_id
WHERE j.entity_id = $1 AND j.status IN ('POSTED', 'REVERSED')
  AND j.journal_date BETWEEN $2::date AND $3::date AND c.is_cash_bank = TRUE
GROUP BY 1, c.account_code, c.account_name
ORDER BY 1 ASC, c.account_code ASC
`, entID, startDate, endDate)
	if err != nil {
		return nil, err
	}
	defer rows.Close()

	out := make([]domain.AccCashFlowRow, 0)
	for rows.Next() {
		var row domain.AccCashFlowRow
		if err := rows.Scan(&row.Category, &row.AccountCode, &row.AccountName, &row.CashIn, &row.CashOut); err != nil {
			return nil, err
		}
		row.NetCash = accRound2(row.CashIn - row.CashOut)
		out = append(out, row)
	}
	return out, rows.Err()
}

func (r *AccountingRepository) GetTaxSummary(ctx context.Context, tenantID *int64, entityID int64, startDate, endDate string) ([]domain.AccTaxSummaryRow, error) {
	_, entID, err := r.ResolveEntityContext(ctx, tenantID, entityID)
	if err != nil {
		return nil, err
	}
	rows, err := r.pool.Query(ctx, `
SELECT
COALESCE(NULLIF(l.tax_code, ''), 'PPN') AS tax_code,
COALESCE(l.tax_rate, 0)::float8, COUNT(DISTINCT l.journal_id)::bigint,
COALESCE(SUM(l.tax_base_amount), 0)::float8, COALESCE(SUM(l.credit - l.debit), 0)::float8
FROM public.t_acc_journal_line l
INNER JOIN public.t_acc_journal_entry j ON j.journal_id = l.journal_id
WHERE j.entity_id = $1 AND j.status IN ('POSTED', 'REVERSED')
  AND j.journal_date BETWEEN $2::date AND $3::date
  AND (l.tax_code IS NOT NULL OR l.tax_base_amount <> 0)
GROUP BY 1, 2
ORDER BY 1 ASC, 2 ASC
`, entID, startDate, endDate)
	if err != nil {
		return nil, err
	}
	defer rows.Close()

	out := make([]domain.AccTaxSummaryRow, 0)
	for rows.Next() {
		var row domain.AccTaxSummaryRow
		if err := rows.Scan(&row.TaxCode, &row.TaxRate, &row.TxCount, &row.TaxBaseAmount, &row.TaxAmount); err != nil {
			return nil, err
		}
		out = append(out, row)
	}
	return out, rows.Err()
}

func (r *AccountingRepository) ListOpenItems(ctx context.Context, tenantID *int64, entityID int64, category, status string) ([]domain.AccOpenItem, error) {
	_, entID, err := r.ResolveEntityContext(ctx, tenantID, entityID)
	if err != nil {
		return nil, err
	}
	rows, err := r.pool.Query(ctx, `
SELECT
oi.open_item_id, oi.entity_id, oi.outlet_id, oi.item_category,
oi.account_id, c.account_code, c.account_name,
oi.partner_type, oi.partner_id, oi.partner_name,
oi.source_module, oi.source_doc_no, oi.journal_id,
TO_CHAR(oi.doc_date, 'YYYY-MM-DD'), TO_CHAR(oi.due_date, 'YYYY-MM-DD'),
oi.original_amount::float8, oi.settled_amount::float8, oi.remaining_amount::float8,
oi.status, GREATEST((CURRENT_DATE - oi.due_date)::int, 0), oi.last_settled_at
FROM public.t_acc_open_item oi
INNER JOIN public.t_acc_coa c ON c.account_id = oi.account_id
WHERE oi.entity_id = $1
  AND ($2::bigint IS NULL OR oi.tenant_id = $2::bigint)
  AND ($3 = '' OR UPPER(oi.item_category) = UPPER($3))
  AND ($4 = '' OR UPPER(oi.status) = UPPER($4))
ORDER BY oi.due_date ASC, oi.open_item_id DESC
LIMIT 500
`, entID, tenantID, strings.TrimSpace(category), strings.TrimSpace(status))
	if err != nil {
		return nil, err
	}
	defer rows.Close()

	out := make([]domain.AccOpenItem, 0)
	for rows.Next() {
		var it domain.AccOpenItem
		if err := rows.Scan(
			&it.OpenItemID, &it.EntityID, &it.OutletID, &it.ItemCategory,
			&it.AccountID, &it.AccountCode, &it.AccountName,
			&it.PartnerType, &it.PartnerID, &it.PartnerName,
			&it.SourceModule, &it.SourceDocNo, &it.JournalID,
			&it.DocDate, &it.DueDate,
			&it.OriginalAmount, &it.SettledAmount, &it.RemainingAmount,
			&it.Status, &it.DaysOverdue, &it.LastSettledAt,
		); err != nil {
			return nil, err
		}
		switch {
		case it.DaysOverdue <= 0:
			it.AgingBucket = "CURRENT"
		case it.DaysOverdue <= 30:
			it.AgingBucket = "1-30_DAYS"
		case it.DaysOverdue <= 60:
			it.AgingBucket = "31-60_DAYS"
		default:
			it.AgingBucket = "OVER_60_DAYS"
		}
		out = append(out, it)
	}
	return out, rows.Err()
}

func (r *AccountingRepository) GetPendingCutOffSummary(ctx context.Context, tenantID *int64, entityID int64) (*domain.AccPendingCutOffSummary, error) {
	_, entID, err := r.ResolveEntityContext(ctx, tenantID, entityID)
	if err != nil {
		return nil, err
	}
	out := &domain.AccPendingCutOffSummary{}

	_ = r.pool.QueryRow(ctx, `
SELECT COUNT(*)::bigint, COALESCE(SUM(GREATEST(total_debit, total_credit)), 0)::float8
FROM public.t_acc_journal_entry
WHERE entity_id = $1 AND status = 'DRAFT'
`, entID).Scan(&out.DraftJournalsCount, &out.DraftJournalsAmount)

	_ = r.pool.QueryRow(ctx, `
SELECT COUNT(*)::bigint, COALESCE(SUM(grand_total), 0)::float8
FROM public.t_penjualan_master
WHERE gl_posting_status = 'PENDING' AND UPPER(COALESCE(status, 'N')) = 'N'
`).Scan(&out.PendingSalesCount, &out.PendingSalesAmount)

	var hasGI *string
	_ = r.pool.QueryRow(ctx, `SELECT to_regclass('public.t_goods_issue_master')::text`).Scan(&hasGI)
	if hasGI != nil && *hasGI != "" {
		_ = r.pool.QueryRow(ctx, `
SELECT COUNT(*)::bigint, COALESCE(SUM(total_hpp), 0)::float8
FROM public.t_goods_issue_master
WHERE status = 'APPROVED' AND gl_posting_status = 'PENDING'
`).Scan(&out.PendingGoodsIssueCount, &out.PendingGoodsIssueHPP)
	}

	_ = r.pool.QueryRow(ctx, `
SELECT COUNT(*)::bigint, COALESCE(SUM(COALESCE(total_safe_drop, 0) + COALESCE(total_cash_to_deposit, 0)), 0)::float8
FROM public.t_store_eod_closings
WHERE COALESCE(gl_posting_status, 'PENDING') = 'PENDING'
`).Scan(&out.PendingEODCount, &out.PendingEODAmount)

	_ = r.pool.QueryRow(ctx, `
SELECT COUNT(*)::bigint, COALESCE(SUM(COALESCE(total_cost, 0) + COALESCE(landed_cost_add, 0)), 0)::float8
FROM public.t_scm_goods_receipt
WHERE COALESCE(gl_posting_status, 'PENDING') = 'PENDING'
  AND UPPER(COALESCE(status, 'POSTED')) IN ('POSTED', 'RECEIVED', 'COMPLETED', 'APPROVED')
  AND (entity_id IS NULL OR entity_id = $1)
`, entID).Scan(&out.PendingGRNCount, &out.PendingGRNAmount)

	_ = r.pool.QueryRow(ctx, `
SELECT COUNT(*)::bigint, COALESCE(SUM(COALESCE(NULLIF(net_payable_amount, 0), total_hpp_payable, 0)), 0)::float8
FROM public.t_scm_supplier_settlement
WHERE UPPER(COALESCE(status, '')) IN ('CLOSED', 'SUPPLIER_CONFIRMED', 'PAID')
  AND (COALESCE(gl_posting_status, 'PENDING') = 'PENDING'
    OR (UPPER(COALESCE(status, '')) = 'PAID' AND COALESCE(gl_pay_posting_status, 'PENDING') = 'PENDING'))
`).Scan(&out.PendingSettlementCount, &out.PendingSettlementAmount)

	_ = r.pool.QueryRow(ctx, `
SELECT COUNT(*)::bigint, COALESCE(SUM(COALESCE(amount, 0)), 0)::float8
FROM public.t_event_payment_confirmation
WHERE COALESCE(gl_posting_status, 'PENDING') = 'PENDING'
  AND UPPER(COALESCE(verification_status, '')) IN ('VERIFIED', 'APPROVED', 'PAID')
  AND (entity_id IS NULL OR entity_id = $1)
`, entID).Scan(&out.PendingEventDPCount, &out.PendingEventDPAmount)

	_ = r.pool.QueryRow(ctx, `
SELECT COUNT(*)::bigint, COALESCE(SUM(COALESCE(commission_amount, 0)), 0)::float8
FROM public.t_pic_commission_settlement
WHERE UPPER(COALESCE(status, '')) IN ('ACCRUED', 'APPROVED', 'PAID')
  AND (COALESCE(gl_posting_status, 'PENDING') = 'PENDING'
    OR (UPPER(COALESCE(status, '')) = 'PAID' AND COALESCE(gl_pay_posting_status, 'PENDING') = 'PENDING'))
`).Scan(&out.PendingCommissionCount, &out.PendingCommissionAmount)

	_ = r.pool.QueryRow(ctx, `
SELECT COUNT(*)::bigint, COALESCE(SUM(remaining_amount), 0)::float8
FROM public.t_acc_open_item
WHERE entity_id = $1 AND status IN ('OPEN', 'PARTIAL')
`, entID).Scan(&out.OpenItemsCount, &out.OpenItemsRemaining)

	_ = r.pool.QueryRow(ctx, `
SELECT COUNT(*)::bigint, COALESCE(SUM(l.debit - l.credit), 0)::float8
FROM public.t_acc_journal_line l
INNER JOIN public.t_acc_journal_entry j ON j.journal_id = l.journal_id
INNER JOIN public.t_acc_coa c ON c.account_id = l.account_id
WHERE j.entity_id = $1 AND j.status IN ('POSTED', 'REVERSED')
  AND c.is_reconcilable = TRUE AND l.is_reconciled = FALSE
`, entID).Scan(&out.UnreconciledLinesCount, &out.UnreconciledLinesAmount)

	return out, nil
}
