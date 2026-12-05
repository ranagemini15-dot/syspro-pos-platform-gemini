package postgres

import (
	"context"
	"crypto/rand"
	"encoding/hex"
	"errors"
	"fmt"
	"strconv"
	"strings"
	"sync"
	"time"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"

	"syspro-pos/backend/internal/domain"
)

type sessionCacheEntry struct {
	active    bool
	reason    string
	expiresAt time.Time
}

type UserSessionRepository struct {
	pool  *pgxpool.Pool
	mu    sync.RWMutex
	cache map[string]sessionCacheEntry
}

func NewUserSessionRepository(pool *pgxpool.Pool) *UserSessionRepository {
	return &UserSessionRepository{
		pool:  pool,
		cache: make(map[string]sessionCacheEntry, 128),
	}
}

func generateSessionUUID() string {
	var b [16]byte
	_, _ = rand.Read(b[:])
	b[6] = (b[6] & 0x0f) | 0x40
	b[8] = (b[8] & 0x3f) | 0x80
	h := hex.EncodeToString(b[:])
	return h[0:8] + "-" + h[8:12] + "-" + h[12:16] + "-" + h[16:20] + "-" + h[20:32]
}

func (r *UserSessionRepository) setCache(sessionID string, active bool, reason string, ttl time.Duration) {
	if sessionID == "" {
		return
	}
	r.mu.Lock()
	r.cache[sessionID] = sessionCacheEntry{
		active:    active,
		reason:    reason,
		expiresAt: time.Now().Add(ttl),
	}
	r.mu.Unlock()
}

func (r *UserSessionRepository) Create(ctx context.Context, in domain.CreateUserSessionInput) (*domain.UserDeviceSession, error) {
	sid := generateSessionUUID()
	deviceID := strings.TrimSpace(in.DeviceID)
	if deviceID == "" {
		deviceID = "dev-" + sid[:12]
	}
	terminal := strings.TrimSpace(in.TerminalID)
	if terminal == "" {
		terminal = "WEB-POS-01"
	}
	computer := strings.TrimSpace(in.ComputerName)
	if computer == "" {
		computer = terminal
	}

	var out domain.UserDeviceSession
	err := r.pool.QueryRow(ctx, `
INSERT INTO public.t_user_sessions (
session_id, tenant_id, user_id, user_name, role_id, role_name,
device_id, terminal_id, computer_name, ip_address, user_agent,
status, login_at, last_seen_at
) VALUES (
$1, $2, $3, $4, $5, $6,
$7, $8, $9, $10, $11,
'ACTIVE', NOW(), NOW()
)
RETURNING
session_id::text, tenant_id, user_id, COALESCE(user_name, ''), role_id, COALESCE(role_name, ''),
device_id, terminal_id, computer_name, COALESCE(ip_address, ''), COALESCE(user_agent, ''),
status, login_at, last_seen_at, logout_at, revoked_by, revoke_reason
`,
		sid,
		in.TenantID,
		in.UserID,
		strings.TrimSpace(in.UserName),
		in.RoleID,
		strings.TrimSpace(in.RoleName),
		deviceID,
		terminal,
		computer,
		strings.TrimSpace(in.IPAddress),
		strings.TrimSpace(in.UserAgent),
	).Scan(
		&out.SessionID, &out.TenantID, &out.UserID, &out.UserName, &out.RoleID, &out.RoleName,
		&out.DeviceID, &out.TerminalID, &out.ComputerName, &out.IPAddress, &out.UserAgent,
		&out.Status, &out.LoginAt, &out.LastSeenAt, &out.LogoutAt, &out.RevokedBy, &out.RevokeReason,
	)
	if err != nil {
		return nil, fmt.Errorf("create user session: %w", err)
	}
	out.IsOnline = true
	r.setCache(out.SessionID, true, "", 5*time.Second)
	return &out, nil
}

func (r *UserSessionRepository) FindByID(ctx context.Context, sessionID string) (*domain.UserDeviceSession, error) {
	sid := strings.TrimSpace(sessionID)
	if sid == "" {
		return nil, domain.ErrNotFound
	}
	var out domain.UserDeviceSession
	err := r.pool.QueryRow(ctx, `
SELECT
session_id::text, tenant_id, user_id, COALESCE(user_name, ''), role_id, COALESCE(role_name, ''),
device_id, terminal_id, computer_name, COALESCE(ip_address, ''), COALESCE(user_agent, ''),
status, login_at, last_seen_at, logout_at, revoked_by, revoke_reason
FROM public.t_user_sessions
WHERE session_id::text = $1::text
LIMIT 1
`, sid).Scan(
		&out.SessionID, &out.TenantID, &out.UserID, &out.UserName, &out.RoleID, &out.RoleName,
		&out.DeviceID, &out.TerminalID, &out.ComputerName, &out.IPAddress, &out.UserAgent,
		&out.Status, &out.LoginAt, &out.LastSeenAt, &out.LogoutAt, &out.RevokedBy, &out.RevokeReason,
	)
	if err != nil {
		if errors.Is(err, pgx.ErrNoRows) {
			return nil, domain.ErrNotFound
		}
		return nil, fmt.Errorf("find user session: %w", err)
	}
	out.IsOnline = out.Status == domain.UserSessionStatusActive && time.Since(out.LastSeenAt) <= 3*time.Minute
	return &out, nil
}

func (r *UserSessionRepository) FindActiveByUserID(ctx context.Context, userID int64) ([]domain.UserDeviceSession, error) {
	rows, err := r.pool.Query(ctx, `
SELECT
session_id::text, tenant_id, user_id, COALESCE(user_name, ''), role_id, COALESCE(role_name, ''),
device_id, terminal_id, computer_name, COALESCE(ip_address, ''), COALESCE(user_agent, ''),
status, login_at, last_seen_at, logout_at, revoked_by, revoke_reason
FROM public.t_user_sessions
WHERE user_id = $1 AND status = 'ACTIVE'
ORDER BY last_seen_at DESC
`, userID)
	if err != nil {
		return nil, fmt.Errorf("find active user sessions: %w", err)
	}
	defer rows.Close()

	var list []domain.UserDeviceSession
	for rows.Next() {
		var s domain.UserDeviceSession
		if err := rows.Scan(
			&s.SessionID, &s.TenantID, &s.UserID, &s.UserName, &s.RoleID, &s.RoleName,
			&s.DeviceID, &s.TerminalID, &s.ComputerName, &s.IPAddress, &s.UserAgent,
			&s.Status, &s.LoginAt, &s.LastSeenAt, &s.LogoutAt, &s.RevokedBy, &s.RevokeReason,
		); err != nil {
			return nil, err
		}
		s.IsOnline = time.Since(s.LastSeenAt) <= 3*time.Minute
		list = append(list, s)
	}
	return list, rows.Err()
}

// CheckActive memverifikasi apakah session_id masih ACTIVE menggunakan cache memori 5 detik
// untuk menjaga performa AuthMiddleware, sekaligus langsung invalidasi saat di-revoke.
func (r *UserSessionRepository) CheckActive(ctx context.Context, sessionID string) (bool, string, error) {
	sid := strings.TrimSpace(sessionID)
	if sid == "" {
		return true, "", nil
	}

	now := time.Now()
	r.mu.RLock()
	entry, ok := r.cache[sid]
	r.mu.RUnlock()
	if ok && now.Before(entry.expiresAt) {
		return entry.active, entry.reason, nil
	}

	var status, reason, revokedBy string
	err := r.pool.QueryRow(ctx, `
SELECT status, COALESCE(revoke_reason, ''), COALESCE(revoked_by, '')
FROM public.t_user_sessions
WHERE session_id::text = $1::text
LIMIT 1
`, sid).Scan(&status, &reason, &revokedBy)
	if err != nil {
		if errors.Is(err, pgx.ErrNoRows) {
			msg := "Sesi login Anda tidak ditemukan atau sudah berakhir. Silakan login kembali."
			r.setCache(sid, false, msg, 30*time.Second)
			return false, msg, nil
		}
		return false, "", fmt.Errorf("check active session: %w", err)
	}

	if status == domain.UserSessionStatusActive {
		r.setCache(sid, true, "", 5*time.Second)
		return true, "", nil
	}

	msg := strings.TrimSpace(reason)
	if msg == "" {
		if status == domain.UserSessionStatusKicked {
			if revokedBy != "" {
				msg = fmt.Sprintf("Sesi Anda dihentikan oleh %s. Silakan login kembali.", revokedBy)
			} else {
				msg = "Sesi Anda telah dipindahkan atau dihentikan dari perangkat lain."
			}
		} else {
			msg = "Sesi Anda telah berakhir. Silakan login kembali."
		}
	}
	r.setCache(sid, false, msg, 60*time.Second)
	return false, msg, nil
}

func (r *UserSessionRepository) TouchHeartbeat(ctx context.Context, sessionID string, ipAddress string) error {
	sid := strings.TrimSpace(sessionID)
	if sid == "" {
		return nil
	}
	_, err := r.pool.Exec(ctx, `
UPDATE public.t_user_sessions
SET last_seen_at = NOW(),
    ip_address = CASE WHEN $2 <> '' THEN $2 ELSE ip_address END
WHERE session_id::text = $1::text AND status = 'ACTIVE'
`, sid, strings.TrimSpace(ipAddress))
	return err
}

func (r *UserSessionRepository) Revoke(ctx context.Context, sessionID string, status string, revokedBy string, reason string) error {
	sid := strings.TrimSpace(sessionID)
	if sid == "" {
		return nil
	}
	if status == "" {
		status = domain.UserSessionStatusLoggedOut
	}
	var userID int64
	err := r.pool.QueryRow(ctx, `
UPDATE public.t_user_sessions
SET status = $2,
    logout_at = COALESCE(logout_at, NOW()),
    revoked_by = NULLIF($3, ''),
    revoke_reason = NULLIF($4, '')
WHERE session_id::text = $1::text
RETURNING user_id
`, sid, status, strings.TrimSpace(revokedBy), strings.TrimSpace(reason)).Scan(&userID)
	if err != nil {
		if errors.Is(err, pgx.ErrNoRows) {
			return domain.ErrNotFound
		}
		return fmt.Errorf("revoke user session: %w", err)
	}

	r.setCache(sid, false, strings.TrimSpace(reason), 60*time.Second)
	_ = r.syncLegacyUserLoginFlag(ctx, userID)
	return nil
}

func (r *UserSessionRepository) RevokeActiveByUserID(ctx context.Context, userID int64, exceptSessionID string, status string, revokedBy string, reason string) (int64, error) {
	if status == "" {
		status = domain.UserSessionStatusKicked
	}
	rows, err := r.pool.Query(ctx, `
UPDATE public.t_user_sessions
SET status = $3,
    logout_at = COALESCE(logout_at, NOW()),
    revoked_by = NULLIF($4, ''),
    revoke_reason = NULLIF($5, '')
WHERE user_id = $1
  AND status = 'ACTIVE'
  AND ($2::text = '' OR session_id::text <> $2::text)
RETURNING session_id::text
`, userID, strings.TrimSpace(exceptSessionID), status, strings.TrimSpace(revokedBy), strings.TrimSpace(reason))
	if err != nil {
		return 0, fmt.Errorf("revoke active user sessions: %w", err)
	}
	defer rows.Close()

	var count int64
	for rows.Next() {
		var sid string
		if err := rows.Scan(&sid); err == nil {
			r.setCache(sid, false, strings.TrimSpace(reason), 60*time.Second)
			count++
		}
	}
	_ = r.syncLegacyUserLoginFlag(ctx, userID)
	return count, rows.Err()
}

func (r *UserSessionRepository) ListSessions(ctx context.Context, tenantID *int64, isDeveloper bool, activeOnly bool, limit int) ([]domain.UserDeviceSession, error) {
	if limit <= 0 || limit > 300 {
		limit = 100
	}
	var tid int64
	if tenantID != nil {
		tid = *tenantID
	}

	rows, err := r.pool.Query(ctx, `
SELECT
session_id::text, tenant_id, user_id, COALESCE(user_name, ''), role_id, COALESCE(role_name, ''),
device_id, terminal_id, computer_name, COALESCE(ip_address, ''), COALESCE(user_agent, ''),
status, login_at, last_seen_at, logout_at, revoked_by, revoke_reason
FROM public.t_user_sessions
WHERE ($1::boolean OR tenant_id = $2)
  AND (NOT $3::boolean OR status = 'ACTIVE')
ORDER BY
CASE WHEN status = 'ACTIVE' THEN 0 ELSE 1 END ASC,
last_seen_at DESC
LIMIT $4
`, isDeveloper, tid, activeOnly, limit)
	if err != nil {
		return nil, fmt.Errorf("list user sessions: %w", err)
	}
	defer rows.Close()

	list := make([]domain.UserDeviceSession, 0, 32)
	for rows.Next() {
		var s domain.UserDeviceSession
		if err := rows.Scan(
			&s.SessionID, &s.TenantID, &s.UserID, &s.UserName, &s.RoleID, &s.RoleName,
			&s.DeviceID, &s.TerminalID, &s.ComputerName, &s.IPAddress, &s.UserAgent,
			&s.Status, &s.LoginAt, &s.LastSeenAt, &s.LogoutAt, &s.RevokedBy, &s.RevokeReason,
		); err != nil {
			return nil, err
		}
		s.IsOnline = s.Status == domain.UserSessionStatusActive && time.Since(s.LastSeenAt) <= 3*time.Minute
		list = append(list, s)
	}
	return list, rows.Err()
}

func (r *UserSessionRepository) syncLegacyUserLoginFlag(ctx context.Context, userID int64) error {
	var activeCount int
	var latestTerminal string
	_ = r.pool.QueryRow(ctx, `
SELECT COUNT(*), COALESCE(MAX(terminal_id), '')
FROM public.t_user_sessions
WHERE user_id = $1 AND status = 'ACTIVE'
`, userID).Scan(&activeCount, &latestTerminal)

	_, err := r.pool.Exec(ctx, `
UPDATE public.t_user
SET is_login = $2,
    last_login_terminal = CASE WHEN $2 THEN NULLIF($3, '') ELSE last_login_terminal END
WHERE BTRIM(user_id::text) = $1
`, strconv.FormatInt(userID, 10), activeCount > 0, latestTerminal)
	return err
}
