package service

import (
	"testing"
)

func TestHRISConnector_EncryptDecryptRoundTrip(t *testing.T) {
	svc := NewHRISConnectorService(nil, "test-jwt-secret-key", nil)

	enc, err := svc.EncryptSecret("super-secret-hris-password!")
	if err != nil {
		t.Fatalf("encrypt error: %v", err)
	}
	if enc == "" || enc == "super-secret-hris-password!" {
		t.Fatalf("expected encrypted ciphertext, got %q", enc)
	}

	plain, err := svc.DecryptSecret(enc)
	if err != nil {
		t.Fatalf("decrypt error: %v", err)
	}
	if plain != "super-secret-hris-password!" {
		t.Fatalf("expected decrypted plaintext to match, got %q", plain)
	}
}
