package service

import (
	"testing"

	"syspro-pos/backend/internal/domain"
)

func TestComputeRoyaltyAndIncentive(t *testing.T) {
	if got := ComputeRoyaltyAmount("PCT_NET_SALES", 10, 50, 2000000); got != 200000 {
		t.Fatalf("pct royalty expected 200000, got %.2f", got)
	}
	if got := ComputeRoyaltyAmount("FIXED_PER_UNIT", 5000, 120, 0); got != 600000 {
		t.Fatalf("unit royalty expected 600000, got %.2f", got)
	}
	rules := []domain.SlsIncentiveRule{
		{MinAchievementPct: 80, MaxAchievementPct: 99.99, BonusPct: 1, IsActive: true},
		{MinAchievementPct: 100, MaxAchievementPct: 119.99, BonusPct: 2.5, IsActive: true},
		{MinAchievementPct: 120, MaxAchievementPct: 999, BonusPct: 4, FlatBonus: 500000, IsActive: true},
	}
	ach, bonus := ComputeTieredIncentive(10000000, 12500000, rules)
	if ach != 125 || bonus != 1000000 {
		t.Fatalf("expected 125%%/1000000, got %.2f%%/%.2f", ach, bonus)
	}
}

func TestFunnelAndCSVParser(t *testing.T) {
	leads := []domain.SlsFunnelLead{
		{Stage: "LEAD", EstValue: 10000000, ProbabilityPct: 20},
		{Stage: "SO", EstValue: 5000000, ProbabilityPct: 80},
		{Stage: "WON", EstValue: 3000000, ProbabilityPct: 100},
		{Stage: "LOST", EstValue: 1000000, ProbabilityPct: 0},
	}
	tot, w, wr := ComputeWeightedFunnelPipeline(leads)
	if tot != 15000000 || w != 6000000 || wr != 50 {
		t.Fatalf("unexpected funnel: tot=%.0f w=%.0f wr=%.2f", tot, w, wr)
	}
	csv := "salesperson,channel,sku,qty,amount\nBudi,B2B,BK01,100,15000000\nSari,RETAIL,BK02,50,7500000"
	rows := ParseSalesPlanCSV(csv)
	if len(rows) != 2 || rows[0].SalespersonName != "Budi" || rows[1].TargetAmount != 7500000 {
		t.Fatalf("unexpected csv parse: %+v", rows)
	}
}
