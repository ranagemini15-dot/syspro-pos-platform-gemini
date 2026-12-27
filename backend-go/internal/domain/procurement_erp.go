package domain

import "time"

type P2PListFilter struct {
	Status string
	Search string
	Limit  int
}

// ============================================================================
// PURCHASE REQUISITION (PR)
// ============================================================================

type PurchaseRequisition struct {
	PRID              int64                     `json:"pr_id"`
	PRNo              string                    `json:"pr_no"`
	TenantID          int64                     `json:"tenant_id"`
	EntityID          int64                     `json:"entity_id"`
	BranchID          *int64                    `json:"branch_id,omitempty"`
	OutletID          *int64                    `json:"outlet_id,omitempty"`
	WarehouseID       int64                     `json:"warehouse_id"`
	WarehouseName     string                    `json:"warehouse_name,omitempty"`
	PRType            string                    `json:"pr_type"`
	PRDate            string                    `json:"pr_date"`
	NeededDate        string                    `json:"needed_date,omitempty"`
	RequesterName     string                    `json:"requester_name,omitempty"`
	Department        string                    `json:"department,omitempty"`
	CostCenter        string                    `json:"cost_center,omitempty"`
	EstimatedTotal    float64                   `json:"estimated_total"`
	Status            string                    `json:"status"`
	ApprovalRequestID *int64                    `json:"approval_request_id,omitempty"`
	ConvertedPOID     *int64                    `json:"converted_po_id,omitempty"`
	Notes             string                    `json:"notes,omitempty"`
	ApprovedBy        string                    `json:"approved_by,omitempty"`
	ApprovedAt        *time.Time                `json:"approved_at,omitempty"`
	CreatedBy         string                    `json:"created_by,omitempty"`
	CreatedAt         time.Time                 `json:"created_at"`
	UpdatedAt         time.Time                 `json:"updated_at"`
	ItemCount         int                       `json:"item_count,omitempty"`
	Items             []PurchaseRequisitionItem `json:"items,omitempty"`
}

type PurchaseRequisitionItem struct {
	PRItemID          int64   `json:"pr_item_id"`
	PRID              int64   `json:"pr_id"`
	Seq               int     `json:"seq"`
	KodeProduk        string  `json:"kode_produk"`
	ItemDesc          string  `json:"item_desc"`
	UOM               string  `json:"uom"`
	QtyRequested      float64 `json:"qty_requested"`
	QtyOrderedPO      float64 `json:"qty_ordered_po"`
	EstUnitCost       float64 `json:"est_unit_cost"`
	EstLineTotal      float64 `json:"est_line_total"`
	PreferredSupplier string  `json:"preferred_supplier,omitempty"`
	Notes             string  `json:"notes,omitempty"`
}

type PurchaseRequisitionItemInput struct {
	KodeProduk        string  `json:"kode_produk"`
	ItemDesc          string  `json:"item_desc,omitempty"`
	UOM               string  `json:"uom,omitempty"`
	QtyRequested      float64 `json:"qty_requested"`
	EstUnitCost       float64 `json:"est_unit_cost"`
	PreferredSupplier string  `json:"preferred_supplier,omitempty"`
	Notes             string  `json:"notes,omitempty"`
}

type PurchaseRequisitionCreateInput struct {
	WarehouseID   int64                          `json:"warehouse_id"`
	PRType        string                         `json:"pr_type"`
	PRDate        string                         `json:"pr_date"`
	NeededDate    string                         `json:"needed_date"`
	RequesterName string                         `json:"requester_name"`
	Department    string                         `json:"department"`
	CostCenter    string                         `json:"cost_center"`
	Notes         string                         `json:"notes"`
	Items         []PurchaseRequisitionItemInput `json:"items"`
}

// ============================================================================
// RFQ & VENDOR COMPARISON
// ============================================================================

type PurchaseRFQ struct {
	RFQID               int64              `json:"rfq_id"`
	RFQNo               string             `json:"rfq_no"`
	PRID                *int64             `json:"pr_id,omitempty"`
	TenantID            int64              `json:"tenant_id"`
	EntityID            int64              `json:"entity_id"`
	BranchID            *int64             `json:"branch_id,omitempty"`
	OutletID            *int64             `json:"outlet_id,omitempty"`
	WarehouseID         int64              `json:"warehouse_id"`
	WarehouseName       string             `json:"warehouse_name,omitempty"`
	RFQDate             string             `json:"rfq_date"`
	ClosingDate         string             `json:"closing_date,omitempty"`
	Title               string             `json:"title"`
	Status              string             `json:"status"`
	AwardedSupplierCode string             `json:"awarded_supplier_code,omitempty"`
	AwardedPOID         *int64             `json:"awarded_po_id,omitempty"`
	Notes               string             `json:"notes,omitempty"`
	CreatedBy           string             `json:"created_by,omitempty"`
	CreatedAt           time.Time          `json:"created_at"`
	UpdatedAt           time.Time          `json:"updated_at"`
	QuoteCount          int                `json:"quote_count,omitempty"`
	Items               []PurchaseRFQItem  `json:"items,omitempty"`
	Quotes              []PurchaseRFQQuote `json:"quotes,omitempty"`
}

type PurchaseRFQItem struct {
	RFQItemID    int64   `json:"rfq_item_id"`
	RFQID        int64   `json:"rfq_id"`
	Seq          int     `json:"seq"`
	KodeProduk   string  `json:"kode_produk"`
	ItemDesc     string  `json:"item_desc"`
	UOM          string  `json:"uom"`
	QtyRequested float64 `json:"qty_requested"`
	Notes        string  `json:"notes,omitempty"`
}

type PurchaseRFQQuoteLine struct {
	KodeProduk string  `json:"kode_produk"`
	UnitCost   float64 `json:"unit_cost"`
	Qty        float64 `json:"qty"`
	LineTotal  float64 `json:"line_total"`
}

type PurchaseRFQQuote struct {
	QuoteID         int64                  `json:"quote_id"`
	RFQID           int64                  `json:"rfq_id"`
	KodeSuplier     string                 `json:"kode_suplier"`
	SupplierName    string                 `json:"supplier_name"`
	LeadTimeDays    int                    `json:"lead_time_days"`
	PaymentTermDays int                    `json:"payment_term_days"`
	TotalQuoted     float64                `json:"total_quoted"`
	QuoteItems      []PurchaseRFQQuoteLine `json:"quote_items"`
	Notes           string                 `json:"notes,omitempty"`
	IsWinner        bool                   `json:"is_winner"`
	QuotedAt        time.Time              `json:"quoted_at"`
}

type PurchaseRFQItemInput struct {
	KodeProduk   string  `json:"kode_produk"`
	ItemDesc     string  `json:"item_desc,omitempty"`
	UOM          string  `json:"uom,omitempty"`
	QtyRequested float64 `json:"qty_requested"`
	Notes        string  `json:"notes,omitempty"`
}

type PurchaseRFQCreateInput struct {
	PRID        *int64                 `json:"pr_id,omitempty"`
	WarehouseID int64                  `json:"warehouse_id"`
	RFQDate     string                 `json:"rfq_date"`
	ClosingDate string                 `json:"closing_date"`
	Title       string                 `json:"title"`
	Notes       string                 `json:"notes"`
	Items       []PurchaseRFQItemInput `json:"items"`
}

type PurchaseRFQQuoteInput struct {
	KodeSuplier     string                 `json:"kode_suplier"`
	SupplierName    string                 `json:"supplier_name"`
	LeadTimeDays    int                    `json:"lead_time_days"`
	PaymentTermDays int                    `json:"payment_term_days"`
	TotalQuoted     float64                `json:"total_quoted"`
	QuoteItems      []PurchaseRFQQuoteLine `json:"quote_items"`
	Notes           string                 `json:"notes"`
}

// ============================================================================
// PURCHASE RETURN (RTV) & AP DEBIT NOTE (DN)
// ============================================================================

type PurchaseReturnDN struct {
	RTVID            int64                  `json:"rtv_id"`
	DNNo             string                 `json:"dn_no"`
	TenantID         int64                  `json:"tenant_id"`
	EntityID         int64                  `json:"entity_id"`
	BranchID         *int64                 `json:"branch_id,omitempty"`
	OutletID         *int64                 `json:"outlet_id,omitempty"`
	WarehouseID      int64                  `json:"warehouse_id"`
	WarehouseName    string                 `json:"warehouse_name,omitempty"`
	POID             *int64                 `json:"po_id,omitempty"`
	GRNID            *int64                 `json:"grn_id,omitempty"`
	APBillID         *int64                 `json:"ap_bill_id,omitempty"`
	ReturnDate       string                 `json:"return_date"`
	KodeSuplier      string                 `json:"kode_suplier"`
	SupplierName     string                 `json:"supplier_name"`
	Reason           string                 `json:"reason"`
	DeductStock      bool                   `json:"deduct_stock"`
	Subtotal         float64                `json:"subtotal"`
	TaxPct           float64                `json:"tax_pct"`
	TaxAmount        float64                `json:"tax_amount"`
	TotalDebitAmount float64                `json:"total_debit_amount"`
	Status           string                 `json:"status"`
	PostedAt         *time.Time             `json:"posted_at,omitempty"`
	PostedBy         string                 `json:"posted_by,omitempty"`
	CreatedBy        string                 `json:"created_by,omitempty"`
	CreatedAt        time.Time              `json:"created_at"`
	UpdatedAt        time.Time              `json:"updated_at"`
	Items            []PurchaseReturnDNItem `json:"items,omitempty"`
}

type PurchaseReturnDNItem struct {
	RTVItemID   int64   `json:"rtv_item_id"`
	RTVID       int64   `json:"rtv_id"`
	LocationID  *int64  `json:"location_id,omitempty"`
	KodeProduk  string  `json:"kode_produk"`
	NamaProduk  string  `json:"nama_produk"`
	UOM         string  `json:"uom"`
	QtyReturned float64 `json:"qty_returned"`
	UnitCost    float64 `json:"unit_cost"`
	LineTotal   float64 `json:"line_total"`
	Notes       string  `json:"notes,omitempty"`
}

type PurchaseReturnDNItemInput struct {
	LocationID  *int64  `json:"location_id,omitempty"`
	KodeProduk  string  `json:"kode_produk"`
	NamaProduk  string  `json:"nama_produk,omitempty"`
	UOM         string  `json:"uom,omitempty"`
	QtyReturned float64 `json:"qty_returned"`
	UnitCost    float64 `json:"unit_cost"`
	Notes       string  `json:"notes,omitempty"`
}

type PurchaseReturnDNCreateInput struct {
	WarehouseID  int64                       `json:"warehouse_id"`
	POID         *int64                      `json:"po_id,omitempty"`
	GRNID        *int64                      `json:"grn_id,omitempty"`
	APBillID     *int64                      `json:"ap_bill_id,omitempty"`
	ReturnDate   string                      `json:"return_date"`
	KodeSuplier  string                      `json:"kode_suplier"`
	SupplierName string                      `json:"supplier_name"`
	Reason       string                      `json:"reason"`
	DeductStock  bool                        `json:"deduct_stock"`
	TaxPct       float64                     `json:"tax_pct"`
	Items        []PurchaseReturnDNItemInput `json:"items"`
}

// ============================================================================
// LANDED COST ALLOCATION VOUCHER
// ============================================================================

type LandedCostVoucher struct {
	LandedCostID     int64            `json:"landed_cost_id"`
	LCNo             string           `json:"lc_no"`
	TenantID         int64            `json:"tenant_id"`
	EntityID         int64            `json:"entity_id"`
	WarehouseID      int64            `json:"warehouse_id"`
	WarehouseName    string           `json:"warehouse_name,omitempty"`
	GRNID            int64            `json:"grn_id"`
	GRNNo            string           `json:"grn_no,omitempty"`
	CostDate         string           `json:"cost_date"`
	VendorCode       string           `json:"vendor_code,omitempty"`
	VendorName       string           `json:"vendor_name,omitempty"`
	CostCategory     string           `json:"cost_category"`
	AllocationMethod string           `json:"allocation_method"`
	TotalCost        float64          `json:"total_cost"`
	Status           string           `json:"status"`
	Notes            string           `json:"notes,omitempty"`
	PostedAt         *time.Time       `json:"posted_at,omitempty"`
	PostedBy         string           `json:"posted_by,omitempty"`
	CreatedBy        string           `json:"created_by,omitempty"`
	CreatedAt        time.Time        `json:"created_at"`
	UpdatedAt        time.Time        `json:"updated_at"`
	Items            []LandedCostItem `json:"items,omitempty"`
}

type LandedCostItem struct {
	LCItemID      int64   `json:"lc_item_id"`
	LandedCostID  int64   `json:"landed_cost_id"`
	GRNItemID     *int64  `json:"grn_item_id,omitempty"`
	KodeProduk    string  `json:"kode_produk"`
	NamaProduk    string  `json:"nama_produk"`
	QtyReceived   float64 `json:"qty_received"`
	BaseValue     float64 `json:"base_value"`
	AllocatedCost float64 `json:"allocated_cost"`
	AddedUnitCost float64 `json:"added_unit_cost"`
}

type LandedCostCreateInput struct {
	GRNID            int64   `json:"grn_id"`
	CostDate         string  `json:"cost_date"`
	VendorCode       string  `json:"vendor_code"`
	VendorName       string  `json:"vendor_name"`
	CostCategory     string  `json:"cost_category"`
	AllocationMethod string  `json:"allocation_method"` // BY_VALUE | BY_QTY
	TotalCost        float64 `json:"total_cost"`
	Notes            string  `json:"notes"`
}
