package domain

import "time"

// POAcknowledgeInput is submitted by a B2B Supplier to digitally acknowledge a Purchase Order.
type POAcknowledgeInput struct {
	AckStatus string `json:"ack_status" binding:"required"` // ACKNOWLEDGED | PARTIAL_ACK | REJECTED
	ETADate   string `json:"eta_date"`                      // YYYY-MM-DD
	Note      string `json:"note"`
}

// ASNShipment represents a paperless Advance Shipping Notice / e-Surat Jalan with QR verification token.
type ASNShipment struct {
	ASNID         int64             `json:"asn_id"`
	TenantID      int64             `json:"tenant_id"`
	EntityID      int64             `json:"entity_id"`
	EntityName    string            `json:"entity_name,omitempty"`
	WarehouseID   int64             `json:"warehouse_id"`
	WarehouseCode string            `json:"warehouse_code,omitempty"`
	WarehouseName string            `json:"warehouse_name,omitempty"`
	POID          *int64            `json:"po_id,omitempty"`
	PONo          string            `json:"po_no,omitempty"`
	KodeSuplier   string            `json:"kode_suplier"`
	SupplierName  string            `json:"supplier_name,omitempty"`
	ASNNo         string            `json:"asn_no"`
	QRToken       string            `json:"qr_token"`
	SupplierSJNo  string            `json:"supplier_sj_no,omitempty"`
	ShipDate      string            `json:"ship_date"`
	ETADate       string            `json:"eta_date,omitempty"`
	CarrierName   string            `json:"carrier_name,omitempty"`
	TrackingNo    string            `json:"tracking_no,omitempty"`
	DriverName    string            `json:"driver_name,omitempty"`
	DriverPhone   string            `json:"driver_phone,omitempty"`
	TotalQty      float64           `json:"total_qty"`
	TotalReceived float64           `json:"total_received"`
	TotalColli    int               `json:"total_colli"`
	ItemCount     int               `json:"item_count"`
	Status        string            `json:"status"` // SHIPPED | PARTIAL_RECEIVED | RECEIVED | CANCELLED
	Notes         string            `json:"notes,omitempty"`
	GRNID         *int64            `json:"grn_id,omitempty"`
	GRNNo         string            `json:"grn_no,omitempty"`
	CreatedBy     string            `json:"created_by,omitempty"`
	CreatedAt     time.Time         `json:"created_at"`
	Items         []ASNShipmentItem `json:"items,omitempty"`
}

// ASNShipmentItem is a line item on an Advance Shipping Notice.
type ASNShipmentItem struct {
	ASNItemID   int64   `json:"asn_item_id"`
	ASNID       int64   `json:"asn_id"`
	POItemID    *int64  `json:"po_item_id,omitempty"`
	KodeProduk  string  `json:"kode_produk"`
	NamaProduk  string  `json:"nama_produk"`
	KodeBarcode string  `json:"kode_barcode,omitempty"`
	UOM         string  `json:"uom"`
	QtyShipped  float64 `json:"qty_shipped"`
	QtyReceived float64 `json:"qty_received"`
	UnitCost    float64 `json:"unit_cost"`
	BatchNo     string  `json:"batch_no,omitempty"`
	ExpiryDate  string  `json:"expiry_date,omitempty"`
	Notes       string  `json:"notes,omitempty"`
}

// ASNCreateInput is submitted by a B2B Supplier to issue an e-Surat Jalan (ASN) for an approved PO.
type ASNCreateInput struct {
	POID         int64          `json:"po_id" binding:"required"`
	SupplierSJNo string         `json:"supplier_sj_no"`
	ShipDate     string         `json:"ship_date"`
	ETADate      string         `json:"eta_date"`
	CarrierName  string         `json:"carrier_name"`
	TrackingNo   string         `json:"tracking_no"`
	DriverName   string         `json:"driver_name"`
	DriverPhone  string         `json:"driver_phone"`
	TotalColli   int            `json:"total_colli"`
	Notes        string         `json:"notes"`
	Items        []ASNItemInput `json:"items" binding:"required,min=1"`
}

type ASNItemInput struct {
	POItemID   *int64  `json:"po_item_id,omitempty"`
	KodeProduk string  `json:"kode_produk" binding:"required"`
	QtyShipped float64 `json:"qty_shipped" binding:"required,gt=0"`
	BatchNo    string  `json:"batch_no"`
	ExpiryDate string  `json:"expiry_date"`
	Notes      string  `json:"notes"`
}
