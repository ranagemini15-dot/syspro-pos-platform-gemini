package gateway

import (
	"bytes"
	"context"
	"crypto/sha512"
	"crypto/subtle"
	"encoding/base64"
	"encoding/hex"
	"encoding/json"
	"fmt"
	"io"
	"math"
	"net/http"
	"strconv"
	"strings"
	"time"

	"syspro-pos/backend/internal/domain"
)

type MidtransProvider struct {
	client *http.Client
}

func NewMidtransProvider() *MidtransProvider {
	return &MidtransProvider{
		client: &http.Client{Timeout: 20 * time.Second},
	}
}

func (p *MidtransProvider) Name() string { return domain.PGProviderMidtrans }

func (p *MidtransProvider) apiBase(env string) string {
	if domain.NormalizePGEnvironment(env) == domain.PGEnvProduction {
		return "https://api.midtrans.com"
	}
	return "https://api.sandbox.midtrans.com"
}

func (p *MidtransProvider) snapBase(env string) string {
	if domain.NormalizePGEnvironment(env) == domain.PGEnvProduction {
		return "https://app.midtrans.com"
	}
	return "https://app.sandbox.midtrans.com"
}

func (p *MidtransProvider) authHeader(serverKey string) string {
	return "Basic " + base64.StdEncoding.EncodeToString([]byte(strings.TrimSpace(serverKey)+":"))
}

func mapMidtransStatus(txStatus, fraudStatus string) string {
	switch strings.ToLower(strings.TrimSpace(txStatus)) {
	case "settlement":
		return domain.PGStatusPaid
	case "capture":
		if strings.EqualFold(strings.TrimSpace(fraudStatus), "challenge") {
			return domain.PGStatusPending
		}
		return domain.PGStatusPaid
	case "pending":
		return domain.PGStatusPending
	case "expire":
		return domain.PGStatusExpired
	case "cancel", "deny":
		return domain.PGStatusCancelled
	case "refund", "partial_refund":
		return domain.PGStatusRefunded
	default:
		return domain.PGStatusFailed
	}
}

func (p *MidtransProvider) TestCredentials(ctx context.Context, creds Credentials) (string, error) {
	if strings.TrimSpace(creds.ServerKey) == "" {
		return "", fmt.Errorf("%w: Server Key Midtrans wajib diisi", domain.ErrInvalidInput)
	}
	url := fmt.Sprintf("%s/v2/SYSPRO-AUTH-PING/status", p.apiBase(creds.Environment))
	httpReq, err := http.NewRequestWithContext(ctx, http.MethodGet, url, nil)
	if err != nil {
		return "", err
	}
	httpReq.Header.Set("Authorization", p.authHeader(creds.ServerKey))
	httpReq.Header.Set("Accept", "application/json")

	resp, err := p.client.Do(httpReq)
	if err != nil {
		return "", fmt.Errorf("gagal menghubungi Midtrans API: %w", err)
	}
	defer resp.Body.Close()

	if resp.StatusCode == http.StatusUnauthorized || resp.StatusCode == http.StatusForbidden {
		return "", fmt.Errorf("%w: Server Key Midtrans ditolak (%d)", domain.ErrInvalidCredentials, resp.StatusCode)
	}
	return fmt.Sprintf("Koneksi Midtrans (%s) terverifikasi (HTTP %d).", domain.NormalizePGEnvironment(creds.Environment), resp.StatusCode), nil
}

func (p *MidtransProvider) CreateCharge(ctx context.Context, creds Credentials, req ChargeRequest) (*ChargeResult, error) {
	if strings.TrimSpace(creds.ServerKey) == "" {
		return nil, fmt.Errorf("%w: Server Key Midtrans belum dikonfigurasi", domain.ErrInvalidInput)
	}
	expMin := req.ExpiryMinutes
	if expMin <= 0 {
		expMin = 15
	}
	gross := int64(math.Round(req.Amount))
	method := strings.ToLower(strings.TrimSpace(req.PaymentMethod))

	if method == "qris" {
		payload := map[string]any{
			"payment_type": "qris",
			"transaction_details": map[string]any{
				"order_id":     req.ReferenceID,
				"gross_amount": gross,
			},
			"qris": map[string]any{
				"acquirer": "gopay",
			},
			"custom_expiry": map[string]any{
				"expiry_duration": expMin,
				"unit":            "minute",
			},
		}
		if strings.TrimSpace(req.CustomerName) != "" || strings.TrimSpace(req.CustomerPhone) != "" {
			payload["customer_details"] = map[string]any{
				"first_name": strings.TrimSpace(req.CustomerName),
				"phone":      strings.TrimSpace(req.CustomerPhone),
			}
		}
		rawReq, _ := json.Marshal(payload)
		httpReq, err := http.NewRequestWithContext(ctx, http.MethodPost, p.apiBase(creds.Environment)+"/v2/charge", bytes.NewReader(rawReq))
		if err != nil {
			return nil, err
		}
		httpReq.Header.Set("Authorization", p.authHeader(creds.ServerKey))
		httpReq.Header.Set("Content-Type", "application/json")
		httpReq.Header.Set("Accept", "application/json")

		resp, err := p.client.Do(httpReq)
		if err != nil {
			return nil, fmt.Errorf("midtrans qris charge error: %w", err)
		}
		defer resp.Body.Close()
		body, _ := io.ReadAll(resp.Body)

		var res struct {
			StatusCode        string `json:"status_code"`
			StatusMessage     string `json:"status_message"`
			TransactionID     string `json:"transaction_id"`
			TransactionStatus string `json:"transaction_status"`
			QRString          string `json:"qr_string"`
			Actions           []struct {
				Name string `json:"name"`
				URL  string `json:"url"`
			} `json:"actions"`
		}
		_ = json.Unmarshal(body, &res)
		if resp.StatusCode >= 400 || (res.StatusCode != "" && !strings.HasPrefix(res.StatusCode, "2")) {
			msg := strings.TrimSpace(res.StatusMessage)
			if msg == "" {
				msg = string(body)
			}
			return nil, fmt.Errorf("midtrans menolak QRIS (%s): %s", res.StatusCode, msg)
		}
		payURL := ""
		for _, act := range res.Actions {
			if act.Name == "generate-qr-code" || act.Name == "generate-qr-code-v2" {
				payURL = act.URL
				break
			}
		}
		expAt := time.Now().Add(time.Duration(expMin) * time.Minute)
		return &ChargeResult{
			ProviderTxID: res.TransactionID,
			Status:       mapMidtransStatus(res.TransactionStatus, ""),
			QRString:     res.QRString,
			PaymentURL:   payURL,
			ExpiresAt:    &expAt,
			RawJSON:      body,
		}, nil
	}

	enabledPayments := []string{"credit_card"}
	switch method {
	case "debit_card":
		enabledPayments = []string{"credit_card", "bca_klikpay", "bri_epay", "cimb_clicks"}
	case "ewallet":
		enabledPayments = []string{"gopay", "shopeepay", "other_qris"}
		if ch := strings.ToLower(strings.TrimSpace(req.Channel)); ch != "" {
			enabledPayments = []string{ch}
		}
	}

	snapPayload := map[string]any{
		"transaction_details": map[string]any{
			"order_id":     req.ReferenceID,
			"gross_amount": gross,
		},
		"enabled_payments": enabledPayments,
		"expiry": map[string]any{
			"unit":     "minutes",
			"duration": expMin,
		},
	}
	if strings.TrimSpace(req.CustomerName) != "" || strings.TrimSpace(req.CustomerPhone) != "" {
		snapPayload["customer_details"] = map[string]any{
			"first_name": strings.TrimSpace(req.CustomerName),
			"phone":      strings.TrimSpace(req.CustomerPhone),
		}
	}
	rawReq, _ := json.Marshal(snapPayload)
	httpReq, err := http.NewRequestWithContext(ctx, http.MethodPost, p.snapBase(creds.Environment)+"/snap/v1/transactions", bytes.NewReader(rawReq))
	if err != nil {
		return nil, err
	}
	httpReq.Header.Set("Authorization", p.authHeader(creds.ServerKey))
	httpReq.Header.Set("Content-Type", "application/json")
	httpReq.Header.Set("Accept", "application/json")

	resp, err := p.client.Do(httpReq)
	if err != nil {
		return nil, fmt.Errorf("midtrans snap error: %w", err)
	}
	defer resp.Body.Close()
	body, _ := io.ReadAll(resp.Body)

	var snapRes struct {
		Token         string   `json:"token"`
		RedirectURL   string   `json:"redirect_url"`
		ErrorMessages []string `json:"error_messages"`
	}
	_ = json.Unmarshal(body, &snapRes)
	if resp.StatusCode >= 400 || snapRes.RedirectURL == "" {
		return nil, fmt.Errorf("midtrans snap error (%d): %s", resp.StatusCode, strings.Join(snapRes.ErrorMessages, "; "))
	}
	expAt := time.Now().Add(time.Duration(expMin) * time.Minute)
	return &ChargeResult{
		ProviderTxID: snapRes.Token,
		Status:       domain.PGStatusPending,
		QRString:     snapRes.RedirectURL,
		PaymentURL:   snapRes.RedirectURL,
		ExpiresAt:    &expAt,
		RawJSON:      body,
	}, nil
}

func (p *MidtransProvider) CheckStatus(ctx context.Context, creds Credentials, referenceID, _, _ string) (*StatusResult, error) {
	url := fmt.Sprintf("%s/v2/%s/status", p.apiBase(creds.Environment), referenceID)
	httpReq, err := http.NewRequestWithContext(ctx, http.MethodGet, url, nil)
	if err != nil {
		return nil, err
	}
	httpReq.Header.Set("Authorization", p.authHeader(creds.ServerKey))
	httpReq.Header.Set("Accept", "application/json")

	resp, err := p.client.Do(httpReq)
	if err != nil {
		return nil, err
	}
	defer resp.Body.Close()
	body, _ := io.ReadAll(resp.Body)

	var res struct {
		StatusCode        string `json:"status_code"`
		TransactionID     string `json:"transaction_id"`
		TransactionStatus string `json:"transaction_status"`
		FraudStatus       string `json:"fraud_status"`
	}
	_ = json.Unmarshal(body, &res)
	if resp.StatusCode == http.StatusNotFound || res.StatusCode == "404" {
		return &StatusResult{Status: domain.PGStatusPending, RawJSON: body}, nil
	}
	st := mapMidtransStatus(res.TransactionStatus, res.FraudStatus)
	var paidAt *time.Time
	if st == domain.PGStatusPaid {
		now := time.Now()
		paidAt = &now
	}
	return &StatusResult{
		ProviderTxID: res.TransactionID,
		Status:       st,
		PaidAt:       paidAt,
		RawJSON:      body,
	}, nil
}

func (p *MidtransProvider) CancelCharge(ctx context.Context, creds Credentials, referenceID, _, _ string) error {
	url := fmt.Sprintf("%s/v2/%s/cancel", p.apiBase(creds.Environment), referenceID)
	httpReq, err := http.NewRequestWithContext(ctx, http.MethodPost, url, nil)
	if err != nil {
		return err
	}
	httpReq.Header.Set("Authorization", p.authHeader(creds.ServerKey))
	httpReq.Header.Set("Accept", "application/json")
	resp, err := p.client.Do(httpReq)
	if err != nil {
		return err
	}
	defer resp.Body.Close()
	return nil
}

func (p *MidtransProvider) VerifyWebhook(_ http.Header, body []byte, creds Credentials) (*WebhookEvent, error) {
	var payload struct {
		OrderID           string `json:"order_id"`
		StatusCode        string `json:"status_code"`
		GrossAmount       string `json:"gross_amount"`
		SignatureKey      string `json:"signature_key"`
		TransactionID     string `json:"transaction_id"`
		TransactionStatus string `json:"transaction_status"`
		FraudStatus       string `json:"fraud_status"`
	}
	if err := json.Unmarshal(body, &payload); err != nil {
		return nil, fmt.Errorf("%w: payload webhook Midtrans tidak valid", domain.ErrInvalidInput)
	}
	if strings.TrimSpace(payload.OrderID) == "" || strings.TrimSpace(payload.SignatureKey) == "" {
		return nil, fmt.Errorf("%w: order_id atau signature_key Midtrans kosong", domain.ErrInvalidInput)
	}
	if strings.TrimSpace(creds.ServerKey) == "" {
		return nil, fmt.Errorf("%w: Server Key Midtrans belum dikonfigurasi", domain.ErrForbidden)
	}

	rawSig := payload.OrderID + payload.StatusCode + payload.GrossAmount + strings.TrimSpace(creds.ServerKey)
	sum := sha512.Sum512([]byte(rawSig))
	expected := strings.ToLower(hex.EncodeToString(sum[:]))
	actual := strings.ToLower(strings.TrimSpace(payload.SignatureKey))
	if subtle.ConstantTimeCompare([]byte(expected), []byte(actual)) != 1 {
		return nil, fmt.Errorf("%w: signature_key Midtrans tidak valid", domain.ErrForbidden)
	}

	amt, _ := strconv.ParseFloat(strings.TrimSpace(payload.GrossAmount), 64)
	st := mapMidtransStatus(payload.TransactionStatus, payload.FraudStatus)
	var paidAt *time.Time
	if st == domain.PGStatusPaid {
		now := time.Now()
		paidAt = &now
	}
	return &WebhookEvent{
		ReferenceID:  strings.TrimSpace(payload.OrderID),
		ProviderTxID: strings.TrimSpace(payload.TransactionID),
		Status:       st,
		Amount:       amt,
		PaidAt:       paidAt,
		RawJSON:      body,
	}, nil
}
