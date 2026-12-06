package domain

import "time"

// SupplierSettlement represents an immutable sales closing & payment settlement document
// (public.t_scm_supplier_settlement) that locks t_penjualan_detail rows to prevent double reporting.
type SupplierSettlement struct {
	SettlementID        int64                    `json:"settlement_id"`
	TenantID            int64                    `json:"tenant_id"`
	SettlementNo        string                   `json:"settlement_no"`
	KodeSuplier         string                   `json:"kode_suplier"`
	SupplierName        string                   `json:"supplier_name"`
	BusinessModel       string                   `json:"business_model"`
	PeriodStart         string                   `json:"period_start"`
	PeriodEnd           string                   `json:"period_end"`
	TotalTransactions   int                      `json:"total_transactions"`
	TotalSKU            int                      `json:"total_sku"`
	TotalQtySold        float64                  `json:"total_qty_sold"`
	TotalHPPPayable     float64                  `json:"total_hpp_payable"`
	TotalRetailNet      float64                  `json:"total_retail_net,omitempty"`
	CalcBasis           string                   `json:"calc_basis"` // HPP | OMZET_MARGIN
	MarginPct           float64                  `json:"margin_pct"`
	StoreMarginAmount   float64                  `json:"store_margin_amount"`
	GrossPayableAmount  float64                  `json:"gross_payable_amount"`
	DeductionAmount     float64                  `json:"deduction_amount"`
	DeductionNote       string                   `json:"deduction_note,omitempty"`
	NetPayableAmount    float64                  `json:"net_payable_amount"`
	Status              string                   `json:"status"` // CLOSED | SUPPLIER_CONFIRMED | PAID | VOIDED
	Notes               string                   `json:"notes,omitempty"`
	ClosedBy            string                   `json:"closed_by,omitempty"`
	ClosedAt            time.Time                `json:"closed_at"`
	SupplierConfirmedBy string                   `json:"supplier_confirmed_by,omitempty"`
	SupplierConfirmedAt *time.Time               `json:"supplier_confirmed_at,omitempty"`
	SupplierNote        string                   `json:"supplier_note,omitempty"`
	PaidAt              *time.Time               `json:"paid_at,omitempty"`
	PaidBy              string                   `json:"paid_by,omitempty"`
	PaymentMethod       string                   `json:"payment_method,omitempty"`
	PaymentRef          string                   `json:"payment_ref,omitempty"`
	PaymentProofURL     string                   `json:"payment_proof_url,omitempty"`
	VoidedAt            *time.Time               `json:"voided_at,omitempty"`
	VoidedBy            string                   `json:"voided_by,omitempty"`
	VoidReason          string                   `json:"void_reason,omitempty"`
	ShowRetailPrice     bool                     `json:"show_retail_price"`
	SKUSummary          []SupplierSettlementSKU  `json:"sku_summary,omitempty"`
	Lines               []SupplierSettlementLine `json:"lines,omitempty"`
}

type SupplierSettlementSKU struct {
	KodeProduk  string  `json:"kode_produk"`
	NamaProduk  string  `json:"nama_produk"`
	QtySold     float64 `json:"qty_sold"`
	UnitHPP     float64 `json:"unit_hpp"`
	TotalHPP    float64 `json:"total_hpp"`
	RetailNet   float64 `json:"retail_net,omitempty"`
	LinePayable float64 `json:"line_payable"`
}

type SupplierSettlementLine struct {
	LineID        int64   `json:"line_id"`
	SettlementID  int64   `json:"settlement_id"`
	KodePenjualan string  `json:"kode_penjualan"`
	SaleDate      string  `json:"sale_date"`
	OutletName    string  `json:"outlet_name,omitempty"`
	KodeProduk    string  `json:"kode_produk"`
	NamaProduk    string  `json:"nama_produk"`
	QtySold       float64 `json:"qty_sold"`
	UnitHPP       float64 `json:"unit_hpp"`
	TotalHPP      float64 `json:"total_hpp"`
	RetailNet     float64 `json:"retail_net,omitempty"`
	LinePayable   float64 `json:"line_payable"`
}

// SupplierSettlementPreview summarizes unsettled (open) sales for a supplier in a period before closing.
type SupplierSettlementPreview struct {
	KodeSuplier             string                  `json:"kode_suplier"`
	SupplierName            string                  `json:"supplier_name"`
	BusinessModel           string                  `json:"business_model"`
	DefaultCalcBasis        string                  `json:"default_calc_basis"` // HPP | OMZET_MARGIN
	DefaultMarginPct        float64                 `json:"default_margin_pct"`
	CalcBasis               string                  `json:"calc_basis"`
	MarginPct               float64                 `json:"margin_pct"`
	PeriodStart             string                  `json:"period_start"`
	PeriodEnd               string                  `json:"period_end"`
	LastSettlementNo        string                  `json:"last_settlement_no,omitempty"`
	LastSettlementPeriodEnd string                  `json:"last_settlement_period_end,omitempty"`
	LastSettlementStatus    string                  `json:"last_settlement_status,omitempty"`
	NextSuggestedStartDate  string                  `json:"next_suggested_start_date,omitempty"`
	UnsettledTxCount        int                     `json:"unsettled_tx_count"`
	UnsettledSKUCount       int                     `json:"unsettled_sku_count"`
	UnsettledQty            float64                 `json:"unsettled_qty"`
	UnsettledHPP            float64                 `json:"unsettled_hpp"`
	UnsettledRetailNet      float64                 `json:"unsettled_retail_net"`
	StoreMarginAmount       float64                 `json:"store_margin_amount"`
	GrossPayableAmount      float64                 `json:"gross_payable_amount"`
	AlreadySettledQty       float64                 `json:"already_settled_qty"`
	AlreadySettledHPP       float64                 `json:"already_settled_hpp"`
	SKUs                    []SupplierSettlementSKU `json:"skus"`
}

type SupplierSettlementCreateInput struct {
	KodeSuplier     string   `json:"kode_suplier" binding:"required"`
	PeriodStart     string   `json:"period_start" binding:"required"`
	PeriodEnd       string   `json:"period_end" binding:"required"`
	CalcBasis       string   `json:"calc_basis"` // HPP | OMZET_MARGIN (optional -> defaults to supplier config)
	MarginPct       *float64 `json:"margin_pct"` // 0..100 (optional -> defaults to supplier config)
	DeductionAmount float64  `json:"deduction_amount"`
	DeductionNote   string   `json:"deduction_note"`
	Notes           string   `json:"notes"`
}

type SupplierSettlementPayInput struct {
	PaymentMethod   string `json:"payment_method" binding:"required"`
	PaymentRef      string `json:"payment_ref" binding:"required"`
	PaymentProofURL string `json:"payment_proof_url"`
	Notes           string `json:"notes"`
}

type SupplierSettlementVoidInput struct {
	VoidReason string `json:"void_reason" binding:"required"`
}

type SupplierSettlementConfirmInput struct {
	Note string `json:"note"`
}
