package service

import (
	"context"
	"fmt"
	"math"
	"strings"

	"syspro-pos/backend/internal/domain"
)

type ERPManufacturingRepository interface {
	ListBOMs(ctx context.Context) ([]domain.MfgBOM, error)
	GetBOM(ctx context.Context, bomID int64) (*domain.MfgBOM, error)
	CreateBOM(ctx context.Context, in domain.MfgBOMCreateInput, actor string) (*domain.MfgBOM, error)

	ListWorkCenters(ctx context.Context) ([]domain.MfgWorkCenter, error)
	UpsertWorkCenter(ctx context.Context, in domain.MfgWorkCenterUpsertInput, actor string) (*domain.MfgWorkCenter, error)

	ListRoutings(ctx context.Context) ([]domain.MfgRouting, error)
	CreateRouting(ctx context.Context, in domain.MfgRoutingCreateInput, actor string) (*domain.MfgRouting, error)

	ListWorkOrders(ctx context.Context, status string) ([]domain.MfgWorkOrder, error)
	GetWorkOrder(ctx context.Context, woID int64) (*domain.MfgWorkOrder, error)
	CreateWorkOrder(ctx context.Context, in domain.MfgWOCreateInput, actor string) (*domain.MfgWorkOrder, error)
	ReleaseWorkOrder(ctx context.Context, woID int64, actor string) (*domain.MfgWorkOrder, error)
	IssueWOMaterials(ctx context.Context, woID int64, actor string) (*domain.MfgWorkOrder, error)
	ReceiveWOOutput(ctx context.Context, woID int64, in domain.MfgWOReceiveInput, actor string) (*domain.MfgWorkOrder, error)

	ListShopFloorLogs(ctx context.Context, woID *int64) ([]domain.MfgShopFloorLog, error)
	RecordShopFloorLog(ctx context.Context, in domain.MfgShopFloorLogInput, actor string) (*domain.MfgShopFloorLog, error)

	ListMachines(ctx context.Context) ([]domain.CMMSMachine, error)
	UpsertMachine(ctx context.Context, in domain.CMMSMachineUpsertInput, actor string) (*domain.CMMSMachine, error)
	ListPMSchedules(ctx context.Context) ([]domain.CMMSPMSchedule, error)
	CreatePMSchedule(ctx context.Context, in domain.CMMSPMScheduleInput, actor string) (*domain.CMMSPMSchedule, error)
	ListMaintWOs(ctx context.Context, status string) ([]domain.CMMSMaintWO, error)
	CreateMaintWO(ctx context.Context, in domain.CMMSMaintWOCreateInput, actor string) (*domain.CMMSMaintWO, error)
	CompleteMaintWO(ctx context.Context, mwoID int64, in domain.CMMSMaintWOCompleteInput, actor string) (*domain.CMMSMaintWO, error)
}

type ERPManufacturingService struct {
	repo ERPManufacturingRepository
}

func NewERPManufacturingService(repo ERPManufacturingRepository) *ERPManufacturingService {
	return &ERPManufacturingService{repo: repo}
}

func round2Mfg(v float64) float64 { return math.Round(v*100) / 100 }
func round3Mfg(v float64) float64 { return math.Round(v*1000) / 1000 }
func clamp100(v float64) float64 {
	if v < 0 {
		return 0
	}
	if v > 100 {
		return 100
	}
	return round2Mfg(v)
}

// ComputeOEE calculates Availability, Performance, Quality, and Overall OEE percentages.
func ComputeOEE(plannedMin, runMin, downtimeMin, qtyGood, qtyDefect, idealRatePerHour float64) domain.OEEMetrics {
	if plannedMin <= 0 {
		return domain.OEEMetrics{}
	}
	opMin := runMin
	if opMin <= 0 {
		opMin = plannedMin - downtimeMin
	}
	if opMin < 0 {
		opMin = 0
	}
	if opMin > plannedMin {
		opMin = plannedMin
	}
	avail := clamp100((opMin / plannedMin) * 100)
	totalOut := qtyGood + qtyDefect
	perf := 0.0
	if opMin > 0 && idealRatePerHour > 0 {
		idealOut := (opMin / 60.0) * idealRatePerHour
		if idealOut > 0 {
			perf = clamp100((totalOut / idealOut) * 100)
		}
	}
	qual := 0.0
	if totalOut > 0 {
		qual = clamp100((qtyGood / totalOut) * 100)
	}
	oee := round2Mfg((avail / 100.0) * (perf / 100.0) * (qual / 100.0) * 100.0)
	return domain.OEEMetrics{
		AvailabilityPct: avail,
		PerformancePct:  perf,
		QualityPct:      qual,
		OEEPct:          oee,
	}
}

// ComputeBOMMaterialQty computes gross required material quantity factoring yield, insheet%, and scrap%.
func ComputeBOMMaterialQty(qtyPlanned, baseQty, yieldPct, qtyPerBase, insheetPct, scrapPct float64) float64 {
	if baseQty <= 0 {
		baseQty = 1
	}
	if yieldPct <= 0 {
		yieldPct = 100
	}
	factor := (qtyPlanned / baseQty) / (yieldPct / 100.0)
	return round3Mfg(factor * qtyPerBase * (1 + (insheetPct+scrapPct)/100.0))
}

// ComputeOperationCost calculates labor + machine overhead cost for a run duration.
func ComputeOperationCost(runMinutes, laborRatePerHour, bopRatePerHour float64) float64 {
	if runMinutes <= 0 {
		return 0
	}
	return round2Mfg((runMinutes / 60.0) * (laborRatePerHour + bopRatePerHour))
}

// --- Service Methods ---

func (s *ERPManufacturingService) ListBOMs(ctx context.Context) ([]domain.MfgBOM, error) {
	return s.repo.ListBOMs(ctx)
}
func (s *ERPManufacturingService) GetBOM(ctx context.Context, id int64) (*domain.MfgBOM, error) {
	return s.repo.GetBOM(ctx, id)
}
func (s *ERPManufacturingService) CreateBOM(ctx context.Context, in domain.MfgBOMCreateInput, actor string) (*domain.MfgBOM, error) {
	in.ParentKodeProduk = strings.ToUpper(strings.TrimSpace(in.ParentKodeProduk))
	if in.ParentKodeProduk == "" || len(in.Items) == 0 {
		return nil, fmt.Errorf("%w: parent_kode_produk dan minimal 1 komponen wajib diisi", domain.ErrInvalidInput)
	}
	if in.BaseQty <= 0 {
		in.BaseQty = 1
	}
	if in.YieldPct <= 0 {
		in.YieldPct = 100
	}
	return s.repo.CreateBOM(ctx, in, actor)
}

func (s *ERPManufacturingService) ListWorkCenters(ctx context.Context) ([]domain.MfgWorkCenter, error) {
	return s.repo.ListWorkCenters(ctx)
}
func (s *ERPManufacturingService) UpsertWorkCenter(ctx context.Context, in domain.MfgWorkCenterUpsertInput, actor string) (*domain.MfgWorkCenter, error) {
	in.WCCode = strings.ToUpper(strings.TrimSpace(in.WCCode))
	in.WCName = strings.TrimSpace(in.WCName)
	if in.WCCode == "" || in.WCName == "" {
		return nil, fmt.Errorf("%w: wc_code dan wc_name wajib diisi", domain.ErrInvalidInput)
	}
	return s.repo.UpsertWorkCenter(ctx, in, actor)
}
func (s *ERPManufacturingService) ListRoutings(ctx context.Context) ([]domain.MfgRouting, error) {
	return s.repo.ListRoutings(ctx)
}
func (s *ERPManufacturingService) CreateRouting(ctx context.Context, in domain.MfgRoutingCreateInput, actor string) (*domain.MfgRouting, error) {
	in.RoutingCode = strings.ToUpper(strings.TrimSpace(in.RoutingCode))
	in.RoutingName = strings.TrimSpace(in.RoutingName)
	if in.RoutingCode == "" || in.RoutingName == "" || len(in.Ops) == 0 {
		return nil, fmt.Errorf("%w: routing_code, routing_name, dan minimal 1 operasi wajib diisi", domain.ErrInvalidInput)
	}
	return s.repo.CreateRouting(ctx, in, actor)
}

func (s *ERPManufacturingService) ListWorkOrders(ctx context.Context, status string) ([]domain.MfgWorkOrder, error) {
	return s.repo.ListWorkOrders(ctx, status)
}
func (s *ERPManufacturingService) GetWorkOrder(ctx context.Context, id int64) (*domain.MfgWorkOrder, error) {
	return s.repo.GetWorkOrder(ctx, id)
}
func (s *ERPManufacturingService) CreateWorkOrder(ctx context.Context, in domain.MfgWOCreateInput, actor string) (*domain.MfgWorkOrder, error) {
	in.KodeProduk = strings.ToUpper(strings.TrimSpace(in.KodeProduk))
	if in.WarehouseID <= 0 || in.KodeProduk == "" || in.QtyPlanned <= 0 {
		return nil, fmt.Errorf("%w: warehouse_id, kode_produk, dan qty_planned > 0 wajib diisi", domain.ErrInvalidInput)
	}
	return s.repo.CreateWorkOrder(ctx, in, actor)
}
func (s *ERPManufacturingService) ReleaseWorkOrder(ctx context.Context, id int64, actor string) (*domain.MfgWorkOrder, error) {
	return s.repo.ReleaseWorkOrder(ctx, id, actor)
}
func (s *ERPManufacturingService) IssueWOMaterials(ctx context.Context, id int64, actor string) (*domain.MfgWorkOrder, error) {
	return s.repo.IssueWOMaterials(ctx, id, actor)
}
func (s *ERPManufacturingService) ReceiveWOOutput(ctx context.Context, id int64, in domain.MfgWOReceiveInput, actor string) (*domain.MfgWorkOrder, error) {
	if in.QtyGood <= 0 && in.QtyScrapped <= 0 {
		return nil, fmt.Errorf("%w: qty_good atau qty_scrapped harus > 0", domain.ErrInvalidInput)
	}
	return s.repo.ReceiveWOOutput(ctx, id, in, actor)
}

func (s *ERPManufacturingService) ListShopFloorLogs(ctx context.Context, woID *int64) ([]domain.MfgShopFloorLog, error) {
	return s.repo.ListShopFloorLogs(ctx, woID)
}
func (s *ERPManufacturingService) RecordShopFloorLog(ctx context.Context, in domain.MfgShopFloorLogInput, actor string) (*domain.MfgShopFloorLog, error) {
	if in.WOID <= 0 || in.PlannedMinutes <= 0 {
		return nil, fmt.Errorf("%w: wo_id dan planned_minutes > 0 wajib diisi", domain.ErrInvalidInput)
	}
	if in.IdealRatePerHour <= 0 {
		in.IdealRatePerHour = 100
	}
	return s.repo.RecordShopFloorLog(ctx, in, actor)
}

func (s *ERPManufacturingService) ListMachines(ctx context.Context) ([]domain.CMMSMachine, error) {
	return s.repo.ListMachines(ctx)
}
func (s *ERPManufacturingService) UpsertMachine(ctx context.Context, in domain.CMMSMachineUpsertInput, actor string) (*domain.CMMSMachine, error) {
	in.MachineCode = strings.ToUpper(strings.TrimSpace(in.MachineCode))
	in.MachineName = strings.TrimSpace(in.MachineName)
	if in.MachineCode == "" || in.MachineName == "" {
		return nil, fmt.Errorf("%w: machine_code dan machine_name wajib diisi", domain.ErrInvalidInput)
	}
	if in.Status == "" {
		in.Status = "RUNNING"
	}
	return s.repo.UpsertMachine(ctx, in, actor)
}
func (s *ERPManufacturingService) ListPMSchedules(ctx context.Context) ([]domain.CMMSPMSchedule, error) {
	return s.repo.ListPMSchedules(ctx)
}
func (s *ERPManufacturingService) CreatePMSchedule(ctx context.Context, in domain.CMMSPMScheduleInput, actor string) (*domain.CMMSPMSchedule, error) {
	if in.MachineID <= 0 || strings.TrimSpace(in.PMTitle) == "" || in.NextDueDate == "" {
		return nil, fmt.Errorf("%w: machine_id, pm_title, dan next_due_date wajib diisi", domain.ErrInvalidInput)
	}
	if in.IntervalDays <= 0 {
		in.IntervalDays = 30
	}
	return s.repo.CreatePMSchedule(ctx, in, actor)
}
func (s *ERPManufacturingService) ListMaintWOs(ctx context.Context, status string) ([]domain.CMMSMaintWO, error) {
	return s.repo.ListMaintWOs(ctx, status)
}
func (s *ERPManufacturingService) CreateMaintWO(ctx context.Context, in domain.CMMSMaintWOCreateInput, actor string) (*domain.CMMSMaintWO, error) {
	if in.MachineID <= 0 || strings.TrimSpace(in.IssueSummary) == "" {
		return nil, fmt.Errorf("%w: machine_id dan issue_summary wajib diisi", domain.ErrInvalidInput)
	}
	if in.MaintType == "" {
		in.MaintType = "PREVENTIVE"
	}
	if in.Priority == "" {
		in.Priority = "MEDIUM"
	}
	return s.repo.CreateMaintWO(ctx, in, actor)
}
func (s *ERPManufacturingService) CompleteMaintWO(ctx context.Context, mwoID int64, in domain.CMMSMaintWOCompleteInput, actor string) (*domain.CMMSMaintWO, error) {
	return s.repo.CompleteMaintWO(ctx, mwoID, in, actor)
}
