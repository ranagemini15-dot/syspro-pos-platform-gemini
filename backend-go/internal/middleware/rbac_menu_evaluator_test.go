package middleware

import (
	"context"
	"net/http"
	"net/http/httptest"
	"sync"
	"testing"
	"time"

	"github.com/gin-gonic/gin"

	"syspro-pos/backend/internal/domain"
)

type fakeMenuAccessLoader struct {
	mu      sync.Mutex
	calls   int
	data    map[int64]map[string]uint8
	hasRows map[int64]bool
}

func (f *fakeMenuAccessLoader) LoadRoleMenuPermMap(_ context.Context, roleID int64) (map[string]uint8, bool, error) {
	f.mu.Lock()
	defer f.mu.Unlock()
	f.calls++
	perms := f.data[roleID]
	copied := make(map[string]uint8, len(perms))
	for k, v := range perms {
		copied[k] = v
	}
	return copied, f.hasRows[roleID], nil
}

func (f *fakeMenuAccessLoader) callCount() int {
	f.mu.Lock()
	defer f.mu.Unlock()
	return f.calls
}

func TestLiveMenuAccessEvaluator_CacheAndInvalidate(t *testing.T) {
	loader := &fakeMenuAccessLoader{
		data: map[int64]map[string]uint8{
			4: {"frmsaleso2c": domain.MenuPermView},
		},
		hasRows: map[int64]bool{4: true},
	}
	now := time.Date(2026, 12, 27, 10, 0, 0, 0, time.UTC)
	eval := NewLiveMenuAccessEvaluator(loader, 30*time.Second)
	eval.nowFn = func() time.Time { return now }

	// Developer always bypasses
	ok, err := eval.HasAnyMenuAccess(context.Background(), domain.RoleIDDeveloper, domain.MenuActionDelete, "frmSalesO2C")
	if err != nil || !ok {
		t.Fatalf("developer expected allowed, got ok=%v err=%v", ok, err)
	}
	// Cashier and Supplier always denied
	for _, r := range []int64{domain.RoleIDCashier, domain.RoleIDSupplier} {
		ok, err = eval.HasAnyMenuAccess(context.Background(), r, domain.MenuActionView, "frmSalesO2C")
		if err != nil || ok {
			t.Fatalf("role %d expected denied, got ok=%v err=%v", r, ok, err)
		}
	}

	// First check loads from loader
	ok, _ = eval.HasAnyMenuAccess(context.Background(), 4, domain.MenuActionView, "frmSalesO2C")
	if !ok {
		t.Fatalf("role 4 view expected true")
	}
	// Add should be denied
	ok, _ = eval.HasAnyMenuAccess(context.Background(), 4, domain.MenuActionAdd, "frmSalesO2C")
	if ok {
		t.Fatalf("role 4 add expected false")
	}
	if loader.callCount() != 1 {
		t.Fatalf("expected 1 loader call (cached), got %d", loader.callCount())
	}

	// Update backing data and invalidate -> immediate refresh
	loader.mu.Lock()
	loader.data[4]["frmsaleso2c"] = domain.MenuPermView | domain.MenuPermAdd
	loader.mu.Unlock()
	ok, _ = eval.HasAnyMenuAccess(context.Background(), 4, domain.MenuActionAdd, "frmSalesO2C")
	if ok {
		t.Fatalf("expected stale cache before invalidate")
	}
	eval.InvalidateRole(4)
	ok, _ = eval.HasAnyMenuAccess(context.Background(), 4, domain.MenuActionAdd, "frmSalesO2C")
	if !ok {
		t.Fatalf("expected allowed immediately after InvalidateRole")
	}
	if loader.callCount() != 2 {
		t.Fatalf("expected 2 loader calls after invalidate, got %d", loader.callCount())
	}
}

func TestRequireMenuAccessLive_HTTP(t *testing.T) {
	gin.SetMode(gin.TestMode)
	loader := &fakeMenuAccessLoader{
		data: map[int64]map[string]uint8{
			6: {"frmerpfinanceenterprise": domain.MenuPermView},
		},
		hasRows: map[int64]bool{6: true},
	}
	eval := NewLiveMenuAccessEvaluator(loader, time.Minute)
	role6 := int64(6)

	r := gin.New()
	r.Use(func(c *gin.Context) {
		c.Set(authClaimsContextKey, &domain.AuthClaims{UserID: 6, RoleID: &role6})
		c.Next()
	})
	r.GET("/view", RequireMenuAccessLive(eval, domain.MenuActionView, "frmERPFinanceEnterprise"), func(c *gin.Context) {
		c.Status(http.StatusOK)
	})
	r.POST("/add", RequireMenuAccessLive(eval, domain.MenuActionAdd, "frmERPFinanceEnterprise"), func(c *gin.Context) {
		c.Status(http.StatusOK)
	})

	w1 := httptest.NewRecorder()
	r.ServeHTTP(w1, httptest.NewRequest(http.MethodGet, "/view", nil))
	if w1.Code != http.StatusOK {
		t.Fatalf("expected 200 on view, got %d", w1.Code)
	}
	w2 := httptest.NewRecorder()
	r.ServeHTTP(w2, httptest.NewRequest(http.MethodPost, "/add", nil))
	if w2.Code != http.StatusForbidden {
		t.Fatalf("expected 403 on add, got %d", w2.Code)
	}
}
