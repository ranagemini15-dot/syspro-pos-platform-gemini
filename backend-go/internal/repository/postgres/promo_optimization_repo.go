package postgres

import (
	"context"
	"errors"
	"fmt"
	"math"
	"strings"
	"time"

	"syspro-pos/backend/internal/domain"
)

// ListPromoVouchers returns generated unique / single-use vouchers filtered by batch, status, or event.
func (r *BackofficeRepository) ListPromoVouchers(
	ctx context.Context,
	batchCode, status string,
	eventID int64,
) ([]domain.PromoVoucherItem, error) {
	tFilter := domain.EffectiveTenantFilter(ctx)
	bFilter := strings.ToUpper(strings.TrimSpace(batchCode))
	sFilter := strings.ToUpper(strings.TrimSpace(status))

	// Auto-mark expired active vouchers before listing
	_, _ = r.pool.Exec(ctx, `
		UPDATE public.t_promo_voucher
		SET status = 'EXPIRED', updated_at = NOW()
		WHERE status = 'ACTIVE' AND expires_at IS NOT NULL AND expires_at <= NOW()
	`)

	rows, err := r.pool.Query(ctx, `
		SELECT
			v.voucher_id,
			v.tenant_id,
			v.voucher_code,
			v.batch_code,
			COALESCE(v.batch_name, ''),
			v.discount_id,
			v.promotion_id,
			v.event_id,
			COALESCE(e.nama_event, ''),
			COALESCE(v.discount_type, 'percentage'),
			COALESCE(v.discount_value, 0)::float8,
			COALESCE(v.max_discount_amount, 0)::float8,
			COALESCE(v.min_purchase_amount, 0)::float8,
			COALESCE(v.max_uses, 1),
			COALESCE(v.used_count, 0),
			v.expires_at,
			COALESCE(v.recipient_name, ''),
			COALESCE(v.status, 'ACTIVE'),
			v.redeemed_at,
			COALESCE(v.redeemed_by, ''),
			COALESCE(v.redeemed_invoice, ''),
			COALESCE(v.created_by, ''),
			v.created_at
		FROM public.t_promo_voucher v
		LEFT JOIN public.t_event e ON e.event_id = v.event_id
		WHERE ($1::bigint IS NULL OR v.tenant_id = $1)
		  AND ($2 = '' OR UPPER(v.batch_code) = $2)
		  AND ($3 = '' OR UPPER(v.status) = $3)
		  AND ($4::bigint <= 0 OR v.event_id = $4)
		ORDER BY v.voucher_id DESC
		LIMIT 500
	`, tFilter, bFilter, sFilter, eventID)
	if err != nil {
		return nil, fmt.Errorf("list promo vouchers: %w", err)
	}
	defer rows.Close()

	items := make([]domain.PromoVoucherItem, 0)
	for rows.Next() {
		var it domain.PromoVoucherItem
		if err := rows.Scan(
			&it.VoucherID, &it.TenantID, &it.VoucherCode, &it.BatchCode, &it.BatchName,
			&it.DiscountID, &it.PromotionID, &it.EventID, &it.EventName,
			&it.DiscountType, &it.DiscountValue, &it.MaxDiscountAmount, &it.MinPurchaseAmount,
			&it.MaxUses, &it.UsedCount, &it.ExpiresAt, &it.RecipientName, &it.Status,
			&it.RedeemedAt, &it.RedeemedBy, &it.RedeemedInvoice, &it.CreatedBy, &it.CreatedAt,
		); err != nil {
			return nil, fmt.Errorf("scan promo voucher: %w", err)
		}
		items = append(items, it)
	}
	return items, rows.Err()
}

// GeneratePromoVoucherBatch creates N unique, standardized single-use (or multi-use) vouchers in one transaction.
func (r *BackofficeRepository) GeneratePromoVoucherBatch(
	ctx context.Context,
	in domain.PromoVoucherBatchGenerateInput,
	actor string,
) (string, []domain.PromoVoucherItem, error) {
	qty := in.Quantity
	if qty < 1 || qty > 500 {
		return "", nil, fmt.Errorf("%w: jumlah voucher per batch harus antara 1 hingga 500", domain.ErrInvalidInput)
	}
	batchName := strings.TrimSpace(in.BatchName)
	if batchName == "" {
		return "", nil, fmt.Errorf("%w: nama batch voucher wajib diisi", domain.ErrInvalidInput)
	}
	discType := strings.ToLower(strings.TrimSpace(in.DiscountType))
	if discType != "fixed" {
		discType = "percentage"
	}
	if in.DiscountValue <= 0 {
		return "", nil, fmt.Errorf("%w: nilai diskon voucher harus lebih besar dari 0", domain.ErrInvalidInput)
	}
	if discType == "percentage" && in.DiscountValue > 100 {
		return "", nil, fmt.Errorf("%w: persentase diskon voucher maksimal 100%%", domain.ErrInvalidInput)
	}
	maxUses := in.MaxUses
	if maxUses < 1 {
		maxUses = 1
	}

	prefix := strings.ToUpper(strings.TrimSpace(in.Prefix))
	cleanPrefix := strings.Builder{}
	for _, ch := range prefix {
		if (ch >= 'A' && ch <= 'Z') || (ch >= '0' && ch <= '9') || ch == '-' {
			cleanPrefix.WriteRune(ch)
		}
	}
	prefix = strings.Trim(cleanPrefix.String(), "-")
	if prefix == "" {
		prefix = "VCR"
	}
	if len(prefix) > 14 {
		prefix = prefix[:14]
	}

	nowWIB := time.Now().In(wibLocation)
	batchCode := fmt.Sprintf("BCH-%s-%s", nowWIB.Format("20060102"), randomBookingSuffix()[:4])

	var expiresPtr *time.Time
	if expStr := strings.TrimSpace(in.ExpiresAt); expStr != "" {
		if parsed, err := time.ParseInLocation("2006-01-02", expStr, wibLocation); err == nil {
			endOfDay := parsed.Add(23*time.Hour + 59*time.Minute + 59*time.Second)
			expiresPtr = &endOfDay
		} else {
			return "", nil, fmt.Errorf("%w: format tanggal kedaluwarsa harus YYYY-MM-DD", domain.ErrInvalidInput)
		}
	}

	tid := int64(1)
	if wTid := domain.EffectiveTenantWriteID(ctx); wTid != nil && *wTid > 0 {
		tid = *wTid
	}

	tx, err := r.pool.Begin(ctx)
	if err != nil {
		return "", nil, err
	}
	defer func() { _ = tx.Rollback(ctx) }()

	created := make([]domain.PromoVoucherItem, 0, qty)
	for i := 0; i < qty; i++ {
		code := fmt.Sprintf("%s-%s", prefix, randomBookingSuffix())
		var it domain.PromoVoucherItem
		err := tx.QueryRow(ctx, `
			INSERT INTO public.t_promo_voucher (
				tenant_id, voucher_code, batch_code, batch_name,
				discount_id, promotion_id, event_id,
				discount_type, discount_value, max_discount_amount, min_purchase_amount,
				max_uses, used_count, expires_at, recipient_name, status, created_by
			)
			VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, 0, $13, NULLIF($14, ''), 'ACTIVE', $15)
			RETURNING voucher_id, tenant_id, voucher_code, batch_code, batch_name,
			          discount_id, promotion_id, event_id, discount_type,
			          discount_value::float8, max_discount_amount::float8, min_purchase_amount::float8,
			          max_uses, used_count, expires_at, COALESCE(recipient_name, ''), status,
			          COALESCE(created_by, ''), created_at
		`,
			tid, code, batchCode, truncateString(batchName, 150),
			in.DiscountID, in.PromotionID, in.EventID,
			discType, roundCurrency(in.DiscountValue), roundCurrency(in.MaxDiscountAmount), roundCurrency(in.MinPurchaseAmount),
			maxUses, expiresPtr, truncateString(strings.TrimSpace(in.RecipientName), 150), truncateString(actor, 50),
		).Scan(
			&it.VoucherID, &it.TenantID, &it.VoucherCode, &it.BatchCode, &it.BatchName,
			&it.DiscountID, &it.PromotionID, &it.EventID, &it.DiscountType,
			&it.DiscountValue, &it.MaxDiscountAmount, &it.MinPurchaseAmount,
			&it.MaxUses, &it.UsedCount, &it.ExpiresAt, &it.RecipientName, &it.Status,
			&it.CreatedBy, &it.CreatedAt,
		)
		if err != nil {
			return "", nil, fmt.Errorf("insert promo voucher #%d: %w", i+1, err)
		}
		created = append(created, it)
	}

	if err := tx.Commit(ctx); err != nil {
		return "", nil, err
	}
	r.RecordAuditLog(ctx, actor, "INSERT", "t_promo_voucher", batchCode, nil, map[string]any{
		"batch_name": batchName, "quantity": qty, "discount_type": discType, "discount_value": in.DiscountValue,
	}, "", fmt.Sprintf("Generate %d voucher unik batch %s", qty, batchCode))

	return batchCode, created, nil
}

// RevokePromoVoucher marks an unused/active voucher as REVOKED so it can no longer be redeemed at POS.
func (r *BackofficeRepository) RevokePromoVoucher(ctx context.Context, voucherID int64, actor string) error {
	tag, err := r.pool.Exec(ctx, `
		UPDATE public.t_promo_voucher
		SET status = 'REVOKED', updated_at = NOW()
		WHERE voucher_id = $1
		  AND ($2::bigint IS NULL OR tenant_id = $2)
		  AND status = 'ACTIVE'
	`, voucherID, domain.EffectiveTenantFilter(ctx))
	if err != nil {
		return fmt.Errorf("revoke promo voucher: %w", err)
	}
	if tag.RowsAffected() == 0 {
		return domain.ErrNotFound
	}
	r.RecordAuditLog(ctx, actor, "UPDATE", "t_promo_voucher", fmt.Sprintf("%d", voucherID), nil, map[string]any{"status": "REVOKED"}, "", "Cabut (revoke) voucher promo")
	return nil
}

// UpdateEventPaymentStatus updates DP / Pelunasan status for a Wisata Quran / Event package booking.
func (r *BackofficeRepository) UpdateEventPaymentStatus(
	ctx context.Context,
	eventID int64,
	in domain.EventPaymentUpdateInput,
	actor string,
) error {
	st := strings.ToUpper(strings.TrimSpace(in.PaymentStatus))
	switch st {
	case "UNPAID", "DP_PAID", "PAID":
	default:
		return fmt.Errorf("%w: payment_status harus UNPAID, DP_PAID, atau PAID", domain.ErrInvalidInput)
	}
	if in.DPAmount < 0 || in.PaidAmount < 0 {
		return fmt.Errorf("%w: nominal DP / pelunasan tidak boleh negatif", domain.ErrInvalidInput)
	}
	paidAmt := roundCurrency(in.PaidAmount)
	dpAmt := roundCurrency(in.DPAmount)
	if st == "DP_PAID" && paidAmt < dpAmt {
		paidAmt = dpAmt
	}

	tag, err := r.pool.Exec(ctx, `
		UPDATE public.t_event
		SET payment_status = $2,
		    dp_amount      = $3,
		    paid_amount    = $4,
		    payment_notes  = NULLIF($5, ''),
		    updated_by     = $6,
		    updated_at     = NOW()
		WHERE event_id = $1
		  AND ($7::bigint IS NULL OR tenant_id IS NULL OR tenant_id = $7)
	`, eventID, st, dpAmt, paidAmt, strings.TrimSpace(in.PaymentNotes), truncateString(actor, 50), domain.EffectiveTenantFilter(ctx))
	if err != nil {
		return fmt.Errorf("update event payment status: %w", err)
	}
	if tag.RowsAffected() == 0 {
		return domain.ErrNotFound
	}
	r.RecordAuditLog(ctx, actor, "UPDATE", "t_event", fmt.Sprintf("%d", eventID), nil, map[string]any{
		"payment_status": st, "dp_amount": dpAmt, "paid_amount": paidAmt,
	}, "", "Update status DP/pelunasan paket event")
	return nil
}

// GetPromoEventAnalytics computes live ROI across events, Reguler vs VIP tiers, visitor categories,
// discount budgets, and upcoming H-1 / H-3 visit reminders.
func (r *BackofficeRepository) GetPromoEventAnalytics(
	ctx context.Context,
	dateFrom, dateTo string,
) (*domain.PromoEventAnalyticsResult, error) {
	nowWIB := time.Now().In(wibLocation)
	todayStr := nowWIB.Format("2006-01-02")
	fromStr := strings.TrimSpace(dateFrom)
	toStr := strings.TrimSpace(dateTo)
	if fromStr == "" {
		fromStr = nowWIB.AddDate(0, -12, 0).Format("2006-01-02")
	}
	if toStr == "" {
		toStr = nowWIB.AddDate(0, 3, 0).Format("2006-01-02")
	}
	tFilter := domain.EffectiveTenantFilter(ctx)

	res := &domain.PromoEventAnalyticsResult{
		DateFrom:          fromStr,
		DateTo:            toStr,
		TierSummaries:     make([]domain.TierROISummary, 0),
		CategorySummaries: make([]domain.CategoryROISummary, 0),
		TopEvents:         make([]domain.EventROIRow, 0),
		DiscountBudgets:   make([]domain.DiscountBudgetRow, 0),
		UpcomingReminders: make([]domain.UpcomingVisitReminder, 0),
	}

	// 1. Voucher summary counts
	_ = r.pool.QueryRow(ctx, `
		SELECT
			COUNT(*) FILTER (WHERE status = 'ACTIVE' AND (expires_at IS NULL OR expires_at > NOW())),
			COUNT(*) FILTER (WHERE status = 'REDEEMED' OR used_count > 0)
		FROM public.t_promo_voucher
		WHERE ($1::bigint IS NULL OR tenant_id = $1)
	`, tFilter).Scan(&res.ActiveVoucherCount, &res.RedeemedVoucherCount)

	// 2. Top Events ROI (Actual POS revenue vs Estimated Package + DP/Paid status)
	rows, err := r.pool.Query(ctx, `
		WITH sales_by_event AS (
			SELECT
				UPPER(BTRIM(COALESCE(event_code, ''))) AS ev_code,
				COUNT(*)::int AS tx_count,
				COALESCE(SUM(grand_total), 0)::float8 AS actual_rev,
				COALESCE(SUM(diskon), 0)::float8 AS actual_disc
			FROM public.t_penjualan_master
			WHERE COALESCE(status, 'N') <> 'C'
			  AND COALESCE(BTRIM(event_code), '') <> ''
			  AND ($1::bigint IS NULL OR tenant_id IS NULL OR tenant_id = $1)
			GROUP BY UPPER(BTRIM(COALESCE(event_code, '')))
		)
		SELECT
			e.event_id,
			COALESCE(BTRIM(e.kode_event), ''),
			COALESCE(e.nama_event, ''),
			COALESCE(e.event_category, 'WISATA_QURAN'),
			COALESCE(e.booking_tier, 'REGULAR'),
			COALESCE(e.visitor_category_name, ''),
			COALESCE(TO_CHAR(e.event_start_date, 'YYYY-MM-DD'), ''),
			COALESCE(e.visitor_count, 0),
			COALESCE(e.estimated_package_total, 0)::float8,
			COALESCE(se.tx_count, 0),
			COALESCE(se.actual_rev, 0)::float8,
			COALESCE(se.actual_disc, 0)::float8,
			COALESCE(e.event_sls_comm_prctg, 0)::float8,
			COALESCE(e.payment_status, 'UNPAID'),
			COALESCE(e.dp_amount, 0)::float8,
			COALESCE(e.paid_amount, 0)::float8,
			COALESCE(e.payment_notes, '')
		FROM public.t_event e
		LEFT JOIN sales_by_event se
		  ON se.ev_code = UPPER(BTRIM(COALESCE(e.kode_event, '')))
		  OR (COALESCE(BTRIM(e.booking_code), '') <> '' AND se.ev_code = UPPER(BTRIM(e.booking_code)))
		WHERE ($1::bigint IS NULL OR e.tenant_id IS NULL OR e.tenant_id = $1)
		  AND e.event_start_date BETWEEN $2::date AND $3::date
		  AND COALESCE(e.approval_status, 'APPROVED') <> 'REJECTED'
		  AND COALESCE(e.approval_status, 'APPROVED') <> 'CANCELLED'
		ORDER BY COALESCE(se.actual_rev, 0) DESC, e.estimated_package_total DESC, e.event_start_date DESC
		LIMIT 60
	`, tFilter, fromStr, toStr)
	if err != nil {
		return nil, fmt.Errorf("analytics top events: %w", err)
	}
	for rows.Next() {
		var it domain.EventROIRow
		if err := rows.Scan(
			&it.EventID, &it.KodeEvent, &it.NamaEvent, &it.EventCategory, &it.BookingTier,
			&it.VisitorCategoryName, &it.EventStartDate, &it.VisitorCount, &it.EstimatedPackageTotal,
			&it.ActualTransactions, &it.ActualRevenue, &it.ActualDiscount, &it.CommissionPct,
			&it.PaymentStatus, &it.DPAmount, &it.PaidAmount, &it.PaymentNotes,
		); err != nil {
			rows.Close()
			return nil, err
		}
		if it.VisitorCount > 0 && it.ActualRevenue > 0 {
			it.SpendPerPax = math.Round(it.ActualRevenue / float64(it.VisitorCount))
		}
		if it.CommissionPct > 0 && it.ActualRevenue > 0 {
			it.EstimatedCommission = math.Round(it.ActualRevenue * it.CommissionPct / 100.0)
		}
		res.TotalEventRevenue += it.ActualRevenue
		res.TotalDiscountSubsidy += it.ActualDiscount
		res.TotalTransactions += it.ActualTransactions
		res.TotalEstimatedPkg += it.EstimatedPackageTotal
		res.TotalPaidPkg += it.PaidAmount
		res.TopEvents = append(res.TopEvents, it)
	}
	rows.Close()
	if res.TotalDiscountSubsidy > 0 {
		res.PromoROIRatio = math.Round((res.TotalEventRevenue/res.TotalDiscountSubsidy)*10) / 10
	}

	// 3. Reguler vs VIP Tier Summary
	tierRows, err := r.pool.Query(ctx, `
		WITH sales_by_event AS (
			SELECT UPPER(BTRIM(COALESCE(event_code, ''))) AS ev_code,
			       COUNT(*)::int AS tx_count,
			       COALESCE(SUM(grand_total), 0)::float8 AS actual_rev
			FROM public.t_penjualan_master
			WHERE COALESCE(status, 'N') <> 'C' AND COALESCE(BTRIM(event_code), '') <> ''
			GROUP BY 1
		)
		SELECT
			COALESCE(NULLIF(BTRIM(e.booking_tier), ''), 'REGULAR') AS tier,
			COUNT(*)::int,
			COALESCE(SUM(e.visitor_count), 0)::int,
			COALESCE(SUM(e.estimated_package_total), 0)::float8,
			COALESCE(SUM(COALESCE(se.tx_count, 0)), 0)::int,
			COALESCE(SUM(COALESCE(se.actual_rev, 0)), 0)::float8
		FROM public.t_event e
		LEFT JOIN sales_by_event se ON se.ev_code = UPPER(BTRIM(COALESCE(e.kode_event, '')))
		WHERE ($1::bigint IS NULL OR e.tenant_id IS NULL OR e.tenant_id = $1)
		  AND e.event_category IN ('WISATA_QURAN', 'KUNJUNGAN')
		  AND e.event_start_date BETWEEN $2::date AND $3::date
		  AND COALESCE(e.approval_status, 'APPROVED') = 'APPROVED'
		  AND COALESCE(e.is_active, true) = true
		GROUP BY 1
		ORDER BY 1 ASC
	`, tFilter, fromStr, toStr)
	if err == nil {
		for tierRows.Next() {
			var ts domain.TierROISummary
			if tierRows.Scan(&ts.BookingTier, &ts.EventCount, &ts.TotalPax, &ts.EstimatedTotal, &ts.ActualTxCount, &ts.ActualRevenue) == nil {
				if ts.EventCount > 0 {
					ts.AvgPerEvent = math.Round((ts.ActualRevenue + ts.EstimatedTotal) / float64(ts.EventCount))
				}
				res.TierSummaries = append(res.TierSummaries, ts)
			}
		}
		tierRows.Close()
	}

	// 4. Visitor Category Summary (13 master categories)
	catRows, err := r.pool.Query(ctx, `
		WITH sales_by_event AS (
			SELECT UPPER(BTRIM(COALESCE(event_code, ''))) AS ev_code,
			       COALESCE(SUM(grand_total), 0)::float8 AS actual_rev
			FROM public.t_penjualan_master
			WHERE COALESCE(status, 'N') <> 'C' AND COALESCE(BTRIM(event_code), '') <> ''
			GROUP BY 1
		)
		SELECT
			c.category_id,
			c.category_code,
			c.category_name,
			COALESCE(c.category_group, 'PENDIDIKAN'),
			COUNT(e.event_id)::int,
			COUNT(e.event_id) FILTER (WHERE COALESCE(e.booking_tier, 'REGULAR') <> 'VIP')::int,
			COUNT(e.event_id) FILTER (WHERE COALESCE(e.booking_tier, 'REGULAR') = 'VIP')::int,
			COALESCE(SUM(COALESCE(e.visitor_count, 0)), 0)::int,
			COALESCE(SUM(COALESCE(se.actual_rev, 0)), 0)::float8
		FROM public.t_visitor_group_category c
		LEFT JOIN public.t_event e
		  ON e.visitor_category_id = c.category_id
		 AND e.event_start_date BETWEEN $2::date AND $3::date
		 AND COALESCE(e.approval_status, 'APPROVED') = 'APPROVED'
		 AND COALESCE(e.is_active, true) = true
		 AND ($1::bigint IS NULL OR e.tenant_id IS NULL OR e.tenant_id = $1)
		LEFT JOIN sales_by_event se ON se.ev_code = UPPER(BTRIM(COALESCE(e.kode_event, '')))
		WHERE ($1::bigint IS NULL OR c.tenant_id IS NULL OR c.tenant_id = $1)
		GROUP BY c.category_id, c.category_code, c.category_name, c.category_group, c.sort_order
		ORDER BY COUNT(e.event_id) DESC, c.sort_order ASC
	`, tFilter, fromStr, toStr)
	if err == nil {
		for catRows.Next() {
			var cs domain.CategoryROISummary
			if catRows.Scan(&cs.CategoryID, &cs.CategoryCode, &cs.CategoryName, &cs.CategoryGroup,
				&cs.VisitCount, &cs.RegularCount, &cs.VIPCount, &cs.TotalPax, &cs.ActualRevenue) == nil {
				res.CategorySummaries = append(res.CategorySummaries, cs)
			}
		}
		catRows.Close()
	}

	// 5. Discount Budget & Redemption Utilization
	bRows, err := r.pool.Query(ctx, `
		SELECT
			discount_id,
			discount_name,
			discount_type,
			COALESCE(discount_value, 0)::float8,
			COALESCE(is_active, true),
			max_total_redemptions,
			COALESCE(used_redemptions, 0),
			max_budget_amount::float8,
			COALESCE(used_budget_amount, 0)::float8,
			min_margin_pct::float8
		FROM public.t_discount_rules
		ORDER BY (CASE WHEN max_total_redemptions IS NOT NULL OR max_budget_amount IS NOT NULL OR min_margin_pct IS NOT NULL THEN 0 ELSE 1 END),
		         COALESCE(used_budget_amount, 0) DESC, discount_id DESC
		LIMIT 40
	`)
	if err == nil {
		for bRows.Next() {
			var db domain.DiscountBudgetRow
			if bRows.Scan(&db.DiscountID, &db.DiscountName, &db.DiscountType, &db.DiscountValue, &db.IsActive,
				&db.MaxTotalRedemptions, &db.UsedRedemptions, &db.MaxBudgetAmount, &db.UsedBudgetAmount, &db.MinMarginPct) == nil {
				var util float64
				if db.MaxTotalRedemptions != nil && *db.MaxTotalRedemptions > 0 {
					util = math.Max(util, float64(db.UsedRedemptions)/float64(*db.MaxTotalRedemptions)*100)
				}
				if db.MaxBudgetAmount != nil && *db.MaxBudgetAmount > 0 {
					util = math.Max(util, db.UsedBudgetAmount/(*db.MaxBudgetAmount)*100)
				}
				db.UtilizationPct = math.Min(100, math.Round(util*10)/10)
				res.DiscountBudgets = append(res.DiscountBudgets, db)
			}
		}
		bRows.Close()
	}

	// 6. Upcoming Visit Reminders (H-0 to H-14, highlighting H-1 & H-3 for PIC/GA coordination)
	uRows, err := r.pool.Query(ctx, `
		SELECT
			event_id,
			COALESCE(BTRIM(kode_event), ''),
			COALESCE(nama_event, ''),
			COALESCE(booking_tier, 'REGULAR'),
			TO_CHAR(event_start_date, 'YYYY-MM-DD'),
			(event_start_date - $2::date)::int AS days_until,
			COALESCE(slot_code, ''),
			COALESCE(TO_CHAR(event_start_time, 'HH24:MI'), ''),
			COALESCE(TO_CHAR(event_end_time, 'HH24:MI'), ''),
			COALESCE(visitor_org_name, ''),
			COALESCE(visitor_category_name, ''),
			COALESCE(visitor_contact_name, ''),
			COALESCE(visitor_phone, ''),
			COALESCE(visitor_count, 0),
			COALESCE(vehicle_type, ''),
			COALESCE(vehicle_count, 0),
			COALESCE(estimated_package_total, 0)::float8,
			COALESCE(payment_status, 'UNPAID'),
			COALESCE(paid_amount, 0)::float8,
			(wa_notified_at IS NOT NULL)
		FROM public.t_event
		WHERE ($1::bigint IS NULL OR tenant_id IS NULL OR tenant_id = $1)
		  AND event_category IN ('WISATA_QURAN', 'KUNJUNGAN')
		  AND COALESCE(approval_status, 'APPROVED') IN ('APPROVED', 'PENDING_CONFIRMATION')
		  AND COALESCE(is_active, true) = true
		  AND event_start_date BETWEEN $2::date AND ($2::date + INTERVAL '14 days')
		ORDER BY event_start_date ASC, event_start_time ASC NULLS LAST
		LIMIT 30
	`, tFilter, todayStr)
	if err == nil {
		for uRows.Next() {
			var ur domain.UpcomingVisitReminder
			if uRows.Scan(
				&ur.EventID, &ur.KodeEvent, &ur.NamaEvent, &ur.BookingTier, &ur.EventStartDate,
				&ur.DaysUntil, &ur.SlotCode, &ur.StartTime, &ur.EndTime,
				&ur.VisitorOrgName, &ur.VisitorCategoryName, &ur.VisitorContactName, &ur.VisitorPhone,
				&ur.VisitorCount, &ur.VehicleType, &ur.VehicleCount, &ur.EstimatedTotal,
				&ur.PaymentStatus, &ur.PaidAmount, &ur.WANotified,
			) == nil {
				res.UpcomingReminders = append(res.UpcomingReminders, ur)
			}
		}
		uRows.Close()
	}

	return res, nil
}

// Ensure errors import is used if needed
var _ = errors.Is
