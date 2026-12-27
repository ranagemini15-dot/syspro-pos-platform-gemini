package domain

import "time"

const (
	// Approval statuses
	ERPApprovalPending   = "PENDING"
	ERPApprovalApproved  = "APPROVED"
	ERPApprovalRejected  = "REJECTED"
	ERPApprovalRevision  = "REVISION"
	ERPApprovalCancelled = "CANCELLED"

	// Approval actions
	ERPActionSubmit          = "SUBMIT"
	ERPActionApprove         = "APPROVE"
	ERPActionReject          = "REJECT"
	ERPActionRequestRevision = "REQUEST_REVISION"
	ERPActionCancel          = "CANCEL"
	ERPActionAutoApprove     = "AUTO_APPROVE"

	// Document link types
	ERPLinkConvertedTo  = "CONVERTED_TO"
	ERPLinkFulfilledBy  = "FULFILLED_BY"
	ERPLinkBilledBy     = "BILLED_BY"
	ERPLinkReturnedBy   = "RETURNED_BY"
	ERPLinkPaidBy       = "PAID_BY"
	ERPLinkApprovedBy   = "APPROVED_BY"
	ERPLinkIntercoMirror = "INTERCOMPANY_MIRROR"
	ERPLinkRelated      = "RELATED"
)

// ERPApprovalRule represents one step in public.t_erp_approval_matrix.
type ERPApprovalRule struct {
	RuleID                 int64     `json:"rule_id"`
	TenantID               int64     `json:"tenant_id"`
	EntityID               *int64    `json:"entity_id,omitempty"`
	EntityName             string    `json:"entity_name,omitempty"`
	BranchID               *int64    `json:"branch_id,omitempty"`
	BranchName             string    `json:"branch_name,omitempty"`
	DocType                string    `json:"doc_type"`
	RuleName               string    `json:"rule_name"`
	StepOrder              int       `json:"step_order"`
	MinAmount              float64   `json:"min_amount"`
	MaxAmount              *float64  `json:"max_amount,omitempty"`
	ApproverRoleID         int64     `json:"approver_role_id"`
	ApproverRoleName       string    `json:"approver_role_name,omitempty"`
	ApproverUserID         *int64    `json:"approver_user_id,omitempty"`
	ApproverUserName       string    `json:"approver_user_name,omitempty"`
	RequireCommentOnReject bool      `json:"require_comment_on_reject"`
	NotifyWhatsApp         bool      `json:"notify_whatsapp"`
	IsActive               bool      `json:"is_active"`
	CreatedBy              string    `json:"created_by,omitempty"`
	UpdatedBy              string    `json:"updated_by,omitempty"`
	CreatedAt              time.Time `json:"created_at"`
	UpdatedAt              time.Time `json:"updated_at"`
}

type ERPApprovalRuleUpsertInput struct {
	RuleID                 int64    `json:"rule_id"`
	EntityID               *int64   `json:"entity_id,omitempty"`
	BranchID               *int64   `json:"branch_id,omitempty"`
	DocType                string   `json:"doc_type"`
	RuleName               string   `json:"rule_name"`
	StepOrder              int      `json:"step_order"`
	MinAmount              float64  `json:"min_amount"`
	MaxAmount              *float64 `json:"max_amount,omitempty"`
	ApproverRoleID         int64    `json:"approver_role_id"`
	ApproverUserID         *int64   `json:"approver_user_id,omitempty"`
	RequireCommentOnReject bool     `json:"require_comment_on_reject"`
	NotifyWhatsApp         bool     `json:"notify_whatsapp"`
	IsActive               bool     `json:"is_active"`
}

type ERPApprovalSimulateInput struct {
	DocType  string  `json:"doc_type"`
	EntityID *int64  `json:"entity_id,omitempty"`
	BranchID *int64  `json:"branch_id,omitempty"`
	Amount   float64 `json:"amount"`
}

type ERPApprovalLog struct {
	LogID          int64     `json:"log_id"`
	RequestID      int64     `json:"request_id"`
	StepOrder      int       `json:"step_order"`
	RuleID         *int64    `json:"rule_id,omitempty"`
	ApproverRoleID *int64    `json:"approver_role_id,omitempty"`
	ActorUserID    *int64    `json:"actor_user_id,omitempty"`
	ActorUsername  string    `json:"actor_username"`
	Action         string    `json:"action"`
	Comment        string    `json:"comment,omitempty"`
	ActedAt        time.Time `json:"acted_at"`
}

type ERPApprovalRequest struct {
	RequestID         int64             `json:"request_id"`
	RequestNo         string            `json:"request_no"`
	TenantID          int64             `json:"tenant_id"`
	EntityID          *int64            `json:"entity_id,omitempty"`
	BranchID          *int64            `json:"branch_id,omitempty"`
	OutletID          *int64            `json:"outlet_id,omitempty"`
	DocType           string            `json:"doc_type"`
	DocID             string            `json:"doc_id"`
	DocNo             string            `json:"doc_no"`
	DocTitle          string            `json:"doc_title"`
	DocAmount         float64           `json:"doc_amount"`
	CurrencyCode      string            `json:"currency_code"`
	CurrentStep       int               `json:"current_step"`
	TotalSteps        int               `json:"total_steps"`
	Status            string            `json:"status"`
	RequestedBy       string            `json:"requested_by"`
	RequestedByUserID *int64            `json:"requested_by_user_id,omitempty"`
	RequestedAt       time.Time         `json:"requested_at"`
	CompletedAt       *time.Time        `json:"completed_at,omitempty"`
	Notes             string            `json:"notes,omitempty"`
	UpdatedAt         time.Time         `json:"updated_at"`
	MatchedRules      []ERPApprovalRule `json:"matched_rules,omitempty"`
	Logs              []ERPApprovalLog  `json:"logs,omitempty"`
}

type ERPApprovalSubmitInput struct {
	EntityID     *int64         `json:"entity_id,omitempty"`
	BranchID     *int64         `json:"branch_id,omitempty"`
	OutletID     *int64         `json:"outlet_id,omitempty"`
	DocType      string         `json:"doc_type"`
	DocID        string         `json:"doc_id"`
	DocNo        string         `json:"doc_no"`
	DocTitle     string         `json:"doc_title"`
	DocAmount    float64        `json:"doc_amount"`
	CurrencyCode string         `json:"currency_code"`
	Notes        string         `json:"notes"`
	Payload      map[string]any `json:"payload,omitempty"`
}

type ERPApprovalActionInput struct {
	Action  string `json:"action"` // APPROVE, REJECT, REQUEST_REVISION, CANCEL
	Comment string `json:"comment"`
}

type ERPApprovalListFilter struct {
	DocType string
	Status  string
	Search  string
	Limit   int
}

type ERPDocLink struct {
	LinkID        int64     `json:"link_id"`
	TenantID      int64     `json:"tenant_id"`
	EntityID      *int64    `json:"entity_id,omitempty"`
	SourceDocType string    `json:"source_doc_type"`
	SourceDocID   string    `json:"source_doc_id"`
	SourceDocNo   string    `json:"source_doc_no"`
	TargetDocType string    `json:"target_doc_type"`
	TargetDocID   string    `json:"target_doc_id"`
	TargetDocNo   string    `json:"target_doc_no"`
	LinkType      string    `json:"link_type"`
	Amount        float64   `json:"amount"`
	Notes         string    `json:"notes,omitempty"`
	CreatedBy     string    `json:"created_by,omitempty"`
	CreatedAt     time.Time `json:"created_at"`
}

type ERPDocLinkCreateInput struct {
	EntityID      *int64  `json:"entity_id,omitempty"`
	SourceDocType string  `json:"source_doc_type"`
	SourceDocID   string  `json:"source_doc_id"`
	SourceDocNo   string  `json:"source_doc_no"`
	TargetDocType string  `json:"target_doc_type"`
	TargetDocID   string  `json:"target_doc_id"`
	TargetDocNo   string  `json:"target_doc_no"`
	LinkType      string  `json:"link_type"`
	Amount        float64 `json:"amount"`
	Notes         string  `json:"notes"`
}

type ERPDocFlowNode struct {
	DocType string `json:"doc_type"`
	DocID   string `json:"doc_id"`
	DocNo   string `json:"doc_no"`
	Depth   int    `json:"depth"`
}

type ERPDocFlowGraph struct {
	Root       ERPDocFlowNode   `json:"root"`
	Upstream   []ERPDocFlowNode `json:"upstream"`
	Downstream []ERPDocFlowNode `json:"downstream"`
	Edges      []ERPDocLink     `json:"edges"`
}

// CustomerCreditProfile combines t_customer master credit/tax fields with live AR exposure.
type CustomerCreditProfile struct {
	CustomerID         int64   `json:"customer_id"`
	KodeCustomer       string  `json:"kode_customer"`
	NamaCustomer       string  `json:"nama_customer"`
	TeleponCustomer    string  `json:"telepon_customer,omitempty"`
	CustomerSegment    string  `json:"customer_segment"`
	CreditLimit        float64 `json:"credit_limit"`
	PaymentTermDays    int     `json:"payment_term_days"`
	IsCreditHold       bool    `json:"is_credit_hold"`
	CreditHoldReason   string  `json:"credit_hold_reason,omitempty"`
	NPWP               string  `json:"npwp,omitempty"`
	IsPKP              bool    `json:"is_pkp"`
	DefaultPriceListID *int64  `json:"default_price_list_id,omitempty"`
	OpenARBalance      float64 `json:"open_ar_balance"`
	AvailableCredit    float64 `json:"available_credit"`
}

type CustomerCreditUpdateInput struct {
	CreditLimit        float64 `json:"credit_limit"`
	PaymentTermDays    int     `json:"payment_term_days"`
	IsCreditHold       bool    `json:"is_credit_hold"`
	CreditHoldReason   string  `json:"credit_hold_reason"`
	NPWP               string  `json:"npwp"`
	IsPKP              bool    `json:"is_pkp"`
	CustomerSegment    string  `json:"customer_segment"`
	DefaultPriceListID *int64  `json:"default_price_list_id,omitempty"`
}

type CustomerCreditCheckInput struct {
	CustomerID  int64   `json:"customer_id"`
	OrderAmount float64 `json:"order_amount"`
}

type CustomerCreditCheckResult struct {
	CustomerID               int64   `json:"customer_id"`
	KodeCustomer             string  `json:"kode_customer,omitempty"`
	NamaCustomer             string  `json:"nama_customer,omitempty"`
	Allowed                  bool    `json:"allowed"`
	RequiresApprovalOverride bool    `json:"requires_approval_override"`
	IsCreditHold             bool    `json:"is_credit_hold"`
	CreditLimit              float64 `json:"credit_limit"`
	PaymentTermDays          int     `json:"payment_term_days"`
	CurrentExposure          float64 `json:"current_exposure"`
	OrderAmount              float64 `json:"order_amount"`
	ProjectedExposure        float64 `json:"projected_exposure"`
	ExcessAmount             float64 `json:"excess_amount"`
	Reason                   string  `json:"reason"`
}

type SupplierTaxBankProfile struct {
	KodeSuplier      string  `json:"kode_suplier"`
	NamaSuplier      string  `json:"nama_suplier"`
	KotaSuplier      string  `json:"kota_suplier,omitempty"`
	TeleponSuplier   string  `json:"telepon_suplier,omitempty"`
	PaymentTermsDays int     `json:"payment_terms_days"`
	NPWP             string  `json:"npwp,omitempty"`
	IsPKP            bool    `json:"is_pkp"`
	DefaultWHTCode   string  `json:"default_wht_code"`
	DefaultWHTRate   float64 `json:"default_wht_rate"`
	BankName         string  `json:"bank_name,omitempty"`
	BankAccountNo    string  `json:"bank_account_no,omitempty"`
	BankAccountName  string  `json:"bank_account_name,omitempty"`
	CreditLimit      float64 `json:"credit_limit"`
	OpenAPBalance    float64 `json:"open_ap_balance"`
}

type SupplierTaxBankUpdateInput struct {
	NPWP            string  `json:"npwp"`
	IsPKP           bool    `json:"is_pkp"`
	DefaultWHTCode  string  `json:"default_wht_code"`
	DefaultWHTRate  float64 `json:"default_wht_rate"`
	BankName        string  `json:"bank_name"`
	BankAccountNo   string  `json:"bank_account_no"`
	BankAccountName string  `json:"bank_account_name"`
	CreditLimit     float64 `json:"credit_limit"`
}
