package domain

import "time"

type DashboardSummary struct {
	TotalRevenue       float64            `json:"total_revenue"`
	TotalDiscount      float64            `json:"total_discount"`
	TotalCOGS          float64            `json:"total_cogs"`
	GrossProfit        float64            `json:"gross_profit"`
	ProfitMarginPct    float64            `json:"profit_margin_pct"`
	PromoGiftCost      float64            `json:"promo_gift_cost"`
	TransactionCount   int64              `json:"transaction_count"`
	HeldCount          int64              `json:"held_count"`
	VoidCount          int64              `json:"void_count"`
	ActiveProducts     int64              `json:"active_products"`
	TotalCustomers     int64              `json:"total_customers"`
	OpenCashierSession int64              `json:"open_cashier_sessions"`
	LowStockCount      int64              `json:"low_stock_count"`
	PaymentBreakdown   []PaymentBreakdown `json:"payment_breakdown"`
	DailyTrend         []DailySalesPoint  `json:"daily_trend"`
	TopProducts        []TopProductRow    `json:"top_products"`
	LowStockItems      []StockLocationRow `json:"low_stock_items"`
}

type PaymentBreakdown struct {
	PaymentMethod string  `json:"payment_method"`
	TxCount       int64   `json:"tx_count"`
	TotalAmount   float64 `json:"total_amount"`
}

// PenjualanPameranRow mirrors gv_master columns in frmPenjualanPameran.vb.
type PenjualanPameranRow struct {
	PenjualanID          int64     `json:"penjualan_id"`
	KodePenjualan        string    `json:"kode_penjualan"`
	Tanggal              time.Time `json:"tanggal"`
	KodePameran          *string   `json:"kode_pameran"`
	NamaPameran          string    `json:"nama_pameran"`
	SalesTypeName        string    `json:"sales_type_name"`
	EventCode            *string   `json:"event_code"`
	NamaEvent            string    `json:"nama_event"`
	PromotionName        string    `json:"promotion_name"`
	CustKode             *string   `json:"cust_kode"`
	CustName             *string   `json:"cust_name"`
	CustPhone            *string   `json:"cust_phone"`
	Status               string    `json:"status"`
	Total                float64   `json:"total"`
	Diskon               float64   `json:"diskon"`
	GrandTotal           float64   `json:"grand_total"`
	KodePaymentName      string    `json:"kode_payment_name"`
	Uang                 float64   `json:"uang"`
	Kembalian            float64   `json:"kembalian"`
	UserEntry            string    `json:"user_entry"`
	Waktu                time.Time `json:"waktu"`
	PaymentStatus        string    `json:"payment_status"`
	ComplimentaryQty     float64   `json:"complimentary_qty"`
	ComplimentaryReasons string    `json:"complimentary_reasons"`
}

type PenjualanPameranFilter struct {
	StartDate   string
	EndDate     string
	KodePameran string // NullMeansAll: empty = all pameran/outlets
	KodeProduk  string // optional: filter faktur yang memuat kode_produk tertentu
	Status      string // empty = all, or N / H / C
	Query       string
	Limit       int
	Offset      int
}

type PenjualanPameranListResult struct {
	Items         []PenjualanPameranRow `json:"items"`
	TotalCount    int64                 `json:"total_count"`
	SumTotal      float64               `json:"sum_total"`
	SumDiskon     float64               `json:"sum_diskon"`
	SumGrandTotal float64               `json:"sum_grand_total"`
}

type ProductUpsertInput struct {
	EntityID             *int64  `json:"entity_id"`
	KodeProduk           string  `json:"kode_produk" binding:"required"`
	KodeBarcode          string  `json:"kode_barcode"`
	KodeISBN             string  `json:"kode_isbn"`
	NamaProduk           string  `json:"nama_produk" binding:"required"`
	KodeSatuan           string  `json:"kode_satuan"`
	Satuan               string  `json:"satuan"`
	Harga                float64 `json:"harga"`
	Diskon               float64 `json:"diskon"`
	HPP                  float64 `json:"hpp"`
	Category             string  `json:"category"`
	ProductLineCode      string  `json:"product_line_code"`
	StockClassification  string  `json:"stock_classification"`
	ClassificationLocked *bool   `json:"classification_locked,omitempty"`
	KodeSuplier          string  `json:"kode_suplier"`
	NamaSuplier          string  `json:"nama_suplier"`
	StatusAktif          string  `json:"status_aktif"` // Y or N
	ImageURL             string  `json:"image_url"`
	KodeCabang           string  `json:"kode_cabang"`
	InitialQty           *int    `json:"initial_qty,omitempty"`
}

type PameranUpsertInput struct {
	KodePameran       string  `json:"kode_pameran" binding:"required"`
	NamaPameran       string  `json:"nama_pameran" binding:"required"`
	IsCurrentEvent    bool    `json:"is_current_event"`
	TaxRate           float64 `json:"tax_rate"`
	ServiceChargeRate float64 `json:"service_charge_rate"`
	RoundingMode      string  `json:"rounding_mode"`
	RoundingValue     int     `json:"rounding_value"`
	CurrencySymbol    string  `json:"currency_symbol"`
	IsTaxIncluded     bool    `json:"is_tax_included"`
	HeaderStruk1      string  `json:"header_struk_1"`
	HeaderStruk2      string  `json:"header_struk_2"`
	FooterStruk1      string  `json:"footer_struk_1"`
	FooterStruk2      string  `json:"footer_struk_2"`
}

type OutletUpsertInput struct {
	OutletID          int64   `json:"outlet_id"`
	BranchID          int64   `json:"branch_id"`
	OutletCode        string  `json:"outlet_code" binding:"required"`
	OutletName        string  `json:"outlet_name" binding:"required"`
	OutletType        string  `json:"outlet_type"`
	Alamat            string  `json:"alamat"`
	Kota              string  `json:"kota"`
	Provinsi          string  `json:"provinsi"`
	KodePos           string  `json:"kode_pos"`
	Phone             string  `json:"phone"`
	Email             string  `json:"email"`
	ManagerName       string  `json:"manager_name"`
	ManagerPhone      string  `json:"manager_phone"`
	OperatingHours    string  `json:"operating_hours"`
	MapsURL           string  `json:"maps_url"`
	LogoURL           string  `json:"logo_url"`
	IsActive          bool    `json:"is_active"`
	IsPKP             bool    `json:"is_pkp"`
	TaxRate           float64 `json:"tax_rate"`
	ServiceChargeRate float64 `json:"service_charge_rate"`
	RoundingMode      string  `json:"rounding_mode"`
	RoundingValue     int     `json:"rounding_value"`
	IsTaxIncluded     *bool   `json:"is_tax_included"`
	IsCurrentEvent    bool    `json:"is_current_event"`
	ReceiptHeader     string  `json:"receipt_header"`
	ReceiptHeader2    string  `json:"receipt_header_2"`
	ReceiptFooter     string  `json:"receipt_footer"`
	ReceiptFooter2    string  `json:"receipt_footer_2"`
	UseSesiKasir      bool    `json:"use_sesi_kasir"`
}

type DiscountRuleUpsertInput struct {
	DiscountID             int64                  `json:"discount_id"`
	DiscountName           string                 `json:"discount_name" binding:"required"`
	DiscountType           string                 `json:"discount_type" binding:"required"` // percentage, fixed, buy_x_get_y, bulk_discount
	DiscountValue          float64                `json:"discount_value"`
	SecondaryDiscountValue float64                `json:"secondary_discount_value"`
	MaxDiscountAmount      float64                `json:"max_discount_amount"`
	MinPurchaseAmount      float64                `json:"min_purchase_amount"`
	MinQuantity            int                    `json:"min_quantity"`
	MaxQuantity            *int                   `json:"max_quantity"`
	AppliesTo              string                 `json:"applies_to"` // all, product, category, classification, classification_category, invoice
	TargetID               string                 `json:"target_id"`
	TargetClassifications  []string               `json:"target_classifications"`
	TargetCategories       []string               `json:"target_categories"`
	TargetProductCodes     []string               `json:"target_product_codes"`
	IsEmployeeOnly         bool                   `json:"is_employee_only"`
	IsFirstPurchase        bool                   `json:"is_first_purchase"`
	DiscountCode           string                 `json:"discount_code"`
	UsageLimit             *int                   `json:"usage_limit"`
	MaxTotalRedemptions    *int                   `json:"max_total_redemptions"`
	MaxPerCustomer         *int                   `json:"max_per_customer"`
	MaxBudgetAmount        *float64               `json:"max_budget_amount"`
	MinMarginPct           *float64               `json:"min_margin_pct"`
	OutletCodes            []string               `json:"outlet_codes"`
	CustomerGroup          string                 `json:"customer_group"` // all, member, silver, gold, platinum, employee, institution
	DiscountDay            string                 `json:"discount_day"`
	IsStackable            *bool                  `json:"is_stackable"` // nil = default true
	Priority               int                    `json:"priority"`     // default 1 (item) / 2 (invoice)
	StartDate              string                 `json:"discount_start_date"`
	EndDate                string                 `json:"discount_end_date"`
	StartTime              string                 `json:"discount_start_time"`
	EndTime                string                 `json:"discount_end_time"`
	ExcludedTargets        []string               `json:"excluded_targets"`
	Tier2TriggerType       string                 `json:"tier2_trigger_type"`
	Tier2TriggerValue      float64                `json:"tier2_trigger_value"`
	Tier2ApplyMode         string                 `json:"tier2_apply_mode"`
	IsActive               bool                   `json:"is_active"`
	IsPublicPublished      bool                   `json:"is_public_published"`
	ShowOnCFD              bool                   `json:"show_on_cfd"`
	PublicBadge            string                 `json:"public_badge"`
	PublicSummary          string                 `json:"public_summary"`
	PublicBannerURL        string                 `json:"public_banner_url"`
	AllowedPaymentRules    []PaymentRuleCondition `json:"allowed_payment_rules"`
	ExcludedPaymentMethods []string               `json:"excluded_payment_methods"`
	PaymentMatchMode       string                 `json:"payment_match_mode"`
}

type EventItem struct {
	EventID               int64              `json:"event_id"`
	KodeEvent             string             `json:"kode_event"`
	BookingCode           *string            `json:"booking_code,omitempty"`
	NamaEvent             string             `json:"nama_event"`
	EventCategory         string             `json:"event_category"`
	BookingTier           *string            `json:"booking_tier,omitempty"`
	SourceChannel         *string            `json:"source_channel,omitempty"`
	ApprovalStatus        *string            `json:"approval_status,omitempty"`
	SlotCode              *string            `json:"slot_code,omitempty"`
	LocationName          *string            `json:"location_name,omitempty"`
	EventDesc             *string            `json:"event_desc"`
	EventStartDate        *time.Time         `json:"event_start_date"`
	EventEndDate          *time.Time         `json:"event_end_date"`
	IsAllDay              bool               `json:"is_all_day"`
	EventStartTime        *string            `json:"event_start_time,omitempty"`
	EventEndTime          *string            `json:"event_end_time,omitempty"`
	EventClosedAt         *time.Time         `json:"event_closed_at"`
	IsActive              bool               `json:"is_active"`
	IsCurrentEvent        bool               `json:"is_current_event"`
	IsOngoing             bool               `json:"is_ongoing"`
	IsLiveNow             bool               `json:"is_live_now"`
	EventStatus           string             `json:"event_status"`
	CancelReason          *string            `json:"cancel_reason,omitempty"`
	EventSalesID          *int64             `json:"event_sls_id,omitempty"`
	PICName               *string            `json:"pic_name,omitempty"`
	PICType               *string            `json:"pic_type,omitempty"`
	CommPercentage        float64            `json:"event_sls_comm_prctg"`
	PromotionIDs          []int64            `json:"promotion_ids"`
	VisitorCategoryID     *int64             `json:"visitor_category_id,omitempty"`
	VisitorCategoryName   *string            `json:"visitor_category_name,omitempty"`
	VisitorOrgName        *string            `json:"visitor_org_name,omitempty"`
	VisitorOriginCity     *string            `json:"visitor_origin_city,omitempty"`
	VisitorContactName    *string            `json:"visitor_contact_name,omitempty"`
	VisitorPhone          *string            `json:"visitor_phone,omitempty"`
	VisitorEmail          *string            `json:"visitor_email,omitempty"`
	VisitorCount          int                `json:"visitor_count"`
	VehicleType           *string            `json:"vehicle_type,omitempty"`
	VehicleCount          int                `json:"vehicle_count"`
	VehicleBreakdown      []EventVehicleItem `json:"vehicle_breakdown,omitempty"`
	PackageCode           *string            `json:"package_code,omitempty"`
	PackageName           *string            `json:"package_name,omitempty"`
	EstimatedPackageTotal float64            `json:"estimated_package_total"`
	PaymentStatus         string             `json:"payment_status"`
	DPAmount              float64            `json:"dp_amount"`
	PaidAmount            float64            `json:"paid_amount"`
	PaymentNotes          *string            `json:"payment_notes,omitempty"`
	ApprovedBy            *string            `json:"approved_by,omitempty"`
	ApprovalNotes         *string            `json:"approval_notes,omitempty"`
	CheckedInAt           *time.Time         `json:"checked_in_at,omitempty"`
	IsPublicPublished     bool               `json:"is_public_published"`
	ShowOnCFD             bool               `json:"show_on_cfd"`
	PublicBadge           *string            `json:"public_badge,omitempty"`
	PublicSummary         *string            `json:"public_summary,omitempty"`
	PublicBannerURL       *string            `json:"public_banner_url,omitempty"`
}

type EventUpsertInput struct {
	EventID            int64              `json:"event_id"`
	KodeEvent          string             `json:"kode_event"`
	NamaEvent          string             `json:"nama_event" binding:"required"`
	EventCategory      string             `json:"event_category"`
	BookingTier        string             `json:"booking_tier"`
	SlotCode           string             `json:"slot_code"`
	LocationName       string             `json:"location_name"`
	EventDesc          string             `json:"event_desc"`
	EventStartDate     string             `json:"event_start_date" binding:"required"`
	EventEndDate       string             `json:"event_end_date" binding:"required"`
	IsAllDay           *bool              `json:"is_all_day"`
	EventStartTime     string             `json:"event_start_time"`
	EventEndTime       string             `json:"event_end_time"`
	EventSalesID       *int64             `json:"event_sls_id"`
	IsActive           *bool              `json:"is_active"`
	IsCurrentEvent     bool               `json:"is_current_event"`
	EventStatus        string             `json:"event_status"`
	CancelReason       string             `json:"cancel_reason"`
	CommPercentage     float64            `json:"event_sls_comm_prctg"`
	PromotionIDs       []int64            `json:"promotion_ids"`
	VisitorCategoryID  *int64             `json:"visitor_category_id"`
	VisitorOrgName     string             `json:"visitor_org_name"`
	VisitorOriginCity  string             `json:"visitor_origin_city"`
	VisitorContactName string             `json:"visitor_contact_name"`
	VisitorPhone       string             `json:"visitor_phone"`
	VisitorEmail       string             `json:"visitor_email"`
	VisitorCount       int                `json:"visitor_count"`
	VehicleType        string             `json:"vehicle_type"`
	VehicleCount       int                `json:"vehicle_count"`
	VehicleBreakdown   []EventVehicleItem `json:"vehicle_breakdown"`
	PackageCode        string             `json:"package_code"`
	PackageName        string             `json:"package_name"`
	PackagePricePerPax float64            `json:"package_price_per_pax"`
	IsPublicPublished  bool               `json:"is_public_published"`
	ShowOnCFD          bool               `json:"show_on_cfd"`
	PublicBadge        string             `json:"public_badge"`
	PublicSummary      string             `json:"public_summary"`
	PublicBannerURL    string             `json:"public_banner_url"`
}

type EventStatusInput struct {
	IsActive     bool   `json:"is_active"`
	CancelReason string `json:"cancel_reason"`
}

type OrgTenantOption struct {
	TenantID           int64  `json:"tenant_id"`
	TenantCode         string `json:"tenant_code"`
	TenantName         string `json:"tenant_name"`
	TenantType         string `json:"tenant_type,omitempty"`
	LegalName          string `json:"legal_name,omitempty"`
	BrandName          string `json:"brand_name,omitempty"`
	Alamat             string `json:"alamat,omitempty"`
	Kota               string `json:"kota,omitempty"`
	Provinsi           string `json:"provinsi,omitempty"`
	KodePos            string `json:"kode_pos,omitempty"`
	Phone              string `json:"phone,omitempty"`
	Email              string `json:"email,omitempty"`
	Website            string `json:"website,omitempty"`
	NPWP               string `json:"npwp,omitempty"`
	DefaultTimezone    string `json:"default_timezone,omitempty"`
	BaseCurrencyCode   string `json:"base_currency_code,omitempty"`
	IsActive           bool   `json:"is_active"`
	LogoURL            string `json:"logo_url,omitempty"`
	AppTitle           string `json:"app_title,omitempty"`
	AppSubtitle        string `json:"app_subtitle,omitempty"`
	DefaultThemeMode   string `json:"default_theme_mode,omitempty"`
	DefaultThemePreset string `json:"default_theme_preset,omitempty"`
	PrimaryColor       string `json:"primary_color,omitempty"`
}

type TenantBranding struct {
	TenantID           int64  `json:"tenant_id"`
	TenantCode         string `json:"tenant_code"`
	TenantName         string `json:"tenant_name"`
	BrandName          string `json:"brand_name"`
	LegalName          string `json:"legal_name,omitempty"`
	Alamat             string `json:"alamat,omitempty"`
	Kota               string `json:"kota,omitempty"`
	Provinsi           string `json:"provinsi,omitempty"`
	KodePos            string `json:"kode_pos,omitempty"`
	Phone              string `json:"phone,omitempty"`
	Email              string `json:"email,omitempty"`
	Website            string `json:"website,omitempty"`
	NPWP               string `json:"npwp,omitempty"`
	AppTitle           string `json:"app_title"`
	AppSubtitle        string `json:"app_subtitle"`
	LogoURL            string `json:"logo_url"`
	DefaultThemeMode   string `json:"default_theme_mode"`
	DefaultThemePreset string `json:"default_theme_preset"`
	PrimaryColor       string `json:"primary_color,omitempty"`
}

type TenantBrandingUpdateInput struct {
	BrandName          string `json:"brand_name"`
	LegalName          string `json:"legal_name"`
	Alamat             string `json:"alamat"`
	Kota               string `json:"kota"`
	Provinsi           string `json:"provinsi"`
	KodePos            string `json:"kode_pos"`
	Phone              string `json:"phone"`
	Email              string `json:"email"`
	Website            string `json:"website"`
	NPWP               string `json:"npwp"`
	DefaultTimezone    string `json:"default_timezone"`
	AppTitle           string `json:"app_title"`
	AppSubtitle        string `json:"app_subtitle"`
	LogoURL            string `json:"logo_url"`
	DefaultThemeMode   string `json:"default_theme_mode"`
	DefaultThemePreset string `json:"default_theme_preset"`
	PrimaryColor       string `json:"primary_color"`
}

type OrgEntityOption struct {
	EntityID          int64  `json:"entity_id"`
	TenantID          int64  `json:"tenant_id"`
	EntityCode        string `json:"entity_code"`
	EntityName        string `json:"entity_name"`
	LegalName         string `json:"legal_name,omitempty"`
	NPWP              string `json:"npwp,omitempty"`
	NIB               string `json:"nib,omitempty"`
	IsPKP             bool   `json:"is_pkp"`
	Alamat            string `json:"alamat,omitempty"`
	Kota              string `json:"kota,omitempty"`
	Provinsi          string `json:"provinsi,omitempty"`
	KodePos           string `json:"kode_pos,omitempty"`
	Phone             string `json:"phone,omitempty"`
	Email             string `json:"email,omitempty"`
	Website           string `json:"website,omitempty"`
	PICName           string `json:"pic_name,omitempty"`
	BankName          string `json:"bank_name,omitempty"`
	BankAccountNo     string `json:"bank_account_no,omitempty"`
	BankAccountHolder string `json:"bank_account_holder,omitempty"`
	LogoURL           string `json:"logo_url,omitempty"`
	BaseCurrencyCode  string `json:"base_currency_code,omitempty"`
	IsActive          bool   `json:"is_active"`
}

type OrgBranchOption struct {
	BranchID       int64  `json:"branch_id"`
	TenantID       int64  `json:"tenant_id,omitempty"`
	EntityID       int64  `json:"entity_id"`
	BranchCode     string `json:"branch_code"`
	BranchName     string `json:"branch_name"`
	BranchType     string `json:"branch_type,omitempty"`
	CostCenterCode string `json:"cost_center_code,omitempty"`
	Alamat         string `json:"alamat,omitempty"`
	Kota           string `json:"kota,omitempty"`
	Provinsi       string `json:"provinsi,omitempty"`
	KodePos        string `json:"kode_pos,omitempty"`
	Phone          string `json:"phone,omitempty"`
	Email          string `json:"email,omitempty"`
	LogoURL        string `json:"logo_url,omitempty"`
	ManagerName    string `json:"manager_name,omitempty"`
	ManagerPhone   string `json:"manager_phone,omitempty"`
	Timezone       string `json:"timezone,omitempty"`
	IsActive       bool   `json:"is_active"`
}

type OrgOutletOption struct {
	OutletID             int64   `json:"outlet_id"`
	TenantID             int64   `json:"tenant_id,omitempty"`
	EntityID             int64   `json:"entity_id,omitempty"`
	BranchID             int64   `json:"branch_id"`
	DefaultWarehouseID   *int64  `json:"default_warehouse_id,omitempty"`
	DefaultWarehouseCode string  `json:"default_warehouse_code,omitempty"`
	OutletCode           string  `json:"outlet_code"`
	OutletName           string  `json:"outlet_name"`
	OutletType           string  `json:"outlet_type,omitempty"`
	Alamat               string  `json:"alamat,omitempty"`
	Kota                 string  `json:"kota,omitempty"`
	Provinsi             string  `json:"provinsi,omitempty"`
	KodePos              string  `json:"kode_pos,omitempty"`
	Phone                string  `json:"phone,omitempty"`
	Email                string  `json:"email,omitempty"`
	ManagerName          string  `json:"manager_name,omitempty"`
	ManagerPhone         string  `json:"manager_phone,omitempty"`
	OperatingHours       string  `json:"operating_hours,omitempty"`
	MapsURL              string  `json:"maps_url,omitempty"`
	LogoURL              string  `json:"logo_url,omitempty"`
	IsActive             bool    `json:"is_active"`
	IsPKP                bool    `json:"is_pkp"`
	TaxRate              float64 `json:"tax_rate"`
	ServiceChargeRate    float64 `json:"service_charge_rate"`
	RoundingMode         string  `json:"rounding_mode,omitempty"`
	RoundingValue        int     `json:"rounding_value,omitempty"`
	IsTaxIncluded        bool    `json:"is_tax_included"`
	IsCurrentEvent       bool    `json:"is_current_event"`
	ReceiptHeader        string  `json:"receipt_header,omitempty"`
	ReceiptHeader2       string  `json:"receipt_header_2,omitempty"`
	ReceiptFooter        string  `json:"receipt_footer,omitempty"`
	ReceiptFooter2       string  `json:"receipt_footer_2,omitempty"`
	UseSesiKasir         bool    `json:"use_sesi_kasir"`
}

type OrgAddressItem struct {
	AddressID    int64    `json:"address_id"`
	TenantID     int64    `json:"tenant_id"`
	OwnerLevel   string   `json:"owner_level"` // TENANT | ENTITY | BRANCH | OUTLET
	OwnerID      int64    `json:"owner_id"`
	AddressType  string   `json:"address_type"` // HEAD_OFFICE | OPERATIONAL | BILLING | SHIPPING | TAX_DOMICILE | EVENT_VENUE
	Label        string   `json:"label"`
	AddressLine1 string   `json:"address_line1"`
	AddressLine2 string   `json:"address_line2,omitempty"`
	Kelurahan    string   `json:"kelurahan,omitempty"`
	Kecamatan    string   `json:"kecamatan,omitempty"`
	City         string   `json:"city,omitempty"`
	Province     string   `json:"province,omitempty"`
	PostalCode   string   `json:"postal_code,omitempty"`
	Country      string   `json:"country,omitempty"`
	Phone        string   `json:"phone,omitempty"`
	Email        string   `json:"email,omitempty"`
	PICName      string   `json:"pic_name,omitempty"`
	MapsURL      string   `json:"maps_url,omitempty"`
	Latitude     *float64 `json:"latitude,omitempty"`
	Longitude    *float64 `json:"longitude,omitempty"`
	IsPrimary    bool     `json:"is_primary"`
	IsActive     bool     `json:"is_active"`
}

type OrgAddressUpsertInput struct {
	AddressID    int64    `json:"address_id"`
	OwnerLevel   string   `json:"owner_level" binding:"required"`
	OwnerID      int64    `json:"owner_id" binding:"required"`
	AddressType  string   `json:"address_type"`
	Label        string   `json:"label"`
	AddressLine1 string   `json:"address_line1" binding:"required"`
	AddressLine2 string   `json:"address_line2"`
	Kelurahan    string   `json:"kelurahan"`
	Kecamatan    string   `json:"kecamatan"`
	City         string   `json:"city"`
	Province     string   `json:"province"`
	PostalCode   string   `json:"postal_code"`
	Country      string   `json:"country"`
	Phone        string   `json:"phone"`
	Email        string   `json:"email"`
	PICName      string   `json:"pic_name"`
	MapsURL      string   `json:"maps_url"`
	Latitude     *float64 `json:"latitude"`
	Longitude    *float64 `json:"longitude"`
	IsPrimary    bool     `json:"is_primary"`
	IsActive     *bool    `json:"is_active"`
}

type OrgHierarchyResult struct {
	Tenants   []OrgTenantOption `json:"tenants"`
	Entities  []OrgEntityOption `json:"entities"`
	Branches  []OrgBranchOption `json:"branches"`
	Outlets   []OrgOutletOption `json:"outlets"`
	Addresses []OrgAddressItem  `json:"addresses"`
}

type UserScopeDetail struct {
	ScopeID    int64  `json:"scope_id"`
	UserID     int64  `json:"user_id"`
	TenantID   *int64 `json:"tenant_id"`
	TenantName string `json:"tenant_name"`
	EntityID   *int64 `json:"entity_id"`
	EntityName string `json:"entity_name"`
	BranchID   *int64 `json:"branch_id"`
	BranchName string `json:"branch_name"`
	OutletID   *int64 `json:"outlet_id"`
	OutletName string `json:"outlet_name"`
	RoleID     *int64 `json:"role_id"`
	RoleName   string `json:"role_name"`
}

type UserScopeInput struct {
	TenantID int64  `json:"tenant_id" binding:"required"`
	EntityID *int64 `json:"entity_id"`
	BranchID *int64 `json:"branch_id"`
	OutletID *int64 `json:"outlet_id"`
	RoleID   int64  `json:"role_id" binding:"required"`
}

type BackofficeUserRow struct {
	UserID            int64   `json:"user_id"`
	UserName          string  `json:"user_name"`
	FullName          *string `json:"full_name"`
	Email             *string `json:"email"`
	Phone             *string `json:"phone"`
	Active            bool    `json:"active"`
	UserType          string  `json:"user_type"`
	EmployeeNIK       *string `json:"employee_nik,omitempty"`
	EventID           *int64  `json:"event_id,omitempty"`
	EventCode         *string `json:"event_code,omitempty"`
	EventName         *string `json:"event_name,omitempty"`
	EventStartDate    *string `json:"event_start_date,omitempty"`
	EventEndDate      *string `json:"event_end_date,omitempty"`
	EventIsActive     bool    `json:"event_is_active"`
	ValidUntil        *string `json:"valid_until,omitempty"`
	SupervisorNIK     *string `json:"supervisor_nik,omitempty"`
	ExternalNote      *string `json:"external_note,omitempty"`
	IsExpired         bool    `json:"is_expired"`
	RoleID            *int64  `json:"role_id"`
	RoleName          string  `json:"role_name"`
	UserScopeLevel    *string `json:"user_scope_level"`
	PinCode           *string `json:"pin_code,omitempty"`
	HasPin            bool    `json:"has_pin"`
	ScopeCount        int     `json:"scope_count"`
	ScopeSummary      string  `json:"scope_summary,omitempty"`
	BranchID          *int64  `json:"branch_id"`
	OutletID          *int64  `json:"outlet_id"`
	IsLogin           bool    `json:"is_login"`
	LastLogin         *string `json:"last_login,omitempty"`
	LastLoginTerminal *string `json:"last_login_terminal"`
}

type BackofficeUserUpsertInput struct {
	UserID        int64            `json:"user_id"`
	UserName      string           `json:"user_name" binding:"required"`
	FullName      string           `json:"full_name" binding:"required"`
	Email         string           `json:"email"`
	Phone         string           `json:"phone"`
	UserType      string           `json:"user_type"`
	EmployeeNIK   string           `json:"employee_nik"`
	EventID       *int64           `json:"event_id"`
	ValidUntil    string           `json:"valid_until"`
	SupervisorNIK string           `json:"supervisor_nik"`
	ExternalNote  string           `json:"external_note"`
	Password      string           `json:"password"`
	PinCode       string           `json:"pin_code"`
	ClearPin      bool             `json:"clear_pin"`
	RoleID        *int64           `json:"role_id"`
	BranchID      *int64           `json:"branch_id"`
	OutletID      *int64           `json:"outlet_id"`
	Active        bool             `json:"active"`
	ReplaceScopes bool             `json:"replace_scopes"`
	Scopes        []UserScopeInput `json:"scopes"`
}

type BackofficeUserStatusInput struct {
	Active bool `json:"active"`
}

type BackofficeUserResetCredentialsInput struct {
	Password string `json:"password"`
	PinCode  string `json:"pin_code"`
	ClearPin bool   `json:"clear_pin"`
}

type DailySalesPoint struct {
	Tanggal    string  `json:"tanggal"`
	TxCount    int64   `json:"tx_count"`
	TotalGross float64 `json:"total_gross"`
	TotalDisc  float64 `json:"total_discount"`
	GrandTotal float64 `json:"grand_total"`
}

type TopProductRow struct {
	KodeProduk string  `json:"kode_produk"`
	NamaProduk string  `json:"nama_produk"`
	ImageURL   *string `json:"image_url,omitempty"`
	TotalQty   float64 `json:"total_qty"`
	TotalSales float64 `json:"total_sales"`
}

type SalesReportResult struct {
	StartDate        string                   `json:"start_date"`
	EndDate          string                   `json:"end_date"`
	KodePameran      string                   `json:"kode_pameran"`
	TransactionCount int64                    `json:"transaction_count"`
	TotalGross       float64                  `json:"total_gross"`
	TotalDiscount    float64                  `json:"total_discount"`
	GrandTotal       float64                  `json:"grand_total"`
	TotalCOGS        float64                  `json:"total_cogs"`
	GrossProfit      float64                  `json:"gross_profit"`
	ProfitMarginPct  float64                  `json:"profit_margin_pct"`
	AvgBasketSize    float64                  `json:"avg_basket_size"`
	PromoGiftCost    float64                  `json:"promo_gift_cost"`
	ComplimentaryQty float64                  `json:"complimentary_qty"`
	GoodsIssueCost   float64                  `json:"goods_issue_cost"`
	GoodsIssueQty    float64                  `json:"goods_issue_qty"`
	DailyTrend       []DailySalesPoint        `json:"daily_trend"`
	PaymentBreakdown []PaymentBreakdown       `json:"payment_breakdown"`
	TopProducts      []TopProductRow          `json:"top_products"`
	NonSalesIssues   []GoodsIssueSalesGridRow `json:"non_sales_issues,omitempty"`
}

// --- Dynamic Menu (t_menu), frmMasterMenu, frmSettingAkses, & Migrated Backoffice Modules ---

type BackofficeMenuItem struct {
	MenuID       int64   `json:"menu_id"`
	ParentID     *int64  `json:"parent_id"`
	ParentName   *string `json:"parent_name,omitempty"`
	MenuName     string  `json:"menu_name"`
	MenuCaption  *string `json:"menu_caption,omitempty"`
	MenuIcon     *string `json:"menu_icon,omitempty"`
	MenuURL      *string `json:"menu_url,omitempty"`
	FormName     *string `json:"form_name,omitempty"`
	WebRoute     string  `json:"web_route,omitempty"`
	IsWebEnabled bool    `json:"is_web_enabled"`
	MenuOrder    int     `json:"menu_order"`
	IsActive     bool    `json:"is_active"`
	CanView      bool    `json:"can_view"`
	CanAdd       bool    `json:"can_add"`
	CanEdit      bool    `json:"can_edit"`
	CanDelete    bool    `json:"can_delete"`
}

type MenuUpsertInput struct {
	MenuID       int64  `json:"menu_id"`
	ParentID     *int64 `json:"parent_id"`
	MenuName     string `json:"menu_name" binding:"required"`
	FormName     string `json:"form_name"`
	MenuURL      string `json:"menu_url"`
	WebRoute     string `json:"web_route"`
	IsWebEnabled *bool  `json:"is_web_enabled"`
	MenuOrder    int    `json:"menu_order"`
	MenuIcon     string `json:"menu_icon"`
	IsActive     bool   `json:"is_active"`
}

type RoleMenuAccessInput struct {
	MenuID    int64 `json:"menu_id"`
	CanView   bool  `json:"can_view"`
	CanAdd    bool  `json:"can_add"`
	CanEdit   bool  `json:"can_edit"`
	CanDelete bool  `json:"can_delete"`
}

type SaveRoleMenuAccessInput struct {
	AccessMode     string                `json:"access_mode"`
	DefaultLanding string                `json:"default_landing"`
	Items          []RoleMenuAccessInput `json:"items"`
}

type TenantUpsertInput struct {
	TenantID           int64  `json:"tenant_id"`
	TenantCode         string `json:"tenant_code" binding:"required"`
	TenantName         string `json:"tenant_name" binding:"required"`
	TenantType         string `json:"tenant_type"`
	BaseCurrencyCode   string `json:"base_currency_code"`
	BrandName          string `json:"brand_name"`
	LegalName          string `json:"legal_name"`
	Alamat             string `json:"alamat"`
	Kota               string `json:"kota"`
	Provinsi           string `json:"provinsi"`
	KodePos            string `json:"kode_pos"`
	Phone              string `json:"phone"`
	Email              string `json:"email"`
	Website            string `json:"website"`
	NPWP               string `json:"npwp"`
	DefaultTimezone    string `json:"default_timezone"`
	IsActive           bool   `json:"is_active"`
	LogoURL            string `json:"logo_url"`
	AppTitle           string `json:"app_title"`
	AppSubtitle        string `json:"app_subtitle"`
	DefaultThemeMode   string `json:"default_theme_mode"`
	DefaultThemePreset string `json:"default_theme_preset"`
	PrimaryColor       string `json:"primary_color"`
}

type EntityUpsertInput struct {
	EntityID          int64  `json:"entity_id"`
	TenantID          int64  `json:"tenant_id" binding:"required"`
	EntityCode        string `json:"entity_code" binding:"required"`
	EntityName        string `json:"entity_name" binding:"required"`
	LegalName         string `json:"legal_name"`
	NPWP              string `json:"npwp"`
	NIB               string `json:"nib"`
	IsPKP             bool   `json:"is_pkp"`
	Alamat            string `json:"alamat"`
	Kota              string `json:"kota"`
	Provinsi          string `json:"provinsi"`
	KodePos           string `json:"kode_pos"`
	Phone             string `json:"phone"`
	Email             string `json:"email"`
	Website           string `json:"website"`
	PICName           string `json:"pic_name"`
	BankName          string `json:"bank_name"`
	BankAccountNo     string `json:"bank_account_no"`
	BankAccountHolder string `json:"bank_account_holder"`
	LogoURL           string `json:"logo_url"`
	BaseCurrencyCode  string `json:"base_currency_code"`
	IsActive          bool   `json:"is_active"`
}

type BranchUpsertInput struct {
	BranchID       int64  `json:"branch_id"`
	EntityID       int64  `json:"entity_id" binding:"required"`
	BranchCode     string `json:"branch_code" binding:"required"`
	BranchName     string `json:"branch_name" binding:"required"`
	BranchType     string `json:"branch_type"`
	CostCenterCode string `json:"cost_center_code"`
	Alamat         string `json:"alamat"`
	Kota           string `json:"kota"`
	Provinsi       string `json:"provinsi"`
	KodePos        string `json:"kode_pos"`
	Phone          string `json:"phone"`
	Email          string `json:"email"`
	LogoURL        string `json:"logo_url"`
	ManagerName    string `json:"manager_name"`
	ManagerPhone   string `json:"manager_phone"`
	Timezone       string `json:"timezone"`
	IsActive       bool   `json:"is_active"`
}

type CustomerUpsertInput struct {
	CustomerID      int64  `json:"customer_id"`
	KodeCustomer    string `json:"kode_customer" binding:"required"`
	NamaCustomer    string `json:"nama_customer" binding:"required"`
	AlamatCustomer  string `json:"alamat_customer"`
	TeleponCustomer string `json:"telepon_customer"`
	IsEmployee      bool   `json:"is_employee"`
	IsInstitution   bool   `json:"is_institution"`
	IsMember        bool   `json:"is_member"`
	MembershipID    *int64 `json:"membership_id"`
	Remark          string `json:"remark"`
}

type KategoriRow struct {
	IDKategori   int64  `json:"id_kategori"`
	EntityID     *int64 `json:"entity_id,omitempty"`
	EntityName   string `json:"entity_name,omitempty"`
	NamaKategori string `json:"nama_kategori"`
}

type SuplierRow struct {
	KodeSuplier           string  `json:"kode_suplier"`
	EntityID              *int64  `json:"entity_id,omitempty"`
	EntityName            string  `json:"entity_name,omitempty"`
	NamaSuplier           string  `json:"nama_suplier"`
	AlamatSuplier         *string `json:"alamat_suplier,omitempty"`
	TeleponSuplier        *string `json:"telepon_suplier,omitempty"`
	KontakSuplier         *string `json:"kontak_suplier,omitempty"`
	KotaSuplier           *string `json:"kota_suplier,omitempty"`
	EmailSuplier          *string `json:"email_suplier,omitempty"`
	IsActive              bool    `json:"is_active"`
	BusinessModel         string  `json:"business_model"`           // OUTRIGHT | CONSIGNMENT | HYBRID
	PortalEnabled         bool    `json:"portal_enabled"`           // B2B Portal enabled
	PortalShowRetailPrice bool    `json:"portal_show_retail_price"` // Show retail price & discount on portal
	LeadTimeDays          int     `json:"lead_time_days"`
	PaymentTermsDays      int     `json:"payment_terms_days"`
	MinOrderQty           int     `json:"min_order_qty"`
	SettlementCalcBasis   string  `json:"settlement_calc_basis"`  // HPP | OMZET_MARGIN
	ConsignmentMarginPct  float64 `json:"consignment_margin_pct"` // 0..100 (% margin toko untuk OMZET_MARGIN)
	PortalAccountCount    int     `json:"portal_account_count"`
}

type BankRow struct {
	BankID            int64   `json:"bank_id"`
	TenantID          *int64  `json:"tenant_id,omitempty"`
	EntityID          *int64  `json:"entity_id,omitempty"`
	EntityName        string  `json:"entity_name,omitempty"`
	BankCode          string  `json:"bank_code"`
	BankName          string  `json:"bank_name"`
	BankBranch        *string `json:"bank_branch,omitempty"`
	BankAccountName   *string `json:"bank_account_name,omitempty"`
	BankAccountNumber *string `json:"bank_account_number,omitempty"`
	BankType          *string `json:"bank_type,omitempty"`
	BankQrisNMID      *string `json:"bank_qris_nmid,omitempty"`
	BankQrisMID       *string `json:"bank_qris_mid,omitempty"`
	BankQrisMCC       *string `json:"bank_qris_mcc,omitempty"`
	BankQrisRaw       *string `json:"bank_qris_raw,omitempty"`
	BankCity          *string `json:"bank_city,omitempty"`
	BankPostalCode    *string `json:"bank_postal_code,omitempty"`
	BankPameranID     *int64  `json:"bank_pameran_id,omitempty"`
	IsActive          bool    `json:"is_active"`
}

type BankUpsertInput struct {
	BankID            int64  `json:"bank_id"`
	EntityID          *int64 `json:"entity_id"`
	BankCode          string `json:"bank_code" binding:"required"`
	BankName          string `json:"bank_name" binding:"required"`
	BankBranch        string `json:"bank_branch"`
	BankAccountName   string `json:"bank_account_name"`
	BankAccountNumber string `json:"bank_account_number"`
	BankType          string `json:"bank_type"`
	BankQrisNMID      string `json:"bank_qris_nmid"`
	BankQrisMID       string `json:"bank_qris_mid"`
	BankQrisMCC       string `json:"bank_qris_mcc"`
	BankQrisRaw       string `json:"bank_qris_raw"`
	BankCity          string `json:"bank_city"`
	BankPostalCode    string `json:"bank_postal_code"`
	IsActive          bool   `json:"is_active"`
}

type BankCodeRow struct {
	BankCode string  `json:"bank_code"`
	BankName string  `json:"bank_name"`
	Category *string `json:"category,omitempty"`
	IsActive bool    `json:"is_active"`
}

type PaymentMethodRow struct {
	PayID            int64   `json:"pay_id"`
	PayCode          string  `json:"pay_code"`
	PayName          string  `json:"pay_name"`
	MethodKey        string  `json:"method_key"`
	LookupID         *int    `json:"lookup_id,omitempty"`
	PayCategory      *string `json:"pay_category,omitempty"`
	CashPayment      bool    `json:"cash_payment"`
	TaxStatus        string  `json:"tax_status"`
	TaxType          string  `json:"tax_type"`
	IsNeedBank       bool    `json:"is_need_bank"`
	IsNeedRefno      bool    `json:"is_need_refno"`
	RequiresEmployee bool    `json:"requires_employee"`
	ServiceFee       float64 `json:"service_fee"`
	IsActive         bool    `json:"is_active"`
}

type PaymentMethodUpsertInput struct {
	PayID       int64   `json:"pay_id"`
	PayCode     string  `json:"pay_code" binding:"required"`
	PayName     string  `json:"pay_name" binding:"required"`
	PayCategory string  `json:"pay_category"`
	CashPayment bool    `json:"cash_payment"`
	TaxStatus   string  `json:"tax_status"`
	TaxType     string  `json:"tax_type"`
	IsNeedBank  bool    `json:"is_need_bank"`
	IsNeedRefno bool    `json:"is_need_refno"`
	ServiceFee  float64 `json:"service_fee"`
	IsActive    bool    `json:"is_active"`
}

type POSPaymentConfigResult struct {
	PaymentMethods []PaymentMethodRow `json:"payment_methods"`
	Banks          []BankRow          `json:"banks"`
	BankCodes      []BankCodeRow      `json:"bank_codes"`
}

// SalesTypeOption represents a sales channel from public.t_lookup(category='sales_type') / t_sales_type.
type SalesTypeOption struct {
	ID       int    `json:"id"`
	Code     string `json:"code"`
	Name     string `json:"name"`
	IsEvent  bool   `json:"is_event"`
	IsActive bool   `json:"is_active"`
}

// EventPICOption represents a sales person / PIC Event from public.t_sales + public.t_customer.
type EventPICOption struct {
	SalesID          int64   `json:"sales_id"`
	CustomerID       int64   `json:"customer_id"`
	KodeCustomer     string  `json:"kode_customer"`
	NamaPIC          string  `json:"nama_pic"`
	PICType          string  `json:"pic_type"`
	DefaultCommPct   float64 `json:"default_commission_pct"`
	AssignedArea     *string `json:"assigned_area,omitempty"`
	OrganizationName *string `json:"organization_name,omitempty"`
	PayoutMethod     string  `json:"payout_method,omitempty"`
	Phone            *string `json:"phone,omitempty"`
}

type POSEventOption struct {
	EventID        int64   `json:"event_id"`
	KodeEvent      string  `json:"kode_event"`
	NamaEvent      string  `json:"nama_event"`
	EventDesc      *string `json:"event_desc,omitempty"`
	EventStartDate *string `json:"event_start_date,omitempty"`
	EventEndDate   *string `json:"event_end_date,omitempty"`
	IsAllDay       bool    `json:"is_all_day"`
	EventStartTime *string `json:"event_start_time,omitempty"`
	EventEndTime   *string `json:"event_end_time,omitempty"`
	IsLiveNow      bool    `json:"is_live_now"`
	EventStatus    string  `json:"event_status"`
	IsCurrentEvent bool    `json:"is_current_event"`
	EventSalesID   *int64  `json:"event_sls_id,omitempty"`
	PICName        *string `json:"pic_name,omitempty"`
	CommPercentage float64 `json:"event_sls_comm_prctg"`
	PromotionIDs   []int64 `json:"promotion_ids,omitempty"`
	PromotionID    *int64  `json:"promotion_id,omitempty"`
	PromotionName  *string `json:"promotion_name,omitempty"`
	EventCustID    *int64  `json:"event_cst_id,omitempty"`
	CustKode       *string `json:"cust_kode,omitempty"`
	CustName       *string `json:"cust_name,omitempty"`
	CustPhone      *string `json:"cust_phone,omitempty"`
}

// POSActivePromoOption summarizes an active promotion/voucher from t_promotion, t_discount_rules, or t_promo.
type POSActivePromoOption struct {
	Source        string  `json:"source"`
	ID            int64   `json:"id"`
	Code          string  `json:"code"`
	Name          string  `json:"name"`
	DiscountType  string  `json:"discount_type"`
	DiscountValue float64 `json:"discount_value"`
	CustomerGroup string  `json:"customer_group,omitempty"`
}

// POSSalesContextResult bundles all Store/Event/PIC/Promo options for the POS Cashier header bar.
type POSSalesContextResult struct {
	SalesTypes   []SalesTypeOption      `json:"sales_types"`
	Events       []POSEventOption       `json:"events"`
	PICs         []EventPICOption       `json:"pics"`
	ActivePromos []POSActivePromoOption `json:"active_promos"`
}

// --- Full 6-Table Promotion Scheme Management (t_promotion, t_promotion_type, t_promotion_benefits,
//     t_promotion_products, t_promotion_customers, t_promotion_assignment, t_event_promotion) ---

type PromotionTypeOption struct {
	PromotionTypeID   int64  `json:"promotion_type_id"`
	PromotionTypeName string `json:"promotion_type_name"`
}

type PromotionProgramRow struct {
	PromotionID         int64    `json:"promotion_id"`
	PromotionName       string   `json:"promotion_name"`
	Description         *string  `json:"description,omitempty"`
	PromotionTypeID     int64    `json:"promotion_type_id"`
	PromotionTypeName   string   `json:"promotion_type_name"`
	StartDate           string   `json:"start_date"`
	EndDate             string   `json:"end_date"` // empty string = evergreen (NULL in DB)
	ActiveDays          []string `json:"active_days"`
	StartTime           *string  `json:"start_time,omitempty"`
	EndTime             *string  `json:"end_time,omitempty"`
	IsActive            bool     `json:"is_active"`
	PrintDiNota         bool     `json:"print_di_nota"`
	BenefitType         string   `json:"benefit_type"`
	DiscountID          *int64   `json:"discount_id,omitempty"`
	DiscountName        *string  `json:"discount_name,omitempty"`
	DiscountPercentage  float64  `json:"discount_percentage"`
	DiscountFixedAmount float64  `json:"discount_fixed_amount"`
	CashbackAmount      float64  `json:"cashback_amount"`
	BogoProductID       *string  `json:"bogo_product_id,omitempty"`
	BogoProductName     *string  `json:"bogo_product_name,omitempty"`
	MinPurchaseAmount   float64  `json:"min_purchase_amount"`
	MaxDiscountAmount   float64  `json:"max_discount_amount"`
	Remarks             *string  `json:"remarks,omitempty"`
	ProductIDs          []string `json:"product_ids"`
	CustomerTargets     []string `json:"customer_targets"`
	LocationCodes       []string `json:"location_codes"`
	EventCodes          []string `json:"event_codes"`
	IsPublicPublished   bool     `json:"is_public_published"`
	ShowOnCFD           bool     `json:"show_on_cfd"`
	PublicBadge         *string  `json:"public_badge,omitempty"`
	PublicSummary       *string  `json:"public_summary,omitempty"`
	PublicBannerURL     *string  `json:"public_banner_url,omitempty"`
	PublicCTALabel      *string  `json:"public_cta_label,omitempty"`
}

type PromotionProgramUpsertInput struct {
	PromotionID         int64    `json:"promotion_id"`
	PromotionName       string   `json:"promotion_name" binding:"required"`
	Description         string   `json:"description"`
	PromotionTypeID     int64    `json:"promotion_type_id"`
	StartDate           string   `json:"start_date" binding:"required"`
	EndDate             string   `json:"end_date"` // optional: empty = evergreen (NULL in DB)
	ActiveDays          []string `json:"active_days"`
	StartTime           string   `json:"start_time"`
	EndTime             string   `json:"end_time"`
	IsActive            bool     `json:"is_active"`
	PrintDiNota         bool     `json:"print_di_nota"`
	BenefitType         string   `json:"benefit_type"` // discount, bogo, cashback, voucher, free_shipping
	DiscountID          *int64   `json:"discount_id"`  // linked reusable t_discount_rules.discount_id (when benefit_type = discount/bogo)
	DiscountPercentage  float64  `json:"discount_percentage"`
	DiscountFixedAmount float64  `json:"discount_fixed_amount"`
	CashbackAmount      float64  `json:"cashback_amount"`
	BogoProductID       string   `json:"bogo_product_id"`
	MinPurchaseAmount   float64  `json:"min_purchase_amount"`
	MaxDiscountAmount   float64  `json:"max_discount_amount"`
	Remarks             string   `json:"remarks"`
	ProductIDs          []string `json:"product_ids"`
	CustomerTargets     []string `json:"customer_targets"` // e.g. ["MEMBER"], ["ALL"], or specific kode_customer
	LocationCodes       []string `json:"location_codes"`   // empty = GLOBAL
	EventCodes          []string `json:"event_codes"`      // empty = standalone (not bound to event)
	IsPublicPublished   bool     `json:"is_public_published"`
	ShowOnCFD           bool     `json:"show_on_cfd"`
	PublicBadge         string   `json:"public_badge"`
	PublicSummary       string   `json:"public_summary"`
	PublicBannerURL     string   `json:"public_banner_url"`
	PublicCTALabel      string   `json:"public_cta_label"`
}

type TerminalRow struct {
	TerminalID   int64   `json:"terminal_id"`
	TerminalCode string  `json:"terminal_code"`
	TerminalName string  `json:"terminal_name"`
	OutletID     *int64  `json:"outlet_id,omitempty"`
	MachineName  *string `json:"machine_name,omitempty"`
	IPAddress    *string `json:"ip_address,omitempty"`
	IsActive     bool    `json:"is_active"`
}

type StockLocationRow struct {
	KodeCabang   string  `json:"kode_cabang"`
	KodeProduk   string  `json:"kode_produk"`
	KodeBarcode  *string `json:"kode_barcode,omitempty"`
	NamaProduk   string  `json:"nama_produk"`
	QtyFisik     float64 `json:"qty_fisik"`
	QtyBooked    float64 `json:"qty_booked"`
	QtyAvailable float64 `json:"qty_available"`
	RakDisplay   *string `json:"rak_display,omitempty"`
	Harga        float64 `json:"harga"`
}

type StockHistoryRow struct {
	Tanggal     string  `json:"tanggal"`
	NoTransaksi string  `json:"no_transaksi"`
	KodePameran string  `json:"kode_pameran"`
	KodeProduk  string  `json:"kode_produk"`
	NamaProduk  string  `json:"nama_produk"`
	Jumlah      float64 `json:"jumlah"`
	Keterangan  string  `json:"keterangan"`
}

type PembelianRow struct {
	NoFakturBeli string  `json:"no_faktur_beli"`
	Tanggal      string  `json:"tanggal"`
	KodeCabang   string  `json:"kode_cabang"`
	TotalItem    float64 `json:"total_item"`
	TotalHarga   float64 `json:"total_harga"`
	Status       string  `json:"status"`
	Keterangan   string  `json:"keterangan"`
	UserEntry    string  `json:"user_entry"`
}

type ReturRow struct {
	NomorRetur  string `json:"nomor_retur"`
	Tanggal     string `json:"tanggal"`
	KodePameran string `json:"kode_pameran"`
	Remark      string `json:"remark"`
	UserEntry   string `json:"user_entry"`
}

type ReturnDetailRow struct {
	NomorRetur string  `json:"nomor_retur"`
	KodeProduk string  `json:"kode_produk"`
	NamaProduk string  `json:"nama_produk"`
	Jumlah     float64 `json:"jumlah"`
	Seq        int     `json:"seq"`
}

type ReturnItemInput struct {
	KodeProduk string  `json:"kode_produk" binding:"required"`
	Jumlah     float64 `json:"jumlah" binding:"required,gt=0"`
}

type CreateReturnInput struct {
	KodePameran   string            `json:"kode_pameran"`
	KodePenjualan string            `json:"kode_penjualan"`
	Remark        string            `json:"remark"`
	Items         []ReturnItemInput `json:"items" binding:"required,min=1"`
}

type StockOpnameInput struct {
	KodeCabang   string `json:"kode_cabang" binding:"required"`
	KodeProduk   string `json:"kode_produk" binding:"required"`
	QtyFisikBaru int    `json:"qty_fisik_baru"`
	Keterangan   string `json:"keterangan"`
}

type StockOpnameResult struct {
	NoTransaksi  string  `json:"no_transaksi"`
	KodeCabang   string  `json:"kode_cabang"`
	KodeProduk   string  `json:"kode_produk"`
	QtySistem    float64 `json:"qty_sistem"`
	QtyFisikBaru float64 `json:"qty_fisik_baru"`
	Selisih      float64 `json:"selisih"`
	Keterangan   string  `json:"keterangan"`
}

type CreatePurchaseInput struct {
	NoFakturBeli string              `json:"no_faktur_beli"`
	KodeCabang   string              `json:"kode_cabang" binding:"required"`
	Status       string              `json:"status"`
	Keterangan   string              `json:"keterangan"`
	Items        []PurchaseItemInput `json:"items" binding:"required,min=1"`
}

type PurchaseItemInput struct {
	KodeProduk string  `json:"kode_produk" binding:"required"`
	Qty        int     `json:"qty" binding:"required,gt=0"`
	HargaBeli  float64 `json:"harga_beli"`
	// Field opsional dari XML Transfer Issue (pt_desc1, um_desc, pt_isbn, sod_price)
	NamaProduk  string  `json:"nama_produk,omitempty"`
	Satuan      string  `json:"satuan,omitempty"`
	KodeISBN    string  `json:"kode_isbn,omitempty"`
	KodeBarcode string  `json:"kode_barcode,omitempty"`
	HargaJual   float64 `json:"harga_jual,omitempty"`
}

type SystemLogRow struct {
	LogID         int64  `json:"log_id"`
	LogTime       string `json:"log_time"`
	Username      string `json:"username"`
	MachineName   string `json:"machine_name"`
	ModuleName    string `json:"module_name"`
	EventCategory string `json:"event_category"`
	Description   string `json:"description"`
	ErrorMessage  string `json:"error_message,omitempty"`
	StackTrace    string `json:"stack_trace,omitempty"`
	AppVersion    string `json:"app_version,omitempty"`
	ReferenceID   *int64 `json:"reference_id,omitempty"`
}

type SystemLogInsertInput struct {
	EventCategory string
	ReferenceID   *int64
	Description   string
	Username      string
	MachineName   string
	ModuleName    string
	ErrorMessage  string
	StackTrace    string
	AppVersion    string
}

type SystemLogFilter struct {
	StartDate string
	EndDate   string
	Category  string
	Module    string
	Search    string
	Limit     int
}

type SystemLogCategoryCount struct {
	Category string `json:"category"`
	Count    int64  `json:"count"`
}

type SystemLogSummary struct {
	TotalInRange        int64                    `json:"total_in_range"`
	TotalAllRows        int64                    `json:"total_all_rows"`
	ErrorCount          int64                    `json:"error_count"`
	WarningCount        int64                    `json:"warning_count"`
	TransactionCount    int64                    `json:"transaction_count"`
	AuthSecurityCount   int64                    `json:"auth_security_count"`
	TableSizePretty     string                   `json:"table_size_pretty"`
	DBActiveConnections int64                    `json:"db_active_connections"`
	IndexesCount        int64                    `json:"indexes_count"`
	Categories          []SystemLogCategoryCount `json:"categories"`
}

type SystemLogListResult struct {
	Items   []SystemLogRow   `json:"items"`
	Count   int              `json:"count"`
	Summary SystemLogSummary `json:"summary"`
}

type ClientLogInput struct {
	EventCategory string `json:"event_category"`
	ModuleName    string `json:"module_name"`
	Description   string `json:"description"`
	ErrorMessage  string `json:"error_message"`
	StackTrace    string `json:"stack_trace"`
	MachineName   string `json:"machine_name"`
	AppVersion    string `json:"app_version"`
}

type ChangePasswordInput struct {
	OldPassword string `json:"old_password" binding:"required"`
	NewPassword string `json:"new_password" binding:"required,min=4"`
}

type ChangePinInput struct {
	CurrentPassword string `json:"current_password" binding:"required"`
	NewPinCode      string `json:"new_pin_code" binding:"required"`
}

type RoleUpsertInput struct {
	RoleID               int64  `json:"role_id"`
	RoleName             string `json:"role_name" binding:"required"`
	Description          string `json:"description"`
	AccessMode           string `json:"access_mode"`
	DefaultLanding       string `json:"default_landing"`
	CanCancelTransaction bool   `json:"can_cancel_transaction"`
	CanEditTransaction   bool   `json:"can_edit_transaction"`
	CanGiveDiscount      bool   `json:"can_give_discount"`
	CanIssueRefund       bool   `json:"can_issue_refund"`
	CanManageInventory   bool   `json:"can_manage_inventory"`
	CanManageUsers       bool   `json:"can_manage_users"`
	CanViewReports       bool   `json:"can_view_reports"`
	CanOverridePrice     bool   `json:"can_override_price"`
	CanProcessMembership bool   `json:"can_process_membership"`
	CloneMenuFromRoleID  int64  `json:"clone_menu_from_role_id"`
	MenuPreset           string `json:"menu_preset"`
}

// --- Super Admin Console (role_id = 99, frmMDI.vb #Region "9. Developer Tools") ---

type AppVersionRow struct {
	ID            int64  `json:"id"`
	VersionNumber string `json:"version_number"`
	VersionCode   *int64 `json:"version_code,omitempty"`
	DownloadURL   string `json:"download_url"`
	ReleaseNote   string `json:"release_note"`
	IsMandatory   bool   `json:"is_mandatory"`
	IsActive      bool   `json:"is_active"`
	ReleaseDate   string `json:"release_date"`
	CreatedBy     string `json:"created_by"`
}

type AppVersionUpsertInput struct {
	VersionNumber string `json:"version_number" binding:"required"`
	VersionCode   *int64 `json:"version_code"`
	DownloadURL   string `json:"download_url" binding:"required"`
	ReleaseNote   string `json:"release_note"`
	IsMandatory   bool   `json:"is_mandatory"`
	IsActive      *bool  `json:"is_active"`
}

type QueryConsoleRequest struct {
	SQL        string `json:"sql" binding:"required"`
	AllowWrite bool   `json:"allow_write"`
	MaxRows    int    `json:"max_rows"`
}

type QueryConsoleResult struct {
	Mode         string   `json:"mode"` // "READ" or "WRITE"
	Columns      []string `json:"columns"`
	Rows         [][]any  `json:"rows"`
	RowCount     int      `json:"row_count"`
	Truncated    bool     `json:"truncated"`
	AffectedRows int64    `json:"affected_rows"`
	DurationMs   int64    `json:"duration_ms"`
	CommandTag   string   `json:"command_tag"`
}

type TableRowCount struct {
	TableName string `json:"table_name"`
	Exists    bool   `json:"exists"`
	RowCount  int64  `json:"row_count"`
}

type ResetTransactionsPreview struct {
	TransactionTables []TableRowCount `json:"transaction_tables"`
	ProtectedTables   []TableRowCount `json:"protected_tables"`
}

type ResetTransactionsInput struct {
	Password      string `json:"password" binding:"required"`
	ConfirmPhrase string `json:"confirm_phrase" binding:"required"`
}

type StockIntelligenceItem struct {
	KodeCabang        string  `json:"kode_cabang"`
	KodeProduk        string  `json:"kode_produk"`
	KodeBarcode       *string `json:"kode_barcode,omitempty"`
	NamaProduk        string  `json:"nama_produk"`
	Category          *string `json:"category,omitempty"`
	ImageURL          *string `json:"image_url,omitempty"`
	QtyAvailable      float64 `json:"qty_available"`
	Harga             float64 `json:"harga"`
	HPP               float64 `json:"hpp"`
	StockValueHPP     float64 `json:"stock_value_hpp"`
	SoldQtyPeriod     float64 `json:"sold_qty_period"`
	AvgDailySales     float64 `json:"avg_daily_sales"`
	DaysOfInventory   float64 `json:"days_of_inventory"` // 9999 = belum ada penjualan pada periode
	SuggestedRestock  int     `json:"suggested_restock"`
	LastSoldDate      *string `json:"last_sold_date,omitempty"`
	DaysSinceLastSale *int    `json:"days_since_last_sale,omitempty"`
	Status            string  `json:"status"` // OUT_OF_STOCK, CRITICAL, RESTOCK, HEALTHY, SLOW_MOVING, DEAD_STOCK
}

type StockIntelligenceSummary struct {
	TotalSKUs            int     `json:"total_skus"`
	OutOfStockCount      int     `json:"out_of_stock_count"`
	CriticalRestockCount int     `json:"critical_restock_count"`
	RestockSoonCount     int     `json:"restock_soon_count"`
	SlowMovingCount      int     `json:"slow_moving_count"`
	DeadStockCount       int     `json:"dead_stock_count"`
	DeadStockValueHPP    float64 `json:"dead_stock_value_hpp"`
	TotalRestockUnits    int     `json:"total_restock_units"`
	TotalRestockCostHPP  float64 `json:"total_restock_cost_hpp"`
}

type StockIntelligenceResult struct {
	LookbackDays    int                      `json:"lookback_days"`
	TargetCoverDays int                      `json:"target_cover_days"`
	KodeCabang      string                   `json:"kode_cabang"`
	Summary         StockIntelligenceSummary `json:"summary"`
	Items           []StockIntelligenceItem  `json:"items"`
}

// --- Quick Win #2: Anti-Fraud & Loss Prevention Anomaly Alerts ---

type FraudAlertItem struct {
	ID            string  `json:"id"`
	Category      string  `json:"category"` // VOID, SHIFT_VARIANCE, CASH_DRAWER_NO_SALE, EXTREME_DISCOUNT, PRICE_OVERRIDE, MANUAL_DISCOUNT
	Severity      string  `json:"severity"` // HIGH, MEDIUM, LOW
	Timestamp     string  `json:"timestamp"`
	Cashier       string  `json:"cashier"`
	Location      string  `json:"location"`
	ReferenceNo   string  `json:"reference_no"`   // kode_penjualan atau Shift #ID
	KodePenjualan string  `json:"kode_penjualan"` // terisi jika bisa drilldown ke detail faktur
	Amount        float64 `json:"amount"`         // nominal terdampak (Rp)
	Title         string  `json:"title"`
	Description   string  `json:"description"`
}

type CashierRiskSummary struct {
	Cashier              string  `json:"cashier"`
	RiskLevel            string  `json:"risk_level"` // HIGH, MEDIUM, LOW
	RiskScore            int     `json:"risk_score"`
	VoidCount            int     `json:"void_count"`
	VoidTotal            float64 `json:"void_total"`
	ShiftVarianceCount   int     `json:"shift_variance_count"`
	ShiftVarianceTotal   float64 `json:"shift_variance_total"` // kumulatif selisih (negatif = tekor)
	DrawerNoSaleCount    int     `json:"drawer_no_sale_count"`
	ExtremeDiscountCount int     `json:"extreme_discount_count"`
	OverrideActionCount  int     `json:"override_action_count"`
}

type FraudAlertSummary struct {
	TotalAlerts          int     `json:"total_alerts"`
	HighRiskCount        int     `json:"high_risk_count"`
	MediumRiskCount      int     `json:"medium_risk_count"`
	VoidCount            int     `json:"void_count"`
	VoidTotalAmount      float64 `json:"void_total_amount"`
	ShiftVarianceCount   int     `json:"shift_variance_count"`
	ShiftShortageTotal   float64 `json:"shift_shortage_total"`
	DrawerNoSaleCount    int     `json:"drawer_no_sale_count"`
	ExtremeDiscountCount int     `json:"extreme_discount_count"`
	OverrideActionCount  int     `json:"override_action_count"`
}

type FraudAlertsResult struct {
	StartDate   string               `json:"start_date"`
	EndDate     string               `json:"end_date"`
	KodePameran string               `json:"kode_pameran"`
	Summary     FraudAlertSummary    `json:"summary"`
	Cashiers    []CashierRiskSummary `json:"cashiers"`
	Items       []FraudAlertItem     `json:"items"`
}
