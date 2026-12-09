package domain

// PaymentRuleCondition mendefinisikan kombinasi metode pembayaran + daftar bank yang diizinkan.
// BankCodes kosong berarti berlaku untuk semua bank pada metode tersebut (mis. QRIS atau Cash).
type PaymentRuleCondition struct {
	Method    string   `json:"method"`
	BankCodes []string `json:"bank_codes,omitempty"`
}

// PaymentContextInput membawa metode bayar & bank aktual yang dipilih kasir di PaymentModal / Checkout.
type PaymentContextInput struct {
	PaymentMethod string  `json:"payment_method"`
	BankCode      string  `json:"bank_code,omitempty"`
	NamaBank      string  `json:"nama_bank,omitempty"`
	Amount        float64 `json:"amount,omitempty"`
}
