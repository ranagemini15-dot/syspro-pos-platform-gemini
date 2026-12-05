package gateway

import (
	"context"
	"fmt"
	"net/http"
	"strings"
	"time"

	"syspro-pos/backend/internal/domain"
)

type Credentials struct {
	Environment   string
	MerchantID    string
	ClientKey     string
	ServerKey     string
	WebhookSecret string
}

type ChargeRequest struct {
	ReferenceID   string
	PaymentMethod string
	Channel       string
	Amount        float64
	Currency      string
	CustomerName  string
	CustomerPhone string
	ExpiryMinutes int
}

type ChargeResult struct {
	ProviderTxID string
	Status       string
	QRString     string
	PaymentURL   string
	VANumber     string
	ExpiresAt    *time.Time
	RawJSON      []byte
}

type StatusResult struct {
	ProviderTxID string
	Status       string
	PaidAt       *time.Time
	RawJSON      []byte
}

type WebhookEvent struct {
	ReferenceID  string
	ProviderTxID string
	Status       string
	Amount       float64
	PaidAt       *time.Time
	RawJSON      []byte
}

type Provider interface {
	Name() string
	TestCredentials(ctx context.Context, creds Credentials) (string, error)
	CreateCharge(ctx context.Context, creds Credentials, req ChargeRequest) (*ChargeResult, error)
	CheckStatus(ctx context.Context, creds Credentials, referenceID, providerTxID, paymentMethod string) (*StatusResult, error)
	CancelCharge(ctx context.Context, creds Credentials, referenceID, providerTxID, paymentMethod string) error
	VerifyWebhook(headers http.Header, body []byte, creds Credentials) (*WebhookEvent, error)
}

func NewProvider(name string) (Provider, error) {
	switch strings.ToUpper(strings.TrimSpace(name)) {
	case domain.PGProviderSimulator, "":
		return NewSimulatorProvider(), nil
	case domain.PGProviderMidtrans:
		return NewMidtransProvider(), nil
	case domain.PGProviderXendit:
		return NewXenditProvider(), nil
	default:
		return nil, fmt.Errorf("%w: provider payment gateway %q belum didukung", domain.ErrInvalidInput, name)
	}
}
