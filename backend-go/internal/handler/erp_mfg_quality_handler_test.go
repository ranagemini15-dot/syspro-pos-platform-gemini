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

type stubERPMfgQualityRepo struct{}

func (s *stubERPMfgQualityRepo) ListPrnPapers(_ context.Context) ([]domain.PrnRatePaper, error) { return []domain.PrnRatePaper{}, nil }
func (s *stubERPMfgQualityRepo) UpsertPrnPaper(_ context.Context, _ domain.PrnRatePaper) (*domain.PrnRatePaper, error) { return &domain.PrnRatePaper{}, nil }
func (s *stubERPMfgQualityRepo) ListPrnPlates(_ context.Context) ([]domain.PrnRatePlate, error) { return []domain.PrnRatePlate{}, nil }
func (s *stubERPMfgQualityRepo) UpsertPrnPlate(_ context.Context, _ domain.PrnRatePlate) (*domain.PrnRatePlate, error) { return &domain.PrnRatePlate{}, nil }
func (s *stubERPMfgQualityRepo) ListPrnImpositions(_ context.Context) ([]domain.PrnRateImposition, error) { return []domain.PrnRateImposition{}, nil }
func (s *stubERPMfgQualityRepo) UpsertPrnImposition(_ context.Context, _ domain.PrnRateImposition) (*domain.PrnRateImposition, error) { return &domain.PrnRateImposition{}, nil }
func (s *stubERPMfgQualityRepo) ListPrnFinishings(_ context.Context) ([]domain.PrnRateFinishing, error) { return []domain.PrnRateFinishing{}, nil }
func (s *stubERPMfgQualityRepo) UpsertPrnFinishing(_ context.Context, _ domain.PrnRateFinishing) (*domain.PrnRateFinishing, error) { return &domain.PrnRateFinishing{}, nil }
func (s *stubERPMfgQualityRepo) ListPrnBOPBTKL(_ context.Context) ([]domain.PrnRateBOPBTKL, error) { return []domain.PrnRateBOPBTKL{}, nil }
func (s *stubERPMfgQualityRepo) UpsertPrnBOPBTKL(_ context.Context, _ domain.PrnRateBOPBTKL) (*domain.PrnRateBOPBTKL, error) { return &domain.PrnRateBOPBTKL{}, nil }
func (s *stubERPMfgQualityRepo) ListPrnMOQTiers(_ context.Context) ([]domain.PrnMOQTier, error) { return []domain.PrnMOQTier{}, nil }
func (s *stubERPMfgQualityRepo) UpsertPrnMOQTier(_ context.Context, _ domain.PrnMOQTier) (*domain.PrnMOQTier, error) { return &domain.PrnMOQTier{}, nil }
func (s *stubERPMfgQualityRepo) ListBOMSubstitutes(_ context.Context, _ string) ([]domain.MfgBOMSubstitute, error) { return []domain.MfgBOMSubstitute{}, nil }
func (s *stubERPMfgQualityRepo) UpsertBOMSubstitute(_ context.Context, _ domain.MfgBOMSubstitute, _ string) (*domain.MfgBOMSubstitute, error) { return &domain.MfgBOMSubstitute{}, nil }
func (s *stubERPMfgQualityRepo) GetBOMWhereUsed(_ context.Context, _ string) ([]domain.BOMWhereUsedRow, error) { return []domain.BOMWhereUsedRow{}, nil }
func (s *stubERPMfgQualityRepo) SimulateBOMPickList(_ context.Context, _ domain.BOMSimulatePickInput) ([]domain.BOMSimulatedPickRow, error) { return []domain.BOMSimulatedPickRow{}, nil }
func (s *stubERPMfgQualityRepo) ListMfgTools(_ context.Context) ([]domain.MfgTool, error) { return []domain.MfgTool{}, nil }
func (s *stubERPMfgQualityRepo) UpsertMfgTool(_ context.Context, _ domain.MfgTool) (*domain.MfgTool, error) { return &domain.MfgTool{}, nil }
func (s *stubERPMfgQualityRepo) ListMfgReasonCodes(_ context.Context, _ string) ([]domain.MfgReasonCode, error) { return []domain.MfgReasonCode{}, nil }
func (s *stubERPMfgQualityRepo) UpsertMfgReasonCode(_ context.Context, _ domain.MfgReasonCode) (*domain.MfgReasonCode, error) { return &domain.MfgReasonCode{}, nil }
func (s *stubERPMfgQualityRepo) GetDowntimePareto(_ context.Context) ([]domain.DowntimeParetoRow, error) { return []domain.DowntimeParetoRow{}, nil }
func (s *stubERPMfgQualityRepo) ListCMMSPMTemplates(_ context.Context) ([]domain.CMMSPMTemplate, error) { return []domain.CMMSPMTemplate{}, nil }
func (s *stubERPMfgQualityRepo) CreateCMMSPMTemplate(_ context.Context, _ domain.CMMSPMTemplate, _ string) (*domain.CMMSPMTemplate, error) { return &domain.CMMSPMTemplate{}, nil }
func (s *stubERPMfgQualityRepo) ListCMMSMeterLogs(_ context.Context, _ int64) ([]domain.CMMSMeterLog, error) { return []domain.CMMSMeterLog{}, nil }
func (s *stubERPMfgQualityRepo) RecordCMMSMeterLog(_ context.Context, _ domain.CMMSMeterLog, _ string) (*domain.CMMSMeterLog, error) { return &domain.CMMSMeterLog{}, nil }
func (s *stubERPMfgQualityRepo) CheckCMMSPMTriggers(_ context.Context) ([]domain.CMMSPMTriggerStatus, error) { return []domain.CMMSPMTriggerStatus{}, nil }
func (s *stubERPMfgQualityRepo) ListQMSInspections(_ context.Context, _ string) ([]domain.QMSInspection, error) { return []domain.QMSInspection{}, nil }
func (s *stubERPMfgQualityRepo) GetQMSInspection(_ context.Context, _ int64) (*domain.QMSInspection, error) { return nil, domain.ErrNotFound }
func (s *stubERPMfgQualityRepo) CreateQMSInspection(_ context.Context, _ domain.QMSInspectionCreateInput, _, _ string) (*domain.QMSInspection, error) { return &domain.QMSInspection{}, nil }
func (s *stubERPMfgQualityRepo) ListQMSNCRs(_ context.Context, _ string) ([]domain.QMSNCR, error) { return []domain.QMSNCR{}, nil }
func (s *stubERPMfgQualityRepo) CreateQMSNCR(_ context.Context, _ domain.QMSNCRCreateInput, _ string) (*domain.QMSNCR, error) { return &domain.QMSNCR{}, nil }
func (s *stubERPMfgQualityRepo) UpdateQMSNCRCAPA(_ context.Context, _ int64, _ domain.QMSNCRCAPAInput) (*domain.QMSNCR, error) { return &domain.QMSNCR{}, nil }
func (s *stubERPMfgQualityRepo) CloseQMSNCR(_ context.Context, _ int64, _ string) (*domain.QMSNCR, error) { return &domain.QMSNCR{}, nil }

func TestRouter_ERPMfgQualityRBAC(t *testing.T) {
	gin.SetMode(gin.TestMode)
	jwtMgr := service.NewJWTManager("unit-test-secret-32-chars-minimum", time.Hour)
	svc := service.NewERPMfgQualityService(&stubERPMfgQualityRepo{})
	router := NewRouter(RouterDeps{
		AppEnv:               "test",
		CORSAllowedOrigins:   []string{"*"},
		JWTManager:           jwtMgr,
		HealthHandler:        NewHealthHandler(&stubHealthChecker{}),
		AuthHandler:          NewAuthHandler(service.NewAuthService(nil, nil, nil, jwtMgr, nil)),
		ERPMfgQualityHandler: NewERPMfgQualityHandler(svc),
	})

	cashierRole := domain.RoleIDCashier
	adminRole := domain.RoleIDAdmin
	cashierToken, _, _ := jwtMgr.Generate(domain.AuthClaims{UserID: 2, UserName: "kasir", RoleID: &cashierRole})
	adminToken, _, _ := jwtMgr.Generate(domain.AuthClaims{UserID: 1, UserName: "admin", RoleID: &adminRole})

	for _, path := range []string{
		"/api/v1/erp/mfg-quality/prn-rates/papers",
		"/api/v1/erp/mfg-quality/bom-substitutes",
		"/api/v1/erp/mfg-quality/downtime-pareto",
		"/api/v1/erp/mfg-quality/cmms/pm-templates",
		"/api/v1/erp/mfg-quality/qms/inspections",
		"/api/v1/erp/mfg-quality/qms/ncrs",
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
