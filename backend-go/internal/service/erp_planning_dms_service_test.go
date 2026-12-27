package service

import (
	"testing"
	"time"
)

func TestComputeMRPLotSize(t *testing.T) {
	if got := ComputeMRPLotSize(12, "LFL", 50, 25); got != 12 {
		t.Fatalf("LFL expected 12, got %.2f", got)
	}
	if got := ComputeMRPLotSize(12, "MOQ", 50, 0); got != 50 {
		t.Fatalf("MOQ expected 50, got %.2f", got)
	}
	if got := ComputeMRPLotSize(30, "FOQ", 0, 25); got != 50 {
		t.Fatalf("FOQ expected 50, got %.2f", got)
	}
}

func TestExplodeMRPNettingWithCycleGuard(t *testing.T) {
	due := time.Date(2026, 12, 30, 0, 0, 0, 0, time.UTC)
	inputs := map[string]MRPNettingInput{
		"BOOK-1":  {SKU: "BOOK-1", Name: "Buku Jadi", GrossReq: 100, OnHandNettable: 20, LeadTimeDays: 5, LotRule: "MOQ", MOQ: 50, MakeOrBuy: "MAKE", DueDate: due},
		"PAPER-1": {SKU: "PAPER-1", Name: "Kertas HVS", OnHandNettable: 10, SafetyStock: 20, LeadTimeDays: 7, LotRule: "LFL", MakeOrBuy: "BUY", DueDate: due},
	}
	// Include deliberate cycle BOOK-1 -> PAPER-1 -> BOOK-1 to verify guard
	boms := map[string][]MRPBOMEdge{
		"BOOK-1":  {{ChildSKU: "PAPER-1", ChildName: "Kertas HVS", QtyPerParent: 2, ScrapFactor: 0.1, LeadTimeOffsetDays: 2}},
		"PAPER-1": {{ChildSKU: "BOOK-1", ChildName: "Cycle", QtyPerParent: 1}},
	}
	orders := ExplodeMRPNetting(inputs, boms)
	if len(orders) != 2 {
		t.Fatalf("expected 2 planned orders, got %d: %+v", len(orders), orders)
	}
	// BOOK-1 net = 80 (MAKE); PAPER-1 gross = 80*2*1.1 = 176 + safety 20 - OH 10 = 186 (BUY)
	var book, paper float64
	for _, o := range orders {
		if o.KodeProduk == "BOOK-1" {
			book = o.PlannedQty
		}
		if o.KodeProduk == "PAPER-1" {
			paper = o.PlannedQty
		}
	}
	if book != 80 || paper != 186 {
		t.Fatalf("expected BOOK=80 PAPER=186, got BOOK=%.2f PAPER=%.2f", book, paper)
	}
}

func TestCRPAndBudgetHardLimit(t *testing.T) {
	_, _, pct, status := ComputeCRPLoadPct(6000, 8, 100, 10) // 100h / 80h = 125%
	if pct != 125 || status != "OVERLOADED" {
		t.Fatalf("expected OVERLOADED 125%%, got %s %.2f%%", status, pct)
	}
	if _, _, err := CheckBudgetHardLimit(1000000, 800000, 250000, true); err == nil {
		t.Fatalf("expected hard-limit error")
	}
	_, st, err := CheckBudgetHardLimit(1000000, 800000, 250000, false)
	if err != nil || st != "OVER_BUDGET_WARN" {
		t.Fatalf("expected OVER_BUDGET_WARN without error, got %s err=%v", st, err)
	}
}
