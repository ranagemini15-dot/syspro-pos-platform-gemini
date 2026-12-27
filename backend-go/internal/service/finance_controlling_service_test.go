package service

import (
	"context"
	"errors"
	"testing"

	"syspro-pos/backend/internal/domain"
)

func TestParseBankStatementCSV(t *testing.T) {
	csv1 := "date,direction,amount,reference,description\n2026-12-01,CREDIT,1500000,INV-001,Pelunasan B2B\n02/12/2026,DEBIT,250000,BKK-01,Biaya Admin"
	lines, err := ParseBankStatementCSV(csv1)
	if err != nil {
		t.Fatalf("unexpected err: %v", err)
	}
	if len(lines) != 2 || lines[0].Direction != "CREDIT" || lines[0].Amount != 1500000 || lines[1].TxDate != "2026-12-02" || lines[1].Direction != "DEBIT" {
		t.Fatalf("unexpected csv1 lines: %+v", lines)
	}

	csv2 := "date,debit,credit,reference,description\n2026-12-05,0,500000,TR-10,Setoran POS\n2026-12-06,120000,0,TR-11,Bayar Vendor"
	lines2, err := ParseBankStatementCSV(csv2)
	if err != nil {
		t.Fatalf("unexpected err csv2: %v", err)
	}
	if len(lines2) != 2 || lines2[0].Direction != "CREDIT" || lines2[1].Direction != "DEBIT" || lines2[1].Amount != 120000 {
		t.Fatalf("unexpected csv2 lines: %+v", lines2)
	}
}

func TestParseBankStatementMT940(t *testing.T) {
	raw := ":20:STMT01\n:61:2612151215C1250000,50NTRFINV123\n:86:Transfer dari PT Maju\n:61:2612161216D45000,00NTRFBIA\n:86:Biaya Admin Bank\n"
	lines, err := ParseBankStatementMT940(raw)
	if err != nil {
		t.Fatalf("unexpected err: %v", err)
	}
	if len(lines) != 2 || lines[0].Direction != "CREDIT" || lines[0].Amount != 1250000.5 || lines[0].TxDate != "2026-12-15" || lines[1].Direction != "DEBIT" || lines[1].Amount != 45000 {
		t.Fatalf("unexpected mt940 lines: %+v", lines)
	}
}

func TestScoreBankReconcileMatch(t *testing.T) {
	// Bank CREDIT matches GL DEBIT with same amount, close date & ref
	if score := ScoreBankReconcileMatch("2026-12-10", "CREDIT", 500000, "INV-009", "2026-12-11", 500000, 0, "INV-009"); score < 90 {
		t.Fatalf("expected high match score >= 90, got %d", score)
	}
	// Wrong direction -> 0
	if score := ScoreBankReconcileMatch("2026-12-10", "CREDIT", 500000, "INV-009", "2026-12-10", 0, 500000, "INV-009"); score != 0 {
		t.Fatalf("expected 0 on opposite direction, got %d", score)
	}
}

func TestComputeBudgetVarianceAndValidations(t *testing.T) {
	v, pct, over := ComputeBudgetVariance(1000, 1250)
	if v != -250 || pct != 125 || !over {
		t.Fatalf("unexpected variance: v=%v pct=%v over=%v", v, pct, over)
	}
	if net := ComputeTaxNetPPN(110000, 75000); net != 35000 {
		t.Fatalf("expected net PPN 35000, got %v", net)
	}
	svc := NewFinanceControllingService(nil)
	if _, err := svc.CreateInterCompanyTx(context.Background(), domain.InterCompanyCreateInput{
		SellerEntityID: 1, BuyerEntityID: 1, SubtotalAmount: 1000,
	}, "admin"); !errors.Is(err, domain.ErrInvalidInput) {
		t.Fatalf("expected ErrInvalidInput for same entity IC tx, got %v", err)
	}
}
