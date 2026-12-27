package service

import (
	"math"
	"testing"

	"syspro-pos/backend/internal/domain"
)

func TestAllocateLandedCost_ByValueAndQty(t *testing.T) {
	items := []domain.LandedCostItem{
		{KodeProduk: "A", QtyReceived: 10, BaseValue: 1_000_000},
		{KodeProduk: "B", QtyReceived: 30, BaseValue: 2_000_000},
		{KodeProduk: "C", QtyReceived: 10, BaseValue: 0},
	}

	byVal := AllocateLandedCost(items, 1_000_000, "BY_VALUE")
	var sumVal float64
	for _, it := range byVal {
		sumVal += it.AllocatedCost
	}
	if math.Abs(sumVal-1_000_000) > 0.001 {
		t.Fatalf("expected sum BY_VALUE = 1000000, got %.2f", sumVal)
	}
	if byVal[0].AllocatedCost != 333333.33 || byVal[1].AllocatedCost != 666666.67 || byVal[2].AllocatedCost != 0 {
		t.Fatalf("unexpected BY_VALUE split: %+v", byVal)
	}

	byQty := AllocateLandedCost(items, 1_000_000, "BY_QTY")
	if byQty[0].AllocatedCost != 200_000 || byQty[1].AllocatedCost != 600_000 || byQty[2].AllocatedCost != 200_000 {
		t.Fatalf("unexpected BY_QTY split: %+v", byQty)
	}
	if byQty[0].AddedUnitCost != 20_000 {
		t.Fatalf("expected added unit cost 20000, got %.2f", byQty[0].AddedUnitCost)
	}
}
