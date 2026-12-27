package domain

import "time"

// ============================================================================
// ERP Fase 7B: Commercial O2C/P2P Upgrade, Omnichannel Marketplace Settlement,
//              Giro / Cek Mundur & Clearing, Seri Faktur Pajak & CoreTax XML
// ============================================================================

type SalesOrderSchedule struct {
	ScheduleID int64     `json:"schedule_id"`
	SOID       int64     `json:"so_id"`
	SONo       string    `json:"so_no,omitempty"`
	TermSeq    int       `json:"term_seq"`
	TermType   string    `json:"term_type"`
	DueDate    string    `json:"due_date"`
	Amount     float64   `json:"amount"`
	PaidAmount float64   `json:"paid_amount"`
	Status     string    `json:"status"`
	Notes      string    `json:"notes,omitempty"`
	CreatedAt  time.Time `json:"created_at"`
}

type SalesOrderScheduleInput struct {
	SOID     int64   `json:"so_id"`
	TermSeq  int     `json:"term_seq"`
	TermType string  `json:"term_type"`
	DueDate  string  `json:"due_date"`
	Amount   float64 `json:"amount"`
	Notes    string  `json:"notes"`
}

type PurchaseOrderSchedule struct {
	ScheduleID   int64     `json:"schedule_id"`
	POID         int64     `json:"po_id"`
	PONo         string    `json:"po_no,omitempty"`
	ScheduleKind string    `json:"schedule_kind"`
	TermSeq      int       `json:"term_seq"`
	DueDate      string    `json:"due_date"`
	Amount       float64   `json:"amount"`
	QtyExpected  float64   `json:"qty_expected"`
	Status       string    `json:"status"`
	Notes        string    `json:"notes,omitempty"`
	CreatedAt    time.Time `json:"created_at"`
}

type PurchaseOrderScheduleInput struct {
	POID         int64   `json:"po_id"`
	ScheduleKind string  `json:"schedule_kind"`
	TermSeq      int     `json:"term_seq"`
	DueDate      string  `json:"due_date"`
	Amount       float64 `json:"amount"`
	QtyExpected  float64 `json:"qty_expected"`
	Notes        string  `json:"notes"`
}

type UnbilledDOCandidate struct {
	DOID         int64   `json:"do_id"`
	DONo         string  `json:"do_no"`
	SOID         *int64  `json:"so_id,omitempty"`
	SONo         string  `json:"so_no,omitempty"`
	DODate       string  `json:"do_date"`
	KodeCustomer string  `json:"kode_customer"`
	CustomerName string  `json:"customer_name"`
	TotalQty     float64 `json:"total_qty"`
	EstAmount    float64 `json:"est_amount"`
	Status       string  `json:"status"`
}

type ConsolidateDOsToARInput struct {
	DOIDs           []int64 `json:"do_ids"`
	InvoiceDate     string  `json:"invoice_date"`
	PaymentTermDays int     `json:"payment_term_days"`
	TaxRate         float64 `json:"tax_rate"`
	Description     string  `json:"description"`
}

type ConsolidatedARResult struct {
	InvoiceID    int64    `json:"invoice_id"`
	InvoiceNo    string   `json:"invoice_no"`
	CustomerCode string   `json:"customer_code"`
	CustomerName string   `json:"customer_name"`
	LinkedDONos  []string `json:"linked_do_nos"`
	Subtotal     float64  `json:"subtotal"`
	TaxAmount    float64  `json:"tax_amount"`
	TotalAmount  float64  `json:"total_amount"`
	Status       string   `json:"status"`
}

type UnbilledGRNCandidate struct {
	GRNID        int64   `json:"grn_id"`
	GRNNo        string  `json:"grn_no"`
	POID         *int64  `json:"po_id,omitempty"`
	GRNDate      string  `json:"grn_date"`
	KodeSuplier  string  `json:"kode_suplier"`
	SupplierName string  `json:"supplier_name"`
	TotalQty     float64 `json:"total_qty"`
	TotalCost    float64 `json:"total_cost"`
	Status       string  `json:"status"`
}

type ThreeWayMatchPPVSummary struct {
	GRNTotal    float64 `json:"grn_total"`
	BilledTotal float64 `json:"billed_total"`
	PPVAmount   float64 `json:"ppv_amount"`
	VariancePct float64 `json:"variance_pct"`
	MatchStatus string  `json:"match_status"`
}

type ConsolidateGRNsToAPInput struct {
	GRNIDs          []int64  `json:"grn_ids"`
	VendorInvoiceNo string   `json:"vendor_invoice_no"`
	BillDate        string   `json:"bill_date"`
	PaymentTermDays int      `json:"payment_term_days"`
	BilledTotal     *float64 `json:"billed_total,omitempty"`
	TolerancePct    float64  `json:"tolerance_pct"`
	TaxRate         float64  `json:"tax_rate"`
	Description     string   `json:"description"`
}

type ConsolidatedAPResult struct {
	BillID      int64    `json:"bill_id"`
	BillNo      string   `json:"bill_no"`
	VendorCode  string   `json:"vendor_code"`
	VendorName  string   `json:"vendor_name"`
	LinkedGRNs  []string `json:"linked_grn_nos"`
	GRNTotal    float64  `json:"grn_total"`
	BilledTotal float64  `json:"billed_total"`
	PPVAmount   float64  `json:"ppv_amount"`
	TaxAmount   float64  `json:"tax_amount"`
	TotalAmount float64  `json:"total_amount"`
	MatchStatus string   `json:"match_status"`
	Status      string   `json:"status"`
}

// --- Omnichannel Marketplace Settlement ---

type MktSettlementOrder struct {
	OrderLineID        int64              `json:"order_line_id"`
	BatchID            int64              `json:"batch_id"`
	MarketplaceOrderNo string             `json:"marketplace_order_no"`
	OrderDate          string             `json:"order_date"`
	BuyerName          string             `json:"buyer_name"`
	GrossAmount        float64            `json:"gross_amount"`
	VoucherSeller      float64            `json:"voucher_seller"`
	ShippingSubsidy    float64            `json:"shipping_subsidy"`
	AdminFee           float64            `json:"admin_fee"`
	ServiceFee         float64            `json:"service_fee"`
	PPh22Amount        float64            `json:"pph22_amount"`
	NetAmount          float64            `json:"net_amount"`
	FeeBreakdown       map[string]float64 `json:"fee_breakdown"`
	MatchedSOID        *int64             `json:"matched_so_id,omitempty"`
	Status             string             `json:"status"`
}

type MktSettlementBatch struct {
	BatchID           int64                `json:"batch_id"`
	BatchNo           string               `json:"batch_no"`
	TenantID          int64                `json:"tenant_id"`
	EntityID          int64                `json:"entity_id"`
	Platform          string               `json:"platform"`
	StoreName         string               `json:"store_name"`
	PeriodStart       string               `json:"period_start"`
	PeriodEnd         string               `json:"period_end"`
	TotalOrders       int                  `json:"total_orders"`
	GrossSales        float64              `json:"gross_sales"`
	TotalPlatformFees float64              `json:"total_platform_fees"`
	TotalPPh22        float64              `json:"total_pph22"`
	NetPayout         float64              `json:"net_payout"`
	BankAccountID     *int64               `json:"bank_account_id,omitempty"`
	Status            string               `json:"status"`
	JournalID         *int64               `json:"journal_id,omitempty"`
	Notes             string               `json:"notes,omitempty"`
	PostedBy          string               `json:"posted_by,omitempty"`
	PostedAt          *time.Time           `json:"posted_at,omitempty"`
	CreatedBy         string               `json:"created_by,omitempty"`
	CreatedAt         time.Time            `json:"created_at"`
	Orders            []MktSettlementOrder `json:"orders,omitempty"`
}

type MktSettlementOrderInput struct {
	MarketplaceOrderNo string             `json:"marketplace_order_no"`
	OrderDate          string             `json:"order_date"`
	BuyerName          string             `json:"buyer_name"`
	GrossAmount        float64            `json:"gross_amount"`
	VoucherSeller      float64            `json:"voucher_seller"`
	ShippingSubsidy    float64            `json:"shipping_subsidy"`
	AdminFee           float64            `json:"admin_fee"`
	ServiceFee         float64            `json:"service_fee"`
	PPh22Amount        float64            `json:"pph22_amount"`
	FeeBreakdown       map[string]float64 `json:"fee_breakdown"`
}

type MktSettlementCreateInput struct {
	EntityID    int64                     `json:"entity_id"`
	Platform    string                    `json:"platform"`
	StoreName   string                    `json:"store_name"`
	PeriodStart string                    `json:"period_start"`
	PeriodEnd   string                    `json:"period_end"`
	Notes       string                    `json:"notes"`
	Orders      []MktSettlementOrderInput `json:"orders"`
}

type MktSettlementCSVImportInput struct {
	EntityID    int64  `json:"entity_id"`
	Platform    string `json:"platform"`
	StoreName   string `json:"store_name"`
	PeriodStart string `json:"period_start"`
	PeriodEnd   string `json:"period_end"`
	Notes       string `json:"notes"`
	CSVContent  string `json:"csv_content"`
}

// --- Giro / Cek Mundur & Bank Clearing ---

type FinGiroCheque struct {
	GiroID            int64      `json:"giro_id"`
	GiroNo            string     `json:"giro_no"`
	InstrumentNo      string     `json:"instrument_no"`
	TenantID          int64      `json:"tenant_id"`
	EntityID          int64      `json:"entity_id"`
	Direction         string     `json:"direction"`
	InstrumentType    string     `json:"instrument_type"`
	PartnerCode       string     `json:"partner_code"`
	PartnerName       string     `json:"partner_name"`
	BankName          string     `json:"bank_name"`
	BankAccountID     *int64     `json:"bank_account_id,omitempty"`
	IssueDate         string     `json:"issue_date"`
	MaturityDate      string     `json:"maturity_date"`
	Amount            float64    `json:"amount"`
	DiscountAmount    float64    `json:"discount_amount"`
	BankAdminFee      float64    `json:"bank_admin_fee"`
	NetClearingAmount float64    `json:"net_clearing_amount"`
	RefDocType        string     `json:"ref_doc_type"`
	RefDocID          *int64     `json:"ref_doc_id,omitempty"`
	RefDocNo          string     `json:"ref_doc_no"`
	StatementLineID   *int64     `json:"statement_line_id,omitempty"`
	Status            string     `json:"status"`
	ClearingDate      string     `json:"clearing_date,omitempty"`
	BounceReason      string     `json:"bounce_reason,omitempty"`
	JournalID         *int64     `json:"journal_id,omitempty"`
	Notes             string     `json:"notes,omitempty"`
	ClearedBy         string     `json:"cleared_by,omitempty"`
	CreatedBy         string     `json:"created_by,omitempty"`
	CreatedAt         time.Time  `json:"created_at"`
}

type FinGiroCreateInput struct {
	EntityID       int64   `json:"entity_id"`
	InstrumentNo   string  `json:"instrument_no"`
	Direction      string  `json:"direction"`
	InstrumentType string  `json:"instrument_type"`
	PartnerCode    string  `json:"partner_code"`
	PartnerName    string  `json:"partner_name"`
	BankName       string  `json:"bank_name"`
	BankAccountID  *int64  `json:"bank_account_id,omitempty"`
	IssueDate      string  `json:"issue_date"`
	MaturityDate   string  `json:"maturity_date"`
	Amount         float64 `json:"amount"`
	RefDocType     string  `json:"ref_doc_type"`
	RefDocID       *int64  `json:"ref_doc_id,omitempty"`
	RefDocNo       string  `json:"ref_doc_no"`
	Notes          string  `json:"notes"`
}

type FinGiroClearInput struct {
	ClearingDate    string  `json:"clearing_date"`
	DiscountAmount  float64 `json:"discount_amount"`
	BankAdminFee    float64 `json:"bank_admin_fee"`
	StatementLineID *int64  `json:"statement_line_id,omitempty"`
}

type FinGiroBounceInput struct {
	BounceReason string `json:"bounce_reason"`
}

// --- Seri Faktur Pajak (NSFP) & CoreTax XML ---

type FinTaxInvoiceSeries struct {
	SeriesID   int64     `json:"series_id"`
	TenantID   int64     `json:"tenant_id"`
	EntityID   int64     `json:"entity_id"`
	FiscalYear int       `json:"fiscal_year"`
	PrefixCode string    `json:"prefix_code"`
	StartNo    int64     `json:"start_no"`
	EndNo      int64     `json:"end_no"`
	CurrentNo  int64     `json:"current_no"`
	Remaining  int64     `json:"remaining"`
	IsActive   bool      `json:"is_active"`
	Notes      string    `json:"notes,omitempty"`
	CreatedAt  time.Time `json:"created_at"`
}

type FinTaxSeriesCreateInput struct {
	EntityID   int64  `json:"entity_id"`
	FiscalYear int    `json:"fiscal_year"`
	PrefixCode string `json:"prefix_code"`
	StartNo    int64  `json:"start_no"`
	EndNo      int64  `json:"end_no"`
	Notes      string `json:"notes"`
}

type FinTaxInvoice struct {
	TaxInvoiceID         int64      `json:"tax_invoice_id"`
	TenantID             int64      `json:"tenant_id"`
	EntityID             int64      `json:"entity_id"`
	SeriesID             *int64     `json:"series_id,omitempty"`
	TaxInvoiceNo         string     `json:"tax_invoice_no"`
	TxCode               string     `json:"tx_code"`
	ReplacementSeq       int        `json:"replacement_seq"`
	OriginalTaxInvoiceID *int64     `json:"original_tax_invoice_id,omitempty"`
	InvoiceDate          string     `json:"invoice_date"`
	ARInvoiceID          *int64     `json:"ar_invoice_id,omitempty"`
	ARInvoiceNo          string     `json:"ar_invoice_no"`
	BuyerNPWP            string     `json:"buyer_npwp"`
	BuyerNIK             string     `json:"buyer_nik"`
	BuyerName            string     `json:"buyer_name"`
	BuyerAddress         string     `json:"buyer_address"`
	DPPAmount            float64    `json:"dpp_amount"`
	PPNRate              float64    `json:"ppn_rate"`
	PPNAmount            float64    `json:"ppn_amount"`
	PPNBMAmount          float64    `json:"ppnbm_amount"`
	Status               string     `json:"status"`
	CoreTaxExportedAt    *time.Time `json:"coretax_exported_at,omitempty"`
	Notes                string     `json:"notes,omitempty"`
	CreatedBy            string     `json:"created_by,omitempty"`
	CreatedAt            time.Time  `json:"created_at"`
}

type FinTaxInvoiceIssueInput struct {
	EntityID     int64   `json:"entity_id"`
	SeriesID     int64   `json:"series_id"`
	TxCode       string  `json:"tx_code"`
	InvoiceDate  string  `json:"invoice_date"`
	ARInvoiceID  *int64  `json:"ar_invoice_id,omitempty"`
	BuyerNPWP    string  `json:"buyer_npwp"`
	BuyerNIK     string  `json:"buyer_nik"`
	BuyerName    string  `json:"buyer_name"`
	BuyerAddress string  `json:"buyer_address"`
	DPPAmount    float64 `json:"dpp_amount"`
	PPNRate      float64 `json:"ppn_rate"`
	PPNBMAmount  float64 `json:"ppnbm_amount"`
	Notes        string  `json:"notes"`
}

type FinTaxInvoiceReplaceInput struct {
	InvoiceDate string  `json:"invoice_date"`
	DPPAmount   float64 `json:"dpp_amount"`
	PPNRate     float64 `json:"ppn_rate"`
	Notes       string  `json:"notes"`
}
