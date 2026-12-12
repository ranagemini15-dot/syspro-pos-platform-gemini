package postgres

import (
	"context"
	"fmt"
	"strings"
	"time"

	"github.com/jackc/pgx/v5"

	"syspro-pos/backend/internal/database"
	"syspro-pos/backend/internal/domain"
)

func (r *AccountingRepository) AutoPostPendingBatch(ctx context.Context, tenantID *int64, in domain.AccAutoPostBatchInput, actor string) (*domain.AccAutoPostBatchResult, error) {
	tID, entID, err := r.ResolveEntityContext(ctx, tenantID, in.EntityID)
	if err != nil {
		return nil, err
	}
	limit := in.Limit
	if limit <= 0 || limit > 500 {
		limit = 200
	}
	res := &domain.AccAutoPostBatchResult{Errors: []string{}}

	type saleCandidate struct {
		kode       string
		tanggal    string
		status     string
		grandTotal float64
		rounding   float64
		eventCode  string
		custKode   string
		custName   string
		namaBank   string
	}
	sRows, err := r.pool.Query(ctx, `
SELECT
kode_penjualan,
TO_CHAR(COALESCE(tanggal, (waktu AT TIME ZONE 'Asia/Jakarta')::date), 'YYYY-MM-DD'),
UPPER(COALESCE(status, 'N')),
COALESCE(grand_total, 0)::float8,
COALESCE(rounding_amount, 0)::float8,
COALESCE(event_code, ''),
COALESCE(cust_kode, ''),
COALESCE(cust_name, ''),
COALESCE(nama_bank, '')
FROM public.t_penjualan_master
WHERE gl_posting_status = 'PENDING'
  AND UPPER(COALESCE(status, 'N')) IN ('N', 'C')
  AND ($1 = '' OR COALESCE(tanggal, (waktu AT TIME ZONE 'Asia/Jakarta')::date) >= $1::date)
  AND ($2 = '' OR COALESCE(tanggal, (waktu AT TIME ZONE 'Asia/Jakarta')::date) <= $2::date)
ORDER BY COALESCE(tanggal, CURRENT_DATE) ASC, penjualan_id ASC
LIMIT $3
`, strings.TrimSpace(in.StartDate), strings.TrimSpace(in.EndDate), limit)
	if err != nil {
		return nil, fmt.Errorf("query pending pos sales: %w", err)
	}
	var sales []saleCandidate
	for sRows.Next() {
		var sc saleCandidate
		if err := sRows.Scan(&sc.kode, &sc.tanggal, &sc.status, &sc.grandTotal, &sc.rounding, &sc.eventCode, &sc.custKode, &sc.custName, &sc.namaBank); err == nil {
			sales = append(sales, sc)
		}
	}
	sRows.Close()

	for _, sc := range sales {
		if sc.status == "C" {
			_, _ = r.pool.Exec(ctx, `
UPDATE public.t_penjualan_master
SET gl_posting_status = 'SKIPPED_VOID', gl_posted_at = NOW()
WHERE kode_penjualan = $1
`, sc.kode)
			res.SalesSkippedVoid++
			continue
		}

		postErr := database.WithTx(ctx, r.pool, pgx.TxOptions{}, func(tx pgx.Tx) error {
			var cashAmt, deduksiAmt, nonCashAmt float64
			pRows, pErr := tx.Query(ctx, `
SELECT COALESCE(payment_method, 'cash'), COALESCE(amount, 0)::float8
FROM public.t_payment WHERE kode_penjualan = $1
`, sc.kode)
			if pErr == nil {
				for pRows.Next() {
					var pm string
					var amt float64
					if pRows.Scan(&pm, &amt) == nil && amt > 0 {
						switch normalizePaymentMethod(pm) {
						case domain.PaymentMethodCash:
							cashAmt = accRound2(cashAmt + amt)
						case domain.PaymentMethodDeduksi:
							deduksiAmt = accRound2(deduksiAmt + amt)
						default:
							nonCashAmt = accRound2(nonCashAmt + amt)
						}
					}
				}
				pRows.Close()
			}

			gt := accRound2(sc.grandTotal)
			if gt > 0 {
				if cashAmt+deduksiAmt+nonCashAmt == 0 {
					if strings.TrimSpace(sc.namaBank) != "" {
						nonCashAmt = gt
					} else {
						cashAmt = gt
					}
				} else if cashAmt+deduksiAmt+nonCashAmt > gt {
					excess := accRound2(cashAmt + deduksiAmt + nonCashAmt - gt)
					if cashAmt >= excess {
						cashAmt = accRound2(cashAmt - excess)
					}
				}
				diff := accRound2(gt - (cashAmt + deduksiAmt + nonCashAmt))
				if diff > 0.005 {
					cashAmt = accRound2(cashAmt + diff)
				}
			}

			var taxSum, svcSum, regHPP float64
			_ = tx.QueryRow(ctx, `
SELECT
COALESCE(SUM(CASE WHEN COALESCE(is_complimentary, FALSE) = FALSE THEN COALESCE(tax_amount, 0) ELSE 0 END), 0)::float8,
COALESCE(SUM(CASE WHEN COALESCE(is_complimentary, FALSE) = FALSE THEN COALESCE(service_charge, 0) ELSE 0 END), 0)::float8,
COALESCE(SUM(CASE WHEN COALESCE(is_complimentary, FALSE) = FALSE THEN COALESCE(jumlah, 0) * COALESCE(hpp_snapshot, 0) ELSE 0 END), 0)::float8
FROM public.t_penjualan_detail
WHERE kode_penjualan = $1
`, sc.kode).Scan(&taxSum, &svcSum, &regHPP)

			type compReasonGroup struct {
				reason string
				hpp    float64
			}
			var compGroups []compReasonGroup
			cRows, cErr := tx.Query(ctx, `
SELECT
UPPER(COALESCE(complimentary_reason, '')),
COALESCE(SUM(COALESCE(jumlah, 0) * COALESCE(hpp_snapshot, 0)), 0)::float8
FROM public.t_penjualan_detail
WHERE kode_penjualan = $1
  AND COALESCE(is_complimentary, FALSE) = TRUE
  AND UPPER(COALESCE(cost_bearer, 'INTERNAL')) = 'INTERNAL'
GROUP BY 1
HAVING COALESCE(SUM(COALESCE(jumlah, 0) * COALESCE(hpp_snapshot, 0)), 0) > 0
`, sc.kode)
			if cErr == nil {
				for cRows.Next() {
					var cg compReasonGroup
					if cRows.Scan(&cg.reason, &cg.hpp) == nil {
						cg.hpp = accRound2(cg.hpp)
						if cg.hpp > 0 {
							compGroups = append(compGroups, cg)
						}
					}
				}
				cRows.Close()
			}

			taxSum = accRound2(taxSum)
			svcSum = accRound2(svcSum)
			regHPP = accRound2(regHPP)
			rounding := accRound2(sc.rounding)

			lines := make([]domain.AccJournalLineInput, 0, 12)
			if cashAmt > 0 {
				accID, err := accResolveMappedAccountTx(ctx, tx, entID, nil, "CASH_DRAWER", "")
				if err != nil {
					return err
				}
				lines = append(lines, domain.AccJournalLineInput{
					AccountID: accID, Debit: cashAmt, EventCode: sc.eventCode, CashflowCategory: "OPERATING",
					Memo: "Penerimaan Tunai " + sc.kode,
				})
			}
			if nonCashAmt > 0 {
				accID, err := accResolveMappedAccountTx(ctx, tx, entID, nil, "PAYMENT_CLEARING", "")
				if err != nil {
					return err
				}
				lines = append(lines, domain.AccJournalLineInput{
					AccountID: accID, Debit: nonCashAmt, EventCode: sc.eventCode, CashflowCategory: "OPERATING",
					Memo: "Penerimaan Non-Tunai EDC/QRIS " + sc.kode,
				})
			}
			var deduksiAccID int64
			if deduksiAmt > 0 {
				accID, err := accResolveMappedAccountTx(ctx, tx, entID, nil, "AR_EMPLOYEE_DEDUCTION", "")
				if err != nil {
					return err
				}
				deduksiAccID = accID
				lines = append(lines, domain.AccJournalLineInput{
					AccountID: accID, Debit: deduksiAmt, EventCode: sc.eventCode,
					PartnerType: "EMPLOYEE", PartnerID: sc.custKode,
					Memo: "Piutang Deduksi Karyawan " + sc.kode,
				})
			}

			if gt > 0 {
				netRev := accRound2(gt - taxSum - svcSum - rounding)
				if rounding < 0 {
					rndAccID, err := accResolveMappedAccountTx(ctx, tx, entID, nil, "CASH_ROUNDING", "")
					if err != nil {
						return err
					}
					lines = append(lines, domain.AccJournalLineInput{
						AccountID: rndAccID, Debit: accRound2(-rounding), EventCode: sc.eventCode,
						Memo: "Pembulatan Tunai Bawah " + sc.kode,
					})
				} else if rounding > 0 {
					rndAccID, err := accResolveMappedAccountTx(ctx, tx, entID, nil, "CASH_ROUNDING", "")
					if err != nil {
						return err
					}
					lines = append(lines, domain.AccJournalLineInput{
						AccountID: rndAccID, Credit: rounding, EventCode: sc.eventCode,
						Memo: "Pembulatan Tunai Atas " + sc.kode,
					})
				}
				if netRev > 0 {
					revAccID, err := accResolveMappedAccountTx(ctx, tx, entID, nil, "SALES_REVENUE", "")
					if err != nil {
						return err
					}
					lines = append(lines, domain.AccJournalLineInput{
						AccountID: revAccID, Credit: netRev, EventCode: sc.eventCode, CashflowCategory: "OPERATING",
						Memo: "Pendapatan Penjualan " + sc.kode,
					})
				}
				if svcSum > 0 {
					svcAccID, err := accResolveMappedAccountTx(ctx, tx, entID, nil, "SERVICE_CHARGE_REV", "")
					if err != nil {
						return err
					}
					lines = append(lines, domain.AccJournalLineInput{
						AccountID: svcAccID, Credit: svcSum, EventCode: sc.eventCode,
						Memo: "Service Charge " + sc.kode,
					})
				}
				if taxSum > 0 {
					vatKey, vatCode, vatRate := accResolveDefaultTaxLookupTx(ctx, tx)
					taxAccID, err := accResolveAccountWithFallbackTx(ctx, tx, entID, nil, vatKey, "VAT_OUTPUT", "")
					if err != nil {
						return err
					}
					lines = append(lines, domain.AccJournalLineInput{
						AccountID: taxAccID, Credit: taxSum, EventCode: sc.eventCode,
						TaxCode: vatCode, TaxRate: vatRate, TaxBaseAmount: netRev,
						Memo: fmt.Sprintf("PPN Keluaran (%s) %s", vatCode, sc.kode),
					})
				}
			}

			if regHPP > 0 {
				cogsAcc, err := accResolveMappedAccountTx(ctx, tx, entID, nil, "COGS_REGULAR", "")
				if err != nil {
					return err
				}
				invAcc, err := accResolveMappedAccountTx(ctx, tx, entID, nil, "INVENTORY_OWNED", "")
				if err != nil {
					return err
				}
				lines = append(lines,
					domain.AccJournalLineInput{AccountID: cogsAcc, Debit: regHPP, EventCode: sc.eventCode, Memo: "HPP Penjualan " + sc.kode},
					domain.AccJournalLineInput{AccountID: invAcc, Credit: regHPP, EventCode: sc.eventCode, Memo: "Pengurangan Persediaan " + sc.kode},
				)
			}

			if len(compGroups) > 0 {
				invAcc, err := accResolveMappedAccountTx(ctx, tx, entID, nil, "INVENTORY_OWNED", "")
				if err != nil {
					return err
				}
				for _, cg := range compGroups {
					mappingKey := accResolveLookupMappingKeyTx(ctx, tx, "COMP_REASON", cg.reason, "PROMO_GIFT_EXPENSE")
					promoAcc, err := accResolveAccountWithFallbackTx(ctx, tx, entID, nil, mappingKey, "PROMO_GIFT_EXPENSE", cg.reason)
					if err != nil {
						return err
					}
					rLabel := cg.reason
					if rLabel == "" {
						rLabel = "COMPLIMENTARY"
					}
					lines = append(lines,
						domain.AccJournalLineInput{
							AccountID: promoAcc, Debit: cg.hpp, EventCode: sc.eventCode,
							Memo: fmt.Sprintf("Beban Hadiah %s (%s) %s", rLabel, mappingKey, sc.kode),
						},
						domain.AccJournalLineInput{
							AccountID: invAcc, Credit: cg.hpp, EventCode: sc.eventCode,
							Memo: fmt.Sprintf("Persediaan Hadiah %s %s", rLabel, sc.kode),
						},
					)
				}
			}

			if len(lines) < 2 {
				_, err := tx.Exec(ctx, `
UPDATE public.t_penjualan_master
SET gl_posting_status = 'POSTED_ZERO', gl_posted_at = NOW()
WHERE kode_penjualan = $1
`, sc.kode)
				return err
			}

			jID, err := accCreateJournalTx(ctx, tx, accInternalJournalParams{
				TenantID:       tID,
				EntityID:       entID,
				JournalDate:    sc.tanggal,
				JournalType:    "AUTO_POS",
				SourceModule:   "POS_SALE",
				SourceDocNo:    sc.kode,
				Description:    fmt.Sprintf("Auto-Post Penjualan POS %s", sc.kode),
				IdempotencyKey: "POS_SALE:" + sc.kode,
				Actor:          actor,
				PostImmediate:  true,
				Lines:          lines,
			})
			if err != nil {
				return err
			}

			if deduksiAmt > 0 && deduksiAccID > 0 {
				docTime, _ := time.Parse("2006-01-02", sc.tanggal)
				dueStr := docTime.AddDate(0, 0, 30).Format("2006-01-02")
				_, _ = tx.Exec(ctx, `
INSERT INTO public.t_acc_open_item (
tenant_id, entity_id, item_category, account_id,
partner_type, partner_id, partner_name,
source_module, source_doc_no, journal_id,
doc_date, due_date, original_amount
)
VALUES ($1, $2, 'AR_EMPLOYEE_DEDUCTION', $3, 'EMPLOYEE', $4, NULLIF($5, ''), 'POS_SALE', $6, $7, $8::date, $9::date, $10)
`, tID, entID, deduksiAccID, sc.custKode, sc.custName, sc.kode, jID, sc.tanggal, dueStr, deduksiAmt)
			}

			_, err = tx.Exec(ctx, `
UPDATE public.t_penjualan_master
SET gl_journal_id = $2, gl_posting_status = 'POSTED', gl_posted_at = NOW()
WHERE kode_penjualan = $1
`, sc.kode, jID)
			return err
		})
		if postErr != nil {
			res.FailedCount++
			res.Errors = append(res.Errors, fmt.Sprintf("%s: %v", sc.kode, postErr))
		} else {
			res.SalesPosted++
		}
	}

	var hasGI *string
	_ = r.pool.QueryRow(ctx, `SELECT to_regclass('public.t_goods_issue_master')::text`).Scan(&hasGI)
	if hasGI != nil && *hasGI != "" {
		type giRow struct {
			issueID    int64
			noIssue    string
			tanggal    string
			issueType  string
			costBearer string
			costCenter string
			eventCode  string
			totalHPP   float64
		}
		gRows, gErr := r.pool.Query(ctx, `
SELECT
issue_id, no_issue, TO_CHAR((tanggal AT TIME ZONE 'Asia/Jakarta')::date, 'YYYY-MM-DD'),
issue_type, UPPER(COALESCE(cost_bearer, 'INTERNAL')),
COALESCE(cost_center, ''), COALESCE(event_code, ''), COALESCE(total_hpp, 0)::float8
FROM public.t_goods_issue_master
WHERE status = 'APPROVED'
  AND gl_posting_status = 'PENDING'
  AND ($1 = '' OR (tanggal AT TIME ZONE 'Asia/Jakarta')::date >= $1::date)
  AND ($2 = '' OR (tanggal AT TIME ZONE 'Asia/Jakarta')::date <= $2::date)
ORDER BY issue_id ASC
LIMIT $3
`, strings.TrimSpace(in.StartDate), strings.TrimSpace(in.EndDate), limit)
		if gErr == nil {
			var giList []giRow
			for gRows.Next() {
				var g giRow
				if gRows.Scan(&g.issueID, &g.noIssue, &g.tanggal, &g.issueType, &g.costBearer, &g.costCenter, &g.eventCode, &g.totalHPP) == nil {
					giList = append(giList, g)
				}
			}
			gRows.Close()

			for _, g := range giList {
				hpp := accRound2(g.totalHPP)
				if g.costBearer != "INTERNAL" || hpp <= 0 {
					_, _ = r.pool.Exec(ctx, `
UPDATE public.t_goods_issue_master
SET gl_posting_status = 'EXEMPT_SUPPLIER', gl_posted_at = NOW()
WHERE issue_id = $1
`, g.issueID)
					res.GoodsIssuesExempt++
					continue
				}
				giErr := database.WithTx(ctx, r.pool, pgx.TxOptions{}, func(tx pgx.Tx) error {
					mappingKey := accResolveLookupMappingKeyTx(ctx, tx, "GI_REASON", g.issueType, "PROMO_GIFT_EXPENSE")
					promoAcc, err := accResolveAccountWithFallbackTx(ctx, tx, entID, nil, mappingKey, "PROMO_GIFT_EXPENSE", g.issueType)
					if err != nil {
						return err
					}
					invAcc, err := accResolveMappedAccountTx(ctx, tx, entID, nil, "INVENTORY_OWNED", "")
					if err != nil {
						return err
					}
					jID, err := accCreateJournalTx(ctx, tx, accInternalJournalParams{
						TenantID:       tID,
						EntityID:       entID,
						JournalDate:    g.tanggal,
						JournalType:    "AUTO_GOODS_ISSUE",
						SourceModule:   "GOODS_ISSUE",
						SourceDocID:    fmt.Sprintf("%d", g.issueID),
						SourceDocNo:    g.noIssue,
						Description:    fmt.Sprintf("Auto-Post Goods Issue %s (%s / %s)", g.noIssue, g.issueType, mappingKey),
						IdempotencyKey: "GOODS_ISSUE:" + g.noIssue,
						Actor:          actor,
						PostImmediate:  true,
						Lines: []domain.AccJournalLineInput{
							{AccountID: promoAcc, Debit: hpp, EventCode: g.eventCode, CostCenter: g.costCenter, Memo: fmt.Sprintf("Beban %s (%s) %s", g.issueType, mappingKey, g.noIssue)},
							{AccountID: invAcc, Credit: hpp, EventCode: g.eventCode, CostCenter: g.costCenter, Memo: "Pengeluaran Persediaan " + g.noIssue},
						},
					})
					if err != nil {
						return err
					}
					_, err = tx.Exec(ctx, `
UPDATE public.t_goods_issue_master
SET gl_journal_id = $2, gl_posting_status = 'POSTED', gl_posted_at = NOW()
WHERE issue_id = $1
`, g.issueID, jID)
					return err
				})
				if giErr != nil {
					res.FailedCount++
					res.Errors = append(res.Errors, fmt.Sprintf("%s: %v", g.noIssue, giErr))
				} else {
					res.GoodsIssuesPosted++
				}
			}
		}
	}

	r.autoPostEODClosings(ctx, tID, entID, in, limit, actor, res)
	r.autoPostGoodsReceipts(ctx, tID, entID, in, limit, actor, res)
	r.autoPostSupplierSettlements(ctx, tID, entID, in, limit, actor, res)
	r.autoPostEventDeposits(ctx, tID, entID, in, limit, actor, res)
	r.autoPostPICCommissions(ctx, tID, entID, in, limit, actor, res)

	return res, nil
}
