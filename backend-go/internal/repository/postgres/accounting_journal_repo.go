package postgres

import (
"context"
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

type accInternalJournalParams struct {
TenantID       int64
EntityID       int64
BranchID       *int64
OutletID       *int64
JournalDate    string
JournalType    string
SourceModule   string
SourceDocID    string
SourceDocNo    string
Description    string
IdempotencyKey string
Actor          string
PostImmediate  bool
ReversalOfID   *int64
Lines          []domain.AccJournalLineInput
}

func accCreateJournalTx(ctx context.Context, tx pgx.Tx, p accInternalJournalParams) (int64, error) {
if len(p.Lines) < 2 {
return 0, fmt.Errorf("%w: jurnal wajib memiliki minimal 2 baris (debit & kredit)", domain.ErrInvalidInput)
}
if p.IdempotencyKey != "" {
var existingID int64
if err := tx.QueryRow(ctx, `
SELECT journal_id FROM public.t_acc_journal_entry
WHERE entity_id = $1 AND idempotency_key = $2
LIMIT 1
`, p.EntityID, p.IdempotencyKey).Scan(&existingID); err == nil && existingID > 0 {
return existingID, nil
}
}

periodID, err := accResolveOpenPeriodTx(ctx, tx, p.TenantID, p.EntityID, p.JournalDate)
if err != nil {
return 0, err
}

var totalDebit, totalCredit float64
cleanLines := make([]domain.AccJournalLineInput, 0, len(p.Lines))
for i, ln := range p.Lines {
d := accRound2(ln.Debit)
c := accRound2(ln.Credit)
if d < 0 || c < 0 || (d > 0 && c > 0) || (d == 0 && c == 0) {
return 0, fmt.Errorf("%w: baris #%d wajib memiliki debit > 0 ATAU kredit > 0", domain.ErrInvalidInput, i+1)
}
var isHeader, isActive bool
if err := tx.QueryRow(ctx, `
SELECT is_header, is_active FROM public.t_acc_coa
WHERE account_id = $1 AND entity_id = $2
`, ln.AccountID, p.EntityID).Scan(&isHeader, &isActive); err != nil {
return 0, fmt.Errorf("%w: akun baris #%d tidak valid untuk entity ini", domain.ErrInvalidInput, i+1)
}
if isHeader || !isActive {
return 0, fmt.Errorf("%w: akun baris #%d berstatus header atau nonaktif", domain.ErrInvalidInput, i+1)
}
ln.Debit = d
ln.Credit = c
totalDebit = accRound2(totalDebit + d)
totalCredit = accRound2(totalCredit + c)
cleanLines = append(cleanLines, ln)
}

status := "DRAFT"
var postedBy *string
var postedAt *time.Time
if p.PostImmediate {
if math.Abs(totalDebit-totalCredit) > 0.005 {
return 0, fmt.Errorf("%w: jurnal tidak seimbang (Debit=%.2f, Kredit=%.2f)", domain.ErrInvalidInput, totalDebit, totalCredit)
}
status = "POSTED"
actorStr := truncateString(p.Actor, 50)
now := time.Now()
postedBy = &actorStr
postedAt = &now
}

jNo, err := accGenerateJournalNoTx(ctx, tx, p.EntityID, p.JournalDate)
if err != nil {
return 0, err
}

var idempPtr *string
if strings.TrimSpace(p.IdempotencyKey) != "" {
k := strings.TrimSpace(p.IdempotencyKey)
idempPtr = &k
}

var journalID int64
err = tx.QueryRow(ctx, `
INSERT INTO public.t_acc_journal_entry (
journal_no, tenant_id, entity_id, branch_id, outlet_id, period_id,
journal_date, posting_date, journal_type, source_module,
source_doc_id, source_doc_no, status, reversal_of_journal_id,
total_debit, total_credit, description, idempotency_key,
created_by, posted_by, posted_at
)
VALUES (
$1, $2, $3, $4, $5, $6,
$7::date, NOW(), $8, $9,
NULLIF($10, ''), NULLIF($11, ''), $12, $13,
$14, $15, $16, $17,
$18, $19, $20
)
RETURNING journal_id
`, jNo, p.TenantID, p.EntityID, p.BranchID, p.OutletID, periodID,
p.JournalDate, p.JournalType, p.SourceModule,
p.SourceDocID, p.SourceDocNo, status, p.ReversalOfID,
totalDebit, totalCredit, strings.TrimSpace(p.Description), idempPtr,
truncateString(p.Actor, 50), postedBy, postedAt).Scan(&journalID)
if err != nil {
return 0, fmt.Errorf("insert journal entry: %w", err)
}

for idx, ln := range cleanLines {
outletID := ln.OutletID
if outletID == nil {
outletID = p.OutletID
}
branchID := ln.BranchID
if branchID == nil {
branchID = p.BranchID
}
_, err := tx.Exec(ctx, `
INSERT INTO public.t_acc_journal_line (
journal_id, line_no, account_id, debit, credit,
branch_id, outlet_id, warehouse_id, event_code, cost_center,
partner_type, partner_id, tax_code, tax_rate, tax_base_amount,
cashflow_category, memo
)
VALUES (
$1, $2, $3, $4, $5,
$6, $7, $8, NULLIF($9, ''), NULLIF($10, ''),
NULLIF($11, ''), NULLIF($12, ''), NULLIF($13, ''), $14, $15,
NULLIF($16, ''), NULLIF($17, '')
)
`, journalID, idx+1, ln.AccountID, ln.Debit, ln.Credit,
branchID, outletID, ln.WarehouseID, strings.TrimSpace(ln.EventCode), strings.TrimSpace(ln.CostCenter),
strings.TrimSpace(ln.PartnerType), strings.TrimSpace(ln.PartnerID), strings.TrimSpace(ln.TaxCode),
ln.TaxRate, accRound2(ln.TaxBaseAmount), strings.TrimSpace(ln.CashflowCategory), truncateString(strings.TrimSpace(ln.Memo), 255))
if err != nil {
return 0, fmt.Errorf("insert journal line #%d: %w", idx+1, err)
}

if status == "POSTED" {
if err := accApplyPeriodBalanceTx(ctx, tx, p.EntityID, periodID, ln.AccountID, 0, ln.Debit, ln.Credit); err != nil {
return 0, err
}
if outletID != nil && *outletID > 0 {
if err := accApplyPeriodBalanceTx(ctx, tx, p.EntityID, periodID, ln.AccountID, *outletID, ln.Debit, ln.Credit); err != nil {
return 0, err
}
}
}
}

return journalID, nil
}

func accApplyPeriodBalanceTx(ctx context.Context, tx pgx.Tx, entityID, periodID, accountID, outletID int64, debit, credit float64) error {
_, err := tx.Exec(ctx, `
INSERT INTO public.t_acc_period_balance (
entity_id, period_id, account_id, outlet_id,
period_debit, period_credit, closing_debit, closing_credit, updated_at
)
VALUES ($1, $2, $3, $4, $5, $6, $5, $6, NOW())
ON CONFLICT (entity_id, period_id, account_id, outlet_id)
DO UPDATE SET
period_debit   = public.t_acc_period_balance.period_debit + EXCLUDED.period_debit,
period_credit  = public.t_acc_period_balance.period_credit + EXCLUDED.period_credit,
closing_debit  = public.t_acc_period_balance.opening_debit + public.t_acc_period_balance.period_debit + EXCLUDED.period_debit,
closing_credit = public.t_acc_period_balance.opening_credit + public.t_acc_period_balance.period_credit + EXCLUDED.period_credit,
updated_at     = NOW()
`, entityID, periodID, accountID, outletID, debit, credit)
return err
}

func (r *AccountingRepository) CreateManualJournal(ctx context.Context, tenantID *int64, in domain.AccJournalCreateInput, actor string) (*domain.AccJournalEntry, error) {
tID, entID, err := r.ResolveEntityContext(ctx, tenantID, in.EntityID)
if err != nil {
return nil, err
}
jType := strings.ToUpper(strings.TrimSpace(in.JournalType))
if jType == "" {
jType = "MANUAL"
}
if jType != "MANUAL" && jType != "ADJUSTMENT" && jType != "CLOSING" {
return nil, fmt.Errorf("%w: journal_type manual hanya boleh MANUAL, ADJUSTMENT, atau CLOSING", domain.ErrInvalidInput)
}

var jID int64
err = database.WithTx(ctx, r.pool, pgx.TxOptions{}, func(tx pgx.Tx) error {
var txErr error
jID, txErr = accCreateJournalTx(ctx, tx, accInternalJournalParams{
TenantID:      tID,
EntityID:      entID,
BranchID:      in.BranchID,
OutletID:      in.OutletID,
JournalDate:   in.JournalDate,
JournalType:   jType,
SourceModule:  "MANUAL",
SourceDocNo:   strings.TrimSpace(in.SourceDocNo),
Description:   in.Description,
Actor:         actor,
PostImmediate: in.PostImmediate,
Lines:         in.Lines,
})
return txErr
})
if err != nil {
return nil, err
}
return r.GetJournalByID(ctx, tenantID, jID)
}

func (r *AccountingRepository) PostDraftJournal(ctx context.Context, tenantID *int64, journalID int64, actor string) (*domain.AccJournalEntry, error) {
err := database.WithTx(ctx, r.pool, pgx.TxOptions{}, func(tx pgx.Tx) error {
var entID, periodID, tID int64
var status, jDate string
var totD, totC float64
err := tx.QueryRow(ctx, `
SELECT tenant_id, entity_id, period_id, status, TO_CHAR(journal_date, 'YYYY-MM-DD'),
       total_debit::float8, total_credit::float8
FROM public.t_acc_journal_entry
WHERE journal_id = $1 AND ($2::bigint IS NULL OR tenant_id = $2::bigint)
FOR UPDATE
`, journalID, tenantID).Scan(&tID, &entID, &periodID, &status, &jDate, &totD, &totC)
if err != nil {
if errors.Is(err, pgx.ErrNoRows) {
return domain.ErrNotFound
}
return err
}
if status != "DRAFT" {
return fmt.Errorf("%w: hanya jurnal DRAFT yang dapat diposting (saat ini %s)", domain.ErrInvalidInput, status)
}
if math.Abs(totD-totC) > 0.005 {
return fmt.Errorf("%w: jurnal tidak seimbang (Debit=%.2f, Kredit=%.2f)", domain.ErrInvalidInput, totD, totC)
}
if _, err := accResolveOpenPeriodTx(ctx, tx, tID, entID, jDate); err != nil {
return err
}

if _, err := tx.Exec(ctx, `
UPDATE public.t_acc_journal_entry
SET status = 'POSTED', posted_by = $2, posted_at = NOW(), posting_date = NOW()
WHERE journal_id = $1
`, journalID, truncateString(actor, 50)); err != nil {
return err
}

rows, err := tx.Query(ctx, `
SELECT account_id, outlet_id, debit::float8, credit::float8
FROM public.t_acc_journal_line WHERE journal_id = $1
`, journalID)
if err != nil {
return err
}
type bLine struct {
accID int64
outID *int64
d, c  float64
}
var bLines []bLine
for rows.Next() {
var bl bLine
if err := rows.Scan(&bl.accID, &bl.outID, &bl.d, &bl.c); err != nil {
rows.Close()
return err
}
bLines = append(bLines, bl)
}
rows.Close()

for _, bl := range bLines {
if err := accApplyPeriodBalanceTx(ctx, tx, entID, periodID, bl.accID, 0, bl.d, bl.c); err != nil {
return err
}
if bl.outID != nil && *bl.outID > 0 {
if err := accApplyPeriodBalanceTx(ctx, tx, entID, periodID, bl.accID, *bl.outID, bl.d, bl.c); err != nil {
return err
}
}
}
return nil
})
if err != nil {
return nil, err
}
return r.GetJournalByID(ctx, tenantID, journalID)
}

func (r *AccountingRepository) ReverseJournal(ctx context.Context, tenantID *int64, journalID int64, in domain.AccJournalReverseInput, actor string) (*domain.AccJournalEntry, error) {
var revID int64
err := database.WithTx(ctx, r.pool, pgx.TxOptions{}, func(tx pgx.Tx) error {
var tID, entID int64
var branchID, outletID *int64
var jNo, jDate, srcMod, status, desc string
var srcDocID, srcDocNo *string
err := tx.QueryRow(ctx, `
SELECT tenant_id, entity_id, branch_id, outlet_id, journal_no,
       TO_CHAR(journal_date, 'YYYY-MM-DD'), source_module,
       source_doc_id, source_doc_no, status, description
FROM public.t_acc_journal_entry
WHERE journal_id = $1 AND ($2::bigint IS NULL OR tenant_id = $2::bigint)
FOR UPDATE
`, journalID, tenantID).Scan(
&tID, &entID, &branchID, &outletID, &jNo,
&jDate, &srcMod, &srcDocID, &srcDocNo, &status, &desc,
)
if err != nil {
if errors.Is(err, pgx.ErrNoRows) {
return domain.ErrNotFound
}
return err
}
if status != "POSTED" {
return fmt.Errorf("%w: hanya jurnal POSTED yang dapat dibalik (saat ini %s)", domain.ErrInvalidInput, status)
}

rows, err := tx.Query(ctx, `
SELECT account_id, debit::float8, credit::float8, branch_id, outlet_id, warehouse_id,
       COALESCE(event_code, ''), COALESCE(cost_center, ''),
       COALESCE(partner_type, ''), COALESCE(partner_id, ''),
       COALESCE(tax_code, ''), tax_rate::float8, tax_base_amount::float8,
       COALESCE(cashflow_category, ''), COALESCE(memo, '')
FROM public.t_acc_journal_line
WHERE journal_id = $1
ORDER BY line_no ASC
`, journalID)
if err != nil {
return err
}
var revLines []domain.AccJournalLineInput
for rows.Next() {
var ln domain.AccJournalLineInput
var origD, origC float64
if err := rows.Scan(
&ln.AccountID, &origD, &origC, &ln.BranchID, &ln.OutletID, &ln.WarehouseID,
&ln.EventCode, &ln.CostCenter, &ln.PartnerType, &ln.PartnerID,
&ln.TaxCode, &ln.TaxRate, &ln.TaxBaseAmount, &ln.CashflowCategory, &ln.Memo,
); err != nil {
rows.Close()
return err
}
ln.Debit = origC
ln.Credit = origD
ln.TaxBaseAmount = -ln.TaxBaseAmount
ln.Memo = "Pembalik " + jNo + ": " + ln.Memo
revLines = append(revLines, ln)
}
rows.Close()

revDate := strings.TrimSpace(in.ReversalDate)
if revDate == "" {
revDate = jDate
}
origIDCopy := journalID
docIDStr, docNoStr := "", ""
if srcDocID != nil {
docIDStr = *srcDocID
}
if srcDocNo != nil {
docNoStr = *srcDocNo
}

revID, err = accCreateJournalTx(ctx, tx, accInternalJournalParams{
TenantID:      tID,
EntityID:      entID,
BranchID:      branchID,
OutletID:      outletID,
JournalDate:   revDate,
JournalType:   "REVERSAL",
SourceModule:  srcMod,
SourceDocID:   docIDStr,
SourceDocNo:   docNoStr,
Description:   fmt.Sprintf("Jurnal Pembalik %s (%s) - %s", jNo, strings.TrimSpace(in.Reason), desc),
Actor:         actor,
PostImmediate: true,
ReversalOfID:  &origIDCopy,
Lines:         revLines,
})
if err != nil {
return err
}

_, err = tx.Exec(ctx, `
UPDATE public.t_acc_journal_entry
SET status = 'REVERSED', reversed_by_journal_id = $2, reversal_reason = $3
WHERE journal_id = $1
`, journalID, revID, truncateString(strings.TrimSpace(in.Reason), 255))
return err
})
if err != nil {
return nil, err
}
return r.GetJournalByID(ctx, tenantID, revID)
}

func (r *AccountingRepository) ListJournals(ctx context.Context, f domain.AccJournalFilter) ([]domain.AccJournalEntry, error) {
_, entID, err := r.ResolveEntityContext(ctx, f.TenantID, f.EntityID)
if err != nil {
return nil, err
}
limit := f.Limit
if limit <= 0 || limit > 500 {
limit = 200
}
rows, err := r.pool.Query(ctx, `
SELECT
j.journal_id, j.journal_no, j.tenant_id, j.entity_id, j.branch_id, j.outlet_id,
j.period_id, COALESCE(p.period_code, ''), TO_CHAR(j.journal_date, 'YYYY-MM-DD'),
j.posting_date, j.journal_type, j.source_module, j.source_doc_id, j.source_doc_no,
j.status, j.reversal_of_journal_id, j.reversed_by_journal_id, j.reversal_reason,
j.total_debit::float8, j.total_credit::float8, j.description,
j.created_by, j.approved_by, j.posted_by, j.posted_at, j.created_at
FROM public.t_acc_journal_entry j
LEFT JOIN public.t_acc_period p ON p.period_id = j.period_id
WHERE j.entity_id = $1
  AND ($2::bigint IS NULL OR j.tenant_id = $2::bigint)
  AND ($3 = '' OR j.journal_date >= $3::date)
  AND ($4 = '' OR j.journal_date <= $4::date)
  AND ($5 = '' OR UPPER(j.status) = UPPER($5))
  AND ($6 = '' OR UPPER(j.journal_type) = UPPER($6))
  AND ($7 = '' OR UPPER(j.source_module) = UPPER($7))
  AND ($8 = '' OR LOWER(j.journal_no) LIKE '%' || LOWER($8) || '%'
       OR LOWER(COALESCE(j.source_doc_no, '')) LIKE '%' || LOWER($8) || '%'
       OR LOWER(j.description) LIKE '%' || LOWER($8) || '%')
ORDER BY j.journal_date DESC, j.journal_id DESC
LIMIT $9
`, entID, f.TenantID, strings.TrimSpace(f.StartDate), strings.TrimSpace(f.EndDate),
strings.TrimSpace(f.Status), strings.TrimSpace(f.JournalType),
strings.TrimSpace(f.SourceModule), strings.TrimSpace(f.Search), limit)
if err != nil {
return nil, fmt.Errorf("list journals: %w", err)
}
defer rows.Close()

out := make([]domain.AccJournalEntry, 0)
for rows.Next() {
var j domain.AccJournalEntry
if err := rows.Scan(
&j.JournalID, &j.JournalNo, &j.TenantID, &j.EntityID, &j.BranchID, &j.OutletID,
&j.PeriodID, &j.PeriodCode, &j.JournalDate,
&j.PostingDate, &j.JournalType, &j.SourceModule, &j.SourceDocID, &j.SourceDocNo,
&j.Status, &j.ReversalOfJournalID, &j.ReversedByJournalID, &j.ReversalReason,
&j.TotalDebit, &j.TotalCredit, &j.Description,
&j.CreatedBy, &j.ApprovedBy, &j.PostedBy, &j.PostedAt, &j.CreatedAt,
); err != nil {
return nil, err
}
out = append(out, j)
}
return out, rows.Err()
}

func (r *AccountingRepository) GetJournalByID(ctx context.Context, tenantID *int64, journalID int64) (*domain.AccJournalEntry, error) {
var j domain.AccJournalEntry
err := r.pool.QueryRow(ctx, `
SELECT
j.journal_id, j.journal_no, j.tenant_id, j.entity_id, j.branch_id, j.outlet_id,
j.period_id, COALESCE(p.period_code, ''), TO_CHAR(j.journal_date, 'YYYY-MM-DD'),
j.posting_date, j.journal_type, j.source_module, j.source_doc_id, j.source_doc_no,
j.status, j.reversal_of_journal_id, j.reversed_by_journal_id, j.reversal_reason,
j.total_debit::float8, j.total_credit::float8, j.description,
j.created_by, j.approved_by, j.posted_by, j.posted_at, j.created_at
FROM public.t_acc_journal_entry j
LEFT JOIN public.t_acc_period p ON p.period_id = j.period_id
WHERE j.journal_id = $1 AND ($2::bigint IS NULL OR j.tenant_id = $2::bigint)
LIMIT 1
`, journalID, tenantID).Scan(
&j.JournalID, &j.JournalNo, &j.TenantID, &j.EntityID, &j.BranchID, &j.OutletID,
&j.PeriodID, &j.PeriodCode, &j.JournalDate,
&j.PostingDate, &j.JournalType, &j.SourceModule, &j.SourceDocID, &j.SourceDocNo,
&j.Status, &j.ReversalOfJournalID, &j.ReversedByJournalID, &j.ReversalReason,
&j.TotalDebit, &j.TotalCredit, &j.Description,
&j.CreatedBy, &j.ApprovedBy, &j.PostedBy, &j.PostedAt, &j.CreatedAt,
)
if err != nil {
if errors.Is(err, pgx.ErrNoRows) {
return nil, domain.ErrNotFound
}
return nil, err
}

rows, err := r.pool.Query(ctx, `
SELECT
l.line_id, l.journal_id, l.line_no, l.account_id,
c.account_code, c.account_name,
l.debit::float8, l.credit::float8,
l.branch_id, l.outlet_id, l.warehouse_id, l.event_code, l.cost_center,
l.partner_type, l.partner_id, l.tax_code, l.tax_rate::float8,
l.tax_base_amount::float8, l.cashflow_category,
l.is_reconciled, l.reconciliation_id, l.memo
FROM public.t_acc_journal_line l
INNER JOIN public.t_acc_coa c ON c.account_id = l.account_id
WHERE l.journal_id = $1
ORDER BY l.line_no ASC
`, journalID)
if err != nil {
return nil, err
}
defer rows.Close()

j.Lines = make([]domain.AccJournalLine, 0)
for rows.Next() {
var ln domain.AccJournalLine
if err := rows.Scan(
&ln.LineID, &ln.JournalID, &ln.LineNo, &ln.AccountID,
&ln.AccountCode, &ln.AccountName,
&ln.Debit, &ln.Credit,
&ln.BranchID, &ln.OutletID, &ln.WarehouseID, &ln.EventCode, &ln.CostCenter,
&ln.PartnerType, &ln.PartnerID, &ln.TaxCode, &ln.TaxRate,
&ln.TaxBaseAmount, &ln.CashflowCategory,
&ln.IsReconciled, &ln.ReconciliationID, &ln.Memo,
); err != nil {
return nil, err
}
j.Lines = append(j.Lines, ln)
}
return &j, rows.Err()
}

func (r *AccountingRepository) ListReconciliations(ctx context.Context, tenantID *int64, entityID int64) ([]domain.AccReconciliation, error) {
_, entID, err := r.ResolveEntityContext(ctx, tenantID, entityID)
if err != nil {
return nil, err
}
rows, err := r.pool.Query(ctx, `
SELECT
rc.reconciliation_id, rc.reconcile_no, rc.entity_id, rc.outlet_id,
rc.reconcile_type, rc.clearing_account_id, ca.account_code, ca.account_name,
rc.bank_account_id, ba.account_code, ba.account_name,
TO_CHAR(rc.reconcile_date, 'YYYY-MM-DD'), rc.bank_ref_no,
rc.expected_amount::float8, rc.actual_bank_amount::float8,
rc.mdr_fee_amount::float8, rc.variance_amount::float8, rc.variance_reason,
rc.journal_id, rc.status, rc.created_by, rc.created_at
FROM public.t_acc_reconciliation rc
INNER JOIN public.t_acc_coa ca ON ca.account_id = rc.clearing_account_id
INNER JOIN public.t_acc_coa ba ON ba.account_id = rc.bank_account_id
WHERE rc.entity_id = $1 AND ($2::bigint IS NULL OR rc.tenant_id = $2::bigint)
ORDER BY rc.reconcile_date DESC, rc.reconciliation_id DESC
LIMIT 200
`, entID, tenantID)
if err != nil {
return nil, err
}
defer rows.Close()

out := make([]domain.AccReconciliation, 0)
for rows.Next() {
var item domain.AccReconciliation
if err := rows.Scan(
&item.ReconciliationID, &item.ReconcileNo, &item.EntityID, &item.OutletID,
&item.ReconcileType, &item.ClearingAccountID, &item.ClearingAccCode, &item.ClearingAccName,
&item.BankAccountID, &item.BankAccCode, &item.BankAccName,
&item.ReconcileDate, &item.BankRefNo,
&item.ExpectedAmount, &item.ActualBankAmount,
&item.MDRFeeAmount, &item.VarianceAmount, &item.VarianceReason,
&item.JournalID, &item.Status, &item.CreatedBy, &item.CreatedAt,
); err != nil {
return nil, err
}
out = append(out, item)
}
return out, rows.Err()
}

func (r *AccountingRepository) CreateReconciliation(ctx context.Context, tenantID *int64, in domain.AccReconcileCreateInput, actor string) (*domain.AccReconciliation, error) {
tID, entID, err := r.ResolveEntityContext(ctx, tenantID, in.EntityID)
if err != nil {
return nil, err
}
recType := strings.ToUpper(strings.TrimSpace(in.ReconcileType))
if recType != "SAFE_DROP_DEPOSIT" && recType != "EDC_QRIS_SETTLEMENT" && recType != "BANK_STATEMENT" {
return nil, fmt.Errorf("%w: reconcile_type tidak valid", domain.ErrInvalidInput)
}

var savedID int64
err = database.WithTx(ctx, r.pool, pgx.TxOptions{}, func(tx pgx.Tx) error {
t, pErr := time.Parse("2006-01-02", strings.TrimSpace(in.ReconcileDate))
if pErr != nil {
return fmt.Errorf("%w: format reconcile_date harus YYYY-MM-DD", domain.ErrInvalidInput)
}
prefix := fmt.Sprintf("REC-%s-", t.Format("0601"))
var maxNo *string
_ = tx.QueryRow(ctx, `SELECT MAX(reconcile_no) FROM public.t_acc_reconciliation WHERE entity_id = $1 AND reconcile_no LIKE $2`, entID, prefix+"%").Scan(&maxNo)
seq := int64(1)
if maxNo != nil && strings.HasPrefix(*maxNo, prefix) {
if v, err := strconv.ParseInt(strings.TrimPrefix(*maxNo, prefix), 10, 64); err == nil {
seq = v + 1
}
}
recNo := fmt.Sprintf("%s%05d", prefix, seq)

var journalID *int64
status := "DRAFT"
if in.PostImmediate {
expected := accRound2(in.ExpectedAmount)
actual := accRound2(in.ActualBankAmount)
mdr := accRound2(in.MDRFeeAmount)
variance := accRound2(actual + mdr - expected)

lines := make([]domain.AccJournalLineInput, 0, 4)
if actual > 0 {
lines = append(lines, domain.AccJournalLineInput{
AccountID: in.BankAccountID, Debit: actual, CashflowCategory: "OPERATING",
Memo: fmt.Sprintf("Dana masuk bank (%s)", recNo),
})
}
if mdr > 0 {
mdrAccID, err := accResolveMappedAccountTx(ctx, tx, entID, in.OutletID, "MDR_EXPENSE", "")
if err != nil {
return err
}
lines = append(lines, domain.AccJournalLineInput{
AccountID: mdrAccID, Debit: mdr, CashflowCategory: "OPERATING",
Memo: fmt.Sprintf("Biaya MDR (%s)", recNo),
})
}
if variance < -0.005 {
varAccID, err := accResolveMappedAccountTx(ctx, tx, entID, in.OutletID, "CASH_OVER_SHORT", "")
if err != nil {
return err
}
lines = append(lines, domain.AccJournalLineInput{
AccountID: varAccID, Debit: accRound2(-variance),
Memo: fmt.Sprintf("Selisih kurang rekonsiliasi (%s)", recNo),
})
} else if variance > 0.005 {
varAccID, err := accResolveMappedAccountTx(ctx, tx, entID, in.OutletID, "CASH_OVER_SHORT", "")
if err != nil {
return err
}
lines = append(lines, domain.AccJournalLineInput{
AccountID: varAccID, Credit: accRound2(variance),
Memo: fmt.Sprintf("Selisih lebih rekonsiliasi (%s)", recNo),
})
}
lines = append(lines, domain.AccJournalLineInput{
AccountID: in.ClearingAccountID, Credit: expected, CashflowCategory: "OPERATING",
Memo: fmt.Sprintf("Pelunasan clearing (%s)", recNo),
})

jID, err := accCreateJournalTx(ctx, tx, accInternalJournalParams{
TenantID:       tID,
EntityID:       entID,
OutletID:       in.OutletID,
JournalDate:    in.ReconcileDate,
JournalType:    "AUTO_RECONCILE",
SourceModule:   "RECONCILIATION",
SourceDocNo:    recNo,
Description:    fmt.Sprintf("Rekonsiliasi %s %s (Ref: %s)", recType, recNo, strings.TrimSpace(in.BankRefNo)),
IdempotencyKey: "RECONCILE:" + recNo,
Actor:          actor,
PostImmediate:  true,
Lines:          lines,
})
if err != nil {
return err
}
journalID = &jID
status = "POSTED"
}

return tx.QueryRow(ctx, `
INSERT INTO public.t_acc_reconciliation (
reconcile_no, tenant_id, entity_id, outlet_id, reconcile_type,
clearing_account_id, bank_account_id, reconcile_date, bank_ref_no,
expected_amount, actual_bank_amount, mdr_fee_amount, variance_reason,
journal_id, status, created_by
)
VALUES ($1, $2, $3, $4, $5, $6, $7, $8::date, NULLIF($9, ''), $10, $11, $12, NULLIF($13, ''), $14, $15, $16)
RETURNING reconciliation_id
`, recNo, tID, entID, in.OutletID, recType,
in.ClearingAccountID, in.BankAccountID, in.ReconcileDate, strings.TrimSpace(in.BankRefNo),
accRound2(in.ExpectedAmount), accRound2(in.ActualBankAmount), accRound2(in.MDRFeeAmount),
strings.TrimSpace(in.VarianceReason), journalID, status, truncateString(actor, 50)).Scan(&savedID)
})
if err != nil {
return nil, err
}

items, err := r.ListReconciliations(ctx, tenantID, entID)
if err != nil {
return nil, err
}
for i := range items {
if items[i].ReconciliationID == savedID {
return &items[i], nil
}
}
return nil, domain.ErrNotFound
}