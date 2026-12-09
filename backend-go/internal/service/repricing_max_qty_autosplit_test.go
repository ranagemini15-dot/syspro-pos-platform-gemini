package service

import (
"context"
"testing"

"syspro-pos/backend/internal/domain"
)

func TestResolveTier2Config_GeneralPromoMaxQtyZeroTier2(t *testing.T) {
max5 := 5
r := domain.DiscountRule{
DiscountID:             50,
DiscountName:           "Promo 50% Maks 5 Pcs",
DiscountType:           "percentage",
DiscountValue:          50,
SecondaryDiscountValue: 0,
MaxQuantity:            &max5,
CustomerGroup:          "all",
}

t2Type, t2Val, t2Mode := resolveTier2Config(r)
if t2Type != "qty_exceeds" || t2Val != 5 || t2Mode != "slab" {
t.Fatalf("expected (qty_exceeds, 5, slab), got (%q, %.0f, %q)", t2Type, t2Val, t2Mode)
}

rOverride := r
rOverride.Tier2ApplyMode = "override"
t2Type, t2Val, t2Mode = resolveTier2Config(rOverride)
if t2Type != "qty_exceeds" || t2Val != 5 || t2Mode != "override" {
t.Fatalf("expected (qty_exceeds, 5, override), got (%q, %.0f, %q)", t2Type, t2Val, t2Mode)
}
}

func TestRepricingEngine_GeneralPromoMaxQtyAutoSplit_NormalAndBestPrice(t *testing.T) {
max5 := 5
sku := "PRD-50-MAX5"

prodRepo := &mockProductRepo{
products: map[string]domain.Product{
sku: {
KodeProduk:  sku,
NamaProduk:  "Al-Quran Promo Maks 5",
Harga:       100000,
Diskon:      0,
StatusAktif: "Y",
},
},
}

promoRepo := &mockPromoRepo{
rules: []domain.DiscountRule{
{
DiscountID:             50,
DiscountName:           "Diskon 50% Maks 5 Pcs",
DiscountType:           "percentage",
DiscountValue:          50,
SecondaryDiscountValue: 0,
MinQuantity:            1,
MaxQuantity:            &max5,
AppliesTo:              "product",
TargetID:               &sku,
CustomerGroup:          "all",
DiscountDay:            "all",
Priority:               1,
IsStackable:            false,
},
},
}

engine := NewRepricingEngine(prodRepo, promoRepo, nil, nil, nil)

// Case 1: Beli pas 5 pcs -> 1 baris penuh @ 50% (Rp 250.000)
res5, err := engine.Reprice(context.Background(), domain.RepriceCartInput{
Items: []domain.CartItemInput{{KodeProduk: sku, Qty: 5}},
})
if err != nil {
t.Fatalf("reprice 5 pcs failed: %v", err)
}
if len(res5.Items) != 1 || res5.Items[0].Qty != 5 || res5.Items[0].DiskonPersen != 50 || res5.GrandTotal != 250000 {
t.Fatalf("expected 1 row 5 pcs @ 50%% (250000), got items=%+v grand=%.2f", res5.Items, res5.GrandTotal)
}

// Case 2: Beli 6 pcs -> auto-split 5 pcs @ 50% (250.000) + 1 pcs @ harga normal 0% (100.000) = 350.000
res6, err := engine.Reprice(context.Background(), domain.RepriceCartInput{
Items: []domain.CartItemInput{{KodeProduk: sku, Qty: 6}},
})
if err != nil {
t.Fatalf("reprice 6 pcs failed: %v", err)
}
if len(res6.Items) != 2 {
t.Fatalf("expected 2 split rows (5@50%% + 1@0%%), got %d: %+v", len(res6.Items), res6.Items)
}
if res6.Items[0].Qty != 5 || res6.Items[0].DiskonPersen != 50 || res6.Items[0].Total != 250000 {
t.Fatalf("unexpected row 1: %+v", res6.Items[0])
}
if res6.Items[1].Qty != 1 || res6.Items[1].DiskonPersen != 0 || res6.Items[1].Total != 100000 || !res6.Items[1].IsSplitLine {
t.Fatalf("unexpected row 2 (normal price): %+v", res6.Items[1])
}
if res6.GrandTotal != 350000 {
t.Fatalf("expected grand_total 350000, got %.2f", res6.GrandTotal)
}

// Case 3: Ada promo lain 20% tanpa batas -> 5 pcs @ 50% + 1 pcs @ 20% (Best-Price) = 330.000
promoRepo.rules = append(promoRepo.rules, domain.DiscountRule{
DiscountID:    51,
DiscountName:  "Promo Reguler 20%",
DiscountType:  "percentage",
DiscountValue: 20,
MinQuantity:   1,
AppliesTo:     "product",
TargetID:      &sku,
CustomerGroup: "all",
DiscountDay:   "all",
Priority:      1,
IsStackable:   false,
})

resBest, err := engine.Reprice(context.Background(), domain.RepriceCartInput{
Items: []domain.CartItemInput{{KodeProduk: sku, Qty: 6}},
})
if err != nil {
t.Fatalf("reprice 6 pcs best-price failed: %v", err)
}
if len(resBest.Items) != 2 {
t.Fatalf("expected 2 rows (5@50%% + 1@20%%), got %d: %+v", len(resBest.Items), resBest.Items)
}
if resBest.Items[0].Qty != 5 || resBest.Items[0].DiskonPersen != 50 || resBest.Items[0].Total != 250000 {
t.Fatalf("unexpected row 1: %+v", resBest.Items[0])
}
if resBest.Items[1].Qty != 1 || resBest.Items[1].DiskonPersen != 20 || resBest.Items[1].Total != 80000 {
t.Fatalf("unexpected row 2 (best-price 20%%): %+v", resBest.Items[1])
}
if resBest.GrandTotal != 330000 {
t.Fatalf("expected grand_total 330000, got %.2f", resBest.GrandTotal)
}
}

func TestRepricingEngine_Promo50Max5_WithEmployeeQuota40And30(t *testing.T) {
max5 := 5
maxEmp2 := 2
sku := "PRD-50-EMP"

prodRepo := &mockProductRepo{
products: map[string]domain.Product{
sku: {
KodeProduk:  sku,
NamaProduk:  "Al-Quran Spesial 50% Maks 5",
Harga:       100000,
Diskon:      0,
StatusAktif: "Y",
},
},
customers: map[string]domain.Customer{
"EMP-01": {CustomerID: 10, KodeCustomer: "EMP-01", NamaCustomer: "Budi Karyawan", IsEmployee: true},
},
}

promoRepo := &mockPromoRepo{
rules: []domain.DiscountRule{
{
DiscountID:             3,
DiscountName:           "Diskon Karyawan",
DiscountType:           "percentage",
DiscountValue:          40,
SecondaryDiscountValue: 30,
MinQuantity:            1,
MaxQuantity:            &maxEmp2,
AppliesTo:              "all",
IsEmployeeOnly:         true,
CustomerGroup:          "employee",
DiscountDay:            "all",
Priority:               1,
IsStackable:            false,
},
{
DiscountID:             50,
DiscountName:           "Promo 50% Maks 5 Pcs",
DiscountType:           "percentage",
DiscountValue:          50,
SecondaryDiscountValue: 0,
MinQuantity:            1,
MaxQuantity:            &max5,
AppliesTo:              "product",
TargetID:               &sku,
CustomerGroup:          "all",
DiscountDay:            "all",
Priority:               1,
IsStackable:            false,
},
},
}

engine := NewRepricingEngine(prodRepo, promoRepo, nil, nil, nil)

// Karyawan beli 6 pcs -> 5 pcs @ 50% (250.000) + 1 pcs @ 40% (60.000) = 310.000
res6, err := engine.Reprice(context.Background(), domain.RepriceCartInput{
CustKode:   "EMP-01",
IsEmployee: true,
Items:      []domain.CartItemInput{{KodeProduk: sku, Qty: 6}},
})
if err != nil {
t.Fatalf("employee 6 pcs reprice failed: %v", err)
}
if len(res6.Items) != 2 {
t.Fatalf("expected 2 rows (5@50%% + 1@40%%), got %d: %+v", len(res6.Items), res6.Items)
}
if res6.Items[0].Qty != 5 || res6.Items[0].DiskonPersen != 50 || res6.Items[0].Total != 250000 {
t.Fatalf("unexpected row 1 (5@50%%): %+v", res6.Items[0])
}
if res6.Items[1].Qty != 1 || res6.Items[1].DiskonPersen != 40 || res6.Items[1].Total != 60000 {
t.Fatalf("unexpected row 2 (1@40%% employee): %+v", res6.Items[1])
}
if res6.GrandTotal != 310000 {
t.Fatalf("expected grand_total 310000, got %.2f", res6.GrandTotal)
}

// Karyawan beli 8 pcs -> 5 pcs @ 50% (250.000) + 2 pcs @ 40% (120.000) + 1 pcs @ 30% (70.000) = 440.000
res8, err := engine.Reprice(context.Background(), domain.RepriceCartInput{
CustKode:   "EMP-01",
IsEmployee: true,
Items:      []domain.CartItemInput{{KodeProduk: sku, Qty: 8}},
})
if err != nil {
t.Fatalf("employee 8 pcs reprice failed: %v", err)
}
if len(res8.Items) != 3 {
t.Fatalf("expected 3 rows (5@50%% + 2@40%% + 1@30%%), got %d: %+v", len(res8.Items), res8.Items)
}
if res8.Items[0].Qty != 5 || res8.Items[0].DiskonPersen != 50 {
t.Fatalf("unexpected row 1: %+v", res8.Items[0])
}
if res8.Items[1].Qty != 2 || res8.Items[1].DiskonPersen != 40 {
t.Fatalf("unexpected row 2: %+v", res8.Items[1])
}
if res8.Items[2].Qty != 1 || res8.Items[2].DiskonPersen != 30 {
t.Fatalf("unexpected row 3: %+v", res8.Items[2])
}
if res8.GrandTotal != 440000 {
t.Fatalf("expected grand_total 440000, got %.2f", res8.GrandTotal)
}
}

func TestRepricingEngine_GeneralPromoMaxQty_ExplicitOverrideMode(t *testing.T) {
max5 := 5
sku := "PRD-50-OVR"

prodRepo := &mockProductRepo{
products: map[string]domain.Product{
sku: {KodeProduk: sku, NamaProduk: "Produk Override", Harga: 100000, Diskon: 0, StatusAktif: "Y"},
},
}
promoRepo := &mockPromoRepo{
rules: []domain.DiscountRule{
{
DiscountID:             55,
DiscountName:           "Promo 50% Override Maks 5",
DiscountType:           "percentage",
DiscountValue:          50,
SecondaryDiscountValue: 0,
MinQuantity:            1,
MaxQuantity:            &max5,
Tier2TriggerType:       "qty_exceeds",
Tier2TriggerValue:      5,
Tier2ApplyMode:         "override",
AppliesTo:              "product",
TargetID:               &sku,
CustomerGroup:          "all",
DiscountDay:            "all",
Priority:               1,
IsStackable:            false,
},
},
}

engine := NewRepricingEngine(prodRepo, promoRepo, nil, nil, nil)
res, err := engine.Reprice(context.Background(), domain.RepriceCartInput{
Items: []domain.CartItemInput{{KodeProduk: sku, Qty: 6}},
})
if err != nil {
t.Fatalf("override mode reprice failed: %v", err)
}
if len(res.Items) != 1 || res.Items[0].Qty != 6 || res.Items[0].DiskonPersen != 0 || res.GrandTotal != 600000 {
t.Fatalf("expected 1 row 6 pcs @ 0%% (600000) in explicit override mode, got %+v grand=%.2f", res.Items, res.GrandTotal)
}
}

func TestRepricingEngine_Promo50Max5_NonZeroTier2_BestPriceVsEmployee(t *testing.T) {
max5 := 5
maxEmp2 := 2
sku := "PRD-50-T2"

makeEngine := func(promoTier2 float64) *RepricingEngine {
prodRepo := &mockProductRepo{
products: map[string]domain.Product{
sku: {KodeProduk: sku, NamaProduk: "Produk Promo Tier 2", Harga: 100000, Diskon: 0, StatusAktif: "Y"},
},
customers: map[string]domain.Customer{
"EMP-01": {CustomerID: 10, KodeCustomer: "EMP-01", NamaCustomer: "Budi Karyawan", IsEmployee: true},
},
}
promoRepo := &mockPromoRepo{
rules: []domain.DiscountRule{
{
DiscountID:             3,
DiscountName:           "Diskon Karyawan",
DiscountType:           "percentage",
DiscountValue:          40,
SecondaryDiscountValue: 30,
MinQuantity:            1,
MaxQuantity:            &maxEmp2,
AppliesTo:              "all",
IsEmployeeOnly:         true,
CustomerGroup:          "employee",
DiscountDay:            "all",
Priority:               1,
IsStackable:            false,
},
{
DiscountID:             50,
DiscountName:           "Promo 50% Maks 5 Pcs",
DiscountType:           "percentage",
DiscountValue:          50,
SecondaryDiscountValue: promoTier2,
MinQuantity:            1,
MaxQuantity:            &max5,
Tier2TriggerType:       "qty_exceeds",
Tier2TriggerValue:      5,
Tier2ApplyMode:         "slab",
AppliesTo:              "product",
TargetID:               &sku,
CustomerGroup:          "all",
DiscountDay:            "all",
Priority:               1,
IsStackable:            false,
},
},
}
return NewRepricingEngine(prodRepo, promoRepo, nil, nil, nil)
}

// 1. Tier 2 = 10%, Pembeli Umum beli 6 pcs -> 5 pcs @ 50% + 1 pcs @ 10% = 340.000
resUmum, err := makeEngine(10).Reprice(context.Background(), domain.RepriceCartInput{
Items: []domain.CartItemInput{{KodeProduk: sku, Qty: 6}},
})
if err != nil {
t.Fatalf("umum 10%% tier2 failed: %v", err)
}
if len(resUmum.Items) != 2 || resUmum.Items[0].DiskonPersen != 50 || resUmum.Items[1].DiskonPersen != 10 || resUmum.GrandTotal != 340000 {
t.Fatalf("expected Umum 5@50%% + 1@10%% (340000), got %+v grand=%.2f", resUmum.Items, resUmum.GrandTotal)
}

// 2. Tier 2 = 10%, Karyawan beli 8 pcs -> 5 pcs @ 50% + 2 pcs @ 40% + 1 pcs @ 30% = 440.000
resEmp10, err := makeEngine(10).Reprice(context.Background(), domain.RepriceCartInput{
CustKode:   "EMP-01",
IsEmployee: true,
Items:      []domain.CartItemInput{{KodeProduk: sku, Qty: 8}},
})
if err != nil {
t.Fatalf("karyawan vs 10%% tier2 failed: %v", err)
}
if len(resEmp10.Items) != 3 ||
resEmp10.Items[0].Qty != 5 || resEmp10.Items[0].DiskonPersen != 50 ||
resEmp10.Items[1].Qty != 2 || resEmp10.Items[1].DiskonPersen != 40 ||
resEmp10.Items[2].Qty != 1 || resEmp10.Items[2].DiskonPersen != 30 ||
resEmp10.GrandTotal != 440000 {
t.Fatalf("expected Karyawan 5@50%% + 2@40%% + 1@30%% (440000), got %+v grand=%.2f", resEmp10.Items, resEmp10.GrandTotal)
}

// 3. Tier 2 = 35%, Karyawan beli 8 pcs -> 5 pcs @ 50% + 2 pcs @ 40% + 1 pcs @ 35% = 435.000
resEmp35, err := makeEngine(35).Reprice(context.Background(), domain.RepriceCartInput{
CustKode:   "EMP-01",
IsEmployee: true,
Items:      []domain.CartItemInput{{KodeProduk: sku, Qty: 8}},
})
if err != nil {
t.Fatalf("karyawan vs 35%% tier2 failed: %v", err)
}
if len(resEmp35.Items) != 3 ||
resEmp35.Items[0].Qty != 5 || resEmp35.Items[0].DiskonPersen != 50 ||
resEmp35.Items[1].Qty != 2 || resEmp35.Items[1].DiskonPersen != 40 ||
resEmp35.Items[2].Qty != 1 || resEmp35.Items[2].DiskonPersen != 35 ||
resEmp35.GrandTotal != 435000 {
t.Fatalf("expected Karyawan 5@50%% + 2@40%% + 1@35%% (435000), got %+v grand=%.2f", resEmp35.Items, resEmp35.GrandTotal)
}

// 4. Tier 2 = 45%, Karyawan beli 8 pcs -> 5 pcs @ 50% + 3 pcs @ 45% = 415.000 (2 baris, tidak pecah)
resEmp45, err := makeEngine(45).Reprice(context.Background(), domain.RepriceCartInput{
CustKode:   "EMP-01",
IsEmployee: true,
Items:      []domain.CartItemInput{{KodeProduk: sku, Qty: 8}},
})
if err != nil {
t.Fatalf("karyawan vs 45%% tier2 failed: %v", err)
}
if len(resEmp45.Items) != 2 ||
resEmp45.Items[0].Qty != 5 || resEmp45.Items[0].DiskonPersen != 50 ||
resEmp45.Items[1].Qty != 3 || resEmp45.Items[1].DiskonPersen != 45 ||
resEmp45.GrandTotal != 415000 {
t.Fatalf("expected Karyawan 5@50%% + 3@45%% (415000), got %+v grand=%.2f", resEmp45.Items, resEmp45.GrandTotal)
}
}