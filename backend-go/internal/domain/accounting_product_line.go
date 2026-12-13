package domain

import "time"

// AccProductLine mendefinisikan kebijakan akuntansi per kelompok produk (Product Line Maintenance).
type AccProductLine struct {
	ProductLineID      int64   `json:"product_line_id"`
	TenantID           int64   `json:"tenant_id"`
	EntityID           int64   `json:"entity_id"`
	ProductLineCode    string  `json:"product_line_code"`
	ProductLineName    string  `json:"product_line_name"`
	InventoryOwnership string  `json:"inventory_ownership"` // CONSIGNMENT, OWNED, NON_INVENTORY
	RecognizeAPOnGRN   bool    `json:"recognize_ap_on_grn"`
	COGSRecognition    string  `json:"cogs_recognition"` // ON_SALE, ON_SETTLEMENT, NONE
	IsDefault          bool    `json:"is_default"`
	IsActive           bool    `json:"is_active"`
	Description        *string `json:"description,omitempty"`
	ProductCount       int64   `json:"product_count"`

	// Matriks Akun COA per Entity
	InventoryAccountID      *int64  `json:"inventory_account_id,omitempty"`
	InventoryAccountCode    *string `json:"inventory_account_code,omitempty"`
	SalesAccountID          *int64  `json:"sales_account_id,omitempty"`
	SalesAccountCode        *string `json:"sales_account_code,omitempty"`
	DiscountAccountID       *int64  `json:"discount_account_id,omitempty"`
	DiscountAccountCode     *string `json:"discount_account_code,omitempty"`
	ReturnAccountID         *int64  `json:"return_account_id,omitempty"`
	ReturnAccountCode       *string `json:"return_account_code,omitempty"`
	COGSAccountID           *int64  `json:"cogs_account_id,omitempty"`
	COGSAccountCode         *string `json:"cogs_account_code,omitempty"`
	APAccountID             *int64  `json:"ap_account_id,omitempty"`
	APAccountCode           *string `json:"ap_account_code,omitempty"`
	OpnameVarianceAccountID *int64  `json:"opname_variance_account_id,omitempty"`
	OpnameVarianceCode      *string `json:"opname_variance_account_code,omitempty"`
	PromoExpenseAccountID   *int64  `json:"promo_expense_account_id,omitempty"`
	PromoExpenseCode        *string `json:"promo_expense_account_code,omitempty"`

	UpdatedAt time.Time `json:"updated_at"`
}

type AccProductLineUpsertInput struct {
	EntityID                int64  `json:"entity_id"`
	ProductLineID           int64  `json:"product_line_id,omitempty"`
	ProductLineCode         string `json:"product_line_code" binding:"required"`
	ProductLineName         string `json:"product_line_name" binding:"required"`
	InventoryOwnership      string `json:"inventory_ownership" binding:"required"` // CONSIGNMENT, OWNED, NON_INVENTORY
	RecognizeAPOnGRN        bool   `json:"recognize_ap_on_grn"`
	COGSRecognition         string `json:"cogs_recognition" binding:"required"` // ON_SALE, ON_SETTLEMENT, NONE
	IsDefault               bool   `json:"is_default"`
	IsActive                bool   `json:"is_active"`
	Description             string `json:"description,omitempty"`
	InventoryAccountID      *int64 `json:"inventory_account_id,omitempty"`
	SalesAccountID          *int64 `json:"sales_account_id,omitempty"`
	DiscountAccountID       *int64 `json:"discount_account_id,omitempty"`
	ReturnAccountID         *int64 `json:"return_account_id,omitempty"`
	COGSAccountID           *int64 `json:"cogs_account_id,omitempty"`
	APAccountID             *int64 `json:"ap_account_id,omitempty"`
	OpnameVarianceAccountID *int64 `json:"opname_variance_account_id,omitempty"`
	PromoExpenseAccountID   *int64 `json:"promo_expense_account_id,omitempty"`
}

type AccProductLineBulkAssignInput struct {
	ProductLineCode string   `json:"product_line_code" binding:"required"`
	ProductCodes    []string `json:"product_codes,omitempty"`
	KodeSuplier     string   `json:"kode_suplier,omitempty"`
	Category        string   `json:"category,omitempty"`
}

type AccProductLineBulkAssignResult struct {
	ProductLineCode string `json:"product_line_code"`
	UpdatedCount    int64  `json:"updated_count"`
}
