package domain

import (
	"strings"
	"time"
)

// Dual-Track user_type constants for public.t_user.
const (
	UserTypeEmployee  = "EMPLOYEE"
	UserTypeOutsource = "OUTSOURCE"
	UserTypeSystem    = "SYSTEM"
)

// NormalizeUserType validates and normalizes user_type to one of EMPLOYEE, OUTSOURCE, or SYSTEM.
func NormalizeUserType(raw string) (string, bool) {
	v := strings.ToUpper(strings.TrimSpace(raw))
	if v == "" {
		return UserTypeEmployee, true
	}
	switch v {
	case UserTypeEmployee, UserTypeOutsource, UserTypeSystem:
		return v, true
	default:
		return "", false
	}
}

// Permission constants matching boolean flag columns in public.t_user_role.
const (
	PermCancelTransaction = "can_cancel_transaction"
	PermEditTransaction   = "can_edit_transaction"
	PermGiveDiscount      = "can_give_discount"
	PermIssueRefund       = "can_issue_refund"
	PermManageInventory   = "can_manage_inventory"
	PermManageUsers       = "can_manage_users"
	PermViewReports       = "can_view_reports"
	PermOverridePrice     = "can_override_price"
	PermProcessMembership = "can_process_membership"
)

// MenuAction constants matching public.t_role_menu_access columns.
const (
	MenuActionView   = "can_view"
	MenuActionAdd    = "can_add"
	MenuActionEdit   = "can_edit"
	MenuActionDelete = "can_delete"
)

// Strict numeric role_id constants per README §3 (Role Isolation).
// Never rely on role_name string matching for authorization checks.
const (
	RoleIDAdmin      int64 = 1  // Administrator (operasional, tidak memicu mode Super Developer)
	RoleIDCashier    int64 = 2  // Kasir (hanya layar transaksi POS, sesi kasir, perangkat lokal)
	RoleIDSupplier   int64 = 10 // B2B Supplier Portal (hanya akses stok, penjualan, & dokumen produk supplier sendiri)
	RoleIDDeveloper  int64 = 99 // Developer / Super Admin (akses penuh termasuk maintenance & role 99)
	SuperAdminRoleID int64 = RoleIDDeveloper
)

// AllPermissions returns the canonical list of valid permission names.
func AllPermissions() []string {
	return []string{
		PermCancelTransaction,
		PermEditTransaction,
		PermGiveDiscount,
		PermIssueRefund,
		PermManageInventory,
		PermManageUsers,
		PermViewReports,
		PermOverridePrice,
		PermProcessMembership,
	}
}

// IsValidPermission reports whether perm matches one of the known t_user_role flags.
func IsValidPermission(perm string) bool {
	for _, p := range AllPermissions() {
		if p == perm {
			return true
		}
	}
	return false
}

// User maps to public.t_user.
type User struct {
	UserID            int64      `json:"user_id"`
	UserName          string     `json:"user_name"`
	Password          *string    `json:"-"`
	PasswordHash      *string    `json:"-"`
	Active            bool       `json:"active"`
	UserType          string     `json:"user_type"`
	EmployeeNIK       *string    `json:"employee_nik,omitempty"`
	ValidUntil        *time.Time `json:"valid_until,omitempty"`
	SupervisorNIK     *string    `json:"supervisor_nik,omitempty"`
	RoleID            *int64     `json:"role_id"`
	PameranID         *int64     `json:"pameran_id"`
	TenantID          *int64     `json:"tenant_id"`
	UserScopeLevel    *string    `json:"user_scope_level"`
	EntityID          *int64     `json:"entity_id"`
	BranchID          *int64     `json:"branch_id"`
	OutletID          *int64     `json:"outlet_id"`
	DefaultOutletID   *int64     `json:"default_outlet_id"`
	PinCode           *string    `json:"-"`
	IsLogin           bool       `json:"is_login"`
	LastLoginTerminal *string    `json:"last_login_terminal"`
	SupplierCode      *string    `json:"supplier_code,omitempty"`
	SupplierSubRole   string     `json:"supplier_sub_role,omitempty"`
}

// IsExpired reports whether a non-SYSTEM account has passed its valid_until timestamp.
func (u *User) IsExpired(now time.Time) bool {
	if u == nil || u.ValidUntil == nil {
		return false
	}
	if u.IsSuperAdmin() || strings.EqualFold(u.UserType, UserTypeSystem) {
		return false
	}
	return now.After(*u.ValidUntil)
}

// IsSuperAdmin reports whether the user is Developer / Super Admin (strictly role_id = 99 per README §3).
func (u *User) IsSuperAdmin() bool {
	if u == nil {
		return false
	}
	return u.RoleID != nil && *u.RoleID == RoleIDDeveloper
}

// IsAdministrator reports whether the user holds numeric Administrator role (role_id = 1).
func (u *User) IsAdministrator() bool {
	return u != nil && u.RoleID != nil && *u.RoleID == RoleIDAdmin
}

// IsCashier reports whether the user holds numeric Cashier role (role_id = 2).
func (u *User) IsCashier() bool {
	return u != nil && u.RoleID != nil && *u.RoleID == RoleIDCashier
}

// IsSupplier reports whether the user holds numeric B2B Supplier Portal role (role_id = 10).
func (u *User) IsSupplier() bool {
	return u != nil && u.RoleID != nil && *u.RoleID == RoleIDSupplier
}

// EffectiveOutletID returns the user's primary outlet_id, falling back to default_outlet_id.
func (u *User) EffectiveOutletID() *int64 {
	if u == nil {
		return nil
	}
	if u.OutletID != nil {
		return u.OutletID
	}
	return u.DefaultOutletID
}

// Role portal access mode constants for public.t_user_role.access_mode.
const (
	RoleAccessBoth           = "BOTH"
	RoleAccessBackofficeOnly = "BACKOFFICE_ONLY"
	RoleAccessCashierOnly    = "CASHIER_ONLY"
	RoleAccessSupplierOnly   = "SUPPLIER_ONLY"

	RoleLandingPOS        = "POS"
	RoleLandingBackoffice = "BACKOFFICE"
	RoleLandingSupplier   = "SUPPLIER"
)

// NormalizeRolePortalMode sanitizes access_mode & default_landing while protecting Admin (1) and Developer (99) from lockout.
func NormalizeRolePortalMode(roleID int64, accessMode, defaultLanding string) (string, string) {
	if roleID == RoleIDSupplier {
		return RoleAccessSupplierOnly, RoleLandingSupplier
	}
	mode := RoleAccessBoth
	switch accessMode {
	case RoleAccessBoth, RoleAccessBackofficeOnly, RoleAccessCashierOnly:
		mode = accessMode
	default:
		if roleID == RoleIDCashier {
			mode = RoleAccessCashierOnly
		}
	}
	// Admin (1) and Developer (99) must always retain Backoffice access so they cannot lock themselves out of frmSettingAkses.
	if (roleID == RoleIDAdmin || roleID == RoleIDDeveloper) && mode == RoleAccessCashierOnly {
		mode = RoleAccessBoth
	}
	// Cashier (2) must always retain POS Cashier access and always lands on POS.
	if roleID == RoleIDCashier && mode == RoleAccessBackofficeOnly {
		mode = RoleAccessBoth
	}

	landing := RoleLandingPOS
	if defaultLanding == RoleLandingBackoffice && roleID != RoleIDCashier {
		landing = RoleLandingBackoffice
	}
	if mode == RoleAccessCashierOnly {
		landing = RoleLandingPOS
	} else if mode == RoleAccessBackofficeOnly {
		landing = RoleLandingBackoffice
	}
	return mode, landing
}

// UserRole maps to public.t_user_role.
type UserRole struct {
	RoleID               int64  `json:"role_id"`
	RoleName             string `json:"role_name"`
	Description          string `json:"description,omitempty"`
	AccessMode           string `json:"access_mode"`
	DefaultLanding       string `json:"default_landing"`
	CanCancelTransaction bool   `json:"can_cancel_transaction"`
	CanEditTransaction   bool   `json:"can_edit_transaction"`
	CanGiveDiscount      bool   `json:"can_give_discount"`
	CanIssueRefund       bool   `json:"can_issue_refund"`
	CanManageInventory   bool   `json:"can_manage_inventory"`
	CanManageUsers       bool   `json:"can_manage_users"`
	CanViewReports       bool   `json:"can_view_reports"`
	CanOverridePrice     bool   `json:"can_override_price"`
	CanProcessMembership bool   `json:"can_process_membership"`
}

// HasPermission checks whether the role grants a specific permission flag.
func (r *UserRole) HasPermission(permission string) bool {
	if r == nil {
		return false
	}
	switch permission {
	case PermCancelTransaction:
		return r.CanCancelTransaction
	case PermEditTransaction:
		return r.CanEditTransaction
	case PermGiveDiscount:
		return r.CanGiveDiscount
	case PermIssueRefund:
		return r.CanIssueRefund
	case PermManageInventory:
		return r.CanManageInventory
	case PermManageUsers:
		return r.CanManageUsers
	case PermViewReports:
		return r.CanViewReports
	case PermOverridePrice:
		return r.CanOverridePrice
	case PermProcessMembership:
		return r.CanProcessMembership
	default:
		return false
	}
}

// PermissionsMap converts role flags into a map suitable for JWT claims and RBAC middleware.
func (r *UserRole) PermissionsMap() map[string]bool {
	if r == nil {
		return map[string]bool{}
	}
	return map[string]bool{
		PermCancelTransaction: r.CanCancelTransaction,
		PermEditTransaction:   r.CanEditTransaction,
		PermGiveDiscount:      r.CanGiveDiscount,
		PermIssueRefund:       r.CanIssueRefund,
		PermManageInventory:   r.CanManageInventory,
		PermManageUsers:       r.CanManageUsers,
		PermViewReports:       r.CanViewReports,
		PermOverridePrice:     r.CanOverridePrice,
		PermProcessMembership: r.CanProcessMembership,
	}
}

// MenuAccess represents a joined entry from public.t_menu and public.t_role_menu_access.
type MenuAccess struct {
	MenuID       int64   `json:"menu_id"`
	ParentID     *int64  `json:"parent_id"`
	MenuName     string  `json:"menu_name"`
	MenuCaption  *string `json:"menu_caption"`
	MenuIcon     *string `json:"menu_icon"`
	MenuURL      *string `json:"menu_url"`
	FormName     *string `json:"form_name"`
	WebRoute     *string `json:"web_route,omitempty"`
	IsWebEnabled bool    `json:"is_web_enabled"`
	MenuOrder    *int    `json:"menu_order"`
	CanView      bool    `json:"can_view"`
	CanAdd       bool    `json:"can_add"`
	CanEdit      bool    `json:"can_edit"`
	CanDelete    bool    `json:"can_delete"`
}

// Key returns the primary identifier used for menu RBAC lookups (form_name, menu_url, or menu_name).
func (m MenuAccess) Key() string {
	if m.FormName != nil && *m.FormName != "" {
		return *m.FormName
	}
	if m.MenuURL != nil && *m.MenuURL != "" {
		return *m.MenuURL
	}
	return m.MenuName
}

// Allows checks whether the menu entry grants the requested CRUD action.
func (m MenuAccess) Allows(action string) bool {
	switch action {
	case MenuActionView:
		return m.CanView
	case MenuActionAdd:
		return m.CanAdd
	case MenuActionEdit:
		return m.CanEdit
	case MenuActionDelete:
		return m.CanDelete
	default:
		return false
	}
}

// UserScope maps to public.t_user_scope.
// A NULL entity_id, branch_id, or outlet_id grants full access to all regions at that level.
type UserScope struct {
	ScopeID  int64  `json:"scope_id"`
	UserID   int64  `json:"user_id"`
	TenantID *int64 `json:"tenant_id"`
	EntityID *int64 `json:"entity_id"`
	BranchID *int64 `json:"branch_id"`
	OutletID *int64 `json:"outlet_id"`
	RoleID   *int64 `json:"role_id"`
}

// UserWithRole bundles a user and its resolved role for supervisor PIN verification.
type UserWithRole struct {
	User User
	Role *UserRole
}

// MenuAccess bitmask flags for compact JWT encoding (prevents HTTP 431 header overflow).
const (
	MenuPermView   uint8 = 1 << 0
	MenuPermAdd    uint8 = 1 << 1
	MenuPermEdit   uint8 = 1 << 2
	MenuPermDelete uint8 = 1 << 3
)

// EncodeMenuPerm compresses MenuAccess boolean flags into a 4-bit mask.
func EncodeMenuPerm(m MenuAccess) uint8 {
	var mask uint8
	if m.CanView {
		mask |= MenuPermView
	}
	if m.CanAdd {
		mask |= MenuPermAdd
	}
	if m.CanEdit {
		mask |= MenuPermEdit
	}
	if m.CanDelete {
		mask |= MenuPermDelete
	}
	return mask
}

// AuthClaims represents authenticated user context decoded from JWT (Blueprint §2.A).
// Note: Menu permissions are encoded as compact bitmasks (`mp`) rather than full MenuAccess structs
// to keep the Authorization Bearer header well under HTTP server limits (preventing 431 errors).
type AuthClaims struct {
	SessionID       string                `json:"sid,omitempty"`
	UserID          int64                 `json:"user_id"`
	UserName        string                `json:"user_name"`
	RoleID          *int64                `json:"role_id,omitempty"`
	RoleName        string                `json:"role_name,omitempty"`
	TenantID        *int64                `json:"tenant_id,omitempty"`
	BranchID        *int64                `json:"branch_id,omitempty"`
	OutletID        *int64                `json:"outlet_id,omitempty"`
	PameranID       *int64                `json:"pameran_id,omitempty"`
	UserScopeLevel  *string               `json:"user_scope_level,omitempty"`
	SupplierCode    string                `json:"supplier_code,omitempty"`
	SupplierSubRole string                `json:"supplier_sub_role,omitempty"`
	IsSuperAdmin    bool                  `json:"is_super_admin"`
	Permissions     map[string]bool       `json:"permissions"`
	MenuPerms       map[string]uint8      `json:"mp,omitempty"`
	MenuAccess      map[string]MenuAccess `json:"menu_access,omitempty"`
}

// RoleIDValue returns numeric role_id (0 if unset).
func (c *AuthClaims) RoleIDValue() int64 {
	if c == nil || c.RoleID == nil {
		return 0
	}
	return *c.RoleID
}

// IsDeveloper returns true strictly when numeric role_id == 99 (README §3).
func (c *AuthClaims) IsDeveloper() bool {
	return c != nil && c.RoleID != nil && *c.RoleID == RoleIDDeveloper
}

// IsAdministrator returns true strictly when numeric role_id == 1 (README §3).
func (c *AuthClaims) IsAdministrator() bool {
	return c != nil && c.RoleID != nil && *c.RoleID == RoleIDAdmin
}

// IsAdminOrDeveloper returns true for numeric role_id == 99 or role_id == 1.
func (c *AuthClaims) IsAdminOrDeveloper() bool {
	return c.IsDeveloper() || c.IsAdministrator()
}

// IsSupplier returns true strictly when numeric role_id == 10 (B2B Supplier Portal).
func (c *AuthClaims) IsSupplier() bool {
	return c != nil && c.RoleID != nil && *c.RoleID == RoleIDSupplier
}

// HasPermission reports whether the authenticated user has the specified RBAC permission.
// Strictly Developer (role_id = 99) bypasses individual flags (README §3).
func (c *AuthClaims) HasPermission(permission string) bool {
	if c == nil {
		return false
	}
	if c.IsDeveloper() {
		return true
	}
	if c.Permissions == nil {
		return false
	}
	return c.Permissions[permission]
}

// HasMenuAccess reports whether the user can perform action (can_view/can_add/can_edit/can_delete) on menuCode.
// Checks exact key match first, then falls back to case-insensitive match.
func (c *AuthClaims) HasMenuAccess(menuCode, action string) bool {
	if c == nil {
		return false
	}
	if c.IsDeveloper() {
		return true
	}
	checkMask := func(mask uint8) bool {
		switch action {
		case MenuActionView:
			return mask&MenuPermView != 0
		case MenuActionAdd:
			return mask&MenuPermAdd != 0
		case MenuActionEdit:
			return mask&MenuPermEdit != 0
		case MenuActionDelete:
			return mask&MenuPermDelete != 0
		default:
			return false
		}
	}
	if c.MenuPerms != nil {
		if mask, ok := c.MenuPerms[menuCode]; ok {
			return checkMask(mask)
		}
		for k, mask := range c.MenuPerms {
			if strings.EqualFold(k, menuCode) {
				return checkMask(mask)
			}
		}
	}
	if c.MenuAccess == nil {
		return false
	}
	if entry, ok := c.MenuAccess[menuCode]; ok {
		return entry.Allows(action)
	}
	for k, entry := range c.MenuAccess {
		if strings.EqualFold(k, menuCode) {
			return entry.Allows(action)
		}
	}
	return false
}
