package gateway

import (
	"bytes"
	"context"
	"crypto/subtle"
	"encoding/base64"
	"encoding/json"
	"fmt"
	"io"
	"math"
	"net/http"
	"strings"
	"time"

	"syspro-pos/backend/internal/domain"
)

type XenditProvider struct {
	client *http.Client
}

func NewXenditProvider() *XenditProvider {
	return &XenditProvider{
		client: &http.Client{Timeout: 20 * time.Second},
	}
}

func (p *XenditProvider) Name() string { return domain.PGProviderXendit }

func (p *XenditProvider) authHeader(apiKey string) string {
	return "Basic " + base64.StdEncoding.EncodeToString([]byte(strings.TrimSpace(apiKey)+":"))
}

func mapXenditStatus(raw string) string {
	switch strings.ToUpper(strings.TrimSpace(raw)) {
	case "PAID", "SETTLED", "SUCCEEDED", "COMPLETED":
		return domain.PGStatusPaid
	case "EXPIRED":
		return domain.PGStatusExpired
	case "VOIDED", "CANCELLED", "CANCELED", "INACTIVE":
		return domain.PGStatusCancelled
	case "PENDING", "ACTIVE":
		return domain.PGStatusPending
	default:
		return domain.PGStatusFailed
	}
}

func (p *XenditProvider) TestCredentials(ctx context.Context, creds Credentials) (string, error) {
	if strings.TrimSpace(creds.ServerKey) == "" {
		return "", fmt.Errorf("%w: Secret API Key Xendit wajib diisi", domain.ErrInvalidInput)
	}
	httpReq, err := http.NewRequestWithContext(ctx, http.MethodGet, "https://api.xendit.co/balance", nil)
	if err != nil {
		return "", err
	}
	httpReq.Header.Set("Authorization", p.authHeader(creds.ServerKey))
	resp, err := p.client.Do(httpReq)
	if err != nil {
		return "", fmt.Errorf("gagal menghubungi Xendit API: %w", err)
	}
	defer resp.Body.Close()

	if resp.StatusCode == http.StatusUnauthorized || resp.StatusCode == http.StatusForbidden {
		return "", fmt.Errorf("%w: API Key Xendit ditolak (%d)", domain.ErrInvalidCredentials, resp.StatusCode)
	}
	return fmt.Sprintf("Koneksi Xendit terverifikasi (HTTP %d).", resp.StatusCode), nil
}

func (p *XenditProvider) CreateCharge(ctx context.Context, creds Credentials, req ChargeRequest) (*ChargeResult, error) {
	if strings.TrimSpace(creds.ServerKey) == "" {
		return nil, fmt.Errorf("%w: Secret API Key Xendit belum dikonfigurasi", domain.ErrInvalidInput)
	}
	expMin := req.ExpiryMinutes
	if expMin <= 0 {
		expMin = 15
	}
	amt := math.Round(req.Amount)
	expAt := time.Now().Add(time.Duration(expMin) * time.Minute)
	method := strings.ToLower(strings.TrimSpace(req.PaymentMethod))

	if method == "qris" {
		payload := map[string]any{
			"reference_id": req.ReferenceID,
			"type":         "DYNAMIC",
			"currency":     "IDR",
			"amount":       amt,
			"expires_at":   expAt.UTC().Format(time.RFC3339),
		}
		rawReq, _ := json.Marshal(payload)
		httpReq, err := http.NewRequestWithContext(ctx, http.MethodPost, "https://api.xendit.co/qr_codes", bytes.NewReader(rawReq))
		if err != nil {
			return nil, err
		}
		httpReq.Header.Set("Authorization", p.authHeader(creds.ServerKey))
		httpReq.Header.Set("api-version", "2022-07-31")
		httpReq.Header.Set("Content-Type", "application/json")

		resp, err := p.client.Do(httpReq)
		if err != nil {
			return nil, fmt.Errorf("xendit qris error: %w", err)
		}
		defer resp.Body.Close()
		body, _ := io.ReadAll(resp.Body)

		var qrRes struct {
			ID       string `json:"id"`
			QRString string `json:"qr_string"`
			Status   string `json:"status"`
			Message  string `json:"message"`
		}
		_ = json.Unmarshal(body, &qrRes)
		if resp.StatusCode >= 400 || qrRes.QRString == "" {
			return nil, fmt.Errorf("xendit menolak QRIS (%d): %s", resp.StatusCode, qrRes.Message)
		}
		return &ChargeResult{
			ProviderTxID: qrRes.ID,
			Status:       domain.PGStatusPending,
			QRString:     qrRes.QRString,
			ExpiresAt:    &expAt,
			RawJSON:      body,
		}, nil
	}

	payMethods := []string{"CREDIT_CARD"}
	switch method {
	case "debit_card":
		payMethods = []string{"CREDIT_CARD", "DD_BRI", "DD_BCA_KLIKPAY", "DD_MANDIRI"}
	case "ewallet":
		payMethods = []string{"OVO", "DANA", "SHOPEEPAY", "LINKAJA", "ASTRAPAY", "QRIS"}
	}
	invPayload := map[string]any{
		"external_id":      req.ReferenceID,
		"amount":           amt,
		"currency":         "IDR",
		"description":      fmt.Sprintf("SYSPro POS %s", req.ReferenceID),
		"invoice_duration": expMin * 60,
		"payment_methods":  payMethods,
	}
	rawReq, _ := json.Marshal(invPayload)
	httpReq, err := http.NewRequestWithContext(ctx, http.MethodPost, "https://api.xendit.co/v2/invoices", bytes.NewReader(rawReq))
	if err != nil {
		return nil, err
	}
	httpReq.Header.Set("Authorization", p.authHeader(creds.ServerKey))
	httpReq.Header.Set("Content-Type", "application/json")

	resp, err := p.client.Do(httpReq)
	if err != nil {
		return nil, fmt.Errorf("xendit invoice error: %w", err)
	}
	defer resp.Body.Close()
	body, _ := io.ReadAll(resp.Body)

	var invRes struct {
		ID         string `json:"id"`
		InvoiceURL string `json:"invoice_url"`
		Status     string `json:"status"`
		Message    string `json:"message"`
	}
	_ = json.Unmarshal(body, &invRes)
	if resp.StatusCode >= 400 || invRes.InvoiceURL == "" {
		return nil, fmt.Errorf("xendit invoice error (%d): %s", resp.StatusCode, invRes.Message)
	}
	return &ChargeResult{
		ProviderTxID: invRes.ID,
		Status:       mapXenditStatus(invRes.Status),
		QRString:     invRes.InvoiceURL,
		PaymentURL:   invRes.InvoiceURL,
		ExpiresAt:    &expAt,
		RawJSON:      body,
	}, nil
}

func (p *XenditProvider) CheckStatus(ctx context.Context, creds Credentials, referenceID, providerTxID, paymentMethod string) (*StatusResult, error) {
	if strings.EqualFold(paymentMethod, "qris") && strings.TrimSpace(providerTxID) != "" {
		url := fmt.Sprintf("https://api.xendit.co/qr_codes/%s/payments", providerTxID)
		httpReq, err := http.NewRequestWithContext(ctx, http.MethodGet, url, nil)
		if err != nil {
			return nil, err
		}
		httpReq.Header.Set("Authorization", p.authHeader(creds.ServerKey))
		httpReq.Header.Set("api-version", "2022-07-31")
		resp, err := p.client.Do(httpReq)
		if err != nil {
			return nil, err
		}
		defer resp.Body.Close()
		body, _ := io.ReadAll(resp.Body)
		var list struct {
			Data []struct {
				ID     string `json:"id"`
				Status string `json:"status"`
			} `json:"data"`
		}
		_ = json.Unmarshal(body, &list)
		for _, item := range list.Data {
			if mapXenditStatus(item.Status) == domain.PGStatusPaid {
				now := time.Now()
				return &StatusResult{ProviderTxID: item.ID, Status: domain.PGStatusPaid, PaidAt: &now, RawJSON: body}, nil
			}
		}
		return &StatusResult{ProviderTxID: providerTxID, Status: domain.PGStatusPending, RawJSON: body}, nil
	}

	url := fmt.Sprintf("https://api.xendit.co/v2/invoices?external_id=%s", referenceID)
	httpReq, err := http.NewRequestWithContext(ctx, http.MethodGet, url, nil)
	if err != nil {
		return nil, err
	}
	httpReq.Header.Set("Authorization", p.authHeader(creds.ServerKey))
	resp, err := p.client.Do(httpReq)
	if err != nil {
		return nil, err
	}
	defer resp.Body.Close()
	body, _ := io.ReadAll(resp.Body)
	var invoices []struct {
		ID     string `json:"id"`
		Status string `json:"status"`
	}
	_ = json.Unmarshal(body, &invoices)
	if len(invoices) == 0 {
		return &StatusResult{Status: domain.PGStatusPending, RawJSON: body}, nil
	}
	st := mapXenditStatus(invoices[0].Status)
	var paidAt *time.Time
	if st == domain.PGStatusPaid {
		now := time.Now()
		paidAt = &now
	}
	return &StatusResult{ProviderTxID: invoices[0].ID, Status: st, PaidAt: paidAt, RawJSON: body}, nil
}

func (p *XenditProvider) CancelCharge(ctx context.Context, creds Credentials, _, providerTxID, paymentMethod string) error {
	if strings.EqualFold(paymentMethod, "qris") || strings.TrimSpace(providerTxID) == "" {
		return nil
	}
	url := fmt.Sprintf("https://api.xendit.co/invoices/%s/expire!", providerTxID)
	httpReq, err := http.NewRequestWithContext(ctx, http.MethodPost, url, nil)
	if err != nil {
		return err
	}
	httpReq.Header.Set("Authorization", p.authHeader(creds.ServerKey))
	resp, err := p.client.Do(httpReq)
	if err != nil {
		return err
	}
	defer resp.Body.Close()
	return nil
}

func (p *XenditProvider) VerifyWebhook(headers http.Header, body []byte, creds Credentials) (*WebhookEvent, error) {
	expectedToken := strings.TrimSpace(creds.WebhookSecret)
	if expectedToken == "" {
		return nil, fmt.Errorf("%w: Xendit Webhook Verification Token belum dikonfigurasi", domain.ErrForbidden)
	}
	actualToken := strings.TrimSpace(headers.Get("X-Callback-Token"))
	if subtle.ConstantTimeCompare([]byte(expectedToken), []byte(actualToken)) != 1 {
		return nil, fmt.Errorf("%w: X-Callback-Token Xendit tidak valid", domain.ErrForbidden)
	}

	var raw struct {
		Event      string  `json:"event"`
		ExternalID string  `json:"external_id"`
		ID         string  `json:"id"`
		Status     string  `json:"status"`
		Amount     float64 `json:"amount"`
		PaidAmount float64 `json:"paid_amount"`
		Data       *struct {
			ID          string  `json:"id"`
			ReferenceID string  `json:"reference_id"`
			Status      string  `json:"status"`
			Amount      float64 `json:"amount"`
		} `json:"data"`
	}
	if err := json.Unmarshal(body, &raw); err != nil {
		return nil, fmt.Errorf("%w: payload webhook Xendit tidak valid", domain.ErrInvalidInput)
	}

	ref := strings.TrimSpace(raw.ExternalID)
	txID := strings.TrimSpace(raw.ID)
	st := mapXenditStatus(raw.Status)
	amt := raw.PaidAmount
	if amt <= 0 {
		amt = raw.Amount
	}
	if raw.Data != nil && strings.TrimSpace(raw.Data.ReferenceID) != "" {
		ref = strings.TrimSpace(raw.Data.ReferenceID)
		txID = strings.TrimSpace(raw.Data.ID)
		st = mapXenditStatus(raw.Data.Status)
		amt = raw.Data.Amount
	}
	if ref == "" {
		return nil, fmt.Errorf("%w: reference_id / external_id Xendit kosong", domain.ErrInvalidInput)
	}
	var paidAt *time.Time
	if st == domain.PGStatusPaid {
		now := time.Now()
		paidAt = &now
	}
	return &WebhookEvent{
		ReferenceID:  ref,
		ProviderTxID: txID,
		Status:       st,
		Amount:       amt,
		PaidAt:       paidAt,
		RawJSON:      body,
	}, nil
}
