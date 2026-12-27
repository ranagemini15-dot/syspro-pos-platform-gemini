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

type stubFinanceControllingRepo struct{}

func (s *stubFinanceControllingRepo) ListBudgets(_ context.Context, _ *int64, _ int) ([]domain.FinBudget, error) {
	return []domain.FinBudget{}, nil
}
func (s *stubFinanceControllingRepo) GetBudget(_ context.Context, _ int64) (*domain.FinBudget, error) {
	return nil, domain.ErrNotFound
}
func (s *stubFinanceControllingRepo) CreateBudget(_ context.Context, _ domain.FinBudgetCreateInput, _ string) (*domain.FinBudget, error) {
	return nil, domain.ErrNotFound
}
func (s *stubFinanceControllingRepo) UpdateBudgetStatus(_ context.Context, _ int64, _, _ string) (*domain.FinBudget, error) {
	return nil, domain.ErrNotFound
}
func (s *stubFinanceControllingRepo) GetBudgetVarianceReport(_ context.Context, _ int64) (*domain.FinBudgetVarianceReport, error) {
	return nil, domain.ErrNotFound
}
func (s *stubFinanceControllingRepo) ListBankStatements(_ context.Context, _ *int64) ([]domain.FinBankStatement, error) {
	return []domain.FinBankStatement{}, nil
}
func (s *stubFinanceControllingRepo) GetBankStatement(_ context.Context, _ int64) (*domain.FinBankStatement, error) {
	return nil, domain.ErrNotFound
}
func (s *stubFinanceControllingRepo) ImportBankStatement(_ context.Context, _ domain.FinBankStatementImportInput, _ string) (*domain.FinBankStatement, error) {
	return nil, domain.ErrNotFound
}
func (s *stubFinanceControllingRepo) AutoReconcileBankStatement(_ context.Context, _ int64, _ string) (*domain.FinBankReconcileResult, error) {
	return nil, domain.ErrNotFound
}
func (s *stubFinanceControllingRepo) ManualMatchStatementLine(_ context.Context, _ int64, _ domain.FinBankLineMatchInput, _ string) (*domain.FinBankStatementLine, error) {
	return nil, domain.ErrNotFound
}
func (s *stubFinanceControllingRepo) ListInterCompanyTxs(_ context.Context, _ string) ([]domain.InterCompanyTx, error) {
	return []domain.InterCompanyTx{}, nil
}
func (s *stubFinanceControllingRepo) CreateInterCompanyTx(_ context.Context, _ domain.InterCompanyCreateInput, _ string) (*domain.InterCompanyTx, error) {
	return nil, domain.ErrNotFound
}
func (s *stubFinanceControllingRepo) SettleInterCompanyTx(_ context.Context, _ int64, _ float64, _ string) (*domain.InterCompanyTx, error) {
	return nil, domain.ErrNotFound
}
func (s *stubFinanceControllingRepo) GetConsolidationReport(_ context.Context, year, month int) (*domain.ConsolidationReport, error) {
	return &domain.ConsolidationReport{FiscalYear: year, PeriodMonth: month, Entities: []domain.ConsolidationEntitySummary{}}, nil
}
func (s *stubFinanceControllingRepo) GetTaxCenterSummary(_ context.Context, f domain.TaxCenterFilter) (*domain.TaxCenterSummary, error) {
	return &domain.TaxCenterSummary{Year: f.Year, Month: f.Month, Lines: []domain.TaxCenterLine{}}, nil
}

func TestRouter_FinanceControllingRBAC(t *testing.T) {
	gin.SetMode(gin.TestMode)
	jwtMgr := service.NewJWTManager("unit-test-secret-32-chars-minimum", time.Hour)
	svc := service.NewFinanceControllingService(&stubFinanceControllingRepo{})

	router := NewRouter(RouterDeps{
		AppEnv:                    "test",
		CORSAllowedOrigins:        []string{"*"},
		JWTManager:                jwtMgr,
		HealthHandler:             NewHealthHandler(&stubHealthChecker{}),
		AuthHandler:               NewAuthHandler(service.NewAuthService(nil, nil, nil, jwtMgr, nil)),
		FinanceControllingHandler: NewFinanceControllingHandler(svc),
	})

	cashierRole := domain.RoleIDCashier
	adminRole := domain.RoleIDAdmin
	cashierToken, _, _ := jwtMgr.Generate(domain.AuthClaims{UserID: 2, UserName: "kasir", RoleID: &cashierRole})
	adminToken, _, _ := jwtMgr.Generate(domain.AuthClaims{UserID: 1, UserName: "admin", RoleID: &adminRole})

	for _, path := range []string{
		"/api/v1/erp/controlling/budgets",
		"/api/v1/erp/controlling/bank-statements",
		"/api/v1/erp/controlling/intercompany",
		"/api/v1/erp/controlling/consolidation?year=2026",
		"/api/v1/erp/controlling/tax-center?year=2026",
		"/api/v1/erp/controlling/tax-center/export-csv?year=2026&month=12",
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

	bad := httptest.NewRequest(http.MethodPost, "/api/v1/erp/controlling/budgets", bytes.NewBufferString(`{invalid`))
	bad.Header.Set("Authorization", "Bearer "+adminToken)
	bad.Header.Set("Content-Type", "application/json")
	wb := httptest.NewRecorder()
	router.ServeHTTP(wb, bad)
	if wb.Code != http.StatusBadRequest {
		t.Fatalf("expected 400 for bad JSON, got %d", wb.Code)
	}
}
