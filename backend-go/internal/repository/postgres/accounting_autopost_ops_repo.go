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

func accInsertOpenItemIfMissingTx(
	ctx context.Context,
	tx pgx.Tx,
	tenantID, entityID int64,
	itemCategory string,
	accountID int64,
	partnerType, partnerID, partnerName, sourceModule, sourceDocNo string,
	journalID int64,
	docDate, dueDate string,
	amount float64,
) error {
	if amount <= 0 || accountID <= 0 {
		return nil
	}
	pID := strings.TrimSpace(partnerID)
	if pID == "" {
		pID = "-"
	}
	_, err := tx.Exec(ctx, `
INSERT INTO public.t_acc_open_item (
tenant_id, entity_id, item_category, account_id,
partner_type, partner_id, partner_name,
source_module, source_doc_no, journal_id,
doc_date, due_date, original_amount
)
SELECT
$1::bigint, $2::bigint, $3::varchar, $4::bigint,
$5::varchar, $6::varchar, NULLIF($7::text, '')::varchar,
$8::varchar, $9::varchar, $10::bigint,
$11::date, $12::date, $13::numeric(18,2)
WHERE NOT EXISTS (
SELECT 1 FROM public.t_acc_open_item
WHERE entity_id = $2::bigint
  AND source_module = $8::varchar
  AND source_doc_no = $9::varchar
  AND status <> 'VOID'
)
`, tenantID, entityID, itemCategory, accountID, partnerType, pID, strings.TrimSpace(partnerName),
		sourceModule, sourceDocNo, journalID, docDate, dueDate, accRound2(amount))
	return err
}

func accSettleOpenItemTx(ctx context.Context, tx pgx.Tx, entityID int64, sourceModule, sourceDocNo string) error {
	_, err := tx.Exec(ctx, `
UPDATE public.t_acc_open_item
SET settled_amount = original_amount,
    status = 'SETTLED',
    last_settled_at = NOW()
WHERE entity_id = $1::bigint
  AND source_module = $2::varchar
  AND source_doc_no = $3::varchar
  AND status IN ('OPEN', 'PARTIAL')
`, entityID, sourceModule, sourceDocNo)
	return err
}

func accDueDateFromDays(docDate string, days int) string {
	if days <= 0 {
		days = 30
	}
	t, err := time.Parse("2006-01-02", strings.TrimSpace(docDate))
	if err != nil {
		return docDate
	}
	return t.AddDate(0, 0, days).Format("2006-01-02")
}

// 1. EOD Shift + Safe Drop (public.t_store_eod_closings)
func (r *AccountingRepository) autoPostEODClosings(
	ctx context.Context,
	tID, entID int64,
	in domain.AccAutoPostBatchInput,
	limit int,
	actor string,
	res *domain.AccAutoPostBatchResult,
) {
	var hasTbl *string
	_ = r.pool.QueryRow(ctx, `SELECT to_regclass('public.t_store_eod_closings')::text`).Scan(&hasTbl)
	if hasTbl == nil || *hasTbl == "" {
		return
	}
	type eodRow struct {
		eodID         int64
		kodeCabang    string
		businessDate  string
		safeDrop      float64
		cashToDeposit float64
		cashVariance  float64
	}
	rows, err := r.pool.Query(ctx, `
SELECT
eod_id,
COALESCE(kode_cabang, ''),
TO_CHAR(business_date, 'YYYY-MM-DD'),
COALESCE(total_safe_drop, 0)::float8,
COALESCE(total_cash_to_deposit, 0)::float8,
COALESCE(total_cash_variance, 0)::float8
FROM public.t_store_eod_closings
WHERE COALESCE(gl_posting_status, 'PENDING') = 'PENDING'
  AND UPPER(COALESCE(status, 'CLOSED')) IN ('CLOSED', 'VERIFIED', 'FINAL', 'LOCKED')
  AND ($1 = '' OR business_date >= $1::date)
  AND ($2 = '' OR business_date <= $2::date)
ORDER BY business_date ASC, eod_id ASC
LIMIT $3
`, strings.TrimSpace(in.StartDate), strings.TrimSpace(in.EndDate), limit)
	if err != nil {
		res.FailedCount++
		res.Errors = append(res.Errors, fmt.Sprintf("EOD query: %v", err))
		return
	}
	var list []eodRow
	for rows.Next() {
		var row eodRow
		if rows.Scan(&row.eodID, &row.kodeCabang, &row.businessDate, &row.safeDrop, &row.cashToDeposit, &row.cashVariance) == nil {
			list = append(list, row)
		}
	}
	rows.Close()

	for _, row := range list {
		docNo := fmt.Sprintf("EOD-%s-%d", strings.ReplaceAll(row.businessDate, "-", ""), row.eodID)
		safeMove := accRound2(row.safeDrop + row.cashToDeposit)
		variance := accRound2(row.cashVariance)

		if safeMove <= 0 && variance == 0 {
			_, _ = r.pool.Exec(ctx, `
UPDATE public.t_store_eod_closings
SET gl_posting_status = 'POSTED_ZERO', gl_posted_at = NOW()
WHERE eod_id = $1
`, row.eodID)
			res.EODZero++
			continue
		}

		postErr := database.WithTx(ctx, r.pool, pgx.TxOptions{}, func(tx pgx.Tx) error {
			drawerAcc, err := accResolveMappedAccountTx(ctx, tx, entID, nil, "CASH_DRAWER", "")
			if err != nil {
				return err
			}
			lines := make([]domain.AccJournalLineInput, 0, 4)
			if safeMove > 0 {
				citAcc, err := accResolveMappedAccountTx(ctx, tx, entID, nil, "CASH_IN_TRANSIT", "")
				if err != nil {
					return err
				}
				lines = append(lines,
					domain.AccJournalLineInput{
						AccountID: citAcc, Debit: safeMove, CostCenter: row.kodeCabang, CashflowCategory: "OPERATING",
						Memo: fmt.Sprintf("Safe Drop / Setoran Kas EOD %s (%s)", row.kodeCabang, row.businessDate),
					},
					domain.AccJournalLineInput{
						AccountID: drawerAcc, Credit: safeMove, CostCenter: row.kodeCabang, CashflowCategory: "OPERATING",
						Memo: fmt.Sprintf("Pengeluaran Kas Laci ke Brankas EOD %s", row.kodeCabang),
					},
				)
			}
			if variance < 0 {
				ovAcc, err := accResolveMappedAccountTx(ctx, tx, entID, nil, "CASH_OVER_SHORT", "")
				if err != nil {
					return err
				}
				shortAmt := accRound2(-variance)
				lines = append(lines,
					domain.AccJournalLineInput{AccountID: ovAcc, Debit: shortAmt, CostCenter: row.kodeCabang, Memo: "Selisih Kurang Kas EOD " + docNo},
					domain.AccJournalLineInput{AccountID: drawerAcc, Credit: shortAmt, CostCenter: row.kodeCabang, Memo: "Penyesuaian Kurang Kas Laci EOD " + docNo},
				)
			} else if variance > 0 {
				ovAcc, err := accResolveMappedAccountTx(ctx, tx, entID, nil, "CASH_OVER_SHORT", "")
				if err != nil {
					return err
				}
				lines = append(lines,
					domain.AccJournalLineInput{AccountID: drawerAcc, Debit: variance, CostCenter: row.kodeCabang, Memo: "Penyesuaian Lebih Kas Laci EOD " + docNo},
					domain.AccJournalLineInput{AccountID: ovAcc, Credit: variance, CostCenter: row.kodeCabang, Memo: "Selisih Lebih Kas EOD " + docNo},
				)
			}

			jID, err := accCreateJournalTx(ctx, tx, accInternalJournalParams{
				TenantID:       tID,
				EntityID:       entID,
				JournalDate:    row.businessDate,
				JournalType:    "AUTO_EOD",
				SourceModule:   "SHIFT_EOD",
				SourceDocID:    fmt.Sprintf("%d", row.eodID),
				SourceDocNo:    docNo,
				Description:    fmt.Sprintf("Auto-Post EOD & Safe Drop %s (%s)", row.kodeCabang, row.businessDate),
				IdempotencyKey: "SHIFT_EOD:" + docNo,
				Actor:          actor,
				PostImmediate:  true,
				Lines:          lines,
			})
			if err != nil {
				return err
			}
			_, err = tx.Exec(ctx, `
UPDATE public.t_store_eod_closings
SET gl_journal_id = $2, gl_posting_status = 'POSTED', gl_posted_at = NOW()
WHERE eod_id = $1
`, row.eodID, jID)
			return err
		})
		if postErr != nil {
			res.FailedCount++
			res.Errors = append(res.Errors, fmt.Sprintf("%s: %v", docNo, postErr))
		} else {
			res.EODPosted++
		}
	}
}

// 2. Pembelian / Goods Receipt (public.t_scm_goods_receipt)
// Konsinyasi & transfer internal dikecualikan agar tidak menggelembungkan INVENTORY_OWNED.
func (r *AccountingRepository) autoPostGoodsReceipts(
	ctx context.Context,
	tID, entID int64,
	in domain.AccAutoPostBatchInput,
	limit int,
	actor string,
	res *domain.AccAutoPostBatchResult,
) {
	var hasCol bool
	_ = r.pool.QueryRow(ctx, `
SELECT EXISTS(
SELECT 1 FROM information_schema.columns
WHERE table_schema = 'public' AND table_name = 't_scm_goods_receipt' AND column_name = 'gl_posting_status'
)
`).Scan(&hasCol)
	if !hasCol {
		return
	}

	var hasSupBizModel bool
	_ = r.pool.QueryRow(ctx, `
SELECT EXISTS(
SELECT 1 FROM information_schema.columns
WHERE table_schema = 'public' AND table_name = 't_suplier' AND column_name = 'business_model'
)
`).Scan(&hasSupBizModel)

	bizExpr := "''"
	if hasSupBizModel {
		bizExpr = "UPPER(COALESCE(sup.business_model, ''))"
	}

	q := fmt.Sprintf(`
SELECT
g.grn_id,
COALESCE(g.grn_no, 'GRN-' || g.grn_id::text),
TO_CHAR(COALESCE(g.grn_date, CURRENT_DATE), 'YYYY-MM-DD'),
COALESCE(g.kode_suplier, ''),
COALESCE(sup.nama_suplier, g.kode_suplier, ''),
COALESCE(g.total_cost, 0)::float8,
COALESCE(g.landed_cost_add, 0)::float8,
UPPER(COALESCE(g.receipt_source, '')),
%s,
COALESCE(po.payment_term_day, 30)
FROM public.t_scm_goods_receipt g
LEFT JOIN public.t_suplier sup ON UPPER(BTRIM(COALESCE(sup.kode_suplier, ''))) = UPPER(BTRIM(COALESCE(g.kode_suplier, '')))
LEFT JOIN public.t_scm_purchase_order po ON po.po_id = g.po_id
WHERE COALESCE(g.gl_posting_status, 'PENDING') = 'PENDING'
  AND UPPER(COALESCE(g.status, 'POSTED')) IN ('POSTED', 'RECEIVED', 'COMPLETED', 'APPROVED')
  AND (g.entity_id IS NULL OR g.entity_id = $1)
  AND ($2 = '' OR g.grn_date >= $2::date)
  AND ($3 = '' OR g.grn_date <= $3::date)
ORDER BY g.grn_date ASC, g.grn_id ASC
LIMIT $4
`, bizExpr)

	type grnRow struct {
		grnID         int64
		grnNo         string
		grnDate       string
		kodeSuplier   string
		namaSuplier   string
		totalCost     float64
		landedCostAdd float64
		receiptSource string
		bizModel      string
		termDays      int
	}
	rows, err := r.pool.Query(ctx, q, entID, strings.TrimSpace(in.StartDate), strings.TrimSpace(in.EndDate), limit)
	if err != nil {
		res.FailedCount++
		res.Errors = append(res.Errors, fmt.Sprintf("GRN query: %v", err))
		return
	}
	var list []grnRow
	for rows.Next() {
		var row grnRow
		if rows.Scan(&row.grnID, &row.grnNo, &row.grnDate, &row.kodeSuplier, &row.namaSuplier,
			&row.totalCost, &row.landedCostAdd, &row.receiptSource, &row.bizModel, &row.termDays) == nil {
			list = append(list, row)
		}
	}
	rows.Close()

	for _, g := range list {
		if strings.Contains(g.receiptSource, "TRANSFER") || strings.Contains(g.receiptSource, "MUTASI") {
			_, _ = r.pool.Exec(ctx, `
UPDATE public.t_scm_goods_receipt
SET gl_posting_status = 'EXEMPT_TRANSFER', gl_posted_at = NOW()
WHERE grn_id = $1
`, g.grnID)
			res.GRNExempt++
			continue
		}
		if strings.Contains(g.bizModel, "CONSIGN") || strings.Contains(g.receiptSource, "CONSIGN") {
			_, _ = r.pool.Exec(ctx, `
UPDATE public.t_scm_goods_receipt
SET gl_posting_status = 'EXEMPT_CONSIGNMENT', gl_posted_at = NOW()
WHERE grn_id = $1
`, g.grnID)
			res.GRNExempt++
			continue
		}

		totalAmt := accRound2(g.totalCost + g.landedCostAdd)
		if totalAmt <= 0 {
			_, _ = r.pool.Exec(ctx, `
UPDATE public.t_scm_goods_receipt
SET gl_posting_status = 'POSTED_ZERO', gl_posted_at = NOW()
WHERE grn_id = $1
`, g.grnID)
			res.GRNExempt++
			continue
		}

		wasExempt := false
		postErr := database.WithTx(ctx, r.pool, pgx.TxOptions{}, func(tx pgx.Tx) error {
			grnLines, recAmt, apAcc, isConsignOnly, err := accBuildGRNLinesByProductLineTx(
				ctx, tx, tID, entID, g.grnID, g.grnNo, g.kodeSuplier, g.landedCostAdd, totalAmt,
			)
			if err != nil {
				return err
			}
			if isConsignOnly || recAmt <= 0.005 || len(grnLines) < 2 {
				wasExempt = true
				_, err = tx.Exec(ctx, `
UPDATE public.t_scm_goods_receipt
SET gl_posting_status = 'EXEMPT_CONSIGNMENT', gl_posted_at = NOW()
WHERE grn_id = $1
`, g.grnID)
				return err
			}

			jID, err := accCreateJournalTx(ctx, tx, accInternalJournalParams{
				TenantID:       tID,
				EntityID:       entID,
				JournalDate:    g.grnDate,
				JournalType:    "AUTO_PURCHASE",
				SourceModule:   "PURCHASE_GRN",
				SourceDocID:    fmt.Sprintf("%d", g.grnID),
				SourceDocNo:    g.grnNo,
				Description:    fmt.Sprintf("Auto-Post Penerimaan Pembelian (GRN) %s — %s", g.grnNo, g.namaSuplier),
				IdempotencyKey: "PURCHASE_GRN:" + g.grnNo,
				Actor:          actor,
				PostImmediate:  true,
				Lines:          grnLines,
			})
			if err != nil {
				return err
			}

			dueDate := accDueDateFromDays(g.grnDate, g.termDays)
			if err := accInsertOpenItemIfMissingTx(ctx, tx, tID, entID, "AP_SUPPLIER", apAcc, "SUPPLIER", g.kodeSuplier, g.namaSuplier, "PURCHASE_GRN", g.grnNo, jID, g.grnDate, dueDate, recAmt); err != nil {
				return fmt.Errorf("insert open item: %w", err)
			}

			_, err = tx.Exec(ctx, `
UPDATE public.t_scm_goods_receipt
SET gl_journal_id = $2, gl_posting_status = 'POSTED', gl_posted_at = NOW()
WHERE grn_id = $1
`, g.grnID, jID)
			return err
		})
		if postErr != nil {
			res.FailedCount++
			res.Errors = append(res.Errors, fmt.Sprintf("%s: %v", g.grnNo, postErr))
		} else if wasExempt {
			res.GRNExempt++
		} else {
			res.GRNPosted++
		}
	}
}

// 3. Konsinyasi & Settlement Supplier (public.t_scm_supplier_settlement)
func (r *AccountingRepository) autoPostSupplierSettlements(
	ctx context.Context,
	tID, entID int64,
	in domain.AccAutoPostBatchInput,
	limit int,
	actor string,
	res *domain.AccAutoPostBatchResult,
) {
	var hasCol bool
	_ = r.pool.QueryRow(ctx, `
SELECT EXISTS(
SELECT 1 FROM information_schema.columns
WHERE table_schema = 'public' AND table_name = 't_scm_supplier_settlement' AND column_name = 'gl_posting_status'
)
`).Scan(&hasCol)
	if !hasCol {
		return
	}

	type stlRow struct {
		settlementID  int64
		settlementNo  string
		kodeSuplier   string
		supplierName  string
		businessModel string
		docDate       string
		payDate       string
		netPayable    float64
		hppPayable    float64
		status        string
		paymentMethod string
		glStatus      string
		glPayStatus   string
	}
	rows, err := r.pool.Query(ctx, `
SELECT
settlement_id,
COALESCE(settlement_no, 'STL-' || settlement_id::text),
COALESCE(kode_suplier, ''),
COALESCE(supplier_name, kode_suplier, ''),
UPPER(COALESCE(business_model, 'CONSIGNMENT')),
TO_CHAR(COALESCE(period_end, (closed_at AT TIME ZONE 'Asia/Jakarta')::date, CURRENT_DATE), 'YYYY-MM-DD'),
TO_CHAR(COALESCE((paid_at AT TIME ZONE 'Asia/Jakarta')::date, period_end, CURRENT_DATE), 'YYYY-MM-DD'),
COALESCE(net_payable_amount, 0)::float8,
COALESCE(total_hpp_payable, 0)::float8,
UPPER(COALESCE(status, 'CLOSED')),
UPPER(COALESCE(payment_method, 'TRANSFER')),
COALESCE(gl_posting_status, 'PENDING'),
COALESCE(gl_pay_posting_status, 'PENDING')
FROM public.t_scm_supplier_settlement
WHERE (COALESCE(gl_posting_status, 'PENDING') = 'PENDING'
    OR (UPPER(COALESCE(status, '')) = 'PAID' AND COALESCE(gl_pay_posting_status, 'PENDING') = 'PENDING'))
  AND ($1 = '' OR COALESCE(period_end, CURRENT_DATE) >= $1::date)
  AND ($2 = '' OR COALESCE(period_end, CURRENT_DATE) <= $2::date)
ORDER BY settlement_id ASC
LIMIT $3
`, strings.TrimSpace(in.StartDate), strings.TrimSpace(in.EndDate), limit)
	if err != nil {
		res.FailedCount++
		res.Errors = append(res.Errors, fmt.Sprintf("SupplierSettlement query: %v", err))
		return
	}
	var list []stlRow
	for rows.Next() {
		var s stlRow
		if rows.Scan(&s.settlementID, &s.settlementNo, &s.kodeSuplier, &s.supplierName, &s.businessModel,
			&s.docDate, &s.payDate, &s.netPayable, &s.hppPayable, &s.status, &s.paymentMethod, &s.glStatus, &s.glPayStatus) == nil {
			list = append(list, s)
		}
	}
	rows.Close()

	for _, s := range list {
		if s.status == "VOIDED" {
			_, _ = r.pool.Exec(ctx, `
UPDATE public.t_scm_supplier_settlement
SET gl_posting_status = 'SKIPPED_VOID', gl_pay_posting_status = 'SKIPPED_VOID', gl_posted_at = NOW()
WHERE settlement_id = $1 AND gl_posting_status = 'PENDING'
`, s.settlementID)
			continue
		}

		amt := accRound2(s.netPayable)
		if amt <= 0 {
			amt = accRound2(s.hppPayable)
		}
		isOutright := strings.Contains(s.businessModel, "OUTRIGHT") || strings.Contains(s.businessModel, "PUTUS")
		apKey := "AP_SUPPLIER_CONSIGNMENT"
		openCat := "AP_CONSIGNMENT"
		if isOutright {
			apKey = "AP_SUPPLIER_OUTRIGHT"
			openCat = "AP_SUPPLIER"
		}

		if s.glStatus == "PENDING" && !isOutright && r.isConsignmentAccruedOnSale(ctx, tID, entID) && (s.status == "CLOSED" || s.status == "SUPPLIER_CONFIRMED" || s.status == "PAID") {
			_, _ = r.pool.Exec(ctx, `
UPDATE public.t_scm_supplier_settlement
SET gl_posting_status = 'POSTED', gl_posted_at = NOW()
WHERE settlement_id = $1 AND COALESCE(gl_posting_status, 'PENDING') = 'PENDING'
`, s.settlementID)
			s.glStatus = "POSTED"
		}
		if s.glStatus == "PENDING" && (s.status == "CLOSED" || s.status == "SUPPLIER_CONFIRMED" || s.status == "PAID") {
			if amt <= 0 {
				_, _ = r.pool.Exec(ctx, `
UPDATE public.t_scm_supplier_settlement
SET gl_posting_status = 'POSTED_ZERO', gl_posted_at = NOW()
WHERE settlement_id = $1
`, s.settlementID)
			} else {
				errA := database.WithTx(ctx, r.pool, pgx.TxOptions{}, func(tx pgx.Tx) error {
					cogsAcc, err := accResolveMappedAccountTx(ctx, tx, entID, nil, "COGS_CONSIGNMENT", "")
					if err != nil {
						return err
					}
					apAcc, err := accResolveMappedAccountTx(ctx, tx, entID, nil, apKey, "")
					if err != nil {
						return err
					}
					jID, err := accCreateJournalTx(ctx, tx, accInternalJournalParams{
						TenantID:       tID,
						EntityID:       entID,
						JournalDate:    s.docDate,
						JournalType:    "AUTO_SETTLEMENT",
						SourceModule:   "SUPPLIER_SETTLEMENT",
						SourceDocID:    fmt.Sprintf("%d", s.settlementID),
						SourceDocNo:    s.settlementNo,
						Description:    fmt.Sprintf("Auto-Post Akrual Settlement Supplier %s (%s)", s.settlementNo, s.supplierName),
						IdempotencyKey: "SUPPLIER_STL_ACCRUAL:" + s.settlementNo,
						Actor:          actor,
						PostImmediate:  true,
						Lines: []domain.AccJournalLineInput{
							{AccountID: cogsAcc, Debit: amt, PartnerType: "SUPPLIER", PartnerID: s.kodeSuplier, Memo: "Hak Setor Konsinyasi " + s.settlementNo},
							{AccountID: apAcc, Credit: amt, PartnerType: "SUPPLIER", PartnerID: s.kodeSuplier, Memo: "Utang Settlement Supplier " + s.settlementNo},
						},
					})
					if err != nil {
						return err
					}
					dueDate := accDueDateFromDays(s.docDate, 14)
					if err := accInsertOpenItemIfMissingTx(ctx, tx, tID, entID, openCat, apAcc, "SUPPLIER", s.kodeSuplier, s.supplierName, "SUPPLIER_SETTLEMENT", s.settlementNo, jID, s.docDate, dueDate, amt); err != nil {
						return fmt.Errorf("insert open item: %w", err)
					}
					_, err = tx.Exec(ctx, `
UPDATE public.t_scm_supplier_settlement
SET gl_journal_id = $2, gl_posting_status = 'POSTED', gl_posted_at = NOW()
WHERE settlement_id = $1
`, s.settlementID, jID)
					return err
				})
				if errA != nil {
					res.FailedCount++
					res.Errors = append(res.Errors, fmt.Sprintf("%s (accrual): %v", s.settlementNo, errA))
					continue
				}
				res.SupplierSettlementsPosted++
			}
		}

		if s.status == "PAID" && s.glPayStatus == "PENDING" && amt <= 0 {
			_, _ = r.pool.Exec(ctx, `
UPDATE public.t_scm_supplier_settlement
SET gl_pay_posting_status = 'POSTED_ZERO', gl_pay_posted_at = NOW()
WHERE settlement_id = $1
`, s.settlementID)
		} else if s.status == "PAID" && s.glPayStatus == "PENDING" && amt > 0 {
			errP := database.WithTx(ctx, r.pool, pgx.TxOptions{}, func(tx pgx.Tx) error {
				apAcc, err := accResolveMappedAccountTx(ctx, tx, entID, nil, apKey, "")
				if err != nil {
					return err
				}
				payKey := "BANK_MAIN"
				if strings.Contains(s.paymentMethod, "CASH") || strings.Contains(s.paymentMethod, "TUNAI") {
					payKey = "CASH_DRAWER"
				}
				cashBankAcc, err := accResolveMappedAccountTx(ctx, tx, entID, nil, payKey, "")
				if err != nil {
					return err
				}
				jID, err := accCreateJournalTx(ctx, tx, accInternalJournalParams{
					TenantID:       tID,
					EntityID:       entID,
					JournalDate:    s.payDate,
					JournalType:    "AUTO_SETTLEMENT",
					SourceModule:   "SUPPLIER_SETTLEMENT_PAY",
					SourceDocID:    fmt.Sprintf("%d", s.settlementID),
					SourceDocNo:    s.settlementNo,
					Description:    fmt.Sprintf("Auto-Post Pelunasan Settlement Supplier %s (%s)", s.settlementNo, s.supplierName),
					IdempotencyKey: "SUPPLIER_STL_PAY:" + s.settlementNo,
					Actor:          actor,
					PostImmediate:  true,
					Lines: []domain.AccJournalLineInput{
						{AccountID: apAcc, Debit: amt, PartnerType: "SUPPLIER", PartnerID: s.kodeSuplier, CashflowCategory: "OPERATING", Memo: "Pelunasan Utang Supplier " + s.settlementNo},
						{AccountID: cashBankAcc, Credit: amt, PartnerType: "SUPPLIER", PartnerID: s.kodeSuplier, CashflowCategory: "OPERATING", Memo: "Pembayaran Bank/Kas " + s.settlementNo},
					},
				})
				if err != nil {
					return err
				}
				if err := accSettleOpenItemTx(ctx, tx, entID, "SUPPLIER_SETTLEMENT", s.settlementNo); err != nil {
					return fmt.Errorf("settle open item: %w", err)
				}
				_, err = tx.Exec(ctx, `
UPDATE public.t_scm_supplier_settlement
SET gl_pay_journal_id = $2, gl_pay_posting_status = 'POSTED', gl_pay_posted_at = NOW()
WHERE settlement_id = $1
`, s.settlementID, jID)
				return err
			})
			if errP != nil {
				res.FailedCount++
				res.Errors = append(res.Errors, fmt.Sprintf("%s (pay): %v", s.settlementNo, errP))
			} else {
				res.SupplierPaymentsPosted++
			}
		}
	}
}

// 4. Pembayaran DP Event Terverifikasi (public.t_event_payment_confirmation)
func (r *AccountingRepository) autoPostEventDeposits(
	ctx context.Context,
	tID, entID int64,
	in domain.AccAutoPostBatchInput,
	limit int,
	actor string,
	res *domain.AccAutoPostBatchResult,
) {
	var hasCol bool
	_ = r.pool.QueryRow(ctx, `
SELECT EXISTS(
SELECT 1 FROM information_schema.columns
WHERE table_schema = 'public' AND table_name = 't_event_payment_confirmation' AND column_name = 'gl_posting_status'
)
`).Scan(&hasCol)
	if !hasCol {
		return
	}

	type dpRow struct {
		confID      int64
		bookingCode string
		eventCode   string
		channel     string
		amount      float64
		senderName  string
		txDate      string
	}
	rows, err := r.pool.Query(ctx, `
SELECT
c.confirmation_id,
COALESCE(NULLIF(BTRIM(c.booking_code), ''), 'DP-' || c.confirmation_id::text),
COALESCE(e.kode_event, c.booking_code, ''),
UPPER(COALESCE(c.payment_channel, 'TRANSFER')),
COALESCE(c.amount, 0)::float8,
COALESCE(c.sender_name, ''),
TO_CHAR(COALESCE(c.transfer_date, (c.verified_at AT TIME ZONE 'Asia/Jakarta')::date, CURRENT_DATE), 'YYYY-MM-DD')
FROM public.t_event_payment_confirmation c
LEFT JOIN public.t_event e ON e.event_id = c.event_id
WHERE COALESCE(c.gl_posting_status, 'PENDING') = 'PENDING'
  AND UPPER(COALESCE(c.verification_status, '')) IN ('VERIFIED', 'APPROVED', 'PAID')
  AND (c.entity_id IS NULL OR c.entity_id = $1)
  AND ($2 = '' OR COALESCE(c.transfer_date, (c.verified_at AT TIME ZONE 'Asia/Jakarta')::date, CURRENT_DATE) >= $2::date)
  AND ($3 = '' OR COALESCE(c.transfer_date, (c.verified_at AT TIME ZONE 'Asia/Jakarta')::date, CURRENT_DATE) <= $3::date)
ORDER BY c.confirmation_id ASC
LIMIT $4
`, entID, strings.TrimSpace(in.StartDate), strings.TrimSpace(in.EndDate), limit)
	if err != nil {
		res.FailedCount++
		res.Errors = append(res.Errors, fmt.Sprintf("EventDP query: %v", err))
		return
	}
	var list []dpRow
	for rows.Next() {
		var d dpRow
		if rows.Scan(&d.confID, &d.bookingCode, &d.eventCode, &d.channel, &d.amount, &d.senderName, &d.txDate) == nil {
			list = append(list, d)
		}
	}
	rows.Close()

	for _, d := range list {
		amt := accRound2(d.amount)
		docNo := fmt.Sprintf("DP-%s-%d", d.bookingCode, d.confID)
		if amt <= 0 {
			_, _ = r.pool.Exec(ctx, `
UPDATE public.t_event_payment_confirmation
SET gl_posting_status = 'POSTED_ZERO', gl_posted_at = NOW()
WHERE confirmation_id = $1
`, d.confID)
			continue
		}

		postErr := database.WithTx(ctx, r.pool, pgx.TxOptions{}, func(tx pgx.Tx) error {
			debitKey := "BANK_MAIN"
			if strings.Contains(d.channel, "CASH") || strings.Contains(d.channel, "TUNAI") {
				debitKey = "CASH_DRAWER"
			} else if strings.Contains(d.channel, "QRIS") || strings.Contains(d.channel, "EDC") || strings.Contains(d.channel, "GATEWAY") {
				debitKey = "PAYMENT_CLEARING"
			}
			cashAcc, err := accResolveMappedAccountTx(ctx, tx, entID, nil, debitKey, "")
			if err != nil {
				return err
			}
			dpAcc, err := accResolveMappedAccountTx(ctx, tx, entID, nil, "EVENT_DP_LIABILITY", "")
			if err != nil {
				return err
			}

			jID, err := accCreateJournalTx(ctx, tx, accInternalJournalParams{
				TenantID:       tID,
				EntityID:       entID,
				JournalDate:    d.txDate,
				JournalType:    "AUTO_EVENT_DP",
				SourceModule:   "EVENT_DP",
				SourceDocID:    fmt.Sprintf("%d", d.confID),
				SourceDocNo:    docNo,
				Description:    fmt.Sprintf("Auto-Post Penerimaan DP Event %s (%s)", d.bookingCode, d.senderName),
				IdempotencyKey: fmt.Sprintf("EVENT_DP:%d", d.confID),
				Actor:          actor,
				PostImmediate:  true,
				Lines: []domain.AccJournalLineInput{
					{AccountID: cashAcc, Debit: amt, EventCode: d.eventCode, PartnerType: "CUSTOMER", PartnerID: d.bookingCode, CashflowCategory: "OPERATING", Memo: "Penerimaan DP Event " + d.bookingCode},
					{AccountID: dpAcc, Credit: amt, EventCode: d.eventCode, PartnerType: "CUSTOMER", PartnerID: d.bookingCode, Memo: "Utang Uang Muka Event " + d.bookingCode},
				},
			})
			if err != nil {
				return err
			}
			if err := accInsertOpenItemIfMissingTx(ctx, tx, tID, entID, "EVENT_DP", dpAcc, "CUSTOMER", d.bookingCode, d.senderName, "EVENT_DP", docNo, jID, d.txDate, accDueDateFromDays(d.txDate, 30), amt); err != nil {
				return fmt.Errorf("insert open item: %w", err)
			}
			_, err = tx.Exec(ctx, `
UPDATE public.t_event_payment_confirmation
SET gl_journal_id = $2, gl_posting_status = 'POSTED', gl_posted_at = NOW()
WHERE confirmation_id = $1
`, d.confID, jID)
			return err
		})
		if postErr != nil {
			res.FailedCount++
			res.Errors = append(res.Errors, fmt.Sprintf("%s: %v", docNo, postErr))
		} else {
			res.EventDPPosted++
		}
	}
}

// 5. Settlement Komisi PIC Event (public.t_pic_commission_settlement)
func (r *AccountingRepository) autoPostPICCommissions(
	ctx context.Context,
	tID, entID int64,
	in domain.AccAutoPostBatchInput,
	limit int,
	actor string,
	res *domain.AccAutoPostBatchResult,
) {
	var hasCol bool
	_ = r.pool.QueryRow(ctx, `
SELECT EXISTS(
SELECT 1 FROM information_schema.columns
WHERE table_schema = 'public' AND table_name = 't_pic_commission_settlement' AND column_name = 'gl_posting_status'
)
`).Scan(&hasCol)
	if !hasCol {
		return
	}

	type commRow struct {
		settlementID int64
		settlementNo string
		eventCode    string
		salesID      int64
		picName      string
		docDate      string
		amount       float64
		status       string
		glStatus     string
		glPayStatus  string
	}
	rows, err := r.pool.Query(ctx, `
SELECT
p.settlement_id,
COALESCE(p.settlement_no, 'KOM-' || p.settlement_id::text),
COALESCE(e.kode_event, ''),
COALESCE(p.sales_id, 0),
COALESCE(c.nama_customer, 'PIC-' || COALESCE(p.sales_id, 0)::text),
TO_CHAR(COALESCE((p.settled_at AT TIME ZONE 'Asia/Jakarta')::date, p.period_end, CURRENT_DATE), 'YYYY-MM-DD'),
COALESCE(p.commission_amount, 0)::float8,
UPPER(COALESCE(p.status, 'PAID')),
COALESCE(p.gl_posting_status, 'PENDING'),
COALESCE(p.gl_pay_posting_status, 'PENDING')
FROM public.t_pic_commission_settlement p
LEFT JOIN public.t_event e ON e.event_id = p.event_id
LEFT JOIN public.t_sales s ON s.sales_id = p.sales_id
LEFT JOIN public.t_customer c ON c.customer_id = s.customer_id
WHERE (COALESCE(p.gl_posting_status, 'PENDING') = 'PENDING'
    OR (UPPER(COALESCE(p.status, '')) = 'PAID' AND COALESCE(p.gl_pay_posting_status, 'PENDING') = 'PENDING'))
  AND ($1 = '' OR COALESCE(p.period_end, CURRENT_DATE) >= $1::date)
  AND ($2 = '' OR COALESCE(p.period_end, CURRENT_DATE) <= $2::date)
ORDER BY p.settlement_id ASC
LIMIT $3
`, strings.TrimSpace(in.StartDate), strings.TrimSpace(in.EndDate), limit)
	if err != nil {
		res.FailedCount++
		res.Errors = append(res.Errors, fmt.Sprintf("PICCommission query: %v", err))
		return
	}
	var list []commRow
	for rows.Next() {
		var c commRow
		if rows.Scan(&c.settlementID, &c.settlementNo, &c.eventCode, &c.salesID, &c.picName,
			&c.docDate, &c.amount, &c.status, &c.glStatus, &c.glPayStatus) == nil {
			list = append(list, c)
		}
	}
	rows.Close()

	for _, c := range list {
		if c.status == "VOIDED" {
			_, _ = r.pool.Exec(ctx, `
UPDATE public.t_pic_commission_settlement
SET gl_posting_status = 'SKIPPED_VOID', gl_pay_posting_status = 'SKIPPED_VOID', gl_posted_at = NOW()
WHERE settlement_id = $1 AND gl_posting_status = 'PENDING'
`, c.settlementID)
			continue
		}
		amt := accRound2(c.amount)
		picID := fmt.Sprintf("%d", c.salesID)

		if c.glStatus == "PENDING" && (c.status == "ACCRUED" || c.status == "APPROVED" || c.status == "PAID") {
			if amt <= 0 {
				_, _ = r.pool.Exec(ctx, `
UPDATE public.t_pic_commission_settlement
SET gl_posting_status = 'POSTED_ZERO', gl_posted_at = NOW()
WHERE settlement_id = $1
`, c.settlementID)
			} else {
				errA := database.WithTx(ctx, r.pool, pgx.TxOptions{}, func(tx pgx.Tx) error {
					expAcc, err := accResolveMappedAccountTx(ctx, tx, entID, nil, "PIC_COMMISSION_EXPENSE", "")
					if err != nil {
						return err
					}
					apAcc, err := accResolveMappedAccountTx(ctx, tx, entID, nil, "AP_PIC_COMMISSION", "")
					if err != nil {
						return err
					}
					jID, err := accCreateJournalTx(ctx, tx, accInternalJournalParams{
						TenantID:       tID,
						EntityID:       entID,
						JournalDate:    c.docDate,
						JournalType:    "AUTO_COMMISSION",
						SourceModule:   "PIC_COMMISSION",
						SourceDocID:    fmt.Sprintf("%d", c.settlementID),
						SourceDocNo:    c.settlementNo,
						Description:    fmt.Sprintf("Auto-Post Akrual Komisi PIC %s (%s)", c.settlementNo, c.picName),
						IdempotencyKey: "PIC_COMM_ACCRUAL:" + c.settlementNo,
						Actor:          actor,
						PostImmediate:  true,
						Lines: []domain.AccJournalLineInput{
							{AccountID: expAcc, Debit: amt, EventCode: c.eventCode, PartnerType: "PIC", PartnerID: picID, Memo: "Beban Komisi PIC " + c.picName},
							{AccountID: apAcc, Credit: amt, EventCode: c.eventCode, PartnerType: "PIC", PartnerID: picID, Memo: "Utang Komisi PIC " + c.settlementNo},
						},
					})
					if err != nil {
						return err
					}
					if err := accInsertOpenItemIfMissingTx(ctx, tx, tID, entID, "AP_PIC_COMMISSION", apAcc, "PIC", picID, c.picName, "PIC_COMMISSION", c.settlementNo, jID, c.docDate, accDueDateFromDays(c.docDate, 7), amt); err != nil {
						return fmt.Errorf("insert open item: %w", err)
					}
					_, err = tx.Exec(ctx, `
UPDATE public.t_pic_commission_settlement
SET gl_journal_id = $2, gl_posting_status = 'POSTED', gl_posted_at = NOW()
WHERE settlement_id = $1
`, c.settlementID, jID)
					return err
				})
				if errA != nil {
					res.FailedCount++
					res.Errors = append(res.Errors, fmt.Sprintf("%s (accrual): %v", c.settlementNo, errA))
					continue
				}
				res.PICCommissionsPosted++
			}
		}

		if c.status == "PAID" && c.glPayStatus == "PENDING" && amt <= 0 {
			_, _ = r.pool.Exec(ctx, `
UPDATE public.t_pic_commission_settlement
SET gl_pay_posting_status = 'POSTED_ZERO', gl_pay_posted_at = NOW()
WHERE settlement_id = $1
`, c.settlementID)
		} else if c.status == "PAID" && c.glPayStatus == "PENDING" && amt > 0 {
			errP := database.WithTx(ctx, r.pool, pgx.TxOptions{}, func(tx pgx.Tx) error {
				apAcc, err := accResolveMappedAccountTx(ctx, tx, entID, nil, "AP_PIC_COMMISSION", "")
				if err != nil {
					return err
				}
				bankAcc, err := accResolveMappedAccountTx(ctx, tx, entID, nil, "BANK_MAIN", "")
				if err != nil {
					return err
				}
				jID, err := accCreateJournalTx(ctx, tx, accInternalJournalParams{
					TenantID:       tID,
					EntityID:       entID,
					JournalDate:    c.docDate,
					JournalType:    "AUTO_COMMISSION",
					SourceModule:   "PIC_COMMISSION_PAY",
					SourceDocID:    fmt.Sprintf("%d", c.settlementID),
					SourceDocNo:    c.settlementNo,
					Description:    fmt.Sprintf("Auto-Post Pembayaran Komisi PIC %s (%s)", c.settlementNo, c.picName),
					IdempotencyKey: "PIC_COMM_PAY:" + c.settlementNo,
					Actor:          actor,
					PostImmediate:  true,
					Lines: []domain.AccJournalLineInput{
						{AccountID: apAcc, Debit: amt, EventCode: c.eventCode, PartnerType: "PIC", PartnerID: picID, CashflowCategory: "OPERATING", Memo: "Pelunasan Utang Komisi PIC " + c.settlementNo},
						{AccountID: bankAcc, Credit: amt, EventCode: c.eventCode, PartnerType: "PIC", PartnerID: picID, CashflowCategory: "OPERATING", Memo: "Pembayaran Komisi PIC " + c.picName},
					},
				})
				if err != nil {
					return err
				}
				if err := accSettleOpenItemTx(ctx, tx, entID, "PIC_COMMISSION", c.settlementNo); err != nil {
					return fmt.Errorf("settle open item: %w", err)
				}
				_, err = tx.Exec(ctx, `
UPDATE public.t_pic_commission_settlement
SET gl_pay_journal_id = $2, gl_pay_posting_status = 'POSTED', gl_pay_posted_at = NOW()
WHERE settlement_id = $1
`, c.settlementID, jID)
				return err
			})
			if errP != nil {
				res.FailedCount++
				res.Errors = append(res.Errors, fmt.Sprintf("%s (pay): %v", c.settlementNo, errP))
			} else {
				res.PICCommissionPaymentsPosted++
			}
		}
	}
}

// ListUnpostedQueue mengembalikan daftar transaksi belum diposting (Jurnal DRAFT + 7 modul PENDING).
func (r *AccountingRepository) ListUnpostedQueue(
	ctx context.Context,
	tenantID *int64,
	entityID int64,
	module string,
	limit int,
) ([]domain.AccUnpostedItem, error) {
	_, entID, err := r.ResolveEntityContext(ctx, tenantID, entityID)
	if err != nil {
		return nil, err
	}
	if limit <= 0 || limit > 300 {
		limit = 100
	}
	mod := strings.ToUpper(strings.TrimSpace(module))
	out := make([]domain.AccUnpostedItem, 0, 32)
	appendRows := func(rows pgx.Rows) error {
		defer rows.Close()
		for rows.Next() {
			var it domain.AccUnpostedItem
			if scanErr := rows.Scan(
				&it.Module, &it.DocID, &it.DocNo, &it.DocDate,
				&it.Description, &it.Amount, &it.Status, &it.JournalID,
			); scanErr != nil {
				return scanErr
			}
			out = append(out, it)
		}
		return rows.Err()
	}

	if mod == "" || mod == "JOURNAL_DRAFT" {
		rows, qErr := r.pool.Query(ctx, `
SELECT 'JOURNAL_DRAFT'::text AS module_name,
       j.journal_id::text AS doc_id,
       COALESCE(j.journal_no, '')::text AS doc_no,
       TO_CHAR(j.journal_date, 'YYYY-MM-DD')::text AS doc_date,
       COALESCE(j.description, '')::text AS doc_desc,
       GREATEST(COALESCE(j.total_debit, 0), COALESCE(j.total_credit, 0))::float8 AS doc_amount,
       COALESCE(j.status, 'DRAFT')::text AS doc_status,
       j.journal_id AS ref_journal_id
FROM public.t_acc_journal_entry j
WHERE j.entity_id = $1 AND j.status = 'DRAFT'
ORDER BY j.journal_date DESC, j.journal_id DESC
LIMIT $2
`, entID, limit)
		if qErr != nil {
			return nil, fmt.Errorf("list unposted JOURNAL_DRAFT: %w", qErr)
		}
		if sErr := appendRows(rows); sErr != nil {
			return nil, fmt.Errorf("scan unposted JOURNAL_DRAFT: %w", sErr)
		}
	}
	if mod == "" || mod == "POS_SALE" {
		if rows, qErr := r.pool.Query(ctx, `
SELECT 'POS_SALE'::text AS module_name,
       m.penjualan_id::text AS doc_id,
       COALESCE(m.kode_penjualan, '')::text AS doc_no,
       TO_CHAR(COALESCE(m.tanggal, (m.waktu AT TIME ZONE 'Asia/Jakarta')::date), 'YYYY-MM-DD')::text AS doc_date,
       ('Penjualan POS ' || COALESCE(NULLIF(m.cust_name, ''), 'Umum'))::text AS doc_desc,
       COALESCE(m.grand_total, 0)::float8 AS doc_amount,
       'PENDING'::text AS doc_status,
       NULL::bigint AS ref_journal_id
FROM public.t_penjualan_master m
WHERE m.gl_posting_status = 'PENDING' AND UPPER(COALESCE(m.status, 'N')) = 'N'
ORDER BY COALESCE(m.tanggal, CURRENT_DATE) DESC, m.penjualan_id DESC
LIMIT $1
`, limit); qErr == nil {
			if sErr := appendRows(rows); sErr != nil {
				return nil, fmt.Errorf("scan unposted POS_SALE: %w", sErr)
			}
		} else if mod == "POS_SALE" {
			return nil, fmt.Errorf("list unposted POS_SALE: %w", qErr)
		}
	}
	if mod == "" || mod == "GOODS_ISSUE" {
		if rows, qErr := r.pool.Query(ctx, `
SELECT 'GOODS_ISSUE'::text AS module_name,
       g.issue_id::text AS doc_id,
       COALESCE(g.no_issue, '')::text AS doc_no,
       TO_CHAR((g.tanggal AT TIME ZONE 'Asia/Jakarta')::date, 'YYYY-MM-DD')::text AS doc_date,
       ('Goods Issue (' || COALESCE(g.issue_type, '') || ' / ' || COALESCE(g.cost_bearer, 'INTERNAL') || ')')::text AS doc_desc,
       COALESCE(g.total_hpp, 0)::float8 AS doc_amount,
       'PENDING'::text AS doc_status,
       NULL::bigint AS ref_journal_id
FROM public.t_goods_issue_master g
WHERE g.status = 'APPROVED' AND g.gl_posting_status = 'PENDING'
ORDER BY g.issue_id DESC
LIMIT $1
`, limit); qErr == nil {
			if sErr := appendRows(rows); sErr != nil {
				return nil, fmt.Errorf("scan unposted GOODS_ISSUE: %w", sErr)
			}
		} else if mod == "GOODS_ISSUE" {
			return nil, fmt.Errorf("list unposted GOODS_ISSUE: %w", qErr)
		}
	}
	if mod == "" || mod == "SHIFT_EOD" {
		if rows, qErr := r.pool.Query(ctx, `
SELECT 'SHIFT_EOD'::text AS module_name,
       e.eod_id::text AS doc_id,
       ('EOD-' || TO_CHAR(e.business_date, 'YYYYMMDD') || '-' || e.eod_id::text)::text AS doc_no,
       TO_CHAR(e.business_date, 'YYYY-MM-DD')::text AS doc_date,
       ('EOD Outlet ' || COALESCE(e.kode_cabang, ''))::text AS doc_desc,
       (COALESCE(e.total_safe_drop, 0) + COALESCE(e.total_cash_to_deposit, 0))::float8 AS doc_amount,
       'PENDING'::text AS doc_status,
       NULL::bigint AS ref_journal_id
FROM public.t_store_eod_closings e
WHERE COALESCE(e.gl_posting_status, 'PENDING') = 'PENDING'
ORDER BY e.business_date DESC, e.eod_id DESC
LIMIT $1
`, limit); qErr == nil {
			if sErr := appendRows(rows); sErr != nil {
				return nil, fmt.Errorf("scan unposted SHIFT_EOD: %w", sErr)
			}
		} else if mod == "SHIFT_EOD" {
			return nil, fmt.Errorf("list unposted SHIFT_EOD: %w", qErr)
		}
	}
	if mod == "" || mod == "PURCHASE_GRN" {
		if rows, qErr := r.pool.Query(ctx, `
SELECT 'PURCHASE_GRN'::text AS module_name,
       g.grn_id::text AS doc_id,
       COALESCE(g.grn_no, 'GRN-' || g.grn_id::text)::text AS doc_no,
       TO_CHAR(COALESCE(g.grn_date, CURRENT_DATE), 'YYYY-MM-DD')::text AS doc_date,
       ('GRN Pembelian Supplier ' || COALESCE(g.kode_suplier, '-'))::text AS doc_desc,
       (COALESCE(g.total_cost, 0) + COALESCE(g.landed_cost_add, 0))::float8 AS doc_amount,
       'PENDING'::text AS doc_status,
       NULL::bigint AS ref_journal_id
FROM public.t_scm_goods_receipt g
WHERE COALESCE(g.gl_posting_status, 'PENDING') = 'PENDING'
  AND UPPER(COALESCE(g.status, 'POSTED')) IN ('POSTED', 'RECEIVED', 'COMPLETED', 'APPROVED')
  AND (g.entity_id IS NULL OR g.entity_id = $1)
ORDER BY g.grn_date DESC, g.grn_id DESC
LIMIT $2
`, entID, limit); qErr == nil {
			if sErr := appendRows(rows); sErr != nil {
				return nil, fmt.Errorf("scan unposted PURCHASE_GRN: %w", sErr)
			}
		} else if mod == "PURCHASE_GRN" {
			return nil, fmt.Errorf("list unposted PURCHASE_GRN: %w", qErr)
		}
	}
	if mod == "" || mod == "SUPPLIER_SETTLEMENT" {
		if rows, qErr := r.pool.Query(ctx, `
SELECT 'SUPPLIER_SETTLEMENT'::text AS module_name,
       s.settlement_id::text AS doc_id,
       COALESCE(s.settlement_no, 'STL-' || s.settlement_id::text)::text AS doc_no,
       TO_CHAR(COALESCE(s.period_end, CURRENT_DATE), 'YYYY-MM-DD')::text AS doc_date,
       ('Settlement ' || COALESCE(s.supplier_name, s.kode_suplier, '') || ' (' || UPPER(COALESCE(s.status, '')) || ')')::text AS doc_desc,
       COALESCE(NULLIF(s.net_payable_amount, 0), s.total_hpp_payable, 0)::float8 AS doc_amount,
       (CASE WHEN s.gl_posting_status = 'PENDING' THEN 'PENDING_ACCRUAL' ELSE 'PENDING_PAYMENT' END)::text AS doc_status,
       NULL::bigint AS ref_journal_id
FROM public.t_scm_supplier_settlement s
WHERE UPPER(COALESCE(s.status, '')) IN ('CLOSED', 'SUPPLIER_CONFIRMED', 'PAID')
  AND (COALESCE(s.gl_posting_status, 'PENDING') = 'PENDING'
    OR (UPPER(COALESCE(s.status, '')) = 'PAID' AND COALESCE(s.gl_pay_posting_status, 'PENDING') = 'PENDING'))
ORDER BY s.settlement_id DESC
LIMIT $1
`, limit); qErr == nil {
			if sErr := appendRows(rows); sErr != nil {
				return nil, fmt.Errorf("scan unposted SUPPLIER_SETTLEMENT: %w", sErr)
			}
		} else if mod == "SUPPLIER_SETTLEMENT" {
			return nil, fmt.Errorf("list unposted SUPPLIER_SETTLEMENT: %w", qErr)
		}
	}
	if mod == "" || mod == "EVENT_DP" {
		if rows, qErr := r.pool.Query(ctx, `
SELECT 'EVENT_DP'::text AS module_name,
       c.confirmation_id::text AS doc_id,
       ('DP-' || COALESCE(c.booking_code, c.confirmation_id::text))::text AS doc_no,
       TO_CHAR(COALESCE(c.transfer_date, CURRENT_DATE), 'YYYY-MM-DD')::text AS doc_date,
       ('DP Event ' || COALESCE(c.booking_code, '') || ' - ' || COALESCE(c.sender_name, ''))::text AS doc_desc,
       COALESCE(c.amount, 0)::float8 AS doc_amount,
       'PENDING'::text AS doc_status,
       NULL::bigint AS ref_journal_id
FROM public.t_event_payment_confirmation c
WHERE COALESCE(c.gl_posting_status, 'PENDING') = 'PENDING'
  AND UPPER(COALESCE(c.verification_status, '')) IN ('VERIFIED', 'APPROVED', 'PAID')
  AND (c.entity_id IS NULL OR c.entity_id = $1)
ORDER BY c.confirmation_id DESC
LIMIT $2
`, entID, limit); qErr == nil {
			if sErr := appendRows(rows); sErr != nil {
				return nil, fmt.Errorf("scan unposted EVENT_DP: %w", sErr)
			}
		} else if mod == "EVENT_DP" {
			return nil, fmt.Errorf("list unposted EVENT_DP: %w", qErr)
		}
	}
	if mod == "" || mod == "PIC_COMMISSION" {
		if rows, qErr := r.pool.Query(ctx, `
SELECT 'PIC_COMMISSION'::text AS module_name,
       p.settlement_id::text AS doc_id,
       COALESCE(p.settlement_no, 'KOM-' || p.settlement_id::text)::text AS doc_no,
       TO_CHAR(COALESCE(p.period_end, CURRENT_DATE), 'YYYY-MM-DD')::text AS doc_date,
       ('Komisi PIC Event (' || UPPER(COALESCE(p.status, '')) || ')')::text AS doc_desc,
       COALESCE(p.commission_amount, 0)::float8 AS doc_amount,
       (CASE WHEN p.gl_posting_status = 'PENDING' THEN 'PENDING_ACCRUAL' ELSE 'PENDING_PAYMENT' END)::text AS doc_status,
       NULL::bigint AS ref_journal_id
FROM public.t_pic_commission_settlement p
WHERE UPPER(COALESCE(p.status, '')) IN ('ACCRUED', 'APPROVED', 'PAID')
  AND (COALESCE(p.gl_posting_status, 'PENDING') = 'PENDING'
    OR (UPPER(COALESCE(p.status, '')) = 'PAID' AND COALESCE(p.gl_pay_posting_status, 'PENDING') = 'PENDING'))
ORDER BY p.settlement_id DESC
LIMIT $1
`, limit); qErr == nil {
			if sErr := appendRows(rows); sErr != nil {
				return nil, fmt.Errorf("scan unposted PIC_COMMISSION: %w", sErr)
			}
		} else if mod == "PIC_COMMISSION" {
			return nil, fmt.Errorf("list unposted PIC_COMMISSION: %w", qErr)
		}
	}

	return out, nil
}
