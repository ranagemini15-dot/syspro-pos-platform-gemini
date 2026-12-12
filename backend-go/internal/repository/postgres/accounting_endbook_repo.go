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

func accHasTableColumnTx(ctx context.Context, tx pgx.Tx, tableName, colName string) bool {
	var ok bool
	_ = tx.QueryRow(ctx, `
SELECT EXISTS(
SELECT 1
FROM information_schema.columns
WHERE table_schema = 'public'
  AND table_name = $1
  AND column_name = $2
)
`, tableName, colName).Scan(&ok)
	return ok
}

func scanPeriodRow(row pgx.Row) (*domain.AccPeriod, error) {
	var p domain.AccPeriod
	err := row.Scan(
		&p.PeriodID, &p.TenantID, &p.EntityID, &p.FiscalYear, &p.PeriodMonth, &p.PeriodCode,
		&p.StartDate, &p.EndDate, &p.Status, &p.ClosedAt, &p.ClosedBy,
		&p.ReopenedAt, &p.ReopenedBy, &p.ReopenReason, &p.ClosingJournalID,
	)
	if err != nil {
		if errors.Is(err, pgx.ErrNoRows) {
			return nil, domain.ErrNotFound
		}
		return nil, err
	}
	return &p, nil
}

func loadPeriodForUpdateTx(ctx context.Context, tx pgx.Tx, tenantID *int64, periodID int64) (*domain.AccPeriod, error) {
	return scanPeriodRow(tx.QueryRow(ctx, `
SELECT period_id, tenant_id, entity_id, fiscal_year, period_month, period_code,
       TO_CHAR(start_date, 'YYYY-MM-DD'), TO_CHAR(end_date, 'YYYY-MM-DD'),
       status, closed_at, closed_by, reopened_at, reopened_by, reopen_reason, closing_journal_id
FROM public.t_acc_period
WHERE period_id = $1 AND ($2::bigint IS NULL OR tenant_id = $2::bigint)
FOR UPDATE
`, periodID, tenantID))
}

func computePeriodReadinessTx(ctx context.Context, tx pgx.Tx, p *domain.AccPeriod) (*domain.AccPeriodCloseReadiness, error) {
	rd := &domain.AccPeriodCloseReadiness{
		PeriodID:                  p.PeriodID,
		EntityID:                  p.EntityID,
		PeriodCode:                p.PeriodCode,
		StartDate:                 p.StartDate,
		EndDate:                   p.EndDate,
		Status:                    p.Status,
		HasExistingClosingJournal: p.ClosingJournalID != nil && *p.ClosingJournalID > 0,
		BlockingDetails:           []string{},
	}

	_ = tx.QueryRow(ctx, `
SELECT COUNT(*)::bigint
FROM public.t_acc_journal_entry
WHERE entity_id = $1
  AND journal_date BETWEEN $2::date AND $3::date
  AND status = 'DRAFT'
`, p.EntityID, p.StartDate, p.EndDate).Scan(&rd.DraftJournalsCount)

	_ = tx.QueryRow(ctx, `
SELECT COUNT(*)::bigint
FROM public.t_acc_journal_entry
WHERE entity_id = $1
  AND journal_date BETWEEN $2::date AND $3::date
  AND status = 'POSTED'
  AND ABS(total_debit - total_credit) >= 0.01
`, p.EntityID, p.StartDate, p.EndDate).Scan(&rd.UnbalancedJournalsCount)

	if accHasTableColumnTx(ctx, tx, "t_penjualan_master", "gl_posting_status") {
		_ = tx.QueryRow(ctx, `
SELECT COUNT(*)::bigint
FROM public.t_penjualan_master
WHERE gl_posting_status = 'PENDING'
  AND UPPER(COALESCE(status, 'N')) = 'N'
  AND COALESCE(tanggal, (waktu AT TIME ZONE 'Asia/Jakarta')::date) BETWEEN $1::date AND $2::date
`, p.StartDate, p.EndDate).Scan(&rd.PendingSalesCount)
	}

	if accHasTableColumnTx(ctx, tx, "t_goods_issue_master", "gl_posting_status") {
		_ = tx.QueryRow(ctx, `
SELECT COUNT(*)::bigint
FROM public.t_goods_issue_master
WHERE status = 'APPROVED'
  AND gl_posting_status = 'PENDING'
  AND (tanggal AT TIME ZONE 'Asia/Jakarta')::date BETWEEN $1::date AND $2::date
`, p.StartDate, p.EndDate).Scan(&rd.PendingGoodsIssueCount)
	}

	if accHasTableColumnTx(ctx, tx, "t_store_eod_closings", "gl_posting_status") {
		_ = tx.QueryRow(ctx, `
SELECT COUNT(*)::bigint
FROM public.t_store_eod_closings
WHERE COALESCE(gl_posting_status, 'PENDING') = 'PENDING'
  AND business_date BETWEEN $1::date AND $2::date
`, p.StartDate, p.EndDate).Scan(&rd.PendingEODCount)
	}

	if accHasTableColumnTx(ctx, tx, "t_scm_goods_receipt", "gl_posting_status") {
		_ = tx.QueryRow(ctx, `
SELECT COUNT(*)::bigint
FROM public.t_scm_goods_receipt
WHERE COALESCE(gl_posting_status, 'PENDING') = 'PENDING'
  AND UPPER(COALESCE(status, 'POSTED')) IN ('POSTED', 'RECEIVED', 'COMPLETED', 'APPROVED')
  AND (entity_id IS NULL OR entity_id = $1)
  AND COALESCE(grn_date, CURRENT_DATE) BETWEEN $2::date AND $3::date
`, p.EntityID, p.StartDate, p.EndDate).Scan(&rd.PendingGRNCount)
	}

	if accHasTableColumnTx(ctx, tx, "t_scm_supplier_settlement", "gl_posting_status") {
		_ = tx.QueryRow(ctx, `
SELECT COUNT(*)::bigint
FROM public.t_scm_supplier_settlement
WHERE UPPER(COALESCE(status, '')) IN ('CLOSED', 'SUPPLIER_CONFIRMED', 'PAID')
  AND (COALESCE(gl_posting_status, 'PENDING') = 'PENDING'
    OR (UPPER(COALESCE(status, '')) = 'PAID' AND COALESCE(gl_pay_posting_status, 'PENDING') = 'PENDING'))
  AND COALESCE(period_end, CURRENT_DATE) BETWEEN $1::date AND $2::date
`, p.StartDate, p.EndDate).Scan(&rd.PendingSettlementCount)
	}

	if accHasTableColumnTx(ctx, tx, "t_event_payment_confirmation", "gl_posting_status") {
		_ = tx.QueryRow(ctx, `
SELECT COUNT(*)::bigint
FROM public.t_event_payment_confirmation
WHERE COALESCE(gl_posting_status, 'PENDING') = 'PENDING'
  AND UPPER(COALESCE(verification_status, '')) IN ('VERIFIED', 'APPROVED', 'PAID')
  AND (entity_id IS NULL OR entity_id = $1)
  AND COALESCE(transfer_date, (verified_at AT TIME ZONE 'Asia/Jakarta')::date, CURRENT_DATE) BETWEEN $2::date AND $3::date
`, p.EntityID, p.StartDate, p.EndDate).Scan(&rd.PendingEventDPCount)
	}

	if accHasTableColumnTx(ctx, tx, "t_pic_commission_settlement", "gl_posting_status") {
		_ = tx.QueryRow(ctx, `
SELECT COUNT(*)::bigint
FROM public.t_pic_commission_settlement
WHERE UPPER(COALESCE(status, '')) IN ('ACCRUED', 'APPROVED', 'PAID')
  AND (COALESCE(gl_posting_status, 'PENDING') = 'PENDING'
    OR (UPPER(COALESCE(status, '')) = 'PAID' AND COALESCE(gl_pay_posting_status, 'PENDING') = 'PENDING'))
  AND COALESCE(period_end, CURRENT_DATE) BETWEEN $1::date AND $2::date
`, p.StartDate, p.EndDate).Scan(&rd.PendingCommissionCount)
	}

	// Estimasi laba/rugi bersih akun nominal pada periode berjalan (net Credit - Debit)
	var netIncome float64
	_ = tx.QueryRow(ctx, `
SELECT COALESCE(SUM(l.credit - l.debit), 0)::float8
FROM public.t_acc_journal_line l
INNER JOIN public.t_acc_journal_entry j ON j.journal_id = l.journal_id
INNER JOIN public.t_acc_coa c ON c.account_id = l.account_id
WHERE j.entity_id = $1
  AND j.status IN ('POSTED', 'REVERSED')
  AND j.journal_date BETWEEN $2::date AND $3::date
  AND c.account_type IN ('REVENUE', 'OTHER_INCOME', 'COGS', 'EXPENSE', 'OTHER_EXPENSE')
`, p.EntityID, p.StartDate, p.EndDate).Scan(&netIncome)
	rd.EstimatedNetIncome = accRound2(netIncome)

	addBlocker := func(cnt int64, label string) {
		if cnt > 0 {
			rd.TotalBlockers += cnt
			rd.BlockingDetails = append(rd.BlockingDetails, fmt.Sprintf("%d %s", cnt, label))
		}
	}
	addBlocker(rd.DraftJournalsCount, "jurnal DRAFT")
	addBlocker(rd.UnbalancedJournalsCount, "jurnal tidak seimbang")
	addBlocker(rd.PendingSalesCount, "penjualan POS PENDING")
	addBlocker(rd.PendingGoodsIssueCount, "Goods Issue PENDING")
	addBlocker(rd.PendingEODCount, "EOD Shift PENDING")
	addBlocker(rd.PendingGRNCount, "Pembelian/GRN PENDING")
	addBlocker(rd.PendingSettlementCount, "Settlement Supplier PENDING")
	addBlocker(rd.PendingEventDPCount, "DP Event PENDING")
	addBlocker(rd.PendingCommissionCount, "Komisi PIC PENDING")

	rd.IsReady = rd.TotalBlockers == 0
	return rd, nil
}

// GetPeriodCloseReadiness memeriksa kesiapan periode sebelum tutup buku (Endbook).
func (r *AccountingRepository) GetPeriodCloseReadiness(ctx context.Context, tenantID *int64, periodID int64) (*domain.AccPeriodCloseReadiness, error) {
	var out *domain.AccPeriodCloseReadiness
	err := database.WithTx(ctx, r.pool, pgx.TxOptions{AccessMode: pgx.ReadOnly}, func(tx pgx.Tx) error {
		p, err := scanPeriodRow(tx.QueryRow(ctx, `
SELECT period_id, tenant_id, entity_id, fiscal_year, period_month, period_code,
       TO_CHAR(start_date, 'YYYY-MM-DD'), TO_CHAR(end_date, 'YYYY-MM-DD'),
       status, closed_at, closed_by, reopened_at, reopened_by, reopen_reason, closing_journal_id
FROM public.t_acc_period
WHERE period_id = $1 AND ($2::bigint IS NULL OR tenant_id = $2::bigint)
`, periodID, tenantID))
		if err != nil {
			return err
		}
		rd, err := computePeriodReadinessTx(ctx, tx, p)
		if err != nil {
			return err
		}
		out = rd
		return nil
	})
	return out, err
}

// UpdatePeriodStatus mengelola transisi OPEN / SOFT_LOCKED / CLOSED dengan Pre-Close Guardrail
// serta otomatis membalik jurnal penutup (REVERSAL) bila periode CLOSED dibuka kembali.
func (r *AccountingRepository) UpdatePeriodStatus(ctx context.Context, tenantID *int64, periodID int64, status, reason, actor string) (*domain.AccPeriod, error) {
	st := strings.ToUpper(strings.TrimSpace(status))
	if st != "OPEN" && st != "SOFT_LOCKED" && st != "CLOSED" {
		return nil, fmt.Errorf("%w: status periode harus OPEN, SOFT_LOCKED, atau CLOSED", domain.ErrInvalidInput)
	}
	cleanReason := strings.TrimSpace(reason)
	if st == "OPEN" && cleanReason == "" {
		return nil, fmt.Errorf("%w: alasan audit wajib diisi saat membuka kembali periode", domain.ErrInvalidInput)
	}

	var updated *domain.AccPeriod
	err := database.WithTx(ctx, r.pool, pgx.TxOptions{}, func(tx pgx.Tx) error {
		p, err := loadPeriodForUpdateTx(ctx, tx, tenantID, periodID)
		if err != nil {
			return err
		}

		if st == "CLOSED" {
			rd, err := computePeriodReadinessTx(ctx, tx, p)
			if err != nil {
				return err
			}
			if !rd.IsReady {
				return fmt.Errorf(
					"%w: periode %s belum dapat ditutup (masih ada %d blocker: %s). Selesaikan posting terlebih dahulu",
					domain.ErrInvalidInput, p.PeriodCode, rd.TotalBlockers, strings.Join(rd.BlockingDetails, ", "),
				)
			}
		}

		if st == "OPEN" {
			if _, err := tx.Exec(ctx, `
UPDATE public.t_acc_period
SET status = 'OPEN', reopened_at = NOW(), reopened_by = $2, reopen_reason = $3
WHERE period_id = $1
`, p.PeriodID, truncateString(actor, 50), cleanReason); err != nil {
				return err
			}

			// Jika sebelumnya punya Jurnal Penutup POSTED, otomatis buat Jurnal Pembalik (REVERSAL)
			if p.ClosingJournalID != nil && *p.ClosingJournalID > 0 {
				origID := *p.ClosingJournalID
				var origStatus, origNo string
				if qErr := tx.QueryRow(ctx, `
SELECT status, journal_no
FROM public.t_acc_journal_entry
WHERE journal_id = $1 AND entity_id = $2
`, origID, p.EntityID).Scan(&origStatus, &origNo); qErr == nil && origStatus == "POSTED" {
					lRows, lErr := tx.Query(ctx, `
SELECT account_id, debit::float8, credit::float8, COALESCE(memo, '')
FROM public.t_acc_journal_line
WHERE journal_id = $1
ORDER BY line_no ASC
`, origID)
					if lErr != nil {
						return lErr
					}
					var revLines []domain.AccJournalLineInput
					for lRows.Next() {
						var accID int64
						var dr, cr float64
						var memo string
						if lRows.Scan(&accID, &dr, &cr, &memo) == nil {
							revLines = append(revLines, domain.AccJournalLineInput{
								AccountID: accID,
								Debit:     cr,
								Credit:    dr,
								Memo:      "Pembalik " + origNo + ": " + memo,
							})
						}
					}
					lRows.Close()

					if len(revLines) >= 2 {
						revID, rErr := accCreateJournalTx(ctx, tx, accInternalJournalParams{
							TenantID:       p.TenantID,
							EntityID:       p.EntityID,
							JournalDate:    p.EndDate,
							JournalType:    "REVERSAL",
							SourceModule:   "PERIOD_REOPEN",
							SourceDocID:    fmt.Sprintf("%d", p.PeriodID),
							SourceDocNo:    "REV-" + origNo,
							Description:    fmt.Sprintf("Jurnal Pembalik Penutupan Periode %s (%s)", p.PeriodCode, cleanReason),
							IdempotencyKey: fmt.Sprintf("REV_PERIOD_CLOSE:%d:%d", origID, time.Now().UnixNano()),
							Actor:          actor,
							PostImmediate:  true,
							Lines:          revLines,
						})
						if rErr != nil {
							return rErr
						}
						_, _ = tx.Exec(ctx, `
UPDATE public.t_acc_journal_entry
SET reversal_of_journal_id = $2, reversal_reason = $3
WHERE journal_id = $1
`, revID, origID, truncateString(cleanReason, 255))
						_, _ = tx.Exec(ctx, `
UPDATE public.t_acc_journal_entry
SET status = 'REVERSED', reversed_by_journal_id = $1, reversal_reason = $3
WHERE journal_id = $2
`, revID, origID, truncateString(cleanReason, 255))
					}
				}
				_, _ = tx.Exec(ctx, `UPDATE public.t_acc_period SET closing_journal_id = NULL WHERE period_id = $1`, p.PeriodID)
			}
		} else {
			if _, err := tx.Exec(ctx, `
UPDATE public.t_acc_period
SET status = $3, closed_at = NOW(), closed_by = $2
WHERE period_id = $1
`, p.PeriodID, truncateString(actor, 50), st); err != nil {
				return err
			}
		}

		res, err := scanPeriodRow(tx.QueryRow(ctx, `
SELECT period_id, tenant_id, entity_id, fiscal_year, period_month, period_code,
       TO_CHAR(start_date, 'YYYY-MM-DD'), TO_CHAR(end_date, 'YYYY-MM-DD'),
       status, closed_at, closed_by, reopened_at, reopened_by, reopen_reason, closing_journal_id
FROM public.t_acc_period
WHERE period_id = $1
`, p.PeriodID))
		if err != nil {
			return err
		}
		updated = res
		return nil
	})
	return updated, err
}

// ExecutePeriodClose menjalankan prosedur Endbook lengkap:
// 1) Validasi Pre-Close Guardrail, 2) Jurnal Penutup (CLOSING) ke RETAINED_EARNINGS,
// 3) Sinkronisasi t_acc_period_balance + Carry-Forward saldo akun Neraca ke bulan berikutnya,
// 4) Penguncian status periode menjadi CLOSED.
func (r *AccountingRepository) ExecutePeriodClose(
	ctx context.Context,
	tenantID *int64,
	periodID int64,
	in domain.AccPeriodCloseInput,
	actor string,
) (*domain.AccPeriodCloseResult, error) {
	var result *domain.AccPeriodCloseResult

	err := database.WithTx(ctx, r.pool, pgx.TxOptions{}, func(tx pgx.Tx) error {
		p, err := loadPeriodForUpdateTx(ctx, tx, tenantID, periodID)
		if err != nil {
			return err
		}
		if p.Status == "CLOSED" {
			return fmt.Errorf("%w: periode %s sudah berstatus CLOSED", domain.ErrInvalidInput, p.PeriodCode)
		}

		rd, err := computePeriodReadinessTx(ctx, tx, p)
		if err != nil {
			return err
		}
		if !rd.IsReady && !in.ForceIgnorePending {
			return fmt.Errorf(
				"%w: Endbook diblokir karena masih ada %d transaksi unposted pada periode %s (%s)",
				domain.ErrInvalidInput, rd.TotalBlockers, p.PeriodCode, strings.Join(rd.BlockingDetails, ", "),
			)
		}

		// Pastikan periode sementara OPEN di dalam tx agar posting Jurnal Penutup diizinkan accResolveOpenPeriodTx
		if p.Status != "OPEN" {
			if _, err := tx.Exec(ctx, `UPDATE public.t_acc_period SET status = 'OPEN' WHERE period_id = $1`, p.PeriodID); err != nil {
				return err
			}
		}

		var closingJournalID *int64
		var closingJournalNo string
		netIncome := rd.EstimatedNetIncome

		// A. Jurnal Penutup (CLOSING) untuk akun nominal -> RETAINED_EARNINGS
		if in.GenerateClosingJournal && (p.ClosingJournalID == nil || *p.ClosingJournalID == 0) {
			nRows, nErr := tx.Query(ctx, `
SELECT
c.account_id,
c.account_code,
c.account_name,
COALESCE(SUM(l.debit - l.credit), 0)::float8 AS net_dr_cr
FROM public.t_acc_journal_line l
INNER JOIN public.t_acc_journal_entry j ON j.journal_id = l.journal_id
INNER JOIN public.t_acc_coa c ON c.account_id = l.account_id
WHERE j.entity_id = $1
  AND j.status IN ('POSTED', 'REVERSED')
  AND j.journal_date BETWEEN $2::date AND $3::date
  AND c.account_type IN ('REVENUE', 'OTHER_INCOME', 'COGS', 'EXPENSE', 'OTHER_EXPENSE')
GROUP BY c.account_id, c.account_code, c.account_name
HAVING ABS(COALESCE(SUM(l.debit - l.credit), 0)) >= 0.005
ORDER BY c.account_code ASC
`, p.EntityID, p.StartDate, p.EndDate)
			if nErr != nil {
				return fmt.Errorf("hitung saldo nominal tutup buku: %w", nErr)
			}

			lines := make([]domain.AccJournalLineInput, 0, 16)
			var totalDr, totalCr float64
			for nRows.Next() {
				var accID int64
				var code, name string
				var netDrCr float64
				if nRows.Scan(&accID, &code, &name, &netDrCr) == nil {
					net := accRound2(netDrCr)
					if math.Abs(net) < 0.005 {
						continue
					}
					if net < 0 {
						// Akun bersaldo kredit (Pendapatan) dinolkan di sisi DEBIT
						amt := accRound2(-net)
						lines = append(lines, domain.AccJournalLineInput{
							AccountID: accID,
							Debit:     amt,
							Memo:      fmt.Sprintf("Penutupan %s (%s) Periode %s", code, name, p.PeriodCode),
						})
						totalDr = accRound2(totalDr + amt)
					} else {
						// Akun bersaldo debit (HPP/Beban) dinolkan di sisi KREDIT
						amt := accRound2(net)
						lines = append(lines, domain.AccJournalLineInput{
							AccountID: accID,
							Credit:    amt,
							Memo:      fmt.Sprintf("Penutupan %s (%s) Periode %s", code, name, p.PeriodCode),
						})
						totalCr = accRound2(totalCr + amt)
					}
				}
			}
			nRows.Close()

			if len(lines) > 0 {
				reAccID, err := accResolveMappedAccountTx(ctx, tx, p.EntityID, nil, "RETAINED_EARNINGS", "")
				if err != nil {
					return fmt.Errorf("mapping RETAINED_EARNINGS belum dikonfigurasi: %w", err)
				}
				diff := accRound2(totalDr - totalCr)
				netIncome = diff
				if diff > 0 {
					lines = append(lines, domain.AccJournalLineInput{
						AccountID: reAccID,
						Credit:    diff,
						Memo:      fmt.Sprintf("Laba Bersih Periode %s ke Laba Ditahan", p.PeriodCode),
					})
				} else if diff < 0 {
					lines = append(lines, domain.AccJournalLineInput{
						AccountID: reAccID,
						Debit:     accRound2(-diff),
						Memo:      fmt.Sprintf("Rugi Bersih Periode %s ke Laba Ditahan", p.PeriodCode),
					})
				}

				if len(lines) >= 2 {
					jID, err := accCreateJournalTx(ctx, tx, accInternalJournalParams{
						TenantID:       p.TenantID,
						EntityID:       p.EntityID,
						JournalDate:    p.EndDate,
						JournalType:    "CLOSING",
						SourceModule:   "PERIOD_CLOSE",
						SourceDocID:    fmt.Sprintf("%d", p.PeriodID),
						SourceDocNo:    "CLS-" + p.PeriodCode,
						Description:    fmt.Sprintf("Jurnal Penutup Periode %s (Endbook)", p.PeriodCode),
						IdempotencyKey: fmt.Sprintf("PERIOD_CLOSE:%d:%d", p.PeriodID, time.Now().UnixNano()),
						Actor:          actor,
						PostImmediate:  true,
						Lines:          lines,
					})
					if err != nil {
						return fmt.Errorf("buat jurnal penutup: %w", err)
					}
					closingJournalID = &jID
					_ = tx.QueryRow(ctx, `SELECT journal_no FROM public.t_acc_journal_entry WHERE journal_id = $1`, jID).Scan(&closingJournalNo)
				}
			}
		}

		// B. Rekonsiliasi Snapshot t_acc_period_balance & Carry-Forward ke Bulan Berikutnya
		var carriedCount int
		var nextPeriodCode string
		if in.CarryForwardBalances {
			// 1. Sinkronkan period_debit/credit aktual periode berjalan (outlet_id = 0)
			if _, err := tx.Exec(ctx, `
WITH agg AS (
SELECT
l.account_id,
COALESCE(SUM(l.debit), 0)::numeric(18,2) AS p_dr,
COALESCE(SUM(l.credit), 0)::numeric(18,2) AS p_cr
FROM public.t_acc_journal_line l
INNER JOIN public.t_acc_journal_entry j ON j.journal_id = l.journal_id
WHERE j.entity_id = $1
  AND j.status IN ('POSTED', 'REVERSED')
  AND j.journal_date BETWEEN $3::date AND $4::date
GROUP BY l.account_id
)
INSERT INTO public.t_acc_period_balance (
entity_id, period_id, account_id, outlet_id,
opening_debit, opening_credit, period_debit, period_credit,
closing_debit, closing_credit, updated_at
)
SELECT
$1, $2, a.account_id, 0,
0, 0, a.p_dr, a.p_cr,
a.p_dr, a.p_cr, NOW()
FROM agg a
ON CONFLICT (entity_id, period_id, account_id, outlet_id)
DO UPDATE SET
period_debit   = EXCLUDED.period_debit,
period_credit  = EXCLUDED.period_credit,
closing_debit  = public.t_acc_period_balance.opening_debit + EXCLUDED.period_debit,
closing_credit = public.t_acc_period_balance.opening_credit + EXCLUDED.period_credit,
updated_at     = NOW()
`, p.EntityID, p.PeriodID, p.StartDate, p.EndDate); err != nil {
				return fmt.Errorf("sinkronisasi saldo periode: %w", err)
			}

			// 2. Pastikan baris periode bulan berikutnya eksis
			nextYear := p.FiscalYear
			nextMonth := p.PeriodMonth + 1
			if nextMonth > 12 {
				nextMonth = 1
				nextYear++
			}
			nextStart := time.Date(nextYear, time.Month(nextMonth), 1, 0, 0, 0, 0, time.UTC)
			nextEnd := nextStart.AddDate(0, 1, -1)
			nextPeriodCode = fmt.Sprintf("%04d-%02d", nextYear, nextMonth)

			if _, err := tx.Exec(ctx, `
INSERT INTO public.t_acc_period (
tenant_id, entity_id, fiscal_year, period_month, period_code, start_date, end_date, status
)
VALUES ($1, $2, $3, $4, $5, $6::date, $7::date, 'OPEN')
ON CONFLICT (entity_id, fiscal_year, period_month) DO NOTHING
`, p.TenantID, p.EntityID, nextYear, nextMonth, nextPeriodCode,
				nextStart.Format("2006-01-02"), nextEnd.Format("2006-01-02")); err != nil {
				return fmt.Errorf("buat periode berikutnya %s: %w", nextPeriodCode, err)
			}

			var nextPeriodID int64
			if err := tx.QueryRow(ctx, `
SELECT period_id FROM public.t_acc_period
WHERE entity_id = $1 AND fiscal_year = $2 AND period_month = $3
`, p.EntityID, nextYear, nextMonth).Scan(&nextPeriodID); err != nil {
				return fmt.Errorf("baca periode berikutnya %s: %w", nextPeriodCode, err)
			}

			// 3. Carry-Forward saldo akhir akun Neraca (ASSET, LIABILITY, EQUITY) ke opening periode berikutnya
			type balItem struct {
				accountID int64
				net       float64
			}
			bRows, bErr := tx.Query(ctx, `
SELECT
b.account_id,
((b.opening_debit + b.period_debit) - (b.opening_credit + b.period_credit))::float8 AS net_bal
FROM public.t_acc_period_balance b
INNER JOIN public.t_acc_coa c ON c.account_id = b.account_id
WHERE b.entity_id = $1
  AND b.period_id = $2
  AND b.outlet_id = 0
  AND c.account_type IN ('ASSET', 'LIABILITY', 'EQUITY')
`, p.EntityID, p.PeriodID)
			if bErr != nil {
				return fmt.Errorf("baca saldo neraca carry-forward: %w", bErr)
			}
			var bals []balItem
			for bRows.Next() {
				var bi balItem
				if bRows.Scan(&bi.accountID, &bi.net) == nil {
					bals = append(bals, bi)
				}
			}
			bRows.Close()

			for _, bi := range bals {
				net := accRound2(bi.net)
				var openDr, openCr float64
				if net > 0 {
					openDr = net
				} else if net < 0 {
					openCr = accRound2(-net)
				}
				if _, err := tx.Exec(ctx, `
INSERT INTO public.t_acc_period_balance (
entity_id, period_id, account_id, outlet_id,
opening_debit, opening_credit, period_debit, period_credit,
closing_debit, closing_credit, updated_at
)
VALUES ($1, $2, $3, 0, $4, $5, 0, 0, $4, $5, NOW())
ON CONFLICT (entity_id, period_id, account_id, outlet_id)
DO UPDATE SET
opening_debit  = EXCLUDED.opening_debit,
opening_credit = EXCLUDED.opening_credit,
closing_debit  = EXCLUDED.opening_debit + public.t_acc_period_balance.period_debit,
closing_credit = EXCLUDED.opening_credit + public.t_acc_period_balance.period_credit,
updated_at     = NOW()
`, p.EntityID, nextPeriodID, bi.accountID, openDr, openCr); err != nil {
					return fmt.Errorf("carry-forward akun %d: %w", bi.accountID, err)
				}
				if math.Abs(net) >= 0.005 {
					carriedCount++
				}
			}
		}

		// C. Kunci periode menjadi CLOSED + catat closing_journal_id
		closedPeriod, err := scanPeriodRow(tx.QueryRow(ctx, `
UPDATE public.t_acc_period
SET status = 'CLOSED',
    closed_at = NOW(),
    closed_by = $2,
    closing_journal_id = COALESCE($3, closing_journal_id)
WHERE period_id = $1
RETURNING period_id, tenant_id, entity_id, fiscal_year, period_month, period_code,
          TO_CHAR(start_date, 'YYYY-MM-DD'), TO_CHAR(end_date, 'YYYY-MM-DD'),
          status, closed_at, closed_by, reopened_at, reopened_by, reopen_reason, closing_journal_id
`, p.PeriodID, truncateString(actor, 50), closingJournalID))
		if err != nil {
			return err
		}

		result = &domain.AccPeriodCloseResult{
			Period:               *closedPeriod,
			ClosingJournalID:     closingJournalID,
			ClosingJournalNo:     closingJournalNo,
			NetIncome:            accRound2(netIncome),
			CarriedAccountsCount: carriedCount,
			NextPeriodCode:       nextPeriodCode,
			Readiness:            *rd,
		}
		return nil
	})
	return result, err
}
