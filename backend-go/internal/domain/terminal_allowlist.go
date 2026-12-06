package domain

import (
	"context"
	"fmt"
	"strings"
	"time"
)

const (
	DeviceAllowlistModeOff       = "OFF"
	DeviceAllowlistModeAuditOnly = "AUDIT_ONLY"
	DeviceAllowlistModeStrict    = "STRICT"

	TerminalDeviceStatusActive  = "ACTIVE"
	TerminalDeviceStatusPending = "PENDING"
	TerminalDeviceStatusRevoked = "REVOKED"
	TerminalDeviceStatusRemoved = "REMOVED"

	EnrollMethodManual        = "MANUAL"
	EnrollMethodSupervisorPIN = "SUPERVISOR_PIN"
	EnrollMethodPairingCode   = "PAIRING_CODE"
	EnrollMethodAutoImport    = "AUTO_IMPORT"
)

func NormalizeDeviceAllowlistMode(raw string) string {
	switch strings.ToUpper(strings.TrimSpace(raw)) {
	case DeviceAllowlistModeOff:
		return DeviceAllowlistModeOff
	case DeviceAllowlistModeStrict:
		return DeviceAllowlistModeStrict
	default:
		return DeviceAllowlistModeAuditOnly
	}
}

// DeviceNotRegisteredError is returned (HTTP 403 DEVICE_NOT_REGISTERED) when STRICT allowlist
// rejects a cashier login from an unregistered or revoked device.
type DeviceNotRegisteredError struct {
	DeviceID      string `json:"device_id"`
	ComputerName  string `json:"computer_name,omitempty"`
	DeviceStatus  string `json:"device_status"` // UNREGISTERED | REVOKED | INACTIVE
	Reason        string `json:"reason"`
	CanSelfEnroll bool   `json:"can_self_enroll"`
}

func (e *DeviceNotRegisteredError) Error() string {
	if strings.TrimSpace(e.Reason) != "" {
		return e.Reason
	}
	return fmt.Sprintf("perangkat (%s) belum terdaftar sebagai terminal kasir resmi", e.DeviceID)
}

type DeviceAllowlistPolicy struct {
	Mode            string `json:"mode"` // OFF | AUDIT_ONLY | STRICT
	EnforceCashier  bool   `json:"enforce_cashier"`
	ExemptAdminDev  bool   `json:"exempt_admin_dev"`
	RegisteredCount int    `json:"registered_count"`
	RevokedCount    int    `json:"revoked_count"`
	ActiveCodeCount int    `json:"active_code_count"`
}

type RegisteredTerminalDevice struct {
	TerminalID       int64      `json:"terminal_id"`
	TerminalCode     string     `json:"terminal_code"`
	TerminalName     string     `json:"terminal_name"`
	OutletID         int64      `json:"outlet_id"`
	OutletCode       string     `json:"outlet_code"`
	OutletName       string     `json:"outlet_name"`
	TenantID         *int64     `json:"tenant_id,omitempty"`
	DeviceID         *string    `json:"device_id,omitempty"`
	MachineName      *string    `json:"machine_name,omitempty"`
	IPAddress        *string    `json:"ip_address,omitempty"`
	MacAddress       *string    `json:"mac_address,omitempty"`
	IsActive         bool       `json:"is_active"`
	DeviceStatus     string     `json:"device_status"`
	EnrollmentMethod string     `json:"enrollment_method"`
	ApprovedBy       *string    `json:"approved_by,omitempty"`
	ApprovedAt       *time.Time `json:"approved_at,omitempty"`
	RevokedBy        *string    `json:"revoked_by,omitempty"`
	RevokedAt        *time.Time `json:"revoked_at,omitempty"`
	RevokeReason     *string    `json:"revoke_reason,omitempty"`
	LastAccessAt     *time.Time `json:"last_access_at,omitempty"`
	CreatedAt        *time.Time `json:"created_at,omitempty"`
}

type PublicOutletBrief struct {
	OutletID   int64  `json:"outlet_id"`
	OutletCode string `json:"outlet_code"`
	OutletName string `json:"outlet_name"`
}

type DeviceCheckResult struct {
	Mode         string                    `json:"mode"`
	Registered   bool                      `json:"registered"`
	Allowed      bool                      `json:"allowed"`
	DeviceStatus string                    `json:"device_status"`
	Terminal     *RegisteredTerminalDevice `json:"terminal,omitempty"`
	Outlets      []PublicOutletBrief       `json:"outlets,omitempty"`
}

type TerminalPairingCode struct {
	CodeID         int64      `json:"code_id"`
	TenantID       int64      `json:"tenant_id"`
	OutletID       int64      `json:"outlet_id"`
	OutletCode     string     `json:"outlet_code"`
	OutletName     string     `json:"outlet_name"`
	PairingCode    string     `json:"pairing_code"`
	TerminalPrefix string     `json:"terminal_prefix"`
	Note           string     `json:"note"`
	CreatedBy      string     `json:"created_by"`
	ExpiresAt      time.Time  `json:"expires_at"`
	UsedAt         *time.Time `json:"used_at,omitempty"`
	UsedByDeviceID *string    `json:"used_by_device_id,omitempty"`
	UsedTerminalID *int64     `json:"used_terminal_id,omitempty"`
	IsExpired      bool       `json:"is_expired"`
	CreatedAt      time.Time  `json:"created_at"`
}

type RegisterDeviceParams struct {
	DeviceID         string
	TerminalCode     string
	TerminalName     string
	OutletID         int64
	MachineName      string
	IPAddress        string
	UserAgent        string
	EnrollmentMethod string
	ApprovedBy       string
}

type CreatePairingCodeInput struct {
	OutletID       int64  `json:"outlet_id" binding:"required,gt=0"`
	TerminalPrefix string `json:"terminal_prefix"`
	ExpiresMinutes int    `json:"expires_minutes"`
	Note           string `json:"note"`
}

type EnrollDeviceByPINInput struct {
	DeviceID           string `json:"device_id" binding:"required"`
	TerminalCode       string `json:"terminal_code"`
	TerminalName       string `json:"terminal_name" binding:"required"`
	OutletID           int64  `json:"outlet_id" binding:"required,gt=0"`
	ComputerName       string `json:"computer_name"`
	SupervisorPIN      string `json:"supervisor_pin" binding:"required"`
	SupervisorUserName string `json:"supervisor_user_name"`
}

type EnrollDeviceByCodeInput struct {
	DeviceID     string `json:"device_id" binding:"required"`
	PairingCode  string `json:"pairing_code" binding:"required"`
	TerminalName string `json:"terminal_name"`
	ComputerName string `json:"computer_name"`
}

type ImportDevicesResult struct {
	ImportedCount int                        `json:"imported_count"`
	SkippedCount  int                        `json:"skipped_count"`
	Items         []RegisteredTerminalDevice `json:"items"`
}

type DeleteDeviceResult struct {
	TerminalID   int64  `json:"terminal_id"`
	TerminalCode string `json:"terminal_code"`
	Action       string `json:"action"` // DELETED | DETACHED
}

type PurgeRevokedDevicesResult struct {
	DeletedCount  int `json:"deleted_count"`
	DetachedCount int `json:"detached_count"`
	TotalCleaned  int `json:"total_cleaned"`
}

type TerminalAllowlistRepository interface {
	GetAllowlistMode(ctx context.Context) (string, error)
	SetAllowlistMode(ctx context.Context, mode string) error
	FindDeviceByID(ctx context.Context, deviceID string) (*RegisteredTerminalDevice, error)
	ListRegisteredDevices(ctx context.Context) ([]RegisteredTerminalDevice, error)
	ListActiveOutletsBrief(ctx context.Context) ([]PublicOutletBrief, error)
	RegisterDevice(ctx context.Context, params RegisterDeviceParams) (*RegisteredTerminalDevice, error)
	RevokeDevice(ctx context.Context, terminalID int64, actor, reason string) (*RegisteredTerminalDevice, error)
	ReactivateDevice(ctx context.Context, terminalID int64, actor string) (*RegisteredTerminalDevice, error)
	DeleteDevice(ctx context.Context, terminalID int64, actor string) (*DeleteDeviceResult, error)
	PurgeRevokedDevices(ctx context.Context, actor string) (*PurgeRevokedDevicesResult, error)
	TouchDeviceAccess(ctx context.Context, terminalID int64, ipAddr, machineName string) error
	CreatePairingCode(ctx context.Context, tenantID, outletID int64, code, prefix, note, actor string, expiresAt time.Time) (*TerminalPairingCode, error)
	ListPairingCodes(ctx context.Context, includeUsed bool) ([]TerminalPairingCode, error)
	ConsumePairingCodeAndRegister(ctx context.Context, pairingCode string, params RegisterDeviceParams) (*RegisteredTerminalDevice, error)
	ImportDevicesFromSessions(ctx context.Context, actor string, defaultOutletID int64) (*ImportDevicesResult, error)
}
