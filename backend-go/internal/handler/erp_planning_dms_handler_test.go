package handler

import (
	"context"
	"net/http"
	"net/http/httptest"
	"testing"
	"time"

	"github.com/gin-gonic/gin"

	"syspro-pos/backend/internal/domain"
	"syspro-pos/backend/internal/service"
)

type stubERPPlanningDMSRepo struct{}

func (s *stubERPPlanningDMSRepo) ListMRPPolicies(_ context.Context) ([]domain.MRPItemPolicy, error) { return []domain.MRPItemPolicy{}, nil }
func (s *stubERPPlanningDMSRepo) UpsertMRPPolicy(_ context.Context, _ domain.MRPItemPolicyInput, _ string) (*domain.MRPItemPolicy, error) { return &domain.MRPItemPolicy{}, nil }
func (s *stubERPPlanningDMSRepo) ListMRPRuns(_ context.Context) ([]domain.MRPRun, error) { return []domain.MRPRun{}, nil }
func (s *stubERPPlanningDMSRepo) GetMRPRun(_ context.Context, _ int64) (*domain.MRPRun, error) { return nil, domain.ErrNotFound }
func (s *stubERPPlanningDMSRepo) ExecuteMRPRun(_ context.Context, _ int, _, _ string) (*domain.MRPRun, error) { return &domain.MRPRun{}, nil }
func (s *stubERPPlanningDMSRepo) ReleaseMRPPlannedOrder(_ context.Context, _ int64, _ string) (*domain.MRPPlannedOrder, error) { return &domain.MRPPlannedOrder{}, nil }
func (s *stubERPPlanningDMSRepo) GetCRPCapacityHeatmap(_ context.Context, _ int) ([]domain.CRPCapacityRow, error) { return []domain.CRPCapacityRow{}, nil }
func (s *stubERPPlanningDMSRepo) ListCashRequests(_ context.Context, _ string) ([]domain.FinCashRequest, error) { return []domain.FinCashRequest{}, nil }
func (s *stubERPPlanningDMSRepo) CreateCashRequest(_ context.Context, _ domain.FinCashRequestCreateInput, _ string) (*domain.FinCashRequest, error) { return &domain.FinCashRequest{}, nil }
func (s *stubERPPlanningDMSRepo) ApproveCashRequest(_ context.Context, _ int64, _ string) (*domain.FinCashRequest, error) { return &domain.FinCashRequest{}, nil }
func (s *stubERPPlanningDMSRepo) DisburseCashRequest(_ context.Context, _ int64, _ string) (*domain.FinCashRequest, error) { return &domain.FinCashRequest{}, nil }
func (s *stubERPPlanningDMSRepo) RejectCashRequest(_ context.Context, _ int64, _, _ string) (*domain.FinCashRequest, error) { return &domain.FinCashRequest{}, nil }
func (s *stubERPPlanningDMSRepo) ListDMSDocuments(_ context.Context, _ string) ([]domain.DMSDocument, error) { return []domain.DMSDocument{}, nil }
func (s *stubERPPlanningDMSRepo) GetDMSDocument(_ context.Context, _ int64) (*domain.DMSDocument, error) { return nil, domain.ErrNotFound }
func (s *stubERPPlanningDMSRepo) CreateDMSDocument(_ context.Context, _ domain.DMSDocumentCreateInput, _ string) (*domain.DMSDocument, error) { return &domain.DMSDocument{}, nil }
func (s *stubERPPlanningDMSRepo) AddDMSRevision(_ context.Context, _ int64, _ domain.DMSRevisionAddInput, _ string) (*domain.DMSDocument, error) { return &domain.DMSDocument{}, nil }
func (s *stubERPPlanningDMSRepo) ListDocComments(_ context.Context, _, _ string) ([]domain.ERPDocComment, error) { return []domain.ERPDocComment{}, nil }
func (s *stubERPPlanningDMSRepo) AddDocComment(_ context.Context, _ domain.ERPDocCommentInput, _ string) (*domain.ERPDocComment, error) { return &domain.ERPDocComment{}, nil }

func TestRouter_ERPPlanningDMSRBAC(t *testing.T) {
	gin.SetMode(gin.TestMode)
	jwtMgr := service.NewJWTManager("unit-test-secret-32-chars-minimum", time.Hour)
	svc := service.NewERPPlanningDMSService(&stubERPPlanningDMSRepo{})
	router := NewRouter(RouterDeps{
		AppEnv:                "test",
		CORSAllowedOrigins:    []string{"*"},
		JWTManager:            jwtMgr,
		HealthHandler:         NewHealthHandler(&stubHealthChecker{}),
		AuthHandler:           NewAuthHandler(service.NewAuthService(nil, nil, nil, jwtMgr, nil)),
		ERPPlanningDMSHandler: NewERPPlanningDMSHandler(svc),
	})

	cashierRole := domain.RoleIDCashier
	adminRole := domain.RoleIDAdmin
	cashierToken, _, _ := jwtMgr.Generate(domain.AuthClaims{UserID: 2, UserName: "kasir", RoleID: &cashierRole})
	adminToken, _, _ := jwtMgr.Generate(domain.AuthClaims{UserID: 1, UserName: "admin", RoleID: &adminRole})

	for _, path := range []string{
		"/api/v1/erp/planning-dms/mrp/policies",
		"/api/v1/erp/planning-dms/mrp/runs",
		"/api/v1/erp/planning-dms/crp/heatmap",
		"/api/v1/erp/planning-dms/cash-requests",
		"/api/v1/erp/planning-dms/dms/documents",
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
}
