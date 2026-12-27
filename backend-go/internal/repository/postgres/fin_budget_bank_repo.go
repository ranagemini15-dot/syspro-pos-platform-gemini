package postgres

import (
	"context"
	"errors"
	"fmt"
	"strconv"
	"strings"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"

	"syspro-pos/backend/internal/database"
	"syspro-pos/backend/internal/domain"
	"syspro-pos/backend/internal/service"
)

type FinanceControllingRepository struct {
	db *pgxpool.Pool
}

func NewFinanceControllingRepository(db *pgxpool.Pool) *FinanceControllingRepository {
	return &FinanceControllingRepository{db: db}
}

func (r *FinanceControllingRepository) ListBudgets(ctx context.Context, entityID *int64, year int) ([]domain.FinBudget, error) {
	tenantID := domain.EffectiveTenantFilter(ctx)
	where := []string{"1=1"}
	args := []any{}
	if tenantID != nil {
		args = append(args, *tenantID)
		where = append(where, "b.tenant_id = $"+strconv.Itoa(len(args)))
	}
	if entityID != nil && *entityID > 0 {
		args = append(args, *entityID)
		where = append(where, "b.entity_id = $"+strconv.Itoa(len(args)))
	}
	if year > 0 {
		args = append(args, year)
		where = append(where, "b.fiscal_year = $"+strconv.Itoa(len(args)))
	}
	rows, err := r.db.Query(ctx, `
		SELECT b.budget_id, b.budget_no, b.tenant_id, b.entity_id, COALESCE(e.entity_name,''),
		       b.fiscal_year::int, b.budget_name, b.cost_center, b.status, b.enforce_hard_limit,
		       b.total_budget::float8, COALESCE(b.notes,''), COALESCE(b.approved_by,''), b.approved_at,
		       COALESCE(b.created_by,''), b.created_at, b.updated_at,
		       (SELECT COUNT(*) FROM public.t_fin_budget_line l WHERE l.budget_id = b.budget_id)::int
		FROM public.t_fin_budget b
		LEFT JOIN public.t_org_entity e ON e.entity_id = b.entity_id
		WHERE `+strings.Join(where, " AND ")+`
		ORDER BY b.fiscal_year DESC, b.created_at DESC
		LIMIT 100`, args...)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	out := []domain.FinBudget{}
	for rows.Next() {
		var x domain.FinBudget
		if err := rows.Scan(
			&x.BudgetID, &x.BudgetNo, &x.TenantID, &x.EntityID, &x.EntityName,
			&x.FiscalYear, &x.BudgetName, &x.CostCenter, &x.Status, &x.EnforceHardLimit,
			&x.TotalBudget, &x.Notes, &x.ApprovedBy, &x.ApprovedAt,
			&x.CreatedBy, &x.CreatedAt, &x.UpdatedAt, &x.LineCount,
		); err != nil {
			return nil, err
		}
		out = append(out, x)
	}
	return out, rows.Err()
}

func (r *FinanceControllingRepository) GetBudget(ctx context.Context, budgetID int64) (*domain.FinBudget, error) {
	tenantID := domain.EffectiveTenantFilter(ctx)
	where := "b.budget_id = $1"
	args := []any{budgetID}
	if tenantID != nil {
		args = append(args, *tenantID)
		where += " AND b.tenant_id = $2"
	}
	var x domain.FinBudget
	err := r.db.QueryRow(ctx, `
		SELECT b.budget_id, b.budget_no, b.tenant_id, b.entity_id, COALESCE(e.entity_name,''),
		       b.fiscal_year::int, b.budget_name, b.cost_center, b.status, b.enforce_hard_limit,
		       b.total_budget::float8, COALESCE(b.notes,''), COALESCE(b.approved_by,''), b.approved_at,
		       COALESCE(b.created_by,''), b.created_at, b.updated_at
		FROM public.t_fin_budget b
		LEFT JOIN public.t_org_entity e ON e.entity_id = b.entity_id
		WHERE `+where, args...).Scan(
		&x.BudgetID, &x.BudgetNo, &x.TenantID, &x.EntityID, &x.EntityName,
		&x.FiscalYear, &x.BudgetName, &x.CostCenter, &x.Status, &x.EnforceHardLimit,
		&x.TotalBudget, &x.Notes, &x.ApprovedBy, &x.ApprovedAt,
		&x.CreatedBy, &x.CreatedAt, &x.UpdatedAt,
	)
	if errors.Is(err, pgx.ErrNoRows) {
		return nil, domain.ErrNotFound
	}
	if err != nil {
		return nil, err
	}
	rows, err := r.db.Query(ctx, `
		SELECT line_id, budget_id, account_id, account_code, account_name, cost_center,
		       m01::float8, m02::float8, m03::float8, m04::float8, m05::float8, m06::float8,
		       m07::float8, m08::float8, m09::float8, m10::float8, m11::float8, m12::float8, annual_total::float8
		FROM public.t_fin_budget_line
		WHERE budget_id = $1
		ORDER BY account_code ASC`, budgetID)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	x.Lines = []domain.FinBudgetLine{}
	for rows.Next() {
		var l domain.FinBudgetLine
		if err := rows.Scan(
			&l.LineID, &l.BudgetID, &l.AccountID, &l.AccountCode, &l.AccountName, &l.CostCenter,
			&l.M01, &l.M02, &l.M03, &l.M04, &l.M05, &l.M06,
			&l.M07, &l.M08, &l.M09, &l.M10, &l.M11, &l.M12, &l.AnnualTotal,
		); err != nil {
			return nil, err
		}
		x.Lines = append(x.Lines, l)
	}
	x.LineCount = len(x.Lines)
	return &x, rows.Err()
}

func (r *FinanceControllingRepository) CreateBudget(ctx context.Context, in domain.FinBudgetCreateInput, actor string) (*domain.FinBudget, error) {
	var tenantID int64 = 1
	if t := domain.EffectiveTenantWriteID(ctx); t != nil && *t > 0 {
		tenantID = *t
	}
	var budgetID int64
	err := database.WithTx(ctx, r.db, pgx.TxOptions{}, func(tx pgx.Tx) error {
		budgetNo, err := nextERPDocNo(ctx, tx, tenantID, "BUD", "BUD")
		if err != nil {
			return err
		}
		total := 0.0
		type preparedLine struct {
			l      domain.FinBudgetLineInput
			code   string
			name   string
			months [12]float64
			annual float64
		}
		prep := make([]preparedLine, 0, len(in.Lines))
		for _, l := range in.Lines {
			var code, name string
			if err := tx.QueryRow(ctx, `SELECT account_code, account_name FROM public.t_acc_coa WHERE account_id = $1 AND entity_id = $2`, l.AccountID, in.EntityID).Scan(&code, &name); err != nil {
				return fmt.Errorf("%w: akun COA #%d tidak ditemukan pada entity ini", domain.ErrInvalidInput, l.AccountID)
			}
			ms := [12]float64{l.M01, l.M02, l.M03, l.M04, l.M05, l.M06, l.M07, l.M08, l.M09, l.M10, l.M11, l.M12}
			sumM := 0.0
			for _, v := range ms {
				sumM += v
			}
			if sumM == 0 && l.AnnualTotal > 0 {
				each := round2O2C(l.AnnualTotal / 12.0)
				acc := 0.0
				for i := 0; i < 11; i++ {
					ms[i] = each
					acc += each
				}
				ms[11] = round2O2C(l.AnnualTotal - acc)
				sumM = l.AnnualTotal
			}
			annual := round2O2C(sumM)
			total += annual
			prep = append(prep, preparedLine{l: l, code: code, name: name, months: ms, annual: annual})
		}
		total = round2O2C(total)

		if err := tx.QueryRow(ctx, `
			INSERT INTO public.t_fin_budget (
				budget_no, tenant_id, entity_id, fiscal_year, budget_name, cost_center,
				status, enforce_hard_limit, total_budget, notes, created_by
			)
			VALUES ($1,$2,$3,$4,$5,$6,'DRAFT',$7,$8,NULLIF($9,''),$10)
			RETURNING budget_id`,
			budgetNo, tenantID, in.EntityID, in.FiscalYear, in.BudgetName, strings.TrimSpace(in.CostCenter),
			in.EnforceHardLimit, total, strings.TrimSpace(in.Notes), actor,
		).Scan(&budgetID); err != nil {
			return err
		}
		for _, p := range prep {
			cc := strings.TrimSpace(p.l.CostCenter)
			if cc == "" {
				cc = strings.TrimSpace(in.CostCenter)
			}
			if _, err := tx.Exec(ctx, `
				INSERT INTO public.t_fin_budget_line (
					budget_id, account_id, account_code, account_name, cost_center,
					m01, m02, m03, m04, m05, m06, m07, m08, m09, m10, m11, m12, annual_total
				)
				VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18)`,
				budgetID, p.l.AccountID, p.code, p.name, cc,
				p.months[0], p.months[1], p.months[2], p.months[3], p.months[4], p.months[5],
				p.months[6], p.months[7], p.months[8], p.months[9], p.months[10], p.months[11], p.annual,
			); err != nil {
				return err
			}
		}
		return nil
	})
	if err != nil {
		return nil, err
	}
	return r.GetBudget(ctx, budgetID)
}

func (r *FinanceControllingRepository) UpdateBudgetStatus(ctx context.Context, budgetID int64, status, actor string) (*domain.FinBudget, error) {
	tenantID := domain.EffectiveTenantFilter(ctx)
	args := []any{budgetID, status, actor}
	where := "budget_id = $1"
	if tenantID != nil {
		args = append(args, *tenantID)
		where += " AND tenant_id = $4"
	}
	ct, err := r.db.Exec(ctx, `
		UPDATE public.t_fin_budget
		SET status = $2,
		    approved_by = CASE WHEN $2 IN ('APPROVED','LOCKED') THEN COALESCE(NULLIF(approved_by,''), $3) ELSE approved_by END,
		    approved_at = CASE WHEN $2 IN ('APPROVED','LOCKED') THEN COALESCE(approved_at, NOW()) ELSE approved_at END,
		    updated_at = NOW()
		WHERE `+where, args...)
	if err != nil {
		return nil, err
	}
	if ct.RowsAffected() == 0 {
		return nil, domain.ErrNotFound
	}
	return r.GetBudget(ctx, budgetID)
}

func (r *FinanceControllingRepository) GetBudgetVarianceReport(ctx context.Context, budgetID int64) (*domain.FinBudgetVarianceReport, error) {
	b, err := r.GetBudget(ctx, budgetID)
	if err != nil {
		return nil, err
	}
	rep := &domain.FinBudgetVarianceReport{
		BudgetID:    b.BudgetID,
		BudgetNo:    b.BudgetNo,
		BudgetName:  b.BudgetName,
		EntityID:    b.EntityID,
		EntityName:  b.EntityName,
		FiscalYear:  b.FiscalYear,
		TotalBudget: b.TotalBudget,
		Rows:        []domain.FinBudgetVarianceRow{},
	}
	for _, l := range b.Lines {
		var accType, normalBal string
		_ = r.db.QueryRow(ctx, `SELECT account_type, normal_balance FROM public.t_acc_coa WHERE account_id = $1`, l.AccountID).Scan(&accType, &normalBal)
		var sumD, sumC float64
		_ = r.db.QueryRow(ctx, `
			SELECT COALESCE(SUM(jl.debit), 0)::float8, COALESCE(SUM(jl.credit), 0)::float8
			FROM public.t_acc_journal_line jl
			JOIN public.t_acc_journal_entry je ON je.journal_id = jl.journal_id
			WHERE je.entity_id = $1
			  AND je.status = 'POSTED'
			  AND EXTRACT(YEAR FROM je.journal_date)::int = $2
			  AND jl.account_id = $3
			  AND ($4 = '' OR COALESCE(jl.cost_center,'') = $4)`,
			b.EntityID, b.FiscalYear, l.AccountID, strings.TrimSpace(l.CostCenter),
		).Scan(&sumD, &sumC)
		actual := round2O2C(sumD - sumC)
		if normalBal == "CREDIT" {
			actual = round2O2C(sumC - sumD)
		}
		if actual < 0 {
			actual = 0
		}
		variance, utilPct, over := service.ComputeBudgetVariance(l.AnnualTotal, actual)
		rep.TotalActual += actual
		rep.Rows = append(rep.Rows, domain.FinBudgetVarianceRow{
			AccountID:   l.AccountID,
			AccountCode: l.AccountCode,
			AccountName: l.AccountName,
			AccountType: accType,
			CostCenter:  l.CostCenter,
			BudgetTotal: l.AnnualTotal,
			ActualTotal: actual,
			Variance:    variance,
			UtilPct:     utilPct,
			OverBudget:  over,
		})
	}
	rep.TotalActual = round2O2C(rep.TotalActual)
	rep.TotalVar = round2O2C(rep.TotalBudget - rep.TotalActual)
	return rep, nil
}

// ============================================================================
// BANK STATEMENTS & AUTO-RECONCILE
// ============================================================================

func (r *FinanceControllingRepository) ListBankStatements(ctx context.Context, entityID *int64) ([]domain.FinBankStatement, error) {
	tenantID := domain.EffectiveTenantFilter(ctx)
	where := []string{"1=1"}
	args := []any{}
	if tenantID != nil {
		args = append(args, *tenantID)
		where = append(where, "s.tenant_id = $"+strconv.Itoa(len(args)))
	}
	if entityID != nil && *entityID > 0 {
		args = append(args, *entityID)
		where = append(where, "s.entity_id = $"+strconv.Itoa(len(args)))
	}
	rows, err := r.db.Query(ctx, `
		SELECT s.statement_id, s.statement_no, s.tenant_id, s.entity_id, COALESCE(e.entity_name,''),
		       s.cash_account_id, COALESCE(c.account_code,''), COALESCE(c.account_name,''),
		       s.source_format, TO_CHAR(s.statement_date,'YYYY-MM-DD'),
		       s.opening_balance::float8, s.closing_balance::float8, s.total_lines, s.matched_lines,
		       s.status, COALESCE(s.notes,''), COALESCE(s.imported_by,''), s.created_at, s.updated_at
		FROM public.t_fin_bank_statement s
		LEFT JOIN public.t_org_entity e ON e.entity_id = s.entity_id
		LEFT JOIN public.t_acc_coa c ON c.account_id = s.cash_account_id
		WHERE `+strings.Join(where, " AND ")+`
		ORDER BY s.statement_date DESC, s.statement_id DESC
		LIMIT 100`, args...)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	out := []domain.FinBankStatement{}
	for rows.Next() {
		var x domain.FinBankStatement
		if err := rows.Scan(
			&x.StatementID, &x.StatementNo, &x.TenantID, &x.EntityID, &x.EntityName,
			&x.CashAccountID, &x.AccountCode, &x.AccountName,
			&x.SourceFormat, &x.StatementDate, &x.OpeningBalance, &x.ClosingBalance,
			&x.TotalLines, &x.MatchedLines, &x.Status, &x.Notes, &x.ImportedBy, &x.CreatedAt, &x.UpdatedAt,
		); err != nil {
			return nil, err
		}
		out = append(out, x)
	}
	return out, rows.Err()
}

func (r *FinanceControllingRepository) GetBankStatement(ctx context.Context, statementID int64) (*domain.FinBankStatement, error) {
	tenantID := domain.EffectiveTenantFilter(ctx)
	where := "s.statement_id = $1"
	args := []any{statementID}
	if tenantID != nil {
		args = append(args, *tenantID)
		where += " AND s.tenant_id = $2"
	}
	var x domain.FinBankStatement
	err := r.db.QueryRow(ctx, `
		SELECT s.statement_id, s.statement_no, s.tenant_id, s.entity_id, COALESCE(e.entity_name,''),
		       s.cash_account_id, COALESCE(c.account_code,''), COALESCE(c.account_name,''),
		       s.source_format, TO_CHAR(s.statement_date,'YYYY-MM-DD'),
		       s.opening_balance::float8, s.closing_balance::float8, s.total_lines, s.matched_lines,
		       s.status, COALESCE(s.notes,''), COALESCE(s.imported_by,''), s.created_at, s.updated_at
		FROM public.t_fin_bank_statement s
		LEFT JOIN public.t_org_entity e ON e.entity_id = s.entity_id
		LEFT JOIN public.t_acc_coa c ON c.account_id = s.cash_account_id
		WHERE `+where, args...).Scan(
		&x.StatementID, &x.StatementNo, &x.TenantID, &x.EntityID, &x.EntityName,
		&x.CashAccountID, &x.AccountCode, &x.AccountName,
		&x.SourceFormat, &x.StatementDate, &x.OpeningBalance, &x.ClosingBalance,
		&x.TotalLines, &x.MatchedLines, &x.Status, &x.Notes, &x.ImportedBy, &x.CreatedAt, &x.UpdatedAt,
	)
	if errors.Is(err, pgx.ErrNoRows) {
		return nil, domain.ErrNotFound
	}
	if err != nil {
		return nil, err
	}
	rows, err := r.db.Query(ctx, `
		SELECT stmt_line_id, statement_id, line_no, TO_CHAR(tx_date,'YYYY-MM-DD'),
		       COALESCE(TO_CHAR(value_date,'YYYY-MM-DD'),''), direction, amount::float8,
		       reference_no, description, match_status, matched_journal_line_id, match_score,
		       COALESCE(matched_by,''), matched_at
		FROM public.t_fin_bank_statement_line
		WHERE statement_id = $1
		ORDER BY line_no ASC`, statementID)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	x.Lines = []domain.FinBankStatementLine{}
	for rows.Next() {
		var l domain.FinBankStatementLine
		if err := rows.Scan(
			&l.StmtLineID, &l.StatementID, &l.LineNo, &l.TxDate, &l.ValueDate,
			&l.Direction, &l.Amount, &l.ReferenceNo, &l.Description,
			&l.MatchStatus, &l.MatchedJournalLineID, &l.MatchScore, &l.MatchedBy, &l.MatchedAt,
		); err != nil {
			return nil, err
		}
		x.Lines = append(x.Lines, l)
	}
	return &x, rows.Err()
}

func (r *FinanceControllingRepository) ImportBankStatement(ctx context.Context, in domain.FinBankStatementImportInput, actor string) (*domain.FinBankStatement, error) {
	var tenantID int64 = 1
	if t := domain.EffectiveTenantWriteID(ctx); t != nil && *t > 0 {
		tenantID = *t
	}
	var stmtID int64
	err := database.WithTx(ctx, r.db, pgx.TxOptions{}, func(tx pgx.Tx) error {
		stmtNo, err := nextERPDocNo(ctx, tx, tenantID, "BST", "BST")
		if err != nil {
			return err
		}
		if err := tx.QueryRow(ctx, `
			INSERT INTO public.t_fin_bank_statement (
				statement_no, tenant_id, entity_id, cash_account_id, source_format, statement_date,
				opening_balance, closing_balance, total_lines, matched_lines, status, notes, imported_by
			)
			VALUES ($1,$2,$3,$4,$5,$6::date,$7,$8,$9,0,'IMPORTED',NULLIF($10,''),$11)
			RETURNING statement_id`,
			stmtNo, tenantID, in.EntityID, in.CashAccountID, in.SourceFormat, in.StatementDate,
			in.OpeningBalance, in.ClosingBalance, len(in.Lines), strings.TrimSpace(in.Notes), actor,
		).Scan(&stmtID); err != nil {
			return err
		}
		for i, l := range in.Lines {
			var valDate any
			if strings.TrimSpace(l.ValueDate) != "" {
				valDate = strings.TrimSpace(l.ValueDate)
			}
			if _, err := tx.Exec(ctx, `
				INSERT INTO public.t_fin_bank_statement_line (
					statement_id, line_no, tx_date, value_date, direction, amount, reference_no, description, match_status
				)
				VALUES ($1,$2,$3::date,$4::date,$5,$6,$7,$8,'UNMATCHED')`,
				stmtID, i+1, l.TxDate, valDate, strings.ToUpper(strings.TrimSpace(l.Direction)), l.Amount,
				strings.TrimSpace(l.ReferenceNo), strings.TrimSpace(l.Description),
			); err != nil {
				return err
			}
		}
		return nil
	})
	if err != nil {
		return nil, err
	}
	return r.GetBankStatement(ctx, stmtID)
}

func (r *FinanceControllingRepository) AutoReconcileBankStatement(ctx context.Context, statementID int64, actor string) (*domain.FinBankReconcileResult, error) {
	tenantID := domain.EffectiveTenantFilter(ctx)
	var out domain.FinBankReconcileResult
	err := database.WithTx(ctx, r.db, pgx.TxOptions{}, func(tx pgx.Tx) error {
		where := "statement_id = $1"
		args := []any{statementID}
		if tenantID != nil {
			args = append(args, *tenantID)
			where += " AND tenant_id = $2"
		}
		var entID, cashAccID int64
		var totalLines int
		if err := tx.QueryRow(ctx, `SELECT entity_id, cash_account_id, total_lines FROM public.t_fin_bank_statement WHERE `+where+` FOR UPDATE`, args...).Scan(&entID, &cashAccID, &totalLines); err != nil {
			if errors.Is(err, pgx.ErrNoRows) {
				return domain.ErrNotFound
			}
			return err
		}

		// Load unmatched statement lines
		type sLine struct {
			id      int64
			txDate  string
			dir     string
			amt     float64
			ref     string
		}
		sRows, err := tx.Query(ctx, `
			SELECT stmt_line_id, TO_CHAR(tx_date,'YYYY-MM-DD'), direction, amount::float8, reference_no
			FROM public.t_fin_bank_statement_line
			WHERE statement_id = $1 AND match_status = 'UNMATCHED'
			ORDER BY line_no ASC`, statementID)
		if err != nil {
			return err
		}
		var stmtLines []sLine
		for sRows.Next() {
			var sl sLine
			if err := sRows.Scan(&sl.id, &sl.txDate, &sl.dir, &sl.amt, &sl.ref); err != nil {
				sRows.Close()
				return err
			}
			stmtLines = append(stmtLines, sl)
		}
		sRows.Close()

		// Load candidate unreconciled GL journal lines
		type glLine struct {
			id     int64
			date   string
			debit  float64
			credit float64
			ref    string
			used   bool
		}
		gRows, err := tx.Query(ctx, `
			SELECT jl.line_id, TO_CHAR(je.journal_date,'YYYY-MM-DD'), jl.debit::float8, jl.credit::float8,
			       COALESCE(je.source_doc_no, je.journal_no, '')
			FROM public.t_acc_journal_line jl
			JOIN public.t_acc_journal_entry je ON je.journal_id = jl.journal_id
			WHERE je.entity_id = $1 AND je.status = 'POSTED'
			  AND jl.account_id = $2 AND COALESCE(jl.is_reconciled, FALSE) = FALSE
			ORDER BY je.journal_date ASC, jl.line_id ASC
			LIMIT 1000`, entID, cashAccID)
		if err != nil {
			return err
		}
		var glLines []glLine
		for gRows.Next() {
			var gl glLine
			if err := gRows.Scan(&gl.id, &gl.date, &gl.debit, &gl.credit, &gl.ref); err != nil {
				gRows.Close()
				return err
			}
			glLines = append(glLines, gl)
		}
		gRows.Close()

		matchedNow := 0
		for _, sl := range stmtLines {
			bestIdx := -1
			bestScore := 0
			for i := range glLines {
				if glLines[i].used {
					continue
				}
				sc := service.ScoreBankReconcileMatch(sl.txDate, sl.dir, sl.amt, sl.ref, glLines[i].date, glLines[i].debit, glLines[i].credit, glLines[i].ref)
				if sc > bestScore {
					bestScore = sc
					bestIdx = i
				}
			}
			if bestIdx >= 0 && bestScore >= 80 {
				glLines[bestIdx].used = true
				glID := glLines[bestIdx].id
				if _, err := tx.Exec(ctx, `
					UPDATE public.t_fin_bank_statement_line
					SET match_status = 'AUTO_MATCHED', matched_journal_line_id = $2, match_score = $3, matched_by = $4, matched_at = NOW()
					WHERE stmt_line_id = $1`, sl.id, glID, bestScore, actor); err != nil {
					return err
				}
				if _, err := tx.Exec(ctx, `UPDATE public.t_acc_journal_line SET is_reconciled = TRUE WHERE line_id = $1`, glID); err != nil {
					return err
				}
				matchedNow++
			}
		}

		var totalMatched int
		_ = tx.QueryRow(ctx, `SELECT COUNT(*)::int FROM public.t_fin_bank_statement_line WHERE statement_id = $1 AND match_status IN ('AUTO_MATCHED','MANUAL_MATCHED','IGNORED')`, statementID).Scan(&totalMatched)
		status := "RECONCILING"
		if totalMatched >= totalLines && totalLines > 0 {
			status = "RECONCILED"
		}
		_, err = tx.Exec(ctx, `UPDATE public.t_fin_bank_statement SET matched_lines = $2, status = $3, updated_at = NOW() WHERE statement_id = $1`, statementID, totalMatched, status)
		out = domain.FinBankReconcileResult{
			StatementID:  statementID,
			MatchedCount: matchedNow,
			TotalMatched: totalMatched,
			TotalLines:   totalLines,
			Status:       status,
		}
		return err
	})
	if err != nil {
		return nil, err
	}
	return &out, nil
}

func (r *FinanceControllingRepository) ManualMatchStatementLine(ctx context.Context, stmtLineID int64, in domain.FinBankLineMatchInput, actor string) (*domain.FinBankStatementLine, error) {
	tenantID := domain.EffectiveTenantFilter(ctx)
	var out domain.FinBankStatementLine
	err := database.WithTx(ctx, r.db, pgx.TxOptions{}, func(tx pgx.Tx) error {
		var stmtID int64
		var sTenant int64
		if err := tx.QueryRow(ctx, `
			SELECT sl.statement_id, s.tenant_id
			FROM public.t_fin_bank_statement_line sl
			JOIN public.t_fin_bank_statement s ON s.statement_id = sl.statement_id
			WHERE sl.stmt_line_id = $1`, stmtLineID).Scan(&stmtID, &sTenant); err != nil {
			if errors.Is(err, pgx.ErrNoRows) {
				return domain.ErrNotFound
			}
			return err
		}
		if tenantID != nil && sTenant != *tenantID {
			return domain.ErrNotFound
		}
		if err := tx.QueryRow(ctx, `
			UPDATE public.t_fin_bank_statement_line
			SET match_status = $2,
			    matched_journal_line_id = $3,
			    match_score = CASE WHEN $2 = 'MANUAL_MATCHED' THEN 100 ELSE 0 END,
			    matched_by = $4,
			    matched_at = CASE WHEN $2 = 'UNMATCHED' THEN NULL ELSE NOW() END
			WHERE stmt_line_id = $1
			RETURNING stmt_line_id, statement_id, line_no, TO_CHAR(tx_date,'YYYY-MM-DD'),
			          direction, amount::float8, reference_no, description, match_status,
			          matched_journal_line_id, match_score, COALESCE(matched_by,''), matched_at`,
			stmtLineID, in.MatchStatus, in.MatchedJournalLineID, actor,
		).Scan(
			&out.StmtLineID, &out.StatementID, &out.LineNo, &out.TxDate,
			&out.Direction, &out.Amount, &out.ReferenceNo, &out.Description,
			&out.MatchStatus, &out.MatchedJournalLineID, &out.MatchScore, &out.MatchedBy, &out.MatchedAt,
		); err != nil {
			return err
		}
		var totalMatched, totalLines int
		_ = tx.QueryRow(ctx, `SELECT COUNT(*)::int FROM public.t_fin_bank_statement_line WHERE statement_id = $1 AND match_status IN ('AUTO_MATCHED','MANUAL_MATCHED','IGNORED')`, stmtID).Scan(&totalMatched)
		_ = tx.QueryRow(ctx, `SELECT total_lines FROM public.t_fin_bank_statement WHERE statement_id = $1`, stmtID).Scan(&totalLines)
		st := "RECONCILING"
		if totalMatched >= totalLines && totalLines > 0 {
			st = "RECONCILED"
		}
		_, err := tx.Exec(ctx, `UPDATE public.t_fin_bank_statement SET matched_lines = $2, status = $3, updated_at = NOW() WHERE statement_id = $1`, stmtID, totalMatched, st)
		return err
	})
	if err != nil {
		return nil, err
	}
	return &out, nil
}
