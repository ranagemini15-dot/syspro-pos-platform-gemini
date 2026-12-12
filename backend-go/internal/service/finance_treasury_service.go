package service

import (
	"context"
	"strings"

	"syspro-pos/backend/internal/domain"
)

func (s *AccountingService) ListCurrencies(ctx context.Context, claims *domain.AuthClaims, includeInactive bool) ([]domain.FinCurrency, error) {
	if err := accGuardNonCashier(claims); err != nil {
		return nil, err
	}
	return s.repo.ListCurrencies(ctx, includeInactive)
}

func (s *AccountingService) UpsertCurrency(ctx context.Context, claims *domain.AuthClaims, in domain.FinCurrencyUpsertInput) (*domain.FinCurrency, error) {
	if err := accGuardNonCashier(claims); err != nil {
		return nil, err
	}
	return s.repo.UpsertCurrency(ctx, in)
}

func (s *AccountingService) ListExchangeRates(ctx context.Context, claims *domain.AuthClaims, entityID int64, fromCurrency, rateType string, limit int) ([]domain.FinExchangeRate, error) {
	if err := accGuardNonCashier(claims); err != nil {
		return nil, err
	}
	return s.repo.ListExchangeRates(ctx, accResolveTenantScope(claims), entityID, fromCurrency, rateType, limit)
}

func (s *AccountingService) UpsertExchangeRate(ctx context.Context, claims *domain.AuthClaims, in domain.FinExchangeRateUpsertInput) (*domain.FinExchangeRate, error) {
	if err := accGuardNonCashier(claims); err != nil {
		return nil, err
	}
	return s.repo.UpsertExchangeRate(ctx, accResolveTenantScope(claims), in, accActorName(claims))
}

func (s *AccountingService) ResolveExchangeRate(ctx context.Context, claims *domain.AuthClaims, entityID int64, fromCurrency, rateType, targetDate string) (*domain.FinResolvedRate, error) {
	if err := accGuardNonCashier(claims); err != nil {
		return nil, err
	}
	return s.repo.ResolveExchangeRate(ctx, accResolveTenantScope(claims), entityID, fromCurrency, rateType, targetDate)
}

func (s *AccountingService) GetCashBankPositions(ctx context.Context, claims *domain.AuthClaims, entityID int64, asOfDate string) ([]domain.FinCashPosition, error) {
	if err := accGuardNonCashier(claims); err != nil {
		return nil, err
	}
	return s.repo.GetCashBankPositions(ctx, accResolveTenantScope(claims), entityID, asOfDate)
}

func (s *AccountingService) ListCashVouchers(ctx context.Context, claims *domain.AuthClaims, f domain.FinCashVoucherFilter) ([]domain.FinCashVoucher, error) {
	if err := accGuardNonCashier(claims); err != nil {
		return nil, err
	}
	f.TenantID = accResolveTenantScope(claims)
	f.VoucherType = strings.TrimSpace(f.VoucherType)
	f.Status = strings.TrimSpace(f.Status)
	return s.repo.ListCashVouchers(ctx, f)
}

func (s *AccountingService) GetCashVoucherByID(ctx context.Context, claims *domain.AuthClaims, voucherID int64) (*domain.FinCashVoucher, error) {
	if err := accGuardNonCashier(claims); err != nil {
		return nil, err
	}
	return s.repo.GetCashVoucherByID(ctx, accResolveTenantScope(claims), voucherID)
}

func (s *AccountingService) CreateCashVoucher(ctx context.Context, claims *domain.AuthClaims, in domain.FinCashVoucherCreateInput) (*domain.FinCashVoucher, error) {
	if err := accGuardNonCashier(claims); err != nil {
		return nil, err
	}
	return s.repo.CreateCashVoucher(ctx, accResolveTenantScope(claims), in, accActorName(claims))
}

func (s *AccountingService) PostCashVoucher(ctx context.Context, claims *domain.AuthClaims, voucherID int64) (*domain.FinCashVoucher, error) {
	if err := accGuardNonCashier(claims); err != nil {
		return nil, err
	}
	return s.repo.PostCashVoucher(ctx, accResolveTenantScope(claims), voucherID, accActorName(claims))
}

func (s *AccountingService) VoidCashVoucher(ctx context.Context, claims *domain.AuthClaims, voucherID int64, in domain.FinCashVoucherVoidInput) (*domain.FinCashVoucher, error) {
	if err := accGuardNonCashier(claims); err != nil {
		return nil, err
	}
	return s.repo.VoidCashVoucher(ctx, accResolveTenantScope(claims), voucherID, in, accActorName(claims))
}
