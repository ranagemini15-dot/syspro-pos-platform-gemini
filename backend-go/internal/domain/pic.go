package domain

import "strings"

// Standardized commercial PIC types for public.t_sales.pic_type.
const (
	PICTypeKaryawan       = "KARYAWAN"
	PICTypeMitraEksternal = "MITRA_EKSTERNAL"
	PICTypeTourLeader     = "TOUR_LEADER"
	PICTypeOutsourceEO    = "OUTSOURCE_EO"
)

// NormalizePICType validates and normalizes pic_type.
func NormalizePICType(raw string) (string, bool) {
	v := strings.ToUpper(strings.TrimSpace(raw))
	if v == "" {
		return PICTypeKaryawan, true
	}
	switch v {
	case PICTypeKaryawan, PICTypeMitraEksternal, PICTypeTourLeader, PICTypeOutsourceEO:
		return v, true
	default:
		return "", false
	}
}

// PICRow represents a registered event/group PIC in public.t_sales joined with public.t_customer.
type PICRow struct {
	SalesID            int64   `json:"sales_id"`
	CustomerID         int64   `json:"customer_id"`
	TenantID           *int64  `json:"tenant_id,omitempty"`
	KodeCustomer       string  `json:"kode_customer"`
	NamaPIC            string  `json:"nama_pic"`
	IsEmployee         bool    `json:"is_employee"`
	PICType            string  `json:"pic_type"`
	DefaultCommPct     float64 `json:"default_commission_pct"`
	PayoutMethod       string  `json:"payout_method"`
	BankAccountInfo    *string `json:"bank_account_info,omitempty"`
	AssignedArea       *string `json:"assigned_area,omitempty"`
	OrganizationName   *string `json:"organization_name,omitempty"`
	OriginSupplierCode *string `json:"origin_supplier_code,omitempty"`
	Phone              *string `json:"phone,omitempty"`
	Notes              *string `json:"notes,omitempty"`
	IsActive           bool    `json:"is_active"`
}

// PICUpsertInput creates or updates a KARYAWAN (linked to active HRIS customer)
// or external PIC (MITRA_EKSTERNAL / TOUR_LEADER / OUTSOURCE_EO).
type PICUpsertInput struct {
	SalesID            int64   `json:"sales_id"`
	CustomerID         int64   `json:"customer_id"`
	PICType            string  `json:"pic_type"`
	NamaPIC            string  `json:"nama_pic"`
	Phone              string  `json:"phone"`
	OrganizationName   string  `json:"organization_name"`
	OriginSupplierCode string  `json:"origin_supplier_code"`
	AssignedArea       string  `json:"assigned_area"`
	DefaultCommPct     float64 `json:"default_commission_pct"`
	PayoutMethod       string  `json:"payout_method"`
	BankAccountInfo    string  `json:"bank_account_info"`
	Notes              string  `json:"notes"`
	IsActive           *bool   `json:"is_active"`
}

type PICStatusInput struct {
	IsActive bool `json:"is_active"`
}
