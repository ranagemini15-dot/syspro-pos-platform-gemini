package domain

import "time"

const (
	SaleStatusNormal = "N"
	SaleStatusHold   = "H"
	SaleStatusVoid   = "C"

	SalePaymentStatusOpen = "OPEN"
	SalePaymentStatusPaid = "PAID"
	SalePaymentStatusHold = "HOLD"
	SalePaymentStatusVoid = "VOID"

	PaymentMethodCash       = "cash"
	PaymentMethodCreditCard = "credit_card"
	PaymentMethodDebitCard  = "debit_card"
	PaymentMethodEWallet    = "ewallet"
	PaymentMethodTransfer   = "transfer"
	PaymentMethodQRIS       = "qris"
	PaymentMethodDeduksi    = "deduksi"

	PaymentRecordPending   = "pending"
	PaymentRecordCompleted = "completed"
	PaymentRecordFailed    = "failed"
	PaymentRecordCancelled = "cancelled"
)

// SaleMaster maps to public.t_penjualan_master.
type SaleMaster struct {
	PenjualanID    int64      `json:"penjualan_id"`
	KodePenjualan  string     `json:"kode_penjualan"`
	Tanggal        time.Time  `json:"tanggal"`
	KodePameran    *string    `json:"kode_pameran"`
	KodeSalesType  *int       `json:"kode_sales_type"`
	EventCode      *string    `json:"event_code"`
	PromoCodeID    *int64     `json:"promo_code_id"`
	PicEventID     *int64     `json:"pic_event_id"`
	CustKode       *string    `json:"cust_kode"`
	CustName       *string    `json:"cust_name"`
	CustPhone      *string    `json:"cust_phone"`
	KodePayment    *int       `json:"kode_payment"`
	NamaBank       *string    `json:"nama_bank"`
	NomorRekening  *string    `json:"nomor_rekening"`
	Keterangan     *string    `json:"keterangan"`
	Status         string     `json:"status"`
	Total          float64    `json:"total"`
	Diskon         float64    `json:"diskon"`
	GrandTotal     float64    `json:"grand_total"`
	RoundingAmount float64    `json:"rounding_amount"`
	UserEntry      string     `json:"user_entry"`
	Waktu          time.Time  `json:"waktu"`
	Uang           float64    `json:"uang"`
	Kembalian      float64    `json:"kembalian"`
	QRISPayload    *string    `json:"qris_payload,omitempty"`
	PaymentStatus  string     `json:"payment_status"`
	IsPaid         bool       `json:"is_paid"`
	PaidAmount     float64    `json:"paid_amount"`
	PaidAt         *time.Time `json:"paid_at,omitempty"`
	IdempotencyKey *string    `json:"idempotency_key,omitempty"`
	ReprintCount   int        `json:"reprint_count"`
	ReprintedAt    *time.Time `json:"reprinted_at,omitempty"`
	ReprintedBy    *string    `json:"reprinted_by,omitempty"`
}

// SaleDetail maps to public.t_penjualan_detail.
type SaleDetail struct {
	KodePenjualan           string    `json:"kode_penjualan"`
	KodeProduk              string    `json:"kode_produk"`
	NamaProduk              string    `json:"nama_produk,omitempty"`
	Jumlah                  float64   `json:"jumlah"`
	DiskonPersen            float64   `json:"diskon_persen"`
	DiskonAngka             float64   `json:"diskon_angka"`
	Harga                   float64   `json:"harga"`
	Total                   float64   `json:"total"`
	HargaNet                float64   `json:"harga_net"`
	Seq                     int       `json:"seq"`
	CashierID               string    `json:"cashier_id"`
	PameranID               string    `json:"pameran_id"`
	PaymentMethod           string    `json:"payment_method"`
	DeviceID                *string   `json:"device_id,omitempty"`
	TaxAmount               float64   `json:"tax_amount"`
	ServiceCharge           float64   `json:"service_charge"`
	IsComplimentary         bool      `json:"is_complimentary,omitempty"`
	ComplimentaryReason     *string   `json:"complimentary_reason,omitempty"`
	CostBearer              *string   `json:"cost_bearer,omitempty"`
	ComplimentaryApprovedBy *string   `json:"complimentary_approved_by,omitempty"`
	ComplimentaryNote       *string   `json:"complimentary_note,omitempty"`
	HPPSnapshot             float64   `json:"hpp_snapshot,omitempty"`
	CreatedAt               time.Time `json:"created_at"`
	IsBundleParent          bool      `json:"is_bundle_parent,omitempty"`
	IsBundleChild           bool      `json:"is_bundle_child,omitempty"`
	BundleCode              *string   `json:"bundle_code,omitempty"`
	BundleParentSeq         *int      `json:"bundle_parent_seq,omitempty"`
	AllocatedRevenue        float64   `json:"allocated_revenue,omitempty"`
}

// SalePayment maps to public.t_payment.
type SalePayment struct {
	PaymentID       int64     `json:"payment_id"`
	KodePenjualan   string    `json:"kode_penjualan"`
	PaymentMethod   string    `json:"payment_method"`
	Amount          float64   `json:"amount"`
	PaymentStatus   string    `json:"payment_status"`
	CashierID       int64     `json:"cashier_id"`
	PameranID       int64     `json:"pameran_id"`
	DeviceID        *string   `json:"device_id,omitempty"`
	TransactionTime time.Time `json:"transaction_time"`
	BankCode        *string   `json:"bank_code,omitempty"`
	NamaBank        *string   `json:"nama_bank,omitempty"`
}

// TransactionCancel maps to public.t_transaction_cancel.
type TransactionCancel struct {
	CancelID       int64      `json:"cancel_id"`
	KodePenjualan  string     `json:"kode_penjualan"`
	UserID         int64      `json:"user_id"`
	PameranID      int64      `json:"pameran_id"`
	CancelReason   string     `json:"cancel_reason"`
	CanceledAt     time.Time  `json:"canceled_at"`
	ApprovedBy     *string    `json:"approved_by,omitempty"`
	ApprovalTime   *time.Time `json:"approval_time,omitempty"`
	Status         string     `json:"status"`
	CancelEvidence *string    `json:"cancel_evidence,omitempty"`
	Remarks        *string    `json:"remarks,omitempty"`
}

// SaleTransaction bundles master, details, payments, and multi-layer discount audit logs.
type SaleTransaction struct {
	Master           SaleMaster           `json:"master"`
	Items            []SaleDetail         `json:"items"`
	Payments         []SalePayment        `json:"payments,omitempty"`
	AppliedDiscounts []AppliedDiscountLog `json:"applied_discounts,omitempty"`
}

// ReceiptPayload is the structured receipt JSON for Web Local Print Bridge & Mobile Bluetooth ESC/POS printing.
type ReceiptPayload struct {
	KodePenjualan    string               `json:"kode_penjualan"`
	Tanggal          time.Time            `json:"tanggal"`
	Waktu            time.Time            `json:"waktu"`
	Status           string               `json:"status"`
	CashierName      string               `json:"cashier_name"`
	KodePameran      *string              `json:"kode_pameran,omitempty"`
	CurrencySymbol   string               `json:"currency_symbol"`
	LogoURL          string               `json:"logo_url,omitempty"`
	HeaderLines      []string             `json:"header_lines"`
	FooterLines      []string             `json:"footer_lines"`
	CustomerCode     *string              `json:"customer_code,omitempty"`
	CustomerName     *string              `json:"customer_name,omitempty"`
	Items            []SaleDetail         `json:"items"`
	Payments         []SalePayment        `json:"payments"`
	AppliedDiscounts []AppliedDiscountLog `json:"applied_discounts,omitempty"`
	Subtotal         float64              `json:"subtotal"`
	TotalDiscount    float64              `json:"total_discount"`
	RoundingAmount   float64              `json:"rounding_amount"`
	GrandTotal       float64              `json:"grand_total"`
	UangDiterima     float64              `json:"uang_diterima"`
	Kembalian        float64              `json:"kembalian"`
	IsCopy           bool                 `json:"is_copy,omitempty"`
	ReprintCount     int                  `json:"reprint_count,omitempty"`
	ReprintedAt      *time.Time           `json:"reprinted_at,omitempty"`
	ReprintedBy      string               `json:"reprinted_by,omitempty"`
	ReprintSource    string               `json:"reprint_source,omitempty"`
	NamaBank         *string              `json:"nama_bank,omitempty"`
}

// QRISGenerateResult is returned by POST /api/v1/pos/qris/generate.
type QRISGenerateResult struct {
	Payload     string    `json:"payload"`
	Amount      float64   `json:"amount"`
	CRC         string    `json:"crc"`
	TerminalID  string    `json:"terminal_id,omitempty"`
	GeneratedAt time.Time `json:"generated_at"`
	ExpiresAt   time.Time `json:"expires_at"`
}

type ReprintReceiptInput struct {
	KodePenjualan string `json:"kode_penjualan"`
	KodeCabang    string `json:"kode_cabang"`
	Source        string `json:"source"`
	SupervisorPIN string `json:"supervisor_pin,omitempty"`
}

type ReprintReceiptResult struct {
	Receipt      *ReceiptPayload `json:"receipt"`
	ReprintCount int             `json:"reprint_count"`
	ReprintedAt  time.Time       `json:"reprinted_at"`
	ReprintedBy  string          `json:"reprinted_by"`
	Source       string          `json:"source"`
}
