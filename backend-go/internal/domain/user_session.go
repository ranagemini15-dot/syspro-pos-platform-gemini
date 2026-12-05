package domain

import (
	"context"
	"fmt"
	"time"
)

// CashierRoleID menandai role Kasir (role_id = 2) yang wajib dibatasi 1 sesi aktif (single device).
const CashierRoleID int64 = 2

const (
	UserSessionStatusActive    = "ACTIVE"
	UserSessionStatusLoggedOut = "LOGGED_OUT"
	UserSessionStatusKicked    = "KICKED"
	UserSessionStatusExpired   = "EXPIRED"
)

// UserDeviceSession merepresentasikan 1 sesi login perangkat di public.t_user_sessions.
type UserDeviceSession struct {
	SessionID    string     `json:"session_id"`
	TenantID     *int64     `json:"tenant_id,omitempty"`
	UserID       int64      `json:"user_id"`
	UserName     string     `json:"user_name"`
	RoleID       int64      `json:"role_id"`
	RoleName     string     `json:"role_name"`
	DeviceID     string     `json:"device_id"`
	TerminalID   string     `json:"terminal_id"`
	ComputerName string     `json:"computer_name"`
	IPAddress    string     `json:"ip_address"`
	UserAgent    string     `json:"user_agent"`
	Status       string     `json:"status"`
	LoginAt      time.Time  `json:"login_at"`
	LastSeenAt   time.Time  `json:"last_seen_at"`
	LogoutAt     *time.Time `json:"logout_at,omitempty"`
	RevokedBy    *string    `json:"revoked_by,omitempty"`
	RevokeReason *string    `json:"revoke_reason,omitempty"`
	IsOnline     bool       `json:"is_online"`
}

// CreateUserSessionInput membawa identitas terminal dan perangkat saat user login.
type CreateUserSessionInput struct {
	TenantID     *int64
	UserID       int64
	UserName     string
	RoleID       int64
	RoleName     string
	DeviceID     string
	TerminalID   string
	ComputerName string
	IPAddress    string
	UserAgent    string
}

// SessionConflictError dikembalikan (HTTP 409) saat kasir (role_id=2) mencoba login
// di perangkat lain sementara sesi di perangkat sebelumnya masih aktif.
type SessionConflictError struct {
	ActiveSession UserDeviceSession
}

func (e *SessionConflictError) Error() string {
	comp := e.ActiveSession.ComputerName
	if comp == "" {
		comp = e.ActiveSession.TerminalID
	}
	return fmt.Sprintf(
		"akun kasir %q sedang aktif di terminal %s (%s). Harap Log Off di perangkat tersebut atau gunakan PIN Supervisor untuk ambil alih sesi.",
		e.ActiveSession.UserName,
		e.ActiveSession.TerminalID,
		comp,
	)
}

// UserSessionRepository mengelola penyimpanan & validasi cepat sesi perangkat pengguna.
type UserSessionRepository interface {
	Create(ctx context.Context, in CreateUserSessionInput) (*UserDeviceSession, error)
	FindByID(ctx context.Context, sessionID string) (*UserDeviceSession, error)
	FindActiveByUserID(ctx context.Context, userID int64) ([]UserDeviceSession, error)
	CheckActive(ctx context.Context, sessionID string) (active bool, reason string, err error)
	TouchHeartbeat(ctx context.Context, sessionID string, ipAddress string) error
	Revoke(ctx context.Context, sessionID string, status string, revokedBy string, reason string) error
	RevokeActiveByUserID(ctx context.Context, userID int64, exceptSessionID string, status string, revokedBy string, reason string) (int64, error)
	ListSessions(ctx context.Context, tenantID *int64, isDeveloper bool, activeOnly bool, limit int) ([]UserDeviceSession, error)
}

// SessionRevokedError dikembalikan (HTTP 401 SESSION_REVOKED) saat sesi sudah dihentikan/diambil alih.
type SessionRevokedError struct {
	Message string
}

func (e *SessionRevokedError) Error() string {
	if e.Message != "" {
		return e.Message
	}
	return "Sesi login Anda telah berakhir atau dipindahkan ke perangkat lain. Silakan login kembali."
}
