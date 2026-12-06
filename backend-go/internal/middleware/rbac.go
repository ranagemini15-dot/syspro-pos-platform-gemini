package middleware

import (
	"net/http"
	"strings"

	"github.com/gin-gonic/gin"

	"syspro-pos/backend/internal/domain"
)

// RequireRoleIDs enforces strict numeric role_id authorization (README §3 — Role Isolation).
// Never relies on role_name string comparison.
func RequireRoleIDs(allowed ...int64) gin.HandlerFunc {
	return func(c *gin.Context) {
		claims, ok := GetAuthClaims(c)
		if !ok {
			c.AbortWithStatusJSON(http.StatusUnauthorized, gin.H{
				"error":   "UNAUTHORIZED",
				"message": "authentication required",
			})
			return
		}

		roleID := claims.RoleIDValue()
		for _, id := range allowed {
			if roleID == id {
				c.Next()
				return
			}
		}

		c.AbortWithStatusJSON(http.StatusForbidden, gin.H{
			"error":            "FORBIDDEN",
			"message":          "akses ditolak untuk role_id Anda (Role Isolation)",
			"required_role_id": allowed,
		})
	}
}

// RequireDeveloper allows strictly Developer / Super Admin (role_id = 99).
func RequireDeveloper() gin.HandlerFunc {
	return RequireRoleIDs(domain.RoleIDDeveloper)
}

// RequireAdminOrDeveloper allows strictly Developer (99) or Administrator (1); Kasir (2) & others are forbidden.
func RequireAdminOrDeveloper() gin.HandlerFunc {
	return RequireRoleIDs(domain.RoleIDDeveloper, domain.RoleIDAdmin)
}

// RequireBackofficeAccess denies Cashier-only (role_id = 2) and unassigned roles (role_id <= 0)
// from Backoffice operational/reporting read endpoints while allowing Developer (99),
// Administrator (1), and custom Backoffice roles (e.g., Supervisor=3, Warehouse=4, Manager=5, Finance=6).
func RequireBackofficeAccess() gin.HandlerFunc {
	return func(c *gin.Context) {
		claims, ok := GetAuthClaims(c)
		if !ok {
			c.AbortWithStatusJSON(http.StatusUnauthorized, gin.H{
				"error":   "UNAUTHORIZED",
				"message": "authentication required",
			})
			return
		}

		roleID := claims.RoleIDValue()
		if roleID <= 0 || roleID == domain.RoleIDCashier || roleID == domain.RoleIDSupplier {
			c.AbortWithStatusJSON(http.StatusForbidden, gin.H{
				"error":   "FORBIDDEN",
				"message": "akses Backoffice ditolak untuk role Anda (Role Isolation)",
			})
			return
		}
		c.Next()
	}
}

// RequireSupplierPortal allows strictly B2B Supplier accounts (role_id = 10) bound to a non-empty supplier_code.
func RequireSupplierPortal() gin.HandlerFunc {
	return func(c *gin.Context) {
		claims, ok := GetAuthClaims(c)
		if !ok {
			c.AbortWithStatusJSON(http.StatusUnauthorized, gin.H{
				"error":   "UNAUTHORIZED",
				"message": "authentication required",
			})
			return
		}
		if !claims.IsSupplier() || strings.TrimSpace(claims.SupplierCode) == "" {
			c.AbortWithStatusJSON(http.StatusForbidden, gin.H{
				"error":   "FORBIDDEN",
				"message": "akses khusus akun Portal B2B Supplier yang terikat kode supplier",
			})
			return
		}
		c.Next()
	}
}

// RequirePermission enforces that the authenticated user holds a specific t_user_role boolean flag.
// Strictly Developer (role_id = 99) passes automatically.
func RequirePermission(permission string) gin.HandlerFunc {
	return RequireAnyPermission(permission)
}

// RequireAnyPermission enforces that the authenticated user holds at least one of the listed permissions.
func RequireAnyPermission(permissions ...string) gin.HandlerFunc {
	return func(c *gin.Context) {
		claims, ok := GetAuthClaims(c)
		if !ok {
			c.AbortWithStatusJSON(http.StatusUnauthorized, gin.H{
				"error":   "UNAUTHORIZED",
				"message": "authentication required",
			})
			return
		}

		if claims.IsDeveloper() {
			c.Next()
			return
		}

		for _, perm := range permissions {
			if claims.HasPermission(perm) {
				c.Next()
				return
			}
		}

		c.AbortWithStatusJSON(http.StatusForbidden, gin.H{
			"error":                "FORBIDDEN",
			"message":              "insufficient role permissions for this action",
			"required_permissions": permissions,
		})
	}
}

// RequireMenuAccess enforces module-level permissions from t_menu & t_role_menu_access
// (can_view, can_add, can_edit, can_delete) per Blueprint §4.1.
func RequireMenuAccess(menuCode, action string) gin.HandlerFunc {
	return func(c *gin.Context) {
		claims, ok := GetAuthClaims(c)
		if !ok {
			c.AbortWithStatusJSON(http.StatusUnauthorized, gin.H{
				"error":   "UNAUTHORIZED",
				"message": "authentication required",
			})
			return
		}

		if claims.HasMenuAccess(menuCode, action) {
			c.Next()
			return
		}

		c.AbortWithStatusJSON(http.StatusForbidden, gin.H{
			"error":           "FORBIDDEN",
			"message":         "insufficient menu access permissions",
			"required_menu":   menuCode,
			"required_action": action,
		})
	}
}
