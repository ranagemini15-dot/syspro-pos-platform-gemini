package domain

import "time"

const (
SessionStatusOpen   = "OPEN"
SessionStatusClosed = "CLOSED"
)

// ShiftDenomination represents one Rupiah bill/coin denomination row in Open/Close shift cash count.
type ShiftDenomination struct {
Denom    int64   `json:"denom"`
Qty      int     `json:"qty"`
Subtotal float64 `json:"subtotal"`
}

// CashierSession maps to public.t_sesi_kasir.
// Note: user_id is VARCHAR(50) in the legacy PostgreSQL schema.
type CashierSession struct {
IDSesi               int64               `json:"id_sesi"`
KodeCabang           string              `json:"kode_cabang"`
UserID               string              `json:"user_id"`
WaktuBuka            time.Time           `json:"waktu_buka"`
WaktuTutup           *time.Time          `json:"waktu_tutup"`
ModalAwal            float64             `json:"modal_awal"`
TotalPenjualanSistem float64             `json:"total_penjualan_sistem"`
TotalUangFisik       float64             `json:"total_uang_fisik"`
Selisih              float64             `json:"selisih"`
StatusSesi           string              `json:"status_sesi"`
OpeningDenominations []ShiftDenomination `json:"opening_denominations,omitempty"`
ClosingDenominations []ShiftDenomination `json:"closing_denominations,omitempty"`
VarianceReason       string              `json:"variance_reason,omitempty"`
VerifiedBy           string              `json:"verified_by,omitempty"`
VerifiedAt           *time.Time          `json:"verified_at,omitempty"`
RetainedFloat        float64             `json:"retained_float"`
CashToDeposit        float64             `json:"cash_to_deposit"`
BlindClosingUsed     bool                `json:"blind_closing_used"`
}

// ActiveSessionInfo combines the outlet's use_sesi_kasir rule with any active OPEN session.
type ActiveSessionInfo struct {
KodeCabang       string          `json:"kode_cabang"`
UseSesiKasir     bool            `json:"use_sesi_kasir"`
MustOpenSession  bool            `json:"must_open_session"`
HasActiveSession bool            `json:"has_active_session"`
Session          *CashierSession `json:"session"`
}

// ShiftCashFlowRow maps to public.t_arus_kas (Petty Cash / Cash Drop / Kas Masuk-Keluar Shift).
type ShiftCashFlowRow struct {
IDArus         int64     `json:"id_arus"`
Tanggal        time.Time `json:"tanggal"`
KodeCabang     string    `json:"kode_cabang"`
JenisTransaksi string    `json:"jenis_transaksi"` // MASUK | KELUAR
Kategori       string    `json:"kategori"`
Jumlah         float64   `json:"jumlah"`
Keterangan     string    `json:"keterangan"`
NoReferensi    string    `json:"no_referensi"`
}

// ShiftPaymentSummary aggregates shift sales grouped by payment method (Tunai, QRIS, Debit, Kredit, Transfer, Deduksi).
type ShiftPaymentSummary struct {
PaymentMethod string  `json:"payment_method"`
TxCount       int64   `json:"tx_count"`
TotalAmount   float64 `json:"total_amount"`
}

// ShiftSummaryResult is the live X-Report / Z-Report preview for an active cashier session.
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
}

// ClosingReceipt is a structured shift closing summary for Web Print Bridge & Mobile Bluetooth printing (Blueprint §4.2).
type ClosingReceipt struct {
IDSesi               int64                 `json:"id_sesi"`
KodeCabang           string                `json:"kode_cabang"`
CashierUserID        string                `json:"cashier_user_id"`
CashierUserName      string                `json:"cashier_user_name"`
WaktuBuka            time.Time             `json:"waktu_buka"`
WaktuTutup           time.Time             `json:"waktu_tutup"`
ModalAwal            float64               `json:"modal_awal"`
TotalPenjualanSistem float64               `json:"total_penjualan_sistem"`
CashSalesTotal       float64               `json:"cash_sales_total"`
NonCashTotal         float64               `json:"non_cash_total"`
CashInTotal          float64               `json:"cash_in_total"`
CashOutTotal         float64               `json:"cash_out_total"`
ExpectedCash         float64               `json:"expected_cash"`
TotalUangFisik       float64               `json:"total_uang_fisik"`
Selisih              float64               `json:"selisih"`
VarianceStatus       string                `json:"variance_status"` // BALANCED, OVER, SHORT
VarianceReason       string                `json:"variance_reason,omitempty"`
VerifiedBy           string                `json:"verified_by,omitempty"`
RetainedFloat        float64               `json:"retained_float"`
CashToDeposit        float64               `json:"cash_to_deposit"`
BlindClosingUsed     bool                  `json:"blind_closing_used"`
ClosingDenominations []ShiftDenomination   `json:"closing_denominations,omitempty"`
PaymentBreakdown     []ShiftPaymentSummary `json:"payment_breakdown,omitempty"`
}

// CloseSessionResult summarizes the reconciled cashier session after atomic close.
type CloseSessionResult struct {
Session        CashierSession `json:"session"`
ExpectedCash   float64        `json:"expected_cash"`
ClosingReceipt ClosingReceipt `json:"closing_receipt"`
}

// ShiftCloseOptions holds extended ERP closing parameters (denominations, variance approval, float split).
type ShiftCloseOptions struct {
TotalUangFisik       float64
ClosingDenominations []ShiftDenomination
VarianceReason       string
SupervisorPIN        string
RetainedFloat        float64
ForceIgnoreHeld      bool
}

// ShiftCloseGuardError is returned as HTTP 409 when closing requires resolving held bills or supervisor approval.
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