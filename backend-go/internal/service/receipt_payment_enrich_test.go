package service

import (
"testing"

"syspro-pos/backend/internal/domain"
)

func TestEnrichReceiptPayments_SingleAndSplitBanks(t *testing.T) {
bankSingle := "BANK CIMB NIAGA -> EDC BCA"
single := enrichReceiptPayments([]domain.SalePayment{
{PaymentMethod: "credit_card", Amount: 80655},
}, &bankSingle)
if single[0].NamaBank == nil || *single[0].NamaBank != "BANK CIMB NIAGA" {
t.Fatalf("expected BANK CIMB NIAGA, got %+v", single[0].NamaBank)
}

bankSplit := "CC:CIMB NIAGA|DC:BCA"
split := enrichReceiptPayments([]domain.SalePayment{
{PaymentMethod: "credit_card", Amount: 50000},
{PaymentMethod: "debit_card", Amount: 30655},
{PaymentMethod: "qris", Amount: 10000},
}, &bankSplit)
if split[0].NamaBank == nil || *split[0].NamaBank != "CIMB NIAGA" {
t.Fatalf("split[0] expected CIMB NIAGA, got %+v", split[0].NamaBank)
}
if split[1].NamaBank == nil || *split[1].NamaBank != "BCA" {
t.Fatalf("split[1] expected BCA, got %+v", split[1].NamaBank)
}
if split[2].NamaBank != nil {
t.Fatalf("QRIS tidak boleh ditempel nama bank, got %+v", *split[2].NamaBank)
}
}