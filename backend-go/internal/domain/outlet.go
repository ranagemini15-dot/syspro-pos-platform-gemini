package domain

// Outlet maps to public.t_org_outlet (Single Source of Truth for Store / Exhibition / Warehouse / Online),
// enriched with parent Entity & Tenant branding metadata for zero-extra-query Cascading Receipt Resolution.
type Outlet struct {
	OutletID             int64   `json:"outlet_id"`
	TenantID             *int64  `json:"tenant_id,omitempty"`
	EntityID             *int64  `json:"entity_id,omitempty"`
	BranchID             *int64  `json:"branch_id"`
	DefaultWarehouseID   *int64  `json:"default_warehouse_id,omitempty"`
	DefaultWarehouseCode string  `json:"default_warehouse_code,omitempty"`
	EntityName           string  `json:"entity_name,omitempty"`
	EntityLegalName      string  `json:"entity_legal_name,omitempty"`
	EntityNPWP           string  `json:"entity_npwp,omitempty"`
	EntityAlamat         string  `json:"entity_alamat,omitempty"`
	EntityPhone          string  `json:"entity_phone,omitempty"`
	EntityLogoURL        string  `json:"entity_logo_url,omitempty"`
	TenantBrandName      string  `json:"tenant_brand_name,omitempty"`
	TenantLogoURL        string  `json:"tenant_logo_url,omitempty"`
	BranchName           string  `json:"branch_name,omitempty"`
	OutletCode           string  `json:"outlet_code"`
	OutletName           string  `json:"outlet_name"`
	OutletType           *string `json:"outlet_type"`
	Alamat               *string `json:"alamat,omitempty"`
	Kota                 *string `json:"kota,omitempty"`
	Phone                *string `json:"phone,omitempty"`
	LogoURL              string  `json:"logo_url,omitempty"`
	IsActive             bool    `json:"is_active"`
	IsPKP                bool    `json:"is_pkp"`
	TaxRate              float64 `json:"tax_rate"`
	ServiceChargeRate    float64 `json:"service_charge_rate"`
	RoundingMode         string  `json:"rounding_mode,omitempty"`
	RoundingValue        int     `json:"rounding_value,omitempty"`
	IsTaxIncluded        bool    `json:"is_tax_included"`
	IsCurrentEvent       bool    `json:"is_current_event"`
	ReceiptHeader        *string `json:"receipt_header"`
	ReceiptHeader2       *string `json:"receipt_header_2"`
	ReceiptFooter        *string `json:"receipt_footer"`
	ReceiptFooter2       *string `json:"receipt_footer_2"`
	UseSesiKasir         bool    `json:"use_sesi_kasir"`
}

// Pameran maps to public.t_pameran (PK: kode_pameran), synchronized from t_org_outlet.
type Pameran struct {
	KodePameran       string  `json:"kode_pameran"`
	PameranID         *int64  `json:"pameran_id"`
	TenantID          *int64  `json:"tenant_id,omitempty"`
	OutletID          *int64  `json:"outlet_id,omitempty"`
	NamaPameran       string  `json:"nama_pameran"`
	IsCurrentEvent    bool    `json:"is_current_event"`
	TaxRate           float64 `json:"tax_rate"`
	ServiceChargeRate float64 `json:"service_charge_rate"`
	RoundingMode      *string `json:"rounding_mode"`
	RoundingValue     float64 `json:"rounding_value"`
	CurrencySymbol    *string `json:"currency_symbol"`
	IsTaxIncluded     bool    `json:"is_tax_included"`
	HeaderStruk1      *string `json:"header_struk_1"`
	HeaderStruk2      *string `json:"header_struk_2"`
	FooterStruk1      *string `json:"footer_struk_1"`
	FooterStruk2      *string `json:"footer_struk_2"`
}
