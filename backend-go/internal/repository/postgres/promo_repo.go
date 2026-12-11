package postgres

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"strings"
	"time"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"

	"syspro-pos/backend/internal/domain"
)

type PromoRepository struct {
	pool *pgxpool.Pool
}

func NewPromoRepository(pool *pgxpool.Pool) *PromoRepository {
	return &PromoRepository{pool: pool}
}

// var wibLocation = func() *time.Location {
// 	if loc, err := time.LoadLocation("Asia/Jakarta"); err == nil {
// 		return loc
// 	}
// 	return time.FixedZone("WIB", 7*60*60)
// }()

// formatLocalSchedule splits timestamp into WIB (Asia/Jakarta) YYYY-MM-DD, HH:MM:SS, and 3-letter weekday code
// ("MON".."SUN") so PostgreSQL date/time/active_days/event-slot validation is immune to UTC vs WIB drift.
// func formatLocalSchedule(asOf time.Time) (dateStr, timeStr, dayCode string) {
// 	local := asOf.In(wibLocation)
// 	dateStr = local.Format("2006-01-02")
// 	timeStr = local.Format("15:04:05")
// 	dayCode = strings.ToUpper(local.Weekday().String()[:3])
// 	return dateStr, timeStr, dayCode
// }

// FindActiveDiscountRules loads active rules from public.t_discount_rules using Bottom-Up Modular
// 3-path schedule inheritance (README §5):
//  1. Jalur Diskon Mandiri: tidak terikat di t_promotion_benefits -> pakai tanggal/jam nullable di t_discount_rules
//  2. Jalur Promo Mandiri: terikat via t_promotion_benefits.discount_id -> pakai jadwal t_promotion (evergreen, active_days, start/end time, lokasi)
//  3. Jalur Promo Event: terikat di t_event_promotion -> wajib cocok event aktif (is_active = true, belum ditutup/batal)
//     serta berada dalam rentang tanggal & jam sesi t_event (All Day atau event_start_time..event_end_time)
func (r *PromoRepository) FindActiveDiscountRules(
	ctx context.Context,
	asOf time.Time,
	locationCode, eventCode, promoCode string,
) ([]domain.DiscountRule, error) {
	dateStr, timeStr, dayCode := formatLocalSchedule(asOf)
	loc := strings.TrimSpace(locationCode)
	evt := strings.TrimSpace(eventCode)
	code := strings.TrimSpace(promoCode)

	const query = `
		SELECT
			dr.discount_id,
			dr.discount_name,
			dr.discount_type,
			pb.promotion_id,
			matched_ev.event_id,
			COALESCE(dr.discount_value, 0)::float8,
			COALESCE(dr.secondary_discount_value, 0)::float8,
			COALESCE(dr.max_discount_amount, 0)::float8,
			COALESCE(dr.min_purchase_amount, 0)::float8,
			COALESCE(dr.min_quantity, 1),
			dr.max_quantity,
			COALESCE(dr.applies_to, 'all'),
			dr.target_id,
			COALESCE(dr.target_classifications, '[]'::jsonb),
			COALESCE(dr.target_categories, '[]'::jsonb),
			COALESCE(dr.target_product_codes, '[]'::jsonb),
			COALESCE(dr.is_employee_only, false),
			COALESCE(dr.is_first_purchase, false),
			dr.discount_code,
			dr.usage_limit,
			COALESCE(dr.used_count, 0),
			dr.max_total_redemptions,
			COALESCE(dr.used_redemptions, 0),
			dr.max_per_customer,
			dr.max_budget_amount::float8,
			COALESCE(dr.used_budget_amount, 0)::float8,
			dr.min_margin_pct::float8,
			COALESCE(dr.outlet_codes, '[]'::jsonb),
			COALESCE(dr.customer_group, 'all'),
			COALESCE(dr.discount_day, 'all'),
			COALESCE(dr.is_stackable, true),
			COALESCE(dr.priority, 1),
			dr.discount_start_date,
			dr.discount_end_date,
			to_char(dr.discount_start_time, 'HH24:MI:SS'),
			to_char(dr.discount_end_time, 'HH24:MI:SS'),
			COALESCE(dr.excluded_targets, '[]'::jsonb),
			COALESCE(dr.tier2_trigger_type, 'none'),
			COALESCE(dr.tier2_trigger_value, 0)::float8,
			COALESCE(dr.tier2_apply_mode, 'slab'),
			COALESCE(pp_disc.product_ids, ARRAY[]::varchar[]) || COALESCE(pp_promo.product_ids, ARRAY[]::varchar[]) AS linked_products,
COALESCE(pb.bogo_product_id, pb_bogo.bogo_product_id) AS bogo_product_id,
			COALESCE(dr.allowed_payment_rules, '[]'::jsonb)::text,
			COALESCE(dr.excluded_payment_methods, '[]'::jsonb)::text,
			COALESCE(dr.payment_match_mode, 'FULL')
FROM public.t_discount_rules dr
LEFT JOIN public.t_promotion_benefits pb ON pb.discount_id = dr.discount_id
LEFT JOIN public.t_promotion p ON p.promotion_id = pb.promotion_id
LEFT JOIN (
SELECT discount_id, ARRAY_AGG(DISTINCT product_id) AS product_ids
FROM public.t_promotion_products
WHERE discount_id IS NOT NULL
GROUP BY discount_id
) pp_disc ON pp_disc.discount_id = dr.discount_id
LEFT JOIN (
SELECT promotion_id, ARRAY_AGG(DISTINCT product_id) AS product_ids
FROM public.t_promotion_products
WHERE promotion_id IS NOT NULL AND discount_id IS NULL
GROUP BY promotion_id
) pp_promo ON pp_promo.promotion_id = pb.promotion_id
LEFT JOIN (
SELECT DISTINCT ON (promotion_id) promotion_id, bogo_product_id
FROM public.t_promotion_benefits
WHERE benefit_type = 'bogo' AND bogo_product_id IS NOT NULL
ORDER BY promotion_id, benefit_id ASC
) pb_bogo ON pb_bogo.promotion_id = pb.promotion_id
		LEFT JOIN LATERAL (
			SELECT ep.event_id
			FROM public.t_event_promotion ep
			INNER JOIN public.t_event e ON e.event_id = ep.event_id
			WHERE pb.promotion_id IS NOT NULL
			  AND ep.promotion_id = pb.promotion_id
			  AND $5 <> ''
			  AND (
			    LOWER(BTRIM(COALESCE(ep.event_code, ''))) = LOWER($5)
			    OR LOWER(BTRIM(COALESCE(e.kode_event, ''))) = LOWER($5)
			  )
			  AND COALESCE(e.is_active, true) = true
			  AND e.event_closed_at IS NULL
			  AND LOWER(COALESCE(e.event_status, 'Aktif')) NOT IN ('closed', 'selesai', 'batal', 'cancelled', 'nonaktif')
			  AND (e.event_start_date IS NULL OR $1::date >= e.event_start_date)
			  AND (
			    COALESCE(e.event_end_date, e.event_start_date) IS NULL
			    OR $1::date <= COALESCE(e.event_end_date, e.event_start_date)
			  )
			  AND (
			    COALESCE(e.is_all_day, true) = true
			    OR (
			      (e.event_start_time IS NULL OR $2::time >= e.event_start_time)
			      AND (e.event_end_time IS NULL OR $2::time <= e.event_end_time)
			    )
			  )
			ORDER BY ep.event_id ASC
			LIMIT 1
		) matched_ev ON true
		WHERE COALESCE(dr.is_active, false) = true
		  AND (
		    -- Jalur 1: Diskon Mandiri (tidak terikat promo)
		    (
		      pb.benefit_id IS NULL
		      AND (dr.discount_start_date IS NULL OR $1::date >= dr.discount_start_date)
		      AND (dr.discount_end_date IS NULL OR $1::date <= dr.discount_end_date)
		      AND (dr.discount_start_time IS NULL OR $2::time >= dr.discount_start_time)
		      AND (dr.discount_end_time IS NULL OR $2::time <= dr.discount_end_time)
		    )
		    OR
		    -- Jalur 2 & 3: Promo Mandiri / Promo Event (Date & Time-Slot Inheritance)
		    (
		      pb.benefit_id IS NOT NULL
		      AND COALESCE(p.is_active, false) = true
		      AND COALESCE(p.is_deleted, false) = false
		      AND (p.start_date IS NULL OR $1::date >= p.start_date::date)
		      AND (p.end_date IS NULL OR $1::date <= p.end_date::date)
		      AND (
		        p.active_days IS NULL
		        OR jsonb_typeof(p.active_days) <> 'array'
		        OR jsonb_array_length(p.active_days) = 0
		        OR p.active_days ? $3
		      )
		      AND (p.start_time IS NULL OR $2::time >= p.start_time)
		      AND (p.end_time IS NULL OR $2::time <= p.end_time)
		      AND (
		        NOT EXISTS (
		          SELECT 1 FROM public.t_promotion_assignment pa
		          WHERE pa.kode_pameran = p.promotion_id
		        )
		        OR ($4 <> '' AND EXISTS (
		          SELECT 1 FROM public.t_promotion_assignment pa
		          WHERE pa.kode_pameran = p.promotion_id
		            AND LOWER(pa.location_code) = LOWER($4)
		        ))
		      )
		      AND (
		        NOT EXISTS (
		          SELECT 1 FROM public.t_event_promotion ep
		          WHERE ep.promotion_id = p.promotion_id
		        )
		        OR matched_ev.event_id IS NOT NULL
		      )
		    )
		  )
		  AND (
		    dr.discount_code IS NULL
		    OR BTRIM(dr.discount_code) = ''
		    OR ($6 <> '' AND LOWER(BTRIM(dr.discount_code)) = LOWER($6))
		  )
		  AND (dr.max_total_redemptions IS NULL OR dr.max_total_redemptions <= 0 OR COALESCE(dr.used_redemptions, 0) < dr.max_total_redemptions)
		  AND (dr.max_budget_amount IS NULL OR dr.max_budget_amount <= 0 OR COALESCE(dr.used_budget_amount, 0) < dr.max_budget_amount)
		  AND (
		    dr.outlet_codes IS NULL
		    OR jsonb_typeof(dr.outlet_codes) <> 'array'
		    OR jsonb_array_length(dr.outlet_codes) = 0
		    OR ($4 <> '' AND dr.outlet_codes ? $4)
		  )
		ORDER BY COALESCE(dr.priority, 1) ASC, dr.discount_id ASC, COALESCE(pb.benefit_id, 0) ASC
	`

	rows, err := r.pool.Query(ctx, query, dateStr, timeStr, dayCode, loc, evt, code)
	if err != nil {
		return nil, fmt.Errorf("find active discount rules: %w", err)
	}
	defer rows.Close()

	rules := make([]domain.DiscountRule, 0)
	for rows.Next() {
		var rule domain.DiscountRule
		var allowedPayJSON string
		var excludedPayJSON string
		var excludedRaw, outletCodesRaw, targetClassRaw, targetCatRaw, targetProdRaw []byte
		if err := rows.Scan(
			&rule.DiscountID,
			&rule.DiscountName,
			&rule.DiscountType,
			&rule.PromotionID,
			&rule.EventID,
			&rule.DiscountValue,
			&rule.SecondaryDiscountValue,
			&rule.MaxDiscountAmount,
			&rule.MinPurchaseAmount,
			&rule.MinQuantity,
			&rule.MaxQuantity,
			&rule.AppliesTo,
			&rule.TargetID,
			&targetClassRaw,
			&targetCatRaw,
			&targetProdRaw,
			&rule.IsEmployeeOnly,
			&rule.IsFirstPurchase,
			&rule.DiscountCode,
			&rule.UsageLimit,
			&rule.UsedCount,
			&rule.MaxTotalRedemptions,
			&rule.UsedRedemptions,
			&rule.MaxPerCustomer,
			&rule.MaxBudgetAmount,
			&rule.UsedBudgetAmount,
			&rule.MinMarginPct,
			&outletCodesRaw,
			&rule.CustomerGroup,
			&rule.DiscountDay,
			&rule.IsStackable,
			&rule.Priority,
			&rule.StartDate,
			&rule.EndDate,
			&rule.StartTime,
			&rule.EndTime,
			&excludedRaw,
			&rule.Tier2TriggerType,
			&rule.Tier2TriggerValue,
			&rule.Tier2ApplyMode,
			&rule.LinkedProductIDs,
			&rule.BogoProductID,
			&allowedPayJSON,
			&excludedPayJSON,
			&rule.PaymentMatchMode,
		); err != nil {
			return nil, fmt.Errorf("scan discount rule: %w", err)
		}
		if len(excludedRaw) > 0 {
			_ = json.Unmarshal(excludedRaw, &rule.ExcludedTargets)
		}
		if len(outletCodesRaw) > 0 {
			_ = json.Unmarshal(outletCodesRaw, &rule.OutletCodes)
		}
		if len(targetClassRaw) > 0 {
			_ = json.Unmarshal(targetClassRaw, &rule.TargetClassifications)
		}
		if len(targetCatRaw) > 0 {
			_ = json.Unmarshal(targetCatRaw, &rule.TargetCategories)
		}
		if len(targetProdRaw) > 0 {
			_ = json.Unmarshal(targetProdRaw, &rule.TargetProductCodes)
		}
		if strings.TrimSpace(allowedPayJSON) != "" {
			_ = json.Unmarshal([]byte(allowedPayJSON), &rule.AllowedPaymentRules)
		}
		if strings.TrimSpace(excludedPayJSON) != "" {
			_ = json.Unmarshal([]byte(excludedPayJSON), &rule.ExcludedPaymentMethods)
		}
		rules = append(rules, rule)
	}
	if err := rows.Err(); err != nil {
		return nil, fmt.Errorf("iterate discount rules: %w", err)
	}
	return rules, nil
}

// FindActivePromotionBenefits loads active promotion benefits from t_promotion + t_promotion_benefits
// for non-rule benefits (cashback, voucher, free_shipping) and legacy direct discounts/BOGO where
// pb.discount_id IS NULL, honoring evergreen end_date, active_days, start/end_time, location, and
// absolute event status + date + time-slot inheritance (README §5).
func (r *PromoRepository) FindActivePromotionBenefits(
	ctx context.Context,
	asOf time.Time,
	locationCode, eventCode string,
) ([]domain.PromotionBenefit, error) {
	dateStr, timeStr, dayCode := formatLocalSchedule(asOf)
	loc := strings.TrimSpace(locationCode)
	evt := strings.TrimSpace(eventCode)

	const query = `
		SELECT
			p.promotion_id,
			p.promotion_name,
			p.description,
			COALESCE(p.promotion_type_id, 0),
			COALESCE(pt.promotion_type_name, ''),
			COALESCE(p.print_di_nota, false),
			pb.benefit_id,
			pb.benefit_type,
			pb.discount_id,
			matched_ev.event_id,
			COALESCE(pb.discount_percentage, 0)::float8,
			COALESCE(pb.discount_fixed_amount, 0)::float8,
			COALESCE(pb.cashback_amount, 0)::float8,
			pb.bogo_product_id,
			bp.nama_produk,
			COALESCE(bp.harga, 0)::float8,
			COALESCE(pb.min_purchase_amount, 0)::float8,
			COALESCE(pb.max_discount_amount, 0)::float8,
			pb.remarks,
			COALESCE(pp_agg.product_ids, ARRAY[]::varchar[]) AS linked_products,
COALESCE(pc_agg.customer_ids, ARRAY[]::varchar[]) AS linked_customers
FROM public.t_promotion p
INNER JOIN public.t_promotion_benefits pb ON pb.promotion_id = p.promotion_id
LEFT JOIN public.t_promotion_type pt ON pt.promotion_type_id = p.promotion_type_id
LEFT JOIN public.t_produk bp ON bp.kode_produk = pb.bogo_product_id
LEFT JOIN (
SELECT promotion_id, ARRAY_AGG(DISTINCT product_id) AS product_ids
FROM public.t_promotion_products
WHERE promotion_id IS NOT NULL
GROUP BY promotion_id
) pp_agg ON pp_agg.promotion_id = p.promotion_id
LEFT JOIN (
SELECT promotion_id, ARRAY_AGG(DISTINCT customer_id) AS customer_ids
FROM public.t_promotion_customers
WHERE promotion_id IS NOT NULL
GROUP BY promotion_id
) pc_agg ON pc_agg.promotion_id = p.promotion_id
		LEFT JOIN LATERAL (
			SELECT ep.event_id
			FROM public.t_event_promotion ep
			INNER JOIN public.t_event e ON e.event_id = ep.event_id
			WHERE ep.promotion_id = p.promotion_id
			  AND $5 <> ''
			  AND (
			    LOWER(BTRIM(COALESCE(ep.event_code, ''))) = LOWER($5)
			    OR LOWER(BTRIM(COALESCE(e.kode_event, ''))) = LOWER($5)
			  )
			  AND COALESCE(e.is_active, true) = true
			  AND e.event_closed_at IS NULL
			  AND LOWER(COALESCE(e.event_status, 'Aktif')) NOT IN ('closed', 'selesai', 'batal', 'cancelled', 'nonaktif')
			  AND (e.event_start_date IS NULL OR $1::date >= e.event_start_date)
			  AND (
			    COALESCE(e.event_end_date, e.event_start_date) IS NULL
			    OR $1::date <= COALESCE(e.event_end_date, e.event_start_date)
			  )
			  AND (
			    COALESCE(e.is_all_day, true) = true
			    OR (
			      (e.event_start_time IS NULL OR $2::time >= e.event_start_time)
			      AND (e.event_end_time IS NULL OR $2::time <= e.event_end_time)
			    )
			  )
			ORDER BY ep.event_id ASC
			LIMIT 1
		) matched_ev ON true
		WHERE COALESCE(p.is_active, false) = true
		  AND COALESCE(p.is_deleted, false) = false
		  AND (pb.discount_id IS NULL OR LOWER(COALESCE(pb.benefit_type, '')) NOT IN ('discount', 'bogo'))
		  AND (p.start_date IS NULL OR $1::date >= p.start_date::date)
		  AND (p.end_date IS NULL OR $1::date <= p.end_date::date)
		  AND (
		    p.active_days IS NULL
		    OR jsonb_typeof(p.active_days) <> 'array'
		    OR jsonb_array_length(p.active_days) = 0
		    OR p.active_days ? $3
		  )
		  AND (p.start_time IS NULL OR $2::time >= p.start_time)
		  AND (p.end_time IS NULL OR $2::time <= p.end_time)
		  AND (
		    NOT EXISTS (
		      SELECT 1 FROM public.t_promotion_assignment pa
		      WHERE pa.kode_pameran = p.promotion_id
		    )
		    OR ($4 <> '' AND EXISTS (
		      SELECT 1 FROM public.t_promotion_assignment pa
		      WHERE pa.kode_pameran = p.promotion_id
		        AND LOWER(pa.location_code) = LOWER($4)
		    ))
		  )
		  AND (
		    NOT EXISTS (
		      SELECT 1 FROM public.t_event_promotion ep
		      WHERE ep.promotion_id = p.promotion_id
		    )
		    OR matched_ev.event_id IS NOT NULL
		  )
		ORDER BY p.promotion_id ASC, pb.benefit_id ASC
	`

	rows, err := r.pool.Query(ctx, query, dateStr, timeStr, dayCode, loc, evt)
	if err != nil {
		return nil, fmt.Errorf("find active promotion benefits: %w", err)
	}
	defer rows.Close()

	benefits := make([]domain.PromotionBenefit, 0)
	for rows.Next() {
		var b domain.PromotionBenefit
		if err := rows.Scan(
			&b.PromotionID,
			&b.PromotionName,
			&b.Description,
			&b.PromotionTypeID,
			&b.PromotionTypeName,
			&b.PrintDiNota,
			&b.BenefitID,
			&b.BenefitType,
			&b.DiscountID,
			&b.EventID,
			&b.DiscountPercentage,
			&b.DiscountFixedAmount,
			&b.CashbackAmount,
			&b.BogoProductID,
			&b.BogoProductName,
			&b.BogoProductPrice,
			&b.MinPurchaseAmount,
			&b.MaxDiscountAmount,
			&b.Remarks,
			&b.LinkedProductIDs,
			&b.LinkedCustomerIDs,
		); err != nil {
			return nil, fmt.Errorf("scan promotion benefit: %w", err)
		}
		benefits = append(benefits, b)
	}
	if err := rows.Err(); err != nil {
		return nil, fmt.Errorf("iterate promotion benefits: %w", err)
	}
	return benefits, nil
}

// FindActivePromoCodeVoucher looks up a promo voucher code in unique single-use batch vouchers
// (public.t_promo_voucher) first, then falls back to legacy public.t_promotions.
func (r *PromoRepository) FindActivePromoCodeVoucher(ctx context.Context, asOf time.Time, promoCode string) (*domain.PromoCodeVoucher, error) {
	code := strings.TrimSpace(promoCode)
	if code == "" {
		return nil, domain.ErrNotFound
	}
	dateStr, _, _ := formatLocalSchedule(asOf)

	// 1. Check unique / single-use batch voucher table (public.t_promo_voucher)
	var bv domain.PromoCodeVoucher
	var bvExpires *time.Time
	bvErr := r.pool.QueryRow(ctx, `
		SELECT
			COALESCE(promotion_id, voucher_id),
			voucher_code,
			COALESCE(NULLIF(BTRIM(batch_name), ''), 'Voucher ' || batch_code),
			COALESCE(discount_type, 'percentage'),
			COALESCE(discount_value, 0)::float8,
			COALESCE(min_purchase_amount, 0)::float8,
			COALESCE(max_discount_amount, 0)::float8,
			expires_at,
			COALESCE(max_uses, 1)
		FROM public.t_promo_voucher
		WHERE LOWER(BTRIM(voucher_code)) = LOWER($1)
		  AND status = 'ACTIVE'
		  AND COALESCE(used_count, 0) < COALESCE(max_uses, 1)
		  AND (expires_at IS NULL OR expires_at > NOW())
		LIMIT 1
	`, code).Scan(
		&bv.PromotionID,
		&bv.PromotionCode,
		&bv.PromotionName,
		&bv.DiscountType,
		&bv.DiscountValue,
		&bv.MinPurchase,
		&bv.MaxDiscount,
		&bvExpires,
		&bv.MaxUsagePerCustomer,
	)
	if bvErr == nil {
		if bvExpires != nil {
			bv.PromoEndDate = *bvExpires
		}
		return &bv, nil
	}

	const query = `
		SELECT
			promotion_id,
			promotion_code,
			promotion_name,
			COALESCE(discount_type, 'percentage'),
			COALESCE(discount_value, 0)::float8,
			COALESCE(min_purchase, 0)::float8,
			COALESCE(max_discount, 0)::float8,
			promo_start_date,
			promo_end_date,
			membership_id,
			COALESCE(is_employee_only, false),
			COALESCE(max_usage_per_customer, 1)
		FROM public.t_promotions
		WHERE LOWER(BTRIM(promotion_code)) = LOWER($1)
		  AND COALESCE(is_active, false) = true
		  AND (promo_start_date IS NULL OR $2::date >= promo_start_date::date)
		  AND (promo_end_date IS NULL OR $2::date <= promo_end_date::date)
		LIMIT 1
	`

	var v domain.PromoCodeVoucher
	err := r.pool.QueryRow(ctx, query, code, dateStr).Scan(
		&v.PromotionID,
		&v.PromotionCode,
		&v.PromotionName,
		&v.DiscountType,
		&v.DiscountValue,
		&v.MinPurchase,
		&v.MaxDiscount,
		&v.PromoStartDate,
		&v.PromoEndDate,
		&v.MembershipID,
		&v.IsEmployeeOnly,
		&v.MaxUsagePerCustomer,
	)
	if err != nil {
		if errors.Is(err, pgx.ErrNoRows) {
			return nil, domain.ErrNotFound
		}
		return nil, fmt.Errorf("find active promo code voucher: %w", err)
	}
	return &v, nil
}

// GetCustomerValidPurchasedQty sums historical purchased quantities per product for a customer,
// strictly excluding cancelled transactions (COALESCE(status, 'N') <> 'C') per README §5.
func (r *PromoRepository) GetCustomerValidPurchasedQty(ctx context.Context, custKode string, productCodes []string) (map[string]float64, error) {
	out := make(map[string]float64)
	trimmed := strings.TrimSpace(custKode)
	if trimmed == "" || trimmed == "0.00.0000" || len(productCodes) == 0 {
		return out, nil
	}

	// Hanya hitung qty yang benar-benar memakai diskon karyawan (atau transaksi lama tanpa audit log).
	// Baris yang dimenangkan promo produk lebih besar (mis. 50% vs 40%) dan barang complimentary
	// tidak mengurangi kuota 2 pcs diskon karyawan.
	const employeeAwareQuery = `
SELECT d.kode_produk, COALESCE(SUM(d.jumlah), 0)::float8
FROM public.t_penjualan_detail d
INNER JOIN public.t_penjualan_master m ON m.kode_penjualan = d.kode_penjualan
WHERE LOWER(COALESCE(m.cust_kode, '')) = LOWER($1)
  AND COALESCE(BTRIM(m.status), 'N') <> 'C'
  AND COALESCE(d.is_complimentary, false) = false
  AND d.kode_produk = ANY($2::text[])
  AND (
    NOT EXISTS (
      SELECT 1
      FROM public.t_penjualan_discount_log l
      WHERE l.kode_penjualan = d.kode_penjualan
        AND UPPER(COALESCE(l.apply_stage, 'ITEM')) = 'ITEM'
        AND (
          (l.seq_item IS NOT NULL AND l.seq_item = d.seq)
          OR (l.seq_item IS NULL AND LOWER(BTRIM(COALESCE(l.kode_produk, ''))) = LOWER(BTRIM(d.kode_produk)))
        )
    )
    OR EXISTS (
      SELECT 1
      FROM public.t_penjualan_discount_log l
      LEFT JOIN public.t_discount_rules dr ON dr.discount_id = l.discount_id
      WHERE l.kode_penjualan = d.kode_penjualan
        AND UPPER(COALESCE(l.apply_stage, 'ITEM')) = 'ITEM'
        AND (
          (l.seq_item IS NOT NULL AND l.seq_item = d.seq)
          OR (l.seq_item IS NULL AND LOWER(BTRIM(COALESCE(l.kode_produk, ''))) = LOWER(BTRIM(d.kode_produk)))
        )
        AND (
          COALESCE(dr.is_employee_only, false) = true
          OR LOWER(BTRIM(COALESCE(dr.customer_group, ''))) IN ('employee', 'karyawan')
          OR UPPER(COALESCE(l.discount_name, '')) LIKE 'EMPLOYEE_%'
          OR LOWER(COALESCE(l.discount_name, '')) LIKE '%karyawan%'
        )
    )
  )
GROUP BY d.kode_produk
`

	rows, err := r.pool.Query(ctx, employeeAwareQuery, trimmed, productCodes)
	if err != nil {
		// Fallback aman bila skema DB lama belum memiliki t_penjualan_discount_log / is_complimentary.
		const legacyQuery = `
SELECT d.kode_produk, COALESCE(SUM(d.jumlah), 0)::float8
FROM public.t_penjualan_detail d
INNER JOIN public.t_penjualan_master m ON m.kode_penjualan = d.kode_penjualan
WHERE LOWER(COALESCE(m.cust_kode, '')) = LOWER($1)
  AND COALESCE(BTRIM(m.status), 'N') <> 'C'
  AND d.kode_produk = ANY($2::text[])
GROUP BY d.kode_produk
`
		rows, err = r.pool.Query(ctx, legacyQuery, trimmed, productCodes)
		if err != nil {
			return nil, fmt.Errorf("query customer valid purchase history: %w", err)
		}
	}
	defer rows.Close()

	for rows.Next() {
		var code string
		var qty float64
		if err := rows.Scan(&code, &qty); err != nil {
			return nil, err
		}
		out[code] = qty
	}
	return out, rows.Err()
}

// HasCustomerValidPurchase checks whether the customer already has at least one non-cancelled transaction
// (COALESCE(status, 'N') <> 'C') so is_first_purchase rules evaluate accurately (README §5).
func (r *PromoRepository) HasCustomerValidPurchase(ctx context.Context, custKode string) (bool, error) {
	trimmed := strings.TrimSpace(custKode)
	if trimmed == "" || trimmed == "0.00.0000" {
		return false, nil
	}
	var exists bool
	err := r.pool.QueryRow(ctx, `
		SELECT EXISTS (
			SELECT 1
			FROM public.t_penjualan_master m
			WHERE LOWER(COALESCE(m.cust_kode, '')) = LOWER($1)
			  AND COALESCE(BTRIM(m.status), 'N') <> 'C'
		)
	`, trimmed).Scan(&exists)
	if err != nil {
		return false, fmt.Errorf("check customer first purchase: %w", err)
	}
	return exists, nil
}
