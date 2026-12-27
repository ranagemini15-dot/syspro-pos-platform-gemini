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

type stubERPCommercialGrowthRepo struct{}

func (s *stubERPCommercialGrowthRepo) ListProjects(_ context.Context) ([]domain.PrjProject, error) { return []domain.PrjProject{}, nil }
func (s *stubERPCommercialGrowthRepo) CreateProject(_ context.Context, _ domain.PrjProject, _ string) (*domain.PrjProject, error) { return &domain.PrjProject{}, nil }
func (s *stubERPCommercialGrowthRepo) ListBOQs(_ context.Context) ([]domain.PrjBOQ, error) { return []domain.PrjBOQ{}, nil }
func (s *stubERPCommercialGrowthRepo) GetBOQ(_ context.Context, _ int64) (*domain.PrjBOQ, error) { return nil, domain.ErrNotFound }
func (s *stubERPCommercialGrowthRepo) CreateBOQ(_ context.Context, _ domain.PrjBOQ, _ string) (*domain.PrjBOQ, error) { return &domain.PrjBOQ{}, nil }
func (s *stubERPCommercialGrowthRepo) ApproveBOQ(_ context.Context, _ int64, _ string) (*domain.PrjBOQ, error) { return &domain.PrjBOQ{}, nil }
func (s *stubERPCommercialGrowthRepo) GeneratePRFromBOQ(_ context.Context, _ int64, _ string) (*domain.PrjBOQ, error) { return &domain.PrjBOQ{}, nil }
func (s *stubERPCommercialGrowthRepo) ListMarketingOrders(_ context.Context) ([]domain.PrjMarketingOrder, error) { return []domain.PrjMarketingOrder{}, nil }
func (s *stubERPCommercialGrowthRepo) CreateMarketingOrder(_ context.Context, _ domain.PrjMarketingOrder, _ string) (*domain.PrjMarketingOrder, error) { return &domain.PrjMarketingOrder{}, nil }
func (s *stubERPCommercialGrowthRepo) ListSalesPlans(_ context.Context) ([]domain.SlsPlan, error) { return []domain.SlsPlan{}, nil }
func (s *stubERPCommercialGrowthRepo) GetSalesPlan(_ context.Context, _ int64) (*domain.SlsPlan, error) { return nil, domain.ErrNotFound }
func (s *stubERPCommercialGrowthRepo) CreateSalesPlan(_ context.Context, _ domain.SlsPlan, _ string) (*domain.SlsPlan, error) { return &domain.SlsPlan{}, nil }
func (s *stubERPCommercialGrowthRepo) ImportSalesPlanTargets(_ context.Context, _ int64, _ []domain.SlsPlanTargetInput) (*domain.SlsPlan, error) { return &domain.SlsPlan{}, nil }
func (s *stubERPCommercialGrowthRepo) ListFunnelLeads(_ context.Context) ([]domain.SlsFunnelLead, error) { return []domain.SlsFunnelLead{}, nil }
func (s *stubERPCommercialGrowthRepo) CreateFunnelLead(_ context.Context, _ domain.SlsFunnelLead, _ string) (*domain.SlsFunnelLead, error) { return &domain.SlsFunnelLead{}, nil }
func (s *stubERPCommercialGrowthRepo) UpdateFunnelStage(_ context.Context, _ int64, _ string, _ int) (*domain.SlsFunnelLead, error) { return &domain.SlsFunnelLead{}, nil }
func (s *stubERPCommercialGrowthRepo) ListRoyaltyRules(_ context.Context) ([]domain.SlsRoyaltyRule, error) { return []domain.SlsRoyaltyRule{}, nil }
func (s *stubERPCommercialGrowthRepo) UpsertRoyaltyRule(_ context.Context, _ domain.SlsRoyaltyRule) (*domain.SlsRoyaltyRule, error) { return &domain.SlsRoyaltyRule{}, nil }
func (s *stubERPCommercialGrowthRepo) ListRoyaltyRuns(_ context.Context) ([]domain.SlsRoyaltyRun, error) { return []domain.SlsRoyaltyRun{}, nil }
func (s *stubERPCommercialGrowthRepo) GetRoyaltyRun(_ context.Context, _ int64) (*domain.SlsRoyaltyRun, error) { return nil, domain.ErrNotFound }
func (s *stubERPCommercialGrowthRepo) GenerateRoyaltyRun(_ context.Context, _ int64, _, _ string) (*domain.SlsRoyaltyRun, error) { return &domain.SlsRoyaltyRun{}, nil }
func (s *stubERPCommercialGrowthRepo) ApproveRoyaltyRun(_ context.Context, _ int64, _ string) (*domain.SlsRoyaltyRun, error) { return &domain.SlsRoyaltyRun{}, nil }
func (s *stubERPCommercialGrowthRepo) ListIncentiveRules(_ context.Context) ([]domain.SlsIncentiveRule, error) { return []domain.SlsIncentiveRule{}, nil }
func (s *stubERPCommercialGrowthRepo) UpsertIncentiveRule(_ context.Context, _ domain.SlsIncentiveRule) (*domain.SlsIncentiveRule, error) { return &domain.SlsIncentiveRule{}, nil }
func (s *stubERPCommercialGrowthRepo) ListIncentiveRuns(_ context.Context) ([]domain.SlsIncentiveRun, error) { return []domain.SlsIncentiveRun{}, nil }
func (s *stubERPCommercialGrowthRepo) GenerateIncentiveRun(_ context.Context, _ domain.SlsIncentiveGenInput, _ string) (*domain.SlsIncentiveRun, error) { return &domain.SlsIncentiveRun{}, nil }
func (s *stubERPCommercialGrowthRepo) ListSubLocations(_ context.Context, _ int64) ([]domain.WMSSubLocation, error) { return []domain.WMSSubLocation{}, nil }
func (s *stubERPCommercialGrowthRepo) UpsertSubLocation(_ context.Context, _ domain.WMSSubLocation) (*domain.WMSSubLocation, error) { return &domain.WMSSubLocation{}, nil }
func (s *stubERPCommercialGrowthRepo) ListQRLabels(_ context.Context, _ string) ([]domain.WMSQRLabel, error) { return []domain.WMSQRLabel{}, nil }
func (s *stubERPCommercialGrowthRepo) GenerateQRLabelsBatch(_ context.Context, _ domain.WMSQRBatchInput, _ string) ([]domain.WMSQRLabel, error) { return []domain.WMSQRLabel{}, nil }
func (s *stubERPCommercialGrowthRepo) MarkQRLabelsPrinted(_ context.Context, _ []int64) (int64, error) { return 0, nil }
func (s *stubERPCommercialGrowthRepo) ListScanAuditLogs(_ context.Context) ([]domain.WMSScanAuditLog, error) { return []domain.WMSScanAuditLog{}, nil }
func (s *stubERPCommercialGrowthRepo) RecordScanAuditLog(_ context.Context, _ domain.WMSScanAuditLog, _ string) (*domain.WMSScanAuditLog, error) { return &domain.WMSScanAuditLog{}, nil }

func TestRouter_ERPCommercialGrowthRBAC(t *testing.T) {
	gin.SetMode(gin.TestMode)
	jwtMgr := service.NewJWTManager("unit-test-secret-32-chars-minimum", time.Hour)
	svc := service.NewERPCommercialGrowthService(&stubERPCommercialGrowthRepo{})
	router := NewRouter(RouterDeps{
		AppEnv:                     "test",
		CORSAllowedOrigins:         []string{"*"},
		JWTManager:                 jwtMgr,
		HealthHandler:              NewHealthHandler(&stubHealthChecker{}),
		AuthHandler:                NewAuthHandler(service.NewAuthService(nil, nil, nil, jwtMgr, nil)),
		ERPCommercialGrowthHandler: NewERPCommercialGrowthHandler(svc),
	})

	cashierRole := domain.RoleIDCashier
	adminRole := domain.RoleIDAdmin
	cashierToken, _, _ := jwtMgr.Generate(domain.AuthClaims{UserID: 2, UserName: "kasir", RoleID: &cashierRole})
	adminToken, _, _ := jwtMgr.Generate(domain.AuthClaims{UserID: 1, UserName: "admin", RoleID: &adminRole})

	for _, path := range []string{
		"/api/v1/erp/commercial-growth/projects",
		"/api/v1/erp/commercial-growth/boqs",
		"/api/v1/erp/commercial-growth/funnel-leads",
		"/api/v1/erp/commercial-growth/royalty-rules",
		"/api/v1/erp/commercial-growth/sub-locations",
		"/api/v1/erp/commercial-growth/qr-labels/batch",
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
