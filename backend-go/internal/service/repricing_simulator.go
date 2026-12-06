package service

import (
	"context"
	"math"
	"strings"

	"syspro-pos/backend/internal/domain"
)

// SimulateWithMarginAudit runs the real RepricingEngine without broadcasting to any live Customer Display
// (TerminalID forced empty) and enriches each line with HPP, net margin Rp, margin %, and Below-HPP warning.
func (e *RepricingEngine) SimulateWithMarginAudit(
	ctx context.Context,
	input domain.RepriceCartInput,
) (*domain.PromoSimulateResult, error) {
	simInput := input
	simInput.TerminalID = "" // never push simulation traffic to live CFD signage

	repriceRes, err := e.Reprice(ctx, simInput)
	if err != nil {
		return nil, err
	}

	codeSet := make(map[string]struct{}, len(repriceRes.Items))
	codes := make([]string, 0, len(repriceRes.Items))
	for _, it := range repriceRes.Items {
		c := strings.TrimSpace(it.KodeProduk)
		if c != "" {
			if _, ok := codeSet[c]; !ok {
				codeSet[c] = struct{}{}
				codes = append(codes, c)
			}
		}
	}

	branchCode := strings.TrimSpace(input.KodeCabang)
	if branchCode == "" {
		branchCode = strings.TrimSpace(input.KodePameran)
	}
	prodMap := map[string]domain.Product{}
	if len(codes) > 0 {
		if m, mErr := e.productRepo.FindByKodeProdukBatch(ctx, codes, branchCode); mErr == nil {
			prodMap = m
		}
	}

	// Proportionally allocate cart-level discount across paid items for accurate effective margin check
	paidTotal := 0.0
	for _, it := range repriceRes.Items {
		if !it.IsPromoBonus {
			paidTotal += it.Total
		}
	}

	marginLines := make([]domain.PromoSimulateMarginLine, 0, len(repriceRes.Items))
	var totalHPP, totalNetRev float64
	hasBelowHPP := false

	for _, it := range repriceRes.Items {
		p := prodMap[it.KodeProduk]
		unitHPP := p.HPP
		lineHPP := roundMoney(unitHPP * it.Qty)

		effectiveLineNet := it.Total
		if !it.IsPromoBonus && paidTotal > 0 && repriceRes.CartDiscountTotal > 0 {
			share := (it.Total / paidTotal) * repriceRes.CartDiscountTotal
			effectiveLineNet = math.Max(0, roundMoney(it.Total-share))
		}
		effectiveUnitNet := 0.0
		if it.Qty > 0 {
			effectiveUnitNet = roundMoney(effectiveLineNet / it.Qty)
		}

		marginAmt := roundMoney(effectiveLineNet - lineHPP)
		marginPct := 0.0
		if effectiveLineNet > 0 && unitHPP > 0 {
			marginPct = math.Round((marginAmt/effectiveLineNet)*1000) / 10
		} else if unitHPP > 0 && effectiveLineNet == 0 {
			marginPct = -100
		}

		belowHPP := unitHPP > 0 && effectiveLineNet < lineHPP
		if belowHPP {
			hasBelowHPP = true
		}

		totalHPP += lineHPP
		totalNetRev += effectiveLineNet

		marginLines = append(marginLines, domain.PromoSimulateMarginLine{
			KodeProduk:     it.KodeProduk,
			NamaProduk:     it.NamaProduk,
			Qty:            it.Qty,
			GrossUnitPrice: it.Harga,
			NetUnitPrice:   effectiveUnitNet,
			UnitHPP:        unitHPP,
			LineNetTotal:   effectiveLineNet,
			LineHPPTotal:   lineHPP,
			MarginAmount:   marginAmt,
			MarginPct:      marginPct,
			BelowHPP:       belowHPP,
		})
	}

	totalMargin := roundMoney(totalNetRev - totalHPP)
	overallPct := 0.0
	if totalNetRev > 0 && totalHPP > 0 {
		overallPct = math.Round((totalMargin/totalNetRev)*1000) / 10
	}

	return &domain.PromoSimulateResult{
		Reprice:          repriceRes,
		MarginLines:      marginLines,
		TotalHPP:         roundMoney(totalHPP),
		TotalNetRevenue:  roundMoney(totalNetRev),
		TotalMargin:      totalMargin,
		OverallMarginPct: overallPct,
		HasBelowHPPLine:  hasBelowHPP,
	}, nil
}
