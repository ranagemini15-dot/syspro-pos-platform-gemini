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

type stubSalesO2CRepo struct{}

func (s *stubSalesO2CRepo) ListQuotations(_ context.Context, _ domain.O2CListFilter) ([]domain.SalesQuotation, error) {
	return []domain.SalesQuotation{}, nil
}
func (s *stubSalesO2CRepo) GetQuotation(_ context.Context, _ int64) (*domain.SalesQuotation, error) {
	return nil, domain.ErrNotFound
}
func (s *stubSalesO2CRepo) CreateQuotation(_ context.Context, _ domain.SalesQuotationCreateInput, _ []float64, _, _, _ float64, _ string) (*domain.SalesQuotation, error) {
	return nil, domain.ErrNotFound
}
func (s *stubSalesO2CRepo) UpdateQuotationStatus(_ context.Context, _ int64, _, _ string) (*domain.SalesQuotation, error) {
	return nil, domain.ErrNotFound
}
func (s *stubSalesO2CRepo) ConvertQuotationToSO(_ context.Context, _, _ int64, _ string) (*domain.SalesOrder, error) {
	return nil, domain.ErrNotFound
}
func (s *stubSalesO2CRepo) ListSalesOrders(_ context.Context, _ domain.O2CListFilter) ([]domain.SalesOrder, error) {
	return []domain.SalesOrder{}, nil
}
func (s *stubSalesO2CRepo) GetSalesOrder(_ context.Context, _ int64) (*domain.SalesOrder, error) {
	return nil, domain.ErrNotFound
}
func (s *stubSalesO2CRepo) CreateSalesOrder(_ context.Context, _ domain.SalesOrderCreateInput, _ []float64, _, _, _ float64, _ string) (*domain.SalesOrder, error) {
	return nil, domain.ErrNotFound
}
func (s *stubSalesO2CRepo) ConfirmSalesOrder(_ context.Context, _ int64, _ string) (*domain.SalesOrder, error) {
	return nil, domain.ErrNotFound
}
func (s *stubSalesO2CRepo) CancelSalesOrder(_ context.Context, _ int64, _ string) (*domain.SalesOrder, error) {
	return nil, domain.ErrNotFound
}
func (s *stubSalesO2CRepo) ListDeliveryOrders(_ context.Context, _ domain.O2CListFilter) ([]domain.DeliveryOrder, error) {
	return []domain.DeliveryOrder{}, nil
}
func (s *stubSalesO2CRepo) GetDeliveryOrder(_ context.Context, _ int64) (*domain.DeliveryOrder, error) {
	return nil, domain.ErrNotFound
}
func (s *stubSalesO2CRepo) CreateDeliveryOrder(_ context.Context, _ domain.DeliveryOrderCreateInput, _ string) (*domain.DeliveryOrder, error) {
	return nil, domain.ErrNotFound
}
func (s *stubSalesO2CRepo) ShipDeliveryOrder(_ context.Context, _ int64, _ string) (*domain.DeliveryOrder, error) {
	return nil, domain.ErrNotFound
}
func (s *stubSalesO2CRepo) MarkDeliveryOrderDelivered(_ context.Context, _ int64, _ domain.DeliveryOrderPODInput, _ string) (*domain.DeliveryOrder, error) {
	return nil, domain.ErrNotFound
}
func (s *stubSalesO2CRepo) ConvertDOToARInvoice(_ context.Context, _ int64, _ string) (*domain.FinARInvoice, error) {
	return nil, domain.ErrNotFound
}
func (s *stubSalesO2CRepo) ListSalesReturnCNs(_ context.Context, _ domain.O2CListFilter) ([]domain.SalesReturnCN, error) {
	return []domain.SalesReturnCN{}, nil
}
func (s *stubSalesO2CRepo) GetSalesReturnCN(_ context.Context, _ int64) (*domain.SalesReturnCN, error) {
	return nil, domain.ErrNotFound
}
func (s *stubSalesO2CRepo) CreateSalesReturnCN(_ context.Context, _ domain.SalesReturnCNCreateInput, _ string) (*domain.SalesReturnCN, error) {
	return nil, domain.ErrNotFound
}
func (s *stubSalesO2CRepo) PostSalesReturnCN(_ context.Context, _ int64, _ string) (*domain.SalesReturnCN, error) {
	return nil, domain.ErrNotFound
}

func TestRouter_SalesO2CRBAC(t *testing.T) {
	gin.SetMode(gin.TestMode)
	jwtMgr := service.NewJWTManager("unit-test-secret-32-chars-minimum", time.Hour)
	svc := service.NewSalesO2CService(&stubSalesO2CRepo{})

	router := NewRouter(RouterDeps{
		AppEnv:             "test",
		CORSAllowedOrigins: []string{"*"},
		JWTManager:         jwtMgr,
		HealthHandler:      NewHealthHandler(&stubHealthChecker{}),
		AuthHandler:        NewAuthHandler(service.NewAuthService(nil, nil, nil, jwtMgr, nil)),
		SalesO2CHandler:    NewSalesO2CHandler(svc),
	})

	cashierRole := domain.RoleIDCashier
	adminRole := domain.RoleIDAdmin
	cashierToken, _, _ := jwtMgr.Generate(domain.AuthClaims{UserID: 2, UserName: "kasir", RoleID: &cashierRole})
	adminToken, _, _ := jwtMgr.Generate(domain.AuthClaims{UserID: 1, UserName: "admin", RoleID: &adminRole})

	for _, path := range []string{
		"/api/v1/erp/o2c/quotations",
		"/api/v1/erp/o2c/orders",
		"/api/v1/erp/o2c/delivery-orders",
		"/api/v1/erp/o2c/returns",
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
