package service

import (
	"context"
	"crypto/rand"
	"encoding/hex"
	"fmt"
	"log/slog"
	"math"
	"net/http"
	"os"
	"strings"
	"time"

	"syspro-pos/backend/internal/domain"
	"syspro-pos/backend/internal/gateway"
)

type PaymentGatewayService struct {
	repo        domain.PaymentGatewayRepository
	broadcaster DisplayBroadcaster
	secretKey   string
	logger      *slog.Logger
}

func NewPaymentGatewayService(
	repo domain.PaymentGatewayRepository,
	broadcaster DisplayBroadcaster,
	jwtSecret string,
	logger *slog.Logger,
) *PaymentGatewayService {
	key := strings.TrimSpace(os.Getenv("PAYMENT_GATEWAY_SECRET_KEY"))
	if key == "" {
		key = strings.TrimSpace(jwtSecret)
	}
	if key == "" {
		key = "syspro-default-pg-encryption-key"
	}
	return &PaymentGatewayService{
		repo:        repo,
		broadcaster: broadcaster,
		secretKey:   key,
		logger:      logger,
	}
}

func resolvePGTenantID(claims *domain.AuthClaims) int64 {
	if claims != nil && claims.TenantID != nil && *claims.TenantID > 0 {
		return *claims.TenantID
	}
	return 1
}

func (s *PaymentGatewayService) decryptCredentials(cfg *domain.PaymentGatewayConfig) (gateway.Credentials, error) {
	sk, err := gateway.DecryptSecret(cfg.ServerKeyEnc, s.secretKey)
	if err != nil {
		return gateway.Credentials{}, fmt.Errorf("gagal mendekripsi server_key: %w", err)
	}
	wh, err := gateway.DecryptSecret(cfg.WebhookSecretEnc, s.secretKey)
	if err != nil {
		return gateway.Credentials{}, fmt.Errorf("gagal mendekripsi webhook_secret: %w", err)
	}
	return gateway.Credentials{
		Environment:   cfg.Environment,
		MerchantID:    cfg.MerchantID,
		ClientKey:     cfg.ClientKey,
		ServerKey:     sk,
		WebhookSecret: wh,
	}, nil
}

func (s *PaymentGatewayService) GetPOSRouting(ctx context.Context, claims *domain.AuthClaims, outletID *int64) (*domain.PaymentGatewayRouting, error) {
	tid := resolvePGTenantID(claims)
	if outletID == nil && claims != nil {
		outletID = claims.OutletID
	}
	cfg, err := s.repo.GetEffectiveConfig(ctx, tid, outletID)
	if err != nil {
		return nil, err
	}
	return &domain.PaymentGatewayRouting{
		Enabled:                      cfg.IsEnabled,
		Provider:                     cfg.Provider,
		Environment:                  cfg.Environment,
		ExpiryMinutes:                cfg.ExpiryMinutes,
		AutoFinalize:                 cfg.AutoFinalize,
		AllowSupervisorLocalFallback: cfg.AllowSupervisorLocalFallback,
		ChannelModes:                 domain.NormalizeChannelModes(cfg.ChannelModes),
	}, nil
}

func (s *PaymentGatewayService) GetAdminConfig(ctx context.Context, claims *domain.AuthClaims, outletID *int64) (*domain.PaymentGatewayConfig, error) {
	cfg, err := s.repo.GetExactConfig(ctx, resolvePGTenantID(claims), outletID)
	if err != nil {
		return nil, err
	}
	cfg.WebhookURLHint = fmt.Sprintf("/api/v1/webhooks/payment/%s", strings.ToLower(cfg.Provider))
	return cfg, nil
}

func (s *PaymentGatewayService) SaveAdminConfig(ctx context.Context, claims *domain.AuthClaims, in domain.PaymentGatewayConfigInput) (*domain.PaymentGatewayConfig, error) {
	tid := resolvePGTenantID(claims)
	existing, err := s.repo.GetExactConfig(ctx, tid, in.OutletID)
	if err != nil {
		return nil, err
	}

	serverKeyEnc := existing.ServerKeyEnc
	if in.ClearServerKey {
		serverKeyEnc = ""
	} else if strings.TrimSpace(in.ServerKey) != "" {
		enc, err := gateway.EncryptSecret(in.ServerKey, s.secretKey)
		if err != nil {
			return nil, err
		}
		serverKeyEnc = enc
	}

	webhookEnc := existing.WebhookSecretEnc
	if in.ClearWebhookSecret {
		webhookEnc = ""
	} else if strings.TrimSpace(in.WebhookSecret) != "" {
		enc, err := gateway.EncryptSecret(in.WebhookSecret, s.secretKey)
		if err != nil {
			return nil, err
		}
		webhookEnc = enc
	}

	actor := "admin"
	if claims != nil && strings.TrimSpace(claims.UserName) != "" {
		actor = claims.UserName
	}

	saved, err := s.repo.UpsertConfig(ctx, tid, in, serverKeyEnc, webhookEnc, actor)
	if err != nil {
		return nil, err
	}
	saved.WebhookURLHint = fmt.Sprintf("/api/v1/webhooks/payment/%s", strings.ToLower(saved.Provider))
	return saved, nil
}

func (s *PaymentGatewayService) TestConnection(ctx context.Context, claims *domain.AuthClaims, in domain.PaymentGatewayConfigInput) (string, error) {
	tid := resolvePGTenantID(claims)
	existing, err := s.repo.GetExactConfig(ctx, tid, in.OutletID)
	if err != nil {
		return "", err
	}
	creds, err := s.decryptCredentials(existing)
	if err != nil {
		return "", err
	}
	if strings.TrimSpace(in.Environment) != "" {
		creds.Environment = domain.NormalizePGEnvironment(in.Environment)
	}
	if strings.TrimSpace(in.MerchantID) != "" {
		creds.MerchantID = strings.TrimSpace(in.MerchantID)
	}
	if strings.TrimSpace(in.ServerKey) != "" {
		creds.ServerKey = strings.TrimSpace(in.ServerKey)
	}
	if strings.TrimSpace(in.WebhookSecret) != "" {
		creds.WebhookSecret = strings.TrimSpace(in.WebhookSecret)
	}
	provName := existing.Provider
	if strings.TrimSpace(in.Provider) != "" {
		provName = domain.NormalizePGProvider(in.Provider)
	}
	prov, err := gateway.NewProvider(provName)
	if err != nil {
		return "", err
	}
	return prov.TestCredentials(ctx, creds)
}

func buildPGReference(kodeCabang string) string {
	cleanBranch := strings.ToUpper(strings.TrimSpace(kodeCabang))
	var b strings.Builder
	for _, r := range cleanBranch {
		if (r >= 'A' && r <= 'Z') || (r >= '0' && r <= '9') {
			b.WriteRune(r)
		}
		if b.Len() >= 8 {
			break
		}
	}
	tag := b.String()
	if tag == "" {
		tag = "POS"
	}
	rnd := make([]byte, 2)
	_, _ = rand.Read(rnd)
	return fmt.Sprintf("PG-%s-%s-%s", tag, time.Now().Format("060102150405"), strings.ToUpper(hex.EncodeToString(rnd)))
}

func (s *PaymentGatewayService) CreateIntent(ctx context.Context, claims *domain.AuthClaims, in domain.CreatePaymentIntentInput) (*domain.PaymentGatewayIntent, error) {
	method := strings.ToLower(strings.TrimSpace(in.PaymentMethod))
	switch method {
	case "qris", "credit_card", "debit_card", "ewallet":
	default:
		return nil, fmt.Errorf("%w: metode %q hanya mendukung mode lokal", domain.ErrInvalidInput, in.PaymentMethod)
	}

	tid := resolvePGTenantID(claims)
	oid := in.OutletID
	if oid == nil && claims != nil {
		oid = claims.OutletID
	}
	cfg, err := s.repo.GetEffectiveConfig(ctx, tid, oid)
	if err != nil {
		return nil, err
	}
	routing := domain.PaymentGatewayRouting{
		Enabled:      cfg.IsEnabled,
		ChannelModes: domain.NormalizeChannelModes(cfg.ChannelModes),
	}
	if routing.EffectiveMode(method) != domain.PGModeGateway {
		return nil, fmt.Errorf("%w: metode %s sedang menggunakan mode LOKAL (Payment Gateway tidak aktif untuk metode ini)", domain.ErrInvalidInput, strings.ToUpper(method))
	}

	creds, err := s.decryptCredentials(cfg)
	if err != nil {
		return nil, err
	}
	prov, err := gateway.NewProvider(cfg.Provider)
	if err != nil {
		return nil, err
	}

	refID := buildPGReference(in.KodeCabang)
	chargeRes, err := prov.CreateCharge(ctx, creds, gateway.ChargeRequest{
		ReferenceID:   refID,
		PaymentMethod: method,
		Channel:       strings.TrimSpace(in.Channel),
		Amount:        in.Amount,
		Currency:      "IDR",
		CustomerName:  strings.TrimSpace(in.CustomerName),
		CustomerPhone: strings.TrimSpace(in.CustomerPhone),
		ExpiryMinutes: cfg.ExpiryMinutes,
	})
	if err != nil {
		return nil, err
	}

	actor := "cashier"
	if claims != nil && strings.TrimSpace(claims.UserName) != "" {
		actor = claims.UserName
	}

	intent := &domain.PaymentGatewayIntent{
		ReferenceID:   refID,
		TenantID:      tid,
		OutletID:      oid,
		KodeCabang:    strings.TrimSpace(in.KodeCabang),
		TerminalID:    strings.TrimSpace(in.TerminalID),
		Provider:      prov.Name(),
		Environment:   cfg.Environment,
		PaymentMethod: method,
		Channel:       strings.TrimSpace(in.Channel),
		Amount:        in.Amount,
		Currency:      "IDR",
		Status:        chargeRes.Status,
		ProviderTxID:  chargeRes.ProviderTxID,
		QRString:      chargeRes.QRString,
		PaymentURL:    chargeRes.PaymentURL,
		VANumber:      chargeRes.VANumber,
		CustomerName:  strings.TrimSpace(in.CustomerName),
		CustomerPhone: strings.TrimSpace(in.CustomerPhone),
		ExpiresAt:     chargeRes.ExpiresAt,
		CreatedBy:     actor,
	}
	created, err := s.repo.CreateIntent(ctx, intent, chargeRes.RawJSON)
	if err != nil {
		return nil, err
	}

	if s.broadcaster != nil && created.TerminalID != "" && (created.QRString != "" || created.PaymentURL != "") {
		qrVal := created.QRString
		if qrVal == "" {
			qrVal = created.PaymentURL
		}
		_ = s.broadcaster.Broadcast(created.TerminalID, "SHOW_QRIS", map[string]any{
			"qris_payload":   qrVal,
			"amount":         created.Amount,
			"reference_id":   created.ReferenceID,
			"provider":       created.Provider,
			"payment_method": created.PaymentMethod,
			"payment_url":    created.PaymentURL,
			"expires_at":     created.ExpiresAt,
		})
	}
	return created, nil
}

func (s *PaymentGatewayService) broadcastPaid(intent *domain.PaymentGatewayIntent) {
	if s.broadcaster == nil || intent == nil || strings.TrimSpace(intent.TerminalID) == "" {
		return
	}
	_ = s.broadcaster.Broadcast(intent.TerminalID, "HIDE_QRIS", nil)
	_ = s.broadcaster.Broadcast(intent.TerminalID, "PAYMENT_GATEWAY_PAID", map[string]any{
		"reference_id":   intent.ReferenceID,
		"provider":       intent.Provider,
		"provider_tx_id": intent.ProviderTxID,
		"payment_method": intent.PaymentMethod,
		"amount":         intent.Amount,
		"paid_at":        intent.PaidAt,
	})
}

func (s *PaymentGatewayService) CheckIntentStatus(ctx context.Context, referenceID string) (*domain.PaymentGatewayIntent, error) {
	intent, err := s.repo.GetIntentByRef(ctx, referenceID)
	if err != nil {
		return nil, err
	}
	if intent.Status == domain.PGStatusPaid || intent.Status == domain.PGStatusCancelled || intent.Status == domain.PGStatusRefunded {
		return intent, nil
	}

	if intent.Provider != domain.PGProviderSimulator {
		if cfg, cfgErr := s.repo.GetEffectiveConfig(ctx, intent.TenantID, intent.OutletID); cfgErr == nil {
			if creds, cErr := s.decryptCredentials(cfg); cErr == nil {
				if prov, pErr := gateway.NewProvider(intent.Provider); pErr == nil {
					if stRes, sErr := prov.CheckStatus(ctx, creds, intent.ReferenceID, intent.ProviderTxID, intent.PaymentMethod); sErr == nil && stRes != nil {
						if stRes.Status != "" && stRes.Status != intent.Status {
							updated, uErr := s.repo.UpdateIntentStatus(ctx, intent.ReferenceID, stRes.Status, stRes.ProviderTxID, stRes.PaidAt, stRes.RawJSON)
							if uErr == nil {
								if updated.Status == domain.PGStatusPaid {
									s.broadcastPaid(updated)
								}
								return updated, nil
							}
						}
					}
				}
			}
		}
	}

	if intent.Status == domain.PGStatusPending && intent.ExpiresAt != nil && time.Now().After(*intent.ExpiresAt) {
		updated, err := s.repo.UpdateIntentStatus(ctx, intent.ReferenceID, domain.PGStatusExpired, intent.ProviderTxID, nil, nil)
		if err == nil {
			if s.broadcaster != nil && updated.TerminalID != "" {
				_ = s.broadcaster.Broadcast(updated.TerminalID, "HIDE_QRIS", nil)
			}
			return updated, nil
		}
	}
	return intent, nil
}

func (s *PaymentGatewayService) CancelIntent(ctx context.Context, referenceID string) (*domain.PaymentGatewayIntent, error) {
	intent, err := s.repo.GetIntentByRef(ctx, referenceID)
	if err != nil {
		return nil, err
	}
	if intent.Status == domain.PGStatusPaid {
		return nil, fmt.Errorf("%w: tagihan sudah berstatus PAID dan tidak dapat dibatalkan", domain.ErrInvalidInput)
	}
	if intent.Provider != domain.PGProviderSimulator {
		if cfg, err := s.repo.GetEffectiveConfig(ctx, intent.TenantID, intent.OutletID); err == nil {
			if creds, err := s.decryptCredentials(cfg); err == nil {
				if prov, err := gateway.NewProvider(intent.Provider); err == nil {
					_ = prov.CancelCharge(ctx, creds, intent.ReferenceID, intent.ProviderTxID, intent.PaymentMethod)
				}
			}
		}
	}
	updated, err := s.repo.UpdateIntentStatus(ctx, intent.ReferenceID, domain.PGStatusCancelled, intent.ProviderTxID, nil, nil)
	if err != nil {
		return nil, err
	}
	if s.broadcaster != nil && updated.TerminalID != "" {
		_ = s.broadcaster.Broadcast(updated.TerminalID, "HIDE_QRIS", nil)
	}
	return updated, nil
}

func (s *PaymentGatewayService) SimulatePaid(ctx context.Context, referenceID, actor string) (*domain.PaymentGatewayIntent, error) {
	intent, err := s.repo.GetIntentByRef(ctx, referenceID)
	if err != nil {
		return nil, err
	}
	if intent.Provider != domain.PGProviderSimulator && intent.Environment != domain.PGEnvSandbox {
		return nil, fmt.Errorf("%w: simulasi bayar hanya diizinkan pada mode SIMULATOR atau SANDBOX", domain.ErrForbidden)
	}
	now := time.Now()
	raw := []byte(fmt.Sprintf(`{"simulated_paid":true,"actor":%q,"at":%q}`, actor, now.Format(time.RFC3339)))
	updated, err := s.repo.UpdateIntentStatus(ctx, intent.ReferenceID, domain.PGStatusPaid, intent.ProviderTxID, &now, raw)
	if err != nil {
		return nil, err
	}
	s.broadcastPaid(updated)
	return updated, nil
}

func (s *PaymentGatewayService) LinkIntentToSale(ctx context.Context, referenceID, kodePenjualan string) (*domain.PaymentGatewayIntent, error) {
	intent, err := s.repo.GetIntentByRef(ctx, referenceID)
	if err != nil {
		return nil, err
	}
	if intent.Status != domain.PGStatusPaid {
		return nil, fmt.Errorf("%w: tagihan gateway %s belum berstatus PAID (saat ini: %s)", domain.ErrInvalidInput, referenceID, intent.Status)
	}
	return s.repo.LinkIntentToSale(ctx, referenceID, kodePenjualan)
}

func (s *PaymentGatewayService) HandleWebhook(ctx context.Context, providerName string, headers http.Header, body []byte) (*domain.PaymentGatewayIntent, error) {
	prov, err := gateway.NewProvider(providerName)
	if err != nil {
		return nil, err
	}

	refGuess := extractPGWebhookRefGuess(body)
	var tenantID int64 = 1
	var outletID *int64
	if refGuess != "" {
		if existing, err := s.repo.GetIntentByRef(ctx, refGuess); err == nil && existing != nil {
			tenantID = existing.TenantID
			outletID = existing.OutletID
		}
	}

	cfg, err := s.repo.GetEffectiveConfig(ctx, tenantID, outletID)
	if err != nil {
		return nil, err
	}
	creds, err := s.decryptCredentials(cfg)
	if err != nil {
		return nil, err
	}

	ev, err := prov.VerifyWebhook(headers, body, creds)
	if err != nil {
		return nil, err
	}

	intent, err := s.repo.GetIntentByRef(ctx, ev.ReferenceID)
	if err != nil {
		return nil, err
	}
	if ev.Status == domain.PGStatusPaid && ev.Amount > 0 && math.Abs(ev.Amount-intent.Amount) > 1.0 {
		return nil, fmt.Errorf("%w: nominal webhook (%.2f) tidak sesuai nominal tagihan (%.2f)", domain.ErrForbidden, ev.Amount, intent.Amount)
	}

	updated, err := s.repo.UpdateIntentStatus(ctx, intent.ReferenceID, ev.Status, ev.ProviderTxID, ev.PaidAt, ev.RawJSON)
	if err != nil {
		return nil, err
	}
	if updated.Status == domain.PGStatusPaid {
		s.broadcastPaid(updated)
	}
	if s.logger != nil {
		s.logger.Info("payment gateway webhook processed",
			"provider", prov.Name(),
			"reference_id", updated.ReferenceID,
			"status", updated.Status,
		)
	}
	return updated, nil
}

func (s *PaymentGatewayService) ListTransactions(ctx context.Context, f domain.PaymentGatewayTxFilter) ([]domain.PaymentGatewayIntent, error) {
	return s.repo.ListTransactions(ctx, f)
}

func extractPGWebhookRefGuess(body []byte) string {
	text := string(body)
	for _, key := range []string{`"order_id"`, `"reference_id"`, `"external_id"`} {
		idx := strings.Index(text, key)
		if idx < 0 {
			continue
		}
		rest := text[idx+len(key):]
		colon := strings.IndexByte(rest, ':')
		if colon < 0 {
			continue
		}
		rest = strings.TrimSpace(rest[colon+1:])
		if len(rest) > 1 && rest[0] == '"' {
			if end := strings.IndexByte(rest[1:], '"'); end > 0 {
				return strings.TrimSpace(rest[1 : 1+end])
			}
		}
	}
	return ""
}
