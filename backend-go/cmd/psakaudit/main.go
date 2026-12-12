package main

import (
	"bufio"
	"context"
	"flag"
	"fmt"
	"math"
	"net/url"
	"os"
	"strings"
	"time"

	"github.com/jackc/pgx/v5/pgxpool"

	"syspro-pos/backend/internal/domain"
	"syspro-pos/backend/internal/repository/postgres"
	"syspro-pos/backend/internal/service"
)

type auditResult struct {
	Code   string
	PSAK   string
	Name   string
	Status string // PASS | WARN | FAIL
	Detail string
}

type auditRunner struct {
	results []auditResult
}

func (a *auditRunner) record(code, psak, name, status, detail string) {
	a.results = append(a.results, auditResult{
		Code: code, PSAK: psak, Name: name, Status: status, Detail: detail,
	})
	fmt.Printf("  [%-4s] %-16s | %-10s | %s\n", status, code, psak, name)
	if strings.TrimSpace(detail) != "" {
		fmt.Printf("         -> %s\n", detail)
	}
}

func (a *auditRunner) check(code, psak, name string, ok bool, detail string) {
	st := "PASS"
	if !ok {
		st = "FAIL"
	}
	a.record(code, psak, name, st, detail)
}

func approxEq(a, b, tol float64) bool {
	return math.Abs(a-b) <= tol
}

func loadDotEnv(path string) map[string]string {
	m := map[string]string{}
	f, err := os.Open(path)
	if err != nil {
		return m
	}
	defer f.Close()
	sc := bufio.NewScanner(f)
	for sc.Scan() {
		line := strings.TrimSpace(strings.TrimPrefix(sc.Text(), "\uFEFF"))
		if line == "" || strings.HasPrefix(line, "#") {
			continue
		}
		k, v, ok := strings.Cut(line, "=")
		if !ok {
			continue
		}
		m[strings.TrimSpace(k)] = strings.Trim(strings.TrimSpace(v), `"'`)
	}
	return m
}

func envOr(m map[string]string, key, def string) string {
	if v := strings.TrimSpace(os.Getenv(key)); v != "" {
		return v
	}
	if v := strings.TrimSpace(m[key]); v != "" {
		return v
	}
	return def
}

func cleanup2098(ctx context.Context, pool *pgxpool.Pool, entityID int64) {
	_, _ = pool.Exec(ctx, `UPDATE public.t_acc_period SET closing_journal_id = NULL WHERE entity_id = $1 AND fiscal_year = 2098`, entityID)
	_, _ = pool.Exec(ctx, `DELETE FROM public.t_acc_open_item WHERE entity_id = $1 AND doc_date BETWEEN '2098-01-01' AND '2098-12-31'`, entityID)
	_, _ = pool.Exec(ctx, `UPDATE public.t_acc_journal_entry SET reversal_of_journal_id = NULL, reversed_by_journal_id = NULL WHERE entity_id = $1 AND journal_date BETWEEN '2098-01-01' AND '2098-12-31'`, entityID)
	_, _ = pool.Exec(ctx, `DELETE FROM public.t_acc_journal_entry WHERE entity_id = $1 AND journal_date BETWEEN '2098-01-01' AND '2098-12-31'`, entityID)
	_, _ = pool.Exec(ctx, `DELETE FROM public.t_acc_period_balance WHERE entity_id = $1 AND period_id IN (SELECT period_id FROM public.t_acc_period WHERE entity_id = $1 AND fiscal_year = 2098)`, entityID)
	_, _ = pool.Exec(ctx, `DELETE FROM public.t_acc_period WHERE entity_id = $1 AND fiscal_year = 2098`, entityID)
}

func runSQLInvariants(ctx context.Context, pool *pgxpool.Pool, svc *service.AccountingService, admin *domain.AuthClaims, entityID int64, ar *auditRunner) {
	fmt.Println("\n=== SUITE A: 6 INVARIAN SQL AUDIT PADA DATA AKTUAL DB ===")

	// SQL-01: Double-Entry Integrity per Journal (Header vs Lines)
	var totalPosted, badDouble int64
	_ = pool.QueryRow(ctx, `
SELECT COUNT(*)
FROM public.t_acc_journal_entry
WHERE entity_id = $1 AND status IN ('POSTED', 'REVERSED')
`, entityID).Scan(&totalPosted)
	_ = pool.QueryRow(ctx, `
SELECT COUNT(*)
FROM public.t_acc_journal_entry j
LEFT JOIN (
SELECT journal_id, COALESCE(SUM(debit),0)::float8 AS s_dr, COALESCE(SUM(credit),0)::float8 AS s_cr
FROM public.t_acc_journal_line
GROUP BY journal_id
) l ON l.journal_id = j.journal_id
WHERE j.entity_id = $1
  AND j.status IN ('POSTED', 'REVERSED')
  AND (
ABS(j.total_debit::float8 - j.total_credit::float8) >= 0.01
OR ABS(j.total_debit::float8 - COALESCE(l.s_dr, 0)) >= 0.01
OR ABS(j.total_credit::float8 - COALESCE(l.s_cr, 0)) >= 0.01
  )
`, entityID).Scan(&badDouble)
	ar.check("SQL-01", "PSAK 201", "Double-Entry Integrity (Header = Lines & Debit = Kredit)",
		badDouble == 0,
		fmt.Sprintf("Diperiksa %d jurnal POSTED/REVERSED, anomali=%d", totalPosted, badDouble))

	// SQL-02: Immutability & Audit Trail Link
	var badRevLink, negLines int64
	_ = pool.QueryRow(ctx, `
SELECT COUNT(*)
FROM public.t_acc_journal_entry
WHERE entity_id = $1 AND status = 'REVERSED' AND reversed_by_journal_id IS NULL
`, entityID).Scan(&badRevLink)
	_ = pool.QueryRow(ctx, `
SELECT COUNT(*)
FROM public.t_acc_journal_line l
INNER JOIN public.t_acc_journal_entry j ON j.journal_id = l.journal_id
WHERE j.entity_id = $1 AND (l.debit < 0 OR l.credit < 0 OR (l.debit > 0 AND l.credit > 0))
`, entityID).Scan(&negLines)
	ar.check("SQL-02", "PSAK 201", "Immutability & Tautan Reversal Audit Trail",
		badRevLink == 0 && negLines == 0,
		fmt.Sprintf("REVERSED tanpa pasangan=%d, baris Dr/Cr tidak valid=%d", badRevLink, negLines))

	// SQL-03: Balance Sheet Accounting Equation
	var totAset, totLiab, totEq, totProf float64
	_ = pool.QueryRow(ctx, `
SELECT
COALESCE(SUM(CASE WHEN c.account_type = 'ASSET' THEN l.debit - l.credit ELSE 0 END), 0)::float8,
COALESCE(SUM(CASE WHEN c.account_type = 'LIABILITY' THEN l.credit - l.debit ELSE 0 END), 0)::float8,
COALESCE(SUM(CASE WHEN c.account_type = 'EQUITY' THEN l.credit - l.debit ELSE 0 END), 0)::float8,
COALESCE(SUM(CASE WHEN c.account_type IN ('REVENUE','OTHER_INCOME','COGS','EXPENSE','OTHER_EXPENSE')
                  THEN l.credit - l.debit ELSE 0 END), 0)::float8
FROM public.t_acc_journal_line l
INNER JOIN public.t_acc_journal_entry j ON j.journal_id = l.journal_id
INNER JOIN public.t_acc_coa c ON c.account_id = l.account_id
WHERE j.entity_id = $1 AND j.status IN ('POSTED', 'REVERSED')
`, entityID).Scan(&totAset, &totLiab, &totEq, &totProf)
	liabPlusEq := totLiab + totEq + totProf
	diffBS := math.Abs(totAset - liabPlusEq)
	ar.check("SQL-03", "PSAK 201", "Persamaan Neraca (Aset = Kewajiban + Ekuitas + Laba Berjalan)",
		diffBS < 0.05,
		fmt.Sprintf("Aset=Rp %.2f | Liab+Eq=Rp %.2f | Selisih=Rp %.2f", totAset, liabPlusEq, diffBS))

	// SQL-04: Stock-to-GL Reconciliation (PSAK 202)
	var stockFisik, glInv float64
	_ = pool.QueryRow(ctx, `
SELECT COALESCE(SUM(GREATEST(sl.qty_fisik, 0) * COALESCE(p.hpp, 0)), 0)::float8
FROM public.t_stok_lokasi sl
INNER JOIN public.t_produk p ON p.kode_produk = sl.kode_produk
`).Scan(&stockFisik)
	_ = pool.QueryRow(ctx, `
SELECT COALESCE(SUM(l.debit - l.credit), 0)::float8
FROM public.t_acc_journal_line l
INNER JOIN public.t_acc_journal_entry j ON j.journal_id = l.journal_id
INNER JOIN public.t_acc_coa c ON c.account_id = l.account_id
WHERE j.entity_id = $1 AND j.status IN ('POSTED', 'REVERSED') AND c.account_code = '1301.01'
`, entityID).Scan(&glInv)
	diffInv := math.Abs(stockFisik - glInv)
	ar.check("SQL-04", "PSAK 202", "Rekonsiliasi Persediaan Fisik vs GL 1301.01",
		diffInv < 1.0,
		fmt.Sprintf("Stok Fisik=Rp %.2f | Saldo GL 1301.01=Rp %.2f | Selisih=Rp %.2f", stockFisik, glInv, diffInv))

	// SQL-05: Sub-Ledger Open Items vs GL Control Accounts
	rows, qErr := pool.Query(ctx, `
WITH sub AS (
SELECT account_id, COALESCE(SUM(remaining_amount), 0)::float8 AS sub_bal
FROM public.t_acc_open_item
WHERE entity_id = $1 AND status IN ('OPEN', 'PARTIAL')
GROUP BY account_id
),
gl AS (
SELECT l.account_id,
       CASE WHEN c.normal_balance = 'DEBIT'
            THEN COALESCE(SUM(l.debit - l.credit), 0)::float8
            ELSE COALESCE(SUM(l.credit - l.debit), 0)::float8
       END AS gl_bal
FROM public.t_acc_journal_line l
INNER JOIN public.t_acc_journal_entry j ON j.journal_id = l.journal_id
INNER JOIN public.t_acc_coa c ON c.account_id = l.account_id
WHERE j.entity_id = $1 AND j.status IN ('POSTED', 'REVERSED')
  AND c.account_code IN ('2101.01','2101.02','2102.01','2202.01','1202.01')
GROUP BY l.account_id, c.normal_balance
)
SELECT c.account_code, c.account_name, COALESCE(s.sub_bal, 0)::float8, COALESCE(g.gl_bal, 0)::float8
FROM public.t_acc_coa c
LEFT JOIN sub s ON s.account_id = c.account_id
LEFT JOIN gl g ON g.account_id = c.account_id
WHERE c.entity_id = $1 AND c.account_code IN ('2101.01','2101.02','2102.01','2202.01','1202.01')
ORDER BY c.account_code
`, entityID)
	var apDiffCount int
	var hrisWarn string
	var subSummary []string
	if qErr == nil {
		for rows.Next() {
			var code, name string
			var subB, glB float64
			if rows.Scan(&code, &name, &subB, &glB) == nil {
				d := math.Abs(glB - subB)
				subSummary = append(subSummary, fmt.Sprintf("%s(GL=%.0f/Sub=%.0f)", code, glB, subB))
				if code == "1202.01" {
					if d >= 1.0 {
						hrisWarn = fmt.Sprintf("Catatan: 1202.01 Deduksi HRIS (GL=Rp %.0f vs OpenItem=Rp %.0f — historis POS tidak otomatis membuat kartu open_item HRIS)", glB, subB)
					}
				} else if d >= 1.0 {
					apDiffCount++
				}
			}
		}
		rows.Close()
	}
	subDetail := strings.Join(subSummary, ", ")
	if hrisWarn != "" {
		subDetail += " | " + hrisWarn
	}
	if apDiffCount == 0 && hrisWarn != "" {
		ar.record("SQL-05", "PSAK 109", "Rekonsiliasi Sub-Ledger Open Items vs Akun Kontrol GL", "WARN", subDetail)
	} else {
		ar.check("SQL-05", "PSAK 109", "Rekonsiliasi Sub-Ledger Open Items vs Akun Kontrol GL", apDiffCount == 0, subDetail)
	}

	// SQL-06: Cash Flow vs Neraca Cash & Bank + Unposted Cut-Off Cleanliness
	var cfIn, cfOut, cfNet float64
	_ = pool.QueryRow(ctx, `
SELECT
COALESCE(SUM(l.debit), 0)::float8,
COALESCE(SUM(l.credit), 0)::float8,
COALESCE(SUM(l.debit - l.credit), 0)::float8
FROM public.t_acc_journal_line l
INNER JOIN public.t_acc_journal_entry j ON j.journal_id = l.journal_id
INNER JOIN public.t_acc_coa c ON c.account_id = l.account_id
WHERE j.entity_id = $1 AND j.status IN ('POSTED', 'REVERSED') AND c.is_cash_bank = TRUE
`, entityID).Scan(&cfIn, &cfOut, &cfNet)

	bsNow, bsErr := svc.GetBalanceSheet(ctx, admin, entityID, time.Now().Format("2006-01-02"))
	var bsCash float64
	if bsErr == nil && bsNow != nil {
		for _, a := range bsNow.Assets {
			if a.ReportGroup == "CASH_BANK" {
				bsCash += a.Amount
			}
		}
	}
	cut, _ := svc.GetPendingCutOffSummary(ctx, admin, entityID)
	var unpostedTot int64
	if cut != nil {
		unpostedTot = cut.DraftJournalsCount + cut.PendingSalesCount + cut.PendingGoodsIssueCount +
			cut.PendingEODCount + cut.PendingGRNCount + cut.PendingSettlementCount +
			cut.PendingEventDPCount + cut.PendingCommissionCount
	}
	diffCF := math.Abs(cfNet - bsCash)
	ar.check("SQL-06", "PSAK 207", "Rekonsiliasi Arus Kas vs Posisi Kas/Bank Neraca & Antrean Unposted",
		bsErr == nil && diffCF < 0.05 && unpostedTot == 0,
		fmt.Sprintf("Kas Masuk=Rp %.0f | Keluar=Rp %.0f | Net=Rp %.0f | Neraca Kas/Bank=Rp %.0f | Unposted=%d",
			cfIn, cfOut, cfNet, bsCash, unpostedTot))
}

func runPSAKTransactionSuite(ctx context.Context, pool *pgxpool.Pool, svc *service.AccountingService, admin *domain.AuthClaims, entityID int64, ar *auditRunner) {
	fmt.Println("\n=== SUITE B: 8 SKENARIO TRANSAKSI & LAPORAN PSAK (ISOLASI TAHUN 2098) ===")

	cleanup2098(ctx, pool, entityID)
	defer cleanup2098(context.Background(), pool, entityID)

	coa, err := svc.ListCOA(ctx, admin, entityID, "", "", false)
	if err != nil {
		ar.record("SETUP", "PSAK 201", "Muat Master COA Entitas", "FAIL", err.Error())
		return
	}
	byCode := map[string]int64{}
	for _, c := range coa {
		byCode[c.AccountCode] = c.AccountID
	}
	reqCodes := []string{
		"1101.01", "1102.01", "1201.01", "1301.01",
		"2101.02", "2102.01", "2201.01", "2202.01",
		"3201.01", "4101.01", "4102.01", "5101.01",
		"5101.02", "6101.01", "6102.01", "6103.01", "7102.01",
	}
	var missing []string
	for _, code := range reqCodes {
		if byCode[code] == 0 {
			missing = append(missing, code)
		}
	}
	if len(missing) > 0 {
		ar.record("SETUP", "PSAK 201", "Kelengkapan Akun COA Uji PSAK", "FAIL", "Akun hilang: "+strings.Join(missing, ", "))
		return
	}

	periods, err := svc.EnsureYearPeriods(ctx, admin, entityID, 2098)
	var novPeriodID int64
	for _, p := range periods {
		if p.PeriodMonth == 11 {
			novPeriodID = p.PeriodID
		}
	}
	if err != nil || novPeriodID == 0 {
		ar.record("SETUP", "PSAK 201", "Siapkan Periode Fiskal 2098-11", "FAIL", fmt.Sprintf("err=%v, novID=%d", err, novPeriodID))
		return
	}

	// 1. PSAK-115-REV: Penjualan Reguler + Diskon + PPN 11% + Pembulatan + HPP
	// Bruto DPP=1.000.000, Diskon=100.000 (Netto DPP=900.000), PPN 11%=99.000, Total=999.000, Rounding=+1.000 -> Kas=1.000.000
	// HPP=540.000 -> Persediaan berkurang 540.000
	_, err = svc.CreateManualJournal(ctx, admin, domain.AccJournalCreateInput{
		EntityID:      entityID,
		JournalDate:   "2098-11-05",
		JournalType:   "MANUAL",
		SourceDocNo:   "PSAK-POS-001",
		Description:   "Uji PSAK 115/202 Penjualan Reguler + Diskon + PPN + Rounding + HPP",
		PostImmediate: true,
		Lines: []domain.AccJournalLineInput{
			{AccountID: byCode["1101.01"], Debit: 1000000, CashflowCategory: "OPERATING", Memo: "Kas Tunai POS"},
			{AccountID: byCode["4102.01"], Debit: 100000, Memo: "Diskon Penjualan"},
			{AccountID: byCode["4101.01"], Credit: 1000000, Memo: "Penjualan Bruto DPP"},
			{AccountID: byCode["2201.01"], Credit: 99000, Memo: "PPN Keluaran 11%"},
			{AccountID: byCode["7102.01"], Credit: 1000, Memo: "Pembulatan Tunai"},
			{AccountID: byCode["5101.01"], Debit: 540000, Memo: "HPP Reguler"},
			{AccountID: byCode["1301.01"], Credit: 540000, Memo: "Pengurangan Persediaan"},
		},
	})
	pl1, errPL1 := svc.GetProfitLoss(ctx, admin, entityID, "2098-11-01", "2098-11-30", nil, "")
	ok1 := err == nil && errPL1 == nil &&
		approxEq(pl1.TotalRevenue, 900000, 0.01) &&
		approxEq(pl1.TotalCOGS, 540000, 0.01) &&
		approxEq(pl1.GrossProfit, 360000, 0.01) &&
		approxEq(pl1.TotalOtherNet, 1000, 0.01)
	ar.check("PSAK-115-REV", "PSAK 115/202", "Penjualan + Diskon + PPN Kewajiban + Rounding + HPP", ok1,
		fmt.Sprintf("RevNet=%.0f (exp 900000), COGS=%.0f (exp 540000), GP=%.0f (exp 360000), Other=%.0f (exp 1000)",
			pl1.TotalRevenue, pl1.TotalCOGS, pl1.GrossProfit, pl1.TotalOtherNet))

	// 2. PSAK-115-GIFT: Hadiah / Goods Issue INTERNAL (Rp 50.000 HPP) -> tidak ubah Revenue/COGS/GP, masuk Expense
	_, err = svc.CreateManualJournal(ctx, admin, domain.AccJournalCreateInput{
		EntityID:      entityID,
		JournalDate:   "2098-11-08",
		JournalType:   "MANUAL",
		SourceDocNo:   "PSAK-ISS-001",
		Description:   "Uji PSAK 115/201 Hadiah & Goods Issue INTERNAL",
		PostImmediate: true,
		Lines: []domain.AccJournalLineInput{
			{AccountID: byCode["6101.01"], Debit: 50000, Memo: "Beban Promosi Hadiah INTERNAL"},
			{AccountID: byCode["1301.01"], Credit: 50000, Memo: "Stok Keluar Hadiah"},
		},
	})
	pl2, errPL2 := svc.GetProfitLoss(ctx, admin, entityID, "2098-11-01", "2098-11-30", nil, "")
	ok2 := err == nil && errPL2 == nil &&
		approxEq(pl2.TotalRevenue, 900000, 0.01) &&
		approxEq(pl2.GrossProfit, 360000, 0.01) &&
		approxEq(pl2.TotalExpense, 50000, 0.01)
	ar.check("PSAK-115-GIFT", "PSAK 115/201", "Hadiah / Goods Issue INTERNAL terpisah dari Omzet & Gross Profit", ok2,
		fmt.Sprintf("RevNet=%.0f (tetap), GP=%.0f (tetap), Expense=%.0f (exp 50000)", pl2.TotalRevenue, pl2.GrossProfit, pl2.TotalExpense))

	// 3. PSAK-202-CONS: Konsinyasi (Akrual 5101.02 -> 2101.02 lalu Pelunasan 2101.02 -> 1102.01; tidak sentuh 1301.01)
	_, errInvBefore, _ := svc.GetGeneralLedger(ctx, admin, entityID, byCode["1301.01"], "2098-11-01", "2098-11-30")
	invRowsBefore := len(errInvBefore)
	_, errA := svc.CreateManualJournal(ctx, admin, domain.AccJournalCreateInput{
		EntityID: entityID, JournalDate: "2098-11-10", JournalType: "MANUAL", SourceDocNo: "PSAK-STL-ACC",
		Description: "Uji PSAK 202 Akrual Konsinyasi", PostImmediate: true,
		Lines: []domain.AccJournalLineInput{
			{AccountID: byCode["5101.02"], Debit: 80000, PartnerType: "SUPPLIER", PartnerID: "SUP-PSAK", Memo: "Hak Setor Konsinyasi"},
			{AccountID: byCode["2101.02"], Credit: 80000, PartnerType: "SUPPLIER", PartnerID: "SUP-PSAK", Memo: "Utang Konsinyasi"},
		},
	})
	_, errP := svc.CreateManualJournal(ctx, admin, domain.AccJournalCreateInput{
		EntityID: entityID, JournalDate: "2098-11-12", JournalType: "MANUAL", SourceDocNo: "PSAK-STL-PAY",
		Description: "Uji PSAK 202 Pelunasan Konsinyasi", PostImmediate: true,
		Lines: []domain.AccJournalLineInput{
			{AccountID: byCode["2101.02"], Debit: 80000, PartnerType: "SUPPLIER", PartnerID: "SUP-PSAK", CashflowCategory: "OPERATING", Memo: "Pelunasan Konsinyasi"},
			{AccountID: byCode["1102.01"], Credit: 80000, PartnerType: "SUPPLIER", PartnerID: "SUP-PSAK", CashflowCategory: "OPERATING", Memo: "Transfer Bank"},
		},
	})
	_, invRowsAfter, _ := svc.GetGeneralLedger(ctx, admin, entityID, byCode["1301.01"], "2098-11-01", "2098-11-30")
	_, apConsRows, _ := svc.GetGeneralLedger(ctx, admin, entityID, byCode["2101.02"], "2098-11-01", "2098-11-30")
	var netAPCons float64
	for _, r := range apConsRows {
		netAPCons += r.Credit - r.Debit
	}
	ok3 := errA == nil && errP == nil && len(invRowsAfter) == invRowsBefore && approxEq(netAPCons, 0, 0.01)
	ar.check("PSAK-202-CONS", "PSAK 202/115", "Konsinyasi Akrual & Lunas tanpa Sentuh Aset 1301.01", ok3,
		fmt.Sprintf("Mutasi 1301.01 sebelum=%d/sesudah=%d, Sisa Utang 2101.02=%.0f (exp 0)", invRowsBefore, len(invRowsAfter), netAPCons))

	// 4. PSAK-115-DP: DP Event masuk Kewajiban (2202.01), bukan Revenue; baru jadi Revenue saat realisasi
	_, errDP1 := svc.CreateManualJournal(ctx, admin, domain.AccJournalCreateInput{
		EntityID: entityID, JournalDate: "2098-11-14", JournalType: "MANUAL", SourceDocNo: "PSAK-DP-IN",
		Description: "Uji PSAK 115 Terima DP Event (Deferred Revenue)", PostImmediate: true,
		Lines: []domain.AccJournalLineInput{
			{AccountID: byCode["1102.01"], Debit: 500000, EventCode: "PSAK-EVT-98", CashflowCategory: "OPERATING", Memo: "Terima DP Event"},
			{AccountID: byCode["2202.01"], Credit: 500000, EventCode: "PSAK-EVT-98", Memo: "Liabilitas Kontrak DP"},
		},
	})
	plBeforeReal, _ := svc.GetProfitLoss(ctx, admin, entityID, "2098-11-01", "2098-11-30", nil, "")
	_, errDP2 := svc.CreateManualJournal(ctx, admin, domain.AccJournalCreateInput{
		EntityID: entityID, JournalDate: "2098-11-16", JournalType: "MANUAL", SourceDocNo: "PSAK-DP-REAL",
		Description: "Uji PSAK 115 Realisasi DP Event menjadi Pendapatan", PostImmediate: true,
		Lines: []domain.AccJournalLineInput{
			{AccountID: byCode["2202.01"], Debit: 500000, EventCode: "PSAK-EVT-98", Memo: "Realisasi DP Event"},
			{AccountID: byCode["4101.01"], Credit: 500000, EventCode: "PSAK-EVT-98", Memo: "Pendapatan Event Terealisasi"},
		},
	})
	plAfterReal, _ := svc.GetProfitLoss(ctx, admin, entityID, "2098-11-01", "2098-11-30", nil, "")
	_, dpRows, _ := svc.GetGeneralLedger(ctx, admin, entityID, byCode["2202.01"], "2098-11-01", "2098-11-30")
	var netDP float64
	for _, r := range dpRows {
		netDP += r.Credit - r.Debit
	}
	ok4 := errDP1 == nil && errDP2 == nil &&
		approxEq(plBeforeReal.TotalRevenue, 900000, 0.01) &&
		approxEq(plAfterReal.TotalRevenue, 1400000, 0.01) &&
		approxEq(netDP, 0, 0.01)
	ar.check("PSAK-115-DP", "PSAK 115", "DP Event = Liabilitas Kontrak sampai Realisasi Acara", ok4,
		fmt.Sprintf("Rev saat DP=%.0f (exp 900000), Rev pasca-realisasi=%.0f (exp 1400000), Sisa 2202.01=%.0f",
			plBeforeReal.TotalRevenue, plAfterReal.TotalRevenue, netDP))

	// 5. PSAK-109-MDR: Clearing EDC/QRIS -> Settlement Bank + Beban MDR (MDR masuk Expense, bukan potong Revenue)
	_, errM1 := svc.CreateManualJournal(ctx, admin, domain.AccJournalCreateInput{
		EntityID: entityID, JournalDate: "2098-11-18", JournalType: "MANUAL", SourceDocNo: "PSAK-QRIS-01",
		Description: "Uji PSAK 109 Penjualan QRIS Bruto Rp 200.000", PostImmediate: true,
		Lines: []domain.AccJournalLineInput{
			{AccountID: byCode["1201.01"], Debit: 200000, Memo: "Piutang Clearing QRIS"},
			{AccountID: byCode["4101.01"], Credit: 200000, Memo: "Pendapatan QRIS"},
		},
	})
	_, errM2 := svc.CreateManualJournal(ctx, admin, domain.AccJournalCreateInput{
		EntityID: entityID, JournalDate: "2098-11-19", JournalType: "MANUAL", SourceDocNo: "PSAK-MDR-01",
		Description: "Uji PSAK 109 Settlement QRIS (Bank Rp 198.600 + MDR Rp 1.400)", PostImmediate: true,
		Lines: []domain.AccJournalLineInput{
			{AccountID: byCode["1102.01"], Debit: 198600, CashflowCategory: "OPERATING", Memo: "Dana Masuk Bank Bersih"},
			{AccountID: byCode["6103.01"], Debit: 1400, Memo: "Beban MDR 0.7%"},
			{AccountID: byCode["1201.01"], Credit: 200000, Memo: "Pelunasan Clearing QRIS Bruto"},
		},
	})
	_, clrRows, _ := svc.GetGeneralLedger(ctx, admin, entityID, byCode["1201.01"], "2098-11-01", "2098-11-30")
	var netClr float64
	for _, r := range clrRows {
		netClr += r.Debit - r.Credit
	}
	pl5, _ := svc.GetProfitLoss(ctx, admin, entityID, "2098-11-01", "2098-11-30", nil, "")
	ok5 := errM1 == nil && errM2 == nil &&
		approxEq(netClr, 0, 0.01) &&
		approxEq(pl5.TotalRevenue, 1600000, 0.01) &&
		approxEq(pl5.TotalExpense, 51400, 0.01)
	ar.check("PSAK-109-MDR", "PSAK 109", "Settlement QRIS & MDR sebagai Beban (Bukan Pengurang Omzet)", ok5,
		fmt.Sprintf("Sisa Clearing 1201.01=%.0f (exp 0), Rev=%.0f (exp 1600000), Expense=%.0f (exp 51400)",
			netClr, pl5.TotalRevenue, pl5.TotalExpense))

	// 6. PSAK-219-COMM: Akrual Komisi PIC pada Event PSAK-EVT-98 (Rp 25.000) + Uji P&L per Event
	_, errC := svc.CreateManualJournal(ctx, admin, domain.AccJournalCreateInput{
		EntityID: entityID, JournalDate: "2098-11-22", JournalType: "MANUAL", SourceDocNo: "PSAK-KOM-01",
		Description: "Uji PSAK 219 Akrual Komisi PIC Event", PostImmediate: true,
		Lines: []domain.AccJournalLineInput{
			{AccountID: byCode["6102.01"], Debit: 25000, EventCode: "PSAK-EVT-98", PartnerType: "PIC", PartnerID: "PIC-98", Memo: "Beban Komisi PIC 5%"},
			{AccountID: byCode["2102.01"], Credit: 25000, EventCode: "PSAK-EVT-98", PartnerType: "PIC", PartnerID: "PIC-98", Memo: "Utang Komisi PIC"},
		},
	})
	plEvt, errEvt := svc.GetProfitLoss(ctx, admin, entityID, "2098-11-01", "2098-11-30", nil, "PSAK-EVT-98")
	ok6 := errC == nil && errEvt == nil &&
		approxEq(plEvt.TotalRevenue, 500000, 0.01) &&
		approxEq(plEvt.TotalExpense, 25000, 0.01) &&
		approxEq(plEvt.NetProfit, 475000, 0.01)
	ar.check("PSAK-219-COMM", "PSAK 219", "Akrual Komisi PIC & Isolasi Laba Rugi per Event", ok6,
		fmt.Sprintf("P&L Event PSAK-EVT-98: Rev=%.0f (exp 500000), Exp=%.0f (exp 25000), Net=%.0f (exp 475000)",
			plEvt.TotalRevenue, plEvt.TotalExpense, plEvt.NetProfit))

	// 7. PSAK-201-ENDBOOK: Draft Blocking -> Post Draft -> Endbook (CLOSING + Carry-Forward) -> P&L utuh & TB 2098-12 Seimbang
	// Draft biaya operasional tambahan Rp 10.000 agar total NetProfit 2098-11:
	// Rev=1.600.000 - COGS=(540.000+80.000=620.000) -> GP=980.000 - Exp=(50.000+1.400+25.000+10.000=86.400) + Other=1.000 = 894.600
	draftJ, errDr := svc.CreateManualJournal(ctx, admin, domain.AccJournalCreateInput{
		EntityID: entityID, JournalDate: "2098-11-25", JournalType: "ADJUSTMENT", SourceDocNo: "PSAK-ADJ-DRAFT",
		Description: "Uji Guardrail Draft Akrual Beban", PostImmediate: false,
		Lines: []domain.AccJournalLineInput{
			{AccountID: byCode["6101.01"], Debit: 10000, Memo: "Akrual Beban Draft"},
			{AccountID: byCode["1101.01"], Credit: 10000, Memo: "Kas Kecil"},
		},
	})
	_, closeBlocked := svc.ExecutePeriodClose(ctx, admin, novPeriodID, domain.AccPeriodCloseInput{
		GenerateClosingJournal: true, CarryForwardBalances: true,
	})
	_, errPostDr := svc.PostDraftJournal(ctx, admin, draftJ.JournalID)
	closeRes, errClose := svc.ExecutePeriodClose(ctx, admin, novPeriodID, domain.AccPeriodCloseInput{
		GenerateClosingJournal: true, CarryForwardBalances: true,
	})
	plAfterClose, _ := svc.GetProfitLoss(ctx, admin, entityID, "2098-11-01", "2098-11-30", nil, "")
	bsAfterClose, _ := svc.GetBalanceSheet(ctx, admin, entityID, "2098-11-30")
	tbDec, errTB := svc.GetTrialBalance(ctx, admin, entityID, "2098-12-01", "2098-12-31", nil)

	expectedNet := 894600.0
	var tbDr, tbCr, reOpenCredit float64
	nominalLeaked := false
	for _, r := range tbDec {
		tbDr += r.EndingDebit
		tbCr += r.EndingCredit
		if r.AccountCode == "3201.01" {
			reOpenCredit = -r.OpeningBalance
		}
		if r.AccountType == "REVENUE" || r.AccountType == "COGS" || r.AccountType == "EXPENSE" ||
			r.AccountType == "OTHER_INCOME" || r.AccountType == "OTHER_EXPENSE" {
			if math.Abs(r.OpeningBalance) >= 0.01 {
				nominalLeaked = true
			}
		}
	}
	ok7 := errDr == nil && closeBlocked != nil && errPostDr == nil && errClose == nil &&
		closeRes.Period.Status == "CLOSED" && closeRes.ClosingJournalID != nil &&
		approxEq(plAfterClose.NetProfit, expectedNet, 0.05) &&
		bsAfterClose != nil && bsAfterClose.IsBalanced &&
		errTB == nil && approxEq(tbDr, tbCr, 0.05) &&
		approxEq(reOpenCredit, expectedNet, 0.05) && !nominalLeaked
	ar.check("PSAK-201-ENDBOOK", "PSAK 201", "Pre-Close Guardrail, Endbook CLOSING, P&L Utuh & Carry-Forward", ok7,
		fmt.Sprintf("BlockedDraft=%v, P&L Pasca-Close=%.0f (exp %.0f), NeracaBal=%v, TB 2098-12(Dr=%.0f/Cr=%.0f), RE Opening=%.0f, NominalZero=%v",
			closeBlocked != nil, plAfterClose.NetProfit, expectedNet, bsAfterClose.IsBalanced, tbDr, tbCr, reOpenCredit, !nominalLeaked))

	// 8. PSAK-201-REOPEN: Tolak reopen tanpa alasan; reopen valid otomatis membalik CLOSING (REVERSAL)
	_, errEmptyReopen := svc.UpdatePeriodStatus(ctx, admin, novPeriodID, domain.AccPeriodStatusInput{
		Status: "OPEN", Reason: "   ",
	})
	reopened, errReopen := svc.UpdatePeriodStatus(ctx, admin, novPeriodID, domain.AccPeriodStatusInput{
		Status: "OPEN", Reason: "Audit PSAK Reopen 2098-11",
	})
	var origClosingStatus string
	if closeRes != nil && closeRes.ClosingJournalID != nil {
		_ = pool.QueryRow(ctx, `SELECT status FROM public.t_acc_journal_entry WHERE journal_id = $1`, *closeRes.ClosingJournalID).Scan(&origClosingStatus)
	}
	ok8 := errEmptyReopen != nil && errReopen == nil &&
		reopened.Status == "OPEN" && reopened.ClosingJournalID == nil && origClosingStatus == "REVERSED"
	ar.check("PSAK-201-REOPEN", "PSAK 201", "Reopen Wajib Alasan Audit & Otomatis Reversal Jurnal Penutup", ok8,
		fmt.Sprintf("TolakTanpaAlasan=%v, StatusBaru=%s, StatusJurnalPenutupLama=%s",
			errEmptyReopen != nil, reopened.Status, origClosingStatus))
}

func main() {
	entityID := flag.Int64("entity", 1, "entity_id target audit PSAK")
	readOnly := flag.Bool("readonly", false, "Hanya jalankan Suite A (6 invarian SQL read-only tanpa simulasi 2098)")
	flag.Parse()

	m := loadDotEnv(".env")
	appEnv := envOr(m, "APP_ENV", "development")
	dbName := envOr(m, "DB_NAME", "db_syaamil_store_20240307_dev")
	isProd := strings.EqualFold(appEnv, "production") || strings.EqualFold(appEnv, "prod") || strings.EqualFold(dbName, "db_syaamil_store_20240307_comp")
	if isProd && !*readOnly {
		fmt.Fprintf(os.Stderr, "[BLOCKED] Database produksi (%s/%s) hanya diizinkan memakai mode -readonly.\n", appEnv, dbName)
		os.Exit(1)
	}

	dsn := envOr(m, "DB_URL", envOr(m, "DATABASE_URL", ""))
	if dsn == "" {
		u := &url.URL{
			Scheme: "postgres",
			User:   url.UserPassword(envOr(m, "DB_USER", "postgres"), envOr(m, "DB_PASSWORD", "")),
			Host:   fmt.Sprintf("%s:%s", envOr(m, "DB_HOST", "localhost"), envOr(m, "DB_PORT", "5432")),
			Path:   "/" + dbName,
		}
		q := u.Query()
		q.Set("sslmode", envOr(m, "DB_SSLMODE", "disable"))
		u.RawQuery = q.Encode()
		dsn = u.String()
	}

	ctx, cancel := context.WithTimeout(context.Background(), 45*time.Second)
	defer cancel()

	pool, err := pgxpool.New(ctx, dsn)
	if err != nil {
		fmt.Fprintf(os.Stderr, "[FATAL] Koneksi DB gagal: %v\n", err)
		os.Exit(1)
	}
	defer pool.Close()

	repo := postgres.NewAccountingRepository(pool)
	svc := service.NewAccountingService(repo)
	roleAdmin := int64(1)
	tenantOne := int64(1)
	admin := &domain.AuthClaims{UserID: 1, UserName: "psak-auditor", RoleID: &roleAdmin, TenantID: &tenantOne}

	mode := "FULL AUDIT (Suite A SQL + Suite B Simulasi PSAK 2098 Auto-Cleanup)"
	if *readOnly {
		mode = "READ-ONLY (Suite A: 6 Invarian SQL saja)"
	}

	fmt.Println("========================================================================")
	fmt.Println("SYSPro POS — PSAK Accounting & Financial Statement Audit Test Suite")
	fmt.Printf("DB     : %s:%d/%s | Entity: #%d\n", pool.Config().ConnConfig.Host, pool.Config().ConnConfig.Port, pool.Config().ConnConfig.Database, *entityID)
	fmt.Printf("Mode   : %s\n", mode)
	fmt.Printf("Waktu  : %s\n", time.Now().Format("2006-01-02 15:04:05"))
	fmt.Println("========================================================================")

	ar := &auditRunner{}
	runSQLInvariants(ctx, pool, svc, admin, *entityID, ar)
	if !*readOnly {
		runPSAKTransactionSuite(ctx, pool, svc, admin, *entityID, ar)
	}

	var passCnt, warnCnt, failCnt int
	for _, r := range ar.results {
		switch r.Status {
		case "PASS":
			passCnt++
		case "WARN":
			warnCnt++
		default:
			failCnt++
		}
	}

	fmt.Println("\n========================================================================")
	fmt.Printf("RINGKASAN AUDIT PSAK: TOTAL=%d | PASS=%d | WARN=%d | FAIL=%d\n",
		len(ar.results), passCnt, warnCnt, failCnt)
	fmt.Println("========================================================================")

	if failCnt > 0 {
		os.Exit(1)
	}
}
