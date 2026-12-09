package domain

import "time"

// PromoVoucherItem represents a unique / single-use voucher generated in batches
// for Wisata Quran VIP delegations, event giveaways, or targeted marketing campaigns.
type PromoVoucherItem struct {
	VoucherID         int64      `json:"voucher_id"`
	TenantID          int64      `json:"tenant_id"`
	VoucherCode       string     `json:"voucher_code"`
	BatchCode         string     `json:"batch_code"`
	BatchName         string     `json:"batch_name"`
	DiscountID        *int64     `json:"discount_id,omitempty"`
	PromotionID       *int64     `json:"promotion_id,omitempty"`
	EventID           *int64     `json:"event_id,omitempty"`
	EventName         string     `json:"event_name,omitempty"`
	DiscountType      string     `json:"discount_type"` // percentage | fixed
	DiscountValue     float64    `json:"discount_value"`
	MaxDiscountAmount float64    `json:"max_discount_amount"`
	MinPurchaseAmount float64    `json:"min_purchase_amount"`
	MaxUses           int        `json:"max_uses"`
	UsedCount         int        `json:"used_count"`
	ExpiresAt         *time.Time `json:"expires_at,omitempty"`
	RecipientName     string     `json:"recipient_name,omitempty"`
	Status            string     `json:"status"` // ACTIVE | REDEEMED | REVOKED | EXPIRED
	RedeemedAt        *time.Time `json:"redeemed_at,omitempty"`
	RedeemedBy        string     `json:"redeemed_by,omitempty"`
	RedeemedInvoice   string     `json:"redeemed_invoice,omitempty"`
	CreatedBy         string     `json:"created_by,omitempty"`
	CreatedAt         time.Time  `json:"created_at"`
}

type PromoVoucherBatchGenerateInput struct {
	BatchName         string  `json:"batch_name" binding:"required"`
	Prefix            string  `json:"prefix"` // e.g. WQ-VIP, PROMO, GIFT
	Quantity          int     `json:"quantity" binding:"required,min=1,max=500"`
	DiscountID        *int64  `json:"discount_id"`
	PromotionID       *int64  `json:"promotion_id"`
	EventID           *int64  `json:"event_id"`
	DiscountType      string  `json:"discount_type"` // percentage | fixed
	DiscountValue     float64 `json:"discount_value"`
	MaxDiscountAmount float64 `json:"max_discount_amount"`
	MinPurchaseAmount float64 `json:"min_purchase_amount"`
	MaxUses           int     `json:"max_uses"`
	ExpiresAt         string  `json:"expires_at"` // YYYY-MM-DD optional
	RecipientName     string  `json:"recipient_name"`
}

type EventPaymentUpdateInput struct {
	PaymentStatus string  `json:"payment_status" binding:"required"` // UNPAID | DP_PAID | PAID
	DPAmount      float64 `json:"dp_amount"`
	PaidAmount    float64 `json:"paid_amount"`
	PaymentNotes  string  `json:"payment_notes"`
}

type PromoSimulateMarginLine struct {
	KodeProduk     string  `json:"kode_produk"`
	NamaProduk     string  `json:"nama_produk"`
	Qty            float64 `json:"qty"`
	GrossUnitPrice float64 `json:"gross_unit_price"`
	NetUnitPrice   float64 `json:"net_unit_price"`
	UnitHPP        float64 `json:"unit_hpp"`
	LineNetTotal   float64 `json:"line_net_total"`
	LineHPPTotal   float64 `json:"line_hpp_total"`
	MarginAmount   float64 `json:"margin_amount"`
	MarginPct      float64 `json:"margin_pct"`
	BelowHPP       bool    `json:"below_hpp"`
}

type PromoSimulateResult struct {
	Reprice          *RepriceCartResult        `json:"reprice"`
	MarginLines      []PromoSimulateMarginLine `json:"margin_lines"`
	TotalHPP         float64                   `json:"total_hpp"`
	TotalNetRevenue  float64                   `json:"total_net_revenue"`
	TotalMargin      float64                   `json:"total_margin"`
	OverallMarginPct float64                   `json:"overall_margin_pct"`
	HasBelowHPPLine  bool                      `json:"has_below_hpp_line"`
}

type EventROIRow struct {
	EventID               int64   `json:"event_id"`
	KodeEvent             string  `json:"kode_event"`
	NamaEvent             string  `json:"nama_event"`
	EventCategory         string  `json:"event_category"`
	BookingTier           string  `json:"booking_tier"`
	VisitorCategoryName   string  `json:"visitor_category_name"`
	EventStartDate        string  `json:"event_start_date"`
	VisitorCount          int     `json:"visitor_count"`
	EstimatedPackageTotal float64 `json:"estimated_package_total"`
	ActualTransactions    int     `json:"actual_transactions"`
	ActualRevenue         float64 `json:"actual_revenue"`
	ActualDiscount        float64 `json:"actual_discount"`
	SpendPerPax           float64 `json:"spend_per_pax"`
	CommissionPct         float64 `json:"commission_pct"`
	EstimatedCommission   float64 `json:"estimated_commission"`
	PaymentStatus         string  `json:"payment_status"`
	DPAmount              float64 `json:"dp_amount"`
	PaidAmount            float64 `json:"paid_amount"`
	PaymentNotes          string  `json:"payment_notes"`
}

type TierROISummary struct {
	BookingTier    string  `json:"booking_tier"`
	EventCount     int     `json:"event_count"`
	TotalPax       int     `json:"total_pax"`
	EstimatedTotal float64 `json:"estimated_total"`
	ActualTxCount  int     `json:"actual_tx_count"`
	ActualRevenue  float64 `json:"actual_revenue"`
	AvgPerEvent    float64 `json:"avg_per_event"`
}

type CategoryROISummary struct {
	CategoryID    int64   `json:"category_id"`
	CategoryCode  string  `json:"category_code"`
	CategoryName  string  `json:"category_name"`
	CategoryGroup string  `json:"category_group"`
	VisitCount    int     `json:"visit_count"`
	RegularCount  int     `json:"regular_count"`
	VIPCount      int     `json:"vip_count"`
	TotalPax      int     `json:"total_pax"`
	ActualRevenue float64 `json:"actual_revenue"`
}

type DiscountBudgetRow struct {
	DiscountID          int64    `json:"discount_id"`
	DiscountName        string   `json:"discount_name"`
	DiscountType        string   `json:"discount_type"`
	DiscountValue       float64  `json:"discount_value"`
	IsActive            bool     `json:"is_active"`
	MaxTotalRedemptions *int     `json:"max_total_redemptions,omitempty"`
	UsedRedemptions     int      `json:"used_redemptions"`
	MaxBudgetAmount     *float64 `json:"max_budget_amount,omitempty"`
	UsedBudgetAmount    float64  `json:"used_budget_amount"`
	MinMarginPct        *float64 `json:"min_margin_pct,omitempty"`
	UtilizationPct      float64  `json:"utilization_pct"`
}

type UpcomingVisitReminder struct {
	EventID             int64   `json:"event_id"`
	KodeEvent           string  `json:"kode_event"`
	NamaEvent           string  `json:"nama_event"`
	BookingTier         string  `json:"booking_tier"`
	EventStartDate      string  `json:"event_start_date"`
	DaysUntil           int     `json:"days_until"`
	SlotCode            string  `json:"slot_code"`
	StartTime           string  `json:"start_time"`
	EndTime             string  `json:"end_time"`
	VisitorOrgName      string  `json:"visitor_org_name"`
	VisitorCategoryName string  `json:"visitor_category_name"`
	VisitorContactName  string  `json:"visitor_contact_name"`
	VisitorPhone        string  `json:"visitor_phone"`
	VisitorCount        int     `json:"visitor_count"`
	VehicleType         string  `json:"vehicle_type"`
	VehicleCount        int     `json:"vehicle_count"`
	EstimatedTotal      float64 `json:"estimated_package_total"`
	PaymentStatus       string  `json:"payment_status"`
	PaidAmount          float64 `json:"paid_amount"`
	WANotified          bool    `json:"wa_notified"`
}

type PromoEventAnalyticsResult struct {
	DateFrom             string                  `json:"date_from"`
	DateTo               string                  `json:"date_to"`
	TotalEventRevenue    float64                 `json:"total_event_revenue"`
	TotalDiscountSubsidy float64                 `json:"total_discount_subsidy"`
	TotalTransactions    int                     `json:"total_transactions"`
	PromoROIRatio        float64                 `json:"promo_roi_ratio"`
	TotalEstimatedPkg    float64                 `json:"total_estimated_package"`
	TotalPaidPkg         float64                 `json:"total_paid_package"`
	ActiveVoucherCount   int                     `json:"active_voucher_count"`
	RedeemedVoucherCount int                     `json:"redeemed_voucher_count"`
	TierSummaries        []TierROISummary        `json:"tier_summaries"`
	CategorySummaries    []CategoryROISummary    `json:"category_summaries"`
	TopEvents            []EventROIRow           `json:"top_events"`
	DiscountBudgets      []DiscountBudgetRow     `json:"discount_budgets"`
	UpcomingReminders    []UpcomingVisitReminder `json:"upcoming_reminders"`
}
