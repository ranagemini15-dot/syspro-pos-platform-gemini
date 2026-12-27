package service

import (
	"context"
	"fmt"
	"math"
	"sort"
	"strings"

	"syspro-pos/backend/internal/domain"
)

type ERPMfgQualityRepository interface {
	ListPrnPapers(ctx context.Context) ([]domain.PrnRatePaper, error)
	UpsertPrnPaper(ctx context.Context, in domain.PrnRatePaper) (*domain.PrnRatePaper, error)
	ListPrnPlates(ctx context.Context) ([]domain.PrnRatePlate, error)
	UpsertPrnPlate(ctx context.Context, in domain.PrnRatePlate) (*domain.PrnRatePlate, error)
	ListPrnImpositions(ctx context.Context) ([]domain.PrnRateImposition, error)
	UpsertPrnImposition(ctx context.Context, in domain.PrnRateImposition) (*domain.PrnRateImposition, error)
	ListPrnFinishings(ctx context.Context) ([]domain.PrnRateFinishing, error)
	UpsertPrnFinishing(ctx context.Context, in domain.PrnRateFinishing) (*domain.PrnRateFinishing, error)
	ListPrnBOPBTKL(ctx context.Context) ([]domain.PrnRateBOPBTKL, error)
	UpsertPrnBOPBTKL(ctx context.Context, in domain.PrnRateBOPBTKL) (*domain.PrnRateBOPBTKL, error)
	ListPrnMOQTiers(ctx context.Context) ([]domain.PrnMOQTier, error)
	UpsertPrnMOQTier(ctx context.Context, in domain.PrnMOQTier) (*domain.PrnMOQTier, error)

	ListBOMSubstitutes(ctx context.Context, primary string) ([]domain.MfgBOMSubstitute, error)
	UpsertBOMSubstitute(ctx context.Context, in domain.MfgBOMSubstitute, actor string) (*domain.MfgBOMSubstitute, error)
	GetBOMWhereUsed(ctx context.Context, kodeProduk string) ([]domain.BOMWhereUsedRow, error)
	SimulateBOMPickList(ctx context.Context, in domain.BOMSimulatePickInput) ([]domain.BOMSimulatedPickRow, error)
	ListMfgTools(ctx context.Context) ([]domain.MfgTool, error)
	UpsertMfgTool(ctx context.Context, in domain.MfgTool) (*domain.MfgTool, error)
	ListMfgReasonCodes(ctx context.Context, rtype string) ([]domain.MfgReasonCode, error)
	UpsertMfgReasonCode(ctx context.Context, in domain.MfgReasonCode) (*domain.MfgReasonCode, error)
	GetDowntimePareto(ctx context.Context) ([]domain.DowntimeParetoRow, error)

	ListCMMSPMTemplates(ctx context.Context) ([]domain.CMMSPMTemplate, error)
	CreateCMMSPMTemplate(ctx context.Context, in domain.CMMSPMTemplate, actor string) (*domain.CMMSPMTemplate, error)
	ListCMMSMeterLogs(ctx context.Context, machineID int64) ([]domain.CMMSMeterLog, error)
	RecordCMMSMeterLog(ctx context.Context, in domain.CMMSMeterLog, actor string) (*domain.CMMSMeterLog, error)
	CheckCMMSPMTriggers(ctx context.Context) ([]domain.CMMSPMTriggerStatus, error)

	ListQMSInspections(ctx context.Context, inspType string) ([]domain.QMSInspection, error)
	GetQMSInspection(ctx context.Context, inspID int64) (*domain.QMSInspection, error)
	CreateQMSInspection(ctx context.Context, in domain.QMSInspectionCreateInput, result string, actor string) (*domain.QMSInspection, error)
	ListQMSNCRs(ctx context.Context, status string) ([]domain.QMSNCR, error)
	CreateQMSNCR(ctx context.Context, in domain.QMSNCRCreateInput, actor string) (*domain.QMSNCR, error)
	UpdateQMSNCRCAPA(ctx context.Context, ncrID int64, in domain.QMSNCRCAPAInput) (*domain.QMSNCR, error)
	CloseQMSNCR(ctx context.Context, ncrID int64, actor string) (*domain.QMSNCR, error)
}

type ERPMfgQualityService struct {
	repo ERPMfgQualityRepository
}

func NewERPMfgQualityService(repo ERPMfgQualityRepository) *ERPMfgQualityService {
	return &ERPMfgQualityService{repo: repo}
}

func round2Mq(v float64) float64 { return math.Round(v*100) / 100 }

// --- Pure Deterministic Engines ---

func EvaluatePMTrigger(currentMeter, lastMeter, intervalMeter float64, daysSinceLast, intervalDays int) (bool, string) {
	meterDue := intervalMeter > 0 && (currentMeter-lastMeter) >= intervalMeter
	daysDue := intervalDays > 0 && daysSinceLast >= intervalDays
	switch {
	case meterDue && daysDue:
		return true, "BOTH"
	case meterDue:
		return true, "METER"
	case daysDue:
		return true, "DAYS"
	default:
		return false, "OK"
	}
}

func ComputeQMSInspectionResult(items []domain.QMSInspectionItemInput, qtySample, qtyFailed float64) (string, float64) {
	if qtySample <= 0 {
		return "HOLD", 0
	}
	defectRate := round2Mq((qtyFailed / qtySample) * 100)
	if qtyFailed > 0 {
		return "FAIL", defectRate
	}
	for _, it := range items {
		if !it.IsPass {
			return "FAIL", defectRate
		}
	}
	return "PASS", defectRate
}

func BuildDowntimePareto(rows []domain.DowntimeParetoRow) []domain.DowntimeParetoRow {
	out := make([]domain.DowntimeParetoRow, len(rows))
	copy(out, rows)
	sort.Slice(out, func(i, j int) bool {
		if out[i].TotalMinutes != out[j].TotalMinutes {
			return out[i].TotalMinutes > out[j].TotalMinutes
		}
		return out[i].Reason < out[j].Reason
	})
	total := 0.0
	for _, r := range out {
		total += r.TotalMinutes
	}
	cum := 0.0
	for i := range out {
		if total > 0 {
			out[i].SharePct = round2Mq((out[i].TotalMinutes / total) * 100)
			cum += out[i].SharePct
			if cum > 100 || i == len(out)-1 {
				if cum > 100 {
					cum = 100
				}
			}
			out[i].CumulativePct = round2Mq(cum)
		}
	}
	return out
}

// --- Service Methods ---

func (s *ERPMfgQualityService) ListPrnPapers(ctx context.Context) ([]domain.PrnRatePaper, error) { return s.repo.ListPrnPapers(ctx) }
func (s *ERPMfgQualityService) UpsertPrnPaper(ctx context.Context, in domain.PrnRatePaper) (*domain.PrnRatePaper, error) {
	in.PaperCode = strings.ToUpper(strings.TrimSpace(in.PaperCode))
	if in.PaperCode == "" || strings.TrimSpace(in.PaperName) == "" { return nil, fmt.Errorf("%w: kode & nama kertas wajib diisi", domain.ErrInvalidInput) }
	return s.repo.UpsertPrnPaper(ctx, in)
}
func (s *ERPMfgQualityService) ListPrnPlates(ctx context.Context) ([]domain.PrnRatePlate, error) { return s.repo.ListPrnPlates(ctx) }
func (s *ERPMfgQualityService) UpsertPrnPlate(ctx context.Context, in domain.PrnRatePlate) (*domain.PrnRatePlate, error) {
	in.PlateCode = strings.ToUpper(strings.TrimSpace(in.PlateCode))
	if in.PlateCode == "" || strings.TrimSpace(in.PlateName) == "" { return nil, fmt.Errorf("%w: kode & nama plate wajib diisi", domain.ErrInvalidInput) }
	return s.repo.UpsertPrnPlate(ctx, in)
}
func (s *ERPMfgQualityService) ListPrnImpositions(ctx context.Context) ([]domain.PrnRateImposition, error) { return s.repo.ListPrnImpositions(ctx) }
func (s *ERPMfgQualityService) UpsertPrnImposition(ctx context.Context, in domain.PrnRateImposition) (*domain.PrnRateImposition, error) {
	in.ImpCode = strings.ToUpper(strings.TrimSpace(in.ImpCode))
	if in.ImpCode == "" || strings.TrimSpace(in.ImpName) == "" { return nil, fmt.Errorf("%w: kode & nama imposisi wajib diisi", domain.ErrInvalidInput) }
	return s.repo.UpsertPrnImposition(ctx, in)
}
func (s *ERPMfgQualityService) ListPrnFinishings(ctx context.Context) ([]domain.PrnRateFinishing, error) { return s.repo.ListPrnFinishings(ctx) }
func (s *ERPMfgQualityService) UpsertPrnFinishing(ctx context.Context, in domain.PrnRateFinishing) (*domain.PrnRateFinishing, error) {
	in.FinCode = strings.ToUpper(strings.TrimSpace(in.FinCode))
	if in.FinCode == "" || strings.TrimSpace(in.FinName) == "" { return nil, fmt.Errorf("%w: kode & nama finishing wajib diisi", domain.ErrInvalidInput) }
	return s.repo.UpsertPrnFinishing(ctx, in)
}
func (s *ERPMfgQualityService) ListPrnBOPBTKL(ctx context.Context) ([]domain.PrnRateBOPBTKL, error) { return s.repo.ListPrnBOPBTKL(ctx) }
func (s *ERPMfgQualityService) UpsertPrnBOPBTKL(ctx context.Context, in domain.PrnRateBOPBTKL) (*domain.PrnRateBOPBTKL, error) {
	in.RateCode = strings.ToUpper(strings.TrimSpace(in.RateCode))
	if in.RateCode == "" || strings.TrimSpace(in.WorkStage) == "" { return nil, fmt.Errorf("%w: kode & tahap kerja wajib diisi", domain.ErrInvalidInput) }
	return s.repo.UpsertPrnBOPBTKL(ctx, in)
}
func (s *ERPMfgQualityService) ListPrnMOQTiers(ctx context.Context) ([]domain.PrnMOQTier, error) { return s.repo.ListPrnMOQTiers(ctx) }
func (s *ERPMfgQualityService) UpsertPrnMOQTier(ctx context.Context, in domain.PrnMOQTier) (*domain.PrnMOQTier, error) {
	if strings.TrimSpace(in.TierName) == "" || in.MinQty < 0 { return nil, fmt.Errorf("%w: nama tier dan min_qty valid wajib diisi", domain.ErrInvalidInput) }
	return s.repo.UpsertPrnMOQTier(ctx, in)
}

func (s *ERPMfgQualityService) ListBOMSubstitutes(ctx context.Context, primary string) ([]domain.MfgBOMSubstitute, error) { return s.repo.ListBOMSubstitutes(ctx, primary) }
func (s *ERPMfgQualityService) UpsertBOMSubstitute(ctx context.Context, in domain.MfgBOMSubstitute, actor string) (*domain.MfgBOMSubstitute, error) {
	in.PrimaryKodeProduk = strings.ToUpper(strings.TrimSpace(in.PrimaryKodeProduk))
	in.SubstituteKodeProduk = strings.ToUpper(strings.TrimSpace(in.SubstituteKodeProduk))
	if in.PrimaryKodeProduk == "" || in.SubstituteKodeProduk == "" || in.PrimaryKodeProduk == in.SubstituteKodeProduk {
		return nil, fmt.Errorf("%w: SKU utama dan substitusi harus diisi dan berbeda", domain.ErrInvalidInput)
	}
	if in.ConversionRatio <= 0 { in.ConversionRatio = 1 }
	if in.Priority <= 0 { in.Priority = 1 }
	return s.repo.UpsertBOMSubstitute(ctx, in, actor)
}
func (s *ERPMfgQualityService) GetBOMWhereUsed(ctx context.Context, kodeProduk string) ([]domain.BOMWhereUsedRow, error) { return s.repo.GetBOMWhereUsed(ctx, strings.ToUpper(strings.TrimSpace(kodeProduk))) }
func (s *ERPMfgQualityService) SimulateBOMPickList(ctx context.Context, in domain.BOMSimulatePickInput) ([]domain.BOMSimulatedPickRow, error) {
	if in.BOMID <= 0 || in.QtyPlan <= 0 { return nil, fmt.Errorf("%w: bom_id dan qty_plan (> 0) wajib diisi", domain.ErrInvalidInput) }
	return s.repo.SimulateBOMPickList(ctx, in)
}
func (s *ERPMfgQualityService) ListMfgTools(ctx context.Context) ([]domain.MfgTool, error) { return s.repo.ListMfgTools(ctx) }
func (s *ERPMfgQualityService) UpsertMfgTool(ctx context.Context, in domain.MfgTool) (*domain.MfgTool, error) {
	in.ToolCode = strings.ToUpper(strings.TrimSpace(in.ToolCode))
	if in.ToolCode == "" || strings.TrimSpace(in.ToolName) == "" { return nil, fmt.Errorf("%w: kode & nama tool wajib diisi", domain.ErrInvalidInput) }
	if in.Status == "" { in.Status = "READY" }
	return s.repo.UpsertMfgTool(ctx, in)
}
func (s *ERPMfgQualityService) ListMfgReasonCodes(ctx context.Context, rtype string) ([]domain.MfgReasonCode, error) { return s.repo.ListMfgReasonCodes(ctx, rtype) }
func (s *ERPMfgQualityService) UpsertMfgReasonCode(ctx context.Context, in domain.MfgReasonCode) (*domain.MfgReasonCode, error) {
	in.ReasonType = strings.ToUpper(strings.TrimSpace(in.ReasonType))
	if in.ReasonType != "REJECT" { in.ReasonType = "DOWNTIME" }
	in.ReasonCode = strings.ToUpper(strings.TrimSpace(in.ReasonCode))
	if in.ReasonCode == "" || strings.TrimSpace(in.ReasonName) == "" { return nil, fmt.Errorf("%w: kode & nama alasan wajib diisi", domain.ErrInvalidInput) }
	return s.repo.UpsertMfgReasonCode(ctx, in)
}
func (s *ERPMfgQualityService) GetDowntimePareto(ctx context.Context) ([]domain.DowntimeParetoRow, error) { return s.repo.GetDowntimePareto(ctx) }

func (s *ERPMfgQualityService) ListCMMSPMTemplates(ctx context.Context) ([]domain.CMMSPMTemplate, error) { return s.repo.ListCMMSPMTemplates(ctx) }
func (s *ERPMfgQualityService) CreateCMMSPMTemplate(ctx context.Context, in domain.CMMSPMTemplate, actor string) (*domain.CMMSPMTemplate, error) {
	if strings.TrimSpace(in.TmplName) == "" { return nil, fmt.Errorf("%w: nama template PM wajib diisi", domain.ErrInvalidInput) }
	if in.IntervalDays <= 0 && in.IntervalMeterHours <= 0 { in.IntervalDays = 30 }
	return s.repo.CreateCMMSPMTemplate(ctx, in, actor)
}
func (s *ERPMfgQualityService) ListCMMSMeterLogs(ctx context.Context, machineID int64) ([]domain.CMMSMeterLog, error) { return s.repo.ListCMMSMeterLogs(ctx, machineID) }
func (s *ERPMfgQualityService) RecordCMMSMeterLog(ctx context.Context, in domain.CMMSMeterLog, actor string) (*domain.CMMSMeterLog, error) {
	if in.MachineID <= 0 || in.MeterReading < 0 { return nil, fmt.Errorf("%w: mesin dan meter reading valid wajib diisi", domain.ErrInvalidInput) }
	return s.repo.RecordCMMSMeterLog(ctx, in, actor)
}
func (s *ERPMfgQualityService) CheckCMMSPMTriggers(ctx context.Context) ([]domain.CMMSPMTriggerStatus, error) { return s.repo.CheckCMMSPMTriggers(ctx) }

func (s *ERPMfgQualityService) ListQMSInspections(ctx context.Context, inspType string) ([]domain.QMSInspection, error) { return s.repo.ListQMSInspections(ctx, inspType) }
func (s *ERPMfgQualityService) GetQMSInspection(ctx context.Context, id int64) (*domain.QMSInspection, error) { return s.repo.GetQMSInspection(ctx, id) }
func (s *ERPMfgQualityService) CreateQMSInspection(ctx context.Context, in domain.QMSInspectionCreateInput, actor string) (*domain.QMSInspection, error) {
	in.KodeProduk = strings.ToUpper(strings.TrimSpace(in.KodeProduk))
	if in.KodeProduk == "" { return nil, fmt.Errorf("%w: kode_produk wajib diisi", domain.ErrInvalidInput) }
	in.InspType = strings.ToUpper(strings.TrimSpace(in.InspType))
	switch in.InspType {
	case "IQC", "IPQC", "FQC":
	default:
		in.InspType = "IQC"
	}
	res, _ := ComputeQMSInspectionResult(in.Items, in.QtySample, in.QtyFailed)
	return s.repo.CreateQMSInspection(ctx, in, res, actor)
}
func (s *ERPMfgQualityService) ListQMSNCRs(ctx context.Context, status string) ([]domain.QMSNCR, error) { return s.repo.ListQMSNCRs(ctx, status) }
func (s *ERPMfgQualityService) CreateQMSNCR(ctx context.Context, in domain.QMSNCRCreateInput, actor string) (*domain.QMSNCR, error) {
	if strings.TrimSpace(in.IssueDescription) == "" { return nil, fmt.Errorf("%w: deskripsi ketidaksesuaian wajib diisi", domain.ErrInvalidInput) }
	in.Severity = strings.ToUpper(strings.TrimSpace(in.Severity))
	if in.Severity != "MINOR" && in.Severity != "CRITICAL" { in.Severity = "MAJOR" }
	if in.Disposition == "" { in.Disposition = "REWORK" }
	return s.repo.CreateQMSNCR(ctx, in, actor)
}
func (s *ERPMfgQualityService) UpdateQMSNCRCAPA(ctx context.Context, id int64, in domain.QMSNCRCAPAInput) (*domain.QMSNCR, error) { return s.repo.UpdateQMSNCRCAPA(ctx, id, in) }
func (s *ERPMfgQualityService) CloseQMSNCR(ctx context.Context, id int64, actor string) (*domain.QMSNCR, error) { return s.repo.CloseQMSNCR(ctx, id, actor) }
