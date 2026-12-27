package service

import (
	"testing"

	"syspro-pos/backend/internal/domain"
)

func TestCalcO2CTotals(t *testing.T) {
	items := []domain.O2CLinePayload{
		{KodeProduk: "BK-01", Qty: 10, UnitPrice: 100_000, DiscountPct: 10}, // 900,000
		{KodeProduk: "BK-02", Qty: 5, UnitPrice: 50_000, DiscountPct: 0},    // 250,000
	}
	lt, sub, tax, grand := CalcO2CTotals(items, 50_000, 11)
	if len(lt) != 2 || lt[0] != 900_000 || lt[1] != 250_000 {
		t.Fatalf("unexpected lineTotals: %+v", lt)
	}
	if sub != 1_150_000 {
		t.Fatalf("expected subtotal 1150000, got %.2f", sub)
	}
	// Taxable = 1,100,000 -> PPN 11% = 121,000 -> Grand = 1,221,000
	if tax != 121_000 || grand != 1_221_000 {
		t.Fatalf("expected tax=121000 grand=1221000, got tax=%.2f grand=%.2f", tax, grand)
	}
}
