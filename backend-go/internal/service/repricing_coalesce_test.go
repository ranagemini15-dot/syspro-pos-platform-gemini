package service

import (
"testing"

"syspro-pos/backend/internal/domain"
)

func TestCoalesceSplitPricedItems_ProductPromo50BeatsEmployee40And30(t *testing.T) {
empRuleID := int64(3)
promoRuleID := int64(50)
sku := "PRD-50"
s1, s2 := 1, 2

rules := []domain.DiscountRule{
{DiscountID: empRuleID, DiscountName: "Diskon Karyawan", IsEmployeeOnly: true, CustomerGroup: "employee"},
{DiscountID: promoRuleID, DiscountName: "Promo Spesial 50%", CustomerGroup: "all"},
}

items := []domain.PricedCartItem{
{
KodeProduk: sku, Qty: 2, Harga: 100000, DiskonPersen: 50, DiskonAngka: 100000,
HargaNet: 50000, Total: 100000, IsSplitLine: false,
DiscountSource: "Promo Spesial 50%", DiscountRuleID: &promoRuleID,
},
{
KodeProduk: sku, Qty: 1, Harga: 100000, DiskonPersen: 50, DiskonAngka: 50000,
HargaNet: 50000, Total: 50000, IsSplitLine: true,
DiscountSource: "Promo Spesial 50%", DiscountRuleID: &promoRuleID,
},
}
alerts := []domain.CartAlert{
{Type: "EMPLOYEE_QUOTA", Title: "Auto-Split Kuota Karyawan", KodeProduk: sku},
{Type: "APPLIED", Title: "Promo Spesial 50%", KodeProduk: sku},
{Type: "APPLIED", Title: "Promo Spesial 50%", KodeProduk: sku},
}
logs := []domain.AppliedDiscountLog{
{SeqItem: &s1, KodeProduk: &sku, ApplyStage: "ITEM", Priority: 1, DiscountID: &promoRuleID, DiscountName: "Promo Spesial 50%", BaseAmount: 200000, DiscountAmount: 100000},
{SeqItem: &s2, KodeProduk: &sku, ApplyStage: "ITEM", Priority: 1, DiscountID: &promoRuleID, DiscountName: "Promo Spesial 50%", BaseAmount: 100000, DiscountAmount: 50000},
}

gotItems, gotAlerts, gotLogs := coalesceSplitPricedItems(items, alerts, logs, rules)

if len(gotItems) != 1 {
t.Fatalf("expected 1 merged item when 50%% promo beats both tiers, got %d", len(gotItems))
}
if gotItems[0].Qty != 3 || gotItems[0].DiskonAngka != 150000 || gotItems[0].Total != 150000 || gotItems[0].HargaNet != 50000 {
t.Fatalf("unexpected merged totals: %+v", gotItems[0])
}
if gotItems[0].IsSplitLine {
t.Fatalf("expected IsSplitLine=false after merge")
}
if len(gotAlerts) != 1 || gotAlerts[0].Type != "APPLIED" {
t.Fatalf("expected only 1 APPLIED alert (stale EMPLOYEE_QUOTA removed), got %+v", gotAlerts)
}
if len(gotLogs) != 1 || gotLogs[0].BaseAmount != 300000 || gotLogs[0].DiscountAmount != 150000 {
t.Fatalf("expected 1 merged discount log, got %+v", gotLogs)
}
}

func TestCoalesceSplitPricedItems_KeepsSplitWhen40Beats35OnTier1(t *testing.T) {
empRuleID := int64(3)
promoRuleID := int64(35)
sku := "PRD-35"

rules := []domain.DiscountRule{
{DiscountID: empRuleID, DiscountName: "Diskon Karyawan", IsEmployeeOnly: true, CustomerGroup: "employee"},
{DiscountID: promoRuleID, DiscountName: "Promo 35%", CustomerGroup: "all"},
}

items := []domain.PricedCartItem{
{
KodeProduk: sku, Qty: 2, Harga: 100000, DiskonPersen: 40, DiskonAngka: 80000,
HargaNet: 60000, Total: 120000, IsSplitLine: false,
DiscountSource: "Diskon Karyawan (40%)", DiscountRuleID: &empRuleID,
},
{
KodeProduk: sku, Qty: 1, Harga: 100000, DiskonPersen: 35, DiskonAngka: 35000,
HargaNet: 65000, Total: 65000, IsSplitLine: true,
DiscountSource: "Promo 35%", DiscountRuleID: &promoRuleID,
},
}
alerts := []domain.CartAlert{
{Type: "EMPLOYEE_QUOTA", Title: "Auto-Split Kuota Karyawan", KodeProduk: sku},
}

gotItems, gotAlerts, _ := coalesceSplitPricedItems(items, alerts, nil, rules)

if len(gotItems) != 2 {
t.Fatalf("expected 2 rows (2@40%% + 1@35%%), got %d", len(gotItems))
}
if len(gotAlerts) != 1 || gotAlerts[0].Type != "EMPLOYEE_QUOTA" {
t.Fatalf("expected EMPLOYEE_QUOTA alert preserved when tier 1 won, got %+v", gotAlerts)
}
}