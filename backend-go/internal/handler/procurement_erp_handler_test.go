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

type stubProcurementERPRepo struct{}

func (s *stubProcurementERPRepo) ListPRs(_ context.Context, _ domain.P2PListFilter) ([]domain.PurchaseRequisition, error) {
	return []domain.PurchaseRequisition{}, nil
}
func (s *stubProcurementERPRepo) GetPR(_ context.Context, _ int64) (*domain.PurchaseRequisition, error) {
	return nil, domain.ErrNotFound
}
func (s *stubProcurementERPRepo) CreatePR(_ context.Context, _ domain.PurchaseRequisitionCreateInput, _ string) (*domain.PurchaseRequisition, error) {
	return nil, domain.ErrNotFound
}
func (s *stubProcurementERPRepo) ApprovePR(_ context.Context, _ int64, _ string) (*domain.PurchaseRequisition, error) {
	return nil, domain.ErrNotFound
}
func (s *stubProcurementERPRepo) CancelPR(_ context.Context, _ int64, _ string) (*domain.PurchaseRequisition, error) {
	return nil, domain.ErrNotFound
}
func (s *stubProcurementERPRepo) ConvertPRToPO(_ context.Context, _ int64, _, _, _ string) (int64, string, error) {
	return 0, "", domain.ErrNotFound
}
func (s *stubProcurementERPRepo) ConvertPRToRFQ(_ context.Context, _ int64, _ string) (*domain.PurchaseRFQ, error) {
	return nil, domain.ErrNotFound
}
func (s *stubProcurementERPRepo) ListRFQs(_ context.Context, _ domain.P2PListFilter) ([]domain.PurchaseRFQ, error) {
	return []domain.PurchaseRFQ{}, nil
}
func (s *stubProcurementERPRepo) GetRFQ(_ context.Context, _ int64) (*domain.PurchaseRFQ, error) {
	return nil, domain.ErrNotFound
}
func (s *stubProcurementERPRepo) CreateRFQ(_ context.Context, _ domain.PurchaseRFQCreateInput, _ string) (*domain.PurchaseRFQ, error) {
	return nil, domain.ErrNotFound
}
func (s *stubProcurementERPRepo) AddRFQQuote(_ context.Context, _ int64, _ domain.PurchaseRFQQuoteInput) (*domain.PurchaseRFQ, error) {
	return nil, domain.ErrNotFound
}
func (s *stubProcurementERPRepo) AwardRFQToPO(_ context.Context, _, _ int64, _ string) (int64, string, error) {
	return 0, "", domain.ErrNotFound
}
func (s *stubProcurementERPRepo) ListPurchaseReturnDNs(_ context.Context, _ domain.P2PListFilter) ([]domain.PurchaseReturnDN, error) {
	return []domain.PurchaseReturnDN{}, nil
}
func (s *stubProcurementERPRepo) GetPurchaseReturnDN(_ context.Context, _ int64) (*domain.PurchaseReturnDN, error) {
	return nil, domain.ErrNotFound
}
func (s *stubProcurementERPRepo) CreatePurchaseReturnDN(_ context.Context, _ domain.PurchaseReturnDNCreateInput, _ string) (*domain.PurchaseReturnDN, error) {
	return nil, domain.ErrNotFound
}
func (s *stubProcurementERPRepo) PostPurchaseReturnDN(_ context.Context, _ int64, _ string) (*domain.PurchaseReturnDN, error) {
	return nil, domain.ErrNotFound
}
func (s *stubProcurementERPRepo) ListLandedCosts(_ context.Context, _ domain.P2PListFilter) ([]domain.LandedCostVoucher, error) {
	return []domain.LandedCostVoucher{}, nil
}
func (s *stubProcurementERPRepo) GetLandedCost(_ context.Context, _ int64) (*domain.LandedCostVoucher, error) {
	return nil, domain.ErrNotFound
}
func (s *stubProcurementERPRepo) CreateLandedCost(_ context.Context, _ domain.LandedCostCreateInput, _ string) (*domain.LandedCostVoucher, error) {
	return nil, domain.ErrNotFound
}
func (s *stubProcurementERPRepo) PostLandedCost(_ context.Context, _ int64, _ string) (*domain.LandedCostVoucher, error) {
	return nil, domain.ErrNotFound
}

func TestRouter_ProcurementP2PRBAC(t *testing.T) {
	gin.SetMode(gin.TestMode)
	jwtMgr := service.NewJWTManager("unit-test-secret-32-chars-minimum", time.Hour)
	svc := service.NewProcurementERPService(&stubProcurementERPRepo{})

	router := NewRouter(RouterDeps{
		AppEnv:                "test",
		CORSAllowedOrigins:    []string{"*"},
		JWTManager:            jwtMgr,
		HealthHandler:         NewHealthHandler(&stubHealthChecker{}),
		AuthHandler:           NewAuthHandler(service.NewAuthService(nil, nil, nil, jwtMgr, nil)),
		ProcurementERPHandler: NewProcurementERPHandler(svc),
	})

	cashierRole := domain.RoleIDCashier
	adminRole := domain.RoleIDAdmin
	cashierToken, _, _ := jwtMgr.Generate(domain.AuthClaims{UserID: 2, UserName: "kasir", RoleID: &cashierRole})
	adminToken, _, _ := jwtMgr.Generate(domain.AuthClaims{UserID: 1, UserName: "admin", RoleID: &adminRole})

	for _, path := range []string{
		"/api/v1/erp/p2p/prs",
		"/api/v1/erp/p2p/rfqs",
		"/api/v1/erp/p2p/returns",
		"/api/v1/erp/p2p/landed-costs",
	} {
		rec := httptest.NewRecorder()
		req := httptest.NewRequest(http.MethodGet, path, nil)
		req.Header.Set("Authorization", "Bearer "+cashierToken)
		router.ServeHTTP(rec, req)
		if rec.Code != http.StatusForbidden {
			t.Fatalf("expected cashier 403 on %s, got %d", path, rec.Code)
		}

		rec = httptest.NewRecorder()
		req = httptest.NewRequest(http.MethodGet, path, nil)
		req.Header.Set("Authorization", "Bearer "+adminToken)
		router.ServeHTTP(rec, req)
		if rec.Code != http.StatusOK {
			t.Fatalf("expected admin 200 on %s, got %d", path, rec.Code)
		}
	}
}
