package service

import (
	"context"

	"syspro-pos/backend/internal/domain"
)

func (s *AccountingService) ListEventBillingCandidates(ctx context.Context, claims *domain.AuthClaims, entityID int64, search string, limit int) ([]domain.FinEventBillingCandidate, error) {
	if err := accGuardNonCashier(claims); err != nil {
		return nil, err
	}
	return s.repo.ListEventBillingCandidates(ctx, accResolveTenantScope(claims), entityID, search, limit)
}
func (s *AccountingService) ListARInvoices(ctx context.Context, claims *domain.AuthClaims, f domain.FinDocListFilter) ([]domain.FinARInvoice, error) {
	if err := accGuardNonCashier(claims); err != nil {
		return nil, err
	}
	f.TenantID = accResolveTenantScope(claims)
	return s.repo.ListARInvoices(ctx, f)
}

func (s *AccountingService) GetARInvoiceByID(ctx context.Context, claims *domain.AuthClaims, invoiceID int64) (*domain.FinARInvoice, error) {
	if err := accGuardNonCashier(claims); err != nil {
		return nil, err
	}
	return s.repo.GetARInvoiceByID(ctx, accResolveTenantScope(claims), invoiceID)
}

func (s *AccountingService) CreateARInvoice(ctx context.Context, claims *domain.AuthClaims, in domain.FinARInvoiceCreateInput) (*domain.FinARInvoice, error) {
	if err := accGuardNonCashier(claims); err != nil {
		return nil, err
	}
	return s.repo.CreateARInvoice(ctx, accResolveTenantScope(claims), in, accActorName(claims))
}

func (s *AccountingService) PostARInvoice(ctx context.Context, claims *domain.AuthClaims, invoiceID int64) (*domain.FinARInvoice, error) {
	if err := accGuardNonCashier(claims); err != nil {
		return nil, err
	}
	return s.repo.PostARInvoice(ctx, accResolveTenantScope(claims), invoiceID, accActorName(claims))
}

func (s *AccountingService) VoidARInvoice(ctx context.Context, claims *domain.AuthClaims, invoiceID int64, reason string) (*domain.FinARInvoice, error) {
	if err := accGuardNonCashier(claims); err != nil {
		return nil, err
	}
	return s.repo.VoidARInvoice(ctx, accResolveTenantScope(claims), invoiceID, reason, accActorName(claims))
}

func (s *AccountingService) ListAPReceiptCandidates(ctx context.Context, claims *domain.AuthClaims, entityID int64, vendorCode, search string, limit int) (*domain.FinAPReceiptCandidatesResponse, error) {
	if err := accGuardNonCashier(claims); err != nil {
		return nil, err
	}
	return s.repo.ListAPReceiptCandidates(ctx, accResolveTenantScope(claims), entityID, vendorCode, search, limit)
}
func (s *AccountingService) PreviewAPBillThreeWayMatch(ctx context.Context, claims *domain.AuthClaims, entityID int64, poID, grnID *int64, billAmount float64) (*domain.FinThreeWayMatchPreview, error) {
	if err := accGuardNonCashier(claims); err != nil {
		return nil, err
	}
	return s.repo.PreviewAPBillThreeWayMatch(ctx, accResolveTenantScope(claims), entityID, poID, grnID, billAmount)
}

func (s *AccountingService) ListAPBills(ctx context.Context, claims *domain.AuthClaims, f domain.FinDocListFilter) ([]domain.FinAPBill, error) {
	if err := accGuardNonCashier(claims); err != nil {
		return nil, err
	}
	f.TenantID = accResolveTenantScope(claims)
	return s.repo.ListAPBills(ctx, f)
}

func (s *AccountingService) GetAPBillByID(ctx context.Context, claims *domain.AuthClaims, billID int64) (*domain.FinAPBill, error) {
	if err := accGuardNonCashier(claims); err != nil {
		return nil, err
	}
	return s.repo.GetAPBillByID(ctx, accResolveTenantScope(claims), billID)
}

func (s *AccountingService) CreateAPBill(ctx context.Context, claims *domain.AuthClaims, in domain.FinAPBillCreateInput) (*domain.FinAPBill, error) {
	if err := accGuardNonCashier(claims); err != nil {
		return nil, err
	}
	return s.repo.CreateAPBill(ctx, accResolveTenantScope(claims), in, accActorName(claims))
}

func (s *AccountingService) PostAPBill(ctx context.Context, claims *domain.AuthClaims, billID int64) (*domain.FinAPBill, error) {
	if err := accGuardNonCashier(claims); err != nil {
		return nil, err
	}
	return s.repo.PostAPBill(ctx, accResolveTenantScope(claims), billID, accActorName(claims))
}

func (s *AccountingService) VoidAPBill(ctx context.Context, claims *domain.AuthClaims, billID int64, reason string) (*domain.FinAPBill, error) {
	if err := accGuardNonCashier(claims); err != nil {
		return nil, err
	}
	return s.repo.VoidAPBill(ctx, accResolveTenantScope(claims), billID, reason, accActorName(claims))
}

func (s *AccountingService) ListPaymentAllocations(ctx context.Context, claims *domain.AuthClaims, f domain.FinDocListFilter, allocType string) ([]domain.FinPaymentAllocation, error) {
	if err := accGuardNonCashier(claims); err != nil {
		return nil, err
	}
	f.TenantID = accResolveTenantScope(claims)
	return s.repo.ListPaymentAllocations(ctx, f, allocType)
}

func (s *AccountingService) GetPaymentAllocationByID(ctx context.Context, claims *domain.AuthClaims, allocationID int64) (*domain.FinPaymentAllocation, error) {
	if err := accGuardNonCashier(claims); err != nil {
		return nil, err
	}
	return s.repo.GetPaymentAllocationByID(ctx, accResolveTenantScope(claims), allocationID)
}

func (s *AccountingService) CreatePaymentAllocation(ctx context.Context, claims *domain.AuthClaims, in domain.FinPaymentAllocationCreateInput) (*domain.FinPaymentAllocation, error) {
	if err := accGuardNonCashier(claims); err != nil {
		return nil, err
	}
	return s.repo.CreatePaymentAllocation(ctx, accResolveTenantScope(claims), in, accActorName(claims))
}

func (s *AccountingService) VoidPaymentAllocation(ctx context.Context, claims *domain.AuthClaims, allocationID int64, reason string) (*domain.FinPaymentAllocation, error) {
	if err := accGuardNonCashier(claims); err != nil {
		return nil, err
	}
	return s.repo.VoidPaymentAllocation(ctx, accResolveTenantScope(claims), allocationID, reason, accActorName(claims))
}

func (s *AccountingService) ListHRISDeductionBatches(ctx context.Context, claims *domain.AuthClaims, entityID int64) ([]domain.FinHRISDeductionBatchRow, error) {
	if err := accGuardNonCashier(claims); err != nil {
		return nil, err
	}
	return s.repo.ListHRISDeductionBatches(ctx, accResolveTenantScope(claims), entityID)
}

func (s *AccountingService) SettleHRISDeductionBatch(ctx context.Context, claims *domain.AuthClaims, in domain.FinHRISBatchSettleInput) (*domain.FinPaymentAllocation, error) {
	if err := accGuardNonCashier(claims); err != nil {
		return nil, err
	}
	return s.repo.SettleHRISDeductionBatch(ctx, accResolveTenantScope(claims), in, accActorName(claims))
}
