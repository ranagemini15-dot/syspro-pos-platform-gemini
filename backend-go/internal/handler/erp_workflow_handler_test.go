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

type stubERPWorkflowRepo struct{}

func (s *stubERPWorkflowRepo) ListApprovalRules(_ context.Context, _ string, _ *int64, _ bool) ([]domain.ERPApprovalRule, error) {
	return []domain.ERPApprovalRule{{RuleID: 1, DocType: "PO", RuleName: "PO Manager", StepOrder: 1, ApproverRoleID: 1, IsActive: true}}, nil
}
func (s *stubERPWorkflowRepo) UpsertApprovalRule(_ context.Context, _ domain.ERPApprovalRuleUpsertInput, _ string) (*domain.ERPApprovalRule, error) {
	return nil, domain.ErrNotFound
}
func (s *stubERPWorkflowRepo) DeleteApprovalRule(_ context.Context, _ int64) error { return nil }
func (s *stubERPWorkflowRepo) CreateApprovalRequest(_ context.Context, _ domain.ERPApprovalSubmitInput, _ []domain.ERPApprovalRule, _ string, _ *int64) (*domain.ERPApprovalRequest, error) {
	return nil, domain.ErrNotFound
}
func (s *stubERPWorkflowRepo) ListApprovalRequests(_ context.Context, _ domain.ERPApprovalListFilter) ([]domain.ERPApprovalRequest, error) {
	return []domain.ERPApprovalRequest{}, nil
}
func (s *stubERPWorkflowRepo) GetApprovalRequest(_ context.Context, _ int64) (*domain.ERPApprovalRequest, error) {
	return nil, domain.ErrNotFound
}
func (s *stubERPWorkflowRepo) ApplyApprovalAction(_ context.Context, _ int64, _, _ string, _ *int64, _ string, _, _ *int64, _ string, _ int, _ bool) (*domain.ERPApprovalRequest, error) {
	return nil, domain.ErrNotFound
}
func (s *stubERPWorkflowRepo) CreateDocLink(_ context.Context, _ domain.ERPDocLinkCreateInput, _ string) (*domain.ERPDocLink, error) {
	return nil, domain.ErrNotFound
}
func (s *stubERPWorkflowRepo) DeleteDocLink(_ context.Context, _ int64) error { return nil }
func (s *stubERPWorkflowRepo) ListDocLinks(_ context.Context, _, _ string, _ int) ([]domain.ERPDocLink, error) {
	return []domain.ERPDocLink{}, nil
}
func (s *stubERPWorkflowRepo) GetDocFlowGraph(_ context.Context, _, _ string) (*domain.ERPDocFlowGraph, error) {
	return &domain.ERPDocFlowGraph{}, nil
}
func (s *stubERPWorkflowRepo) ListCustomerCreditProfiles(_ context.Context, _, _ string, _ bool, _ int) ([]domain.CustomerCreditProfile, error) {
	return []domain.CustomerCreditProfile{}, nil
}
func (s *stubERPWorkflowRepo) GetCustomerCreditProfileByID(_ context.Context, _ int64) (*domain.CustomerCreditProfile, error) {
	return nil, domain.ErrNotFound
}
func (s *stubERPWorkflowRepo) UpdateCustomerCreditProfile(_ context.Context, _ int64, _ domain.CustomerCreditUpdateInput) (*domain.CustomerCreditProfile, error) {
	return nil, domain.ErrNotFound
}
func (s *stubERPWorkflowRepo) ListSupplierTaxProfiles(_ context.Context, _ string, _ int) ([]domain.SupplierTaxBankProfile, error) {
	return []domain.SupplierTaxBankProfile{}, nil
}
func (s *stubERPWorkflowRepo) UpdateSupplierTaxProfile(_ context.Context, _ string, _ domain.SupplierTaxBankUpdateInput) (*domain.SupplierTaxBankProfile, error) {
	return nil, domain.ErrNotFound
}

func TestRouter_ERPWorkflowRBAC(t *testing.T) {
	gin.SetMode(gin.TestMode)
	jwtMgr := service.NewJWTManager("unit-test-secret-32-chars-minimum", time.Hour)
	svc := service.NewERPWorkflowService(&stubERPWorkflowRepo{})

	router := NewRouter(RouterDeps{
		AppEnv:             "test",
		CORSAllowedOrigins: []string{"*"},
		JWTManager:         jwtMgr,
		HealthHandler:      NewHealthHandler(&stubHealthChecker{}),
		AuthHandler:        NewAuthHandler(service.NewAuthService(nil, nil, nil, jwtMgr, nil)),
		ERPWorkflowHandler: NewERPWorkflowHandler(svc),
	})

	cashierRole := domain.RoleIDCashier
	adminRole := domain.RoleIDAdmin
	cashierToken, _, _ := jwtMgr.Generate(domain.AuthClaims{UserID: 2, UserName: "kasir", RoleID: &cashierRole})
	adminToken, _, _ := jwtMgr.Generate(domain.AuthClaims{UserID: 1, UserName: "admin", RoleID: &adminRole})

	for _, path := range []string{
		"/api/v1/erp/workflow/matrix",
		"/api/v1/erp/workflow/approvals",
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
			t.Fatalf("expected admin 200 on %s, got %d: %s", path, rec.Code, rec.Body.String())
		}
	}
}
