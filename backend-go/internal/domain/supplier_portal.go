package domain

import "time"

// SupplierPortalAccount represents a B2B supplier login account stored in t_user (role_id = 10).
type SupplierPortalAccount struct {
	UserID          int64      `json:"user_id"`
	TenantID        int64      `json:"tenant_id"`
	SupplierCode    string     `json:"supplier_code"`
	SupplierName    string     `json:"supplier_name,omitempty"`
	UserName        string     `json:"user_name"`
	FullName        string     `json:"full_name"`
	Email           string     `json:"email,omitempty"`
	Phone           string     `json:"phone,omitempty"`
	SupplierSubRole string     `json:"supplier_sub_role"` // OWNER | SALES_OPS | FINANCE | WAREHOUSE
	IsActive        bool       `json:"is_active"`
	CreatedAt       *time.Time `json:"created_at,omitempty"`
}

type SupplierPortalAccountUpsertInput struct {
	UserID          int64  `json:"user_id"`
	SupplierCode    string `json:"supplier_code"`
	UserName        string `json:"user_name" binding:"required"`
	FullName        string `json:"full_name" binding:"required"`
	Email           string `json:"email"`
	Phone           string `json:"phone"`
	Password        string `json:"password"`
	SupplierSubRole string `json:"supplier_sub_role"` // OWNER | SALES_OPS | FINANCE | WAREHOUSE
	IsActive        *bool  `json:"is_active"`
}

// SupplierPortalProfile carries supplier master metadata & privacy settings shown inside /supplier portal.
type SupplierPortalProfile struct {
	KodeSuplier           string `json:"kode_suplier"`
	NamaSuplier           string `json:"nama_suplier"`
	KotaSuplier           string `json:"kota_suplier,omitempty"`
	TeleponSuplier        string `json:"telepon_suplier,omitempty"`
	EmailSuplier          string `json:"email_suplier,omitempty"`
	KontakSuplier         string `json:"kontak_suplier,omitempty"`
	BusinessModel         string `json:"business_model"` // OUTRIGHT | CONSIGNMENT | HYBRID
	PortalEnabled         bool   `json:"portal_enabled"`
	PortalShowRetailPrice bool   `json:"portal_show_retail_price"`
	LeadTimeDays          int    `json:"lead_time_days"`
	PaymentTermsDays      int    `json:"payment_terms_days"`
	MinOrderQty           int    `json:"min_order_qty"`
	SupplierSubRole       string `json:"supplier_sub_role"`
}

// SupplierPortalOverview is the executive KPI & VMI summary for /supplier dashboard.
type SupplierPortalOverview struct {
	Profile            SupplierPortalProfile `json:"profile"`
	StartDate          string                `json:"start_date"`
	EndDate            string                `json:"end_date"`
	TotalSKU           int                   `json:"total_sku"`
	TotalStockQty      float64               `json:"total_stock_qty"`
	TotalStockValueHPP float64               `json:"total_stock_value_hpp"`
	QtySoldPeriod      float64               `json:"qty_sold_period"`
	TotalHPPPeriod     float64               `json:"total_hpp_period"`
	OmzetBersihPeriod  float64               `json:"omzet_bersih_period,omitempty"` // Hidden when portal_show_retail_price = false
	QtyGRNPeriod       float64               `json:"qty_grn_period"`
	ValGRNPeriod       float64               `json:"val_grn_period"`
	SellThroughPct     float64               `json:"sell_through_pct"`
	OutOfStockCount    int                   `json:"out_of_stock_count"`
	LowStockCount      int                   `json:"low_stock_count"`
	DeadStockCount     int                   `json:"dead_stock_count"`
	OpenPOCount        int                   `json:"open_po_count"`
	PostedGRNCount     int                   `json:"posted_grn_count"`
}

type SupplierStockWarehouseBreakdown struct {
	WarehouseName string  `json:"warehouse_name"`
	Qty           float64 `json:"qty"`
}

type SupplierPortalStockRow struct {
	KodeProduk          string                            `json:"kode_produk"`
	KodeBarcode         string                            `json:"kode_barcode,omitempty"`
	NamaProduk          string                            `json:"nama_produk"`
	Category            string                            `json:"category,omitempty"`
	HPP                 float64                           `json:"hpp"`
	RetailPrice         float64                           `json:"retail_price,omitempty"` // Only populated when portal_show_retail_price = true
	QtyStock            float64                           `json:"qty_stock"`
	StockValueHPP       float64                           `json:"stock_value_hpp"`
	QtySold30D          float64                           `json:"qty_sold_30d"`
	AvgDailySales       float64                           `json:"avg_daily_sales"`
	DOIDays             *float64                          `json:"doi_days"` // nil when avg_daily_sales == 0
	SellThrough30DPct   float64                           `json:"sell_through_30d_pct"`
	StockStatus         string                            `json:"stock_status"` // OUT_OF_STOCK | LOW_STOCK | DEAD_STOCK | HEALTHY
	SuggestedRestockQty int                               `json:"suggested_restock_qty"`
	Warehouses          []SupplierStockWarehouseBreakdown `json:"warehouses,omitempty"`
}

type SupplierPortalSalesRow struct {
	KodeProduk       string  `json:"kode_produk"`
	NamaProduk       string  `json:"nama_produk"`
	Tanggal          string  `json:"tanggal,omitempty"`           // Populated in mode=detail
	InvoiceNo        string  `json:"invoice_no,omitempty"`        // Populated in mode=detail
	OutletName       string  `json:"outlet_name,omitempty"`       // Populated in mode=detail
	SettlementNo     string  `json:"settlement_no,omitempty"`     // STL-... when already closed
	SettlementStatus string  `json:"settlement_status,omitempty"` // UNSETTLED | CLOSED | SUPPLIER_CONFIRMED | PAID
	QtySold          float64 `json:"qty_sold"`
	UnitHPP          float64 `json:"unit_hpp"`
	TotalHPP         float64 `json:"total_hpp"`
	RetailPrice      float64 `json:"retail_price,omitempty"` // Only when portal_show_retail_price = true
	DiskonItem       float64 `json:"diskon_item,omitempty"`  // Only when portal_show_retail_price = true
	OmzetBersih      float64 `json:"omzet_bersih,omitempty"` // Only when portal_show_retail_price = true
}

type SupplierPortalSalesResult struct {
	Mode              string                   `json:"mode"`              // sku | detail
	SettlementFilter  string                   `json:"settlement_filter"` // UNSETTLED | SETTLED | ALL
	StartDate         string                   `json:"start_date"`
	EndDate           string                   `json:"end_date"`
	ShowRetailPrice   bool                     `json:"show_retail_price"`
	TotalQty          float64                  `json:"total_qty"`
	TotalHPP          float64                  `json:"total_hpp"`
	TotalOmzetBersih  float64                  `json:"total_omzet_bersih,omitempty"`
	AlreadySettledQty float64                  `json:"already_settled_qty"`
	AlreadySettledHPP float64                  `json:"already_settled_hpp"`
	Items             []SupplierPortalSalesRow `json:"items"`
}

type SupplierPortalPORow struct {
	POID              int64   `json:"po_id"`
	PONumber          string  `json:"po_number"`
	PODate            string  `json:"po_date"`
	ExpectedDate      string  `json:"expected_date,omitempty"`
	WarehouseName     string  `json:"warehouse_name,omitempty"`
	Status            string  `json:"status"`
	SupplierAckStatus string  `json:"supplier_ack_status"`
	SupplierETADate   string  `json:"supplier_eta_date,omitempty"`
	SupplierAckBy     string  `json:"supplier_ack_by,omitempty"`
	SupplierAckNote   string  `json:"supplier_ack_note,omitempty"`
	ASNCount          int     `json:"asn_count"`
	TotalItems        int     `json:"total_items"`
	TotalQtyOrder     float64 `json:"total_qty_order"`
	TotalQtyRecv      float64 `json:"total_qty_recv"`
	GrandTotal        float64 `json:"grand_total"`
	Notes             string  `json:"notes,omitempty"`
}

type SupplierPortalGRNRow struct {
	GRNID              int64   `json:"grn_id"`
	GRNNumber          string  `json:"grn_number"`
	GRNDate            string  `json:"grn_date"`
	PONumber           string  `json:"po_number,omitempty"`
	ASNNumber          string  `json:"asn_number,omitempty"`
	ReferenceDocNo     string  `json:"reference_doc_no,omitempty"`
	WarehouseName      string  `json:"warehouse_name,omitempty"`
	Status             string  `json:"status"`
	HasDiscrepancy     bool    `json:"has_discrepancy"`
	DiscrepancySummary string  `json:"discrepancy_summary,omitempty"`
	TotalItems         int     `json:"total_items"`
	TotalQtyRecv       float64 `json:"total_qty_recv"`
	GrandTotal         float64 `json:"grand_total"`
	Notes              string  `json:"notes,omitempty"`
}

type SupplierPortalOrdersResult struct {
	PurchaseOrders []SupplierPortalPORow  `json:"purchase_orders"`
	GoodsReceipts  []SupplierPortalGRNRow `json:"goods_receipts"`
}
