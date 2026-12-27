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

type stubERPFinanceEnterpriseRepo struct{}

func (s *stubERPFinanceEnterpriseRepo) ListFAAssets(_ context.Context, _ string) ([]domain.FAAsset, error) { return []domain.FAAsset{}, nil }
func (s *stubERPFinanceEnterpriseRepo) GetFAAsset(_ context.Context, _ int64) (*domain.FAAsset, error) { return nil, domain.ErrNotFound }
func (s *stubERPFinanceEnterpriseRepo) CreateFAAsset(_ context.Context, _ domain.FAAssetCreateInput, _ string) (*domain.FAAsset, error) { return &domain.FAAsset{}, nil }
func (s *stubERPFinanceEnterpriseRepo) MoveFAAsset(_ context.Context, _ int64, _ domain.FAMoveInput, _ string) (*domain.FAAsset, error) { return &domain.FAAsset{}, nil }
func (s *stubERPFinanceEnterpriseRepo) DisposeFAAsset(_ context.Context, _ int64, _ domain.FADisposeInput, _ string) (*domain.FAAsset, error) { return &domain.FAAsset{}, nil }
func (s *stubERPFinanceEnterpriseRepo) ListFADepreciationRuns(_ context.Context) ([]domain.FADepreciationRun, error) { return []domain.FADepreciationRun{}, nil }
func (s *stubERPFinanceEnterpriseRepo) RunMonthlyDepreciation(_ context.Context, _ domain.FADeprRunExecuteInput, _ string) (*domain.FADepreciationRun, error) { return &domain.FADepreciationRun{}, nil }
func (s *stubERPFinanceEnterpriseRepo) ListCurrencies(_ context.Context) ([]domain.ERPCurrency, error) { return []domain.ERPCurrency{}, nil }
func (s *stubERPFinanceEnterpriseRepo) UpsertCurrency(_ context.Context, _ domain.ERPCurrencyUpsertInput, _ string) (*domain.ERPCurrency, error) { return &domain.ERPCurrency{}, nil }
func (s *stubERPFinanceEnterpriseRepo) ListExchangeRates(_ context.Context, _ string) ([]domain.ERPExchangeRate, error) { return []domain.ERPExchangeRate{}, nil }
func (s *stubERPFinanceEnterpriseRepo) UpsertExchangeRate(_ context.Context, _ domain.ERPExchangeRateInput, _ string) (*domain.ERPExchangeRate, error) { return &domain.ERPExchangeRate{}, nil }
func (s *stubERPFinanceEnterpriseRepo) ResolveExchangeRate(_ context.Context, _, _ string) (*domain.ERPExchangeRate, error) { return &domain.ERPExchangeRate{}, nil }
func (s *stubERPFinanceEnterpriseRepo) ListForexRevals(_ context.Context) ([]domain.FinForexReval, error) { return []domain.FinForexReval{}, nil }
func (s *stubERPFinanceEnterpriseRepo) RunForexRevaluation(_ context.Context, _ domain.FinForexRevalInput, _ string) (*domain.FinForexReval, error) { return &domain.FinForexReval{}, nil }
func (s *stubERPFinanceEnterpriseRepo) ListCashAdvances(_ context.Context, _ string) ([]domain.FinCashAdvance, error) { return []domain.FinCashAdvance{}, nil }
func (s *stubERPFinanceEnterpriseRepo) CreateCashAdvance(_ context.Context, _ domain.FinCashAdvanceCreateInput, _ string) (*domain.FinCashAdvance, error) { return &domain.FinCashAdvance{}, nil }
func (s *stubERPFinanceEnterpriseRepo) ApproveCashAdvance(_ context.Context, _ int64, _ string) (*domain.FinCashAdvance, error) { return &domain.FinCashAdvance{}, nil }
func (s *stubERPFinanceEnterpriseRepo) DisburseCashAdvance(_ context.Context, _ int64, _ string) (*domain.FinCashAdvance, error) { return &domain.FinCashAdvance{}, nil }
func (s *stubERPFinanceEnterpriseRepo) SettleCashAdvance(_ context.Context, _ int64, _ domain.FinCashAdvanceSettleInput, _ string) (*domain.FinCashAdvance, error) { return &domain.FinCashAdvance{}, nil }
func (s *stubERPFinanceEnterpriseRepo) RejectCashAdvance(_ context.Context, _ int64, _, _ string) (*domain.FinCashAdvance, error) { return &domain.FinCashAdvance{}, nil }
func (s *stubERPFinanceEnterpriseRepo) ListCrossBudgets(_ context.Context, _ string) ([]domain.FinCrossBudget, error) { return []domain.FinCrossBudget{}, nil }
func (s *stubERPFinanceEnterpriseRepo) CreateCrossBudget(_ context.Context, _ domain.FinCrossBudgetCreateInput, _ string) (*domain.FinCrossBudget, error) { return &domain.FinCrossBudget{}, nil }
func (s *stubERPFinanceEnterpriseRepo) ApproveCrossBudget(_ context.Context, _ int64, _ string) (*domain.FinCrossBudget, error) { return &domain.FinCrossBudget{}, nil }
func (s *stubERPFinanceEnterpriseRepo) RejectCrossBudget(_ context.Context, _ int64, _, _ string) (*domain.FinCrossBudget, error) { return &domain.FinCrossBudget{}, nil }
func (s *stubERPFinanceEnterpriseRepo) ListCFRules(_ context.Context, _ string) ([]domain.FinCFRule, error) { return []domain.FinCFRule{}, nil }
func (s *stubERPFinanceEnterpriseRepo) UpsertCFRule(_ context.Context, _ domain.FinCFRuleInput, _ string) (*domain.FinCFRule, error) { return &domain.FinCFRule{}, nil }
func (s *stubERPFinanceEnterpriseRepo) DeleteCFRule(_ context.Context, _ int64) error { return nil }
func (s *stubERPFinanceEnterpriseRepo) GenerateCashFlowReport(_ context.Context, _ int64, _, _ int, _ string) (*domain.FinCashFlowReport, error) { return &domain.FinCashFlowReport{}, nil }
func (s *stubERPFinanceEnterpriseRepo) ListRosettaGroups(_ context.Context) ([]domain.FinRosettaGroup, error) { return []domain.FinRosettaGroup{}, nil }
func (s *stubERPFinanceEnterpriseRepo) UpsertRosettaGroup(_ context.Context, _ domain.FinRosettaGroupInput) (*domain.FinRosettaGroup, error) { return &domain.FinRosettaGroup{}, nil }
func (s *stubERPFinanceEnterpriseRepo) AddRosettaRule(_ context.Context, _ domain.FinRosettaRuleInput) (*domain.FinRosettaRule, error) { return &domain.FinRosettaRule{}, nil }
func (s *stubERPFinanceEnterpriseRepo) GenerateRosettaReport(_ context.Context, _ int64, _, _ int) (*domain.FinRosettaReport, error) { return &domain.FinRosettaReport{}, nil }

func TestRouter_ERPFinanceEnterpriseRBAC(t *testing.T) {
	gin.SetMode(gin.TestMode)
	jwtMgr := service.NewJWTManager("unit-test-secret-32-chars-minimum", time.Hour)
	svc := service.NewERPFinanceEnterpriseService(&stubERPFinanceEnterpriseRepo{})
	router := NewRouter(RouterDeps{
		AppEnv:                      "test",
		CORSAllowedOrigins:          []string{"*"},
		JWTManager:                  jwtMgr,
		HealthHandler:               NewHealthHandler(&stubHealthChecker{}),
		AuthHandler:                 NewAuthHandler(service.NewAuthService(nil, nil, nil, jwtMgr, nil)),
		ERPFinanceEnterpriseHandler: NewERPFinanceEnterpriseHandler(svc),
	})

	cashierRole := domain.RoleIDCashier
	adminRole := domain.RoleIDAdmin
	cashierToken, _, _ := jwtMgr.Generate(domain.AuthClaims{UserID: 2, UserName: "kasir", RoleID: &cashierRole})
	adminToken, _, _ := jwtMgr.Generate(domain.AuthClaims{UserID: 1, UserName: "admin", RoleID: &adminRole})

	for _, path := range []string{
		"/api/v1/erp/finance-enterprise/assets",
		"/api/v1/erp/finance-enterprise/currencies",
		"/api/v1/erp/finance-enterprise/cash-advances",
		"/api/v1/erp/finance-enterprise/cross-budgets",
		"/api/v1/erp/finance-enterprise/cashflow-report",
		"/api/v1/erp/finance-enterprise/rosetta/report",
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
