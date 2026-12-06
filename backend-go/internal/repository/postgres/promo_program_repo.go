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

func normalizeActiveDays(days []string) []string {
	valid := map[string]bool{
		"MON": true, "TUE": true, "WED": true, "THU": true, "FRI": true, "SAT": true, "SUN": true,
	}
	seen := make(map[string]bool, 7)
	out := make([]string, 0, 7)
	for _, d := range days {
		code := strings.ToUpper(strings.TrimSpace(d))
		if valid[code] && !seen[code] {
			seen[code] = true
			out = append(out, code)
		}
	}
	if len(out) == 0 {
		return []string{"MON", "TUE", "WED", "THU", "FRI", "SAT", "SUN"}
	}
	return out
}

// GetPOSSalesContext loads Store/Event sales types, active/ongoing t_event rows with PIC (t_sales) &
// aggregated Promos (t_event_promotion + t_promotion), active PIC list, and active promotions/vouchers.
func (r *BackofficeRepository) GetPOSSalesContext(ctx context.Context) (*domain.POSSalesContextResult, error) {
	res := &domain.POSSalesContextResult{
		SalesTypes:   []domain.SalesTypeOption{},
		Events:       []domain.POSEventOption{},
		PICs:         []domain.EventPICOption{},
		ActivePromos: []domain.POSActivePromoOption{},
	}

	// 1. Sales Types from public.t_lookup (category = 'sales_type') — default Store (18)
	stRows, err := r.pool.Query(ctx, `
		SELECT lookup_id, COALESCE(BTRIM(lookup_code), ''), COALESCE(BTRIM(lookup_value), ''), `+sqlBoolExpr("is_active")+`
		FROM public.t_lookup
		WHERE category = 'sales_type' AND `+sqlBoolExpr("is_active")+`
		ORDER BY lookup_id ASC
	`)
	if err == nil {
		for stRows.Next() {
			var opt domain.SalesTypeOption
			if stRows.Scan(&opt.ID, &opt.Code, &opt.Name, &opt.IsActive) == nil {
				lc := strings.ToLower(opt.Code + " " + opt.Name)
				opt.IsEvent = strings.Contains(lc, "event") || strings.Contains(lc, "pameran") || strings.Contains(lc, "exhibition")
				res.SalesTypes = append(res.SalesTypes, opt)
			}
		}
		stRows.Close()
	}
	if len(res.SalesTypes) == 0 {
		res.SalesTypes = []domain.SalesTypeOption{
			{ID: 18, Code: "toko", Name: "Store", IsEvent: false, IsActive: true},
			{ID: 19, Code: "event", Name: "Event", IsEvent: true, IsActive: true},
			{ID: 20, Code: "pameran", Name: "Exhibition / Pameran", IsEvent: true, IsActive: true},
		}
	}

	// 2. Active/ongoing Events today (WIB) — mengurutkan sesi yang sedang LIVE di jam saat ini paling atas
	evRows, err := r.pool.Query(ctx, `
		SELECT
			a.event_id,
			COALESCE(BTRIM(a.kode_event), ''),
			COALESCE(BTRIM(a.nama_event), ''),
			a.event_desc,
			TO_CHAR(a.event_start_date, 'YYYY-MM-DD'),
			TO_CHAR(a.event_end_date, 'YYYY-MM-DD'),
			COALESCE(a.is_all_day, true),
			TO_CHAR(a.event_start_time, 'HH24:MI'),
			TO_CHAR(a.event_end_time, 'HH24:MI'),
			(
				COALESCE(a.is_all_day, true) = true
				OR (
					(a.event_start_time IS NULL OR `+sqlLocalTimeWIB+` >= a.event_start_time)
					AND (a.event_end_time IS NULL OR `+sqlLocalTimeWIB+` <= a.event_end_time)
				)
			) AS is_live_now,
			COALESCE(st.lookup_value, a.event_status, 'Aktif'),
			`+sqlBoolExpr("a.is_current_event")+`,
			a.event_sls_id,
			sl.nama_customer,
			COALESCE(a.event_sls_comm_prctg, 0)::float8,
			ev_promo.promotion_id,
			ev_promo.promotion_name,
			a.event_cst_id,
			ct.kode_customer,
			ct.nama_customer,
			ct.telepon_customer
		FROM public.t_event a
		LEFT JOIN public.t_lookup st ON a.event_stts = st.lookup_id
		LEFT JOIN public.t_sales b ON a.event_sls_id = b.sales_id
		LEFT JOIN public.t_customer sl ON b.customer_id = sl.customer_id
		LEFT JOIN LATERAL (
			SELECT
				MIN(ep.promotion_id)::bigint AS promotion_id,
				NULLIF(STRING_AGG(DISTINCT pr.promotion_name, ', ' ORDER BY pr.promotion_name), '') AS promotion_name
			FROM public.t_event_promotion ep
			INNER JOIN public.t_promotion pr ON pr.promotion_id = ep.promotion_id
			WHERE ep.event_id = a.event_id
			  AND COALESCE(pr.is_active, false) = true
			  AND COALESCE(pr.is_deleted, false) = false
		) ev_promo ON true
		LEFT JOIN public.t_customer ct ON a.event_cst_id = ct.customer_id
		WHERE `+sqlEventActiveStatusCond("a")+`
		  AND (a.event_start_date IS NULL OR a.event_start_date <= `+sqlLocalDateWIB+`)
		  AND COALESCE(a.event_end_date, a.event_start_date) >= `+sqlLocalDateWIB+`
		ORDER BY
			is_live_now DESC,
			`+sqlBoolExpr("a.is_current_event")+` DESC,
			a.event_start_time ASC NULLS FIRST,
			a.event_end_date ASC NULLS LAST,
			a.event_id DESC
		LIMIT 100
	`)
	if err == nil {
		for evRows.Next() {
			var ev domain.POSEventOption
			if evRows.Scan(
				&ev.EventID, &ev.KodeEvent, &ev.NamaEvent, &ev.EventDesc,
				&ev.EventStartDate, &ev.EventEndDate,
				&ev.IsAllDay, &ev.EventStartTime, &ev.EventEndTime, &ev.IsLiveNow,
				&ev.EventStatus, &ev.IsCurrentEvent,
				&ev.EventSalesID, &ev.PICName, &ev.CommPercentage,
				&ev.PromotionID, &ev.PromotionName,
				&ev.EventCustID, &ev.CustKode, &ev.CustName, &ev.CustPhone,
			) == nil {
				res.Events = append(res.Events, ev)
			}
		}
		evRows.Close()
	}

	// 3. Active PIC Event options (from public.t_sales -> public.t_customer)
	picRows, err := r.pool.Query(ctx, `
		SELECT
			s.sales_id,
			s.customer_id,
			COALESCE(c.kode_customer, ''),
			COALESCE(c.nama_customer, ''),
			COALESCE(NULLIF(BTRIM(s.pic_type), ''), 'KARYAWAN'),
			COALESCE(s.default_commission_pct, 0)::float8,
			s.assigned_area,
			s.organization_name,
			COALESCE(NULLIF(BTRIM(s.payout_method), ''), 'TRANSFER'),
			COALESCE(NULLIF(BTRIM(s.phone), ''), NULLIF(BTRIM(c.telepon_customer), ''))
		FROM public.t_sales s
		INNER JOIN public.t_customer c ON c.customer_id = s.customer_id
		WHERE `+sqlBoolExpr("s.is_active")+`
		ORDER BY c.nama_customer ASC
		LIMIT 200
	`)
	if err == nil {
		for picRows.Next() {
			var pic domain.EventPICOption
			if picRows.Scan(
				&pic.SalesID, &pic.CustomerID, &pic.KodeCustomer,
				&pic.NamaPIC, &pic.PICType, &pic.DefaultCommPct, &pic.AssignedArea,
				&pic.OrganizationName, &pic.PayoutMethod, &pic.Phone,
			) == nil {
				res.PICs = append(res.PICs, pic)
			}
		}
		picRows.Close()
	}

	// 4. Active Promotions & Discount Rules (t_discount_rules + t_promo)
	if drRows, drErr := r.pool.Query(ctx, `
		SELECT discount_id, COALESCE(BTRIM(discount_code), ''), COALESCE(discount_name, ''),
		       COALESCE(discount_type, 'percentage'), COALESCE(discount_value, 0)::float8,
		       COALESCE(customer_group, 'all')
		FROM public.t_discount_rules
		WHERE `+sqlBoolExpr("is_active")+`
		ORDER BY discount_id DESC
		LIMIT 30
	`); drErr == nil {
		for drRows.Next() {
			var p domain.POSActivePromoOption
			p.Source = "t_discount_rules"
			if drRows.Scan(&p.ID, &p.Code, &p.Name, &p.DiscountType, &p.DiscountValue, &p.CustomerGroup) == nil {
				res.ActivePromos = append(res.ActivePromos, p)
			}
		}
		drRows.Close()
	}
	if tpRows, tpErr := r.pool.Query(ctx, `
		SELECT promo_id, COALESCE(BTRIM(promo_code), ''), COALESCE(promo_name, ''),
		       COALESCE(discount_type, 'percentage'), COALESCE(discount_value, 0)::float8
		FROM public.t_promo
		WHERE `+sqlBoolExpr("is_active")+`
		ORDER BY promo_id DESC
		LIMIT 30
	`); tpErr == nil {
		for tpRows.Next() {
			var p domain.POSActivePromoOption
			p.Source = "t_promo"
			if tpRows.Scan(&p.ID, &p.Code, &p.Name, &p.DiscountType, &p.DiscountValue) == nil {
				res.ActivePromos = append(res.ActivePromos, p)
			}
		}
		tpRows.Close()
	}

	return res, nil
}

// CheckAndActivateEventSessions ports "Cek Sesi Event" from frmPenjualanPameran.vb (WIB consistent).
func (r *BackofficeRepository) CheckAndActivateEventSessions(ctx context.Context) (int64, error) {
	tag, err := r.pool.Exec(ctx, `
		UPDATE public.t_event
		SET is_current_event = TRUE,
		    is_active = TRUE,
		    event_status = 'Aktif',
		    updated_at = NOW()
		WHERE LOWER(COALESCE(event_status, '')) = 'perencanaan'
		  AND event_start_date <= `+sqlLocalDateWIB+`
		  AND COALESCE(event_end_date, event_start_date) >= `+sqlLocalDateWIB+`
		  AND event_closed_at IS NULL
		  AND COALESCE(is_current_event, false) = false
	`)
	if err != nil {
		return 0, fmt.Errorf("check event sessions: %w", err)
	}
	return tag.RowsAffected(), nil
}

// ListPromotionPrograms loads all non-deleted promotions from t_promotion + t_promotion_type +
// t_promotion_benefits + target relations.
func (r *BackofficeRepository) ListPromotionPrograms(ctx context.Context) ([]domain.PromotionProgramRow, []domain.PromotionTypeOption, error) {
	types := make([]domain.PromotionTypeOption, 0)
	if tRows, tErr := r.pool.Query(ctx, `SELECT promotion_type_id, COALESCE(promotion_type_name, '') FROM public.t_promotion_type ORDER BY promotion_type_id ASC`); tErr == nil {
		for tRows.Next() {
			var pt domain.PromotionTypeOption
			if tRows.Scan(&pt.PromotionTypeID, &pt.PromotionTypeName) == nil {
				types = append(types, pt)
			}
		}
		tRows.Close()
	}

	rows, err := r.pool.Query(ctx, `
		SELECT
			p.promotion_id,
			COALESCE(p.promotion_name, ''),
			p.description,
			COALESCE(p.promotion_type_id, 1),
			COALESCE(pt.promotion_type_name, 'Promo Produk'),
			COALESCE(TO_CHAR(p.start_date, 'YYYY-MM-DD'), ''),
			COALESCE(TO_CHAR(p.end_date, 'YYYY-MM-DD'), ''),
			COALESCE(p.active_days, '["MON","TUE","WED","THU","FRI","SAT","SUN"]'::jsonb),
			TO_CHAR(p.start_time, 'HH24:MI:SS'),
			TO_CHAR(p.end_time, 'HH24:MI:SS'),
			COALESCE(p.is_active, false),
			COALESCE(p.print_di_nota, false),
			COALESCE(pb.benefit_type, 'discount'),
			pb.discount_id,
			dr.discount_name,
			COALESCE(pb.discount_percentage, 0)::float8,
			COALESCE(pb.discount_fixed_amount, 0)::float8,
			COALESCE(pb.cashback_amount, 0)::float8,
			pb.bogo_product_id,
			bp.nama_produk,
			COALESCE(pb.min_purchase_amount, 0)::float8,
			COALESCE(pb.max_discount_amount, 0)::float8,
			pb.remarks,
			COALESCE((SELECT ARRAY_AGG(DISTINCT pp.product_id) FROM public.t_promotion_products pp WHERE pp.promotion_id = p.promotion_id), ARRAY[]::varchar[]),
			COALESCE((SELECT ARRAY_AGG(DISTINCT pc.customer_id) FROM public.t_promotion_customers pc WHERE pc.promotion_id = p.promotion_id), ARRAY[]::varchar[]),
			COALESCE((SELECT ARRAY_AGG(DISTINCT pa.location_code) FROM public.t_promotion_assignment pa WHERE pa.kode_pameran = p.promotion_id), ARRAY[]::varchar[]),
			COALESCE((
				SELECT ARRAY_AGG(DISTINCT COALESCE(NULLIF(BTRIM(ep.event_code), ''), e.kode_event))
				FROM public.t_event_promotion ep
				LEFT JOIN public.t_event e ON e.event_id = ep.event_id
				WHERE ep.promotion_id = p.promotion_id
				  AND COALESCE(NULLIF(BTRIM(ep.event_code), ''), e.kode_event) IS NOT NULL
			), ARRAY[]::varchar[]),
			COALESCE(p.is_public_published, false),
			COALESCE(p.show_on_cfd, false),
			p.public_badge,
			p.public_summary,
			p.public_banner_url,
			p.public_cta_label
		FROM public.t_promotion p
		LEFT JOIN public.t_promotion_type pt ON pt.promotion_type_id = p.promotion_type_id
		LEFT JOIN LATERAL (
			SELECT * FROM public.t_promotion_benefits b WHERE b.promotion_id = p.promotion_id ORDER BY b.benefit_id ASC LIMIT 1
		) pb ON true
		LEFT JOIN public.t_discount_rules dr ON dr.discount_id = pb.discount_id
		LEFT JOIN public.t_produk bp ON bp.kode_produk = pb.bogo_product_id
		WHERE COALESCE(p.is_deleted, false) = false
		ORDER BY p.promotion_id DESC
		LIMIT 150
	`)
	if err != nil {
		return nil, types, fmt.Errorf("list promotion programs: %w", err)
	}
	defer rows.Close()

	out := make([]domain.PromotionProgramRow, 0)
	for rows.Next() {
		var row domain.PromotionProgramRow
		var activeDaysRaw []byte
		if err := rows.Scan(
			&row.PromotionID, &row.PromotionName, &row.Description,
			&row.PromotionTypeID, &row.PromotionTypeName,
			&row.StartDate, &row.EndDate, &activeDaysRaw, &row.StartTime, &row.EndTime,
			&row.IsActive, &row.PrintDiNota,
			&row.BenefitType, &row.DiscountID, &row.DiscountName,
			&row.DiscountPercentage, &row.DiscountFixedAmount, &row.CashbackAmount,
			&row.BogoProductID, &row.BogoProductName,
			&row.MinPurchaseAmount, &row.MaxDiscountAmount, &row.Remarks,
			&row.ProductIDs, &row.CustomerTargets, &row.LocationCodes, &row.EventCodes,
			&row.IsPublicPublished, &row.ShowOnCFD, &row.PublicBadge, &row.PublicSummary, &row.PublicBannerURL, &row.PublicCTALabel,
		); err != nil {
			return nil, types, err
		}
		if len(activeDaysRaw) > 0 {
			_ = json.Unmarshal(activeDaysRaw, &row.ActiveDays)
		}
		if len(row.ActiveDays) == 0 {
			row.ActiveDays = []string{"MON", "TUE", "WED", "THU", "FRI", "SAT", "SUN"}
		}
		out = append(out, row)
	}
	return out, types, rows.Err()
}

// UpsertPromotionProgram atomically persists a Bottom-Up Modular promotion scheme.
func (r *BackofficeRepository) UpsertPromotionProgram(ctx context.Context, in domain.PromotionProgramUpsertInput, actor string) (*domain.PromotionProgramRow, error) {
	name := strings.TrimSpace(in.PromotionName)
	if name == "" {
		return nil, fmt.Errorf("%w: promotion_name wajib diisi", domain.ErrInvalidInput)
	}
	startDate := strings.TrimSpace(in.StartDate)
	if startDate == "" {
		return nil, fmt.Errorf("%w: start_date wajib diisi", domain.ErrInvalidInput)
	}
	endDate := strings.TrimSpace(in.EndDate)
	startTime := strings.TrimSpace(in.StartTime)
	endTime := strings.TrimSpace(in.EndTime)

	activeDays := normalizeActiveDays(in.ActiveDays)
	activeDaysJSON, _ := json.Marshal(activeDays)

	promoTypeID := in.PromotionTypeID
	if promoTypeID <= 0 {
		promoTypeID = 1
	}
	benefitType := strings.ToLower(strings.TrimSpace(in.BenefitType))
	switch benefitType {
	case "discount", "cashback", "bogo", "free_shipping", "voucher":
	default:
		benefitType = "discount"
	}
	benefitTypeID := 1
	switch benefitType {
	case "cashback":
		benefitTypeID = 2
	case "bogo":
		benefitTypeID = 3
	case "free_shipping":
		benefitTypeID = 4
	case "voucher":
		benefitTypeID = 5
	}

	var linkedDiscountID *int64
	if (benefitType == "discount" || benefitType == "bogo") && in.DiscountID != nil && *in.DiscountID > 0 {
		idCopy := *in.DiscountID
		linkedDiscountID = &idCopy
	}

	var savedID int64
	err := database.WithTx(ctx, r.pool, pgx.TxOptions{}, func(tx pgx.Tx) error {
		if in.PromotionID > 0 {
			savedID = in.PromotionID
			tag, err := tx.Exec(ctx, `
				UPDATE public.t_promotion
				SET promotion_name = $2,
				    description = NULLIF($3, ''),
				    promotion_type_id = $4,
				    start_date = $5::date,
				    end_date = NULLIF($6, '')::date,
				    active_days = $7::jsonb,
				    start_time = NULLIF($8, '')::time,
				    end_time = NULLIF($9, '')::time,
				    is_active = $10,
				    print_di_nota = $11,
				    is_public_published = $12,
				    show_on_cfd = $13,
				    public_badge = NULLIF($14, ''),
				    public_summary = NULLIF($15, ''),
				    public_banner_url = NULLIF($16, ''),
				    public_cta_label = NULLIF($17, ''),
				    updated_by = $18,
				    updated_at = NOW()
				WHERE promotion_id = $1
			`, in.PromotionID, truncateString(name, 150), strings.TrimSpace(in.Description), promoTypeID,
				startDate, endDate, string(activeDaysJSON), startTime, endTime,
				in.IsActive, in.PrintDiNota,
				in.IsPublicPublished, in.ShowOnCFD, truncateString(strings.TrimSpace(in.PublicBadge), 60),
				strings.TrimSpace(in.PublicSummary), strings.TrimSpace(in.PublicBannerURL),
				truncateString(strings.TrimSpace(in.PublicCTALabel), 80),
				truncateString(actor, 50))
			if err != nil {
				return fmt.Errorf("update t_promotion: %w", err)
			}
			if tag.RowsAffected() == 0 {
				return domain.ErrNotFound
			}
		} else {
			if err := tx.QueryRow(ctx, `
				INSERT INTO public.t_promotion (
					promotion_name, description, promotion_type_id,
					start_date, end_date, active_days, start_time, end_time,
					is_active, print_di_nota,
					is_public_published, show_on_cfd, public_badge, public_summary, public_banner_url, public_cta_label,
					is_deleted, created_by, created_at, updated_by, updated_at
				)
				VALUES (
					$1, NULLIF($2, ''), $3,
					$4::date, NULLIF($5, '')::date, $6::jsonb, NULLIF($7, '')::time, NULLIF($8, '')::time,
					$9, $10,
					$11, $12, NULLIF($13, ''), NULLIF($14, ''), NULLIF($15, ''), NULLIF($16, ''),
					false, $17, NOW(), $17, NOW()
				)
				RETURNING promotion_id
			`, truncateString(name, 150), strings.TrimSpace(in.Description), promoTypeID,
				startDate, endDate, string(activeDaysJSON), startTime, endTime,
				in.IsActive, in.PrintDiNota,
				in.IsPublicPublished, in.ShowOnCFD, truncateString(strings.TrimSpace(in.PublicBadge), 60),
				strings.TrimSpace(in.PublicSummary), strings.TrimSpace(in.PublicBannerURL),
				truncateString(strings.TrimSpace(in.PublicCTALabel), 80),
				truncateString(actor, 50)).Scan(&savedID); err != nil {
				return fmt.Errorf("insert t_promotion: %w", err)
			}
		}

		_, _ = tx.Exec(ctx, `DELETE FROM public.t_promotion_benefits WHERE promotion_id = $1`, savedID)
		if _, err := tx.Exec(ctx, `
			INSERT INTO public.t_promotion_benefits (
				promotion_id, benefit_type_id, benefit_type, discount_id,
				discount_percentage, discount_fixed_amount, cashback_amount,
				bogo_product_id, min_purchase_amount, max_discount_amount,
				remarks, created_by, created_at, updated_by, updated_at
			)
			VALUES ($1, $2, $3, $4, $5, $6, $7, NULLIF($8, ''), $9, $10, NULLIF($11, ''), $12, NOW(), $12, NOW())
		`, savedID, benefitTypeID, benefitType, linkedDiscountID,
			in.DiscountPercentage, in.DiscountFixedAmount, in.CashbackAmount,
			strings.TrimSpace(in.BogoProductID), in.MinPurchaseAmount, in.MaxDiscountAmount,
			strings.TrimSpace(in.Remarks), truncateString(actor, 50)); err != nil {
			return fmt.Errorf("insert t_promotion_benefits: %w", err)
		}

		_, _ = tx.Exec(ctx, `DELETE FROM public.t_promotion_products WHERE promotion_id = $1`, savedID)
		for _, pid := range in.ProductIDs {
			clean := strings.TrimSpace(pid)
			if clean == "" {
				continue
			}
			if _, err := tx.Exec(ctx, `
				INSERT INTO public.t_promotion_products (promotion_id, product_id, created_by, created_at)
				VALUES ($1, $2, $3, NOW())
			`, savedID, clean, truncateString(actor, 50)); err != nil {
				return fmt.Errorf("insert t_promotion_products (%s): %w", clean, err)
			}
		}

		_, _ = tx.Exec(ctx, `DELETE FROM public.t_promotion_customers WHERE promotion_id = $1`, savedID)
		for _, cid := range in.CustomerTargets {
			clean := strings.TrimSpace(cid)
			if clean == "" {
				continue
			}
			if _, err := tx.Exec(ctx, `
				INSERT INTO public.t_promotion_customers (promotion_id, customer_id, created_by, created_at)
				VALUES ($1, $2, $3, NOW())
			`, savedID, clean, truncateString(actor, 50)); err != nil {
				return fmt.Errorf("insert t_promotion_customers (%s): %w", clean, err)
			}
		}

		_, _ = tx.Exec(ctx, `DELETE FROM public.t_promotion_assignment WHERE kode_pameran = $1`, savedID)
		for _, loc := range in.LocationCodes {
			clean := strings.TrimSpace(loc)
			if clean == "" {
				continue
			}
			if _, err := tx.Exec(ctx, `
				INSERT INTO public.t_promotion_assignment (kode_pameran, location_code, created_at)
				VALUES ($1, $2, NOW())
			`, savedID, clean); err != nil {
				return fmt.Errorf("insert t_promotion_assignment (%s): %w", clean, err)
			}
		}

		prevEventCodes := make(map[string]struct{})
		if prevRows, err := tx.Query(ctx, `SELECT LOWER(BTRIM(event_code)) FROM public.t_event_promotion WHERE promotion_id = $1`, savedID); err == nil {
			for prevRows.Next() {
				var ec string
				if prevRows.Scan(&ec) == nil && ec != "" {
					prevEventCodes[ec] = struct{}{}
				}
			}
			prevRows.Close()
		}

		_, _ = tx.Exec(ctx, `DELETE FROM public.t_event_promotion WHERE promotion_id = $1`, savedID)
		for _, ec := range in.EventCodes {
			clean := strings.TrimSpace(ec)
			if clean == "" {
				continue
			}
			var eventID int64
			var isOngoing bool
			err := tx.QueryRow(ctx, `
				SELECT event_id, `+sqlEventOngoingExpr+`
				FROM public.t_event
				WHERE LOWER(BTRIM(kode_event)) = LOWER($1)
				LIMIT 1
			`, clean).Scan(&eventID, &isOngoing)
			if err != nil {
				return fmt.Errorf("%w: event %s tidak ditemukan di master event", domain.ErrInvalidInput, clean)
			}
			_, wasAlreadyLinked := prevEventCodes[strings.ToLower(clean)]
			if !isOngoing && !wasAlreadyLinked {
				return fmt.Errorf("%w: event %s sudah berakhir atau ditutup — hanya event yang masih berlangsung yang dapat dikaitkan ke promo", domain.ErrInvalidInput, clean)
			}
			if _, err := tx.Exec(ctx, `
				INSERT INTO public.t_event_promotion (event_id, event_code, promotion_id, created_by, created_at)
				VALUES ($1, $2, $3, $4, NOW())
				ON CONFLICT (event_id, promotion_id) DO NOTHING
			`, eventID, clean, savedID, truncateString(actor, 50)); err != nil {
				return fmt.Errorf("insert t_event_promotion (%s): %w", clean, err)
			}
		}
		return nil
	})
	if err != nil {
		return nil, err
	}

	items, _, err := r.ListPromotionPrograms(ctx)
	if err != nil {
		return nil, err
	}
	for i := range items {
		if items[i].PromotionID == savedID {
			return &items[i], nil
		}
	}
	return nil, domain.ErrNotFound
}

func (r *BackofficeRepository) SetPromotionProgramActive(ctx context.Context, promoID int64, active bool, actor string) error {
	tag, err := r.pool.Exec(ctx, `
		UPDATE public.t_promotion
		SET is_active = $2, updated_by = $3, updated_at = NOW()
		WHERE promotion_id = $1
	`, promoID, active, truncateString(actor, 50))
	if err != nil {
		return err
	}
	if tag.RowsAffected() == 0 {
		return domain.ErrNotFound
	}
	return nil
}
