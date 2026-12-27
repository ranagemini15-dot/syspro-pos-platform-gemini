package service

import (
	"context"
	"encoding/csv"
	"fmt"
	"math"
	"regexp"
	"strconv"
	"strings"
	"time"

	"syspro-pos/backend/internal/domain"
)

type FinanceControllingRepository interface {
	ListBudgets(ctx context.Context, entityID *int64, year int) ([]domain.FinBudget, error)
	GetBudget(ctx context.Context, budgetID int64) (*domain.FinBudget, error)
	CreateBudget(ctx context.Context, in domain.FinBudgetCreateInput, actor string) (*domain.FinBudget, error)
	UpdateBudgetStatus(ctx context.Context, budgetID int64, status, actor string) (*domain.FinBudget, error)
	GetBudgetVarianceReport(ctx context.Context, budgetID int64) (*domain.FinBudgetVarianceReport, error)

	ListBankStatements(ctx context.Context, entityID *int64) ([]domain.FinBankStatement, error)
	GetBankStatement(ctx context.Context, statementID int64) (*domain.FinBankStatement, error)
	ImportBankStatement(ctx context.Context, in domain.FinBankStatementImportInput, actor string) (*domain.FinBankStatement, error)
	AutoReconcileBankStatement(ctx context.Context, statementID int64, actor string) (*domain.FinBankReconcileResult, error)
	ManualMatchStatementLine(ctx context.Context, stmtLineID int64, in domain.FinBankLineMatchInput, actor string) (*domain.FinBankStatementLine, error)

	ListInterCompanyTxs(ctx context.Context, status string) ([]domain.InterCompanyTx, error)
	CreateInterCompanyTx(ctx context.Context, in domain.InterCompanyCreateInput, actor string) (*domain.InterCompanyTx, error)
	SettleInterCompanyTx(ctx context.Context, intercoID int64, paidAmount float64, actor string) (*domain.InterCompanyTx, error)

	GetConsolidationReport(ctx context.Context, year, month int) (*domain.ConsolidationReport, error)
	GetTaxCenterSummary(ctx context.Context, filter domain.TaxCenterFilter) (*domain.TaxCenterSummary, error)
}

func round2Fin(v float64) float64 {
	return math.Round(v*100) / 100
}

// ComputeBudgetVariance returns variance (budget - actual), utilization percentage, and overBudget flag.
func ComputeBudgetVariance(budget, actual float64) (float64, float64, bool) {
	variance := round2Fin(budget - actual)
	util := 0.0
	if budget > 0 {
		util = round2Fin((actual / budget) * 100)
	} else if actual > 0 {
		util = 100
	}
	return variance, util, actual > budget && budget >= 0
}

// ComputeTaxNetPPN returns net PPN payable (positive = Kurang Bayar, negative = Lebih Bayar).
func ComputeTaxNetPPN(ppnOut, ppnIn float64) float64 {
	return round2Fin(ppnOut - ppnIn)
}

func parseFlexibleDate(s string) string {
	s = strings.TrimSpace(s)
	for _, layout := range []string{"2006-01-02", "02/01/2006", "2006/01/02", "02-01-2006", "060102"} {
		if t, err := time.Parse(layout, s); err == nil {
			return t.Format("2006-01-02")
		}
	}
	return ""
}

func parseMoneyToken(s string) float64 {
	s = strings.TrimSpace(s)
	s = strings.ReplaceAll(s, " ", "")
	if s == "" {
		return 0
	}
	// Handle European comma decimal if no dot present (e.g. MT940 "125000,50")
	if strings.Contains(s, ",") && !strings.Contains(s, ".") {
		parts := strings.Split(s, ",")
		if len(parts) == 2 && len(parts[1]) <= 2 {
			s = parts[0] + "." + parts[1]
		} else {
			s = strings.ReplaceAll(s, ",", "")
		}
	} else {
		s = strings.ReplaceAll(s, ",", "")
	}
	v, err := strconv.ParseFloat(s, 64)
	if err != nil {
		return 0
	}
	return round2Fin(math.Abs(v))
}

// ParseBankStatementCSV supports both:
//  1. date,direction,amount,reference,description
//  2. date,debit,credit,reference,description
func ParseBankStatementCSV(raw string) ([]domain.FinBankStatementLineInput, error) {
	raw = strings.TrimSpace(raw)
	if raw == "" {
		return nil, fmt.Errorf("%w: isi CSV rekening koran kosong", domain.ErrInvalidInput)
	}
	r := csv.NewReader(strings.NewReader(raw))
	r.FieldsPerRecord = -1
	r.TrimLeadingSpace = true
	records, err := r.ReadAll()
	if err != nil {
		return nil, fmt.Errorf("%w: format CSV tidak valid: %v", domain.ErrInvalidInput, err)
	}
	if len(records) == 0 {
		return nil, fmt.Errorf("%w: tidak ada baris CSV", domain.ErrInvalidInput)
	}

	startIdx := 0
	debitCreditMode := false
	first := records[0]
	if len(first) >= 3 {
		h0 := strings.ToLower(strings.TrimSpace(first[0]))
		h1 := strings.ToLower(strings.TrimSpace(first[1]))
		h2 := strings.ToLower(strings.TrimSpace(first[2]))
		if strings.Contains(h0, "date") || strings.Contains(h0, "tanggal") || strings.Contains(h0, "tgl") {
			startIdx = 1
			if strings.Contains(h1, "debit") || strings.Contains(h2, "credit") || strings.Contains(h2, "kredit") {
				debitCreditMode = true
			}
		} else if !strings.EqualFold(h1, "CREDIT") && !strings.EqualFold(h1, "DEBIT") && !strings.EqualFold(h1, "CR") && !strings.EqualFold(h1, "DR") && !strings.EqualFold(h1, "DB") {
			debitCreditMode = true
		}
	}

	out := []domain.FinBankStatementLineInput{}
	for _, rec := range records[startIdx:] {
		if len(rec) < 3 {
			continue
		}
		dt := parseFlexibleDate(rec[0])
		if dt == "" {
			continue
		}
		ref := ""
		desc := ""
		if len(rec) >= 4 {
			ref = strings.TrimSpace(rec[3])
		}
		if len(rec) >= 5 {
			desc = strings.TrimSpace(rec[4])
		}
		if debitCreditMode {
			debit := parseMoneyToken(rec[1])
			credit := parseMoneyToken(rec[2])
			if debit > 0 {
				out = append(out, domain.FinBankStatementLineInput{TxDate: dt, Direction: "DEBIT", Amount: debit, ReferenceNo: ref, Description: desc})
			} else if credit > 0 {
				out = append(out, domain.FinBankStatementLineInput{TxDate: dt, Direction: "CREDIT", Amount: credit, ReferenceNo: ref, Description: desc})
			}
			continue
		}
		dir := strings.ToUpper(strings.TrimSpace(rec[1]))
		if dir == "CR" || dir == "C" || dir == "KREDIT" {
			dir = "CREDIT"
		} else if dir == "DR" || dir == "DB" || dir == "D" || dir == "DEBET" {
			dir = "DEBIT"
		}
		amt := parseMoneyToken(rec[2])
		if (dir == "CREDIT" || dir == "DEBIT") && amt > 0 {
			out = append(out, domain.FinBankStatementLineInput{TxDate: dt, Direction: dir, Amount: amt, ReferenceNo: ref, Description: desc})
		}
	}
	if len(out) == 0 {
		return nil, fmt.Errorf("%w: tidak ada mutasi valid yang berhasil diparsing dari CSV", domain.ErrInvalidInput)
	}
	return out, nil
}

var mt940LineRe = regexp.MustCompile(`^:61:(\d{6})(\d{4})?(RC|RD|C|D)([0-9.,]+)(.*)$`)

// ParseBankStatementMT940 parses SWIFT MT940 :61: and :86: tags into statement lines.
func ParseBankStatementMT940(raw string) ([]domain.FinBankStatementLineInput, error) {
	lines := strings.Split(strings.ReplaceAll(raw, "\r\n", "\n"), "\n")
	out := []domain.FinBankStatementLineInput{}
	for _, ln := range lines {
		ln = strings.TrimSpace(ln)
		if m := mt940LineRe.FindStringSubmatch(ln); len(m) == 6 {
			txDate := parseFlexibleDate(m[1])
			if txDate == "" {
				txDate = time.Now().Format("2006-01-02")
			}
			dir := "CREDIT"
			if m[3] == "D" || m[3] == "RC" {
				dir = "DEBIT"
			}
			amt := parseMoneyToken(m[4])
			ref := strings.TrimSpace(m[5])
			if amt > 0 {
				out = append(out, domain.FinBankStatementLineInput{
					TxDate:      txDate,
					Direction:   dir,
					Amount:      amt,
					ReferenceNo: ref,
				})
			}
		} else if strings.HasPrefix(ln, ":86:") && len(out) > 0 {
			narrative := strings.TrimSpace(strings.TrimPrefix(ln, ":86:"))
			if out[len(out)-1].Description == "" {
				out[len(out)-1].Description = narrative
			} else {
				out[len(out)-1].Description += " " + narrative
			}
		}
	}
	if len(out) == 0 {
		return nil, fmt.Errorf("%w: tidak ditemukan baris :61: valid pada file MT940", domain.ErrInvalidInput)
	}
	return out, nil
}

// ScoreBankReconcileMatch scores a bank statement line against a GL cash/bank journal line.
// In double-entry bookkeeping for a bank ASSET account:
//   - Bank statement CREDIT (money in) matches GL DEBIT.
//   - Bank statement DEBIT (money out) matches GL CREDIT.
// Score >= 80 qualifies for auto-match.
func ScoreBankReconcileMatch(stmtDate, stmtDir string, stmtAmt float64, stmtRef, glDate string, glDebit, glCredit float64, glRef string) int {
	glAmt := glCredit
	if strings.EqualFold(stmtDir, "CREDIT") {
		glAmt = glDebit
	}
	if glAmt <= 0 || math.Abs(stmtAmt-glAmt) > 0.01 {
		return 0
	}
	score := 70
	stT, err1 := time.Parse("2006-01-02", strings.TrimSpace(stmtDate))
	glT, err2 := time.Parse("2006-01-02", strings.TrimSpace(glDate))
	if err1 == nil && err2 == nil {
		diff := math.Abs(stT.Sub(glT).Hours() / 24)
		if diff <= 3 {
			score += 20
		} else if diff <= 7 {
			score += 10
		}
	}
	sr := strings.ToLower(strings.TrimSpace(stmtRef))
	gr := strings.ToLower(strings.TrimSpace(glRef))
	if sr != "" && gr != "" && (strings.Contains(sr, gr) || strings.Contains(gr, sr)) {
		score += 10
	}
	return score
}

type FinanceControllingService struct {
	repo FinanceControllingRepository
}

func NewFinanceControllingService(repo FinanceControllingRepository) *FinanceControllingService {
	return &FinanceControllingService{repo: repo}
}

func (s *FinanceControllingService) ListBudgets(ctx context.Context, entityID *int64, year int) ([]domain.FinBudget, error) {
	return s.repo.ListBudgets(ctx, entityID, year)
}
func (s *FinanceControllingService) GetBudget(ctx context.Context, budgetID int64) (*domain.FinBudget, error) {
	return s.repo.GetBudget(ctx, budgetID)
}
func (s *FinanceControllingService) CreateBudget(ctx context.Context, in domain.FinBudgetCreateInput, actor string) (*domain.FinBudget, error) {
	if in.EntityID <= 0 {
		return nil, fmt.Errorf("%w: entity_id wajib diisi", domain.ErrInvalidInput)
	}
	if in.FiscalYear < 2000 || in.FiscalYear > 2100 {
		return nil, fmt.Errorf("%w: fiscal_year tidak valid", domain.ErrInvalidInput)
	}
	in.BudgetName = strings.TrimSpace(in.BudgetName)
	if in.BudgetName == "" {
		return nil, fmt.Errorf("%w: budget_name wajib diisi", domain.ErrInvalidInput)
	}
	if len(in.Lines) == 0 {
		return nil, fmt.Errorf("%w: minimal 1 baris akun anggaran", domain.ErrInvalidInput)
	}
	for _, l := range in.Lines {
		if l.AccountID <= 0 {
			return nil, fmt.Errorf("%w: account_id pada setiap baris anggaran wajib diisi", domain.ErrInvalidInput)
		}
	}
	return s.repo.CreateBudget(ctx, in, actor)
}
func (s *FinanceControllingService) UpdateBudgetStatus(ctx context.Context, budgetID int64, status, actor string) (*domain.FinBudget, error) {
	st := strings.ToUpper(strings.TrimSpace(status))
	switch st {
	case "DRAFT", "APPROVED", "LOCKED", "CANCELLED":
	default:
		return nil, fmt.Errorf("%w: status budget tidak valid", domain.ErrInvalidInput)
	}
	return s.repo.UpdateBudgetStatus(ctx, budgetID, st, actor)
}
func (s *FinanceControllingService) GetBudgetVarianceReport(ctx context.Context, budgetID int64) (*domain.FinBudgetVarianceReport, error) {
	return s.repo.GetBudgetVarianceReport(ctx, budgetID)
}

func (s *FinanceControllingService) ListBankStatements(ctx context.Context, entityID *int64) ([]domain.FinBankStatement, error) {
	return s.repo.ListBankStatements(ctx, entityID)
}
func (s *FinanceControllingService) GetBankStatement(ctx context.Context, statementID int64) (*domain.FinBankStatement, error) {
	return s.repo.GetBankStatement(ctx, statementID)
}
func (s *FinanceControllingService) ImportBankStatement(ctx context.Context, in domain.FinBankStatementImportInput, actor string) (*domain.FinBankStatement, error) {
	if in.EntityID <= 0 || in.CashAccountID <= 0 {
		return nil, fmt.Errorf("%w: entity_id dan cash_account_id wajib diisi", domain.ErrInvalidInput)
	}
	in.SourceFormat = strings.ToUpper(strings.TrimSpace(in.SourceFormat))
	if in.SourceFormat == "" {
		in.SourceFormat = "CSV"
	}
	if len(in.Lines) == 0 && strings.TrimSpace(in.RawContent) != "" {
		var parsed []domain.FinBankStatementLineInput
		var err error
		if in.SourceFormat == "MT940" {
			parsed, err = ParseBankStatementMT940(in.RawContent)
		} else {
			parsed, err = ParseBankStatementCSV(in.RawContent)
		}
		if err != nil {
			return nil, err
		}
		in.Lines = parsed
	}
	if len(in.Lines) == 0 {
		return nil, fmt.Errorf("%w: tidak ada mutasi rekening koran untuk diimpor", domain.ErrInvalidInput)
	}
	if strings.TrimSpace(in.StatementDate) == "" {
		in.StatementDate = time.Now().Format("2006-01-02")
	}
	return s.repo.ImportBankStatement(ctx, in, actor)
}
func (s *FinanceControllingService) AutoReconcileBankStatement(ctx context.Context, statementID int64, actor string) (*domain.FinBankReconcileResult, error) {
	return s.repo.AutoReconcileBankStatement(ctx, statementID, actor)
}
func (s *FinanceControllingService) ManualMatchStatementLine(ctx context.Context, stmtLineID int64, in domain.FinBankLineMatchInput, actor string) (*domain.FinBankStatementLine, error) {
	in.MatchStatus = strings.ToUpper(strings.TrimSpace(in.MatchStatus))
	switch in.MatchStatus {
	case "MANUAL_MATCHED", "IGNORED", "UNMATCHED":
	default:
		return nil, fmt.Errorf("%w: match_status tidak valid", domain.ErrInvalidInput)
	}
	return s.repo.ManualMatchStatementLine(ctx, stmtLineID, in, actor)
}

func (s *FinanceControllingService) ListInterCompanyTxs(ctx context.Context, status string) ([]domain.InterCompanyTx, error) {
	return s.repo.ListInterCompanyTxs(ctx, status)
}
func (s *FinanceControllingService) CreateInterCompanyTx(ctx context.Context, in domain.InterCompanyCreateInput, actor string) (*domain.InterCompanyTx, error) {
	if in.SellerEntityID <= 0 || in.BuyerEntityID <= 0 {
		return nil, fmt.Errorf("%w: seller_entity_id dan buyer_entity_id wajib diisi", domain.ErrInvalidInput)
	}
	if in.SellerEntityID == in.BuyerEntityID {
		return nil, fmt.Errorf("%w: entitas penjual dan pembeli harus berbeda", domain.ErrInvalidInput)
	}
	if in.SubtotalAmount <= 0 {
		return nil, fmt.Errorf("%w: subtotal_amount harus lebih dari 0", domain.ErrInvalidInput)
	}
	if strings.TrimSpace(in.TxDate) == "" {
		in.TxDate = time.Now().Format("2006-01-02")
	}
	return s.repo.CreateInterCompanyTx(ctx, in, actor)
}
func (s *FinanceControllingService) SettleInterCompanyTx(ctx context.Context, intercoID int64, paidAmount float64, actor string) (*domain.InterCompanyTx, error) {
	if intercoID <= 0 || paidAmount <= 0 {
		return nil, fmt.Errorf("%w: interco_id dan paid_amount harus valid", domain.ErrInvalidInput)
	}
	return s.repo.SettleInterCompanyTx(ctx, intercoID, paidAmount, actor)
}
func (s *FinanceControllingService) GetConsolidationReport(ctx context.Context, year, month int) (*domain.ConsolidationReport, error) {
	if year < 2000 || year > 2100 {
		year = time.Now().Year()
	}
	return s.repo.GetConsolidationReport(ctx, year, month)
}
func (s *FinanceControllingService) GetTaxCenterSummary(ctx context.Context, filter domain.TaxCenterFilter) (*domain.TaxCenterSummary, error) {
	if filter.Year < 2000 || filter.Year > 2100 {
		filter.Year = time.Now().Year()
	}
	return s.repo.GetTaxCenterSummary(ctx, filter)
}
