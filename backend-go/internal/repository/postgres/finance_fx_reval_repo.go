package postgres

import (
	"context"
	"errors"
	"fmt"
	"math"
	"strings"
	"time"

	"github.com/jackc/pgx/v5"

	"syspro-pos/backend/internal/database"
	"syspro-pos/backend/internal/domain"
)

func finResolveClosingRate(ctx context.Context, q interface {
	QueryRow(context.Context, string, ...any) pgx.Row
}, entityID int64, currencyCode, revalDate string, overrides map[string]float64) (float64, bool) {
	cc := strings.ToUpper(strings.TrimSpace(currencyCode))
	if cc == "" || cc == "IDR" {
		return 1, true
	}
	if overrides != nil {
		if v, ok := overrides[cc]; ok && v > 0 {
			return v, true
		}
	}
	var rate float64
	err := q.QueryRow(ctx, `
SELECT rate::float8
FROM public.t_acc_exchange_rate
WHERE entity_id = $1 AND from_currency = $2 AND to_currency = 'IDR'
  AND effective_date <= $3::date
ORDER BY CASE rate_type WHEN 'BI_MIDDLE' THEN 1 WHEN 'TRANSACTION' THEN 2 ELSE 3 END,
         effective_date DESC, rate_id DESC
LIMIT 1
`, entityID, cc, revalDate).Scan(&rate)
	if err == nil && rate > 0 {
		return rate, true
	}
	return 0, false
}

func (r *AccountingRepository) PreviewFXRevaluation(
	ctx context.Context,
	tenantID *int64,
	entityID int64,
	revalDate string,
	ratesOverride map[string]float64,
) (*domain.FinFXRevalPreview, error) {
	_, entID, err := r.ResolveEntityContext(ctx, tenantID, entityID)
	if err != nil {
		return nil, err
	}
	dt := strings.TrimSpace(revalDate)
	if _, err := time.Parse("2006-01-02", dt); err != nil {
		dt = time.Now().Format("2006-01-02")
	}

	out := &domain.FinFXRevalPreview{
		EntityID:     entID,
		RevalDate:    dt,
		MissingRates: []string{},
		Lines:        []domain.FinFXRevalLine{},
	}
	missingSet := map[string]bool{}

	// 1. Posisi Saldo Kas & Bank Valas (Moneter)
	cRows, err := r.pool.Query(ctx, `
SELECT
c.account_id, c.account_code, c.account_name,
UPPER(COALESCE(NULLIF(l.currency_code, ''), 'IDR')) AS cc,
COALESCE(SUM(l.foreign_debit - l.foreign_credit), 0)::float8 AS f_bal,
COALESCE(SUM(l.debit - l.credit), 0)::float8 AS b_bal
FROM public.t_acc_journal_line l
INNER JOIN public.t_acc_journal_entry j ON j.journal_id = l.journal_id
INNER JOIN public.t_acc_coa c ON c.account_id = l.account_id
WHERE j.entity_id = $1
  AND j.status IN ('POSTED', 'REVERSED')
  AND j.journal_date <= $2::date
  AND c.is_cash_bank = TRUE
  AND UPPER(COALESCE(NULLIF(l.currency_code, ''), 'IDR')) <> 'IDR'
GROUP BY c.account_id, c.account_code, c.account_name, 4
HAVING ABS(COALESCE(SUM(l.foreign_debit - l.foreign_credit), 0)) > 0.005
ORDER BY c.account_code ASC, 4 ASC
`, entID, dt)
	if err != nil {
		return nil, fmt.Errorf("preview fx reval cash: %w", err)
	}
	for cRows.Next() {
		var ln domain.FinFXRevalLine
		ln.SourceKind = "CASH_BANK"
		if err := cRows.Scan(&ln.AccountID, &ln.AccountCode, &ln.AccountName, &ln.CurrencyCode, &ln.ForeignBalance, &ln.CarryingBase); err != nil {
			cRows.Close()
			return nil, err
		}
		ln.ReferenceLabel = fmt.Sprintf("Kas/Bank %s (%s)", ln.AccountCode, ln.CurrencyCode)
		rate, ok := finResolveClosingRate(ctx, r.pool, entID, ln.CurrencyCode, dt, ratesOverride)
		if !ok {
			if !missingSet[ln.CurrencyCode] {
				missingSet[ln.CurrencyCode] = true
				out.MissingRates = append(out.MissingRates, ln.CurrencyCode)
			}
			continue
		}
		ln.ClosingRate = rate
		ln.ForeignBalance = accRound2(ln.ForeignBalance)
		ln.CarryingBase = accRound2(ln.CarryingBase)
		ln.RevaluedBase = accRound2(ln.ForeignBalance * rate)
		ln.DiffBase = accRound2(ln.RevaluedBase - ln.CarryingBase)
		if math.Abs(ln.DiffBase) <= 0.005 {
			continue
		}
		if ln.DiffBase > 0 {
			out.TotalGainBase = accRound2(out.TotalGainBase + ln.DiffBase)
		} else {
			out.TotalLossBase = accRound2(out.TotalLossBase + (-ln.DiffBase))
		}
		out.Lines = append(out.Lines, ln)
	}
	cRows.Close()

	// 2. Open Items Valas (Piutang AR / Utang AP Terbuka)
	oRows, err := r.pool.Query(ctx, `
SELECT
oi.open_item_id, oi.item_category, oi.account_id, c.account_code, c.account_name,
oi.source_doc_no, oi.partner_type, oi.partner_id, COALESCE(oi.partner_name, oi.partner_id, ''),
UPPER(COALESCE(NULLIF(oi.currency_code, ''), 'IDR')) AS cc,
GREATEST(0, COALESCE(oi.foreign_original_amount, 0) - COALESCE(oi.foreign_settled_amount, 0))::float8 AS rem_f,
oi.remaining_amount::float8 AS rem_b
FROM public.t_acc_open_item oi
INNER JOIN public.t_acc_coa c ON c.account_id = oi.account_id
WHERE oi.entity_id = $1
  AND oi.status IN ('OPEN', 'PARTIAL')
  AND oi.doc_date <= $2::date
  AND UPPER(COALESCE(NULLIF(oi.currency_code, ''), 'IDR')) <> 'IDR'
  AND GREATEST(0, COALESCE(oi.foreign_original_amount, 0) - COALESCE(oi.foreign_settled_amount, 0)) > 0.005
ORDER BY oi.item_category ASC, oi.source_doc_no ASC
`, entID, dt)
	if err != nil {
		return nil, fmt.Errorf("preview fx reval open items: %w", err)
	}
	for oRows.Next() {
		var oid int64
		var cat, docNo, pName string
		var ln domain.FinFXRevalLine
		ln.SourceKind = "OPEN_ITEM"
		if err := oRows.Scan(
			&oid, &cat, &ln.AccountID, &ln.AccountCode, &ln.AccountName,
			&docNo, &ln.PartnerType, &ln.PartnerID, &pName,
			&ln.CurrencyCode, &ln.ForeignBalance, &ln.CarryingBase,
		); err != nil {
			oRows.Close()
			return nil, err
		}
		ln.OpenItemID = &oid
		ln.ReferenceLabel = fmt.Sprintf("%s · %s (%s)", docNo, pName, cat)
		rate, ok := finResolveClosingRate(ctx, r.pool, entID, ln.CurrencyCode, dt, ratesOverride)
		if !ok {
			if !missingSet[ln.CurrencyCode] {
				missingSet[ln.CurrencyCode] = true
				out.MissingRates = append(out.MissingRates, ln.CurrencyCode)
			}
			continue
		}
		ln.ClosingRate = rate
		ln.ForeignBalance = accRound2(ln.ForeignBalance)
		ln.CarryingBase = accRound2(ln.CarryingBase)
		ln.RevaluedBase = accRound2(ln.ForeignBalance * rate)

		isAsset := cat == "AR_TRADE" || cat == "AR_EMPLOYEE_DEDUCTION" || cat == "CASH_ADVANCE"
		if isAsset {
			ln.DiffBase = accRound2(ln.RevaluedBase - ln.CarryingBase)
		} else {
			ln.DiffBase = accRound2(ln.CarryingBase - ln.RevaluedBase)
		}
		if math.Abs(ln.DiffBase) <= 0.005 {
			continue
		}
		if ln.DiffBase > 0 {
			out.TotalGainBase = accRound2(out.TotalGainBase + ln.DiffBase)
		} else {
			out.TotalLossBase = accRound2(out.TotalLossBase + (-ln.DiffBase))
		}
		out.Lines = append(out.Lines, ln)
	}
	oRows.Close()

	out.NetGainLossBase = accRound2(out.TotalGainBase - out.TotalLossBase)
	return out, nil
}

func (r *AccountingRepository) ExecuteFXRevaluation(
	ctx context.Context,
	tenantID *int64,
	in domain.FinFXRevalExecuteInput,
	actor string,
) (*domain.FinFXRevaluation, error) {
	tID, entID, err := r.ResolveEntityContext(ctx, tenantID, in.EntityID)
	if err != nil {
		return nil, err
	}
	revalDate := strings.TrimSpace(in.RevalDate)
	parsedDate, err := time.Parse("2006-01-02", revalDate)
	if err != nil {
		return nil, fmt.Errorf("%w: format reval_date harus YYYY-MM-DD", domain.ErrInvalidInput)
	}

	preview, err := r.PreviewFXRevaluation(ctx, tenantID, entID, revalDate, in.RatesOverride)
	if err != nil {
		return nil, err
	}
	if len(preview.MissingRates) > 0 {
		return nil, fmt.Errorf("%w: kurs tutup (BI_MIDDLE) belum tersedia untuk mata uang: %s", domain.ErrInvalidInput, strings.Join(preview.MissingRates, ", "))
	}
	if len(preview.Lines) == 0 {
		return nil, fmt.Errorf("%w: tidak ada selisih revaluasi kurs valas pada tanggal %s", domain.ErrInvalidInput, revalDate)
	}

	desc := strings.TrimSpace(in.Description)
	if desc == "" {
		desc = fmt.Sprintf("Revaluasi Kurs Akhir Periode %s (PSAK 221)", revalDate)
	}

	var revalID int64
	err = database.WithTx(ctx, r.pool, pgx.TxOptions{}, func(tx pgx.Tx) error {
		revalNo, err := finGenerateDocNoTx(ctx, tx, "public.t_fin_fx_revaluation", "reval_no", entID, "FXR", revalDate)
		if err != nil {
			return err
		}

		gainAccID, err := accResolveAccountWithFallbackTx(ctx, tx, entID, nil, "FX_GAIN_UNREALIZED", "FX_GAIN_REALIZED", "")
		if err != nil {
			return err
		}
		lossAccID, err := accResolveAccountWithFallbackTx(ctx, tx, entID, nil, "FX_LOSS_UNREALIZED", "FX_LOSS_REALIZED", "")
		if err != nil {
			return err
		}

		jLines := make([]domain.AccJournalLineInput, 0, len(preview.Lines)*2)
		revLines := make([]domain.AccJournalLineInput, 0, len(preview.Lines)*2)

		for _, ln := range preview.Lines {
			pType := ""
			if ln.PartnerType != nil {
				pType = *ln.PartnerType
			}
			pID := ""
			if ln.PartnerID != nil {
				pID = *ln.PartnerID
			}
			memo := fmt.Sprintf("Revaluasi %s (%s %.2f @ Rp %.2f)", ln.ReferenceLabel, ln.CurrencyCode, ln.ForeignBalance, ln.ClosingRate)
			if ln.DiffBase > 0 {
				jLines = append(jLines,
					domain.AccJournalLineInput{AccountID: ln.AccountID, Debit: ln.DiffBase, PartnerType: pType, PartnerID: pID, Memo: memo},
					domain.AccJournalLineInput{AccountID: gainAccID, Credit: ln.DiffBase, PartnerType: pType, PartnerID: pID, Memo: "Laba Revaluasi " + memo},
				)
				revLines = append(revLines,
					domain.AccJournalLineInput{AccountID: gainAccID, Debit: ln.DiffBase, PartnerType: pType, PartnerID: pID, Memo: "Auto-Reversal " + memo},
					domain.AccJournalLineInput{AccountID: ln.AccountID, Credit: ln.DiffBase, PartnerType: pType, PartnerID: pID, Memo: "Auto-Reversal " + memo},
				)
			} else {
				absLoss := accRound2(-ln.DiffBase)
				jLines = append(jLines,
					domain.AccJournalLineInput{AccountID: lossAccID, Debit: absLoss, PartnerType: pType, PartnerID: pID, Memo: "Rugi Revaluasi " + memo},
					domain.AccJournalLineInput{AccountID: ln.AccountID, Credit: absLoss, PartnerType: pType, PartnerID: pID, Memo: memo},
				)
				revLines = append(revLines,
					domain.AccJournalLineInput{AccountID: ln.AccountID, Debit: absLoss, PartnerType: pType, PartnerID: pID, Memo: "Auto-Reversal " + memo},
					domain.AccJournalLineInput{AccountID: lossAccID, Credit: absLoss, PartnerType: pType, PartnerID: pID, Memo: "Auto-Reversal " + memo},
				)
			}
		}

		jID, err := accCreateJournalTx(ctx, tx, accInternalJournalParams{
			TenantID:       tID,
			EntityID:       entID,
			JournalDate:    revalDate,
			JournalType:    "FX_REVALUATION",
			SourceModule:   "FX_REVALUATION",
			SourceDocNo:    revalNo,
			Description:    fmt.Sprintf("[%s] %s", revalNo, desc),
			IdempotencyKey: "FX_REVAL:" + revalNo,
			Actor:          actor,
			PostImmediate:  true,
			Lines:          jLines,
		})
		if err != nil {
			return err
		}

		var autoRevDatePtr *string
		var autoRevJIDPtr *int64
		if in.AutoReverseNextDay {
			nextDayStr := parsedDate.AddDate(0, 0, 1).Format("2006-01-02")
			autoRevDatePtr = &nextDayStr
			revJID, err := accCreateJournalTx(ctx, tx, accInternalJournalParams{
				TenantID:       tID,
				EntityID:       entID,
				JournalDate:    nextDayStr,
				JournalType:    "FX_REVALUATION",
				SourceModule:   "FX_REVALUATION",
				SourceDocNo:    revalNo + "-REV",
				Description:    fmt.Sprintf("[AUTO-REV %s] Pembalik Revaluasi Kurs Awal Periode (%s)", revalNo, nextDayStr),
				IdempotencyKey: "FX_REVAL_REV:" + revalNo,
				Actor:          actor,
				PostImmediate:  true,
				ReversalOfID:   &jID,
				Lines:          revLines,
			})
			if err != nil {
				return fmt.Errorf("auto-reverse jurnal tanggal %s gagal: %w", nextDayStr, err)
			}
			autoRevJIDPtr = &revJID
		}

		if err := tx.QueryRow(ctx, `
INSERT INTO public.t_fin_fx_revaluation (
reval_no, tenant_id, entity_id, reval_date, auto_reverse_date,
total_gain_base, total_loss_base, net_gain_loss_base,
description, status, journal_id, auto_rev_journal_id, created_by
)
VALUES ($1, $2, $3, $4::date, NULLIF($5, '')::date, $6, $7, $8, $9, 'POSTED', $10, $11, $12)
RETURNING reval_id
`, revalNo, tID, entID, revalDate, func() string {
			if autoRevDatePtr != nil {
				return *autoRevDatePtr
			}
			return ""
		}(), preview.TotalGainBase, preview.TotalLossBase, preview.NetGainLossBase,
			desc, jID, autoRevJIDPtr, actor,
		).Scan(&revalID); err != nil {
			return err
		}

		for _, ln := range preview.Lines {
			if _, err := tx.Exec(ctx, `
INSERT INTO public.t_fin_fx_revaluation_line (
reval_id, source_kind, open_item_id, account_id, reference_label,
partner_type, partner_id, currency_code, foreign_balance,
carrying_base, closing_rate, revalued_base, diff_base
)
VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13)
`, revalID, ln.SourceKind, ln.OpenItemID, ln.AccountID, ln.ReferenceLabel,
				ln.PartnerType, ln.PartnerID, ln.CurrencyCode, ln.ForeignBalance,
				ln.CarryingBase, ln.ClosingRate, ln.RevaluedBase, ln.DiffBase); err != nil {
				return err
			}
		}
		return nil
	})
	if err != nil {
		return nil, err
	}
	return r.GetFXRevaluationByID(ctx, tenantID, revalID)
}

func (r *AccountingRepository) ListFXRevaluations(ctx context.Context, tenantID *int64, entityID int64) ([]domain.FinFXRevaluation, error) {
	_, entID, err := r.ResolveEntityContext(ctx, tenantID, entityID)
	if err != nil {
		return nil, err
	}
	rows, err := r.pool.Query(ctx, `
SELECT
r.reval_id, r.reval_no, r.tenant_id, r.entity_id,
TO_CHAR(r.reval_date, 'YYYY-MM-DD'), TO_CHAR(r.auto_reverse_date, 'YYYY-MM-DD'),
r.total_gain_base::float8, r.total_loss_base::float8, r.net_gain_loss_base::float8,
r.description, r.status,
r.journal_id, j1.journal_no, r.auto_rev_journal_id, j2.journal_no,
r.void_journal_id, r.void_reason, r.created_by, r.created_at
FROM public.t_fin_fx_revaluation r
LEFT JOIN public.t_acc_journal_entry j1 ON j1.journal_id = r.journal_id
LEFT JOIN public.t_acc_journal_entry j2 ON j2.journal_id = r.auto_rev_journal_id
WHERE r.entity_id = $1
ORDER BY r.reval_date DESC, r.reval_id DESC
LIMIT 100
`, entID)
	if err != nil {
		return nil, fmt.Errorf("list fx revaluations: %w", err)
	}
	defer rows.Close()

	out := make([]domain.FinFXRevaluation, 0)
	for rows.Next() {
		var d domain.FinFXRevaluation
		if err := rows.Scan(
			&d.RevalID, &d.RevalNo, &d.TenantID, &d.EntityID,
			&d.RevalDate, &d.AutoReverseDate,
			&d.TotalGainBase, &d.TotalLossBase, &d.NetGainLossBase,
			&d.Description, &d.Status,
			&d.JournalID, &d.JournalNo, &d.AutoRevJournalID, &d.AutoRevJournalNo,
			&d.VoidJournalID, &d.VoidReason, &d.CreatedBy, &d.CreatedAt,
		); err != nil {
			return nil, err
		}
		out = append(out, d)
	}
	return out, rows.Err()
}

func (r *AccountingRepository) GetFXRevaluationByID(ctx context.Context, tenantID *int64, revalID int64) (*domain.FinFXRevaluation, error) {
	var d domain.FinFXRevaluation
	err := r.pool.QueryRow(ctx, `
SELECT
r.reval_id, r.reval_no, r.tenant_id, r.entity_id,
TO_CHAR(r.reval_date, 'YYYY-MM-DD'), TO_CHAR(r.auto_reverse_date, 'YYYY-MM-DD'),
r.total_gain_base::float8, r.total_loss_base::float8, r.net_gain_loss_base::float8,
r.description, r.status,
r.journal_id, j1.journal_no, r.auto_rev_journal_id, j2.journal_no,
r.void_journal_id, r.void_reason, r.created_by, r.created_at
FROM public.t_fin_fx_revaluation r
LEFT JOIN public.t_acc_journal_entry j1 ON j1.journal_id = r.journal_id
LEFT JOIN public.t_acc_journal_entry j2 ON j2.journal_id = r.auto_rev_journal_id
WHERE r.reval_id = $1 AND ($2::bigint IS NULL OR r.tenant_id = $2::bigint)
`, revalID, tenantID).Scan(
		&d.RevalID, &d.RevalNo, &d.TenantID, &d.EntityID,
		&d.RevalDate, &d.AutoReverseDate,
		&d.TotalGainBase, &d.TotalLossBase, &d.NetGainLossBase,
		&d.Description, &d.Status,
		&d.JournalID, &d.JournalNo, &d.AutoRevJournalID, &d.AutoRevJournalNo,
		&d.VoidJournalID, &d.VoidReason, &d.CreatedBy, &d.CreatedAt,
	)
	if err != nil {
		if errors.Is(err, pgx.ErrNoRows) {
			return nil, domain.ErrNotFound
		}
		return nil, err
	}

	lRows, err := r.pool.Query(ctx, `
SELECT
l.line_id, l.source_kind, l.open_item_id, l.account_id, c.account_code, c.account_name,
l.reference_label, l.partner_type, l.partner_id, l.currency_code,
l.foreign_balance::float8, l.carrying_base::float8, l.closing_rate::float8,
l.revalued_base::float8, l.diff_base::float8
FROM public.t_fin_fx_revaluation_line l
INNER JOIN public.t_acc_coa c ON c.account_id = l.account_id
WHERE l.reval_id = $1
ORDER BY l.line_id ASC
`, revalID)
	if err != nil {
		return nil, err
	}
	defer lRows.Close()
	d.Lines = make([]domain.FinFXRevalLine, 0)
	for lRows.Next() {
		var ln domain.FinFXRevalLine
		if err := lRows.Scan(
			&ln.LineID, &ln.SourceKind, &ln.OpenItemID, &ln.AccountID, &ln.AccountCode, &ln.AccountName,
			&ln.ReferenceLabel, &ln.PartnerType, &ln.PartnerID, &ln.CurrencyCode,
			&ln.ForeignBalance, &ln.CarryingBase, &ln.ClosingRate, &ln.RevaluedBase, &ln.DiffBase,
		); err != nil {
			return nil, err
		}
		d.Lines = append(d.Lines, ln)
	}
	return &d, lRows.Err()
}

func (r *AccountingRepository) VoidFXRevaluation(ctx context.Context, tenantID *int64, revalID int64, reason, actor string) (*domain.FinFXRevaluation, error) {
	rsn := strings.TrimSpace(reason)
	if rsn == "" {
		return nil, fmt.Errorf("%w: alasan pembatalan revaluasi wajib diisi", domain.ErrInvalidInput)
	}
	cur, err := r.GetFXRevaluationByID(ctx, tenantID, revalID)
	if err != nil {
		return nil, err
	}
	if cur.Status == "VOIDED" {
		return nil, fmt.Errorf("%w: revaluasi kurs sudah berstatus VOIDED", domain.ErrInvalidInput)
	}

	var voidJID *int64
	if cur.JournalID != nil && *cur.JournalID > 0 {
		rev, err := r.ReverseJournal(ctx, tenantID, *cur.JournalID, domain.AccJournalReverseInput{
			Reason: fmt.Sprintf("Void FX Revaluation %s: %s", cur.RevalNo, rsn),
		}, actor)
		if err != nil {
			return nil, err
		}
		if rev != nil && rev.ReversedByJournalID != nil {
			voidJID = rev.ReversedByJournalID
		}
	}
	if cur.AutoRevJournalID != nil && *cur.AutoRevJournalID > 0 {
		_, _ = r.ReverseJournal(ctx, tenantID, *cur.AutoRevJournalID, domain.AccJournalReverseInput{
			Reason: fmt.Sprintf("Void Auto-Reversal FX %s: %s", cur.RevalNo, rsn),
		}, actor)
	}

	if _, err := r.pool.Exec(ctx, `
UPDATE public.t_fin_fx_revaluation
SET status = 'VOIDED', void_journal_id = COALESCE($2, void_journal_id),
    void_reason = $3, voided_by = $4, voided_at = NOW()
WHERE reval_id = $1
`, revalID, voidJID, rsn, actor); err != nil {
		return nil, err
	}
	return r.GetFXRevaluationByID(ctx, tenantID, revalID)
}
