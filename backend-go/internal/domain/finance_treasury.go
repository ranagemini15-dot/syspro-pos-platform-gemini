package domain

import "time"

type FinCurrency struct {
	CurrencyCode   string    `json:"currency_code"`
	CurrencyName   string    `json:"currency_name"`
	Symbol         string    `json:"symbol"`
	DecimalPlaces  int       `json:"decimal_places"`
	IsBaseCurrency bool      `json:"is_base_currency"`
	IsActive       bool      `json:"is_active"`
	UpdatedAt      time.Time `json:"updated_at"`
}

type FinCurrencyUpsertInput struct {
	CurrencyCode   string `json:"currency_code" binding:"required"`
	CurrencyName   string `json:"currency_name" binding:"required"`
	Symbol         string `json:"symbol" binding:"required"`
	DecimalPlaces  int    `json:"decimal_places"`
	IsBaseCurrency bool   `json:"is_base_currency"`
	IsActive       bool   `json:"is_active"`
}

type FinExchangeRate struct {
	RateID        int64     `json:"rate_id"`
	TenantID      int64     `json:"tenant_id"`
	EntityID      int64     `json:"entity_id"`
	FromCurrency  string    `json:"from_currency"`
	ToCurrency    string    `json:"to_currency"`
	RateType      string    `json:"rate_type"` // TRANSACTION, BI_MIDDLE, TAX_KMK
	EffectiveDate string    `json:"effective_date"`
	Rate          float64   `json:"rate"`
	SourceNote    *string   `json:"source_note,omitempty"`
	CreatedBy     *string   `json:"created_by,omitempty"`
	UpdatedAt     time.Time `json:"updated_at"`
}

type FinExchangeRateUpsertInput struct {
	EntityID      int64   `json:"entity_id"`
	FromCurrency  string  `json:"from_currency" binding:"required"`
	ToCurrency    string  `json:"to_currency"`
	RateType      string  `json:"rate_type"`
	EffectiveDate string  `json:"effective_date" binding:"required"`
	Rate          float64 `json:"rate" binding:"required,gt=0"`
	SourceNote    string  `json:"source_note"`
}

type FinResolvedRate struct {
	FromCurrency  string  `json:"from_currency"`
	ToCurrency    string  `json:"to_currency"`
	RateType      string  `json:"rate_type"`
	EffectiveDate string  `json:"effective_date"`
	Rate          float64 `json:"rate"`
}

type FinCashPosition struct {
	AccountID   int64   `json:"account_id"`
	AccountCode string  `json:"account_code"`
	AccountName string  `json:"account_name"`
	ReportGroup string  `json:"report_group"`
	TotalIn     float64 `json:"total_in"`
	TotalOut    float64 `json:"total_out"`
	Balance     float64 `json:"balance"`
}

type FinCashVoucherLine struct {
	LineID        int64   `json:"line_id"`
	VoucherID     int64   `json:"voucher_id"`
	LineNo        int     `json:"line_no"`
	AccountID     int64   `json:"account_id"`
	AccountCode   string  `json:"account_code"`
	AccountName   string  `json:"account_name"`
	ForeignAmount float64 `json:"foreign_amount"`
	BaseAmount    float64 `json:"base_amount"`
	OutletID      *int64  `json:"outlet_id,omitempty"`
	EventCode     *string `json:"event_code,omitempty"`
	CostCenter    *string `json:"cost_center,omitempty"`
	PartnerType   *string `json:"partner_type,omitempty"`
	PartnerID     *string `json:"partner_id,omitempty"`
	Memo          *string `json:"memo,omitempty"`
}

type FinCashVoucherLineInput struct {
	AccountID     int64   `json:"account_id" binding:"required"`
	ForeignAmount float64 `json:"foreign_amount" binding:"required,gt=0"`
	OutletID      *int64  `json:"outlet_id,omitempty"`
	EventCode     string  `json:"event_code,omitempty"`
	CostCenter    string  `json:"cost_center,omitempty"`
	PartnerType   string  `json:"partner_type,omitempty"`
	PartnerID     string  `json:"partner_id,omitempty"`
	Memo          string  `json:"memo,omitempty"`
}

type FinCashVoucher struct {
	VoucherID             int64                `json:"voucher_id"`
	VoucherNo             string               `json:"voucher_no"`
	TenantID              int64                `json:"tenant_id"`
	EntityID              int64                `json:"entity_id"`
	OutletID              *int64               `json:"outlet_id,omitempty"`
	VoucherType           string               `json:"voucher_type"` // CASH_IN, CASH_OUT, BANK_TRANSFER, CASH_ADVANCE, ADVANCE_SETTLEMENT
	VoucherDate           string               `json:"voucher_date"`
	CashAccountID         int64                `json:"cash_account_id"`
	CashAccountCode       string               `json:"cash_account_code"`
	CashAccountName       string               `json:"cash_account_name"`
	TargetCashAccountID   *int64               `json:"target_cash_account_id,omitempty"`
	TargetCashAccountCode *string              `json:"target_cash_account_code,omitempty"`
	TargetCashAccountName *string              `json:"target_cash_account_name,omitempty"`
	AdvanceVoucherID      *int64               `json:"advance_voucher_id,omitempty"`
	AdvanceVoucherNo      *string              `json:"advance_voucher_no,omitempty"`
	CurrencyCode          string               `json:"currency_code"`
	ExchangeRate          float64              `json:"exchange_rate"`
	ForeignTotalAmount    float64              `json:"foreign_total_amount"`
	BaseTotalAmount       float64              `json:"base_total_amount"`
	AdminFeeAmount        float64              `json:"admin_fee_amount"`
	PartnerType           *string              `json:"partner_type,omitempty"`
	PartnerID             *string              `json:"partner_id,omitempty"`
	PartnerName           *string              `json:"partner_name,omitempty"`
	ReferenceNo           *string              `json:"reference_no,omitempty"`
	AttachmentURL         *string              `json:"attachment_url,omitempty"`
	Description           string               `json:"description"`
	Status                string               `json:"status"` // DRAFT, POSTED, VOIDED
	JournalID             *int64               `json:"journal_id,omitempty"`
	JournalNo             *string              `json:"journal_no,omitempty"`
	ReversalJournalID     *int64               `json:"reversal_journal_id,omitempty"`
	VoidReason            *string              `json:"void_reason,omitempty"`
	CreatedBy             string               `json:"created_by"`
	PostedBy              *string              `json:"posted_by,omitempty"`
	PostedAt              *time.Time           `json:"posted_at,omitempty"`
	VoidedBy              *string              `json:"voided_by,omitempty"`
	VoidedAt              *time.Time           `json:"voided_at,omitempty"`
	CreatedAt             time.Time            `json:"created_at"`
	Lines                 []FinCashVoucherLine `json:"lines,omitempty"`
}

type FinCashVoucherCreateInput struct {
	EntityID            int64                     `json:"entity_id"`
	OutletID            *int64                    `json:"outlet_id,omitempty"`
	VoucherType         string                    `json:"voucher_type" binding:"required"`
	VoucherDate         string                    `json:"voucher_date" binding:"required"`
	CashAccountID       int64                     `json:"cash_account_id" binding:"required"`
	TargetCashAccountID *int64                    `json:"target_cash_account_id,omitempty"`
	AdvanceVoucherID    *int64                    `json:"advance_voucher_id,omitempty"`
	CurrencyCode        string                    `json:"currency_code"`
	ExchangeRate        float64                   `json:"exchange_rate"`
	ForeignTotalAmount  float64                   `json:"foreign_total_amount"` // dipakai untuk BANK_TRANSFER & CASH_ADVANCE
	AdminFeeAmount      float64                   `json:"admin_fee_amount"`
	PartnerType         string                    `json:"partner_type"`
	PartnerID           string                    `json:"partner_id"`
	PartnerName         string                    `json:"partner_name"`
	ReferenceNo         string                    `json:"reference_no"`
	AttachmentURL       string                    `json:"attachment_url"`
	Description         string                    `json:"description" binding:"required"`
	PostImmediate       bool                      `json:"post_immediate"`
	Lines               []FinCashVoucherLineInput `json:"lines"`
}

type FinCashVoucherFilter struct {
	TenantID    *int64
	EntityID    int64
	VoucherType string
	Status      string
	StartDate   string
	EndDate     string
	Search      string
	Limit       int
}

type FinCashVoucherVoidInput struct {
	Reason string `json:"reason" binding:"required"`
}
