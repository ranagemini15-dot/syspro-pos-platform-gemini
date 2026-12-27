package middleware

import (
	"context"
	"net/http"
	"strings"
	"sync"
	"time"

	"github.com/gin-gonic/gin"

	"syspro-pos/backend/internal/domain"
)

// MenuAccessLoader loads active role menu permission bitmasks from storage (keys lowercased form_name).
type MenuAccessLoader interface {
	LoadRoleMenuPermMap(ctx context.Context, roleID int64) (perms map[string]uint8, hasAnyRows bool, err error)
}

type cachedRoleMenuPerms struct {
	perms      map[string]uint8
	hasAnyRows bool
	expiresAt  time.Time
}

// LiveMenuAccessEvaluator evaluates public.t_role_menu_access in real-time with a short TTL cache
// and instant invalidation whenever an admin updates Role Access Matrix or t_menu.
type LiveMenuAccessEvaluator struct {
	loader MenuAccessLoader
	ttl    time.Duration
	nowFn  func() time.Time

	mu    sync.RWMutex
	cache map[int64]cachedRoleMenuPerms
}

// NewLiveMenuAccessEvaluator constructs a live menu RBAC evaluator.
func NewLiveMenuAccessEvaluator(loader MenuAccessLoader, ttl time.Duration) *LiveMenuAccessEvaluator {
	if ttl <= 0 {
		ttl = 30 * time.Second
	}
	return &LiveMenuAccessEvaluator{
		loader: loader,
		ttl:    ttl,
		nowFn:  time.Now,
		cache:  make(map[int64]cachedRoleMenuPerms),
	}
}

// InvalidateRole evicts cached menu permissions for a single role immediately.
func (e *LiveMenuAccessEvaluator) InvalidateRole(roleID int64) {
	if e == nil {
		return
	}
	e.mu.Lock()
	delete(e.cache, roleID)
	e.mu.Unlock()
}

// InvalidateAll evicts all cached role menu permissions immediately.
func (e *LiveMenuAccessEvaluator) InvalidateAll() {
	if e == nil {
		return
	}
	e.mu.Lock()
	e.cache = make(map[int64]cachedRoleMenuPerms)
	e.mu.Unlock()
}

func maskAllowsMenuAction(mask uint8, action string) bool {
	switch action {
	case domain.MenuActionView:
		return mask&domain.MenuPermView != 0
	case domain.MenuActionAdd:
		return mask&domain.MenuPermAdd != 0
	case domain.MenuActionEdit:
		return mask&domain.MenuPermEdit != 0
	case domain.MenuActionDelete:
		return mask&domain.MenuPermDelete != 0
	default:
		return false
	}
}

func (e *LiveMenuAccessEvaluator) loadRole(ctx context.Context, roleID int64) (map[string]uint8, bool, error) {
	now := e.nowFn()
	e.mu.RLock()
	if entry, ok := e.cache[roleID]; ok && now.Before(entry.expiresAt) {
		e.mu.RUnlock()
		return entry.perms, entry.hasAnyRows, nil
	}
	e.mu.RUnlock()

	if e.loader == nil {
		return nil, false, nil
	}
	perms, hasAny, err := e.loader.LoadRoleMenuPermMap(ctx, roleID)
	if err != nil {
		return nil, false, err
	}
	norm := make(map[string]uint8, len(perms))
	for k, v := range perms {
		norm[strings.ToLower(strings.TrimSpace(k))] = v
	}

	e.mu.Lock()
	e.cache[roleID] = cachedRoleMenuPerms{
		perms:      norm,
		hasAnyRows: hasAny,
		expiresAt:  now.Add(e.ttl),
	}
	e.mu.Unlock()
	return norm, hasAny, nil
}

// HasAnyMenuAccess checks whether roleID holds `action` permission on at least one of `formNames`.
func (e *LiveMenuAccessEvaluator) HasAnyMenuAccess(ctx context.Context, roleID int64, action string, formNames ...string) (bool, error) {
	if roleID == domain.RoleIDDeveloper {
		return true, nil
	}
	if roleID <= 0 || roleID == domain.RoleIDCashier || roleID == domain.RoleIDSupplier {
		return false, nil
	}
	perms, hasAny, err := e.loadRole(ctx, roleID)
	if err != nil {
		return false, err
	}
	if !hasAny {
		// Safe fallback when a brand-new DB has not yet been seeded with t_role_menu_access rows.
		return roleID == domain.RoleIDAdmin, nil
	}
	for _, fn := range formNames {
		key := strings.ToLower(strings.TrimSpace(fn))
		if key == "" {
			continue
		}
		if mask, ok := perms[key]; ok && maskAllowsMenuAction(mask, action) {
			return true, nil
		}
	}
	return false, nil
}

// RequireMenuAccessLive enforces real-time module permissions from public.t_role_menu_access
// (can_view / can_add / can_edit / can_delete) across one or more allowed formNames.
// When eval is nil (e.g. unit tests without DB), falls back to JWT MenuPerms/MenuAccess;
// if JWT also omits menu maps, only Admin (1) and Developer (99) pass.
func RequireMenuAccessLive(eval *LiveMenuAccessEvaluator, action string, formNames ...string) gin.HandlerFunc {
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
		roleID := claims.RoleIDValue()
		if roleID <= 0 || roleID == domain.RoleIDCashier || roleID == domain.RoleIDSupplier {
			c.AbortWithStatusJSON(http.StatusForbidden, gin.H{
				"error":   "FORBIDDEN",
				"message": "akses Backoffice ditolak untuk role Anda (Role Isolation)",
			})
			return
		}

		if eval != nil {
			allowed, err := eval.HasAnyMenuAccess(c.Request.Context(), roleID, action, formNames...)
			if err != nil {
				c.AbortWithStatusJSON(http.StatusInternalServerError, gin.H{
					"error":   "RBAC_CHECK_FAILED",
					"message": "gagal memverifikasi hak akses menu",
				})
				return
			}
			if !allowed {
				c.AbortWithStatusJSON(http.StatusForbidden, gin.H{
					"error":           "FORBIDDEN",
					"code":            "MENU_ACCESS_DENIED",
					"message":         "hak akses menu tidak diizinkan untuk role Anda",
					"required_menus":  formNames,
					"required_action": action,
				})
				return
			}
			c.Next()
			return
		}

		// Unit-test / DB-less fallback
		if claims.MenuPerms != nil || claims.MenuAccess != nil {
			for _, fn := range formNames {
				if claims.HasMenuAccess(fn, action) {
					c.Next()
					return
				}
			}
			c.AbortWithStatusJSON(http.StatusForbidden, gin.H{
				"error":           "FORBIDDEN",
				"code":            "MENU_ACCESS_DENIED",
				"message":         "hak akses menu tidak diizinkan untuk role Anda",
				"required_menus":  formNames,
				"required_action": action,
			})
			return
		}
		if claims.IsAdminOrDeveloper() {
			c.Next()
			return
		}
		c.AbortWithStatusJSON(http.StatusForbidden, gin.H{
			"error":           "FORBIDDEN",
			"code":            "MENU_ACCESS_DENIED",
			"message":         "hak akses menu tidak diizinkan untuk role Anda",
			"required_menus":  formNames,
			"required_action": action,
		})
	}
}
