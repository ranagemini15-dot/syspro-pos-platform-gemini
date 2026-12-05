package domain

import (
	"context"
	"strings"
	"time"
)

const (
	PGProviderSimulator = "SIMULATOR"
	PGProviderMidtrans  = "MIDTRANS"
	PGProviderXendit    = "XENDIT"

	PGEnvSandbox    = "SANDBOX"
	PGEnvProduction = "PRODUCTION"

	PGModeLocal   = "LOCAL"
	PGModeGateway = "GATEWAY"

	PGStatusPending   = "PENDING"
	PGStatusPaid      = "PAID"
	PGStatusExpired   = "EXPIRED"
	PGStatusCancelled = "CANCELLED"
	PGStatusFailed    = "FAILED"
	PGStatusRefunded  = "REFUNDED"
)

var SupportedGatewayMethods = []string{"qris", "credit_card", "debit_card", "ewallet"}

func NormalizeChannelModes(in map[string]string) map[string]string {
	out := map[string]string{
		"qris":        PGModeLocal,
		"credit_card": PGModeLocal,
		"debit_card":  PGModeLocal,
		"ewallet":     PGModeLocal,
	}
	for _, k := range SupportedGatewayMethods {
		if v, ok := in[k]; ok && strings.EqualFold(strings.TrimSpace(v), PGModeGateway) {
			out[k] = PGModeGateway
		}
	}
	return out
}

func NormalizePGProvider(raw string) string {
	switch strings.ToUpper(strings.TrimSpace(raw)) {
	case PGProviderMidtrans:
		return PGProviderMidtrans
	case PGProviderXendit:
		return PGProviderXendit
	default:
		return PGProviderSimulator
	}
}

func NormalizePGEnvironment(raw string) string {
	if strings.EqualFold(strings.TrimSpace(raw), PGEnvProduction) || strings.EqualFold(strings.TrimSpace(raw), "PROD") {
		return PGEnvProduction
	}
	return PGEnvSandbox
}

type PaymentGatewayConfig struct {
	ConfigID                     int64             `json:"config_id"`
	TenantID                     int64             `json:"tenant_id"`
	OutletID                     *int64            `json:"outlet_id,omitempty"`
	IsEnabled                    bool              `json:"is_enabled"`
	Provider                     string            `json:"provider"`
	Environment                  string            `json:"environment"`
	MerchantID                   string            `json:"merchant_id"`
	ClientKey                    string            `json:"client_key"`
	ServerKeyEnc                 string            `json:"-"`
	WebhookSecretEnc             string            `json:"-"`
	HasServerKey                 bool              `json:"has_server_key"`
	HasWebhookSecret             bool              `json:"has_webhook_secret"`
	ChannelModes                 map[string]string `json:"channel_modes"`
	ExpiryMinutes                int               `json:"expiry_minutes"`
	AutoFinalize                 bool              `json:"auto_finalize"`
	AllowSupervisorLocalFallback bool              `json:"allow_supervisor_local_fallback"`
	WebhookURLHint               string            `json:"webhook_url_hint,omitempty"`
	UpdatedBy                    string            `json:"updated_by,omitempty"`
	UpdatedAt                    *time.Time        `json:"updated_at,omitempty"`
}

type PaymentGatewayConfigInput struct {
	OutletID                     *int64            `json:"outlet_id"`
	IsEnabled                    bool              `json:"is_enabled"`
	Provider                     string            `json:"provider"`
	Environment                  string            `json:"environment"`
	MerchantID                   string            `json:"merchant_id"`
	ClientKey                    string            `json:"client_key"`
	ServerKey                    string            `json:"server_key"`
	WebhookSecret                string            `json:"webhook_secret"`
	ClearServerKey               bool              `json:"clear_server_key"`
	ClearWebhookSecret           bool              `json:"clear_webhook_secret"`
	ChannelModes                 map[string]string `json:"channel_modes"`
	ExpiryMinutes                int               `json:"expiry_minutes"`
	AutoFinalize                 bool              `json:"auto_finalize"`
	AllowSupervisorLocalFallback bool              `json:"allow_supervisor_local_fallback"`
}

type PaymentGatewayRouting struct {
	Enabled                      bool              `json:"enabled"`
	Provider                     string            `json:"provider"`
	Environment                  string            `json:"environment"`
	ExpiryMinutes                int               `json:"expiry_minutes"`
	AutoFinalize                 bool              `json:"auto_finalize"`
	AllowSupervisorLocalFallback bool              `json:"allow_supervisor_local_fallback"`
	ChannelModes                 map[string]string `json:"channel_modes"`
}

func (r PaymentGatewayRouting) EffectiveMode(methodKey string) string {
	if !r.Enabled {
		return PGModeLocal
	}
	key := strings.ToLower(strings.TrimSpace(methodKey))
	if v, ok := r.ChannelModes[key]; ok && strings.EqualFold(v, PGModeGateway) {
		return PGModeGateway
	}
	return PGModeLocal
}

type PaymentGatewayIntent struct {
	IntentID      int64      `json:"intent_id"`
	ReferenceID   string     `json:"reference_id"`
	TenantID      int64      `json:"tenant_id"`
	OutletID      *int64     `json:"outlet_id,omitempty"`
	KodeCabang    string     `json:"kode_cabang"`
	TerminalID    string     `json:"terminal_id"`
	KodePenjualan *string    `json:"kode_penjualan,omitempty"`
	Provider      string     `json:"provider"`
	Environment   string     `json:"environment"`
	PaymentMethod string     `json:"payment_method"`
	Channel       string     `json:"channel"`
	Amount        float64    `json:"amount"`
	Currency      string     `json:"currency"`
	Status        string     `json:"status"`
	ProviderTxID  string     `json:"provider_tx_id,omitempty"`
	QRString      string     `json:"qr_string,omitempty"`
	PaymentURL    string     `json:"payment_url,omitempty"`
	VANumber      string     `json:"va_number,omitempty"`
	CustomerName  string     `json:"customer_name,omitempty"`
	CustomerPhone string     `json:"customer_phone,omitempty"`
	ExpiresAt     *time.Time `json:"expires_at,omitempty"`
	PaidAt        *time.Time `json:"paid_at,omitempty"`
	CreatedBy     string     `json:"created_by,omitempty"`
	CreatedAt     time.Time  `json:"created_at"`
	UpdatedAt     time.Time  `json:"updated_at"`
}

type CreatePaymentIntentInput struct {
	OutletID      *int64  `json:"outlet_id"`
	KodeCabang    string  `json:"kode_cabang"`
	TerminalID    string  `json:"terminal_id"`
	PaymentMethod string  `json:"payment_method" binding:"required"`
	Channel       string  `json:"channel"`
	Amount        float64 `json:"amount" binding:"required,gt=0"`
	CustomerName  string  `json:"customer_name"`
	CustomerPhone string  `json:"customer_phone"`
}

type PaymentGatewayTxFilter struct {
	StartDate  string
	EndDate    string
	KodeCabang string
	Status     string
	Provider   string
	Limit      int
}

type PaymentGatewayRepository interface {
	GetEffectiveConfig(ctx context.Context, tenantID int64, outletID *int64) (*PaymentGatewayConfig, error)
	GetExactConfig(ctx context.Context, tenantID int64, outletID *int64) (*PaymentGatewayConfig, error)
	UpsertConfig(ctx context.Context, tenantID int64, in PaymentGatewayConfigInput, serverKeyEnc, webhookSecretEnc, actor string) (*PaymentGatewayConfig, error)
	CreateIntent(ctx context.Context, it *PaymentGatewayIntent, rawResp []byte) (*PaymentGatewayIntent, error)
	GetIntentByRef(ctx context.Context, referenceID string) (*PaymentGatewayIntent, error)
	UpdateIntentStatus(ctx context.Context, referenceID, status, providerTxID string, paidAt *time.Time, rawWebhook []byte) (*PaymentGatewayIntent, error)
	LinkIntentToSale(ctx context.Context, referenceID, kodePenjualan string) (*PaymentGatewayIntent, error)
	ListTransactions(ctx context.Context, f PaymentGatewayTxFilter) ([]PaymentGatewayIntent, error)
}
