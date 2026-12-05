package service

import (
	"context"
	"fmt"
	"math"
	"strings"

	"syspro-pos/backend/internal/domain"
)

type ShiftPaket2Provider interface {
	RecordCashFlowWithAuth(
		ctx context.Context,
		sessionID int64,
		kodeCabang, jenis, kategori string,
		jumlah float64,
		keterangan string,
		isSafeDrop bool,
		supervisorPIN string,
		actorUserName string,
		canOverrideOwner bool,
	) (*domain.ShiftCashFlowRow, error)
	ListShiftMonitor(ctx context.Context, startDate, endDate, kodeCabang, status string) (*domain.ShiftMonitorListResult, error)
	ForceCloseShift(ctx context.Context, sessionID int64, actorUserName string, physicalCash, retainedFloat float64, reason string) (*domain.CloseSessionResult, error)
	GetStoreEODPreview(ctx context.Context, kodeCabang, businessDate string) (*domain.StoreEODPreview, error)
	FinalizeStoreEOD(ctx context.Context, kodeCabang, businessDate, notes, actorUserName string) (*domain.StoreEODClosingRow, error)
	ListStoreEODHistory(ctx context.Context, startDate, endDate, kodeCabang string) ([]domain.StoreEODClosingRow, error)
}

func (s *SessionService) RecordCashFlowWithActor(
	ctx context.Context,
	actor *domain.AuthClaims,
	input ShiftCashFlowInput,
) (*domain.ShiftCashFlowRow, error) {
	if actor == nil {
		return nil, domain.ErrForbidden
	}
	branch := strings.TrimSpace(input.KodeCabang)
	if branch == "" {
		return nil, fmt.Errorf("%w: kode_cabang wajib diisi", domain.ErrInvalidInput)
	}
	jenis := strings.ToUpper(strings.TrimSpace(input.JenisTransaksi))
	if input.IsSafeDrop {
		jenis = "KELUAR"
	}
	if jenis != "MASUK" && jenis != "KELUAR" {
		return nil, fmt.Errorf("%w: jenis_transaksi harus MASUK atau KELUAR", domain.ErrInvalidInput)
	}
	if input.Jumlah <= 0 || math.IsNaN(input.Jumlah) || math.IsInf(input.Jumlah, 0) {
		return nil, fmt.Errorf("%w: jumlah arus kas harus lebih besar dari 0", domain.ErrInvalidInput)
	}

	canOverride := actor.IsSuperAdmin ||
		(actor.RoleID != nil && (*actor.RoleID == domain.RoleIDAdmin || *actor.RoleID == domain.RoleIDDeveloper)) ||
		actor.HasPermission(domain.PermManageUsers) ||
		actor.HasPermission(domain.PermEditTransaction)

	targetID := input.IDSesi
	if targetID <= 0 || !canOverride {
		active, err := s.sessionRepo.FindActiveSession(ctx, actor.UserID, branch)
		if err != nil {
			return nil, fmt.Errorf("%w: tidak ada sesi kasir aktif untuk mencatat kas masuk/keluar/safe drop", domain.ErrNotFound)
		}
		if active != nil {
			if targetID > 0 && targetID != active.IDSesi {
				return nil, fmt.Errorf("%w: kasir hanya dapat mencatat arus kas pada sesi miliknya sendiri", domain.ErrForbidden)
			}
			targetID = active.IDSesi
		}
	}
	if targetID <= 0 {
		return nil, fmt.Errorf("%w: id_sesi aktif wajib tersedia", domain.ErrInvalidInput)
	}

	if prov, ok := s.sessionRepo.(ShiftPaket2Provider); ok {
		return prov.RecordCashFlowWithAuth(
			ctx, targetID, branch, jenis,
			strings.TrimSpace(input.Kategori), input.Jumlah, strings.TrimSpace(input.Keterangan),
			input.IsSafeDrop, strings.TrimSpace(input.SupervisorPIN), actor.UserName, canOverride,
		)
	}
	return s.RecordCashFlow(ctx, actor.UserID, input)
}

func (s *SessionService) ListShiftMonitor(ctx context.Context, startDate, endDate, kodeCabang, status string) (*domain.ShiftMonitorListResult, error) {
	prov, ok := s.sessionRepo.(ShiftPaket2Provider)
	if !ok {
		return nil, fmt.Errorf("%w: monitor shift tidak tersedia", domain.ErrInvalidInput)
	}
	return prov.ListShiftMonitor(ctx, startDate, endDate, kodeCabang, status)
}

func (s *SessionService) ForceCloseShift(ctx context.Context, sessionID int64, actor *domain.AuthClaims, input domain.ForceCloseShiftInput) (*domain.CloseSessionResult, error) {
	if actor == nil {
		return nil, domain.ErrForbidden
	}
	if sessionID <= 0 {
		return nil, fmt.Errorf("%w: id_sesi tidak valid", domain.ErrInvalidInput)
	}
	if input.TotalUangFisik < 0 || math.IsNaN(input.TotalUangFisik) || math.IsInf(input.TotalUangFisik, 0) {
		return nil, fmt.Errorf("%w: total_uang_fisik tidak boleh negatif", domain.ErrInvalidInput)
	}
	prov, ok := s.sessionRepo.(ShiftPaket2Provider)
	if !ok {
		return nil, fmt.Errorf("%w: force close tidak tersedia", domain.ErrInvalidInput)
	}
	return prov.ForceCloseShift(ctx, sessionID, actor.UserName, input.TotalUangFisik, input.RetainedFloat, input.Reason)
}

func (s *SessionService) GetStoreEODPreview(ctx context.Context, kodeCabang, businessDate string) (*domain.StoreEODPreview, error) {
	prov, ok := s.sessionRepo.(ShiftPaket2Provider)
	if !ok {
		return nil, fmt.Errorf("%w: EOD preview tidak tersedia", domain.ErrInvalidInput)
	}
	return prov.GetStoreEODPreview(ctx, kodeCabang, businessDate)
}

func (s *SessionService) FinalizeStoreEOD(ctx context.Context, actor *domain.AuthClaims, input domain.StoreEODFinalizeInput) (*domain.StoreEODClosingRow, error) {
	if actor == nil {
		return nil, domain.ErrForbidden
	}
	prov, ok := s.sessionRepo.(ShiftPaket2Provider)
	if !ok {
		return nil, fmt.Errorf("%w: EOD finalize tidak tersedia", domain.ErrInvalidInput)
	}
	return prov.FinalizeStoreEOD(ctx, input.KodeCabang, input.BusinessDate, input.Notes, actor.UserName)
}

func (s *SessionService) ListStoreEODHistory(ctx context.Context, startDate, endDate, kodeCabang string) ([]domain.StoreEODClosingRow, error) {
	prov, ok := s.sessionRepo.(ShiftPaket2Provider)
	if !ok {
		return nil, fmt.Errorf("%w: EOD history tidak tersedia", domain.ErrInvalidInput)
	}
	return prov.ListStoreEODHistory(ctx, startDate, endDate, kodeCabang)
}
