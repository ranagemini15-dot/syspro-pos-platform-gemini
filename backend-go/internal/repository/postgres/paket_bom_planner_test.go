package postgres

import (
	"testing"

	"syspro-pos/backend/internal/domain"
)

func TestPlanGenerateAllocations_AutoSplitSubstituteAndShortage(t *testing.T) {
	items := []domain.PaketDetailItem{
		{
			KodeProduk:      "QRN-A",
			NamaProduk:      "Quran A",
			Jumlah:          1,
			AllowSubstitute: true,
			Substitutes: []domain.PaketSubstituteItem{
				{PrimaryKodeProduk: "QRN-A", SubstituteKodeProduk: "QRN-A-BIRU", SubstituteNamaProduk: "Quran A Cover Biru", Priority: 1, QtyRatio: 1, HPPUnit: 46000},
			},
		},
		{KodeProduk: "GB-01", NamaProduk: "Goody Bag", Jumlah: 1, AllowSubstitute: false},
		{KodeProduk: "BK-B", NamaProduk: "Buku B", Jumlah: 1, AllowSubstitute: false},
		{KodeProduk: "STK-01", NamaProduk: "Stiker", Jumlah: 1, AllowSubstitute: false},
	}

	res := planGenerateAllocations(bomPlanInput{
		Items:           items,
		QtyPaket:        10,
		AllowSubstitute: true,
		StockBySKU: map[string]float64{
			"QRN-A":      7,
			"QRN-A-BIRU": 5,
			"GB-01":      20,
			"BK-B":       15,
			"STK-01":     50,
		},
		NameBySKU: map[string]string{
			"QRN-A":      "Quran A",
			"QRN-A-BIRU": "Quran A Cover Biru",
			"GB-01":      "Goody Bag",
			"BK-B":       "Buku B",
			"STK-01":     "Stiker",
		},
		HPPBySKU: map[string]float64{
			"QRN-A":      45000,
			"QRN-A-BIRU": 46000,
			"GB-01":      5000,
			"BK-B":       15000,
			"STK-01":     2000,
		},
	})

	if !res.CanExecute {
		t.Fatalf("seharusnya CanExecute=true dengan auto-split substitusi, warnings=%v", res.Warnings)
	}
	if !res.HasSubstitution {
		t.Fatalf("seharusnya HasSubstitution=true")
	}
	if res.TotalHPP != 673000 || res.HPPPerPaket != 67300 {
		t.Fatalf("kalkulasi HPP meleset: total=%.2f per_paket=%.2f", res.TotalHPP, res.HPPPerPaket)
	}

	resNoSub := planGenerateAllocations(bomPlanInput{
		Items:           items,
		QtyPaket:        10,
		AllowSubstitute: false,
		StockBySKU: map[string]float64{
			"QRN-A":  7,
			"GB-01":  20,
			"BK-B":   15,
			"STK-01": 50,
		},
		HPPBySKU: map[string]float64{"QRN-A": 45000, "GB-01": 5000, "BK-B": 15000, "STK-01": 2000},
	})
	if resNoSub.CanExecute {
		t.Fatalf("saat AllowSubstitute=false dan stok kurang, CanExecute harus false")
	}
}
