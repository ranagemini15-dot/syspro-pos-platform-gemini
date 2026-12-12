package service

import (
	"context"
	"fmt"
	"strings"
	"time"

	"syspro-pos/backend/internal/domain"
)

type AccountingService struct {
	repo domain.AccountingRepository
}

func NewAccountingService(repo domain.AccountingRepository) *AccountingService {
	return &AccountingService{repo: repo}
}

func accGuardNonCashier(claims *domain.AuthClaims) error {
	if claims == nil {
		return domain.ErrForbidden
	}
	if claims.RoleIDValue() == 2 {
		return fmt.Errorf("%w: kasir tidak memiliki akses ke modul akuntansi", domain.ErrForbidden)
	}
	return nil
}

func accResolveTenantScope(claims *domain.AuthClaims) *int64 {
	if claims == nil || claims.IsDeveloper() {
		return nil
	}
	return claims.TenantID
}

func accActorName(claims *domain.AuthClaims) string {
	if claims != nil && strings.TrimSpace(claims.UserName) != "" {
		return claims.UserName
	}
	return "system"
}

func accDefaultDateRange(startDate, endDate string) (string, string) {
	now := time.Now()
	s := strings.TrimSpace(startDate)
	e := strings.TrimSpace(endDate)
	if s == "" {
		s = time.Date(now.Year(), now.Month(), 1, 0, 0, 0, 0, now.Location()).Format("2006-01-02")
	}
	if e == "" {
		e = now.Format("2006-01-02")
	}
	return s, e
}

func (s *AccountingService) ListCOA(ctx context.Context, claims *domain.AuthClaims, entityID int64, accountType, search string, includeInactive bool) ([]domain.AccCOA, error) {
	if err := accGuardNonCashier(claims); err != nil {
		return nil, err
	}
	return s.repo.ListCOA(ctx, accResolveTenantScope(claims), entityID, accountType, search, includeInactive)
}

func (s *AccountingService) UpsertCOA(ctx context.Context, claims *domain.AuthClaims, in domain.AccCOAUpsertInput) (*domain.AccCOA, error) {
	if err := accGuardNonCashier(claims); err != nil {
		return nil, err
	}
	return s.repo.UpsertCOA(ctx, accResolveTenantScope(claims), in, accActorName(claims))
}

func (s *AccountingService) DeactivateCOA(ctx context.Context, claims *domain.AuthClaims, accountID int64) error {
	if err := accGuardNonCashier(claims); err != nil {
		return err
	}
	return s.repo.DeactivateCOA(ctx, accResolveTenantScope(claims), accountID, accActorName(claims))
}

func (s *AccountingService) ListMappings(ctx context.Context, claims *domain.AuthClaims, entityID int64) ([]domain.AccMapping, error) {
	if err := accGuardNonCashier(claims); err != nil {
		return nil, err
	}
	return s.repo.ListMappings(ctx, accResolveTenantScope(claims), entityID)
}

func (s *AccountingService) UpsertMapping(ctx context.Context, claims *domain.AuthClaims, in domain.AccMappingUpsertInput) (*domain.AccMapping, error) {
	if err := accGuardNonCashier(claims); err != nil {
		return nil, err
	}
	return s.repo.UpsertMapping(ctx, accResolveTenantScope(claims), in, accActorName(claims))
}

func (s *AccountingService) ListPeriods(ctx context.Context, claims *domain.AuthClaims, entityID int64, fiscalYear int) ([]domain.AccPeriod, error) {
	if err := accGuardNonCashier(claims); err != nil {
		return nil, err
	}
	return s.repo.ListPeriods(ctx, accResolveTenantScope(claims), entityID, fiscalYear)
}

func (s *AccountingService) EnsureYearPeriods(ctx context.Context, claims *domain.AuthClaims, entityID int64, fiscalYear int) ([]domain.AccPeriod, error) {
	if err := accGuardNonCashier(claims); err != nil {
		return nil, err
	}
	return s.repo.EnsureYearPeriods(ctx, accResolveTenantScope(claims), entityID, fiscalYear)
}

func (s *AccountingService) UpdatePeriodStatus(ctx context.Context, claims *domain.AuthClaims, periodID int64, in domain.AccPeriodStatusInput) (*domain.AccPeriod, error) {
	if err := accGuardNonCashier(claims); err != nil {
		return nil, err
	}
	if strings.EqualFold(strings.TrimSpace(in.Status), "OPEN") && strings.TrimSpace(in.Reason) == "" {
		return nil, fmt.Errorf("%w: alasan audit wajib diisi saat membuka kembali periode", domain.ErrInvalidInput)
	}
	return s.repo.UpdatePeriodStatus(ctx, accResolveTenantScope(claims), periodID, in.Status, in.Reason, accActorName(claims))
}

func (s *AccountingService) ListJournals(ctx context.Context, claims *domain.AuthClaims, f domain.AccJournalFilter) ([]domain.AccJournalEntry, error) {
	if err := accGuardNonCashier(claims); err != nil {
		return nil, err
	}
	f.TenantID = accResolveTenantScope(claims)
	return s.repo.ListJournals(ctx, f)
}

func (s *AccountingService) GetJournalByID(ctx context.Context, claims *domain.AuthClaims, journalID int64) (*domain.AccJournalEntry, error) {
	if err := accGuardNonCashier(claims); err != nil {
		return nil, err
	}
	return s.repo.GetJournalByID(ctx, accResolveTenantScope(claims), journalID)
}

func (s *AccountingService) CreateManualJournal(ctx context.Context, claims *domain.AuthClaims, in domain.AccJournalCreateInput) (*domain.AccJournalEntry, error) {
	if err := accGuardNonCashier(claims); err != nil {
		return nil, err
	}
	return s.repo.CreateManualJournal(ctx, accResolveTenantScope(claims), in, accActorName(claims))
}

func (s *AccountingService) PostDraftJournal(ctx context.Context, claims *domain.AuthClaims, journalID int64) (*domain.AccJournalEntry, error) {
	if err := accGuardNonCashier(claims); err != nil {
		return nil, err
	}
	return s.repo.PostDraftJournal(ctx, accResolveTenantScope(claims), journalID, accActorName(claims))
}

func (s *AccountingService) ReverseJournal(ctx context.Context, claims *domain.AuthClaims, journalID int64, in domain.AccJournalReverseInput) (*domain.AccJournalEntry, error) {
	if err := accGuardNonCashier(claims); err != nil {
		return nil, err
	}
	return s.repo.ReverseJournal(ctx, accResolveTenantScope(claims), journalID, in, accActorName(claims))
}

func (s *AccountingService) AutoPostPendingBatch(ctx context.Context, claims *domain.AuthClaims, in domain.AccAutoPostBatchInput) (*domain.AccAutoPostBatchResult, error) {
	if err := accGuardNonCashier(claims); err != nil {
		return nil, err
	}
	return s.repo.AutoPostPendingBatch(ctx, accResolveTenantScope(claims), in, accActorName(claims))
}

func (s *AccountingService) ListReconciliations(ctx context.Context, claims *domain.AuthClaims, entityID int64) ([]domain.AccReconciliation, error) {
	if err := accGuardNonCashier(claims); err != nil {
		return nil, err
	}
	return s.repo.ListReconciliations(ctx, accResolveTenantScope(claims), entityID)
}

func (s *AccountingService) CreateReconciliation(ctx context.Context, claims *domain.AuthClaims, in domain.AccReconcileCreateInput) (*domain.AccReconciliation, error) {
	if err := accGuardNonCashier(claims); err != nil {
		return nil, err
	}
	return s.repo.CreateReconciliation(ctx, accResolveTenantScope(claims), in, accActorName(claims))
}

func (s *AccountingService) ListOpenItems(ctx context.Context, claims *domain.AuthClaims, entityID int64, category, status string) ([]domain.AccOpenItem, error) {
	if err := accGuardNonCashier(claims); err != nil {
		return nil, err
	}
	return s.repo.ListOpenItems(ctx, accResolveTenantScope(claims), entityID, category, status)
}

func (s *AccountingService) GetTrialBalance(ctx context.Context, claims *domain.AuthClaims, entityID int64, startDate, endDate string, outletID *int64) ([]domain.AccTrialBalanceRow, error) {
	if err := accGuardNonCashier(claims); err != nil {
		return nil, err
	}
	sDate, eDate := accDefaultDateRange(startDate, endDate)
	return s.repo.GetTrialBalance(ctx, accResolveTenantScope(claims), entityID, sDate, eDate, outletID)
}

func (s *AccountingService) GetGeneralLedger(ctx context.Context, claims *domain.AuthClaims, entityID, accountID int64, startDate, endDate string) (float64, []domain.AccGeneralLedgerRow, error) {
	if err := accGuardNonCashier(claims); err != nil {
		return 0, nil, err
	}
	sDate, eDate := accDefaultDateRange(startDate, endDate)
	return s.repo.GetGeneralLedger(ctx, accResolveTenantScope(claims), entityID, accountID, sDate, eDate)
}

func (s *AccountingService) GetProfitLoss(ctx context.Context, claims *domain.AuthClaims, entityID int64, startDate, endDate string, outletID *int64, eventCode string) (*domain.AccProfitLossReport, error) {
	if err := accGuardNonCashier(claims); err != nil {
		return nil, err
	}
	sDate, eDate := accDefaultDateRange(startDate, endDate)
	return s.repo.GetProfitLoss(ctx, accResolveTenantScope(claims), entityID, sDate, eDate, outletID, eventCode)
}

func (s *AccountingService) GetBalanceSheet(ctx context.Context, claims *domain.AuthClaims, entityID int64, asOfDate string) (*domain.AccBalanceSheetReport, error) {
	if err := accGuardNonCashier(claims); err != nil {
		return nil, err
	}
	asOf := strings.TrimSpace(asOfDate)
	if asOf == "" {
		asOf = time.Now().Format("2006-01-02")
	}
	return s.repo.GetBalanceSheet(ctx, accResolveTenantScope(claims), entityID, asOf)
}

func (s *AccountingService) GetCashFlowSummary(ctx context.Context, claims *domain.AuthClaims, entityID int64, startDate, endDate string) ([]domain.AccCashFlowRow, error) {
	if err := accGuardNonCashier(claims); err != nil {
		return nil, err
	}
	sDate, eDate := accDefaultDateRange(startDate, endDate)
	return s.repo.GetCashFlowSummary(ctx, accResolveTenantScope(claims), entityID, sDate, eDate)
}

func (s *AccountingService) GetTaxSummary(ctx context.Context, claims *domain.AuthClaims, entityID int64, startDate, endDate string) ([]domain.AccTaxSummaryRow, error) {
	if err := accGuardNonCashier(claims); err != nil {
		return nil, err
	}
	sDate, eDate := accDefaultDateRange(startDate, endDate)
	return s.repo.GetTaxSummary(ctx, accResolveTenantScope(claims), entityID, sDate, eDate)
}

func (s *AccountingService) GetPendingCutOffSummary(ctx context.Context, claims *domain.AuthClaims, entityID int64) (*domain.AccPendingCutOffSummary, error) {
	if err := accGuardNonCashier(claims); err != nil {
		return nil, err
	}
	return s.repo.GetPendingCutOffSummary(ctx, accResolveTenantScope(claims), entityID)
}

func (s *AccountingService) ListUnpostedQueue(ctx context.Context, claims *domain.AuthClaims, entityID int64, module string, limit int) ([]domain.AccUnpostedItem, error) {
	if err := accGuardNonCashier(claims); err != nil {
		return nil, err
	}
	return s.repo.ListUnpostedQueue(ctx, accResolveTenantScope(claims), entityID, module, limit)
}

func (s *AccountingService) GetPeriodCloseReadiness(ctx context.Context, claims *domain.AuthClaims, periodID int64) (*domain.AccPeriodCloseReadiness, error) {
	if err := accGuardNonCashier(claims); err != nil {
		return nil, err
	}
	return s.repo.GetPeriodCloseReadiness(ctx, accResolveTenantScope(claims), periodID)
}

func (s *AccountingService) ExecutePeriodClose(ctx context.Context, claims *domain.AuthClaims, periodID int64, in domain.AccPeriodCloseInput) (*domain.AccPeriodCloseResult, error) {
	if err := accGuardNonCashier(claims); err != nil {
		return nil, err
	}
	if in.ForceIgnorePending && (claims == nil || !claims.IsDeveloper()) {
		return nil, fmt.Errorf("%w: opsi force_ignore_pending hanya diizinkan untuk Super Developer (role_id = 99)", domain.ErrForbidden)
	}
	return s.repo.ExecutePeriodClose(ctx, accResolveTenantScope(claims), periodID, in, accActorName(claims))
}

func (s *AccountingService) PreviewUnpostedItem(ctx context.Context, claims *domain.AuthClaims, in domain.AccUnpostedPreviewInput) (*domain.AccUnpostedPreviewResult, error) {
	if err := accGuardNonCashier(claims); err != nil {
		return nil, err
	}
	return s.repo.PreviewUnpostedItem(ctx, accResolveTenantScope(claims), in)
}

func (s *AccountingService) PostSelectedUnposted(ctx context.Context, claims *domain.AuthClaims, in domain.AccPostSelectedInput) (*domain.AccPostSelectedResult, error) {
	if err := accGuardNonCashier(claims); err != nil {
		return nil, err
	}
	return s.repo.PostSelectedUnposted(ctx, accResolveTenantScope(claims), in, accActorName(claims))
}
