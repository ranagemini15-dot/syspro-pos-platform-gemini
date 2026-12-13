package domain

import "time"

type FinBillingLineInput struct {
	AccountID  int64   `json:"account_id" binding:"required"`
	ItemDesc   string  `json:"item_desc" binding:"required"`
	Qty        float64 `json:"qty"`
	UnitPrice  float64 `json:"unit_price" binding:"required,gt=0"`
	EventCode  string  `json:"event_code,omitempty"`
	CostCenter string  `json:"cost_center,omitempty"`
}

type FinBillingLine struct {
	LineID        int64   `json:"line_id"`
	LineNo        int     `json:"line_no"`
	AccountID     int64   `json:"account_id"`
	AccountCode   string  `json:"account_code"`
	AccountName   string  `json:"account_name"`
	ItemDesc      string  `json:"item_desc"`
	Qty           float64 `json:"qty"`
	UnitPrice     float64 `json:"unit_price"`
	ForeignAmount float64 `json:"foreign_amount"`
	BaseAmount    float64 `json:"base_amount"`
	EventCode     *string `json:"event_code,omitempty"`
	CostCenter    *string `json:"cost_center,omitempty"`
}

type FinARInvoice struct {
	InvoiceID         int64            `json:"invoice_id"`
	InvoiceNo         string           `json:"invoice_no"`
	TenantID          int64            `json:"tenant_id"`
	EntityID          int64            `json:"entity_id"`
	BranchID          *int64           `json:"branch_id,omitempty"`
	OutletID          *int64           `json:"outlet_id,omitempty"`
	CustomerCode      string           `json:"customer_code"`
	CustomerName      string           `json:"customer_name"`
	InvoiceDate       string           `json:"invoice_date"`
	DueDate           string           `json:"due_date"`
	PaymentTermDays   int              `json:"payment_term_days"`
	CurrencyCode      string           `json:"currency_code"`
	ExchangeRate      float64          `json:"exchange_rate"`
	SubtotalForeign   float64          `json:"subtotal_foreign"`
	TaxForeign        float64          `json:"tax_foreign"`
	TotalForeign      float64          `json:"total_foreign"`
	SubtotalBase      float64          `json:"subtotal_base"`
	TaxBase           float64          `json:"tax_base"`
	TotalBase         float64          `json:"total_base"`
	PaidForeignAmount float64          `json:"paid_foreign_amount"`
	PaidBaseAmount    float64          `json:"paid_base_amount"`
	RemainingBase     float64          `json:"remaining_base"`
	TaxCode           string           `json:"tax_code"`
	TaxRate           float64          `json:"tax_rate"`
	EventID           *int64           `json:"event_id,omitempty"`
	BookingCode       *string          `json:"booking_code,omitempty"`
	DPAppliedForeign  float64          `json:"dp_applied_foreign"`
	DPAppliedBase     float64          `json:"dp_applied_base"`
	NetARForeign      float64          `json:"net_ar_foreign"`
	NetARBase         float64          `json:"net_ar_base"`
	EventCode         *string          `json:"event_code,omitempty"`
	ReferenceNo       *string          `json:"reference_no,omitempty"`
	Description       string           `json:"description"`
	Status            string           `json:"status"`
	JournalID         *int64           `json:"journal_id,omitempty"`
	JournalNo         *string          `json:"journal_no,omitempty"`
	ReversalJournalID *int64           `json:"reversal_journal_id,omitempty"`
	VoidReason        *string          `json:"void_reason,omitempty"`
	CreatedBy         string           `json:"created_by"`
	PostedBy          *string          `json:"posted_by,omitempty"`
	PostedAt          *time.Time       `json:"posted_at,omitempty"`
	CreatedAt         time.Time        `json:"created_at"`
	Lines             []FinBillingLine `json:"lines,omitempty"`
}

type FinARInvoiceCreateInput struct {
	EntityID         int64                 `json:"entity_id"`
	BranchID         *int64                `json:"branch_id,omitempty"`
	OutletID         *int64                `json:"outlet_id,omitempty"`
	CustomerCode     string                `json:"customer_code" binding:"required"`
	CustomerName     string                `json:"customer_name" binding:"required"`
	InvoiceDate      string                `json:"invoice_date" binding:"required"`
	PaymentTermDays  int                   `json:"payment_term_days"`
	CurrencyCode     string                `json:"currency_code"`
	ExchangeRate     float64               `json:"exchange_rate"`
	TaxCode          string                `json:"tax_code"`
	TaxRate          float64               `json:"tax_rate"`
	EventID          *int64                `json:"event_id,omitempty"`
	BookingCode      string                `json:"booking_code,omitempty"`
	DPAppliedForeign float64               `json:"dp_applied_foreign,omitempty"`
	EventCode        string                `json:"event_code"`
	ReferenceNo      string                `json:"reference_no"`
	Description      string                `json:"description" binding:"required"`
	PostImmediate    bool                  `json:"post_immediate"`
	Lines            []FinBillingLineInput `json:"lines" binding:"required,min=1"`
}

type FinAPBill struct {
	BillID              int64            `json:"bill_id"`
	BillNo              string           `json:"bill_no"`
	TenantID            int64            `json:"tenant_id"`
	EntityID            int64            `json:"entity_id"`
	BranchID            *int64           `json:"branch_id,omitempty"`
	OutletID            *int64           `json:"outlet_id,omitempty"`
	BillCategory        string           `json:"bill_category"` // SUPPLIER_PO, OPEX, CONSIGNMENT
	VendorCode          string           `json:"vendor_code"`
	VendorName          string           `json:"vendor_name"`
	VendorInvoiceNo     *string          `json:"vendor_invoice_no,omitempty"`
	POID                *int64           `json:"po_id,omitempty"`
	PONo                *string          `json:"po_no,omitempty"`
	GRNID               *int64           `json:"grn_id,omitempty"`
	GRNNo               *string          `json:"grn_no,omitempty"`
	MatchStatus         string           `json:"match_status"` // NON_PO, MATCHED, VARIANCE_PRICE, VARIANCE_QTY, OVER_BILLED
	POTotalAmount       float64          `json:"po_total_amount"`
	GRNTotalAmount      float64          `json:"grn_total_amount"`
	MatchVarianceAmount float64          `json:"match_variance_amount"`
	GRNAlreadyAccrued   bool             `json:"grn_already_accrued"`
	BillDate            string           `json:"bill_date"`
	DueDate             string           `json:"due_date"`
	PaymentTermDays     int              `json:"payment_term_days"`
	CurrencyCode        string           `json:"currency_code"`
	ExchangeRate        float64          `json:"exchange_rate"`
	SubtotalForeign     float64          `json:"subtotal_foreign"`
	TaxForeign          float64          `json:"tax_foreign"`
	WHTCode             string           `json:"wht_code"`
	WHTRate             float64          `json:"wht_rate"`
	WHTForeign          float64          `json:"wht_foreign"`
	TotalForeign        float64          `json:"total_foreign"`
	SubtotalBase        float64          `json:"subtotal_base"`
	TaxBase             float64          `json:"tax_base"`
	WHTBase             float64          `json:"wht_base"`
	TotalBase           float64          `json:"total_base"`
	PaidForeignAmount   float64          `json:"paid_foreign_amount"`
	PaidBaseAmount      float64          `json:"paid_base_amount"`
	RemainingBase       float64          `json:"remaining_base"`
	TaxCode             string           `json:"tax_code"`
	TaxRate             float64          `json:"tax_rate"`
	EventCode           *string          `json:"event_code,omitempty"`
	Description         string           `json:"description"`
	Status              string           `json:"status"`
	JournalID           *int64           `json:"journal_id,omitempty"`
	JournalNo           *string          `json:"journal_no,omitempty"`
	ReversalJournalID   *int64           `json:"reversal_journal_id,omitempty"`
	VoidReason          *string          `json:"void_reason,omitempty"`
	CreatedBy           string           `json:"created_by"`
	PostedBy            *string          `json:"posted_by,omitempty"`
	PostedAt            *time.Time       `json:"posted_at,omitempty"`
	CreatedAt           time.Time        `json:"created_at"`
	Lines               []FinBillingLine `json:"lines,omitempty"`
}

type FinAPBillCreateInput struct {
	EntityID        int64                 `json:"entity_id"`
	BranchID        *int64                `json:"branch_id,omitempty"`
	OutletID        *int64                `json:"outlet_id,omitempty"`
	BillCategory    string                `json:"bill_category"` // SUPPLIER_PO, OPEX, CONSIGNMENT
	VendorCode      string                `json:"vendor_code" binding:"required"`
	VendorName      string                `json:"vendor_name" binding:"required"`
	VendorInvoiceNo string                `json:"vendor_invoice_no"`
	POID            *int64                `json:"po_id,omitempty"`
	GRNID           *int64                `json:"grn_id,omitempty"`
	BillDate        string                `json:"bill_date" binding:"required"`
	PaymentTermDays int                   `json:"payment_term_days"`
	CurrencyCode    string                `json:"currency_code"`
	ExchangeRate    float64               `json:"exchange_rate"`
	TaxCode         string                `json:"tax_code"`
	TaxRate         float64               `json:"tax_rate"`
	WHTCode         string                `json:"wht_code"` // NONE, PPH21, PPH23, PPH4_2
	WHTRate         float64               `json:"wht_rate"`
	EventCode       string                `json:"event_code"`
	Description     string                `json:"description" binding:"required"`
	PostImmediate   bool                  `json:"post_immediate"`
	Lines           []FinBillingLineInput `json:"lines" binding:"required,min=1"`
}

type FinThreeWayMatchPreview struct {
	POID                *int64  `json:"po_id,omitempty"`
	PONo                string  `json:"po_no,omitempty"`
	GRNID               *int64  `json:"grn_id,omitempty"`
	GRNNo               string  `json:"grn_no,omitempty"`
	VendorCode          string  `json:"vendor_code"`
	VendorName          string  `json:"vendor_name"`
	CurrencyCode        string  `json:"currency_code"`
	POQtyTotal          float64 `json:"po_qty_total"`
	POAmountTotal       float64 `json:"po_amount_total"`
	GRNQtyTotal         float64 `json:"grn_qty_total"`
	GRNAmountTotal      float64 `json:"grn_amount_total"`
	AlreadyBilledAmount float64 `json:"already_billed_amount"`
	RemainingToBill     float64 `json:"remaining_to_bill"`
	GRNPostingStatus    string  `json:"grn_posting_status"`
	GRNAlreadyAccrued   bool    `json:"grn_already_accrued"`
	MatchStatus         string  `json:"match_status"`
	VarianceAmount      float64 `json:"variance_amount"`
	Notes               string  `json:"notes"`
}

type FinDocListFilter struct {
	TenantID  *int64
	EntityID  int64
	BranchID  *int64
	OutletID  *int64
	Status    string
	StartDate string
	EndDate   string
	Search    string
	Limit     int
}

type FinPaymentAllocationLineInput struct {
	OpenItemID             int64   `json:"open_item_id" binding:"required"`
	AllocatedForeignAmount float64 `json:"allocated_foreign_amount" binding:"required,gt=0"`
	WHTCode                string  `json:"wht_code,omitempty"` // NONE, PPH21, PPH23, PPH4_2
	WHTForeignAmount       float64 `json:"wht_foreign_amount,omitempty"`
	Memo                   string  `json:"memo,omitempty"`
}

type FinPaymentAllocationLine struct {
	AllocLineID            int64   `json:"alloc_line_id"`
	AllocationID           int64   `json:"allocation_id"`
	OpenItemID             int64   `json:"open_item_id"`
	SourceModule           string  `json:"source_module"`
	SourceDocNo            string  `json:"source_doc_no"`
	OpenItemCurrency       string  `json:"open_item_currency"`
	OriginalExchangeRate   float64 `json:"original_exchange_rate"`
	AllocatedForeignAmount float64 `json:"allocated_foreign_amount"`
	AllocatedOrigBase      float64 `json:"allocated_orig_base"`
	AllocatedSettledBase   float64 `json:"allocated_settled_base"`
	FXGainLossBase         float64 `json:"fx_gain_loss_base"`
	WHTCode                string  `json:"wht_code"`
	WHTForeignAmount       float64 `json:"wht_foreign_amount"`
	WHTBaseAmount          float64 `json:"wht_base_amount"`
	Memo                   *string `json:"memo,omitempty"`
}

type FinPaymentAllocation struct {
	AllocationID          int64                      `json:"allocation_id"`
	AllocationNo          string                     `json:"allocation_no"`
	TenantID              int64                      `json:"tenant_id"`
	EntityID              int64                      `json:"entity_id"`
	BranchID              *int64                     `json:"branch_id,omitempty"`
	OutletID              *int64                     `json:"outlet_id,omitempty"`
	AllocationType        string                     `json:"allocation_type"` // AR_RECEIPT, AP_PAYMENT, HRIS_SETTLEMENT
	PaymentDate           string                     `json:"payment_date"`
	CashAccountID         int64                      `json:"cash_account_id"`
	CashAccountCode       string                     `json:"cash_account_code"`
	CashAccountName       string                     `json:"cash_account_name"`
	CurrencyCode          string                     `json:"currency_code"`
	ExchangeRate          float64                    `json:"exchange_rate"`
	TotalAllocatedForeign float64                    `json:"total_allocated_foreign"`
	TotalAllocatedBase    float64                    `json:"total_allocated_base"`
	TotalWHTBase          float64                    `json:"total_wht_base"`
	TotalFXGainLoss       float64                    `json:"total_fx_gain_loss"`
	BankAdminFeeBase      float64                    `json:"bank_admin_fee_base"`
	NetCashBase           float64                    `json:"net_cash_base"`
	PartnerType           *string                    `json:"partner_type,omitempty"`
	PartnerID             *string                    `json:"partner_id,omitempty"`
	PartnerName           *string                    `json:"partner_name,omitempty"`
	HRISBatchNo           *string                    `json:"hris_batch_no,omitempty"`
	ReferenceNo           *string                    `json:"reference_no,omitempty"`
	Description           string                     `json:"description"`
	Status                string                     `json:"status"`
	JournalID             *int64                     `json:"journal_id,omitempty"`
	JournalNo             *string                    `json:"journal_no,omitempty"`
	ReversalJournalID     *int64                     `json:"reversal_journal_id,omitempty"`
	VoidReason            *string                    `json:"void_reason,omitempty"`
	CreatedBy             string                     `json:"created_by"`
	CreatedAt             time.Time                  `json:"created_at"`
	Lines                 []FinPaymentAllocationLine `json:"lines,omitempty"`
}

type FinPaymentAllocationCreateInput struct {
	EntityID         int64                           `json:"entity_id"`
	BranchID         *int64                          `json:"branch_id,omitempty"`
	OutletID         *int64                          `json:"outlet_id,omitempty"`
	AllocationType   string                          `json:"allocation_type" binding:"required"` // AR_RECEIPT, AP_PAYMENT, HRIS_SETTLEMENT
	PaymentDate      string                          `json:"payment_date" binding:"required"`
	CashAccountID    int64                           `json:"cash_account_id" binding:"required"`
	CurrencyCode     string                          `json:"currency_code"`
	ExchangeRate     float64                         `json:"exchange_rate"`
	BankAdminFeeBase float64                         `json:"bank_admin_fee_base"`
	PartnerType      string                          `json:"partner_type"`
	PartnerID        string                          `json:"partner_id"`
	PartnerName      string                          `json:"partner_name"`
	HRISBatchNo      string                          `json:"hris_batch_no"`
	ReferenceNo      string                          `json:"reference_no"`
	Description      string                          `json:"description" binding:"required"`
	Lines            []FinPaymentAllocationLineInput `json:"lines" binding:"required,min=1"`
}

type FinHRISDeductionBatchRow struct {
	BatchNo        string  `json:"batch_no"`
	ItemCount      int64   `json:"item_count"`
	OpenCount      int64   `json:"open_count"`
	EmployeeCount  int64   `json:"employee_count"`
	FirstDocDate   string  `json:"first_doc_date"`
	LastDocDate    string  `json:"last_doc_date"`
	OriginalAmount float64 `json:"original_amount"`
	SettledAmount  float64 `json:"settled_amount"`
	RemainingAmt   float64 `json:"remaining_amount"`
	BatchStatus    string  `json:"batch_status"` // OPEN, PARTIAL, SETTLED
}

type FinHRISBatchSettleInput struct {
	EntityID         int64   `json:"entity_id"`
	BranchID         *int64  `json:"branch_id,omitempty"`
	OutletID         *int64  `json:"outlet_id,omitempty"`
	BatchNo          string  `json:"batch_no"`
	OpenItemIDs      []int64 `json:"open_item_ids,omitempty"`
	PaymentDate      string  `json:"payment_date" binding:"required"`
	CashAccountID    int64   `json:"cash_account_id" binding:"required"`
	BankAdminFeeBase float64 `json:"bank_admin_fee_base"`
	ReferenceNo      string  `json:"reference_no"`
	Description      string  `json:"description"`
}

type FinEventBillingLinePreview struct {
	Source      string  `json:"source"` // EVENT_BOOKING | T_PAKET
	PackageCode string  `json:"package_code,omitempty"`
	ItemDesc    string  `json:"item_desc"`
	Qty         float64 `json:"qty"`
	UnitPrice   float64 `json:"unit_price"`
	LineTotal   float64 `json:"line_total"`
}

type FinEventBillingCandidate struct {
	EventID               int64                        `json:"event_id"`
	KodeEvent             string                       `json:"kode_event"`
	BookingCode           string                       `json:"booking_code,omitempty"`
	NamaEvent             string                       `json:"nama_event"`
	EventCategory         string                       `json:"event_category"`
	EventStartDate        string                       `json:"event_start_date"`
	EventEndDate          string                       `json:"event_end_date"`
	CustomerCode          string                       `json:"customer_code"`
	CustomerName          string                       `json:"customer_name"`
	VisitorCount          int                          `json:"visitor_count"`
	PackageCode           string                       `json:"package_code,omitempty"`
	PackageName           string                       `json:"package_name,omitempty"`
	PackagePricePerPax    float64                      `json:"package_price_per_pax"`
	EstimatedPackageTotal float64                      `json:"estimated_package_total"`
	PaymentStatus         string                       `json:"payment_status"`
	DPAmount              float64                      `json:"dp_amount"`
	PaidAmount            float64                      `json:"paid_amount"`
	VerifiedDPAmount      float64                      `json:"verified_dp_amount"`
	GLOpenDPAmount        float64                      `json:"gl_open_dp_amount"`
	PendingGLDPAmount     float64                      `json:"pending_gl_dp_amount"`
	AlreadyBilledBase     float64                      `json:"already_billed_base"`
	SuggestedLines        []FinEventBillingLinePreview `json:"suggested_lines"`
}

type FinAPGRNCandidate struct {
	GRNID               int64   `json:"grn_id"`
	GRNNo               string  `json:"grn_no"`
	GRNDate             string  `json:"grn_date"`
	POID                *int64  `json:"po_id,omitempty"`
	PONo                string  `json:"po_no,omitempty"`
	KodeSuplier         string  `json:"kode_suplier"`
	SupplierName        string  `json:"supplier_name"`
	SupplierDocNo       string  `json:"supplier_doc_no,omitempty"`
	ReceiptSource       string  `json:"receipt_source"`
	CurrencyCode        string  `json:"currency_code"`
	PaymentTermDay      int     `json:"payment_term_day"`
	TotalQty            float64 `json:"total_qty"`
	TotalCost           float64 `json:"total_cost"`
	LandedCostAdd       float64 `json:"landed_cost_add"`
	GRNTotalAmount      float64 `json:"grn_total_amount"`
	POTotalAmount       float64 `json:"po_total_amount"`
	Status              string  `json:"status"`
	GLPostingStatus     string  `json:"gl_posting_status"`
	GRNAlreadyAccrued   bool    `json:"grn_already_accrued"`
	AlreadyBilledAmount float64 `json:"already_billed_amount"`
	RemainingToBill     float64 `json:"remaining_to_bill"`
}

type FinAPPOCandidate struct {
	POID                int64   `json:"po_id"`
	PONo                string  `json:"po_no"`
	PODate              string  `json:"po_date"`
	KodeSuplier         string  `json:"kode_suplier"`
	SupplierName        string  `json:"supplier_name"`
	CurrencyCode        string  `json:"currency_code"`
	PaymentTermDay      int     `json:"payment_term_day"`
	GrandTotal          float64 `json:"grand_total"`
	Status              string  `json:"status"`
	GRNTotalAmount      float64 `json:"grn_total_amount"`
	GRNCount            int     `json:"grn_count"`
	AlreadyBilledAmount float64 `json:"already_billed_amount"`
	RemainingToBill     float64 `json:"remaining_to_bill"`
}

type FinAPReceiptCandidatesResponse struct {
	GRNs []FinAPGRNCandidate `json:"grns"`
	POs  []FinAPPOCandidate  `json:"pos"`
}
