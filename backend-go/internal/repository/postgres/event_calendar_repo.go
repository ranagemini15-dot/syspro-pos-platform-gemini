package postgres

import (
	"context"
	"crypto/rand"
	"encoding/json"
	"errors"
	"fmt"
	"log"
	"net/url"
	"strings"
	"time"

	"github.com/jackc/pgx/v5"

	"syspro-pos/backend/internal/database"
	"syspro-pos/backend/internal/domain"
)

func normalizeEventCategory(raw string) string {
	switch strings.ToUpper(strings.TrimSpace(raw)) {
	case domain.EventCategoryWisataQuran, "WISATA QURAN", "WISATA_QURAN_TOUR":
		return domain.EventCategoryWisataQuran
	case domain.EventCategoryPameran, "EXPO", "EXHIBITION":
		return domain.EventCategoryPameran
	case domain.EventCategoryBazaar, "BAZAR":
		return domain.EventCategoryBazaar
	case domain.EventCategoryLainnya, "OTHER":
		return domain.EventCategoryLainnya
	default:
		return domain.EventCategoryKunjungan
	}
}

func normalizeApprovalStatus(raw string) string {
	switch strings.ToUpper(strings.TrimSpace(raw)) {
	case domain.EventApprovalPending, "PENDING":
		return domain.EventApprovalPending
	case domain.EventApprovalWaitingPayment:
		return domain.EventApprovalWaitingPayment
	case domain.EventApprovalPaymentSubmitted:
		return domain.EventApprovalPaymentSubmitted
	case domain.EventApprovalRejected:
		return domain.EventApprovalRejected
	case domain.EventApprovalCancelled, "CANCELED":
		return domain.EventApprovalCancelled
	default:
		return domain.EventApprovalApproved
	}
}

func normalizeWhatsAppDigits(raw string) string {
	var b strings.Builder
	for _, ch := range raw {
		if ch >= '0' && ch <= '9' {
			b.WriteRune(ch)
		}
	}
	d := b.String()
	if d == "" {
		return ""
	}
	if strings.HasPrefix(d, "0") {
		return "62" + d[1:]
	}
	if strings.HasPrefix(d, "8") {
		return "62" + d
	}
	return d
}

const bookingCodeAlphabet = "23456789ABCDEFGHJKLMNPQRSTUVWXYZ"
const publicReservationHoldDuration = 48 * time.Hour

func randomBookingSuffix() string {
	buf := make([]byte, 6)
	if _, err := rand.Read(buf); err != nil {
		return fmt.Sprintf("%06d", time.Now().UnixNano()%1000000)
	}
	var b strings.Builder
	b.Grow(6)
	for _, v := range buf {
		b.WriteByte(bookingCodeAlphabet[int(v)%len(bookingCodeAlphabet)])
	}
	return b.String()
}

func (r *BackofficeRepository) resolvePublicAppBaseURL(ctx context.Context, preferred string) string {
	cleanPref := strings.TrimRight(strings.TrimSpace(preferred), "/")
	if strings.HasPrefix(cleanPref, "https://") || strings.HasPrefix(cleanPref, "http://") {
		return cleanPref
	}
	var cfgVal string
	_ = r.pool.QueryRow(ctx, `
		SELECT COALESCE(BTRIM(config_value), '')
		FROM public.t_app_config
		WHERE config_key IN ('app.public_base_url', 'cfd.feedback_url')
		  AND COALESCE(BTRIM(config_value), '') <> ''
		ORDER BY CASE WHEN config_key = 'app.public_base_url' THEN 0 ELSE 1 END
		LIMIT 1
	`).Scan(&cfgVal)
	if cfgVal != "" {
		if u, err := url.Parse(cfgVal); err == nil && u.Scheme != "" && u.Host != "" {
			return u.Scheme + "://" + u.Host
		}
	}
	return "https://syspropos.sygmacorp.com"
}

func buildPublicReservationStatusURL(baseURL, bookingCode string) string {
	cleanBase := strings.TrimRight(strings.TrimSpace(baseURL), "/")
	if cleanBase == "" {
		cleanBase = "https://syspropos.sygmacorp.com"
	}
	code := strings.TrimSpace(bookingCode)
	code = strings.TrimPrefix(strings.TrimPrefix(code, "reserv-"), "RESERV-")
	return fmt.Sprintf("%s/wisata-quran/reserv-%s", cleanBase, url.PathEscape(code))
}

func (r *BackofficeRepository) resolvePublicTenantID(ctx context.Context, requestedTenantID int64) int64 {
	if requestedTenantID > 0 {
		return requestedTenantID
	}
	var tid int64
	if err := r.pool.QueryRow(ctx, `SELECT tenant_id FROM public.t_org_tenant WHERE COALESCE(is_active, true) = true ORDER BY tenant_id ASC LIMIT 1`).Scan(&tid); err == nil && tid > 0 {
		return tid
	}
	return 1
}

// ListEventSlotTemplates returns configured time slots for an event category (default WISATA_QURAN).
func (r *BackofficeRepository) ListEventSlotTemplates(ctx context.Context, tenantID int64, category string, activeOnly bool) ([]domain.EventSlotTemplate, error) {
	cat := normalizeEventCategory(category)
	if strings.TrimSpace(category) == "" {
		cat = domain.EventCategoryWisataQuran
	}
	var tFilter *int64
	if tenantID > 0 {
		v := tenantID
		tFilter = &v
	} else {
		tFilter = domain.EffectiveTenantFilter(ctx)
	}

	rows, err := r.pool.Query(ctx, `
		SELECT
			slot_id,
			tenant_id,
			event_category,
			slot_code,
			slot_label,
			COALESCE(slot_type, 'REGULAR'),
			TO_CHAR(start_time, 'HH24:MI'),
			TO_CHAR(end_time, 'HH24:MI'),
			COALESCE(min_participants, 30),
			COALESCE(max_participants, 150),
			COALESCE(active_days, '[]'::jsonb),
			COALESCE(is_active, true),
			COALESCE(sort_order, 1)
		FROM public.t_event_slot_template
		WHERE event_category = $1
		  AND ($2::bigint IS NULL OR tenant_id IS NULL OR tenant_id = $2)
		  AND ($3 = false OR COALESCE(is_active, true) = true)
		ORDER BY sort_order ASC, start_time ASC, slot_id ASC
	`, cat, tFilter, activeOnly)
	if err != nil {
		return nil, fmt.Errorf("list event slot templates: %w", err)
	}
	defer rows.Close()

	items := make([]domain.EventSlotTemplate, 0)
	for rows.Next() {
		var s domain.EventSlotTemplate
		var activeDaysRaw []byte
		if err := rows.Scan(
			&s.SlotID, &s.TenantID, &s.EventCategory, &s.SlotCode, &s.SlotLabel,
			&s.SlotType, &s.StartTime, &s.EndTime, &s.MinParticipants, &s.MaxParticipants,
			&activeDaysRaw, &s.IsActive, &s.SortOrder,
		); err != nil {
			return nil, err
		}
		_ = json.Unmarshal(activeDaysRaw, &s.ActiveDays)
		if s.ActiveDays == nil {
			s.ActiveDays = []string{}
		}
		items = append(items, s)
	}
	return items, rows.Err()
}

// UpsertEventSlotTemplate creates or updates a slot template for SPV Event / Admin.
func (r *BackofficeRepository) UpsertEventSlotTemplate(ctx context.Context, in domain.EventSlotTemplateUpsertInput, actor string) (*domain.EventSlotTemplate, error) {
	cat := normalizeEventCategory(in.EventCategory)
	if strings.TrimSpace(in.EventCategory) == "" {
		cat = domain.EventCategoryWisataQuran
	}
	code := strings.ToUpper(strings.TrimSpace(in.SlotCode))
	label := strings.TrimSpace(in.SlotLabel)
	slotType := strings.ToUpper(strings.TrimSpace(in.SlotType))
	if slotType != "NIGHT" {
		slotType = "REGULAR"
	}
	start := strings.TrimSpace(in.StartTime)
	end := strings.TrimSpace(in.EndTime)
	if label == "" || start == "" || end == "" {
		return nil, fmt.Errorf("%w: slot_label, start_time, dan end_time wajib diisi", domain.ErrInvalidInput)
	}
	if end <= start {
		return nil, fmt.Errorf("%w: jam selesai harus lebih besar dari jam mulai", domain.ErrInvalidInput)
	}
	minP := in.MinParticipants
	if minP <= 0 {
		minP = 30
	}
	maxP := in.MaxParticipants
	if maxP <= 0 {
		maxP = 150
	}
	if maxP < minP {
		maxP = minP
	}
	active := true
	if in.IsActive != nil {
		active = *in.IsActive
	}
	sortOrd := in.SortOrder
	if sortOrd <= 0 {
		sortOrd = 1
	}
	// Empty active_days means "inherit global operational_days"
	cleanDays := make([]string, 0, len(in.ActiveDays))
	validDay := map[string]bool{"MON": true, "TUE": true, "WED": true, "THU": true, "FRI": true, "SAT": true, "SUN": true}
	seenDay := map[string]bool{}
	for _, d := range in.ActiveDays {
		u := strings.ToUpper(strings.TrimSpace(d))
		if validDay[u] && !seenDay[u] {
			seenDay[u] = true
			cleanDays = append(cleanDays, u)
		}
	}
	activeDaysJSON, _ := json.Marshal(cleanDays)

	tid := int64(1)
	if wTid := domain.EffectiveTenantWriteID(ctx); wTid != nil && *wTid > 0 {
		tid = *wTid
	} else {
		tid = r.resolvePublicTenantID(ctx, 0)
	}

	// Standardized system-generated slot_code on create when omitted
	if code == "" && in.SlotID == 0 {
		prefix := "SESI"
		if slotType == "NIGHT" {
			prefix = "SESI_MLM"
		}
		for seq := 1; seq <= 500; seq++ {
			cand := fmt.Sprintf("%s_%d", prefix, seq)
			var exists bool
			_ = r.pool.QueryRow(ctx, `
				SELECT EXISTS(
					SELECT 1 FROM public.t_event_slot_template
					WHERE COALESCE(tenant_id, $1) = $1 AND event_category = $2 AND UPPER(slot_code) = $3
				)
			`, tid, cat, cand).Scan(&exists)
			if !exists {
				code = cand
				break
			}
		}
		if code == "" {
			code = fmt.Sprintf("%s_%s", prefix, randomBookingSuffix()[:4])
		}
	}

	var out domain.EventSlotTemplate
	var outDaysRaw []byte
	if in.SlotID > 0 {
		err := r.pool.QueryRow(ctx, `
			UPDATE public.t_event_slot_template
			SET event_category   = $2,
			    slot_code        = COALESCE(NULLIF($3, ''), slot_code),
			    slot_label       = $4,
			    slot_type        = $5,
			    start_time       = $6::time,
			    end_time         = $7::time,
			    min_participants = $8,
			    max_participants = $9,
			    active_days      = $10::jsonb,
			    is_active        = $11,
			    sort_order       = $12,
			    updated_by       = $13,
			    updated_at       = NOW()
			WHERE slot_id = $1
			  AND ($14::bigint IS NULL OR tenant_id IS NULL OR tenant_id = $14)
			RETURNING slot_id, tenant_id, event_category, slot_code, slot_label, COALESCE(slot_type, 'REGULAR'),
			          TO_CHAR(start_time, 'HH24:MI'), TO_CHAR(end_time, 'HH24:MI'),
			          min_participants, max_participants, COALESCE(active_days, '[]'::jsonb), is_active, sort_order
		`, in.SlotID, cat, code, label, slotType, start, end, minP, maxP, string(activeDaysJSON), active, sortOrd, truncateString(actor, 50), domain.EffectiveTenantFilter(ctx)).Scan(
			&out.SlotID, &out.TenantID, &out.EventCategory, &out.SlotCode, &out.SlotLabel, &out.SlotType,
			&out.StartTime, &out.EndTime, &out.MinParticipants, &out.MaxParticipants, &outDaysRaw, &out.IsActive, &out.SortOrder,
		)
		if err != nil {
			if errors.Is(err, pgx.ErrNoRows) {
				return nil, domain.ErrNotFound
			}
			return nil, fmt.Errorf("update event slot template: %w", err)
		}
		_ = json.Unmarshal(outDaysRaw, &out.ActiveDays)
		if out.ActiveDays == nil {
			out.ActiveDays = []string{}
		}
		return &out, nil
	}

	err := r.pool.QueryRow(ctx, `
		INSERT INTO public.t_event_slot_template (
			tenant_id, event_category, slot_code, slot_label, slot_type, start_time, end_time,
			min_participants, max_participants, active_days, is_active, sort_order, created_by, updated_by
		)
		VALUES ($1, $2, $3, $4, $5, $6::time, $7::time, $8, $9, $10::jsonb, $11, $12, $13, $13)
		ON CONFLICT (tenant_id, event_category, slot_code)
		DO UPDATE SET
			slot_label       = EXCLUDED.slot_label,
			slot_type        = EXCLUDED.slot_type,
			start_time       = EXCLUDED.start_time,
			end_time         = EXCLUDED.end_time,
			min_participants = EXCLUDED.min_participants,
			max_participants = EXCLUDED.max_participants,
			active_days      = EXCLUDED.active_days,
			is_active        = EXCLUDED.is_active,
			sort_order       = EXCLUDED.sort_order,
			updated_by       = EXCLUDED.updated_by,
			updated_at       = NOW()
		RETURNING slot_id, tenant_id, event_category, slot_code, slot_label, COALESCE(slot_type, 'REGULAR'),
		          TO_CHAR(start_time, 'HH24:MI'), TO_CHAR(end_time, 'HH24:MI'),
		          min_participants, max_participants, COALESCE(active_days, '[]'::jsonb), is_active, sort_order
	`, tid, cat, code, label, slotType, start, end, minP, maxP, string(activeDaysJSON), active, sortOrd, truncateString(actor, 50)).Scan(
		&out.SlotID, &out.TenantID, &out.EventCategory, &out.SlotCode, &out.SlotLabel, &out.SlotType,
		&out.StartTime, &out.EndTime, &out.MinParticipants, &out.MaxParticipants, &outDaysRaw, &out.IsActive, &out.SortOrder,
	)
	if err != nil {
		return nil, fmt.Errorf("upsert event slot template: %w", err)
	}
	_ = json.Unmarshal(outDaysRaw, &out.ActiveDays)
	if out.ActiveDays == nil {
		out.ActiveDays = []string{}
	}
	return &out, nil
}

func dayInList(dayCode string, list []string) bool {
	for _, d := range list {
		if strings.EqualFold(strings.TrimSpace(d), dayCode) {
			return true
		}
	}
	return false
}

func formatIndonesianDaysList(days []string) string {
	names := map[string]string{
		"MON": "Senin", "TUE": "Selasa", "WED": "Rabu", "THU": "Kamis",
		"FRI": "Jumat", "SAT": "Sabtu", "SUN": "Minggu",
	}
	order := []string{"MON", "TUE", "WED", "THU", "FRI", "SAT", "SUN"}
	out := make([]string, 0, len(days))
	for _, code := range order {
		if dayInList(code, days) {
			out = append(out, names[code])
		}
	}
	if len(out) == 0 {
		return "Rabu, Kamis"
	}
	return strings.Join(out, ", ")
}

// GetPublicWisataQuranCalendar builds the sanitized public monthly calendar for the Wisata Quran landing page.
func (r *BackofficeRepository) GetPublicWisataQuranCalendar(ctx context.Context, tenantID int64, monthYYYYMM string) (*domain.PublicWisataQuranCalendarResult, error) {
	loc := wibLocation
	nowWIB := time.Now().In(loc)
	todayStr := nowWIB.Format("2006-01-02")

	monthStr := strings.TrimSpace(monthYYYYMM)
	if monthStr == "" {
		monthStr = nowWIB.Format("2006-01")
	}
	monthStart, err := time.ParseInLocation("2006-01", monthStr, loc)
	if err != nil {
		return nil, fmt.Errorf("%w: format bulan harus YYYY-MM", domain.ErrInvalidInput)
	}
	monthEnd := monthStart.AddDate(0, 1, -1)

	tid := r.resolvePublicTenantID(ctx, tenantID)
	cmsCfg, _ := r.GetLPCMSConfig(ctx, tid, "wisata-quran")
	minLeadDays := 1
	maxBusParking := 3
	includeUpcomingPromos := true
	operationalDays := []string{"WED", "THU"}
	allowVIPBooking := true
	vipAllowedDays := []string{"MON", "TUE", "WED", "THU", "FRI", "SAT", "SUN"}
	vipMinPax := 10
	vipMaxPax := 150
	vipEarliest := "08:00"
	vipLatest := "21:00"
	vipDesc := ""
	if cmsCfg != nil {
		minLeadDays = cmsCfg.MinLeadDays
		if cmsCfg.MaxBusParkingPerDay > 0 {
			maxBusParking = cmsCfg.MaxBusParkingPerDay
		}
		includeUpcomingPromos = cmsCfg.ShowUpcomingPromos
		if len(cmsCfg.OperationalDays) > 0 {
			operationalDays = cmsCfg.OperationalDays
		}
		allowVIPBooking = cmsCfg.AllowVIPBooking
		if len(cmsCfg.VIPAllowedDays) > 0 {
			vipAllowedDays = cmsCfg.VIPAllowedDays
		}
		if cmsCfg.VIPMinParticipants > 0 {
			vipMinPax = cmsCfg.VIPMinParticipants
		}
		if cmsCfg.VIPMaxParticipants >= vipMinPax {
			vipMaxPax = cmsCfg.VIPMaxParticipants
		}
		if cmsCfg.VIPEarliestTime != "" {
			vipEarliest = cmsCfg.VIPEarliestTime
		}
		if cmsCfg.VIPLatestTime != "" {
			vipLatest = cmsCfg.VIPLatestTime
		}
		vipDesc = cmsCfg.VIPDescription
	}

	// Lazy auto-expire overdue 24h WAITING_PAYMENT bookings so calendar slots & booked stock free up immediately
	_, _ = r.ExpireOverdueEventBookings(ctx)

	slots, err := r.ListEventSlotTemplates(ctx, tid, domain.EventCategoryWisataQuran, true)
	if err != nil {
		return nil, err
	}
	packages, err := r.ListEventPackages(ctx, tid, domain.EventCategoryWisataQuran, true)
	if err != nil {
		packages = []domain.EventPackageItem{}
	}
	blackouts, _ := r.ListEventBlackoutDates(ctx, tid, domain.EventCategoryWisataQuran, monthStart.Format("2006-01-02"), monthEnd.Format("2006-01-02"))
	publicPromos, _ := r.ListPublicPromotions(ctx, includeUpcomingPromos)
	if publicPromos == nil {
		publicPromos = []domain.PublicPromoHighlight{}
	}

	type bookingMark struct {
		date         string
		slotCode     string
		bookingTier  string
		startTime    string
		status       string
		orgMasked    string
		vehicleType  string
		vehicleCount int
	}
	marks := make([]bookingMark, 0)
	rows, err := r.pool.Query(ctx, `
		SELECT
			TO_CHAR(event_start_date, 'YYYY-MM-DD'),
			COALESCE(BTRIM(slot_code), ''),
			COALESCE(booking_tier, 'REGULAR'),
			COALESCE(TO_CHAR(event_start_time, 'HH24:MI'), ''),
			COALESCE(approval_status, 'APPROVED'),
			COALESCE(NULLIF(BTRIM(visitor_org_name), ''), COALESCE(nama_event, '')),
			COALESCE(vehicle_type, ''),
			COALESCE(vehicle_count, 0)
		FROM public.t_event
		WHERE COALESCE(tenant_id, $1) = $1
		  AND event_category = 'WISATA_QURAN'
		  AND event_start_date BETWEEN $2::date AND $3::date
		  AND (
		      (approval_status = 'APPROVED' AND COALESCE(is_active, true) = true)
		      OR (approval_status = 'PENDING_CONFIRMATION' AND (hold_expires_at IS NULL OR hold_expires_at > NOW()))
		      OR (approval_status = 'WAITING_PAYMENT' AND (COALESCE(payment_timer_paused, false) = true OR payment_deadline_at IS NULL OR payment_deadline_at > NOW()))
		      OR (approval_status = 'PAYMENT_SUBMITTED')
		  )
	`, tid, monthStart.Format("2006-01-02"), monthEnd.Format("2006-01-02"))
	if err != nil {
		return nil, fmt.Errorf("query public wisata quran bookings: %w", err)
	}
	for rows.Next() {
		var m bookingMark
		if rows.Scan(&m.date, &m.slotCode, &m.bookingTier, &m.startTime, &m.status, &m.orgMasked, &m.vehicleType, &m.vehicleCount) == nil {
			marks = append(marks, m)
		}
	}
	rows.Close()

	minBookDate := nowWIB.AddDate(0, 0, minLeadDays).Format("2006-01-02")
	nextAvailDate := ""
	nextAvailSlot := ""

	days := make([]domain.PublicCalendarDay, 0, monthEnd.Day())
	for d := monthStart; !d.After(monthEnd); d = d.AddDate(0, 0, 1) {
		dateStr := d.Format("2006-01-02")
		dayCode := strings.ToUpper(d.Weekday().String()[:3])

		// Check whole-day blackout
		isDayBlackout := false
		dayBlackoutReason := ""
		slotBlackout := map[string]string{}
		for _, b := range blackouts {
			if b.BlackoutDate != dateStr {
				continue
			}
			if strings.TrimSpace(b.SlotCode) == "" {
				isDayBlackout = true
				dayBlackoutReason = b.Reason
			} else {
				slotBlackout[strings.ToUpper(strings.TrimSpace(b.SlotCode))] = b.Reason
			}
		}

		// Count booked buses & VIP count for this day
		bookedBuses := 0
		vipBookedCount := 0
		for _, m := range marks {
			if m.date == dateStr && m.status == domain.EventApprovalApproved {
				if strings.EqualFold(m.bookingTier, domain.BookingTierVIP) {
					vipBookedCount++
				}
				vt := strings.ToLower(m.vehicleType)
				if strings.Contains(vt, "bus") || strings.Contains(vt, "bis") {
					bookedBuses += m.vehicleCount
				}
			}
		}

		// Collect active public promo badges for this date
		promoBadges := make([]string, 0)
		for _, pr := range publicPromos {
			if pr.StartDate > dateStr {
				continue
			}
			if pr.EndDate != "" && pr.EndDate < dateStr {
				continue
			}
			dayOK := len(pr.ActiveDays) == 0
			for _, ad := range pr.ActiveDays {
				if strings.EqualFold(ad, dayCode) {
					dayOK = true
					break
				}
			}
			if dayOK {
				badge := strings.TrimSpace(pr.PublicBadge)
				if badge == "" {
					badge = pr.PromotionName
				}
				if len(promoBadges) < 3 {
					promoBadges = append(promoBadges, badge)
				}
			}
		}

		daySlots := make([]domain.PublicCalendarSlotStatus, 0, len(slots))
		for _, sl := range slots {
			// Dynamic operational day check: per-slot active_days overrides global operational_days when non-empty
			effDays := operationalDays
			if len(sl.ActiveDays) > 0 {
				effDays = sl.ActiveDays
			}
			if !dayInList(dayCode, effDays) {
				continue
			}

			st := domain.PublicCalendarSlotStatus{
				SlotCode:        sl.SlotCode,
				SlotLabel:       sl.SlotLabel,
				StartTime:       sl.StartTime,
				EndTime:         sl.EndTime,
				MinParticipants: sl.MinParticipants,
				MaxParticipants: sl.MaxParticipants,
				Status:          domain.PublicSlotAvailable,
			}
			if isDayBlackout {
				st.Status = domain.PublicSlotBlackout
				st.BlackoutReason = dayBlackoutReason
			} else if reason, ok := slotBlackout[strings.ToUpper(sl.SlotCode)]; ok {
				st.Status = domain.PublicSlotBlackout
				st.BlackoutReason = reason
			} else {
				for _, m := range marks {
					if m.date != dateStr {
						continue
					}
					if strings.EqualFold(m.bookingTier, domain.BookingTierVIP) && strings.EqualFold(m.slotCode, "VIP_CUSTOM") {
						continue
					}
					matched := (m.slotCode != "" && strings.EqualFold(m.slotCode, sl.SlotCode)) ||
						(m.slotCode == "" && m.startTime == sl.StartTime)
					if !matched {
						continue
					}
					if m.status == domain.EventApprovalApproved || m.status == domain.EventApprovalPending ||
						m.status == domain.EventApprovalWaitingPayment || m.status == domain.EventApprovalPaymentSubmitted {
						// Privasi & Anti Double-Booking:
						// Baik jadwal APPROVED, WAITING_PAYMENT, PAYMENT_SUBMITTED maupun PENDING_CONFIRMATION
						// langsung tampil sebagai LOCKED di kalender publik.
						st.Status = domain.PublicSlotLocked
						st.LockedLabel = "Penuh / Tidak Tersedia"
						st.PendingCount = 0
					}
				}
			}
			if nextAvailDate == "" && dateStr >= minBookDate && st.Status == domain.PublicSlotAvailable {
				nextAvailDate = dateStr
				nextAvailSlot = sl.SlotCode
			}
			daySlots = append(daySlots, st)
		}
		isOpDay := len(daySlots) > 0 && !isDayBlackout
		allowVIPDay := allowVIPBooking && dayInList(dayCode, vipAllowedDays) && !isDayBlackout
		days = append(days, domain.PublicCalendarDay{
			Date:             dateStr,
			DayCode:          dayCode,
			IsOperationalDay: isOpDay,
			AllowVIPDay:      allowVIPDay,
			VIPBookedCount:   vipBookedCount,
			IsBlackoutDay:    isDayBlackout,
			BlackoutReason:   dayBlackoutReason,
			BookedBuses:      bookedBuses,
			PromoBadges:      promoBadges,
			Slots:            daySlots,
		})
	}

	visitorCategories, _ := r.ListVisitorGroupCategories(ctx, tid, true)
	if visitorCategories == nil {
		visitorCategories = []domain.VisitorGroupCategory{}
	}

	return &domain.PublicWisataQuranCalendarResult{
		TenantID:           tid,
		Month:              monthStr,
		TodayWIB:           todayStr,
		MinLeadDays:        minLeadDays,
		MaxBusParking:      maxBusParking,
		OperationalDays:    operationalDays,
		AllowVIPBooking:    allowVIPBooking,
		VIPAllowedDays:     vipAllowedDays,
		VIPMinParticipants: vipMinPax,
		VIPMaxParticipants: vipMaxPax,
		VIPEarliestTime:    vipEarliest,
		VIPLatestTime:      vipLatest,
		VIPDescription:     vipDesc,
		NextAvailableDate:  nextAvailDate,
		NextAvailableSlot:  nextAvailSlot,
		Slots:              slots,
		Packages:           packages,
		VisitorCategories:  visitorCategories,
		Promotions:         publicPromos,
		Days:               days,
	}, nil
}

// SubmitPublicWisataQuranBooking accepts a public reservation request from the Wisata Quran landing page
// and puts it in PENDING_CONFIRMATION ("Sedang Dikonfirmasi") for PIC & SPV Event review.
func (r *BackofficeRepository) resolveWisataPublicBaseURL(ctx context.Context, preferred string) string {
	base := strings.TrimRight(r.resolvePublicAppBaseURL(ctx, preferred), "/")
	lower := strings.ToLower(base)
	if base == "" || strings.Contains(lower, "localhost") || strings.Contains(lower, "127.0.0.1") {
		return "https://syspropos.sygmacorp.com"
	}
	return base
}

func (r *BackofficeRepository) resolveWisataPICContact(
	ctx context.Context,
	tenantID int64,
	eventSalesID *int64,
	comm *domain.CommunicationSettings,
) (resolvedSalesID *int64, picName, picPhone string) {
	if eventSalesID != nil && *eventSalesID > 0 {
		var name, phone string
		if err := r.pool.QueryRow(ctx, `
SELECT COALESCE(BTRIM(c.nama_customer), ''), COALESCE(BTRIM(c.telepon_customer), '')
FROM public.t_sales s
INNER JOIN public.t_customer c ON c.customer_id = s.customer_id
WHERE s.sales_id = $1
LIMIT 1
`, *eventSalesID).Scan(&name, &phone); err == nil {
			v := *eventSalesID
			resolvedSalesID = &v
			picName = name
			picPhone = phone
		}
	}

	if resolvedSalesID == nil || strings.TrimSpace(picPhone) == "" {
		var sid int64
		var name, phone string
		if err := r.pool.QueryRow(ctx, `
SELECT s.sales_id, COALESCE(BTRIM(c.nama_customer), ''), COALESCE(BTRIM(c.telepon_customer), '')
FROM public.t_sales s
INNER JOIN public.t_customer c ON c.customer_id = s.customer_id
WHERE COALESCE(s.is_active, true) = true
  AND BTRIM(COALESCE(c.telepon_customer, '')) <> ''
  AND ($1::bigint <= 0 OR c.tenant_id IS NULL OR c.tenant_id = $1)
ORDER BY
  CASE WHEN LOWER(COALESCE(s.assigned_area, '')) LIKE '%wisata%' THEN 0 ELSE 1 END ASC,
  CASE WHEN UPPER(COALESCE(s.pic_type, '')) = 'KARYAWAN' THEN 0 ELSE 1 END ASC,
  s.sales_id ASC
LIMIT 1
`, tenantID).Scan(&sid, &name, &phone); err == nil && sid > 0 {
			if resolvedSalesID == nil {
				resolvedSalesID = &sid
			}
			if picName == "" {
				picName = name
			}
			if picPhone == "" {
				picPhone = phone
			}
		}
	}

	if strings.TrimSpace(picPhone) == "" && comm != nil {
		if sup := strings.TrimSpace(comm.SupportWASupervisor); sup != "" {
			picPhone = sup
		} else if defNum := strings.TrimSpace(comm.WaDefaultNumber); defNum != "" {
			picPhone = defNum
		}
	}
	if strings.TrimSpace(picName) == "" {
		picName = "PIC Wisata Quran"
	}
	return resolvedSalesID, picName, picPhone
}

func (r *BackofficeRepository) SubmitPublicWisataQuranBooking(ctx context.Context, in domain.PublicWisataQuranBookingInput) (*domain.PublicBookingStatusResult, error) {
	loc := wibLocation
	todayWIB := time.Now().In(loc).Format("2006-01-02")

	visitDate := strings.TrimSpace(in.VisitDate)
	parsedVisitDate, err := time.ParseInLocation("2006-01-02", visitDate, loc)
	if err != nil {
		return nil, fmt.Errorf("%w: format tanggal kunjungan harus YYYY-MM-DD", domain.ErrInvalidInput)
	}
	if visitDate < todayWIB {
		return nil, fmt.Errorf("%w: tanggal kunjungan tidak boleh di masa lalu", domain.ErrInvalidInput)
	}
	visitDayCode := strings.ToUpper(parsedVisitDate.Weekday().String()[:3])

	bookingTier := strings.ToUpper(strings.TrimSpace(in.BookingTier))
	if bookingTier != domain.BookingTierVIP {
		bookingTier = domain.BookingTierRegular
	}
	isVIP := bookingTier == domain.BookingTierVIP

	orgName := strings.TrimSpace(in.VisitorOrgName)
	originCity := strings.TrimSpace(in.VisitorOriginCity)
	contactName := strings.TrimSpace(in.VisitorContactName)
	phone := strings.TrimSpace(in.VisitorPhone)
	email := strings.TrimSpace(in.VisitorEmail)
	vehicleType := strings.TrimSpace(in.VehicleType)
	slotCode := strings.ToUpper(strings.TrimSpace(in.SlotCode))
	if isVIP && slotCode == "" {
		slotCode = "VIP_CUSTOM"
	}
	if orgName == "" || originCity == "" || contactName == "" || phone == "" || email == "" || vehicleType == "" || (!isVIP && slotCode == "") {
		return nil, fmt.Errorf("%w: nama lembaga, email, asal daerah, penanggungjawab, WA, jenis kendaraan, dan sesi wajib diisi", domain.ErrInvalidInput)
	}
	if !strings.Contains(email, "@") {
		return nil, fmt.Errorf("%w: format email tidak valid", domain.ErrInvalidInput)
	}
	if normalizeWhatsAppDigits(phone) == "" {
		return nil, fmt.Errorf("%w: nomor WhatsApp tidak valid", domain.ErrInvalidInput)
	}
	if in.VehicleCount <= 0 {
		return nil, fmt.Errorf("%w: jumlah kendaraan minimal 1 unit", domain.ErrInvalidInput)
	}
	if !in.DataConfirmed {
		return nil, fmt.Errorf("%w: harap centang konfirmasi 'Semua data sudah sesuai' sebelum mengirim reservasi", domain.ErrInvalidInput)
	}

	cleanReferrals := make([]string, 0, len(in.ReferralSources))
	for _, ref := range in.ReferralSources {
		if t := strings.TrimSpace(ref); t != "" {
			cleanReferrals = append(cleanReferrals, t)
		}
	}
	refJSON, _ := json.Marshal(cleanReferrals)

	tid := r.resolvePublicTenantID(ctx, in.TenantID)
	cmsCfg, _ := r.GetLPCMSConfig(ctx, tid, "wisata-quran")
	operationalDays := []string{"WED", "THU"}
	allowVIP := true
	vipAllowedDays := []string{"MON", "TUE", "WED", "THU", "FRI", "SAT", "SUN"}
	vipMinP, vipMaxP := 10, 150
	vipEarliest, vipLatest := "08:00", "21:00"
	if cmsCfg != nil {
		if cmsCfg.MinLeadDays > 0 {
			minDate := time.Now().In(loc).AddDate(0, 0, cmsCfg.MinLeadDays).Format("2006-01-02")
			if visitDate < minDate {
				return nil, fmt.Errorf("%w: reservasi minimal H-%d sebelum tanggal kunjungan (paling cepat %s)", domain.ErrInvalidInput, cmsCfg.MinLeadDays, minDate)
			}
		}
		if len(cmsCfg.OperationalDays) > 0 {
			operationalDays = cmsCfg.OperationalDays
		}
		allowVIP = cmsCfg.AllowVIPBooking
		if len(cmsCfg.VIPAllowedDays) > 0 {
			vipAllowedDays = cmsCfg.VIPAllowedDays
		}
		if cmsCfg.VIPMinParticipants > 0 {
			vipMinP = cmsCfg.VIPMinParticipants
		}
		if cmsCfg.VIPMaxParticipants >= vipMinP {
			vipMaxP = cmsCfg.VIPMaxParticipants
		}
		if cmsCfg.VIPEarliestTime != "" {
			vipEarliest = cmsCfg.VIPEarliestTime
		}
		if cmsCfg.VIPLatestTime != "" {
			vipLatest = cmsCfg.VIPLatestTime
		}
	}
	if blocked, reason := r.isSlotBlackedOut(ctx, tid, domain.EventCategoryWisataQuran, visitDate, slotCode); blocked {
		return nil, &domain.ShiftCloseGuardError{
			Code:    "EVENT_DATE_BLACKOUT",
			Message: fmt.Sprintf("Tanggal/sesi %s (%s) sedang ditutup (%s). Silakan pilih tanggal lain.", visitDate, slotCode, reason),
		}
	}

	var out domain.PublicBookingStatusResult
	var savedEventID int64
	err = database.WithTx(ctx, r.pool, pgx.TxOptions{}, func(tx pgx.Tx) error {
		var slotLabel, startTime, endTime string
		var minP, maxP int

		if isVIP {
			if !allowVIP {
				return fmt.Errorf("%w: layanan Reservasi VIP sedang dinonaktifkan sementara", domain.ErrInvalidInput)
			}
			if !dayInList(visitDayCode, vipAllowedDays) {
				return fmt.Errorf("%w: Reservasi VIP hanya tersedia pada hari %s", domain.ErrInvalidInput, formatIndonesianDaysList(vipAllowedDays))
			}
			startTime = strings.TrimSpace(in.CustomStartTime)
			endTime = strings.TrimSpace(in.CustomEndTime)
			if len(startTime) != 5 || len(endTime) != 5 || startTime[2] != ':' || endTime[2] != ':' {
				return fmt.Errorf("%w: untuk Reservasi VIP, jam mulai & jam selesai wajib diisi dalam format HH:MM (mis. 10:00 dan 12:30)", domain.ErrInvalidInput)
			}
			if endTime <= startTime {
				return fmt.Errorf("%w: jam selesai VIP harus lebih besar dari jam mulai", domain.ErrInvalidInput)
			}
			if startTime < vipEarliest || endTime > vipLatest {
				return fmt.Errorf("%w: jam kunjungan VIP harus berada di rentang %s – %s WIB", domain.ErrInvalidInput, vipEarliest, vipLatest)
			}
			minP, maxP = vipMinP, vipMaxP
			slotCode = "VIP_CUSTOM"
			slotLabel = fmt.Sprintf("Reservasi VIP (%s - %s WIB)", startTime, endTime)
		} else {
			var slotDaysRaw []byte
			if err := tx.QueryRow(ctx, `
				SELECT slot_label, TO_CHAR(start_time, 'HH24:MI'), TO_CHAR(end_time, 'HH24:MI'),
				       COALESCE(min_participants, 30), COALESCE(max_participants, 150),
				       COALESCE(active_days, '[]'::jsonb)
				FROM public.t_event_slot_template
				WHERE COALESCE(tenant_id, $1) = $1
				  AND event_category = 'WISATA_QURAN'
				  AND UPPER(slot_code) = $2
				  AND COALESCE(is_active, true) = true
				LIMIT 1
			`, tid, slotCode).Scan(&slotLabel, &startTime, &endTime, &minP, &maxP, &slotDaysRaw); err != nil {
				if errors.Is(err, pgx.ErrNoRows) {
					return fmt.Errorf("%w: sesi Wisata Quran tidak ditemukan atau tidak aktif", domain.ErrInvalidInput)
				}
				return err
			}
			var slotDays []string
			_ = json.Unmarshal(slotDaysRaw, &slotDays)
			effDays := operationalDays
			if len(slotDays) > 0 {
				effDays = slotDays
			}
			if !dayInList(visitDayCode, effDays) {
				return fmt.Errorf("%w: kunjungan reguler sesi ini hanya dibuka pada hari %s. Untuk hari lain, silakan pilih mode Reservasi VIP (Hari & Jam Fleksibel)", domain.ErrInvalidInput, formatIndonesianDaysList(effDays))
			}
		}

		if in.VisitorCount < minP || in.VisitorCount > maxP {
			return fmt.Errorf("%w: jumlah peserta untuk %s harus antara %d hingga %d orang", domain.ErrInvalidInput, slotLabel, minP, maxP)
		}

		// Validasi & resolusi Paket Mushaf Wisata Quran dari public.t_event_package (mendukung tier REGULAR / VIP / ALL)
		pkgCode := strings.ToUpper(strings.TrimSpace(in.PackageCode))
		pkgName := "Tanpa paket"
		pkgPrice := 0.0
		if pkgCode == "" {
			if isVIP {
				pkgCode = "VIP-CUSTOM"
			} else {
				pkgCode = "TANPA-PAKET"
			}
		}
		var dbPkgName, dbPkgTier string
		var dbPkgPrice float64
		var dbPkgAvail bool
		if pErr := tx.QueryRow(ctx, `
			SELECT package_name, COALESCE(price_per_pax, 0)::float8, COALESCE(package_tier, 'REGULAR'), COALESCE(is_available, true)
			FROM public.t_event_package
			WHERE COALESCE(tenant_id, $1) = $1
			  AND event_category = 'WISATA_QURAN'
			  AND UPPER(package_code) = $2
			  AND COALESCE(is_active, true) = true
			LIMIT 1
		`, tid, pkgCode).Scan(&dbPkgName, &dbPkgPrice, &dbPkgTier, &dbPkgAvail); pErr == nil {
			if !dbPkgAvail {
				return fmt.Errorf("%w: paket %s saat ini sedang HABIS, silakan pilih paket lain", domain.ErrInvalidInput, dbPkgName)
			}
			dbPkgTier = strings.ToUpper(strings.TrimSpace(dbPkgTier))
			if isVIP && dbPkgTier != "VIP" && dbPkgTier != "ALL" {
				return fmt.Errorf("%w: paket %s khusus kunjungan Reguler — silakan pilih Paket VIP", domain.ErrInvalidInput, dbPkgName)
			}
			if !isVIP && dbPkgTier == "VIP" {
				return fmt.Errorf("%w: paket %s khusus untuk Reservasi VIP", domain.ErrInvalidInput, dbPkgName)
			}
			pkgName = dbPkgName
			pkgPrice = roundCurrency(dbPkgPrice)
		} else if pkgCode != "TANPA-PAKET" && pkgCode != "VIP-CUSTOM" {
			return fmt.Errorf("%w: paket Wisata Quran (%s) tidak ditemukan", domain.ErrInvalidInput, pkgCode)
		}
		estTotal := roundCurrency(float64(in.VisitorCount) * pkgPrice)

		// Advisory lock per tenant+tanggal+slot agar 2 submit serentak tidak pernah lolos double booking
		lockKey := fmt.Sprintf("wq:%d:%s:%s", tid, visitDate, slotCode)
		if _, err := tx.Exec(ctx, `SELECT pg_advisory_xact_lock(hashtext($1))`, lockKey); err != nil {
			return fmt.Errorf("acquire reservation slot lock: %w", err)
		}

		// Pastikan slot / jam belum dikunci oleh jadwal APPROVED maupun soft-lock hold PENDING_CONFIRMATION yang masih aktif
		var lockedExists bool
		if isVIP {
			if err := tx.QueryRow(ctx, `
				SELECT EXISTS (
					SELECT 1
					FROM public.t_event
					WHERE COALESCE(tenant_id, $1) = $1
					  AND event_category = 'WISATA_QURAN'
					  AND event_start_date = $2::date
					  AND COALESCE(booking_tier, 'REGULAR') = 'VIP'
					  AND (
					      (approval_status = 'APPROVED' AND COALESCE(is_active, true) = true)
					      OR (approval_status = 'PENDING_CONFIRMATION' AND (hold_expires_at IS NULL OR hold_expires_at > NOW()))
					  )
					  AND event_start_time < $4::time
					  AND event_end_time > $3::time
				)
			`, tid, visitDate, startTime, endTime).Scan(&lockedExists); err != nil {
				return err
			}
		} else {
			if err := tx.QueryRow(ctx, `
				SELECT EXISTS (
					SELECT 1
					FROM public.t_event
					WHERE COALESCE(tenant_id, $1) = $1
					  AND event_category = 'WISATA_QURAN'
					  AND event_start_date = $2::date
					  AND UPPER(COALESCE(slot_code, '')) = $3
					  AND (
					      (approval_status = 'APPROVED' AND COALESCE(is_active, true) = true)
					      OR (approval_status = 'PENDING_CONFIRMATION' AND (hold_expires_at IS NULL OR hold_expires_at > NOW()))
					  )
				)
			`, tid, visitDate, slotCode).Scan(&lockedExists); err != nil {
				return err
			}
		}
		if lockedExists {
			return &domain.ShiftCloseGuardError{
				Code:    "EVENT_SLOT_ALREADY_LOCKED",
				Message: fmt.Sprintf("Maaf, jadwal Wisata Quran tanggal %s (%s) sudah terisi / tidak tersedia. Silakan pilih sesi/jam atau tanggal lain.", visitDate, slotLabel),
			}
		}

		dateCompact := strings.ReplaceAll(visitDate, "-", "")
		codePrefix := "WQ"
		namaEvent := fmt.Sprintf("Wisata Quran — %s (%s)", orgName, slotCode)
		if isVIP {
			codePrefix = "WQ-VIP"
			namaEvent = fmt.Sprintf("Wisata Quran [VIP] — %s (%s-%s)", orgName, startTime, endTime)
		}
		bookingCode := fmt.Sprintf("%s-%s-%s", codePrefix, dateCompact, randomBookingSuffix())
		kodeEvent := bookingCode
		holdUntil := time.Now().Add(publicReservationHoldDuration)
		resolvedCatID, resolvedCatName := resolveVisitorCategoryNameTx(ctx, tx, in.VisitorCategoryID)
		vehTypeSummary, vehTotalCount, vehBreakdownJSON := normalizeEventVehicles(in.VehicleBreakdown, vehicleType, in.VehicleCount)

		if err := tx.QueryRow(ctx, `
			INSERT INTO public.t_event (
				tenant_id, kode_event, booking_code, nama_event, event_category, booking_tier,
				event_desc, event_start_date, event_end_date,
				is_all_day, slot_code, event_start_time, event_end_time,
				visitor_category_id, visitor_category_name,
				visitor_org_name, visitor_origin_city, visitor_contact_name, visitor_phone, visitor_email, visitor_count,
				vehicle_type, vehicle_count, vehicle_breakdown_json,
				package_code, package_name, package_price_per_pax, estimated_package_total,
				referral_sources, data_confirmed,
				approval_status, is_public_published, source_channel,
				is_active, is_current_event, event_status,
				event_sls_comm_prctg, hold_expires_at, created_by, created_at
			)
			VALUES (
				$1, $2, $3, $4, 'WISATA_QURAN', $5,
				NULLIF($6, ''), $7::date, $7::date,
				FALSE, $8, $9::time, $10::time,
				$11, NULLIF($12, ''),
				$13, $14, $15, $16, $17, $18,
				$19, $20, $27::jsonb,
				$21, $22, $23, $24,
				$25::jsonb, TRUE,
				'PENDING_CONFIRMATION', FALSE, 'PUBLIC_LP',
				FALSE, FALSE, 'Sedang Dikonfirmasi',
				0, $26, 'public_lp', NOW()
			)
			RETURNING event_id
		`,
			tid, kodeEvent, bookingCode, truncateString(namaEvent, 150), bookingTier,
			strings.TrimSpace(in.Notes), visitDate,
			slotCode, startTime, endTime,
			resolvedCatID, truncateString(resolvedCatName, 120),
			truncateString(orgName, 150), truncateString(originCity, 120),
			truncateString(contactName, 120), truncateString(phone, 30), truncateString(email, 120), in.VisitorCount,
			vehTypeSummary, vehTotalCount,
			truncateString(pkgCode, 40), truncateString(pkgName, 180), pkgPrice, estTotal,
			string(refJSON), holdUntil, vehBreakdownJSON,
		).Scan(&savedEventID); err != nil {
			return fmt.Errorf("insert public wisata quran booking: %w", err)
		}

		out = domain.PublicBookingStatusResult{
			BookingCode:           bookingCode,
			BookingTier:           bookingTier,
			NamaEvent:             namaEvent,
			VisitorCategoryID:     resolvedCatID,
			VisitorCategoryName:   resolvedCatName,
			VisitDate:             visitDate,
			SlotCode:              slotCode,
			SlotLabel:             slotLabel,
			StartTime:             startTime,
			EndTime:               endTime,
			VisitorOrgName:        orgName,
			VisitorOriginCity:     originCity,
			VisitorContactName:    contactName,
			VisitorEmail:          email,
			VisitorCount:          in.VisitorCount,
			VehicleType:           vehicleType,
			VehicleCount:          in.VehicleCount,
			PackageCode:           pkgCode,
			PackageName:           pkgName,
			PackagePricePerPax:    pkgPrice,
			EstimatedPackageTotal: estTotal,
			ReferralSources:       cleanReferrals,
			ApprovalStatus:        domain.EventApprovalPending,
			StatusLabel:           "Sedang Dikonfirmasi oleh Tim PIC & SPV Event",
			HoldExpiresAt:         &holdUntil,
		}
		return nil
	})
	if err != nil {
		return nil, err
	}

	baseURL := r.resolvePublicAppBaseURL(ctx, in.PublicBaseURL)
	statusURL := buildPublicReservationStatusURL(baseURL, out.BookingCode)
	out.StatusURL = statusURL

	// Kirim notifikasi WhatsApp otomatis berisi link pribadi status reservasi
	// Otomatis catat nomor telepon & lembaga pendaftar LP Wisata Quran ke public.t_customer
	r.SyncCustomerFromWisataBooking(ctx, tid, orgName, contactName, originCity, phone)

	publicBase := r.resolveWisataPublicBaseURL(ctx, in.PublicBaseURL)
	statusURL = buildPublicReservationStatusURL(publicBase, out.BookingCode)
	commCfg, _ := r.GetCommunicationSettings(ctx)
	picSalesID, picName, picPhone := r.resolveWisataPICContact(ctx, tid, nil, commCfg)
	if picSalesID != nil && savedEventID > 0 {
		_, _ = r.pool.Exec(ctx, `UPDATE public.t_event SET event_sls_id = COALESCE(event_sls_id, $2) WHERE event_id = :=`, savedEventID, *picSalesID)
	}
	out.StatusURL = statusURL
	out.PICName = picName

	waStatus, waDetail, waURL, _ := r.dispatchWisataSubmitWhatsApp(ctx, out, phone, picName, picPhone, statusURL, publicBase)
	out.WhatsAppStatus = waStatus
	out.WhatsAppDetail = waDetail
	out.WhatsAppURL = waURL
	if savedEventID > 0 && (waStatus == "SENT_GATEWAY" || waStatus == "MANUAL_LINK" || waStatus == "FAILED") {
		_, _ = r.pool.Exec(ctx, `
			UPDATE public.t_event
			SET wa_notified_at = CASE WHEN $2 = 'SENT_GATEWAY' THEN NOW() ELSE wa_notified_at END,
			    wa_notification_status = $2
			WHERE event_id = $1
		`, savedEventID, waStatus)
	}

	return &out, nil
}

// GetPublicBookingStatus lets customers check the live confirmation status of their booking code.
func (r *BackofficeRepository) GetPublicBookingStatus(ctx context.Context, bookingCode string) (*domain.PublicBookingStatusResult, error) {
	code := strings.ToUpper(strings.TrimSpace(bookingCode))
	code = strings.TrimPrefix(code, "RESERV-")
	if code == "" {
		return nil, fmt.Errorf("%w: kode booking wajib diisi", domain.ErrInvalidInput)
	}
	_, _ = r.ExpireOverdueEventBookings(ctx)
	var out domain.PublicBookingStatusResult
	var evID, evTenantID int64
	var refJSON string
	var vehBreakdownRaw string
	err := r.pool.QueryRow(ctx, `
		SELECT
			e.event_id,
			COALESCE(e.tenant_id, 1),
			COALESCE(e.booking_code, e.kode_event),
			COALESCE(e.booking_tier, 'REGULAR'),
			COALESCE(e.nama_event, ''),
			e.visitor_category_id,
			COALESCE(e.visitor_category_name, ''),
			COALESCE(TO_CHAR(e.event_start_date, 'YYYY-MM-DD'), ''),
			COALESCE(e.slot_code, ''),
			COALESCE(st.slot_label, COALESCE(e.slot_code, 'Sesi Kunjungan')),
			COALESCE(TO_CHAR(e.event_start_time, 'HH24:MI'), ''),
			COALESCE(TO_CHAR(e.event_end_time, 'HH24:MI'), ''),
			COALESCE(e.visitor_org_name, ''),
			COALESCE(e.visitor_origin_city, ''),
			COALESCE(e.visitor_contact_name, ''),
			COALESCE(e.visitor_email, ''),
			COALESCE(e.visitor_count, 0),
			COALESCE(e.vehicle_type, ''),
			COALESCE(e.vehicle_count, 0),
			COALESCE(e.vehicle_breakdown_json::text, '[]'),
			COALESCE(e.package_code, ''),
			COALESCE(e.package_name, ''),
			COALESCE(e.package_price_per_pax, 0)::float8,
			COALESCE(e.estimated_package_total, 0)::float8,
			COALESCE(e.payment_status, 'UNPAID'),
			COALESCE(e.dp_amount, 0)::float8,
			COALESCE(e.paid_amount, 0)::float8,
			COALESCE(e.payment_notes, ''),
			COALESCE(e.referral_sources::text, '[]'),
			COALESCE(e.approval_status, 'PENDING_CONFIRMATION'),
			COALESCE(c.nama_customer, ''),
			COALESCE(e.approved_by, ''),
			e.approved_at,
			COALESCE(e.approval_notes, ''),
			COALESCE(e.cancel_reason, ''),
			COALESCE(e.reschedule_count, 0),
			COALESCE(TO_CHAR(e.rescheduled_from_date, 'YYYY-MM-DD'), ''),
			COALESCE(e.rescheduled_from_slot, ''),
			COALESCE(e.reschedule_reason, ''),
			COALESCE(TO_CHAR(e.reschedule_requested_date, 'YYYY-MM-DD'), ''),
			COALESCE(e.reschedule_requested_slot, ''),
			COALESCE(e.reschedule_request_status, ''),
			e.checked_in_at,
			e.hold_expires_at,
			e.payment_deadline_at,
			COALESCE(e.payment_timer_paused, FALSE),
			e.payment_timer_remaining_sec,
			e.last_confirmed_at,
			COALESCE(e.stock_reservation_status, 'NONE')
		FROM public.t_event e
		LEFT JOIN public.t_event_slot_template st
		  ON st.event_category = e.event_category
		 AND UPPER(st.slot_code) = UPPER(COALESCE(e.slot_code, ''))
		 AND (st.tenant_id IS NULL OR e.tenant_id IS NULL OR st.tenant_id = e.tenant_id)
		LEFT JOIN public.t_sales s ON s.sales_id = e.event_sls_id
		LEFT JOIN public.t_customer c ON c.customer_id = s.customer_id
		WHERE UPPER(BTRIM(COALESCE(e.booking_code, ''))) = $1
		   OR UPPER(BTRIM(COALESCE(e.kode_event, ''))) = $1
		LIMIT 1
	`, code).Scan(
		&evID, &evTenantID,
		&out.BookingCode, &out.BookingTier, &out.NamaEvent, &out.VisitorCategoryID, &out.VisitorCategoryName,
		&out.VisitDate, &out.SlotCode, &out.SlotLabel,
		&out.StartTime, &out.EndTime, &out.VisitorOrgName, &out.VisitorOriginCity,
		&out.VisitorContactName, &out.VisitorEmail, &out.VisitorCount,
		&out.VehicleType, &out.VehicleCount, &vehBreakdownRaw,
		&out.PackageCode, &out.PackageName, &out.PackagePricePerPax, &out.EstimatedPackageTotal,
		&out.PaymentStatus, &out.DPAmount, &out.PaidAmount, &out.PaymentNotes,
		&refJSON, &out.ApprovalStatus, &out.PICName,
		&out.ApprovedBy, &out.ApprovedAt, &out.ApprovalNotes, &out.CancelReason,
		&out.RescheduleCount, &out.RescheduledFromDate, &out.RescheduledFromSlot,
		&out.RescheduleReason, &out.RescheduleRequestedDate, &out.RescheduleRequestedSlot,
		&out.RescheduleRequestStatus, &out.CheckedInAt, &out.HoldExpiresAt,
		&out.PaymentDeadlineAt, &out.PaymentTimerPaused, &out.PaymentTimerRemainingSec,
		&out.LastConfirmedAt, &out.StockReservationStatus,
	)
	if err != nil {
		if errors.Is(err, pgx.ErrNoRows) {
			return nil, domain.ErrNotFound
		}
		return nil, fmt.Errorf("get public booking status: %w", err)
	}
	_ = json.Unmarshal([]byte(refJSON), &out.ReferralSources)
	_ = json.Unmarshal([]byte(vehBreakdownRaw), &out.VehicleBreakdown)
	out.StatusURL = buildPublicReservationStatusURL(r.resolvePublicAppBaseURL(ctx, ""), out.BookingCode)

	// Attach payment confirmation history, bank destination accounts, and booked stock summary
	if confs, cErr := r.ListEventPaymentConfirmations(ctx, "", evID); cErr == nil {
		out.PaymentConfirmations = confs
	}
	if banks, bErr := r.ListPublicTenantBankAccounts(ctx, evTenantID); bErr == nil {
		out.BankAccounts = banks
	}
	if sres, sErr := r.ListEventStockReservations(ctx, evID); sErr == nil {
		out.StockReservations = sres
	}

	switch out.ApprovalStatus {
	case domain.EventApprovalWaitingPayment:
		out.StatusLabel = "Jadwal Dikonfirmasi — Menunggu Pembayaran (Booking 24 Jam)"
	case domain.EventApprovalPaymentSubmitted:
		out.StatusLabel = "Bukti Pembayaran Diterima — Menunggu Verifikasi Keuangan (Timer Di-Pause)"
	case domain.EventApprovalApproved:
		if out.PaymentStatus == "DP_PAID" {
			out.StatusLabel = "Terkonfirmasi (DP Terverifikasi) — Jadwal & Stok Terkunci"
		} else if out.PaymentStatus == "PAID" {
			out.StatusLabel = "Terkonfirmasi & Lunas — Jadwal & Stok Terkunci"
		} else {
			out.StatusLabel = "Terkonfirmasi & Jadwal Terkunci"
		}
	case domain.EventApprovalRejected:
		out.StatusLabel = "Jadwal Ditolak / Perlu Penjadwalan Ulang"
	case domain.EventApprovalCancelled:
		out.StatusLabel = "Dibatalkan"
	default:
		if out.HoldExpiresAt != nil && out.HoldExpiresAt.Before(time.Now()) {
			out.StatusLabel = "Batas Hold Sementara Berakhir — Menunggu Konfirmasi Ulang Tim PIC/SPV"
		} else {
			out.StatusLabel = "Sedang Dikonfirmasi oleh Tim PIC & SPV Event"
		}
	}
	return &out, nil
}

// ListEventCalendar returns backoffice calendar events (Wisata Quran, Kunjungan, Bazaar, Lainnya) scoped by tenant.
func (r *BackofficeRepository) ListEventCalendar(
	ctx context.Context,
	monthYYYYMM, category, approvalStatus string,
	picSalesID int64,
) ([]domain.EventCalendarItem, error) {
	tenantFilter := domain.EffectiveTenantFilter(ctx)
	catFilter := ""
	if strings.TrimSpace(category) != "" && !strings.EqualFold(strings.TrimSpace(category), "ALL") {
		catFilter = normalizeEventCategory(category)
	}
	statusFilter := ""
	if strings.TrimSpace(approvalStatus) != "" && !strings.EqualFold(strings.TrimSpace(approvalStatus), "ALL") {
		statusFilter = normalizeApprovalStatus(approvalStatus)
	}

	var startDateStr, endDateStr string
	if m := strings.TrimSpace(monthYYYYMM); m != "" {
		if ms, err := time.Parse("2006-01", m); err == nil {
			startDateStr = ms.Format("2006-01-02")
			endDateStr = ms.AddDate(0, 1, -1).Format("2006-01-02")
		}
	}

	rows, err := r.pool.Query(ctx, `
		SELECT
			e.event_id,
			e.tenant_id,
			COALESCE(BTRIM(e.kode_event), ''),
			COALESCE(e.booking_code, ''),
			COALESCE(e.nama_event, ''),
			COALESCE(e.event_category, 'KUNJUNGAN'),
			COALESCE(e.booking_tier, 'REGULAR'),
			COALESCE(e.event_desc, ''),
			COALESCE(TO_CHAR(e.event_start_date, 'YYYY-MM-DD'), ''),
			COALESCE(TO_CHAR(COALESCE(e.event_end_date, e.event_start_date), 'YYYY-MM-DD'), ''),
			COALESCE(e.is_all_day, true),
			COALESCE(e.slot_code, ''),
			COALESCE(TO_CHAR(e.event_start_time, 'HH24:MI'), ''),
			COALESCE(TO_CHAR(e.event_end_time, 'HH24:MI'), ''),
			COALESCE(e.location_name, ''),
			e.visitor_category_id,
			COALESCE(e.visitor_category_name, ''),
			COALESCE(e.visitor_org_name, ''),
			COALESCE(e.visitor_origin_city, ''),
			COALESCE(e.visitor_contact_name, ''),
			COALESCE(e.visitor_phone, ''),
			COALESCE(e.visitor_email, ''),
			COALESCE(e.visitor_count, 0),
			COALESCE(e.vehicle_type, ''),
			COALESCE(e.vehicle_count, 0),
			COALESCE(e.vehicle_breakdown_json::text, '[]'),
			COALESCE(e.package_code, ''),
			COALESCE(e.package_name, ''),
			COALESCE(e.package_price_per_pax, 0)::float8,
			COALESCE(e.estimated_package_total, 0)::float8,
			COALESCE(e.payment_status, 'UNPAID'),
			COALESCE(e.dp_amount, 0)::float8,
			COALESCE(e.paid_amount, 0)::float8,
			COALESCE(e.payment_notes, ''),
			e.payment_deadline_at,
			COALESCE(e.payment_timer_paused, FALSE),
			e.payment_timer_remaining_sec,
			e.last_confirmed_at,
			COALESCE(e.stock_reservation_status, 'NONE'),
			COALESCE((
				SELECT COUNT(*)::int
				FROM public.t_event_payment_confirmation pc
				WHERE pc.event_id = e.event_id AND pc.verification_status = 'PENDING_FINANCE'
			), 0),
			COALESCE(e.referral_sources::text, '[]'),
			COALESCE(e.data_confirmed, false),
			COALESCE(e.approval_status, 'APPROVED'),
			COALESCE(e.is_public_published, false),
			COALESCE(e.source_channel, 'BACKOFFICE'),
			COALESCE(e.is_active, true),
			COALESCE(e.event_status, 'Aktif'),
			e.event_sls_id,
			COALESCE(c.nama_customer, ''),
			COALESCE(s.pic_type, ''),
			COALESCE(e.event_sls_comm_prctg, 0)::float8,
			COALESCE(e.approved_by, ''),
			e.approved_at,
			COALESCE(e.approval_notes, ''),
			COALESCE(e.cancel_reason, ''),
			e.wa_notified_at,
			COALESCE(e.wa_notification_status, ''),
			COALESCE(e.reschedule_count, 0),
			COALESCE(TO_CHAR(e.rescheduled_from_date, 'YYYY-MM-DD'), ''),
			COALESCE(e.rescheduled_from_slot, ''),
			COALESCE(e.reschedule_reason, ''),
			COALESCE(TO_CHAR(e.reschedule_requested_date, 'YYYY-MM-DD'), ''),
			COALESCE(e.reschedule_requested_slot, ''),
			COALESCE(e.reschedule_request_status, ''),
			e.checked_in_at,
			COALESCE(e.checked_in_by, ''),
			COALESCE((
				SELECT ARRAY_AGG(DISTINCT ep.promotion_id ORDER BY ep.promotion_id)
				FROM public.t_event_promotion ep
				WHERE ep.event_id = e.event_id
			), ARRAY[]::bigint[]),
			e.created_at
		FROM public.t_event e
		LEFT JOIN public.t_sales s ON s.sales_id = e.event_sls_id
		LEFT JOIN public.t_customer c ON c.customer_id = s.customer_id
		WHERE ($1::bigint IS NULL OR e.tenant_id IS NULL OR e.tenant_id = $1)
		  AND ($2 = '' OR e.event_category = $2)
		  AND ($3 = '' OR e.approval_status = $3)
		  AND ($4::bigint <= 0 OR e.event_sls_id = $4)
		  AND (
		      $5 = ''
		      OR (
		          e.event_start_date IS NOT NULL
		          AND e.event_start_date <= NULLIF($6, '')::date
		          AND COALESCE(e.event_end_date, e.event_start_date) >= NULLIF($5, '')::date
		      )
		  )
		ORDER BY
			CASE WHEN e.approval_status = 'PENDING_CONFIRMATION' THEN 0 ELSE 1 END,
			e.event_start_date ASC NULLS LAST,
			e.event_start_time ASC NULLS FIRST,
			e.event_id DESC
		LIMIT 300
	`, tenantFilter, catFilter, statusFilter, picSalesID, startDateStr, endDateStr)
	if err != nil {
		return nil, fmt.Errorf("list event calendar: %w", err)
	}
	defer rows.Close()

	items := make([]domain.EventCalendarItem, 0)
	for rows.Next() {
		var it domain.EventCalendarItem
		var refJSON string
		var vehBreakdownRaw string
		if err := rows.Scan(
			&it.EventID, &it.TenantID, &it.KodeEvent, &it.BookingCode, &it.NamaEvent,
			&it.EventCategory, &it.BookingTier, &it.EventDesc, &it.EventStartDate, &it.EventEndDate,
			&it.IsAllDay, &it.SlotCode, &it.EventStartTime, &it.EventEndTime,
			&it.LocationName, &it.VisitorCategoryID, &it.VisitorCategoryName,
			&it.VisitorOrgName, &it.VisitorOriginCity, &it.VisitorContactName,
			&it.VisitorPhone, &it.VisitorEmail, &it.VisitorCount,
			&it.VehicleType, &it.VehicleCount, &vehBreakdownRaw,
			&it.PackageCode, &it.PackageName, &it.PackagePricePerPax, &it.EstimatedPackageTotal,
			&it.PaymentStatus, &it.DPAmount, &it.PaidAmount, &it.PaymentNotes,
			&it.PaymentDeadlineAt, &it.PaymentTimerPaused, &it.PaymentTimerRemainingSec,
			&it.LastConfirmedAt, &it.StockReservationStatus, &it.PendingPaymentCount,
			&refJSON, &it.DataConfirmed,
			&it.ApprovalStatus, &it.IsPublicPublished, &it.SourceChannel,
			&it.IsActive, &it.EventStatus, &it.EventSalesID, &it.PICName, &it.PICType,
			&it.CommPercentage, &it.ApprovedBy, &it.ApprovedAt, &it.ApprovalNotes,
			&it.CancelReason, &it.WANotifiedAt, &it.WANotificationStatus,
			&it.RescheduleCount, &it.RescheduledFromDate, &it.RescheduledFromSlot,
			&it.RescheduleReason, &it.RescheduleRequestedDate, &it.RescheduleRequestedSlot,
			&it.RescheduleRequestStatus, &it.CheckedInAt, &it.CheckedInBy, &it.PromotionIDs, &it.CreatedAt,
		); err != nil {
			return nil, fmt.Errorf("scan event calendar: %w", err)
		}
		if it.PromotionIDs == nil {
			it.PromotionIDs = []int64{}
		}
		_ = json.Unmarshal([]byte(refJSON), &it.ReferralSources)
		_ = json.Unmarshal([]byte(vehBreakdownRaw), &it.VehicleBreakdown)
		items = append(items, it)
	}
	return items, rows.Err()
}

// UpsertEventCalendarItem creates or updates a calendar event (Wisata Quran, Kunjungan, Bazaar) from SPV Event Backoffice.
func (r *BackofficeRepository) UpsertEventCalendarItem(ctx context.Context, in domain.EventCalendarUpsertInput, actor string) (*domain.EventCalendarItem, error) {
	nama := strings.TrimSpace(in.NamaEvent)
	startDate := strings.TrimSpace(in.EventStartDate)
	endDate := strings.TrimSpace(in.EventEndDate)
	if endDate == "" {
		endDate = startDate
	}
	if nama == "" || startDate == "" {
		return nil, fmt.Errorf("%w: nama_event dan event_start_date wajib diisi", domain.ErrInvalidInput)
	}
	if endDate < startDate {
		return nil, fmt.Errorf("%w: tanggal selesai tidak boleh sebelum tanggal mulai", domain.ErrInvalidInput)
	}

	cat := normalizeEventCategory(in.EventCategory)
	approval := domain.EventApprovalApproved
	if strings.TrimSpace(in.ApprovalStatus) != "" {
		approval = normalizeApprovalStatus(in.ApprovalStatus)
	}
	isActive := approval == domain.EventApprovalApproved
	evStatus := "Aktif"
	switch approval {
	case domain.EventApprovalPending:
		evStatus = "Sedang Dikonfirmasi"
	case domain.EventApprovalRejected:
		evStatus = "Ditolak"
	case domain.EventApprovalCancelled:
		evStatus = "Batal"
	}

	isAllDay := false
	if in.IsAllDay != nil {
		isAllDay = *in.IsAllDay
	} else if cat == domain.EventCategoryBazaar || cat == domain.EventCategoryPameran {
		isAllDay = true
	}

	slotCode := strings.ToUpper(strings.TrimSpace(in.SlotCode))
	bookingTier := strings.ToUpper(strings.TrimSpace(in.BookingTier))
	if bookingTier != domain.BookingTierVIP {
		bookingTier = domain.BookingTierRegular
	}
	isVisitCat := cat == domain.EventCategoryWisataQuran || cat == domain.EventCategoryKunjungan
	if isVisitCat && bookingTier != domain.BookingTierVIP && in.VisitorCount > 0 && in.VisitorCount < 30 {
		return nil, fmt.Errorf("%w: jumlah peserta kunjungan minimal 30 orang (atau pilih tipe layanan VIP)", domain.ErrInvalidInput)
	}
	startTime := strings.TrimSpace(in.EventStartTime)
	endTime := strings.TrimSpace(in.EventEndTime)
	if isAllDay {
		startTime, endTime = "", ""
	} else if startTime != "" && endTime != "" && endTime <= startTime {
		return nil, fmt.Errorf("%w: jam selesai harus lebih besar dari jam mulai", domain.ErrInvalidInput)
	}

	isPublic := cat == domain.EventCategoryWisataQuran
	if in.IsPublicPublished != nil {
		isPublic = *in.IsPublicPublished
	}

	kode := strings.ToUpper(strings.TrimSpace(in.KodeEvent))
	if kode == "" && in.EventID == 0 {
		prefix := "EVT"
		switch cat {
		case domain.EventCategoryWisataQuran:
			prefix = "WQ"
		case domain.EventCategoryPameran:
			prefix = "PMR"
		case domain.EventCategoryBazaar:
			prefix = "BZR"
		case domain.EventCategoryKunjungan:
			prefix = "KNJ"
		}
		kode = fmt.Sprintf("%s-%s-%s", prefix, strings.ReplaceAll(startDate, "-", ""), randomBookingSuffix())
	}

	vehTypeSummary, vehTotalCount, vehBreakdownJSON := normalizeEventVehicles(in.VehicleBreakdown, in.VehicleType, in.VehicleCount)

	var tid int64 = 1
	if wTid := domain.EffectiveTenantWriteID(ctx); wTid != nil && *wTid > 0 {
		tid = *wTid
	} else {
		tid = r.resolvePublicTenantID(ctx, 0)
	}

	var picPtr *int64
	if in.EventSalesID != nil && *in.EventSalesID > 0 {
		v := *in.EventSalesID
		picPtr = &v
	}

	var savedID int64
	err := database.WithTx(ctx, r.pool, pgx.TxOptions{}, func(tx pgx.Tx) error {
		// Jika Wisata Quran menggunakan slot_code dan jam belum diisi, lengkapi otomatis dari template sesi
		if cat == domain.EventCategoryWisataQuran && slotCode != "" && (startTime == "" || endTime == "") {
			var st, et string
			if err := tx.QueryRow(ctx, `
				SELECT TO_CHAR(start_time, 'HH24:MI'), TO_CHAR(end_time, 'HH24:MI')
				FROM public.t_event_slot_template
				WHERE COALESCE(tenant_id, $1) = $1
				  AND event_category = 'WISATA_QURAN'
				  AND UPPER(slot_code) = $2
				LIMIT 1
			`, tid, slotCode).Scan(&st, &et); err == nil {
				startTime, endTime = st, et
				isAllDay = false
			}
		}

		// Atomic anti double-booking guard for active visit events (date range + slot + time overlap)
		if isVisitCat && isActive {
			lockKey := fmt.Sprintf("evt:%d:%s", tid, startDate)
			if _, err := tx.Exec(ctx, `SELECT pg_advisory_xact_lock(hashtext($1))`, lockKey); err != nil {
				return fmt.Errorf("acquire event slot lock: %w", err)
			}
			var clashKode, clashNama, clashDate, clashSlot, clashStart, clashEnd string
			if err := tx.QueryRow(ctx, `
				SELECT
					COALESCE(BTRIM(kode_event), ''),
					COALESCE(nama_event, ''),
					COALESCE(TO_CHAR(event_start_date, 'YYYY-MM-DD'), ''),
					COALESCE(slot_code, ''),
					COALESCE(TO_CHAR(event_start_time, 'HH24:MI'), ''),
					COALESCE(TO_CHAR(event_end_time, 'HH24:MI'), '')
				FROM public.t_event
				WHERE COALESCE(tenant_id, $1) = $1
				  AND event_id <> $2
				  AND COALESCE(event_category, 'KUNJUNGAN') IN ('WISATA_QURAN', 'KUNJUNGAN')
				  AND (
				      (COALESCE(approval_status, 'APPROVED') = 'APPROVED' AND COALESCE(is_active, true) = true AND event_closed_at IS NULL)
				      OR (approval_status = 'PENDING_CONFIRMATION' AND (hold_expires_at IS NULL OR hold_expires_at > NOW()))
				  )
				  AND event_start_date <= $4::date
				  AND COALESCE(event_end_date, event_start_date) >= $3::date
				  AND (
				      $5 = TRUE
				      OR COALESCE(is_all_day, true) = TRUE
				      OR ($6 <> '' AND UPPER(COALESCE(slot_code, '')) = $6)
				      OR (
				          NULLIF($7, '')::time IS NOT NULL
				          AND NULLIF($8, '')::time IS NOT NULL
				          AND event_start_time IS NOT NULL
				          AND event_end_time IS NOT NULL
				          AND event_start_time < NULLIF($8, '')::time
				          AND event_end_time > NULLIF($7, '')::time
				      )
				  )
				LIMIT 1
			`, tid, in.EventID, startDate, endDate, isAllDay, slotCode, startTime, endTime).Scan(
				&clashKode, &clashNama, &clashDate, &clashSlot, &clashStart, &clashEnd,
			); err == nil && clashNama != "" {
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

		refJSON, _ := json.Marshal(in.ReferralSources)
		if len(in.ReferralSources) == 0 {
			refJSON = []byte("[]")
		}
		pkgCode := strings.ToUpper(strings.TrimSpace(in.PackageCode))
		pkgName := strings.TrimSpace(in.PackageName)
		pkgPrice := roundCurrency(in.PackagePricePerPax)
		if pkgCode != "" && (pkgName == "" || pkgPrice == 0) {
			var dbPkgName string
			var dbPkgPrice float64
			if err := tx.QueryRow(ctx, `
				SELECT package_name, COALESCE(price_per_pax, 0)::float8
				FROM public.t_event_package
				WHERE COALESCE(tenant_id, $1) = $1 AND UPPER(package_code) = $2
				LIMIT 1
			`, tid, pkgCode).Scan(&dbPkgName, &dbPkgPrice); err == nil {
				if pkgName == "" {
					pkgName = dbPkgName
				}
				if pkgPrice == 0 {
					pkgPrice = roundCurrency(dbPkgPrice)
				}
			}
		}
		estTotal := roundCurrency(float64(in.VisitorCount) * pkgPrice)
		resolvedCatID, resolvedCatName := resolveVisitorCategoryNameTx(ctx, tx, in.VisitorCategoryID)

		if in.EventID > 0 {
			savedID = in.EventID
			tag, err := tx.Exec(ctx, `
				UPDATE public.t_event
				SET kode_event              = COALESCE(NULLIF($2, ''), kode_event),
				    nama_event              = $3,
				    event_category          = $4,
				    booking_tier            = $36,
				    event_desc              = NULLIF($5, ''),
				    event_start_date        = $6::date,
				    event_end_date          = $7::date,
				    is_all_day              = $8,
				    slot_code               = NULLIF($9, ''),
				    event_start_time        = NULLIF($10, '')::time,
				    event_end_time          = NULLIF($11, '')::time,
				    location_name           = NULLIF($12, ''),
				    visitor_org_name        = NULLIF($13, ''),
				    visitor_origin_city     = NULLIF($14, ''),
				    visitor_contact_name    = NULLIF($15, ''),
				    visitor_phone           = NULLIF($16, ''),
				    visitor_email           = NULLIF($17, ''),
				    visitor_count           = $18,
				    vehicle_type            = NULLIF($19, ''),
				    vehicle_count           = $20,
				    vehicle_breakdown_json  = $37::jsonb,
				    package_code            = NULLIF($21, ''),
				    package_name            = NULLIF($22, ''),
				    package_price_per_pax   = $23,
				    estimated_package_total = $24,
				    referral_sources        = $25::jsonb,
				    event_sls_id            = $26,
				    event_sls_comm_prctg    = $27,
				    approval_status         = $28,
				    is_public_published     = $29,
				    is_active               = $30,
				    event_status            = $31,
				    updated_by              = $32,
				    visitor_category_id     = $34,
				    visitor_category_name   = NULLIF($35, ''),
				    updated_at              = NOW()
				WHERE event_id = $1
				  AND ($33::bigint IS NULL OR tenant_id IS NULL OR tenant_id = $33)
			`,
				in.EventID, kode, nama, cat, strings.TrimSpace(in.EventDesc),
				startDate, endDate, isAllDay, slotCode, startTime, endTime,
				strings.TrimSpace(in.LocationName), strings.TrimSpace(in.VisitorOrgName),
				strings.TrimSpace(in.VisitorOriginCity),
				strings.TrimSpace(in.VisitorContactName), strings.TrimSpace(in.VisitorPhone),
				strings.TrimSpace(in.VisitorEmail), in.VisitorCount,
				vehTypeSummary, vehTotalCount,
				pkgCode, pkgName, pkgPrice, estTotal, string(refJSON),
				picPtr, in.CommPercentage, approval, isPublic, isActive, evStatus,
				truncateString(actor, 50), domain.EffectiveTenantFilter(ctx),
				resolvedCatID, truncateString(resolvedCatName, 120),
				bookingTier, vehBreakdownJSON,
			)
			if err != nil {
				return fmt.Errorf("update event calendar item: %w", err)
			}
			if tag.RowsAffected() == 0 {
				return domain.ErrNotFound
			}
			if kode == "" {
				_ = tx.QueryRow(ctx, `SELECT COALESCE(BTRIM(kode_event), '') FROM public.t_event WHERE event_id = $1`, in.EventID).Scan(&kode)
			}
			if in.PromotionIDs != nil {
				if err := syncEventPromotionsTx(ctx, tx, savedID, kode, in.PromotionIDs, actor); err != nil {
					return err
				}
			}
			return nil
		}

		var approvedBy any
		var approvedAt any
		if approval == domain.EventApprovalApproved {
			approvedBy = truncateString(actor, 60)
			approvedAt = time.Now()
		}

		if err := tx.QueryRow(ctx, `
			INSERT INTO public.t_event (
				tenant_id, kode_event, booking_code, nama_event, event_category, booking_tier,
				event_desc, event_start_date, event_end_date,
				is_all_day, slot_code, event_start_time, event_end_time,
				location_name, visitor_org_name, visitor_origin_city, visitor_contact_name, visitor_phone, visitor_email, visitor_count,
				vehicle_type, vehicle_count, vehicle_breakdown_json,
				package_code, package_name, package_price_per_pax, estimated_package_total, referral_sources, data_confirmed,
				event_sls_id, event_sls_comm_prctg,
				approval_status, is_public_published, source_channel,
				is_active, is_current_event, event_status,
				approved_by, approved_at, created_by,
				visitor_category_id, visitor_category_name, created_at
			)
			VALUES (
				$1, $2, $2, $3, $4, $37,
				NULLIF($5, ''), $6::date, $7::date,
				$8, NULLIF($9, ''), NULLIF($10, '')::time, NULLIF($11, '')::time,
				NULLIF($12, ''), NULLIF($13, ''), NULLIF($14, ''), NULLIF($15, ''), NULLIF($16, ''), NULLIF($17, ''), $18,
				NULLIF($19, ''), $20, $38::jsonb,
				NULLIF($21, ''), NULLIF($22, ''), $23, $24, $25::jsonb, TRUE,
				$26, $27,
				$28, $29, 'BACKOFFICE',
				$30, $30, $31,
				$32, $33, $34,
				$35, NULLIF($36, ''), NOW()
			)
			RETURNING event_id
		`,
			tid, kode, nama, cat,
			strings.TrimSpace(in.EventDesc), startDate, endDate,
			isAllDay, slotCode, startTime, endTime,
			strings.TrimSpace(in.LocationName), strings.TrimSpace(in.VisitorOrgName),
			strings.TrimSpace(in.VisitorOriginCity),
			strings.TrimSpace(in.VisitorContactName), strings.TrimSpace(in.VisitorPhone),
			strings.TrimSpace(in.VisitorEmail), in.VisitorCount,
			vehTypeSummary, vehTotalCount,
			pkgCode, pkgName, pkgPrice, estTotal, string(refJSON),
			picPtr, in.CommPercentage,
			approval, isPublic, isActive, evStatus,
			approvedBy, approvedAt, truncateString(actor, 50),
			resolvedCatID, truncateString(resolvedCatName, 120),
			bookingTier, vehBreakdownJSON,
		).Scan(&savedID); err != nil {
			return err
		}
		if in.PromotionIDs != nil {
			if err := syncEventPromotionsTx(ctx, tx, savedID, kode, in.PromotionIDs, actor); err != nil {
				return err
			}
		}
		return nil
	})
	if err != nil {
		return nil, err
	}

	list, err := r.ListEventCalendar(ctx, "", "", "", 0)
	if err != nil {
		return nil, err
	}
	for i := range list {
		if list[i].EventID == savedID {
			return &list[i], nil
		}
	}
	return nil, domain.ErrNotFound
}

// DecideEventBooking executes PIC assignment or SPV Event approval/rejection/cancellation,
// atomically locking the calendar slot on APPROVE and dispatching a WhatsApp notification.
func (r *BackofficeRepository) DecideEventBooking(
	ctx context.Context,
	eventID int64,
	in domain.EventApprovalDecisionInput,
	actor string,
) (*domain.EventApprovalDecisionResult, error) {
	action := strings.ToUpper(strings.TrimSpace(in.Action))
	if action != "APPROVE" && action != "REJECT" && action != "CANCEL" && action != "ASSIGN_PIC" {
		return nil, fmt.Errorf("%w: action harus APPROVE, REJECT, CANCEL, atau ASSIGN_PIC", domain.ErrInvalidInput)
	}

	tenantFilter := domain.EffectiveTenantFilter(ctx)
	var updated domain.EventCalendarItem

	err := database.WithTx(ctx, r.pool, pgx.TxOptions{}, func(tx pgx.Tx) error {
		var curCat, curDate, curSlot, curStatus string
		var curTenant *int64
		var curEstTotal, curPaidAmt float64
		if err := tx.QueryRow(ctx, `
			SELECT
				tenant_id,
				COALESCE(event_category, 'KUNJUNGAN'),
				COALESCE(TO_CHAR(event_start_date, 'YYYY-MM-DD'), ''),
				COALESCE(slot_code, ''),
				COALESCE(approval_status, 'PENDING_CONFIRMATION'),
				COALESCE(estimated_package_total, 0)::float8,
				COALESCE(paid_amount, 0)::float8
			FROM public.t_event
			WHERE event_id = $1
			  AND ($2::bigint IS NULL OR tenant_id IS NULL OR tenant_id = $2)
			FOR UPDATE
		`, eventID, tenantFilter).Scan(&curTenant, &curCat, &curDate, &curSlot, &curStatus, &curEstTotal, &curPaidAmt); err != nil {
			if errors.Is(err, pgx.ErrNoRows) {
				return domain.ErrNotFound
			}
			return err
		}

		var picPtr *int64
		if in.EventSalesID != nil && *in.EventSalesID > 0 {
			v := *in.EventSalesID
			picPtr = &v
		}

		switch action {
		case "ASSIGN_PIC":
			if _, err := tx.Exec(ctx, `
				UPDATE public.t_event
				SET event_sls_id         = COALESCE($2, event_sls_id),
				    event_sls_comm_prctg = CASE WHEN $3 > 0 THEN $3 ELSE event_sls_comm_prctg END,
				    location_name        = COALESCE(NULLIF($4, ''), location_name),
				    approval_notes       = COALESCE(NULLIF($5, ''), approval_notes),
				    updated_by           = $6,
				    updated_at           = NOW()
				WHERE event_id = $1
			`, eventID, picPtr, in.CommPercentage, strings.TrimSpace(in.LocationName), strings.TrimSpace(in.Notes), truncateString(actor, 50)); err != nil {
				return fmt.Errorf("assign pic to event: %w", err)
			}

		case "APPROVE":
			// Cek penguncian slot Wisata Quran sebelum menyetujui (VIP_CUSTOM cek overlap jam, Reguler cek slot_code)
			if curCat == domain.EventCategoryWisataQuran && curDate != "" && curSlot != "" && !strings.EqualFold(curSlot, "VIP_CUSTOM") {
				var clashID int64
				if err := tx.QueryRow(ctx, `
					SELECT event_id
					FROM public.t_event
					WHERE COALESCE(tenant_id, 0) = COALESCE($1::bigint, 0)
					  AND event_category = 'WISATA_QURAN'
					  AND event_start_date = $2::date
					  AND UPPER(COALESCE(slot_code, '')) = UPPER($3)
					  AND approval_status IN ('APPROVED', 'WAITING_PAYMENT', 'PAYMENT_SUBMITTED')
					  AND COALESCE(is_active, true) = true
					  AND event_id <> $4
					LIMIT 1
				`, curTenant, curDate, curSlot, eventID).Scan(&clashID); err == nil && clashID > 0 {
					return &domain.ShiftCloseGuardError{
						Code:    "EVENT_SLOT_ALREADY_LOCKED",
						Message: fmt.Sprintf("Tanggal %s sesi %s sudah dikunci oleh Event #%d. Tidak dapat menyetujui jadwal ganda.", curDate, curSlot, clashID),
					}
				}
			}
			// Jika reservasi memiliki paket berbayar dan belum ada pembayaran terverifikasi:
			// masuk status WAITING_PAYMENT (booking 24 jam) + SOFT-BOOK stok paket otomatis!
			requiresPayment := curEstTotal > 0 && curPaidAmt <= 0
			if requiresPayment {
				if _, err := tx.Exec(ctx, `
					UPDATE public.t_event
					SET approval_status             = 'WAITING_PAYMENT',
					    is_active                   = TRUE,
					    is_current_event            = FALSE,
					    event_status                = 'Menunggu Pembayaran',
					    event_closed_at             = NULL,
					    hold_expires_at             = NULL,
					    payment_deadline_at         = NOW() + INTERVAL '24 hours',
					    payment_timer_paused        = FALSE,
					    payment_timer_remaining_sec = NULL,
					    last_confirmed_at           = NOW(),
					    cancel_reason               = NULL,
					    event_sls_id                = COALESCE($2, event_sls_id),
					    event_sls_comm_prctg        = CASE WHEN $3 > 0 THEN $3 ELSE event_sls_comm_prctg END,
					    location_name               = COALESCE(NULLIF($4, ''), location_name),
					    approved_by                 = $5,
					    approved_at                 = NOW(),
					    approval_notes              = NULLIF($6, ''),
					    updated_by                  = $5,
					    updated_at                  = NOW()
					WHERE event_id = $1
				`, eventID, picPtr, in.CommPercentage, strings.TrimSpace(in.LocationName), truncateString(actor, 50), strings.TrimSpace(in.Notes)); err != nil {
					return fmt.Errorf("approve event to waiting_payment: %w", err)
				}
				// Soft-book stok paket (24 jam) sejak WA konfirmasi jadwal dikirim
				if _, sErr := reserveEventPackageStockTx(ctx, tx, eventID, domain.EventStockResSoftHold, actor, "Soft-Book 24 jam saat konfirmasi jadwal & WA dikirim"); sErr != nil {
					return fmt.Errorf("soft-book event package stock: %w", sErr)
				}
			} else {
				if _, err := tx.Exec(ctx, `
					UPDATE public.t_event
					SET approval_status             = 'APPROVED',
					    is_active                   = TRUE,
					    is_current_event            = TRUE,
					    event_status                = 'Aktif',
					    event_closed_at             = NULL,
					    hold_expires_at             = NULL,
					    payment_deadline_at         = NULL,
					    payment_timer_paused        = FALSE,
					    last_confirmed_at           = NOW(),
					    cancel_reason               = NULL,
					    event_sls_id                = COALESCE($2, event_sls_id),
					    event_sls_comm_prctg        = CASE WHEN $3 > 0 THEN $3 ELSE event_sls_comm_prctg END,
					    location_name               = COALESCE(NULLIF($4, ''), location_name),
					    approved_by                 = $5,
					    approved_at                 = NOW(),
					    approval_notes              = NULLIF($6, ''),
					    updated_by                  = $5,
					    updated_at                  = NOW()
					WHERE event_id = $1
				`, eventID, picPtr, in.CommPercentage, strings.TrimSpace(in.LocationName), truncateString(actor, 50), strings.TrimSpace(in.Notes)); err != nil {
					return fmt.Errorf("approve event booking: %w", err)
				}
				_, _ = reserveEventPackageStockTx(ctx, tx, eventID, domain.EventStockResHardBooked, actor, "Hard-Book paket saat jadwal disetujui")
			}

		case "REJECT", "CANCEL":
			nextApproval := domain.EventApprovalRejected
			nextStatus := "Ditolak"
			if action == "CANCEL" {
				nextApproval = domain.EventApprovalCancelled
				nextStatus = "Batal"
			}
			if _, err := tx.Exec(ctx, `
				UPDATE public.t_event
				SET approval_status             = $2,
				    is_active                   = FALSE,
				    is_current_event            = FALSE,
				    event_status                = $3,
				    event_closed_at             = NOW(),
				    hold_expires_at             = NULL,
				    payment_deadline_at         = NULL,
				    payment_timer_paused        = FALSE,
				    payment_timer_remaining_sec = NULL,
				    cancel_reason               = NULLIF($4, ''),
				    approval_notes              = NULLIF($4, ''),
				    approved_by                 = $5,
				    approved_at                 = NOW(),
				    updated_by                  = $5,
				    updated_at                  = NOW()
				WHERE event_id = $1
			`, eventID, nextApproval, nextStatus, strings.TrimSpace(in.Notes), truncateString(actor, 50)); err != nil {
				return fmt.Errorf("reject/cancel event booking: %w", err)
			}
			// Automatically release any soft-booked / hard-booked package stock
			if relErr := releaseEventPackageStockTx(ctx, tx, eventID, actor, "Stok dilepas karena reservasi "+nextStatus); relErr != nil {
				return fmt.Errorf("release event package stock: %w", relErr)
			}
		}

		if (action == "APPROVE" || action == "ASSIGN_PIC") && in.PromotionIDs != nil {
			var evCode string
			_ = tx.QueryRow(ctx, `SELECT COALESCE(BTRIM(kode_event), '') FROM public.t_event WHERE event_id = $1`, eventID).Scan(&evCode)
			if err := syncEventPromotionsTx(ctx, tx, eventID, evCode, in.PromotionIDs, actor); err != nil {
				return err
			}
		}

		return nil
	})
	if err != nil {
		return nil, err
	}

	items, err := r.ListEventCalendar(ctx, "", "", "", 0)
	if err != nil {
		return nil, err
	}
	found := false
	for i := range items {
		if items[i].EventID == eventID {
			updated = items[i]
			found = true
			break
		}
	}
	if !found {
		return nil, domain.ErrNotFound
	}

	shouldSendWA := action == "APPROVE" || action == "REJECT" || action == "CANCEL"
	if in.SendWhatsApp != nil {
		shouldSendWA = *in.SendWhatsApp
	}

	waStatus := "SKIPPED"
	waDetail := "Pengiriman WhatsApp dilewati."
	waURL := ""
	waMsg := ""

	if shouldSendWA && strings.TrimSpace(updated.VisitorPhone) != "" {
		statusURL := buildPublicReservationStatusURL(r.resolvePublicAppBaseURL(ctx, ""), updated.BookingCode)
		waAction := action
		if action == "APPROVE" && updated.ApprovalStatus == domain.EventApprovalWaitingPayment {
			waAction = "WAITING_PAYMENT"
		}
		waStatus, waDetail, waURL, waMsg = r.dispatchEventWhatsApp(ctx, updated, waAction, statusURL)
		_, _ = r.pool.Exec(ctx, `
			UPDATE public.t_event
			SET wa_notified_at = CASE WHEN $2 IN ('SENT_GATEWAY', 'MANUAL_LINK') THEN NOW() ELSE wa_notified_at END,
			    wa_notification_status = $2
			WHERE event_id = $1
		`, eventID, waStatus)
		now := time.Now()
		updated.WANotificationStatus = waStatus
		if waStatus == "SENT_GATEWAY" || waStatus == "MANUAL_LINK" {
			updated.WANotifiedAt = &now
		}
	} else if shouldSendWA {
		waStatus = "SKIPPED"
		waDetail = "Nomor WhatsApp pemesan belum diisi pada event ini."
	}

	r.RecordAuditLog(ctx, actor, action, "t_event", fmt.Sprintf("%d", eventID), nil, map[string]any{
		"booking_code": updated.BookingCode,
		"status":       updated.ApprovalStatus,
		"wa_status":    waStatus,
	}, "", fmt.Sprintf("%s jadwal event %s", action, updated.NamaEvent))

	return &domain.EventApprovalDecisionResult{
		Event:           updated,
		WhatsAppStatus:  waStatus,
		WhatsAppDetail:  waDetail,
		WhatsAppURL:     waURL,
		WhatsAppMessage: waMsg,
	}, nil
}

func (r *BackofficeRepository) dispatchWisataSubmitWhatsApp(
	ctx context.Context,
	booking domain.PublicBookingStatusResult,
	customerPhone string,
	picName string,
	picPhone string,
	statusURL string,
	publicBaseURL string,
) (status, detail, waURL, customerMsg string) {
	custDigits := NormalizeWAGatewayDigits(customerPhone)
	timeInfo := booking.SlotLabel
	if booking.StartTime != "" && booking.EndTime != "" && !strings.Contains(booking.SlotLabel, booking.StartTime) {
		timeInfo = fmt.Sprintf("%s (%s - %s WIB)", booking.SlotLabel, booking.StartTime, booking.EndTime)
	}

	picContactLine := picName
	if strings.TrimSpace(picPhone) != "" {
		picContactLine = fmt.Sprintf("%s (%s)", picName, strings.TrimSpace(picPhone))
	}

	// 1. Pesan ke Customer (format penuh, tanpa padding kolom sempit)
	custLines := []string{
		"Assalamu'alaikum Warahmatullahi Wabarakatuh,",
		fmt.Sprintf("Yth. *%s* (%s),", booking.VisitorContactName, booking.VisitorOrgName),
		"",
		"Terima kasih telah melakukan reservasi kunjungan *Wisata Quran*. Pengajuan Anda telah kami terima dan saat ini sedang menunggu persetujuan (*approval*) dari PIC kami.",
		"",
		"*Rincian Reservasi*",
		fmt.Sprintf("• *No. Booking:* %s", booking.BookingCode),
		fmt.Sprintf("• *Tanggal Kunjungan:* %s", booking.VisitDate),
		fmt.Sprintf("• *Sesi / Jam:* %s", timeInfo),
		fmt.Sprintf("• *Jumlah Peserta:* %d orang", booking.VisitorCount),
		fmt.Sprintf("• *PIC Layanan:* %s", picContactLine),
		"",
		"Pantau status reservasi Anda secara real-time melalui tautan berikut:",
		statusURL,
		"",
		"Terima kasih,",
		"*Tim Wisata Quran*",
	}
	customerMsg = strings.Join(custLines, "\n")
	if custDigits != "" {
		waURL = fmt.Sprintf("https://wa.me/%s?text=%s", custDigits, url.QueryEscape(customerMsg))
	}

	comm, err := r.GetCommunicationSettings(ctx)
	if err != nil || comm == nil || !strings.EqualFold(strings.TrimSpace(comm.WaSendMode), "gateway") {
		return "MANUAL_LINK", "Mode WhatsApp disetel ke Click-to-Chat (wa.me).", waURL, customerMsg
	}

	custSent := false
	var custErr error
	if custDigits != "" {
		_, _, custErr = DispatchWhatsAppWithConfig(ctx, comm, custDigits, customerMsg, "")
		custSent = custErr == nil
	}

	// 2. Pesan ke PIC (notifikasi approval -> syspropos.sygmacorp.com)
	picDigits := NormalizeWAGatewayDigits(picPhone)
	if picDigits != "" {
		approvalURL := strings.TrimRight(publicBaseURL, "/") + "/backoffice/event-calendar?tab=approvals"
		picLines := []string{
			"*PERMINTAAN APPROVAL WISATA QURAN*",
			"",
			fmt.Sprintf("Assalamu'alaikum *%s*, terdapat reservasi kunjungan Wisata Quran baru yang membutuhkan persetujuan Anda:", picName),
			"",
			fmt.Sprintf("• *No. Booking:* %s", booking.BookingCode),
			fmt.Sprintf("• *Lembaga:* %s (%s)", booking.VisitorOrgName, booking.VisitorOriginCity),
			fmt.Sprintf("• *Pemesan:* %s (WA: %s)", booking.VisitorContactName, customerPhone),
			fmt.Sprintf("• *Tanggal:* %s", booking.VisitDate),
			fmt.Sprintf("• *Sesi / Jam:* %s", timeInfo),
			fmt.Sprintf("• *Peserta & Kendaraan:* %d orang | %s (%d unit)", booking.VisitorCount, booking.VehicleType, booking.VehicleCount),
			"",
			"Silakan tinjau dan lakukan *Approve* melalui Backoffice SYSPro POS:",
			approvalURL,
		}
		picMsg := strings.Join(picLines, "\n")
		if _, _, pErr := DispatchWhatsAppWithConfig(ctx, comm, picDigits, picMsg, ""); pErr != nil {
			log.Printf("[WISATA WA] Gagal kirim notifikasi approval ke PIC (%s): %v", picDigits, pErr)
		} else {
			log.Printf("[WISATA WA] Notifikasi approval terkirim ke PIC %s (%s) untuk booking %s", picName, picDigits, booking.BookingCode)
		}
	}

	if custSent {
		return "SENT_GATEWAY", fmt.Sprintf("Konfirmasi WA terkirim ke customer (%s) & notifikasi approval dikirim ke PIC (%s).", custDigits, picName), waURL, customerMsg
	}
	return "FAILED", fmt.Sprintf("Gagal mengirim WA otomatis ke customer (%v).", custErr), waURL, customerMsg
}

func (r *BackofficeRepository) dispatchEventWhatsApp(
	ctx context.Context,
	ev domain.EventCalendarItem,
	action string,
	statusURL string,
) (status, detail, waURL, message string) {
	digits := NormalizeWAGatewayDigits(ev.VisitorPhone)
	if digits == "" {
		return "SKIPPED", "Nomor WhatsApp tidak valid.", "", ""
	}
	publicBase := r.resolveWisataPublicBaseURL(ctx, "")
	if strings.TrimSpace(statusURL) == "" && strings.TrimSpace(ev.BookingCode) != "" {
		statusURL = buildPublicReservationStatusURL(publicBase, ev.BookingCode)
	}

	comm, commErr := r.GetCommunicationSettings(ctx)
	var tenantID int64
	if ev.TenantID != nil {
		tenantID = *ev.TenantID
	}
	_, picName, picPhone := r.resolveWisataPICContact(ctx, tenantID, ev.EventSalesID, comm)
	if strings.TrimSpace(ev.PICName) != "" {
		picName = strings.TrimSpace(ev.PICName)
	}
	picContactLine := picName
	if strings.TrimSpace(picPhone) != "" {
		picContactLine = fmt.Sprintf("%s (%s)", picName, strings.TrimSpace(picPhone))
	}

	timeInfo := "All Day"
	if !ev.IsAllDay && ev.EventStartTime != "" && ev.EventEndTime != "" {
		timeInfo = fmt.Sprintf("%s - %s WIB", ev.EventStartTime, ev.EventEndTime)
	}
	if ev.SlotCode != "" {
		timeInfo = fmt.Sprintf("%s (%s)", ev.SlotCode, timeInfo)
	}

	contact := ev.VisitorContactName
	if contact == "" {
		contact = "Bapak/Ibu"
	}
	org := ev.VisitorOrgName
	if org == "" {
		org = ev.NamaEvent
	}

	var approvalPDFRelURL string

	switch action {
	case "SUBMITTED":
		lines := []string{
			"Assalamu'alaikum Warahmatullahi Wabarakatuh,",
			fmt.Sprintf("Yth. *%s* (%s),", contact, org),
			"",
			"Terima kasih telah melakukan reservasi *Wisata Quran*. Pengajuan Anda sedang dikonfirmasi oleh tim kami.",
			"",
			"*Rincian Reservasi*",
			fmt.Sprintf("• *No. Booking:* %s", ev.BookingCode),
			fmt.Sprintf("• *Tanggal:* %s", ev.EventStartDate),
			fmt.Sprintf("• *Sesi / Jam:* %s", timeInfo),
			fmt.Sprintf("• *Peserta:* %d orang", ev.VisitorCount),
			fmt.Sprintf("• *PIC Layanan:* %s", picContactLine),
		}
		if statusURL != "" {
			lines = append(lines, "", "Pantau status reservasi Anda pada halaman berikut:", statusURL)
		}
		lines = append(lines, "", "Terima kasih,", "*Tim Wisata Quran*")
		message = strings.Join(lines, "\n")

	case "WAITING_PAYMENT":
		if pdfRel, pErr := r.GenerateWisataApprovalPDF(ctx, ev, picName, picPhone, statusURL); pErr == nil {
			approvalPDFRelURL = pdfRel
		} else {
			log.Printf("[WISATA WA] Gagal generate PDF persetujuan (%s): %v", ev.BookingCode, pErr)
		}
		deadlineStr := "24 jam sejak pesan ini dikirim"
		if ev.PaymentDeadlineAt != nil {
			deadlineStr = ev.PaymentDeadlineAt.In(jakartaLoc()).Format("02 Jan 2006 15:04 WIB")
		}
		lines := []string{
			"Assalamu'alaikum Warahmatullahi Wabarakatuh,",
			fmt.Sprintf("Yth. *%s* (%s),", contact, org),
			"",
			"Alhamdulillah, jadwal *Wisata Quran / Kunjungan* Anda telah *DISETUJUI* oleh tim kami dan stok paket telah di-booking selama 24 jam.",
			"",
			"*Rincian Persetujuan Jadwal*",
			fmt.Sprintf("• *No. Booking:* %s", ev.BookingCode),
			fmt.Sprintf("• *Tanggal:* %s", ev.EventStartDate),
			fmt.Sprintf("• *Sesi / Jam:* %s", timeInfo),
			fmt.Sprintf("• *Peserta:* %d orang", ev.VisitorCount),
			fmt.Sprintf("• *Paket:* %s", ev.PackageName),
			fmt.Sprintf("• *Total Tagihan:* Rp %s", formatRupiahInt(ev.EstimatedPackageTotal)),
			fmt.Sprintf("• *Batas Pembayaran:* %s", deadlineStr),
			fmt.Sprintf("• *PIC Layanan:* %s", picContactLine),
			"",
			"Dokumen Persetujuan Jadwal (PDF) kami lampirkan pada pesan berikutnya. Silakan lakukan pembayaran dan pantau status reservasi Anda melalui halaman berikut:",
			statusURL,
			"",
			"Terima kasih,",
			"*Tim Wisata Quran & Event*",
		}
		message = strings.Join(lines, "\n")

	case "PAYMENT_VERIFIED":
		if pdfRel, pErr := r.GenerateWisataApprovalPDF(ctx, ev, picName, picPhone, statusURL); pErr == nil {
			approvalPDFRelURL = pdfRel
		}
		payLabel := "LUNAS"
		rem := ev.EstimatedPackageTotal - ev.PaidAmount
		if rem > 0 {
			payLabel = fmt.Sprintf("DP Terverifikasi (Sisa Pelunasan: Rp %s)", formatRupiahInt(rem))
		}
		lines := []string{
			"Assalamu'alaikum Warahmatullahi Wabarakatuh,",
			fmt.Sprintf("Yth. *%s* (%s),", contact, org),
			"",
			"Alhamdulillah, pembayaran reservasi *Wisata Quran* Anda telah *DIVERIFIKASI*. Jadwal kunjungan dan stok paket Anda kini *RESMI TERKUNCI*.",
			"",
			"*Rincian Pembayaran & Jadwal*",
			fmt.Sprintf("• *No. Booking:* %s", ev.BookingCode),
			fmt.Sprintf("• *Tanggal & Sesi:* %s (%s)", ev.EventStartDate, timeInfo),
			fmt.Sprintf("• *Total Dibayar:* Rp %s", formatRupiahInt(ev.PaidAmount)),
			fmt.Sprintf("• *Status Pembayaran:* %s", payLabel),
			fmt.Sprintf("• *PIC Layanan:* %s", picContactLine),
		}
		if statusURL != "" {
			lines = append(lines, "", "Dokumen Persetujuan Resmi (PDF) kami lampirkan pada pesan berikutnya. Lihat status resmi reservasi Anda di:", statusURL)
		}
		lines = append(lines, "", "Mohon hadir 15 menit sebelum sesi dimulai. Terima kasih,", "*Tim Wisata Quran*")
		message = strings.Join(lines, "\n")

	case "PAYMENT_REJECTED":
		lines := []string{
			"Assalamu'alaikum Warahmatullahi Wabarakatuh,",
			fmt.Sprintf("Yth. *%s* (%s),", contact, org),
			"",
			fmt.Sprintf("Mohon maaf, bukti konfirmasi pembayaran untuk kode booking *%s* belum dapat diverifikasi oleh Tim Keuangan.", ev.BookingCode),
			"Silakan unggah ulang bukti transfer yang sesuai dalam waktu *24 jam* melalui halaman status berikut:",
			statusURL,
			"",
			"Terima kasih,",
			"*Tim Keuangan & Wisata Quran*",
		}
		message = strings.Join(lines, "\n")

	case "APPROVE":
		if pdfRel, pErr := r.GenerateWisataApprovalPDF(ctx, ev, picName, picPhone, statusURL); pErr == nil {
			approvalPDFRelURL = pdfRel
		} else {
			log.Printf("[WISATA WA] Gagal generate PDF persetujuan (%s): %v", ev.BookingCode, pErr)
		}
		lines := []string{
			"Assalamu'alaikum Warahmatullahi Wabarakatuh,",
			fmt.Sprintf("Yth. *%s* (%s),", contact, org),
			"",
			"Alhamdulillah, pengajuan kunjungan *Wisata Quran* Anda telah *DISETUJUI (APPROVED)*. Jadwal kunjungan telah *DIKUNCI* khusus untuk rombongan Anda.",
			"",
			"*Rincian Kunjungan*",
			fmt.Sprintf("• *No. Booking:* %s", ev.BookingCode),
			fmt.Sprintf("• *Tanggal:* %s", ev.EventStartDate),
			fmt.Sprintf("• *Sesi / Jam:* %s", timeInfo),
			fmt.Sprintf("• *Jumlah Peserta:* %d orang", ev.VisitorCount),
			fmt.Sprintf("• *PIC Layanan:* %s", picContactLine),
		}
		if ev.ApprovalNotes != "" {
			lines = append(lines, fmt.Sprintf("• *Catatan:* %s", ev.ApprovalNotes))
		}
		lines = append(lines, "", "Dokumen Persetujuan Kunjungan (PDF) kami lampirkan pada pesan berikutnya.")
		if statusURL != "" {
			lines = append(lines, "Pantau detail & status reservasi Anda secara real-time di:", statusURL)
		}
		lines = append(lines, "", "Mohon hadir 15 menit sebelum sesi dimulai. Terima kasih,", "*Tim Wisata Quran*")
		message = strings.Join(lines, "\n")

	default:
		reason := ev.CancelReason
		if reason == "" {
			reason = "Slot jadwal belum tersedia / perlu penyesuaian waktu."
		}
		lines := []string{
			"Assalamu'alaikum Warahmatullahi Wabarakatuh,",
			fmt.Sprintf("Yth. *%s* (%s),", contact, org),
			"",
			fmt.Sprintf("Mohon maaf, pengajuan jadwal *%s* (No. Booking: *%s*) untuk tanggal *%s* (%s) belum dapat disetujui atau dibatalkan.", ev.NamaEvent, ev.BookingCode, ev.EventStartDate, timeInfo),
			fmt.Sprintf("*Catatan:* %s", reason),
		}
		if statusURL != "" {
			lines = append(lines, "", "Lihat status reservasi Anda di:", statusURL)
		}
		lines = append(lines, "", "Silakan memilih tanggal alternatif melalui halaman Kalender Wisata Quran kami. Terima kasih.")
		message = strings.Join(lines, "\n")
	}

	waURL = fmt.Sprintf("https://wa.me/%s?text=%s", digits, url.QueryEscape(message))

	if commErr == nil && comm != nil && strings.EqualFold(strings.TrimSpace(comm.WaSendMode), "wa_me") {
		return "MANUAL_LINK", "Mode WhatsApp disetel ke Click-to-Chat (wa.me) - klik tombol Kirim WA untuk mengirim langsung.", waURL, message
	}
	if commErr != nil || comm == nil || strings.TrimSpace(comm.WaAPIURL) == "" {
		return "MANUAL_LINK", "Gateway WhatsApp API belum dikonfigurasi - klik tombol Kirim WA (wa.me) untuk mengirim langsung.", waURL, message
	}

	// Kirim Pesan 1: Teks konfirmasi penuh (agar tampil full-width, tidak terjepit lebar kartu PDF)
	statusCode, _, sendErr := DispatchWhatsAppWithConfig(ctx, comm, digits, message, "")
	if sendErr != nil {
		return "FAILED", fmt.Sprintf("Gagal mengirim via WA Gateway (%v) - gunakan tombol Kirim WA manual.", sendErr), waURL, message
	}

	// Kirim Pesan 2: Lampiran PDF Persetujuan dengan caption 1 baris ringkas
	if approvalPDFRelURL != "" {
		pdfCaption := fmt.Sprintf("Dokumen Persetujuan Kunjungan Wisata Quran (*%s*)", ev.BookingCode)
		if pdfCode, _, pdfErr := DispatchWhatsAppWithConfig(ctx, comm, digits, pdfCaption, approvalPDFRelURL); pdfErr != nil {
			log.Printf("[WISATA WA] Teks terkirim, namun gagal kirim PDF persetujuan (%s): %v", ev.BookingCode, pdfErr)
			return "SENT_GATEWAY", fmt.Sprintf("Teks konfirmasi penuh terkirim ke %s (HTTP %d), tetapi lampiran PDF gagal: %v", digits, statusCode, pdfErr), waURL, message
		} else {
			return "SENT_GATEWAY", fmt.Sprintf("Teks konfirmasi penuh & Dokumen Persetujuan PDF berhasil dikirim ke %s (HTTP %d).", digits, pdfCode), waURL, message
		}
	}

	return "SENT_GATEWAY", fmt.Sprintf("Notifikasi WhatsApp otomatis berhasil dikirim ke %s (HTTP %d).", digits, statusCode), waURL, message
}

func formatRupiahInt(v float64) string {
	n := int64(v + 0.5)
	neg := n < 0
	if neg {
		n = -n
	}
	s := fmt.Sprintf("%d", n)
	var b strings.Builder
	if neg {
		b.WriteByte('-')
	}
	rem := len(s) % 3
	if rem > 0 {
		b.WriteString(s[:rem])
		if len(s) > rem {
			b.WriteByte('.')
		}
	}
	for i := rem; i < len(s); i += 3 {
		if i > rem {
			b.WriteByte('.')
		}
		b.WriteString(s[i : i+3])
	}
	return b.String()
}
