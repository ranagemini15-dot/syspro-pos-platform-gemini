package domain

import "time"

const (
	SessionStatusOpen   = "OPEN"
	SessionStatusClosed = "CLOSED"
)

// CashierSession maps to public.t_sesi_kasir.
// Note: user_id is VARCHAR(50) in PostgreSQL; callers must format integer user_id via strconv.FormatInt.
type CashierSession struct {
	IDSesi               int64      `json:"id_sesi"`
	KodeCabang           string     `json:"kode_cabang"`
	UserID               string     `json:"user_id"`
	WaktuBuka            time.Time  `json:"waktu_buka"`
	WaktuTutup           *time.Time `json:"waktu_tutup"`
	ModalAwal            float64    `json:"modal_awal"`
	TotalPenjualanSistem float64    `json:"total_penjualan_sistem"`
	TotalUangFisik       float64    `json:"total_uang_fisik"`
	Selisih              float64    `json:"selisih"`
	StatusSesi           string     `json:"status_sesi"`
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
	Session          *CashierSession       `json:"session"`
	CashSalesTotal   float64               `json:"cash_sales_total"`
	NonCashTotal     float64               `json:"non_cash_total"`
	CashInTotal      float64               `json:"cash_in_total"`
	CashOutTotal     float64               `json:"cash_out_total"`
	ExpectedCash     float64               `json:"expected_cash"`
	PaymentBreakdown []ShiftPaymentSummary `json:"payment_breakdown"`
	CashFlows        []ShiftCashFlowRow    `json:"cash_flows"`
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
	PaymentBreakdown     []ShiftPaymentSummary `json:"payment_breakdown,omitempty"`
}

// CloseSessionResult summarizes the reconciled cashier session after atomic close.
type CloseSessionResult struct {
	Session        CashierSession `json:"session"`
	ExpectedCash   float64        `json:"expected_cash"`
	ClosingReceipt ClosingReceipt `json:"closing_receipt"`
}
