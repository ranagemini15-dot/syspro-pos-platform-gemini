package service

import (
	"context"

	"syspro-pos/backend/internal/domain"
)

func (s *AccountingService) ListProductLines(ctx context.Context, claims *domain.AuthClaims, entityID int64, includeInactive bool) ([]domain.AccProductLine, error) {
	if err := accGuardNonCashier(claims); err != nil {
		return nil, err
	}
	return s.repo.ListProductLines(ctx, accResolveTenantScope(claims), entityID, includeInactive)
}

func (s *AccountingService) UpsertProductLine(ctx context.Context, claims *domain.AuthClaims, in domain.AccProductLineUpsertInput) (*domain.AccProductLine, error) {
	if err := accGuardNonCashier(claims); err != nil {
		return nil, err
	}
	return s.repo.UpsertProductLine(ctx, accResolveTenantScope(claims), in, accActorName(claims))
}

func (s *AccountingService) BulkAssignProductLine(ctx context.Context, claims *domain.AuthClaims, in domain.AccProductLineBulkAssignInput) (*domain.AccProductLineBulkAssignResult, error) {
	if err := accGuardNonCashier(claims); err != nil {
		return nil, err
	}
	return s.repo.BulkAssignProductLine(ctx, accResolveTenantScope(claims), in, accActorName(claims))
}
