package domain

import "time"

// DiscountRule maps to public.t_discount_rules enriched with modular promo/event references
// resolved via t_promotion_benefits.discount_id and t_event_promotion.
type DiscountRule struct {
	DiscountID             int64                  `json:"discount_id"`
	DiscountName           string                 `json:"discount_name"`
	DiscountType           string                 `json:"discount_type"` // percentage, fixed, buy_x_get_y, bulk_discount
	PromotionID            *int64                 `json:"promotion_id,omitempty"`
	EventID                *int64                 `json:"event_id,omitempty"`
	DiscountValue          float64                `json:"discount_value"`
	SecondaryDiscountValue float64                `json:"secondary_discount_value"`
	MaxDiscountAmount      float64                `json:"max_discount_amount"`
	MinPurchaseAmount      float64                `json:"min_purchase_amount"`
	MinQuantity            int                    `json:"min_quantity"`
	MaxQuantity            *int                   `json:"max_quantity,omitempty"`
	AppliesTo              string                 `json:"applies_to"` // all, product, category, classification, classification_category, invoice
	TargetID               *string                `json:"target_id,omitempty"`
	TargetClassifications  []string               `json:"target_classifications,omitempty"`
	TargetCategories       []string               `json:"target_categories,omitempty"`
	TargetProductCodes     []string               `json:"target_product_codes,omitempty"`
	IsEmployeeOnly         bool                   `json:"is_employee_only"`
	IsFirstPurchase        bool                   `json:"is_first_purchase"`
	DiscountCode           *string                `json:"discount_code,omitempty"`
	UsageLimit             *int                   `json:"usage_limit,omitempty"`
	UsedCount              int                    `json:"used_count"`
	MaxTotalRedemptions    *int                   `json:"max_total_redemptions,omitempty"`
	UsedRedemptions        int                    `json:"used_redemptions"`
	MaxPerCustomer         *int                   `json:"max_per_customer,omitempty"`
	MaxBudgetAmount        *float64               `json:"max_budget_amount,omitempty"`
	UsedBudgetAmount       float64                `json:"used_budget_amount"`
	MinMarginPct           *float64               `json:"min_margin_pct,omitempty"`
	OutletCodes            []string               `json:"outlet_codes,omitempty"`
	CustomerGroup          string                 `json:"customer_group"` // all, member, silver, gold, platinum, employee, institution
	DiscountDay            string                 `json:"discount_day"`
	IsStackable            bool                   `json:"is_stackable"`
	Priority               int                    `json:"priority"`
	IsActive               bool                   `json:"is_active"`
	StartDate              *time.Time             `json:"discount_start_date,omitempty"`
	EndDate                *time.Time             `json:"discount_end_date,omitempty"`
	StartTime              *string                `json:"discount_start_time,omitempty"`
	EndTime                *string                `json:"discount_end_time,omitempty"`
	ExcludedTargets        []string               `json:"excluded_targets,omitempty"`
	Tier2TriggerType       string                 `json:"tier2_trigger_type,omitempty"`
	Tier2TriggerValue      float64                `json:"tier2_trigger_value,omitempty"`
	Tier2ApplyMode         string                 `json:"tier2_apply_mode,omitempty"`
	LinkedProductIDs       []string               `json:"linked_product_ids,omitempty"`
	BogoProductID          *string                `json:"bogo_product_id,omitempty"`
	IsPublicPublished      bool                   `json:"is_public_published"`
	ShowOnCFD              bool                   `json:"show_on_cfd"`
	PublicBadge            *string                `json:"public_badge,omitempty"`
	PublicSummary          *string                `json:"public_summary,omitempty"`
	PublicBannerURL        *string                `json:"public_banner_url,omitempty"`
	AllowedPaymentRules    []PaymentRuleCondition `json:"allowed_payment_rules,omitempty"`
	ExcludedPaymentMethods []string               `json:"excluded_payment_methods,omitempty"`
	PaymentMatchMode       string                 `json:"payment_match_mode,omitempty"`
}

// PromotionBenefit maps to public.t_promotion joined with t_promotion_type, t_promotion_benefits,
// t_promotion_products, t_promotion_customers, t_promotion_assignment, and t_event_promotion.
type PromotionBenefit struct {
	PromotionID         int64    `json:"promotion_id"`
	PromotionName       string   `json:"promotion_name"`
	Description         *string  `json:"description,omitempty"`
	PromotionTypeID     int64    `json:"promotion_type_id"`
	PromotionTypeName   string   `json:"promotion_type_name,omitempty"`
	PrintDiNota         bool     `json:"print_di_nota"`
	BenefitID           int64    `json:"benefit_id"`
	BenefitType         string   `json:"benefit_type"` // discount, cashback, bogo, free_shipping, voucher
	DiscountID          *int64   `json:"discount_id,omitempty"`
	EventID             *int64   `json:"event_id,omitempty"`
	DiscountPercentage  float64  `json:"discount_percentage"`
	DiscountFixedAmount float64  `json:"discount_fixed_amount"`
	CashbackAmount      float64  `json:"cashback_amount"`
	BogoProductID       *string  `json:"bogo_product_id"`
	BogoProductName     *string  `json:"bogo_product_name,omitempty"`
	BogoProductPrice    float64  `json:"bogo_product_price,omitempty"`
	MinPurchaseAmount   float64  `json:"min_purchase_amount"`
	MaxDiscountAmount   float64  `json:"max_discount_amount"`
	Remarks             *string  `json:"remarks,omitempty"`
	LinkedProductIDs    []string `json:"linked_product_ids,omitempty"`
	LinkedCustomerIDs   []string `json:"linked_customer_ids,omitempty"`
}

// PromoCodeVoucher maps to public.t_promotions (voucher/code based cart-level discount).
type PromoCodeVoucher struct {
	PromotionID         int64     `json:"promotion_id"`
	PromotionCode       string    `json:"promotion_code"`
	PromotionName       string    `json:"promotion_name"`
	DiscountType        string    `json:"discount_type"` // percentage, fixed
	DiscountValue       float64   `json:"discount_value"`
	MinPurchase         float64   `json:"min_purchase"`
	MaxDiscount         float64   `json:"max_discount"`
	PromoStartDate      time.Time `json:"promo_start_date"`
	PromoEndDate        time.Time `json:"promo_end_date"`
	MembershipID        *int64    `json:"membership_id"`
	IsEmployeeOnly      bool      `json:"is_employee_only"`
	MaxUsagePerCustomer int       `json:"max_usage_per_customer"`
}

// CartItemInput represents a raw item submitted by Web POS or Mobile POS for reactive repricing.
type CartItemInput struct {
	KodeProduk              string   `json:"kode_produk" binding:"required"`
	Qty                     float64  `json:"qty" binding:"required,gt=0"`
	OverridePrice           *float64 `json:"override_price,omitempty"`
	ManualDiscountPercent   *float64 `json:"manual_discount_percent,omitempty"`
	IsPromoBonus            bool     `json:"is_promo_bonus"`
	IsSplitLine             bool     `json:"is_split_line,omitempty"`
	IsComplimentary         bool     `json:"is_complimentary,omitempty"`
	ComplimentaryReason     string   `json:"complimentary_reason,omitempty"`
	CostBearer              string   `json:"cost_bearer,omitempty"`
	ComplimentaryApprovedBy string   `json:"complimentary_approved_by,omitempty"`
	ComplimentaryNote       string   `json:"complimentary_note,omitempty"`
	IsBundleChild           bool     `json:"is_bundle_child,omitempty"`
}

// RepriceCartInput carries the full cart context for deterministic order-independent repricing.
type RepriceCartInput struct {
	KodePameran           string                `json:"kode_pameran"`
	KodeCabang            string                `json:"kode_cabang"`
	TerminalID            string                `json:"terminal_id"`
	CustKode              string                `json:"cust_kode"`
	IsEmployee            bool                  `json:"is_employee"`
	EventCode             string                `json:"event_code"`
	PromoCode             string                `json:"promo_code"`
	EmployeeDiscPc        float64               `json:"employee_discount_percent"`
	GlobalDiscountPercent float64               `json:"global_discount_percent"`
	GlobalDiscountAmount  float64               `json:"global_discount_amount"`
	Items                 []CartItemInput       `json:"items"`
	PaymentMethod         string                `json:"payment_method,omitempty"`
	BankCode              string                `json:"bank_code,omitempty"`
	NamaBank              string                `json:"nama_bank,omitempty"`
	Payments              []PaymentContextInput `json:"payments,omitempty"`
}

// PricedCartItem represents one deterministically evaluated line item (including auto-generated BOGO bonus lines).
type PricedCartItem struct {
	Seq                     int     `json:"seq"`
	KodeProduk              string  `json:"kode_produk"`
	KodeBarcode             *string `json:"kode_barcode,omitempty"`
	NamaProduk              string  `json:"nama_produk"`
	StockClassification     string  `json:"stock_classification,omitempty"`
	Satuan                  *string `json:"satuan,omitempty"`
	Qty                     float64 `json:"qty"`
	Harga                   float64 `json:"harga"`
	DiskonPersen            float64 `json:"diskon_persen"`
	DiskonAngka             float64 `json:"diskon_angka"`
	HargaNet                float64 `json:"harga_net"`
	Total                   float64 `json:"total"`
	TaxAmount               float64 `json:"tax_amount"`
	ServiceCharge           float64 `json:"service_charge"`
	IsPromoBonus            bool    `json:"is_promo_bonus"`
	IsSplitLine             bool    `json:"is_split_line,omitempty"`
	PromoLabel              string  `json:"promo_label,omitempty"`
	DiscountSource          string  `json:"discount_source,omitempty"`
	PromotionID             *int64  `json:"promotion_id,omitempty"`
	DiscountRuleID          *int64  `json:"discount_rule_id,omitempty"`
	EventID                 *int64  `json:"event_id,omitempty"`
	IsComplimentary         bool    `json:"is_complimentary,omitempty"`
	ComplimentaryReason     string  `json:"complimentary_reason,omitempty"`
	CostBearer              string  `json:"cost_bearer,omitempty"`
	ComplimentaryApprovedBy string  `json:"complimentary_approved_by,omitempty"`
	ComplimentaryNote       string  `json:"complimentary_note,omitempty"`
	HPPSnapshot             float64 `json:"hpp_snapshot,omitempty"`
	IsBundleParent          bool    `json:"is_bundle_parent,omitempty"`
	IsBundleChild           bool    `json:"is_bundle_child,omitempty"`
	BundleCode              string  `json:"bundle_code,omitempty"`
	BundleParentSeq         *int    `json:"bundle_parent_seq,omitempty"`
	BundleMode              string  `json:"bundle_mode,omitempty"`
	AllocatedRevenue        float64 `json:"allocated_revenue,omitempty"`
}

// AppliedDiscountLog records each item-level or invoice-level discount applied during repricing
// for multi-layer campaign attribution and accounting audit (t_penjualan_discount_log).
type AppliedDiscountLog struct {
	SeqItem        *int    `json:"seq_item,omitempty"`
	KodeProduk     *string `json:"kode_produk,omitempty"`
	ApplyStage     string  `json:"apply_stage"` // ITEM or INVOICE
	Priority       int     `json:"priority"`
	DiscountID     *int64  `json:"discount_id,omitempty"`
	PromotionID    *int64  `json:"promotion_id,omitempty"`
	EventID        *int64  `json:"event_id,omitempty"`
	DiscountName   string  `json:"discount_name"`
	BaseAmount     float64 `json:"base_amount"`
	DiscountAmount float64 `json:"discount_amount"`
}

// CartAlert represents a structured cashier notification per README §5
// (EMPLOYEE_QUOTA, APPLIED, OFFER_BOGO, CART_BENEFIT, UPSELL).
type CartAlert struct {
	Type       string `json:"type"`
	Title      string `json:"title"`
	Message    string `json:"message"`
	KodeProduk string `json:"kode_produk,omitempty"`
}

// UpsellPrompt notifies the cashier UI when a BOGO or promo threshold is almost reached (Blueprint §4.4).
type UpsellPrompt struct {
	Type           string  `json:"type"` // BOGO_ALMOST_MET, MEMBER_BOGO_AVAILABLE, MIN_PURCHASE_ALMOST_MET
	KodeProduk     string  `json:"kode_produk,omitempty"`
	NamaProduk     string  `json:"nama_produk,omitempty"`
	Title          string  `json:"title"`
	Message        string  `json:"message"`
	ActionLabel    string  `json:"action_label"`
	AddQty         float64 `json:"add_qty,omitempty"`
	RequiresMember bool    `json:"requires_member"`
	PromotionID    *int64  `json:"promotion_id,omitempty"`
	DiscountRuleID *int64  `json:"discount_rule_id,omitempty"`
}

// RepriceCartResult is the deterministic output returned by POST /api/v1/pos/cart/reprice.
type RepriceCartResult struct {
	Items             []PricedCartItem     `json:"items"`
	Customer          *Customer            `json:"customer,omitempty"`
	AppliedPromoCode  string               `json:"applied_promo_code,omitempty"`
	AppliedPromoID    *int64               `json:"applied_promo_id,omitempty"`
	AppliedEventID    *int64               `json:"applied_event_id,omitempty"`
	Subtotal          float64              `json:"subtotal"`
	ItemDiscountTotal float64              `json:"item_discount_total"`
	CartDiscountTotal float64              `json:"cart_discount_total"`
	TotalDiscount     float64              `json:"total_discount"`
	TaxAmount         float64              `json:"tax_amount"`
	ServiceCharge     float64              `json:"service_charge"`
	RoundingAmount    float64              `json:"rounding_amount"`
	RoundingMode      string               `json:"rounding_mode,omitempty"`
	RoundingValue     float64              `json:"rounding_value,omitempty"`
	GrandTotal        float64              `json:"grand_total"`
	TotalSaved        float64              `json:"total_saved"`
	UpsellPrompts     []UpsellPrompt       `json:"upsell_prompts"`
	Alerts            []CartAlert          `json:"alerts"`
	AppliedDiscounts  []AppliedDiscountLog `json:"applied_discounts,omitempty"`
}
