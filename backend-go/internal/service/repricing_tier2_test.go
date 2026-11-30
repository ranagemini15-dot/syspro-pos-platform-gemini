package service

import (
	"context"
	"testing"
	"time"

	"syspro-pos/backend/internal/domain"
)

type tier2MockProductRepo struct {
	products  map[string]domain.Product
	customers map[string]domain.Customer
}

func (m *tier2MockProductRepo) FindByScanCode(_ context.Context, _ string, _ string) (*domain.Product, error) {
	return nil, domain.ErrNotFound
}

func (m *tier2MockProductRepo) FindByKodeProdukBatch(_ context.Context, codes []string, _ string) (map[string]domain.Product, error) {
	out := make(map[string]domain.Product, len(codes))
	for _, c := range codes {
		if p, ok := m.products[c]; ok {
			out[c] = p
		}
	}
	return out, nil
}

func (m *tier2MockProductRepo) SearchProducts(_ context.Context, _, _, _ string, _, _ int) ([]domain.Product, error) {
	return nil, nil
}

func (m *tier2MockProductRepo) SearchCustomers(_ context.Context, _ string, _ int) ([]domain.Customer, error) {
	return nil, nil
}

func (m *tier2MockProductRepo) FindCustomerByCode(_ context.Context, custKode string) (*domain.Customer, error) {
	if c, ok := m.customers[custKode]; ok {
		cp := c
		return &cp, nil
	}
	return nil, domain.ErrNotFound
}

type tier2MockPromoRepo struct {
	rules      []domain.DiscountRule
	historyQty map[string]float64
	hasPrior   bool
}

func (m *tier2MockPromoRepo) FindActiveDiscountRules(_ context.Context, _ time.Time, _, _, _ string) ([]domain.DiscountRule, error) {
	return m.rules, nil
}

func (m *tier2MockPromoRepo) FindActivePromotionBenefits(_ context.Context, _ time.Time, _, _ string) ([]domain.PromotionBenefit, error) {
	return nil, nil
}

func (m *tier2MockPromoRepo) FindActivePromoCodeVoucher(_ context.Context, _ time.Time, _ string) (*domain.PromoCodeVoucher, error) {
	return nil, domain.ErrNotFound
}

func (m *tier2MockPromoRepo) GetCustomerValidPurchasedQty(_ context.Context, _ string, _ []string) (map[string]float64, error) {
	if m.historyQty == nil {
		return map[string]float64{}, nil
	}
	return m.historyQty, nil
}

func (m *tier2MockPromoRepo) HasCustomerValidPurchase(_ context.Context, _ string) (bool, error) {
	return m.hasPrior, nil
}

func intPtr(v int) *int { return &v }

func TestRepricingEngine_DynamicEmployee50Vs25NoHardcode(t *testing.T) {
	prodRepo := &tier2MockProductRepo{
		products: map[string]domain.Product{
			"QRN-01": {KodeProduk: "QRN-01", NamaProduk: "Quran Syaamil", Harga: 100000, Diskon: 10},
		},
		customers: map[string]domain.Customer{
			"EMP-01": {CustomerID: 1, KodeCustomer: "EMP-01", NamaCustomer: "Budi Karyawan", IsEmployee: true},
		},
	}
	promoRepo := &tier2MockPromoRepo{
		historyQty: map[string]float64{"QRN-01": 1},
		hasPrior:   true,
		rules: []domain.DiscountRule{
			{
				DiscountID:             101,
				DiscountName:           "Promo Karyawan Lebaran 50%/25%",
				DiscountType:           "percentage",
				DiscountValue:          50,
				SecondaryDiscountValue: 25,
				MinQuantity:            1,
				MaxQuantity:            intPtr(3),
				AppliesTo:              "all",
				IsEmployeeOnly:         true,
				CustomerGroup:          "employee",
				IsActive:               true,
				Tier2TriggerType:       "qty_history_quota",
				Tier2TriggerValue:      3,
				Tier2ApplyMode:         "slab",
			},
		},
	}

	eng := NewRepricingEngine(prodRepo, promoRepo, nil, nil, nil)
	res, err := eng.Reprice(context.Background(), domain.RepriceCartInput{
		CustKode: "EMP-01",
		Items:    []domain.CartItemInput{{KodeProduk: "QRN-01", Qty: 4}},
	})
	if err != nil {
		t.Fatalf("unexpected error: %v", err)
	}

	// Kuota 3 pcs, histori valid 1 pcs -> sisa 2 pcs @ 50% (Rp 100.000) + 2 pcs @ 25% (Rp 150.000)
	if len(res.Items) != 2 {
		t.Fatalf("expected 2 split rows, got %d: %+v", len(res.Items), res.Items)
	}
	if res.Items[0].Qty != 2 || res.Items[0].DiskonPersen != 50 || res.Items[0].Total != 100000 {
		t.Fatalf("unexpected tier 1 row: %+v", res.Items[0])
	}
	if res.Items[1].Qty != 2 || res.Items[1].DiskonPersen != 25 || res.Items[1].Total != 150000 || !res.Items[1].IsSplitLine {
		t.Fatalf("unexpected tier 2 split row: %+v", res.Items[1])
	}
	if res.GrandTotal != 250000 {
		t.Fatalf("expected grand total 250000, got %.0f", res.GrandTotal)
	}
}

func TestRepricingEngine_QtyExceeds10_SlabAndOverride(t *testing.T) {
	prodRepo := &tier2MockProductRepo{
		products: map[string]domain.Product{
			"BK-GROSIR": {KodeProduk: "BK-GROSIR", NamaProduk: "Buku Saku", Harga: 10000, Diskon: 0},
		},
	}

	// 1. Mode SLAB: 10 pcs pertama @ 10%, 5 pcs selanjutnya @ 20%
	slabRepo := &tier2MockPromoRepo{
		rules: []domain.DiscountRule{
			{
				DiscountID:             201,
				DiscountName:           "Grosir Bertingkat > 10",
				DiscountType:           "bulk_discount",
				DiscountValue:          10,
				SecondaryDiscountValue: 20,
				MinQuantity:            1,
				MaxQuantity:            intPtr(10),
				AppliesTo:              "all",
				CustomerGroup:          "all",
				IsActive:               true,
				Tier2TriggerType:       "qty_exceeds",
				Tier2TriggerValue:      10,
				Tier2ApplyMode:         "slab",
			},
		},
	}
	engSlab := NewRepricingEngine(prodRepo, slabRepo, nil, nil, nil)
	resSlab, err := engSlab.Reprice(context.Background(), domain.RepriceCartInput{
		Items: []domain.CartItemInput{{KodeProduk: "BK-GROSIR", Qty: 15}},
	})
	if err != nil {
		t.Fatalf("slab error: %v", err)
	}
	if len(resSlab.Items) != 2 {
		t.Fatalf("expected 2 split rows for slab > 10, got %d", len(resSlab.Items))
	}
	if resSlab.Items[0].Qty != 10 || resSlab.Items[0].DiskonPersen != 10 || resSlab.Items[1].Qty != 5 || resSlab.Items[1].DiskonPersen != 20 {
		t.Fatalf("unexpected slab rows: %+v", resSlab.Items)
	}
	// 10*9000 + 5*8000 = 130.000
	if resSlab.GrandTotal != 130000 {
		t.Fatalf("expected slab grand total 130000, got %.0f", resSlab.GrandTotal)
	}

	// 2. Mode OVERRIDE: <= 10 pcs @ 10%, > 10 pcs seluruhnya @ 20%
	overrideRepo := &tier2MockPromoRepo{
		rules: []domain.DiscountRule{
			{
				DiscountID:             202,
				DiscountName:           "Grosir Override > 10",
				DiscountType:           "bulk_discount",
				DiscountValue:          10,
				SecondaryDiscountValue: 20,
				MinQuantity:            1,
				MaxQuantity:            intPtr(10),
				AppliesTo:              "all",
				CustomerGroup:          "all",
				IsActive:               true,
				Tier2TriggerType:       "qty_exceeds",
				Tier2TriggerValue:      10,
				Tier2ApplyMode:         "override",
			},
		},
	}
	engOv := NewRepricingEngine(prodRepo, overrideRepo, nil, nil, nil)

	res10, err := engOv.Reprice(context.Background(), domain.RepriceCartInput{
		Items: []domain.CartItemInput{{KodeProduk: "BK-GROSIR", Qty: 10}},
	})
	if err != nil || len(res10.Items) != 1 || res10.Items[0].DiskonPersen != 10 || res10.GrandTotal != 90000 {
		t.Fatalf("expected 10 pcs @ 10%% (90000), got %+v err=%v", res10, err)
	}

	res15, err := engOv.Reprice(context.Background(), domain.RepriceCartInput{
		Items: []domain.CartItemInput{{KodeProduk: "BK-GROSIR", Qty: 15}},
	})
	if err != nil || len(res15.Items) != 1 || res15.Items[0].DiskonPersen != 20 || res15.GrandTotal != 120000 {
		t.Fatalf("expected 15 pcs override @ 20%% (120000), got %+v err=%v", res15, err)
	}
}

func TestRepricingEngine_AmountLTEAndGT30000(t *testing.T) {
	prodRepo := &tier2MockProductRepo{
		products: map[string]domain.Product{
			"ITEM-A": {KodeProduk: "ITEM-A", NamaProduk: "Item A", Harga: 25000, Diskon: 0},
		},
	}

	// 1. amount_lte <= 30.000 -> Tier 2 (5%); > 30.000 -> Tier 1 (10%)
	lteRepo := &tier2MockPromoRepo{
		rules: []domain.DiscountRule{
			{
				DiscountID:             301,
				DiscountName:           "Diskon Belanja <= 30rb",
				DiscountType:           "percentage",
				DiscountValue:          10,
				SecondaryDiscountValue: 5,
				MinQuantity:            1,
				AppliesTo:              "all",
				CustomerGroup:          "all",
				IsActive:               true,
				Tier2TriggerType:       "amount_lte",
				Tier2TriggerValue:      30000,
				Tier2ApplyMode:         "override",
			},
		},
	}
	engLTE := NewRepricingEngine(prodRepo, lteRepo, nil, nil, nil)

	// 1 pcs = Rp 25.000 <= 30.000 -> Tier 2 (5% = Rp 1.250 -> GrandTotal 23.750)
	resLow, err := engLTE.Reprice(context.Background(), domain.RepriceCartInput{
		Items: []domain.CartItemInput{{KodeProduk: "ITEM-A", Qty: 1}},
	})
	if err != nil || resLow.Items[0].DiskonPersen != 5 || resLow.GrandTotal != 23750 {
		t.Fatalf("expected <=30rb Tier 2 5%% (23750), got pct=%.2f total=%.0f err=%v", resLow.Items[0].DiskonPersen, resLow.GrandTotal, err)
	}

	// 2 pcs = Rp 50.000 > 30.000 -> Tier 1 (10% = Rp 5.000 -> GrandTotal 45.000)
	resHigh, err := engLTE.Reprice(context.Background(), domain.RepriceCartInput{
		Items: []domain.CartItemInput{{KodeProduk: "ITEM-A", Qty: 2}},
	})
	if err != nil || resHigh.Items[0].DiskonPersen != 10 || resHigh.GrandTotal != 45000 {
		t.Fatalf("expected >30rb Tier 1 10%% (45000), got pct=%.2f total=%.0f err=%v", resHigh.Items[0].DiskonPersen, resHigh.GrandTotal, err)
	}

	// 2. Invoice-level amount_gt > 30.000 mode SLAB: 30rb pertama 5% (1.500) + 20rb kelebihan 15% (3.000) = 4.500
	gtSlabRepo := &tier2MockPromoRepo{
		rules: []domain.DiscountRule{
			{
				DiscountID:             302,
				DiscountName:           "Diskon Invoice Bertingkat > 30rb",
				DiscountType:           "percentage",
				DiscountValue:          5,
				SecondaryDiscountValue: 15,
				MinQuantity:            1,
				AppliesTo:              "invoice",
				CustomerGroup:          "all",
				Priority:               2,
				IsStackable:            true,
				IsActive:               true,
				Tier2TriggerType:       "amount_gt",
				Tier2TriggerValue:      30000,
				Tier2ApplyMode:         "slab",
			},
		},
	}
	engGT := NewRepricingEngine(prodRepo, gtSlabRepo, nil, nil, nil)
	resInv, err := engGT.Reprice(context.Background(), domain.RepriceCartInput{
		Items: []domain.CartItemInput{{KodeProduk: "ITEM-A", Qty: 2}}, // Rp 50.000
	})
	if err != nil || resInv.CartDiscountTotal != 4500 || resInv.GrandTotal != 45500 {
		t.Fatalf("expected invoice slab discount 4500 (grand total 45500), got disc=%.0f total=%.0f err=%v", resInv.CartDiscountTotal, resInv.GrandTotal, err)
	}
}
