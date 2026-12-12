package postgres

import (
	"context"
	"errors"
	"fmt"
	"strings"
	"time"

	"github.com/jackc/pgx/v5"

	"syspro-pos/backend/internal/domain"
)

func (r *AccountingRepository) ListCurrencies(ctx context.Context, includeInactive bool) ([]domain.FinCurrency, error) {
	rows, err := r.pool.Query(ctx, `
SELECT currency_code, currency_name, symbol, decimal_places, is_base_currency, is_active, updated_at
FROM public.t_acc_currency
WHERE ($1::boolean = TRUE OR is_active = TRUE)
ORDER BY is_base_currency DESC, currency_code ASC
`, includeInactive)
	if err != nil {
		return nil, fmt.Errorf("list currencies: %w", err)
	}
	defer rows.Close()

	out := make([]domain.FinCurrency, 0)
	for rows.Next() {
		var c domain.FinCurrency
		if err := rows.Scan(&c.CurrencyCode, &c.CurrencyName, &c.Symbol, &c.DecimalPlaces, &c.IsBaseCurrency, &c.IsActive, &c.UpdatedAt); err != nil {
			return nil, err
		}
		out = append(out, c)
	}
	return out, rows.Err()
}

func (r *AccountingRepository) UpsertCurrency(ctx context.Context, in domain.FinCurrencyUpsertInput) (*domain.FinCurrency, error) {
	code := strings.ToUpper(strings.TrimSpace(in.CurrencyCode))
	if len(code) != 3 {
		return nil, fmt.Errorf("%w: currency_code wajib 3 huruf ISO (contoh: IDR, USD, SGD)", domain.ErrInvalidInput)
	}
	name := strings.TrimSpace(in.CurrencyName)
	sym := strings.TrimSpace(in.Symbol)
	if name == "" || sym == "" {
		return nil, fmt.Errorf("%w: currency_name dan symbol wajib diisi", domain.ErrInvalidInput)
	}
	dec := in.DecimalPlaces
	if dec < 0 || dec > 4 {
		dec = 2
	}
	isBase := in.IsBaseCurrency
	if code == "IDR" {
		isBase = true
	}

	var out domain.FinCurrency
	err := r.pool.QueryRow(ctx, `
INSERT INTO public.t_acc_currency (currency_code, currency_name, symbol, decimal_places, is_base_currency, is_active, updated_at)
VALUES ($1, $2, $3, $4, $5, $6, NOW())
ON CONFLICT (currency_code) DO UPDATE SET
currency_name = EXCLUDED.currency_name,
symbol = EXCLUDED.symbol,
decimal_places = EXCLUDED.decimal_places,
is_active = EXCLUDED.is_active,
updated_at = NOW()
RETURNING currency_code, currency_name, symbol, decimal_places, is_base_currency, is_active, updated_at
`, code, name, sym, dec, isBase, in.IsActive).Scan(
		&out.CurrencyCode, &out.CurrencyName, &out.Symbol, &out.DecimalPlaces, &out.IsBaseCurrency, &out.IsActive, &out.UpdatedAt,
	)
	if err != nil {
		return nil, fmt.Errorf("upsert currency: %w", err)
	}
	return &out, nil
}

func (r *AccountingRepository) ListExchangeRates(
	ctx context.Context,
	tenantID *int64,
	entityID int64,
	fromCurrency, rateType string,
	limit int,
) ([]domain.FinExchangeRate, error) {
	_, entID, err := r.ResolveEntityContext(ctx, tenantID, entityID)
	if err != nil {
		return nil, err
	}
	if limit <= 0 || limit > 500 {
		limit = 100
	}
	fc := strings.ToUpper(strings.TrimSpace(fromCurrency))
	rt := strings.ToUpper(strings.TrimSpace(rateType))

	rows, err := r.pool.Query(ctx, `
SELECT rate_id, tenant_id, entity_id, from_currency, to_currency, rate_type,
       TO_CHAR(effective_date, 'YYYY-MM-DD'), rate::float8, source_note, created_by, updated_at
FROM public.t_acc_exchange_rate
WHERE entity_id = $1
  AND ($2 = '' OR from_currency = $2)
  AND ($3 = '' OR rate_type = $3)
ORDER BY effective_date DESC, from_currency ASC, rate_id DESC
LIMIT $4
`, entID, fc, rt, limit)
	if err != nil {
		return nil, fmt.Errorf("list exchange rates: %w", err)
	}
	defer rows.Close()

	out := make([]domain.FinExchangeRate, 0)
	for rows.Next() {
		var er domain.FinExchangeRate
		if err := rows.Scan(
			&er.RateID, &er.TenantID, &er.EntityID, &er.FromCurrency, &er.ToCurrency,
			&er.RateType, &er.EffectiveDate, &er.Rate, &er.SourceNote, &er.CreatedBy, &er.UpdatedAt,
		); err != nil {
			return nil, err
		}
		out = append(out, er)
	}
	return out, rows.Err()
}

func (r *AccountingRepository) UpsertExchangeRate(
	ctx context.Context,
	tenantID *int64,
	in domain.FinExchangeRateUpsertInput,
	actor string,
) (*domain.FinExchangeRate, error) {
	tID, entID, err := r.ResolveEntityContext(ctx, tenantID, in.EntityID)
	if err != nil {
		return nil, err
	}
	fc := strings.ToUpper(strings.TrimSpace(in.FromCurrency))
	tc := strings.ToUpper(strings.TrimSpace(in.ToCurrency))
	if tc == "" {
		tc = "IDR"
	}
	if fc == "" || fc == tc {
		return nil, fmt.Errorf("%w: from_currency tidak boleh kosong atau sama dengan %s", domain.ErrInvalidInput, tc)
	}
	rt := strings.ToUpper(strings.TrimSpace(in.RateType))
	if rt == "" {
		rt = "TRANSACTION"
	}
	if rt != "TRANSACTION" && rt != "BI_MIDDLE" && rt != "TAX_KMK" {
		return nil, fmt.Errorf("%w: rate_type harus TRANSACTION, BI_MIDDLE, atau TAX_KMK", domain.ErrInvalidInput)
	}
	eff := strings.TrimSpace(in.EffectiveDate)
	if _, err := time.Parse("2006-01-02", eff); err != nil {
		return nil, fmt.Errorf("%w: format effective_date harus YYYY-MM-DD", domain.ErrInvalidInput)
	}
	if in.Rate <= 0 {
		return nil, fmt.Errorf("%w: nilai kurs harus lebih besar dari 0", domain.ErrInvalidInput)
	}

	var out domain.FinExchangeRate
	err = r.pool.QueryRow(ctx, `
INSERT INTO public.t_acc_exchange_rate (
tenant_id, entity_id, from_currency, to_currency, rate_type, effective_date, rate, source_note, created_by, updated_at
)
VALUES ($1, $2, $3, $4, $5, $6::date, $7, NULLIF($8, ''), $9, NOW())
ON CONFLICT (entity_id, from_currency, to_currency, rate_type, effective_date) DO UPDATE SET
rate = EXCLUDED.rate,
source_note = EXCLUDED.source_note,
created_by = EXCLUDED.created_by,
updated_at = NOW()
RETURNING rate_id, tenant_id, entity_id, from_currency, to_currency, rate_type,
          TO_CHAR(effective_date, 'YYYY-MM-DD'), rate::float8, source_note, created_by, updated_at
`, tID, entID, fc, tc, rt, eff, in.Rate, strings.TrimSpace(in.SourceNote), actor).Scan(
		&out.RateID, &out.TenantID, &out.EntityID, &out.FromCurrency, &out.ToCurrency,
		&out.RateType, &out.EffectiveDate, &out.Rate, &out.SourceNote, &out.CreatedBy, &out.UpdatedAt,
	)
	if err != nil {
		return nil, fmt.Errorf("upsert exchange rate: %w", err)
	}
	return &out, nil
}

func (r *AccountingRepository) ResolveExchangeRate(
	ctx context.Context,
	tenantID *int64,
	entityID int64,
	fromCurrency, rateType, targetDate string,
) (*domain.FinResolvedRate, error) {
	_, entID, err := r.ResolveEntityContext(ctx, tenantID, entityID)
	if err != nil {
		return nil, err
	}
	fc := strings.ToUpper(strings.TrimSpace(fromCurrency))
	if fc == "" || fc == "IDR" {
		return &domain.FinResolvedRate{
			FromCurrency:  "IDR",
			ToCurrency:    "IDR",
			RateType:      "TRANSACTION",
			EffectiveDate: targetDate,
			Rate:          1,
		}, nil
	}
	rt := strings.ToUpper(strings.TrimSpace(rateType))
	if rt == "" {
		rt = "TRANSACTION"
	}
	dt := strings.TrimSpace(targetDate)
	if _, err := time.Parse("2006-01-02", dt); err != nil {
		dt = time.Now().Format("2006-01-02")
	}

	var rate float64
	var effDate string
	err = r.pool.QueryRow(ctx, `
SELECT rate::float8, TO_CHAR(effective_date, 'YYYY-MM-DD')
FROM public.t_acc_exchange_rate
WHERE entity_id = $1 AND from_currency = $2 AND to_currency = 'IDR'
  AND rate_type = $3 AND effective_date <= $4::date
ORDER BY effective_date DESC, rate_id DESC
LIMIT 1
`, entID, fc, rt, dt).Scan(&rate, &effDate)
	if err != nil {
		if errors.Is(err, pgx.ErrNoRows) {
			return nil, fmt.Errorf("%w: kurs %s/IDR (%s) untuk tanggal <= %s belum diinput", domain.ErrNotFound, fc, rt, dt)
		}
		return nil, err
	}
	return &domain.FinResolvedRate{
		FromCurrency:  fc,
		ToCurrency:    "IDR",
		RateType:      rt,
		EffectiveDate: effDate,
		Rate:          rate,
	}, nil
}

func finResolveRateTx(ctx context.Context, tx pgx.Tx, entityID int64, currencyCode, targetDate string, providedRate float64) (string, float64, error) {
	cc := strings.ToUpper(strings.TrimSpace(currencyCode))
	if cc == "" || cc == "IDR" {
		return "IDR", 1, nil
	}
	if providedRate > 0 {
		return cc, providedRate, nil
	}
	var rate float64
	err := tx.QueryRow(ctx, `
SELECT rate::float8
FROM public.t_acc_exchange_rate
WHERE entity_id = $1 AND from_currency = $2 AND to_currency = 'IDR'
  AND effective_date <= $3::date
ORDER BY CASE rate_type WHEN 'TRANSACTION' THEN 1 WHEN 'BI_MIDDLE' THEN 2 ELSE 3 END,
         effective_date DESC, rate_id DESC
LIMIT 1
`, entityID, cc, targetDate).Scan(&rate)
	if err != nil {
		if errors.Is(err, pgx.ErrNoRows) {
			return cc, 0, fmt.Errorf("%w: kurs %s/IDR pada %s belum tersedia, silakan input kurs atau isi exchange_rate manual", domain.ErrInvalidInput, cc, targetDate)
		}
		return cc, 0, err
	}
	return cc, rate, nil
}
