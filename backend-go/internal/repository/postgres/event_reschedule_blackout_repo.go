package postgres

import (
	"context"
	"errors"
	"fmt"
	"net/url"
	"strings"
	"time"

	"github.com/jackc/pgx/v5"

	"syspro-pos/backend/internal/database"
	"syspro-pos/backend/internal/domain"
)

func (r *BackofficeRepository) ListEventBlackoutDates(ctx context.Context, tenantID int64, category, dateFrom, dateTo string) ([]domain.EventBlackoutDate, error) {
	tid := tenantID
	if tid <= 0 {
		if f := domain.EffectiveTenantFilter(ctx); f != nil && *f > 0 {
			tid = *f
		} else {
			tid = r.resolvePublicTenantID(ctx, 0)
		}
	}
	cat := ""
	if strings.TrimSpace(category) != "" && !strings.EqualFold(strings.TrimSpace(category), "ALL") {
		cat = normalizeEventCategory(category)
	}

	rows, err := r.pool.Query(ctx, `
		SELECT
			blackout_id, tenant_id, event_category,
			TO_CHAR(blackout_date, 'YYYY-MM-DD'),
			COALESCE(BTRIM(slot_code), ''),
			COALESCE(reason, ''),
			COALESCE(is_active, true),
			COALESCE(created_by, ''),
			created_at
		FROM public.t_event_blackout_date
		WHERE ($1::bigint <= 0 OR tenant_id IS NULL OR tenant_id = $1)
		  AND ($2 = '' OR event_category = $2)
		  AND ($3 = '' OR blackout_date >= NULLIF($3, '')::date)
		  AND ($4 = '' OR blackout_date <= NULLIF($4, '')::date)
		  AND COALESCE(is_active, true) = true
		ORDER BY blackout_date ASC, blackout_id ASC
		LIMIT 200
	`, tid, cat, strings.TrimSpace(dateFrom), strings.TrimSpace(dateTo))
	if err != nil {
		return nil, fmt.Errorf("list event blackout dates: %w", err)
	}
	defer rows.Close()

	items := make([]domain.EventBlackoutDate, 0)
	for rows.Next() {
		var it domain.EventBlackoutDate
		if err := rows.Scan(
			&it.BlackoutID, &it.TenantID, &it.EventCategory,
			&it.BlackoutDate, &it.SlotCode, &it.Reason,
			&it.IsActive, &it.CreatedBy, &it.CreatedAt,
		); err != nil {
			return nil, err
		}
		items = append(items, it)
	}
	return items, rows.Err()
}

func (r *BackofficeRepository) UpsertEventBlackoutDate(ctx context.Context, in domain.EventBlackoutDateUpsertInput, actor string) (*domain.EventBlackoutDate, error) {
	bDate := strings.TrimSpace(in.BlackoutDate)
	reason := strings.TrimSpace(in.Reason)
	if bDate == "" || reason == "" {
		return nil, fmt.Errorf("%w: blackout_date dan reason wajib diisi", domain.ErrInvalidInput)
	}
	if _, err := time.Parse("2006-01-02", bDate); err != nil {
		return nil, fmt.Errorf("%w: format blackout_date harus YYYY-MM-DD", domain.ErrInvalidInput)
	}
	cat := domain.EventCategoryWisataQuran
	if strings.TrimSpace(in.EventCategory) != "" {
		cat = normalizeEventCategory(in.EventCategory)
	}
	slot := strings.ToUpper(strings.TrimSpace(in.SlotCode))
	active := true
	if in.IsActive != nil {
		active = *in.IsActive
	}

	tid := int64(1)
	if wTid := domain.EffectiveTenantWriteID(ctx); wTid != nil && *wTid > 0 {
		tid = *wTid
	} else {
		tid = r.resolvePublicTenantID(ctx, 0)
	}

	var out domain.EventBlackoutDate
	if in.BlackoutID > 0 {
		err := r.pool.QueryRow(ctx, `
			UPDATE public.t_event_blackout_date
			SET event_category = $2,
			    blackout_date = $3::date,
			    slot_code = NULLIF($4, ''),
			    reason = $5,
			    is_active = $6,
			    updated_by = $7,
			    updated_at = NOW()
			WHERE blackout_id = $1
			  AND ($8::bigint IS NULL OR tenant_id IS NULL OR tenant_id = $8)
			RETURNING blackout_id, tenant_id, event_category, TO_CHAR(blackout_date, 'YYYY-MM-DD'),
			          COALESCE(BTRIM(slot_code), ''), reason, is_active, COALESCE(created_by, ''), created_at
		`, in.BlackoutID, cat, bDate, slot, truncateString(reason, 200), active, truncateString(actor, 80), domain.EffectiveTenantFilter(ctx)).Scan(
			&out.BlackoutID, &out.TenantID, &out.EventCategory, &out.BlackoutDate,
			&out.SlotCode, &out.Reason, &out.IsActive, &out.CreatedBy, &out.CreatedAt,
		)
		if err != nil {
			if errors.Is(err, pgx.ErrNoRows) {
				return nil, domain.ErrNotFound
			}
			return nil, fmt.Errorf("update event blackout date: %w", err)
		}
		return &out, nil
	}

	err := r.pool.QueryRow(ctx, `
		INSERT INTO public.t_event_blackout_date (
			tenant_id, event_category, blackout_date, slot_code, reason, is_active, created_by, updated_by
		)
		VALUES ($1, $2, $3::date, NULLIF($4, ''), $5, $6, $7, $7)
		RETURNING blackout_id, tenant_id, event_category, TO_CHAR(blackout_date, 'YYYY-MM-DD'),
		          COALESCE(BTRIM(slot_code), ''), reason, is_active, COALESCE(created_by, ''), created_at
	`, tid, cat, bDate, slot, truncateString(reason, 200), active, truncateString(actor, 80)).Scan(
		&out.BlackoutID, &out.TenantID, &out.EventCategory, &out.BlackoutDate,
		&out.SlotCode, &out.Reason, &out.IsActive, &out.CreatedBy, &out.CreatedAt,
	)
	if err != nil {
		if strings.Contains(err.Error(), "uq_t_event_blackout_active") {
			return nil, &domain.ShiftCloseGuardError{
				Code:    "BLACKOUT_ALREADY_EXISTS",
				Message: "Tanggal/sesi tersebut sudah masuk daftar blackout aktif.",
			}
		}
		return nil, fmt.Errorf("insert event blackout date: %w", err)
	}
	return &out, nil
}

func (r *BackofficeRepository) DeleteEventBlackoutDate(ctx context.Context, blackoutID int64) error {
	tag, err := r.pool.Exec(ctx, `
		DELETE FROM public.t_event_blackout_date
		WHERE blackout_id = $1
		  AND ($2::bigint IS NULL OR tenant_id IS NULL OR tenant_id = $2)
	`, blackoutID, domain.EffectiveTenantFilter(ctx))
	if err != nil {
		return fmt.Errorf("delete event blackout date: %w", err)
	}
	if tag.RowsAffected() == 0 {
		return domain.ErrNotFound
	}
	return nil
}

func (r *BackofficeRepository) isSlotBlackedOut(ctx context.Context, tid int64, category, dateStr, slotCode string) (bool, string) {
	var reason string
	err := r.pool.QueryRow(ctx, `
		SELECT COALESCE(reason, 'Tanggal/sesi ditutup')
		FROM public.t_event_blackout_date
		WHERE is_active = TRUE
		  AND ($1::bigint <= 0 OR tenant_id IS NULL OR tenant_id = $1)
		  AND event_category = $2
		  AND blackout_date = $3::date
		  AND (COALESCE(BTRIM(slot_code), '') = '' OR UPPER(BTRIM(slot_code)) = UPPER($4))
		ORDER BY CASE WHEN COALESCE(BTRIM(slot_code), '') = '' THEN 0 ELSE 1 END
		LIMIT 1
	`, tid, category, dateStr, strings.TrimSpace(slotCode)).Scan(&reason)
	if err == nil {
		return true, reason
	}
	return false, ""
}

// RescheduleEventBySPV atomically moves an event to a new date & slot, verifying blackout & lock conflicts,
// recording reschedule audit fields, and optionally dispatching a WhatsApp notification.
func (r *BackofficeRepository) RescheduleEventBySPV(
	ctx context.Context,
	eventID int64,
	in domain.EventRescheduleInput,
	actor string,
) (*domain.EventApprovalDecisionResult, error) {
	newDate := strings.TrimSpace(in.NewDate)
	newSlot := strings.ToUpper(strings.TrimSpace(in.NewSlotCode))
	if newDate == "" || newSlot == "" {
		return nil, fmt.Errorf("%w: new_date dan new_slot_code wajib diisi", domain.ErrInvalidInput)
	}
	if _, err := time.Parse("2006-01-02", newDate); err != nil {
		return nil, fmt.Errorf("%w: format new_date harus YYYY-MM-DD", domain.ErrInvalidInput)
	}

	tenantFilter := domain.EffectiveTenantFilter(ctx)
	var curTenantID *int64
	var curCat, curDate, curSlot, curStatus string
	err := r.pool.QueryRow(ctx, `
		SELECT tenant_id, COALESCE(event_category, 'WISATA_QURAN'),
		       COALESCE(TO_CHAR(event_start_date, 'YYYY-MM-DD'), ''),
		       COALESCE(BTRIM(slot_code), ''),
		       COALESCE(approval_status, 'APPROVED')
		FROM public.t_event
		WHERE event_id = $1
		  AND ($2::bigint IS NULL OR tenant_id IS NULL OR tenant_id = $2)
	`, eventID, tenantFilter).Scan(&curTenantID, &curCat, &curDate, &curSlot, &curStatus)
	if err != nil {
		if errors.Is(err, pgx.ErrNoRows) {
			return nil, domain.ErrNotFound
		}
		return nil, fmt.Errorf("load event for reschedule: %w", err)
	}

	tid := r.resolvePublicTenantID(ctx, 0)
	if curTenantID != nil && *curTenantID > 0 {
		tid = *curTenantID
	}

	// Verify target slot template
	var startTime, endTime string
	err = r.pool.QueryRow(ctx, `
		SELECT TO_CHAR(start_time, 'HH24:MI'), TO_CHAR(end_time, 'HH24:MI')
		FROM public.t_event_slot_template
		WHERE event_category = $1
		  AND UPPER(slot_code) = $2
		  AND is_active = TRUE
		  AND (tenant_id IS NULL OR tenant_id = $3)
		ORDER BY CASE WHEN tenant_id = $3 THEN 0 ELSE 1 END
		LIMIT 1
	`, curCat, newSlot, tid).Scan(&startTime, &endTime)
	if err != nil {
		if errors.Is(err, pgx.ErrNoRows) {
			return nil, fmt.Errorf("%w: sesi %s tidak ditemukan atau tidak aktif", domain.ErrInvalidInput, newSlot)
		}
		return nil, err
	}

	if blocked, reason := r.isSlotBlackedOut(ctx, tid, curCat, newDate, newSlot); blocked {
		return nil, &domain.ShiftCloseGuardError{
			Code:    "EVENT_DATE_BLACKOUT",
			Message: fmt.Sprintf("Tanggal/sesi tujuan %s (%s) sedang ditutup (%s).", newDate, newSlot, reason),
		}
	}

	reason := strings.TrimSpace(in.Reason)
	if reason == "" {
		reason = fmt.Sprintf("Penjadwalan ulang oleh SPV (%s %s -> %s %s)", curDate, curSlot, newDate, newSlot)
	}

	err = database.WithTx(ctx, r.pool, pgx.TxOptions{}, func(tx pgx.Tx) error {
		// Check conflict if moving into an already locked slot (other than self)
		var conflictID int64
		err := tx.QueryRow(ctx, `
			SELECT event_id
			FROM public.t_event
			WHERE event_id <> $1
			  AND COALESCE(tenant_id, $2) = $2
			  AND event_category = $3
			  AND event_start_date = $4::date
			  AND UPPER(COALESCE(slot_code, '')) = $5
			  AND approval_status = 'APPROVED'
			  AND COALESCE(is_active, true) = true
			LIMIT 1
			FOR UPDATE
		`, eventID, tid, curCat, newDate, newSlot).Scan(&conflictID)
		if err == nil && conflictID > 0 {
			return &domain.ShiftCloseGuardError{
				Code:    "EVENT_SLOT_ALREADY_LOCKED",
				Message: fmt.Sprintf("Slot tujuan %s (%s) sudah dikunci oleh rombongan lain.", newDate, newSlot),
			}
		}

		_, err = tx.Exec(ctx, `
			UPDATE public.t_event
			SET rescheduled_from_date = COALESCE(event_start_date, rescheduled_from_date),
			    rescheduled_from_slot = COALESCE(NULLIF(BTRIM(slot_code), ''), rescheduled_from_slot),
			    event_start_date = $2::date,
			    event_end_date = $2::date,
			    slot_code = $3,
			    event_start_time = $4::time,
			    event_end_time = $5::time,
			    is_all_day = false,
			    reschedule_count = COALESCE(reschedule_count, 0) + 1,
			    reschedule_reason = $6,
			    reschedule_request_status = CASE WHEN reschedule_request_status = 'REQUESTED' THEN 'APPROVED' ELSE reschedule_request_status END,
			    reschedule_requested_date = NULL,
			    reschedule_requested_slot = NULL,
			    updated_by = $7,
			    updated_at = NOW()
			WHERE event_id = $1
		`, eventID, newDate, newSlot, startTime, endTime, reason, truncateString(actor, 80))
		return err
	})
	if err != nil {
		if strings.Contains(err.Error(), "uq_t_event_locked_slot") {
			return nil, &domain.ShiftCloseGuardError{
				Code:    "EVENT_SLOT_ALREADY_LOCKED",
				Message: "Slot tujuan sudah dikunci oleh rombongan lain.",
			}
		}
		return nil, err
	}

	ev, err := r.getEventCalendarItemByID(ctx, eventID)
	if err != nil {
		return nil, err
	}

	sendWA := true
	if in.SendWhatsApp != nil {
		sendWA = *in.SendWhatsApp
	}
	waStatus, waDetail, waURL, waMsg := "SKIPPED", "Pengiriman WA tidak diminta.", "", ""
	if sendWA && ev.VisitorPhone != "" {
		waStatus, waDetail, waURL, waMsg = r.dispatchRescheduleWhatsApp(ctx, *ev, curDate, curSlot, reason)
		_, _ = r.pool.Exec(ctx, `
			UPDATE public.t_event
			SET wa_notified_at = CASE WHEN $2 IN ('SENT_GATEWAY', 'MANUAL_LINK') THEN NOW() ELSE wa_notified_at END,
			    wa_notification_status = $2
			WHERE event_id = $1
		`, eventID, waStatus)
	}

	return &domain.EventApprovalDecisionResult{
		Event:           *ev,
		WhatsAppStatus:  waStatus,
		WhatsAppDetail:  waDetail,
		WhatsAppURL:     waURL,
		WhatsAppMessage: waMsg,
	}, nil
}

// RequestPublicBookingReschedule allows a visitor to request a reschedule using BookingCode + last 4 digits of WA.
func (r *BackofficeRepository) RequestPublicBookingReschedule(
	ctx context.Context,
	bookingCode string,
	in domain.PublicRescheduleRequestInput,
) (*domain.PublicBookingStatusResult, error) {
	code := strings.ToUpper(strings.TrimSpace(bookingCode))
	last4 := strings.TrimSpace(in.PhoneLast4)
	reqDate := strings.TrimSpace(in.RequestedDate)
	reqSlot := strings.ToUpper(strings.TrimSpace(in.RequestedSlotCode))
	if code == "" || len(last4) < 4 || reqDate == "" || reqSlot == "" {
		return nil, fmt.Errorf("%w: kode booking, 4 digit terakhir WA, tanggal baru, dan sesi baru wajib diisi", domain.ErrInvalidInput)
	}
	parsedReqDate, err := time.ParseInLocation("2006-01-02", reqDate, wibLocation)
	if err != nil {
		return nil, fmt.Errorf("%w: format tanggal reschedule harus YYYY-MM-DD", domain.ErrInvalidInput)
	}

	var eventID int64
	var tidPtr *int64
	var curDate, phone, status, cat string
	err = r.pool.QueryRow(ctx, `
		SELECT event_id, tenant_id, COALESCE(TO_CHAR(event_start_date, 'YYYY-MM-DD'), ''),
		       COALESCE(visitor_phone, ''), COALESCE(approval_status, 'PENDING_CONFIRMATION'),
		       COALESCE(event_category, 'WISATA_QURAN')
		FROM public.t_event
		WHERE UPPER(COALESCE(booking_code, '')) = $1 OR UPPER(COALESCE(kode_event, '')) = $1
		LIMIT 1
	`, code).Scan(&eventID, &tidPtr, &curDate, &phone, &status, &cat)
	if err != nil {
		if errors.Is(err, pgx.ErrNoRows) {
			return nil, domain.ErrNotFound
		}
		return nil, err
	}
	if status == domain.EventApprovalCancelled || status == domain.EventApprovalRejected {
		return nil, fmt.Errorf("%w: booking yang sudah dibatalkan/ditolak tidak dapat di-reschedule", domain.ErrInvalidInput)
	}

	digits := normalizeWhatsAppDigits(phone)
	inDigits := strings.Map(func(r rune) rune {
		if r >= '0' && r <= '9' {
			return r
		}
		return -1
	}, last4)
	if len(digits) < 4 || len(inDigits) < 4 || !strings.HasSuffix(digits, inDigits[len(inDigits)-4:]) {
		return nil, fmt.Errorf("%w: 4 digit terakhir nomor WhatsApp tidak cocok dengan data reservasi", domain.ErrInvalidInput)
	}

	tid := r.resolvePublicTenantID(ctx, 0)
	if tidPtr != nil && *tidPtr > 0 {
		tid = *tidPtr
	}
	cms, _ := r.GetLPCMSConfig(ctx, tid, "wisata-quran")
	if cms != nil && !cms.AllowSelfReschedule {
		return nil, fmt.Errorf("%w: pengajuan reschedule mandiri sedang dinonaktifkan, silakan hubungi CS WhatsApp", domain.ErrInvalidInput)
	}

	nowWIB := time.Now().In(wibLocation)
	todayWIB := time.Date(nowWIB.Year(), nowWIB.Month(), nowWIB.Day(), 0, 0, 0, 0, wibLocation)
	if parsedReqDate.Before(todayWIB) {
		return nil, fmt.Errorf("%w: tanggal tujuan reschedule tidak boleh di masa lalu", domain.ErrInvalidInput)
	}
	if cms != nil && cms.RescheduleMinDaysBefore > 0 && curDate != "" {
		if curParsed, pErr := time.ParseInLocation("2006-01-02", curDate, wibLocation); pErr == nil {
			daysDiff := int(curParsed.Sub(todayWIB).Hours() / 24)
			if daysDiff < cms.RescheduleMinDaysBefore {
				return nil, fmt.Errorf("%w: pengajuan reschedule mandiri maksimal H-%d sebelum tanggal kunjungan (%s)", domain.ErrInvalidInput, cms.RescheduleMinDaysBefore, curDate)
			}
		}
	}

	if blocked, reason := r.isSlotBlackedOut(ctx, tid, cat, reqDate, reqSlot); blocked {
		return nil, &domain.ShiftCloseGuardError{
			Code:    "EVENT_DATE_BLACKOUT",
			Message: fmt.Sprintf("Tanggal/sesi tujuan %s (%s) sedang ditutup (%s).", reqDate, reqSlot, reason),
		}
	}

	// Ensure target slot isn't already locked
	var lockedID int64
	if err := r.pool.QueryRow(ctx, `
		SELECT event_id FROM public.t_event
		WHERE event_id <> $1
		  AND COALESCE(tenant_id, $2) = $2
		  AND event_category = $3
		  AND event_start_date = $4::date
		  AND UPPER(COALESCE(slot_code, '')) = $5
		  AND approval_status = 'APPROVED'
		  AND COALESCE(is_active, true) = true
		LIMIT 1
	`, eventID, tid, cat, reqDate, reqSlot).Scan(&lockedID); err == nil && lockedID > 0 {
		return nil, &domain.ShiftCloseGuardError{
			Code:    "EVENT_SLOT_ALREADY_LOCKED",
			Message: fmt.Sprintf("Slot tujuan %s (%s) sudah terkunci untuk rombongan lain.", reqDate, reqSlot),
		}
	}

	reason := strings.TrimSpace(in.Reason)
	if reason == "" {
		reason = "Permintaan perubahan jadwal mandiri dari halaman publik"
	}
	if _, err := r.pool.Exec(ctx, `
		UPDATE public.t_event
		SET reschedule_requested_date = $2::date,
		    reschedule_requested_slot = $3,
		    reschedule_requested_at = NOW(),
		    reschedule_request_status = 'REQUESTED',
		    reschedule_reason = $4,
		    updated_at = NOW()
		WHERE event_id = $1
	`, eventID, reqDate, reqSlot, reason); err != nil {
		return nil, fmt.Errorf("save reschedule request: %w", err)
	}

	return r.GetPublicBookingStatus(ctx, code)
}

func (r *BackofficeRepository) CheckInEvent(ctx context.Context, eventID int64, actor string) (*domain.EventCalendarItem, error) {
	err := database.WithTx(ctx, r.pool, pgx.TxOptions{}, func(tx pgx.Tx) error {
		tag, err := tx.Exec(ctx, `
			UPDATE public.t_event
			SET checked_in_at = COALESCE(checked_in_at, NOW()),
			    checked_in_by = COALESCE(NULLIF(checked_in_by, ''), $2),
			    updated_by    = $2,
			    updated_at    = NOW()
			WHERE event_id = $1
			  AND ($3::bigint IS NULL OR tenant_id IS NULL OR tenant_id = $3)
		`, eventID, truncateString(actor, 80), domain.EffectiveTenantFilter(ctx))
		if err != nil {
			return fmt.Errorf("check-in event: %w", err)
		}
		if tag.RowsAffected() == 0 {
			return domain.ErrNotFound
		}
		// Fulfill booked package stock (deduct physical qty_fisik & qty_on_hand + log OUT in t_stok_histori)
		if err := fulfillEventPackageStockTx(ctx, tx, eventID, actor); err != nil {
			return fmt.Errorf("fulfill event package stock on check-in: %w", err)
		}
		return nil
	})
	if err != nil {
		return nil, err
	}
	return r.getEventCalendarItemByID(ctx, eventID)
}

func (r *BackofficeRepository) SendEventReminderWhatsApp(ctx context.Context, eventID int64) (*domain.EventApprovalDecisionResult, error) {
	ev, err := r.getEventCalendarItemByID(ctx, eventID)
	if err != nil {
		return nil, err
	}
	tid := r.resolvePublicTenantID(ctx, 0)
	if ev.TenantID != nil && *ev.TenantID > 0 {
		tid = *ev.TenantID
	}
	cms, _ := r.GetLPCMSConfig(ctx, tid, "wisata-quran")

	digits := normalizeWhatsAppDigits(ev.VisitorPhone)
	if digits == "" {
		return nil, fmt.Errorf("%w: nomor WhatsApp rombongan tidak valid", domain.ErrInvalidInput)
	}
	timeInfo := fmt.Sprintf("%s (%s - %s WIB)", ev.SlotCode, ev.EventStartTime, ev.EventEndTime)
	if ev.IsAllDay {
		timeInfo = "All Day"
	}
	lines := []string{
		"Assalamu'alaikum Warahmatullahi Wabarakatuh,",
		fmt.Sprintf("Yth. *%s* (%s),", ev.VisitorContactName, ev.VisitorOrgName),
		"",
		"Pengingat jadwal kunjungan *Wisata Quran* rombongan Anda:",
		fmt.Sprintf("• Kode Booking : *%s*", ev.BookingCode),
		fmt.Sprintf("• Tanggal      : *%s*", ev.EventStartDate),
		fmt.Sprintf("• Sesi / Jam   : *%s*", timeInfo),
		fmt.Sprintf("• Peserta      : *%d orang*", ev.VisitorCount),
	}
	if ev.PackageName != "" {
		lines = append(lines, fmt.Sprintf("• Paket Mushaf : *%s*", ev.PackageName))
	}
	if ev.PICName != "" {
		lines = append(lines, fmt.Sprintf("• PIC Penyambut: *%s*", ev.PICName))
	}
	if cms != nil && cms.LocationAddress != "" {
		lines = append(lines, fmt.Sprintf("• Alamat       : %s", cms.LocationAddress))
	}
	if cms != nil && cms.MapsURL != "" {
		lines = append(lines, fmt.Sprintf("• Google Maps  : %s", cms.MapsURL))
	}
	lines = append(lines, "", "Mohon hadir 15 menit sebelum sesi dimulai. Sampai jumpa di Galeri Wisata Quran!", "— Tim Wisata Quran & Event")
	msg := strings.Join(lines, "\n")
	waURL := fmt.Sprintf("https://wa.me/%s?text=%s", digits, url.QueryEscape(msg))

	return &domain.EventApprovalDecisionResult{
		Event:           *ev,
		WhatsAppStatus:  "MANUAL_LINK",
		WhatsAppDetail:  "Link pengingat WhatsApp H-1 siap dikirim.",
		WhatsAppURL:     waURL,
		WhatsAppMessage: msg,
	}, nil
}

func (r *BackofficeRepository) dispatchRescheduleWhatsApp(ctx context.Context, ev domain.EventCalendarItem, oldDate, oldSlot, reason string) (string, string, string, string) {
	digits := normalizeWhatsAppDigits(ev.VisitorPhone)
	if digits == "" {
		return "SKIPPED", "Nomor WhatsApp tidak valid.", "", ""
	}
	msg := strings.Join([]string{
		"Assalamu'alaikum Warahmatullahi Wabarakatuh,",
		fmt.Sprintf("Yth. *%s* (%s),", ev.VisitorContactName, ev.VisitorOrgName),
		"",
		"Kami informasikan jadwal *Wisata Quran / Kunjungan* Anda telah *DIJADWALKAN ULANG (RESCHEDULE)* dan slot baru telah *DIKUNCI*:",
		"",
		fmt.Sprintf("• Kode Booking : *%s*", ev.BookingCode),
		fmt.Sprintf("• Jadwal Lama  : %s (%s)", oldDate, oldSlot),
		fmt.Sprintf("• Jadwal Baru  : *%s* — *%s (%s - %s WIB)*", ev.EventStartDate, ev.SlotCode, ev.EventStartTime, ev.EventEndTime),
		fmt.Sprintf("• Peserta      : *%d orang*", ev.VisitorCount),
		fmt.Sprintf("• Keterangan   : %s", reason),
		"",
		"Terima kasih atas pengertiannya. Sampai jumpa di jadwal baru!",
		"— Tim Wisata Quran & Event",
	}, "\n")
	waURL := fmt.Sprintf("https://wa.me/%s?text=%s", digits, url.QueryEscape(msg))
	return "MANUAL_LINK", "Notifikasi WA reschedule siap dikirim.", waURL, msg
}

func (r *BackofficeRepository) getEventCalendarItemByID(ctx context.Context, eventID int64) (*domain.EventCalendarItem, error) {
	items, err := r.ListEventCalendar(ctx, "", "", "", 0)
	if err != nil {
		return nil, err
	}
	for i := range items {
		if items[i].EventID == eventID {
			return &items[i], nil
		}
	}
	return nil, domain.ErrNotFound
}
