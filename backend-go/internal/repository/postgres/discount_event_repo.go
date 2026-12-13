package postgres

import (
	"context"
	"encoding/json"
	"fmt"
	"strings"
	"time"

	"github.com/jackc/pgx/v5"

	"syspro-pos/backend/internal/database"
	"syspro-pos/backend/internal/domain"
)

func normalizeDiscountTier2Trigger(raw string) string {
	switch strings.ToLower(strings.TrimSpace(raw)) {
	case "qty_exceeds":
		return "qty_exceeds"
	case "qty_history_quota":
		return "qty_history_quota"
	case "amount_lte":
		return "amount_lte"
	case "amount_gt":
		return "amount_gt"
	default:
		return "none"
	}
}

func normalizeDiscountTier2Mode(raw string) string {
	if strings.EqualFold(strings.TrimSpace(raw), "override") {
		return "override"
	}
	return "slab"
}

func (r *BackofficeRepository) ListDiscountRules(ctx context.Context) ([]domain.DiscountRule, error) {
	rows, err := r.pool.Query(ctx, `
		SELECT
			dr.discount_id::bigint,
			COALESCE(dr.discount_name, ''),
			COALESCE(dr.discount_type, 'percentage'),
			(
				SELECT pb.promotion_id::bigint
				FROM public.t_promotion_benefits pb
				WHERE pb.discount_id = dr.discount_id
				ORDER BY pb.benefit_id ASC
				LIMIT 1
			) AS promotion_id,
			COALESCE(dr.discount_value, 0)::float8,
			COALESCE(dr.secondary_discount_value, 0)::float8,
			COALESCE(dr.max_discount_amount, 0)::float8,
			COALESCE(dr.min_purchase_amount, 0)::float8,
			COALESCE(dr.min_quantity, 1),
			dr.max_quantity,
			COALESCE(dr.applies_to, 'all'),
			dr.target_id,
			COALESCE(dr.target_classifications, '[]'::jsonb)::text,
			COALESCE(dr.target_categories, '[]'::jsonb)::text,
			COALESCE(dr.target_product_codes, '[]'::jsonb)::text,
			`+sqlBoolExpr("dr.is_employee_only")+`,
			`+sqlBoolExpr("dr.is_first_purchase")+`,
			dr.discount_code,
			dr.usage_limit,
			COALESCE(dr.used_count, 0),
			dr.max_total_redemptions,
			COALESCE(dr.used_redemptions, 0),
			dr.max_per_customer,
			dr.max_budget_amount::float8,
			COALESCE(dr.used_budget_amount, 0)::float8,
			dr.min_margin_pct::float8,
			COALESCE(dr.outlet_codes, '[]'::jsonb)::text,
			COALESCE(dr.customer_group, 'all'),
			COALESCE(dr.discount_day, 'all'),
			COALESCE(dr.is_stackable, true),
			COALESCE(dr.priority, 1),
			`+sqlBoolExpr("dr.is_active")+`,
			dr.discount_start_date,
			dr.discount_end_date,
			dr.discount_start_time::text,
			dr.discount_end_time::text,
			COALESCE(dr.excluded_targets, '[]'::jsonb)::text,
			COALESCE(dr.tier2_trigger_type, 'none'),
			COALESCE(dr.tier2_trigger_value, 0)::float8,
			COALESCE(dr.tier2_apply_mode, 'slab'),
			COALESCE(dr.is_public_published, false),
			COALESCE(dr.show_on_cfd, false),
			dr.public_badge,
			dr.public_summary,
			dr.public_banner_url,
			COALESCE(dr.allowed_payment_rules, '[]'::jsonb)::text,
			COALESCE(dr.excluded_payment_methods, '[]'::jsonb)::text,
			COALESCE(dr.payment_match_mode, 'FULL')
		FROM public.t_discount_rules dr
		ORDER BY COALESCE(dr.priority, 1) ASC, dr.discount_id DESC
		LIMIT 150
	`)
	if err != nil {
		return nil, fmt.Errorf("query t_discount_rules: %w", err)
	}
	defer rows.Close()

	rules := make([]domain.DiscountRule, 0)
	for rows.Next() {
		var dr domain.DiscountRule
		var allowedPayJSON string
		var excludedPayJSON string
		var excludedText, outletCodesText, targetClassText, targetCatText, targetProdText string
		if err := rows.Scan(
			&dr.DiscountID, &dr.DiscountName, &dr.DiscountType, &dr.PromotionID,
			&dr.DiscountValue, &dr.SecondaryDiscountValue, &dr.MaxDiscountAmount, &dr.MinPurchaseAmount,
			&dr.MinQuantity, &dr.MaxQuantity, &dr.AppliesTo, &dr.TargetID,
			&targetClassText, &targetCatText, &targetProdText,
			&dr.IsEmployeeOnly, &dr.IsFirstPurchase, &dr.DiscountCode,
			&dr.UsageLimit, &dr.UsedCount,
			&dr.MaxTotalRedemptions, &dr.UsedRedemptions, &dr.MaxPerCustomer,
			&dr.MaxBudgetAmount, &dr.UsedBudgetAmount, &dr.MinMarginPct, &outletCodesText,
			&dr.CustomerGroup,
			&dr.DiscountDay, &dr.IsStackable, &dr.Priority, &dr.IsActive,
			&dr.StartDate, &dr.EndDate, &dr.StartTime, &dr.EndTime, &excludedText,
			&dr.Tier2TriggerType, &dr.Tier2TriggerValue, &dr.Tier2ApplyMode,
			&dr.IsPublicPublished, &dr.ShowOnCFD, &dr.PublicBadge, &dr.PublicSummary, &dr.PublicBannerURL,
			&allowedPayJSON,
			&excludedPayJSON,
			&dr.PaymentMatchMode,
		); err != nil {
			return nil, fmt.Errorf("scan t_discount_rules: %w", err)
		}
		if strings.TrimSpace(excludedText) != "" {
			_ = json.Unmarshal([]byte(excludedText), &dr.ExcludedTargets)
		}
		if strings.TrimSpace(outletCodesText) != "" {
			_ = json.Unmarshal([]byte(outletCodesText), &dr.OutletCodes)
		}
		if strings.TrimSpace(targetClassText) != "" {
			_ = json.Unmarshal([]byte(targetClassText), &dr.TargetClassifications)
		}
		if strings.TrimSpace(targetCatText) != "" {
			_ = json.Unmarshal([]byte(targetCatText), &dr.TargetCategories)
		}
		if strings.TrimSpace(targetProdText) != "" {
			_ = json.Unmarshal([]byte(targetProdText), &dr.TargetProductCodes)
		}
		if strings.TrimSpace(allowedPayJSON) != "" {
			_ = json.Unmarshal([]byte(allowedPayJSON), &dr.AllowedPaymentRules)
		}
		if strings.TrimSpace(excludedPayJSON) != "" {
			_ = json.Unmarshal([]byte(excludedPayJSON), &dr.ExcludedPaymentMethods)
		}
		rules = append(rules, dr)
	}
	return rules, rows.Err()
}

func (r *BackofficeRepository) CreateDiscountRule(ctx context.Context, in domain.DiscountRuleUpsertInput, actor string) (*domain.DiscountRule, error) {
	appliesTo := strings.ToLower(strings.TrimSpace(in.AppliesTo))
	if appliesTo == "" {
		appliesTo = "all"
	}
	custGroup := strings.TrimSpace(in.CustomerGroup)
	if custGroup == "" {
		custGroup = "all"
	}
	discDay := strings.TrimSpace(in.DiscountDay)
	if discDay == "" {
		discDay = "all"
	}
	minQty := in.MinQuantity
	if minQty < 1 {
		minQty = 1
	}
	isStackable := true
	if in.IsStackable != nil {
		isStackable = *in.IsStackable
	}
	priority := in.Priority
	if priority <= 0 {
		if appliesTo == "invoice" {
			priority = 2
		} else {
			priority = 1
		}
	}
	in.IsEmployeeOnly, priority, isStackable = enforceEmployeeItemRuleDefaults(appliesTo, custGroup, in.IsEmployeeOnly, priority, isStackable)

	excluded := in.ExcludedTargets
	if excluded == nil {
		excluded = []string{}
	}
	excludedJSON, _ := json.Marshal(excluded)

	outletCodes := in.OutletCodes
	if outletCodes == nil {
		outletCodes = []string{}
	}
	outletCodesJSON, _ := json.Marshal(outletCodes)

	cleanList := func(raw []string, upper bool) []string {
		seen := make(map[string]struct{})
		out := make([]string, 0, len(raw))
		for _, v := range raw {
			t := strings.TrimSpace(v)
			if t == "" {
				continue
			}
			if upper {
				t = domain.NormalizeStockClassification(t)
			}
			k := strings.ToUpper(t)
			if _, ok := seen[k]; !ok {
				seen[k] = struct{}{}
				out = append(out, t)
			}
		}
		return out
	}
	targetClasses := cleanList(in.TargetClassifications, true)
	targetCats := cleanList(in.TargetCategories, false)
	targetProds := cleanList(in.TargetProductCodes, false)

	// Legacy target_id fallback & human-readable summary sync
	targetIDSummary := strings.TrimSpace(in.TargetID)
	switch appliesTo {
	case "classification":
		if len(targetClasses) == 0 && targetIDSummary != "" {
			targetClasses = cleanList(strings.Split(targetIDSummary, ","), true)
		}
		targetIDSummary = strings.Join(targetClasses, ",")
	case "category":
		if len(targetCats) == 0 && targetIDSummary != "" {
			targetCats = cleanList(strings.Split(targetIDSummary, ","), false)
		}
		targetIDSummary = strings.Join(targetCats, ",")
	case "product":
		if len(targetProds) == 0 && targetIDSummary != "" {
			targetProds = cleanList(strings.Split(targetIDSummary, ","), false)
		}
		targetIDSummary = strings.Join(targetProds, ",")
	case "classification_category":
		parts := make([]string, 0, 2)
		if len(targetClasses) > 0 {
			parts = append(parts, strings.Join(targetClasses, ","))
		}
		if len(targetCats) > 0 {
			parts = append(parts, strings.Join(targetCats, ","))
		}
		targetIDSummary = strings.Join(parts, " | ")
	}
	targetClassesJSON, _ := json.Marshal(targetClasses)
	targetCatsJSON, _ := json.Marshal(targetCats)
	targetProdsJSON, _ := json.Marshal(targetProds)

	tier2TriggerType := normalizeDiscountTier2Trigger(in.Tier2TriggerType)
	tier2ApplyMode := normalizeDiscountTier2Mode(in.Tier2ApplyMode)
	tier2TriggerValue := in.Tier2TriggerValue
	hasMaxQtyCap := in.MaxQuantity != nil && *in.MaxQuantity > 0
	isQtyCapTrigger := tier2TriggerType == "qty_exceeds" || tier2TriggerType == "qty_history_quota"
	if strings.EqualFold(strings.TrimSpace(in.DiscountType), "buy_x_get_y") {
		tier2TriggerType = "none"
		tier2TriggerValue = 0
		tier2ApplyMode = "slab"
	} else if in.SecondaryDiscountValue <= 0 {
		if hasMaxQtyCap || (isQtyCapTrigger && tier2TriggerValue > 0) {
			if tier2TriggerType == "none" {
				if in.IsEmployeeOnly || strings.EqualFold(custGroup, "employee") || strings.EqualFold(custGroup, "karyawan") {
					tier2TriggerType = "qty_history_quota"
				} else {
					tier2TriggerType = "qty_exceeds"
				}
			}
			if (tier2TriggerType == "qty_exceeds" || tier2TriggerType == "qty_history_quota") &&
				tier2TriggerValue <= 0 && hasMaxQtyCap {
				tier2TriggerValue = float64(*in.MaxQuantity)
			}
		} else {
			tier2TriggerType = "none"
			tier2TriggerValue = 0
			tier2ApplyMode = "slab"
		}
	} else {
		if tier2TriggerType == "none" && (in.IsEmployeeOnly || strings.EqualFold(custGroup, "employee") || strings.EqualFold(custGroup, "karyawan")) {
			tier2TriggerType = "qty_history_quota"
		}
		if (tier2TriggerType == "qty_exceeds" || tier2TriggerType == "qty_history_quota") &&
			tier2TriggerValue <= 0 && hasMaxQtyCap {
			tier2TriggerValue = float64(*in.MaxQuantity)
		}
	}

	var id int64
	if in.DiscountID > 0 {
		tag, err := r.pool.Exec(ctx, `
			UPDATE public.t_discount_rules
			SET discount_name            = $2,
			    discount_type            = $3,
			    discount_value           = $4,
			    secondary_discount_value = $5,
			    max_discount_amount      = NULLIF($6::numeric, 0),
			    min_purchase_amount      = NULLIF($7::numeric, 0),
			    min_quantity             = $8,
			    max_quantity             = $9,
			    applies_to               = $10,
			    target_id                = NULLIF($11, ''),
			    target_classifications   = $40::jsonb,
			    target_categories        = $41::jsonb,
			    target_product_codes     = $42::jsonb,
			    is_employee_only         = $12,
			    is_first_purchase        = $13,
			    discount_code            = NULLIF($14, ''),
			    usage_limit              = $15,
			    max_total_redemptions    = $35,
			    max_per_customer         = $36,
			    max_budget_amount        = $37,
			    min_margin_pct           = $38,
			    outlet_codes             = $39::jsonb,
			    customer_group           = $16,
			    discount_day             = $17,
			    is_stackable             = $18,
			    priority                 = $19,
			    discount_start_date      = NULLIF($20, '')::date,
			    discount_end_date        = NULLIF($21, '')::date,
			    discount_start_time      = NULLIF($22, '')::time,
			    discount_end_time        = NULLIF($23, '')::time,
			    excluded_targets         = $24::jsonb,
			    tier2_trigger_type       = $25,
			    tier2_trigger_value      = $26,
			    tier2_apply_mode         = $27,
			    is_active                = $28,
			    is_public_published      = $29,
			    show_on_cfd              = $30,
			    public_badge             = NULLIF($31, ''),
			    public_summary           = NULLIF($32, ''),
			    public_banner_url        = NULLIF($33, ''),
			    updated_by               = $34,
			    updated_at               = NOW()
			WHERE discount_id = $1
		`,
			in.DiscountID,
			strings.TrimSpace(in.DiscountName),
			strings.TrimSpace(in.DiscountType),
			in.DiscountValue,
			in.SecondaryDiscountValue,
			in.MaxDiscountAmount,
			in.MinPurchaseAmount,
			minQty,
			in.MaxQuantity,
			appliesTo,
			truncateString(targetIDSummary, 250),
			in.IsEmployeeOnly,
			in.IsFirstPurchase,
			strings.TrimSpace(in.DiscountCode),
			in.UsageLimit,
			custGroup,
			discDay,
			isStackable,
			priority,
			strings.TrimSpace(in.StartDate),
			strings.TrimSpace(in.EndDate),
			strings.TrimSpace(in.StartTime),
			strings.TrimSpace(in.EndTime),
			string(excludedJSON),
			tier2TriggerType,
			tier2TriggerValue,
			tier2ApplyMode,
			in.IsActive,
			in.IsPublicPublished,
			in.ShowOnCFD,
			truncateString(strings.TrimSpace(in.PublicBadge), 60),
			strings.TrimSpace(in.PublicSummary),
			strings.TrimSpace(in.PublicBannerURL),
			truncateString(actor, 50),
			in.MaxTotalRedemptions,
			in.MaxPerCustomer,
			in.MaxBudgetAmount,
			in.MinMarginPct,
			string(outletCodesJSON),
			string(targetClassesJSON),
			string(targetCatsJSON),
			string(targetProdsJSON),
		)
		if err != nil {
			return nil, fmt.Errorf("update t_discount_rules: %w", err)
		}
		if tag.RowsAffected() == 0 {
			return nil, domain.ErrNotFound
		}
		id = in.DiscountID
	} else {
		err := r.pool.QueryRow(ctx, `
			INSERT INTO public.t_discount_rules (
				discount_name, discount_type, discount_value, secondary_discount_value,
				max_discount_amount, min_purchase_amount, min_quantity, max_quantity,
				applies_to, target_id, is_employee_only, is_first_purchase, discount_code,
				usage_limit, customer_group, discount_day, is_stackable, priority,
				discount_start_date, discount_end_date, discount_start_time, discount_end_time,
				excluded_targets, tier2_trigger_type, tier2_trigger_value, tier2_apply_mode,
				is_active, is_public_published, show_on_cfd, public_badge, public_summary, public_banner_url, created_by,
				max_total_redemptions, max_per_customer, max_budget_amount, min_margin_pct, outlet_codes,
				target_classifications, target_categories, target_product_codes
			)
			VALUES (
				$1, $2, $3, $4,
				NULLIF($5::numeric, 0), NULLIF($6::numeric, 0), $7, $8,
				$9, NULLIF($10, ''), $11, $12, NULLIF($13, ''),
				$14, $15, $16, $17, $18,
				NULLIF($19, '')::date, NULLIF($20, '')::date, NULLIF($21, '')::time, NULLIF($22, '')::time,
				$23::jsonb, $24, $25, $26,
				$27, $28, $29, NULLIF($30, ''), NULLIF($31, ''), NULLIF($32, ''), $33,
				$34, $35, $36, $37, $38::jsonb,
				$39::jsonb, $40::jsonb, $41::jsonb
			)
			RETURNING discount_id
		`,
			strings.TrimSpace(in.DiscountName),
			strings.TrimSpace(in.DiscountType),
			in.DiscountValue,
			in.SecondaryDiscountValue,
			in.MaxDiscountAmount,
			in.MinPurchaseAmount,
			minQty,
			in.MaxQuantity,
			appliesTo,
			truncateString(targetIDSummary, 250),
			in.IsEmployeeOnly,
			in.IsFirstPurchase,
			strings.TrimSpace(in.DiscountCode),
			in.UsageLimit,
			custGroup,
			discDay,
			isStackable,
			priority,
			strings.TrimSpace(in.StartDate),
			strings.TrimSpace(in.EndDate),
			strings.TrimSpace(in.StartTime),
			strings.TrimSpace(in.EndTime),
			string(excludedJSON),
			tier2TriggerType,
			tier2TriggerValue,
			tier2ApplyMode,
			in.IsActive,
			in.IsPublicPublished,
			in.ShowOnCFD,
			truncateString(strings.TrimSpace(in.PublicBadge), 60),
			strings.TrimSpace(in.PublicSummary),
			strings.TrimSpace(in.PublicBannerURL),
			truncateString(actor, 50),
			in.MaxTotalRedemptions,
			in.MaxPerCustomer,
			in.MaxBudgetAmount,
			in.MinMarginPct,
			string(outletCodesJSON),
			string(targetClassesJSON),
			string(targetCatsJSON),
			string(targetProdsJSON),
		).Scan(&id)
		if err != nil {
			return nil, fmt.Errorf("insert t_discount_rules: %w", err)
		}
	}

	var pubBadge, pubSummary, pubBanner *string
	if v := truncateString(strings.TrimSpace(in.PublicBadge), 60); v != "" {
		pubBadge = &v
	}
	if v := strings.TrimSpace(in.PublicSummary); v != "" {
		pubSummary = &v
	}
	if v := strings.TrimSpace(in.PublicBannerURL); v != "" {
		pubBanner = &v
	}

	var targetIDPtr *string
	if t := truncateString(targetIDSummary, 250); t != "" {
		targetIDPtr = &t
	}

	allowedPay := in.AllowedPaymentRules
	if allowedPay == nil {
		allowedPay = []domain.PaymentRuleCondition{}
	}
	excludedPay := in.ExcludedPaymentMethods
	if excludedPay == nil {
		excludedPay = []string{}
	}
	payMode := strings.ToUpper(strings.TrimSpace(in.PaymentMatchMode))
	if payMode != "PROPORTIONAL" {
		payMode = "FULL"
	}
	allowedPayJSON, _ := json.Marshal(allowedPay)
	excludedPayJSON, _ := json.Marshal(excludedPay)
	if _, err := r.pool.Exec(ctx, `
UPDATE public.t_discount_rules
SET allowed_payment_rules    = $2::jsonb,
    excluded_payment_methods = $3::jsonb,
    payment_match_mode       = $4
WHERE discount_id = $1
`, id, string(allowedPayJSON), string(excludedPayJSON), payMode); err != nil {
		return nil, fmt.Errorf("update payment rules on t_discount_rules: %w", err)
	}
	return &domain.DiscountRule{
		DiscountID:             id,
		DiscountName:           strings.TrimSpace(in.DiscountName),
		DiscountType:           strings.TrimSpace(in.DiscountType),
		DiscountValue:          in.DiscountValue,
		SecondaryDiscountValue: in.SecondaryDiscountValue,
		MaxDiscountAmount:      in.MaxDiscountAmount,
		MinPurchaseAmount:      in.MinPurchaseAmount,
		MinQuantity:            minQty,
		MaxQuantity:            in.MaxQuantity,
		AppliesTo:              appliesTo,
		TargetID:               targetIDPtr,
		TargetClassifications:  targetClasses,
		TargetCategories:       targetCats,
		TargetProductCodes:     targetProds,
		IsEmployeeOnly:         in.IsEmployeeOnly,
		IsFirstPurchase:        in.IsFirstPurchase,
		CustomerGroup:          custGroup,
		DiscountDay:            discDay,
		IsStackable:            isStackable,
		Priority:               priority,
		IsActive:               in.IsActive,
		ExcludedTargets:        excluded,
		Tier2TriggerType:       tier2TriggerType,
		Tier2TriggerValue:      tier2TriggerValue,
		Tier2ApplyMode:         tier2ApplyMode,
		IsPublicPublished:      in.IsPublicPublished,
		ShowOnCFD:              in.ShowOnCFD,
		PublicBadge:            pubBadge,
		PublicSummary:          pubSummary,
		PublicBannerURL:        pubBanner,

		AllowedPaymentRules:    allowedPay,
		ExcludedPaymentMethods: excludedPay,
		PaymentMatchMode:       payMode,
	}, nil
}

func (r *BackofficeRepository) ToggleDiscountRule(ctx context.Context, discountID int64, active bool) error {
	tag, err := r.pool.Exec(ctx, `UPDATE public.t_discount_rules SET is_active = $2, updated_at = NOW() WHERE discount_id = $1`, discountID, active)
	if err != nil {
		return err
	}
	if tag.RowsAffected() == 0 {
		return domain.ErrNotFound
	}
	return nil
}

func syncEventPromotionsTx(ctx context.Context, tx pgx.Tx, eventID int64, eventCode string, promotionIDs []int64, actor string) error {
	if _, err := tx.Exec(ctx, `DELETE FROM public.t_event_promotion WHERE event_id = $1`, eventID); err != nil {
		return fmt.Errorf("clear t_event_promotion: %w", err)
	}
	for _, pid := range promotionIDs {
		if pid <= 0 {
			continue
		}
		if _, err := tx.Exec(ctx, `
			INSERT INTO public.t_event_promotion (event_id, event_code, promotion_id, created_by, created_at)
			VALUES ($1, $2, $3, $4, NOW())
			ON CONFLICT (event_id, promotion_id) DO NOTHING
		`, eventID, eventCode, pid, truncateString(actor, 50)); err != nil {
			return fmt.Errorf("insert t_event_promotion (%d): %w", pid, err)
		}
	}
	return nil
}

func normalizeEventVehicles(items []domain.EventVehicleItem, fallbackType string, fallbackCount int) (string, int, string) {
	cleaned := make([]domain.EventVehicleItem, 0, len(items))
	parts := make([]string, 0, len(items))
	total := 0
	for _, it := range items {
		t := strings.TrimSpace(it.Type)
		if t == "" || it.Count <= 0 {
			continue
		}
		cleaned = append(cleaned, domain.EventVehicleItem{Type: truncateString(t, 60), Count: it.Count})
		parts = append(parts, fmt.Sprintf("%d %s", it.Count, t))
		total += it.Count
	}
	if len(cleaned) > 0 {
		raw, _ := json.Marshal(cleaned)
		return truncateString(strings.Join(parts, " + "), 80), total, string(raw)
	}
	ft := strings.TrimSpace(fallbackType)
	fc := fallbackCount
	if fc < 0 {
		fc = 0
	}
	if ft != "" && fc > 0 {
		raw, _ := json.Marshal([]domain.EventVehicleItem{{Type: truncateString(ft, 60), Count: fc}})
		return truncateString(ft, 80), fc, string(raw)
	}
	return truncateString(ft, 80), fc, "[]"
}

func (r *BackofficeRepository) ListEvents(ctx context.Context, ongoingOnly bool) ([]domain.EventItem, error) {
	whereClause := ""
	orderClause := "ORDER BY " + sqlEventLiveNowExpr + " DESC, " + sqlEventOngoingExpr + " DESC, t_event.event_start_date DESC NULLS LAST, t_event.event_start_time ASC NULLS FIRST, t_event.event_id DESC"
	if ongoingOnly {
		whereClause = "WHERE " + sqlEventOngoingExpr + " AND UPPER(COALESCE(t_event.approval_status, 'APPROVED')) IN ('APPROVED', 'WAITING_PAYMENT', 'PAYMENT_SUBMITTED')"
		orderClause = "ORDER BY " + sqlEventLiveNowExpr + " DESC, t_event.event_start_date ASC NULLS LAST, t_event.event_start_time ASC NULLS FIRST, t_event.event_id DESC"
	}
	rows, err := r.pool.Query(ctx, `
		SELECT
			t_event.event_id,
			COALESCE(BTRIM(t_event.kode_event), ''),
			t_event.booking_code,
			COALESCE(t_event.nama_event, ''),
			COALESCE(NULLIF(BTRIM(t_event.event_category), ''), 'KUNJUNGAN'),
			t_event.booking_tier,
			t_event.source_channel,
			t_event.approval_status,
			t_event.slot_code,
			t_event.location_name,
			t_event.event_desc,
			t_event.event_start_date,
			t_event.event_end_date,
			COALESCE(t_event.is_all_day, true),
			TO_CHAR(t_event.event_start_time, 'HH24:MI'),
			TO_CHAR(t_event.event_end_time, 'HH24:MI'),
			t_event.event_closed_at,
			COALESCE(t_event.is_active, true),
			`+sqlBoolExpr("t_event.is_current_event")+`,
			`+sqlEventOngoingExpr+` AS is_ongoing,
			`+sqlEventLiveNowExpr+` AS is_live_now,
			COALESCE(t_event.event_status, 'Aktif'),
			t_event.cancel_reason,
			t_event.event_sls_id,
			c.nama_customer,
			s.pic_type,
			COALESCE(t_event.event_sls_comm_prctg, 0)::float8,
			COALESCE((
				SELECT ARRAY_AGG(DISTINCT ep.promotion_id ORDER BY ep.promotion_id)
				FROM public.t_event_promotion ep
				WHERE ep.event_id = t_event.event_id
			), ARRAY[]::bigint[]),
			t_event.visitor_category_id,
			t_event.visitor_category_name,
			t_event.visitor_org_name,
			t_event.visitor_origin_city,
			t_event.visitor_contact_name,
			t_event.visitor_phone,
			t_event.visitor_email,
			COALESCE(t_event.visitor_count, 0),
			t_event.vehicle_type,
			COALESCE(t_event.vehicle_count, 0),
			COALESCE(t_event.vehicle_breakdown_json::text, '[]'),
			t_event.package_code,
			t_event.package_name,
			COALESCE(t_event.estimated_package_total, 0)::float8,
			COALESCE(t_event.payment_status, 'UNPAID'),
			COALESCE(t_event.dp_amount, 0)::float8,
			COALESCE(t_event.paid_amount, 0)::float8,
			t_event.payment_notes,
			t_event.approved_by,
			t_event.approval_notes,
			t_event.checked_in_at,
			COALESCE(t_event.is_public_published, false),
			COALESCE(t_event.show_on_cfd, false),
			t_event.public_badge,
			t_event.public_summary,
			t_event.public_banner_url
		FROM public.t_event
		LEFT JOIN public.t_sales s ON s.sales_id = t_event.event_sls_id
		LEFT JOIN public.t_customer c ON c.customer_id = s.customer_id
		`+whereClause+`
		`+orderClause+`
		LIMIT 200
	`)
	if err != nil {
		return nil, fmt.Errorf("list t_event: %w", err)
	}
	defer rows.Close()

	items := make([]domain.EventItem, 0)
	for rows.Next() {
		var ev domain.EventItem
		var vehBreakdownRaw string
		if err := rows.Scan(
			&ev.EventID, &ev.KodeEvent, &ev.BookingCode, &ev.NamaEvent,
			&ev.EventCategory, &ev.BookingTier, &ev.SourceChannel, &ev.ApprovalStatus,
			&ev.SlotCode, &ev.LocationName, &ev.EventDesc,
			&ev.EventStartDate, &ev.EventEndDate,
			&ev.IsAllDay, &ev.EventStartTime, &ev.EventEndTime,
			&ev.EventClosedAt, &ev.IsActive, &ev.IsCurrentEvent,
			&ev.IsOngoing, &ev.IsLiveNow,
			&ev.EventStatus, &ev.CancelReason,
			&ev.EventSalesID, &ev.PICName, &ev.PICType,
			&ev.CommPercentage, &ev.PromotionIDs,
			&ev.VisitorCategoryID, &ev.VisitorCategoryName,
			&ev.VisitorOrgName, &ev.VisitorOriginCity, &ev.VisitorContactName,
			&ev.VisitorPhone, &ev.VisitorEmail, &ev.VisitorCount,
			&ev.VehicleType, &ev.VehicleCount, &vehBreakdownRaw,
			&ev.PackageCode, &ev.PackageName, &ev.EstimatedPackageTotal,
			&ev.PaymentStatus, &ev.DPAmount, &ev.PaidAmount, &ev.PaymentNotes,
			&ev.ApprovedBy, &ev.ApprovalNotes, &ev.CheckedInAt,
			&ev.IsPublicPublished, &ev.ShowOnCFD, &ev.PublicBadge, &ev.PublicSummary, &ev.PublicBannerURL,
		); err != nil {
			return nil, fmt.Errorf("scan t_event: %w", err)
		}
		if ev.PromotionIDs == nil {
			ev.PromotionIDs = []int64{}
		}
		_ = json.Unmarshal([]byte(vehBreakdownRaw), &ev.VehicleBreakdown)
		items = append(items, ev)
	}
	return items, rows.Err()
}

func (r *BackofficeRepository) CreateEvent(ctx context.Context, in domain.EventUpsertInput, actor string) (*domain.EventItem, error) {
	kode := strings.ToUpper(strings.TrimSpace(in.KodeEvent))
	nama := strings.TrimSpace(in.NamaEvent)
	if nama == "" {
		return nil, fmt.Errorf("%w: nama_event wajib diisi", domain.ErrInvalidInput)
	}

	isAllDay := true
	if in.IsAllDay != nil {
		isAllDay = *in.IsAllDay
	}
	startTime := strings.TrimSpace(in.EventStartTime)
	endTime := strings.TrimSpace(in.EventEndTime)
	if isAllDay {
		startTime = ""
		endTime = ""
	} else {
		if startTime == "" || endTime == "" {
			return nil, fmt.Errorf("%w: jam mulai dan jam selesai wajib diisi untuk event dengan sesi waktu tertentu", domain.ErrInvalidInput)
		}
		if endTime <= startTime {
			return nil, fmt.Errorf("%w: jam selesai (%s) harus lebih besar dari jam mulai (%s)", domain.ErrInvalidInput, endTime, startTime)
		}
	}

	isActive := true
	if in.IsActive != nil {
		isActive = *in.IsActive
	}
	status := strings.TrimSpace(in.EventStatus)
	if !isActive {
		if status == "" || strings.EqualFold(status, "aktif") {
			status = "Batal"
		}
	} else if status == "" || strings.EqualFold(status, "batal") || strings.EqualFold(status, "nonaktif") || strings.EqualFold(status, "closed") {
		status = "Aktif"
	}

	var picSalesID *int64
	if in.EventSalesID != nil && *in.EventSalesID > 0 {
		v := *in.EventSalesID
		picSalesID = &v
	}

	eventCat := ""
	if strings.TrimSpace(in.EventCategory) != "" {
		eventCat = normalizeEventCategory(in.EventCategory)
	}
	bookingTier := strings.ToUpper(strings.TrimSpace(in.BookingTier))
	if bookingTier != domain.BookingTierVIP {
		bookingTier = domain.BookingTierRegular
	}
	slotCode := strings.ToUpper(strings.TrimSpace(in.SlotCode))
	startDateStr := strings.TrimSpace(in.EventStartDate)
	endDateStr := strings.TrimSpace(in.EventEndDate)
	if endDateStr == "" {
		endDateStr = startDateStr
	}

	isVisitCat := eventCat == domain.EventCategoryWisataQuran || eventCat == domain.EventCategoryKunjungan
	if isVisitCat && bookingTier != domain.BookingTierVIP && in.VisitorCount > 0 && in.VisitorCount < 30 {
		return nil, fmt.Errorf("%w: jumlah peserta kunjungan minimal 30 orang (atau pilih tipe layanan VIP)", domain.ErrInvalidInput)
	}

	// Standardized system-generated kode_event when omitted on create
	if kode == "" && in.EventID == 0 {
		prefix := "EVT"
		switch eventCat {
		case domain.EventCategoryWisataQuran:
			prefix = "WQ"
		case domain.EventCategoryKunjungan:
			prefix = "KNJ"
		case domain.EventCategoryPameran:
			prefix = "PMR"
		case domain.EventCategoryBazaar:
			prefix = "BZR"
		}
		datePart := strings.ReplaceAll(startDateStr, "-", "")
		if len(datePart) != 8 {
			datePart = time.Now().In(wibLocation).Format("20060102")
		}
		kode = fmt.Sprintf("%s-%s-%s", prefix, datePart, randomBookingSuffix())
	}

	vehTypeSummary, vehTotalCount, vehBreakdownJSON := normalizeEventVehicles(in.VehicleBreakdown, in.VehicleType, in.VehicleCount)

	var savedID int64
	err := database.WithTx(ctx, r.pool, pgx.TxOptions{}, func(tx pgx.Tx) error {
		// Anti double-booking guard for active visit events (WISATA_QURAN / KUNJUNGAN)
		if isActive && isVisitCat && startDateStr != "" && endDateStr != "" {
			tid := int64(1)
			if wTid := domain.EffectiveTenantWriteID(ctx); wTid != nil && *wTid > 0 {
				tid = *wTid
			}
			lockKey := fmt.Sprintf("evt:%d:%s", tid, startDateStr)
			if _, err := tx.Exec(ctx, `SELECT pg_advisory_xact_lock(hashtext($1))`, lockKey); err != nil {
				return fmt.Errorf("acquire event slot lock: %w", err)
			}
			var clashKode, clashNama, clashDate, clashSlot, clashStart, clashEnd string
			clashErr := tx.QueryRow(ctx, `
				SELECT
					COALESCE(BTRIM(kode_event), ''),
					COALESCE(nama_event, ''),
					COALESCE(TO_CHAR(event_start_date, 'YYYY-MM-DD'), ''),
					COALESCE(slot_code, ''),
					COALESCE(TO_CHAR(event_start_time, 'HH24:MI'), ''),
					COALESCE(TO_CHAR(event_end_time, 'HH24:MI'), '')
				FROM public.t_event
				WHERE event_id <> $1
				  AND COALESCE(event_category, 'KUNJUNGAN') IN ('WISATA_QURAN', 'KUNJUNGAN')
				  AND (
				      (COALESCE(approval_status, 'APPROVED') = 'APPROVED' AND COALESCE(is_active, true) = true AND event_closed_at IS NULL)
				      OR (approval_status = 'PENDING_CONFIRMATION' AND (hold_expires_at IS NULL OR hold_expires_at > NOW()))
				  )
				  AND event_start_date <= $3::date
				  AND COALESCE(event_end_date, event_start_date) >= $2::date
				  AND (
				      $4 = TRUE
				      OR COALESCE(is_all_day, true) = TRUE
				      OR ($5 <> '' AND UPPER(COALESCE(slot_code, '')) = $5)
				      OR (
				          NULLIF($6, '')::time IS NOT NULL
				          AND NULLIF($7, '')::time IS NOT NULL
				          AND event_start_time IS NOT NULL
				          AND event_end_time IS NOT NULL
				          AND event_start_time < NULLIF($7, '')::time
				          AND event_end_time > NULLIF($6, '')::time
				      )
				  )
				LIMIT 1
			`, in.EventID, startDateStr, endDateStr, isAllDay, slotCode, startTime, endTime).Scan(
				&clashKode, &clashNama, &clashDate, &clashSlot, &clashStart, &clashEnd,
			)
			if clashErr == nil && clashNama != "" {
				sesiInfo := "All Day"
				if clashStart != "" && clashEnd != "" {
					sesiInfo = fmt.Sprintf("%s %s–%s", clashSlot, clashStart, clashEnd)
				} else if clashSlot != "" {
					sesiInfo = clashSlot
				}
				return &domain.ShiftCloseGuardError{
					Code:    "EVENT_SLOT_ALREADY_LOCKED",
					Message: fmt.Sprintf("Bentrok jadwal! Tanggal %s (%s) sudah terisi oleh \"%s\" (%s). Silakan pilih tanggal atau sesi jam lain.", clashDate, strings.TrimSpace(sesiInfo), clashNama, clashKode),
				}
			}
		}

		resolvedCatID, resolvedCatName := resolveVisitorCategoryNameTx(ctx, tx, in.VisitorCategoryID)

		// Resolve package details if package_code is provided
		pkgCode := strings.ToUpper(strings.TrimSpace(in.PackageCode))
		pkgName := strings.TrimSpace(in.PackageName)
		pkgPrice := roundCurrency(in.PackagePricePerPax)
		if pkgCode != "" && (pkgName == "" || pkgPrice == 0) {
			var dbPkgName string
			var dbPkgPrice float64
			if err := tx.QueryRow(ctx, `
				SELECT package_name, COALESCE(price_per_pax, 0)::float8
				FROM public.t_event_package
				WHERE UPPER(package_code) = $1
				LIMIT 1
			`, pkgCode).Scan(&dbPkgName, &dbPkgPrice); err == nil {
				if pkgName == "" {
					pkgName = dbPkgName
				}
				if pkgPrice == 0 {
					pkgPrice = roundCurrency(dbPkgPrice)
				}
			}
		}
		estPkgTotal := roundCurrency(float64(in.VisitorCount) * pkgPrice)

		if in.EventID > 0 {
			savedID = in.EventID
			tag, err := tx.Exec(ctx, `
				UPDATE public.t_event
				SET kode_event              = COALESCE(NULLIF($2, ''), kode_event),
				    nama_event              = $3,
				    event_category          = COALESCE(NULLIF($4, ''), event_category),
				    booking_tier            = $31,
				    slot_code               = NULLIF($32, ''),
				    location_name           = NULLIF($5, ''),
				    event_desc              = NULLIF($6, ''),
				    event_start_date        = NULLIF($7, '')::date,
				    event_end_date          = NULLIF($8, '')::date,
				    is_all_day              = $9,
				    event_start_time        = NULLIF($10, '')::time,
				    event_end_time          = NULLIF($11, '')::time,
				    event_sls_id            = $12,
				    is_active               = $13,
				    is_current_event        = $14,
				    event_status            = $15,
				    event_closed_at         = CASE WHEN $13 THEN NULL ELSE COALESCE(event_closed_at, NOW()) END,
				    cancel_reason           = CASE WHEN $13 THEN NULL ELSE NULLIF($16, '') END,
				    event_sls_comm_prctg    = $17,
				    visitor_category_id     = $33,
				    visitor_category_name   = NULLIF($34, ''),
				    visitor_org_name        = COALESCE(NULLIF($18, ''), visitor_org_name),
				    visitor_origin_city     = COALESCE(NULLIF($19, ''), visitor_origin_city),
				    visitor_contact_name    = COALESCE(NULLIF($20, ''), visitor_contact_name),
				    visitor_phone           = COALESCE(NULLIF($21, ''), visitor_phone),
				    visitor_email           = COALESCE(NULLIF($36, ''), visitor_email),
				    visitor_count           = $22,
				    vehicle_type            = NULLIF($23, ''),
				    vehicle_count           = $24,
				    vehicle_breakdown_json  = $35::jsonb,
				    package_code            = NULLIF($37, ''),
				    package_name            = NULLIF($38, ''),
				    package_price_per_pax   = $39,
				    estimated_package_total = $40,
				    is_public_published     = $25,
				    show_on_cfd             = $26,
				    public_badge            = NULLIF($27, ''),
				    public_summary          = NULLIF($28, ''),
				    public_banner_url       = NULLIF($29, ''),
				    updated_by              = $30,
				    updated_at              = NOW()
				WHERE event_id = $1
			`,
				in.EventID, kode, nama, eventCat, strings.TrimSpace(in.LocationName), strings.TrimSpace(in.EventDesc),
				startDateStr, endDateStr,
				isAllDay, startTime, endTime, picSalesID,
				isActive, in.IsCurrentEvent, status, strings.TrimSpace(in.CancelReason),
				in.CommPercentage,
				strings.TrimSpace(in.VisitorOrgName), strings.TrimSpace(in.VisitorOriginCity),
				strings.TrimSpace(in.VisitorContactName), strings.TrimSpace(in.VisitorPhone),
				in.VisitorCount, vehTypeSummary, vehTotalCount,
				in.IsPublicPublished, in.ShowOnCFD,
				truncateString(strings.TrimSpace(in.PublicBadge), 60),
				strings.TrimSpace(in.PublicSummary),
				strings.TrimSpace(in.PublicBannerURL),
				truncateString(actor, 50),
				bookingTier, slotCode, resolvedCatID, truncateString(resolvedCatName, 120), vehBreakdownJSON,
				strings.TrimSpace(in.VisitorEmail), pkgCode, pkgName, pkgPrice, estPkgTotal,
			)
			if err != nil {
				return fmt.Errorf("update t_event: %w", err)
			}
			if tag.RowsAffected() == 0 {
				return domain.ErrNotFound
			}
			if kode == "" {
				_ = tx.QueryRow(ctx, `SELECT COALESCE(BTRIM(kode_event), '') FROM public.t_event WHERE event_id = $1`, in.EventID).Scan(&kode)
			}
		} else {
			insertCat := eventCat
			if insertCat == "" {
				insertCat = domain.EventCategoryPameran
			}
			if err := tx.QueryRow(ctx, `
				INSERT INTO public.t_event (
					kode_event, booking_code, nama_event, event_category, booking_tier, slot_code, location_name, event_desc,
					event_start_date, event_end_date,
					is_all_day, event_start_time, event_end_time,
					event_sls_id, is_active, is_current_event,
					event_status, approval_status, source_channel, event_closed_at, cancel_reason,
					event_sls_comm_prctg,
					visitor_category_id, visitor_category_name,
					visitor_org_name, visitor_origin_city, visitor_contact_name, visitor_phone, visitor_email,
					visitor_count, vehicle_type, vehicle_count, vehicle_breakdown_json,
					package_code, package_name, package_price_per_pax, estimated_package_total,
					is_public_published, show_on_cfd,
					public_badge, public_summary, public_banner_url, created_by, created_at
				)
				VALUES (
					$1, $1, $2, $3, $30, NULLIF($31, ''), NULLIF($4, ''), NULLIF($5, ''),
					NULLIF($6, '')::date, NULLIF($7, '')::date,
					$8, NULLIF($9, '')::time, NULLIF($10, '')::time,
					$11, $12, $13,
					$14, 'APPROVED', 'BACKOFFICE', CASE WHEN $12 THEN NULL ELSE NOW() END, CASE WHEN $12 THEN NULL ELSE NULLIF($15, '') END,
					$16,
					$32, NULLIF($33, ''),
					NULLIF($17, ''), NULLIF($18, ''), NULLIF($19, ''), NULLIF($20, ''), NULLIF($35, ''),
					$21, NULLIF($22, ''), $23, $34::jsonb,
					NULLIF($36, ''), NULLIF($37, ''), $38, $39,
					$24, $25,
					NULLIF($26, ''), NULLIF($27, ''), NULLIF($28, ''), $29, NOW()
				)
				RETURNING event_id
			`,
				kode, nama, insertCat, strings.TrimSpace(in.LocationName), strings.TrimSpace(in.EventDesc),
				startDateStr, endDateStr,
				isAllDay, startTime, endTime,
				picSalesID, isActive, in.IsCurrentEvent,
				status, strings.TrimSpace(in.CancelReason),
				in.CommPercentage,
				strings.TrimSpace(in.VisitorOrgName), strings.TrimSpace(in.VisitorOriginCity),
				strings.TrimSpace(in.VisitorContactName), strings.TrimSpace(in.VisitorPhone),
				in.VisitorCount, vehTypeSummary, vehTotalCount,
				in.IsPublicPublished, in.ShowOnCFD,
				truncateString(strings.TrimSpace(in.PublicBadge), 60),
				strings.TrimSpace(in.PublicSummary),
				strings.TrimSpace(in.PublicBannerURL),
				truncateString(actor, 50),
				bookingTier, slotCode, resolvedCatID, truncateString(resolvedCatName, 120), vehBreakdownJSON,
				strings.TrimSpace(in.VisitorEmail), pkgCode, pkgName, pkgPrice, estPkgTotal,
			).Scan(&savedID); err != nil {
				return fmt.Errorf("insert t_event: %w", err)
			}
		}

		// Sinkronisasi Many-to-Many promo terikat di t_event_promotion
		if err := syncEventPromotionsTx(ctx, tx, savedID, kode, in.PromotionIDs, actor); err != nil {
			return err
		}
		return nil
	})
	if err != nil {
		return nil, err
	}

	items, err := r.ListEvents(ctx, false)
	if err != nil {
		return nil, err
	}
	for i := range items {
		if items[i].EventID == savedID {
			return &items[i], nil
		}
	}
	return nil, domain.ErrNotFound
}

func (r *BackofficeRepository) SetEventActive(ctx context.Context, eventID int64, active bool, cancelReason, actor string) error {
	status := "Aktif"
	if !active {
		status = "Batal"
	}
	tag, err := r.pool.Exec(ctx, `
		UPDATE public.t_event
		SET is_active       = $2,
		    event_status    = $3,
		    event_closed_at = CASE WHEN $2 THEN NULL ELSE NOW() END,
		    cancel_reason   = CASE WHEN $2 THEN NULL ELSE NULLIF($4, '') END,
		    updated_by      = $5,
		    updated_at      = NOW()
		WHERE event_id = $1
	`, eventID, active, status, strings.TrimSpace(cancelReason), truncateString(actor, 50))
	if err != nil {
		return fmt.Errorf("set event active: %w", err)
	}
	if tag.RowsAffected() == 0 {
		return domain.ErrNotFound
	}
	return nil
}
