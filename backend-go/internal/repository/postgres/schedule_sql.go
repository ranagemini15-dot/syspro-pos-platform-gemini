package postgres

import (
	"fmt"
	"strings"
	"time"
)

// wibLocation mengunci seluruh evaluasi jadwal Promo & Event ke zona waktu Asia/Jakarta (WIB).
var wibLocation = func() *time.Location {
	if loc, err := time.LoadLocation("Asia/Jakarta"); err == nil {
		return loc
	}
	return time.FixedZone("WIB", 7*60*60)
}()

// formatLocalSchedule mengubah timestamp ke format WIB (YYYY-MM-DD, HH:MM:SS, MON..SUN).
func formatLocalSchedule(asOf time.Time) (dateStr, timeStr, dayCode string) {
	local := asOf.In(wibLocation)
	dateStr = local.Format("2006-01-02")
	timeStr = local.Format("15:04:05")
	dayCode = strings.ToUpper(local.Weekday().String()[:3])
	return dateStr, timeStr, dayCode
}

// Ekspresi waktu WIB langsung di PostgreSQL (tanpa menambah parameter $n).
const (
	sqlLocalDateWIB    = `(NOW() AT TIME ZONE 'Asia/Jakarta')::date`
	sqlLocalTimeWIB    = `(NOW() AT TIME ZONE 'Asia/Jakarta')::time`
	sqlLocalDayCodeWIB = `(ARRAY['SUN','MON','TUE','WED','THU','FRI','SAT'])[EXTRACT(DOW FROM (NOW() AT TIME ZONE 'Asia/Jakarta'))::int + 1]`
)

// sqlEventActiveStatusCond memvalidasi event aktif (belum ditutup/dibatalkan).
func sqlEventActiveStatusCond(alias string) string {
	return fmt.Sprintf(`(
COALESCE(%[1]s.is_active, true) = true
AND %[1]s.event_closed_at IS NULL
AND LOWER(COALESCE(%[1]s.event_status, 'Aktif')) NOT IN ('closed', 'selesai', 'batal', 'dibatalkan', 'cancelled', 'canceled', 'nonaktif')
)`, alias)
}

// sqlEventActiveOrUpcomingCond memvalidasi event yang masih aktif berjalan atau akan diselenggarakan (WIB),
// mengecualikan event yang sudah selesai, ditutup dini, ditolak, maupun dibatalkan.
func sqlEventActiveOrUpcomingCond(alias string) string {
	return fmt.Sprintf(`(
%s
AND UPPER(COALESCE(%[2]s.approval_status, 'APPROVED')) NOT IN ('REJECTED', 'CANCELLED')
AND (
COALESCE(%[2]s.event_end_date, %[2]s.event_start_date) IS NULL
OR COALESCE(%[2]s.event_end_date, %[2]s.event_start_date) >= %[3]s
)
)`, sqlEventActiveStatusCond(alias), alias, sqlLocalDateWIB)
}

// sqlEventWithinDateAndSlotCond menegakkan pewarisan tanggal & slot jam sesi Event (All Day / jam tertentu).
func sqlEventWithinDateAndSlotCond(alias, dateExpr, timeExpr string) string {
	return fmt.Sprintf(`(
		%s
		AND (%[2]s.event_start_date IS NULL OR %[3]s >= %[2]s.event_start_date)
		AND (
			COALESCE(%[2]s.event_end_date, %[2]s.event_start_date) IS NULL
			OR %[3]s <= COALESCE(%[2]s.event_end_date, %[2]s.event_start_date)
		)
		AND (
			COALESCE(%[2]s.is_all_day, true) = true
			OR (
				(%[2]s.event_start_time IS NULL OR %[4]s >= %[2]s.event_start_time)
				AND (%[2]s.event_end_time IS NULL OR %[4]s <= %[2]s.event_end_time)
			)
		)
	)`, sqlEventActiveStatusCond(alias), alias, dateExpr, timeExpr)
}

// Konstanta standar untuk tabel t_event (dipakai oleh backoffice_repo.go & menu_modules_repo.go).
var (
	sqlEventOngoingExpr = sqlEventActiveOrUpcomingCond("t_event")

	sqlEventLiveNowExpr = sqlEventWithinDateAndSlotCond("t_event", sqlLocalDateWIB, sqlLocalTimeWIB)
)
