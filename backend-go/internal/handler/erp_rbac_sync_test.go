package handler

import (
	"bytes"
	"context"
	"net/http"
	"net/http/httptest"
	"sync"
	"testing"
	"time"

	"github.com/gin-gonic/gin"

	"syspro-pos/backend/internal/domain"
	"syspro-pos/backend/internal/middleware"
	"syspro-pos/backend/internal/service"
)

type syncTestMenuLoader struct {
	mu      sync.Mutex
	perms   map[int64]map[string]uint8
	hasRows map[int64]bool
}

func (l *syncTestMenuLoader) LoadRoleMenuPermMap(_ context.Context, roleID int64) (map[string]uint8, bool, error) {
	l.mu.Lock()
	defer l.mu.Unlock()
	src := l.perms[roleID]
	dst := make(map[string]uint8, len(src))
	for k, v := range src {
		dst[k] = v
	}
	return dst, l.hasRows[roleID], nil
}

func (l *syncTestMenuLoader) set(roleID int64, form string, mask uint8) {
	l.mu.Lock()
	defer l.mu.Unlock()
	if l.perms[roleID] == nil {
		l.perms[roleID] = make(map[string]uint8)
	}
	l.perms[roleID][form] = mask
	l.hasRows[roleID] = true
}

func TestRouter_ERPRBACLiveSyncAndCrossModule(t *testing.T) {
	gin.SetMode(gin.TestMode)
	jwtMgr := service.NewJWTManager("unit-test-secret-32-chars-minimum", time.Hour)
	loader := &syncTestMenuLoader{
		perms:   make(map[int64]map[string]uint8),
		hasRows: make(map[int64]bool),
	}
	// Role 4 initially only has View on frmERPCommercialGrowth (no Add/Edit/Delete)
	loader.set(4, "frmerpcommercialgrowth", domain.MenuPermView)
	// Role 6 has View on frmSalesO2C (cross-module pricelist evaluate allowed!)
	loader.set(6, "frmsaleso2c", domain.MenuPermView)
	// Role 6 also has View on frmERPPrintingOps (cross-module prn-rates allowed!)
	loader.set(6, "frmerpprintingops", domain.MenuPermView)

	eval := middleware.NewLiveMenuAccessEvaluator(loader, time.Minute)
	cgSvc := service.NewERPCommercialGrowthService(&stubERPCommercialGrowthRepo{})
	router := NewRouter(RouterDeps{
		AppEnv:                     "test",
		CORSAllowedOrigins:         []string{"*"},
		JWTManager:                 jwtMgr,
		MenuAccessEvaluator:        eval,
		HealthHandler:              NewHealthHandler(&stubHealthChecker{}),
		AuthHandler:                NewAuthHandler(service.NewAuthService(nil, nil, nil, jwtMgr, nil)),
		ERPCommercialGrowthHandler: NewERPCommercialGrowthHandler(cgSvc),
	})

	role4 := int64(4)
	role6 := int64(6)
	tok4, _, _ := jwtMgr.Generate(domain.AuthClaims{
		UserID:      4,
		UserName:    "gudang",
		RoleID:      &role4,
		Permissions: map[string]bool{domain.PermManageInventory: true},
	})
	tok6, _, _ := jwtMgr.Generate(domain.AuthClaims{
		UserID:   6,
		UserName: "finance",
		RoleID:   &role6,
	})

	doReq := func(method, path, tok string, body string) int {
		var req *http.Request
		if body != "" {
			req = httptest.NewRequest(method, path, bytes.NewBufferString(body))
			req.Header.Set("Content-Type", "application/json")
		} else {
			req = httptest.NewRequest(method, path, nil)
		}
		req.Header.Set("Authorization", "Bearer "+tok)
		w := httptest.NewRecorder()
		router.ServeHTTP(w, req)
		return w.Code
	}

	// 1. Role 4 with View-only: GET allowed (200), POST denied (403)
	if code := doReq(http.MethodGet, "/api/v1/erp/commercial-growth/projects", tok4, ""); code != http.StatusOK {
		t.Fatalf("role 4 GET projects expected 200, got %d", code)
	}
	if code := doReq(http.MethodPost, "/api/v1/erp/commercial-growth/projects", tok4, `{"project_code":"P1","project_name":"Test"}`); code != http.StatusForbidden {
		t.Fatalf("role 4 POST projects with View-only expected 403, got %d", code)
	}

	// 2. Grant Add + InvalidateRole -> POST immediately passes RBAC (not 403)
	loader.set(4, "frmerpcommercialgrowth", domain.MenuPermView|domain.MenuPermAdd)
	eval.InvalidateRole(4)
	if code := doReq(http.MethodPost, "/api/v1/erp/commercial-growth/projects", tok4, `{"project_code":"P1","project_name":"Test"}`); code == http.StatusForbidden {
		t.Fatalf("role 4 POST projects after grant+invalidate expected non-403, got 403")
	}

	// 3. Role 6 without frmERPCommercialGrowth is denied 403 on GET
	if code := doReq(http.MethodGet, "/api/v1/erp/commercial-growth/projects", tok6, ""); code != http.StatusForbidden {
		t.Fatalf("role 6 GET projects without menu perm expected 403, got %d", code)
	}

	// 4. Verify live cross-module evaluator decisions
	if ok, _ := eval.HasAnyMenuAccess(context.Background(), 6, domain.MenuActionView, "frmERPCoreDNA", "frmSalesO2C"); !ok {
		t.Fatalf("expected cross-module pricelist evaluate allowed for role 6 via frmSalesO2C")
	}
	if ok, _ := eval.HasAnyMenuAccess(context.Background(), 6, domain.MenuActionView, "frmERPMfgQuality", "frmERPPrintingOps"); !ok {
		t.Fatalf("expected cross-module prn-rates read allowed for role 6 via frmERPPrintingOps")
	}
}
