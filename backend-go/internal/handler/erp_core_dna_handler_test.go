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

type stubERPCoreDNARepo struct{}

func (s *stubERPCoreDNARepo) ListSubAccounts(_ context.Context, _ *int64, _ bool) ([]domain.AccSubAccount, error) {
	return []domain.AccSubAccount{}, nil
}
func (s *stubERPCoreDNARepo) UpsertSubAccount(_ context.Context, _ domain.AccSubAccountUpsertInput, _ string) (*domain.AccSubAccount, error) {
	return &domain.AccSubAccount{}, nil
}
func (s *stubERPCoreDNARepo) ListPostingKeyCatalog(_ context.Context) ([]domain.AccPostingKeyCatalog, error) {
	return []domain.AccPostingKeyCatalog{}, nil
}
func (s *stubERPCoreDNARepo) ListProductLinePostings(_ context.Context, _, _ int64) ([]domain.AccProductLinePosting, error) {
	return []domain.AccProductLinePosting{}, nil
}
func (s *stubERPCoreDNARepo) BatchUpsertProductLinePostings(_ context.Context, _ domain.AccProductLinePostingBatchInput, _ string) ([]domain.AccProductLinePosting, error) {
	return []domain.AccProductLinePosting{}, nil
}
func (s *stubERPCoreDNARepo) ListPriceLists(_ context.Context, _ bool) ([]domain.ERPPriceList, error) {
	return []domain.ERPPriceList{}, nil
}
func (s *stubERPCoreDNARepo) GetPriceList(_ context.Context, _ int64) (*domain.ERPPriceList, error) {
	return nil, domain.ErrNotFound
}
func (s *stubERPCoreDNARepo) UpsertPriceList(_ context.Context, _ domain.ERPPriceListUpsertInput, _ string) (*domain.ERPPriceList, error) {
	return &domain.ERPPriceList{}, nil
}
func (s *stubERPCoreDNARepo) UpsertPriceListItem(_ context.Context, _ int64, _ domain.ERPPriceListItemUpsertInput, _ string) (*domain.ERPPriceListItem, error) {
	return &domain.ERPPriceListItem{}, nil
}
func (s *stubERPCoreDNARepo) DeletePriceListItem(_ context.Context, _, _ int64) error {
	return domain.ErrNotFound
}
func (s *stubERPCoreDNARepo) LoadPricelistEvalData(_ context.Context, _ string) ([]domain.PricelistEvalCandidate, float64, string, error) {
	return []domain.PricelistEvalCandidate{}, 50000, "Buku Test", nil
}
func (s *stubERPCoreDNARepo) ListWarehouseGovernance(_ context.Context) ([]domain.WarehouseGovernanceItem, error) {
	return []domain.WarehouseGovernanceItem{}, nil
}
func (s *stubERPCoreDNARepo) UpdateWarehouseGovernance(_ context.Context, _ int64, _ domain.WarehouseGovernanceUpdateInput, _ string) (*domain.WarehouseGovernanceItem, error) {
	return &domain.WarehouseGovernanceItem{}, nil
}
func (s *stubERPCoreDNARepo) ListWMSAssemblies(_ context.Context, _ *int64) ([]domain.WMSAssembly, error) {
	return []domain.WMSAssembly{}, nil
}
func (s *stubERPCoreDNARepo) GetWMSAssembly(_ context.Context, _ int64) (*domain.WMSAssembly, error) {
	return nil, domain.ErrNotFound
}
func (s *stubERPCoreDNARepo) CreateWMSAssembly(_ context.Context, _ domain.WMSAssemblyCreateInput, _ string) (*domain.WMSAssembly, error) {
	return &domain.WMSAssembly{}, nil
}
func (s *stubERPCoreDNARepo) PostWMSAssembly(_ context.Context, _ int64, _ string) (*domain.WMSAssembly, error) {
	return &domain.WMSAssembly{}, nil
}
func (s *stubERPCoreDNARepo) ListStdCostRuns(_ context.Context, _ *int64) ([]domain.FinStdCostRun, error) {
	return []domain.FinStdCostRun{}, nil
}
func (s *stubERPCoreDNARepo) GetStdCostRun(_ context.Context, _ int64) (*domain.FinStdCostRun, error) {
	return nil, domain.ErrNotFound
}
func (s *stubERPCoreDNARepo) GenerateStdCostRun(_ context.Context, _ domain.FinStdCostRunCreateInput, _ string) (*domain.FinStdCostRun, error) {
	return &domain.FinStdCostRun{}, nil
}
func (s *stubERPCoreDNARepo) UpdateStdCostItemDecision(_ context.Context, _, _ int64, _ domain.FinStdCostItemDecisionInput, _ string) (*domain.FinStdCostItem, error) {
	return &domain.FinStdCostItem{}, nil
}
func (s *stubERPCoreDNARepo) PostStdCostRun(_ context.Context, _ int64, _ string) (*domain.FinStdCostRun, error) {
	return &domain.FinStdCostRun{}, nil
}

func TestRouter_ERPCoreDNARBACAndValidation(t *testing.T) {
	gin.SetMode(gin.TestMode)
	jwtMgr := service.NewJWTManager("unit-test-secret-32-chars-minimum", time.Hour)
	svc := service.NewERPCoreDNAService(&stubERPCoreDNARepo{})

	router := NewRouter(RouterDeps{
		AppEnv:             "test",
		CORSAllowedOrigins: []string{"*"},
		JWTManager:         jwtMgr,
		HealthHandler:      NewHealthHandler(&stubHealthChecker{}),
		AuthHandler:        NewAuthHandler(service.NewAuthService(nil, nil, nil, jwtMgr, nil)),
		ERPCoreDNAHandler:  NewERPCoreDNAHandler(svc),
	})

	cashierRole := domain.RoleIDCashier
	adminRole := domain.RoleIDAdmin
	cashierToken, _, _ := jwtMgr.Generate(domain.AuthClaims{UserID: 2, UserName: "kasir", RoleID: &cashierRole})
	adminToken, _, _ := jwtMgr.Generate(domain.AuthClaims{UserID: 1, UserName: "admin", RoleID: &adminRole})

	for _, path := range []string{
		"/api/v1/erp/core-dna/sub-accounts",
		"/api/v1/erp/core-dna/posting-keys",
		"/api/v1/erp/core-dna/pricelists",
		"/api/v1/erp/core-dna/warehouse-governance",
		"/api/v1/erp/core-dna/assemblies",
		"/api/v1/erp/core-dna/std-cost-runs",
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

	// Pricelist evaluate invalid empty body -> 400
	bad := httptest.NewRequest(http.MethodPost, "/api/v1/erp/core-dna/pricelists/evaluate", bytes.NewBufferString(`{}`))
	bad.Header.Set("Authorization", "Bearer "+adminToken)
	bad.Header.Set("Content-Type", "application/json")
	wb := httptest.NewRecorder()
	router.ServeHTTP(wb, bad)
	if wb.Code != http.StatusBadRequest {
		t.Fatalf("expected 400 on empty evaluate payload, got %d", wb.Code)
	}
}
