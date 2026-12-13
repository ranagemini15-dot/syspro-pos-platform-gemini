package postgres

import (
	"context"
	"errors"
	"fmt"
	"math"
	"strconv"
	"strings"
	"time"

	"github.com/jackc/pgx/v5"

	"syspro-pos/backend/internal/database"
	"syspro-pos/backend/internal/domain"
)

func computeMonthlyDepr(cost, salvage, accum float64, lifeMonths int, method string) float64 {
	if lifeMonths <= 0 {
		return 0
	}
	bookVal := accRound2(cost - accum)
	depreciableRem := accRound2(bookVal - salvage)
	if depreciableRem <= 0.005 {
		return 0
	}
	var raw float64
	if strings.EqualFold(method, "DECLINING_BALANCE") {
		years := float64(lifeMonths) / 12.0
		if years <= 0 {
			years = 1
		}
		annualRate := math.Min(1.0, 2.0/years)
		raw = accRound2(bookVal * annualRate / 12.0)
	} else {
		raw = accRound2((cost - salvage) / float64(lifeMonths))
	}
	if raw > depreciableRem {
		return depreciableRem
	}
	return accRound2(math.Max(0, raw))
}

func periodLastDayISO(year, month int) (string, error) {
	if year < 2000 || year > 2100 || month < 1 || month > 12 {
		return "", fmt.Errorf("%w: periode penyusutan tidak valid (%d-%02d)", domain.ErrInvalidInput, year, month)
	}
	lastDay := time.Date(year, time.Month(month+1), 0, 0, 0, 0, 0, time.UTC)
	return lastDay.Format("2006-01-02"), nil
}

func (r *AccountingRepository) ListFixedAssets(ctx context.Context, f domain.AccFixedAssetFilter) ([]domain.AccFixedAsset, error) {
	_, entID, err := r.ResolveEntityContext(ctx, f.TenantID, f.EntityID)
	if err != nil {
		return nil, err
	}
	rows, err := r.pool.Query(ctx, `
SELECT
a.asset_id, a.asset_code, a.tenant_id, a.entity_id, a.branch_id, a.outlet_id,
a.asset_name, a.category, TO_CHAR(a.acquisition_date, 'YYYY-MM-DD'),
a.acquisition_cost::float8, a.salvage_value::float8, a.useful_life_months, a.depreciation_method,
a.accumulated_depreciation::float8, TO_CHAR(a.last_depreciation_date, 'YYYY-MM-DD'),
a.asset_account_id, ca.account_code, ca.account_name,
a.accum_depr_account_id, cacc.account_code,
a.depr_expense_account_id, cexp.account_code,
a.acquisition_journal_id, ja.journal_no,
a.source_doc_no, a.location_note, a.notes, a.status,
TO_CHAR(a.disposal_date, 'YYYY-MM-DD'), a.disposal_proceeds::float8, a.disposal_gain_loss::float8,
a.disposal_reason, a.disposal_journal_id, jd.journal_no,
a.created_by, a.created_at
FROM public.t_acc_fixed_asset a
INNER JOIN public.t_acc_coa ca ON ca.account_id = a.asset_account_id
INNER JOIN public.t_acc_coa cacc ON cacc.account_id = a.accum_depr_account_id
INNER JOIN public.t_acc_coa cexp ON cexp.account_id = a.depr_expense_account_id
LEFT JOIN public.t_acc_journal_entry ja ON ja.journal_id = a.acquisition_journal_id
LEFT JOIN public.t_acc_journal_entry jd ON jd.journal_id = a.disposal_journal_id
WHERE a.entity_id = $1
  AND ($2::bigint IS NULL OR a.branch_id = $2::bigint)
  AND ($3::bigint IS NULL OR a.outlet_id = $3::bigint)
  AND ($4 = '' OR a.status = $4)
  AND ($5 = '' OR a.category = $5)
  AND ($6 = '' OR a.asset_code ILIKE '%' || $6 || '%'
       OR a.asset_name ILIKE '%' || $6 || '%'
       OR COALESCE(a.location_note, '') ILIKE '%' || $6 || '%')
ORDER BY CASE a.status WHEN 'ACTIVE' THEN 0 WHEN 'FULLY_DEPRECIATED' THEN 1 ELSE 2 END,
         a.acquisition_date DESC, a.asset_id DESC
LIMIT 300
`, entID, f.BranchID, f.OutletID, strings.ToUpper(strings.TrimSpace(f.Status)),
		strings.ToUpper(strings.TrimSpace(f.Category)), strings.TrimSpace(f.Search))
	if err != nil {
		return nil, fmt.Errorf("list fixed assets: %w", err)
	}
	defer rows.Close()

	out := make([]domain.AccFixedAsset, 0)
	for rows.Next() {
		var d domain.AccFixedAsset
		if err := rows.Scan(
			&d.AssetID, &d.AssetCode, &d.TenantID, &d.EntityID, &d.BranchID, &d.OutletID,
			&d.AssetName, &d.Category, &d.AcquisitionDate,
			&d.AcquisitionCost, &d.SalvageValue, &d.UsefulLifeMonths, &d.DepreciationMethod,
			&d.AccumulatedDepreciation, &d.LastDepreciationDate,
			&d.AssetAccountID, &d.AssetAccountCode, &d.AssetAccountName,
			&d.AccumDeprAccountID, &d.AccumDeprAccountCode,
			&d.DeprExpenseAccountID, &d.DeprExpenseAccountCode,
			&d.AcquisitionJournalID, &d.AcquisitionJournalNo,
			&d.SourceDocNo, &d.LocationNote, &d.Notes, &d.Status,
			&d.DisposalDate, &d.DisposalProceeds, &d.DisposalGainLoss,
			&d.DisposalReason, &d.DisposalJournalID, &d.DisposalJournalNo,
			&d.CreatedBy, &d.CreatedAt,
		); err != nil {
			return nil, err
		}
		d.BookValue = accRound2(math.Max(0, d.AcquisitionCost-d.AccumulatedDepreciation))
		if d.Status == "ACTIVE" {
			d.MonthlyDeprEstimate = computeMonthlyDepr(d.AcquisitionCost, d.SalvageValue, d.AccumulatedDepreciation, d.UsefulLifeMonths, d.DepreciationMethod)
		}
		out = append(out, d)
	}
	return out, rows.Err()
}

func (r *AccountingRepository) GetFixedAssetByID(ctx context.Context, tenantID *int64, assetID int64) (*domain.AccFixedAsset, error) {
	var d domain.AccFixedAsset
	err := r.pool.QueryRow(ctx, `
SELECT
a.asset_id, a.asset_code, a.tenant_id, a.entity_id, a.branch_id, a.outlet_id,
a.asset_name, a.category, TO_CHAR(a.acquisition_date, 'YYYY-MM-DD'),
a.acquisition_cost::float8, a.salvage_value::float8, a.useful_life_months, a.depreciation_method,
a.accumulated_depreciation::float8, TO_CHAR(a.last_depreciation_date, 'YYYY-MM-DD'),
a.asset_account_id, ca.account_code, ca.account_name,
a.accum_depr_account_id, cacc.account_code,
a.depr_expense_account_id, cexp.account_code,
a.acquisition_journal_id, ja.journal_no,
a.source_doc_no, a.location_note, a.notes, a.status,
TO_CHAR(a.disposal_date, 'YYYY-MM-DD'), a.disposal_proceeds::float8, a.disposal_gain_loss::float8,
a.disposal_reason, a.disposal_journal_id, jd.journal_no,
a.created_by, a.created_at
FROM public.t_acc_fixed_asset a
INNER JOIN public.t_acc_coa ca ON ca.account_id = a.asset_account_id
INNER JOIN public.t_acc_coa cacc ON cacc.account_id = a.accum_depr_account_id
INNER JOIN public.t_acc_coa cexp ON cexp.account_id = a.depr_expense_account_id
LEFT JOIN public.t_acc_journal_entry ja ON ja.journal_id = a.acquisition_journal_id
LEFT JOIN public.t_acc_journal_entry jd ON jd.journal_id = a.disposal_journal_id
WHERE a.asset_id = $1 AND ($2::bigint IS NULL OR a.tenant_id = $2::bigint)
`, assetID, tenantID).Scan(
		&d.AssetID, &d.AssetCode, &d.TenantID, &d.EntityID, &d.BranchID, &d.OutletID,
		&d.AssetName, &d.Category, &d.AcquisitionDate,
		&d.AcquisitionCost, &d.SalvageValue, &d.UsefulLifeMonths, &d.DepreciationMethod,
		&d.AccumulatedDepreciation, &d.LastDepreciationDate,
		&d.AssetAccountID, &d.AssetAccountCode, &d.AssetAccountName,
		&d.AccumDeprAccountID, &d.AccumDeprAccountCode,
		&d.DeprExpenseAccountID, &d.DeprExpenseAccountCode,
		&d.AcquisitionJournalID, &d.AcquisitionJournalNo,
		&d.SourceDocNo, &d.LocationNote, &d.Notes, &d.Status,
		&d.DisposalDate, &d.DisposalProceeds, &d.DisposalGainLoss,
		&d.DisposalReason, &d.DisposalJournalID, &d.DisposalJournalNo,
		&d.CreatedBy, &d.CreatedAt,
	)
	if err != nil {
		if errors.Is(err, pgx.ErrNoRows) {
			return nil, domain.ErrNotFound
		}
		return nil, err
	}
	d.BookValue = accRound2(math.Max(0, d.AcquisitionCost-d.AccumulatedDepreciation))
	if d.Status == "ACTIVE" {
		d.MonthlyDeprEstimate = computeMonthlyDepr(d.AcquisitionCost, d.SalvageValue, d.AccumulatedDepreciation, d.UsefulLifeMonths, d.DepreciationMethod)
	}
	return &d, nil
}

func (r *AccountingRepository) CreateFixedAsset(ctx context.Context, tenantID *int64, in domain.AccFixedAssetCreateInput, actor string) (*domain.AccFixedAsset, error) {
	tID, entID, err := r.ResolveEntityContext(ctx, tenantID, in.EntityID)
	if err != nil {
		return nil, err
	}
	acqDate := strings.TrimSpace(in.AcquisitionDate)
	if _, err := time.Parse("2006-01-02", acqDate); err != nil {
		return nil, fmt.Errorf("%w: format acquisition_date harus YYYY-MM-DD", domain.ErrInvalidInput)
	}
	cost := accRound2(in.AcquisitionCost)
	salvage := accRound2(math.Max(0, in.SalvageValue))
	initAccum := accRound2(math.Max(0, in.InitialAccumDepr))
	if cost <= 0 || salvage > cost {
		return nil, fmt.Errorf("%w: harga perolehan harus > 0 dan nilai residu tidak boleh melebihi harga perolehan", domain.ErrInvalidInput)
	}
	if initAccum > accRound2(cost-salvage) {
		return nil, fmt.Errorf("%w: akumulasi penyusutan awal melebihi nilai yang dapat disusutkan", domain.ErrInvalidInput)
	}
	cat := strings.ToUpper(strings.TrimSpace(in.Category))
	if cat == "" {
		cat = "EQUIPMENT"
	}
	method := strings.ToUpper(strings.TrimSpace(in.DepreciationMethod))
	if method == "" {
		method = "STRAIGHT_LINE"
	}
	if method != "STRAIGHT_LINE" && method != "DECLINING_BALANCE" {
		return nil, fmt.Errorf("%w: depreciation_method harus STRAIGHT_LINE atau DECLINING_BALANCE", domain.ErrInvalidInput)
	}

	var assetID int64
	err = database.WithTx(ctx, r.pool, pgx.TxOptions{}, func(tx pgx.Tx) error {
		brID := finResolveBranchFromOutletTx(ctx, tx, in.BranchID, in.OutletID)

		assetAccID := in.AssetAccountID
		if assetAccID <= 0 {
			id, err := accResolveMappedAccountTx(ctx, tx, entID, nil, "FIXED_ASSET_DEFAULT", "")
			if err != nil {
				return err
			}
			assetAccID = id
		}
		accumAccID := in.AccumDeprAccountID
		if accumAccID <= 0 {
			id, err := accResolveMappedAccountTx(ctx, tx, entID, nil, "ACCUM_DEPRECIATION", "")
			if err != nil {
				return err
			}
			accumAccID = id
		}
		expAccID := in.DeprExpenseAccountID
		if expAccID <= 0 {
			id, err := accResolveMappedAccountTx(ctx, tx, entID, nil, "DEPRECIATION_EXPENSE", "")
			if err != nil {
				return err
			}
			expAccID = id
		}

		assetCode := strings.ToUpper(strings.TrimSpace(in.AssetCode))
		if assetCode == "" {
			code, err := finGenerateDocNoTx(ctx, tx, "public.t_acc_fixed_asset", "asset_code", entID, "FA", acqDate)
			if err != nil {
				return err
			}
			assetCode = code
		}

		status := "ACTIVE"
		if accRound2(cost-initAccum) <= salvage+0.01 {
			status = "FULLY_DEPRECIATED"
		}

		var acqJournalID *int64
		if in.PostAcquisitionJournal {
			if in.OffsetAccountID <= 0 {
				return fmt.Errorf("%w: offset_account_id wajib diisi jika posting jurnal perolehan diaktifkan", domain.ErrInvalidInput)
			}
			jLines := []domain.AccJournalLineInput{
				{
					AccountID: assetAccID, Debit: cost, BranchID: brID, OutletID: in.OutletID,
					CashflowCategory: "INVESTING", Memo: fmt.Sprintf("Kapitalisasi Aset Tetap %s — %s", assetCode, strings.TrimSpace(in.AssetName)),
				},
			}
			if initAccum > 0.005 {
				jLines = append(jLines,
					domain.AccJournalLineInput{
						AccountID: accumAccID, Credit: initAccum, BranchID: brID, OutletID: in.OutletID,
						Memo: "Akumulasi Penyusutan Awal " + assetCode,
					},
					domain.AccJournalLineInput{
						AccountID: in.OffsetAccountID, Credit: accRound2(cost - initAccum), BranchID: brID, OutletID: in.OutletID,
						CashflowCategory: "INVESTING", Memo: "Lawan Perolehan Aset Tetap " + assetCode,
					},
				)
			} else {
				jLines = append(jLines, domain.AccJournalLineInput{
					AccountID: in.OffsetAccountID, Credit: cost, BranchID: brID, OutletID: in.OutletID,
					CashflowCategory: "INVESTING", Memo: "Lawan Perolehan Aset Tetap " + assetCode,
				})
			}
			jID, err := accCreateJournalTx(ctx, tx, accInternalJournalParams{
				TenantID:       tID,
				EntityID:       entID,
				BranchID:       brID,
				OutletID:       in.OutletID,
				JournalDate:    acqDate,
				JournalType:    "FIXED_ASSET_ACQ",
				SourceModule:   "FIXED_ASSET",
				SourceDocNo:    assetCode,
				Description:    fmt.Sprintf("[ASET %s] Perolehan %s", assetCode, strings.TrimSpace(in.AssetName)),
				IdempotencyKey: "FA_ACQ:" + assetCode,
				Actor:          actor,
				PostImmediate:  true,
				Lines:          jLines,
			})
			if err != nil {
				return err
			}
			acqJournalID = &jID
		}

		return tx.QueryRow(ctx, `
INSERT INTO public.t_acc_fixed_asset (
asset_code, tenant_id, entity_id, branch_id, outlet_id,
asset_name, category, acquisition_date, acquisition_cost, salvage_value,
useful_life_months, depreciation_method, accumulated_depreciation,
asset_account_id, accum_depr_account_id, depr_expense_account_id,
acquisition_journal_id, source_doc_no, location_note, notes, status, created_by
)
VALUES (
$1, $2, $3, $4, $5,
$6, $7, $8::date, $9, $10,
$11, $12, $13,
$14, $15, $16,
$17, NULLIF($18, ''), NULLIF($19, ''), NULLIF($20, ''), $21, $22
)
RETURNING asset_id
`, assetCode, tID, entID, brID, in.OutletID,
			strings.TrimSpace(in.AssetName), cat, acqDate, cost, salvage,
			in.UsefulLifeMonths, method, initAccum,
			assetAccID, accumAccID, expAccID,
			acqJournalID, strings.TrimSpace(in.SourceDocNo), strings.TrimSpace(in.LocationNote), strings.TrimSpace(in.Notes), status, actor,
		).Scan(&assetID)
	})
	if err != nil {
		return nil, err
	}
	return r.GetFixedAssetByID(ctx, tenantID, assetID)
}

func (r *AccountingRepository) PreviewMonthlyDepreciation(
	ctx context.Context,
	tenantID *int64,
	entityID int64,
	year, month int,
) (*domain.AccDepreciationPreviewResult, error) {
	_, entID, err := r.ResolveEntityContext(ctx, tenantID, entityID)
	if err != nil {
		return nil, err
	}
	deprDate, err := periodLastDayISO(year, month)
	if err != nil {
		return nil, err
	}

	rows, err := r.pool.Query(ctx, `
SELECT
a.asset_id, a.asset_code, a.asset_name, a.category, a.branch_id, a.outlet_id,
a.depreciation_method, a.acquisition_cost::float8, a.salvage_value::float8,
a.useful_life_months, a.accumulated_depreciation::float8,
a.depr_expense_account_id, a.accum_depr_account_id
FROM public.t_acc_fixed_asset a
WHERE a.entity_id = $1
  AND a.status = 'ACTIVE'
  AND a.acquisition_date <= $2::date
  AND (a.acquisition_cost - a.accumulated_depreciation) > (a.salvage_value + 0.01)
  AND NOT EXISTS (
      SELECT 1 FROM public.t_acc_depreciation_schedule ds
      WHERE ds.asset_id = a.asset_id
        AND ds.period_year = $3
        AND ds.period_month = $4
        AND ds.status = 'POSTED'
  )
ORDER BY a.asset_code ASC
`, entID, deprDate, year, month)
	if err != nil {
		return nil, fmt.Errorf("preview depreciation: %w", err)
	}
	defer rows.Close()

	res := &domain.AccDepreciationPreviewResult{
		EntityID:         entID,
		PeriodYear:       year,
		PeriodMonth:      month,
		DepreciationDate: deprDate,
		Items:            []domain.AccDepreciationPreviewItem{},
	}
	for rows.Next() {
		var it domain.AccDepreciationPreviewItem
		var lifeMonths int
		if err := rows.Scan(
			&it.AssetID, &it.AssetCode, &it.AssetName, &it.Category, &it.BranchID, &it.OutletID,
			&it.DepreciationMethod, &it.AcquisitionCost, &it.SalvageValue,
			&lifeMonths, &it.AccumulatedBefore,
			&it.DeprExpenseAccountID, &it.AccumDeprAccountID,
		); err != nil {
			return nil, err
		}
		it.BookValueBefore = accRound2(it.AcquisitionCost - it.AccumulatedBefore)
		it.DepreciationAmount = computeMonthlyDepr(it.AcquisitionCost, it.SalvageValue, it.AccumulatedBefore, lifeMonths, it.DepreciationMethod)
		if it.DepreciationAmount <= 0.005 {
			continue
		}
		it.BookValueAfter = accRound2(it.BookValueBefore - it.DepreciationAmount)
		res.Items = append(res.Items, it)
		res.TotalAmount = accRound2(res.TotalAmount + it.DepreciationAmount)
	}
	res.EligibleCount = len(res.Items)
	return res, rows.Err()
}

func (r *AccountingRepository) RunMonthlyDepreciation(
	ctx context.Context,
	tenantID *int64,
	in domain.AccRunDepreciationInput,
	actor string,
) (*domain.AccRunDepreciationResult, error) {
	tID, entID, err := r.ResolveEntityContext(ctx, tenantID, in.EntityID)
	if err != nil {
		return nil, err
	}
	deprDate, err := periodLastDayISO(in.PeriodYear, in.PeriodMonth)
	if err != nil {
		return nil, err
	}

	out := &domain.AccRunDepreciationResult{
		EntityID:         entID,
		PeriodYear:       in.PeriodYear,
		PeriodMonth:      in.PeriodMonth,
		DepreciationDate: deprDate,
	}

	err = database.WithTx(ctx, r.pool, pgx.TxOptions{}, func(tx pgx.Tx) error {
		rows, err := tx.Query(ctx, `
SELECT
a.asset_id, a.asset_code, a.asset_name, a.branch_id, a.outlet_id,
a.depreciation_method, a.acquisition_cost::float8, a.salvage_value::float8,
a.useful_life_months, a.accumulated_depreciation::float8,
a.depr_expense_account_id, a.accum_depr_account_id
FROM public.t_acc_fixed_asset a
WHERE a.entity_id = $1
  AND a.status = 'ACTIVE'
  AND a.acquisition_date <= $2::date
  AND (a.acquisition_cost - a.accumulated_depreciation) > (a.salvage_value + 0.01)
  AND NOT EXISTS (
      SELECT 1 FROM public.t_acc_depreciation_schedule ds
      WHERE ds.asset_id = a.asset_id
        AND ds.period_year = $3
        AND ds.period_month = $4
        AND ds.status = 'POSTED'
  )
ORDER BY a.asset_code ASC
FOR UPDATE
`, entID, deprDate, in.PeriodYear, in.PeriodMonth)
		if err != nil {
			return err
		}
		type assetRow struct {
			id, expAcc, accumAcc int64
			brID, outID          *int64
			code, name, method   string
			cost, salvage, accum float64
			life                 int
			deprAmt              float64
		}
		list := make([]assetRow, 0)
		for rows.Next() {
			var a assetRow
			if err := rows.Scan(
				&a.id, &a.code, &a.name, &a.brID, &a.outID,
				&a.method, &a.cost, &a.salvage, &a.life, &a.accum,
				&a.expAcc, &a.accumAcc,
			); err != nil {
				rows.Close()
				return err
			}
			a.deprAmt = computeMonthlyDepr(a.cost, a.salvage, a.accum, a.life, a.method)
			if a.deprAmt > 0.005 {
				list = append(list, a)
			}
		}
		rows.Close()

		if len(list) == 0 {
			return fmt.Errorf("%w: tidak ada aset aktif yang perlu disusutkan untuk periode %d-%02d", domain.ErrNotFound, in.PeriodYear, in.PeriodMonth)
		}

		jLines := make([]domain.AccJournalLineInput, 0, len(list)*2)
		var totalDepr float64
		for _, a := range list {
			totalDepr = accRound2(totalDepr + a.deprAmt)
			jLines = append(jLines,
				domain.AccJournalLineInput{
					AccountID: a.expAcc, Debit: a.deprAmt, BranchID: a.brID, OutletID: a.outID,
					Memo: fmt.Sprintf("Penyusutan %d-%02d: %s — %s", in.PeriodYear, in.PeriodMonth, a.code, a.name),
				},
				domain.AccJournalLineInput{
					AccountID: a.accumAcc, Credit: a.deprAmt, BranchID: a.brID, OutletID: a.outID,
					Memo: fmt.Sprintf("Akum. Penyusutan %d-%02d: %s", in.PeriodYear, in.PeriodMonth, a.code),
				},
			)
		}

		docNo := fmt.Sprintf("DEPR-%d%02d", in.PeriodYear, in.PeriodMonth)
		jID, err := accCreateJournalTx(ctx, tx, accInternalJournalParams{
			TenantID:      tID,
			EntityID:      entID,
			JournalDate:   deprDate,
			JournalType:   "FIXED_ASSET_DEPR",
			SourceModule:  "FIXED_ASSET_DEPR",
			SourceDocNo:   docNo,
			Description:   fmt.Sprintf("[PENYUSUTAN %d-%02d] Penyusutan Bulanan %d Aset Tetap (PSAK 216)", in.PeriodYear, in.PeriodMonth, len(list)),
			Actor:         actor,
			PostImmediate: true,
			Lines:         jLines,
		})
		if err != nil {
			return err
		}

		var jNo string
		_ = tx.QueryRow(ctx, `SELECT journal_no FROM public.t_acc_journal_entry WHERE journal_id = $1`, jID).Scan(&jNo)

		for _, a := range list {
			newAccum := accRound2(a.accum + a.deprAmt)
			newBook := accRound2(math.Max(0, a.cost-newAccum))
			nextStatus := "ACTIVE"
			if newBook <= a.salvage+0.01 {
				nextStatus = "FULLY_DEPRECIATED"
			}
			if _, err := tx.Exec(ctx, `
INSERT INTO public.t_acc_depreciation_schedule (
tenant_id, entity_id, asset_id, period_year, period_month,
depreciation_date, depreciation_amount, accum_after, book_value_after,
journal_id, status, created_by
)
VALUES ($1, $2, $3, $4, $5, $6::date, $7, $8, $9, $10, 'POSTED', $11)
`, tID, entID, a.id, in.PeriodYear, in.PeriodMonth, deprDate, a.deprAmt, newAccum, newBook, jID, actor); err != nil {
				return fmt.Errorf("insert depreciation schedule (%s): %w", a.code, err)
			}
			if _, err := tx.Exec(ctx, `
UPDATE public.t_acc_fixed_asset
SET accumulated_depreciation = $2, last_depreciation_date = $3::date,
    status = $4, updated_at = NOW()
WHERE asset_id = $1
`, a.id, newAccum, deprDate, nextStatus); err != nil {
				return err
			}
		}

		out.AssetsPosted = len(list)
		out.TotalAmount = totalDepr
		out.JournalID = jID
		out.JournalNo = jNo
		return nil
	})
	if err != nil {
		return nil, err
	}
	return out, nil
}

func (r *AccountingRepository) ListDepreciationHistory(ctx context.Context, tenantID *int64, entityID, assetID int64, year int) ([]domain.AccDepreciationScheduleRow, error) {
	_, entID, err := r.ResolveEntityContext(ctx, tenantID, entityID)
	if err != nil {
		return nil, err
	}
	rows, err := r.pool.Query(ctx, `
SELECT
ds.schedule_id, ds.asset_id, a.asset_code, a.asset_name,
ds.period_year, ds.period_month, TO_CHAR(ds.depreciation_date, 'YYYY-MM-DD'),
ds.depreciation_amount::float8, ds.accum_after::float8, ds.book_value_after::float8,
ds.journal_id, je.journal_no, ds.status, ds.created_by, ds.created_at
FROM public.t_acc_depreciation_schedule ds
INNER JOIN public.t_acc_fixed_asset a ON a.asset_id = ds.asset_id
LEFT JOIN public.t_acc_journal_entry je ON je.journal_id = ds.journal_id
WHERE ds.entity_id = $1
  AND ($2::bigint <= 0 OR ds.asset_id = $2::bigint)
  AND ($3::int <= 0 OR ds.period_year = $3::int)
ORDER BY ds.period_year DESC, ds.period_month DESC, a.asset_code ASC
LIMIT 400
`, entID, assetID, year)
	if err != nil {
		return nil, fmt.Errorf("list depreciation history: %w", err)
	}
	defer rows.Close()

	out := make([]domain.AccDepreciationScheduleRow, 0)
	for rows.Next() {
		var row domain.AccDepreciationScheduleRow
		if err := rows.Scan(
			&row.ScheduleID, &row.AssetID, &row.AssetCode, &row.AssetName,
			&row.PeriodYear, &row.PeriodMonth, &row.DepreciationDate,
			&row.DepreciationAmount, &row.AccumAfter, &row.BookValueAfter,
			&row.JournalID, &row.JournalNo, &row.Status, &row.CreatedBy, &row.CreatedAt,
		); err != nil {
			return nil, err
		}
		out = append(out, row)
	}
	return out, rows.Err()
}

func (r *AccountingRepository) DisposeFixedAsset(
	ctx context.Context,
	tenantID *int64,
	assetID int64,
	in domain.AccDisposeAssetInput,
	actor string,
) (*domain.AccFixedAsset, error) {
	dispDate := strings.TrimSpace(in.DisposalDate)
	if _, err := time.Parse("2006-01-02", dispDate); err != nil {
		return nil, fmt.Errorf("%w: format disposal_date harus YYYY-MM-DD", domain.ErrInvalidInput)
	}
	proceeds := accRound2(math.Max(0, in.DisposalProceeds))
	reason := strings.TrimSpace(in.Reason)
	if reason == "" {
		return nil, fmt.Errorf("%w: alasan pelepasan aset wajib diisi", domain.ErrInvalidInput)
	}

	err := database.WithTx(ctx, r.pool, pgx.TxOptions{}, func(tx pgx.Tx) error {
		var tID, entID, assetAccID, accumAccID int64
		var brID, outID *int64
		var code, name, status string
		var cost, accum float64

		if err := tx.QueryRow(ctx, `
SELECT tenant_id, entity_id, branch_id, outlet_id, asset_code, asset_name,
       acquisition_cost::float8, accumulated_depreciation::float8,
       asset_account_id, accum_depr_account_id, status
FROM public.t_acc_fixed_asset
WHERE asset_id = $1 AND ($2::bigint IS NULL OR tenant_id = $2::bigint)
FOR UPDATE
`, assetID, tenantID).Scan(
			&tID, &entID, &brID, &outID, &code, &name,
			&cost, &accum, &assetAccID, &accumAccID, &status,
		); err != nil {
			if errors.Is(err, pgx.ErrNoRows) {
				return domain.ErrNotFound
			}
			return err
		}
		if status == "DISPOSED" {
			return fmt.Errorf("%w: aset %s sudah berstatus DISPOSED", domain.ErrInvalidInput, code)
		}
		if proceeds > 0.005 {
			if in.CashAccountID <= 0 {
				return fmt.Errorf("%w: akun Kas/Bank penerima wajib dipilih jika hasil penjualan > 0", domain.ErrInvalidInput)
			}
			if err := finCheckCashBankAccountTx(ctx, tx, entID, in.CashAccountID); err != nil {
				return err
			}
		}

		bookVal := accRound2(cost - accum)
		gainLoss := accRound2(proceeds - bookVal)

		jLines := make([]domain.AccJournalLineInput, 0, 4)
		if proceeds > 0.005 {
			jLines = append(jLines, domain.AccJournalLineInput{
				AccountID: in.CashAccountID, Debit: proceeds, BranchID: brID, OutletID: outID,
				CashflowCategory: "INVESTING", Memo: fmt.Sprintf("Penerimaan Penjualan Aset %s", code),
			})
		}
		if accum > 0.005 {
			jLines = append(jLines, domain.AccJournalLineInput{
				AccountID: accumAccID, Debit: accum, BranchID: brID, OutletID: outID,
				Memo: fmt.Sprintf("Penghapusan Akum. Penyusutan %s", code),
			})
		}
		if gainLoss < -0.005 {
			lossAcc, err := accResolveAccountWithFallbackTx(ctx, tx, entID, nil, "ASSET_DISPOSAL_LOSS", "CASH_OVER_SHORT", "")
			if err != nil {
				return err
			}
			jLines = append(jLines, domain.AccJournalLineInput{
				AccountID: lossAcc, Debit: accRound2(-gainLoss), BranchID: brID, OutletID: outID,
				Memo: fmt.Sprintf("Rugi Pelepasan Aset %s (%s)", code, reason),
			})
		}

		jLines = append(jLines, domain.AccJournalLineInput{
			AccountID: assetAccID, Credit: cost, BranchID: brID, OutletID: outID,
			CashflowCategory: "INVESTING", Memo: fmt.Sprintf("Penghentian Pengakuan Aset %s — %s", code, name),
		})

		if gainLoss > 0.005 {
			gainAcc, err := accResolveAccountWithFallbackTx(ctx, tx, entID, nil, "ASSET_DISPOSAL_GAIN", "EVENT_DP_FORFEITED_REV", "")
			if err != nil {
				return err
			}
			jLines = append(jLines, domain.AccJournalLineInput{
				AccountID: gainAcc, Credit: gainLoss, BranchID: brID, OutletID: outID,
				Memo: fmt.Sprintf("Laba Penjualan Aset %s", code),
			})
		}

		jID, err := accCreateJournalTx(ctx, tx, accInternalJournalParams{
			TenantID:       tID,
			EntityID:       entID,
			BranchID:       brID,
			OutletID:       outID,
			JournalDate:    dispDate,
			JournalType:    "FIXED_ASSET_DISPOSAL",
			SourceModule:   "FIXED_ASSET_DISPOSAL",
			SourceDocID:    strconv.FormatInt(assetID, 10),
			SourceDocNo:    code,
			Description:    fmt.Sprintf("[DISPOSAL %s] Pelepasan %s — %s", code, name, reason),
			IdempotencyKey: "FA_DISP:" + code,
			Actor:          actor,
			PostImmediate:  true,
			Lines:          jLines,
		})
		if err != nil {
			return err
		}

		_, err = tx.Exec(ctx, `
UPDATE public.t_acc_fixed_asset
SET status = 'DISPOSED', disposal_date = $2::date, disposal_proceeds = $3,
    disposal_gain_loss = $4, disposal_reason = $5, disposal_journal_id = $6,
    updated_at = NOW()
WHERE asset_id = $1
`, assetID, dispDate, proceeds, gainLoss, reason, jID)
		return err
	})
	if err != nil {
		return nil, err
	}
	return r.GetFixedAssetByID(ctx, tenantID, assetID)
}
