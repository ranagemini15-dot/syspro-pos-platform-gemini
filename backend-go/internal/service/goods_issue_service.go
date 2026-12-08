package service

import (
"context"
"fmt"
"strings"

"syspro-pos/backend/internal/domain"
)

type GoodsIssuePINVerifier interface {
VerifySupervisorPIN(ctx context.Context, input VerifyPINInput) (*VerifyPINResult, error)
}

type GoodsIssueService struct {
repo        domain.GoodsIssueRepository
pinVerifier GoodsIssuePINVerifier
}

func NewGoodsIssueService(repo domain.GoodsIssueRepository, pinVerifier GoodsIssuePINVerifier) *GoodsIssueService {
return &GoodsIssueService{
repo:        repo,
pinVerifier: pinVerifier,
}
}

func giResolveActorTenantID(actor *domain.AuthClaims) int64 {
if actor != nil && actor.TenantID != nil && *actor.TenantID > 0 {
return *actor.TenantID
}
return 1
}

func giResolveTenantFilter(actor *domain.AuthClaims) *int64 {
if actor == nil || actor.IsDeveloper() {
return nil
}
if actor.TenantID != nil && *actor.TenantID > 0 {
t := *actor.TenantID
return &t
}
return nil
}

func (s *GoodsIssueService) CreateDraft(
ctx context.Context,
actor *domain.AuthClaims,
in domain.GoodsIssueCreateInput,
) (*domain.GoodsIssue, error) {
if actor == nil {
return nil, domain.ErrForbidden
}
if strings.TrimSpace(in.KodePameran) == "" {
return nil, fmt.Errorf("%w: lokasi / kode_pameran wajib dipilih", domain.ErrInvalidInput)
}
if !domain.IsValidGoodsIssueType(in.IssueType) {
return nil, fmt.Errorf("%w: jenis pengeluaran harus SPONSORSHIP, HADIAH_EVENT, SAMPLE_DISPLAY, WAKAF_CSR, atau KONSUMSI_INTERNAL", domain.ErrInvalidInput)
}
if !domain.IsValidCostBearer(in.CostBearer) {
return nil, fmt.Errorf("%w: cost_bearer wajib INTERNAL atau SUPPLIER", domain.ErrInvalidInput)
}
if strings.TrimSpace(in.RecipientName) == "" {
return nil, fmt.Errorf("%w: nama penerima / lembaga wajib diisi", domain.ErrInvalidInput)
}
if strings.TrimSpace(in.CostCenter) == "" {
return nil, fmt.Errorf("%w: divisi / cost_center penanggung anggaran wajib diisi", domain.ErrInvalidInput)
}
if len(in.Items) == 0 {
return nil, fmt.Errorf("%w: minimal 1 item barang harus dimasukkan", domain.ErrInvalidInput)
}

return s.repo.CreateDraft(ctx, giResolveActorTenantID(actor), actor.UserName, in)
}

func (s *GoodsIssueService) List(ctx context.Context, actor *domain.AuthClaims, filter domain.GoodsIssueListFilter) ([]domain.GoodsIssue, error) {
if actor == nil {
return nil, domain.ErrForbidden
}
filter.TenantID = giResolveTenantFilter(actor)
return s.repo.List(ctx, filter)
}

func (s *GoodsIssueService) GetByID(ctx context.Context, actor *domain.AuthClaims, issueID int64) (*domain.GoodsIssue, error) {
if actor == nil {
return nil, domain.ErrForbidden
}
if issueID <= 0 {
return nil, fmt.Errorf("%w: issue_id tidak valid", domain.ErrInvalidInput)
}
return s.repo.GetByID(ctx, giResolveTenantFilter(actor), issueID)
}

func (s *GoodsIssueService) Approve(
ctx context.Context,
actor *domain.AuthClaims,
issueID int64,
in domain.GoodsIssueApproveInput,
) (*domain.GoodsIssue, error) {
if actor == nil {
return nil, domain.ErrForbidden
}
if issueID <= 0 {
return nil, fmt.Errorf("%w: issue_id tidak valid", domain.ErrInvalidInput)
}

approvedBy, err := s.resolveGISupervisorApproval(ctx, actor, in.SupervisorPIN, in.SupervisorUserName)
if err != nil {
return nil, err
}
return s.repo.Approve(ctx, giResolveTenantFilter(actor), issueID, approvedBy)
}

func (s *GoodsIssueService) Void(
ctx context.Context,
actor *domain.AuthClaims,
issueID int64,
in domain.GoodsIssueVoidInput,
) (*domain.GoodsIssue, error) {
if actor == nil {
return nil, domain.ErrForbidden
}
if issueID <= 0 {
return nil, fmt.Errorf("%w: issue_id tidak valid", domain.ErrInvalidInput)
}
if strings.TrimSpace(in.VoidReason) == "" {
return nil, fmt.Errorf("%w: alasan pembatalan (void_reason) wajib diisi", domain.ErrInvalidInput)
}

voidedBy, err := s.resolveGISupervisorApproval(ctx, actor, in.SupervisorPIN, in.SupervisorUserName)
if err != nil {
return nil, err
}
return s.repo.Void(ctx, giResolveTenantFilter(actor), issueID, voidedBy, strings.TrimSpace(in.VoidReason))
}

func (s *GoodsIssueService) ListApprovedForSalesGrid(
ctx context.Context,
actor *domain.AuthClaims,
startDate, endDate, kodePameran string,
) ([]domain.GoodsIssueSalesGridRow, float64, error) {
if actor == nil {
return nil, 0, domain.ErrForbidden
}
return s.repo.ListApprovedForSalesGrid(ctx, giResolveTenantFilter(actor), startDate, endDate, kodePameran)
}

func (s *GoodsIssueService) resolveGISupervisorApproval(
ctx context.Context,
actor *domain.AuthClaims,
supervisorPIN, supervisorUserName string,
) (string, error) {
pin := strings.TrimSpace(supervisorPIN)
if pin != "" && s.pinVerifier != nil {
res, err := s.pinVerifier.VerifySupervisorPIN(ctx, VerifyPINInput{
PinCode:            pin,
RequiredPermission: domain.PermCancelTransaction,
SupervisorUserName: strings.TrimSpace(supervisorUserName),
})
if err != nil {
return "", err
}
return res.Supervisor.UserName, nil
}

if actor.IsAdminOrDeveloper() {
return actor.UserName, nil
}
return "", fmt.Errorf("%w: persetujuan wajib menggunakan PIN Supervisor / Manager", domain.ErrForbidden)
}