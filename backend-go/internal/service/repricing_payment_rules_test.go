package service

import (
"context"
"testing"

"syspro-pos/backend/internal/domain"
)

func TestRepricingEngine_PaymentDiscount_CartCashDebitTransferVsCC(t *testing.T) {
sku := "PRD-84900"
prodRepo := &mockProductRepo{
products: map[string]domain.Product{
sku: {KodeProduk: sku, NamaProduk: "Produk Uji", Harga: 84900, Diskon: 0, StatusAktif: "Y"},
},
}
promoRepo := &mockPromoRepo{
rules: []domain.DiscountRule{
{
DiscountID:       201,
DiscountName:     "Uji +5% CC CIMB / QRIS / Debit BCA",
AppliesTo:        "invoice",
DiscountType:     "percentage",
DiscountValue:    5,
MinQuantity:      1,
Priority:         3,
IsStackable:      true,
IsActive:         true,
CustomerGroup:    "all",
DiscountDay:      "all",
PaymentMatchMode: "FULL",
AllowedPaymentRules: []domain.PaymentRuleCondition{
{Method: "credit_card", BankCodes: []string{"CIMB"}},
{Method: "debit_card", BankCodes: []string{"BCA"}},
{Method: "qris"},
},
},
{
DiscountID:       202,
DiscountName:     "Diskon Produk 10% Khusus CC Mandiri",
AppliesTo:        "product",
TargetID:         &sku,
DiscountType:     "percentage",
DiscountValue:    10,
MinQuantity:      1,
Priority:         1,
IsStackable:      false,
IsActive:         true,
CustomerGroup:    "all",
DiscountDay:      "all",
PaymentMatchMode: "FULL",
AllowedPaymentRules: []domain.PaymentRuleCondition{
{Method: "credit_card", BankCodes: []string{"MANDIRI"}},
},
},
},
}
engine := NewRepricingEngine(prodRepo, promoRepo, nil, nil, nil)
items := []domain.CartItemInput{{KodeProduk: sku, Qty: 1}}

// 1. Di keranjang (belum pilih bayar): wajib tetap Rp 84.900
resCart, err := engine.Reprice(context.Background(), domain.RepriceCartInput{Items: items})
if err != nil || resCart.GrandTotal != 84900 {
t.Fatalf("CART harus tetap 84900, dapat %.2f (err=%v)", resCart.GrandTotal, err)
}

// 2. Tunai, Transfer, Debit selain BCA, CC tanpa bank, Split CC+Cash -> wajib tetap Rp 84.900
for _, tc := range []domain.RepriceCartInput{
{Items: items, PaymentMethod: "cash"},
{Items: items, PaymentMethod: "transfer", NamaBank: "Bank BCA"},
{Items: items, PaymentMethod: "debit_card", NamaBank: "Bank Mandiri"},
{Items: items, PaymentMethod: "credit_card"},
{Items: items, Payments: []domain.PaymentContextInput{
{PaymentMethod: "credit_card", BankCode: "CIMB", Amount: 50000},
{PaymentMethod: "cash", Amount: 34900},
}},
} {
res, err := engine.Reprice(context.Background(), tc)
if err != nil || res.GrandTotal != 84900 {
t.Fatalf("metode %q seharusnya 84900, dapat %.2f (err=%v)", tc.PaymentMethod, res.GrandTotal, err)
}
}

// 3. CC CIMB -> baru terpotong 5% (-4.245) = 80.655
resCC, err := engine.Reprice(context.Background(), domain.RepriceCartInput{
Items: items, PaymentMethod: "credit_card", NamaBank: "Bank CIMB Niaga",
})
if err != nil || resCC.GrandTotal != 80655 {
t.Fatalf("CC CIMB seharusnya 80655, dapat %.2f (err=%v)", resCC.GrandTotal, err)
}

// 4. QRIS -> baru terpotong 5% (-4.245) = 80.655
resQris, err := engine.Reprice(context.Background(), domain.RepriceCartInput{
Items: items, PaymentMethod: "qris",
})
if err != nil || resQris.GrandTotal != 80655 {
t.Fatalf("QRIS seharusnya 80655, dapat %.2f (err=%v)", resQris.GrandTotal, err)
}

// 5. Split FULL 100% eligible (QRIS + Debit BCA) -> tetap terpotong 5% = 80.655
resSplitOK, err := engine.Reprice(context.Background(), domain.RepriceCartInput{
Items: items,
Payments: []domain.PaymentContextInput{
{PaymentMethod: "qris", Amount: 40000},
{PaymentMethod: "debit_card", BankCode: "014", Amount: 40655},
},
})
if err != nil || resSplitOK.GrandTotal != 80655 {
t.Fatalf("Split QRIS+Debit BCA seharusnya 80655, dapat %.2f (err=%v)", resSplitOK.GrandTotal, err)
}

// 6. CC Mandiri -> diskon produk khusus CC Mandiri 10% (-8.490) = 76.410
resProdCC, err := engine.Reprice(context.Background(), domain.RepriceCartInput{
Items: items, PaymentMethod: "credit_card", BankCode: "008",
})
if err != nil || resProdCC.GrandTotal != 76410 {
t.Fatalf("Produk Khusus CC Mandiri seharusnya 76410, dapat %.2f (err=%v)", resProdCC.GrandTotal, err)
}
}

func TestRepricingEngine_CCRequiresBankCode022(t *testing.T) {
sku := "PRD-40K"
prodRepo := &mockProductRepo{
products: map[string]domain.Product{
sku: {KodeProduk: sku, NamaProduk: "Produk 40rb", Harga: 40000, Diskon: 10, StatusAktif: "Y"},
},
}
promoRepo := &mockPromoRepo{
rules: []domain.DiscountRule{
{
DiscountID:       301,
DiscountName:     "Uji +5% CC CIMB (022)",
AppliesTo:        "invoice",
DiscountType:     "percentage",
DiscountValue:    5,
MinQuantity:      1,
Priority:         3,
IsStackable:      true,
IsActive:         true,
CustomerGroup:    "all",
DiscountDay:      "all",
PaymentMatchMode: "FULL",
AllowedPaymentRules: []domain.PaymentRuleCondition{
{Method: "credit_card", BankCodes: []string{"022"}},
},
},
},
}
engine := NewRepricingEngine(prodRepo, promoRepo, nil, nil, nil)
items := []domain.CartItemInput{{KodeProduk: sku, Qty: 1}}

resNoBank, err := engine.Reprice(context.Background(), domain.RepriceCartInput{
Items: items, PaymentMethod: "credit_card",
})
if err != nil || resNoBank.GrandTotal != 36000 {
t.Fatalf("CC tanpa bank seharusnya tetap 36000, dapat %.2f (err=%v)", resNoBank.GrandTotal, err)
}

resWrongBank, err := engine.Reprice(context.Background(), domain.RepriceCartInput{
Items: items, PaymentMethod: "credit_card", BankCode: "014", NamaBank: "BANK CENTRAL ASIA",
})
if err != nil || resWrongBank.GrandTotal != 36000 {
t.Fatalf("CC Bank BCA seharusnya tetap 36000, dapat %.2f (err=%v)", resWrongBank.GrandTotal, err)
}

resCimb, err := engine.Reprice(context.Background(), domain.RepriceCartInput{
Items: items, PaymentMethod: "credit_card", BankCode: "022", NamaBank: "BANK CIMB NIAGA",
})
if err != nil || resCimb.GrandTotal != 34200 {
t.Fatalf("CC Bank CIMB (022) seharusnya 34200, dapat %.2f (err=%v)", resCimb.GrandTotal, err)
}
}
