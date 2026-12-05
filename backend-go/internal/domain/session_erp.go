package domain

import "time"

type NonCashReconciliationItem struct {
	PaymentMethod string  `json:"payment_method"`
	SystemAmount  float64 `json:"system_amount"`
	ActualAmount  float64 `json:"actual_amount"`
	Variance      float64 `json:"variance"`
	RefNote       string  `json:"ref_note,omitempty"`
}

type ShiftMonitorRow struct {
	IDSesi                int64                       `json:"id_sesi"`
	KodeCabang            string                      `json:"kode_cabang"`
	UserID                string                      `json:"user_id"`
	CashierName           string                      `json:"cashier_name"`
	WaktuBuka             time.Time                   `json:"waktu_buka"`
	WaktuTutup            *time.Time                  `json:"waktu_tutup"`
	StatusSesi            string                      `json:"status_sesi"`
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
	NonCashVarianceTotal  float64                     `json:"non_cash_variance_total"`
	RetainedFloat         float64                     `json:"retained_float"`
	CashToDeposit         float64                     `json:"cash_to_deposit"`
	BlindClosingUsed      bool                        `json:"blind_closing_used"`
	VarianceReason        string                      `json:"variance_reason,omitempty"`
	VerifiedBy            string                      `json:"verified_by,omitempty"`
	IsForceClosed         bool                        `json:"is_force_closed"`
	ForceClosedBy         string                      `json:"force_closed_by,omitempty"`
	ForceCloseReason      string                      `json:"force_close_reason,omitempty"`
	OpeningDenominations  []ShiftDenomination         `json:"opening_denominations,omitempty"`
	ClosingDenominations  []ShiftDenomination         `json:"closing_denominations,omitempty"`
	NonCashReconciliation []NonCashReconciliationItem `json:"non_cash_reconciliation,omitempty"`
	PaymentBreakdown      []ShiftPaymentSummary       `json:"payment_breakdown,omitempty"`
}

type ShiftMonitorListResult struct {
	Items              []ShiftMonitorRow `json:"items"`
	OpenCount          int               `json:"open_count"`
	ClosedCount        int               `json:"closed_count"`
	TotalCashToDeposit float64           `json:"total_cash_to_deposit"`
	TotalSafeDrop      float64           `json:"total_safe_drop"`
	TotalCashVariance  float64           `json:"total_cash_variance"`
	TotalNonCashVar    float64           `json:"total_non_cash_variance"`
}

type ForceCloseShiftInput struct {
	TotalUangFisik float64 `json:"total_uang_fisik"`
	RetainedFloat  float64 `json:"retained_float"`
	Reason         string  `json:"reason" binding:"required"`
}

type StoreEODClosingRow struct {
	EODID                int64                 `json:"eod_id"`
	KodeCabang           string                `json:"kode_cabang"`
	BusinessDate         string                `json:"business_date"`
	TotalShifts          int                   `json:"total_shifts"`
	TotalGrossSales      float64               `json:"total_gross_sales"`
	TotalCashSales       float64               `json:"total_cash_sales"`
	TotalNonCashSales    float64               `json:"total_non_cash_sales"`
	TotalSafeDrop        float64               `json:"total_safe_drop"`
	TotalCashToDeposit   float64               `json:"total_cash_to_deposit"`
	TotalRetainedFloat   float64               `json:"total_retained_float"`
	TotalCashVariance    float64               `json:"total_cash_variance"`
	TotalNonCashVariance float64               `json:"total_non_cash_variance"`
	PaymentSummary       []ShiftPaymentSummary `json:"payment_summary,omitempty"`
	Notes                string                `json:"notes,omitempty"`
	ClosedBy             string                `json:"closed_by"`
	ClosedAt             time.Time             `json:"closed_at"`
	Status               string                `json:"status"`
}

type StoreEODPreview struct {
	KodeCabang           string                `json:"kode_cabang"`
	BusinessDate         string                `json:"business_date"`
	IsLocked             bool                  `json:"is_locked"`
	ExistingEOD          *StoreEODClosingRow   `json:"existing_eod,omitempty"`
	OpenShiftCount       int                   `json:"open_shift_count"`
	ClosedShiftCount     int                   `json:"closed_shift_count"`
	Shifts               []ShiftMonitorRow     `json:"shifts"`
	TotalGrossSales      float64               `json:"total_gross_sales"`
	TotalCashSales       float64               `json:"total_cash_sales"`
	TotalNonCashSales    float64               `json:"total_non_cash_sales"`
	TotalSafeDrop        float64               `json:"total_safe_drop"`
	TotalCashToDeposit   float64               `json:"total_cash_to_deposit"`
	TotalRetainedFloat   float64               `json:"total_retained_float"`
	TotalCashVariance    float64               `json:"total_cash_variance"`
	TotalNonCashVariance float64               `json:"total_non_cash_variance"`
	PaymentSummary       []ShiftPaymentSummary `json:"payment_summary"`
}

type StoreEODFinalizeInput struct {
	KodeCabang   string `json:"kode_cabang" binding:"required"`
	BusinessDate string `json:"business_date" binding:"required"`
	Notes        string `json:"notes"`
}
