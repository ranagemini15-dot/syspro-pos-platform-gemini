package domain

import (
	"strings"
	"time"
)

const (
	StockClassFastMoving     = "FAST_MOVING"
	StockClassRegular        = "REGULAR"
	StockClassSlowMoving     = "SLOW_MOVING"
	StockClassDeadStock      = "DEAD_STOCK"
	StockClassNewArrival     = "NEW_ARRIVAL"
	StockClassLimitedEdition = "LIMITED_EDITION"
)

// NormalizeStockClassification returns a canonical stock movement classification code (default REGULAR).
func NormalizeStockClassification(raw string) string {
	switch strings.ToUpper(strings.TrimSpace(raw)) {
	case StockClassFastMoving, "FAST MOVING", "FAST":
		return StockClassFastMoving
	case StockClassSlowMoving, "SLOW MOVING", "SLOW":
		return StockClassSlowMoving
	case StockClassDeadStock, "DEAD STOCK", "DEAD", "CLEARANCE":
		return StockClassDeadStock
	case StockClassNewArrival, "NEW ARRIVAL", "NEW":
		return StockClassNewArrival
	case StockClassLimitedEdition, "LIMITED", "SEASONAL", "LIMITED / SEASONAL":
		return StockClassLimitedEdition
	default:
		return StockClassRegular
	}
}

// Product maps to public.t_produk with optional branch stock from public.t_stok_lokasi
// and Hierarchical Scope ownership (entity_id = nil -> Semua PT / Holding, non-nil -> Khusus PT).
type Product struct {
	TenantID                *int64     `json:"tenant_id,omitempty"`
	EntityID                *int64     `json:"entity_id,omitempty"`
	EntityName              string     `json:"entity_name,omitempty"`
	KodeSuplier             *string    `json:"kode_suplier"`
	KodeProduk              string     `json:"kode_produk"`
	NamaProduk              string     `json:"nama_produk"`
	KodeISBN                *string    `json:"kode_isbn"`
	KodeSatuan              *string    `json:"kode_satuan"`
	Satuan                  *string    `json:"satuan"`
	Harga                   float64    `json:"harga"`
	Diskon                  float64    `json:"diskon"`
	StatusPajak             *string    `json:"status_pajak"`
	PaketProduk             *string    `json:"paket_produk"`
	HPP                     float64    `json:"hpp"`
	Category                *string    `json:"category"`
	ProductLineCode         string     `json:"product_line_code"`
	StockClassification     string     `json:"stock_classification"`
	ClassificationLocked    bool       `json:"classification_locked"`
	ClassificationSource    string     `json:"classification_source,omitempty"`
	ClassificationUpdatedAt *time.Time `json:"classification_updated_at,omitempty"`
	StatusAktif             string     `json:"status_aktif"`
	NamaSuplier             *string    `json:"nama_suplier"`
	KodeBarcode             *string    `json:"kode_barcode"`
	ImageURL                *string    `json:"image_url,omitempty"`
	PromoBadge              *string    `json:"promo_badge,omitempty"`
	QtyFisik                *int       `json:"qty_fisik,omitempty"`
	QtyBooked               *int       `json:"qty_booked,omitempty"`
	QtyAvailable            *int       `json:"qty_available,omitempty"`
	RakDisplay              *string    `json:"rak_display,omitempty"`
}

// ProductScanResult is returned by GET /api/v1/pos/products/scan?code=...
// Supports multiplier syntax such as "5*20004224".
type ProductScanResult struct {
	RawInput string  `json:"raw_input"`
	Code     string  `json:"code"`
	Qty      float64 `json:"qty"`
	Product  Product `json:"product"`
}

// Customer maps to public.t_customer joined with public.t_customer_membership.
type Customer struct {
	CustomerID      int64      `json:"customer_id"`
	KodeCustomer    string     `json:"kode_customer"`
	NamaCustomer    string     `json:"nama_customer"`
	AlamatCustomer  *string    `json:"alamat_customer"`
	AreaCusID       *int64     `json:"area_cus_id"`
	TeleponCustomer *string    `json:"telepon_customer"`
	IsEmployee      bool       `json:"is_employee"`
	IsInstitution   bool       `json:"is_institution"`
	IsMember        bool       `json:"is_member"`
	LastTrans       *time.Time `json:"last_trans"`
	Remark          *string    `json:"remark"`

	// Optional active membership details from public.t_customer_membership + public.t_membership
	MembershipID       *int64     `json:"membership_id,omitempty"`
	MembershipName     *string    `json:"membership_name,omitempty"`
	MembershipDiscount float64    `json:"membership_discount"`
	MembershipActive   bool       `json:"membership_active"`
	MembershipExpiry   *time.Time `json:"membership_expires_at,omitempty"`
	TotalSpent         float64    `json:"total_spent"`
	TotalPoints        float64    `json:"total_points"`
	CashbackBalance    float64    `json:"cashback_balance"`

	// Open Integration Hub (HRIS) sync metadata from public.t_customer
	SyncSource         *string    `json:"sync_source,omitempty"`
	ExternalEmployeeID *string    `json:"external_employee_id,omitempty"`
	LastSyncedAt       *time.Time `json:"last_synced_at,omitempty"`
	AcquisitionSource  *string    `json:"acquisition_source,omitempty"`
}

// QuickAddMemberInput ports frmMemberQuickAdd.vb for cashier-side CRM member registration.
type QuickAddMemberInput struct {
	NamaCustomer    string `json:"nama_customer" binding:"required"`
	TeleponCustomer string `json:"telepon_customer" binding:"required"`
	AlamatCustomer  string `json:"alamat_customer"`
	IsMember        *bool  `json:"is_member"`
	IsInstitution   bool   `json:"is_institution"`
}
