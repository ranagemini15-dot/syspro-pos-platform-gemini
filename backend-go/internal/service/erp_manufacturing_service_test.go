package service

import (
	"math"
	"testing"
)

func TestComputeOEE(t *testing.T) {
	// planned=480, downtime=60 -> run=420 (87.5%); idealRate=100/hr -> idealOut=700; total=630 (90%); good=598.5 (95%)
	m := ComputeOEE(480, 0, 60, 598.5, 31.5, 100)
	if m.AvailabilityPct != 87.5 || m.PerformancePct != 90 || m.QualityPct != 95 {
		t.Fatalf("unexpected OEE components: %+v", m)
	}
	if math.Abs(m.OEEPct-74.81) > 0.05 {
		t.Fatalf("expected OEE ~74.81%%, got %.2f%%", m.OEEPct)
	}
}

func TestComputeBOMMaterialQtyAndOpCost(t *testing.T) {
	// qtyPlanned=100, base=10, yield=90%, qtyPerBase=2, insheet=5%, scrap=5% -> (10 / 0.9) * 2 * 1.1 = 24.444
	q := ComputeBOMMaterialQty(100, 10, 90, 2, 5, 5)
	if math.Abs(q-24.444) > 0.01 {
		t.Fatalf("expected 24.444, got %.3f", q)
	}
	cost := ComputeOperationCost(120, 50000, 75000)
	if cost != 250000 {
		t.Fatalf("expected op cost 250000, got %.2f", cost)
	}
}
