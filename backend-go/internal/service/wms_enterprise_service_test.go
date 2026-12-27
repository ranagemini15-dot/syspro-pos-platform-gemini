package service

import (
	"context"
	"errors"
	"testing"
	"time"

	"syspro-pos/backend/internal/domain"
)

func TestComputeATP(t *testing.T) {
	if got := ComputeATP(100, 35.5); got != 64.5 {
		t.Fatalf("expected 64.5, got %v", got)
	}
	if got := ComputeATP(10, 25); got != 0 {
		t.Fatalf("expected ATP clamped at 0, got %v", got)
	}
}

func TestPlanPickAllocation_FEFOvsFIFO(t *testing.T) {
	t1 := time.Date(2026, 1, 10, 0, 0, 0, 0, time.UTC)
	t2 := time.Date(2026, 2, 10, 0, 0, 0, 0, time.UTC)
	t3 := time.Date(2026, 3, 10, 0, 0, 0, 0, time.UTC)
	lots := []domain.WMSStockLot{
		{LotID: 1, KodeProduk: "SKU-1", BatchNo: "B-OLD-LONG", ExpiryDate: "2028-01-01", QCStatus: "AVAILABLE", QtyOnHand: 10, QtyReserved: 2, ReceivedAt: t1},
		{LotID: 2, KodeProduk: "SKU-1", BatchNo: "B-NEW-SOON", ExpiryDate: "2027-01-15", QCStatus: "AVAILABLE", QtyOnHand: 6, QtyReserved: 0, ReceivedAt: t2},
		{LotID: 3, KodeProduk: "SKU-1", BatchNo: "B-QUAR", ExpiryDate: "2026-12-30", QCStatus: "QUARANTINE", QtyOnHand: 50, QtyReserved: 0, ReceivedAt: t1},
		{LotID: 4, KodeProduk: "SKU-1", BatchNo: "B-NOEXP", ExpiryDate: "", QCStatus: "AVAILABLE", QtyOnHand: 5, QtyReserved: 0, ReceivedAt: t3},
	}

	// FEFO must pick B-NEW-SOON (6) then B-OLD-LONG (4), ignoring QUARANTINE
	fefoItems, shortFEFO := PlanPickAllocation("FEFO", 10, lots)
	if shortFEFO != 0 {
		t.Fatalf("expected no shortage, got %v", shortFEFO)
	}
	if len(fefoItems) != 2 || fefoItems[0].BatchNo != "B-NEW-SOON" || fefoItems[0].QtyRequested != 6 || fefoItems[1].BatchNo != "B-OLD-LONG" || fefoItems[1].QtyRequested != 4 {
		t.Fatalf("unexpected FEFO allocation: %+v", fefoItems)
	}

	// FIFO must pick B-OLD-LONG (8 available) then B-NEW-SOON (6) and leave shortage (20 - 8 - 6 - 5 = 1)
	fifoItems, shortFIFO := PlanPickAllocation("FIFO", 20, lots)
	if shortFIFO != 1 {
		t.Fatalf("expected shortage 1, got %v", shortFIFO)
	}
	if len(fifoItems) != 3 || fifoItems[0].BatchNo != "B-OLD-LONG" || fifoItems[0].QtyRequested != 8 {
		t.Fatalf("unexpected FIFO allocation: %+v", fifoItems)
	}
}

func TestComputeReplenishmentSuggestion(t *testing.T) {
	if needs, qty := ComputeReplenishmentSuggestion(50, 20, 100, 30); needs || qty != 0 {
		t.Fatalf("expected no reorder when ATP >= min, got needs=%v qty=%v", needs, qty)
	}
	if needs, qty := ComputeReplenishmentSuggestion(12, 20, 100, 30); !needs || qty != 88 {
		t.Fatalf("expected reorder 88 (deficit to max), got needs=%v qty=%v", needs, qty)
	}
	if needs, qty := ComputeReplenishmentSuggestion(15, 20, 40, 50); !needs || qty != 50 {
		t.Fatalf("expected reorder 50 (fixed reorder > deficit), got needs=%v qty=%v", needs, qty)
	}
}

func TestWMSEnterpriseService_Validations(t *testing.T) {
	svc := NewWMSEnterpriseService(nil)
	if _, err := svc.CreateBinMove(context.Background(), domain.WMSBinMoveCreateInput{
		WarehouseID: 1, KodeProduk: "SKU-1", FromLocationID: 5, ToLocationID: 5, Qty: 2,
	}, "admin"); !errors.Is(err, domain.ErrInvalidInput) {
		t.Fatalf("expected ErrInvalidInput for same bin, got %v", err)
	}
	if _, err := svc.CreatePickWave(context.Background(), domain.WMSPickWaveCreateInput{
		WarehouseID: 1, Strategy: "LIFO", Items: []domain.WMSPickWaveLineInput{{KodeProduk: "SKU-1", QtyRequested: 1}},
	}, "admin"); !errors.Is(err, domain.ErrInvalidInput) {
		t.Fatalf("expected ErrInvalidInput for invalid strategy, got %v", err)
	}
	if _, err := svc.UpsertReplenishmentRule(context.Background(), domain.WMSReplenishmentRuleInput{
		WarehouseID: 1, KodeProduk: "SKU-1", MinQty: 20, MaxQty: 10,
	}, "admin"); !errors.Is(err, domain.ErrInvalidInput) {
		t.Fatalf("expected ErrInvalidInput when max < min, got %v", err)
	}
}
