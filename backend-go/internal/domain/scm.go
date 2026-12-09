package domain

import "time"

// PurchaseOrder represents a procurement order header (public.t_scm_purchase_order).
type PurchaseOrder struct {
	POID              int64               `json:"po_id"`
	TenantID          int64               `json:"tenant_id"`
	EntityID          int64               `json:"entity_id"`
	EntityName        string              `json:"entity_name,omitempty"`
	BranchID          *int64              `json:"branch_id,omitempty"`
	OutletID          *int64              `json:"outlet_id,omitempty"`
	WarehouseID       int64               `json:"warehouse_id"`
	WarehouseCode     string              `json:"warehouse_code,omitempty"`
	WarehouseName     string              `json:"warehouse_name,omitempty"`
	PONo              string              `json:"po_no"`
	PODate            string              `json:"po_date"`
	ExpectedDate      *string             `json:"expected_date,omitempty"`
	KodeSuplier       string              `json:"kode_suplier"`
	SupplierName      string              `json:"supplier_name"`
	CurrencyCode      string              `json:"currency_code"`
	PaymentTermDay    int                 `json:"payment_term_day"`
	Subtotal          float64             `json:"subtotal"`
	DiscountAmount    float64             `json:"discount_amount"`
	TaxAmount         float64             `json:"tax_amount"`
	GrandTotal        float64             `json:"grand_total"`
	Status            string              `json:"status"`
	SupplierAckStatus string              `json:"supplier_ack_status"`
	SupplierAckAt     *time.Time          `json:"supplier_ack_at,omitempty"`
	SupplierAckBy     *string             `json:"supplier_ack_by,omitempty"`
	SupplierETADate   *string             `json:"supplier_eta_date,omitempty"`
	SupplierAckNote   *string             `json:"supplier_ack_note,omitempty"`
	Notes             *string             `json:"notes,omitempty"`
	ApprovedBy        *string             `json:"approved_by,omitempty"`
	ApprovedAt        *time.Time          `json:"approved_at,omitempty"`
	CreatedBy         *string             `json:"created_by,omitempty"`
	CreatedAt         time.Time           `json:"created_at"`
	ItemCount         int                 `json:"item_count,omitempty"`
	TotalOrdered      float64             `json:"total_ordered,omitempty"`
	TotalReceived     float64             `json:"total_received,omitempty"`
	Items             []PurchaseOrderItem `json:"items,omitempty"`
}

// PurchaseOrderItem represents a procurement line item (public.t_scm_purchase_order_item).
type PurchaseOrderItem struct {
	POItemID    int64   `json:"po_item_id"`
	POID        int64   `json:"po_id"`
	Seq         int     `json:"seq"`
	KodeProduk  string  `json:"kode_produk"`
	NamaProduk  string  `json:"nama_produk"`
	UOM         string  `json:"uom"`
	QtyOrdered  float64 `json:"qty_ordered"`
	QtyReceived float64 `json:"qty_received"`
	UnitCost    float64 `json:"unit_cost"`
	DiscountPct float64 `json:"discount_pct"`
	TaxPct      float64 `json:"tax_pct"`
	LineTotal   float64 `json:"line_total"`
	Notes       *string `json:"notes,omitempty"`
}

// PurchaseOrderCreateInput creates a new Purchase Order with line items.
type PurchaseOrderCreateInput struct {
	WarehouseID    int64                      `json:"warehouse_id"`
	KodeSuplier    string                     `json:"kode_suplier"`
	PODate         string                     `json:"po_date"`
	ExpectedDate   string                     `json:"expected_date"`
	PaymentTermDay int                        `json:"payment_term_day"`
	DiscountAmount float64                    `json:"discount_amount"`
	TaxAmount      float64                    `json:"tax_amount"`
	AutoApprove    bool                       `json:"auto_approve"`
	Notes          string                     `json:"notes"`
	Items          []PurchaseOrderItemPayload `json:"items"`
}

type PurchaseOrderItemPayload struct {
	KodeProduk  string  `json:"kode_produk"`
	UOM         string  `json:"uom"`
	QtyOrdered  float64 `json:"qty_ordered"`
	UnitCost    float64 `json:"unit_cost"`
	DiscountPct float64 `json:"discount_pct"`
	TaxPct      float64 `json:"tax_pct"`
	Notes       string  `json:"notes"`
}

// GoodsReceipt represents a Goods Receipt Note header (public.t_scm_goods_receipt).
type GoodsReceipt struct {
	GRNID              int64              `json:"grn_id"`
	TenantID           int64              `json:"tenant_id"`
	EntityID           int64              `json:"entity_id"`
	EntityName         string             `json:"entity_name,omitempty"`
	BranchID           *int64             `json:"branch_id,omitempty"`
	OutletID           *int64             `json:"outlet_id,omitempty"`
	WarehouseID        int64              `json:"warehouse_id"`
	WarehouseCode      string             `json:"warehouse_code,omitempty"`
	WarehouseName      string             `json:"warehouse_name,omitempty"`
	ReceiptSource      string             `json:"receipt_source"` // FROM_PO, INVENTORY_REQUEST, INTERNAL_PUSH, EVENT_SUPPORT, DIRECT_SUPPLIER
	POID               *int64             `json:"po_id,omitempty"`
	PONo               *string            `json:"po_no,omitempty"`
	ASNID              *int64             `json:"asn_id,omitempty"`
	ASNNo              *string            `json:"asn_no,omitempty"`
	HasDiscrepancy     bool               `json:"has_discrepancy"`
	DiscrepancySummary *string            `json:"discrepancy_summary,omitempty"`
	RequestID          *int64             `json:"request_id,omitempty"`
	RequestNo          *string            `json:"request_no,omitempty"`
	SourceEntityID     *int64             `json:"source_entity_id,omitempty"`
	SourceEntityName   *string            `json:"source_entity_name,omitempty"`
	EventID            *int               `json:"event_id,omitempty"`
	EventName          *string            `json:"event_name,omitempty"`
	GRNNo              string             `json:"grn_no"`
	GRNDate            string             `json:"grn_date"`
	SupplierDocNo      *string            `json:"supplier_doc_no,omitempty"`
	KodeSuplier        *string            `json:"kode_suplier,omitempty"`
	SupplierName       *string            `json:"supplier_name,omitempty"`
	TotalQty           float64            `json:"total_qty"`
	TotalCost          float64            `json:"total_cost"`
	LandedCostAdd      float64            `json:"landed_cost_add"`
	Status             string             `json:"status"`
	Notes              *string            `json:"notes,omitempty"`
	ReceivedBy         *string            `json:"received_by,omitempty"`
	CreatedAt          time.Time          `json:"created_at"`
	Items              []GoodsReceiptItem `json:"items,omitempty"`
}

// GoodsReceiptItem represents a received item with bin/batch/expiry (public.t_scm_goods_receipt_item).
type GoodsReceiptItem struct {
	GRNItemID           int64   `json:"grn_item_id"`
	GRNID               int64   `json:"grn_id"`
	POItemID            *int64  `json:"po_item_id,omitempty"`
	ASNItemID           *int64  `json:"asn_item_id,omitempty"`
	RequestItemID       *int64  `json:"request_item_id,omitempty"`
	LocationID          *int64  `json:"location_id,omitempty"`
	LocationCode        *string `json:"location_code,omitempty"`
	KodeProduk          string  `json:"kode_produk"`
	NamaProduk          string  `json:"nama_produk,omitempty"`
	QtyExpected         float64 `json:"qty_expected"`
	QtyReceived         float64 `json:"qty_received"`
	QtyDamaged          float64 `json:"qty_damaged"`
	UnitCost            float64 `json:"unit_cost"`
	LandedUnitCost      float64 `json:"landed_unit_cost"`
	BatchNo             *string `json:"batch_no,omitempty"`
	ExpiryDate          *string `json:"expiry_date,omitempty"`
	DiscrepancyReason   *string `json:"discrepancy_reason,omitempty"`
	DiscrepancyNote     *string `json:"discrepancy_note,omitempty"`
	DiscrepancyPhotoURL *string `json:"discrepancy_photo_url,omitempty"`
	Notes               *string `json:"notes,omitempty"`
}

// GoodsReceiptCreateInput receives stock from PO, Inventory Request, Internal Group Drop, Event Support, or Direct Supplier.
type GoodsReceiptCreateInput struct {
	ReceiptSource      string                    `json:"receipt_source"`
	POID               *int64                    `json:"po_id,omitempty"`
	ASNID              *int64                    `json:"asn_id,omitempty"`
	RequestID          *int64                    `json:"request_id,omitempty"`
	SourceEntityID     *int64                    `json:"source_entity_id,omitempty"`
	EventID            *int                      `json:"event_id,omitempty"`
	WarehouseID        int64                     `json:"warehouse_id"`
	KodeSuplier        string                    `json:"kode_suplier"`
	GRNDate            string                    `json:"grn_date"`
	SupplierDocNo      string                    `json:"supplier_doc_no"`
	LandedCostAdd      float64                   `json:"landed_cost_add"`
	UpdateHPP          bool                      `json:"update_hpp"`
	DiscrepancySummary string                    `json:"discrepancy_summary"`
	Notes              string                    `json:"notes"`
	Items              []GoodsReceiptItemPayload `json:"items"`
}

type GoodsReceiptItemPayload struct {
	POItemID            *int64  `json:"po_item_id,omitempty"`
	ASNItemID           *int64  `json:"asn_item_id,omitempty"`
	RequestItemID       *int64  `json:"request_item_id,omitempty"`
	LocationID          *int64  `json:"location_id,omitempty"`
	KodeProduk          string  `json:"kode_produk"`
	NamaProduk          string  `json:"nama_produk,omitempty"`
	KodeBarcode         string  `json:"kode_barcode,omitempty"`
	KodeISBN            string  `json:"kode_isbn,omitempty"`
	Satuan              string  `json:"satuan,omitempty"`
	HargaJual           float64 `json:"harga_jual,omitempty"`
	QtyExpected         float64 `json:"qty_expected,omitempty"`
	QtyReceived         float64 `json:"qty_received"`
	QtyDamaged          float64 `json:"qty_damaged,omitempty"`
	UnitCost            float64 `json:"unit_cost"`
	BatchNo             string  `json:"batch_no"`
	ExpiryDate          string  `json:"expiry_date"`
	DiscrepancyReason   string  `json:"discrepancy_reason,omitempty"`
	DiscrepancyNote     string  `json:"discrepancy_note,omitempty"`
	DiscrepancyPhotoURL string  `json:"discrepancy_photo_url,omitempty"`
	Notes               string  `json:"notes"`
}

// InventoryRequest represents a store replenishment or event/exhibition support request (public.t_scm_inventory_request).
type InventoryRequest struct {
	RequestID            int64                  `json:"request_id"`
	TenantID             int64                  `json:"tenant_id"`
	RequestNo            string                 `json:"request_no"`
	RequestDate          string                 `json:"request_date"`
	NeededDate           *string                `json:"needed_date,omitempty"`
	RequestType          string                 `json:"request_type"` // STORE_REPLENISHMENT, EVENT_SUPPORT, INTERNAL_PROCUREMENT
	RequestEntityID      int64                  `json:"request_entity_id"`
	RequestEntityName    string                 `json:"request_entity_name,omitempty"`
	RequestWarehouseID   int64                  `json:"request_warehouse_id"`
	RequestWarehouseCode string                 `json:"request_warehouse_code,omitempty"`
	RequestWarehouseName string                 `json:"request_warehouse_name,omitempty"`
	SourceEntityID       *int64                 `json:"source_entity_id,omitempty"`
	SourceEntityName     *string                `json:"source_entity_name,omitempty"`
	SourceWarehouseID    *int64                 `json:"source_warehouse_id,omitempty"`
	SourceWarehouseName  *string                `json:"source_warehouse_name,omitempty"`
	EventID              *int                   `json:"event_id,omitempty"`
	EventName            *string                `json:"event_name,omitempty"`
	Status               string                 `json:"status"`
	Notes                *string                `json:"notes,omitempty"`
	ApprovedBy           *string                `json:"approved_by,omitempty"`
	CreatedBy            *string                `json:"created_by,omitempty"`
	CreatedAt            time.Time              `json:"created_at"`
	ItemCount            int                    `json:"item_count,omitempty"`
	TotalRequested       float64                `json:"total_requested,omitempty"`
	TotalFulfilled       float64                `json:"total_fulfilled,omitempty"`
	Items                []InventoryRequestItem `json:"items,omitempty"`
}

type InventoryRequestItem struct {
	RequestItemID int64   `json:"request_item_id"`
	RequestID     int64   `json:"request_id"`
	Seq           int     `json:"seq"`
	KodeProduk    string  `json:"kode_produk"`
	NamaProduk    string  `json:"nama_produk"`
	UOM           string  `json:"uom"`
	QtyRequested  float64 `json:"qty_requested"`
	QtyFulfilled  float64 `json:"qty_fulfilled"`
	EstUnitCost   float64 `json:"est_unit_cost"`
	Notes         *string `json:"notes,omitempty"`
}

type InventoryRequestCreateInput struct {
	RequestType        string                        `json:"request_type"`
	RequestWarehouseID int64                         `json:"request_warehouse_id"`
	SourceEntityID     *int64                        `json:"source_entity_id,omitempty"`
	SourceWarehouseID  *int64                        `json:"source_warehouse_id,omitempty"`
	EventID            *int                          `json:"event_id,omitempty"`
	RequestDate        string                        `json:"request_date"`
	NeededDate         string                        `json:"needed_date"`
	AutoApprove        bool                          `json:"auto_approve"`
	Notes              string                        `json:"notes"`
	Items              []InventoryRequestItemPayload `json:"items"`
}

type InventoryRequestItemPayload struct {
	KodeProduk   string  `json:"kode_produk"`
	UOM          string  `json:"uom"`
	QtyRequested float64 `json:"qty_requested"`
	EstUnitCost  float64 `json:"est_unit_cost"`
	Notes        string  `json:"notes"`
}

// StockTransfer represents a multi-warehouse or inter-company transfer (public.t_scm_stock_transfer).
type StockTransfer struct {
	TransferID        int64               `json:"transfer_id"`
	TenantID          int64               `json:"tenant_id"`
	TransferNo        string              `json:"transfer_no"`
	TransferDate      string              `json:"transfer_date"`
	TransferMode      string              `json:"transfer_mode"` // INTERNAL, INTER_COMPANY, CONSIGNMENT_EVENT
	FromEntityID      int64               `json:"from_entity_id"`
	FromEntityName    string              `json:"from_entity_name,omitempty"`
	FromWarehouseID   int64               `json:"from_warehouse_id"`
	FromWarehouseCode string              `json:"from_warehouse_code,omitempty"`
	FromWarehouseName string              `json:"from_warehouse_name,omitempty"`
	ToEntityID        int64               `json:"to_entity_id"`
	ToEntityName      string              `json:"to_entity_name,omitempty"`
	ToWarehouseID     int64               `json:"to_warehouse_id"`
	ToWarehouseCode   string              `json:"to_warehouse_code,omitempty"`
	ToWarehouseName   string              `json:"to_warehouse_name,omitempty"`
	Status            string              `json:"status"`
	ShippedAt         *time.Time          `json:"shipped_at,omitempty"`
	ShippedBy         *string             `json:"shipped_by,omitempty"`
	ReceivedAt        *time.Time          `json:"received_at,omitempty"`
	ReceivedBy        *string             `json:"received_by,omitempty"`
	TotalQtyShipped   float64             `json:"total_qty_shipped"`
	TotalQtyReceived  float64             `json:"total_qty_received"`
	TotalValue        float64             `json:"total_value"`
	Notes             *string             `json:"notes,omitempty"`
	CreatedBy         *string             `json:"created_by,omitempty"`
	CreatedAt         time.Time           `json:"created_at"`
	IntercoInvoiceNo  *string             `json:"interco_invoice_no,omitempty"`
	Items             []StockTransferItem `json:"items,omitempty"`
}

// StockTransferItem represents a transfer line item (public.t_scm_stock_transfer_item).
type StockTransferItem struct {
	TransferItemID int64   `json:"transfer_item_id"`
	TransferID     int64   `json:"transfer_id"`
	KodeProduk     string  `json:"kode_produk"`
	NamaProduk     string  `json:"nama_produk,omitempty"`
	FromLocationID *int64  `json:"from_location_id,omitempty"`
	ToLocationID   *int64  `json:"to_location_id,omitempty"`
	BatchNo        *string `json:"batch_no,omitempty"`
	ExpiryDate     *string `json:"expiry_date,omitempty"`
	QtyRequested   float64 `json:"qty_requested"`
	QtyShipped     float64 `json:"qty_shipped"`
	QtyReceived    float64 `json:"qty_received"`
	UnitCost       float64 `json:"unit_cost"`
	TransferPrice  float64 `json:"transfer_price"`
	Notes          *string `json:"notes,omitempty"`
}

type StockTransferCreateInput struct {
	FromWarehouseID int64                      `json:"from_warehouse_id"`
	ToWarehouseID   int64                      `json:"to_warehouse_id"`
	TransferDate    string                     `json:"transfer_date"`
	TransferMode    string                     `json:"transfer_mode"`
	AutoShip        bool                       `json:"auto_ship"`
	Notes           string                     `json:"notes"`
	Items           []StockTransferItemPayload `json:"items"`
}

type StockTransferItemPayload struct {
	KodeProduk     string  `json:"kode_produk"`
	FromLocationID *int64  `json:"from_location_id,omitempty"`
	ToLocationID   *int64  `json:"to_location_id,omitempty"`
	BatchNo        string  `json:"batch_no"`
	ExpiryDate     string  `json:"expiry_date"`
	QtyRequested   float64 `json:"qty_requested"`
	UnitCost       float64 `json:"unit_cost"`
	TransferPrice  float64 `json:"transfer_price"`
	Notes          string  `json:"notes"`
}

type StockTransferReceiveInput struct {
	Notes string                          `json:"notes"`
	Items []StockTransferReceiveItemInput `json:"items,omitempty"`
}

type StockTransferReceiveItemInput struct {
	TransferItemID int64   `json:"transfer_item_id"`
	QtyReceived    float64 `json:"qty_received"`
	ToLocationID   *int64  `json:"to_location_id,omitempty"`
}

// SupplierStockSalesFilter filters the consolidated Supplier Stock & Sales report.
type SupplierStockSalesFilter struct {
	StartDate     string
	EndDate       string
	EntityID      *int64
	WarehouseID   *int64
	KodePameran   string
	KodeSuplier   string
	KodeSupliers  []string
	Search        string
	OnlySold      bool
	OnlyUnsettled bool
}

// SupplierStockSalesRow aggregates Procurement (GRN), POS Sales, and Current Stock per Supplier.
type SupplierStockSalesRow struct {
	KodeSuplier       string  `json:"kode_suplier"`
	NamaSuplier       string  `json:"nama_suplier"`
	KotaSuplier       string  `json:"kota_suplier,omitempty"`
	TeleponSuplier    string  `json:"telepon_suplier,omitempty"`
	TotalSKU          int     `json:"total_sku"`
	QtyDiterimaGRN    float64 `json:"qty_diterima_grn"`
	NilaiDiterimaGRN  float64 `json:"nilai_diterima_grn"`
	QtyTerjual        float64 `json:"qty_terjual"`
	QtyAlreadySettled float64 `json:"qty_already_settled"`
	OmzetKotor        float64 `json:"omzet_kotor"`
	DiskonItem        float64 `json:"diskon_item"`
	OmzetBersih       float64 `json:"omzet_bersih"`
	TotalHPP          float64 `json:"total_hpp"`
	EstimasiMargin    float64 `json:"estimasi_margin"`
	StokSaatIni       float64 `json:"stok_saat_ini"`
	NilaiStokSaatIni  float64 `json:"nilai_stok_saat_ini"`
	SellThroughPct    float64 `json:"sell_through_pct"`
}

// SupplierStockSalesProductRow breaks down Supplier Stock & Sales per SKU (ERP XML/Excel ready).
type SupplierStockSalesProductRow struct {
	KodeSuplier       string  `json:"kode_suplier,omitempty"`
	NamaSuplier       string  `json:"nama_suplier,omitempty"`
	StatusPajak       string  `json:"status_pajak"`
	KodeProduk        string  `json:"kode_produk"`
	NamaProduk        string  `json:"nama_produk"`
	KodeBarcode       string  `json:"kode_barcode,omitempty"`
	HargaJual         float64 `json:"harga_jual"`
	HPP               float64 `json:"hpp"`
	QtyDiterimaGRN    float64 `json:"qty_diterima_grn"`
	NilaiDiterimaGRN  float64 `json:"nilai_diterima_grn"`
	QtyTerjual        float64 `json:"qty_terjual"`
	QtyAlreadySettled float64 `json:"qty_already_settled"`
	OmzetKotor        float64 `json:"omzet_kotor"`
	DiskonItem        float64 `json:"diskon_item"`
	OmzetBersih       float64 `json:"omzet_bersih"`
	DiscAvg           float64 `json:"disc_avg"` // Percentage 0..100 for ERP DataSet import (sod_disc = disc_avg / 100)
	TotalHPP          float64 `json:"total_hpp"`
	StokSaatIni       float64 `json:"stok_saat_ini"`
	NilaiStokSaatIni  float64 `json:"nilai_stok_saat_ini"`
}
