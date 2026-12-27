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

type stubERPCommercialRepo struct{}

func (s *stubERPCommercialRepo) ListSOSchedules(_ context.Context, _ *int64) ([]domain.SalesOrderSchedule, error) {
	return []domain.SalesOrderSchedule{}, nil
}
func (s *stubERPCommercialRepo) CreateSOSchedule(_ context.Context, _ domain.SalesOrderScheduleInput, _ string) (*domain.SalesOrderSchedule, error) {
	return &domain.SalesOrderSchedule{}, nil
}
func (s *stubERPCommercialRepo) ListPOSchedules(_ context.Context, _ *int64) ([]domain.PurchaseOrderSchedule, error) {
	return []domain.PurchaseOrderSchedule{}, nil
}
func (s *stubERPCommercialRepo) CreatePOSchedule(_ context.Context, _ domain.PurchaseOrderScheduleInput, _ string) (*domain.PurchaseOrderSchedule, error) {
	return &domain.PurchaseOrderSchedule{}, nil
}
func (s *stubERPCommercialRepo) ListUnbilledDOs(_ context.Context) ([]domain.UnbilledDOCandidate, error) {
	return []domain.UnbilledDOCandidate{}, nil
}
func (s *stubERPCommercialRepo) ConsolidateDOsToARInvoice(_ context.Context, _ domain.ConsolidateDOsToARInput, _ string) (*domain.ConsolidatedARResult, error) {
	return &domain.ConsolidatedARResult{}, nil
}
func (s *stubERPCommercialRepo) ListUnbilledGRNs(_ context.Context) ([]domain.UnbilledGRNCandidate, error) {
	return []domain.UnbilledGRNCandidate{}, nil
}
func (s *stubERPCommercialRepo) ConsolidateGRNsToAPBill(_ context.Context, _ domain.ConsolidateGRNsToAPInput, _ string) (*domain.ConsolidatedAPResult, error) {
	return &domain.ConsolidatedAPResult{}, nil
}
func (s *stubERPCommercialRepo) ListMktBatches(_ context.Context, _ string) ([]domain.MktSettlementBatch, error) {
	return []domain.MktSettlementBatch{}, nil
}
func (s *stubERPCommercialRepo) GetMktBatch(_ context.Context, _ int64) (*domain.MktSettlementBatch, error) {
	return nil, domain.ErrNotFound
}
func (s *stubERPCommercialRepo) CreateMktBatch(_ context.Context, _ domain.MktSettlementCreateInput, _ string) (*domain.MktSettlementBatch, error) {
	return &domain.MktSettlementBatch{}, nil
}
func (s *stubERPCommercialRepo) PostMktBatch(_ context.Context, _ int64, _ string) (*domain.MktSettlementBatch, error) {
	return &domain.MktSettlementBatch{}, nil
}
func (s *stubERPCommercialRepo) ListGiros(_ context.Context, _, _ string) ([]domain.FinGiroCheque, error) {
	return []domain.FinGiroCheque{}, nil
}
func (s *stubERPCommercialRepo) GetGiro(_ context.Context, _ int64) (*domain.FinGiroCheque, error) {
	return nil, domain.ErrNotFound
}
func (s *stubERPCommercialRepo) CreateGiro(_ context.Context, _ domain.FinGiroCreateInput, _ string) (*domain.FinGiroCheque, error) {
	return &domain.FinGiroCheque{}, nil
}
func (s *stubERPCommercialRepo) DepositGiro(_ context.Context, _ int64, _ string) (*domain.FinGiroCheque, error) {
	return &domain.FinGiroCheque{}, nil
}
func (s *stubERPCommercialRepo) ClearGiro(_ context.Context, _ int64, _ domain.FinGiroClearInput, _ string) (*domain.FinGiroCheque, error) {
	return &domain.FinGiroCheque{}, nil
}
func (s *stubERPCommercialRepo) BounceGiro(_ context.Context, _ int64, _, _ string) (*domain.FinGiroCheque, error) {
	return &domain.FinGiroCheque{}, nil
}
func (s *stubERPCommercialRepo) ListTaxSeries(_ context.Context) ([]domain.FinTaxInvoiceSeries, error) {
	return []domain.FinTaxInvoiceSeries{}, nil
}
func (s *stubERPCommercialRepo) CreateTaxSeries(_ context.Context, _ domain.FinTaxSeriesCreateInput, _ string) (*domain.FinTaxInvoiceSeries, error) {
	return &domain.FinTaxInvoiceSeries{}, nil
}
func (s *stubERPCommercialRepo) ListTaxInvoices(_ context.Context, _ string) ([]domain.FinTaxInvoice, error) {
	return []domain.FinTaxInvoice{}, nil
}
func (s *stubERPCommercialRepo) IssueTaxInvoice(_ context.Context, _ domain.FinTaxInvoiceIssueInput, _ string) (*domain.FinTaxInvoice, error) {
	return &domain.FinTaxInvoice{}, nil
}
func (s *stubERPCommercialRepo) ReplaceTaxInvoice(_ context.Context, _ int64, _ domain.FinTaxInvoiceReplaceInput, _ string) (*domain.FinTaxInvoice, error) {
	return &domain.FinTaxInvoice{}, nil
}
func (s *stubERPCommercialRepo) CancelTaxInvoice(_ context.Context, _ int64, _, _ string) (*domain.FinTaxInvoice, error) {
	return &domain.FinTaxInvoice{}, nil
}
func (s *stubERPCommercialRepo) MarkCoreTaxExported(_ context.Context, _ []int64) error {
	return nil
}

func TestRouter_ERPCommercialRBACAndValidation(t *testing.T) {
	gin.SetMode(gin.TestMode)
	jwtMgr := service.NewJWTManager("unit-test-secret-32-chars-minimum", time.Hour)
	svc := service.NewERPCommercialService(&stubERPCommercialRepo{})

	router := NewRouter(RouterDeps{
		AppEnv:               "test",
		CORSAllowedOrigins:   []string{"*"},
		JWTManager:           jwtMgr,
		HealthHandler:        NewHealthHandler(&stubHealthChecker{}),
		AuthHandler:          NewAuthHandler(service.NewAuthService(nil, nil, nil, jwtMgr, nil)),
		ERPCommercialHandler: NewERPCommercialHandler(svc),
	})

	cashierRole := domain.RoleIDCashier
	adminRole := domain.RoleIDAdmin
	cashierToken, _, _ := jwtMgr.Generate(domain.AuthClaims{UserID: 2, UserName: "kasir", RoleID: &cashierRole})
	adminToken, _, _ := jwtMgr.Generate(domain.AuthClaims{UserID: 1, UserName: "admin", RoleID: &adminRole})

	for _, path := range []string{
		"/api/v1/erp/commercial/unbilled-dos",
		"/api/v1/erp/commercial/unbilled-grns",
		"/api/v1/erp/commercial/marketplace/batches",
		"/api/v1/erp/commercial/giros",
		"/api/v1/erp/commercial/tax-series",
		"/api/v1/erp/commercial/tax-invoices",
		"/api/v1/erp/commercial/tax-invoices/export-coretax-xml",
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

	bad := httptest.NewRequest(http.MethodPost, "/api/v1/erp/commercial/consolidate-ar", bytes.NewBufferString(`{}`))
	bad.Header.Set("Authorization", "Bearer "+adminToken)
	bad.Header.Set("Content-Type", "application/json")
	wb := httptest.NewRecorder()
	router.ServeHTTP(wb, bad)
	if wb.Code != http.StatusBadRequest {
		t.Fatalf("expected 400 on empty consolidate-ar payload, got %d", wb.Code)
	}
}
