package service

import (
	"context"
	"math"
	"strings"

	"syspro-pos/backend/internal/domain"
)

type BundleBOMProvider interface {
	ListPaketBundling(ctx context.Context) ([]domain.PaketBundlingRow, error)
}

func (e *RepricingEngine) SetBundleProvider(provider BundleBOMProvider) {
	e.bundleRepo = provider
}

func (e *RepricingEngine) Reprice(ctx context.Context, input domain.RepriceCartInput) (*domain.RepriceCartResult, error) {
	if len(input.Items) > 0 {
		clean := make([]domain.CartItemInput, 0, len(input.Items))
		for _, it := range input.Items {
			if !it.IsBundleChild {
				clean = append(clean, it)
			}
		}
		input.Items = clean
	}

	res, err := e.repriceCore(ctx, input)
	if err != nil || res == nil {
		return res, err
	}

	if expanded := e.expandBundleResult(ctx, res); expanded {
		e.broadcastCart(input.TerminalID, res)
	}
	return res, nil
}

func normalizeServiceBundleMode(raw string) string {
	switch strings.ToUpper(strings.TrimSpace(raw)) {
	case "VIRTUAL", "PHANTOM":
		return "VIRTUAL"
	default:
		return "PRE_ASSEMBLED"
	}
}

func (e *RepricingEngine) expandBundleResult(ctx context.Context, res *domain.RepriceCartResult) bool {
	if e.bundleRepo == nil || res == nil || len(res.Items) == 0 {
		return false
	}

	pakets, err := e.bundleRepo.ListPaketBundling(ctx)
	if err != nil || len(pakets) == 0 {
		return false
	}

	bySKU := make(map[string]domain.PaketBundlingRow, len(pakets)*2)
	for _, pk := range pakets {
		if !pk.IsActive || len(pk.Items) == 0 {
			continue
		}
		if k := strings.ToUpper(strings.TrimSpace(pk.KodePaket)); k != "" {
			bySKU[k] = pk
		}
		if s := strings.ToUpper(strings.TrimSpace(pk.SkuProduk)); s != "" {
			bySKU[s] = pk
		}
	}
	if len(bySKU) == 0 {
		return false
	}

	hasBundle := false
	for _, it := range res.Items {
		if it.IsPromoBonus || it.IsBundleChild {
			continue
		}
		if _, ok := bySKU[strings.ToUpper(strings.TrimSpace(it.KodeProduk))]; ok {
			hasBundle = true
			break
		}
	}
	if !hasBundle {
		return false
	}

	// Gabungkan kembali baris auto-split karyawan untuk SKU paket yang melarang diskon tambahan
	// (mis. 2 pcs @ 40% + 8 pcs @ 30% -> 1 baris Parent 10 pcs).
	mergedInput := make([]domain.PricedCartItem, 0, len(res.Items))
	bundleIdxBySKU := make(map[string]int)
	for _, it := range res.Items {
		skuKey := strings.ToUpper(strings.TrimSpace(it.KodeProduk))
		pk, isBundle := bySKU[skuKey]
		if isBundle && !pk.AllowAdditionalDiscount && !it.IsPromoBonus && !it.IsComplimentary && !it.IsBundleChild &&
			!strings.EqualFold(strings.TrimSpace(it.DiscountSource), "MANUAL_DISCOUNT") {
			if existingIdx, ok := bundleIdxBySKU[skuKey]; ok {
				prev := mergedInput[existingIdx]
				prev.Qty = roundMoney(prev.Qty + it.Qty)
				prev.DiskonAngka = roundMoney(prev.DiskonAngka + it.DiskonAngka)
				prev.Total = roundMoney(prev.Total + it.Total)
				prev.TaxAmount = roundMoney(prev.TaxAmount + it.TaxAmount)
				prev.ServiceCharge = roundMoney(prev.ServiceCharge + it.ServiceCharge)
				prev.IsSplitLine = false
				mergedInput[existingIdx] = prev
				continue
			}
			it.IsSplitLine = false
			bundleIdxBySKU[skuKey] = len(mergedInput)
		}
		mergedInput = append(mergedInput, it)
	}

	expanded := make([]domain.PricedCartItem, 0, len(mergedInput)*2)
	discDelta := 0.0
	totalDelta := 0.0
	strippedBundleSKUs := make(map[string]bool)

	for _, it := range mergedInput {
		if it.IsPromoBonus || it.IsBundleChild {
			it.Seq = len(expanded) + 1
			expanded = append(expanded, it)
			continue
		}

		skuKey := strings.ToUpper(strings.TrimSpace(it.KodeProduk))
		pk, isBundle := bySKU[skuKey]
		if !isBundle {
			it.Seq = len(expanded) + 1
			expanded = append(expanded, it)
			continue
		}

		mode := normalizeServiceBundleMode(pk.BundleMode)
		it.IsBundleParent = true
		it.BundleCode = pk.KodePaket
		it.BundleMode = mode
		if pk.HPPPaket > 0 && it.HPPSnapshot <= 0 {
			it.HPPSnapshot = pk.HPPPaket
		}

		// Proteksi Anti Double-Discount pada Paket Bundling (kecuali diizinkan eksplisit, hadiah, atau manual discount SPV)
		if !pk.AllowAdditionalDiscount && !it.IsComplimentary && !strings.EqualFold(strings.TrimSpace(it.DiscountSource), "MANUAL_DISCOUNT") {
			oldDisc := it.DiskonAngka
			oldTotal := it.Total

			allowedPct := clampPct(pk.DiskonPaket)
			gross := roundMoney(it.Harga * it.Qty)
			newDisc := roundMoney(gross * (allowedPct / 100.0))
			newTotal := roundMoney(gross - newDisc)
			newNet := it.Harga
			if it.Qty > 0 {
				newNet = roundMoney(newTotal / it.Qty)
			}

			if math.Abs(newDisc-oldDisc) > 0.01 || math.Abs(newTotal-oldTotal) > 0.01 {
				it.DiskonPersen = allowedPct
				it.DiskonAngka = newDisc
				it.HargaNet = newNet
				it.Total = newTotal
				if allowedPct > 0 {
					it.DiscountSource = "PAKET_BUNDLING"
				} else {
					it.DiscountSource = ""
				}
				it.PromoLabel = ""
				it.PromotionID = nil
				it.DiscountRuleID = nil
				it.EventID = nil

				discDelta += (newDisc - oldDisc)
				totalDelta += (newTotal - oldTotal)
				strippedBundleSKUs[skuKey] = true
			}
		}

		parentSeq := len(expanded) + 1
		it.Seq = parentSeq
		expanded = append(expanded, it)

		sumAllocPct := 0.0
		sumRetail := 0.0
		for _, comp := range pk.Items {
			if comp.AllocatedPct > 0 {
				sumAllocPct += comp.AllocatedPct
			}
			sumRetail += comp.Jumlah * comp.Harga
		}

		allocatedSoFar := 0.0
		for cIdx, comp := range pk.Items {
			childQty := roundMoney(it.Qty * comp.Jumlah)
			if childQty <= 0 {
				continue
			}

			var share float64
			if sumAllocPct > 0 && comp.AllocatedPct > 0 {
				share = comp.AllocatedPct / sumAllocPct
			} else if sumRetail > 0 {
				share = (comp.Jumlah * comp.Harga) / sumRetail
			} else {
				share = 1.0 / float64(len(pk.Items))
			}

			allocRev := roundMoney(it.Total * share)
			if cIdx == len(pk.Items)-1 {
				allocRev = roundMoney(math.Max(0, it.Total-allocatedSoFar))
			} else {
				allocatedSoFar += allocRev
			}

			compName := strings.TrimSpace(comp.NamaProduk)
			if compName == "" {
				compName = comp.KodeProduk
			}
			pSeqCopy := parentSeq
			expanded = append(expanded, domain.PricedCartItem{
				Seq:              len(expanded) + 1,
				KodeProduk:       comp.KodeProduk,
				NamaProduk:       compName,
				Qty:              childQty,
				Harga:            0,
				DiskonPersen:     0,
				DiskonAngka:      0,
				HargaNet:         0,
				Total:            0,
				TaxAmount:        0,
				ServiceCharge:    0,
				IsPromoBonus:     false,
				IsBundleParent:   false,
				IsBundleChild:    true,
				BundleCode:       pk.KodePaket,
				BundleParentSeq:  &pSeqCopy,
				BundleMode:       mode,
				AllocatedRevenue: allocRev,
				HPPSnapshot:      comp.HPPUnit,
				PromoLabel:       "ISI PAKET",
				DiscountSource:   "BUNDLE_CHILD",
			})
		}
	}

	res.Items = expanded

	if math.Abs(discDelta) > 0.01 || math.Abs(totalDelta) > 0.01 {
		res.ItemDiscountTotal = roundMoney(math.Max(0, res.ItemDiscountTotal+discDelta))
		res.TotalDiscount = roundMoney(math.Max(0, res.TotalDiscount+discDelta))
		res.GrandTotal = roundMoney(math.Max(0, res.GrandTotal+totalDelta))
		res.TotalSaved = roundMoney(math.Max(0, res.TotalSaved+discDelta))
	}

	if len(strippedBundleSKUs) > 0 {
		if len(res.AppliedDiscounts) > 0 {
			keptLogs := make([]domain.AppliedDiscountLog, 0, len(res.AppliedDiscounts))
			for _, dl := range res.AppliedDiscounts {
				if strings.EqualFold(dl.ApplyStage, "ITEM") && dl.KodeProduk != nil &&
					strippedBundleSKUs[strings.ToUpper(strings.TrimSpace(*dl.KodeProduk))] {
					continue
				}
				keptLogs = append(keptLogs, dl)
			}
			res.AppliedDiscounts = keptLogs
		}
		if len(res.Alerts) > 0 {
			keptAlerts := make([]domain.CartAlert, 0, len(res.Alerts))
			for _, al := range res.Alerts {
				if strippedBundleSKUs[strings.ToUpper(strings.TrimSpace(al.KodeProduk))] &&
					(strings.EqualFold(al.Type, "EMPLOYEE_QUOTA") || strings.EqualFold(al.Type, "APPLIED")) {
					continue
				}
				keptAlerts = append(keptAlerts, al)
			}
			res.Alerts = keptAlerts
		}
	}

	return true
}
