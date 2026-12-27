package service

import (
	"context"
	"fmt"
	"math"
	"strings"
	"time"

	"syspro-pos/backend/internal/domain"
)

type ERPFinanceEnterpriseRepository interface {
	ListFAAssets(ctx context.Context, status string) ([]domain.FAAsset, error)
	GetFAAsset(ctx context.Context, assetID int64) (*domain.FAAsset, error)
	CreateFAAsset(ctx context.Context, in domain.FAAssetCreateInput, actor string) (*domain.FAAsset, error)
	MoveFAAsset(ctx context.Context, assetID int64, in domain.FAMoveInput, actor string) (*domain.FAAsset, error)
	DisposeFAAsset(ctx context.Context, assetID int64, in domain.FADisposeInput, actor string) (*domain.FAAsset, error)
	ListFADepreciationRuns(ctx context.Context) ([]domain.FADepreciationRun, error)
	RunMonthlyDepreciation(ctx context.Context, in domain.FADeprRunExecuteInput, actor string) (*domain.FADepreciationRun, error)

	ListCurrencies(ctx context.Context) ([]domain.ERPCurrency, error)
	UpsertCurrency(ctx context.Context, in domain.ERPCurrencyUpsertInput, actor string) (*domain.ERPCurrency, error)
	ListExchangeRates(ctx context.Context, code string) ([]domain.ERPExchangeRate, error)
	UpsertExchangeRate(ctx context.Context, in domain.ERPExchangeRateInput, actor string) (*domain.ERPExchangeRate, error)
	ResolveExchangeRate(ctx context.Context, code, asOfDate string) (*domain.ERPExchangeRate, error)
	ListForexRevals(ctx context.Context) ([]domain.FinForexReval, error)
	RunForexRevaluation(ctx context.Context, in domain.FinForexRevalInput, actor string) (*domain.FinForexReval, error)

	ListCashAdvances(ctx context.Context, status string) ([]domain.FinCashAdvance, error)
	CreateCashAdvance(ctx context.Context, in domain.FinCashAdvanceCreateInput, actor string) (*domain.FinCashAdvance, error)
	ApproveCashAdvance(ctx context.Context, advID int64, actor string) (*domain.FinCashAdvance, error)
	DisburseCashAdvance(ctx context.Context, advID int64, actor string) (*domain.FinCashAdvance, error)
	SettleCashAdvance(ctx context.Context, advID int64, in domain.FinCashAdvanceSettleInput, actor string) (*domain.FinCashAdvance, error)
	RejectCashAdvance(ctx context.Context, advID int64, notes, actor string) (*domain.FinCashAdvance, error)

	ListCrossBudgets(ctx context.Context, status string) ([]domain.FinCrossBudget, error)
	CreateCrossBudget(ctx context.Context, in domain.FinCrossBudgetCreateInput, actor string) (*domain.FinCrossBudget, error)
	ApproveCrossBudget(ctx context.Context, cbgID int64, actor string) (*domain.FinCrossBudget, error)
	RejectCrossBudget(ctx context.Context, cbgID int64, reason, actor string) (*domain.FinCrossBudget, error)

	ListCFRules(ctx context.Context, method string) ([]domain.FinCFRule, error)
	UpsertCFRule(ctx context.Context, in domain.FinCFRuleInput, actor string) (*domain.FinCFRule, error)
	DeleteCFRule(ctx context.Context, ruleID int64) error
	GenerateCashFlowReport(ctx context.Context, entityID int64, year, month int, method string) (*domain.FinCashFlowReport, error)

	ListRosettaGroups(ctx context.Context) ([]domain.FinRosettaGroup, error)
	UpsertRosettaGroup(ctx context.Context, in domain.FinRosettaGroupInput) (*domain.FinRosettaGroup, error)
	AddRosettaRule(ctx context.Context, in domain.FinRosettaRuleInput) (*domain.FinRosettaRule, error)
	GenerateRosettaReport(ctx context.Context, entityID int64, year, month int) (*domain.FinRosettaReport, error)
}

type ERPFinanceEnterpriseService struct {
	repo ERPFinanceEnterpriseRepository
}

func NewERPFinanceEnterpriseService(repo ERPFinanceEnterpriseRepository) *ERPFinanceEnterpriseService {
	return &ERPFinanceEnterpriseService{repo: repo}
}

func round2Fe(v float64) float64 { return math.Round(v*100) / 100 }

// --- Pure Deterministic Engines ---

// ComputeMonthlyDepreciation calculates monthly depreciation clamped so accum + depr <= cost - salvage.
func ComputeMonthlyDepreciation(cost, salvage, accumDepr float64, lifeMonths int, method string) float64 {
	if cost <= 0 || lifeMonths <= 0 {
		return 0
	}
	depreciable := cost - salvage
	if depreciable <= 0 {
		return 0
	}
	remaining := depreciable - accumDepr
	if remaining <= 0 {
		return 0
	}
	var depr float64
	if strings.EqualFold(strings.TrimSpace(method), "DECLINING_BALANCE") {
		nbv := math.Max(0, cost-accumDepr)
		depr = nbv * (2.0 / float64(lifeMonths))
	} else {
		depr = depreciable / float64(lifeMonths)
	}
	depr = round2Fe(depr)
	if depr > remaining {
		depr = round2Fe(remaining)
	}
	if depr < 0 {
		return 0
	}
	return depr
}

// ComputeDisposalGainLoss returns (netBookValue, gainLoss). Positive gainLoss = gain; negative = loss.
func ComputeDisposalGainLoss(cost, accumDepr, disposalAmt float64) (float64, float64) {
	nbv := round2Fe(math.Max(0, cost-accumDepr))
	gl := round2Fe(disposalAmt - nbv)
	return nbv, gl
}

// ComputeForexRevaluation returns unrealized forex gain/loss in base currency.
func ComputeForexRevaluation(foreignBal, bookRate, closingRate float64) float64 {
	return round2Fe(foreignBal * (closingRate - bookRate))
}

// ComputeCashAdvanceSettlement returns (refundToCompany, reimburseToHolder).
func ComputeCashAdvanceSettlement(disbursed, realized float64) (float64, float64) {
	diff := round2Fe(disbursed - realized)
	if diff >= 0 {
		return diff, 0
	}
	return 0, round2Fe(-diff)
}

// --- Service Methods ---

func (s *ERPFinanceEnterpriseService) ListFAAssets(ctx context.Context, status string) ([]domain.FAAsset, error) {
	return s.repo.ListFAAssets(ctx, status)
}
func (s *ERPFinanceEnterpriseService) GetFAAsset(ctx context.Context, id int64) (*domain.FAAsset, error) {
	return s.repo.GetFAAsset(ctx, id)
}
func (s *ERPFinanceEnterpriseService) CreateFAAsset(ctx context.Context, in domain.FAAssetCreateInput, actor string) (*domain.FAAsset, error) {
	in.AssetName = strings.TrimSpace(in.AssetName)
	if in.AssetName == "" {
		return nil, fmt.Errorf("%w: nama aset wajib diisi", domain.ErrInvalidInput)
	}
	if in.AcquisitionCost <= 0 {
		return nil, fmt.Errorf("%w: nilai perolehan harus > 0", domain.ErrInvalidInput)
	}
	if in.SalvageValue < 0 || in.SalvageValue >= in.AcquisitionCost {
		return nil, fmt.Errorf("%w: nilai residu harus >= 0 dan < nilai perolehan", domain.ErrInvalidInput)
	}
	if in.UsefulLifeMonths <= 0 {
		in.UsefulLifeMonths = 60
	}
	in.DeprMethod = strings.ToUpper(strings.TrimSpace(in.DeprMethod))
	if in.DeprMethod != "DECLINING_BALANCE" {
		in.DeprMethod = "STRAIGHT_LINE"
	}
	if in.AssetCategory == "" {
		in.AssetCategory = "PERALATAN"
	}
	return s.repo.CreateFAAsset(ctx, in, actor)
}
func (s *ERPFinanceEnterpriseService) MoveFAAsset(ctx context.Context, id int64, in domain.FAMoveInput, actor string) (*domain.FAAsset, error) {
	in.MoveType = strings.ToUpper(strings.TrimSpace(in.MoveType))
	switch in.MoveType {
	case "ASSIGN", "TRANSFER", "RETURN", "RETIRE":
	default:
		in.MoveType = "TRANSFER"
	}
	return s.repo.MoveFAAsset(ctx, id, in, actor)
}
func (s *ERPFinanceEnterpriseService) DisposeFAAsset(ctx context.Context, id int64, in domain.FADisposeInput, actor string) (*domain.FAAsset, error) {
	if in.DisposalAmount < 0 {
		return nil, fmt.Errorf("%w: nilai pelepasan tidak boleh negatif", domain.ErrInvalidInput)
	}
	return s.repo.DisposeFAAsset(ctx, id, in, actor)
}
func (s *ERPFinanceEnterpriseService) ListFADepreciationRuns(ctx context.Context) ([]domain.FADepreciationRun, error) {
	return s.repo.ListFADepreciationRuns(ctx)
}
func (s *ERPFinanceEnterpriseService) RunMonthlyDepreciation(ctx context.Context, in domain.FADeprRunExecuteInput, actor string) (*domain.FADepreciationRun, error) {
	in.PeriodYM = strings.TrimSpace(in.PeriodYM)
	if in.PeriodYM == "" {
		in.PeriodYM = time.Now().Format("2006-01")
	}
	if len(in.PeriodYM) != 7 || in.PeriodYM[4] != '-' {
		return nil, fmt.Errorf("%w: format period_ym harus YYYY-MM", domain.ErrInvalidInput)
	}
	return s.repo.RunMonthlyDepreciation(ctx, in, actor)
}

func (s *ERPFinanceEnterpriseService) ListCurrencies(ctx context.Context) ([]domain.ERPCurrency, error) {
	return s.repo.ListCurrencies(ctx)
}
func (s *ERPFinanceEnterpriseService) UpsertCurrency(ctx context.Context, in domain.ERPCurrencyUpsertInput, actor string) (*domain.ERPCurrency, error) {
	in.CurrencyCode = strings.ToUpper(strings.TrimSpace(in.CurrencyCode))
	in.CurrencyName = strings.TrimSpace(in.CurrencyName)
	if in.CurrencyCode == "" || in.CurrencyName == "" {
		return nil, fmt.Errorf("%w: kode dan nama mata uang wajib diisi", domain.ErrInvalidInput)
	}
	return s.repo.UpsertCurrency(ctx, in, actor)
}
func (s *ERPFinanceEnterpriseService) ListExchangeRates(ctx context.Context, code string) ([]domain.ERPExchangeRate, error) {
	return s.repo.ListExchangeRates(ctx, code)
}
func (s *ERPFinanceEnterpriseService) UpsertExchangeRate(ctx context.Context, in domain.ERPExchangeRateInput, actor string) (*domain.ERPExchangeRate, error) {
	in.CurrencyCode = strings.ToUpper(strings.TrimSpace(in.CurrencyCode))
	if in.CurrencyCode == "" || in.RateToBase <= 0 {
		return nil, fmt.Errorf("%w: kode mata uang dan kurs (> 0) wajib diisi", domain.ErrInvalidInput)
	}
	if strings.TrimSpace(in.EffectiveDate) == "" {
		in.EffectiveDate = time.Now().Format("2006-01-02")
	}
	if strings.TrimSpace(in.Source) == "" {
		in.Source = "MANUAL"
	}
	return s.repo.UpsertExchangeRate(ctx, in, actor)
}
func (s *ERPFinanceEnterpriseService) ResolveExchangeRate(ctx context.Context, code, asOfDate string) (*domain.ERPExchangeRate, error) {
	code = strings.ToUpper(strings.TrimSpace(code))
	if code == "" {
		return nil, fmt.Errorf("%w: currency_code wajib diisi", domain.ErrInvalidInput)
	}
	if strings.TrimSpace(asOfDate) == "" {
		asOfDate = time.Now().Format("2006-01-02")
	}
	return s.repo.ResolveExchangeRate(ctx, code, asOfDate)
}
func (s *ERPFinanceEnterpriseService) ListForexRevals(ctx context.Context) ([]domain.FinForexReval, error) {
	return s.repo.ListForexRevals(ctx)
}
func (s *ERPFinanceEnterpriseService) RunForexRevaluation(ctx context.Context, in domain.FinForexRevalInput, actor string) (*domain.FinForexReval, error) {
	in.CurrencyCode = strings.ToUpper(strings.TrimSpace(in.CurrencyCode))
	if in.CurrencyCode == "" || in.BookRate <= 0 || in.ClosingRate <= 0 {
		return nil, fmt.Errorf("%w: mata uang, book_rate, dan closing_rate (> 0) wajib diisi", domain.ErrInvalidInput)
	}
	if strings.TrimSpace(in.PeriodYM) == "" {
		in.PeriodYM = time.Now().Format("2006-01")
	}
	return s.repo.RunForexRevaluation(ctx, in, actor)
}

func (s *ERPFinanceEnterpriseService) ListCashAdvances(ctx context.Context, status string) ([]domain.FinCashAdvance, error) {
	return s.repo.ListCashAdvances(ctx, status)
}
func (s *ERPFinanceEnterpriseService) CreateCashAdvance(ctx context.Context, in domain.FinCashAdvanceCreateInput, actor string) (*domain.FinCashAdvance, error) {
	in.HolderName = strings.TrimSpace(in.HolderName)
	in.Purpose = strings.TrimSpace(in.Purpose)
	if in.HolderName == "" || in.Purpose == "" || in.AmountRequested <= 0 {
		return nil, fmt.Errorf("%w: pemegang, keperluan, dan nominal (> 0) wajib diisi", domain.ErrInvalidInput)
	}
	in.AdvType = strings.ToUpper(strings.TrimSpace(in.AdvType))
	switch in.AdvType {
	case "CASH_ADVANCE", "PETTY_CASH", "DROPPING":
	default:
		in.AdvType = "CASH_ADVANCE"
	}
	return s.repo.CreateCashAdvance(ctx, in, actor)
}
func (s *ERPFinanceEnterpriseService) ApproveCashAdvance(ctx context.Context, id int64, actor string) (*domain.FinCashAdvance, error) {
	return s.repo.ApproveCashAdvance(ctx, id, actor)
}
func (s *ERPFinanceEnterpriseService) DisburseCashAdvance(ctx context.Context, id int64, actor string) (*domain.FinCashAdvance, error) {
	return s.repo.DisburseCashAdvance(ctx, id, actor)
}
func (s *ERPFinanceEnterpriseService) SettleCashAdvance(ctx context.Context, id int64, in domain.FinCashAdvanceSettleInput, actor string) (*domain.FinCashAdvance, error) {
	if in.AmountRealized < 0 {
		return nil, fmt.Errorf("%w: realisasi tidak boleh negatif", domain.ErrInvalidInput)
	}
	return s.repo.SettleCashAdvance(ctx, id, in, actor)
}
func (s *ERPFinanceEnterpriseService) RejectCashAdvance(ctx context.Context, id int64, notes, actor string) (*domain.FinCashAdvance, error) {
	return s.repo.RejectCashAdvance(ctx, id, notes, actor)
}

func (s *ERPFinanceEnterpriseService) ListCrossBudgets(ctx context.Context, status string) ([]domain.FinCrossBudget, error) {
	return s.repo.ListCrossBudgets(ctx, status)
}
func (s *ERPFinanceEnterpriseService) CreateCrossBudget(ctx context.Context, in domain.FinCrossBudgetCreateInput, actor string) (*domain.FinCrossBudget, error) {
	if in.BudgetID <= 0 || in.FromLineID <= 0 || in.ToLineID <= 0 || in.FromLineID == in.ToLineID {
		return nil, fmt.Errorf("%w: anggaran, baris asal, dan baris tujuan harus berbeda & valid", domain.ErrInvalidInput)
	}
	if in.TransferAmount <= 0 || strings.TrimSpace(in.Reason) == "" {
		return nil, fmt.Errorf("%w: nominal transfer (> 0) dan alasan wajib diisi", domain.ErrInvalidInput)
	}
	return s.repo.CreateCrossBudget(ctx, in, actor)
}
func (s *ERPFinanceEnterpriseService) ApproveCrossBudget(ctx context.Context, id int64, actor string) (*domain.FinCrossBudget, error) {
	return s.repo.ApproveCrossBudget(ctx, id, actor)
}
func (s *ERPFinanceEnterpriseService) RejectCrossBudget(ctx context.Context, id int64, reason, actor string) (*domain.FinCrossBudget, error) {
	return s.repo.RejectCrossBudget(ctx, id, reason, actor)
}

func (s *ERPFinanceEnterpriseService) ListCFRules(ctx context.Context, method string) ([]domain.FinCFRule, error) {
	return s.repo.ListCFRules(ctx, method)
}
func (s *ERPFinanceEnterpriseService) UpsertCFRule(ctx context.Context, in domain.FinCFRuleInput, actor string) (*domain.FinCFRule, error) {
	in.LineLabel = strings.TrimSpace(in.LineLabel)
	in.AccountPrefix = strings.TrimSpace(in.AccountPrefix)
	if in.LineLabel == "" || in.AccountPrefix == "" {
		return nil, fmt.Errorf("%w: label dan account_prefix wajib diisi", domain.ErrInvalidInput)
	}
	in.Method = strings.ToUpper(strings.TrimSpace(in.Method))
	if in.Method != "INDIRECT" {
		in.Method = "DIRECT"
	}
	in.Section = strings.ToUpper(strings.TrimSpace(in.Section))
	switch in.Section {
	case "OPERATING", "INVESTING", "FINANCING":
	default:
		in.Section = "OPERATING"
	}
	if in.SignFactor != -1 {
		in.SignFactor = 1
	}
	return s.repo.UpsertCFRule(ctx, in, actor)
}
func (s *ERPFinanceEnterpriseService) DeleteCFRule(ctx context.Context, ruleID int64) error {
	return s.repo.DeleteCFRule(ctx, ruleID)
}
func (s *ERPFinanceEnterpriseService) GenerateCashFlowReport(ctx context.Context, entityID int64, year, month int, method string) (*domain.FinCashFlowReport, error) {
	if year <= 0 {
		year = time.Now().Year()
	}
	method = strings.ToUpper(strings.TrimSpace(method))
	if method != "INDIRECT" {
		method = "DIRECT"
	}
	return s.repo.GenerateCashFlowReport(ctx, entityID, year, month, method)
}

func (s *ERPFinanceEnterpriseService) ListRosettaGroups(ctx context.Context) ([]domain.FinRosettaGroup, error) {
	return s.repo.ListRosettaGroups(ctx)
}
func (s *ERPFinanceEnterpriseService) UpsertRosettaGroup(ctx context.Context, in domain.FinRosettaGroupInput) (*domain.FinRosettaGroup, error) {
	in.GroupCode = strings.ToUpper(strings.TrimSpace(in.GroupCode))
	in.GroupName = strings.TrimSpace(in.GroupName)
	if in.GroupCode == "" || in.GroupName == "" {
		return nil, fmt.Errorf("%w: group_code dan group_name wajib diisi", domain.ErrInvalidInput)
	}
	if in.DefaultSign != -1 {
		in.DefaultSign = 1
	}
	return s.repo.UpsertRosettaGroup(ctx, in)
}
func (s *ERPFinanceEnterpriseService) AddRosettaRule(ctx context.Context, in domain.FinRosettaRuleInput) (*domain.FinRosettaRule, error) {
	in.AccountPrefix = strings.TrimSpace(in.AccountPrefix)
	if in.GroupID <= 0 || in.AccountPrefix == "" {
		return nil, fmt.Errorf("%w: group_id dan account_prefix wajib diisi", domain.ErrInvalidInput)
	}
	if in.SignFactor != -1 {
		in.SignFactor = 1
	}
	return s.repo.AddRosettaRule(ctx, in)
}
func (s *ERPFinanceEnterpriseService) GenerateRosettaReport(ctx context.Context, entityID int64, year, month int) (*domain.FinRosettaReport, error) {
	if year <= 0 {
		year = time.Now().Year()
	}
	return s.repo.GenerateRosettaReport(ctx, entityID, year, month)
}
