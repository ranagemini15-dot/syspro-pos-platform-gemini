package service

import (
	"context"
	"fmt"
	"math"
	"sort"
	"strings"
	"time"

	"syspro-pos/backend/internal/domain"
)

type ERPPlanningDMSRepository interface {
	ListMRPPolicies(ctx context.Context) ([]domain.MRPItemPolicy, error)
	UpsertMRPPolicy(ctx context.Context, in domain.MRPItemPolicyInput, actor string) (*domain.MRPItemPolicy, error)
	ListMRPRuns(ctx context.Context) ([]domain.MRPRun, error)
	GetMRPRun(ctx context.Context, runID int64) (*domain.MRPRun, error)
	ExecuteMRPRun(ctx context.Context, horizonDays int, notes, actor string) (*domain.MRPRun, error)
	ReleaseMRPPlannedOrder(ctx context.Context, plannedID int64, actor string) (*domain.MRPPlannedOrder, error)
	GetCRPCapacityHeatmap(ctx context.Context, horizonDays int) ([]domain.CRPCapacityRow, error)

	ListCashRequests(ctx context.Context, status string) ([]domain.FinCashRequest, error)
	CreateCashRequest(ctx context.Context, in domain.FinCashRequestCreateInput, actor string) (*domain.FinCashRequest, error)
	ApproveCashRequest(ctx context.Context, crqID int64, actor string) (*domain.FinCashRequest, error)
	DisburseCashRequest(ctx context.Context, crqID int64, actor string) (*domain.FinCashRequest, error)
	RejectCashRequest(ctx context.Context, crqID int64, notes, actor string) (*domain.FinCashRequest, error)

	ListDMSDocuments(ctx context.Context, category string) ([]domain.DMSDocument, error)
	GetDMSDocument(ctx context.Context, docID int64) (*domain.DMSDocument, error)
	CreateDMSDocument(ctx context.Context, in domain.DMSDocumentCreateInput, actor string) (*domain.DMSDocument, error)
	AddDMSRevision(ctx context.Context, docID int64, in domain.DMSRevisionAddInput, actor string) (*domain.DMSDocument, error)

	ListDocComments(ctx context.Context, docType, docID string) ([]domain.ERPDocComment, error)
	AddDocComment(ctx context.Context, in domain.ERPDocCommentInput, author string) (*domain.ERPDocComment, error)
}

type ERPPlanningDMSService struct {
	repo ERPPlanningDMSRepository
}

func NewERPPlanningDMSService(repo ERPPlanningDMSRepository) *ERPPlanningDMSService {
	return &ERPPlanningDMSService{repo: repo}
}

func round2Pln(v float64) float64 { return math.Round(v*100) / 100 }
func round3Pln(v float64) float64 { return math.Round(v*1000) / 1000 }

// --- Pure Deterministic Engines ---

func ComputeMRPLotSize(netReq float64, lotRule string, moq, foq float64) float64 {
	if netReq <= 0 {
		return 0
	}
	switch strings.ToUpper(strings.TrimSpace(lotRule)) {
	case "MOQ":
		if moq > netReq {
			return round3Pln(moq)
		}
		return round3Pln(netReq)
	case "FOQ":
		if foq > 0 {
			return round3Pln(math.Ceil(netReq/foq) * foq)
		}
		return round3Pln(netReq)
	default:
		return round3Pln(netReq)
	}
}

type MRPBOMEdge struct {
	ChildSKU           string
	ChildName          string
	QtyPerParent       float64
	ScrapFactor        float64
	LeadTimeOffsetDays int
}

type MRPNettingInput struct {
	SKU            string
	Name           string
	GrossReq       float64
	OnHandNettable float64
	OpenSupply     float64
	SafetyStock    float64
	LeadTimeDays   int
	LotRule        string
	MOQ            float64
	FOQ            float64
	MakeOrBuy      string
	DueDate        time.Time
}

// ExplodeMRPNetting performs multi-level BOM netting with cycle protection & backward lead-time scheduling.
func ExplodeMRPNetting(inputs map[string]MRPNettingInput, boms map[string][]MRPBOMEdge) []domain.MRPPlannedOrder {
	demands := make(map[string]float64)
	levels := make(map[string]int)
	dueDates := make(map[string]time.Time)

	for sku, inp := range inputs {
		if inp.GrossReq > 0 || inp.SafetyStock > 0 {
			demands[sku] = inp.GrossReq
			levels[sku] = 0
			dueDates[sku] = inp.DueDate
		}
	}

	var explode func(sku string, qty float64, parentDue time.Time, level int, path map[string]bool)
	explode = func(sku string, qty float64, parentDue time.Time, level int, path map[string]bool) {
		if qty <= 0 || path[sku] || level > 10 {
			return
		}
		edges := boms[sku]
		if len(edges) == 0 {
			return
		}
		path[sku] = true
		for _, e := range edges {
			if path[e.ChildSKU] {
				continue // cycle guard
			}
			childQty := qty * e.QtyPerParent * (1 + e.ScrapFactor)
			demands[e.ChildSKU] += childQty
			if levels[e.ChildSKU] < level+1 {
				levels[e.ChildSKU] = level + 1
			}
			childDue := parentDue.AddDate(0, 0, -e.LeadTimeOffsetDays)
			if cur, ok := dueDates[e.ChildSKU]; !ok || childDue.Before(cur) {
				dueDates[e.ChildSKU] = childDue
			}
			if _, hasChild := inputs[e.ChildSKU]; !hasChild {
				inputs[e.ChildSKU] = MRPNettingInput{
					SKU: e.ChildSKU, Name: e.ChildName, LeadTimeDays: 7, LotRule: "LFL", MakeOrBuy: "BUY", DueDate: childDue,
				}
			}
			explode(e.ChildSKU, childQty, childDue, level+1, path)
		}
		delete(path, sku)
	}

	// Sort roots deterministically: independent-demand roots (GrossReq > 0) first,
	// so any cyclic back-edge from a dependent component cannot inflate a root's demand.
	roots := make([]string, 0, len(inputs))
	for sku := range inputs {
		roots = append(roots, sku)
	}
	sort.Slice(roots, func(i, j int) bool {
		gi := inputs[roots[i]].GrossReq > 0
		gj := inputs[roots[j]].GrossReq > 0
		if gi != gj {
			return gi
		}
		return roots[i] < roots[j]
	})

	independentRoots := make(map[string]bool)
	for _, sku := range roots {
		inp := inputs[sku]
		netInit := math.Max(0, inp.GrossReq+inp.SafetyStock-inp.OnHandNettable-inp.OpenSupply)
		if netInit > 0 && len(boms[sku]) > 0 {
			plannedInit := ComputeMRPLotSize(netInit, inp.LotRule, inp.MOQ, inp.FOQ)
			relInit := inp.DueDate.AddDate(0, 0, -inp.LeadTimeDays)
			path := map[string]bool{}
			if inp.GrossReq > 0 {
				independentRoots[sku] = true
			} else {
				for r := range independentRoots {
					path[r] = true
				}
			}
			explode(sku, plannedInit, relInit, 0, path)
		}
	}

	allSKUs := make([]string, 0, len(demands))
	for sku := range demands {
		allSKUs = append(allSKUs, sku)
	}
	sort.Strings(allSKUs)

	orders := make([]domain.MRPPlannedOrder, 0)
	for _, sku := range allSKUs {
		inp := inputs[sku]
		gross := round3Pln(demands[sku])
		net := math.Max(0, gross+inp.SafetyStock-inp.OnHandNettable-inp.OpenSupply)
		if net <= 0 {
			continue
		}
		planned := ComputeMRPLotSize(net, inp.LotRule, inp.MOQ, inp.FOQ)
		orderType := strings.ToUpper(strings.TrimSpace(inp.MakeOrBuy))
		if orderType != "MAKE" {
			orderType = "BUY"
		}
		due := dueDates[sku]
		if due.IsZero() {
			due = time.Now().AddDate(0, 0, 7)
		}
		rel := due.AddDate(0, 0, -inp.LeadTimeDays)
		nm := inp.Name
		if nm == "" {
			nm = sku
		}
		orders = append(orders, domain.MRPPlannedOrder{
			KodeProduk:     sku,
			NamaProduk:     nm,
			BOMLevel:       levels[sku],
			OrderType:      orderType,
			GrossReq:       gross,
			OnHandNettable: round3Pln(inp.OnHandNettable),
			OpenSupply:     round3Pln(inp.OpenSupply),
			SafetyStock:    round3Pln(inp.SafetyStock),
			NetReq:         round3Pln(net),
			PlannedQty:     planned,
			DueDate:        due.Format("2006-01-02"),
			ReleaseDate:    rel.Format("2006-01-02"),
			Status:         "PLANNED",
		})
	}
	return orders
}

func ComputeCRPLoadPct(plannedMinutes, dailyCapHours, efficiencyPct float64, horizonDays int) (float64, float64, float64, string) {
	if horizonDays <= 0 {
		horizonDays = 30
	}
	if efficiencyPct <= 0 {
		efficiencyPct = 85
	}
	avail := round2Pln(dailyCapHours * (efficiencyPct / 100.0) * float64(horizonDays))
	load := round2Pln(plannedMinutes / 60.0)
	pct := 0.0
	if avail > 0 {
		pct = round2Pln((load / avail) * 100.0)
	} else if load > 0 {
		pct = 100
	}
	status := "NORMAL"
	if pct > 100 {
		status = "OVERLOADED"
	} else if pct >= 80 {
		status = "HIGH"
	}
	return avail, load, pct, status
}

func CheckBudgetHardLimit(budgetAnnual, usedActual, requestAmt float64, enforceHardLimit bool) (float64, string, error) {
	rem := round2Pln(budgetAnnual - usedActual)
	if requestAmt > rem {
		if enforceHardLimit {
			return rem, "OVER_BUDGET_WARN", fmt.Errorf("%w: permintaan (%.2f) melebihi sisa anggaran hard-limit (%.2f)", domain.ErrInvalidInput, requestAmt, rem)
		}
		return rem, "OVER_BUDGET_WARN", nil
	}
	return rem, "OK", nil
}

// --- Service Methods ---

func (s *ERPPlanningDMSService) ListMRPPolicies(ctx context.Context) ([]domain.MRPItemPolicy, error) {
	return s.repo.ListMRPPolicies(ctx)
}
func (s *ERPPlanningDMSService) UpsertMRPPolicy(ctx context.Context, in domain.MRPItemPolicyInput, actor string) (*domain.MRPItemPolicy, error) {
	in.KodeProduk = strings.ToUpper(strings.TrimSpace(in.KodeProduk))
	if in.KodeProduk == "" {
		return nil, fmt.Errorf("%w: kode_produk wajib diisi", domain.ErrInvalidInput)
	}
	if in.LotRule == "" {
		in.LotRule = "LFL"
	}
	if in.PlanMethod == "" {
		in.PlanMethod = "MRP"
	}
	if in.MakeOrBuy == "" {
		in.MakeOrBuy = "BUY"
	}
	return s.repo.UpsertMRPPolicy(ctx, in, actor)
}
func (s *ERPPlanningDMSService) ListMRPRuns(ctx context.Context) ([]domain.MRPRun, error) {
	return s.repo.ListMRPRuns(ctx)
}
func (s *ERPPlanningDMSService) GetMRPRun(ctx context.Context, runID int64) (*domain.MRPRun, error) {
	return s.repo.GetMRPRun(ctx, runID)
}
func (s *ERPPlanningDMSService) ExecuteMRPRun(ctx context.Context, in domain.MRPRunExecuteInput, actor string) (*domain.MRPRun, error) {
	h := in.HorizonDays
	if h <= 0 {
		h = 30
	}
	return s.repo.ExecuteMRPRun(ctx, h, in.Notes, actor)
}
func (s *ERPPlanningDMSService) ReleaseMRPPlannedOrder(ctx context.Context, plannedID int64, actor string) (*domain.MRPPlannedOrder, error) {
	return s.repo.ReleaseMRPPlannedOrder(ctx, plannedID, actor)
}
func (s *ERPPlanningDMSService) GetCRPCapacityHeatmap(ctx context.Context, horizonDays int) ([]domain.CRPCapacityRow, error) {
	if horizonDays <= 0 {
		horizonDays = 30
	}
	return s.repo.GetCRPCapacityHeatmap(ctx, horizonDays)
}

func (s *ERPPlanningDMSService) ListCashRequests(ctx context.Context, status string) ([]domain.FinCashRequest, error) {
	return s.repo.ListCashRequests(ctx, status)
}
func (s *ERPPlanningDMSService) CreateCashRequest(ctx context.Context, in domain.FinCashRequestCreateInput, actor string) (*domain.FinCashRequest, error) {
	if strings.TrimSpace(in.RequesterName) == "" || strings.TrimSpace(in.Purpose) == "" || in.Amount <= 0 {
		return nil, fmt.Errorf("%w: requester_name, purpose, dan amount > 0 wajib diisi", domain.ErrInvalidInput)
	}
	return s.repo.CreateCashRequest(ctx, in, actor)
}
func (s *ERPPlanningDMSService) ApproveCashRequest(ctx context.Context, id int64, actor string) (*domain.FinCashRequest, error) {
	return s.repo.ApproveCashRequest(ctx, id, actor)
}
func (s *ERPPlanningDMSService) DisburseCashRequest(ctx context.Context, id int64, actor string) (*domain.FinCashRequest, error) {
	return s.repo.DisburseCashRequest(ctx, id, actor)
}
func (s *ERPPlanningDMSService) RejectCashRequest(ctx context.Context, id int64, notes, actor string) (*domain.FinCashRequest, error) {
	return s.repo.RejectCashRequest(ctx, id, notes, actor)
}

func (s *ERPPlanningDMSService) ListDMSDocuments(ctx context.Context, category string) ([]domain.DMSDocument, error) {
	return s.repo.ListDMSDocuments(ctx, category)
}
func (s *ERPPlanningDMSService) GetDMSDocument(ctx context.Context, id int64) (*domain.DMSDocument, error) {
	return s.repo.GetDMSDocument(ctx, id)
}
func (s *ERPPlanningDMSService) CreateDMSDocument(ctx context.Context, in domain.DMSDocumentCreateInput, actor string) (*domain.DMSDocument, error) {
	if strings.TrimSpace(in.Title) == "" {
		return nil, fmt.Errorf("%w: title dokumen DMS wajib diisi", domain.ErrInvalidInput)
	}
	if in.DocCategory == "" {
		in.DocCategory = "SOP"
	}
	return s.repo.CreateDMSDocument(ctx, in, actor)
}
func (s *ERPPlanningDMSService) AddDMSRevision(ctx context.Context, id int64, in domain.DMSRevisionAddInput, actor string) (*domain.DMSDocument, error) {
	if strings.TrimSpace(in.ChangeSummary) == "" {
		return nil, fmt.Errorf("%w: ringkasan perubahan revisi wajib diisi", domain.ErrInvalidInput)
	}
	return s.repo.AddDMSRevision(ctx, id, in, actor)
}

func (s *ERPPlanningDMSService) ListDocComments(ctx context.Context, docType, docID string) ([]domain.ERPDocComment, error) {
	if strings.TrimSpace(docType) == "" || strings.TrimSpace(docID) == "" {
		return nil, fmt.Errorf("%w: doc_type dan doc_id wajib diisi", domain.ErrInvalidInput)
	}
	return s.repo.ListDocComments(ctx, strings.ToUpper(strings.TrimSpace(docType)), strings.TrimSpace(docID))
}
func (s *ERPPlanningDMSService) AddDocComment(ctx context.Context, in domain.ERPDocCommentInput, author string) (*domain.ERPDocComment, error) {
	in.DocType = strings.ToUpper(strings.TrimSpace(in.DocType))
	in.DocID = strings.TrimSpace(in.DocID)
	in.Body = strings.TrimSpace(in.Body)
	if in.DocType == "" || in.DocID == "" || in.Body == "" {
		return nil, fmt.Errorf("%w: doc_type, doc_id, dan isi komentar wajib diisi", domain.ErrInvalidInput)
	}
	return s.repo.AddDocComment(ctx, in, author)
}
