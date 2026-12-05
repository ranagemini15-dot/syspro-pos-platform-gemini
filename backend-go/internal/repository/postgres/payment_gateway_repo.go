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

	"syspro-pos/backend/internal/domain"
)

type PaymentGatewayRepository struct {
	pool *pgxpool.Pool
}

func NewPaymentGatewayRepository(pool *pgxpool.Pool) *PaymentGatewayRepository {
	return &PaymentGatewayRepository{pool: pool}
}

func defaultPGConfig(tenantID int64, outletID *int64) *domain.PaymentGatewayConfig {
	if tenantID <= 0 {
		tenantID = 1
	}
	return &domain.PaymentGatewayConfig{
		TenantID:                     tenantID,
		OutletID:                     outletID,
		IsEnabled:                    false,
		Provider:                     domain.PGProviderSimulator,
		Environment:                  domain.PGEnvSandbox,
		ChannelModes:                 domain.NormalizeChannelModes(nil),
		ExpiryMinutes:                15,
		AutoFinalize:                 true,
		AllowSupervisorLocalFallback: true,
	}
}

func (r *PaymentGatewayRepository) GetEffectiveConfig(ctx context.Context, tenantID int64, outletID *int64) (*domain.PaymentGatewayConfig, error) {
	if tenantID <= 0 {
		tenantID = 1
	}
	var oid int64
	if outletID != nil && *outletID > 0 {
		oid = *outletID
	}

	const q = `
SELECT
config_id, tenant_id, outlet_id, is_enabled, provider, environment,
merchant_id, client_key, server_key_enc, webhook_secret_enc,
channel_modes, expiry_minutes, auto_finalize,
allow_supervisor_local_fallback, updated_by, updated_at
FROM public.t_payment_gateway_config
WHERE tenant_id = $1
  AND (COALESCE(outlet_id, 0) = $2 OR outlet_id IS NULL)
ORDER BY CASE WHEN COALESCE(outlet_id, 0) = $2 AND $2 > 0 THEN 0 ELSE 1 END ASC
LIMIT 1
`
	var cfg domain.PaymentGatewayConfig
	var rawModes []byte
	err := r.pool.QueryRow(ctx, q, tenantID, oid).Scan(
		&cfg.ConfigID, &cfg.TenantID, &cfg.OutletID, &cfg.IsEnabled,
		&cfg.Provider, &cfg.Environment, &cfg.MerchantID, &cfg.ClientKey,
		&cfg.ServerKeyEnc, &cfg.WebhookSecretEnc, &rawModes,
		&cfg.ExpiryMinutes, &cfg.AutoFinalize, &cfg.AllowSupervisorLocalFallback,
		&cfg.UpdatedBy, &cfg.UpdatedAt,
	)
	if errors.Is(err, pgx.ErrNoRows) {
		return defaultPGConfig(tenantID, outletID), nil
	}
	if err != nil {
		return nil, fmt.Errorf("get payment gateway config: %w", err)
	}
	var parsed map[string]string
	_ = json.Unmarshal(rawModes, &parsed)
	cfg.ChannelModes = domain.NormalizeChannelModes(parsed)
	cfg.HasServerKey = strings.TrimSpace(cfg.ServerKeyEnc) != ""
	cfg.HasWebhookSecret = strings.TrimSpace(cfg.WebhookSecretEnc) != ""
	if cfg.ExpiryMinutes <= 0 {
		cfg.ExpiryMinutes = 15
	}
	return &cfg, nil
}

func (r *PaymentGatewayRepository) GetExactConfig(ctx context.Context, tenantID int64, outletID *int64) (*domain.PaymentGatewayConfig, error) {
	if tenantID <= 0 {
		tenantID = 1
	}
	var oid int64
	if outletID != nil && *outletID > 0 {
		oid = *outletID
	}
	const q = `
SELECT
config_id, tenant_id, outlet_id, is_enabled, provider, environment,
merchant_id, client_key, server_key_enc, webhook_secret_enc,
channel_modes, expiry_minutes, auto_finalize,
allow_supervisor_local_fallback, updated_by, updated_at
FROM public.t_payment_gateway_config
WHERE tenant_id = $1 AND COALESCE(outlet_id, 0) = $2
LIMIT 1
`
	var cfg domain.PaymentGatewayConfig
	var rawModes []byte
	err := r.pool.QueryRow(ctx, q, tenantID, oid).Scan(
		&cfg.ConfigID, &cfg.TenantID, &cfg.OutletID, &cfg.IsEnabled,
		&cfg.Provider, &cfg.Environment, &cfg.MerchantID, &cfg.ClientKey,
		&cfg.ServerKeyEnc, &cfg.WebhookSecretEnc, &rawModes,
		&cfg.ExpiryMinutes, &cfg.AutoFinalize, &cfg.AllowSupervisorLocalFallback,
		&cfg.UpdatedBy, &cfg.UpdatedAt,
	)
	if errors.Is(err, pgx.ErrNoRows) {
		return defaultPGConfig(tenantID, outletID), nil
	}
	if err != nil {
		return nil, fmt.Errorf("get exact payment gateway config: %w", err)
	}
	var parsed map[string]string
	_ = json.Unmarshal(rawModes, &parsed)
	cfg.ChannelModes = domain.NormalizeChannelModes(parsed)
	cfg.HasServerKey = strings.TrimSpace(cfg.ServerKeyEnc) != ""
	cfg.HasWebhookSecret = strings.TrimSpace(cfg.WebhookSecretEnc) != ""
	return &cfg, nil
}

func (r *PaymentGatewayRepository) UpsertConfig(
	ctx context.Context,
	tenantID int64,
	in domain.PaymentGatewayConfigInput,
	serverKeyEnc, webhookSecretEnc, actor string,
) (*domain.PaymentGatewayConfig, error) {
	if tenantID <= 0 {
		tenantID = 1
	}
	var outletPtr *int64
	if in.OutletID != nil && *in.OutletID > 0 {
		v := *in.OutletID
		outletPtr = &v
	}
	modes := domain.NormalizeChannelModes(in.ChannelModes)
	modesJSON, _ := json.Marshal(modes)
	expMin := in.ExpiryMinutes
	if expMin <= 0 || expMin > 1440 {
		expMin = 15
	}
	provider := domain.NormalizePGProvider(in.Provider)
	env := domain.NormalizePGEnvironment(in.Environment)

	var oid int64
	if outletPtr != nil {
		oid = *outletPtr
	}

	tag, err := r.pool.Exec(ctx, `
UPDATE public.t_payment_gateway_config
SET is_enabled = $3,
    provider = $4,
    environment = $5,
    merchant_id = $6,
    client_key = $7,
    server_key_enc = $8,
    webhook_secret_enc = $9,
    channel_modes = $10::jsonb,
    expiry_minutes = $11,
    auto_finalize = $12,
    allow_supervisor_local_fallback = $13,
    updated_by = $14,
    updated_at = NOW()
WHERE tenant_id = $1 AND COALESCE(outlet_id, 0) = $2
`, tenantID, oid, in.IsEnabled, provider, env,
		strings.TrimSpace(in.MerchantID), strings.TrimSpace(in.ClientKey),
		serverKeyEnc, webhookSecretEnc, string(modesJSON),
		expMin, in.AutoFinalize, in.AllowSupervisorLocalFallback, strings.TrimSpace(actor))
	if err != nil {
		return nil, fmt.Errorf("update payment gateway config: %w", err)
	}
	if tag.RowsAffected() == 0 {
		_, err = r.pool.Exec(ctx, `
INSERT INTO public.t_payment_gateway_config (
tenant_id, outlet_id, is_enabled, provider, environment,
merchant_id, client_key, server_key_enc, webhook_secret_enc,
channel_modes, expiry_minutes, auto_finalize,
allow_supervisor_local_fallback, updated_by, created_at, updated_at
) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10::jsonb, $11, $12, $13, $14, NOW(), NOW())
`, tenantID, outletPtr, in.IsEnabled, provider, env,
			strings.TrimSpace(in.MerchantID), strings.TrimSpace(in.ClientKey),
			serverKeyEnc, webhookSecretEnc, string(modesJSON),
			expMin, in.AutoFinalize, in.AllowSupervisorLocalFallback, strings.TrimSpace(actor))
		if err != nil {
			return nil, fmt.Errorf("insert payment gateway config: %w", err)
		}
	}
	return r.GetExactConfig(ctx, tenantID, outletPtr)
}

func (r *PaymentGatewayRepository) CreateIntent(ctx context.Context, it *domain.PaymentGatewayIntent, rawResp []byte) (*domain.PaymentGatewayIntent, error) {
	if len(rawResp) == 0 {
		rawResp = []byte("{}")
	}
	const q = `
INSERT INTO public.t_payment_gateway_tx (
reference_id, tenant_id, outlet_id, kode_cabang, terminal_id,
provider, environment, payment_method, channel, amount, currency,
status, provider_tx_id, qr_string, payment_url, va_number,
customer_name, customer_phone, expires_at, raw_response, created_by
) VALUES (
$1, $2, $3, $4, $5,
$6, $7, $8, $9, $10, $11,
$12, $13, $14, $15, $16,
$17, $18, $19, $20::jsonb, $21
)
RETURNING intent_id, created_at, updated_at
`
	err := r.pool.QueryRow(ctx, q,
		it.ReferenceID, it.TenantID, it.OutletID, it.KodeCabang, it.TerminalID,
		it.Provider, it.Environment, it.PaymentMethod, it.Channel, it.Amount, it.Currency,
		it.Status, it.ProviderTxID, it.QRString, it.PaymentURL, it.VANumber,
		it.CustomerName, it.CustomerPhone, it.ExpiresAt, string(rawResp), it.CreatedBy,
	).Scan(&it.IntentID, &it.CreatedAt, &it.UpdatedAt)
	if err != nil {
		return nil, fmt.Errorf("insert payment gateway tx: %w", err)
	}
	return it, nil
}

func (r *PaymentGatewayRepository) GetIntentByRef(ctx context.Context, referenceID string) (*domain.PaymentGatewayIntent, error) {
	const q = `
SELECT
intent_id, reference_id, tenant_id, outlet_id, kode_cabang, terminal_id,
kode_penjualan, provider, environment, payment_method, channel,
amount::float8, currency, status, provider_tx_id, qr_string,
payment_url, va_number, customer_name, customer_phone,
expires_at, paid_at, created_by, created_at, updated_at
FROM public.t_payment_gateway_tx
WHERE reference_id = $1
LIMIT 1
`
	var it domain.PaymentGatewayIntent
	err := r.pool.QueryRow(ctx, q, strings.TrimSpace(referenceID)).Scan(
		&it.IntentID, &it.ReferenceID, &it.TenantID, &it.OutletID, &it.KodeCabang, &it.TerminalID,
		&it.KodePenjualan, &it.Provider, &it.Environment, &it.PaymentMethod, &it.Channel,
		&it.Amount, &it.Currency, &it.Status, &it.ProviderTxID, &it.QRString,
		&it.PaymentURL, &it.VANumber, &it.CustomerName, &it.CustomerPhone,
		&it.ExpiresAt, &it.PaidAt, &it.CreatedBy, &it.CreatedAt, &it.UpdatedAt,
	)
	if errors.Is(err, pgx.ErrNoRows) {
		return nil, domain.ErrNotFound
	}
	if err != nil {
		return nil, fmt.Errorf("get payment gateway tx: %w", err)
	}
	return &it, nil
}

func (r *PaymentGatewayRepository) UpdateIntentStatus(
	ctx context.Context,
	referenceID, status, providerTxID string,
	paidAt *time.Time,
	rawWebhook []byte,
) (*domain.PaymentGatewayIntent, error) {
	if len(rawWebhook) == 0 {
		rawWebhook = []byte("{}")
	}
	_, err := r.pool.Exec(ctx, `
UPDATE public.t_payment_gateway_tx
SET status = CASE WHEN status = 'PAID' AND $2 IN ('PENDING', 'EXPIRED', 'CANCELLED') THEN status ELSE $2 END,
    provider_tx_id = CASE WHEN $3 <> '' THEN $3 ELSE provider_tx_id END,
    paid_at = COALESCE(paid_at, $4),
    raw_webhook = CASE WHEN $5::text <> '{}' THEN $5::jsonb ELSE raw_webhook END,
    updated_at = NOW()
WHERE reference_id = $1
`, strings.TrimSpace(referenceID), strings.ToUpper(strings.TrimSpace(status)),
		strings.TrimSpace(providerTxID), paidAt, string(rawWebhook))
	if err != nil {
		return nil, fmt.Errorf("update payment gateway status: %w", err)
	}
	return r.GetIntentByRef(ctx, referenceID)
}

func (r *PaymentGatewayRepository) LinkIntentToSale(ctx context.Context, referenceID, kodePenjualan string) (*domain.PaymentGatewayIntent, error) {
	_, err := r.pool.Exec(ctx, `
UPDATE public.t_payment_gateway_tx
SET kode_penjualan = $2,
    updated_at = NOW()
WHERE reference_id = $1
`, strings.TrimSpace(referenceID), strings.TrimSpace(kodePenjualan))
	if err != nil {
		return nil, fmt.Errorf("link payment gateway tx to sale: %w", err)
	}
	return r.GetIntentByRef(ctx, referenceID)
}

func (r *PaymentGatewayRepository) ListTransactions(ctx context.Context, f domain.PaymentGatewayTxFilter) ([]domain.PaymentGatewayIntent, error) {
	limit := f.Limit
	if limit <= 0 || limit > 300 {
		limit = 100
	}
	const q = `
SELECT
intent_id, reference_id, tenant_id, outlet_id, kode_cabang, terminal_id,
kode_penjualan, provider, environment, payment_method, channel,
amount::float8, currency, status, provider_tx_id, qr_string,
payment_url, va_number, customer_name, customer_phone,
expires_at, paid_at, created_by, created_at, updated_at
FROM public.t_payment_gateway_tx
WHERE ($1 = '' OR kode_cabang = $1)
  AND ($2 = '' OR status = UPPER($2))
  AND ($3 = '' OR provider = UPPER($3))
  AND ($4 = '' OR (created_at AT TIME ZONE 'Asia/Jakarta')::date >= $4::date)
  AND ($5 = '' OR (created_at AT TIME ZONE 'Asia/Jakarta')::date <= $5::date)
ORDER BY created_at DESC, intent_id DESC
LIMIT $6
`
	rows, err := r.pool.Query(ctx, q,
		strings.TrimSpace(f.KodeCabang),
		strings.TrimSpace(f.Status),
		strings.TrimSpace(f.Provider),
		strings.TrimSpace(f.StartDate),
		strings.TrimSpace(f.EndDate),
		limit,
	)
	if err != nil {
		return nil, fmt.Errorf("list payment gateway tx: %w", err)
	}
	defer rows.Close()

	items := make([]domain.PaymentGatewayIntent, 0)
	for rows.Next() {
		var it domain.PaymentGatewayIntent
		if err := rows.Scan(
			&it.IntentID, &it.ReferenceID, &it.TenantID, &it.OutletID, &it.KodeCabang, &it.TerminalID,
			&it.KodePenjualan, &it.Provider, &it.Environment, &it.PaymentMethod, &it.Channel,
			&it.Amount, &it.Currency, &it.Status, &it.ProviderTxID, &it.QRString,
			&it.PaymentURL, &it.VANumber, &it.CustomerName, &it.CustomerPhone,
			&it.ExpiresAt, &it.PaidAt, &it.CreatedBy, &it.CreatedAt, &it.UpdatedAt,
		); err != nil {
			return nil, err
		}
		items = append(items, it)
	}
	return items, rows.Err()
}
