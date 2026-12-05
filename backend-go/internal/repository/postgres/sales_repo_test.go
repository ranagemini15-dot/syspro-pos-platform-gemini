package postgres

import (
	"testing"

	"syspro-pos/backend/internal/domain"
)

func TestNormalizePaymentMethod(t *testing.T) {
	cases := []struct {
		raw  string
		want string
	}{
		{"cash", domain.PaymentMethodCash},
		{"TUNAI", domain.PaymentMethodCash},
		{"01", domain.PaymentMethodCash},
		{"qris", domain.PaymentMethodQRIS},
		{"QRIS", domain.PaymentMethodQRIS},
		{" 06 ", domain.PaymentMethodQRIS},
		{"QRIS Dinamis", domain.PaymentMethodQRIS},
		{"credit_card", domain.PaymentMethodCreditCard},
		{"Kartu_Kredit", domain.PaymentMethodCreditCard},
		{"02", domain.PaymentMethodCreditCard},
		{"debit_card", domain.PaymentMethodDebitCard},
		{"DEBIT", domain.PaymentMethodDebitCard},
		{"03", domain.PaymentMethodDebitCard},
		{"ewallet", domain.PaymentMethodEWallet},
		{"GoPay", domain.PaymentMethodEWallet},
		{"OVO", domain.PaymentMethodEWallet},
		{"transfer", domain.PaymentMethodTransfer},
		{"bank_transfer", domain.PaymentMethodTransfer},
		{"VA", domain.PaymentMethodTransfer},
		{"05", domain.PaymentMethodTransfer},
		{"deduksi", domain.PaymentMethodDeduksi},
		{"Potong Gaji", domain.PaymentMethodDeduksi},
		{"04", domain.PaymentMethodDeduksi},
		{"unknown_method", domain.PaymentMethodCash},
	}

	for _, tc := range cases {
		got := normalizePaymentMethod(tc.raw)
		if got != tc.want {
			t.Errorf("normalizePaymentMethod(%q) = %q, want %q", tc.raw, got, tc.want)
		}
	}
}

func TestPaymentMethodDisplayValue(t *testing.T) {
	if got := paymentMethodDisplayValue(domain.PaymentMethodQRIS); got != "QRIS" {
		t.Fatalf("expected QRIS, got %q", got)
	}
	if got := paymentMethodDisplayValue(domain.PaymentMethodDeduksi); got != "Deduksi Gaji" {
		t.Fatalf("expected Deduksi Gaji, got %q", got)
	}
	if got := paymentMethodDisplayValue(domain.PaymentMethodEWallet); got != "E-Wallet" {
		t.Fatalf("expected E-Wallet, got %q", got)
	}
}
