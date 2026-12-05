package gateway

import (
	"context"
	"encoding/json"
	"fmt"
	"net/http"
	"strings"
	"time"

	"syspro-pos/backend/internal/domain"
)

type SimulatorProvider struct{}

func NewSimulatorProvider() *SimulatorProvider { return &SimulatorProvider{} }

func (p *SimulatorProvider) Name() string { return domain.PGProviderSimulator }

func (p *SimulatorProvider) TestCredentials(_ context.Context, _ Credentials) (string, error) {
	return "Sandbox Simulator aktif — siap menerima simulasi transaksi QRIS, Kartu Kredit/Debit, dan E-Wallet.", nil
}

func (p *SimulatorProvider) CreateCharge(_ context.Context, _ Credentials, req ChargeRequest) (*ChargeResult, error) {
	expMin := req.ExpiryMinutes
	if expMin <= 0 {
		expMin = 15
	}
	expiresAt := time.Now().Add(time.Duration(expMin) * time.Minute)
	txID := "SIM-" + req.ReferenceID

	var qrString, paymentURL, vaNum string
	switch strings.ToLower(strings.TrimSpace(req.PaymentMethod)) {
	case "qris":
		qrString = fmt.Sprintf("00020101021226360016ID.SYSPRO.SIM0112%s52045411530336054%.0f5802ID5910SYSPRO SIM6007BANDUNG6304ABCD", req.ReferenceID, req.Amount)
	case "ewallet":
		qrString = fmt.Sprintf("https://sandbox.syspropos.local/ewallet/%s?amount=%.0f", req.ReferenceID, req.Amount)
		paymentURL = qrString
	default:
		paymentURL = fmt.Sprintf("https://sandbox.syspropos.local/checkout/%s?method=%s&amount=%.0f", req.ReferenceID, req.PaymentMethod, req.Amount)
		qrString = paymentURL
		vaNum = "SIM-EDC-" + req.ReferenceID[maxInt(0, len(req.ReferenceID)-6):]
	}

	raw, _ := json.Marshal(map[string]any{
		"simulator":      true,
		"reference_id":   req.ReferenceID,
		"provider_tx_id": txID,
		"payment_method": req.PaymentMethod,
		"amount":         req.Amount,
		"status":         domain.PGStatusPending,
		"expires_at":     expiresAt.Format(time.RFC3339),
	})

	return &ChargeResult{
		ProviderTxID: txID,
		Status:       domain.PGStatusPending,
		QRString:     qrString,
		PaymentURL:   paymentURL,
		VANumber:     vaNum,
		ExpiresAt:    &expiresAt,
		RawJSON:      raw,
	}, nil
}

func (p *SimulatorProvider) CheckStatus(_ context.Context, _ Credentials, _ string, providerTxID, _ string) (*StatusResult, error) {
	return &StatusResult{
		ProviderTxID: providerTxID,
		Status:       domain.PGStatusPending,
		RawJSON:      []byte(`{"simulator":true}`),
	}, nil
}

func (p *SimulatorProvider) CancelCharge(_ context.Context, _ Credentials, _, _, _ string) error {
	return nil
}

func (p *SimulatorProvider) VerifyWebhook(headers http.Header, body []byte, creds Credentials) (*WebhookEvent, error) {
	if secret := strings.TrimSpace(creds.WebhookSecret); secret != "" {
		if strings.TrimSpace(headers.Get("X-Simulator-Token")) != secret {
			return nil, fmt.Errorf("%w: token webhook simulator tidak cocok", domain.ErrForbidden)
		}
	}
	var payload struct {
		ReferenceID  string  `json:"reference_id"`
		ProviderTxID string  `json:"provider_tx_id"`
		Status       string  `json:"status"`
		Amount       float64 `json:"amount"`
	}
	if err := json.Unmarshal(body, &payload); err != nil {
		return nil, fmt.Errorf("%w: payload webhook simulator tidak valid", domain.ErrInvalidInput)
	}
	if strings.TrimSpace(payload.ReferenceID) == "" {
		return nil, fmt.Errorf("%w: reference_id wajib diisi", domain.ErrInvalidInput)
	}
	st := strings.ToUpper(strings.TrimSpace(payload.Status))
	if st == "" {
		st = domain.PGStatusPaid
	}
	var paidAt *time.Time
	if st == domain.PGStatusPaid {
		now := time.Now()
		paidAt = &now
	}
	return &WebhookEvent{
		ReferenceID:  strings.TrimSpace(payload.ReferenceID),
		ProviderTxID: strings.TrimSpace(payload.ProviderTxID),
		Status:       st,
		Amount:       payload.Amount,
		PaidAt:       paidAt,
		RawJSON:      body,
	}, nil
}

func maxInt(a, b int) int {
	if a > b {
		return a
	}
	return b
}
