package postgres

import (
	"context"
	"fmt"
	"strconv"
	"strings"
	"time"

	"github.com/jackc/pgx/v5"

	"syspro-pos/backend/internal/database"
	"syspro-pos/backend/internal/domain"
)

// --- SMART CFD SIGNAGE (t_cfd_ads, t_cfd_ticker, t_broadcast_msg, t_cfd_template, t_cfd_feedback) ---

const cfdTemplateSelectCols = `
	t.id, COALESCE(t.template_code, ''), COALESCE(t.template_name, ''), COALESCE(t.category, 'CUSTOM'),
	COALESCE(t.layout_mode, 'split_right'),
	COALESCE(t.bg_from, '#020617'), COALESCE(t.bg_via, '#0f172a'), COALESCE(t.bg_to, '#020617'),
	COALESCE(t.accent_color, '#6366f1'), COALESCE(t.ornament, 'none'),
	COALESCE(t.greeting_badge, 'Siap Melayani Anda'), COALESCE(t.headline, 'Selamat Datang di {store}'),
	COALESCE(t.subheadline, ''), COALESCE(t.ticker_override, ''),
	COALESCE(t.show_clock, true), COALESCE(t.show_promos, true), COALESCE(t.show_broadcast, true),
	COALESCE(t.show_payment_badges, true), COALESCE(t.show_ticker, true),
	COALESCE(t.is_default, false), COALESCE(t.is_active, true)
`

func clampUTF8(s string, maxRunes int) string {
	s = strings.TrimSpace(s)
	if maxRunes <= 0 {
		return ""
	}
	runes := []rune(s)
	if len(runes) <= maxRunes {
		return s
	}
	return string(runes[:maxRunes])
}

func slugifyTemplateCode(name string) string {
	lower := strings.ToLower(strings.TrimSpace(name))
	var b strings.Builder
	prevDash := false
	for _, r := range lower {
		if (r >= 'a' && r <= 'z') || (r >= '0' && r <= '9') {
			b.WriteRune(r)
			prevDash = false
		} else if !prevDash && b.Len() > 0 {
			b.WriteByte('-')
			prevDash = true
		}
	}
	s := strings.Trim(b.String(), "-")
	if s == "" {
		s = "custom-template"
	}
	return clampUTF8(s, 48)
}

func scanCFDTemplate(scanner interface{ Scan(dest ...any) error }) (domain.CFDTemplateRow, error) {
	var t domain.CFDTemplateRow
	err := scanner.Scan(
		&t.ID, &t.TemplateCode, &t.TemplateName, &t.Category,
		&t.LayoutMode,
		&t.BgFrom, &t.BgVia, &t.BgTo,
		&t.AccentColor, &t.Ornament,
		&t.GreetingBadge, &t.Headline,
		&t.Subheadline, &t.TickerOverride,
		&t.ShowClock, &t.ShowPromos, &t.ShowBroadcast,
		&t.ShowPaymentBadges, &t.ShowTicker,
		&t.IsDefault, &t.IsActive,
	)
	return t, err
}

func (r *BackofficeRepository) GetCFDSignage(ctx context.Context, activeOnly bool, previewTemplateID int64) (*domain.CFDSignagePayload, error) {
	res := &domain.CFDSignagePayload{
		Ads:        []domain.CFDAdRow{},
		Tickers:    []domain.CFDTickerRow{},
		Broadcasts: []domain.BroadcastMsgRow{},
	}

	adFilter := ""
	if activeOnly {
		adFilter = `
			WHERE COALESCE(is_active, false) = true
			  AND (start_date IS NULL OR start_date <= ` + sqlLocalDateWIB + `)
			  AND (end_date IS NULL OR end_date >= ` + sqlLocalDateWIB + `)
			  AND (
			      start_time IS NULL OR end_time IS NULL
			      OR (CASE WHEN start_time <= end_time
			               THEN ` + sqlLocalTimeWIB + ` BETWEEN start_time AND end_time
			               ELSE (` + sqlLocalTimeWIB + ` >= start_time OR ` + sqlLocalTimeWIB + ` <= end_time)
			          END)
			  )`
	}
	if aRows, err := r.pool.Query(ctx, `
		SELECT id, COALESCE(slot_name, ''), COALESCE(target_level, 'ALL'), COALESCE(target_id, 'GLOBAL'),
		       COALESCE(NULLIF(media_url, ''), NULLIF(file_url, ''), '/default-product.svg'),
		       COALESCE(is_active, true), COALESCE(show_idle, true), COALESCE(show_side, true), COALESCE(file_name, ''),
		       COALESCE(sort_order, id),
		       COALESCE(TO_CHAR(start_date, 'YYYY-MM-DD'), ''),
		       COALESCE(TO_CHAR(end_date, 'YYYY-MM-DD'), ''),
		       COALESCE(TO_CHAR(start_time, 'HH24:MI'), ''),
		       COALESCE(TO_CHAR(end_time, 'HH24:MI'), '')
		FROM public.t_cfd_ads `+adFilter+` ORDER BY COALESCE(sort_order, id) ASC, id ASC
	`); err == nil {
		for aRows.Next() {
			var a domain.CFDAdRow
			if aRows.Scan(
				&a.ID, &a.SlotName, &a.TargetLevel, &a.TargetID, &a.MediaURL,
				&a.IsActive, &a.ShowIdle, &a.ShowSide, &a.FileName,
				&a.SortOrder, &a.StartDate, &a.EndDate, &a.StartTime, &a.EndTime,
			) == nil {
				res.Ads = append(res.Ads, a)
			}
		}
		aRows.Close()
	}

	tkFilter := ""
	if activeOnly {
		tkFilter = "WHERE COALESCE(is_active, false) = true"
	}
	if tRows, err := r.pool.Query(ctx, `
		SELECT id, COALESCE(message, ''), COALESCE(target_level, 'ALL'), COALESCE(target_id, 'GLOBAL'), COALESCE(is_active, true)
		FROM public.t_cfd_ticker `+tkFilter+` ORDER BY id ASC
	`); err == nil {
		for tRows.Next() {
			var t domain.CFDTickerRow
			if tRows.Scan(&t.ID, &t.Message, &t.TargetLevel, &t.TargetID, &t.IsActive) == nil {
				res.Tickers = append(res.Tickers, t)
			}
		}
		tRows.Close()
	}

	bcFilter := ""
	if activeOnly {
		bcFilter = "WHERE COALESCE(is_active, false) = true AND (start_time IS NULL OR start_time <= NOW()) AND (end_time IS NULL OR end_time >= NOW())"
	}
	if bRows, err := r.pool.Query(ctx, `
		SELECT id, COALESCE(target_level, 'ALL'), COALESCE(target_id, 'GLOBAL'), COALESCE(message_text, ''),
		       COALESCE(TO_CHAR(start_time, 'YYYY-MM-DD HH24:MI'), ''),
		       COALESCE(TO_CHAR(end_time, 'YYYY-MM-DD HH24:MI'), ''),
		       COALESCE(is_active, true)
		FROM public.t_broadcast_msg `+bcFilter+` ORDER BY id DESC
	`); err == nil {
		for bRows.Next() {
			var b domain.BroadcastMsgRow
			if bRows.Scan(&b.ID, &b.TargetLevel, &b.TargetID, &b.MessageText, &b.StartTime, &b.EndTime, &b.IsActive) == nil {
				res.Broadcasts = append(res.Broadcasts, b)
			}
		}
		bRows.Close()
	}

	// Branding, slide interval, and active promo highlights for Standby CFD showcase
	cfg, _ := r.GetPOSSettings(ctx)
	res.StoreName = "SYAAMIL STORE"
	res.IdleIntervalSec = 6
	if cfg != nil {
		if strings.TrimSpace(cfg.StoreDisplayName) != "" {
			res.StoreName = cfg.StoreDisplayName
		}
		res.StoreAddress = cfg.StoreAddress
		if cfg.CFDIdleIntervalSec >= 2 {
			res.IdleIntervalSec = cfg.CFDIdleIntervalSec
		}
	}

	var hwShop, hwAddr, hwLogo string
	if err := r.pool.QueryRow(ctx, `
		SELECT COALESCE(shop_name_header, ''), COALESCE(shop_address_header, ''), COALESCE(logo_url, '')
		FROM public.t_terminal_setting
		WHERE COALESCE(logo_url, '') <> '' OR COALESCE(shop_name_header, '') <> ''
		ORDER BY updated_at DESC NULLS LAST, setting_id DESC
		LIMIT 1
	`).Scan(&hwShop, &hwAddr, &hwLogo); err == nil {
		if strings.TrimSpace(hwShop) != "" {
			res.StoreName = hwShop
		}
		if strings.TrimSpace(hwAddr) != "" {
			res.StoreAddress = hwAddr
		}
		res.LogoURL = hwLogo
	}

	res.ActivePromos = make([]string, 0)
	res.PromoShowcases = make([]domain.CFDPromoShowcaseItem, 0)
	seenPromoTitle := make(map[string]struct{})
	addActivePromoTitle := func(title string) {
		clean := strings.TrimSpace(title)
		if clean == "" {
			return
		}
		key := strings.ToLower(clean)
		if _, exists := seenPromoTitle[key]; exists {
			return
		}
		seenPromoTitle[key] = struct{}{}
		res.ActivePromos = append(res.ActivePromos, clean)
	}

	// 1. Omnichannel Showcase: Program Promo (t_promotion) dengan show_on_cfd = true (non-karyawan, aktif hari ini WIB)
	if psRows, err := r.pool.Query(ctx, `
		SELECT
			p.promotion_id,
			COALESCE(p.promotion_name, ''),
			COALESCE(NULLIF(BTRIM(p.public_badge), ''), UPPER(COALESCE(pb.benefit_type, 'PROMO'))),
			COALESCE(NULLIF(BTRIM(p.public_summary), ''), COALESCE(p.description, '')),
			COALESCE(BTRIM(p.public_banner_url), ''),
			COALESCE(NULLIF(BTRIM(p.public_cta_label), ''), 'Berlaku di Kasir Hari Ini'),
			COALESCE(TO_CHAR(p.start_date, 'DD/MM/YYYY'), ''),
			COALESCE(TO_CHAR(p.end_date, 'DD/MM/YYYY'), ''),
			COALESCE(pb.benefit_type, 'discount'),
			COALESCE(dr.discount_type, ''),
			COALESCE(pb.discount_percentage, 0)::float8,
			COALESCE(pb.discount_fixed_amount, 0)::float8,
			COALESCE(pb.cashback_amount, 0)::float8,
			COALESCE(dr.discount_value, 0)::float8,
			COALESCE(bp.nama_produk, ''),
			COALESCE(dr.discount_code, '')
		FROM public.t_promotion p
		LEFT JOIN LATERAL (
			SELECT * FROM public.t_promotion_benefits b WHERE b.promotion_id = p.promotion_id ORDER BY b.benefit_id ASC LIMIT 1
		) pb ON true
		LEFT JOIN public.t_discount_rules dr ON dr.discount_id = pb.discount_id
		LEFT JOIN public.t_produk bp ON bp.kode_produk = pb.bogo_product_id
		WHERE COALESCE(p.is_deleted, false) = false
		  AND COALESCE(p.is_active, false) = true
		  AND COALESCE(p.show_on_cfd, false) = true
		  AND COALESCE(dr.is_employee_only, false) = false
		  AND LOWER(COALESCE(dr.customer_group, 'all')) <> 'employee'
		  AND (p.start_date IS NULL OR p.start_date <= `+sqlLocalDateWIB+`)
		  AND (p.end_date IS NULL OR p.end_date >= `+sqlLocalDateWIB+`)
		ORDER BY p.promotion_id DESC
		LIMIT 10
	`); err == nil {
		for psRows.Next() {
			var it domain.CFDPromoShowcaseItem
			var startD, endD, bt, dt, bogoName, dCode string
			var dPct, dFix, cb, dVal float64
			if psRows.Scan(
				&it.SourceID, &it.Title, &it.Badge, &it.Summary, &it.BannerURL, &it.CTALabel,
				&startD, &endD, &bt, &dt, &dPct, &dFix, &cb, &dVal, &bogoName, &dCode,
			) == nil && strings.TrimSpace(it.Title) != "" {
				it.SourceType = "PROMO"
				it.BenefitSummary = formatPromoBenefitSummary(bt, dt, dPct, dFix, cb, dVal, bogoName, dCode)
				if startD != "" && endD != "" {
					it.PeriodText = startD + " – " + endD
				} else if startD != "" {
					it.PeriodText = "Mulai " + startD
				} else {
					it.PeriodText = "Berlaku Hari Ini"
				}
				res.PromoShowcases = append(res.PromoShowcases, it)
				addActivePromoTitle(it.Title)
			}
		}
		psRows.Close()
	}

	// 2. Omnichannel Showcase: Aturan Diskon (t_discount_rules) dengan show_on_cfd = true (non-karyawan)
	if dsRows, err := r.pool.Query(ctx, `
		SELECT
			dr.discount_id::bigint,
			COALESCE(dr.discount_name, ''),
			COALESCE(NULLIF(BTRIM(dr.public_badge), ''), 'DISKON SPESIAL'),
			COALESCE(NULLIF(BTRIM(dr.public_summary), ''), ''),
			COALESCE(BTRIM(dr.public_banner_url), ''),
			COALESCE(dr.discount_type, 'percentage'),
			COALESCE(dr.discount_value, 0)::float8,
			COALESCE(dr.discount_code, ''),
			COALESCE(TO_CHAR(dr.discount_start_date, 'DD/MM/YYYY'), ''),
			COALESCE(TO_CHAR(dr.discount_end_date, 'DD/MM/YYYY'), '')
		FROM public.t_discount_rules dr
		WHERE `+sqlBoolExpr("dr.is_active")+`
		  AND COALESCE(dr.show_on_cfd, false) = true
		  AND COALESCE(dr.is_employee_only, false) = false
		  AND LOWER(COALESCE(dr.customer_group, 'all')) <> 'employee'
		  AND (dr.discount_start_date IS NULL OR dr.discount_start_date <= `+sqlLocalDateWIB+`)
		  AND (dr.discount_end_date IS NULL OR dr.discount_end_date >= `+sqlLocalDateWIB+`)
		ORDER BY COALESCE(dr.priority, 1) ASC, dr.discount_id DESC
		LIMIT 10
	`); err == nil {
		for dsRows.Next() {
			var it domain.CFDPromoShowcaseItem
			var dType, dCode, startD, endD string
			var dVal float64
			if dsRows.Scan(
				&it.SourceID, &it.Title, &it.Badge, &it.Summary, &it.BannerURL,
				&dType, &dVal, &dCode, &startD, &endD,
			) == nil && strings.TrimSpace(it.Title) != "" {
				it.SourceType = "DISCOUNT"
				it.BenefitSummary = formatPromoBenefitSummary("discount", dType, 0, 0, 0, dVal, "", dCode)
				if it.Summary == "" {
					it.Summary = it.BenefitSummary
				}
				it.CTALabel = "Diskon Otomatis di Kasir"
				if startD != "" && endD != "" {
					it.PeriodText = startD + " – " + endD
				} else if startD != "" {
					it.PeriodText = "Mulai " + startD
				} else {
					it.PeriodText = "Berlaku Hari Ini"
				}
				res.PromoShowcases = append(res.PromoShowcases, it)
				addActivePromoTitle(it.Title)
			}
		}
		dsRows.Close()
	}

	// 3. Omnichannel Showcase: Master Event & Pameran (t_event) dengan show_on_cfd = true
	if evRows, err := r.pool.Query(ctx, `
		SELECT
			ev.event_id,
			COALESCE(ev.nama_event, ''),
			COALESCE(NULLIF(BTRIM(ev.public_badge), ''), 'EVENT & PAMERAN'),
			COALESCE(NULLIF(BTRIM(ev.public_summary), ''), COALESCE(ev.event_desc, '')),
			COALESCE(BTRIM(ev.public_banner_url), ''),
			COALESCE(TO_CHAR(ev.event_start_date, 'DD/MM/YYYY'), ''),
			COALESCE(TO_CHAR(ev.event_end_date, 'DD/MM/YYYY'), '')
		FROM public.t_event ev
		WHERE COALESCE(ev.is_active, true) = true
		  AND ev.event_closed_at IS NULL
		  AND COALESCE(ev.show_on_cfd, false) = true
		  AND COALESCE(ev.approval_status, 'APPROVED') = 'APPROVED'
		  AND (ev.event_end_date IS NULL OR ev.event_end_date >= `+sqlLocalDateWIB+`)
		ORDER BY ev.event_start_date ASC NULLS LAST, ev.event_id DESC
		LIMIT 10
	`); err == nil {
		for evRows.Next() {
			var it domain.CFDPromoShowcaseItem
			var startD, endD string
			if evRows.Scan(
				&it.SourceID, &it.Title, &it.Badge, &it.Summary, &it.BannerURL, &startD, &endD,
			) == nil && strings.TrimSpace(it.Title) != "" {
				it.SourceType = "EVENT"
				it.BenefitSummary = "Event & Program Spesial"
				it.CTALabel = "Kunjungi & Ikuti Event"
				if startD != "" && endD != "" && startD != endD {
					it.PeriodText = startD + " – " + endD
				} else if startD != "" {
					it.PeriodText = startD
				} else {
					it.PeriodText = "Sedang Berlangsung"
				}
				res.PromoShowcases = append(res.PromoShowcases, it)
				addActivePromoTitle(it.Title)
			}
		}
		evRows.Close()
	}

	// Fallback: tambahkan promo aktif umum ke chip ringkas ActivePromos bila masih sedikit
	if pRows, err := r.pool.Query(ctx, `
		SELECT COALESCE(p.promotion_name, '')
		FROM public.t_promotion p
		LEFT JOIN LATERAL (
			SELECT discount_id FROM public.t_promotion_benefits b WHERE b.promotion_id = p.promotion_id ORDER BY b.benefit_id ASC LIMIT 1
		) pb ON true
		LEFT JOIN public.t_discount_rules dr ON dr.discount_id = pb.discount_id
		WHERE COALESCE(p.is_active, false) = true
		  AND COALESCE(p.is_deleted, false) = false
		  AND COALESCE(dr.is_employee_only, false) = false
		  AND LOWER(COALESCE(dr.customer_group, 'all')) <> 'employee'
		  AND (p.start_date IS NULL OR p.start_date <= `+sqlLocalDateWIB+`)
		  AND (p.end_date IS NULL OR p.end_date >= `+sqlLocalDateWIB+`)
		ORDER BY COALESCE(p.show_on_cfd, false) DESC, p.promotion_id DESC
		LIMIT 6
	`); err == nil {
		for pRows.Next() {
			var pn string
			if pRows.Scan(&pn) == nil {
				addActivePromoTitle(pn)
			}
		}
		pRows.Close()
	}

	// CFD Thank-You QR & Feedback preferences (t_app_config)
	res.ShowThankYouQR = true
	if cRows, err := r.pool.Query(ctx, `
		SELECT config_key, COALESCE(config_value, '')
		FROM public.t_app_config
		WHERE config_key IN ('cfd.show_thankyou_qr', 'cfd.feedback_url')
	`); err == nil {
		for cRows.Next() {
			var k, v string
			if cRows.Scan(&k, &v) == nil {
				switch k {
				case "cfd.show_thankyou_qr":
					res.ShowThankYouQR = parseConfigBool(v, true)
				case "cfd.feedback_url":
					res.FeedbackBaseURL = strings.TrimSpace(v)
				}
			}
		}
		cRows.Close()
	}

	// Smart Upsell recommendations for active transaction screen
	res.UpsellProducts = make([]domain.CFDUpsellItem, 0)
	if uRows, err := r.pool.Query(ctx, `
		SELECT p.kode_produk,
		       COALESCE(p.nama_produk, ''),
		       COALESCE(p.harga, 0)::float8,
		       COALESCE(BTRIM(p.image_url), ''),
		       COALESCE((
		           SELECT CASE
		               WHEN pb.benefit_type = 'bogo' THEN 'BOGO'
		               WHEN COALESCE(pb.discount_percentage, 0) > 0 THEN 'DISKON ' || ROUND(pb.discount_percentage)::text || '%'
		               WHEN COALESCE(pb.discount_fixed_amount, 0) > 0 THEN 'HEMAT PROMO'
		               ELSE 'PROMO'
		           END
		           FROM public.t_promotion_products pp
		           INNER JOIN public.t_promotion pr ON pr.promotion_id = pp.promotion_id
		           LEFT JOIN public.t_promotion_benefits pb ON pb.promotion_id = pr.promotion_id
		           WHERE pp.product_id = p.kode_produk
		             AND COALESCE(pr.is_active, false) = true
		             AND COALESCE(pr.is_deleted, false) = false
		             AND (pr.start_date IS NULL OR pr.start_date::date <= `+sqlLocalDateWIB+`)
		             AND (pr.end_date IS NULL OR pr.end_date::date >= `+sqlLocalDateWIB+`)
		           ORDER BY pr.promotion_id DESC
		           LIMIT 1
		       ), '') AS promo_badge
		FROM public.t_produk p
		WHERE COALESCE(BTRIM(p.status_aktif), 'N') = 'Y'
		  AND COALESCE(p.harga, 0) > 0
		ORDER BY
		  CASE WHEN EXISTS (
		      SELECT 1
		      FROM public.t_promotion_products pp
		      INNER JOIN public.t_promotion pr ON pr.promotion_id = pp.promotion_id
		      WHERE pp.product_id = p.kode_produk
		        AND COALESCE(pr.is_active, false) = true
		        AND COALESCE(pr.is_deleted, false) = false
		  ) THEN 0 ELSE 1 END,
		  CASE WHEN COALESCE(BTRIM(p.image_url), '') <> '' THEN 0 ELSE 1 END,
		  COALESCE(p.diskon, 0) DESC,
		  p.kode_produk ASC
		LIMIT 6
	`); err == nil {
		for uRows.Next() {
			var u domain.CFDUpsellItem
			if uRows.Scan(&u.KodeProduk, &u.NamaProduk, &u.Harga, &u.ImageURL, &u.PromoBadge) == nil {
				res.UpsellProducts = append(res.UpsellProducts, u)
			}
		}
		uRows.Close()
	}

	// Resolve Active Visual Template (Preview override -> Active Date/Yearly Schedule -> Default Template)
	activeTpl, schedName := r.resolveActiveCFDTemplate(ctx, previewTemplateID)
	res.ActiveTemplate = activeTpl
	res.ActiveScheduleName = schedName
	if !activeOnly {
		res.Templates, _ = r.ListCFDTemplates(ctx)
		res.Schedules, _ = r.ListCFDTemplateSchedules(ctx)
	}

	return res, nil
}

func (r *BackofficeRepository) resolveActiveCFDTemplate(ctx context.Context, previewTemplateID int64) (*domain.CFDTemplateRow, string) {
	if previewTemplateID > 0 {
		row := r.pool.QueryRow(ctx, `SELECT `+cfdTemplateSelectCols+` FROM public.t_cfd_template t WHERE t.id = $1 LIMIT 1`, previewTemplateID)
		if t, err := scanCFDTemplate(row); err == nil {
			return &t, "Preview Template"
		}
	}

	// 1. Check active scheduled templates for today (WIB, supports exact date range and yearly repeating holidays)
	var schedName string
	var t domain.CFDTemplateRow
	err := r.pool.QueryRow(ctx, `
		SELECT `+cfdTemplateSelectCols+`, COALESCE(s.schedule_name, '')
		FROM public.t_cfd_template_schedule s
		INNER JOIN public.t_cfd_template t ON t.id = s.template_id
		WHERE COALESCE(s.is_active, false) = true
		  AND COALESCE(t.is_active, false) = true
		  AND (
		      (COALESCE(s.repeat_yearly, false) = false AND `+sqlLocalDateWIB+` BETWEEN s.start_date AND s.end_date)
		      OR (
		          COALESCE(s.repeat_yearly, false) = true
		          AND (
		              CASE
		                  WHEN TO_CHAR(s.start_date, 'MM-DD') <= TO_CHAR(s.end_date, 'MM-DD')
		                      THEN TO_CHAR(`+sqlLocalDateWIB+`, 'MM-DD') BETWEEN TO_CHAR(s.start_date, 'MM-DD') AND TO_CHAR(s.end_date, 'MM-DD')
		                  ELSE (
		                      TO_CHAR(`+sqlLocalDateWIB+`, 'MM-DD') >= TO_CHAR(s.start_date, 'MM-DD')
		                      OR TO_CHAR(`+sqlLocalDateWIB+`, 'MM-DD') <= TO_CHAR(s.end_date, 'MM-DD')
		                  )
		              END
		          )
		      )
		  )
		  AND (
		      s.start_time IS NULL OR s.end_time IS NULL
		      OR (CASE WHEN s.start_time <= s.end_time
		               THEN `+sqlLocalTimeWIB+` BETWEEN s.start_time AND s.end_time
		               ELSE (`+sqlLocalTimeWIB+` >= s.start_time OR `+sqlLocalTimeWIB+` <= s.end_time)
		          END)
		  )
		ORDER BY s.priority DESC, (s.end_date - s.start_date) ASC, s.id DESC
		LIMIT 1
	`).Scan(
		&t.ID, &t.TemplateCode, &t.TemplateName, &t.Category,
		&t.LayoutMode,
		&t.BgFrom, &t.BgVia, &t.BgTo,
		&t.AccentColor, &t.Ornament,
		&t.GreetingBadge, &t.Headline,
		&t.Subheadline, &t.TickerOverride,
		&t.ShowClock, &t.ShowPromos, &t.ShowBroadcast,
		&t.ShowPaymentBadges, &t.ShowTicker,
		&t.IsDefault, &t.IsActive, &schedName,
	)
	if err == nil {
		return &t, schedName
	}

	// 2. Fallback to default template
	row := r.pool.QueryRow(ctx, `
		SELECT `+cfdTemplateSelectCols+`
		FROM public.t_cfd_template t
		WHERE COALESCE(t.is_active, true) = true
		ORDER BY COALESCE(t.is_default, false) DESC, t.id ASC
		LIMIT 1
	`)
	if defTpl, err := scanCFDTemplate(row); err == nil {
		return &defTpl, ""
	}
	return nil, ""
}

func (r *BackofficeRepository) ListCFDTemplates(ctx context.Context) ([]domain.CFDTemplateRow, error) {
	out := make([]domain.CFDTemplateRow, 0)
	rows, err := r.pool.Query(ctx, `
		SELECT `+cfdTemplateSelectCols+`
		FROM public.t_cfd_template t
		ORDER BY COALESCE(t.is_default, false) DESC, t.id ASC
	`)
	if err != nil {
		return out, err
	}
	defer rows.Close()
	for rows.Next() {
		if t, err := scanCFDTemplate(rows); err == nil {
			out = append(out, t)
		}
	}
	return out, rows.Err()
}

func (r *BackofficeRepository) UpsertCFDTemplate(ctx context.Context, in domain.CFDTemplateRow) (*domain.CFDTemplateRow, error) {
	in.TemplateName = clampUTF8(in.TemplateName, 120)
	if in.TemplateName == "" {
		return nil, fmt.Errorf("nama template wajib diisi")
	}
	if strings.TrimSpace(in.Category) == "" {
		in.Category = "CUSTOM"
	}
	in.Category = clampUTF8(strings.ToUpper(in.Category), 40)
	switch in.LayoutMode {
	case "split_right", "split_left", "cinema_full", "spotlight_center":
	default:
		in.LayoutMode = "split_right"
	}
	if strings.TrimSpace(in.BgFrom) == "" {
		in.BgFrom = "#020617"
	}
	if strings.TrimSpace(in.BgVia) == "" {
		in.BgVia = "#0f172a"
	}
	if strings.TrimSpace(in.BgTo) == "" {
		in.BgTo = "#020617"
	}
	if strings.TrimSpace(in.AccentColor) == "" {
		in.AccentColor = "#6366f1"
	}
	if strings.TrimSpace(in.Ornament) == "" {
		in.Ornament = "none"
	}
	in.GreetingBadge = clampUTF8(in.GreetingBadge, 120)
	in.Headline = clampUTF8(in.Headline, 160)
	in.Subheadline = strings.TrimSpace(in.Subheadline)
	in.TickerOverride = strings.TrimSpace(in.TickerOverride)

	err := database.WithTx(ctx, r.pool, pgx.TxOptions{}, func(tx pgx.Tx) error {
		if in.IsDefault {
			if _, err := tx.Exec(ctx, `UPDATE public.t_cfd_template SET is_default = false WHERE is_default = true`); err != nil {
				return err
			}
		}
		if in.ID > 0 {
			_, err := tx.Exec(ctx, `
				UPDATE public.t_cfd_template
				SET template_name = $2, category = $3, layout_mode = $4,
				    bg_from = $5, bg_via = $6, bg_to = $7, accent_color = $8, ornament = $9,
				    greeting_badge = $10, headline = $11, subheadline = $12, ticker_override = $13,
				    show_clock = $14, show_promos = $15, show_broadcast = $16,
				    show_payment_badges = $17, show_ticker = $18,
				    is_default = $19, is_active = $20, updated_at = NOW()
				WHERE id = $1
			`, in.ID, in.TemplateName, in.Category, in.LayoutMode,
				in.BgFrom, in.BgVia, in.BgTo, in.AccentColor, in.Ornament,
				in.GreetingBadge, in.Headline, in.Subheadline, in.TickerOverride,
				in.ShowClock, in.ShowPromos, in.ShowBroadcast,
				in.ShowPaymentBadges, in.ShowTicker,
				in.IsDefault, in.IsActive)
			return err
		}

		if strings.TrimSpace(in.TemplateCode) == "" {
			in.TemplateCode = fmt.Sprintf("%s-%d", slugifyTemplateCode(in.TemplateName), time.Now().Unix()%100000)
		} else {
			in.TemplateCode = clampUTF8(strings.TrimSpace(in.TemplateCode), 64)
		}
		return tx.QueryRow(ctx, `
			INSERT INTO public.t_cfd_template (
				template_code, template_name, category, layout_mode,
				bg_from, bg_via, bg_to, accent_color, ornament,
				greeting_badge, headline, subheadline, ticker_override,
				show_clock, show_promos, show_broadcast, show_payment_badges, show_ticker,
				is_default, is_active, created_at, updated_at
			) VALUES (
				$1, $2, $3, $4,
				$5, $6, $7, $8, $9,
				$10, $11, $12, $13,
				$14, $15, $16, $17, $18,
				$19, $20, NOW(), NOW()
			)
			RETURNING id
		`, in.TemplateCode, in.TemplateName, in.Category, in.LayoutMode,
			in.BgFrom, in.BgVia, in.BgTo, in.AccentColor, in.Ornament,
			in.GreetingBadge, in.Headline, in.Subheadline, in.TickerOverride,
			in.ShowClock, in.ShowPromos, in.ShowBroadcast, in.ShowPaymentBadges, in.ShowTicker,
			in.IsDefault, in.IsActive).Scan(&in.ID)
	})
	return &in, err
}

func (r *BackofficeRepository) SetDefaultCFDTemplate(ctx context.Context, id int64) error {
	return database.WithTx(ctx, r.pool, pgx.TxOptions{}, func(tx pgx.Tx) error {
		if _, err := tx.Exec(ctx, `UPDATE public.t_cfd_template SET is_default = false`); err != nil {
			return err
		}
		_, err := tx.Exec(ctx, `UPDATE public.t_cfd_template SET is_default = true, is_active = true, updated_at = NOW() WHERE id = $1`, id)
		return err
	})
}

func (r *BackofficeRepository) DeleteCFDTemplate(ctx context.Context, id int64) error {
	return database.WithTx(ctx, r.pool, pgx.TxOptions{}, func(tx pgx.Tx) error {
		var total int
		_ = tx.QueryRow(ctx, `SELECT COUNT(*) FROM public.t_cfd_template`).Scan(&total)
		if total <= 1 {
			return fmt.Errorf("minimal harus tersisa 1 template CFD aktif")
		}
		if _, err := tx.Exec(ctx, `DELETE FROM public.t_cfd_template WHERE id = $1`, id); err != nil {
			return err
		}
		var hasDefault bool
		_ = tx.QueryRow(ctx, `SELECT EXISTS(SELECT 1 FROM public.t_cfd_template WHERE is_default = true)`).Scan(&hasDefault)
		if !hasDefault {
			_, _ = tx.Exec(ctx, `UPDATE public.t_cfd_template SET is_default = true WHERE id = (SELECT id FROM public.t_cfd_template ORDER BY id ASC LIMIT 1)`)
		}
		return nil
	})
}

func (r *BackofficeRepository) ListCFDTemplateSchedules(ctx context.Context) ([]domain.CFDTemplateScheduleRow, error) {
	out := make([]domain.CFDTemplateScheduleRow, 0)
	rows, err := r.pool.Query(ctx, `
		SELECT s.id, s.template_id, COALESCE(t.template_name, ''), COALESCE(t.template_code, ''),
		       COALESCE(t.layout_mode, 'split_right'), COALESCE(t.accent_color, '#6366f1'),
		       COALESCE(s.schedule_name, ''),
		       TO_CHAR(s.start_date, 'YYYY-MM-DD'),
		       TO_CHAR(s.end_date, 'YYYY-MM-DD'),
		       COALESCE(TO_CHAR(s.start_time, 'HH24:MI'), ''),
		       COALESCE(TO_CHAR(s.end_time, 'HH24:MI'), ''),
		       COALESCE(s.repeat_yearly, false),
		       COALESCE(s.priority, 10),
		       COALESCE(s.is_active, true)
		FROM public.t_cfd_template_schedule s
		INNER JOIN public.t_cfd_template t ON t.id = s.template_id
		ORDER BY s.is_active DESC, s.priority DESC, TO_CHAR(s.start_date, 'MM-DD') ASC, s.id ASC
	`)
	if err != nil {
		return out, err
	}
	defer rows.Close()
	for rows.Next() {
		var s domain.CFDTemplateScheduleRow
		if rows.Scan(
			&s.ID, &s.TemplateID, &s.TemplateName, &s.TemplateCode,
			&s.LayoutMode, &s.AccentColor,
			&s.ScheduleName, &s.StartDate, &s.EndDate, &s.StartTime, &s.EndTime,
			&s.RepeatYearly, &s.Priority, &s.IsActive,
		) == nil {
			out = append(out, s)
		}
	}
	return out, rows.Err()
}

func (r *BackofficeRepository) UpsertCFDTemplateSchedule(ctx context.Context, in domain.CFDTemplateScheduleRow) (*domain.CFDTemplateScheduleRow, error) {
	in.ScheduleName = clampUTF8(in.ScheduleName, 140)
	in.StartDate = strings.TrimSpace(in.StartDate)
	in.EndDate = strings.TrimSpace(in.EndDate)
	in.StartTime = strings.TrimSpace(in.StartTime)
	in.EndTime = strings.TrimSpace(in.EndTime)
	if in.EndDate == "" {
		in.EndDate = in.StartDate
	}
	if in.Priority <= 0 {
		in.Priority = 10
	}
	if in.ID > 0 {
		_, err := r.pool.Exec(ctx, `
			UPDATE public.t_cfd_template_schedule
			SET template_id = $2, schedule_name = $3,
			    start_date = $4::date, end_date = $5::date,
			    start_time = NULLIF($6, '')::time, end_time = NULLIF($7, '')::time,
			    repeat_yearly = $8, priority = $9, is_active = $10, updated_at = NOW()
			WHERE id = $1
		`, in.ID, in.TemplateID, in.ScheduleName, in.StartDate, in.EndDate, in.StartTime, in.EndTime, in.RepeatYearly, in.Priority, in.IsActive)
		return &in, err
	}
	err := r.pool.QueryRow(ctx, `
		INSERT INTO public.t_cfd_template_schedule (
			template_id, schedule_name, start_date, end_date, start_time, end_time,
			repeat_yearly, priority, is_active, created_at, updated_at
		) VALUES (
			$1, $2, $3::date, $4::date, NULLIF($5, '')::time, NULLIF($6, '')::time,
			$7, $8, $9, NOW(), NOW()
		)
		RETURNING id
	`, in.TemplateID, in.ScheduleName, in.StartDate, in.EndDate, in.StartTime, in.EndTime, in.RepeatYearly, in.Priority, in.IsActive).Scan(&in.ID)
	return &in, err
}

func (r *BackofficeRepository) DeleteCFDTemplateSchedule(ctx context.Context, id int64) error {
	_, err := r.pool.Exec(ctx, `DELETE FROM public.t_cfd_template_schedule WHERE id = $1`, id)
	return err
}

func (r *BackofficeRepository) UpsertCFDAd(ctx context.Context, in domain.CFDAdRow) (*domain.CFDAdRow, error) {
	in.SlotName = clampUTF8(in.SlotName, 255)
	if in.SlotName == "" {
		in.SlotName = "Banner Promo CFD"
	}
	in.MediaURL = strings.TrimSpace(in.MediaURL)
	if in.MediaURL == "" {
		in.MediaURL = "/default-product.svg"
	}
	in.TargetLevel = clampUTF8(in.TargetLevel, 20)
	if in.TargetLevel == "" {
		in.TargetLevel = "ALL"
	}
	in.TargetID = clampUTF8(in.TargetID, 100)
	if in.TargetID == "" {
		in.TargetID = "GLOBAL"
	}
	in.FileName = clampUTF8(in.FileName, 255)
	in.StartDate = strings.TrimSpace(in.StartDate)
	in.EndDate = strings.TrimSpace(in.EndDate)
	in.StartTime = strings.TrimSpace(in.StartTime)
	in.EndTime = strings.TrimSpace(in.EndTime)
	if in.ID > 0 {
		_, err := r.pool.Exec(ctx, `
			UPDATE public.t_cfd_ads
			SET slot_name = $2, target_level = $3, target_id = $4, media_url = $5,
			    is_active = $6, show_idle = $7, show_side = $8, file_name = NULLIF($9, ''),
			    sort_order = CASE WHEN $10 > 0 THEN $10 ELSE sort_order END,
			    start_date = NULLIF($11, '')::date,
			    end_date = NULLIF($12, '')::date,
			    start_time = NULLIF($13, '')::time,
			    end_time = NULLIF($14, '')::time
			WHERE id = $1
		`, in.ID, in.SlotName, in.TargetLevel, in.TargetID, in.MediaURL, in.IsActive, in.ShowIdle, in.ShowSide, in.FileName,
			in.SortOrder, in.StartDate, in.EndDate, in.StartTime, in.EndTime)
		return &in, err
	}
	var nextID int64
	var nextOrder int
	_ = r.pool.QueryRow(ctx, `SELECT COALESCE(MAX(id), 0) + 1, COALESCE(MAX(sort_order), 0) + 1 FROM public.t_cfd_ads`).Scan(&nextID, &nextOrder)
	if in.SortOrder <= 0 {
		in.SortOrder = nextOrder
	}
	_, err := r.pool.Exec(ctx, `
		INSERT INTO public.t_cfd_ads (
			id, tenant_id, slot_name, target_level, target_id, media_url,
			is_active, show_idle, show_side, file_name,
			sort_order, start_date, end_date, start_time, end_time, created_at
		)
		VALUES (
			$1, 1, $2, $3, $4, $5,
			$6, $7, $8, NULLIF($9, ''),
			$10, NULLIF($11, '')::date, NULLIF($12, '')::date, NULLIF($13, '')::time, NULLIF($14, '')::time, NOW()
		)
	`, nextID, in.SlotName, in.TargetLevel, in.TargetID, in.MediaURL,
		in.IsActive, in.ShowIdle, in.ShowSide, in.FileName,
		in.SortOrder, in.StartDate, in.EndDate, in.StartTime, in.EndTime)
	in.ID = nextID
	return &in, err
}

func (r *BackofficeRepository) ReorderCFDAds(ctx context.Context, orderedIDs []int64) error {
	if len(orderedIDs) == 0 {
		return nil
	}
	return database.WithTx(ctx, r.pool, pgx.TxOptions{}, func(tx pgx.Tx) error {
		for idx, id := range orderedIDs {
			if id <= 0 {
				continue
			}
			if _, err := tx.Exec(ctx, `UPDATE public.t_cfd_ads SET sort_order = $2 WHERE id = $1`, id, idx+1); err != nil {
				return err
			}
		}
		return nil
	})
}

func (r *BackofficeRepository) SaveCFDPrefs(ctx context.Context, in domain.CFDPrefsRequest) error {
	interval := in.IdleIntervalSec
	if interval < 2 {
		interval = 2
	}
	if interval > 60 {
		interval = 60
	}
	return database.WithTx(ctx, r.pool, pgx.TxOptions{}, func(tx pgx.Tx) error {
		entries := [][4]string{
			{"global.cfd_idle_interval_sec", strconv.Itoa(interval), "Interval rotasi slide banner CFD (detik)", "global"},
			{"cfd.show_thankyou_qr", strconv.FormatBool(in.ShowThankYouQR), "Tampilkan QR Struk Digital & Rating pada layar Terima Kasih CFD", "cfd"},
			{"cfd.feedback_url", strings.TrimSpace(in.FeedbackBaseURL), "URL kustom survei/rating pelanggan CFD (kosong = bawaan)", "cfd"},
		}
		for _, e := range entries {
			if err := upsertAppConfigTx(ctx, tx, e[0], e[1], e[2], e[3]); err != nil {
				return err
			}
		}
		return nil
	})
}

func (r *BackofficeRepository) SubmitCFDFeedback(ctx context.Context, in domain.CFDFeedbackRow) (*domain.CFDFeedbackRow, error) {
	if in.Rating < 1 || in.Rating > 5 {
		return nil, fmt.Errorf("rating harus antara 1 sampai 5")
	}
	r.ensureFeedbackCRMColumns(ctx)

	kode := clampUTF8(in.KodePenjualan, 64)
	term := clampUTF8(in.TerminalID, 64)
	comment := clampUTF8(in.Comment, 600)
	custName := clampUTF8(in.CustomerName, 75)
	local08, _ := normalizeCRMPhonePair(in.CustomerPhone)

	var out domain.CFDFeedbackRow
	out.KodePenjualan = kode
	out.TerminalID = term
	out.Rating = in.Rating
	out.Comment = comment
	out.CustomerName = custName
	out.CustomerPhone = local08

	if kode != "" {
		err := r.pool.QueryRow(ctx, `
INSERT INTO public.t_cfd_feedback (kode_penjualan, terminal_id, rating, comment, customer_name, customer_phone, created_at)
VALUES ($1, NULLIF($2, ''), $3, NULLIF($4, ''), NULLIF($5, ''), NULLIF($6, ''), NOW())
ON CONFLICT (kode_penjualan) WHERE kode_penjualan IS NOT NULL AND kode_penjualan <> ''
DO UPDATE SET
rating         = EXCLUDED.rating,
comment        = EXCLUDED.comment,
customer_name  = COALESCE(EXCLUDED.customer_name, t_cfd_feedback.customer_name),
customer_phone = COALESCE(EXCLUDED.customer_phone, t_cfd_feedback.customer_phone),
created_at     = NOW()
RETURNING id, TO_CHAR(created_at, 'YYYY-MM-DD HH24:MI')
`, kode, term, in.Rating, comment, custName, local08).Scan(&out.ID, &out.CreatedAt)
		if err != nil {
			return nil, err
		}
	} else {
		err := r.pool.QueryRow(ctx, `
INSERT INTO public.t_cfd_feedback (terminal_id, rating, comment, customer_name, customer_phone, created_at)
VALUES (NULLIF($1, ''), $2, NULLIF($3, ''), NULLIF($4, ''), NULLIF($5, ''), NOW())
RETURNING id, TO_CHAR(created_at, 'YYYY-MM-DD HH24:MI')
`, term, in.Rating, comment, custName, local08).Scan(&out.ID, &out.CreatedAt)
		if err != nil {
			return nil, err
		}
	}

	if local08 != "" {
		if card, mErr := r.ProcessFeedbackAutoMember(ctx, kode, custName, local08); mErr == nil && card != nil {
			out.CustomerID = &card.CustomerID
			out.CustomerName = card.NamaCustomer
			out.CustomerPhone = card.TeleponCustomer
			out.MemberCard = card
		}
	}

	return &out, nil
}

func (r *BackofficeRepository) ListCFDFeedback(ctx context.Context, limit int) (*domain.CFDFeedbackSummary, error) {
	if limit <= 0 || limit > 200 {
		limit = 50
	}
	summary := &domain.CFDFeedbackSummary{
		Items: make([]domain.CFDFeedbackRow, 0),
	}
	_ = r.pool.QueryRow(ctx, `
		SELECT COALESCE(ROUND(AVG(rating)::numeric, 2), 0)::float8, COUNT(*)
		FROM public.t_cfd_feedback
	`).Scan(&summary.AverageRating, &summary.TotalCount)

	rows, err := r.pool.Query(ctx, `
		SELECT id, COALESCE(kode_penjualan, ''), COALESCE(terminal_id, ''), rating, COALESCE(comment, ''),
		       TO_CHAR(created_at, 'YYYY-MM-DD HH24:MI')
		FROM public.t_cfd_feedback
		ORDER BY created_at DESC, id DESC
		LIMIT $1
	`, limit)
	if err != nil {
		return summary, nil
	}
	defer rows.Close()
	for rows.Next() {
		var row domain.CFDFeedbackRow
		if rows.Scan(&row.ID, &row.KodePenjualan, &row.TerminalID, &row.Rating, &row.Comment, &row.CreatedAt) == nil {
			summary.Items = append(summary.Items, row)
		}
	}
	return summary, nil
}

func (r *BackofficeRepository) GetPublicReceipt(ctx context.Context, kodePenjualan string) (*domain.PublicReceiptPayload, error) {
	kode := strings.TrimSpace(kodePenjualan)
	if kode == "" {
		return nil, domain.ErrNotFound
	}
	sale, err := r.salesRepo.GetSaleByCode(ctx, kode)
	if err != nil {
		return nil, err
	}

	cfg, _ := r.GetPOSSettings(ctx)
	storeName := "SYAAMIL STORE"
	storeAddr := ""
	footer := "Terima kasih telah berbelanja!"
	if cfg != nil {
		if strings.TrimSpace(cfg.StoreDisplayName) != "" {
			storeName = cfg.StoreDisplayName
		}
		storeAddr = cfg.StoreAddress
		if strings.TrimSpace(cfg.ReceiptFooter) != "" {
			footer = cfg.ReceiptFooter
		}
	}
	var hwShop, hwAddr, hwLogo, hwFooter string
	if err := r.pool.QueryRow(ctx, `
		SELECT COALESCE(shop_name_header, ''), COALESCE(shop_address_header, ''), COALESCE(logo_url, ''), COALESCE(receipt_footer, '')
		FROM public.t_terminal_setting
		WHERE COALESCE(logo_url, '') <> '' OR COALESCE(shop_name_header, '') <> ''
		ORDER BY updated_at DESC NULLS LAST, setting_id DESC
		LIMIT 1
	`).Scan(&hwShop, &hwAddr, &hwLogo, &hwFooter); err == nil {
		if strings.TrimSpace(hwShop) != "" {
			storeName = hwShop
		}
		if strings.TrimSpace(hwAddr) != "" {
			storeAddr = hwAddr
		}
		if strings.TrimSpace(hwFooter) != "" {
			footer = hwFooter
		}
	}

	items := make([]domain.PublicReceiptItem, 0, len(sale.Items))
	for _, d := range sale.Items {
		name := d.NamaProduk
		if strings.TrimSpace(name) == "" {
			name = d.KodeProduk
		}
		items = append(items, domain.PublicReceiptItem{
			KodeProduk:   d.KodeProduk,
			NamaProduk:   name,
			Qty:          d.Jumlah,
			Harga:        d.Harga,
			DiskonPersen: d.DiskonPersen,
			Total:        d.Total,
		})
	}

	out := &domain.PublicReceiptPayload{
		KodePenjualan: sale.Master.KodePenjualan,
		Tanggal:       sale.Master.Waktu.Format("02 Jan 2006 15:04"),
		StoreName:     storeName,
		StoreAddress:  storeAddr,
		LogoURL:       hwLogo,
		ReceiptFooter: footer,
		Subtotal:      sale.Master.Total,
		Diskon:        sale.Master.Diskon,
		GrandTotal:    sale.Master.GrandTotal,
		Uang:          sale.Master.Uang,
		Kembalian:     sale.Master.Kembalian,
		Items:         items,
	}

	r.ensureFeedbackCRMColumns(ctx)
	var fb domain.CFDFeedbackRow
	var fbCustID *int64
	if err := r.pool.QueryRow(ctx, `
SELECT id, COALESCE(kode_penjualan, ''), COALESCE(terminal_id, ''), rating, COALESCE(comment, ''),
       COALESCE(customer_name, ''), COALESCE(customer_phone, ''), customer_id,
       TO_CHAR(created_at, 'YYYY-MM-DD HH24:MI')
FROM public.t_cfd_feedback
WHERE kode_penjualan = $1
LIMIT 1
`, kode).Scan(&fb.ID, &fb.KodePenjualan, &fb.TerminalID, &fb.Rating, &fb.Comment, &fb.CustomerName, &fb.CustomerPhone, &fbCustID, &fb.CreatedAt); err == nil {
		fb.CustomerID = fbCustID
		out.ExistingFeedback = &fb
		if fb.CustomerName != "" {
			out.CustomerName = fb.CustomerName
		}
		if fb.CustomerPhone != "" {
			out.CustomerPhone = fb.CustomerPhone
		}
		if fbCustID != nil && *fbCustID > 0 {
			if card := r.GetCustomerMemberCardByID(ctx, *fbCustID); card != nil {
				fb.MemberCard = card
				out.MemberCard = card
			}
		}
	}
	// Jika struk sudah tertaut ke customer POS saat checkout, tampilkan nama/telepon & kartu membernya
	if out.MemberCard == nil {
		var linkedCustID int64
		var linkedName, linkedPhone string
		if err := r.pool.QueryRow(ctx, `
SELECT c.customer_id, COALESCE(BTRIM(c.nama_customer), ''), COALESCE(BTRIM(c.telepon_customer), '')
FROM public.t_penjualan_master pm
INNER JOIN public.t_customer c ON UPPER(BTRIM(c.kode_customer)) = UPPER(BTRIM(pm.cust_kode))
WHERE pm.kode_penjualan = $1
LIMIT 1
`, kode).Scan(&linkedCustID, &linkedName, &linkedPhone); err == nil && linkedCustID > 0 {
			if out.CustomerName == "" {
				out.CustomerName = linkedName
			}
			if out.CustomerPhone == "" {
				out.CustomerPhone = linkedPhone
			}
			if card := r.GetCustomerMemberCardByID(ctx, linkedCustID); card != nil {
				out.MemberCard = card
			}
		}
	}

	return out, nil
}

func (r *BackofficeRepository) UpsertCFDTicker(ctx context.Context, in domain.CFDTickerRow) (*domain.CFDTickerRow, error) {
	in.TargetLevel = clampUTF8(in.TargetLevel, 20)
	if in.TargetLevel == "" {
		in.TargetLevel = "ALL"
	}
	in.TargetID = clampUTF8(in.TargetID, 100)
	if in.TargetID == "" {
		in.TargetID = "GLOBAL"
	}
	if in.ID > 0 {
		_, err := r.pool.Exec(ctx, `
			UPDATE public.t_cfd_ticker
			SET message = $2, target_level = $3, target_id = $4, is_active = $5
			WHERE id = $1
		`, in.ID, strings.TrimSpace(in.Message), in.TargetLevel, in.TargetID, in.IsActive)
		return &in, err
	}
	var nextID int64
	_ = r.pool.QueryRow(ctx, `SELECT COALESCE(MAX(id), 0) + 1 FROM public.t_cfd_ticker`).Scan(&nextID)
	_, err := r.pool.Exec(ctx, `
		INSERT INTO public.t_cfd_ticker (id, message, target_level, target_id, is_active, created_at)
		VALUES ($1, $2, $3, $4, $5, NOW())
	`, nextID, strings.TrimSpace(in.Message), in.TargetLevel, in.TargetID, in.IsActive)
	in.ID = nextID
	return &in, err
}

func (r *BackofficeRepository) UpsertBroadcastMsg(ctx context.Context, in domain.BroadcastMsgRow) (*domain.BroadcastMsgRow, error) {
	in.TargetLevel = clampUTF8(in.TargetLevel, 20)
	if in.TargetLevel == "" {
		in.TargetLevel = "ALL"
	}
	in.TargetID = clampUTF8(in.TargetID, 100)
	if in.TargetID == "" {
		in.TargetID = "GLOBAL"
	}
	if in.ID > 0 {
		_, err := r.pool.Exec(ctx, `
			UPDATE public.t_broadcast_msg
			SET message_text = $2, target_level = $3, target_id = $4, is_active = $5
			WHERE id = $1
		`, in.ID, strings.TrimSpace(in.MessageText), in.TargetLevel, in.TargetID, in.IsActive)
		return &in, err
	}
	var nextID int64
	_ = r.pool.QueryRow(ctx, `SELECT COALESCE(MAX(id), 0) + 1 FROM public.t_broadcast_msg`).Scan(&nextID)
	_, err := r.pool.Exec(ctx, `
		INSERT INTO public.t_broadcast_msg (id, tenant_id, target_level, target_id, message_text, start_time, is_active)
		VALUES ($1, 1, $2, $3, $4, NOW(), $5)
	`, nextID, in.TargetLevel, in.TargetID, strings.TrimSpace(in.MessageText), in.IsActive)
	in.ID = nextID
	return &in, err
}

func (r *BackofficeRepository) DeleteCFDAd(ctx context.Context, id int64) error {
	_, err := r.pool.Exec(ctx, `DELETE FROM public.t_cfd_ads WHERE id = $1`, id)
	return err
}

func (r *BackofficeRepository) DeleteCFDTicker(ctx context.Context, id int64) error {
	_, err := r.pool.Exec(ctx, `DELETE FROM public.t_cfd_ticker WHERE id = $1`, id)
	return err
}

func (r *BackofficeRepository) DeleteBroadcastMsg(ctx context.Context, id int64) error {
	_, err := r.pool.Exec(ctx, `DELETE FROM public.t_broadcast_msg WHERE id = $1`, id)
	return err
}
