package service

import (
	"testing"

	"syspro-pos/backend/internal/domain"
)

func TestComputePrintEstimate(t *testing.T) {
	res, err := ComputePrintEstimate(1000, 25, []domain.PrintEstimateCompInput{
		{
			CompType: "ISI", CompName: "Isi HVS 70gr", Pages: 160, ImpositionUp: 16,
			ColorsFront: 1, ColorsBack: 1, InsheetPct: 5,
			PaperUnitPrice: 1000, PlateUnitCost: 50000, MachineBOPBTKL: 2000000,
		},
		{
			CompType: "COVER", CompName: "Cover AC 260gr", Pages: 0, ImpositionUp: 4,
			ColorsFront: 4, ColorsBack: 0, InsheetPct: 10,
			PaperUnitPrice: 3000, PlateUnitCost: 50000,
		},
		{
			CompType: "FINISHING", CompName: "Laminasi & Lem Panas",
			FinishingCost: 1500000,
		},
	})
	if err != nil {
		t.Fatalf("unexpected error: %v", err)
	}
	// ISI: base = (1000*160)/(16*2) = 5000; +5% = 5250 plano * 1000 = 5,250,000; forms = ceil(160/32)=5 * 2 = 10 plates * 50000 = 500,000
	if res.Components[0].PlanoSheets != 5250 || res.Components[0].PlateQty != 10 {
		t.Fatalf("ISI mismatch: plano=%.0f plate=%d", res.Components[0].PlanoSheets, res.Components[0].PlateQty)
	}
	// COVER: base = 1000/4 = 250; +10% = 275 * 3000 = 825,000; plates = 1*4 = 4 * 50000 = 200,000
	if res.Components[1].PlanoSheets != 275 || res.Components[1].PlateQty != 4 {
		t.Fatalf("COVER mismatch: plano=%.0f plate=%d", res.Components[1].PlanoSheets, res.Components[1].PlateQty)
	}
	// Total: mat 6,075,000 + plate 700,000 + labor 2,000,000 + fin 1,500,000 = 10,275,000 -> hpp/copy 10,275 -> +25% = 12,843.75
	if res.TotalHPP != 10275000 || res.HPPPerCopy != 10275 || res.SuggestedPricePerCopy != 12843.75 {
		t.Fatalf("totals mismatch: total=%.2f copy=%.2f price=%.2f", res.TotalHPP, res.HPPPerCopy, res.SuggestedPricePerCopy)
	}
}
