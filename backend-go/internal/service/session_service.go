package service

import (
	"context"
	"errors"
	"fmt"
	"math"
	"strings"

	"syspro-pos/backend/internal/domain"
)

type OpenSessionInput struct {
	KodeCabang           string
	ModalAwal            float64
	OpeningDenominations []domain.ShiftDenomination
}

type CloseSessionInput struct {
	IDSesi                int64
	KodeCabang            string
	TotalUangFisik        float64
	ClosingDenominations  []domain.ShiftDenomination
	VarianceReason        string
	SupervisorPIN         string
	RetainedFloat         float64
	ForceIgnoreHeld       bool
	NonCashReconciliation []domain.NonCashReconciliationItem
}

type ShiftCashFlowInput struct {
	IDSesi         int64   `json:"id_sesi"`
	KodeCabang     string  `json:"kode_cabang"`
	JenisTransaksi string  `json:"jenis_transaksi" binding:"required"` // MASUK | KELUAR
	Kategori       string  `json:"kategori"`
	Jumlah         float64 `json:"jumlah" binding:"required,gt=0"`
	Keterangan     string  `json:"keterangan"`
	IsSafeDrop     bool    `json:"is_safe_drop"`
	SupervisorPIN  string  `json:"supervisor_pin"`
}

type ShiftCashFlowProvider interface {
	RecordCashFlow(ctx context.Context, sessionID int64, kodeCabang, jenis, kategori string, jumlah float64, keterangan string) (*domain.ShiftCashFlowRow, error)
	GetShiftSummary(ctx context.Context, session *domain.CashierSession) (*domain.ShiftSummaryResult, error)
}

type ShiftERPProvider interface {
	OpenSessionWithDenominations(ctx context.Context, userID int64, kodeCabang string, modalAwal float64, denoms []domain.ShiftDenomination) (*domain.CashierSession, error)
	CloseSessionWithOptions(ctx context.Context, sessionID int64, actorUserID int64, actorUserName string, canOverrideOwner bool, opts domain.ShiftCloseOptions) (*domain.CloseSessionResult, error)
	GetShiftSummaryForActor(ctx context.Context, session *domain.CashierSession, canViewSystemAmounts bool) (*domain.ShiftSummaryResult, error)
}

type ShiftGlobalPolicyProvider interface {
	IsRequireShiftOpen(ctx context.Context) bool
}

type ShiftOpeningContextProvider interface {
	GetOpeningHandoverContext(ctx context.Context, kodeCabang string) (suggestedFloat float64, lastClosed *domain.LastClosedShiftInfo, todayEODLocked bool)
}
type SessionService struct {
	sessionRepo domain.SessionRepository
	outletRepo  domain.OutletRepository
}

func NewSessionService(sessionRepo domain.SessionRepository, outletRepo domain.OutletRepository) *SessionService {
	return &SessionService{
		sessionRepo: sessionRepo,
		outletRepo:  outletRepo,
	}
}

func (s *SessionService) GetActiveSession(
	ctx context.Context,
	userID int64,
	kodeCabang string,
	outletID *int64,
) (*domain.ActiveSessionInfo, error) {
	branchCode := strings.TrimSpace(kodeCabang)
	if branchCode == "" && (outletID == nil || *outletID <= 0) {
		return nil, fmt.Errorf("%w: kode_cabang or outlet_id is required", domain.ErrInvalidInput)
	}

	useSesiKasir := false
	outlet, err := s.outletRepo.FindByCodeOrID(ctx, branchCode, outletID)
	if err != nil && !errors.Is(err, domain.ErrNotFound) {
		return nil, err
	}
	if outlet != nil {
		useSesiKasir = outlet.UseSesiKasir
		if branchCode == "" {
			branchCode = outlet.OutletCode
		}
	}

	if !useSesiKasir {
		if polProv, ok := s.sessionRepo.(ShiftGlobalPolicyProvider); ok && polProv.IsRequireShiftOpen(ctx) {
			useSesiKasir = true
		}
	}
	if branchCode == "" {
		return nil, fmt.Errorf("%w: unable to resolve kode_cabang", domain.ErrNotFound)
	}

	var suggestedFloat float64
	var lastClosed *domain.LastClosedShiftInfo
	var todayEODLocked bool
	if hcProv, ok := s.sessionRepo.(ShiftOpeningContextProvider); ok {
		suggestedFloat, lastClosed, todayEODLocked = hcProv.GetOpeningHandoverContext(ctx, branchCode)
	}

	session, err := s.sessionRepo.FindActiveSession(ctx, userID, branchCode)
	if err != nil {
		if errors.Is(err, domain.ErrNotFound) {
			return &domain.ActiveSessionInfo{
				KodeCabang:            branchCode,
				UseSesiKasir:          useSesiKasir,
				MustOpenSession:       useSesiKasir,
				HasActiveSession:      false,
				TodayEODLocked:        todayEODLocked,
				SuggestedOpeningFloat: suggestedFloat,
				LastClosedShift:       lastClosed,
				Session:               nil,
			}, nil
		}
		return nil, err
	}

	return &domain.ActiveSessionInfo{
		KodeCabang:            branchCode,
		UseSesiKasir:          useSesiKasir,
		MustOpenSession:       false,
		HasActiveSession:      true,
		TodayEODLocked:        todayEODLocked,
		SuggestedOpeningFloat: suggestedFloat,
		LastClosedShift:       lastClosed,
		Session:               session,
	}, nil
}

func (s *SessionService) OpenSession(ctx context.Context, userID int64, input OpenSessionInput) (*domain.CashierSession, error) {
	branchCode := strings.TrimSpace(input.KodeCabang)
	if branchCode == "" {
		return nil, fmt.Errorf("%w: kode_cabang is required", domain.ErrInvalidInput)
	}
	if input.ModalAwal < 0 || math.IsNaN(input.ModalAwal) || math.IsInf(input.ModalAwal, 0) {
		return nil, fmt.Errorf("%w: modal_awal cannot be negative", domain.ErrInvalidInput)
	}

	if prov, ok := s.sessionRepo.(ShiftERPProvider); ok {
		return prov.OpenSessionWithDenominations(ctx, userID, branchCode, input.ModalAwal, input.OpeningDenominations)
	}
	return s.sessionRepo.OpenSession(ctx, userID, branchCode, input.ModalAwal)
}

func (s *SessionService) CloseSession(
	ctx context.Context,
	sessionID int64,
	actor *domain.AuthClaims,
	input CloseSessionInput,
) (*domain.CloseSessionResult, error) {
	if actor == nil {
		return nil, domain.ErrForbidden
	}
	if input.TotalUangFisik < 0 || math.IsNaN(input.TotalUangFisik) || math.IsInf(input.TotalUangFisik, 0) {
		return nil, fmt.Errorf("%w: total_uang_fisik cannot be negative", domain.ErrInvalidInput)
	}
	if input.RetainedFloat < 0 || math.IsNaN(input.RetainedFloat) || math.IsInf(input.RetainedFloat, 0) {
		return nil, fmt.Errorf("%w: retained_float cannot be negative", domain.ErrInvalidInput)
	}

	targetID := sessionID
	if targetID <= 0 {
		targetID = input.IDSesi
	}

	if targetID <= 0 && strings.TrimSpace(input.KodeCabang) != "" {
		active, err := s.sessionRepo.FindActiveSession(ctx, actor.UserID, input.KodeCabang)
		if err != nil {
			return nil, err
		}
		targetID = active.IDSesi
	}

	if targetID <= 0 {
		return nil, fmt.Errorf("%w: valid session id or kode_cabang is required", domain.ErrInvalidInput)
	}

	canOverrideOwner := actor.IsSuperAdmin ||
		actor.HasPermission(domain.PermManageUsers) ||
		actor.HasPermission(domain.PermEditTransaction)

	if prov, ok := s.sessionRepo.(ShiftERPProvider); ok {
		return prov.CloseSessionWithOptions(ctx, targetID, actor.UserID, actor.UserName, canOverrideOwner, domain.ShiftCloseOptions{
			TotalUangFisik:        input.TotalUangFisik,
			ClosingDenominations:  input.ClosingDenominations,
			VarianceReason:        input.VarianceReason,
			SupervisorPIN:         input.SupervisorPIN,
			RetainedFloat:         input.RetainedFloat,
			ForceIgnoreHeld:       input.ForceIgnoreHeld,
			NonCashReconciliation: input.NonCashReconciliation,
		})
	}
	return s.sessionRepo.CloseSession(ctx, targetID, actor.UserID, actor.UserName, canOverrideOwner, input.TotalUangFisik)
}

func (s *SessionService) GetShiftSummary(ctx context.Context, userID int64, kodeCabang string) (*domain.ShiftSummaryResult, error) {
	return s.GetShiftSummaryWithBlindPolicy(ctx, userID, kodeCabang, true)
}

func (s *SessionService) GetShiftSummaryWithBlindPolicy(
	ctx context.Context,
	userID int64,
	kodeCabang string,
	canViewSystemAmounts bool,
) (*domain.ShiftSummaryResult, error) {
	session, err := s.sessionRepo.FindActiveSession(ctx, userID, kodeCabang)
	if err != nil {
		if errors.Is(err, domain.ErrNotFound) {
			return &domain.ShiftSummaryResult{
				PaymentBreakdown: []domain.ShiftPaymentSummary{},
				CashFlows:        []domain.ShiftCashFlowRow{},
			}, nil
		}
		return nil, err
	}
	if prov, ok := s.sessionRepo.(ShiftERPProvider); ok {
		return prov.GetShiftSummaryForActor(ctx, session, canViewSystemAmounts)
	}
	if prov, ok := s.sessionRepo.(ShiftCashFlowProvider); ok {
		return prov.GetShiftSummary(ctx, session)
	}
	return &domain.ShiftSummaryResult{
		Session:          session,
		ExpectedCash:     session.ModalAwal + session.TotalPenjualanSistem,
		PaymentBreakdown: []domain.ShiftPaymentSummary{},
		CashFlows:        []domain.ShiftCashFlowRow{},
	}, nil
}

func (s *SessionService) RecordCashFlow(ctx context.Context, userID int64, input ShiftCashFlowInput) (*domain.ShiftCashFlowRow, error) {
	prov, ok := s.sessionRepo.(ShiftCashFlowProvider)
	if !ok {
		return nil, fmt.Errorf("%w: cash flow recording not supported", domain.ErrInvalidInput)
	}

	branch := strings.TrimSpace(input.KodeCabang)
	if branch == "" {
		return nil, fmt.Errorf("%w: kode_cabang wajib diisi", domain.ErrInvalidInput)
	}

	jenis := strings.ToUpper(strings.TrimSpace(input.JenisTransaksi))
	if jenis != "MASUK" && jenis != "KELUAR" {
		return nil, fmt.Errorf("%w: jenis_transaksi harus MASUK atau KELUAR", domain.ErrInvalidInput)
	}
	if input.Jumlah <= 0 || math.IsNaN(input.Jumlah) || math.IsInf(input.Jumlah, 0) {
		return nil, fmt.Errorf("%w: jumlah arus kas harus lebih besar dari 0", domain.ErrInvalidInput)
	}

	targetID := input.IDSesi
	if targetID <= 0 {
		active, err := s.sessionRepo.FindActiveSession(ctx, userID, branch)
		if err != nil {
			return nil, fmt.Errorf("%w: tidak ada sesi kasir aktif untuk mencatat kas masuk/keluar", domain.ErrNotFound)
		}
		if active != nil {
			targetID = active.IDSesi
		}
	}
	if targetID <= 0 {
		return nil, fmt.Errorf("%w: id_sesi aktif wajib tersedia", domain.ErrInvalidInput)
	}

	return prov.RecordCashFlow(ctx, targetID, branch, jenis, strings.TrimSpace(input.Kategori), input.Jumlah, strings.TrimSpace(input.Keterangan))
}
