package service

import (
	"context"
	"fmt"
	"math"
	"strconv"
	"strings"
	"time"

	"syspro-pos/backend/internal/domain"
)

type ERPCommercialGrowthRepository interface {
	ListProjects(ctx context.Context) ([]domain.PrjProject, error)
	CreateProject(ctx context.Context, in domain.PrjProject, actor string) (*domain.PrjProject, error)
	ListBOQs(ctx context.Context) ([]domain.PrjBOQ, error)
	GetBOQ(ctx context.Context, boqID int64) (*domain.PrjBOQ, error)
	CreateBOQ(ctx context.Context, in domain.PrjBOQ, actor string) (*domain.PrjBOQ, error)
	ApproveBOQ(ctx context.Context, boqID int64, actor string) (*domain.PrjBOQ, error)
	GeneratePRFromBOQ(ctx context.Context, boqID int64, actor string) (*domain.PrjBOQ, error)
	ListMarketingOrders(ctx context.Context) ([]domain.PrjMarketingOrder, error)
	CreateMarketingOrder(ctx context.Context, in domain.PrjMarketingOrder, actor string) (*domain.PrjMarketingOrder, error)

	ListSalesPlans(ctx context.Context) ([]domain.SlsPlan, error)
	GetSalesPlan(ctx context.Context, planID int64) (*domain.SlsPlan, error)
	CreateSalesPlan(ctx context.Context, in domain.SlsPlan, actor string) (*domain.SlsPlan, error)
	ImportSalesPlanTargets(ctx context.Context, planID int64, rows []domain.SlsPlanTargetInput) (*domain.SlsPlan, error)
	ListFunnelLeads(ctx context.Context) ([]domain.SlsFunnelLead, error)
	CreateFunnelLead(ctx context.Context, in domain.SlsFunnelLead, actor string) (*domain.SlsFunnelLead, error)
	UpdateFunnelStage(ctx context.Context, leadID int64, stage string, prob int) (*domain.SlsFunnelLead, error)

	ListRoyaltyRules(ctx context.Context) ([]domain.SlsRoyaltyRule, error)
	UpsertRoyaltyRule(ctx context.Context, in domain.SlsRoyaltyRule) (*domain.SlsRoyaltyRule, error)
	ListRoyaltyRuns(ctx context.Context) ([]domain.SlsRoyaltyRun, error)
	GetRoyaltyRun(ctx context.Context, runID int64) (*domain.SlsRoyaltyRun, error)
	GenerateRoyaltyRun(ctx context.Context, entityID int64, periodYM, actor string) (*domain.SlsRoyaltyRun, error)
	ApproveRoyaltyRun(ctx context.Context, runID int64, actor string) (*domain.SlsRoyaltyRun, error)
	ListIncentiveRules(ctx context.Context) ([]domain.SlsIncentiveRule, error)
	UpsertIncentiveRule(ctx context.Context, in domain.SlsIncentiveRule) (*domain.SlsIncentiveRule, error)
	ListIncentiveRuns(ctx context.Context) ([]domain.SlsIncentiveRun, error)
	GenerateIncentiveRun(ctx context.Context, in domain.SlsIncentiveGenInput, actor string) (*domain.SlsIncentiveRun, error)

	ListSubLocations(ctx context.Context, warehouseID int64) ([]domain.WMSSubLocation, error)
	UpsertSubLocation(ctx context.Context, in domain.WMSSubLocation) (*domain.WMSSubLocation, error)
	ListQRLabels(ctx context.Context, labelType string) ([]domain.WMSQRLabel, error)
	GenerateQRLabelsBatch(ctx context.Context, in domain.WMSQRBatchInput, actor string) ([]domain.WMSQRLabel, error)
	MarkQRLabelsPrinted(ctx context.Context, qrIDs []int64) (int64, error)
	ListScanAuditLogs(ctx context.Context) ([]domain.WMSScanAuditLog, error)
	RecordScanAuditLog(ctx context.Context, in domain.WMSScanAuditLog, actor string) (*domain.WMSScanAuditLog, error)
}

type ERPCommercialGrowthService struct {
	repo ERPCommercialGrowthRepository
}

func NewERPCommercialGrowthService(repo ERPCommercialGrowthRepository) *ERPCommercialGrowthService {
	return &ERPCommercialGrowthService{repo: repo}
}

func round2Cg(v float64) float64 { return math.Round(v*100) / 100 }

// --- Pure Deterministic Engines ---

func ComputeRoyaltyAmount(calcBasis string, rate, qtySold, salesAmt float64) float64 {
	if rate <= 0 {
		return 0
	}
	if strings.EqualFold(strings.TrimSpace(calcBasis), "FIXED_PER_UNIT") {
		return round2Cg(math.Max(0, qtySold) * rate)
	}
	return round2Cg(math.Max(0, salesAmt) * (rate / 100.0))
}

func ComputeTieredIncentive(targetAmt, actualAmt float64, rules []domain.SlsIncentiveRule) (float64, float64) {
	if targetAmt <= 0 || actualAmt <= 0 {
		return 0, 0
	}
	ach := round2Cg((actualAmt / targetAmt) * 100.0)
	var best *domain.SlsIncentiveRule
	for i := range rules {
		r := &rules[i]
		if !r.IsActive {
			continue
		}
		if ach >= r.MinAchievementPct && (r.MaxAchievementPct <= 0 || ach <= r.MaxAchievementPct) {
			if best == nil || r.MinAchievementPct > best.MinAchievementPct {
				best = r
			}
		}
	}
	if best == nil {
		return ach, 0
	}
	return ach, round2Cg(actualAmt*(best.BonusPct/100.0) + best.FlatBonus)
}

func ComputeWeightedFunnelPipeline(leads []domain.SlsFunnelLead) (float64, float64, float64) {
	total := 0.0
	weighted := 0.0
	won, lost := 0, 0
	for _, l := range leads {
		switch l.Stage {
		case "WON":
			won++
		case "LOST":
			lost++
		default:
			total += l.EstValue
			weighted += l.EstValue * (float64(l.ProbabilityPct) / 100.0)
		}
	}
	winRate := 0.0
	if won+lost > 0 {
		winRate = round2Cg((float64(won) / float64(won+lost)) * 100.0)
	}
	return round2Cg(total), round2Cg(weighted), winRate
}

func ParseSalesPlanCSV(raw string) []domain.SlsPlanTargetInput {
	out := make([]domain.SlsPlanTargetInput, 0)
	for _, line := range strings.Split(strings.ReplaceAll(raw, "\r\n", "\n"), "\n") {
		line = strings.TrimSpace(line)
		if line == "" || strings.HasPrefix(strings.ToLower(line), "salesperson") {
			continue
		}
		cols := strings.Split(line, ",")
		if len(cols) < 5 {
			continue
		}
		sp := strings.TrimSpace(cols[0])
		if sp == "" {
			continue
		}
		ch := strings.ToUpper(strings.TrimSpace(cols[1]))
		if ch == "" {
			ch = "B2B"
		}
		qty, _ := strconv.ParseFloat(strings.TrimSpace(cols[3]), 64)
		amt, _ := strconv.ParseFloat(strings.TrimSpace(cols[4]), 64)
		if amt <= 0 && qty <= 0 {
			continue
		}
		out = append(out, domain.SlsPlanTargetInput{
			SalespersonName: sp,
			Channel:         ch,
			KodeProduk:      strings.ToUpper(strings.TrimSpace(cols[2])),
			TargetQty:       qty,
			TargetAmount:    amt,
		})
	}
	return out
}

// --- Service Methods ---

func (s *ERPCommercialGrowthService) ListProjects(ctx context.Context) ([]domain.PrjProject, error) { return s.repo.ListProjects(ctx) }
func (s *ERPCommercialGrowthService) CreateProject(ctx context.Context, in domain.PrjProject, actor string) (*domain.PrjProject, error) {
	if strings.TrimSpace(in.ProjectName) == "" { return nil, fmt.Errorf("%w: nama proyek wajib diisi", domain.ErrInvalidInput) }
	return s.repo.CreateProject(ctx, in, actor)
}
func (s *ERPCommercialGrowthService) ListBOQs(ctx context.Context) ([]domain.PrjBOQ, error) { return s.repo.ListBOQs(ctx) }
func (s *ERPCommercialGrowthService) GetBOQ(ctx context.Context, id int64) (*domain.PrjBOQ, error) { return s.repo.GetBOQ(ctx, id) }
func (s *ERPCommercialGrowthService) CreateBOQ(ctx context.Context, in domain.PrjBOQ, actor string) (*domain.PrjBOQ, error) {
	if in.ProjectID <= 0 || len(in.Items) == 0 { return nil, fmt.Errorf("%w: project_id dan minimal 1 item BOQ wajib diisi", domain.ErrInvalidInput) }
	return s.repo.CreateBOQ(ctx, in, actor)
}
func (s *ERPCommercialGrowthService) ApproveBOQ(ctx context.Context, id int64, actor string) (*domain.PrjBOQ, error) { return s.repo.ApproveBOQ(ctx, id, actor) }
func (s *ERPCommercialGrowthService) GeneratePRFromBOQ(ctx context.Context, id int64, actor string) (*domain.PrjBOQ, error) { return s.repo.GeneratePRFromBOQ(ctx, id, actor) }
func (s *ERPCommercialGrowthService) ListMarketingOrders(ctx context.Context) ([]domain.PrjMarketingOrder, error) { return s.repo.ListMarketingOrders(ctx) }
func (s *ERPCommercialGrowthService) CreateMarketingOrder(ctx context.Context, in domain.PrjMarketingOrder, actor string) (*domain.PrjMarketingOrder, error) {
	if strings.TrimSpace(in.CustomerName) == "" || strings.TrimSpace(in.KodeProduk) == "" || in.QtyOrder <= 0 {
		return nil, fmt.Errorf("%w: customer, SKU, dan qty (> 0) wajib diisi", domain.ErrInvalidInput)
	}
	return s.repo.CreateMarketingOrder(ctx, in, actor)
}

func (s *ERPCommercialGrowthService) ListSalesPlans(ctx context.Context) ([]domain.SlsPlan, error) { return s.repo.ListSalesPlans(ctx) }
func (s *ERPCommercialGrowthService) GetSalesPlan(ctx context.Context, id int64) (*domain.SlsPlan, error) { return s.repo.GetSalesPlan(ctx, id) }
func (s *ERPCommercialGrowthService) CreateSalesPlan(ctx context.Context, in domain.SlsPlan, actor string) (*domain.SlsPlan, error) {
	if strings.TrimSpace(in.PlanName) == "" { return nil, fmt.Errorf("%w: nama sales plan wajib diisi", domain.ErrInvalidInput) }
	if in.PlanYear <= 0 { in.PlanYear = time.Now().Year() }
	if in.PlanMonth < 1 || in.PlanMonth > 12 { in.PlanMonth = int(time.Now().Month()) }
	return s.repo.CreateSalesPlan(ctx, in, actor)
}
func (s *ERPCommercialGrowthService) ImportSalesPlanCSV(ctx context.Context, planID int64, raw string) (*domain.SlsPlan, error) {
	rows := ParseSalesPlanCSV(raw)
	if len(rows) == 0 { return nil, fmt.Errorf("%w: tidak ada baris target CSV yang valid (format: salesperson,channel,sku,qty,amount)", domain.ErrInvalidInput) }
	return s.repo.ImportSalesPlanTargets(ctx, planID, rows)
}
func (s *ERPCommercialGrowthService) ListFunnelLeads(ctx context.Context) ([]domain.SlsFunnelLead, error) { return s.repo.ListFunnelLeads(ctx) }
func (s *ERPCommercialGrowthService) CreateFunnelLead(ctx context.Context, in domain.SlsFunnelLead, actor string) (*domain.SlsFunnelLead, error) {
	if strings.TrimSpace(in.LeadTitle) == "" || strings.TrimSpace(in.CustomerName) == "" { return nil, fmt.Errorf("%w: judul lead & customer wajib diisi", domain.ErrInvalidInput) }
	if in.ProbabilityPct <= 0 { in.ProbabilityPct = 25 }
	return s.repo.CreateFunnelLead(ctx, in, actor)
}
func (s *ERPCommercialGrowthService) UpdateFunnelStage(ctx context.Context, leadID int64, stage string, prob int) (*domain.SlsFunnelLead, error) {
	stage = strings.ToUpper(strings.TrimSpace(stage))
	switch stage {
	case "LEAD", "EST_SQ", "SO", "WON", "LOST":
	default:
		return nil, fmt.Errorf("%w: stage funnel tidak valid", domain.ErrInvalidInput)
	}
	if stage == "WON" { prob = 100 }
	if stage == "LOST" { prob = 0 }
	return s.repo.UpdateFunnelStage(ctx, leadID, stage, prob)
}

func (s *ERPCommercialGrowthService) ListRoyaltyRules(ctx context.Context) ([]domain.SlsRoyaltyRule, error) { return s.repo.ListRoyaltyRules(ctx) }
func (s *ERPCommercialGrowthService) UpsertRoyaltyRule(ctx context.Context, in domain.SlsRoyaltyRule) (*domain.SlsRoyaltyRule, error) {
	in.KodeProduk = strings.ToUpper(strings.TrimSpace(in.KodeProduk))
	if strings.TrimSpace(in.AuthorName) == "" || in.KodeProduk == "" || in.RateValue < 0 {
		return nil, fmt.Errorf("%w: penulis, SKU, dan tarif valid wajib diisi", domain.ErrInvalidInput)
	}
	if in.CalcBasis != "FIXED_PER_UNIT" { in.CalcBasis = "PCT_NET_SALES" }
	return s.repo.UpsertRoyaltyRule(ctx, in)
}
func (s *ERPCommercialGrowthService) ListRoyaltyRuns(ctx context.Context) ([]domain.SlsRoyaltyRun, error) { return s.repo.ListRoyaltyRuns(ctx) }
func (s *ERPCommercialGrowthService) GetRoyaltyRun(ctx context.Context, id int64) (*domain.SlsRoyaltyRun, error) { return s.repo.GetRoyaltyRun(ctx, id) }
func (s *ERPCommercialGrowthService) GenerateRoyaltyRun(ctx context.Context, entityID int64, periodYM, actor string) (*domain.SlsRoyaltyRun, error) {
	if strings.TrimSpace(periodYM) == "" { periodYM = time.Now().Format("2006-01") }
	return s.repo.GenerateRoyaltyRun(ctx, entityID, periodYM, actor)
}
func (s *ERPCommercialGrowthService) ApproveRoyaltyRun(ctx context.Context, id int64, actor string) (*domain.SlsRoyaltyRun, error) { return s.repo.ApproveRoyaltyRun(ctx, id, actor) }
func (s *ERPCommercialGrowthService) ListIncentiveRules(ctx context.Context) ([]domain.SlsIncentiveRule, error) { return s.repo.ListIncentiveRules(ctx) }
func (s *ERPCommercialGrowthService) UpsertIncentiveRule(ctx context.Context, in domain.SlsIncentiveRule) (*domain.SlsIncentiveRule, error) {
	if strings.TrimSpace(in.RuleName) == "" { return nil, fmt.Errorf("%w: nama aturan insentif wajib diisi", domain.ErrInvalidInput) }
	return s.repo.UpsertIncentiveRule(ctx, in)
}
func (s *ERPCommercialGrowthService) ListIncentiveRuns(ctx context.Context) ([]domain.SlsIncentiveRun, error) { return s.repo.ListIncentiveRuns(ctx) }
func (s *ERPCommercialGrowthService) GenerateIncentiveRun(ctx context.Context, in domain.SlsIncentiveGenInput, actor string) (*domain.SlsIncentiveRun, error) {
	if strings.TrimSpace(in.SalespersonName) == "" || in.TargetAmount <= 0 {
		return nil, fmt.Errorf("%w: nama sales & target (> 0) wajib diisi", domain.ErrInvalidInput)
	}
	if strings.TrimSpace(in.PeriodYM) == "" { in.PeriodYM = time.Now().Format("2006-01") }
	return s.repo.GenerateIncentiveRun(ctx, in, actor)
}

func (s *ERPCommercialGrowthService) ListSubLocations(ctx context.Context, whID int64) ([]domain.WMSSubLocation, error) { return s.repo.ListSubLocations(ctx, whID) }
func (s *ERPCommercialGrowthService) UpsertSubLocation(ctx context.Context, in domain.WMSSubLocation) (*domain.WMSSubLocation, error) {
	in.ZoneCode = strings.ToUpper(strings.TrimSpace(in.ZoneCode))
	in.AisleCode = strings.ToUpper(strings.TrimSpace(in.AisleCode))
	in.RackCode = strings.ToUpper(strings.TrimSpace(in.RackCode))
	in.BinCode = strings.ToUpper(strings.TrimSpace(in.BinCode))
	if in.ZoneCode == "" || in.BinCode == "" { return nil, fmt.Errorf("%w: zone & bin wajib diisi", domain.ErrInvalidInput) }
	if in.AisleCode == "" { in.AisleCode = "A1" }
	if in.RackCode == "" { in.RackCode = "R1" }
	in.FullCode = fmt.Sprintf("%s-%s-%s-%s", in.ZoneCode, in.AisleCode, in.RackCode, in.BinCode)
	return s.repo.UpsertSubLocation(ctx, in)
}
func (s *ERPCommercialGrowthService) ListQRLabels(ctx context.Context, labelType string) ([]domain.WMSQRLabel, error) { return s.repo.ListQRLabels(ctx, labelType) }
func (s *ERPCommercialGrowthService) GenerateQRLabelsBatch(ctx context.Context, in domain.WMSQRBatchInput, actor string) ([]domain.WMSQRLabel, error) {
	if len(in.RefCodes) == 0 { return nil, fmt.Errorf("%w: minimal 1 kode referensi wajib diisi", domain.ErrInvalidInput) }
	return s.repo.GenerateQRLabelsBatch(ctx, in, actor)
}
func (s *ERPCommercialGrowthService) MarkQRLabelsPrinted(ctx context.Context, ids []int64) (int64, error) { return s.repo.MarkQRLabelsPrinted(ctx, ids) }
func (s *ERPCommercialGrowthService) ListScanAuditLogs(ctx context.Context) ([]domain.WMSScanAuditLog, error) { return s.repo.ListScanAuditLogs(ctx) }
func (s *ERPCommercialGrowthService) RecordScanAuditLog(ctx context.Context, in domain.WMSScanAuditLog, actor string) (*domain.WMSScanAuditLog, error) {
	in.QRCode = strings.TrimSpace(in.QRCode)
	if in.QRCode == "" { return nil, fmt.Errorf("%w: qr_code wajib diisi", domain.ErrInvalidInput) }
	if in.ScannedQty <= 0 { in.ScannedQty = 1 }
	if in.ScanMode == "" { in.ScanMode = "QR" }
	return s.repo.RecordScanAuditLog(ctx, in, actor)
}
