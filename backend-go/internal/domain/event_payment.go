package domain

import "time"

const (
	EventApprovalWaitingPayment   = "WAITING_PAYMENT"
	EventApprovalPaymentSubmitted = "PAYMENT_SUBMITTED"

	EventPaymentWaitingVerification = "WAITING_VERIFICATION"

	EventPaymentTypeFull       = "FULL"
	EventPaymentTypeDP         = "DP"
	EventPaymentTypeSettlement = "SETTLEMENT"

	EventPayVerifyPending  = "PENDING_FINANCE"
	EventPayVerifyApproved = "VERIFIED"
	EventPayVerifyRejected = "REJECTED"

	EventStockResNone       = "NONE"
	EventStockResSoftHold   = "SOFT_HOLD"
	EventStockResHardBooked = "HARD_BOOKED"
	EventStockResFulfilled  = "FULFILLED"
	EventStockResReleased   = "RELEASED"
)

// EventPackageSKUItem represents one SKU component consumed per pax by a Wisata Quran / Event package.
type EventPackageSKUItem struct {
	ItemID       int64   `json:"item_id,omitempty"`
	KodeProduk   string  `json:"kode_produk"`
	NamaProduk   string  `json:"nama_produk,omitempty"`
	QtyPerPax    float64 `json:"qty_per_pax"`
	QtyFisik     int     `json:"qty_fisik,omitempty"`
	QtyBooked    int     `json:"qty_booked,omitempty"`
	QtyAvailable int     `json:"qty_available,omitempty"`
}

// EventStockReservationItem tracks SKU stock booked/fulfilled/released for a specific event booking.
type EventStockReservationItem struct {
	ReservationID int64      `json:"reservation_id"`
	EventID       int64      `json:"event_id"`
	BookingCode   string     `json:"booking_code,omitempty"`
	KodeCabang    string     `json:"kode_cabang"`
	WarehouseID   int64      `json:"warehouse_id"`
	KodeProduk    string     `json:"kode_produk"`
	NamaProduk    string     `json:"nama_produk,omitempty"`
	QtyReserved   int        `json:"qty_reserved"`
	Status        string     `json:"status"` // SOFT_HOLD | HARD_BOOKED | FULFILLED | RELEASED
	ReservedAt    time.Time  `json:"reserved_at"`
	ConfirmedAt   *time.Time `json:"confirmed_at,omitempty"`
	FulfilledAt   *time.Time `json:"fulfilled_at,omitempty"`
	ReleasedAt    *time.Time `json:"released_at,omitempty"`
	Notes         string     `json:"notes,omitempty"`
}

// PublicBankAccountOption exposes tenant transfer destination accounts on the booking payment page.
type PublicBankAccountOption struct {
	BankID            int64  `json:"bank_id"`
	BankCode          string `json:"bank_code"`
	BankName          string `json:"bank_name"`
	BankBranch        string `json:"bank_branch,omitempty"`
	BankAccountName   string `json:"bank_account_name"`
	BankAccountNumber string `json:"bank_account_number"`
}

// EventPaymentConfirmation stores one customer transfer confirmation (DP, FULL, or SETTLEMENT).
type EventPaymentConfirmation struct {
	ConfirmationID        int64      `json:"confirmation_id"`
	TenantID              int64      `json:"tenant_id"`
	EventID               int64      `json:"event_id"`
	BookingCode           string     `json:"booking_code"`
	PaymentType           string     `json:"payment_type"`    // FULL | DP | SETTLEMENT
	PaymentChannel        string     `json:"payment_channel"` // BANK_TRANSFER | QRIS | VA | CASH_OFFICE
	Amount                float64    `json:"amount"`
	DestinationBankID     *int64     `json:"destination_bank_id,omitempty"`
	DestinationBank       string     `json:"destination_bank,omitempty"`
	DestinationAccount    string     `json:"destination_account,omitempty"`
	SenderBank            string     `json:"sender_bank,omitempty"`
	SenderName            string     `json:"sender_name"`
	TransferDate          string     `json:"transfer_date"`
	ReferenceNo           string     `json:"reference_no,omitempty"`
	ProofFileURL          string     `json:"proof_file_url,omitempty"`
	PayerNotes            string     `json:"payer_notes,omitempty"`
	VerificationStatus    string     `json:"verification_status"` // PENDING_FINANCE | VERIFIED | REJECTED
	VerifiedBy            string     `json:"verified_by,omitempty"`
	VerifiedAt            *time.Time `json:"verified_at,omitempty"`
	BankMutationRef       string     `json:"bank_mutation_ref,omitempty"`
	FinanceNotes          string     `json:"finance_notes,omitempty"`
	RejectionReason       string     `json:"rejection_reason,omitempty"`
	SubmittedAt           time.Time  `json:"submitted_at"`
	// Joined event summary fields for Finance Back Office queue
	NamaEvent              string     `json:"nama_event,omitempty"`
	VisitorOrgName         string     `json:"visitor_org_name,omitempty"`
	VisitorContactName     string     `json:"visitor_contact_name,omitempty"`
	VisitorPhone           string     `json:"visitor_phone,omitempty"`
	VisitDate              string     `json:"visit_date,omitempty"`
	SlotCode               string     `json:"slot_code,omitempty"`
	PackageName            string     `json:"package_name,omitempty"`
	VisitorCount           int        `json:"visitor_count,omitempty"`
	EstimatedPackageTotal  float64    `json:"estimated_package_total,omitempty"`
	EventPaidAmount        float64    `json:"event_paid_amount,omitempty"`
	EventPaymentStatus     string     `json:"event_payment_status,omitempty"`
	EventApprovalStatus    string     `json:"event_approval_status,omitempty"`
	StockReservationStatus string     `json:"stock_reservation_status,omitempty"`
	PaymentDeadlineAt      *time.Time `json:"payment_deadline_at,omitempty"`
	PaymentTimerPaused     bool       `json:"payment_timer_paused,omitempty"`
}

// PublicSubmitEventPaymentInput is sent by the customer when clicking "Konfirmasi Pembayaran".
type PublicSubmitEventPaymentInput struct {
	PaymentType        string  `json:"payment_type" binding:"required"` // FULL | DP | SETTLEMENT
	PaymentChannel     string  `json:"payment_channel"`
	Amount             float64 `json:"amount" binding:"required,gt=0"`
	DestinationBankID  *int64  `json:"destination_bank_id"`
	DestinationBank    string  `json:"destination_bank"`
	DestinationAccount string  `json:"destination_account"`
	SenderBank         string  `json:"sender_bank"`
	SenderName         string  `json:"sender_name" binding:"required"`
	TransferDate       string  `json:"transfer_date"`
	ReferenceNo        string  `json:"reference_no"`
	ProofFileURL       string  `json:"proof_file_url"`
	PayerNotes         string  `json:"payer_notes"`
}

// FinanceVerifyEventPaymentInput is sent by Finance (role 6) or Admin (role 1/99).
type FinanceVerifyEventPaymentInput struct {
	Action          string `json:"action" binding:"required"` // APPROVE | REJECT
	BankMutationRef string `json:"bank_mutation_ref"`
	FinanceNotes    string `json:"finance_notes"`
	RejectionReason string `json:"rejection_reason"`
	SendWhatsApp    *bool  `json:"send_whatsapp"`
}

// FinanceVerifyEventPaymentResult returns updated confirmation, event, and WA dispatch result.
type FinanceVerifyEventPaymentResult struct {
	Confirmation    EventPaymentConfirmation `json:"confirmation"`
	Event           EventCalendarItem        `json:"event"`
	WhatsAppStatus  string                   `json:"wa_status"`
	WhatsAppDetail  string                   `json:"wa_detail"`
	WhatsAppURL     string                   `json:"wa_url,omitempty"`
	WhatsAppMessage string                   `json:"wa_message,omitempty"`
}
