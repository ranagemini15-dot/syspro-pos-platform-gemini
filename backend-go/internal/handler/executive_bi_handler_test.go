package handler

import (
	"bytes"
	"context"
	"net/http"
	"net/http/httptest"
	"testing"
	"time"

	"github.com/gin-gonic/gin"

	"syspro-pos/backend/internal/domain"
	"syspro-pos/backend/internal/service"
)

type stubExecutiveBIRepo struct{}

func (s *stubExecutiveBIRepo) CheckPOSATPBatch(_ context.Context, _ domain.POSATPBatchCheckInput) ([]domain.POSATPCheckResult, error) {
	return []domain.POSATPCheckResult{{KodeProduk: "SKU-1", EffectiveATP: 12, CanFulfill: true}}, nil
}
func (s *stubExecutiveBIRepo) ListPOSATPDrift(_ context.Context, _ *int64, _ string) ([]domain.POSATPDriftItem, error) {
	return []domain.POSATPDriftItem{}, nil
}
func (s *stubExecutiveBIRepo) RunPOSATPSync(_ context.Context, _ domain.POSATPSyncRunInput, _ string) (*domain.POSATPSyncLog, error) {
	return &domain.POSATPSyncLog{SyncID: 1, Status: "SUCCESS"}, nil
}
func (s *stubExecutiveBIRepo) ListPOSATPSyncLogs(_ context.Context, _ *int64) ([]domain.POSATPSyncLog, error) {
	return []domain.POSATPSyncLog{}, nil
}
func (s *stubExecutiveBIRepo) GetExecutiveOverview(_ context.Context, f domain.ExecutiveBIFilter) (*domain.ExecutiveBIOverview, error) {
	return &domain.ExecutiveBIOverview{StartDate: f.StartDate, EndDate: f.EndDate, Entities: []domain.ExecutiveBIEntityRow{}, DailyTrends: []domain.ExecutiveBIDailyTrend{}, Alerts: []domain.ExecutiveBIAlert{}}, nil
}
func (s *stubExecutiveBIRepo) CaptureKPISnapshot(_ context.Context, _ *int64, _ string) (*domain.ExecutiveBIKPISnapshot, error) {
	return &domain.ExecutiveBIKPISnapshot{SnapshotID: 1}, nil
}
func (s *stubExecutiveBIRepo) ListKPISnapshots(_ context.Context, _ *int64, _ int) ([]domain.ExecutiveBIKPISnapshot, error) {
	return []domain.ExecutiveBIKPISnapshot{}, nil
}

func TestRouter_POSATPAndExecutiveBIRBAC(t *testing.T) {
	gin.SetMode(gin.TestMode)
	jwtMgr := service.NewJWTManager("unit-test-secret-32-chars-minimum", time.Hour)
	svc := service.NewExecutiveBIService(&stubExecutiveBIRepo{})

	router := NewRouter(RouterDeps{
		AppEnv:             "test",
		CORSAllowedOrigins: []string{"*"},
		JWTManager:         jwtMgr,
		HealthHandler:      NewHealthHandler(&stubHealthChecker{}),
		AuthHandler:        NewAuthHandler(service.NewAuthService(nil, nil, nil, jwtMgr, nil)),
		ExecutiveBIHandler: NewExecutiveBIHandler(svc),
	})

	cashierRole := domain.RoleIDCashier
	adminRole := domain.RoleIDAdmin
	cashierToken, _, _ := jwtMgr.Generate(domain.AuthClaims{UserID: 2, UserName: "kasir", RoleID: &cashierRole})
	adminToken, _, _ := jwtMgr.Generate(domain.AuthClaims{UserID: 1, UserName: "admin", RoleID: &adminRole})

	// Cashier IS ALLOWED on /api/v1/pos/atp/check
	reqPos := httptest.NewRequest(http.MethodGet, "/api/v1/pos/atp/check?kode_cabang=TOKO-1&kode_produk=SKU-1&qty=2", nil)
	reqPos.Header.Set("Authorization", "Bearer "+cashierToken)
	wPos := httptest.NewRecorder()
	router.ServeHTTP(wPos, reqPos)
	if wPos.Code != http.StatusOK {
		t.Fatalf("GET /pos/atp/check as cashier expected 200, got %d", wPos.Code)
	}

	// Cashier IS FORBIDDEN (403) on all /api/v1/erp/bi/* endpoints
	for _, path := range []string{
		"/api/v1/erp/bi/overview",
		"/api/v1/erp/bi/snapshots",
		"/api/v1/erp/bi/atp-sync/drift",
		"/api/v1/erp/bi/atp-sync/logs",
	} {
		req := httptest.NewRequest(http.MethodGet, path, nil)
		req.Header.Set("Authorization", "Bearer "+cashierToken)
		w := httptest.NewRecorder()
		router.ServeHTTP(w, req)
		if w.Code != http.StatusForbidden {
			t.Fatalf("GET %s as cashier expected 403, got %d", path, w.Code)
		}

		req2 := httptest.NewRequest(http.MethodGet, path, nil)
		req2.Header.Set("Authorization", "Bearer "+adminToken)
		w2 := httptest.NewRecorder()
		router.ServeHTTP(w2, req2)
		if w2.Code != http.StatusOK {
			t.Fatalf("GET %s as admin expected 200, got %d", path, w2.Code)
		}
	}

	bad := httptest.NewRequest(http.MethodPost, "/api/v1/erp/bi/atp-sync/run", bytes.NewBufferString(`{invalid`))
	bad.Header.Set("Authorization", "Bearer "+adminToken)
	bad.Header.Set("Content-Type", "application/json")
	wb := httptest.NewRecorder()
	router.ServeHTTP(wb, bad)
	if wb.Code != http.StatusBadRequest {
		t.Fatalf("expected 400 for bad JSON, got %d", wb.Code)
	}
}
