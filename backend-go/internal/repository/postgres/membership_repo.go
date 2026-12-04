package postgres

import (
	"context"
	"fmt"
	"strings"

	"syspro-pos/backend/internal/domain"
)

// ListMemberships returns all membership tiers and loyalty rules from public.t_membership
// along with active member counts from public.t_customer_membership, isolated by tenant_id.
func (r *BackofficeRepository) ListMemberships(ctx context.Context, onlyActive bool) ([]domain.MembershipRow, error) {
	tenantFilter := domain.EffectiveTenantFilter(ctx)
	rows, err := r.pool.Query(ctx, `
		WITH member_counts AS (
			SELECT cm.membership_id, COUNT(*)::bigint AS cnt
			FROM public.t_customer_membership cm
			INNER JOIN public.t_customer c ON c.customer_id = cm.customer_id
			WHERE COALESCE(cm.is_active, true) = true
			  AND UPPER(BTRIM(COALESCE(c.is_member, 'N'))) = 'Y'
			  AND ($1::bigint IS NULL OR c.tenant_id IS NULL OR c.tenant_id = $1)
			GROUP BY cm.membership_id
		)
		SELECT
			m.membership_id,
			m.tenant_id,
			COALESCE(NULLIF(BTRIM(m.tier_code), ''), UPPER(BTRIM(m.membership_name))),
			m.membership_name,
			m.description,
			COALESCE(m.min_points, 0),
			COALESCE(m.min_spending, 0)::float8,
			COALESCE(m.discount_percentage, 0)::float8,
			COALESCE(m.cashback_percentage, 0)::float8,
			COALESCE(m.spend_per_point, 0)::float8,
			COALESCE(m.point_earned, 0),
			COALESCE(m.point_value_rupiah, 0)::float8,
			COALESCE(m.validity_days, 0),
			COALESCE(m.auto_upgrade, true),
			COALESCE(m.tier_order, m.membership_id),
			COALESCE(NULLIF(BTRIM(m.badge_color), ''), 'slate'),
			COALESCE(m.is_active, true),
			COALESCE(mc.cnt, 0)
		FROM public.t_membership m
		LEFT JOIN member_counts mc ON mc.membership_id = m.membership_id
		WHERE ($1::bigint IS NULL OR m.tenant_id IS NULL OR m.tenant_id = $1)
		  AND (NOT $2::boolean OR COALESCE(m.is_active, true) = true)
		ORDER BY COALESCE(m.tier_order, m.membership_id) ASC, m.membership_id ASC
	`, tenantFilter, onlyActive)
	if err != nil {
		return nil, fmt.Errorf("list memberships: %w", err)
	}
	defer rows.Close()

	out := make([]domain.MembershipRow, 0)
	for rows.Next() {
		var row domain.MembershipRow
		if err := rows.Scan(
			&row.MembershipID, &row.TenantID, &row.TierCode, &row.MembershipName, &row.Description,
			&row.MinPoints, &row.MinSpending, &row.DiscountPercentage, &row.CashbackPercentage,
			&row.SpendPerPoint, &row.PointEarned, &row.PointValueRupiah,
			&row.ValidityDays, &row.AutoUpgrade, &row.TierOrder, &row.BadgeColor,
			&row.IsActive, &row.MemberCount,
		); err != nil {
			return nil, fmt.Errorf("scan membership row: %w", err)
		}
		out = append(out, row)
	}
	return out, rows.Err()
}

// UpsertMembership creates or updates a membership tier & loyalty rule in public.t_membership.
func (r *BackofficeRepository) UpsertMembership(ctx context.Context, in domain.MembershipUpsertInput, actor string) (*domain.MembershipRow, error) {
	name := clampUTF8(strings.TrimSpace(in.MembershipName), 50)
	if name == "" {
		return nil, fmt.Errorf("%w: nama level membership wajib diisi", domain.ErrInvalidInput)
	}
	if in.DiscountPercentage < 0 || in.DiscountPercentage > 100 {
		return nil, fmt.Errorf("%w: discount_percentage harus antara 0 sampai 100", domain.ErrInvalidInput)
	}
	if in.CashbackPercentage < 0 || in.CashbackPercentage > 100 {
		return nil, fmt.Errorf("%w: cashback_percentage harus antara 0 sampai 100", domain.ErrInvalidInput)
	}
	if in.MinPoints < 0 || in.MinSpending < 0 || in.SpendPerPoint < 0 || in.PointEarned < 0 || in.PointValueRupiah < 0 || in.ValidityDays < 0 {
		return nil, fmt.Errorf("%w: nilai aturan poin, belanja, dan masa aktif tidak boleh negatif", domain.ErrInvalidInput)
	}

	tierCode := strings.ToUpper(strings.TrimSpace(in.TierCode))
	if tierCode == "" {
		tierCode = strings.ToUpper(strings.ReplaceAll(name, " ", "_"))
	}
	tierCode = clampUTF8(tierCode, 30)
	desc := strings.TrimSpace(in.Description)
	badgeColor := domain.NormalizeMembershipBadgeColor(in.BadgeColor)
	isActive := true
	if in.IsActive != nil {
		isActive = *in.IsActive
	}
	actorClean := truncateString(actor, 50)

	tenantID := int64(1)
	if tc, ok := domain.TenantContextFrom(ctx); ok && tc.TenantID > 0 {
		tenantID = tc.TenantID
	}

	var savedID int64
	if in.MembershipID != nil && *in.MembershipID >= 0 {
		// Check if membership_id already exists (note: Basic has membership_id = 0!)
		var exists bool
		_ = r.pool.QueryRow(ctx, `SELECT EXISTS(SELECT 1 FROM public.t_membership WHERE membership_id = $1)`, *in.MembershipID).Scan(&exists)
		if exists {
			savedID = *in.MembershipID
			tag, err := r.pool.Exec(ctx, `
				UPDATE public.t_membership
				SET tier_code = $2,
				    membership_name = $3,
				    description = NULLIF($4, ''),
				    min_points = $5,
				    min_spending = $6,
				    discount_percentage = $7,
				    cashback_percentage = $8,
				    spend_per_point = $9,
				    point_earned = $10,
				    point_value_rupiah = $11,
				    validity_days = $12,
				    auto_upgrade = $13,
				    tier_order = $14,
				    badge_color = $15,
				    is_active = $16,
				    tenant_id = COALESCE(tenant_id, $17),
				    updated_by = $18,
				    updated_at = NOW()
				WHERE membership_id = $1
				  AND ($19::bigint IS NULL OR tenant_id IS NULL OR tenant_id = $19)
			`, savedID, tierCode, name, desc, in.MinPoints, in.MinSpending,
				in.DiscountPercentage, in.CashbackPercentage, in.SpendPerPoint, in.PointEarned, in.PointValueRupiah,
				in.ValidityDays, in.AutoUpgrade, in.TierOrder, badgeColor, isActive, tenantID, actorClean,
				domain.EffectiveTenantFilter(ctx))
			if err != nil {
				return nil, fmt.Errorf("update t_membership: %w", err)
			}
			if tag.RowsAffected() == 0 {
				return nil, domain.ErrNotFound
			}
		} else {
			savedID = *in.MembershipID
			if _, err := r.pool.Exec(ctx, `
				INSERT INTO public.t_membership (
					membership_id, tenant_id, tier_code, membership_name, description,
					min_points, min_spending, discount_percentage, cashback_percentage,
					spend_per_point, point_earned, point_value_rupiah,
					validity_days, auto_upgrade, tier_order, badge_color, is_active,
					created_at, created_by
				)
				VALUES ($1, $2, $3, $4, NULLIF($5, ''), $6, $7, $8, $9, $10, $11, $12, $13, $14, $15, $16, $17, NOW(), $18)
			`, savedID, tenantID, tierCode, name, desc,
				in.MinPoints, in.MinSpending, in.DiscountPercentage, in.CashbackPercentage,
				in.SpendPerPoint, in.PointEarned, in.PointValueRupiah,
				in.ValidityDays, in.AutoUpgrade, in.TierOrder, badgeColor, isActive, actorClean); err != nil {
				return nil, fmt.Errorf("insert t_membership: %w", err)
			}
		}
	} else {
		var nextID int64
		if err := r.pool.QueryRow(ctx, `SELECT COALESCE(MAX(membership_id), 0) + 1 FROM public.t_membership`).Scan(&nextID); err != nil {
			return nil, fmt.Errorf("next membership_id: %w", err)
		}
		savedID = nextID
		tierOrder := in.TierOrder
		if tierOrder <= 0 {
			tierOrder = int(nextID) + 1
		}
		if _, err := r.pool.Exec(ctx, `
			INSERT INTO public.t_membership (
				membership_id, tenant_id, tier_code, membership_name, description,
				min_points, min_spending, discount_percentage, cashback_percentage,
				spend_per_point, point_earned, point_value_rupiah,
				validity_days, auto_upgrade, tier_order, badge_color, is_active,
				created_at, created_by
			)
			VALUES ($1, $2, $3, $4, NULLIF($5, ''), $6, $7, $8, $9, $10, $11, $12, $13, $14, $15, $16, $17, NOW(), $18)
		`, savedID, tenantID, tierCode, name, desc,
			in.MinPoints, in.MinSpending, in.DiscountPercentage, in.CashbackPercentage,
			in.SpendPerPoint, in.PointEarned, in.PointValueRupiah,
			in.ValidityDays, in.AutoUpgrade, tierOrder, badgeColor, isActive, actorClean); err != nil {
			return nil, fmt.Errorf("insert t_membership: %w", err)
		}
	}

	items, err := r.ListMemberships(ctx, false)
	if err == nil {
		for i := range items {
			if items[i].MembershipID == savedID {
				return &items[i], nil
			}
		}
	}
	return &domain.MembershipRow{
		MembershipID:   savedID,
		TierCode:       tierCode,
		MembershipName: name,
		IsActive:       isActive,
	}, nil
}

// SetMembershipStatus activates or deactivates a membership tier in public.t_membership.
func (r *BackofficeRepository) SetMembershipStatus(ctx context.Context, membershipID int64, isActive bool, actor string) error {
	tag, err := r.pool.Exec(ctx, `
		UPDATE public.t_membership
		SET is_active = $2, updated_by = $3, updated_at = NOW()
		WHERE membership_id = $1
		  AND ($4::bigint IS NULL OR tenant_id IS NULL OR tenant_id = $4)
	`, membershipID, isActive, truncateString(actor, 50), domain.EffectiveTenantFilter(ctx))
	if err != nil {
		return fmt.Errorf("set membership status: %w", err)
	}
	if tag.RowsAffected() == 0 {
		return domain.ErrNotFound
	}
	return nil
}
