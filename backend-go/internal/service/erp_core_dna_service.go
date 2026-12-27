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

type ERPCoreDNARepository interface {
	ListSubAccounts(ctx context.Context, entityID *int64, includeInactive bool) ([]domain.AccSubAccount, error)
	UpsertSubAccount(ctx context.Context, in domain.AccSubAccountUpsertInput, actor string) (*domain.AccSubAccount, error)

	ListPostingKeyCatalog(ctx context.Context) ([]domain.AccPostingKeyCatalog, error)
	ListProductLinePostings(ctx context.Context, entityID, productLineID int64) ([]domain.AccProductLinePosting, error)
	BatchUpsertProductLinePostings(ctx context.Context, in domain.AccProductLinePostingBatchInput, actor string) ([]domain.AccProductLinePosting, error)

	ListPriceLists(ctx context.Context, includeInactive bool) ([]domain.ERPPriceList, error)
	GetPriceList(ctx context.Context, priceListID int64) (*domain.ERPPriceList, error)
	UpsertPriceList(ctx context.Context, in domain.ERPPriceListUpsertInput, actor string) (*domain.ERPPriceList, error)
	UpsertPriceListItem(ctx context.Context, priceListID int64, in domain.ERPPriceListItemUpsertInput, actor string) (*domain.ERPPriceListItem, error)
	DeletePriceListItem(ctx context.Context, priceListID, itemID int64) error
	LoadPricelistEvalData(ctx context.Context, kodeProduk string) ([]domain.PricelistEvalCandidate, float64, string, error)

	ListWarehouseGovernance(ctx context.Context) ([]domain.WarehouseGovernanceItem, error)
	UpdateWarehouseGovernance(ctx context.Context, warehouseID int64, in domain.WarehouseGovernanceUpdateInput, actor string) (*domain.WarehouseGovernanceItem, error)

	ListWMSAssemblies(ctx context.Context, warehouseID *int64) ([]domain.WMSAssembly, error)
	GetWMSAssembly(ctx context.Context, assemblyID int64) (*domain.WMSAssembly, error)
	CreateWMSAssembly(ctx context.Context, in domain.WMSAssemblyCreateInput, actor string) (*domain.WMSAssembly, error)
	PostWMSAssembly(ctx context.Context, assemblyID int64, actor string) (*domain.WMSAssembly, error)

	ListStdCostRuns(ctx context.Context, entityID *int64) ([]domain.FinStdCostRun, error)
	GetStdCostRun(ctx context.Context, runID int64) (*domain.FinStdCostRun, error)
	GenerateStdCostRun(ctx context.Context, in domain.FinStdCostRunCreateInput, actor string) (*domain.FinStdCostRun, error)
	UpdateStdCostItemDecision(ctx context.Context, runID, itemID int64, in domain.FinStdCostItemDecisionInput, actor string) (*domain.FinStdCostItem, error)
	PostStdCostRun(ctx context.Context, runID int64, actor string) (*domain.FinStdCostRun, error)
}

type ERPCoreDNAService struct {
	repo ERPCoreDNARepository
}

func NewERPCoreDNAService(repo ERPCoreDNARepository) *ERPCoreDNAService {
	return &ERPCoreDNAService{repo: repo}
}

func round2DNA(v float64) float64 {
	return math.Round(v*100) / 100
}

func round3DNA(v float64) float64 {
	return math.Round(v*1000) / 1000
}

func round4DNA(v float64) float64 {
	return math.Round(v*10000) / 10000
}

func normUpper(s string) string {
	return strings.ToUpper(strings.TrimSpace(s))
}

func qualifierMatches(ruleVal, reqVal string, allowAll bool) bool {
	r := normUpper(ruleVal)
	if r == "" || (allowAll && r == "ALL") {
		return true
	}
	q := normUpper(reqVal)
	if q == "" {
		return false
	}
	return r == q
}

// EvaluatePricelistCandidates deterministically picks the winning pricelist slab
// using priority DESC -> qualifier specificity DESC -> min_qty DESC -> price ASC -> price_list_id ASC.
func EvaluatePricelistCandidates(
	req domain.PricelistEvalRequest,
	candidates []domain.PricelistEvalCandidate,
	fallbackBasePrice float64,
) domain.PricelistEvalResult {
	qty := req.Qty
	if qty <= 0 {
		qty = 1
	}
	asOf := strings.TrimSpace(req.AsOfDate)
	if asOf == "" {
		asOf = time.Now().Format("2006-01-02")
	}

	sku := normUpper(req.KodeProduk)
	matched := make([]domain.PricelistEvalCandidate, 0)

	for _, c := range candidates {
		if !c.HeaderActive || !c.ItemActive {
			continue
		}
		if normUpper(c.KodeProduk) != sku {
			continue
		}
		if c.ValidFrom != "" && asOf < c.ValidFrom {
			continue
		}
		if c.ValidTo != "" && asOf > c.ValidTo {
			continue
		}
		if c.MinQty > qty {
			continue
		}

		// Item-level qualifier overrides header qualifier if non-empty
		effArea := strings.TrimSpace(c.ItemAreaCode)
		if effArea == "" {
			effArea = strings.TrimSpace(c.HeaderAreaCode)
		}
		effGroup := strings.TrimSpace(c.ItemCustomerGroup)
		if effGroup == "" {
			effGroup = strings.TrimSpace(c.HeaderCustomerGroup)
		}

		if !qualifierMatches(c.SalesChannel, req.SalesChannel, false) {
			continue
		}
		if !qualifierMatches(effGroup, req.CustomerGroup, false) {
			continue
		}
		if !qualifierMatches(effArea, req.AreaCode, false) {
			continue
		}
		if !qualifierMatches(c.SOType, req.SOType, true) {
			continue
		}
		if !qualifierMatches(c.PaymentType, req.PaymentType, true) {
			continue
		}
		if !qualifierMatches(c.SalesProgram, req.SalesProgram, false) {
			continue
		}

		spec := 0
		if normUpper(c.SalesChannel) != "" && normUpper(c.SalesChannel) == normUpper(req.SalesChannel) {
			spec += 4
		}
		if normUpper(effGroup) != "" && normUpper(effGroup) == normUpper(req.CustomerGroup) {
			spec += 4
		}
		if normUpper(effArea) != "" && normUpper(effArea) == normUpper(req.AreaCode) {
			spec += 3
		}
		if normUpper(c.SOType) != "" && normUpper(c.SOType) != "ALL" && normUpper(c.SOType) == normUpper(req.SOType) {
			spec += 2
		}
		if normUpper(c.PaymentType) != "" && normUpper(c.PaymentType) != "ALL" && normUpper(c.PaymentType) == normUpper(req.PaymentType) {
			spec += 2
		}
		if normUpper(c.SalesProgram) != "" && normUpper(c.SalesProgram) == normUpper(req.SalesProgram) {
			spec += 2
		}

		after1 := c.Price * (1 - c.DiscountPct/100)
		netUnit := round2DNA(after1 * (1 - c.NextDiscountPct/100))
		if netUnit < 0 {
			netUnit = 0
		}
		c.Specificity = spec
		c.NetUnitPrice = netUnit
		matched = append(matched, c)
	}

	sort.Slice(matched, func(i, j int) bool {
		a, b := matched[i], matched[j]
		if a.Priority != b.Priority {
			return a.Priority > b.Priority
		}
		if a.Specificity != b.Specificity {
			return a.Specificity > b.Specificity
		}
		if a.MinQty != b.MinQty {
			return a.MinQty > b.MinQty
		}
		if a.Price != b.Price {
			return a.Price < b.Price
		}
		return a.PriceListID < b.PriceListID
	})

	if len(matched) == 0 {
		net := round2DNA(fallbackBasePrice)
		return domain.PricelistEvalResult{
			Source:            "PRODUCT_BASE",
			KodeProduk:        sku,
			Qty:               qty,
			AsOfDate:          asOf,
			Matched:           false,
			CurrencyCode:      "IDR",
			BasePrice:         net,
			NetUnitPrice:      net,
			LineTotal:         round2DNA(net * qty),
			Explanation:       "Tidak ada pricelist aktif yang cocok — menggunakan harga dasar produk.",
			MatchedCandidates: []domain.PricelistEvalCandidate{},
		}
	}

	win := matched[0]
	effDisc := 0.0
	if win.Price > 0 {
		effDisc = round4DNA(((win.Price - win.NetUnitPrice) / win.Price) * 100)
	}
	lineTotal := round2DNA(win.NetUnitPrice * qty)
	plID := win.PriceListID
	curr := strings.TrimSpace(win.CurrencyCode)
	if curr == "" {
		curr = "IDR"
	}
	return domain.PricelistEvalResult{
		Source:              "PRICELIST",
		KodeProduk:          sku,
		Qty:                 qty,
		AsOfDate:            asOf,
		Matched:             true,
		PriceListID:         &plID,
		PriceListCode:       win.PriceListCode,
		PriceListName:       win.PriceListName,
		CurrencyCode:        curr,
		BasePrice:           round2DNA(win.Price),
		DiscountPct:         win.DiscountPct,
		NextDiscountPct:     win.NextDiscountPct,
		EffectiveDiscPct:    effDisc,
		NetUnitPrice:        win.NetUnitPrice,
		LineTotal:           lineTotal,
		DPPct:               win.DPPct,
		DPAmount:            round2DNA(lineTotal * win.DPPct / 100),
		InstallmentInterval: win.InstallmentInterval,
		InstallmentAmount:   round2DNA(win.InstallmentAmount),
		CommissionPct:       win.CommissionPct,
		CommissionAmount:    round2DNA(lineTotal * win.CommissionPct / 100),
		Explanation:         fmt.Sprintf("Pricelist terpilih: %s (priority=%d, specificity=%d, min_qty=%.0f)", win.PriceListCode, win.Priority, win.Specificity, win.MinQty),
		MatchedCandidates:   matched,
	}
}

// ComputeStdCostMetrics evaluates deviation %, variance flag, default decision, final cost, and revaluation impact.
func ComputeStdCostMetrics(currentCost, calcCost, thresholdPct, qtyHist, qtyOnHand float64) (float64, string, string, float64, float64) {
	if thresholdPct <= 0 {
		thresholdPct = 15
	}
	cur := round2DNA(currentCost)
	calc := round2DNA(calcCost)
	if qtyHist <= 0 || calc <= 0 {
		return 0, "ZERO_HISTORY", "KEEP_CURRENT", cur, 0
	}
	devPct := 0.0
	if cur > 0 {
		devPct = round2DNA(((calc - cur) / cur) * 100)
	} else {
		devPct = 100
	}
	flag := "NORMAL"
	if math.Abs(devPct) >= thresholdPct {
		flag = "HIGH_VARIANCE"
	}
	reval := round2DNA((calc - cur) * qtyOnHand)
	return devPct, flag, "APPROVE_CALC", calc, reval
}

// ComputeAssemblyTotals computes total component quantities (including scrap%) and parent unit/total cost.
func ComputeAssemblyTotals(qtyParent float64, items []domain.WMSAssemblyItemInput, unitCosts map[string]float64) ([]domain.WMSAssemblyItem, float64, float64) {
	out := make([]domain.WMSAssemblyItem, 0, len(items))
	totalCost := 0.0
	for i, it := range items {
		sku := normUpper(it.ComponentKodeProduk)
		if sku == "" || it.QtyPerParent <= 0 {
			continue
		}
		scrap := it.ScrapPct
		if scrap < 0 {
			scrap = 0
		}
		unitCost := it.UnitCost
		if unitCost <= 0 && unitCosts != nil {
			unitCost = unitCosts[sku]
		}
		unitCost = round2DNA(unitCost)
		totalQty := round3DNA(qtyParent * it.QtyPerParent * (1 + scrap/100))
		lineTotal := round2DNA(totalQty * unitCost)
		totalCost += lineTotal
		out = append(out, domain.WMSAssemblyItem{
			Seq:                 i + 1,
			ComponentKodeProduk: sku,
			QtyPerParent:        round4DNA(it.QtyPerParent),
			ScrapPct:            round4DNA(scrap),
			TotalQty:            totalQty,
			UnitCost:            unitCost,
			TotalCost:           lineTotal,
			SourceLocationID:    it.SourceLocationID,
			BatchNo:             strings.TrimSpace(it.BatchNo),
		})
	}
	totalCost = round2DNA(totalCost)
	parentUnit := 0.0
	if qtyParent > 0 {
		parentUnit = round2DNA(totalCost / qtyParent)
	}
	return out, totalCost, parentUnit
}

// --- Service Methods ---

func (s *ERPCoreDNAService) ListSubAccounts(ctx context.Context, entityID *int64, includeInactive bool) ([]domain.AccSubAccount, error) {
	return s.repo.ListSubAccounts(ctx, entityID, includeInactive)
}

func (s *ERPCoreDNAService) UpsertSubAccount(ctx context.Context, in domain.AccSubAccountUpsertInput, actor string) (*domain.AccSubAccount, error) {
	in.SubCode = normUpper(in.SubCode)
	in.SubName = strings.TrimSpace(in.SubName)
	in.Category = normUpper(in.Category)
	if in.Category == "" {
		in.Category = "GENERAL"
	}
	if in.SubCode == "" || in.SubName == "" {
		return nil, fmt.Errorf("%w: sub_code dan sub_name wajib diisi", domain.ErrInvalidInput)
	}
	validCats := map[string]bool{"GENERAL": true, "DEPARTMENT": true, "PROJECT": true, "CHANNEL": true, "PARTNER": true, "PRODUCT": true}
	if !validCats[in.Category] {
		return nil, fmt.Errorf("%w: category tidak valid", domain.ErrInvalidInput)
	}
	return s.repo.UpsertSubAccount(ctx, in, actor)
}

func (s *ERPCoreDNAService) ListPostingKeyCatalog(ctx context.Context) ([]domain.AccPostingKeyCatalog, error) {
	return s.repo.ListPostingKeyCatalog(ctx)
}

func (s *ERPCoreDNAService) ListProductLinePostings(ctx context.Context, entityID, productLineID int64) ([]domain.AccProductLinePosting, error) {
	if productLineID <= 0 {
		return nil, fmt.Errorf("%w: product_line_id wajib diisi", domain.ErrInvalidInput)
	}
	return s.repo.ListProductLinePostings(ctx, entityID, productLineID)
}

func (s *ERPCoreDNAService) BatchUpsertProductLinePostings(ctx context.Context, in domain.AccProductLinePostingBatchInput, actor string) ([]domain.AccProductLinePosting, error) {
	if in.ProductLineID <= 0 {
		return nil, fmt.Errorf("%w: product_line_id wajib diisi", domain.ErrInvalidInput)
	}
	if len(in.Items) == 0 {
		return nil, fmt.Errorf("%w: tidak ada baris posting untuk disimpan", domain.ErrInvalidInput)
	}
	for i := range in.Items {
		in.Items[i].PostingKey = strings.ToUpper(strings.TrimSpace(in.Items[i].PostingKey))
		in.Items[i].CostCenter = strings.TrimSpace(in.Items[i].CostCenter)
		in.Items[i].Notes = strings.TrimSpace(in.Items[i].Notes)
	}
	return s.repo.BatchUpsertProductLinePostings(ctx, in, actor)
}

func (s *ERPCoreDNAService) ListPriceLists(ctx context.Context, includeInactive bool) ([]domain.ERPPriceList, error) {
	return s.repo.ListPriceLists(ctx, includeInactive)
}

func (s *ERPCoreDNAService) GetPriceList(ctx context.Context, priceListID int64) (*domain.ERPPriceList, error) {
	return s.repo.GetPriceList(ctx, priceListID)
}

func (s *ERPCoreDNAService) UpsertPriceList(ctx context.Context, in domain.ERPPriceListUpsertInput, actor string) (*domain.ERPPriceList, error) {
	in.PriceListCode = normUpper(in.PriceListCode)
	in.PriceListName = strings.TrimSpace(in.PriceListName)
	in.CurrencyCode = normUpper(in.CurrencyCode)
	if in.CurrencyCode == "" {
		in.CurrencyCode = "IDR"
	}
	in.SOType = normUpper(in.SOType)
	if in.SOType == "" {
		in.SOType = "ALL"
	}
	if in.PriceListCode == "" || in.PriceListName == "" {
		return nil, fmt.Errorf("%w: price_list_code dan price_list_name wajib diisi", domain.ErrInvalidInput)
	}
	return s.repo.UpsertPriceList(ctx, in, actor)
}

func (s *ERPCoreDNAService) UpsertPriceListItem(ctx context.Context, priceListID int64, in domain.ERPPriceListItemUpsertInput, actor string) (*domain.ERPPriceListItem, error) {
	if priceListID <= 0 {
		return nil, fmt.Errorf("%w: price_list_id tidak valid", domain.ErrInvalidInput)
	}
	in.KodeProduk = normUpper(in.KodeProduk)
	in.PaymentType = normUpper(in.PaymentType)
	if in.PaymentType == "" {
		in.PaymentType = "ALL"
	}
	in.UOMCode = normUpper(in.UOMCode)
	if in.UOMCode == "" {
		in.UOMCode = "PCS"
	}
	if in.KodeProduk == "" || in.Price < 0 {
		return nil, fmt.Errorf("%w: kode_produk wajib diisi dan harga tidak boleh negatif", domain.ErrInvalidInput)
	}
	if in.MinQty <= 0 {
		in.MinQty = 1
	}
	if in.DiscountPct < 0 || in.DiscountPct > 100 || in.NextDiscountPct < 0 || in.NextDiscountPct > 100 {
		return nil, fmt.Errorf("%w: diskon harus berada di rentang 0-100%%", domain.ErrInvalidInput)
	}
	return s.repo.UpsertPriceListItem(ctx, priceListID, in, actor)
}

func (s *ERPCoreDNAService) DeletePriceListItem(ctx context.Context, priceListID, itemID int64) error {
	return s.repo.DeletePriceListItem(ctx, priceListID, itemID)
}

func (s *ERPCoreDNAService) EvaluatePricelist(ctx context.Context, req domain.PricelistEvalRequest) (*domain.PricelistEvalResult, error) {
	req.KodeProduk = normUpper(req.KodeProduk)
	if req.KodeProduk == "" {
		return nil, fmt.Errorf("%w: kode_produk wajib diisi", domain.ErrInvalidInput)
	}
	candidates, basePrice, namaProduk, err := s.repo.LoadPricelistEvalData(ctx, req.KodeProduk)
	if err != nil {
		return nil, err
	}
	res := EvaluatePricelistCandidates(req, candidates, basePrice)
	res.NamaProduk = namaProduk
	return &res, nil
}

func (s *ERPCoreDNAService) ListWarehouseGovernance(ctx context.Context) ([]domain.WarehouseGovernanceItem, error) {
	return s.repo.ListWarehouseGovernance(ctx)
}

func (s *ERPCoreDNAService) UpdateWarehouseGovernance(ctx context.Context, warehouseID int64, in domain.WarehouseGovernanceUpdateInput, actor string) (*domain.WarehouseGovernanceItem, error) {
	if warehouseID <= 0 {
		return nil, fmt.Errorf("%w: warehouse_id tidak valid", domain.ErrInvalidInput)
	}
	in.PartnerCode = normUpper(in.PartnerCode)
	in.ProjectCode = normUpper(in.ProjectCode)
	return s.repo.UpdateWarehouseGovernance(ctx, warehouseID, in, actor)
}

func (s *ERPCoreDNAService) ListWMSAssemblies(ctx context.Context, warehouseID *int64) ([]domain.WMSAssembly, error) {
	return s.repo.ListWMSAssemblies(ctx, warehouseID)
}

func (s *ERPCoreDNAService) GetWMSAssembly(ctx context.Context, assemblyID int64) (*domain.WMSAssembly, error) {
	return s.repo.GetWMSAssembly(ctx, assemblyID)
}

func (s *ERPCoreDNAService) CreateWMSAssembly(ctx context.Context, in domain.WMSAssemblyCreateInput, actor string) (*domain.WMSAssembly, error) {
	in.AssemblyType = normUpper(in.AssemblyType)
	if in.AssemblyType == "" {
		in.AssemblyType = "ASSEMBLY"
	}
	if in.AssemblyType != "ASSEMBLY" && in.AssemblyType != "DISASSEMBLY" {
		return nil, fmt.Errorf("%w: assembly_type harus ASSEMBLY atau DISASSEMBLY", domain.ErrInvalidInput)
	}
	in.ParentKodeProduk = normUpper(in.ParentKodeProduk)
	if in.WarehouseID <= 0 || in.ParentKodeProduk == "" || in.QtyParent <= 0 {
		return nil, fmt.Errorf("%w: warehouse_id, parent_kode_produk, dan qty_parent > 0 wajib diisi", domain.ErrInvalidInput)
	}
	if len(in.Items) == 0 {
		return nil, fmt.Errorf("%w: minimal 1 komponen diperlukan", domain.ErrInvalidInput)
	}
	return s.repo.CreateWMSAssembly(ctx, in, actor)
}

func (s *ERPCoreDNAService) PostWMSAssembly(ctx context.Context, assemblyID int64, actor string) (*domain.WMSAssembly, error) {
	if assemblyID <= 0 {
		return nil, fmt.Errorf("%w: assembly_id tidak valid", domain.ErrInvalidInput)
	}
	return s.repo.PostWMSAssembly(ctx, assemblyID, actor)
}

func (s *ERPCoreDNAService) ListStdCostRuns(ctx context.Context, entityID *int64) ([]domain.FinStdCostRun, error) {
	return s.repo.ListStdCostRuns(ctx, entityID)
}

func (s *ERPCoreDNAService) GetStdCostRun(ctx context.Context, runID int64) (*domain.FinStdCostRun, error) {
	return s.repo.GetStdCostRun(ctx, runID)
}

func (s *ERPCoreDNAService) GenerateStdCostRun(ctx context.Context, in domain.FinStdCostRunCreateInput, actor string) (*domain.FinStdCostRun, error) {
	in.RunName = strings.TrimSpace(in.RunName)
	if in.RunName == "" {
		in.RunName = fmt.Sprintf("Standard Cost Review %s", time.Now().Format("2006-01"))
	}
	if in.LookbackDays <= 0 {
		in.LookbackDays = 90
	}
	if in.DeviationThresholdPct <= 0 {
		in.DeviationThresholdPct = 15
	}
	return s.repo.GenerateStdCostRun(ctx, in, actor)
}

func (s *ERPCoreDNAService) UpdateStdCostItemDecision(ctx context.Context, runID, itemID int64, in domain.FinStdCostItemDecisionInput, actor string) (*domain.FinStdCostItem, error) {
	in.Decision = normUpper(in.Decision)
	in.OverrideReason = strings.TrimSpace(in.OverrideReason)
	if in.Decision != "APPROVE_CALC" && in.Decision != "KEEP_CURRENT" && in.Decision != "MANUAL_OVERRIDE" {
		return nil, fmt.Errorf("%w: decision harus APPROVE_CALC, KEEP_CURRENT, atau MANUAL_OVERRIDE", domain.ErrInvalidInput)
	}
	if in.Decision == "MANUAL_OVERRIDE" {
		if in.FinalCost == nil || *in.FinalCost < 0 {
			return nil, fmt.Errorf("%w: final_cost wajib >= 0 untuk MANUAL_OVERRIDE", domain.ErrInvalidInput)
		}
		if in.OverrideReason == "" {
			return nil, fmt.Errorf("%w: override_reason wajib diisi untuk MANUAL_OVERRIDE", domain.ErrInvalidInput)
		}
	}
	return s.repo.UpdateStdCostItemDecision(ctx, runID, itemID, in, actor)
}

func (s *ERPCoreDNAService) PostStdCostRun(ctx context.Context, runID int64, actor string) (*domain.FinStdCostRun, error) {
	if runID <= 0 {
		return nil, fmt.Errorf("%w: run_id tidak valid", domain.ErrInvalidInput)
	}
	return s.repo.PostStdCostRun(ctx, runID, actor)
}
