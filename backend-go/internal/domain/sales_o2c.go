package domain

import "time"

type O2CListFilter struct {
	Status string
	Search string
	Limit  int
}

type O2CLinePayload struct {
	KodeProduk  string  `json:"kode_produk"`
	NamaProduk  string  `json:"nama_produk,omitempty"`
	UOM         string  `json:"uom,omitempty"`
	Qty         float64 `json:"qty"`
	UnitPrice   float64 `json:"unit_price"`
	DiscountPct float64 `json:"discount_pct,omitempty"`
	Notes       string  `json:"notes,omitempty"`
}

// ============================================================================
// SALES QUOTATION (SQ)
// ============================================================================

type SalesQuotation struct {
	QuotationID        int64                `json:"quotation_id"`
	QuotationNo        string               `json:"quotation_no"`
	RevNo              int                  `json:"rev_no"`
	TenantID           int64                `json:"tenant_id"`
	EntityID           int64                `json:"entity_id"`
	BranchID           *int64               `json:"branch_id,omitempty"`
	OutletID           *int64               `json:"outlet_id,omitempty"`
	WarehouseID        *int64               `json:"warehouse_id,omitempty"`
	WarehouseName      string               `json:"warehouse_name,omitempty"`
	QuotationDate      string               `json:"quotation_date"`
	ValidUntil         string               `json:"valid_until,omitempty"`
	CustomerID         *int64               `json:"customer_id,omitempty"`
	KodeCustomer       string               `json:"kode_customer"`
	CustomerName       string               `json:"customer_name"`
	PaymentTermDays    int                  `json:"payment_term_days"`
	CurrencyCode       string               `json:"currency_code"`
	Subtotal           float64              `json:"subtotal"`
	DiscountAmount     float64              `json:"discount_amount"`
	TaxPct             float64              `json:"tax_pct"`
	TaxAmount          float64              `json:"tax_amount"`
	GrandTotal         float64              `json:"grand_total"`
	Status             string               `json:"status"`
	ConvertedSOID      *int64               `json:"converted_so_id,omitempty"`
	Notes              string               `json:"notes,omitempty"`
	TermsAndConditions string               `json:"terms_and_conditions,omitempty"`
	CreatedBy          string               `json:"created_by,omitempty"`
	CreatedAt          time.Time            `json:"created_at"`
	UpdatedAt          time.Time            `json:"updated_at"`
	ItemCount          int                  `json:"item_count,omitempty"`
	Items              []SalesQuotationItem `json:"items,omitempty"`
}

type SalesQuotationItem struct {
	QuotationItemID int64   `json:"quotation_item_id"`
	QuotationID     int64   `json:"quotation_id"`
	Seq             int     `json:"seq"`
	KodeProduk      string  `json:"kode_produk"`
	NamaProduk      string  `json:"nama_produk"`
	UOM             string  `json:"uom"`
	Qty             float64 `json:"qty"`
	UnitPrice       float64 `json:"unit_price"`
	DiscountPct     float64 `json:"discount_pct"`
	LineTotal       float64 `json:"line_total"`
	Notes           string  `json:"notes,omitempty"`
}

type SalesQuotationCreateInput struct {
	WarehouseID        int64            `json:"warehouse_id"`
	QuotationDate      string           `json:"quotation_date"`
	ValidUntil         string           `json:"valid_until"`
	CustomerID         *int64           `json:"customer_id,omitempty"`
	KodeCustomer       string           `json:"kode_customer"`
	CustomerName       string           `json:"customer_name"`
	PaymentTermDays    int              `json:"payment_term_days"`
	CurrencyCode       string           `json:"currency_code"`
	DiscountAmount     float64          `json:"discount_amount"`
	TaxPct             float64          `json:"tax_pct"`
	Notes              string           `json:"notes"`
	TermsAndConditions string           `json:"terms_and_conditions"`
	Items              []O2CLinePayload `json:"items"`
}

// ============================================================================
// SALES ORDER (SO)
// ============================================================================

type SalesOrder struct {
	SOID                 int64            `json:"so_id"`
	SONo                 string           `json:"so_no"`
	QuotationID          *int64           `json:"quotation_id,omitempty"`
	TenantID             int64            `json:"tenant_id"`
	EntityID             int64            `json:"entity_id"`
	BranchID             *int64           `json:"branch_id,omitempty"`
	OutletID             *int64           `json:"outlet_id,omitempty"`
	WarehouseID          int64            `json:"warehouse_id"`
	WarehouseName        string           `json:"warehouse_name,omitempty"`
	OrderDate            string           `json:"order_date"`
	ExpectedDeliveryDate string           `json:"expected_delivery_date,omitempty"`
	CustomerID           *int64           `json:"customer_id,omitempty"`
	KodeCustomer         string           `json:"kode_customer"`
	CustomerName         string           `json:"customer_name"`
	CustomerPONo         string           `json:"customer_po_no,omitempty"`
	ShippingAddress      string           `json:"shipping_address,omitempty"`
	PaymentTermDays      int              `json:"payment_term_days"`
	CurrencyCode         string           `json:"currency_code"`
	Subtotal             float64          `json:"subtotal"`
	DiscountAmount       float64          `json:"discount_amount"`
	TaxPct               float64          `json:"tax_pct"`
	TaxAmount            float64          `json:"tax_amount"`
	GrandTotal           float64          `json:"grand_total"`
	CreditCheckStatus    string           `json:"credit_check_status"`
	CreditCheckNote      string           `json:"credit_check_note,omitempty"`
	ApprovalRequestID    *int64           `json:"approval_request_id,omitempty"`
	Status               string           `json:"status"`
	Notes                string           `json:"notes,omitempty"`
	ConfirmedBy          string           `json:"confirmed_by,omitempty"`
	ConfirmedAt          *time.Time       `json:"confirmed_at,omitempty"`
	CreatedBy            string           `json:"created_by,omitempty"`
	CreatedAt            time.Time        `json:"created_at"`
	UpdatedAt            time.Time        `json:"updated_at"`
	ItemCount            int              `json:"item_count,omitempty"`
	Items                []SalesOrderItem `json:"items,omitempty"`
}

type SalesOrderItem struct {
	SOItemID        int64   `json:"so_item_id"`
	SOID            int64   `json:"so_id"`
	Seq             int     `json:"seq"`
	KodeProduk      string  `json:"kode_produk"`
	NamaProduk      string  `json:"nama_produk"`
	UOM             string  `json:"uom"`
	QtyOrdered      float64 `json:"qty_ordered"`
	QtyReserved     float64 `json:"qty_reserved"`
	QtyDelivered    float64 `json:"qty_delivered"`
	QtyInvoiced     float64 `json:"qty_invoiced"`
	UnitPrice       float64 `json:"unit_price"`
	DiscountPct     float64 `json:"discount_pct"`
	LineTotal       float64 `json:"line_total"`
	UnitHPPSnapshot float64 `json:"unit_hpp_snapshot"`
	Notes           string  `json:"notes,omitempty"`
}

type SalesOrderCreateInput struct {
	QuotationID          *int64           `json:"quotation_id,omitempty"`
	WarehouseID          int64            `json:"warehouse_id"`
	OrderDate            string           `json:"order_date"`
	ExpectedDeliveryDate string           `json:"expected_delivery_date"`
	CustomerID           *int64           `json:"customer_id,omitempty"`
	KodeCustomer         string           `json:"kode_customer"`
	CustomerName         string           `json:"customer_name"`
	CustomerPONo         string           `json:"customer_po_no"`
	ShippingAddress      string           `json:"shipping_address"`
	PaymentTermDays      int              `json:"payment_term_days"`
	CurrencyCode         string           `json:"currency_code"`
	DiscountAmount       float64          `json:"discount_amount"`
	TaxPct               float64          `json:"tax_pct"`
	Notes                string           `json:"notes"`
	Items                []O2CLinePayload `json:"items"`
}

// ============================================================================
// DELIVERY ORDER (DO / SURAT JALAN)
// ============================================================================

type DeliveryOrder struct {
	DOID              int64               `json:"do_id"`
	DONo              string              `json:"do_no"`
	SOID              *int64              `json:"so_id,omitempty"`
	SONo              string              `json:"so_no,omitempty"`
	TenantID          int64               `json:"tenant_id"`
	EntityID          int64               `json:"entity_id"`
	BranchID          *int64              `json:"branch_id,omitempty"`
	OutletID          *int64              `json:"outlet_id,omitempty"`
	WarehouseID       int64               `json:"warehouse_id"`
	WarehouseName     string              `json:"warehouse_name,omitempty"`
	DODate            string              `json:"do_date"`
	CustomerID        *int64              `json:"customer_id,omitempty"`
	KodeCustomer      string              `json:"kode_customer"`
	CustomerName      string              `json:"customer_name"`
	ShippingAddress   string              `json:"shipping_address,omitempty"`
	DriverName        string              `json:"driver_name,omitempty"`
	VehicleNo         string              `json:"vehicle_no,omitempty"`
	CourierName       string              `json:"courier_name,omitempty"`
	TrackingNo        string              `json:"tracking_no,omitempty"`
	PODReceivedBy     string              `json:"pod_received_by,omitempty"`
	PODReceivedAt     *time.Time          `json:"pod_received_at,omitempty"`
	PODAttachmentUUID string              `json:"pod_attachment_uuid,omitempty"`
	ARInvoiceID       *int64              `json:"ar_invoice_id,omitempty"`
	ARInvoiceNo       string              `json:"ar_invoice_no,omitempty"`
	TotalQty          float64             `json:"total_qty"`
	TotalCostHPP      float64             `json:"total_cost_hpp"`
	Status            string              `json:"status"`
	ShippedAt         *time.Time          `json:"shipped_at,omitempty"`
	ShippedBy         string              `json:"shipped_by,omitempty"`
	Notes             string              `json:"notes,omitempty"`
	CreatedBy         string              `json:"created_by,omitempty"`
	CreatedAt         time.Time           `json:"created_at"`
	UpdatedAt         time.Time           `json:"updated_at"`
	Items             []DeliveryOrderItem `json:"items,omitempty"`
}

type DeliveryOrderItem struct {
	DOItemID    int64   `json:"do_item_id"`
	DOID        int64   `json:"do_id"`
	SOItemID    *int64  `json:"so_item_id,omitempty"`
	LocationID  *int64  `json:"location_id,omitempty"`
	KodeProduk  string  `json:"kode_produk"`
	NamaProduk  string  `json:"nama_produk"`
	UOM         string  `json:"uom"`
	BatchNo     string  `json:"batch_no,omitempty"`
	ExpiryDate  string  `json:"expiry_date,omitempty"`
	QtyShipped  float64 `json:"qty_shipped"`
	UnitPrice   float64 `json:"unit_price"`
	UnitCostHPP float64 `json:"unit_cost_hpp"`
	LineTotal   float64 `json:"line_total"`
	Notes       string  `json:"notes,omitempty"`
}

type DeliveryOrderItemInput struct {
	SOItemID   *int64  `json:"so_item_id,omitempty"`
	LocationID *int64  `json:"location_id,omitempty"`
	KodeProduk string  `json:"kode_produk"`
	BatchNo    string  `json:"batch_no,omitempty"`
	ExpiryDate string  `json:"expiry_date,omitempty"`
	QtyShipped float64 `json:"qty_shipped"`
	Notes      string  `json:"notes,omitempty"`
}

type DeliveryOrderCreateInput struct {
	SOID            int64                    `json:"so_id"`
	DODate          string                   `json:"do_date"`
	ShippingAddress string                   `json:"shipping_address"`
	DriverName      string                   `json:"driver_name"`
	VehicleNo       string                   `json:"vehicle_no"`
	CourierName     string                   `json:"courier_name"`
	TrackingNo      string                   `json:"tracking_no"`
	Notes           string                   `json:"notes"`
	Items           []DeliveryOrderItemInput `json:"items"`
}

type DeliveryOrderPODInput struct {
	PODReceivedBy     string `json:"pod_received_by"`
	PODAttachmentUUID string `json:"pod_attachment_uuid"`
	Notes             string `json:"notes"`
}

// ============================================================================
// SALES RETURN & CREDIT NOTE (CN)
// ============================================================================

type SalesReturnCN struct {
	ReturnID           int64               `json:"return_id"`
	CNNo               string              `json:"cn_no"`
	TenantID           int64               `json:"tenant_id"`
	EntityID           int64               `json:"entity_id"`
	BranchID           *int64              `json:"branch_id,omitempty"`
	OutletID           *int64              `json:"outlet_id,omitempty"`
	WarehouseID        int64               `json:"warehouse_id"`
	WarehouseName      string              `json:"warehouse_name,omitempty"`
	SOID               *int64              `json:"so_id,omitempty"`
	DOID               *int64              `json:"do_id,omitempty"`
	ARInvoiceID        *int64              `json:"ar_invoice_id,omitempty"`
	ReturnDate         string              `json:"return_date"`
	CustomerID         *int64              `json:"customer_id,omitempty"`
	KodeCustomer       string              `json:"kode_customer"`
	CustomerName       string              `json:"customer_name"`
	Reason             string              `json:"reason"`
	RestockToWarehouse bool                `json:"restock_to_warehouse"`
	Subtotal           float64             `json:"subtotal"`
	TaxPct             float64             `json:"tax_pct"`
	TaxAmount          float64             `json:"tax_amount"`
	TotalCreditAmount  float64             `json:"total_credit_amount"`
	Status             string              `json:"status"`
	PostedAt           *time.Time          `json:"posted_at,omitempty"`
	PostedBy           string              `json:"posted_by,omitempty"`
	CreatedBy          string              `json:"created_by,omitempty"`
	CreatedAt          time.Time           `json:"created_at"`
	UpdatedAt          time.Time           `json:"updated_at"`
	Items              []SalesReturnCNItem `json:"items,omitempty"`
}

type SalesReturnCNItem struct {
	ReturnItemID int64   `json:"return_item_id"`
	ReturnID     int64   `json:"return_id"`
	DOItemID     *int64  `json:"do_item_id,omitempty"`
	LocationID   *int64  `json:"location_id,omitempty"`
	KodeProduk   string  `json:"kode_produk"`
	NamaProduk   string  `json:"nama_produk"`
	UOM          string  `json:"uom"`
	QtyReturned  float64 `json:"qty_returned"`
	UnitPrice    float64 `json:"unit_price"`
	UnitCostHPP  float64 `json:"unit_cost_hpp"`
	LineTotal    float64 `json:"line_total"`
	Notes        string  `json:"notes,omitempty"`
}

type SalesReturnCNItemInput struct {
	DOItemID    *int64  `json:"do_item_id,omitempty"`
	LocationID  *int64  `json:"location_id,omitempty"`
	KodeProduk  string  `json:"kode_produk"`
	NamaProduk  string  `json:"nama_produk,omitempty"`
	UOM         string  `json:"uom,omitempty"`
	QtyReturned float64 `json:"qty_returned"`
	UnitPrice   float64 `json:"unit_price"`
	UnitCostHPP float64 `json:"unit_cost_hpp,omitempty"`
	Notes       string  `json:"notes,omitempty"`
}

type SalesReturnCNCreateInput struct {
	WarehouseID        int64                    `json:"warehouse_id"`
	SOID               *int64                   `json:"so_id,omitempty"`
	DOID               *int64                   `json:"do_id,omitempty"`
	ARInvoiceID        *int64                   `json:"ar_invoice_id,omitempty"`
	ReturnDate         string                   `json:"return_date"`
	CustomerID         *int64                   `json:"customer_id,omitempty"`
	KodeCustomer       string                   `json:"kode_customer"`
	CustomerName       string                   `json:"customer_name"`
	Reason             string                   `json:"reason"`
	RestockToWarehouse bool                     `json:"restock_to_warehouse"`
	TaxPct             float64                  `json:"tax_pct"`
	Items              []SalesReturnCNItemInput `json:"items"`
}
