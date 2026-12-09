package service

import (
	"context"
	"testing"

	"syspro-pos/backend/internal/domain"
)

type stubBundleProvider struct {
	pakets []domain.PaketBundlingRow
}

func (s *stubBundleProvider) ListPaketBundling(ctx context.Context) ([]domain.PaketBundlingRow, error) {
	return s.pakets, nil
}

func TestExpandBundleResult_ParentChildAndAntiDoubleDiscount(t *testing.T) {
	eng := &RepricingEngine{}
	eng.SetBundleProvider(&stubBundleProvider{
		pakets: []domain.PaketBundlingRow{
			{
				KodePaket:               "PKT-261200001",
				SkuProduk:               "PKT-261200001",
				NamaPaket:               "Paket Wisata Quran 100.000",
				HargaPaket:              100000,
				DiskonPaket:             0,
				BundleMode:              "PRE_ASSEMBLED",
				HPPPaket:                67000,
				AllowAdditionalDiscount: false,
				IsActive:                true,
				Items: []domain.PaketDetailItem{
					{KodeProduk: "QRN-A", NamaProduk: "Quran A", Jumlah: 1, Harga: 75000, HPPUnit: 45000, Seq: 1},
					{KodeProduk: "GB-01", NamaProduk: "Goody Bag", Jumlah: 1, Harga: 10000, HPPUnit: 5000, Seq: 2},
					{KodeProduk: "BK-B", NamaProduk: "Buku B", Jumlah: 1, Harga: 25000, HPPUnit: 15000, Seq: 3},
					{KodeProduk: "STK-01", NamaProduk: "Stiker", Jumlah: 1, Harga: 5000, HPPUnit: 2000, Seq: 4},
				},
			},
		},
	})

	// Simulasi auto-split karyawan: 2 pcs @ 40% + 8 pcs @ 30% -> harus digabung menjadi 1 Parent 10 pcs @ 0% + 4 Child
	kp := "PKT-261200001"
	res := &domain.RepriceCartResult{
		Items: []domain.PricedCartItem{
			{
				Seq:            1,
				KodeProduk:     kp,
				NamaProduk:     "Paket Wisata Quran 100.000",
				Qty:            2,
				Harga:          100000,
				DiskonPersen:   40,
				DiskonAngka:    80000,
				HargaNet:       60000,
				Total:          120000,
				DiscountSource: "Diskon Karyawan (40%)",
			},
			{
				Seq:            2,
				KodeProduk:     kp,
				NamaProduk:     "Paket Wisata Quran 100.000",
				Qty:            8,
				Harga:          100000,
				DiskonPersen:   30,
				DiskonAngka:    240000,
				HargaNet:       70000,
				Total:          560000,
				IsSplitLine:    true,
				DiscountSource: "Diskon Karyawan (30%)",
			},
		},
		Subtotal:          1000000,
		ItemDiscountTotal: 320000,
		TotalDiscount:     320000,
		TotalSaved:        320000,
		GrandTotal:        680000,
		AppliedDiscounts: []domain.AppliedDiscountLog{
			{KodeProduk: &kp, ApplyStage: "ITEM", DiscountName: "Diskon Karyawan (40%)", DiscountAmount: 80000},
		},
		Alerts: []domain.CartAlert{
			{Type: "EMPLOYEE_QUOTA", KodeProduk: kp, Title: "Kuota Karyawan"},
		},
	}

	expanded := eng.expandBundleResult(context.Background(), res)
	if !expanded {
		t.Fatalf("expected bundle expansion to occur")
	}
	if len(res.Items) != 5 {
		t.Fatalf("expected 1 merged parent + 4 children = 5 rows, got %d", len(res.Items))
	}

	parent := res.Items[0]
	if !parent.IsBundleParent || parent.IsBundleChild || parent.Qty != 10 || parent.Total != 1000000 || parent.DiskonAngka != 0 {
		t.Fatalf("parent row mismatch: %+v", parent)
	}
	if res.GrandTotal != 1000000 || res.TotalDiscount != 0 || res.TotalSaved != 0 {
		t.Fatalf("anti double-discount failed: grand=%.2f disc=%.2f saved=%.2f", res.GrandTotal, res.TotalDiscount, res.TotalSaved)
	}
	if len(res.AppliedDiscounts) != 0 || len(res.Alerts) != 0 {
		t.Fatalf("expected stripped employee discount logs & alerts, got logs=%d alerts=%d", len(res.AppliedDiscounts), len(res.Alerts))
	}

	allocSum := 0.0
	for i := 1; i < len(res.Items); i++ {
		ch := res.Items[i]
		if !ch.IsBundleChild || ch.Qty != 10 || ch.Harga != 0 || ch.Total != 0 {
			t.Fatalf("child row %d mismatch: %+v", i, ch)
		}
		allocSum += ch.AllocatedRevenue
	}
	if roundMoney(allocSum) != 1000000 {
		t.Fatalf("expected sum allocated_revenue = 1000000, got %.2f", allocSum)
	}
}
