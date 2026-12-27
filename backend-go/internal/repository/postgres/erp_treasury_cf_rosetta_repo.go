package postgres

import (
	"context"
	"fmt"
	"math"
	"strings"
	"time"

	"github.com/jackc/pgx/v5"

	"syspro-pos/backend/internal/database"
	"syspro-pos/backend/internal/domain"
	"syspro-pos/backend/internal/service"
)

// ============================================================================
// TREASURY CASH ADVANCE (BON SEMENTARA / PETTY CASH / DROPPING)
// ============================================================================

func (r *ERPFinanceEnterpriseRepository) ListCashAdvances(ctx context.Context, status string) ([]domain.FinCashAdvance, error) {
	where := []string{"tenant_id=$1"}
	args := []any{dnaTenantWriteID(ctx)}
	if st := strings.ToUpper(strings.TrimSpace(status)); st != "" {
		args = append(args, st)
		where = append(where, fmt.Sprintf("status=$%d", len(args)))
	}
	rows, err := r.db.Query(ctx, `
		SELECT adv_id, adv_no, entity_id, adv_type, TO_CHAR(request_date,'YYYY-MM-DD'), holder_name, department, purpose,
		       amount_requested::float8, amount_disbursed::float8, amount_realized::float8, amount_refunded::float8,
		       disbursed_at, settled_at, disburse_journal_id, settle_journal_id, status,
		       COALESCE(approved_by,''), COALESCE(notes,''), COALESCE(created_by,''), created_at
		FROM public.t_fin_cash_advance WHERE `+strings.Join(where, " AND ")+` ORDER BY adv_id DESC LIMIT 150`, args...)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	out := make([]domain.FinCashAdvance, 0)
	for rows.Next() {
		var a domain.FinCashAdvance
		if err := rows.Scan(&a.AdvID, &a.AdvNo, &a.EntityID, &a.AdvType, &a.RequestDate, &a.HolderName, &a.Department, &a.Purpose,
			&a.AmountRequested, &a.AmountDisbursed, &a.AmountRealized, &a.AmountRefunded,
			&a.DisbursedAt, &a.SettledAt, &a.DisburseJournalID, &a.SettleJournalID, &a.Status,
			&a.ApprovedBy, &a.Notes, &a.CreatedBy, &a.CreatedAt); err != nil {
			return nil, err
		}
		out = append(out, a)
	}
	return out, rows.Err()
}

func (r *ERPFinanceEnterpriseRepository) CreateCashAdvance(ctx context.Context, in domain.FinCashAdvanceCreateInput, actor string) (*domain.FinCashAdvance, error) {
	tID := dnaTenantWriteID(ctx)
	entID := r.defaultEntityFe(ctx, tID, in.EntityID)
	var a domain.FinCashAdvance
	err := database.WithTx(ctx, r.db, pgx.TxOptions{}, func(tx pgx.Tx) error {
		no, err := nextERPDocNo(ctx, tx, tID, "ADV", "ADV")
		if err != nil {
			return err
		}
		return tx.QueryRow(ctx, `
			INSERT INTO public.t_fin_cash_advance (adv_no, tenant_id, entity_id, adv_type, holder_name, department, purpose, amount_requested, status, notes, created_by)
			VALUES ($1,$2,$3,$4,$5,$6,$7,$8,'SUBMITTED',NULLIF($9,''),$10)
			RETURNING adv_id, adv_no, entity_id, adv_type, TO_CHAR(request_date,'YYYY-MM-DD'), holder_name, department, purpose,
			          amount_requested::float8, amount_disbursed::float8, amount_realized::float8, amount_refunded::float8, status, COALESCE(notes,''), COALESCE(created_by,''), created_at`,
			no, tID, entID, in.AdvType, in.HolderName, in.Department, in.Purpose, in.AmountRequested, in.Notes, actor,
		).Scan(&a.AdvID, &a.AdvNo, &a.EntityID, &a.AdvType, &a.RequestDate, &a.HolderName, &a.Department, &a.Purpose,
			&a.AmountRequested, &a.AmountDisbursed, &a.AmountRealized, &a.AmountRefunded, &a.Status, &a.Notes, &a.CreatedBy, &a.CreatedAt)
	})
	return &a, err
}

func (r *ERPFinanceEnterpriseRepository) ApproveCashAdvance(ctx context.Context, advID int64, actor string) (*domain.FinCashAdvance, error) {
	var a domain.FinCashAdvance
	err := r.db.QueryRow(ctx, `
		UPDATE public.t_fin_cash_advance SET status='APPROVED', approved_by=$3, updated_at=NOW()
		WHERE adv_id=$1 AND tenant_id=$2 AND status='SUBMITTED'
		RETURNING adv_id, adv_no, status, COALESCE(approved_by,'')`, advID, dnaTenantWriteID(ctx), actor).Scan(&a.AdvID, &a.AdvNo, &a.Status, &a.ApprovedBy)
	if err != nil {
		return nil, fmt.Errorf("%w: cash advance tidak dapat disetujui", domain.ErrInvalidInput)
	}
	return &a, nil
}

func (r *ERPFinanceEnterpriseRepository) DisburseCashAdvance(ctx context.Context, advID int64, actor string) (*domain.FinCashAdvance, error) {
	tID := dnaTenantWriteID(ctx)
	var a domain.FinCashAdvance
	err := database.WithTx(ctx, r.db, pgx.TxOptions{}, func(tx pgx.Tx) error {
		var entID int64
		var no, status string
		var reqAmt float64
		if err := tx.QueryRow(ctx, `SELECT entity_id, adv_no, status, amount_requested::float8 FROM public.t_fin_cash_advance WHERE adv_id=$1 AND tenant_id=$2 FOR UPDATE`, advID, tID).Scan(&entID, &no, &status, &reqAmt); err != nil {
			return domain.ErrNotFound
		}
		if status != "APPROVED" {
			return fmt.Errorf("%w: hanya cash advance APPROVED yang dapat dicairkan", domain.ErrInvalidInput)
		}
		jID := postFeJournalTx(ctx, tx, tID, entID, "JRN-DISB-"+no, time.Now().Format("2006-01-02"), "CASH_ADV_DISB", fmt.Sprintf("%d", advID), no, fmt.Sprintf("Pencairan %s", no), fmt.Sprintf("ADV-DISB-%d", advID), actor, reqAmt, nil, nil)
		return tx.QueryRow(ctx, `
			UPDATE public.t_fin_cash_advance SET status='DISBURSED', amount_disbursed=$2, disburse_journal_id=$3, disbursed_at=NOW(), updated_at=NOW()
			WHERE adv_id=$1 RETURNING adv_id, adv_no, status, amount_disbursed::float8, disburse_journal_id`, advID, reqAmt, jID).Scan(&a.AdvID, &a.AdvNo, &a.Status, &a.AmountDisbursed, &a.DisburseJournalID)
	})
	return &a, err
}

func (r *ERPFinanceEnterpriseRepository) SettleCashAdvance(ctx context.Context, advID int64, in domain.FinCashAdvanceSettleInput, actor string) (*domain.FinCashAdvance, error) {
	tID := dnaTenantWriteID(ctx)
	var a domain.FinCashAdvance
	err := database.WithTx(ctx, r.db, pgx.TxOptions{}, func(tx pgx.Tx) error {
		var entID int64
		var no, status string
		var disb float64
		if err := tx.QueryRow(ctx, `SELECT entity_id, adv_no, status, amount_disbursed::float8 FROM public.t_fin_cash_advance WHERE adv_id=$1 AND tenant_id=$2 FOR UPDATE`, advID, tID).Scan(&entID, &no, &status, &disb); err != nil {
			return domain.ErrNotFound
		}
		if status != "DISBURSED" {
			return fmt.Errorf("%w: hanya cash advance DISBURSED yang dapat dipertanggungjawabkan", domain.ErrInvalidInput)
		}
		refund, reimb := service.ComputeCashAdvanceSettlement(disb, in.AmountRealized)
		jID := postFeJournalTx(ctx, tx, tID, entID, "JRN-STL-"+no, time.Now().Format("2006-01-02"), "CASH_ADV_SETTLE", fmt.Sprintf("%d", advID), no, fmt.Sprintf("Settlement %s (realisasi %.0f, refund %.0f, reimb %.0f)", no, in.AmountRealized, refund, reimb), fmt.Sprintf("ADV-STL-%d", advID), actor, in.AmountRealized, nil, nil)
		return tx.QueryRow(ctx, `
			UPDATE public.t_fin_cash_advance
			SET status='SETTLED', amount_realized=$2, amount_refunded=$3, settle_journal_id=$4, settled_at=NOW(), notes=COALESCE(NULLIF($5,''),notes), updated_at=NOW()
			WHERE adv_id=$1
			RETURNING adv_id, adv_no, status, amount_disbursed::float8, amount_realized::float8, amount_refunded::float8, settle_journal_id`,
			advID, in.AmountRealized, refund, jID, in.Notes).Scan(&a.AdvID, &a.AdvNo, &a.Status, &a.AmountDisbursed, &a.AmountRealized, &a.AmountRefunded, &a.SettleJournalID)
	})
	return &a, err
}

func (r *ERPFinanceEnterpriseRepository) RejectCashAdvance(ctx context.Context, advID int64, notes, actor string) (*domain.FinCashAdvance, error) {
	var a domain.FinCashAdvance
	err := r.db.QueryRow(ctx, `
		UPDATE public.t_fin_cash_advance SET status='REJECTED', notes=COALESCE(NULLIF($3,''),notes), approved_by=$4, updated_at=NOW()
		WHERE adv_id=$1 AND tenant_id=$2 AND status='SUBMITTED'
		RETURNING adv_id, adv_no, status`, advID, dnaTenantWriteID(ctx), notes, actor).Scan(&a.AdvID, &a.AdvNo, &a.Status)
	if err != nil {
		return nil, domain.ErrNotFound
	}
	return &a, nil
}

// ============================================================================
// CROSS-BUDGET REALLOCATION
// ============================================================================

func (r *ERPFinanceEnterpriseRepository) ListCrossBudgets(ctx context.Context, status string) ([]domain.FinCrossBudget, error) {
	where := []string{"cb.tenant_id=$1"}
	args := []any{dnaTenantWriteID(ctx)}
	if st := strings.ToUpper(strings.TrimSpace(status)); st != "" {
		args = append(args, st)
		where = append(where, fmt.Sprintf("cb.status=$%d", len(args)))
	}
	rows, err := r.db.Query(ctx, `
		SELECT cb.cbg_id, cb.cbg_no, cb.entity_id, cb.budget_id, COALESCE(b.budget_no,''),
		       cb.from_line_id, cb.to_line_id, cb.from_account_code, cb.to_account_code,
		       cb.transfer_amount::float8, cb.reason, cb.status, COALESCE(cb.approved_by,''), cb.approved_at,
		       COALESCE(cb.created_by,''), cb.created_at
		FROM public.t_fin_cross_budget cb
		LEFT JOIN public.t_fin_budget b ON b.budget_id=cb.budget_id
		WHERE `+strings.Join(where, " AND ")+` ORDER BY cb.cbg_id DESC LIMIT 100`, args...)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	out := make([]domain.FinCrossBudget, 0)
	for rows.Next() {
		var c domain.FinCrossBudget
		if err := rows.Scan(&c.CBGID, &c.CBGNo, &c.EntityID, &c.BudgetID, &c.BudgetNo, &c.FromLineID, &c.ToLineID,
			&c.FromAccountCode, &c.ToAccountCode, &c.TransferAmount, &c.Reason, &c.Status, &c.ApprovedBy, &c.ApprovedAt, &c.CreatedBy, &c.CreatedAt); err != nil {
			return nil, err
		}
		out = append(out, c)
	}
	return out, rows.Err()
}

func (r *ERPFinanceEnterpriseRepository) CreateCrossBudget(ctx context.Context, in domain.FinCrossBudgetCreateInput, actor string) (*domain.FinCrossBudget, error) {
	tID := dnaTenantWriteID(ctx)
	entID := r.defaultEntityFe(ctx, tID, in.EntityID)
	var out domain.FinCrossBudget
	err := database.WithTx(ctx, r.db, pgx.TxOptions{}, func(tx pgx.Tx) error {
		var fromCode, toCode string
		var fromTot float64
		if err := tx.QueryRow(ctx, `SELECT account_code, annual_total::float8 FROM public.t_fin_budget_line WHERE line_id=$1 AND budget_id=$2`, in.FromLineID, in.BudgetID).Scan(&fromCode, &fromTot); err != nil {
			return fmt.Errorf("%w: baris anggaran asal tidak ditemukan", domain.ErrNotFound)
		}
		if err := tx.QueryRow(ctx, `SELECT account_code FROM public.t_fin_budget_line WHERE line_id=$1 AND budget_id=$2`, in.ToLineID, in.BudgetID).Scan(&toCode); err != nil {
			return fmt.Errorf("%w: baris anggaran tujuan tidak ditemukan", domain.ErrNotFound)
		}
		if in.TransferAmount > fromTot {
			return fmt.Errorf("%w: nominal transfer melebihi saldo baris asal (%.2f)", domain.ErrInvalidInput, fromTot)
		}
		no, err := nextERPDocNo(ctx, tx, tID, "CBG", "CBG")
		if err != nil {
			return err
		}
		return tx.QueryRow(ctx, `
			INSERT INTO public.t_fin_cross_budget (cbg_no, tenant_id, entity_id, budget_id, from_line_id, to_line_id, from_account_code, to_account_code, transfer_amount, reason, status, created_by)
			VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,'SUBMITTED',$11)
			RETURNING cbg_id, cbg_no, entity_id, budget_id, from_line_id, to_line_id, from_account_code, to_account_code, transfer_amount::float8, reason, status, COALESCE(created_by,''), created_at`,
			no, tID, entID, in.BudgetID, in.FromLineID, in.ToLineID, fromCode, toCode, in.TransferAmount, in.Reason, actor,
		).Scan(&out.CBGID, &out.CBGNo, &out.EntityID, &out.BudgetID, &out.FromLineID, &out.ToLineID, &out.FromAccountCode, &out.ToAccountCode, &out.TransferAmount, &out.Reason, &out.Status, &out.CreatedBy, &out.CreatedAt)
	})
	return &out, err
}

func (r *ERPFinanceEnterpriseRepository) ApproveCrossBudget(ctx context.Context, cbgID int64, actor string) (*domain.FinCrossBudget, error) {
	tID := dnaTenantWriteID(ctx)
	var out domain.FinCrossBudget
	err := database.WithTx(ctx, r.db, pgx.TxOptions{}, func(tx pgx.Tx) error {
		var fromLine, toLine int64
		var amt float64
		var status string
		if err := tx.QueryRow(ctx, `SELECT from_line_id, to_line_id, transfer_amount::float8, status FROM public.t_fin_cross_budget WHERE cbg_id=$1 AND tenant_id=$2 FOR UPDATE`, cbgID, tID).Scan(&fromLine, &toLine, &amt, &status); err != nil {
			return domain.ErrNotFound
		}
		if status != "SUBMITTED" {
			return fmt.Errorf("%w: cross-budget sudah diproses", domain.ErrInvalidInput)
		}
		var fromAnnual float64
		if err := tx.QueryRow(ctx, `SELECT annual_total::float8 FROM public.t_fin_budget_line WHERE line_id=$1 FOR UPDATE`, fromLine).Scan(&fromAnnual); err != nil {
			return domain.ErrNotFound
		}
		if amt > fromAnnual {
			return fmt.Errorf("%w: saldo baris asal tidak mencukupi", domain.ErrInvalidInput)
		}
		perMonth := math.Round((amt/12.0)*100) / 100
		if _, err := tx.Exec(ctx, `
			UPDATE public.t_fin_budget_line
			SET m01=GREATEST(0,m01-$2), m02=GREATEST(0,m02-$2), m03=GREATEST(0,m03-$2), m04=GREATEST(0,m04-$2),
			    m05=GREATEST(0,m05-$2), m06=GREATEST(0,m06-$2), m07=GREATEST(0,m07-$2), m08=GREATEST(0,m08-$2),
			    m09=GREATEST(0,m09-$2), m10=GREATEST(0,m10-$2), m11=GREATEST(0,m11-$2), m12=GREATEST(0,m12-$2),
			    annual_total=GREATEST(0,annual_total-$3)
			WHERE line_id=$1`, fromLine, perMonth, amt); err != nil {
			return err
		}
		if _, err := tx.Exec(ctx, `
			UPDATE public.t_fin_budget_line
			SET m01=m01+$2, m02=m02+$2, m03=m03+$2, m04=m04+$2,
			    m05=m05+$2, m06=m06+$2, m07=m07+$2, m08=m08+$2,
			    m09=m09+$2, m10=m10+$2, m11=m11+$2, m12=m12+$2,
			    annual_total=annual_total+$3
			WHERE line_id=$1`, toLine, perMonth, amt); err != nil {
			return err
		}
		return tx.QueryRow(ctx, `
			UPDATE public.t_fin_cross_budget SET status='APPROVED', approved_by=$2, approved_at=NOW()
			WHERE cbg_id=$1 RETURNING cbg_id, cbg_no, status, COALESCE(approved_by,'')`, cbgID, actor).Scan(&out.CBGID, &out.CBGNo, &out.Status, &out.ApprovedBy)
	})
	return &out, err
}

func (r *ERPFinanceEnterpriseRepository) RejectCrossBudget(ctx context.Context, cbgID int64, reason, actor string) (*domain.FinCrossBudget, error) {
	var out domain.FinCrossBudget
	err := r.db.QueryRow(ctx, `
		UPDATE public.t_fin_cross_budget SET status='REJECTED', reason=COALESCE(NULLIF($3,''),reason), approved_by=$4, approved_at=NOW()
		WHERE cbg_id=$1 AND tenant_id=$2 AND status='SUBMITTED'
		RETURNING cbg_id, cbg_no, status`, cbgID, dnaTenantWriteID(ctx), reason, actor).Scan(&out.CBGID, &out.CBGNo, &out.Status)
	if err != nil {
		return nil, domain.ErrNotFound
	}
	return &out, nil
}

// ============================================================================
// CASH FLOW RULES & REPORT
// ============================================================================

func (r *ERPFinanceEnterpriseRepository) ListCFRules(ctx context.Context, method string) ([]domain.FinCFRule, error) {
	where := []string{"tenant_id=$1"}
	args := []any{dnaTenantWriteID(ctx)}
	if m := strings.ToUpper(strings.TrimSpace(method)); m != "" {
		args = append(args, m)
		where = append(where, fmt.Sprintf("method=$%d", len(args)))
	}
	rows, err := r.db.Query(ctx, `
		SELECT rule_id, method, section, line_label, account_prefix, sign_factor::int, seq, is_active
		FROM public.t_fin_cf_rule WHERE `+strings.Join(where, " AND ")+` ORDER BY method, seq, rule_id`, args...)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	out := make([]domain.FinCFRule, 0)
	for rows.Next() {
		var rl domain.FinCFRule
		if err := rows.Scan(&rl.RuleID, &rl.Method, &rl.Section, &rl.LineLabel, &rl.AccountPrefix, &rl.SignFactor, &rl.Seq, &rl.IsActive); err != nil {
			return nil, err
		}
		out = append(out, rl)
	}
	return out, rows.Err()
}

func (r *ERPFinanceEnterpriseRepository) UpsertCFRule(ctx context.Context, in domain.FinCFRuleInput, actor string) (*domain.FinCFRule, error) {
	active := true
	if in.IsActive != nil {
		active = *in.IsActive
	}
	var rl domain.FinCFRule
	if in.RuleID > 0 {
		err := r.db.QueryRow(ctx, `
			UPDATE public.t_fin_cf_rule SET method=$3, section=$4, line_label=$5, account_prefix=$6, sign_factor=$7, seq=$8, is_active=$9, updated_by=$10, updated_at=NOW()
			WHERE rule_id=$1 AND tenant_id=$2
			RETURNING rule_id, method, section, line_label, account_prefix, sign_factor::int, seq, is_active`,
			in.RuleID, dnaTenantWriteID(ctx), in.Method, in.Section, in.LineLabel, in.AccountPrefix, in.SignFactor, in.Seq, active, actor,
		).Scan(&rl.RuleID, &rl.Method, &rl.Section, &rl.LineLabel, &rl.AccountPrefix, &rl.SignFactor, &rl.Seq, &rl.IsActive)
		return &rl, err
	}
	err := r.db.QueryRow(ctx, `
		INSERT INTO public.t_fin_cf_rule (tenant_id, method, section, line_label, account_prefix, sign_factor, seq, is_active, updated_by)
		VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9)
		RETURNING rule_id, method, section, line_label, account_prefix, sign_factor::int, seq, is_active`,
		dnaTenantWriteID(ctx), in.Method, in.Section, in.LineLabel, in.AccountPrefix, in.SignFactor, in.Seq, active, actor,
	).Scan(&rl.RuleID, &rl.Method, &rl.Section, &rl.LineLabel, &rl.AccountPrefix, &rl.SignFactor, &rl.Seq, &rl.IsActive)
	return &rl, err
}

func (r *ERPFinanceEnterpriseRepository) DeleteCFRule(ctx context.Context, ruleID int64) error {
	_, err := r.db.Exec(ctx, `DELETE FROM public.t_fin_cf_rule WHERE rule_id=$1 AND tenant_id=$2`, ruleID, dnaTenantWriteID(ctx))
	return err
}

func (r *ERPFinanceEnterpriseRepository) sumPrefixMovement(ctx context.Context, tID, entID int64, year, month int, prefix string) float64 {
	var net float64
	if month > 0 {
		_ = r.db.QueryRow(ctx, `
			SELECT COALESCE(SUM(jl.credit - jl.debit), 0)::float8
			FROM public.t_acc_journal_line jl
			JOIN public.t_acc_journal_entry je ON je.journal_id = jl.journal_id
			JOIN public.t_acc_coa c ON c.account_id = jl.account_id
			WHERE je.tenant_id=$1 AND ($2=0 OR je.entity_id=$2) AND je.status='POSTED'
			  AND EXTRACT(YEAR FROM je.journal_date)=$3 AND EXTRACT(MONTH FROM je.journal_date)=$4
			  AND c.account_code LIKE $5`, tID, entID, year, month, prefix+"%").Scan(&net)
	} else {
		_ = r.db.QueryRow(ctx, `
			SELECT COALESCE(SUM(jl.credit - jl.debit), 0)::float8
			FROM public.t_acc_journal_line jl
			JOIN public.t_acc_journal_entry je ON je.journal_id = jl.journal_id
			JOIN public.t_acc_coa c ON c.account_id = jl.account_id
			WHERE je.tenant_id=$1 AND ($2=0 OR je.entity_id=$2) AND je.status='POSTED'
			  AND EXTRACT(YEAR FROM je.journal_date)=$3
			  AND c.account_code LIKE $4`, tID, entID, year, prefix+"%").Scan(&net)
	}
	return math.Round(net*100) / 100
}

func (r *ERPFinanceEnterpriseRepository) GenerateCashFlowReport(ctx context.Context, entityID int64, year, month int, method string) (*domain.FinCashFlowReport, error) {
	tID := dnaTenantWriteID(ctx)
	rules, err := r.ListCFRules(ctx, method)
	if err != nil {
		return nil, err
	}
	rep := &domain.FinCashFlowReport{EntityID: entityID, Year: year, Month: month, Method: method, Lines: make([]domain.FinCashFlowLine, 0)}
	for _, rl := range rules {
		if !rl.IsActive {
			continue
		}
		raw := r.sumPrefixMovement(ctx, tID, entityID, year, month, rl.AccountPrefix)
		amt := math.Round(raw*float64(rl.SignFactor)*100) / 100
		rep.Lines = append(rep.Lines, domain.FinCashFlowLine{Section: rl.Section, LineLabel: rl.LineLabel, AccountPrefix: rl.AccountPrefix, Amount: amt})
		switch rl.Section {
		case "OPERATING":
			rep.OperatingTotal += amt
		case "INVESTING":
			rep.InvestingTotal += amt
		case "FINANCING":
			rep.FinancingTotal += amt
		}
	}
	rep.NetCashChange = math.Round((rep.OperatingTotal+rep.InvestingTotal+rep.FinancingTotal)*100) / 100
	return rep, nil
}

// ============================================================================
// ROSETTA FINANCIAL STATEMENT MAPPER
// ============================================================================

func (r *ERPFinanceEnterpriseRepository) ListRosettaGroups(ctx context.Context) ([]domain.FinRosettaGroup, error) {
	tID := dnaTenantWriteID(ctx)
	rows, err := r.db.Query(ctx, `
		SELECT group_id, group_code, group_name, statement_type, seq, default_sign::int
		FROM public.t_fin_rosetta_group WHERE tenant_id=$1 ORDER BY seq, group_id`, tID)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	groups := make([]domain.FinRosettaGroup, 0)
	idx := map[int64]int{}
	for rows.Next() {
		var g domain.FinRosettaGroup
		if err := rows.Scan(&g.GroupID, &g.GroupCode, &g.GroupName, &g.StatementType, &g.Seq, &g.DefaultSign); err != nil {
			return nil, err
		}
		g.Rules = make([]domain.FinRosettaRule, 0)
		idx[g.GroupID] = len(groups)
		groups = append(groups, g)
	}
	if err := rows.Err(); err != nil {
		return nil, err
	}
	rRows, err := r.db.Query(ctx, `
		SELECT rr.rule_id, rr.group_id, rr.account_prefix, rr.label, rr.sign_factor::int, rr.seq
		FROM public.t_fin_rosetta_rule rr
		JOIN public.t_fin_rosetta_group rg ON rg.group_id=rr.group_id
		WHERE rg.tenant_id=$1 ORDER BY rr.seq, rr.rule_id`, tID)
	if err != nil {
		return nil, err
	}
	defer rRows.Close()
	for rRows.Next() {
		var rl domain.FinRosettaRule
		if err := rRows.Scan(&rl.RuleID, &rl.GroupID, &rl.AccountPrefix, &rl.Label, &rl.SignFactor, &rl.Seq); err != nil {
			return nil, err
		}
		if pos, ok := idx[rl.GroupID]; ok {
			groups[pos].Rules = append(groups[pos].Rules, rl)
		}
	}
	return groups, rRows.Err()
}

func (r *ERPFinanceEnterpriseRepository) UpsertRosettaGroup(ctx context.Context, in domain.FinRosettaGroupInput) (*domain.FinRosettaGroup, error) {
	if in.StatementType == "" {
		in.StatementType = "PL"
	}
	var g domain.FinRosettaGroup
	err := r.db.QueryRow(ctx, `
		INSERT INTO public.t_fin_rosetta_group (tenant_id, group_code, group_name, statement_type, seq, default_sign)
		VALUES ($1,$2,$3,$4,$5,$6)
		ON CONFLICT (tenant_id, group_code) DO UPDATE SET group_name=EXCLUDED.group_name, statement_type=EXCLUDED.statement_type, seq=EXCLUDED.seq, default_sign=EXCLUDED.default_sign
		RETURNING group_id, group_code, group_name, statement_type, seq, default_sign::int`,
		dnaTenantWriteID(ctx), in.GroupCode, in.GroupName, in.StatementType, in.Seq, in.DefaultSign,
	).Scan(&g.GroupID, &g.GroupCode, &g.GroupName, &g.StatementType, &g.Seq, &g.DefaultSign)
	return &g, err
}

func (r *ERPFinanceEnterpriseRepository) AddRosettaRule(ctx context.Context, in domain.FinRosettaRuleInput) (*domain.FinRosettaRule, error) {
	var rl domain.FinRosettaRule
	err := r.db.QueryRow(ctx, `
		INSERT INTO public.t_fin_rosetta_rule (group_id, account_prefix, label, sign_factor, seq)
		VALUES ($1,$2,$3,$4,$5) RETURNING rule_id, group_id, account_prefix, label, sign_factor::int, seq`,
		in.GroupID, in.AccountPrefix, in.Label, in.SignFactor, in.Seq,
	).Scan(&rl.RuleID, &rl.GroupID, &rl.AccountPrefix, &rl.Label, &rl.SignFactor, &rl.Seq)
	return &rl, err
}

func (r *ERPFinanceEnterpriseRepository) GenerateRosettaReport(ctx context.Context, entityID int64, year, month int) (*domain.FinRosettaReport, error) {
	tID := dnaTenantWriteID(ctx)
	groups, err := r.ListRosettaGroups(ctx)
	if err != nil {
		return nil, err
	}
	rep := &domain.FinRosettaReport{EntityID: entityID, Year: year, Month: month, Rows: make([]domain.FinRosettaReportRow, 0)}
	for _, g := range groups {
		amt := 0.0
		for _, rl := range g.Rules {
			amt += r.sumPrefixMovement(ctx, tID, entityID, year, month, rl.AccountPrefix) * float64(rl.SignFactor)
		}
		amt = math.Round(amt*100) / 100
		rep.Rows = append(rep.Rows, domain.FinRosettaReportRow{GroupCode: g.GroupCode, GroupName: g.GroupName, StatementType: g.StatementType, Amount: amt})
		rep.GrandTotal += amt
	}
	rep.GrandTotal = math.Round(rep.GrandTotal*100) / 100
	return rep, nil
}
