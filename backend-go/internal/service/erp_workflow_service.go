package service

import (
	"context"
	"fmt"
	"sort"
	"strings"

	"syspro-pos/backend/internal/domain"
)

// ERPWorkflowRepository abstracts persistence for ERP approval matrix, requests, doc flow, and partner credit/tax.
type ERPWorkflowRepository interface {
	ListApprovalRules(ctx context.Context, docType string, entityID *int64, onlyActive bool) ([]domain.ERPApprovalRule, error)
	UpsertApprovalRule(ctx context.Context, in domain.ERPApprovalRuleUpsertInput, actor string) (*domain.ERPApprovalRule, error)
	DeleteApprovalRule(ctx context.Context, ruleID int64) error
	CreateApprovalRequest(ctx context.Context, in domain.ERPApprovalSubmitInput, steps []domain.ERPApprovalRule, actor string, actorUserID *int64) (*domain.ERPApprovalRequest, error)
	ListApprovalRequests(ctx context.Context, f domain.ERPApprovalListFilter) ([]domain.ERPApprovalRequest, error)
	GetApprovalRequest(ctx context.Context, requestID int64) (*domain.ERPApprovalRequest, error)
	ApplyApprovalAction(ctx context.Context, requestID int64, action, comment string, actorUserID *int64, actorUsername string, ruleID, approverRoleID *int64, nextStatus string, nextStep int, complete bool) (*domain.ERPApprovalRequest, error)
	CreateDocLink(ctx context.Context, in domain.ERPDocLinkCreateInput, actor string) (*domain.ERPDocLink, error)
	DeleteDocLink(ctx context.Context, linkID int64) error
	ListDocLinks(ctx context.Context, docType, docID string, limit int) ([]domain.ERPDocLink, error)
	GetDocFlowGraph(ctx context.Context, docType, docID string) (*domain.ERPDocFlowGraph, error)
	ListCustomerCreditProfiles(ctx context.Context, search, segment string, onlyHold bool, limit int) ([]domain.CustomerCreditProfile, error)
	GetCustomerCreditProfileByID(ctx context.Context, customerID int64) (*domain.CustomerCreditProfile, error)
	UpdateCustomerCreditProfile(ctx context.Context, customerID int64, in domain.CustomerCreditUpdateInput) (*domain.CustomerCreditProfile, error)
	ListSupplierTaxProfiles(ctx context.Context, search string, limit int) ([]domain.SupplierTaxBankProfile, error)
	UpdateSupplierTaxProfile(ctx context.Context, kodeSuplier string, in domain.SupplierTaxBankUpdateInput) (*domain.SupplierTaxBankProfile, error)
}

type ERPWorkflowService struct {
	repo ERPWorkflowRepository
}

func NewERPWorkflowService(repo ERPWorkflowRepository) *ERPWorkflowService {
	return &ERPWorkflowService{repo: repo}
}

// ResolveApprovalSteps selects the ordered approval rules applicable for (entityID, branchID, amount).
// For each matching step_order, the most specific rule (entity+branch > entity > tenant-wide) wins.
func ResolveApprovalSteps(rules []domain.ERPApprovalRule, entityID, branchID *int64, amount float64) []domain.ERPApprovalRule {
	type scored struct {
		rule  domain.ERPApprovalRule
		score int
	}
	byStep := map[int]scored{}

	for _, r := range rules {
		if !r.IsActive {
			continue
		}
		if amount < r.MinAmount {
			continue
		}
		if r.MaxAmount != nil && amount > *r.MaxAmount {
			continue
		}
		score := 0
		if r.EntityID != nil {
			if entityID == nil || *r.EntityID != *entityID {
				continue
			}
			score += 2
		}
		if r.BranchID != nil {
			if branchID == nil || *r.BranchID != *branchID {
				continue
			}
			score += 4
		}
		if prev, exists := byStep[r.StepOrder]; !exists || score > prev.score || (score == prev.score && r.RuleID > prev.rule.RuleID) {
			byStep[r.StepOrder] = scored{rule: r, score: score}
		}
	}

	stepKeys := make([]int, 0, len(byStep))
	for k := range byStep {
		stepKeys = append(stepKeys, k)
	}
	sort.Ints(stepKeys)

	out := make([]domain.ERPApprovalRule, 0, len(stepKeys))
	for _, k := range stepKeys {
		out = append(out, byStep[k].rule)
	}
	return out
}

// EvaluateCreditDecision evaluates whether a B2B order passes customer credit limit & hold rules.
func EvaluateCreditDecision(
	creditLimit float64,
	paymentTermDays int,
	currentExposure float64,
	orderAmount float64,
	isHold bool,
	holdReason string,
) domain.CustomerCreditCheckResult {
	projected := currentExposure + orderAmount
	res := domain.CustomerCreditCheckResult{
		IsCreditHold:      isHold,
		CreditLimit:       creditLimit,
		PaymentTermDays:   paymentTermDays,
		CurrentExposure:   currentExposure,
		OrderAmount:       orderAmount,
		ProjectedExposure: projected,
	}

	if isHold {
		res.Allowed = false
		res.RequiresApprovalOverride = false
		if strings.TrimSpace(holdReason) != "" {
			res.Reason = "Akun pelanggan sedang Credit Hold: " + strings.TrimSpace(holdReason)
		} else {
			res.Reason = "Akun pelanggan sedang dalam status Credit Hold."
		}
		return res
	}

	if creditLimit > 0 {
		if projected > creditLimit {
			res.Allowed = false
			res.RequiresApprovalOverride = true
			res.ExcessAmount = projected - creditLimit
			res.Reason = fmt.Sprintf("Proyeksi piutang (%.0f) melebihi limit kredit (%.0f) sebesar %.0f.", projected, creditLimit, res.ExcessAmount)
			return res
		}
		res.Allowed = true
		res.Reason = "Di dalam batas limit kredit pelanggan."
		return res
	}

	// creditLimit == 0
	if paymentTermDays > 0 && orderAmount > 0 {
		res.Allowed = false
		res.RequiresApprovalOverride = true
		res.ExcessAmount = projected
		res.Reason = "Pelanggan memiliki termin tempo namun belum memiliki limit kredit (> 0); memerlukan approval."
		return res
	}

	res.Allowed = true
	res.Reason = "Transaksi tunai / COD (tanpa fasilitas kredit)."
	return res
}

func (s *ERPWorkflowService) ListApprovalRules(ctx context.Context, docType string, entityID *int64, onlyActive bool) ([]domain.ERPApprovalRule, error) {
	return s.repo.ListApprovalRules(ctx, docType, entityID, onlyActive)
}

func (s *ERPWorkflowService) SaveApprovalRule(ctx context.Context, in domain.ERPApprovalRuleUpsertInput, actor string) (*domain.ERPApprovalRule, error) {
	in.DocType = strings.ToUpper(strings.TrimSpace(in.DocType))
	in.RuleName = strings.TrimSpace(in.RuleName)
	if in.DocType == "" {
		return nil, fmt.Errorf("%w: doc_type wajib diisi", domain.ErrInvalidInput)
	}
	if in.RuleName == "" {
		return nil, fmt.Errorf("%w: rule_name wajib diisi", domain.ErrInvalidInput)
	}
	if in.StepOrder < 1 {
		in.StepOrder = 1
	}
	if in.MinAmount < 0 {
		return nil, fmt.Errorf("%w: min_amount tidak boleh negatif", domain.ErrInvalidInput)
	}
	if in.MaxAmount != nil && *in.MaxAmount < in.MinAmount {
		return nil, fmt.Errorf("%w: max_amount tidak boleh lebih kecil dari min_amount", domain.ErrInvalidInput)
	}
	if in.ApproverRoleID <= 0 {
		return nil, fmt.Errorf("%w: approver_role_id wajib dipilih", domain.ErrInvalidInput)
	}
	return s.repo.UpsertApprovalRule(ctx, in, actor)
}

func (s *ERPWorkflowService) DeleteApprovalRule(ctx context.Context, ruleID int64) error {
	return s.repo.DeleteApprovalRule(ctx, ruleID)
}

func (s *ERPWorkflowService) SimulateMatrix(ctx context.Context, in domain.ERPApprovalSimulateInput) ([]domain.ERPApprovalRule, error) {
	dt := strings.ToUpper(strings.TrimSpace(in.DocType))
	if dt == "" {
		return nil, fmt.Errorf("%w: doc_type wajib diisi", domain.ErrInvalidInput)
	}
	rules, err := s.repo.ListApprovalRules(ctx, dt, in.EntityID, true)
	if err != nil {
		return nil, err
	}
	return ResolveApprovalSteps(rules, in.EntityID, in.BranchID, in.Amount), nil
}

func (s *ERPWorkflowService) SubmitApproval(ctx context.Context, in domain.ERPApprovalSubmitInput, actor string, actorUserID *int64) (*domain.ERPApprovalRequest, error) {
	in.DocType = strings.ToUpper(strings.TrimSpace(in.DocType))
	in.DocID = strings.TrimSpace(in.DocID)
	in.DocNo = strings.TrimSpace(in.DocNo)
	in.DocTitle = strings.TrimSpace(in.DocTitle)
	if in.CurrencyCode == "" {
		in.CurrencyCode = "IDR"
	}
	if in.DocType == "" || in.DocID == "" || in.DocNo == "" {
		return nil, fmt.Errorf("%w: doc_type, doc_id, dan doc_no wajib diisi", domain.ErrInvalidInput)
	}
	if in.DocTitle == "" {
		in.DocTitle = fmt.Sprintf("%s %s", in.DocType, in.DocNo)
	}
	if in.DocAmount < 0 {
		return nil, fmt.Errorf("%w: doc_amount tidak boleh negatif", domain.ErrInvalidInput)
	}

	rules, err := s.repo.ListApprovalRules(ctx, in.DocType, in.EntityID, true)
	if err != nil {
		return nil, err
	}
	steps := ResolveApprovalSteps(rules, in.EntityID, in.BranchID, in.DocAmount)
	req, err := s.repo.CreateApprovalRequest(ctx, in, steps, actor, actorUserID)
	if err != nil {
		return nil, err
	}
	req.MatchedRules = steps
	return req, nil
}

func (s *ERPWorkflowService) ListApprovals(ctx context.Context, f domain.ERPApprovalListFilter) ([]domain.ERPApprovalRequest, error) {
	return s.repo.ListApprovalRequests(ctx, f)
}

func (s *ERPWorkflowService) GetApprovalDetail(ctx context.Context, requestID int64) (*domain.ERPApprovalRequest, error) {
	req, err := s.repo.GetApprovalRequest(ctx, requestID)
	if err != nil {
		return nil, err
	}
	rules, err := s.repo.ListApprovalRules(ctx, req.DocType, req.EntityID, true)
	if err == nil {
		req.MatchedRules = ResolveApprovalSteps(rules, req.EntityID, req.BranchID, req.DocAmount)
	}
	return req, nil
}

func (s *ERPWorkflowService) ActOnApproval(
	ctx context.Context,
	requestID int64,
	in domain.ERPApprovalActionInput,
	actorUserID *int64,
	actorUsername string,
	actorRoleID *int64,
	isAdminOrDev bool,
) (*domain.ERPApprovalRequest, error) {
	action := strings.ToUpper(strings.TrimSpace(in.Action))
	comment := strings.TrimSpace(in.Comment)
	switch action {
	case domain.ERPActionApprove, domain.ERPActionReject, domain.ERPActionRequestRevision, domain.ERPActionCancel:
	default:
		return nil, fmt.Errorf("%w: action harus APPROVE, REJECT, REQUEST_REVISION, atau CANCEL", domain.ErrInvalidInput)
	}

	req, err := s.GetApprovalDetail(ctx, requestID)
	if err != nil {
		return nil, err
	}
	if req.Status != domain.ERPApprovalPending {
		return nil, fmt.Errorf("%w: permintaan approval sudah berstatus %s", domain.ErrInvalidInput, req.Status)
	}

	var curRule *domain.ERPApprovalRule
	if req.CurrentStep-1 >= 0 && req.CurrentStep-1 < len(req.MatchedRules) {
		curRule = &req.MatchedRules[req.CurrentStep-1]
	}

	if action == domain.ERPActionCancel {
		isRequester := req.RequestedByUserID != nil && actorUserID != nil && *req.RequestedByUserID == *actorUserID
		if !isRequester && !isAdminOrDev {
			return nil, fmt.Errorf("%w: hanya pengaju atau Admin yang dapat membatalkan", domain.ErrForbidden)
		}
		return s.repo.ApplyApprovalAction(ctx, requestID, action, comment, actorUserID, actorUsername, nil, nil, domain.ERPApprovalCancelled, req.CurrentStep, true)
	}

	if curRule != nil && !isAdminOrDev {
		roleOK := actorRoleID != nil && *actorRoleID == curRule.ApproverRoleID
		userOK := curRule.ApproverUserID != nil && actorUserID != nil && *actorUserID == *curRule.ApproverUserID
		if curRule.ApproverUserID != nil && !userOK {
			return nil, fmt.Errorf("%w: tahap ini hanya dapat diputuskan oleh approver yang ditunjuk", domain.ErrForbidden)
		}
		if curRule.ApproverUserID == nil && !roleOK {
			return nil, fmt.Errorf("%w: role Anda tidak berwenang menyetujui tahap %d", domain.ErrForbidden, req.CurrentStep)
		}
	}

	if (action == domain.ERPActionReject || action == domain.ERPActionRequestRevision) && comment == "" {
		if curRule == nil || curRule.RequireCommentOnReject {
			return nil, fmt.Errorf("%w: komentar/alasan wajib diisi untuk aksi %s", domain.ErrInvalidInput, action)
		}
	}

	var ruleID *int64
	var roleID *int64
	if curRule != nil {
		id := curRule.RuleID
		rid := curRule.ApproverRoleID
		ruleID = &id
		roleID = &rid
	}

	nextStatus := domain.ERPApprovalPending
	nextStep := req.CurrentStep
	complete := false
	switch action {
	case domain.ERPActionApprove:
		if req.CurrentStep >= req.TotalSteps {
			nextStatus = domain.ERPApprovalApproved
			complete = true
		} else {
			nextStep = req.CurrentStep + 1
		}
	case domain.ERPActionReject:
		nextStatus = domain.ERPApprovalRejected
		complete = true
	case domain.ERPActionRequestRevision:
		nextStatus = domain.ERPApprovalRevision
		complete = true
	}

	return s.repo.ApplyApprovalAction(ctx, requestID, action, comment, actorUserID, actorUsername, ruleID, roleID, nextStatus, nextStep, complete)
}

func (s *ERPWorkflowService) CreateDocLink(ctx context.Context, in domain.ERPDocLinkCreateInput, actor string) (*domain.ERPDocLink, error) {
	in.SourceDocType = strings.ToUpper(strings.TrimSpace(in.SourceDocType))
	in.SourceDocID = strings.TrimSpace(in.SourceDocID)
	in.SourceDocNo = strings.TrimSpace(in.SourceDocNo)
	in.TargetDocType = strings.ToUpper(strings.TrimSpace(in.TargetDocType))
	in.TargetDocID = strings.TrimSpace(in.TargetDocID)
	in.TargetDocNo = strings.TrimSpace(in.TargetDocNo)
	in.LinkType = strings.ToUpper(strings.TrimSpace(in.LinkType))
	if in.LinkType == "" {
		in.LinkType = domain.ERPLinkConvertedTo
	}
	if in.SourceDocType == "" || in.SourceDocID == "" || in.TargetDocType == "" || in.TargetDocID == "" {
		return nil, fmt.Errorf("%w: dokumen sumber dan tujuan wajib diisi", domain.ErrInvalidInput)
	}
	if in.SourceDocNo == "" {
		in.SourceDocNo = in.SourceDocID
	}
	if in.TargetDocNo == "" {
		in.TargetDocNo = in.TargetDocID
	}
	return s.repo.CreateDocLink(ctx, in, actor)
}

func (s *ERPWorkflowService) DeleteDocLink(ctx context.Context, linkID int64) error {
	return s.repo.DeleteDocLink(ctx, linkID)
}

func (s *ERPWorkflowService) ListDocLinks(ctx context.Context, docType, docID string, limit int) ([]domain.ERPDocLink, error) {
	return s.repo.ListDocLinks(ctx, docType, docID, limit)
}

func (s *ERPWorkflowService) GetDocFlowGraph(ctx context.Context, docType, docID string) (*domain.ERPDocFlowGraph, error) {
	return s.repo.GetDocFlowGraph(ctx, docType, docID)
}

func (s *ERPWorkflowService) ListCustomerCreditProfiles(ctx context.Context, search, segment string, onlyHold bool, limit int) ([]domain.CustomerCreditProfile, error) {
	return s.repo.ListCustomerCreditProfiles(ctx, search, segment, onlyHold, limit)
}

func (s *ERPWorkflowService) UpdateCustomerCreditProfile(ctx context.Context, customerID int64, in domain.CustomerCreditUpdateInput) (*domain.CustomerCreditProfile, error) {
	if in.CreditLimit < 0 {
		return nil, fmt.Errorf("%w: credit_limit tidak boleh negatif", domain.ErrInvalidInput)
	}
	if in.PaymentTermDays < 0 || in.PaymentTermDays > 365 {
		return nil, fmt.Errorf("%w: payment_term_days harus antara 0 dan 365", domain.ErrInvalidInput)
	}
	return s.repo.UpdateCustomerCreditProfile(ctx, customerID, in)
}

func (s *ERPWorkflowService) CheckCustomerCredit(ctx context.Context, in domain.CustomerCreditCheckInput) (*domain.CustomerCreditCheckResult, error) {
	if in.CustomerID <= 0 {
		return nil, fmt.Errorf("%w: customer_id wajib diisi", domain.ErrInvalidInput)
	}
	if in.OrderAmount < 0 {
		return nil, fmt.Errorf("%w: order_amount tidak boleh negatif", domain.ErrInvalidInput)
	}
	profile, err := s.repo.GetCustomerCreditProfileByID(ctx, in.CustomerID)
	if err != nil {
		return nil, err
	}
	res := EvaluateCreditDecision(profile.CreditLimit, profile.PaymentTermDays, profile.OpenARBalance, in.OrderAmount, profile.IsCreditHold, profile.CreditHoldReason)
	res.CustomerID = profile.CustomerID
	res.KodeCustomer = profile.KodeCustomer
	res.NamaCustomer = profile.NamaCustomer
	return &res, nil
}

func (s *ERPWorkflowService) ListSupplierTaxProfiles(ctx context.Context, search string, limit int) ([]domain.SupplierTaxBankProfile, error) {
	return s.repo.ListSupplierTaxProfiles(ctx, search, limit)
}

func (s *ERPWorkflowService) UpdateSupplierTaxProfile(ctx context.Context, kodeSuplier string, in domain.SupplierTaxBankUpdateInput) (*domain.SupplierTaxBankProfile, error) {
	if in.DefaultWHTRate < 0 || in.DefaultWHTRate > 100 {
		return nil, fmt.Errorf("%w: default_wht_rate harus antara 0 dan 100", domain.ErrInvalidInput)
	}
	if in.CreditLimit < 0 {
		return nil, fmt.Errorf("%w: credit_limit tidak boleh negatif", domain.ErrInvalidInput)
	}
	return s.repo.UpdateSupplierTaxProfile(ctx, kodeSuplier, in)
}
