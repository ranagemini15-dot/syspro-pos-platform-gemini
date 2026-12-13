package postgres

import (
	"context"
	"fmt"

	"github.com/jackc/pgx/v5"

	"syspro-pos/backend/internal/domain"
)

func resolvePLRuleForEntityTx(ctx context.Context, tx pgx.Tx, tenantID, entID int64, plCode string) (*AccProductLineRuleTx, error) {
	tID := tenantID
	if tID <= 0 {
		_ = tx.QueryRow(ctx, `SELECT tenant_id FROM public.t_acc_coa WHERE entity_id = $1 LIMIT 1`, entID).Scan(&tID)
		if tID <= 0 {
			tID = 1
		}
	}
	return ResolveProductLineRuleTx(ctx, tx, tID, entID, plCode)
}

func (r *AccountingRepository) isConsignmentAccruedOnSale(ctx context.Context, tID, entID int64) bool {
	var cogsRec string
	err := r.pool.QueryRow(ctx, `
SELECT UPPER(COALESCE(cogs_recognition, 'ON_SALE'))
FROM public.t_acc_product_line
WHERE tenant_id = $1
  AND (UPPER(product_line_code) = 'PL_CONSIGNMENT' OR inventory_ownership = 'CONSIGNMENT')
  AND is_active = TRUE
ORDER BY CASE WHEN UPPER(product_line_code) = 'PL_CONSIGNMENT' THEN 0 ELSE 1 END, is_default DESC
LIMIT 1
`, tID).Scan(&cogsRec)
	if err != nil {
		return false
	}
	return cogsRec == "ON_SALE"
}

func accAppendSaleCOGSByProductLineTx(
	ctx context.Context,
	tx pgx.Tx,
	tenantID, entID int64,
	kodePenjualan, eventCode string,
	fallbackHPP float64,
	lines []domain.AccJournalLineInput,
) ([]domain.AccJournalLineInput, error) {
	type plBucket struct {
		code string
		hpp  float64
	}
	buckets := make([]plBucket, 0, 4)
	rows, err := tx.Query(ctx, `
SELECT
UPPER(COALESCE(NULLIF(BTRIM(d.product_line_code), ''), NULLIF(BTRIM(p.product_line_code), ''), 'PL_CONSIGNMENT')) AS pl_code,
COALESCE(SUM(COALESCE(d.jumlah, 0) * COALESCE(d.hpp_snapshot, 0)), 0)::float8 AS hpp_sum
FROM public.t_penjualan_detail d
LEFT JOIN public.t_produk p ON p.kode_produk = d.kode_produk
WHERE d.kode_penjualan = $1
  AND COALESCE(d.is_complimentary, false) = false
GROUP BY 1
HAVING COALESCE(SUM(COALESCE(d.jumlah, 0) * COALESCE(d.hpp_snapshot, 0)), 0) > 0.005
ORDER BY 1 ASC
`, kodePenjualan)
	if err == nil {
		for rows.Next() {
			var b plBucket
			if rows.Scan(&b.code, &b.hpp) == nil {
				b.hpp = accRound2(b.hpp)
				if b.hpp > 0.005 {
					buckets = append(buckets, b)
				}
			}
		}
		rows.Close()
	}
	if len(buckets) == 0 && fallbackHPP > 0.005 {
		buckets = append(buckets, plBucket{code: "PL_CONSIGNMENT", hpp: accRound2(fallbackHPP)})
	}

	for _, b := range buckets {
		rule, rErr := resolvePLRuleForEntityTx(ctx, tx, tenantID, entID, b.code)
		if rErr != nil {
			return nil, rErr
		}
		if rule.COGSRecognition != "ON_SALE" || rule.InventoryOwnership == "NON_INVENTORY" {
			continue
		}
		if rule.InventoryOwnership == "OWNED" {
			if rule.COGSAccID <= 0 || rule.InventoryAccID <= 0 {
				return nil, fmt.Errorf("akun COGS/Persediaan untuk Product Line %s belum dikonfigurasi", rule.Code)
			}
			lines = append(lines,
				domain.AccJournalLineInput{
					AccountID: rule.COGSAccID, Debit: b.hpp, EventCode: eventCode,
					Memo: fmt.Sprintf("HPP Penjualan [%s] %s", rule.Code, kodePenjualan),
				},
				domain.AccJournalLineInput{
					AccountID: rule.InventoryAccID, Credit: b.hpp, EventCode: eventCode,
					Memo: fmt.Sprintf("Pengurangan Persediaan [%s] %s", rule.Code, kodePenjualan),
				},
			)
		} else if rule.InventoryOwnership == "CONSIGNMENT" {
			if rule.COGSAccID <= 0 || rule.APAccID <= 0 {
				return nil, fmt.Errorf("akun HPP/Utang Konsinyasi untuk Product Line %s belum dikonfigurasi", rule.Code)
			}
			lines = append(lines,
				domain.AccJournalLineInput{
					AccountID: rule.COGSAccID, Debit: b.hpp, EventCode: eventCode,
					Memo: fmt.Sprintf("HPP Konsinyasi [%s] %s", rule.Code, kodePenjualan),
				},
				domain.AccJournalLineInput{
					AccountID: rule.APAccID, Credit: b.hpp, EventCode: eventCode,
					Memo: fmt.Sprintf("Hak Setor Konsinyasi [%s] %s", rule.Code, kodePenjualan),
				},
			)
		}
	}
	return lines, nil
}

func accAppendSaleCompByProductLineTx(
	ctx context.Context,
	tx pgx.Tx,
	tenantID, entID int64,
	kodePenjualan, eventCode string,
	lines []domain.AccJournalLineInput,
) ([]domain.AccJournalLineInput, error) {
	type compBucket struct {
		reason string
		plCode string
		hpp    float64
	}
	list := make([]compBucket, 0, 4)
	rows, err := tx.Query(ctx, `
SELECT
UPPER(COALESCE(d.complimentary_reason, '')) AS reason_code,
UPPER(COALESCE(NULLIF(BTRIM(d.product_line_code), ''), NULLIF(BTRIM(p.product_line_code), ''), 'PL_CONSIGNMENT')) AS pl_code,
COALESCE(SUM(COALESCE(d.jumlah, 0) * COALESCE(d.hpp_snapshot, 0)), 0)::float8 AS hpp_sum
FROM public.t_penjualan_detail d
LEFT JOIN public.t_produk p ON p.kode_produk = d.kode_produk
WHERE d.kode_penjualan = $1
  AND COALESCE(d.is_complimentary, false) = true
  AND UPPER(COALESCE(d.cost_bearer, 'INTERNAL')) = 'INTERNAL'
GROUP BY 1, 2
HAVING COALESCE(SUM(COALESCE(d.jumlah, 0) * COALESCE(d.hpp_snapshot, 0)), 0) > 0.005
ORDER BY 1 ASC, 2 ASC
`, kodePenjualan)
	if err != nil {
		return lines, err
	}
	for rows.Next() {
		var cb compBucket
		if rows.Scan(&cb.reason, &cb.plCode, &cb.hpp) == nil {
			cb.hpp = accRound2(cb.hpp)
			if cb.hpp > 0.005 {
				list = append(list, cb)
			}
		}
	}
	rows.Close()

	for _, cb := range list {
		rule, rErr := resolvePLRuleForEntityTx(ctx, tx, tenantID, entID, cb.plCode)
		if rErr != nil {
			return nil, rErr
		}
		if rule.InventoryOwnership == "NON_INVENTORY" {
			continue
		}
		mappingKey := accResolveLookupMappingKeyTx(ctx, tx, "COMP_REASON", cb.reason, "PROMO_GIFT_EXPENSE")
		promoAcc, pErr := accResolveAccountWithFallbackTx(ctx, tx, entID, nil, mappingKey, "PROMO_GIFT_EXPENSE", cb.reason)
		if pErr != nil {
			promoAcc = rule.PromoExpAccID
		}
		var creditAcc int64
		var creditLabel string
		if rule.InventoryOwnership == "OWNED" {
			creditAcc = rule.InventoryAccID
			creditLabel = "Persediaan Hadiah"
		} else {
			creditAcc = rule.APAccID
			creditLabel = "Utang Konsinyasi Hadiah"
		}
		if promoAcc <= 0 || creditAcc <= 0 {
			continue
		}
		rLabel := cb.reason
		if rLabel == "" {
			rLabel = "COMPLIMENTARY"
		}
		lines = append(lines,
			domain.AccJournalLineInput{
				AccountID: promoAcc, Debit: cb.hpp, EventCode: eventCode,
				Memo: fmt.Sprintf("Beban Hadiah %s [%s] %s", rLabel, rule.Code, kodePenjualan),
			},
			domain.AccJournalLineInput{
				AccountID: creditAcc, Credit: cb.hpp, EventCode: eventCode,
				Memo: fmt.Sprintf("%s %s [%s] %s", creditLabel, rLabel, rule.Code, kodePenjualan),
			},
		)
	}
	return lines, nil
}

func accBuildGoodsIssueLinesByProductLineTx(
	ctx context.Context,
	tx pgx.Tx,
	tenantID, entID, issueID int64,
	noIssue, issueType, mappingKey string,
	promoAcc int64,
	eventCode, costCenter string,
	fallbackHPP float64,
) ([]domain.AccJournalLineInput, error) {
	type giBucket struct {
		plCode string
		hpp    float64
	}
	buckets := make([]giBucket, 0, 4)
	rows, err := tx.Query(ctx, `
SELECT
UPPER(COALESCE(NULLIF(BTRIM(d.product_line_code), ''), NULLIF(BTRIM(p.product_line_code), ''), 'PL_CONSIGNMENT')) AS pl_code,
COALESCE(SUM(COALESCE(d.total_hpp, COALESCE(d.qty, 0) * COALESCE(d.hpp_unit, 0))), 0)::float8 AS hpp_sum
FROM public.t_goods_issue_detail d
LEFT JOIN public.t_produk p ON p.kode_produk = d.kode_produk
WHERE d.issue_id = $1
GROUP BY 1
HAVING COALESCE(SUM(COALESCE(d.total_hpp, COALESCE(d.qty, 0) * COALESCE(d.hpp_unit, 0))), 0) > 0.005
ORDER BY 1 ASC
`, issueID)
	if err == nil {
		for rows.Next() {
			var b giBucket
			if rows.Scan(&b.plCode, &b.hpp) == nil {
				b.hpp = accRound2(b.hpp)
				if b.hpp > 0.005 {
					buckets = append(buckets, b)
				}
			}
		}
		rows.Close()
	}
	if len(buckets) == 0 && fallbackHPP > 0.005 {
		buckets = append(buckets, giBucket{plCode: "PL_CONSIGNMENT", hpp: accRound2(fallbackHPP)})
	}

	out := make([]domain.AccJournalLineInput, 0, len(buckets)*2)
	for _, b := range buckets {
		rule, rErr := resolvePLRuleForEntityTx(ctx, tx, tenantID, entID, b.plCode)
		if rErr != nil {
			return nil, rErr
		}
		if rule.InventoryOwnership == "NON_INVENTORY" {
			continue
		}
		drAcc := promoAcc
		if drAcc <= 0 {
			drAcc = rule.PromoExpAccID
		}
		var crAcc int64
		var crMemo string
		if rule.InventoryOwnership == "OWNED" {
			crAcc = rule.InventoryAccID
			crMemo = fmt.Sprintf("Pengeluaran Persediaan [%s] %s", rule.Code, noIssue)
		} else {
			crAcc = rule.APAccID
			crMemo = fmt.Sprintf("Utang Konsinyasi Goods Issue [%s] %s", rule.Code, noIssue)
		}
		if drAcc <= 0 || crAcc <= 0 {
			continue
		}
		out = append(out,
			domain.AccJournalLineInput{
				AccountID: drAcc, Debit: b.hpp, EventCode: eventCode, CostCenter: costCenter,
				Memo: fmt.Sprintf("Beban %s (%s) [%s] %s", issueType, mappingKey, rule.Code, noIssue),
			},
			domain.AccJournalLineInput{
				AccountID: crAcc, Credit: b.hpp, EventCode: eventCode, CostCenter: costCenter,
				Memo: crMemo,
			},
		)
	}
	return out, nil
}

func accBuildGRNLinesByProductLineTx(
	ctx context.Context,
	tx pgx.Tx,
	tenantID, entID, grnID int64,
	grnNo, kodeSuplier string,
	landedAdd, fallbackTotal float64,
) (lines []domain.AccJournalLineInput, recognizedTotal float64, primaryAPAcc int64, isConsignmentOnly bool, err error) {
	type grnBucket struct {
		plCode string
		val    float64
	}
	buckets := make([]grnBucket, 0, 4)
	rows, qErr := tx.Query(ctx, `
SELECT
UPPER(COALESCE(NULLIF(BTRIM(gi.product_line_code), ''), NULLIF(BTRIM(p.product_line_code), ''), 'PL_CONSIGNMENT')) AS pl_code,
COALESCE(SUM(COALESCE(gi.qty_received, 0) * COALESCE(NULLIF(gi.landed_unit_cost, 0), gi.unit_cost, 0)), 0)::float8 AS val_sum
FROM public.t_scm_goods_receipt_item gi
LEFT JOIN public.t_produk p ON p.kode_produk = gi.kode_produk
WHERE gi.grn_id = $1
GROUP BY 1
HAVING COALESCE(SUM(COALESCE(gi.qty_received, 0) * COALESCE(NULLIF(gi.landed_unit_cost, 0), gi.unit_cost, 0)), 0) > 0.005
ORDER BY 1 ASC
`, grnID)
	if qErr == nil {
		for rows.Next() {
			var b grnBucket
			if rows.Scan(&b.plCode, &b.val) == nil {
				b.val = accRound2(b.val)
				if b.val > 0.005 {
					buckets = append(buckets, b)
				}
			}
		}
		rows.Close()
	}

	if len(buckets) == 0 && fallbackTotal > 0.005 {
		defRule, _ := resolvePLRuleForEntityTx(ctx, tx, tenantID, entID, "")
		if defRule != nil {
			buckets = append(buckets, grnBucket{plCode: defRule.Code, val: accRound2(fallbackTotal)})
		}
	}

	ownedIdx := make([]int, 0, len(buckets))
	ownedSum := 0.0
	rules := make([]*AccProductLineRuleTx, len(buckets))
	for i, b := range buckets {
		rule, rErr := resolvePLRuleForEntityTx(ctx, tx, tenantID, entID, b.plCode)
		if rErr != nil {
			return nil, 0, 0, false, rErr
		}
		rules[i] = rule
		if rule.InventoryOwnership == "OWNED" && rule.RecognizeAPOnGRN {
			ownedIdx = append(ownedIdx, i)
			ownedSum = accRound2(ownedSum + b.val)
		}
	}

	if len(ownedIdx) == 0 || ownedSum <= 0.005 {
		return nil, 0, 0, true, nil
	}

	extraLanded := 0.0
	if landedAdd > 0.005 && fallbackTotal > ownedSum+0.01 && len(ownedIdx) == len(buckets) {
		extraLanded = accRound2(fallbackTotal - ownedSum)
	}

	lines = make([]domain.AccJournalLineInput, 0, len(ownedIdx)*2)
	for pos, idx := range ownedIdx {
		rule := rules[idx]
		amt := buckets[idx].val
		if pos == 0 && extraLanded > 0.005 {
			amt = accRound2(amt + extraLanded)
		}
		if rule.InventoryAccID <= 0 || rule.APAccID <= 0 {
			return nil, 0, 0, false, fmt.Errorf("akun Persediaan/AP untuk Product Line %s belum dikonfigurasi", rule.Code)
		}
		if primaryAPAcc <= 0 {
			primaryAPAcc = rule.APAccID
		}
		recognizedTotal = accRound2(recognizedTotal + amt)
		lines = append(lines,
			domain.AccJournalLineInput{
				AccountID: rule.InventoryAccID, Debit: amt, PartnerType: "SUPPLIER", PartnerID: kodeSuplier,
				Memo: fmt.Sprintf("Persediaan Masuk [%s] GRN %s", rule.Code, grnNo),
			},
			domain.AccJournalLineInput{
				AccountID: rule.APAccID, Credit: amt, PartnerType: "SUPPLIER", PartnerID: kodeSuplier,
				Memo: fmt.Sprintf("Utang Supplier [%s] GRN %s", rule.Code, grnNo),
			},
		)
	}
	return lines, recognizedTotal, primaryAPAcc, false, nil
}
