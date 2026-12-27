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

type stubERPManufacturingRepo struct{}

func (s *stubERPManufacturingRepo) ListBOMs(_ context.Context) ([]domain.MfgBOM, error) { return []domain.MfgBOM{}, nil }
func (s *stubERPManufacturingRepo) GetBOM(_ context.Context, _ int64) (*domain.MfgBOM, error) { return nil, domain.ErrNotFound }
func (s *stubERPManufacturingRepo) CreateBOM(_ context.Context, _ domain.MfgBOMCreateInput, _ string) (*domain.MfgBOM, error) { return &domain.MfgBOM{}, nil }
func (s *stubERPManufacturingRepo) ListWorkCenters(_ context.Context) ([]domain.MfgWorkCenter, error) { return []domain.MfgWorkCenter{}, nil }
func (s *stubERPManufacturingRepo) UpsertWorkCenter(_ context.Context, _ domain.MfgWorkCenterUpsertInput, _ string) (*domain.MfgWorkCenter, error) { return &domain.MfgWorkCenter{}, nil }
func (s *stubERPManufacturingRepo) ListRoutings(_ context.Context) ([]domain.MfgRouting, error) { return []domain.MfgRouting{}, nil }
func (s *stubERPManufacturingRepo) CreateRouting(_ context.Context, _ domain.MfgRoutingCreateInput, _ string) (*domain.MfgRouting, error) { return &domain.MfgRouting{}, nil }
func (s *stubERPManufacturingRepo) ListWorkOrders(_ context.Context, _ string) ([]domain.MfgWorkOrder, error) { return []domain.MfgWorkOrder{}, nil }
func (s *stubERPManufacturingRepo) GetWorkOrder(_ context.Context, _ int64) (*domain.MfgWorkOrder, error) { return nil, domain.ErrNotFound }
func (s *stubERPManufacturingRepo) CreateWorkOrder(_ context.Context, _ domain.MfgWOCreateInput, _ string) (*domain.MfgWorkOrder, error) { return &domain.MfgWorkOrder{}, nil }
func (s *stubERPManufacturingRepo) ReleaseWorkOrder(_ context.Context, _ int64, _ string) (*domain.MfgWorkOrder, error) { return &domain.MfgWorkOrder{}, nil }
func (s *stubERPManufacturingRepo) IssueWOMaterials(_ context.Context, _ int64, _ string) (*domain.MfgWorkOrder, error) { return &domain.MfgWorkOrder{}, nil }
func (s *stubERPManufacturingRepo) ReceiveWOOutput(_ context.Context, _ int64, _ domain.MfgWOReceiveInput, _ string) (*domain.MfgWorkOrder, error) { return &domain.MfgWorkOrder{}, nil }
func (s *stubERPManufacturingRepo) ListShopFloorLogs(_ context.Context, _ *int64) ([]domain.MfgShopFloorLog, error) { return []domain.MfgShopFloorLog{}, nil }
func (s *stubERPManufacturingRepo) RecordShopFloorLog(_ context.Context, _ domain.MfgShopFloorLogInput, _ string) (*domain.MfgShopFloorLog, error) { return &domain.MfgShopFloorLog{}, nil }
func (s *stubERPManufacturingRepo) ListMachines(_ context.Context) ([]domain.CMMSMachine, error) { return []domain.CMMSMachine{}, nil }
func (s *stubERPManufacturingRepo) UpsertMachine(_ context.Context, _ domain.CMMSMachineUpsertInput, _ string) (*domain.CMMSMachine, error) { return &domain.CMMSMachine{}, nil }
func (s *stubERPManufacturingRepo) ListPMSchedules(_ context.Context) ([]domain.CMMSPMSchedule, error) { return []domain.CMMSPMSchedule{}, nil }
func (s *stubERPManufacturingRepo) CreatePMSchedule(_ context.Context, _ domain.CMMSPMScheduleInput, _ string) (*domain.CMMSPMSchedule, error) { return &domain.CMMSPMSchedule{}, nil }
func (s *stubERPManufacturingRepo) ListMaintWOs(_ context.Context, _ string) ([]domain.CMMSMaintWO, error) { return []domain.CMMSMaintWO{}, nil }
func (s *stubERPManufacturingRepo) CreateMaintWO(_ context.Context, _ domain.CMMSMaintWOCreateInput, _ string) (*domain.CMMSMaintWO, error) { return &domain.CMMSMaintWO{}, nil }
func (s *stubERPManufacturingRepo) CompleteMaintWO(_ context.Context, _ int64, _ domain.CMMSMaintWOCompleteInput, _ string) (*domain.CMMSMaintWO, error) { return &domain.CMMSMaintWO{}, nil }

func TestRouter_ERPManufacturingRBAC(t *testing.T) {
	gin.SetMode(gin.TestMode)
	jwtMgr := service.NewJWTManager("unit-test-secret-32-chars-minimum", time.Hour)
	svc := service.NewERPManufacturingService(&stubERPManufacturingRepo{})
	router := NewRouter(RouterDeps{
		AppEnv:                  "test",
		CORSAllowedOrigins:      []string{"*"},
		JWTManager:              jwtMgr,
		HealthHandler:           NewHealthHandler(&stubHealthChecker{}),
		AuthHandler:             NewAuthHandler(service.NewAuthService(nil, nil, nil, jwtMgr, nil)),
		ERPManufacturingHandler: NewERPManufacturingHandler(svc),
	})

	cashierRole := domain.RoleIDCashier
	adminRole := domain.RoleIDAdmin
	cashierToken, _, _ := jwtMgr.Generate(domain.AuthClaims{UserID: 2, UserName: "kasir", RoleID: &cashierRole})
	adminToken, _, _ := jwtMgr.Generate(domain.AuthClaims{UserID: 1, UserName: "admin", RoleID: &adminRole})

	for _, path := range []string{
		"/api/v1/erp/manufacturing/boms",
		"/api/v1/erp/manufacturing/work-centers",
		"/api/v1/erp/manufacturing/routings",
		"/api/v1/erp/manufacturing/work-orders",
		"/api/v1/erp/manufacturing/shopfloor-logs",
		"/api/v1/erp/manufacturing/cmms/machines",
		"/api/v1/erp/manufacturing/cmms/pm-schedules",
		"/api/v1/erp/manufacturing/cmms/maint-wos",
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
