package domain

import "time"

const (
	SessionStatusOpen   = "OPEN"
	SessionStatusClosed = "CLOSED"
)

type ShiftDenomination struct {
	Denom    int64   `json:"denom"`
	Qty      int     `json:"qty"`
	Subtotal float64 `json:"subtotal"`
}

type CashierSession struct {
	IDSesi                int64                       `json:"id_sesi"`
	KodeCabang            string                      `json:"kode_cabang"`
	UserID                string                      `json:"user_id"`
	WaktuBuka             time.Time                   `json:"waktu_buka"`
	WaktuTutup            *time.Time                  `json:"waktu_tutup"`
	ModalAwal             float64                     `json:"modal_awal"`
	TotalPenjualanSistem  float64                     `json:"total_penjualan_sistem"`
	TotalUangFisik        float64                     `json:"total_uang_fisik"`
	Selisih               float64                     `json:"selisih"`
	StatusSesi            string                      `json:"status_sesi"`
	OpeningDenominations  []ShiftDenomination         `json:"opening_denominations,omitempty"`
	ClosingDenominations  []ShiftDenomination         `json:"closing_denominations,omitempty"`
	VarianceReason        string                      `json:"variance_reason,omitempty"`
	VerifiedBy            string                      `json:"verified_by,omitempty"`
	VerifiedAt            *time.Time                  `json:"verified_at,omitempty"`
	RetainedFloat         float64                     `json:"retained_float"`
	CashToDeposit         float64                     `json:"cash_to_deposit"`
	BlindClosingUsed      bool                        `json:"blind_closing_used"`
	NonCashReconciliation []NonCashReconciliationItem `json:"non_cash_reconciliation,omitempty"`
	NonCashVarianceTotal  float64                     `json:"non_cash_variance_total"`
	IsForceClosed         bool                        `json:"is_force_closed"`
	ForceClosedBy         string                      `json:"force_closed_by,omitempty"`
	ForceCloseReason      string                      `json:"force_close_reason,omitempty"`
}

type LastClosedShiftInfo struct {
	IDSesi        int64      `json:"id_sesi"`
	CashierName   string     `json:"cashier_name"`
	WaktuTutup    *time.Time `json:"waktu_tutup,omitempty"`
	RetainedFloat float64    `json:"retained_float"`
}

type ActiveSessionInfo struct {
	KodeCabang            string               `json:"kode_cabang"`
	UseSesiKasir          bool                 `json:"use_sesi_kasir"`
	MustOpenSession       bool                 `json:"must_open_session"`
	HasActiveSession      bool                 `json:"has_active_session"`
	TodayEODLocked        bool                 `json:"today_eod_locked"`
	SuggestedOpeningFloat float64              `json:"suggested_opening_float"`
	LastClosedShift       *LastClosedShiftInfo `json:"last_closed_shift,omitempty"`
	Session               *CashierSession      `json:"session"`
}

type ShiftCashFlowRow struct {
	IDArus         int64      `json:"id_arus"`
	Tanggal        time.Time  `json:"tanggal"`
	KodeCabang     string     `json:"kode_cabang"`
	JenisTransaksi string     `json:"jenis_transaksi"`
	Kategori       string     `json:"kategori"`
	Jumlah         float64    `json:"jumlah"`
	Keterangan     string     `json:"keterangan"`
	NoReferensi    string     `json:"no_referensi"`
	IsSafeDrop     bool       `json:"is_safe_drop"`
	VerifiedBy     string     `json:"verified_by,omitempty"`
	VerifiedAt     *time.Time `json:"verified_at,omitempty"`
}

type ShiftPaymentSummary struct {
	PaymentMethod string  `json:"payment_method"`
	TxCount       int64   `json:"tx_count"`
	TotalAmount   float64 `json:"total_amount"`
}

type ShiftSummaryResult struct {
	Session             *CashierSession       `json:"session"`
	CashSalesTotal      float64               `json:"cash_sales_total"`
	NonCashTotal        float64               `json:"non_cash_total"`
	CashInTotal         float64               `json:"cash_in_total"`
	CashOutTotal        float64               `json:"cash_out_total"`
	ExpectedCash        float64               `json:"expected_cash"`
	PaymentBreakdown    []ShiftPaymentSummary `json:"payment_breakdown"`
	CashFlows           []ShiftCashFlowRow    `json:"cash_flows"`
	HeldTxCount         int64                 `json:"held_tx_count"`
	BlindClosingEnabled bool                  `json:"blind_closing_enabled"`
	ExpectedCashHidden  bool                  `json:"expected_cash_hidden"`
	VarianceTolerance   float64               `json:"variance_tolerance"`
	BlockCloseIfHeld    bool                  `json:"block_close_if_held"`
	SafeDropTotal       float64               `json:"safe_drop_total"`
	CashDrawerLimit     float64               `json:"cash_drawer_limit"`
	DrawerLimitExceeded bool                  `json:"drawer_limit_exceeded"`
	CashOutPINThreshold float64               `json:"cash_out_pin_threshold"`
}

type ClosingReceipt struct {
	IDSesi                int64                       `json:"id_sesi"`
	KodeCabang            string                      `json:"kode_cabang"`
	CashierUserID         string                      `json:"cashier_user_id"`
	CashierUserName       string                      `json:"cashier_user_name"`
	WaktuBuka             time.Time                   `json:"waktu_buka"`
	WaktuTutup            time.Time                   `json:"waktu_tutup"`
	ModalAwal             float64                     `json:"modal_awal"`
	TotalPenjualanSistem  float64                     `json:"total_penjualan_sistem"`
	CashSalesTotal        float64                     `json:"cash_sales_total"`
	NonCashTotal          float64                     `json:"non_cash_total"`
	CashInTotal           float64                     `json:"cash_in_total"`
	CashOutTotal          float64                     `json:"cash_out_total"`
	SafeDropTotal         float64                     `json:"safe_drop_total"`
	ExpectedCash          float64                     `json:"expected_cash"`
	TotalUangFisik        float64                     `json:"total_uang_fisik"`
	Selisih               float64                     `json:"selisih"`
	VarianceStatus        string                      `json:"variance_status"`
	VarianceReason        string                      `json:"variance_reason,omitempty"`
	VerifiedBy            string                      `json:"verified_by,omitempty"`
	RetainedFloat         float64                     `json:"retained_float"`
	CashToDeposit         float64                     `json:"cash_to_deposit"`
	BlindClosingUsed      bool                        `json:"blind_closing_used"`
	ClosingDenominations  []ShiftDenomination         `json:"closing_denominations,omitempty"`
	NonCashReconciliation []NonCashReconciliationItem `json:"non_cash_reconciliation,omitempty"`
	NonCashVarianceTotal  float64                     `json:"non_cash_variance_total"`
	PaymentBreakdown      []ShiftPaymentSummary       `json:"payment_breakdown,omitempty"`
}

type CloseSessionResult struct {
	Session        CashierSession `json:"session"`
	ExpectedCash   float64        `json:"expected_cash"`
	ClosingReceipt ClosingReceipt `json:"closing_receipt"`
}

type ShiftCloseOptions struct {
	TotalUangFisik        float64
	ClosingDenominations  []ShiftDenomination
	VarianceReason        string
	SupervisorPIN         string
	RetainedFloat         float64
	ForceIgnoreHeld       bool
	NonCashReconciliation []NonCashReconciliationItem
}

type ShiftCloseGuardError struct {
	Code               string  `json:"code"`
	Message            string  `json:"message"`
	HeldTxCount        int64   `json:"held_tx_count,omitempty"`
	ExpectedCash       float64 `json:"expected_cash,omitempty"`
	PhysicalCash       float64 `json:"physical_cash,omitempty"`
	Selisih            float64 `json:"selisih,omitempty"`
	Tolerance          float64 `json:"tolerance,omitempty"`
	NeedsReason        bool    `json:"needs_reason,omitempty"`
	NeedsSupervisorPIN bool    `json:"needs_supervisor_pin,omitempty"`
}

func (e *ShiftCloseGuardError) Error() string {
	return e.Message
}
