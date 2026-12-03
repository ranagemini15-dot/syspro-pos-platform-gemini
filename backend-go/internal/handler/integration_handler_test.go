package handler

import (
	"context"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
	"time"

	"github.com/gin-gonic/gin"

	"syspro-pos/backend/internal/domain"
	"syspro-pos/backend/internal/middleware"
	"syspro-pos/backend/internal/service"
)

type stubIntegrationStore struct {
	clientsByHash     map[string]*domain.IntegrationClient
	lastCreateTenant  int64
	lastSyncTenant    int64
	lastSyncIdemKey   string
	lastListFilter    *int64
}

func (s *stubIntegrationStore) FindActiveClientByAPIKeyHash(_ context.Context, keyHash string) (*domain.IntegrationClient, error) {
	c, ok := s.clientsByHash[keyHash]
	if !ok {
		return nil, domain.ErrNotFound
	}
	return c, nil
}
func (s *stubIntegrationStore) TouchClientLastUsed(_ context.Context, _ int64) {}

func (s *stubIntegrationStore) ListClients(_ context.Context, tenantFilter *int64) ([]domain.IntegrationClient, error) {
	s.lastListFilter = tenantFilter
	return []domain.IntegrationClient{}, nil
}

func (s *stubIntegrationStore) CreateClient(_ context.Context, in domain.IntegrationClientCreateInput, _ string) (*domain.IntegrationClientCreateResult, error) {
	s.lastCreateTenant = in.TenantID
	return &domain.IntegrationClientCreateResult{
		Client: domain.IntegrationClient{ClientID: 1, TenantID: in.TenantID, ClientCode: in.ClientCode, ClientName: in.ClientName, IsActive: true},
		APIKey: "syspro_live_test_secret",
	}, nil
}

func (s *stubIntegrationStore) ToggleClient(_ context.Context, clientID int64, _ *int64, isActive bool) (*domain.IntegrationClient, error) {
	return &domain.IntegrationClient{ClientID: clientID, IsActive: isActive}, nil
}

func (s *stubIntegrationStore) ListLogs(_ context.Context, _ *int64, _ int) ([]domain.IntegrationLog, error) {
	return []domain.IntegrationLog{}, nil
}

func (s *stubIntegrationStore) SyncHRISEmployees(_ context.Context, tenantID int64, _, idempotencyKey string, req domain.HRISSyncRequest) (*domain.HRISSyncSummary, error) {
	s.lastSyncTenant = tenantID
	s.lastSyncIdemKey = idempotencyKey
	return &domain.HRISSyncSummary{
		Status:        "OK",
		TenantID:      tenantID,
		TotalReceived: len(req.Employees),
		TotalInserted: len(req.Employees),
	}, nil
}

func TestRouter_OpenIntegrationHubAndHRISSync(t *testing.T) {
	gin.SetMode(gin.TestMode)

	rawKey := "syspro_live_hris0001_supersecret"
	store := &stubIntegrationStore{
		clientsByHash: map[string]*domain.IntegrationClient{
			middleware.HashAPIKey(rawKey): {
				ClientID:   1,
				TenantID:   5,
				ClientCode: "HRIS-TENANT5",
				Scopes:     []string{"hris:write"},
				IsActive:   true,
			},
		},
	}

	jwtMgr := service.NewJWTManager("unit-test-secret-32-chars-minimum", time.Hour)
	router := NewRouter(RouterDeps{
		AppEnv:             "test",
		CORSAllowedOrigins: []string{"*"},
		JWTManager:         jwtMgr,
		HealthHandler:      NewHealthHandler(&stubHealthChecker{}),
		AuthHandler:        NewAuthHandler(service.NewAuthService(nil, nil, nil, jwtMgr, nil)),
		BackofficeHandler:  &BackofficeHandler{},
		IntegrationHandler: NewIntegrationHandler(store),
	})

	// 1. Machine-to-machine HRIS sync via X-API-Key binds tenant_id=5
	body := `{"sync_mode":"incremental","source_system":"HRIS-CORP","employees":[{"nik":"20240115","full_name":"Ahmad Fauzi","department":"Gudang","phone":"081234567890","status":"ACTIVE"}]}`
	rec := httptest.NewRecorder()
	req := httptest.NewRequest(http.MethodPost, "/api/v1/integrations/hris/employees/sync", strings.NewReader(body))
	req.Header.Set("Content-Type", "application/json")
	req.Header.Set("X-API-Key", rawKey)
	req.Header.Set("X-Idempotency-Key", "batch-2026-12-03-01")
	router.ServeHTTP(rec, req)
	if rec.Code != http.StatusOK {
		t.Fatalf("expected 200 on HRIS sync, got %d: %s", rec.Code, rec.Body.String())
	}
	if store.lastSyncTenant != 5 || store.lastSyncIdemKey != "batch-2026-12-03-01" {
		t.Fatalf("unexpected sync metadata: tenant=%d idem=%s", store.lastSyncTenant, store.lastSyncIdemKey)
	}

	// 2. Cashier (role_id=2) denied 403 on Backoffice Integration Clients
	cashierRole := domain.RoleIDCashier
	cashierToken, _, _ := jwtMgr.Generate(domain.AuthClaims{UserID: 2, UserName: "kasir", RoleID: &cashierRole})
	rec = httptest.NewRecorder()
	req = httptest.NewRequest(http.MethodGet, "/api/v1/backoffice/integrations/clients", nil)
	req.Header.Set("Authorization", "Bearer "+cashierToken)
	router.ServeHTTP(rec, req)
	if rec.Code != http.StatusForbidden {
		t.Fatalf("expected 403 for cashier on integration clients, got %d", rec.Code)
	}

	// 3. Administrator (role_id=1, tenant=3) cannot spoof tenant_id=99 when creating a client
	adminRole := domain.RoleIDAdmin
	adminTenant := int64(3)
	adminToken, _, _ := jwtMgr.Generate(domain.AuthClaims{UserID: 1, UserName: "admin", RoleID: &adminRole, TenantID: &adminTenant})
	rec = httptest.NewRecorder()
	req = httptest.NewRequest(http.MethodPost, "/api/v1/backoffice/integrations/clients", strings.NewReader(`{"tenant_id":99,"client_code":"HRIS-SPOOF","client_name":"Test"}`))
	req.Header.Set("Authorization", "Bearer "+adminToken)
	req.Header.Set("Content-Type", "application/json")
	router.ServeHTTP(rec, req)
	if rec.Code != http.StatusCreated {
		t.Fatalf("expected 201 for admin creating client, got %d: %s", rec.Code, rec.Body.String())
	}
	if store.lastCreateTenant != 3 {
		t.Fatalf("expected admin client to be forced to own tenant_id=3, got %d", store.lastCreateTenant)
	}
}
