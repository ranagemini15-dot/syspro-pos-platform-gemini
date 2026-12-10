package postgres

import (
	"context"
	"errors"
	"fmt"
	"strconv"
	"strings"
	"time"

	"github.com/jackc/pgx/v5"

	"syspro-pos/backend/internal/domain"
)

func loadJakartaLocation() *time.Location {
	loc, err := time.LoadLocation("Asia/Jakarta")
	if err != nil {
		return time.FixedZone("WIB", 7*3600)
	}
	return loc
}

func parseWIBBoundary(dateStr, timeStr string, endOfDay bool) (time.Time, bool) {
	d := strings.TrimSpace(dateStr)
	if d == "" {
		return time.Time{}, false
	}
	t := strings.TrimSpace(timeStr)
	if t == "" {
		if endOfDay {
			t = "23:59:59"
		} else {
			t = "00:00:00"
		}
	} else if len(t) == 5 {
		if endOfDay {
			t += ":59"
		} else {
			t += ":00"
		}
	}
	parsed, err := time.ParseInLocation("2006-01-02 15:04:05", d+" "+t, loadJakartaLocation())
	if err != nil {
		return time.Time{}, false
	}
	return parsed, true
}

func (r *UserRepository) deactivateUserAndRevokeSessions(
	ctx context.Context,
	userID int64,
	actor string,
	reason string,
	syncedValidUntil *time.Time,
) {
	uidStr := strconv.FormatInt(userID, 10)
	_, _ = r.pool.Exec(ctx, `
UPDATE public.t_user
SET active      = '0',
    is_login    = FALSE,
    valid_until = COALESCE($2, valid_until),
    updated_by  = $3,
    updated_at  = NOW()
WHERE BTRIM(user_id::text) = $1
`, uidStr, syncedValidUntil, actor)

	var sessTbl *string
	if err := r.pool.QueryRow(ctx, `SELECT to_regclass('public.t_user_sessions')::text`).Scan(&sessTbl); err == nil && sessTbl != nil && *sessTbl != "" {
		_, _ = r.pool.Exec(ctx, `
UPDATE public.t_user_sessions
SET status        = 'KICKED',
    logout_at     = NOW(),
    revoked_by    = $2,
    revoke_reason = $3
WHERE user_id = $1
  AND status = 'ACTIVE'
`, userID, actor, reason)
	}
}

// ValidateUserLifecycle memvalidasi status karyawan HRIS (untuk EMPLOYEE) serta masa aktif
// kegiatan t_event / t_pameran (untuk OUTSOURCE) secara real-time saat Login, Login PIN, dan Refresh.
func (r *UserRepository) ValidateUserLifecycle(ctx context.Context, userID int64) error {
	if userID <= 0 {
		return nil
	}

	var (
		active      bool
		userType    string
		roleID      int64
		userName    string
		employeeNIK string
		validUntil  *time.Time
		eventID     *int64
		pameranID   *int64
	)

	err := r.pool.QueryRow(ctx, `
SELECT
`+sqlBoolExpr("active")+`,
COALESCE(UPPER(BTRIM(user_type)), 'EMPLOYEE'),
COALESCE(role_id, 0),
COALESCE(user_name, ''),
COALESCE(BTRIM(employee_nik), ''),
valid_until,
event_id,
pameran_id
FROM public.t_user
WHERE deleted_at IS NULL
  AND BTRIM(user_id::text) = $1
LIMIT 1
`, strconv.FormatInt(userID, 10)).Scan(
		&active, &userType, &roleID, &userName, &employeeNIK, &validUntil, &eventID, &pameranID,
	)
	if err != nil {
		if errors.Is(err, pgx.ErrNoRows) {
			return domain.ErrUserInactive
		}
		return fmt.Errorf("validate user lifecycle: %w", err)
	}

	if roleID == domain.RoleIDDeveloper || userType == domain.UserTypeSystem || strings.EqualFold(strings.TrimSpace(userName), "admin") {
		return nil
	}
	if !active {
		return domain.ErrUserInactive
	}

	// 1. Akun Karyawan (EMPLOYEE): wajib masih berstatus karyawan aktif di public.t_customer
	if userType == domain.UserTypeEmployee && employeeNIK != "" {
		var stillEmployee bool
		if qErr := r.pool.QueryRow(ctx, `
SELECT EXISTS(
SELECT 1
FROM public.t_customer
WHERE LOWER(BTRIM(kode_customer)) = LOWER($1)
  AND UPPER(BTRIM(COALESCE(is_employee::text, 'N'))) IN ('Y', '1', 'TRUE', 'T')
)
`, employeeNIK).Scan(&stillEmployee); qErr == nil && !stillEmployee {
			r.deactivateUserAndRevokeSessions(
				ctx,
				userID,
				"auto-emp-sync",
				"Karyawan non-aktif / bukan karyawan lagi",
				nil,
			)
			return fmt.Errorf("%w: akun dinonaktifkan otomatis karena status karyawan sudah non-aktif atau bukan karyawan lagi", domain.ErrUserInactive)
		}
		return nil
	}

	// 2. Akun Outsource / Pameran / Event: mengikuti masa aktif t_event -> t_pameran -> valid_until
	if userType == domain.UserTypeOutsource {
		nowWIB := time.Now().In(loadJakartaLocation())
		todayWIB := nowWIB.Format("2006-01-02")

		// 2a. Tertaut ke Master Event (public.t_event)
		if eventID != nil && *eventID > 0 {
			var (
				evName    string
				startDate string
				endDate   string
				isAllDay  bool
				startTime string
				endTime   string
				isClosed  bool
				evActive  bool
				evStatus  string
			)
			evErr := r.pool.QueryRow(ctx, `
SELECT
COALESCE(NULLIF(BTRIM(nama_event), ''), COALESCE(kode_event, 'Event')),
COALESCE(TO_CHAR(event_start_date, 'YYYY-MM-DD'), ''),
COALESCE(TO_CHAR(event_end_date, 'YYYY-MM-DD'), ''),
COALESCE(is_all_day, TRUE),
COALESCE(TO_CHAR(event_start_time, 'HH24:MI'), ''),
COALESCE(TO_CHAR(event_end_time, 'HH24:MI'), ''),
(event_closed_at IS NOT NULL),
COALESCE(is_active, TRUE),
LOWER(BTRIM(COALESCE(event_status, '')))
FROM public.t_event
WHERE event_id = $1
LIMIT 1
`, *eventID).Scan(&evName, &startDate, &endDate, &isAllDay, &startTime, &endTime, &isClosed, &evActive, &evStatus)

			if evErr != nil {
				if errors.Is(evErr, pgx.ErrNoRows) {
					r.deactivateUserAndRevokeSessions(ctx, userID, "auto-event-sync", "Kegiatan event tidak ditemukan", nil)
					return fmt.Errorf("%w: kegiatan event terkait sudah tidak ditemukan", domain.ErrUserExpired)
				}
				return fmt.Errorf("validate event lifecycle: %w", evErr)
			}

			statusClosed := evStatus == "batal" || evStatus == "dibatalkan" || evStatus == "cancelled" ||
				evStatus == "canceled" || evStatus == "selesai" || evStatus == "closed" || evStatus == "nonaktif"
			if isClosed || !evActive || statusClosed {
				r.deactivateUserAndRevokeSessions(ctx, userID, "auto-event-sync", "Kegiatan event telah ditutup atau dibatalkan", nil)
				return fmt.Errorf("%w: kegiatan event '%s' sudah berakhir atau ditutup", domain.ErrUserExpired, evName)
			}

			if startDate != "" && todayWIB < startDate {
				return fmt.Errorf("%w: kegiatan event '%s' belum dimulai (mulai %s)", domain.ErrUserExpired, evName, startDate)
			}

			effEndTime := ""
			if !isAllDay {
				effEndTime = endTime
			}
			if endBound, ok := parseWIBBoundary(endDate, effEndTime, true); ok && nowWIB.After(endBound) {
				r.deactivateUserAndRevokeSessions(ctx, userID, "auto-event-sync", "Masa aktif kegiatan event telah berakhir", &endBound)
				return fmt.Errorf("%w: masa aktif kegiatan event '%s' telah berakhir pada %s", domain.ErrUserExpired, evName, endDate)
			}

			if validUntil != nil && nowWIB.After(*validUntil) {
				r.deactivateUserAndRevokeSessions(ctx, userID, "auto-event-sync", "Masa berlaku akun event telah berakhir", nil)
				return fmt.Errorf("%w: masa berlaku akun event '%s' telah berakhir", domain.ErrUserExpired, evName)
			}
			_ = startTime
			return nil
		}

		// 2b. Tertaut ke Master Pameran (public.t_pameran)
		if pameranID != nil && *pameranID > 0 {
			var (
				pmrName   string
				startDate string
				endDate   string
				pmrActive bool
			)
			pmrErr := r.pool.QueryRow(ctx, `
SELECT
COALESCE(NULLIF(BTRIM(nama_pameran), ''), COALESCE(kode_pameran, 'Pameran')),
COALESCE(TO_CHAR(tanggal_start, 'YYYY-MM-DD'), ''),
COALESCE(TO_CHAR(tanggal_end, 'YYYY-MM-DD'), ''),
COALESCE(is_active, TRUE)
FROM public.t_pameran
WHERE pameran_id = $1
LIMIT 1
`, *pameranID).Scan(&pmrName, &startDate, &endDate, &pmrActive)

			if pmrErr != nil {
				if errors.Is(pmrErr, pgx.ErrNoRows) {
					r.deactivateUserAndRevokeSessions(ctx, userID, "auto-pameran-sync", "Kegiatan pameran tidak ditemukan", nil)
					return fmt.Errorf("%w: kegiatan pameran terkait sudah tidak ditemukan", domain.ErrUserExpired)
				}
				return fmt.Errorf("validate pameran lifecycle: %w", pmrErr)
			}

			if !pmrActive {
				r.deactivateUserAndRevokeSessions(ctx, userID, "auto-pameran-sync", "Kegiatan pameran dinonaktifkan", nil)
				return fmt.Errorf("%w: kegiatan pameran '%s' sudah tidak aktif", domain.ErrUserExpired, pmrName)
			}
			if startDate != "" && todayWIB < startDate {
				return fmt.Errorf("%w: kegiatan pameran '%s' belum dimulai (mulai %s)", domain.ErrUserExpired, pmrName, startDate)
			}
			if endBound, ok := parseWIBBoundary(endDate, "", true); ok && nowWIB.After(endBound) {
				r.deactivateUserAndRevokeSessions(ctx, userID, "auto-pameran-sync", "Masa aktif pameran telah berakhir", &endBound)
				return fmt.Errorf("%w: masa aktif pameran '%s' telah berakhir pada %s", domain.ErrUserExpired, pmrName, endDate)
			}
		}

		// 2c. Fallback valid_until untuk akun OUTSOURCE manual
		if validUntil != nil && nowWIB.After(*validUntil) {
			r.deactivateUserAndRevokeSessions(ctx, userID, "auto-expiry-sync", "Masa berlaku akun pameran/outsource telah berakhir", nil)
			return fmt.Errorf("%w: masa berlaku akun pameran/outsource telah berakhir", domain.ErrUserExpired)
		}
	}

	return nil
}
