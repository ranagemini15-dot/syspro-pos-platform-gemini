package service

import (
	"strings"
	"testing"

	"syspro-pos/backend/internal/domain"
)

func TestComputeMarketplaceSettlementTotalsAndCSV(t *testing.T) {
	raw := "order_no,order_date,buyer,gross,voucher,shipping,admin_fee,service_fee,pph22\n" +
		"SHP-001,2026-12-20,Ahmad,100000,5000,2000,4000,1500,500\n" +
		"SHP-002,2026-12-21,Budi,200000,0,0,8000,3000,1000\n"
	parsed, err := ParseMarketplaceSettlementCSV(raw)
	if err != nil {
		t.Fatalf("unexpected csv error: %v", err)
	}
	orders, gross, fees, pph, net := ComputeMarketplaceSettlementTotals(parsed)
	if len(orders) != 2 || gross != 300000 || fees != 23500 || pph != 1500 || net != 275000 {
		t.Fatalf("mismatch: len=%d gross=%.2f fees=%.2f pph=%.2f net=%.2f", len(orders), gross, fees, pph, net)
	}
}

func TestComputeThreeWayMatchPPV(t *testing.T) {
	m1 := ComputeThreeWayMatchPPV(100000, 100000, 2)
	if m1.MatchStatus != "MATCHED" || m1.PPVAmount != 0 {
		t.Fatalf("expected MATCHED, got %+v", m1)
	}
	m2 := ComputeThreeWayMatchPPV(100000, 101500, 2)
	if m2.MatchStatus != "PPV_WITHIN_TOLERANCE" || m2.PPVAmount != 1500 {
		t.Fatalf("expected PPV_WITHIN_TOLERANCE, got %+v", m2)
	}
	m3 := ComputeThreeWayMatchPPV(100000, 108000, 2)
	if m3.MatchStatus != "PPV_EXCEEDED" || m3.PPVAmount != 8000 {
		t.Fatalf("expected PPV_EXCEEDED, got %+v", m3)
	}
}

func TestComputeGiroNetClearing(t *testing.T) {
	net, err := ComputeGiroNetClearing(5000000, 50000, 6500)
	if err != nil || net != 4943500 {
		t.Fatalf("expected 4943500, got %.2f err=%v", net, err)
	}
	if _, err := ComputeGiroNetClearing(10000, 15000, 0); err == nil {
		t.Fatalf("expected error on negative net clearing")
	}
}

func TestTaxInvoiceNumberAndCoreTaxXML(t *testing.T) {
	no := FormatTaxInvoiceNumber("01", 0, "010-26", 123)
	if no != "010.010-26-00000123" {
		t.Fatalf("unexpected tax invoice number: %s", no)
	}
	xmlOut := BuildCoreTaxXML("0123456789012345", []domain.FinTaxInvoice{
		{TaxInvoiceNo: no, InvoiceDate: "2026-12-27", TxCode: "01", BuyerName: "PT A & B", DPPAmount: 1000000, PPNRate: 11, PPNAmount: 110000, Status: "ISSUED"},
	})
	if !strings.Contains(xmlOut, "<TaxInvoiceBulk>") || !strings.Contains(xmlOut, "PT A &amp; B") {
		t.Fatalf("invalid CoreTax XML: %s", xmlOut)
	}
}
