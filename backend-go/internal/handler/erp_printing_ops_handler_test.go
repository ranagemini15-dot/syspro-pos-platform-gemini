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

type stubERPPrintingOpsRepo struct{}

func (s *stubERPPrintingOpsRepo) ListPrintEstimates(_ context.Context, _ string) ([]domain.PrintEstimate, error) {
	return []domain.PrintEstimate{}, nil
}
func (s *stubERPPrintingOpsRepo) GetPrintEstimate(_ context.Context, _ int64) (*domain.PrintEstimate, error) {
	return nil, domain.ErrNotFound
}
func (s *stubERPPrintingOpsRepo) CreatePrintEstimate(_ context.Context, _ domain.PrintEstimateCreateInput, _ domain.PrintEstimatePreviewResult, _ string) (*domain.PrintEstimate, error) {
	return &domain.PrintEstimate{}, nil
}
func (s *stubERPPrintingOpsRepo) ApprovePrintEstimate(_ context.Context, _ int64, _ string) (*domain.PrintEstimate, error) {
	return &domain.PrintEstimate{}, nil
}
func (s *stubERPPrintingOpsRepo) ConvertPrintEstimateToSQ(_ context.Context, _ int64, _ string) (*domain.PrintEstimate, error) {
	return &domain.PrintEstimate{}, nil
}
func (s *stubERPPrintingOpsRepo) ListPBs(_ context.Context, _ string) ([]domain.InternalRequestPB, error) {
	return []domain.InternalRequestPB{}, nil
}
func (s *stubERPPrintingOpsRepo) GetPB(_ context.Context, _ int64) (*domain.InternalRequestPB, error) {
	return nil, domain.ErrNotFound
}
func (s *stubERPPrintingOpsRepo) CreatePB(_ context.Context, _ domain.InternalRequestPBCreateInput, _ string) (*domain.InternalRequestPB, error) {
	return &domain.InternalRequestPB{}, nil
}
func (s *stubERPPrintingOpsRepo) ApprovePB(_ context.Context, _ int64, _ string) (*domain.InternalRequestPB, error) {
	return &domain.InternalRequestPB{}, nil
}
func (s *stubERPPrintingOpsRepo) PackPB(_ context.Context, _ int64, _ domain.PBPackInput, _ string) (*domain.InternalRequestPB, error) {
	return &domain.InternalRequestPB{}, nil
}
func (s *stubERPPrintingOpsRepo) IssuePB(_ context.Context, _ int64, _ string) (*domain.InternalRequestPB, error) {
	return &domain.InternalRequestPB{}, nil
}
func (s *stubERPPrintingOpsRepo) ListRIUs(_ context.Context, _, _ string) ([]domain.UnplannedRIU, error) {
	return []domain.UnplannedRIU{}, nil
}
func (s *stubERPPrintingOpsRepo) GetRIU(_ context.Context, _ int64) (*domain.UnplannedRIU, error) {
	return nil, domain.ErrNotFound
}
func (s *stubERPPrintingOpsRepo) CreateRIU(_ context.Context, _ domain.UnplannedRIUCreateInput, _ string) (*domain.UnplannedRIU, error) {
	return &domain.UnplannedRIU{}, nil
}
func (s *stubERPPrintingOpsRepo) PostRIU(_ context.Context, _ int64, _ string) (*domain.UnplannedRIU, error) {
	return &domain.UnplannedRIU{}, nil
}

func TestRouter_ERPPrintingOpsRBACAndPreview(t *testing.T) {
	gin.SetMode(gin.TestMode)
	jwtMgr := service.NewJWTManager("unit-test-secret-32-chars-minimum", time.Hour)
	svc := service.NewERPPrintingOpsService(&stubERPPrintingOpsRepo{})

	router := NewRouter(RouterDeps{
		AppEnv:                "test",
		CORSAllowedOrigins:    []string{"*"},
		JWTManager:            jwtMgr,
		HealthHandler:         NewHealthHandler(&stubHealthChecker{}),
		AuthHandler:           NewAuthHandler(service.NewAuthService(nil, nil, nil, jwtMgr, nil)),
		ERPPrintingOpsHandler: NewERPPrintingOpsHandler(svc),
	})

	cashierRole := domain.RoleIDCashier
	adminRole := domain.RoleIDAdmin
	cashierToken, _, _ := jwtMgr.Generate(domain.AuthClaims{UserID: 2, UserName: "kasir", RoleID: &cashierRole})
	adminToken, _, _ := jwtMgr.Generate(domain.AuthClaims{UserID: 1, UserName: "admin", RoleID: &adminRole})

	for _, path := range []string{
		"/api/v1/erp/printing-ops/estimates",
		"/api/v1/erp/printing-ops/pb",
		"/api/v1/erp/printing-ops/riu",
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

	body := `{"oplah":500,"margin_pct":20,"components":[{"comp_type":"ISI","comp_name":"Isi","pages":64,"imposition_up":16,"colors_front":1,"colors_back":1,"paper_unit_price":1000,"plate_unit_cost":50000}]}`
	pv := httptest.NewRequest(http.MethodPost, "/api/v1/erp/printing-ops/estimates/preview", bytes.NewBufferString(body))
	pv.Header.Set("Authorization", "Bearer "+adminToken)
	pv.Header.Set("Content-Type", "application/json")
	wp := httptest.NewRecorder()
	router.ServeHTTP(wp, pv)
	if wp.Code != http.StatusOK {
		t.Fatalf("expected 200 on preview, got %d: %s", wp.Code, wp.Body.String())
	}
}
