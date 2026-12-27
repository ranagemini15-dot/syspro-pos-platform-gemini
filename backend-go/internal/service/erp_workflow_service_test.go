package service

import (
	"testing"

	"syspro-pos/backend/internal/domain"
)

func erpInt64Ptr(v int64) *int64   { return &v }
func erpFloatPtr(v float64) *float64 { return &v }

func TestResolveApprovalSteps_SpecificityAndAmountTiers(t *testing.T) {
	rules := []domain.ERPApprovalRule{
		{RuleID: 1, DocType: "PO", StepOrder: 1, MinAmount: 0, MaxAmount: erpFloatPtr(10_000_000), ApproverRoleID: 10, IsActive: true},
		{RuleID: 2, DocType: "PO", StepOrder: 1, MinAmount: 0, MaxAmount: erpFloatPtr(10_000_000), EntityID: erpInt64Ptr(2), ApproverRoleID: 11, IsActive: true},
		{RuleID: 3, DocType: "PO", StepOrder: 2, MinAmount: 5_000_000, ApproverRoleID: 1, IsActive: true},
		{RuleID: 4, DocType: "PO", StepOrder: 1, MinAmount: 0, EntityID: erpInt64Ptr(99), ApproverRoleID: 20, IsActive: true},
		{RuleID: 5, DocType: "PO", StepOrder: 3, MinAmount: 0, ApproverRoleID: 99, IsActive: false},
	}

	// Entity 2, amount 7M -> Step 1 uses entity-specific rule (RuleID 2), Step 2 uses RuleID 3, inactive RuleID 5 excluded.
	got := ResolveApprovalSteps(rules, erpInt64Ptr(2), nil, 7_000_000)
	if len(got) != 2 {
		t.Fatalf("expected 2 steps, got %d: %+v", len(got), got)
	}
	if got[0].RuleID != 2 || got[1].RuleID != 3 {
		t.Fatalf("unexpected step rules: %d, %d", got[0].RuleID, got[1].RuleID)
	}

	// Entity 1, amount 2M -> Step 1 uses tenant-wide fallback (RuleID 1) only.
	got2 := ResolveApprovalSteps(rules, erpInt64Ptr(1), nil, 2_000_000)
	if len(got2) != 1 || got2[0].RuleID != 1 {
		t.Fatalf("expected [RuleID 1], got %+v", got2)
	}

	// Unmatched high amount without matching Step 1 -> only Step 2 matches.
	got3 := ResolveApprovalSteps(rules, erpInt64Ptr(1), nil, 50_000_000)
	if len(got3) != 1 || got3[0].RuleID != 3 {
		t.Fatalf("expected [RuleID 3], got %+v", got3)
	}
}

func TestEvaluateCreditDecision(t *testing.T) {
	// 1. Hold blocks outright
	hold := EvaluateCreditDecision(100_000_000, 30, 0, 1_000_000, true, "Overdue > 60 hari")
	if hold.Allowed || hold.RequiresApprovalOverride || !hold.IsCreditHold {
		t.Fatalf("expected strict block on credit hold, got %+v", hold)
	}

	// 2. Within limit -> allowed
	ok := EvaluateCreditDecision(50_000_000, 30, 20_000_000, 15_000_000, false, "")
	if !ok.Allowed || ok.RequiresApprovalOverride || ok.ProjectedExposure != 35_000_000 {
		t.Fatalf("expected allowed within limit, got %+v", ok)
	}

	// 3. Over limit -> blocked with approval override + exact excess
	over := EvaluateCreditDecision(50_000_000, 30, 40_000_000, 20_000_000, false, "")
	if over.Allowed || !over.RequiresApprovalOverride || over.ExcessAmount != 10_000_000 {
		t.Fatalf("expected override required with excess 10M, got %+v", over)
	}

	// 4. Zero limit + credit term > 0 -> requires approval override
	noLimitCredit := EvaluateCreditDecision(0, 14, 0, 5_000_000, false, "")
	if noLimitCredit.Allowed || !noLimitCredit.RequiresApprovalOverride {
		t.Fatalf("expected override for term customer with zero limit, got %+v", noLimitCredit)
	}

	// 5. Zero limit + cash term (0) -> allowed
	cash := EvaluateCreditDecision(0, 0, 0, 5_000_000, false, "")
	if !cash.Allowed || cash.RequiresApprovalOverride {
		t.Fatalf("expected cash customer allowed, got %+v", cash)
	}
}
