package service

import (
	"math"
	"testing"

	"syspro-pos/backend/internal/domain"
)

func TestEvaluatePricelistCandidates(t *testing.T) {
	cands := []domain.PricelistEvalCandidate{
		{
			PriceListID: 1, PriceListCode: "PL_EXPIRED", PriceListName: "Expired 2010",
			CurrencyCode: "IDR", Priority: 99, HeaderActive: true, ItemActive: true,
			ValidFrom: "2010-01-01", ValidTo: "2010-12-31",
			KodeProduk: "BK001", MinQty: 1, Price: 50000,
		},
		{
			PriceListID: 2, PriceListCode: "PL_BASE", PriceListName: "Default",
			CurrencyCode: "IDR", Priority: 10, HeaderActive: true, ItemActive: true,
			KodeProduk: "BK001", MinQty: 1, Price: 100000, DiscountPct: 10,
		},
		{
			PriceListID: 3, PriceListCode: "PL_B2B_GROSIR", PriceListName: "B2B Grosir",
			CurrencyCode: "IDR", Priority: 20, SalesChannel: "B2B", HeaderCustomerGroup: "DIST",
			HeaderActive: true, ItemActive: true,
			ValidFrom: "2026-01-01", ValidTo: "2027-12-31",
			KodeProduk: "BK001", MinQty: 10, Price: 100000, DiscountPct: 20, NextDiscountPct: 5,
			DPPct: 30, CommissionPct: 2.5,
		},
		{
			PriceListID: 4, PriceListCode: "PL_B2B_SMALL", PriceListName: "B2B Kecil",
			CurrencyCode: "IDR", Priority: 20, SalesChannel: "B2B",
			HeaderActive: true, ItemActive: true,
			KodeProduk: "BK001", MinQty: 1, Price: 100000, DiscountPct: 15,
		},
	}

	// Case 1: Match B2B + DIST + qty 12 -> picks PL_B2B_GROSIR with cascading discount 20% then 5% = 76,000
	res := EvaluatePricelistCandidates(domain.PricelistEvalRequest{
		KodeProduk: "bk001", Qty: 12, AsOfDate: "2026-12-27",
		SalesChannel: "B2B", CustomerGroup: "DIST",
	}, cands, 120000)
	if !res.Matched || res.PriceListCode != "PL_B2B_GROSIR" {
		t.Fatalf("expected PL_B2B_GROSIR, got matched=%v code=%s", res.Matched, res.PriceListCode)
	}
	if res.NetUnitPrice != 76000 {
		t.Fatalf("expected net unit price 76000, got %.2f", res.NetUnitPrice)
	}
	if res.LineTotal != 912000 || res.DPAmount != 273600 || res.CommissionAmount != 22800 {
		t.Fatalf("unexpected totals: line=%.2f dp=%.2f comm=%.2f", res.LineTotal, res.DPAmount, res.CommissionAmount)
	}

	// Case 2: Fallback when no SKU matches
	fb := EvaluatePricelistCandidates(domain.PricelistEvalRequest{
		KodeProduk: "NO_SKU", Qty: 2, AsOfDate: "2026-12-27",
	}, cands, 55000)
	if fb.Matched || fb.Source != "PRODUCT_BASE" || fb.LineTotal != 110000 {
		t.Fatalf("expected fallback 110000, got %+v", fb)
	}
}

func TestComputeStdCostMetrics(t *testing.T) {
	dev, flag, dec, final, impact := ComputeStdCostMetrics(10000, 12000, 15, 50, 100)
	if dev != 20 || flag != "HIGH_VARIANCE" || dec != "APPROVE_CALC" || final != 12000 || impact != 200000 {
		t.Fatalf("high variance mismatch: dev=%.2f flag=%s dec=%s final=%.2f impact=%.2f", dev, flag, dec, final, impact)
	}
	dev2, flag2, dec2, final2, impact2 := ComputeStdCostMetrics(10000, 0, 15, 0, 100)
	if dev2 != 0 || flag2 != "ZERO_HISTORY" || dec2 != "KEEP_CURRENT" || final2 != 10000 || impact2 != 0 {
		t.Fatalf("zero history mismatch: dev=%.2f flag=%s dec=%s final=%.2f impact=%.2f", dev2, flag2, dec2, final2, impact2)
	}
}

func TestComputeAssemblyTotals(t *testing.T) {
	items, total, unit := ComputeAssemblyTotals(10, []domain.WMSAssemblyItemInput{
		{ComponentKodeProduk: "comp-a", QtyPerParent: 2, ScrapPct: 10},
		{ComponentKodeProduk: "comp-b", QtyPerParent: 1, ScrapPct: 0, UnitCost: 5000},
	}, map[string]float64{"COMP-A": 1000})
	if len(items) != 2 {
		t.Fatalf("expected 2 items, got %d", len(items))
	}
	// COMP-A: 10 * 2 * 1.1 = 22 * 1000 = 22000; COMP-B: 10 * 1 * 5000 = 50000; total = 72000; unit = 7200
	if math.Abs(items[0].TotalQty-22) > 0.001 || total != 72000 || unit != 7200 {
		t.Fatalf("unexpected assembly totals: qty0=%.3f total=%.2f unit=%.2f", items[0].TotalQty, total, unit)
	}
}
