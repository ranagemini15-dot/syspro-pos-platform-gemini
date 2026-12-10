package postgres

import "testing"

func TestEnforceEmployeeItemRuleDefaults(t *testing.T) {
	tests := []struct {
		name        string
		appliesTo   string
		custGroup   string
		empOnly     bool
		priority    int
		stackable   bool
		wantEmpOnly bool
		wantPrio    int
		wantStack   bool
	}{
		{
			name:        "Employee via customer_group on item rule forces P1 and non-stackable",
			appliesTo:   "all",
			custGroup:   "employee",
			empOnly:     false,
			priority:    5,
			stackable:   true,
			wantEmpOnly: true,
			wantPrio:    1,
			wantStack:   false,
		},
		{
			name:        "Employee via is_employee_only on product rule forces P1 and non-stackable",
			appliesTo:   "product",
			custGroup:   "all",
			empOnly:     true,
			priority:    3,
			stackable:   true,
			wantEmpOnly: true,
			wantPrio:    1,
			wantStack:   false,
		},
		{
			name:        "Employee invoice-level rule preserves invoice priority and stackable",
			appliesTo:   "invoice",
			custGroup:   "employee",
			empOnly:     false,
			priority:    2,
			stackable:   true,
			wantEmpOnly: true,
			wantPrio:    2,
			wantStack:   true,
		},
		{
			name:        "Non-employee member rule stays untouched",
			appliesTo:   "all",
			custGroup:   "member",
			empOnly:     false,
			priority:    2,
			stackable:   true,
			wantEmpOnly: false,
			wantPrio:    2,
			wantStack:   true,
		},
	}

	for _, tc := range tests {
		t.Run(tc.name, func(t *testing.T) {
			gotEmp, gotPrio, gotStack := enforceEmployeeItemRuleDefaults(
				tc.appliesTo,
				tc.custGroup,
				tc.empOnly,
				tc.priority,
				tc.stackable,
			)
			if gotEmp != tc.wantEmpOnly || gotPrio != tc.wantPrio || gotStack != tc.wantStack {
				t.Fatalf(
					"got (emp=%v, prio=%d, stack=%v), want (emp=%v, prio=%d, stack=%v)",
					gotEmp, gotPrio, gotStack,
					tc.wantEmpOnly, tc.wantPrio, tc.wantStack,
				)
			}
		})
	}
}
