package postgres

import (
	"context"
	"fmt"
	"strings"
	"time"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"

	"syspro-pos/backend/internal/database"
	"syspro-pos/backend/internal/domain"
	"syspro-pos/backend/internal/service"
)

type ERPFinanceEnterpriseRepository struct {
	db *pgxpool.Pool
}

func NewERPFinanceEnterpriseRepository(db *pgxpool.Pool) *ERPFinanceEnterpriseRepository {
	return &ERPFinanceEnterpriseRepository{db: db}
}

func (r *ERPFinanceEnterpriseRepository) defaultEntityFe(ctx context.Context, tID, entID int64) int64 {
	if entID > 0 {
		return entID
	}
	var id int64
	_ = r.db.QueryRow(ctx, `SELECT entity_id FROM public.t_org_entity WHERE tenant_id=$1 ORDER BY entity_id ASC LIMIT 1`, tID).Scan(&id)
	if id <= 0 {
		id = 1
	}
	return id
}

func postFeJournalTx(ctx context.Context, tx pgx.Tx, tID, entID int64, jNo, jDate, srcModule, srcDocID, srcDocNo, desc, idemKey, actor string, amount float64, drAccID, crAccID *int64) *int64 {
	if amount <= 0 {
		return nil
	}
	var periodID int64
	_ = tx.QueryRow(ctx, `SELECT period_id FROM public.t_acc_period WHERE tenant_id=$1 AND entity_id=$2 AND status='OPEN' ORDER BY fiscal_year DESC, period_month DESC LIMIT 1`, tID, entID).Scan(&periodID)
	if periodID <= 0 {
		return nil
	}
	var drID, crID int64
	if drAccID != nil && *drAccID > 0 {
		drID = *drAccID
	} else {
		_ = tx.QueryRow(ctx, `SELECT account_id FROM public.t_acc_coa WHERE tenant_id=$1 AND entity_id=$2 AND is_header=FALSE ORDER BY account_code ASC LIMIT 1`, tID, entID).Scan(&drID)
	}
	if crAccID != nil && *crAccID > 0 {
		crID = *crAccID
	} else {
		_ = tx.QueryRow(ctx, `SELECT account_id FROM public.t_acc_coa WHERE tenant_id=$1 AND entity_id=$2 AND is_header=FALSE AND account_id<>$3 ORDER BY account_code ASC LIMIT 1`, tID, entID, drID).Scan(&crID)
	}
	if drID <= 0 || crID <= 0 {
		return nil
	}
	var jID int64
	if err := tx.QueryRow(ctx, `
		INSERT INTO public.t_acc_journal_entry (
			journal_no, tenant_id, entity_id, period_id, journal_date, posting_date,
			journal_type, source_module, source_doc_id, source_doc_no, status,
			total_debit, total_credit, description, idempotency_key, created_by, posted_by, posted_at
		) VALUES ($1,$2,$3,$4,$5::date,NOW(),'ADJUSTMENT',$6,$7,$8,'POSTED',$9,$9,$10,$11,$12,$12,NOW())
		RETURNING journal_id`,
		jNo, tID, entID, periodID, jDate, srcModule, srcDocID, srcDocNo, amount, desc, idemKey, actor,
	).Scan(&jID); err != nil || jID <= 0 {
		return nil
	}
	_, _ = tx.Exec(ctx, `INSERT INTO public.t_acc_journal_line (journal_id,line_no,account_id,debit,credit,memo) VALUES ($1,1,$2,$4,0,$5),($1,2,$3,0,$4,$5)`, jID, drID, crID, amount, desc)
	return &jID
}

// ============================================================================
// FIXED ASSETS (FA)
// ============================================================================

func (r *ERPFinanceEnterpriseRepository) ListFAAssets(ctx context.Context, status string) ([]domain.FAAsset, error) {
	where := []string{"tenant_id=$1"}
	args := []any{dnaTenantWriteID(ctx)}
	if st := strings.ToUpper(strings.TrimSpace(status)); st != "" {
		args = append(args, st)
		where = append(where, fmt.Sprintf("status=$%d", len(args)))
	}
	rows, err := r.db.Query(ctx, `
		SELECT asset_id, asset_no, entity_id, asset_name, asset_category, serial_no, barcode,
		       TO_CHAR(acquisition_date,'YYYY-MM-DD'), TO_CHAR(service_date,'YYYY-MM-DD'),
		       acquisition_cost::float8, salvage_value::float8, useful_life_months, depr_method,
		       accum_depr::float8, net_book_value::float8, last_depr_period,
		       assigned_to, department, location_name, ref_po_no,
		       asset_account_id, depr_expense_account_id, accum_depr_account_id,
		       status, COALESCE(TO_CHAR(disposal_date,'YYYY-MM-DD'),''), disposal_amount::float8,
		       disposal_gain_loss::float8, disposal_journal_id, COALESCE(notes,''), COALESCE(created_by,''), created_at
		FROM public.t_fa_asset WHERE `+strings.Join(where, " AND ")+` ORDER BY asset_id DESC LIMIT 200`, args...)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	out := make([]domain.FAAsset, 0)
	for rows.Next() {
		var a domain.FAAsset
		if err := rows.Scan(&a.AssetID, &a.AssetNo, &a.EntityID, &a.AssetName, &a.AssetCategory, &a.SerialNo, &a.Barcode,
			&a.AcquisitionDate, &a.ServiceDate, &a.AcquisitionCost, &a.SalvageValue, &a.UsefulLifeMonths, &a.DeprMethod,
			&a.AccumDepr, &a.NetBookValue, &a.LastDeprPeriod, &a.AssignedTo, &a.Department, &a.LocationName, &a.RefPONo,
			&a.AssetAccountID, &a.DeprExpenseAccountID, &a.AccumDeprAccountID,
			&a.Status, &a.DisposalDate, &a.DisposalAmount, &a.DisposalGainLoss, &a.DisposalJournalID, &a.Notes, &a.CreatedBy, &a.CreatedAt); err != nil {
			return nil, err
		}
		out = append(out, a)
	}
	return out, rows.Err()
}

func (r *ERPFinanceEnterpriseRepository) GetFAAsset(ctx context.Context, assetID int64) (*domain.FAAsset, error) {
	var a domain.FAAsset
	err := r.db.QueryRow(ctx, `
		SELECT asset_id, asset_no, entity_id, asset_name, asset_category, serial_no, barcode,
		       TO_CHAR(acquisition_date,'YYYY-MM-DD'), TO_CHAR(service_date,'YYYY-MM-DD'),
		       acquisition_cost::float8, salvage_value::float8, useful_life_months, depr_method,
		       accum_depr::float8, net_book_value::float8, last_depr_period,
		       assigned_to, department, location_name, ref_po_no,
		       asset_account_id, depr_expense_account_id, accum_depr_account_id,
		       status, COALESCE(TO_CHAR(disposal_date,'YYYY-MM-DD'),''), disposal_amount::float8,
		       disposal_gain_loss::float8, disposal_journal_id, COALESCE(notes,''), COALESCE(created_by,''), created_at
		FROM public.t_fa_asset WHERE asset_id=$1 AND tenant_id=$2`, assetID, dnaTenantWriteID(ctx)).Scan(
		&a.AssetID, &a.AssetNo, &a.EntityID, &a.AssetName, &a.AssetCategory, &a.SerialNo, &a.Barcode,
		&a.AcquisitionDate, &a.ServiceDate, &a.AcquisitionCost, &a.SalvageValue, &a.UsefulLifeMonths, &a.DeprMethod,
		&a.AccumDepr, &a.NetBookValue, &a.LastDeprPeriod, &a.AssignedTo, &a.Department, &a.LocationName, &a.RefPONo,
		&a.AssetAccountID, &a.DeprExpenseAccountID, &a.AccumDeprAccountID,
		&a.Status, &a.DisposalDate, &a.DisposalAmount, &a.DisposalGainLoss, &a.DisposalJournalID, &a.Notes, &a.CreatedBy, &a.CreatedAt)
	if err != nil {
		return nil, domain.ErrNotFound
	}
	rows, err := r.db.Query(ctx, `
		SELECT move_id, asset_id, move_type, TO_CHAR(move_date,'YYYY-MM-DD'), from_assignee, to_assignee, from_location, to_location, COALESCE(notes,''), COALESCE(created_by,''), created_at
		FROM public.t_fa_movement WHERE asset_id=$1 ORDER BY move_id DESC`, assetID)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	a.Movements = make([]domain.FAMovement, 0)
	for rows.Next() {
		var m domain.FAMovement
		if err := rows.Scan(&m.MoveID, &m.AssetID, &m.MoveType, &m.MoveDate, &m.FromAssignee, &m.ToAssignee, &m.FromLocation, &m.ToLocation, &m.Notes, &m.CreatedBy, &m.CreatedAt); err != nil {
			return nil, err
		}
		a.Movements = append(a.Movements, m)
	}
	return &a, rows.Err()
}

func (r *ERPFinanceEnterpriseRepository) CreateFAAsset(ctx context.Context, in domain.FAAssetCreateInput, actor string) (*domain.FAAsset, error) {
	tID := dnaTenantWriteID(ctx)
	entID := r.defaultEntityFe(ctx, tID, in.EntityID)
	acqDate := strings.TrimSpace(in.AcquisitionDate)
	if acqDate == "" {
		acqDate = time.Now().Format("2006-01-02")
	}
	svcDate := strings.TrimSpace(in.ServiceDate)
	if svcDate == "" {
		svcDate = acqDate
	}
	var assetID int64
	err := database.WithTx(ctx, r.db, pgx.TxOptions{}, func(tx pgx.Tx) error {
		no, err := nextERPDocNo(ctx, tx, tID, "FA", "FA")
		if err != nil {
			return err
		}
		return tx.QueryRow(ctx, `
			INSERT INTO public.t_fa_asset (
				asset_no, tenant_id, entity_id, asset_name, asset_category, serial_no, barcode,
				acquisition_date, service_date, acquisition_cost, salvage_value, useful_life_months, depr_method,
				accum_depr, net_book_value, assigned_to, department, location_name, ref_po_no,
				asset_account_id, depr_expense_account_id, accum_depr_account_id, status, notes, created_by
			) VALUES ($1,$2,$3,$4,$5,$6,$7,$8::date,$9::date,$10,$11,$12,$13,0,$10,$14,$15,$16,$17,$18,$19,$20,'ACTIVE',NULLIF($21,''),$22)
			RETURNING asset_id`,
			no, tID, entID, in.AssetName, in.AssetCategory, in.SerialNo, in.Barcode,
			acqDate, svcDate, in.AcquisitionCost, in.SalvageValue, in.UsefulLifeMonths, in.DeprMethod,
			in.AssignedTo, in.Department, in.LocationName, in.RefPONo,
			in.AssetAccountID, in.DeprExpenseAccountID, in.AccumDeprAccountID, in.Notes, actor,
		).Scan(&assetID)
	})
	if err != nil {
		return nil, err
	}
	return r.GetFAAsset(ctx, assetID)
}

func (r *ERPFinanceEnterpriseRepository) MoveFAAsset(ctx context.Context, assetID int64, in domain.FAMoveInput, actor string) (*domain.FAAsset, error) {
	tID := dnaTenantWriteID(ctx)
	err := database.WithTx(ctx, r.db, pgx.TxOptions{}, func(tx pgx.Tx) error {
		var fromAssg, fromLoc, status string
		if err := tx.QueryRow(ctx, `SELECT assigned_to, location_name, status FROM public.t_fa_asset WHERE asset_id=$1 AND tenant_id=$2 FOR UPDATE`, assetID, tID).Scan(&fromAssg, &fromLoc, &status); err != nil {
			return domain.ErrNotFound
		}
		if status != "ACTIVE" {
			return fmt.Errorf("%w: hanya aset ACTIVE yang dapat dimutasi", domain.ErrInvalidInput)
		}
		newAssg := strings.TrimSpace(in.ToAssignee)
		if in.MoveType == "RETURN" {
			newAssg = ""
		} else if newAssg == "" {
			newAssg = fromAssg
		}
		newLoc := strings.TrimSpace(in.ToLocation)
		if newLoc == "" {
			newLoc = fromLoc
		}
		if _, err := tx.Exec(ctx, `INSERT INTO public.t_fa_movement (tenant_id, asset_id, move_type, from_assignee, to_assignee, from_location, to_location, notes, created_by) VALUES ($1,$2,$3,$4,$5,$6,$7,NULLIF($8,''),$9)`,
			tID, assetID, in.MoveType, fromAssg, newAssg, fromLoc, newLoc, in.Notes, actor); err != nil {
			return err
		}
		_, err := tx.Exec(ctx, `UPDATE public.t_fa_asset SET assigned_to=$2, location_name=$3, updated_at=NOW() WHERE asset_id=$1`, assetID, newAssg, newLoc)
		return err
	})
	if err != nil {
		return nil, err
	}
	return r.GetFAAsset(ctx, assetID)
}

func (r *ERPFinanceEnterpriseRepository) DisposeFAAsset(ctx context.Context, assetID int64, in domain.FADisposeInput, actor string) (*domain.FAAsset, error) {
	tID := dnaTenantWriteID(ctx)
	dDate := strings.TrimSpace(in.DisposalDate)
	if dDate == "" {
		dDate = time.Now().Format("2006-01-02")
	}
	err := database.WithTx(ctx, r.db, pgx.TxOptions{}, func(tx pgx.Tx) error {
		var entID int64
		var aNo, status string
		var cost, accum float64
		var assetAccID *int64
		if err := tx.QueryRow(ctx, `SELECT entity_id, asset_no, status, acquisition_cost::float8, accum_depr::float8, asset_account_id FROM public.t_fa_asset WHERE asset_id=$1 AND tenant_id=$2 FOR UPDATE`, assetID, tID).Scan(&entID, &aNo, &status, &cost, &accum, &assetAccID); err != nil {
			return domain.ErrNotFound
		}
		if status != "ACTIVE" {
			return fmt.Errorf("%w: aset sudah tidak aktif", domain.ErrInvalidInput)
		}
		nbv, gl := service.ComputeDisposalGainLoss(cost, accum, in.DisposalAmount)
		jID := postFeJournalTx(ctx, tx, tID, entID, "JRN-DSP-"+aNo, dDate, "FA_DISPOSE", fmt.Sprintf("%d", assetID), aNo, fmt.Sprintf("Pelepasan aset %s (NBV %.0f, GL %.0f)", aNo, nbv, gl), fmt.Sprintf("FA-DSP-%d", assetID), actor, nbv, nil, assetAccID)
		_, err := tx.Exec(ctx, `
			UPDATE public.t_fa_asset SET status='DISPOSED', disposal_date=$2::date, disposal_amount=$3, disposal_gain_loss=$4, disposal_journal_id=$5, notes=COALESCE(NULLIF($6,''),notes), updated_at=NOW()
			WHERE asset_id=$1`, assetID, dDate, in.DisposalAmount, gl, jID, in.Notes)
		return err
	})
	if err != nil {
		return nil, err
	}
	return r.GetFAAsset(ctx, assetID)
}

func (r *ERPFinanceEnterpriseRepository) ListFADepreciationRuns(ctx context.Context) ([]domain.FADepreciationRun, error) {
	rows, err := r.db.Query(ctx, `
		SELECT run_id, run_no, entity_id, period_ym, asset_count, total_depr_amount::float8, journal_id, status, COALESCE(created_by,''), created_at
		FROM public.t_fa_depreciation_run WHERE tenant_id=$1 ORDER BY run_id DESC LIMIT 60`, dnaTenantWriteID(ctx))
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	out := make([]domain.FADepreciationRun, 0)
	for rows.Next() {
		var d domain.FADepreciationRun
		if err := rows.Scan(&d.RunID, &d.RunNo, &d.EntityID, &d.PeriodYM, &d.AssetCount, &d.TotalDeprAmount, &d.JournalID, &d.Status, &d.CreatedBy, &d.CreatedAt); err != nil {
			return nil, err
		}
		out = append(out, d)
	}
	return out, rows.Err()
}

func (r *ERPFinanceEnterpriseRepository) RunMonthlyDepreciation(ctx context.Context, in domain.FADeprRunExecuteInput, actor string) (*domain.FADepreciationRun, error) {
	tID := dnaTenantWriteID(ctx)
	entID := r.defaultEntityFe(ctx, tID, in.EntityID)
	var out domain.FADepreciationRun
	err := database.WithTx(ctx, r.db, pgx.TxOptions{}, func(tx pgx.Tx) error {
		var exists int64
		_ = tx.QueryRow(ctx, `SELECT run_id FROM public.t_fa_depreciation_run WHERE tenant_id=$1 AND entity_id=$2 AND period_ym=$3`, tID, entID, in.PeriodYM).Scan(&exists)
		if exists > 0 {
			return fmt.Errorf("%w: penyusutan periode %s sudah pernah dijalankan", domain.ErrInvalidInput, in.PeriodYM)
		}
		runNo, err := nextERPDocNo(ctx, tx, tID, "DEP", "DEP")
		if err != nil {
			return err
		}
		rows, err := tx.Query(ctx, `
			SELECT asset_id, asset_no, asset_name, acquisition_cost::float8, salvage_value::float8, useful_life_months, depr_method, accum_depr::float8, depr_expense_account_id, accum_depr_account_id
			FROM public.t_fa_asset
			WHERE tenant_id=$1 AND entity_id=$2 AND status='ACTIVE' AND last_depr_period < $3
			ORDER BY asset_id FOR UPDATE`, tID, entID, in.PeriodYM)
		if err != nil {
			return err
		}
		type assetRow struct {
			id, life                        int64
			no, name, method                string
			cost, salvage, accum            float64
			deprExpAcc, accumAcc            *int64
		}
		candidates := make([]assetRow, 0)
		for rows.Next() {
			var a assetRow
			if err := rows.Scan(&a.id, &a.no, &a.name, &a.cost, &a.salvage, &a.life, &a.method, &a.accum, &a.deprExpAcc, &a.accumAcc); err != nil {
				rows.Close()
				return err
			}
			candidates = append(candidates, a)
		}
		rows.Close()

		var lines []domain.FADepreciationLine
		totalDepr := 0.0
		var drAcc, crAcc *int64
		for _, a := range candidates {
			amt := service.ComputeMonthlyDepreciation(a.cost, a.salvage, a.accum, int(a.life), a.method)
			if amt <= 0 {
				continue
			}
			if drAcc == nil {
				drAcc = a.deprExpAcc
			}
			if crAcc == nil {
				crAcc = a.accumAcc
			}
			newAccum := a.accum + amt
			nbv := a.cost - newAccum
			totalDepr += amt
			lines = append(lines, domain.FADepreciationLine{
				AssetID: a.id, AssetNo: a.no, AssetName: a.name, DeprMethod: a.method,
				DeprAmount: amt, AccumBefore: a.accum, AccumAfter: newAccum, NBVAfter: nbv,
			})
		}
		if len(lines) == 0 {
			return fmt.Errorf("%w: tidak ada aset aktif yang perlu disusutkan untuk periode %s", domain.ErrInvalidInput, in.PeriodYM)
		}
		jID := postFeJournalTx(ctx, tx, tID, entID, "JRN-"+runNo, in.PeriodYM+"-28", "FA_DEPR", runNo, runNo, fmt.Sprintf("Penyusutan aset tetap periode %s (%d aset)", in.PeriodYM, len(lines)), runNo, actor, totalDepr, drAcc, crAcc)
		if err := tx.QueryRow(ctx, `
			INSERT INTO public.t_fa_depreciation_run (run_no, tenant_id, entity_id, period_ym, asset_count, total_depr_amount, journal_id, status, created_by)
			VALUES ($1,$2,$3,$4,$5,$6,$7,'POSTED',$8)
			RETURNING run_id, run_no, entity_id, period_ym, asset_count, total_depr_amount::float8, journal_id, status, COALESCE(created_by,''), created_at`,
			runNo, tID, entID, in.PeriodYM, len(lines), totalDepr, jID, actor,
		).Scan(&out.RunID, &out.RunNo, &out.EntityID, &out.PeriodYM, &out.AssetCount, &out.TotalDeprAmount, &out.JournalID, &out.Status, &out.CreatedBy, &out.CreatedAt); err != nil {
			return err
		}
		for i := range lines {
			l := &lines[i]
			l.RunID = out.RunID
			if err := tx.QueryRow(ctx, `
				INSERT INTO public.t_fa_depreciation_line (run_id, asset_id, asset_no, asset_name, depr_method, depr_amount, accum_before, accum_after, nbv_after)
				VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9) RETURNING line_id`,
				l.RunID, l.AssetID, l.AssetNo, l.AssetName, l.DeprMethod, l.DeprAmount, l.AccumBefore, l.AccumAfter, l.NBVAfter).Scan(&l.LineID); err != nil {
				return err
			}
			if _, err := tx.Exec(ctx, `UPDATE public.t_fa_asset SET accum_depr=$2, net_book_value=$3, last_depr_period=$4, updated_at=NOW() WHERE asset_id=$1`,
				l.AssetID, l.AccumAfter, l.NBVAfter, in.PeriodYM); err != nil {
				return err
			}
		}
		out.Lines = lines
		return nil
	})
	return &out, err
}

// ============================================================================
// MULTI-CURRENCY & FOREX REVALUATION
// ============================================================================

func (r *ERPFinanceEnterpriseRepository) ListCurrencies(ctx context.Context) ([]domain.ERPCurrency, error) {
	rows, err := r.db.Query(ctx, `
		SELECT currency_id, currency_code, currency_name, symbol, is_base, is_active,
		       unreal_gain_account_id, unreal_loss_account_id, real_gain_account_id, real_loss_account_id, updated_at
		FROM public.t_fin_currency WHERE tenant_id=$1 ORDER BY is_base DESC, currency_code ASC`, dnaTenantWriteID(ctx))
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	out := make([]domain.ERPCurrency, 0)
	for rows.Next() {
		var c domain.ERPCurrency
		if err := rows.Scan(&c.CurrencyID, &c.CurrencyCode, &c.CurrencyName, &c.Symbol, &c.IsBase, &c.IsActive,
			&c.UnrealGainAccountID, &c.UnrealLossAccountID, &c.RealGainAccountID, &c.RealLossAccountID, &c.UpdatedAt); err != nil {
			return nil, err
		}
		out = append(out, c)
	}
	return out, rows.Err()
}

func (r *ERPFinanceEnterpriseRepository) UpsertCurrency(ctx context.Context, in domain.ERPCurrencyUpsertInput, actor string) (*domain.ERPCurrency, error) {
	active := true
	if in.IsActive != nil {
		active = *in.IsActive
	}
	var c domain.ERPCurrency
	err := r.db.QueryRow(ctx, `
		INSERT INTO public.t_fin_currency (tenant_id, currency_code, currency_name, symbol, is_base, is_active, unreal_gain_account_id, unreal_loss_account_id, real_gain_account_id, real_loss_account_id, updated_by, updated_at)
		VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,NOW())
		ON CONFLICT (tenant_id, currency_code) DO UPDATE SET
			currency_name=EXCLUDED.currency_name, symbol=EXCLUDED.symbol, is_base=EXCLUDED.is_base, is_active=EXCLUDED.is_active,
			unreal_gain_account_id=EXCLUDED.unreal_gain_account_id, unreal_loss_account_id=EXCLUDED.unreal_loss_account_id,
			real_gain_account_id=EXCLUDED.real_gain_account_id, real_loss_account_id=EXCLUDED.real_loss_account_id,
			updated_by=EXCLUDED.updated_by, updated_at=NOW()
		RETURNING currency_id, currency_code, currency_name, symbol, is_base, is_active, unreal_gain_account_id, unreal_loss_account_id, real_gain_account_id, real_loss_account_id, updated_at`,
		dnaTenantWriteID(ctx), in.CurrencyCode, in.CurrencyName, in.Symbol, in.IsBase, active,
		in.UnrealGainAccountID, in.UnrealLossAccountID, in.RealGainAccountID, in.RealLossAccountID, actor,
	).Scan(&c.CurrencyID, &c.CurrencyCode, &c.CurrencyName, &c.Symbol, &c.IsBase, &c.IsActive,
		&c.UnrealGainAccountID, &c.UnrealLossAccountID, &c.RealGainAccountID, &c.RealLossAccountID, &c.UpdatedAt)
	return &c, err
}

func (r *ERPFinanceEnterpriseRepository) ListExchangeRates(ctx context.Context, code string) ([]domain.ERPExchangeRate, error) {
	where := []string{"tenant_id=$1"}
	args := []any{dnaTenantWriteID(ctx)}
	if c := strings.ToUpper(strings.TrimSpace(code)); c != "" {
		args = append(args, c)
		where = append(where, fmt.Sprintf("currency_code=$%d", len(args)))
	}
	rows, err := r.db.Query(ctx, `
		SELECT rate_id, currency_code, TO_CHAR(effective_date,'YYYY-MM-DD'), rate_to_base::float8, source, COALESCE(created_by,''), created_at
		FROM public.t_fin_exchange_rate WHERE `+strings.Join(where, " AND ")+` ORDER BY effective_date DESC, currency_code ASC LIMIT 120`, args...)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	out := make([]domain.ERPExchangeRate, 0)
	for rows.Next() {
		var er domain.ERPExchangeRate
		if err := rows.Scan(&er.RateID, &er.CurrencyCode, &er.EffectiveDate, &er.RateToBase, &er.Source, &er.CreatedBy, &er.CreatedAt); err != nil {
			return nil, err
		}
		out = append(out, er)
	}
	return out, rows.Err()
}

func (r *ERPFinanceEnterpriseRepository) UpsertExchangeRate(ctx context.Context, in domain.ERPExchangeRateInput, actor string) (*domain.ERPExchangeRate, error) {
	var er domain.ERPExchangeRate
	err := r.db.QueryRow(ctx, `
		INSERT INTO public.t_fin_exchange_rate (tenant_id, currency_code, effective_date, rate_to_base, source, created_by)
		VALUES ($1,$2,$3::date,$4,$5,$6)
		ON CONFLICT (tenant_id, currency_code, effective_date) DO UPDATE SET rate_to_base=EXCLUDED.rate_to_base, source=EXCLUDED.source
		RETURNING rate_id, currency_code, TO_CHAR(effective_date,'YYYY-MM-DD'), rate_to_base::float8, source, COALESCE(created_by,''), created_at`,
		dnaTenantWriteID(ctx), in.CurrencyCode, in.EffectiveDate, in.RateToBase, in.Source, actor,
	).Scan(&er.RateID, &er.CurrencyCode, &er.EffectiveDate, &er.RateToBase, &er.Source, &er.CreatedBy, &er.CreatedAt)
	return &er, err
}

func (r *ERPFinanceEnterpriseRepository) ResolveExchangeRate(ctx context.Context, code, asOfDate string) (*domain.ERPExchangeRate, error) {
	if code == "IDR" {
		return &domain.ERPExchangeRate{CurrencyCode: "IDR", EffectiveDate: asOfDate, RateToBase: 1, Source: "BASE"}, nil
	}
	var er domain.ERPExchangeRate
	err := r.db.QueryRow(ctx, `
		SELECT rate_id, currency_code, TO_CHAR(effective_date,'YYYY-MM-DD'), rate_to_base::float8, source, COALESCE(created_by,''), created_at
		FROM public.t_fin_exchange_rate
		WHERE tenant_id=$1 AND currency_code=$2 AND effective_date <= $3::date
		ORDER BY effective_date DESC LIMIT 1`, dnaTenantWriteID(ctx), code, asOfDate,
	).Scan(&er.RateID, &er.CurrencyCode, &er.EffectiveDate, &er.RateToBase, &er.Source, &er.CreatedBy, &er.CreatedAt)
	if err != nil {
		return nil, domain.ErrNotFound
	}
	return &er, nil
}

func (r *ERPFinanceEnterpriseRepository) ListForexRevals(ctx context.Context) ([]domain.FinForexReval, error) {
	rows, err := r.db.Query(ctx, `
		SELECT reval_id, reval_no, entity_id, period_ym, currency_code, foreign_balance::float8, book_rate::float8, closing_rate::float8, gain_loss_amount::float8, journal_id, status, COALESCE(notes,''), COALESCE(created_by,''), created_at
		FROM public.t_fin_forex_reval WHERE tenant_id=$1 ORDER BY reval_id DESC LIMIT 60`, dnaTenantWriteID(ctx))
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	out := make([]domain.FinForexReval, 0)
	for rows.Next() {
		var fv domain.FinForexReval
		if err := rows.Scan(&fv.RevalID, &fv.RevalNo, &fv.EntityID, &fv.PeriodYM, &fv.CurrencyCode, &fv.ForeignBalance, &fv.BookRate, &fv.ClosingRate, &fv.GainLossAmount, &fv.JournalID, &fv.Status, &fv.Notes, &fv.CreatedBy, &fv.CreatedAt); err != nil {
			return nil, err
		}
		out = append(out, fv)
	}
	return out, rows.Err()
}

func (r *ERPFinanceEnterpriseRepository) RunForexRevaluation(ctx context.Context, in domain.FinForexRevalInput, actor string) (*domain.FinForexReval, error) {
	tID := dnaTenantWriteID(ctx)
	entID := r.defaultEntityFe(ctx, tID, in.EntityID)
	gl := service.ComputeForexRevaluation(in.ForeignBalance, in.BookRate, in.ClosingRate)
	var out domain.FinForexReval
	err := database.WithTx(ctx, r.db, pgx.TxOptions{}, func(tx pgx.Tx) error {
		no, err := nextERPDocNo(ctx, tx, tID, "FXR", "FXR")
		if err != nil {
			return err
		}
		absGL := gl
		if absGL < 0 {
			absGL = -absGL
		}
		jID := postFeJournalTx(ctx, tx, tID, entID, "JRN-"+no, time.Now().Format("2006-01-02"), "FOREX_REVAL", no, no, fmt.Sprintf("Revaluasi kurs %s %s (GL %.2f)", in.CurrencyCode, in.PeriodYM, gl), no, actor, absGL, nil, nil)
		return tx.QueryRow(ctx, `
			INSERT INTO public.t_fin_forex_reval (reval_no, tenant_id, entity_id, period_ym, currency_code, foreign_balance, book_rate, closing_rate, gain_loss_amount, journal_id, status, notes, created_by)
			VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,'POSTED',NULLIF($11,''),$12)
			RETURNING reval_id, reval_no, entity_id, period_ym, currency_code, foreign_balance::float8, book_rate::float8, closing_rate::float8, gain_loss_amount::float8, journal_id, status, COALESCE(notes,''), COALESCE(created_by,''), created_at`,
			no, tID, entID, in.PeriodYM, in.CurrencyCode, in.ForeignBalance, in.BookRate, in.ClosingRate, gl, jID, in.Notes, actor,
		).Scan(&out.RevalID, &out.RevalNo, &out.EntityID, &out.PeriodYM, &out.CurrencyCode, &out.ForeignBalance, &out.BookRate, &out.ClosingRate, &out.GainLossAmount, &out.JournalID, &out.Status, &out.Notes, &out.CreatedBy, &out.CreatedAt)
	})
	return &out, err
}
