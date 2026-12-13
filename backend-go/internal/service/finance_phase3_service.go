package service

import (
	"context"

	"syspro-pos/backend/internal/domain"
)

func (s *AccountingService) ListFixedAssets(ctx context.Context, claims *domain.AuthClaims, f domain.AccFixedAssetFilter) ([]domain.AccFixedAsset, error) {
	if err := accGuardNonCashier(claims); err != nil {
		return nil, err
	}
	f.TenantID = accResolveTenantScope(claims)
	return s.repo.ListFixedAssets(ctx, f)
}

func (s *AccountingService) GetFixedAssetByID(ctx context.Context, claims *domain.AuthClaims, assetID int64) (*domain.AccFixedAsset, error) {
	if err := accGuardNonCashier(claims); err != nil {
		return nil, err
	}
	return s.repo.GetFixedAssetByID(ctx, accResolveTenantScope(claims), assetID)
}

func (s *AccountingService) CreateFixedAsset(ctx context.Context, claims *domain.AuthClaims, in domain.AccFixedAssetCreateInput) (*domain.AccFixedAsset, error) {
	if err := accGuardNonCashier(claims); err != nil {
		return nil, err
	}
	return s.repo.CreateFixedAsset(ctx, accResolveTenantScope(claims), in, accActorName(claims))
}

func (s *AccountingService) PreviewMonthlyDepreciation(ctx context.Context, claims *domain.AuthClaims, entityID int64, year, month int) (*domain.AccDepreciationPreviewResult, error) {
	if err := accGuardNonCashier(claims); err != nil {
		return nil, err
	}
	return s.repo.PreviewMonthlyDepreciation(ctx, accResolveTenantScope(claims), entityID, year, month)
}

func (s *AccountingService) RunMonthlyDepreciation(ctx context.Context, claims *domain.AuthClaims, in domain.AccRunDepreciationInput) (*domain.AccRunDepreciationResult, error) {
	if err := accGuardNonCashier(claims); err != nil {
		return nil, err
	}
	return s.repo.RunMonthlyDepreciation(ctx, accResolveTenantScope(claims), in, accActorName(claims))
}

func (s *AccountingService) ListDepreciationHistory(ctx context.Context, claims *domain.AuthClaims, entityID, assetID int64, year int) ([]domain.AccDepreciationScheduleRow, error) {
	if err := accGuardNonCashier(claims); err != nil {
		return nil, err
	}
	return s.repo.ListDepreciationHistory(ctx, accResolveTenantScope(claims), entityID, assetID, year)
}

func (s *AccountingService) DisposeFixedAsset(ctx context.Context, claims *domain.AuthClaims, assetID int64, in domain.AccDisposeAssetInput) (*domain.AccFixedAsset, error) {
	if err := accGuardNonCashier(claims); err != nil {
		return nil, err
	}
	return s.repo.DisposeFixedAsset(ctx, accResolveTenantScope(claims), assetID, in, accActorName(claims))
}

func (s *AccountingService) PreviewFXRevaluation(ctx context.Context, claims *domain.AuthClaims, entityID int64, revalDate string) (*domain.FinFXRevalPreview, error) {
	if err := accGuardNonCashier(claims); err != nil {
		return nil, err
	}
	return s.repo.PreviewFXRevaluation(ctx, accResolveTenantScope(claims), entityID, revalDate, nil)
}

func (s *AccountingService) ExecuteFXRevaluation(ctx context.Context, claims *domain.AuthClaims, in domain.FinFXRevalExecuteInput) (*domain.FinFXRevaluation, error) {
	if err := accGuardNonCashier(claims); err != nil {
		return nil, err
	}
	return s.repo.ExecuteFXRevaluation(ctx, accResolveTenantScope(claims), in, accActorName(claims))
}

func (s *AccountingService) ListFXRevaluations(ctx context.Context, claims *domain.AuthClaims, entityID int64) ([]domain.FinFXRevaluation, error) {
	if err := accGuardNonCashier(claims); err != nil {
		return nil, err
	}
	return s.repo.ListFXRevaluations(ctx, accResolveTenantScope(claims), entityID)
}

func (s *AccountingService) VoidFXRevaluation(ctx context.Context, claims *domain.AuthClaims, revalID int64, reason string) (*domain.FinFXRevaluation, error) {
	if err := accGuardNonCashier(claims); err != nil {
		return nil, err
	}
	return s.repo.VoidFXRevaluation(ctx, accResolveTenantScope(claims), revalID, reason, accActorName(claims))
}
