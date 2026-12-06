package postgres

import (
	"context"
	"encoding/json"
	"fmt"
	"strings"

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
			`+sqlBoolExpr("dr.is_employee_only")+`,
			`+sqlBoolExpr("dr.is_first_purchase")+`,
			dr.discount_code,
			dr.usage_limit,
			COALESCE(dr.used_count, 0),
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
			dr.public_banner_url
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
		var excludedText string
		if err := rows.Scan(
			&dr.DiscountID, &dr.DiscountName, &dr.DiscountType, &dr.PromotionID,
			&dr.DiscountValue, &dr.SecondaryDiscountValue, &dr.MaxDiscountAmount, &dr.MinPurchaseAmount,
			&dr.MinQuantity, &dr.MaxQuantity, &dr.AppliesTo, &dr.TargetID,
			&dr.IsEmployeeOnly, &dr.IsFirstPurchase, &dr.DiscountCode,
			&dr.UsageLimit, &dr.UsedCount, &dr.CustomerGroup,
			&dr.DiscountDay, &dr.IsStackable, &dr.Priority, &dr.IsActive,
			&dr.StartDate, &dr.EndDate, &dr.StartTime, &dr.EndTime, &excludedText,
			&dr.Tier2TriggerType, &dr.Tier2TriggerValue, &dr.Tier2ApplyMode,
			&dr.IsPublicPublished, &dr.ShowOnCFD, &dr.PublicBadge, &dr.PublicSummary, &dr.PublicBannerURL,
		); err != nil {
			return nil, fmt.Errorf("scan t_discount_rules: %w", err)
		}
		if strings.TrimSpace(excludedText) != "" {
			_ = json.Unmarshal([]byte(excludedText), &dr.ExcludedTargets)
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

	excluded := in.ExcludedTargets
	if excluded == nil {
		excluded = []string{}
	}
	excludedJSON, _ := json.Marshal(excluded)

	tier2TriggerType := normalizeDiscountTier2Trigger(in.Tier2TriggerType)
	tier2ApplyMode := normalizeDiscountTier2Mode(in.Tier2ApplyMode)
	tier2TriggerValue := in.Tier2TriggerValue
	if strings.EqualFold(strings.TrimSpace(in.DiscountType), "buy_x_get_y") || in.SecondaryDiscountValue <= 0 {
		tier2TriggerType = "none"
		tier2TriggerValue = 0
		tier2ApplyMode = "slab"
	} else {
		if tier2TriggerType == "none" && (in.IsEmployeeOnly || strings.EqualFold(custGroup, "employee")) {
			tier2TriggerType = "qty_history_quota"
		}
		if (tier2TriggerType == "qty_exceeds" || tier2TriggerType == "qty_history_quota") &&
			tier2TriggerValue <= 0 && in.MaxQuantity != nil && *in.MaxQuantity > 0 {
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
			    is_employee_only         = $12,
			    is_first_purchase        = $13,
			    discount_code            = NULLIF($14, ''),
			    usage_limit              = $15,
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
			strings.TrimSpace(in.TargetID),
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
				is_active, is_public_published, show_on_cfd, public_badge, public_summary, public_banner_url, created_by
			)
			VALUES (
				$1, $2, $3, $4,
				NULLIF($5::numeric, 0), NULLIF($6::numeric, 0), $7, $8,
				$9, NULLIF($10, ''), $11, $12, NULLIF($13, ''),
				$14, $15, $16, $17, $18,
				NULLIF($19, '')::date, NULLIF($20, '')::date, NULLIF($21, '')::time, NULLIF($22, '')::time,
				$23::jsonb, $24, $25, $26,
				$27, $28, $29, NULLIF($30, ''), NULLIF($31, ''), NULLIF($32, ''), $33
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
			strings.TrimSpace(in.TargetID),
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

func (r *BackofficeRepository) ListEvents(ctx context.Context, ongoingOnly bool) ([]domain.EventItem, error) {
	whereClause := ""
	if ongoingOnly {
		whereClause = "WHERE " + sqlEventOngoingExpr + " AND COALESCE(t_event.approval_status, 'APPROVED') = 'APPROVED'"
	}
	rows, err := r.pool.Query(ctx, `
		SELECT
			t_event.event_id,
			COALESCE(BTRIM(t_event.kode_event), ''),
			COALESCE(t_event.nama_event, ''),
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
			COALESCE(t_event.is_public_published, false),
			COALESCE(t_event.show_on_cfd, false),
			t_event.public_badge,
			t_event.public_summary,
			t_event.public_banner_url
		FROM public.t_event
		LEFT JOIN public.t_sales s ON s.sales_id = t_event.event_sls_id
		LEFT JOIN public.t_customer c ON c.customer_id = s.customer_id
		`+whereClause+`
		ORDER BY `+sqlEventLiveNowExpr+` DESC, `+sqlEventOngoingExpr+` DESC,
		         t_event.event_start_date DESC NULLS LAST, t_event.event_start_time ASC NULLS FIRST, t_event.event_id DESC
		LIMIT 200
	`)
	if err != nil {
		return nil, fmt.Errorf("list t_event: %w", err)
	}
	defer rows.Close()

	items := make([]domain.EventItem, 0)
	for rows.Next() {
		var ev domain.EventItem
		if err := rows.Scan(
			&ev.EventID, &ev.KodeEvent, &ev.NamaEvent, &ev.EventDesc,
			&ev.EventStartDate, &ev.EventEndDate,
			&ev.IsAllDay, &ev.EventStartTime, &ev.EventEndTime,
			&ev.EventClosedAt, &ev.IsActive, &ev.IsCurrentEvent,
			&ev.IsOngoing, &ev.IsLiveNow,
			&ev.EventStatus, &ev.CancelReason,
			&ev.EventSalesID, &ev.PICName, &ev.PICType,
			&ev.CommPercentage, &ev.PromotionIDs,
			&ev.IsPublicPublished, &ev.ShowOnCFD, &ev.PublicBadge, &ev.PublicSummary, &ev.PublicBannerURL,
		); err != nil {
			return nil, fmt.Errorf("scan t_event: %w", err)
		}
		if ev.PromotionIDs == nil {
			ev.PromotionIDs = []int64{}
		}
		items = append(items, ev)
	}
	return items, rows.Err()
}

func (r *BackofficeRepository) CreateEvent(ctx context.Context, in domain.EventUpsertInput, actor string) (*domain.EventItem, error) {
	kode := strings.TrimSpace(in.KodeEvent)
	nama := strings.TrimSpace(in.NamaEvent)
	if kode == "" || nama == "" {
		return nil, fmt.Errorf("%w: kode_event dan nama_event wajib diisi", domain.ErrInvalidInput)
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

	var savedID int64
	err := database.WithTx(ctx, r.pool, pgx.TxOptions{}, func(tx pgx.Tx) error {
		if in.EventID > 0 {
			savedID = in.EventID
			tag, err := tx.Exec(ctx, `
				UPDATE public.t_event
				SET kode_event           = $2,
				    nama_event           = $3,
				    event_desc           = NULLIF($4, ''),
				    event_start_date     = NULLIF($5, '')::date,
				    event_end_date       = NULLIF($6, '')::date,
				    is_all_day           = $7,
				    event_start_time     = NULLIF($8, '')::time,
				    event_end_time       = NULLIF($9, '')::time,
				    event_sls_id         = $10,
				    is_active            = $11,
				    is_current_event     = $12,
				    event_status         = $13,
				    event_closed_at      = CASE WHEN $11 THEN NULL ELSE COALESCE(event_closed_at, NOW()) END,
				    cancel_reason        = CASE WHEN $11 THEN NULL ELSE NULLIF($14, '') END,
				    event_sls_comm_prctg = $15,
				    is_public_published  = $16,
				    show_on_cfd          = $17,
				    public_badge         = NULLIF($18, ''),
				    public_summary       = NULLIF($19, ''),
				    public_banner_url    = NULLIF($20, ''),
				    updated_by           = $21,
				    updated_at           = NOW()
				WHERE event_id = $1
			`,
				in.EventID, kode, nama, strings.TrimSpace(in.EventDesc),
				strings.TrimSpace(in.EventStartDate), strings.TrimSpace(in.EventEndDate),
				isAllDay, startTime, endTime, picSalesID,
				isActive, in.IsCurrentEvent, status, strings.TrimSpace(in.CancelReason),
				in.CommPercentage,
				in.IsPublicPublished, in.ShowOnCFD,
				truncateString(strings.TrimSpace(in.PublicBadge), 60),
				strings.TrimSpace(in.PublicSummary),
				strings.TrimSpace(in.PublicBannerURL),
				truncateString(actor, 50),
			)
			if err != nil {
				return fmt.Errorf("update t_event: %w", err)
			}
			if tag.RowsAffected() == 0 {
				return domain.ErrNotFound
			}
		} else {
			if err := tx.QueryRow(ctx, `
				INSERT INTO public.t_event (
					kode_event, nama_event, event_desc,
					event_start_date, event_end_date,
					is_all_day, event_start_time, event_end_time,
					event_sls_id, is_active, is_current_event,
					event_status, event_closed_at, cancel_reason,
					event_sls_comm_prctg, is_public_published, show_on_cfd,
					public_badge, public_summary, public_banner_url, created_by, created_at
				)
				VALUES (
					$1, $2, NULLIF($3, ''),
					NULLIF($4, '')::date, NULLIF($5, '')::date,
					$6, NULLIF($7, '')::time, NULLIF($8, '')::time,
					$9, $10, $11,
					$12, CASE WHEN $10 THEN NULL ELSE NOW() END, CASE WHEN $10 THEN NULL ELSE NULLIF($13, '') END,
					$14, $15, $16,
					NULLIF($17, ''), NULLIF($18, ''), NULLIF($19, ''), $20, NOW()
				)
				RETURNING event_id
			`,
				kode, nama, strings.TrimSpace(in.EventDesc),
				strings.TrimSpace(in.EventStartDate), strings.TrimSpace(in.EventEndDate),
				isAllDay, startTime, endTime,
				picSalesID, isActive, in.IsCurrentEvent,
				status, strings.TrimSpace(in.CancelReason),
				in.CommPercentage,
				in.IsPublicPublished, in.ShowOnCFD,
				truncateString(strings.TrimSpace(in.PublicBadge), 60),
				strings.TrimSpace(in.PublicSummary),
				strings.TrimSpace(in.PublicBannerURL),
				truncateString(actor, 50),
			).Scan(&savedID); err != nil {
				return fmt.Errorf("insert t_event: %w", err)
			}
		}

		// Sinkronisasi Many-to-Many promo terikat di t_event_promotion
		if _, err := tx.Exec(ctx, `DELETE FROM public.t_event_promotion WHERE event_id = $1`, savedID); err != nil {
			return fmt.Errorf("clear t_event_promotion: %w", err)
		}
		for _, pid := range in.PromotionIDs {
			if pid <= 0 {
				continue
			}
			if _, err := tx.Exec(ctx, `
				INSERT INTO public.t_event_promotion (event_id, event_code, promotion_id, created_by, created_at)
				VALUES ($1, $2, $3, $4, NOW())
				ON CONFLICT (event_id, promotion_id) DO NOTHING
			`, savedID, kode, pid, truncateString(actor, 50)); err != nil {
				return fmt.Errorf("insert t_event_promotion (%d): %w", pid, err)
			}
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
