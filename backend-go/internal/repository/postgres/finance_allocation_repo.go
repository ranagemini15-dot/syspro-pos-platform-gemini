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

func (r *AccountingRepository) ListPaymentAllocations(ctx context.Context, f domain.FinDocListFilter, allocType string) ([]domain.FinPaymentAllocation, error) {
	_, entID, err := r.ResolveEntityContext(ctx, f.TenantID, f.EntityID)
	if err != nil {
		return nil, err
	}
	limit := f.Limit
	if limit <= 0 || limit > 300 {
		limit = 100
	}
	rows, err := r.pool.Query(ctx, `
SELECT
a.allocation_id, a.allocation_no, a.tenant_id, a.entity_id, a.branch_id, a.outlet_id,
a.allocation_type, TO_CHAR(a.payment_date, 'YYYY-MM-DD'),
a.cash_account_id, c.account_code, c.account_name,
a.currency_code, a.exchange_rate::float8,
a.total_allocated_foreign::float8, a.total_allocated_base::float8,
a.total_wht_base::float8, a.total_fx_gain_loss::float8,
a.bank_admin_fee_base::float8, a.net_cash_base::float8,
a.partner_type, a.partner_id, a.partner_name, a.hris_batch_no,
a.reference_no, a.description, a.status,
a.journal_id, je.journal_no, a.reversal_journal_id, a.void_reason,
a.created_by, a.created_at
FROM public.t_fin_payment_allocation a
INNER JOIN public.t_acc_coa c ON c.account_id = a.cash_account_id
LEFT JOIN public.t_acc_journal_entry je ON je.journal_id = a.journal_id
WHERE a.entity_id = $1
  AND ($2::bigint IS NULL OR a.branch_id = $2::bigint)
  AND ($3::bigint IS NULL OR a.outlet_id = $3::bigint)
  AND ($4 = '' OR a.allocation_type = $4)
  AND ($5 = '' OR a.status = $5)
  AND ($6 = '' OR a.payment_date >= $6::date)
  AND ($7 = '' OR a.payment_date <= $7::date)
  AND ($8 = '' OR a.allocation_no ILIKE '%' || $8 || '%'
       OR COALESCE(a.partner_name, '') ILIKE '%' || $8 || '%'
       OR COALESCE(a.hris_batch_no, '') ILIKE '%' || $8 || '%'
       OR a.description ILIKE '%' || $8 || '%')
ORDER BY a.payment_date DESC, a.allocation_id DESC
LIMIT $9
`, entID, f.BranchID, f.OutletID, strings.ToUpper(strings.TrimSpace(allocType)),
		strings.ToUpper(strings.TrimSpace(f.Status)), strings.TrimSpace(f.StartDate), strings.TrimSpace(f.EndDate), strings.TrimSpace(f.Search), limit)
	if err != nil {
		return nil, fmt.Errorf("list payment allocations: %w", err)
	}
	defer rows.Close()

	out := make([]domain.FinPaymentAllocation, 0)
	for rows.Next() {
		var d domain.FinPaymentAllocation
		if err := rows.Scan(
			&d.AllocationID, &d.AllocationNo, &d.TenantID, &d.EntityID, &d.BranchID, &d.OutletID,
			&d.AllocationType, &d.PaymentDate,
			&d.CashAccountID, &d.CashAccountCode, &d.CashAccountName,
			&d.CurrencyCode, &d.ExchangeRate,
			&d.TotalAllocatedForeign, &d.TotalAllocatedBase,
			&d.TotalWHTBase, &d.TotalFXGainLoss,
			&d.BankAdminFeeBase, &d.NetCashBase,
			&d.PartnerType, &d.PartnerID, &d.PartnerName, &d.HRISBatchNo,
			&d.ReferenceNo, &d.Description, &d.Status,
			&d.JournalID, &d.JournalNo, &d.ReversalJournalID, &d.VoidReason,
			&d.CreatedBy, &d.CreatedAt,
		); err != nil {
			return nil, err
		}
		out = append(out, d)
	}
	return out, rows.Err()
}

func (r *AccountingRepository) GetPaymentAllocationByID(ctx context.Context, tenantID *int64, allocationID int64) (*domain.FinPaymentAllocation, error) {
	var d domain.FinPaymentAllocation
	err := r.pool.QueryRow(ctx, `
SELECT
a.allocation_id, a.allocation_no, a.tenant_id, a.entity_id, a.branch_id, a.outlet_id,
a.allocation_type, TO_CHAR(a.payment_date, 'YYYY-MM-DD'),
a.cash_account_id, c.account_code, c.account_name,
a.currency_code, a.exchange_rate::float8,
a.total_allocated_foreign::float8, a.total_allocated_base::float8,
a.total_wht_base::float8, a.total_fx_gain_loss::float8,
a.bank_admin_fee_base::float8, a.net_cash_base::float8,
a.partner_type, a.partner_id, a.partner_name, a.hris_batch_no,
a.reference_no, a.description, a.status,
a.journal_id, je.journal_no, a.reversal_journal_id, a.void_reason,
a.created_by, a.created_at
FROM public.t_fin_payment_allocation a
INNER JOIN public.t_acc_coa c ON c.account_id = a.cash_account_id
LEFT JOIN public.t_acc_journal_entry je ON je.journal_id = a.journal_id
WHERE a.allocation_id = $1 AND ($2::bigint IS NULL OR a.tenant_id = $2::bigint)
`, allocationID, tenantID).Scan(
		&d.AllocationID, &d.AllocationNo, &d.TenantID, &d.EntityID, &d.BranchID, &d.OutletID,
		&d.AllocationType, &d.PaymentDate,
		&d.CashAccountID, &d.CashAccountCode, &d.CashAccountName,
		&d.CurrencyCode, &d.ExchangeRate,
		&d.TotalAllocatedForeign, &d.TotalAllocatedBase,
		&d.TotalWHTBase, &d.TotalFXGainLoss,
		&d.BankAdminFeeBase, &d.NetCashBase,
		&d.PartnerType, &d.PartnerID, &d.PartnerName, &d.HRISBatchNo,
		&d.ReferenceNo, &d.Description, &d.Status,
		&d.JournalID, &d.JournalNo, &d.ReversalJournalID, &d.VoidReason,
		&d.CreatedBy, &d.CreatedAt,
	)
	if err != nil {
		if errors.Is(err, pgx.ErrNoRows) {
			return nil, domain.ErrNotFound
		}
		return nil, err
	}

	lRows, err := r.pool.Query(ctx, `
SELECT
alloc_line_id, allocation_id, open_item_id, source_module, source_doc_no,
open_item_currency, original_exchange_rate::float8,
allocated_foreign_amount::float8, allocated_orig_base::float8, allocated_settled_base::float8,
fx_gain_loss_base::float8, wht_code, wht_foreign_amount::float8, wht_base_amount::float8, memo
FROM public.t_fin_payment_allocation_line
WHERE allocation_id = $1
ORDER BY alloc_line_id ASC
`, allocationID)
	if err != nil {
		return nil, err
	}
	defer lRows.Close()
	d.Lines = make([]domain.FinPaymentAllocationLine, 0)
	for lRows.Next() {
		var l domain.FinPaymentAllocationLine
		if err := lRows.Scan(
			&l.AllocLineID, &l.AllocationID, &l.OpenItemID, &l.SourceModule, &l.SourceDocNo,
			&l.OpenItemCurrency, &l.OriginalExchangeRate,
			&l.AllocatedForeignAmount, &l.AllocatedOrigBase, &l.AllocatedSettledBase,
			&l.FXGainLossBase, &l.WHTCode, &l.WHTForeignAmount, &l.WHTBaseAmount, &l.Memo,
		); err != nil {
			return nil, err
		}
		d.Lines = append(d.Lines, l)
	}
	return &d, lRows.Err()
}

func (r *AccountingRepository) CreatePaymentAllocation(
	ctx context.Context,
	tenantID *int64,
	in domain.FinPaymentAllocationCreateInput,
	actor string,
) (*domain.FinPaymentAllocation, error) {
	tID, entID, err := r.ResolveEntityContext(ctx, tenantID, in.EntityID)
	if err != nil {
		return nil, err
	}
	aType := strings.ToUpper(strings.TrimSpace(in.AllocationType))
	if aType != "AR_RECEIPT" && aType != "AP_PAYMENT" && aType != "HRIS_SETTLEMENT" {
		return nil, fmt.Errorf("%w: allocation_type harus AR_RECEIPT, AP_PAYMENT, atau HRIS_SETTLEMENT", domain.ErrInvalidInput)
	}
	payDate := strings.TrimSpace(in.PaymentDate)
	if _, err := time.Parse("2006-01-02", payDate); err != nil {
		return nil, fmt.Errorf("%w: format payment_date harus YYYY-MM-DD", domain.ErrInvalidInput)
	}
	if len(in.Lines) == 0 {
		return nil, fmt.Errorf("%w: minimal 1 open item wajib dialokasikan", domain.ErrInvalidInput)
	}
	desc := strings.TrimSpace(in.Description)
	if desc == "" {
		desc = "Alokasi Pembayaran " + aType
	}
	bankFeeBase := accRound2(math.Max(0, in.BankAdminFeeBase))

	var allocID int64
	err = database.WithTx(ctx, r.pool, pgx.TxOptions{}, func(tx pgx.Tx) error {
		if err := finCheckCashBankAccountTx(ctx, tx, entID, in.CashAccountID); err != nil {
			return err
		}
		brID := finResolveBranchFromOutletTx(ctx, tx, in.BranchID, in.OutletID)
		cc, payRate, err := finResolveRateTx(ctx, tx, entID, in.CurrencyCode, payDate, in.ExchangeRate)
		if err != nil {
			return err
		}

		prefixCode := "ALR"
		jType := "FIN_AR_RECEIPT"
		if aType == "AP_PAYMENT" {
			prefixCode = "ALP"
			jType = "FIN_AP_PAYMENT"
		} else if aType == "HRIS_SETTLEMENT" {
			prefixCode = "ALH"
			jType = "FIN_HRIS_SETTLE"
		}
		allocNo, err := finGenerateDocNoTx(ctx, tx, "public.t_fin_payment_allocation", "allocation_no", entID, prefixCode, payDate)
		if err != nil {
			return err
		}

		type resolvedLine struct {
			openItemID   int64
			accountID    int64
			itemCategory string
			sourceModule string
			sourceDocNo  string
			partnerType  string
			partnerID    string
			partnerName  string
			oiCurrency   string
			origRate     float64
			allocForeign float64
			origBase     float64
			settledBase  float64
			fxDiff       float64
			whtCode      string
			whtForeign   float64
			whtBase      float64
			memo         string
		}

		resLines := make([]resolvedLine, 0, len(in.Lines))
		var totAllocForeign, totOrigBase, totSettledBase, totWHTBase, totFXDiff float64
		firstPartnerType := strings.ToUpper(strings.TrimSpace(in.PartnerType))
		firstPartnerID := strings.TrimSpace(in.PartnerID)
		firstPartnerName := strings.TrimSpace(in.PartnerName)

		for idx, ln := range in.Lines {
			if ln.OpenItemID <= 0 || ln.AllocatedForeignAmount <= 0 {
				return fmt.Errorf("%w: baris alokasi #%d wajib memiliki open_item_id dan nominal > 0", domain.ErrInvalidInput, idx+1)
			}
			var oiAccID int64
			var oiCat, oiMod, oiDoc, oiPT, oiPID, oiPNm, oiCur, oiStatus string
			var oiOrigAmt, oiSettledAmt, oiOrigRate, oiForeignOrig, oiForeignSettled float64

			if err := tx.QueryRow(ctx, `
SELECT account_id, item_category, source_module, source_doc_no,
       COALESCE(partner_type, ''), COALESCE(partner_id, ''), COALESCE(partner_name, ''),
       COALESCE(NULLIF(currency_code, ''), 'IDR'), COALESCE(NULLIF(exchange_rate, 0), 1)::float8,
       original_amount::float8, settled_amount::float8,
       COALESCE(foreign_original_amount, 0)::float8, COALESCE(foreign_settled_amount, 0)::float8,
       status
FROM public.t_acc_open_item
WHERE open_item_id = $1 AND entity_id = $2
FOR UPDATE
`, ln.OpenItemID, entID).Scan(
				&oiAccID, &oiCat, &oiMod, &oiDoc,
				&oiPT, &oiPID, &oiPNm,
				&oiCur, &oiOrigRate,
				&oiOrigAmt, &oiSettledAmt,
				&oiForeignOrig, &oiForeignSettled,
				&oiStatus,
			); err != nil {
				if errors.Is(err, pgx.ErrNoRows) {
					return fmt.Errorf("%w: open_item_id %d tidak ditemukan", domain.ErrNotFound, ln.OpenItemID)
				}
				return err
			}
			if oiStatus != "OPEN" && oiStatus != "PARTIAL" {
				return fmt.Errorf("%w: open item %s sudah berstatus %s", domain.ErrInvalidInput, oiDoc, oiStatus)
			}

			// Validasi konsistensi arah AR vs AP
			isARItem := oiCat == "AR_TRADE" || oiCat == "AR_EMPLOYEE_DEDUCTION" || oiCat == "CASH_ADVANCE"
			if (aType == "AR_RECEIPT" || aType == "HRIS_SETTLEMENT") && !isARItem {
				return fmt.Errorf("%w: open item %s (%s) bukan kategori Piutang (AR)", domain.ErrInvalidInput, oiDoc, oiCat)
			}
			if aType == "AP_PAYMENT" && isARItem {
				return fmt.Errorf("%w: open item %s (%s) bukan kategori Utang (AP)", domain.ErrInvalidInput, oiDoc, oiCat)
			}
			if oiCur != cc {
				return fmt.Errorf("%w: mata uang open item %s (%s) harus sama dengan mata uang pembayaran (%s)", domain.ErrInvalidInput, oiDoc, oiCur, cc)
			}

			remBase := accRound2(oiOrigAmt - oiSettledAmt)
			remForeign := accRound2(oiForeignOrig - oiForeignSettled)
			if oiCur == "IDR" || oiForeignOrig <= 0 {
				remForeign = remBase
				oiOrigRate = 1
			}
			allocF := accRound2(ln.AllocatedForeignAmount)
			if allocF > remForeign+0.01 {
				return fmt.Errorf("%w: alokasi %s (%.2f) melebihi sisa terbuka (%.2f %s)", domain.ErrInvalidInput, oiDoc, allocF, remForeign, oiCur)
			}

			origBase := accRound2(allocF * oiOrigRate)
			if math.Abs(allocF-remForeign) <= 0.01 {
				origBase = remBase
			}
			settledBase := accRound2(allocF * payRate)
			if oiCur == "IDR" {
				settledBase = origBase
			}

			var fxDiff float64
			if aType == "AP_PAYMENT" {
				fxDiff = accRound2(origBase - settledBase) // AP: bayar lebih murah -> Gain (+)
			} else {
				fxDiff = accRound2(settledBase - origBase) // AR: terima lebih besar -> Gain (+)
			}

			wCode := strings.ToUpper(strings.TrimSpace(ln.WHTCode))
			if wCode == "" {
				wCode = "NONE"
			}
			wForeign := accRound2(math.Max(0, ln.WHTForeignAmount))
			if wForeign > allocF {
				return fmt.Errorf("%w: nilai PPh pada %s melebihi nominal alokasi", domain.ErrInvalidInput, oiDoc)
			}
			wBase := accRound2(wForeign * payRate)

			if firstPartnerID == "" {
				firstPartnerType = oiPT
				firstPartnerID = oiPID
				firstPartnerName = oiPNm
			}

			resLines = append(resLines, resolvedLine{
				openItemID:   ln.OpenItemID,
				accountID:    oiAccID,
				itemCategory: oiCat,
				sourceModule: oiMod,
				sourceDocNo:  oiDoc,
				partnerType:  oiPT,
				partnerID:    oiPID,
				partnerName:  oiPNm,
				oiCurrency:   oiCur,
				origRate:     oiOrigRate,
				allocForeign: allocF,
				origBase:     origBase,
				settledBase:  settledBase,
				fxDiff:       fxDiff,
				whtCode:      wCode,
				whtForeign:   wForeign,
				whtBase:      wBase,
				memo:         strings.TrimSpace(ln.Memo),
			})

			totAllocForeign = accRound2(totAllocForeign + allocF)
			totOrigBase = accRound2(totOrigBase + origBase)
			totSettledBase = accRound2(totSettledBase + settledBase)
			totWHTBase = accRound2(totWHTBase + wBase)
			totFXDiff = accRound2(totFXDiff + fxDiff)
		}

		var netCashBase float64
		if aType == "AP_PAYMENT" {
			netCashBase = accRound2(totSettledBase - totWHTBase + bankFeeBase)
		} else {
			netCashBase = accRound2(totSettledBase - totWHTBase - bankFeeBase)
		}
		if netCashBase < 0 {
			return fmt.Errorf("%w: kas/bank neto tidak boleh negatif (periksa PPh dan biaya admin bank)", domain.ErrInvalidInput)
		}

		// Susun baris Jurnal GL (100% seimbang)
		jLines := make([]domain.AccJournalLineInput, 0, len(resLines)*2+5)

		if aType == "AP_PAYMENT" {
			for _, rl := range resLines {
				m := rl.memo
				if m == "" {
					m = fmt.Sprintf("Pelunasan AP %s (%s)", rl.sourceDocNo, allocNo)
				}
				jLines = append(jLines, domain.AccJournalLineInput{
					AccountID: rl.accountID, Debit: rl.origBase, BranchID: brID, OutletID: in.OutletID,
					PartnerType: rl.partnerType, PartnerID: rl.partnerID, Memo: m,
				})
				if rl.whtBase > 0.005 {
					wAcc, err := accResolveAccountWithFallbackTx(ctx, tx, entID, nil, finWHTMappingKey(rl.whtCode), "WHT_PPH23_PAYABLE", "")
					if err != nil {
						return err
					}
					jLines = append(jLines, domain.AccJournalLineInput{
						AccountID: wAcc, Credit: rl.whtBase, BranchID: brID, OutletID: in.OutletID,
						PartnerType: rl.partnerType, PartnerID: rl.partnerID,
						Memo: fmt.Sprintf("Potongan %s atas %s", rl.whtCode, rl.sourceDocNo),
					})
				}
			}
			if bankFeeBase > 0.005 {
				feeAcc, err := accResolveAccountWithFallbackTx(ctx, tx, entID, nil, "BANK_ADMIN_FEE", "SHIFT_PETTY_EXPENSE", "")
				if err != nil {
					return err
				}
				jLines = append(jLines, domain.AccJournalLineInput{
					AccountID: feeAcc, Debit: bankFeeBase, BranchID: brID, OutletID: in.OutletID,
					Memo: "Biaya Admin Transfer " + allocNo,
				})
			}
			if netCashBase > 0.005 {
				jLines = append(jLines, domain.AccJournalLineInput{
					AccountID: in.CashAccountID, Credit: netCashBase, BranchID: brID, OutletID: in.OutletID,
					PartnerType: firstPartnerType, PartnerID: firstPartnerID, CashflowCategory: "OPERATING",
					Memo: fmt.Sprintf("Pembayaran AP %s — %s", allocNo, desc),
				})
			}
		} else {
			if netCashBase > 0.005 {
				jLines = append(jLines, domain.AccJournalLineInput{
					AccountID: in.CashAccountID, Debit: netCashBase, BranchID: brID, OutletID: in.OutletID,
					PartnerType: firstPartnerType, PartnerID: firstPartnerID, CashflowCategory: "OPERATING",
					Memo: fmt.Sprintf("Penerimaan %s — %s", allocNo, desc),
				})
			}
			if bankFeeBase > 0.005 {
				feeAcc, err := accResolveAccountWithFallbackTx(ctx, tx, entID, nil, "BANK_ADMIN_FEE", "SHIFT_PETTY_EXPENSE", "")
				if err != nil {
					return err
				}
				jLines = append(jLines, domain.AccJournalLineInput{
					AccountID: feeAcc, Debit: bankFeeBase, BranchID: brID, OutletID: in.OutletID,
					Memo: "Potongan Biaya Admin Bank " + allocNo,
				})
			}
			for _, rl := range resLines {
				m := rl.memo
				if m == "" {
					m = fmt.Sprintf("Pelunasan Piutang %s (%s)", rl.sourceDocNo, allocNo)
				}
				if rl.whtBase > 0.005 {
					wAcc, err := accResolveAccountWithFallbackTx(ctx, tx, entID, nil, "WHT_PPH23_PREPAID", "VAT_INPUT", "")
					if err != nil {
						return err
					}
					jLines = append(jLines, domain.AccJournalLineInput{
						AccountID: wAcc, Debit: rl.whtBase, BranchID: brID, OutletID: in.OutletID,
						PartnerType: rl.partnerType, PartnerID: rl.partnerID,
						Memo: fmt.Sprintf("PPh Dipotong Pelanggan %s (%s)", rl.whtCode, rl.sourceDocNo),
					})
				}
				jLines = append(jLines, domain.AccJournalLineInput{
					AccountID: rl.accountID, Credit: rl.origBase, BranchID: brID, OutletID: in.OutletID,
					PartnerType: rl.partnerType, PartnerID: rl.partnerID, Memo: m,
				})
			}
		}

		// Realized FX Gain / Loss (PSAK 221)
		if totFXDiff > 0.005 {
			fxGainAcc, err := accResolveMappedAccountTx(ctx, tx, entID, nil, "FX_GAIN_REALIZED", "")
			if err != nil {
				return err
			}
			jLines = append(jLines, domain.AccJournalLineInput{
				AccountID: fxGainAcc, Credit: accRound2(totFXDiff), BranchID: brID, OutletID: in.OutletID,
				Memo: fmt.Sprintf("Laba Selisih Kurs Terealisasi %s (%s)", allocNo, cc),
			})
		} else if totFXDiff < -0.005 {
			fxLossAcc, err := accResolveMappedAccountTx(ctx, tx, entID, nil, "FX_LOSS_REALIZED", "")
			if err != nil {
				return err
			}
			jLines = append(jLines, domain.AccJournalLineInput{
				AccountID: fxLossAcc, Debit: accRound2(-totFXDiff), BranchID: brID, OutletID: in.OutletID,
				Memo: fmt.Sprintf("Rugi Selisih Kurs Terealisasi %s (%s)", allocNo, cc),
			})
		}

		jID, err := accCreateJournalTx(ctx, tx, accInternalJournalParams{
			TenantID:       tID,
			EntityID:       entID,
			BranchID:       brID,
			OutletID:       in.OutletID,
			JournalDate:    payDate,
			JournalType:    jType,
			SourceModule:   "FIN_ALLOCATION",
			SourceDocNo:    allocNo,
			Description:    fmt.Sprintf("[%s] %s — %s", allocNo, aType, desc),
			IdempotencyKey: "FIN_ALLOC:" + allocNo,
			Actor:          actor,
			PostImmediate:  true,
			Lines:          jLines,
		})
		if err != nil {
			return err
		}

		if payRate <= 0 {
			payRate = 1
		}
		_, _ = tx.Exec(ctx, `UPDATE public.t_acc_journal_entry SET currency_code = $2, exchange_rate = $3 WHERE journal_id = $1`, jID, cc, payRate)
		_, _ = tx.Exec(ctx, `UPDATE public.t_acc_journal_line SET currency_code = $2, exchange_rate = $3, foreign_debit = ROUND(debit / $3, 2), foreign_credit = ROUND(credit / $3, 2) WHERE journal_id = $1`, jID, cc, payRate)

		if err := tx.QueryRow(ctx, `
INSERT INTO public.t_fin_payment_allocation (
allocation_no, tenant_id, entity_id, branch_id, outlet_id,
allocation_type, payment_date, cash_account_id, currency_code, exchange_rate,
total_allocated_foreign, total_allocated_base, total_wht_base, total_fx_gain_loss,
bank_admin_fee_base, net_cash_base,
partner_type, partner_id, partner_name, hris_batch_no,
reference_no, description, status, journal_id, created_by
)
VALUES (
$1, $2, $3, $4, $5,
$6, $7::date, $8, $9, $10,
$11, $12, $13, $14,
$15, $16,
NULLIF($17, ''), NULLIF($18, ''), NULLIF($19, ''), NULLIF($20, ''),
NULLIF($21, ''), $22, 'POSTED', $23, $24
)
RETURNING allocation_id
`, allocNo, tID, entID, brID, in.OutletID,
			aType, payDate, in.CashAccountID, cc, payRate,
			totAllocForeign, totOrigBase, totWHTBase, totFXDiff,
			bankFeeBase, netCashBase,
			firstPartnerType, firstPartnerID, firstPartnerName, strings.TrimSpace(in.HRISBatchNo),
			strings.TrimSpace(in.ReferenceNo), desc, jID, actor,
		).Scan(&allocID); err != nil {
			return fmt.Errorf("insert payment allocation: %w", err)
		}

		for _, rl := range resLines {
			if _, err := tx.Exec(ctx, `
INSERT INTO public.t_fin_payment_allocation_line (
allocation_id, open_item_id, source_module, source_doc_no,
open_item_currency, original_exchange_rate,
allocated_foreign_amount, allocated_orig_base, allocated_settled_base,
fx_gain_loss_base, wht_code, wht_foreign_amount, wht_base_amount, memo
)
VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, NULLIF($14, ''))
`, allocID, rl.openItemID, rl.sourceModule, rl.sourceDocNo,
				rl.oiCurrency, rl.origRate,
				rl.allocForeign, rl.origBase, rl.settledBase,
				rl.fxDiff, rl.whtCode, rl.whtForeign, rl.whtBase, rl.memo); err != nil {
				return fmt.Errorf("insert allocation line: %w", err)
			}

			// Update t_acc_open_item (remaining_amount adalah GENERATED ALWAYS AS)
			if _, err := tx.Exec(ctx, `
UPDATE public.t_acc_open_item
SET settled_amount = LEAST(original_amount, ROUND(settled_amount + $2, 2)),
    foreign_settled_amount = LEAST(GREATEST(foreign_original_amount, original_amount), ROUND(foreign_settled_amount + $3, 2)),
    status = CASE WHEN original_amount - ROUND(settled_amount + $2, 2) <= 0.01 THEN 'SETTLED' ELSE 'PARTIAL' END,
    last_settled_at = NOW()
WHERE open_item_id = $1
`, rl.openItemID, rl.origBase, rl.allocForeign); err != nil {
				return err
			}

			// Sinkron status AR Invoice / AP Bill jika berasal dari billing Fase 2
			if rl.sourceModule == "FIN_AR_INVOICE" {
				_, _ = tx.Exec(ctx, `
UPDATE public.t_fin_ar_invoice
SET paid_base_amount = LEAST(GREATEST(0, total_base - dp_applied_base), ROUND(paid_base_amount + $3, 2)),
    paid_foreign_amount = LEAST(GREATEST(0, total_foreign - dp_applied_foreign), ROUND(paid_foreign_amount + $4, 2)),
    status = CASE WHEN GREATEST(0, total_base - dp_applied_base) - ROUND(paid_base_amount + $3, 2) <= 0.01 THEN 'PAID' ELSE 'PARTIAL' END,
    updated_at = NOW()
WHERE entity_id = $1 AND invoice_no = $2
`, entID, rl.sourceDocNo, rl.origBase, rl.allocForeign)
			} else if rl.sourceModule == "FIN_AP_BILL" {
				_, _ = tx.Exec(ctx, `
UPDATE public.t_fin_ap_bill
SET paid_base_amount = LEAST(total_base, ROUND(paid_base_amount + $3, 2)),
    paid_foreign_amount = LEAST(total_foreign, ROUND(paid_foreign_amount + $4, 2)),
    status = CASE WHEN total_base - ROUND(paid_base_amount + $3, 2) <= 0.01 THEN 'PAID' ELSE 'PARTIAL' END,
    updated_at = NOW()
WHERE entity_id = $1 AND bill_no = $2
`, entID, rl.sourceDocNo, rl.origBase, rl.allocForeign)
			}
		}

		return nil
	})
	if err != nil {
		return nil, err
	}
	return r.GetPaymentAllocationByID(ctx, tenantID, allocID)
}

func (r *AccountingRepository) VoidPaymentAllocation(ctx context.Context, tenantID *int64, allocationID int64, reason, actor string) (*domain.FinPaymentAllocation, error) {
	rsn := strings.TrimSpace(reason)
	if rsn == "" {
		return nil, fmt.Errorf("%w: alasan pembatalan wajib diisi", domain.ErrInvalidInput)
	}
	cur, err := r.GetPaymentAllocationByID(ctx, tenantID, allocationID)
	if err != nil {
		return nil, err
	}
	if cur.Status == "VOIDED" {
		return nil, fmt.Errorf("%w: alokasi pembayaran sudah VOIDED", domain.ErrInvalidInput)
	}

	var revID *int64
	if cur.JournalID != nil && *cur.JournalID > 0 {
		rev, err := r.ReverseJournal(ctx, tenantID, *cur.JournalID, domain.AccJournalReverseInput{
			Reason: fmt.Sprintf("Void Allocation %s: %s", cur.AllocationNo, rsn),
		}, actor)
		if err != nil {
			return nil, err
		}
		if rev != nil && rev.ReversedByJournalID != nil {
			revID = rev.ReversedByJournalID
		}
	}

	err = database.WithTx(ctx, r.pool, pgx.TxOptions{}, func(tx pgx.Tx) error {
		for _, rl := range cur.Lines {
			_, _ = tx.Exec(ctx, `
UPDATE public.t_acc_open_item
SET settled_amount = GREATEST(0, ROUND(settled_amount - $2, 2)),
    foreign_settled_amount = GREATEST(0, ROUND(foreign_settled_amount - $3, 2)),
    status = CASE WHEN GREATEST(0, ROUND(settled_amount - $2, 2)) <= 0.01 THEN 'OPEN' ELSE 'PARTIAL' END
WHERE open_item_id = $1
`, rl.OpenItemID, rl.AllocatedOrigBase, rl.AllocatedForeignAmount)

			if rl.SourceModule == "FIN_AR_INVOICE" {
				_, _ = tx.Exec(ctx, `
UPDATE public.t_fin_ar_invoice
SET paid_base_amount = GREATEST(0, ROUND(paid_base_amount - $3, 2)),
    paid_foreign_amount = GREATEST(0, ROUND(paid_foreign_amount - $4, 2)),
    status = CASE WHEN GREATEST(0, ROUND(paid_base_amount - $3, 2)) <= 0.01 THEN 'POSTED' ELSE 'PARTIAL' END,
    updated_at = NOW()
WHERE entity_id = $1 AND invoice_no = $2
`, cur.EntityID, rl.SourceDocNo, rl.AllocatedOrigBase, rl.AllocatedForeignAmount)
			} else if rl.SourceModule == "FIN_AP_BILL" {
				_, _ = tx.Exec(ctx, `
UPDATE public.t_fin_ap_bill
SET paid_base_amount = GREATEST(0, ROUND(paid_base_amount - $3, 2)),
    paid_foreign_amount = GREATEST(0, ROUND(paid_foreign_amount - $4, 2)),
    status = CASE WHEN GREATEST(0, ROUND(paid_base_amount - $3, 2)) <= 0.01 THEN 'POSTED' ELSE 'PARTIAL' END,
    updated_at = NOW()
WHERE entity_id = $1 AND bill_no = $2
`, cur.EntityID, rl.SourceDocNo, rl.AllocatedOrigBase, rl.AllocatedForeignAmount)
			}
		}

		_, err := tx.Exec(ctx, `
UPDATE public.t_fin_payment_allocation
SET status = 'VOIDED', reversal_journal_id = COALESCE($2, reversal_journal_id),
    void_reason = $3, voided_by = $4, voided_at = NOW(), updated_at = NOW()
WHERE allocation_id = $1
`, allocationID, revID, rsn, actor)
		return err
	})
	if err != nil {
		return nil, err
	}
	return r.GetPaymentAllocationByID(ctx, tenantID, allocationID)
}

// ============================================================================
// SINKRONISASI & PELUNASAN BATCH POTONG GAJI HRIS (1202.01 AR_EMPLOYEE_DEDUCTION)
// ============================================================================

func (r *AccountingRepository) ListHRISDeductionBatches(ctx context.Context, tenantID *int64, entityID int64) ([]domain.FinHRISDeductionBatchRow, error) {
	_, entID, err := r.ResolveEntityContext(ctx, tenantID, entityID)
	if err != nil {
		return nil, err
	}
	rows, err := r.pool.Query(ctx, `
SELECT
COALESCE(NULLIF(BTRIM(pm.deduksi_reported_batch), ''), 'UNBATCHED') AS batch_no,
COUNT(*)::bigint AS item_count,
COUNT(*) FILTER (WHERE oi.status IN ('OPEN', 'PARTIAL'))::bigint AS open_count,
COUNT(DISTINCT oi.partner_id)::bigint AS emp_count,
COALESCE(TO_CHAR(MIN(oi.doc_date), 'YYYY-MM-DD'), ''),
COALESCE(TO_CHAR(MAX(oi.doc_date), 'YYYY-MM-DD'), ''),
COALESCE(SUM(oi.original_amount), 0)::float8 AS orig_amt,
COALESCE(SUM(oi.settled_amount), 0)::float8 AS settled_amt,
COALESCE(SUM(oi.remaining_amount), 0)::float8 AS rem_amt
FROM public.t_acc_open_item oi
LEFT JOIN public.t_penjualan_master pm ON pm.kode_penjualan = oi.source_doc_no
WHERE oi.entity_id = $1
  AND oi.item_category = 'AR_EMPLOYEE_DEDUCTION'
  AND oi.status <> 'VOID'
GROUP BY 1
ORDER BY CASE WHEN COALESCE(NULLIF(BTRIM(pm.deduksi_reported_batch), ''), 'UNBATCHED') = 'UNBATCHED' THEN 1 ELSE 0 END,
         MAX(oi.doc_date) DESC, 1 DESC
`, entID)
	if err != nil {
		return nil, fmt.Errorf("list hris deduction batches: %w", err)
	}
	defer rows.Close()

	out := make([]domain.FinHRISDeductionBatchRow, 0)
	for rows.Next() {
		var row domain.FinHRISDeductionBatchRow
		if err := rows.Scan(
			&row.BatchNo, &row.ItemCount, &row.OpenCount, &row.EmployeeCount,
			&row.FirstDocDate, &row.LastDocDate,
			&row.OriginalAmount, &row.SettledAmount, &row.RemainingAmt,
		); err != nil {
			return nil, err
		}
		switch {
		case row.RemainingAmt <= 0.01:
			row.BatchStatus = "SETTLED"
		case row.SettledAmount > 0.01:
			row.BatchStatus = "PARTIAL"
		default:
			row.BatchStatus = "OPEN"
		}
		out = append(out, row)
	}
	return out, rows.Err()
}

func (r *AccountingRepository) SettleHRISDeductionBatch(
	ctx context.Context,
	tenantID *int64,
	in domain.FinHRISBatchSettleInput,
	actor string,
) (*domain.FinPaymentAllocation, error) {
	_, entID, err := r.ResolveEntityContext(ctx, tenantID, in.EntityID)
	if err != nil {
		return nil, err
	}
	batchNo := strings.TrimSpace(in.BatchNo)
	if batchNo == "" && len(in.OpenItemIDs) == 0 {
		return nil, fmt.Errorf("%w: wajib memilih batch_no HRIS atau daftar open_item_ids", domain.ErrInvalidInput)
	}

	var allocLines []domain.FinPaymentAllocationLineInput
	if len(in.OpenItemIDs) > 0 {
		rows, err := r.pool.Query(ctx, `
SELECT open_item_id, remaining_amount::float8, source_doc_no
FROM public.t_acc_open_item
WHERE entity_id = $1 AND item_category = 'AR_EMPLOYEE_DEDUCTION'
  AND status IN ('OPEN', 'PARTIAL') AND open_item_id = ANY($2::bigint[])
ORDER BY open_item_id ASC
`, entID, in.OpenItemIDs)
		if err != nil {
			return nil, err
		}
		for rows.Next() {
			var id int64
			var rem float64
			var docNo string
			if rows.Scan(&id, &rem, &docNo) == nil && rem > 0.005 {
				allocLines = append(allocLines, domain.FinPaymentAllocationLineInput{
					OpenItemID: id, AllocatedForeignAmount: accRound2(rem), Memo: "Potong Gaji HRIS " + docNo,
				})
			}
		}
		rows.Close()
	} else {
		rows, err := r.pool.Query(ctx, `
SELECT oi.open_item_id, oi.remaining_amount::float8, oi.source_doc_no
FROM public.t_acc_open_item oi
LEFT JOIN public.t_penjualan_master pm ON pm.kode_penjualan = oi.source_doc_no
WHERE oi.entity_id = $1 AND oi.item_category = 'AR_EMPLOYEE_DEDUCTION'
  AND oi.status IN ('OPEN', 'PARTIAL')
  AND COALESCE(NULLIF(BTRIM(pm.deduksi_reported_batch), ''), 'UNBATCHED') = $2
ORDER BY oi.doc_date ASC, oi.open_item_id ASC
`, entID, batchNo)
		if err != nil {
			return nil, err
		}
		for rows.Next() {
			var id int64
			var rem float64
			var docNo string
			if rows.Scan(&id, &rem, &docNo) == nil && rem > 0.005 {
				allocLines = append(allocLines, domain.FinPaymentAllocationLineInput{
					OpenItemID: id, AllocatedForeignAmount: accRound2(rem), Memo: fmt.Sprintf("Pelunasan HRIS %s (%s)", batchNo, docNo),
				})
			}
		}
		rows.Close()
	}

	if len(allocLines) == 0 {
		return nil, fmt.Errorf("%w: tidak ada piutang deduksi karyawan (1202.01) berstatus OPEN/PARTIAL pada target tersebut", domain.ErrNotFound)
	}

	desc := strings.TrimSpace(in.Description)
	if desc == "" {
		if batchNo != "" {
			desc = fmt.Sprintf("Pelunasan Batch Potong Gaji HRIS %s (%d faktur)", batchNo, len(allocLines))
		} else {
			desc = fmt.Sprintf("Pelunasan Potong Gaji HRIS (%d faktur)", len(allocLines))
		}
	}

	return r.CreatePaymentAllocation(ctx, tenantID, domain.FinPaymentAllocationCreateInput{
		EntityID:         entID,
		BranchID:         in.BranchID,
		OutletID:         in.OutletID,
		AllocationType:   "HRIS_SETTLEMENT",
		PaymentDate:      in.PaymentDate,
		CashAccountID:    in.CashAccountID,
		CurrencyCode:     "IDR",
		ExchangeRate:     1,
		BankAdminFeeBase: in.BankAdminFeeBase,
		PartnerType:      "EMPLOYEE",
		PartnerID:        batchNo,
		PartnerName:      "Payroll HRIS (" + strconv.Itoa(len(allocLines)) + " faktur)",
		HRISBatchNo:      batchNo,
		ReferenceNo:      in.ReferenceNo,
		Description:      desc,
		Lines:            allocLines,
	}, actor)
}
