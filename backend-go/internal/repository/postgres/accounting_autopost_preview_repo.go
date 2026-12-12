package postgres

import (
	"context"
	"fmt"
	"math"
	"strconv"
	"strings"

	"github.com/jackc/pgx/v5"

	"syspro-pos/backend/internal/database"
	"syspro-pos/backend/internal/domain"
)

func accDerefStr(s *string) string {
	if s == nil {
		return ""
	}
	return strings.TrimSpace(*s)
}

type builtSingleJournal struct {
	Module         string
	DocID          string
	DocNo          string
	JournalDate    string
	JournalType    string
	Description    string
	WillSkip       bool
	SkipStatus     string
	SkipReason     string
	IdempotencyKey string
	Lines          []domain.AccJournalLineInput
	DeduksiAmt     float64
	DeduksiAccID   int64
	CustKode       string
	CustName       string
	OpenItemCat    string
	OpenItemAccID  int64
	OpenPartnerTyp string
	OpenPartnerID  string
	OpenPartnerNm  string
	OpenDueDays    int
	OpenAmt        float64
}

func accEnrichPreviewTx(ctx context.Context, tx pgx.Tx, entID int64, b *builtSingleJournal) (*domain.AccUnpostedPreviewResult, error) {
	out := &domain.AccUnpostedPreviewResult{
		Module:      b.Module,
		DocID:       b.DocID,
		DocNo:       b.DocNo,
		JournalDate: b.JournalDate,
		JournalType: b.JournalType,
		Description: b.Description,
		WillSkip:    b.WillSkip,
		SkipReason:  b.SkipReason,
		Lines:       make([]domain.AccUnpostedPreviewLine, 0, len(b.Lines)),
	}
	if len(b.Lines) == 0 {
		out.IsBalanced = true
		return out, nil
	}

	codeMap := map[int64][2]string{}
	rows, err := tx.Query(ctx, `
SELECT account_id, account_code, account_name
FROM public.t_acc_coa
WHERE entity_id = $1
`, entID)
	if err == nil {
		for rows.Next() {
			var id int64
			var code, name string
			if rows.Scan(&id, &code, &name) == nil {
				codeMap[id] = [2]string{code, name}
			}
		}
		rows.Close()
	}

	var totDr, totCr float64
	for i, l := range b.Lines {
		meta := codeMap[l.AccountID]
		dr := accRound2(l.Debit)
		cr := accRound2(l.Credit)
		totDr = accRound2(totDr + dr)
		totCr = accRound2(totCr + cr)
		out.Lines = append(out.Lines, domain.AccUnpostedPreviewLine{
			LineNo:      i + 1,
			AccountID:   l.AccountID,
			AccountCode: meta[0],
			AccountName: meta[1],
			Debit:       dr,
			Credit:      cr,
			Memo:        l.Memo,
			EventCode:   l.EventCode,
			PartnerID:   l.PartnerID,
		})
	}
	out.TotalDebit = totDr
	out.TotalCredit = totCr
	out.IsBalanced = math.Abs(totDr-totCr) < 0.01
	return out, nil
}

func buildSinglePOSSaleTx(ctx context.Context, tx pgx.Tx, entID int64, docKey string) (*builtSingleJournal, error) {
	var penjualanID int64
	var kode, tanggal, status, eventCode, custKode, custName, namaBank, glStatus string
	var grandTotal, rounding float64

	if idNum, err := strconv.ParseInt(strings.TrimSpace(docKey), 10, 64); err == nil && idNum > 0 {
		err = tx.QueryRow(ctx, `
SELECT penjualan_id, kode_penjualan,
       TO_CHAR(COALESCE(tanggal, (waktu AT TIME ZONE 'Asia/Jakarta')::date), 'YYYY-MM-DD'),
       UPPER(COALESCE(status, 'N')), COALESCE(grand_total, 0)::float8,
       COALESCE(rounding_amount, 0)::float8, COALESCE(event_code, ''),
       COALESCE(cust_kode, ''), COALESCE(cust_name, ''), COALESCE(nama_bank, ''),
       COALESCE(gl_posting_status, 'PENDING')
FROM public.t_penjualan_master
WHERE penjualan_id = $1
`, idNum).Scan(&penjualanID, &kode, &tanggal, &status, &grandTotal, &rounding, &eventCode, &custKode, &custName, &namaBank, &glStatus)
		if err != nil {
			return nil, fmt.Errorf("penjualan_id %d tidak ditemukan: %w", idNum, err)
		}
	} else {
		err = tx.QueryRow(ctx, `
SELECT penjualan_id, kode_penjualan,
       TO_CHAR(COALESCE(tanggal, (waktu AT TIME ZONE 'Asia/Jakarta')::date), 'YYYY-MM-DD'),
       UPPER(COALESCE(status, 'N')), COALESCE(grand_total, 0)::float8,
       COALESCE(rounding_amount, 0)::float8, COALESCE(event_code, ''),
       COALESCE(cust_kode, ''), COALESCE(cust_name, ''), COALESCE(nama_bank, ''),
       COALESCE(gl_posting_status, 'PENDING')
FROM public.t_penjualan_master
WHERE kode_penjualan = $1
`, strings.TrimSpace(docKey)).Scan(&penjualanID, &kode, &tanggal, &status, &grandTotal, &rounding, &eventCode, &custKode, &custName, &namaBank, &glStatus)
		if err != nil {
			return nil, fmt.Errorf("faktur %s tidak ditemukan: %w", docKey, err)
		}
	}

	b := &builtSingleJournal{
		Module:         "POS_SALE",
		DocID:          strconv.FormatInt(penjualanID, 10),
		DocNo:          kode,
		JournalDate:    tanggal,
		JournalType:    "AUTO_POS",
		Description:    fmt.Sprintf("Auto-Post Penjualan POS %s", kode),
		IdempotencyKey: "POS_SALE:" + kode,
		CustKode:       custKode,
		CustName:       custName,
	}
	if glStatus != "PENDING" {
		b.WillSkip = true
		b.SkipStatus = glStatus
		b.SkipReason = "Transaksi sudah berstatus " + glStatus
		return b, nil
	}
	if status == "C" {
		b.WillSkip = true
		b.SkipStatus = "SKIPPED_VOID"
		b.SkipReason = "Faktur berstatus Batal (VOID) — akan ditandai SKIPPED_VOID tanpa jurnal"
		return b, nil
	}

	var cashAmt, deduksiAmt, nonCashAmt float64
	pRows, pErr := tx.Query(ctx, `SELECT COALESCE(payment_method, 'cash'), COALESCE(amount, 0)::float8 FROM public.t_payment WHERE kode_penjualan = $1`, kode)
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

	gt := accRound2(grandTotal)
	if gt > 0 {
		if cashAmt+deduksiAmt+nonCashAmt == 0 {
			if strings.TrimSpace(namaBank) != "" {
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
`, kode).Scan(&taxSum, &svcSum, &regHPP)

	type compGroup struct {
		reason string
		hpp    float64
	}
	var compGroups []compGroup
	cRows, cErr := tx.Query(ctx, `
SELECT UPPER(COALESCE(complimentary_reason, '')), COALESCE(SUM(COALESCE(jumlah, 0) * COALESCE(hpp_snapshot, 0)), 0)::float8
FROM public.t_penjualan_detail
WHERE kode_penjualan = $1 AND COALESCE(is_complimentary, FALSE) = TRUE AND UPPER(COALESCE(cost_bearer, 'INTERNAL')) = 'INTERNAL'
GROUP BY 1
HAVING COALESCE(SUM(COALESCE(jumlah, 0) * COALESCE(hpp_snapshot, 0)), 0) > 0
`, kode)
	if cErr == nil {
		for cRows.Next() {
			var cg compGroup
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
	rounding = accRound2(rounding)

	lines := make([]domain.AccJournalLineInput, 0, 12)
	if cashAmt > 0 {
		accID, err := accResolveMappedAccountTx(ctx, tx, entID, nil, "CASH_DRAWER", "")
		if err != nil {
			return nil, err
		}
		lines = append(lines, domain.AccJournalLineInput{
			AccountID: accID, Debit: cashAmt, EventCode: eventCode, CashflowCategory: "OPERATING",
			Memo: "Penerimaan Tunai " + kode,
		})
	}
	if nonCashAmt > 0 {
		accID, err := accResolveMappedAccountTx(ctx, tx, entID, nil, "PAYMENT_CLEARING", "")
		if err != nil {
			return nil, err
		}
		lines = append(lines, domain.AccJournalLineInput{
			AccountID: accID, Debit: nonCashAmt, EventCode: eventCode, CashflowCategory: "OPERATING",
			Memo: "Penerimaan Non-Tunai EDC/QRIS " + kode,
		})
	}
	if deduksiAmt > 0 {
		accID, err := accResolveMappedAccountTx(ctx, tx, entID, nil, "AR_EMPLOYEE_DEDUCTION", "")
		if err != nil {
			return nil, err
		}
		b.DeduksiAmt = deduksiAmt
		b.DeduksiAccID = accID
		lines = append(lines, domain.AccJournalLineInput{
			AccountID: accID, Debit: deduksiAmt, EventCode: eventCode,
			PartnerType: "EMPLOYEE", PartnerID: custKode,
			Memo: "Piutang Deduksi Karyawan " + kode,
		})
	}

	if gt > 0 {
		netRev := accRound2(gt - taxSum - svcSum - rounding)
		if rounding < 0 {
			rndAccID, err := accResolveMappedAccountTx(ctx, tx, entID, nil, "CASH_ROUNDING", "")
			if err != nil {
				return nil, err
			}
			lines = append(lines, domain.AccJournalLineInput{
				AccountID: rndAccID, Debit: accRound2(-rounding), EventCode: eventCode, Memo: "Pembulatan Tunai Bawah " + kode,
			})
		} else if rounding > 0 {
			rndAccID, err := accResolveMappedAccountTx(ctx, tx, entID, nil, "CASH_ROUNDING", "")
			if err != nil {
				return nil, err
			}
			lines = append(lines, domain.AccJournalLineInput{
				AccountID: rndAccID, Credit: rounding, EventCode: eventCode, Memo: "Pembulatan Tunai Atas " + kode,
			})
		}
		if netRev > 0 {
			revAccID, err := accResolveMappedAccountTx(ctx, tx, entID, nil, "SALES_REVENUE", "")
			if err != nil {
				return nil, err
			}
			lines = append(lines, domain.AccJournalLineInput{
				AccountID: revAccID, Credit: netRev, EventCode: eventCode, CashflowCategory: "OPERATING",
				Memo: "Pendapatan Penjualan " + kode,
			})
		}
		if svcSum > 0 {
			svcAccID, err := accResolveMappedAccountTx(ctx, tx, entID, nil, "SERVICE_CHARGE_REV", "")
			if err != nil {
				return nil, err
			}
			lines = append(lines, domain.AccJournalLineInput{
				AccountID: svcAccID, Credit: svcSum, EventCode: eventCode, Memo: "Service Charge " + kode,
			})
		}
		if taxSum > 0 {
			vatKey, vatCode, vatRate := accResolveDefaultTaxLookupTx(ctx, tx)
			taxAccID, err := accResolveAccountWithFallbackTx(ctx, tx, entID, nil, vatKey, "VAT_OUTPUT", "")
			if err != nil {
				return nil, err
			}
			lines = append(lines, domain.AccJournalLineInput{
				AccountID: taxAccID, Credit: taxSum, EventCode: eventCode,
				TaxCode: vatCode, TaxRate: vatRate, TaxBaseAmount: netRev,
				Memo: fmt.Sprintf("PPN Keluaran (%s) %s", vatCode, kode),
			})
		}
	}

	if regHPP > 0 {
		cogsAcc, err := accResolveMappedAccountTx(ctx, tx, entID, nil, "COGS_REGULAR", "")
		if err != nil {
			return nil, err
		}
		invAcc, err := accResolveMappedAccountTx(ctx, tx, entID, nil, "INVENTORY_OWNED", "")
		if err != nil {
			return nil, err
		}
		lines = append(lines,
			domain.AccJournalLineInput{AccountID: cogsAcc, Debit: regHPP, EventCode: eventCode, Memo: "HPP Penjualan " + kode},
			domain.AccJournalLineInput{AccountID: invAcc, Credit: regHPP, EventCode: eventCode, Memo: "Pengurangan Persediaan " + kode},
		)
	}

	if len(compGroups) > 0 {
		invAcc, err := accResolveMappedAccountTx(ctx, tx, entID, nil, "INVENTORY_OWNED", "")
		if err != nil {
			return nil, err
		}
		for _, cg := range compGroups {
			mappingKey := accResolveLookupMappingKeyTx(ctx, tx, "COMP_REASON", cg.reason, "PROMO_GIFT_EXPENSE")
			promoAcc, err := accResolveAccountWithFallbackTx(ctx, tx, entID, nil, mappingKey, "PROMO_GIFT_EXPENSE", cg.reason)
			if err != nil {
				return nil, err
			}
			rLabel := cg.reason
			if rLabel == "" {
				rLabel = "COMPLIMENTARY"
			}
			lines = append(lines,
				domain.AccJournalLineInput{AccountID: promoAcc, Debit: cg.hpp, EventCode: eventCode, Memo: fmt.Sprintf("Beban Hadiah %s (%s) %s", rLabel, mappingKey, kode)},
				domain.AccJournalLineInput{AccountID: invAcc, Credit: cg.hpp, EventCode: eventCode, Memo: fmt.Sprintf("Persediaan Hadiah %s %s", rLabel, kode)},
			)
		}
	}

	if len(lines) < 2 {
		b.WillSkip = true
		b.SkipStatus = "POSTED_ZERO"
		b.SkipReason = "Nilai transaksi Rp 0 — ditandai POSTED_ZERO tanpa jurnal"
		return b, nil
	}
	b.Lines = lines
	return b, nil
}

func buildSingleGoodsIssueTx(ctx context.Context, tx pgx.Tx, entID int64, docID string) (*builtSingleJournal, error) {
	idNum, err := strconv.ParseInt(strings.TrimSpace(docID), 10, 64)
	if err != nil || idNum <= 0 {
		return nil, fmt.Errorf("%w: issue_id tidak valid", domain.ErrInvalidInput)
	}
	var noIssue, tanggal, issueType, costBearer, costCenter, eventCode string
	var totalHPP float64
	if err := tx.QueryRow(ctx, `
SELECT no_issue, TO_CHAR((tanggal AT TIME ZONE 'Asia/Jakarta')::date, 'YYYY-MM-DD'),
       issue_type, UPPER(COALESCE(cost_bearer, 'INTERNAL')),
       COALESCE(cost_center, ''), COALESCE(event_code, ''), COALESCE(total_hpp, 0)::float8
FROM public.t_goods_issue_master
WHERE issue_id = $1
`, idNum).Scan(&noIssue, &tanggal, &issueType, &costBearer, &costCenter, &eventCode, &totalHPP); err != nil {
		return nil, fmt.Errorf("goods issue #%d tidak ditemukan: %w", idNum, err)
	}
	hpp := accRound2(totalHPP)
	b := &builtSingleJournal{
		Module: "GOODS_ISSUE", DocID: docID, DocNo: noIssue, JournalDate: tanggal,
		JournalType: "AUTO_GOODS_ISSUE", IdempotencyKey: "GOODS_ISSUE:" + noIssue,
		Description: fmt.Sprintf("Auto-Post Goods Issue %s (%s)", noIssue, issueType),
	}
	if costBearer != "INTERNAL" || hpp <= 0 {
		b.WillSkip = true
		b.SkipStatus = "EXEMPT_SUPPLIER"
		b.SkipReason = "Beban ditanggung SUPPLIER atau HPP Rp 0 — ditandai EXEMPT_SUPPLIER"
		return b, nil
	}
	mappingKey := accResolveLookupMappingKeyTx(ctx, tx, "GI_REASON", issueType, "PROMO_GIFT_EXPENSE")
	promoAcc, err := accResolveAccountWithFallbackTx(ctx, tx, entID, nil, mappingKey, "PROMO_GIFT_EXPENSE", issueType)
	if err != nil {
		return nil, err
	}
	invAcc, err := accResolveMappedAccountTx(ctx, tx, entID, nil, "INVENTORY_OWNED", "")
	if err != nil {
		return nil, err
	}
	b.Lines = []domain.AccJournalLineInput{
		{AccountID: promoAcc, Debit: hpp, EventCode: eventCode, CostCenter: costCenter, Memo: fmt.Sprintf("Beban %s (%s) %s", issueType, mappingKey, noIssue)},
		{AccountID: invAcc, Credit: hpp, EventCode: eventCode, CostCenter: costCenter, Memo: "Pengeluaran Persediaan " + noIssue},
	}
	return b, nil
}

func buildSingleEODTx(ctx context.Context, tx pgx.Tx, entID int64, docID string) (*builtSingleJournal, error) {
	idNum, err := strconv.ParseInt(strings.TrimSpace(docID), 10, 64)
	if err != nil || idNum <= 0 {
		return nil, fmt.Errorf("%w: eod_id tidak valid", domain.ErrInvalidInput)
	}
	var kodeCabang, businessDate string
	var safeDrop, cashToDeposit, cashVariance float64
	if err := tx.QueryRow(ctx, `
SELECT COALESCE(kode_cabang, ''), TO_CHAR(business_date, 'YYYY-MM-DD'),
       COALESCE(total_safe_drop, 0)::float8, COALESCE(total_cash_to_deposit, 0)::float8,
       COALESCE(total_cash_variance, 0)::float8
FROM public.t_store_eod_closings WHERE eod_id = $1
`, idNum).Scan(&kodeCabang, &businessDate, &safeDrop, &cashToDeposit, &cashVariance); err != nil {
		return nil, fmt.Errorf("EOD #%d tidak ditemukan: %w", idNum, err)
	}
	docNo := fmt.Sprintf("EOD-%s-%d", strings.ReplaceAll(businessDate, "-", ""), idNum)
	safeMove := accRound2(safeDrop + cashToDeposit)
	variance := accRound2(cashVariance)
	b := &builtSingleJournal{
		Module: "SHIFT_EOD", DocID: docID, DocNo: docNo, JournalDate: businessDate,
		JournalType: "AUTO_EOD", IdempotencyKey: "SHIFT_EOD:" + docNo,
		Description: fmt.Sprintf("Auto-Post EOD & Safe Drop %s (%s)", kodeCabang, businessDate),
	}
	if safeMove <= 0 && variance == 0 {
		b.WillSkip = true
		b.SkipStatus = "POSTED_ZERO"
		b.SkipReason = "Tidak ada setoran Safe Drop maupun selisih kas — ditandai POSTED_ZERO"
		return b, nil
	}
	drawerAcc, err := accResolveMappedAccountTx(ctx, tx, entID, nil, "CASH_DRAWER", "")
	if err != nil {
		return nil, err
	}
	if safeMove > 0 {
		citAcc, err := accResolveMappedAccountTx(ctx, tx, entID, nil, "CASH_IN_TRANSIT", "")
		if err != nil {
			return nil, err
		}
		b.Lines = append(b.Lines,
			domain.AccJournalLineInput{AccountID: citAcc, Debit: safeMove, CostCenter: kodeCabang, CashflowCategory: "OPERATING", Memo: "Safe Drop EOD " + kodeCabang},
			domain.AccJournalLineInput{AccountID: drawerAcc, Credit: safeMove, CostCenter: kodeCabang, CashflowCategory: "OPERATING", Memo: "Kas Laci ke Brankas EOD " + kodeCabang},
		)
	}
	if variance < 0 {
		ovAcc, err := accResolveMappedAccountTx(ctx, tx, entID, nil, "CASH_OVER_SHORT", "")
		if err != nil {
			return nil, err
		}
		shortAmt := accRound2(-variance)
		b.Lines = append(b.Lines,
			domain.AccJournalLineInput{AccountID: ovAcc, Debit: shortAmt, CostCenter: kodeCabang, Memo: "Selisih Kurang Kas EOD " + docNo},
			domain.AccJournalLineInput{AccountID: drawerAcc, Credit: shortAmt, CostCenter: kodeCabang, Memo: "Penyesuaian Kurang Kas Laci " + docNo},
		)
	} else if variance > 0 {
		ovAcc, err := accResolveMappedAccountTx(ctx, tx, entID, nil, "CASH_OVER_SHORT", "")
		if err != nil {
			return nil, err
		}
		b.Lines = append(b.Lines,
			domain.AccJournalLineInput{AccountID: drawerAcc, Debit: variance, CostCenter: kodeCabang, Memo: "Penyesuaian Lebih Kas Laci " + docNo},
			domain.AccJournalLineInput{AccountID: ovAcc, Credit: variance, CostCenter: kodeCabang, Memo: "Selisih Lebih Kas EOD " + docNo},
		)
	}
	return b, nil
}

func buildSingleGRNTx(ctx context.Context, tx pgx.Tx, entID int64, docID string) (*builtSingleJournal, error) {
	idNum, err := strconv.ParseInt(strings.TrimSpace(docID), 10, 64)
	if err != nil || idNum <= 0 {
		return nil, fmt.Errorf("%w: grn_id tidak valid", domain.ErrInvalidInput)
	}
	var grnNo, grnDate, kodeSup, namaSup, receiptSrc, bizModel string
	var totalCost, landedCost float64
	var termDays int
	if err := tx.QueryRow(ctx, `
SELECT COALESCE(g.grn_no, 'GRN-' || g.grn_id::text),
       TO_CHAR(COALESCE(g.grn_date, CURRENT_DATE), 'YYYY-MM-DD'),
       COALESCE(g.kode_suplier, ''), COALESCE(sup.nama_suplier, g.kode_suplier, ''),
       COALESCE(g.total_cost, 0)::float8, COALESCE(g.landed_cost_add, 0)::float8,
       UPPER(COALESCE(g.receipt_source, '')), UPPER(COALESCE(sup.business_model, '')),
       COALESCE(po.payment_term_day, 30)
FROM public.t_scm_goods_receipt g
LEFT JOIN public.t_suplier sup ON UPPER(BTRIM(COALESCE(sup.kode_suplier, ''))) = UPPER(BTRIM(COALESCE(g.kode_suplier, '')))
LEFT JOIN public.t_scm_purchase_order po ON po.po_id = g.po_id
WHERE g.grn_id = $1
`, idNum).Scan(&grnNo, &grnDate, &kodeSup, &namaSup, &totalCost, &landedCost, &receiptSrc, &bizModel, &termDays); err != nil {
		return nil, fmt.Errorf("GRN #%d tidak ditemukan: %w", idNum, err)
	}
	b := &builtSingleJournal{
		Module: "PURCHASE_GRN", DocID: docID, DocNo: grnNo, JournalDate: grnDate,
		JournalType: "AUTO_PURCHASE", IdempotencyKey: "PURCHASE_GRN:" + grnNo,
		Description: fmt.Sprintf("Auto-Post Penerimaan Pembelian (GRN) %s — %s", grnNo, namaSup),
	}
	if strings.Contains(receiptSrc, "TRANSFER") || strings.Contains(receiptSrc, "MUTASI") {
		b.WillSkip, b.SkipStatus, b.SkipReason = true, "EXEMPT_TRANSFER", "GRN mutasi/transfer internal — dikecualikan dari pembelian"
		return b, nil
	}
	if strings.Contains(bizModel, "CONSIGN") || strings.Contains(receiptSrc, "CONSIGN") {
		b.WillSkip, b.SkipStatus, b.SkipReason = true, "EXEMPT_CONSIGNMENT", "GRN barang titipan konsinyasi — tidak diakui sebagai aset 1301.01 (PSAK 202)"
		return b, nil
	}
	amt := accRound2(totalCost + landedCost)
	if amt <= 0 {
		b.WillSkip, b.SkipStatus, b.SkipReason = true, "POSTED_ZERO", "Nilai GRN Rp 0"
		return b, nil
	}
	invAcc, err := accResolveMappedAccountTx(ctx, tx, entID, nil, "INVENTORY_OWNED", "")
	if err != nil {
		return nil, err
	}
	apAcc, err := accResolveMappedAccountTx(ctx, tx, entID, nil, "AP_SUPPLIER_OUTRIGHT", "")
	if err != nil {
		return nil, err
	}
	b.Lines = []domain.AccJournalLineInput{
		{AccountID: invAcc, Debit: amt, PartnerType: "SUPPLIER", PartnerID: kodeSup, Memo: "Persediaan Masuk GRN " + grnNo},
		{AccountID: apAcc, Credit: amt, PartnerType: "SUPPLIER", PartnerID: kodeSup, Memo: "Utang Supplier Pembelian " + grnNo},
	}
	b.OpenItemCat, b.OpenItemAccID = "AP_SUPPLIER", apAcc
	b.OpenPartnerTyp, b.OpenPartnerID, b.OpenPartnerNm = "SUPPLIER", kodeSup, namaSup
	b.OpenDueDays, b.OpenAmt = termDays, amt
	return b, nil
}

func buildSingleEventDPTx(ctx context.Context, tx pgx.Tx, entID int64, docID string) (*builtSingleJournal, error) {
	idNum, err := strconv.ParseInt(strings.TrimSpace(docID), 10, 64)
	if err != nil || idNum <= 0 {
		return nil, fmt.Errorf("%w: confirmation_id tidak valid", domain.ErrInvalidInput)
	}
	var bookingCode, eventCode, channel, senderName, txDate string
	var amount float64
	if err := tx.QueryRow(ctx, `
SELECT COALESCE(NULLIF(BTRIM(c.booking_code), ''), 'DP-' || c.confirmation_id::text),
       COALESCE(e.kode_event, c.booking_code, ''), UPPER(COALESCE(c.payment_channel, 'TRANSFER')),
       COALESCE(c.amount, 0)::float8, COALESCE(c.sender_name, ''),
       TO_CHAR(COALESCE(c.transfer_date, (c.verified_at AT TIME ZONE 'Asia/Jakarta')::date, CURRENT_DATE), 'YYYY-MM-DD')
FROM public.t_event_payment_confirmation c
LEFT JOIN public.t_event e ON e.event_id = c.event_id
WHERE c.confirmation_id = $1
`, idNum).Scan(&bookingCode, &eventCode, &channel, &amount, &senderName, &txDate); err != nil {
		return nil, fmt.Errorf("konfirmasi DP #%d tidak ditemukan: %w", idNum, err)
	}
	docNo := fmt.Sprintf("DP-%s-%d", bookingCode, idNum)
	amt := accRound2(amount)
	b := &builtSingleJournal{
		Module: "EVENT_DP", DocID: docID, DocNo: docNo, JournalDate: txDate,
		JournalType: "AUTO_EVENT_DP", IdempotencyKey: fmt.Sprintf("EVENT_DP:%d", idNum),
		Description: fmt.Sprintf("Auto-Post Penerimaan DP Event %s (%s)", bookingCode, senderName),
	}
	if amt <= 0 {
		b.WillSkip, b.SkipStatus, b.SkipReason = true, "POSTED_ZERO", "Nominal DP Rp 0"
		return b, nil
	}
	debitKey := "BANK_MAIN"
	if strings.Contains(channel, "CASH") || strings.Contains(channel, "TUNAI") {
		debitKey = "CASH_DRAWER"
	} else if strings.Contains(channel, "QRIS") || strings.Contains(channel, "EDC") || strings.Contains(channel, "GATEWAY") {
		debitKey = "PAYMENT_CLEARING"
	}
	cashAcc, err := accResolveMappedAccountTx(ctx, tx, entID, nil, debitKey, "")
	if err != nil {
		return nil, err
	}
	dpAcc, err := accResolveMappedAccountTx(ctx, tx, entID, nil, "EVENT_DP_LIABILITY", "")
	if err != nil {
		return nil, err
	}
	b.Lines = []domain.AccJournalLineInput{
		{AccountID: cashAcc, Debit: amt, EventCode: eventCode, PartnerType: "CUSTOMER", PartnerID: bookingCode, CashflowCategory: "OPERATING", Memo: "Penerimaan DP Event " + bookingCode},
		{AccountID: dpAcc, Credit: amt, EventCode: eventCode, PartnerType: "CUSTOMER", PartnerID: bookingCode, Memo: "Utang Uang Muka Event " + bookingCode},
	}
	b.OpenItemCat, b.OpenItemAccID = "EVENT_DP", dpAcc
	b.OpenPartnerTyp, b.OpenPartnerID, b.OpenPartnerNm = "CUSTOMER", bookingCode, senderName
	b.OpenDueDays, b.OpenAmt = 30, amt
	return b, nil
}

// PreviewUnpostedItem mensimulasikan baris jurnal Debit/Kredit untuk 1 dokumen unposted secara Read-Only.
func (r *AccountingRepository) PreviewUnpostedItem(
	ctx context.Context,
	tenantID *int64,
	in domain.AccUnpostedPreviewInput,
) (*domain.AccUnpostedPreviewResult, error) {
	_, entID, err := r.ResolveEntityContext(ctx, tenantID, in.EntityID)
	if err != nil {
		return nil, err
	}
	mod := strings.ToUpper(strings.TrimSpace(in.Module))
	docID := strings.TrimSpace(in.DocID)
	if mod == "" || docID == "" {
		return nil, fmt.Errorf("%w: module dan doc_id wajib diisi", domain.ErrInvalidInput)
	}

	if mod == "JOURNAL_DRAFT" {
		jID, err := strconv.ParseInt(docID, 10, 64)
		if err != nil || jID <= 0 {
			return nil, fmt.Errorf("%w: journal_id tidak valid", domain.ErrInvalidInput)
		}
		j, err := r.GetJournalByID(ctx, tenantID, jID)
		if err != nil {
			return nil, err
		}
		out := &domain.AccUnpostedPreviewResult{
			Module:      mod,
			DocID:       docID,
			DocNo:       j.JournalNo,
			JournalDate: j.JournalDate,
			JournalType: j.JournalType,
			Description: j.Description,
			TotalDebit:  j.TotalDebit,
			TotalCredit: j.TotalCredit,
			IsBalanced:  math.Abs(j.TotalDebit-j.TotalCredit) < 0.01,
			Lines:       make([]domain.AccUnpostedPreviewLine, 0, len(j.Lines)),
		}
		for _, l := range j.Lines {
			out.Lines = append(out.Lines, domain.AccUnpostedPreviewLine{
				LineNo:      l.LineNo,
				AccountID:   l.AccountID,
				AccountCode: l.AccountCode,
				AccountName: l.AccountName,
				Debit:       l.Debit,
				Credit:      l.Credit,
				Memo:        accDerefStr(l.Memo),
				EventCode:   accDerefStr(l.EventCode),
				PartnerID:   accDerefStr(l.PartnerID),
			})
		}
		return out, nil
	}

	var result *domain.AccUnpostedPreviewResult
	err = database.WithTx(ctx, r.pool, pgx.TxOptions{AccessMode: pgx.ReadOnly}, func(tx pgx.Tx) error {
		var built *builtSingleJournal
		var bErr error
		switch mod {
		case "POS_SALE":
			built, bErr = buildSinglePOSSaleTx(ctx, tx, entID, docID)
		case "GOODS_ISSUE":
			built, bErr = buildSingleGoodsIssueTx(ctx, tx, entID, docID)
		case "SHIFT_EOD":
			built, bErr = buildSingleEODTx(ctx, tx, entID, docID)
		case "PURCHASE_GRN":
			built, bErr = buildSingleGRNTx(ctx, tx, entID, docID)
		case "EVENT_DP":
			built, bErr = buildSingleEventDPTx(ctx, tx, entID, docID)
		case "SUPPLIER_SETTLEMENT", "PIC_COMMISSION":
			built, bErr = buildSingleTwoStagePreviewTx(ctx, tx, entID, mod, docID)
		default:
			return fmt.Errorf("%w: modul unposted '%s' tidak dikenali", domain.ErrInvalidInput, mod)
		}
		if bErr != nil {
			return bErr
		}
		res, eErr := accEnrichPreviewTx(ctx, tx, entID, built)
		if eErr != nil {
			return eErr
		}
		result = res
		return nil
	})
	return result, err
}

func buildSingleTwoStagePreviewTx(ctx context.Context, tx pgx.Tx, entID int64, mod, docID string) (*builtSingleJournal, error) {
	idNum, err := strconv.ParseInt(docID, 10, 64)
	if err != nil || idNum <= 0 {
		return nil, fmt.Errorf("%w: settlement_id tidak valid", domain.ErrInvalidInput)
	}
	if mod == "SUPPLIER_SETTLEMENT" {
		var no, kodeSup, supName, bizModel, docDate, status, payMethod, glSt, glPaySt string
		var netPay, hppPay float64
		if err := tx.QueryRow(ctx, `
SELECT COALESCE(settlement_no, 'STL-' || settlement_id::text), COALESCE(kode_suplier, ''),
       COALESCE(supplier_name, kode_suplier, ''), UPPER(COALESCE(business_model, 'CONSIGNMENT')),
       TO_CHAR(COALESCE(period_end, CURRENT_DATE), 'YYYY-MM-DD'), UPPER(COALESCE(status, 'CLOSED')),
       UPPER(COALESCE(payment_method, 'TRANSFER')), COALESCE(gl_posting_status, 'PENDING'),
       COALESCE(gl_pay_posting_status, 'PENDING'), COALESCE(net_payable_amount, 0)::float8, COALESCE(total_hpp_payable, 0)::float8
FROM public.t_scm_supplier_settlement WHERE settlement_id = $1
`, idNum).Scan(&no, &kodeSup, &supName, &bizModel, &docDate, &status, &payMethod, &glSt, &glPaySt, &netPay, &hppPay); err != nil {
			return nil, fmt.Errorf("supplier settlement #%d tidak ditemukan: %w", idNum, err)
		}
		amt := accRound2(netPay)
		if amt <= 0 {
			amt = accRound2(hppPay)
		}
		b := &builtSingleJournal{
			Module: mod, DocID: docID, DocNo: no, JournalDate: docDate, JournalType: "AUTO_SETTLEMENT",
			Description: fmt.Sprintf("Auto-Post Settlement Supplier %s (%s)", no, supName),
		}
		if amt <= 0 {
			b.WillSkip, b.SkipReason = true, "Nilai tagihan Rp 0 — ditandai POSTED_ZERO"
			return b, nil
		}
		apKey := "AP_SUPPLIER_CONSIGNMENT"
		if strings.Contains(bizModel, "OUTRIGHT") || strings.Contains(bizModel, "PUTUS") {
			apKey = "AP_SUPPLIER_OUTRIGHT"
		}
		apAcc, err := accResolveMappedAccountTx(ctx, tx, entID, nil, apKey, "")
		if err != nil {
			return nil, err
		}
		if glSt == "PENDING" {
			cogsAcc, err := accResolveMappedAccountTx(ctx, tx, entID, nil, "COGS_CONSIGNMENT", "")
			if err != nil {
				return nil, err
			}
			b.Lines = append(b.Lines,
				domain.AccJournalLineInput{AccountID: cogsAcc, Debit: amt, PartnerID: kodeSup, Memo: "[Akrual] Hak Setor Konsinyasi " + no},
				domain.AccJournalLineInput{AccountID: apAcc, Credit: amt, PartnerID: kodeSup, Memo: "[Akrual] Utang Settlement Supplier " + no},
			)
		}
		if status == "PAID" && glPaySt == "PENDING" {
			payKey := "BANK_MAIN"
			if strings.Contains(payMethod, "CASH") || strings.Contains(payMethod, "TUNAI") {
				payKey = "CASH_DRAWER"
			}
			cashAcc, err := accResolveMappedAccountTx(ctx, tx, entID, nil, payKey, "")
			if err != nil {
				return nil, err
			}
			b.Lines = append(b.Lines,
				domain.AccJournalLineInput{AccountID: apAcc, Debit: amt, PartnerID: kodeSup, Memo: "[Pelunasan] Utang Supplier " + no},
				domain.AccJournalLineInput{AccountID: cashAcc, Credit: amt, PartnerID: kodeSup, Memo: "[Pelunasan] Bank/Kas " + no},
			)
		}
		return b, nil
	}

	var no, eventCode, picName, docDate, status, glSt, glPaySt string
	var salesID int64
	var amt float64
	if err := tx.QueryRow(ctx, `
SELECT COALESCE(p.settlement_no, 'KOM-' || p.settlement_id::text), COALESCE(e.kode_event, ''),
       COALESCE(p.sales_id, 0), COALESCE(c.nama_customer, 'PIC-' || COALESCE(p.sales_id, 0)::text),
       TO_CHAR(COALESCE(p.period_end, CURRENT_DATE), 'YYYY-MM-DD'), UPPER(COALESCE(p.status, 'PAID')),
       COALESCE(p.gl_posting_status, 'PENDING'), COALESCE(p.gl_pay_posting_status, 'PENDING'),
       COALESCE(p.commission_amount, 0)::float8
FROM public.t_pic_commission_settlement p
LEFT JOIN public.t_event e ON e.event_id = p.event_id
LEFT JOIN public.t_sales s ON s.sales_id = p.sales_id
LEFT JOIN public.t_customer c ON c.customer_id = s.customer_id
WHERE p.settlement_id = $1
`, idNum).Scan(&no, &eventCode, &salesID, &picName, &docDate, &status, &glSt, &glPaySt, &amt); err != nil {
		return nil, fmt.Errorf("komisi PIC #%d tidak ditemukan: %w", idNum, err)
	}
	amt = accRound2(amt)
	b := &builtSingleJournal{
		Module: mod, DocID: docID, DocNo: no, JournalDate: docDate, JournalType: "AUTO_COMMISSION",
		Description: fmt.Sprintf("Auto-Post Komisi PIC %s (%s)", no, picName),
	}
	if amt <= 0 {
		b.WillSkip, b.SkipReason = true, "Nilai komisi Rp 0 — ditandai POSTED_ZERO"
		return b, nil
	}
	apAcc, err := accResolveMappedAccountTx(ctx, tx, entID, nil, "AP_PIC_COMMISSION", "")
	if err != nil {
		return nil, err
	}
	picID := strconv.FormatInt(salesID, 10)
	if glSt == "PENDING" {
		expAcc, err := accResolveMappedAccountTx(ctx, tx, entID, nil, "PIC_COMMISSION_EXPENSE", "")
		if err != nil {
			return nil, err
		}
		b.Lines = append(b.Lines,
			domain.AccJournalLineInput{AccountID: expAcc, Debit: amt, EventCode: eventCode, PartnerID: picID, Memo: "[Akrual] Beban Komisi PIC " + picName},
			domain.AccJournalLineInput{AccountID: apAcc, Credit: amt, EventCode: eventCode, PartnerID: picID, Memo: "[Akrual] Utang Komisi PIC " + no},
		)
	}
	if status == "PAID" && glPaySt == "PENDING" {
		bankAcc, err := accResolveMappedAccountTx(ctx, tx, entID, nil, "BANK_MAIN", "")
		if err != nil {
			return nil, err
		}
		b.Lines = append(b.Lines,
			domain.AccJournalLineInput{AccountID: apAcc, Debit: amt, EventCode: eventCode, PartnerID: picID, Memo: "[Pelunasan] Utang Komisi PIC " + no},
			domain.AccJournalLineInput{AccountID: bankAcc, Credit: amt, EventCode: eventCode, PartnerID: picID, Memo: "[Pelunasan] Pembayaran Bank " + picName},
		)
	}
	return b, nil
}

// PostSelectedUnposted memposting hanya 1, 2, atau N transaksi unposted yang dipilih user.
func (r *AccountingRepository) PostSelectedUnposted(
	ctx context.Context,
	tenantID *int64,
	in domain.AccPostSelectedInput,
	actor string,
) (*domain.AccPostSelectedResult, error) {
	tID, entID, err := r.ResolveEntityContext(ctx, tenantID, in.EntityID)
	if err != nil {
		return nil, err
	}
	if len(in.Items) == 0 {
		return nil, fmt.Errorf("%w: pilih minimal 1 transaksi unposted untuk diposting", domain.ErrInvalidInput)
	}
	res := &domain.AccPostSelectedResult{
		Results: make([]domain.AccPostSelectedItemResult, 0, len(in.Items)),
	}

	for _, target := range in.Items {
		mod := strings.ToUpper(strings.TrimSpace(target.Module))
		docID := strings.TrimSpace(target.DocID)
		itemRes := domain.AccPostSelectedItemResult{Module: mod, DocID: docID}

		if mod == "JOURNAL_DRAFT" {
			jID, pErr := strconv.ParseInt(docID, 10, 64)
			if pErr != nil || jID <= 0 {
				itemRes.Status, itemRes.Error = "FAILED", "journal_id tidak valid"
				res.FailedCount++
				res.Results = append(res.Results, itemRes)
				continue
			}
			j, pErr := r.PostDraftJournal(ctx, tenantID, jID, actor)
			if pErr != nil {
				itemRes.Status, itemRes.Error = "FAILED", pErr.Error()
				res.FailedCount++
			} else {
				itemRes.Status, itemRes.DocNo, itemRes.JournalID, itemRes.JournalNo = "POSTED", j.JournalNo, &j.JournalID, j.JournalNo
				res.PostedCount++
			}
			res.Results = append(res.Results, itemRes)
			continue
		}

		if mod == "SUPPLIER_SETTLEMENT" || mod == "PIC_COMMISSION" {
			jID, docNo, st, pErr := r.postSingleTwoStage(ctx, tID, entID, mod, docID, actor)
			itemRes.DocNo = docNo
			if pErr != nil {
				itemRes.Status, itemRes.Error = "FAILED", pErr.Error()
				res.FailedCount++
			} else if st == "SKIPPED" {
				itemRes.Status = "SKIPPED"
				res.SkippedCount++
			} else {
				itemRes.Status, itemRes.JournalID = "POSTED", jID
				res.PostedCount++
			}
			res.Results = append(res.Results, itemRes)
			continue
		}

		postErr := database.WithTx(ctx, r.pool, pgx.TxOptions{}, func(tx pgx.Tx) error {
			var built *builtSingleJournal
			var bErr error
			switch mod {
			case "POS_SALE":
				built, bErr = buildSinglePOSSaleTx(ctx, tx, entID, docID)
			case "GOODS_ISSUE":
				built, bErr = buildSingleGoodsIssueTx(ctx, tx, entID, docID)
			case "SHIFT_EOD":
				built, bErr = buildSingleEODTx(ctx, tx, entID, docID)
			case "PURCHASE_GRN":
				built, bErr = buildSingleGRNTx(ctx, tx, entID, docID)
			case "EVENT_DP":
				built, bErr = buildSingleEventDPTx(ctx, tx, entID, docID)
			default:
				return fmt.Errorf("modul '%s' tidak didukung", mod)
			}
			if bErr != nil {
				return bErr
			}
			itemRes.DocNo = built.DocNo
			if built.WillSkip {
				if built.SkipStatus != "" && built.SkipStatus != "POSTED" {
					_ = markSingleModuleStatusTx(ctx, tx, mod, built.DocID, built.DocNo, nil, built.SkipStatus)
				}
				itemRes.Status = "SKIPPED"
				return nil
			}
			jID, err := accCreateJournalTx(ctx, tx, accInternalJournalParams{
				TenantID: tID, EntityID: entID, JournalDate: built.JournalDate,
				JournalType: built.JournalType, SourceModule: mod,
				SourceDocID: built.DocID, SourceDocNo: built.DocNo,
				Description: built.Description, IdempotencyKey: built.IdempotencyKey,
				Actor: actor, PostImmediate: true, Lines: built.Lines,
			})
			if err != nil {
				return err
			}
			if built.DeduksiAmt > 0 && built.DeduksiAccID > 0 {
				dueStr := accDueDateFromDays(built.JournalDate, 30)
				if err := accInsertOpenItemIfMissingTx(ctx, tx, tID, entID, "AR_EMPLOYEE_DEDUCTION", built.DeduksiAccID,
					"EMPLOYEE", built.CustKode, built.CustName, "POS_SALE", built.DocNo, jID, built.JournalDate, dueStr, built.DeduksiAmt); err != nil {
					return err
				}
			}
			if built.OpenAmt > 0 && built.OpenItemAccID > 0 {
				dueStr := accDueDateFromDays(built.JournalDate, built.OpenDueDays)
				if err := accInsertOpenItemIfMissingTx(ctx, tx, tID, entID, built.OpenItemCat, built.OpenItemAccID,
					built.OpenPartnerTyp, built.OpenPartnerID, built.OpenPartnerNm, mod, built.DocNo, jID, built.JournalDate, dueStr, built.OpenAmt); err != nil {
					return err
				}
			}
			if err := markSingleModuleStatusTx(ctx, tx, mod, built.DocID, built.DocNo, &jID, "POSTED"); err != nil {
				return err
			}
			var jNo string
			_ = tx.QueryRow(ctx, `SELECT journal_no FROM public.t_acc_journal_entry WHERE journal_id = $1`, jID).Scan(&jNo)
			itemRes.Status, itemRes.JournalID, itemRes.JournalNo = "POSTED", &jID, jNo
			return nil
		})
		if postErr != nil {
			itemRes.Status, itemRes.Error = "FAILED", postErr.Error()
			res.FailedCount++
		} else if itemRes.Status == "SKIPPED" {
			res.SkippedCount++
		} else {
			res.PostedCount++
		}
		res.Results = append(res.Results, itemRes)
	}
	return res, nil
}

func markSingleModuleStatusTx(ctx context.Context, tx pgx.Tx, mod, docID, docNo string, jID *int64, status string) error {
	idNum, _ := strconv.ParseInt(docID, 10, 64)
	switch mod {
	case "POS_SALE":
		_, err := tx.Exec(ctx, `UPDATE public.t_penjualan_master SET gl_journal_id = COALESCE($2, gl_journal_id), gl_posting_status = $3, gl_posted_at = NOW() WHERE kode_penjualan = $1`, docNo, jID, status)
		return err
	case "GOODS_ISSUE":
		_, err := tx.Exec(ctx, `UPDATE public.t_goods_issue_master SET gl_journal_id = COALESCE($2, gl_journal_id), gl_posting_status = $3, gl_posted_at = NOW() WHERE issue_id = $1`, idNum, jID, status)
		return err
	case "SHIFT_EOD":
		_, err := tx.Exec(ctx, `UPDATE public.t_store_eod_closings SET gl_journal_id = COALESCE($2, gl_journal_id), gl_posting_status = $3, gl_posted_at = NOW() WHERE eod_id = $1`, idNum, jID, status)
		return err
	case "PURCHASE_GRN":
		_, err := tx.Exec(ctx, `UPDATE public.t_scm_goods_receipt SET gl_journal_id = COALESCE($2, gl_journal_id), gl_posting_status = $3, gl_posted_at = NOW() WHERE grn_id = $1`, idNum, jID, status)
		return err
	case "EVENT_DP":
		_, err := tx.Exec(ctx, `UPDATE public.t_event_payment_confirmation SET gl_journal_id = COALESCE($2, gl_journal_id), gl_posting_status = $3, gl_posted_at = NOW() WHERE confirmation_id = $1`, idNum, jID, status)
		return err
	}
	return nil
}

func (r *AccountingRepository) postSingleTwoStage(ctx context.Context, tID, entID int64, mod, docID, actor string) (*int64, string, string, error) {
	tmpRes := &domain.AccAutoPostBatchResult{Errors: []string{}}
	in := domain.AccAutoPostBatchInput{EntityID: entID, Limit: 50}
	if mod == "SUPPLIER_SETTLEMENT" {
		r.autoPostSupplierSettlements(ctx, tID, entID, in, 50, actor, tmpRes)
		if tmpRes.FailedCount > 0 && len(tmpRes.Errors) > 0 {
			return nil, docID, "FAILED", fmt.Errorf("%s", tmpRes.Errors[0])
		}
		var jID *int64
		var no string
		idNum, _ := strconv.ParseInt(docID, 10, 64)
		_ = r.pool.QueryRow(ctx, `SELECT COALESCE(settlement_no, ''), COALESCE(gl_pay_journal_id, gl_journal_id) FROM public.t_scm_supplier_settlement WHERE settlement_id = $1`, idNum).Scan(&no, &jID)
		if jID == nil {
			return nil, no, "SKIPPED", nil
		}
		return jID, no, "POSTED", nil
	}
	r.autoPostPICCommissions(ctx, tID, entID, in, 50, actor, tmpRes)
	if tmpRes.FailedCount > 0 && len(tmpRes.Errors) > 0 {
		return nil, docID, "FAILED", fmt.Errorf("%s", tmpRes.Errors[0])
	}
	var jID *int64
	var no string
	idNum, _ := strconv.ParseInt(docID, 10, 64)
	_ = r.pool.QueryRow(ctx, `SELECT COALESCE(settlement_no, ''), COALESCE(gl_pay_journal_id, gl_journal_id) FROM public.t_pic_commission_settlement WHERE settlement_id = $1`, idNum).Scan(&no, &jID)
	if jID == nil {
		return nil, no, "SKIPPED", nil
	}
	return jID, no, "POSTED", nil
}

// AutoPostSingleSaleIfEnabled dijalankan secara asinkron pasca-checkout POS apabila
// t_app_config(config_key = 'accounting.auto_post_pos_on_checkout') bernilai true/1/yes.
func (r *AccountingRepository) AutoPostSingleSaleIfEnabled(ctx context.Context, kodePenjualan, actor string) error {
	var val string
	err := r.pool.QueryRow(ctx, `
SELECT COALESCE(config_value, '')
FROM public.t_app_config
WHERE LOWER(config_key) = 'accounting.auto_post_pos_on_checkout'
LIMIT 1
`).Scan(&val)
	if err != nil {
		return nil
	}
	v := strings.ToLower(strings.TrimSpace(val))
	if v != "true" && v != "1" && v != "yes" && v != "y" {
		return nil
	}
	var entID int64
	_ = r.pool.QueryRow(ctx, `SELECT COALESCE(entity_id, 1) FROM public.t_penjualan_master WHERE kode_penjualan = $1`, kodePenjualan).Scan(&entID)
	if entID <= 0 {
		entID = 1
	}
	_, err = r.PostSelectedUnposted(ctx, nil, domain.AccPostSelectedInput{
		EntityID: entID,
		Items:    []domain.AccUnpostedTarget{{Module: "POS_SALE", DocID: kodePenjualan}},
	}, actor)
	return err
}
