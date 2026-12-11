package service

import (
	"context"
	"errors"
	"testing"

	"syspro-pos/backend/internal/domain"
)

type giStubRepo struct {
	approvedBy string
	voidedBy   string
}

func (s *giStubRepo) CreateDraft(_ context.Context, tenantID int64, actor string, in domain.GoodsIssueCreateInput) (*domain.GoodsIssue, error) {
	return &domain.GoodsIssue{
		IssueID:       1,
		TenantID:      tenantID,
		NoIssue:       "ISS-2612-00001",
		KodePameran:   in.KodePameran,
		IssueType:     in.IssueType,
		CostBearer:    in.CostBearer,
		RecipientName: in.RecipientName,
		CostCenter:    in.CostCenter,
		Status:        domain.GoodsIssueStatusDraft,
		CreatedBy:     actor,
	}, nil
}
func (s *giStubRepo) List(_ context.Context, _ domain.GoodsIssueListFilter) ([]domain.GoodsIssue, error) {
	return []domain.GoodsIssue{}, nil
}
func (s *giStubRepo) GetByID(_ context.Context, _ *int64, id int64) (*domain.GoodsIssue, error) {
	return &domain.GoodsIssue{IssueID: id, NoIssue: "ISS-2612-00001", Status: domain.GoodsIssueStatusDraft}, nil
}
func (s *giStubRepo) Approve(_ context.Context, _ *int64, id int64, approvedBy string) (*domain.GoodsIssue, error) {
	s.approvedBy = approvedBy
	return &domain.GoodsIssue{IssueID: id, Status: domain.GoodsIssueStatusApproved, ApprovedBy: &approvedBy}, nil
}
func (s *giStubRepo) Void(_ context.Context, _ *int64, id int64, voidedBy, _ string) (*domain.GoodsIssue, error) {
	s.voidedBy = voidedBy
	return &domain.GoodsIssue{IssueID: id, Status: domain.GoodsIssueStatusVoided, VoidedBy: &voidedBy}, nil
}
func (s *giStubRepo) ListApprovedForSalesGrid(_ context.Context, _ *int64, _, _, _ string) ([]domain.GoodsIssueSalesGridRow, float64, error) {
	return []domain.GoodsIssueSalesGridRow{}, 0, nil
}

type giStubPINVerifier struct {
	validPIN string
}

func (v *giStubPINVerifier) VerifySupervisorPIN(_ context.Context, in VerifyPINInput) (*VerifyPINResult, error) {
	if in.PinCode != v.validPIN {
		return nil, domain.ErrInvalidPIN
	}
	return &VerifyPINResult{
		Authorized: true,
		Supervisor: SupervisorInfo{UserID: 1, UserName: "spv_budi", RoleID: 1},
	}, nil
}

func TestGoodsIssueService_ApproveRequiresPINForNonAdmin(t *testing.T) {
	repo := &giStubRepo{}
	svc := NewGoodsIssueService(repo, &giStubPINVerifier{validPIN: "123456"})

	roleStaff := int64(2)
	staff := &domain.AuthClaims{UserID: 10, UserName: "staff_gudang", RoleID: &roleStaff}

	if _, err := svc.Approve(context.Background(), staff, 1, domain.GoodsIssueApproveInput{}); !errors.Is(err, domain.ErrForbidden) {
		t.Fatalf("expected ErrForbidden without PIN, got %v", err)
	}

	doc, err := svc.Approve(context.Background(), staff, 1, domain.GoodsIssueApproveInput{SupervisorPIN: "123456"})
	if err != nil {
		t.Fatalf("expected approval with valid supervisor PIN, got %v", err)
	}
	if doc.Status != domain.GoodsIssueStatusApproved || repo.approvedBy != "spv_budi" {
		t.Fatalf("unexpected approval result: status=%s approvedBy=%s", doc.Status, repo.approvedBy)
	}
}

func TestGoodsIssueService_RejectsInvalidTypeOrBearer(t *testing.T) {
	repo := &giStubRepo{}
	svc := NewGoodsIssueService(repo, nil)
	roleAdmin := int64(1)
	admin := &domain.AuthClaims{UserID: 1, UserName: "admin", RoleID: &roleAdmin}

	// 1. Format issue_type tidak valid (spasi/simbol) wajib ditolak
	_, err := svc.CreateDraft(context.Background(), admin, domain.GoodsIssueCreateInput{
		KodePameran:   "STORE-01",
		IssueType:     "INVALID TYPE!",
		CostBearer:    "INTERNAL",
		RecipientName: "Komunitas A",
		CostCenter:    "Marketing",
		Items:         []domain.GoodsIssueItemInput{{KodeProduk: "HMA-BLACK", Qty: 4}},
	})
	if !errors.Is(err, domain.ErrInvalidInput) {
		t.Fatalf("expected ErrInvalidInput for malformed issue_type, got %v", err)
	}

	// 2. cost_bearer di luar INTERNAL/SUPPLIER wajib ditolak
	_, err = svc.CreateDraft(context.Background(), admin, domain.GoodsIssueCreateInput{
		KodePameran:   "STORE-01",
		IssueType:     "SPONSORSHIP",
		CostBearer:    "PIHAK_KETIGA",
		RecipientName: "Komunitas A",
		CostCenter:    "Marketing",
		Items:         []domain.GoodsIssueItemInput{{KodeProduk: "HMA-BLACK", Qty: 4}},
	})
	if !errors.Is(err, domain.ErrInvalidInput) {
		t.Fatalf("expected ErrInvalidInput for invalid cost_bearer, got %v", err)
	}

	// 3. Kode dinamis valid dari t_lookup (mis. DONASI_MASJID) lolos validasi service
	_, err = svc.CreateDraft(context.Background(), admin, domain.GoodsIssueCreateInput{
		KodePameran:   "STORE-01",
		IssueType:     "DONASI_MASJID",
		CostBearer:    "INTERNAL",
		RecipientName: "DKM Al-Ikhlas",
		CostCenter:    "CSR",
		Items:         []domain.GoodsIssueItemInput{{KodeProduk: "HMA-BLACK", Qty: 4}},
	})
	if err != nil {
		t.Fatalf("expected dynamic lookup issue_type to pass service validation, got err=%v", err)
	}
}
