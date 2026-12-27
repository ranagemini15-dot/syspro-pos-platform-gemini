package service

import "testing"

func TestComputeMonthlyDepreciation(t *testing.T) {
	// Straight line: (12000 - 2000) / 10 = 1000
	if got := ComputeMonthlyDepreciation(12000, 2000, 0, 10, "STRAIGHT_LINE"); got != 1000 {
		t.Fatalf("SL expected 1000, got %.2f", got)
	}
	// Clamped at remaining depreciable amount: 10000 - 9500 = 500
	if got := ComputeMonthlyDepreciation(12000, 2000, 9500, 10, "STRAIGHT_LINE"); got != 500 {
		t.Fatalf("SL clamp expected 500, got %.2f", got)
	}
	// Fully depreciated -> 0
	if got := ComputeMonthlyDepreciation(12000, 2000, 10000, 10, "STRAIGHT_LINE"); got != 0 {
		t.Fatalf("SL fully depreciated expected 0, got %.2f", got)
	}
	// Declining balance: (12000 - 0) * (2/10) = 2400
	if got := ComputeMonthlyDepreciation(12000, 2000, 0, 10, "DECLINING_BALANCE"); got != 2400 {
		t.Fatalf("DB expected 2400, got %.2f", got)
	}
}

func TestDisposalForexAndCashAdvanceEngines(t *testing.T) {
	nbv, gl := ComputeDisposalGainLoss(10000000, 6000000, 5500000)
	if nbv != 4000000 || gl != 1500000 {
		t.Fatalf("disposal expected nbv=4M gl=1.5M, got %.0f %.0f", nbv, gl)
	}
	if got := ComputeForexRevaluation(1000, 15500, 15800); got != 300000 {
		t.Fatalf("forex expected 300000, got %.2f", got)
	}
	refund, reimb := ComputeCashAdvanceSettlement(5000000, 4200000)
	if refund != 800000 || reimb != 0 {
		t.Fatalf("advance refund expected 800000/0, got %.0f/%.0f", refund, reimb)
	}
	refund2, reimb2 := ComputeCashAdvanceSettlement(5000000, 5350000)
	if refund2 != 0 || reimb2 != 350000 {
		t.Fatalf("advance reimb expected 0/350000, got %.0f/%.0f", refund2, reimb2)
	}
}
