package service

import (
	"context"

	"syspro-pos/backend/internal/domain"
)

func (s *AccountingService) GetScopedOrgHierarchy(
	ctx context.Context,
	claims *domain.AuthClaims,
) (*domain.ScopedOrgHierarchyResponse, error) {
	if err := accGuardNonCashier(claims); err != nil {
		return nil, err
	}
	return s.repo.GetScopedOrgHierarchy(ctx, claims)
}

func (s *AccountingService) GetFinancialScopeDrilldown(
	ctx context.Context,
	claims *domain.AuthClaims,
	req domain.AccScopeDrilldownRequest,
) (*domain.AccScopeDrilldownResponse, error) {
	if err := accGuardNonCashier(claims); err != nil {
		return nil, err
	}
	req.StartDate, req.EndDate = accDefaultDateRange(req.StartDate, req.EndDate)
	if req.AsOfDate == "" {
		req.AsOfDate = req.EndDate
	}
	return s.repo.GetFinancialScopeDrilldown(ctx, claims, req)
}
