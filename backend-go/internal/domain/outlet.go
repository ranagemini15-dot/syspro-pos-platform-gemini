package domain

// Outlet maps to public.t_org_outlet.
type Outlet struct {
	OutletID          int64   `json:"outlet_id"`
	BranchID          *int64  `json:"branch_id"`
	OutletCode        string  `json:"outlet_code"`
	OutletName        string  `json:"outlet_name"`
	OutletType        *string `json:"outlet_type"`
	IsActive          bool    `json:"is_active"`
	IsPKP             bool    `json:"is_pkp"`
	TaxRate           float64 `json:"tax_rate"`
	ServiceChargeRate float64 `json:"service_charge_rate"`
	ReceiptHeader     *string `json:"receipt_header"`
	ReceiptHeader2    *string `json:"receipt_header_2"`
	ReceiptFooter     *string `json:"receipt_footer"`
	ReceiptFooter2    *string `json:"receipt_footer_2"`
	UseSesiKasir      bool    `json:"use_sesi_kasir"`
}

// Pameran maps to public.t_pameran (PK: kode_pameran).
type Pameran struct {
	KodePameran       string  `json:"kode_pameran"`
	PameranID         *int64  `json:"pameran_id"`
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
