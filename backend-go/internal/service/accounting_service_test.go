package service

import (
	"context"
	"errors"
	"testing"

	"syspro-pos/backend/internal/domain"
)

type stubAccountingEndbookRepo struct {
	domain.AccountingRepository
	lastCloseIn domain.AccPeriodCloseInput
}

func (s *stubAccountingEndbookRepo) GetPeriodCloseReadiness(_ context.Context, _ *int64, periodID int64) (*domain.AccPeriodCloseReadiness, error) {
	return &domain.AccPeriodCloseReadiness{
		PeriodID:   periodID,
		PeriodCode: "2026-12",
		IsReady:    true,
	}, nil
}

func (s *stubAccountingEndbookRepo) ExecutePeriodClose(_ context.Context, _ *int64, periodID int64, in domain.AccPeriodCloseInput, _ string) (*domain.AccPeriodCloseResult, error) {
	s.lastCloseIn = in
	return &domain.AccPeriodCloseResult{
		Period: domain.AccPeriod{PeriodID: periodID, PeriodCode: "2026-12", Status: "CLOSED"},
	}, nil
}

func TestAccountingService_EndbookGuardrails(t *testing.T) {
	repo := &stubAccountingEndbookRepo{}
	svc := NewAccountingService(repo)

	roleCashier := int64(2)
	roleAdmin := int64(1)
	roleDev := int64(99)

	cashier := &domain.AuthClaims{UserID: 2, UserName: "kasir1", RoleID: &roleCashier}
	admin := &domain.AuthClaims{UserID: 1, UserName: "admin", RoleID: &roleAdmin}
	dev := &domain.AuthClaims{UserID: 99, UserName: "dev", RoleID: &roleDev}

	// 1. Kasir (role_id = 2) ditolak mutlak
	if _, err := svc.GetPeriodCloseReadiness(context.Background(), cashier, 1); !errors.Is(err, domain.ErrForbidden) {
		t.Fatalf("expected ErrForbidden for cashier readiness check, got %v", err)
	}
	if _, err := svc.ExecutePeriodClose(context.Background(), cashier, 1, domain.AccPeriodCloseInput{}); !errors.Is(err, domain.ErrForbidden) {
		t.Fatalf("expected ErrForbidden for cashier period close, got %v", err)
	}

	// 2. Admin biasa (role_id = 1) tidak boleh bypass ForceIgnorePending
	if _, err := svc.ExecutePeriodClose(context.Background(), admin, 1, domain.AccPeriodCloseInput{
		GenerateClosingJournal: true,
		CarryForwardBalances:   true,
		ForceIgnorePending:     true,
	}); !errors.Is(err, domain.ErrForbidden) {
		t.Fatalf("expected ErrForbidden when non-developer uses ForceIgnorePending, got %v", err)
	}

	// 3. Reopen (OPEN) tanpa alasan audit ditolak
	if _, err := svc.UpdatePeriodStatus(context.Background(), admin, 1, domain.AccPeriodStatusInput{
		Status: "OPEN",
		Reason: "   ",
	}); !errors.Is(err, domain.ErrInvalidInput) {
		t.Fatalf("expected ErrInvalidInput when reopening period without reason, got %v", err)
	}

	// 4. Admin normal & Developer bypass berjalan sukses
	res, err := svc.ExecutePeriodClose(context.Background(), admin, 12, domain.AccPeriodCloseInput{
		GenerateClosingJournal: true,
		CarryForwardBalances:   true,
	})
	if err != nil || res == nil || res.Period.Status != "CLOSED" {
		t.Fatalf("expected normal admin Endbook close to succeed, got res=%v err=%v", res, err)
	}
	if _, err := svc.ExecutePeriodClose(context.Background(), dev, 12, domain.AccPeriodCloseInput{
		GenerateClosingJournal: true,
		CarryForwardBalances:   true,
		ForceIgnorePending:     true,
	}); err != nil {
		t.Fatalf("expected developer ForceIgnorePending to succeed, got %v", err)
	}
}
