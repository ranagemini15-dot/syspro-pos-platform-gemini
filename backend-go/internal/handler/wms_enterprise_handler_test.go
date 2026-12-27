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

type stubWMSEnterpriseRepo struct{}

func (s *stubWMSEnterpriseRepo) ListLots(_ context.Context, _ domain.WMSListFilter) ([]domain.WMSStockLot, error) {
	return []domain.WMSStockLot{}, nil
}
func (s *stubWMSEnterpriseRepo) UpsertLot(_ context.Context, _ domain.WMSLotUpsertInput, _ string) (*domain.WMSStockLot, error) {
	return nil, domain.ErrNotFound
}
func (s *stubWMSEnterpriseRepo) UpdateLotQC(_ context.Context, _ int64, _, _, _ string) (*domain.WMSStockLot, error) {
	return nil, domain.ErrNotFound
}
func (s *stubWMSEnterpriseRepo) ListATPSummary(_ context.Context, _ *int64, _ string) ([]domain.WMSATPSummary, error) {
	return []domain.WMSATPSummary{}, nil
}
func (s *stubWMSEnterpriseRepo) ListReservations(_ context.Context, _ domain.WMSListFilter) ([]domain.WMSStockReservation, error) {
	return []domain.WMSStockReservation{}, nil
}
func (s *stubWMSEnterpriseRepo) CreateReservation(_ context.Context, _ domain.WMSReservationCreateInput, _ string) (*domain.WMSStockReservation, error) {
	return nil, domain.ErrNotFound
}
func (s *stubWMSEnterpriseRepo) ReleaseReservation(_ context.Context, _ int64, _, _ string) (*domain.WMSStockReservation, error) {
	return nil, domain.ErrNotFound
}
func (s *stubWMSEnterpriseRepo) ListPutawayTasks(_ context.Context, _ domain.WMSListFilter) ([]domain.WMSPutawayTask, error) {
	return []domain.WMSPutawayTask{}, nil
}
func (s *stubWMSEnterpriseRepo) CreatePutawayTask(_ context.Context, _ domain.WMSPutawayCreateInput, _ string) (*domain.WMSPutawayTask, error) {
	return nil, domain.ErrNotFound
}
func (s *stubWMSEnterpriseRepo) CompletePutawayTask(_ context.Context, _ int64, _ domain.WMSPutawayCompleteInput, _ string) (*domain.WMSPutawayTask, error) {
	return nil, domain.ErrNotFound
}
func (s *stubWMSEnterpriseRepo) ListBinMoves(_ context.Context, _ domain.WMSListFilter) ([]domain.WMSBinMove, error) {
	return []domain.WMSBinMove{}, nil
}
func (s *stubWMSEnterpriseRepo) CreateBinMove(_ context.Context, _ domain.WMSBinMoveCreateInput, _ string) (*domain.WMSBinMove, error) {
	return nil, domain.ErrNotFound
}
func (s *stubWMSEnterpriseRepo) ListPickWaves(_ context.Context, _ domain.WMSListFilter) ([]domain.WMSPickWave, error) {
	return []domain.WMSPickWave{}, nil
}
func (s *stubWMSEnterpriseRepo) GetPickWave(_ context.Context, _ int64) (*domain.WMSPickWave, error) {
	return nil, domain.ErrNotFound
}
func (s *stubWMSEnterpriseRepo) CreatePickWave(_ context.Context, _ domain.WMSPickWaveCreateInput, _ string) (*domain.WMSPickWave, error) {
	return nil, domain.ErrNotFound
}
func (s *stubWMSEnterpriseRepo) ConfirmPickWave(_ context.Context, _ int64, _ domain.WMSPickConfirmInput, _ string) (*domain.WMSPickWave, error) {
	return nil, domain.ErrNotFound
}
func (s *stubWMSEnterpriseRepo) ListReplenishmentRules(_ context.Context, _ *int64, _ string) ([]domain.WMSReplenishmentRule, error) {
	return []domain.WMSReplenishmentRule{}, nil
}
func (s *stubWMSEnterpriseRepo) UpsertReplenishmentRule(_ context.Context, _ domain.WMSReplenishmentRuleInput, _ string) (*domain.WMSReplenishmentRule, error) {
	return nil, domain.ErrNotFound
}
func (s *stubWMSEnterpriseRepo) DeleteReplenishmentRule(_ context.Context, _ int64) error {
	return domain.ErrNotFound
}
func (s *stubWMSEnterpriseRepo) ScanReplenishmentSuggestions(_ context.Context, _ *int64) ([]domain.WMSReplenishmentSuggestion, error) {
	return []domain.WMSReplenishmentSuggestion{}, nil
}
func (s *stubWMSEnterpriseRepo) GeneratePRFromReplenishment(_ context.Context, _ domain.WMSReplenishPRInput, _ string) (*domain.WMSReplenishPRResult, error) {
	return nil, domain.ErrNotFound
}

func TestRouter_WMSEnterpriseRBACAndValidation(t *testing.T) {
	gin.SetMode(gin.TestMode)
	jwtMgr := service.NewJWTManager("unit-test-secret-32-chars-minimum", time.Hour)
	svc := service.NewWMSEnterpriseService(&stubWMSEnterpriseRepo{})

	router := NewRouter(RouterDeps{
		AppEnv:               "test",
		CORSAllowedOrigins:   []string{"*"},
		JWTManager:           jwtMgr,
		HealthHandler:        NewHealthHandler(&stubHealthChecker{}),
		AuthHandler:          NewAuthHandler(service.NewAuthService(nil, nil, nil, jwtMgr, nil)),
		WMSEnterpriseHandler: NewWMSEnterpriseHandler(svc),
	})

	cashierRole := domain.RoleIDCashier
	adminRole := domain.RoleIDAdmin
	cashierToken, _, _ := jwtMgr.Generate(domain.AuthClaims{UserID: 2, UserName: "kasir", RoleID: &cashierRole})
	adminToken, _, _ := jwtMgr.Generate(domain.AuthClaims{UserID: 1, UserName: "admin", RoleID: &adminRole})

	for _, path := range []string{
		"/api/v1/erp/wms/lots",
		"/api/v1/erp/wms/atp",
		"/api/v1/erp/wms/reservations",
		"/api/v1/erp/wms/putaway",
		"/api/v1/erp/wms/bin-moves",
		"/api/v1/erp/wms/waves",
		"/api/v1/erp/wms/replenishment/rules",
		"/api/v1/erp/wms/replenishment/suggestions",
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

	bad := httptest.NewRequest(http.MethodPost, "/api/v1/erp/wms/bin-moves", bytes.NewBufferString(`{invalid`))
	bad.Header.Set("Authorization", "Bearer "+adminToken)
	bad.Header.Set("Content-Type", "application/json")
	wb := httptest.NewRecorder()
	router.ServeHTTP(wb, bad)
	if wb.Code != http.StatusBadRequest {
		t.Fatalf("expected 400 for bad JSON, got %d", wb.Code)
	}
}
