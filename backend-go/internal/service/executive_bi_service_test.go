package service

import (
	"context"
	"errors"
	"testing"

	"syspro-pos/backend/internal/domain"
)

func TestEvaluatePOSATP(t *testing.T) {
	// Authoritative WMS lot overrides stale POS stock
	atp, ok := EvaluatePOSATP(5, 20, 10, 6, true)
	if atp != 4 || ok {
		t.Fatalf("expected effective ATP=4 and canFulfill=false, got atp=%v ok=%v", atp, ok)
	}
	// Falls back to POS stock when no WMS lot exists
	atp2, ok2 := EvaluatePOSATP(5, 8, 0, 0, false)
	if atp2 != 8 || !ok2 {
		t.Fatalf("expected fallback ATP=8 and canFulfill=true, got atp=%v ok=%v", atp2, ok2)
	}
}

func TestComputeB2BShareAndAlerts(t *testing.T) {
	if pct := ComputeB2BSharePct(750000, 250000); pct != 25 {
		t.Fatalf("expected 25%% B2B share, got %v", pct)
	}
	if pct := ComputeB2BSharePct(0, 0); pct != 0 {
		t.Fatalf("expected 0%% for zero total, got %v", pct)
	}
	alerts := BuildExecutiveAlerts(domain.ExecutiveBIOverview{
		OverdueARAmount:      5000000,
		ExpiringLots30d:      3,
		POSWMSDriftCount:     2,
		PendingApprovals:     4,
		UnreconciledBankLine: 7,
	})
	if len(alerts) != 5 {
		t.Fatalf("expected 5 alerts, got %d: %+v", len(alerts), alerts)
	}
	if alerts[0].Severity != "CRITICAL" || alerts[0].Code != "AR_OVERDUE" {
		t.Fatalf("expected CRITICAL AR_OVERDUE first, got %+v", alerts[0])
	}
}

func TestExecutiveBIService_Validations(t *testing.T) {
	svc := NewExecutiveBIService(nil)
	if _, err := svc.RunPOSATPSync(context.Background(), domain.POSATPSyncRunInput{WarehouseID: 0}, "admin"); !errors.Is(err, domain.ErrInvalidInput) {
		t.Fatalf("expected ErrInvalidInput for missing warehouse_id, got %v", err)
	}
	if _, err := svc.RunPOSATPSync(context.Background(), domain.POSATPSyncRunInput{WarehouseID: 1, SyncMode: "BAD"}, "admin"); !errors.Is(err, domain.ErrInvalidInput) {
		t.Fatalf("expected ErrInvalidInput for invalid sync_mode, got %v", err)
	}
}
