package domain

import "strings"

// MembershipRow maps to public.t_membership with live member_count summary.
type MembershipRow struct {
	MembershipID       int64   `json:"membership_id"`
	TenantID           *int64  `json:"tenant_id,omitempty"`
	TierCode           string  `json:"tier_code"`
	MembershipName     string  `json:"membership_name"`
	Description        *string `json:"description,omitempty"`
	MinPoints          int     `json:"min_points"`
	MinSpending        float64 `json:"min_spending"`
	DiscountPercentage float64 `json:"discount_percentage"`
	CashbackPercentage float64 `json:"cashback_percentage"`
	SpendPerPoint      float64 `json:"spend_per_point"`
	PointEarned        int     `json:"point_earned"`
	PointValueRupiah   float64 `json:"point_value_rupiah"`
	ValidityDays       int     `json:"validity_days"`
	AutoUpgrade        bool    `json:"auto_upgrade"`
	TierOrder          int     `json:"tier_order"`
	BadgeColor         string  `json:"badge_color"`
	IsActive           bool    `json:"is_active"`
	MemberCount        int64   `json:"member_count"`
}

// MembershipUpsertInput creates or updates a membership tier & loyalty rule in public.t_membership.
type MembershipUpsertInput struct {
	MembershipID       *int64  `json:"membership_id"`
	TierCode           string  `json:"tier_code"`
	MembershipName     string  `json:"membership_name" binding:"required"`
	Description        string  `json:"description"`
	MinPoints          int     `json:"min_points"`
	MinSpending        float64 `json:"min_spending"`
	DiscountPercentage float64 `json:"discount_percentage"`
	CashbackPercentage float64 `json:"cashback_percentage"`
	SpendPerPoint      float64 `json:"spend_per_point"`
	PointEarned        int     `json:"point_earned"`
	PointValueRupiah   float64 `json:"point_value_rupiah"`
	ValidityDays       int     `json:"validity_days"`
	AutoUpgrade        bool    `json:"auto_upgrade"`
	TierOrder          int     `json:"tier_order"`
	BadgeColor         string  `json:"badge_color"`
	IsActive           *bool   `json:"is_active"`
}

type MembershipStatusInput struct {
	IsActive bool `json:"is_active"`
}

func NormalizeMembershipBadgeColor(raw string) string {
	switch strings.ToLower(strings.TrimSpace(raw)) {
	case "slate", "sky", "amber", "violet", "emerald", "rose", "indigo":
		return strings.ToLower(strings.TrimSpace(raw))
	default:
		return "slate"
	}
}
