package gateway

import (
	"context"
	"crypto/sha512"
	"encoding/hex"
	"net/http"
	"testing"

	"syspro-pos/backend/internal/domain"
)

func TestEncryptDecryptSecret(t *testing.T) {
	master := "syspro-test-jwt-secret"
	plain := "SB-Mid-server-1234567890"
	enc, err := EncryptSecret(plain, master)
	if err != nil {
		t.Fatalf("EncryptSecret error: %v", err)
	}
	if enc == plain {
		t.Fatalf("expected encrypted output to differ from plaintext")
	}
	dec, err := DecryptSecret(enc, master)
	if err != nil {
		t.Fatalf("DecryptSecret error: %v", err)
	}
	if dec != plain {
		t.Fatalf("DecryptSecret = %q, want %q", dec, plain)
	}
}

func TestMidtransWebhookSignature(t *testing.T) {
	p := NewMidtransProvider()
	serverKey := "SB-Mid-server-secret"
	orderID := "PG-PMR007-20261206-ABCD"
	statusCode := "200"
	gross := "158000.00"
	sum := sha512.Sum512([]byte(orderID + statusCode + gross + serverKey))
	sig := hex.EncodeToString(sum[:])

	body := []byte(`{"order_id":"` + orderID + `","status_code":"200","gross_amount":"158000.00","transaction_status":"settlement","transaction_id":"mid-tx-1","signature_key":"` + sig + `"}`)
	ev, err := p.VerifyWebhook(http.Header{}, body, Credentials{ServerKey: serverKey})
	if err != nil {
		t.Fatalf("expected valid signature, got error: %v", err)
	}
	if ev.Status != domain.PGStatusPaid || ev.ReferenceID != orderID || ev.Amount != 158000 {
		t.Fatalf("unexpected event: %+v", ev)
	}

	if _, err := p.VerifyWebhook(http.Header{}, body, Credentials{ServerKey: "wrong-key"}); err == nil {
		t.Fatalf("expected invalid signature error")
	}
}

func TestXenditWebhookVerification(t *testing.T) {
	p := NewXenditProvider()
	h := http.Header{}
	h.Set("X-Callback-Token", "xnd-cb-token-123")
	body := []byte(`{"event":"qr.payment","data":{"id":"qrpy-1","reference_id":"PG-PMR007-001","status":"SUCCEEDED","amount":75000}}`)

	ev, err := p.VerifyWebhook(h, body, Credentials{WebhookSecret: "xnd-cb-token-123"})
	if err != nil {
		t.Fatalf("expected valid Xendit webhook, got %v", err)
	}
	if ev.Status != domain.PGStatusPaid || ev.ReferenceID != "PG-PMR007-001" || ev.Amount != 75000 {
		t.Fatalf("unexpected Xendit event: %+v", ev)
	}

	h.Set("X-Callback-Token", "bad-token")
	if _, err := p.VerifyWebhook(h, body, Credentials{WebhookSecret: "xnd-cb-token-123"}); err == nil {
		t.Fatalf("expected bad callback token to fail")
	}
}

func TestSimulatorChargeAndDualModeRouting(t *testing.T) {
	sim := NewSimulatorProvider()
	res, err := sim.CreateCharge(context.Background(), Credentials{}, ChargeRequest{
		ReferenceID:   "PG-SIM-001",
		PaymentMethod: "qris",
		Amount:        50000,
		ExpiryMinutes: 10,
	})
	if err != nil {
		t.Fatalf("CreateCharge error: %v", err)
	}
	if res.QRString == "" || res.Status != domain.PGStatusPending {
		t.Fatalf("unexpected simulator result: %+v", res)
	}

	routing := domain.PaymentGatewayRouting{
		Enabled: true,
		ChannelModes: domain.NormalizeChannelModes(map[string]string{
			"qris":        "GATEWAY",
			"credit_card": "LOCAL",
		}),
	}
	if routing.EffectiveMode("qris") != domain.PGModeGateway {
		t.Fatalf("expected qris=GATEWAY")
	}
	if routing.EffectiveMode("credit_card") != domain.PGModeLocal {
		t.Fatalf("expected credit_card=LOCAL")
	}
	if routing.EffectiveMode("cash") != domain.PGModeLocal {
		t.Fatalf("expected cash always LOCAL")
	}
}
