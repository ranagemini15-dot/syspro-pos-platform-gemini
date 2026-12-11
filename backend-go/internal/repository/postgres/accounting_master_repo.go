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
	"github.com/jackc/pgx/v5/pgxpool"

	"syspro-pos/backend/internal/database"
	"syspro-pos/backend/internal/domain"
)

type AccountingRepository struct {
	pool *pgxpool.Pool
}

var _ domain.AccountingRepository = (*AccountingRepository)(nil)

func NewAccountingRepository(pool *pgxpool.Pool) *AccountingRepository {
	return &AccountingRepository{pool: pool}
}

func accRound2(v float64) float64 {
	return math.Round(v*100) / 100
}

func (r *AccountingRepository) ResolveEntityContext(ctx context.Context, tenantID *int64, entityID int64) (int64, int64, error) {
	var resolvedTenant, resolvedEntity int64
	if entityID > 0 {
		err := r.pool.QueryRow(ctx, `
SELECT COALESCE(tenant_id, 1), entity_id
FROM public.t_org_entity
WHERE entity_id = $1
  AND ($2::bigint IS NULL OR COALESCE(tenant_id, 1) = $2::bigint)
LIMIT 1
`, entityID, tenantID).Scan(&resolvedTenant, &resolvedEntity)
		if err != nil {
			if errors.Is(err, pgx.ErrNoRows) {
				return 0, 0, fmt.Errorf("%w: entity_id %d tidak ditemukan", domain.ErrNotFound, entityID)
			}
			return 0, 0, err
		}
		return resolvedTenant, resolvedEntity, nil
	}

	err := r.pool.QueryRow(ctx, `
SELECT COALESCE(tenant_id, 1), entity_id
FROM public.t_org_entity
WHERE ($1::bigint IS NULL OR COALESCE(tenant_id, 1) = $1::bigint)
ORDER BY entity_id ASC
LIMIT 1
`, tenantID).Scan(&resolvedTenant, &resolvedEntity)
	if err != nil {
		if errors.Is(err, pgx.ErrNoRows) {
			return 1, 1, nil
		}
		return 0, 0, err
	}
	return resolvedTenant, resolvedEntity, nil
}

func (r *AccountingRepository) ListCOA(ctx context.Context, tenantID *int64, entityID int64, accountType, search string, includeInactive bool) ([]domain.AccCOA, error) {
	_, entID, err := r.ResolveEntityContext(ctx, tenantID, entityID)
	if err != nil {
		return nil, err
	}
	rows, err := r.pool.Query(ctx, `
SELECT
c.account_id, c.tenant_id, c.entity_id, c.parent_account_id,
p.account_code AS parent_code,
c.account_code, c.account_name, c.account_type, c.normal_balance,
c.report_group, c.cashflow_category, c.level_depth,
c.is_header, c.is_cash_bank, c.is_reconcilable, c.is_system_locked,
c.is_active, c.created_at, c.updated_at
FROM public.t_acc_coa c
LEFT JOIN public.t_acc_coa p ON p.account_id = c.parent_account_id
WHERE c.entity_id = $1
  AND ($2::bigint IS NULL OR c.tenant_id = $2::bigint)
  AND ($3 = '' OR UPPER(c.account_type) = UPPER($3))
  AND ($4 = '' OR LOWER(c.account_code) LIKE '%' || LOWER($4) || '%' OR LOWER(c.account_name) LIKE '%' || LOWER($4) || '%')
  AND ($5::boolean = TRUE OR c.is_active = TRUE)
ORDER BY c.account_code ASC
`, entID, tenantID, strings.TrimSpace(accountType), strings.TrimSpace(search), includeInactive)
	if err != nil {
		return nil, fmt.Errorf("list coa: %w", err)
	}
	defer rows.Close()

	out := make([]domain.AccCOA, 0)
	for rows.Next() {
		var item domain.AccCOA
		if err := rows.Scan(
			&item.AccountID, &item.TenantID, &item.EntityID, &item.ParentAccountID,
			&item.ParentCode, &item.AccountCode, &item.AccountName, &item.AccountType,
			&item.NormalBalance, &item.ReportGroup, &item.CashflowCategory, &item.LevelDepth,
			&item.IsHeader, &item.IsCashBank, &item.IsReconcilable, &item.IsSystemLocked,
			&item.IsActive, &item.CreatedAt, &item.UpdatedAt,
		); err != nil {
			return nil, err
		}
		out = append(out, item)
	}
	return out, rows.Err()
}

func (r *AccountingRepository) UpsertCOA(ctx context.Context, tenantID *int64, in domain.AccCOAUpsertInput, actor string) (*domain.AccCOA, error) {
	tID, entID, err := r.ResolveEntityContext(ctx, tenantID, in.EntityID)
	if err != nil {
		return nil, err
	}
	code := strings.TrimSpace(in.AccountCode)
	name := strings.TrimSpace(in.AccountName)
	accType := strings.ToUpper(strings.TrimSpace(in.AccountType))
	normBal := strings.ToUpper(strings.TrimSpace(in.NormalBalance))
	repGrp := strings.ToUpper(strings.TrimSpace(in.ReportGroup))
	if repGrp == "" {
		repGrp = accType
	}
	depth := in.LevelDepth
	if depth <= 0 {
		depth = 2
		if in.ParentAccountID != nil && *in.ParentAccountID > 0 {
			depth = 3
		}
	}
	var cfCat *string
	if in.CashflowCategory != nil && strings.TrimSpace(*in.CashflowCategory) != "" {
		v := strings.ToUpper(strings.TrimSpace(*in.CashflowCategory))
		cfCat = &v
	}

	var id int64
	if in.AccountID > 0 {
		err = r.pool.QueryRow(ctx, `
UPDATE public.t_acc_coa
SET parent_account_id = $2, account_code = $3, account_name = $4,
    account_type = $5, normal_balance = $6, report_group = $7,
    cashflow_category = $8, level_depth = $9, is_header = $10,
    is_cash_bank = $11, is_reconcilable = $12, is_active = $13,
    updated_at = NOW(), updated_by = $14
WHERE account_id = $1 AND entity_id = $15
RETURNING account_id
`, in.AccountID, in.ParentAccountID, code, name, accType, normBal, repGrp, cfCat,
			depth, in.IsHeader, in.IsCashBank, in.IsReconcilable, in.IsActive, truncateString(actor, 50), entID).Scan(&id)
		if err != nil {
			if errors.Is(err, pgx.ErrNoRows) {
				return nil, domain.ErrNotFound
			}
			return nil, fmt.Errorf("update coa: %w", err)
		}
	} else {
		err = r.pool.QueryRow(ctx, `
INSERT INTO public.t_acc_coa (
tenant_id, entity_id, parent_account_id, account_code, account_name,
account_type, normal_balance, report_group, cashflow_category,
level_depth, is_header, is_cash_bank, is_reconcilable,
is_system_locked, is_active, created_by, updated_by
)
VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, FALSE, $14, $15, $15)
RETURNING account_id
`, tID, entID, in.ParentAccountID, code, name, accType, normBal, repGrp, cfCat,
			depth, in.IsHeader, in.IsCashBank, in.IsReconcilable, in.IsActive, truncateString(actor, 50)).Scan(&id)
		if err != nil {
			return nil, fmt.Errorf("insert coa: %w", err)
		}
	}

	items, err := r.ListCOA(ctx, tenantID, entID, "", code, true)
	if err != nil {
		return nil, err
	}
	for i := range items {
		if items[i].AccountID == id {
			return &items[i], nil
		}
	}
	return nil, domain.ErrNotFound
}

func (r *AccountingRepository) DeactivateCOA(ctx context.Context, tenantID *int64, accountID int64, actor string) error {
	var isLocked bool
	err := r.pool.QueryRow(ctx, `
SELECT is_system_locked FROM public.t_acc_coa
WHERE account_id = $1 AND ($2::bigint IS NULL OR tenant_id = $2::bigint)
`, accountID, tenantID).Scan(&isLocked)
	if err != nil {
		if errors.Is(err, pgx.ErrNoRows) {
			return domain.ErrNotFound
		}
		return err
	}
	if isLocked {
		return fmt.Errorf("%w: akun inti sistem (locked) tidak dapat dinonaktifkan", domain.ErrInvalidInput)
	}
	_, err = r.pool.Exec(ctx, `
UPDATE public.t_acc_coa SET is_active = FALSE, updated_at = NOW(), updated_by = $2
WHERE account_id = $1
`, accountID, truncateString(actor, 50))
	return err
}

func (r *AccountingRepository) ListMappings(ctx context.Context, tenantID *int64, entityID int64) ([]domain.AccMapping, error) {
	_, entID, err := r.ResolveEntityContext(ctx, tenantID, entityID)
	if err != nil {
		return nil, err
	}
	rows, err := r.pool.Query(ctx, `
SELECT
m.mapping_id, m.tenant_id, m.entity_id, m.outlet_id,
o.outlet_name, m.mapping_key, m.ref_code, m.account_id,
c.account_code, c.account_name, m.description, m.is_active,
m.updated_at, m.updated_by
FROM public.t_acc_mapping m
INNER JOIN public.t_acc_coa c ON c.account_id = m.account_id
LEFT JOIN public.t_org_outlet o ON o.outlet_id = m.outlet_id
WHERE m.entity_id = $1
  AND ($2::bigint IS NULL OR m.tenant_id = $2::bigint)
ORDER BY m.mapping_key ASC, COALESCE(m.outlet_id, 0) ASC, m.ref_code ASC
`, entID, tenantID)
	if err != nil {
		return nil, fmt.Errorf("list mappings: %w", err)
	}
	defer rows.Close()

	out := make([]domain.AccMapping, 0)
	for rows.Next() {
		var m domain.AccMapping
		if err := rows.Scan(
			&m.MappingID, &m.TenantID, &m.EntityID, &m.OutletID,
			&m.OutletName, &m.MappingKey, &m.RefCode, &m.AccountID,
			&m.AccountCode, &m.AccountName, &m.Description, &m.IsActive,
			&m.UpdatedAt, &m.UpdatedBy,
		); err != nil {
			return nil, err
		}
		out = append(out, m)
	}
	return out, rows.Err()
}

func (r *AccountingRepository) UpsertMapping(ctx context.Context, tenantID *int64, in domain.AccMappingUpsertInput, actor string) (*domain.AccMapping, error) {
	tID, entID, err := r.ResolveEntityContext(ctx, tenantID, in.EntityID)
	if err != nil {
		return nil, err
	}
	mKey := strings.ToUpper(strings.TrimSpace(in.MappingKey))
	rCode := strings.ToUpper(strings.TrimSpace(in.RefCode))

	var isHeader bool
	err = r.pool.QueryRow(ctx, `
SELECT is_header FROM public.t_acc_coa
WHERE account_id = $1 AND entity_id = $2 AND is_active = TRUE
`, in.AccountID, entID).Scan(&isHeader)
	if err != nil {
		return nil, fmt.Errorf("%w: akun COA tidak ditemukan atau tidak aktif", domain.ErrInvalidInput)
	}
	if isHeader {
		return nil, fmt.Errorf("%w: akun header tidak boleh dijadikan target mapping posting", domain.ErrInvalidInput)
	}

	var savedID int64
	err = database.WithTx(ctx, r.pool, pgx.TxOptions{}, func(tx pgx.Tx) error {
		var existingID int64
		qErr := tx.QueryRow(ctx, `
SELECT mapping_id FROM public.t_acc_mapping
WHERE entity_id = $1
  AND COALESCE(outlet_id, 0) = COALESCE($2::bigint, 0)
  AND mapping_key = $3
  AND ref_code = $4
LIMIT 1
`, entID, in.OutletID, mKey, rCode).Scan(&existingID)
		if qErr == nil && existingID > 0 {
			savedID = existingID
			_, err := tx.Exec(ctx, `
UPDATE public.t_acc_mapping
SET account_id = $2, description = NULLIF($3, ''), is_active = $4,
    updated_at = NOW(), updated_by = $5
WHERE mapping_id = $1
`, existingID, in.AccountID, strings.TrimSpace(in.Description), in.IsActive, truncateString(actor, 50))
			return err
		}
		return tx.QueryRow(ctx, `
INSERT INTO public.t_acc_mapping (
tenant_id, entity_id, outlet_id, mapping_key, ref_code,
account_id, description, is_active, updated_at, updated_by
)
VALUES ($1, $2, $3, $4, $5, $6, NULLIF($7, ''), $8, NOW(), $9)
RETURNING mapping_id
`, tID, entID, in.OutletID, mKey, rCode, in.AccountID, strings.TrimSpace(in.Description), in.IsActive, truncateString(actor, 50)).Scan(&savedID)
	})
	if err != nil {
		return nil, fmt.Errorf("upsert mapping: %w", err)
	}

	items, err := r.ListMappings(ctx, tenantID, entID)
	if err != nil {
		return nil, err
	}
	for i := range items {
		if items[i].MappingID == savedID {
			return &items[i], nil
		}
	}
	return nil, domain.ErrNotFound
}

func (r *AccountingRepository) ListPeriods(ctx context.Context, tenantID *int64, entityID int64, fiscalYear int) ([]domain.AccPeriod, error) {
	_, entID, err := r.ResolveEntityContext(ctx, tenantID, entityID)
	if err != nil {
		return nil, err
	}
	rows, err := r.pool.Query(ctx, `
SELECT
period_id, tenant_id, entity_id, fiscal_year, period_month, period_code,
TO_CHAR(start_date, 'YYYY-MM-DD'), TO_CHAR(end_date, 'YYYY-MM-DD'),
status, closed_at, closed_by, reopened_at, reopened_by, reopen_reason, closing_journal_id
FROM public.t_acc_period
WHERE entity_id = $1
  AND ($2::bigint IS NULL OR tenant_id = $2::bigint)
  AND ($3 = 0 OR fiscal_year = $3)
ORDER BY fiscal_year DESC, period_month ASC
`, entID, tenantID, fiscalYear)
	if err != nil {
		return nil, fmt.Errorf("list periods: %w", err)
	}
	defer rows.Close()

	out := make([]domain.AccPeriod, 0)
	for rows.Next() {
		var p domain.AccPeriod
		if err := rows.Scan(
			&p.PeriodID, &p.TenantID, &p.EntityID, &p.FiscalYear, &p.PeriodMonth, &p.PeriodCode,
			&p.StartDate, &p.EndDate, &p.Status, &p.ClosedAt, &p.ClosedBy,
			&p.ReopenedAt, &p.ReopenedBy, &p.ReopenReason, &p.ClosingJournalID,
		); err != nil {
			return nil, err
		}
		out = append(out, p)
	}
	return out, rows.Err()
}

func (r *AccountingRepository) EnsureYearPeriods(ctx context.Context, tenantID *int64, entityID int64, fiscalYear int) ([]domain.AccPeriod, error) {
	tID, entID, err := r.ResolveEntityContext(ctx, tenantID, entityID)
	if err != nil {
		return nil, err
	}
	if fiscalYear < 2020 || fiscalYear > 2100 {
		fiscalYear = time.Now().Year()
	}
	for m := 1; m <= 12; m++ {
		start := time.Date(fiscalYear, time.Month(m), 1, 0, 0, 0, 0, time.UTC)
		end := start.AddDate(0, 1, -1)
		_, _ = r.pool.Exec(ctx, `
INSERT INTO public.t_acc_period (
tenant_id, entity_id, fiscal_year, period_month, period_code, start_date, end_date, status
)
VALUES ($1, $2, $3, $4, $5, $6::date, $7::date, 'OPEN')
ON CONFLICT (entity_id, fiscal_year, period_month) DO NOTHING
`, tID, entID, fiscalYear, m, start.Format("2006-01"), start.Format("2006-01-02"), end.Format("2006-01-02"))
	}
	return r.ListPeriods(ctx, tenantID, entID, fiscalYear)
}

func (r *AccountingRepository) UpdatePeriodStatus(ctx context.Context, tenantID *int64, periodID int64, status, reason, actor string) (*domain.AccPeriod, error) {
	st := strings.ToUpper(strings.TrimSpace(status))
	if st != "OPEN" && st != "SOFT_LOCKED" && st != "CLOSED" {
		return nil, fmt.Errorf("%w: status periode harus OPEN, SOFT_LOCKED, atau CLOSED", domain.ErrInvalidInput)
	}
	var p domain.AccPeriod
	var err error
	if st == "OPEN" {
		err = r.pool.QueryRow(ctx, `
UPDATE public.t_acc_period
SET status = 'OPEN', reopened_at = NOW(), reopened_by = $2, reopen_reason = NULLIF($3, '')
WHERE period_id = $1 AND ($4::bigint IS NULL OR tenant_id = $4::bigint)
RETURNING period_id, tenant_id, entity_id, fiscal_year, period_month, period_code,
          TO_CHAR(start_date, 'YYYY-MM-DD'), TO_CHAR(end_date, 'YYYY-MM-DD'),
          status, closed_at, closed_by, reopened_at, reopened_by, reopen_reason, closing_journal_id
`, periodID, truncateString(actor, 50), strings.TrimSpace(reason), tenantID).Scan(
			&p.PeriodID, &p.TenantID, &p.EntityID, &p.FiscalYear, &p.PeriodMonth, &p.PeriodCode,
			&p.StartDate, &p.EndDate, &p.Status, &p.ClosedAt, &p.ClosedBy,
			&p.ReopenedAt, &p.ReopenedBy, &p.ReopenReason, &p.ClosingJournalID,
		)
	} else {
		err = r.pool.QueryRow(ctx, `
UPDATE public.t_acc_period
SET status = $5, closed_at = NOW(), closed_by = $2
WHERE period_id = $1 AND ($4::bigint IS NULL OR tenant_id = $4::bigint)
RETURNING period_id, tenant_id, entity_id, fiscal_year, period_month, period_code,
          TO_CHAR(start_date, 'YYYY-MM-DD'), TO_CHAR(end_date, 'YYYY-MM-DD'),
          status, closed_at, closed_by, reopened_at, reopened_by, reopen_reason, closing_journal_id
`, periodID, truncateString(actor, 50), strings.TrimSpace(reason), tenantID, st).Scan(
			&p.PeriodID, &p.TenantID, &p.EntityID, &p.FiscalYear, &p.PeriodMonth, &p.PeriodCode,
			&p.StartDate, &p.EndDate, &p.Status, &p.ClosedAt, &p.ClosedBy,
			&p.ReopenedAt, &p.ReopenedBy, &p.ReopenReason, &p.ClosingJournalID,
		)
	}
	if err != nil {
		if errors.Is(err, pgx.ErrNoRows) {
			return nil, domain.ErrNotFound
		}
		return nil, err
	}
	return &p, nil
}

func accResolveOpenPeriodTx(ctx context.Context, tx pgx.Tx, tenantID, entityID int64, dateStr string) (int64, error) {
	t, err := time.Parse("2006-01-02", strings.TrimSpace(dateStr))
	if err != nil {
		return 0, fmt.Errorf("%w: format journal_date harus YYYY-MM-DD", domain.ErrInvalidInput)
	}
	var periodID int64
	var status string
	err = tx.QueryRow(ctx, `
SELECT period_id, status FROM public.t_acc_period
WHERE entity_id = $1 AND fiscal_year = $2 AND period_month = $3
LIMIT 1
`, entityID, t.Year(), int(t.Month())).Scan(&periodID, &status)
	if errors.Is(err, pgx.ErrNoRows) {
		start := time.Date(t.Year(), t.Month(), 1, 0, 0, 0, 0, time.UTC)
		end := start.AddDate(0, 1, -1)
		err = tx.QueryRow(ctx, `
INSERT INTO public.t_acc_period (
tenant_id, entity_id, fiscal_year, period_month, period_code, start_date, end_date, status
)
VALUES ($1, $2, $3, $4, $5, $6::date, $7::date, 'OPEN')
RETURNING period_id, status
`, tenantID, entityID, t.Year(), int(t.Month()), start.Format("2006-01"), start.Format("2006-01-02"), end.Format("2006-01-02")).Scan(&periodID, &status)
	}
	if err != nil {
		return 0, fmt.Errorf("resolve period: %w", err)
	}
	if status != "OPEN" {
		return 0, fmt.Errorf("%w: periode akuntansi %s berstatus %s (terkunci)", domain.ErrInvalidInput, t.Format("2006-01"), status)
	}
	return periodID, nil
}

func accGenerateJournalNoTx(ctx context.Context, tx pgx.Tx, entityID int64, dateStr string) (string, error) {
	t, err := time.Parse("2006-01-02", strings.TrimSpace(dateStr))
	if err != nil {
		t = time.Now()
	}
	prefix := fmt.Sprintf("JRN-%s-", t.Format("0601"))
	lockKey := fmt.Sprintf("acc_jrn_%d_%s", entityID, prefix)
	if _, err := tx.Exec(ctx, `SELECT pg_advisory_xact_lock(hashtext($1))`, lockKey); err != nil {
		return "", err
	}
	var maxNo *string
	if err := tx.QueryRow(ctx, `
SELECT MAX(journal_no) FROM public.t_acc_journal_entry
WHERE entity_id = $1 AND journal_no LIKE $2
`, entityID, prefix+"%").Scan(&maxNo); err != nil {
		return "", err
	}
	nextSeq := int64(1)
	if maxNo != nil && strings.HasPrefix(*maxNo, prefix) {
		if parsed, pErr := strconv.ParseInt(strings.TrimPrefix(*maxNo, prefix), 10, 64); pErr == nil && parsed >= 0 {
			nextSeq = parsed + 1
		}
	}
	return fmt.Sprintf("%s%05d", prefix, nextSeq), nil
}

func accResolveMappedAccountTx(ctx context.Context, tx pgx.Tx, entityID int64, outletID *int64, mappingKey, refCode string) (int64, error) {
	var accID int64
	err := tx.QueryRow(ctx, `
SELECT account_id
FROM public.t_acc_mapping
WHERE entity_id = $1
  AND mapping_key = $2
  AND is_active = TRUE
  AND (outlet_id = $3 OR outlet_id IS NULL)
  AND (ref_code = $4 OR ref_code = '')
ORDER BY
  CASE WHEN outlet_id IS NOT NULL THEN 0 ELSE 1 END,
  CASE WHEN ref_code <> '' THEN 0 ELSE 1 END
LIMIT 1
`, entityID, strings.ToUpper(mappingKey), outletID, strings.ToUpper(refCode)).Scan(&accID)
	if err != nil {
		return 0, fmt.Errorf("%w: mapping akun %s belum dikonfigurasi untuk entity_id %d", domain.ErrInvalidInput, mappingKey, entityID)
	}
	return accID, nil
}

// accResolveLookupMappingKeyTx membaca meta_json->>'mapping_key' dari public.t_lookup
// secara dinamis (cocokkan extra_value kanonis maupun lookup_code) dengan fallback aman.
func accResolveLookupMappingKeyTx(ctx context.Context, tx pgx.Tx, category, rawCode, fallbackKey string) string {
	code := strings.ToUpper(strings.TrimSpace(rawCode))
	cat := strings.TrimSpace(category)
	if code == "" || cat == "" {
		return fallbackKey
	}
	var mapped string
	err := tx.QueryRow(ctx, `
SELECT COALESCE(NULLIF(BTRIM(meta_json->>'mapping_key'), ''), '')
FROM public.t_lookup
WHERE LOWER(category) = LOWER($1)
  AND COALESCE(is_active, TRUE) = TRUE
  AND (UPPER(COALESCE(extra_value, '')) = $2 OR UPPER(lookup_code) = $2)
ORDER BY COALESCE(sort_order, 10) ASC, lookup_id ASC
LIMIT 1
`, cat, code).Scan(&mapped)
	if err == nil && strings.TrimSpace(mapped) != "" {
		return strings.ToUpper(strings.TrimSpace(mapped))
	}
	return fallbackKey
}

// accResolveDefaultTaxLookupTx membaca kode pajak aktif (tarif > 0) dan mapping_key dari public.t_lookup.
func accResolveDefaultTaxLookupTx(ctx context.Context, tx pgx.Tx) (mappingKey string, taxCode string, taxRate float64) {
	mappingKey = "VAT_OUTPUT"
	taxCode = "PPN"
	taxRate = 11
	var mk, lc string
	var rate float64
	err := tx.QueryRow(ctx, `
SELECT
COALESCE(NULLIF(BTRIM(meta_json->>'mapping_key'), ''), 'VAT_OUTPUT'),
lookup_code,
COALESCE(NULLIF(meta_json->>'rate', '')::float8, NULLIF(extra_value, '')::float8, 11)
FROM public.t_lookup
WHERE LOWER(category) = 'tax_code'
  AND COALESCE(is_active, TRUE) = TRUE
  AND COALESCE(NULLIF(meta_json->>'rate', '')::float8, NULLIF(extra_value, '')::float8, 0) > 0
ORDER BY COALESCE(sort_order, 10) ASC, lookup_id ASC
LIMIT 1
`).Scan(&mk, &lc, &rate)
	if err == nil {
		if strings.TrimSpace(mk) != "" {
			mappingKey = strings.ToUpper(strings.TrimSpace(mk))
		}
		if strings.TrimSpace(lc) != "" {
			taxCode = strings.ToUpper(strings.TrimSpace(lc))
		}
		if rate >= 0 {
			taxRate = rate
		}
	}
	return mappingKey, taxCode, taxRate
}

// accResolveAccountWithFallbackTx mencari akun COA berdasarkan mappingKey utama (dari t_lookup),
// lalu otomatis fallback ke fallbackKey bila mapping spesifik belum dikonfigurasi di t_acc_mapping.
func accResolveAccountWithFallbackTx(ctx context.Context, tx pgx.Tx, entityID int64, outletID *int64, primaryKey, fallbackKey, refCode string) (int64, error) {
	pKey := strings.ToUpper(strings.TrimSpace(primaryKey))
	fKey := strings.ToUpper(strings.TrimSpace(fallbackKey))
	if pKey != "" {
		if accID, err := accResolveMappedAccountTx(ctx, tx, entityID, outletID, pKey, refCode); err == nil {
			return accID, nil
		}
		if refCode != "" {
			if accID, err := accResolveMappedAccountTx(ctx, tx, entityID, outletID, pKey, ""); err == nil {
				return accID, nil
			}
		}
	}
	if fKey != "" && fKey != pKey {
		return accResolveMappedAccountTx(ctx, tx, entityID, outletID, fKey, refCode)
	}
	return accResolveMappedAccountTx(ctx, tx, entityID, outletID, pKey, refCode)
}
