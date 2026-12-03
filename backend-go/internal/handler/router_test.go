package handler

import (
	"bytes"
	"context"
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"strconv"
	"strings"
	"testing"
	"time"

	"github.com/gin-gonic/gin"

	"syspro-pos/backend/internal/domain"
	"syspro-pos/backend/internal/service"
)

type stubHealthChecker struct{ err error }

func (s *stubHealthChecker) Ping(_ context.Context) error { return s.err }

type stubSessionRepo struct {
	active *domain.CashierSession
}

func (s *stubSessionRepo) FindActiveSession(_ context.Context, userID int64, kodeCabang string) (*domain.CashierSession, error) {
	if s.active != nil && s.active.UserID == strconv.FormatInt(userID, 10) && s.active.KodeCabang == kodeCabang {
		return s.active, nil
	}
	return nil, domain.ErrNotFound
}

func (s *stubSessionRepo) OpenSession(_ context.Context, userID int64, kodeCabang string, modalAwal float64) (*domain.CashierSession, error) {
	s.active = &domain.CashierSession{
		IDSesi:     101,
		KodeCabang: kodeCabang,
		UserID:     strconv.FormatInt(userID, 10),
		WaktuBuka:  time.Now(),
		ModalAwal:  modalAwal,
		StatusSesi: domain.SessionStatusOpen,
	}
	return s.active, nil
}

func (s *stubSessionRepo) CloseSession(
	_ context.Context,
	sessionID int64,
	_ int64,
	actorUserName string,
	_ bool,
	totalUangFisik float64,
) (*domain.CloseSessionResult, error) {
	now := time.Now()
	expected := s.active.ModalAwal + s.active.TotalPenjualanSistem
	closed := *s.active
	closed.IDSesi = sessionID
	closed.WaktuTutup = &now
	closed.TotalUangFisik = totalUangFisik
	closed.Selisih = totalUangFisik - expected
	closed.StatusSesi = domain.SessionStatusClosed
	return &domain.CloseSessionResult{
		Session:      closed,
		ExpectedCash: expected,
		ClosingReceipt: domain.ClosingReceipt{
			IDSesi:          closed.IDSesi,
			KodeCabang:      closed.KodeCabang,
			CashierUserID:   closed.UserID,
			CashierUserName: actorUserName,
			WaktuBuka:       closed.WaktuBuka,
			WaktuTutup:      now,
			ModalAwal:       closed.ModalAwal,
			ExpectedCash:    expected,
			TotalUangFisik:  closed.TotalUangFisik,
			Selisih:         closed.Selisih,
			VarianceStatus:  "OVER",
		},
	}, nil
}

type stubOutletRepo struct{}

func (s *stubOutletRepo) FindAccessibleOutlets(_ context.Context, _ *domain.User, _ []domain.UserScope) ([]domain.Outlet, error) {
	return nil, nil
}

func (s *stubOutletRepo) FindByCodeOrID(_ context.Context, code string, _ *int64) (*domain.Outlet, error) {
	if code == "OUT01" {
		return &domain.Outlet{OutletID: 1, OutletCode: "OUT01", UseSesiKasir: true}, nil
	}
	return nil, domain.ErrNotFound
}

func TestRouter_HealthSessionsAndBlueprintAliases(t *testing.T) {
	gin.SetMode(gin.TestMode)

	jwtMgr := service.NewJWTManager("unit-test-secret-32-chars-minimum", time.Hour)
	sessionRepo := &stubSessionRepo{}
	sessionSvc := service.NewSessionService(sessionRepo, &stubOutletRepo{})
	displayHub := NewDisplayHub(nil)

	router := NewRouter(RouterDeps{
		AppEnv:             "test",
		CORSAllowedOrigins: []string{"*"},
		JWTManager:         jwtMgr,
		HealthHandler:      NewHealthHandler(&stubHealthChecker{}),
		AuthHandler:        NewAuthHandler(service.NewAuthService(nil, nil, nil, jwtMgr, nil)),
		SessionHandler:     NewSessionHandler(sessionSvc),
		DisplayWSHandler:   NewDisplayWSHandler(displayHub, []string{"*"}, nil),
	})

	// 1. Public health check
	rec := httptest.NewRecorder()
	req := httptest.NewRequest(http.MethodGet, "/api/v1/health", nil)
	router.ServeHTTP(rec, req)
	if rec.Code != http.StatusOK {
		t.Fatalf("expected 200 on health, got %d: %s", rec.Code, rec.Body.String())
	}

	// 2. Protected route rejects missing token
	rec = httptest.NewRecorder()
	req = httptest.NewRequest(http.MethodGet, "/api/v1/pos/session/current?kode_cabang=OUT01", nil)
	router.ServeHTTP(rec, req)
	if rec.Code != http.StatusUnauthorized {
		t.Fatalf("expected 401 without JWT, got %d", rec.Code)
	}

	token, _, err := jwtMgr.Generate(domain.AuthClaims{
		UserID:      77,
		UserName:    "kasir77",
		Permissions: map[string]bool{},
	})
	if err != nil {
		t.Fatalf("generate jwt: %v", err)
	}

	// 3. Before opening: must_open_session = true for outlet with use_sesi_kasir = true
	rec = httptest.NewRecorder()
	req = httptest.NewRequest(http.MethodGet, "/api/v1/pos/session/current?kode_cabang=OUT01", nil)
	req.Header.Set("Authorization", "Bearer "+token)
	router.ServeHTTP(rec, req)
	if rec.Code != http.StatusOK || !strings.Contains(rec.Body.String(), `"must_open_session":true`) {
		t.Fatalf("expected must_open_session=true, got %d: %s", rec.Code, rec.Body.String())
	}

	// 4. Open via /api/v1/pos/session/open
	openBody, _ := json.Marshal(map[string]any{"kode_cabang": "OUT01", "modal_awal": 500000})
	rec = httptest.NewRecorder()
	req = httptest.NewRequest(http.MethodPost, "/api/v1/pos/session/open", bytes.NewReader(openBody))
	req.Header.Set("Authorization", "Bearer "+token)
	req.Header.Set("Content-Type", "application/json")
	router.ServeHTTP(rec, req)
	if rec.Code != http.StatusCreated {
		t.Fatalf("expected 201 on open session, got %d: %s", rec.Code, rec.Body.String())
	}

	// 5. Active via /api/v1/sessions/active
	rec = httptest.NewRecorder()
	req = httptest.NewRequest(http.MethodGet, "/api/v1/sessions/active?kode_cabang=OUT01", nil)
	req.Header.Set("Authorization", "Bearer "+token)
	router.ServeHTTP(rec, req)
	if rec.Code != http.StatusOK || !strings.Contains(rec.Body.String(), `"has_active_session":true`) {
		t.Fatalf("expected active session, got %d: %s", rec.Code, rec.Body.String())
	}

	// 6. Close via Blueprint /api/v1/pos/session/close using kode_cabang
	closeBody, _ := json.Marshal(map[string]any{"kode_cabang": "OUT01", "total_uang_fisik": 510000})
	rec = httptest.NewRecorder()
	req = httptest.NewRequest(http.MethodPost, "/api/v1/pos/session/close", bytes.NewReader(closeBody))
	req.Header.Set("Authorization", "Bearer "+token)
	req.Header.Set("Content-Type", "application/json")
	router.ServeHTTP(rec, req)
	if rec.Code != http.StatusOK || !strings.Contains(rec.Body.String(), `"closing_receipt"`) {
		t.Fatalf("expected 200 with closing_receipt, got %d: %s", rec.Code, rec.Body.String())
	}

	// 7. Customer Display WebSocket Hub room registration & UPDATE_CART broadcast
	client := &wsClient{send: make(chan []byte, 4)}
	displayHub.register("TERM-01", client)
	if count := displayHub.RoomClientCount("TERM-01"); count != 1 {
		t.Fatalf("expected 1 client in room TERM-01, got %d", count)
	}

	if err := displayHub.Broadcast("TERM-01", DisplayEventUpdateCart, map[string]any{"grand_total": 125000}); err != nil {
		t.Fatalf("broadcast: %v", err)
	}
	select {
	case rawUpdate := <-client.send:
		if !strings.Contains(string(rawUpdate), DisplayEventUpdateCart) || !strings.Contains(string(rawUpdate), "125000") {
			t.Fatalf("unexpected broadcast payload: %s", string(rawUpdate))
		}
	case <-time.After(time.Second):
		t.Fatal("timed out waiting for display hub broadcast")
	}

	displayHub.unregister("TERM-01", client)
	if count := displayHub.RoomClientCount("TERM-01"); count != 0 {
		t.Fatalf("expected 0 clients after unregister, got %d", count)
	}
}

func TestRouter_RoleIsolationBackofficeAndTenants(t *testing.T) {
	gin.SetMode(gin.TestMode)

	jwtMgr := service.NewJWTManager("unit-test-secret-32-chars-minimum", time.Hour)
	router := NewRouter(RouterDeps{
		AppEnv:             "test",
		CORSAllowedOrigins: []string{"*"},
		JWTManager:         jwtMgr,
		HealthHandler:      NewHealthHandler(&stubHealthChecker{}),
		AuthHandler:        NewAuthHandler(service.NewAuthService(nil, nil, nil, jwtMgr, nil)),
		BackofficeHandler:  &BackofficeHandler{},
	})

	cashierRole := domain.RoleIDCashier
	adminRole := domain.RoleIDAdmin
	devRole := domain.RoleIDDeveloper

	cashierToken, _, err := jwtMgr.Generate(domain.AuthClaims{
		UserID:   2,
		UserName: "kasir_test",
		RoleID:   &cashierRole,
	})
	if err != nil {
		t.Fatalf("generate cashier jwt: %v", err)
	}
	adminToken, _, err := jwtMgr.Generate(domain.AuthClaims{
		UserID:   1,
		UserName: "admin_test",
		RoleID:   &adminRole,
	})
	if err != nil {
		t.Fatalf("generate admin jwt: %v", err)
	}
	devToken, _, err := jwtMgr.Generate(domain.AuthClaims{
		UserID:   99,
		UserName: "dev_test",
		RoleID:   &devRole,
	})
	if err != nil {
		t.Fatalf("generate dev jwt: %v", err)
	}

	// Cashier (role_id = 2) must receive 403 FORBIDDEN on Backoffice operational GET routes and tenant/user management
	cashierForbidden := []struct {
		method string
		path   string
	}{
		{http.MethodGet, "/api/v1/backoffice/dashboard"},
		{http.MethodGet, "/api/v1/backoffice/products"},
		{http.MethodGet, "/api/v1/backoffice/penjualan-pameran"},
		{http.MethodGet, "/api/v1/backoffice/customers"},
		{http.MethodGet, "/api/v1/backoffice/stock-report"},
		{http.MethodGet, "/api/v1/backoffice/users"},
		{http.MethodPost, "/api/v1/backoffice/org/tenants"},
	}
	for _, tc := range cashierForbidden {
		rec := httptest.NewRecorder()
		req := httptest.NewRequest(tc.method, tc.path, nil)
		req.Header.Set("Authorization", "Bearer "+cashierToken)
		router.ServeHTTP(rec, req)
		if rec.Code != http.StatusForbidden {
			t.Fatalf("cashier %s %s: expected 403, got %d (%s)", tc.method, tc.path, rec.Code, rec.Body.String())
		}
	}

	// Administrator (role_id = 1) must receive 403 FORBIDDEN on POST /org/tenants (Developer role_id = 99 only)
	rec := httptest.NewRecorder()
	req := httptest.NewRequest(http.MethodPost, "/api/v1/backoffice/org/tenants", strings.NewReader(`{}`))
	req.Header.Set("Authorization", "Bearer "+adminToken)
	req.Header.Set("Content-Type", "application/json")
	router.ServeHTTP(rec, req)
	if rec.Code != http.StatusForbidden {
		t.Fatalf("admin POST /org/tenants: expected 403, got %d (%s)", rec.Code, rec.Body.String())
	}

	// Developer (role_id = 99) passes RBAC middleware on POST /org/tenants (reaches payload validation -> 400)
	rec = httptest.NewRecorder()
	req = httptest.NewRequest(http.MethodPost, "/api/v1/backoffice/org/tenants", strings.NewReader(`{}`))
	req.Header.Set("Authorization", "Bearer "+devToken)
	req.Header.Set("Content-Type", "application/json")
	router.ServeHTTP(rec, req)
	if rec.Code != http.StatusBadRequest {
		t.Fatalf("developer POST /org/tenants with empty payload: expected 400 (passed RBAC), got %d (%s)", rec.Code, rec.Body.String())
	}
}
