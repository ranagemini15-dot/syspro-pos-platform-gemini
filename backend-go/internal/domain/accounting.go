package domain

import (
	"context"
	"time"
)

type AccCOA struct {
	AccountID        int64     `json:"account_id"`
	TenantID         int64     `json:"tenant_id"`
	EntityID         int64     `json:"entity_id"`
	ParentAccountID  *int64    `json:"parent_account_id,omitempty"`
	ParentCode       *string   `json:"parent_code,omitempty"`
	AccountCode      string    `json:"account_code"`
	AccountName      string    `json:"account_name"`
	AccountType      string    `json:"account_type"`
	NormalBalance    string    `json:"normal_balance"`
	ReportGroup      string    `json:"report_group"`
	CashflowCategory *string   `json:"cashflow_category,omitempty"`
	LevelDepth       int       `json:"level_depth"`
	IsHeader         bool      `json:"is_header"`
	IsCashBank       bool      `json:"is_cash_bank"`
	IsReconcilable   bool      `json:"is_reconcilable"`
	IsSystemLocked   bool      `json:"is_system_locked"`
	IsActive         bool      `json:"is_active"`
	CreatedAt        time.Time `json:"created_at"`
	UpdatedAt        time.Time `json:"updated_at"`
}

type AccCOAUpsertInput struct {
	AccountID        int64   `json:"account_id"`
	EntityID         int64   `json:"entity_id"`
	ParentAccountID  *int64  `json:"parent_account_id"`
	AccountCode      string  `json:"account_code" binding:"required"`
	AccountName      string  `json:"account_name" binding:"required"`
	AccountType      string  `json:"account_type" binding:"required"`
	NormalBalance    string  `json:"normal_balance" binding:"required"`
	ReportGroup      string  `json:"report_group"`
	CashflowCategory *string `json:"cashflow_category"`
	LevelDepth       int     `json:"level_depth"`
	IsHeader         bool    `json:"is_header"`
	IsCashBank       bool    `json:"is_cash_bank"`
	IsReconcilable   bool    `json:"is_reconcilable"`
	IsActive         bool    `json:"is_active"`
}

type AccMapping struct {
	MappingID   int64     `json:"mapping_id"`
	TenantID    int64     `json:"tenant_id"`
	EntityID    int64     `json:"entity_id"`
	OutletID    *int64    `json:"outlet_id,omitempty"`
	OutletName  *string   `json:"outlet_name,omitempty"`
	MappingKey  string    `json:"mapping_key"`
	RefCode     string    `json:"ref_code"`
	AccountID   int64     `json:"account_id"`
	AccountCode string    `json:"account_code"`
	AccountName string    `json:"account_name"`
	Description *string   `json:"description,omitempty"`
	IsActive    bool      `json:"is_active"`
	UpdatedAt   time.Time `json:"updated_at"`
	UpdatedBy   *string   `json:"updated_by,omitempty"`
}

type AccMappingUpsertInput struct {
	EntityID    int64  `json:"entity_id"`
	OutletID    *int64 `json:"outlet_id"`
	MappingKey  string `json:"mapping_key" binding:"required"`
	RefCode     string `json:"ref_code"`
	AccountID   int64  `json:"account_id" binding:"required"`
	Description string `json:"description"`
	IsActive    bool   `json:"is_active"`
}

type AccPeriod struct {
	PeriodID         int64      `json:"period_id"`
	TenantID         int64      `json:"tenant_id"`
	EntityID         int64      `json:"entity_id"`
	FiscalYear       int        `json:"fiscal_year"`
	PeriodMonth      int        `json:"period_month"`
	PeriodCode       string     `json:"period_code"`
	StartDate        string     `json:"start_date"`
	EndDate          string     `json:"end_date"`
	Status           string     `json:"status"`
	ClosedAt         *time.Time `json:"closed_at,omitempty"`
	ClosedBy         *string    `json:"closed_by,omitempty"`
	ReopenedAt       *time.Time `json:"reopened_at,omitempty"`
	ReopenedBy       *string    `json:"reopened_by,omitempty"`
	ReopenReason     *string    `json:"reopen_reason,omitempty"`
	ClosingJournalID *int64     `json:"closing_journal_id,omitempty"`
}

type AccPeriodStatusInput struct {
	Status string `json:"status" binding:"required"`
	Reason string `json:"reason"`
}

type AccJournalLine struct {
	LineID           int64   `json:"line_id"`
	JournalID        int64   `json:"journal_id"`
	LineNo           int     `json:"line_no"`
	AccountID        int64   `json:"account_id"`
	AccountCode      string  `json:"account_code"`
	AccountName      string  `json:"account_name"`
	Debit            float64 `json:"debit"`
	Credit           float64 `json:"credit"`
	BranchID         *int64  `json:"branch_id,omitempty"`
	OutletID         *int64  `json:"outlet_id,omitempty"`
	WarehouseID      *int64  `json:"warehouse_id,omitempty"`
	EventCode        *string `json:"event_code,omitempty"`
	CostCenter       *string `json:"cost_center,omitempty"`
	PartnerType      *string `json:"partner_type,omitempty"`
	PartnerID        *string `json:"partner_id,omitempty"`
	TaxCode          *string `json:"tax_code,omitempty"`
	TaxRate          float64 `json:"tax_rate"`
	TaxBaseAmount    float64 `json:"tax_base_amount"`
	CashflowCategory *string `json:"cashflow_category,omitempty"`
	IsReconciled     bool    `json:"is_reconciled"`
	ReconciliationID *int64  `json:"reconciliation_id,omitempty"`
	Memo             *string `json:"memo,omitempty"`
}

type AccJournalEntry struct {
	JournalID           int64            `json:"journal_id"`
	JournalNo           string           `json:"journal_no"`
	TenantID            int64            `json:"tenant_id"`
	EntityID            int64            `json:"entity_id"`
	BranchID            *int64           `json:"branch_id,omitempty"`
	OutletID            *int64           `json:"outlet_id,omitempty"`
	PeriodID            int64            `json:"period_id"`
	PeriodCode          string           `json:"period_code,omitempty"`
	JournalDate         string           `json:"journal_date"`
	PostingDate         time.Time        `json:"posting_date"`
	JournalType         string           `json:"journal_type"`
	SourceModule        string           `json:"source_module"`
	SourceDocID         *string          `json:"source_doc_id,omitempty"`
	SourceDocNo         *string          `json:"source_doc_no,omitempty"`
	Status              string           `json:"status"`
	ReversalOfJournalID *int64           `json:"reversal_of_journal_id,omitempty"`
	ReversedByJournalID *int64           `json:"reversed_by_journal_id,omitempty"`
	ReversalReason      *string          `json:"reversal_reason,omitempty"`
	TotalDebit          float64          `json:"total_debit"`
	TotalCredit         float64          `json:"total_credit"`
	Description         string           `json:"description"`
	CreatedBy           string           `json:"created_by"`
	ApprovedBy          *string          `json:"approved_by,omitempty"`
	PostedBy            *string          `json:"posted_by,omitempty"`
	PostedAt            *time.Time       `json:"posted_at,omitempty"`
	CreatedAt           time.Time        `json:"created_at"`
	Lines               []AccJournalLine `json:"lines,omitempty"`
}

type AccJournalLineInput struct {
	AccountID        int64   `json:"account_id" binding:"required"`
	Debit            float64 `json:"debit"`
	Credit           float64 `json:"credit"`
	BranchID         *int64  `json:"branch_id"`
	OutletID         *int64  `json:"outlet_id"`
	WarehouseID      *int64  `json:"warehouse_id"`
	EventCode        string  `json:"event_code"`
	CostCenter       string  `json:"cost_center"`
	PartnerType      string  `json:"partner_type"`
	PartnerID        string  `json:"partner_id"`
	TaxCode          string  `json:"tax_code"`
	TaxRate          float64 `json:"tax_rate"`
	TaxBaseAmount    float64 `json:"tax_base_amount"`
	CashflowCategory string  `json:"cashflow_category"`
	Memo             string  `json:"memo"`
}

type AccJournalCreateInput struct {
	EntityID      int64                 `json:"entity_id"`
	BranchID      *int64                `json:"branch_id"`
	OutletID      *int64                `json:"outlet_id"`
	JournalDate   string                `json:"journal_date" binding:"required"`
	JournalType   string                `json:"journal_type"`
	SourceDocNo   string                `json:"source_doc_no"`
	Description   string                `json:"description" binding:"required"`
	PostImmediate bool                  `json:"post_immediate"`
	Lines         []AccJournalLineInput `json:"lines" binding:"required,min=2"`
}

type AccJournalReverseInput struct {
	ReversalDate string `json:"reversal_date"`
	Reason       string `json:"reason" binding:"required"`
}

type AccJournalFilter struct {
	TenantID     *int64
	EntityID     int64
	StartDate    string
	EndDate      string
	Status       string
	JournalType  string
	SourceModule string
	Search       string
	Limit        int
}

type AccAutoPostBatchInput struct {
	EntityID  int64  `json:"entity_id"`
	StartDate string `json:"start_date"`
	EndDate   string `json:"end_date"`
	Limit     int    `json:"limit"`
}

type AccAutoPostBatchResult struct {
	SalesPosted                 int      `json:"sales_posted"`
	SalesSkippedVoid            int      `json:"sales_skipped_void"`
	GoodsIssuesPosted           int      `json:"goods_issues_posted"`
	GoodsIssuesExempt           int      `json:"goods_issues_exempt"`
	EODPosted                   int      `json:"eod_posted"`
	EODZero                     int      `json:"eod_zero"`
	GRNPosted                   int      `json:"grn_posted"`
	GRNExempt                   int      `json:"grn_exempt"`
	SupplierSettlementsPosted   int      `json:"supplier_settlements_posted"`
	SupplierPaymentsPosted      int      `json:"supplier_payments_posted"`
	EventDPPosted               int      `json:"event_dp_posted"`
	PICCommissionsPosted        int      `json:"pic_commissions_posted"`
	PICCommissionPaymentsPosted int      `json:"pic_commission_payments_posted"`
	FailedCount                 int      `json:"failed_count"`
	Errors                      []string `json:"errors,omitempty"`
}

type AccUnpostedItem struct {
	Module      string  `json:"module"`
	DocID       string  `json:"doc_id"`
	DocNo       string  `json:"doc_no"`
	DocDate     string  `json:"doc_date"`
	Description string  `json:"description"`
	Amount      float64 `json:"amount"`
	Status      string  `json:"status"`
	JournalID   *int64  `json:"journal_id,omitempty"`
}

type AccOpenItem struct {
	OpenItemID      int64      `json:"open_item_id"`
	EntityID        int64      `json:"entity_id"`
	OutletID        *int64     `json:"outlet_id,omitempty"`
	ItemCategory    string     `json:"item_category"`
	AccountID       int64      `json:"account_id"`
	AccountCode     string     `json:"account_code"`
	AccountName     string     `json:"account_name"`
	PartnerType     string     `json:"partner_type"`
	PartnerID       string     `json:"partner_id"`
	PartnerName     *string    `json:"partner_name,omitempty"`
	SourceModule    string     `json:"source_module"`
	SourceDocNo     string     `json:"source_doc_no"`
	JournalID       *int64     `json:"journal_id,omitempty"`
	DocDate         string     `json:"doc_date"`
	DueDate         string     `json:"due_date"`
	OriginalAmount  float64    `json:"original_amount"`
	SettledAmount   float64    `json:"settled_amount"`
	RemainingAmount float64    `json:"remaining_amount"`
	Status          string     `json:"status"`
	DaysOverdue     int        `json:"days_overdue"`
	AgingBucket     string     `json:"aging_bucket"`
	LastSettledAt   *time.Time `json:"last_settled_at,omitempty"`
}

type AccReconciliation struct {
	ReconciliationID  int64     `json:"reconciliation_id"`
	ReconcileNo       string    `json:"reconcile_no"`
	EntityID          int64     `json:"entity_id"`
	OutletID          *int64    `json:"outlet_id,omitempty"`
	ReconcileType     string    `json:"reconcile_type"`
	ClearingAccountID int64     `json:"clearing_account_id"`
	ClearingAccCode   string    `json:"clearing_account_code"`
	ClearingAccName   string    `json:"clearing_account_name"`
	BankAccountID     int64     `json:"bank_account_id"`
	BankAccCode       string    `json:"bank_account_code"`
	BankAccName       string    `json:"bank_account_name"`
	ReconcileDate     string    `json:"reconcile_date"`
	BankRefNo         *string   `json:"bank_ref_no,omitempty"`
	ExpectedAmount    float64   `json:"expected_amount"`
	ActualBankAmount  float64   `json:"actual_bank_amount"`
	MDRFeeAmount      float64   `json:"mdr_fee_amount"`
	VarianceAmount    float64   `json:"variance_amount"`
	VarianceReason    *string   `json:"variance_reason,omitempty"`
	JournalID         *int64    `json:"journal_id,omitempty"`
	Status            string    `json:"status"`
	CreatedBy         string    `json:"created_by"`
	CreatedAt         time.Time `json:"created_at"`
}

type AccReconcileCreateInput struct {
	EntityID          int64   `json:"entity_id"`
	OutletID          *int64  `json:"outlet_id"`
	ReconcileType     string  `json:"reconcile_type" binding:"required"`
	ClearingAccountID int64   `json:"clearing_account_id" binding:"required"`
	BankAccountID     int64   `json:"bank_account_id" binding:"required"`
	ReconcileDate     string  `json:"reconcile_date" binding:"required"`
	BankRefNo         string  `json:"bank_ref_no"`
	ExpectedAmount    float64 `json:"expected_amount" binding:"gt=0"`
	ActualBankAmount  float64 `json:"actual_bank_amount"`
	MDRFeeAmount      float64 `json:"mdr_fee_amount"`
	VarianceReason    string  `json:"variance_reason"`
	PostImmediate     bool    `json:"post_immediate"`
}

type AccTrialBalanceRow struct {
	AccountID      int64   `json:"account_id"`
	AccountCode    string  `json:"account_code"`
	AccountName    string  `json:"account_name"`
	AccountType    string  `json:"account_type"`
	NormalBalance  string  `json:"normal_balance"`
	OpeningBalance float64 `json:"opening_balance"`
	PeriodDebit    float64 `json:"period_debit"`
	PeriodCredit   float64 `json:"period_credit"`
	EndingDebit    float64 `json:"ending_debit"`
	EndingCredit   float64 `json:"ending_credit"`
}

type AccGeneralLedgerRow struct {
	JournalID      int64   `json:"journal_id"`
	JournalNo      string  `json:"journal_no"`
	JournalDate    string  `json:"journal_date"`
	JournalType    string  `json:"journal_type"`
	SourceModule   string  `json:"source_module"`
	SourceDocNo    string  `json:"source_doc_no"`
	Description    string  `json:"description"`
	Memo           string  `json:"memo"`
	EventCode      string  `json:"event_code"`
	PartnerID      string  `json:"partner_id"`
	Debit          float64 `json:"debit"`
	Credit         float64 `json:"credit"`
	RunningBalance float64 `json:"running_balance"`
}

type AccReportLineItem struct {
	AccountID   int64   `json:"account_id"`
	AccountCode string  `json:"account_code"`
	AccountName string  `json:"account_name"`
	AccountType string  `json:"account_type"`
	ReportGroup string  `json:"report_group"`
	Amount      float64 `json:"amount"`
}

type AccProfitLossReport struct {
	EntityID      int64               `json:"entity_id"`
	StartDate     string              `json:"start_date"`
	EndDate       string              `json:"end_date"`
	Revenues      []AccReportLineItem `json:"revenues"`
	COGS          []AccReportLineItem `json:"cogs"`
	Expenses      []AccReportLineItem `json:"expenses"`
	Others        []AccReportLineItem `json:"others"`
	TotalRevenue  float64             `json:"total_revenue"`
	TotalCOGS     float64             `json:"total_cogs"`
	GrossProfit   float64             `json:"gross_profit"`
	TotalExpense  float64             `json:"total_expense"`
	TotalOtherNet float64             `json:"total_other_net"`
	NetProfit     float64             `json:"net_profit"`
}

type AccBalanceSheetReport struct {
	EntityID            int64               `json:"entity_id"`
	AsOfDate            string              `json:"as_of_date"`
	Assets              []AccReportLineItem `json:"assets"`
	Liabilities         []AccReportLineItem `json:"liabilities"`
	Equities            []AccReportLineItem `json:"equities"`
	TotalAssets         float64             `json:"total_assets"`
	TotalLiabilities    float64             `json:"total_liabilities"`
	TotalEquity         float64             `json:"total_equity"`
	CurrentPeriodProfit float64             `json:"current_period_profit"`
	TotalLiabAndEquity  float64             `json:"total_liab_and_equity"`
	IsBalanced          bool                `json:"is_balanced"`
}

type AccCashFlowRow struct {
	Category    string  `json:"category"`
	AccountCode string  `json:"account_code"`
	AccountName string  `json:"account_name"`
	CashIn      float64 `json:"cash_in"`
	CashOut     float64 `json:"cash_out"`
	NetCash     float64 `json:"net_cash"`
}

type AccTaxSummaryRow struct {
	TaxCode       string  `json:"tax_code"`
	TaxRate       float64 `json:"tax_rate"`
	TxCount       int64   `json:"tx_count"`
	TaxBaseAmount float64 `json:"tax_base_amount"`
	TaxAmount     float64 `json:"tax_amount"`
}

type AccPendingCutOffSummary struct {
	DraftJournalsCount      int64   `json:"draft_journals_count"`
	DraftJournalsAmount     float64 `json:"draft_journals_amount"`
	PendingSalesCount       int64   `json:"pending_sales_count"`
	PendingSalesAmount      float64 `json:"pending_sales_amount"`
	PendingGoodsIssueCount  int64   `json:"pending_goods_issue_count"`
	PendingGoodsIssueHPP    float64 `json:"pending_goods_issue_hpp"`
	PendingEODCount         int64   `json:"pending_eod_count"`
	PendingEODAmount        float64 `json:"pending_eod_amount"`
	PendingGRNCount         int64   `json:"pending_grn_count"`
	PendingGRNAmount        float64 `json:"pending_grn_amount"`
	PendingSettlementCount  int64   `json:"pending_settlement_count"`
	PendingSettlementAmount float64 `json:"pending_settlement_amount"`
	PendingEventDPCount     int64   `json:"pending_event_dp_count"`
	PendingEventDPAmount    float64 `json:"pending_event_dp_amount"`
	PendingCommissionCount  int64   `json:"pending_commission_count"`
	PendingCommissionAmount float64 `json:"pending_commission_amount"`
	OpenItemsCount          int64   `json:"open_items_count"`
	OpenItemsRemaining      float64 `json:"open_items_remaining"`
	UnreconciledLinesCount  int64   `json:"unreconciled_lines_count"`
	UnreconciledLinesAmount float64 `json:"unreconciled_lines_amount"`
}

type AccPeriodCloseReadiness struct {
	PeriodID                  int64    `json:"period_id"`
	EntityID                  int64    `json:"entity_id"`
	PeriodCode                string   `json:"period_code"`
	StartDate                 string   `json:"start_date"`
	EndDate                   string   `json:"end_date"`
	Status                    string   `json:"status"`
	DraftJournalsCount        int64    `json:"draft_journals_count"`
	UnbalancedJournalsCount   int64    `json:"unbalanced_journals_count"`
	PendingSalesCount         int64    `json:"pending_sales_count"`
	PendingGoodsIssueCount    int64    `json:"pending_goods_issue_count"`
	PendingEODCount           int64    `json:"pending_eod_count"`
	PendingGRNCount           int64    `json:"pending_grn_count"`
	PendingSettlementCount    int64    `json:"pending_settlement_count"`
	PendingEventDPCount       int64    `json:"pending_event_dp_count"`
	PendingCommissionCount    int64    `json:"pending_commission_count"`
	TotalBlockers             int64    `json:"total_blockers"`
	IsReady                   bool     `json:"is_ready"`
	BlockingDetails           []string `json:"blocking_details,omitempty"`
	EstimatedNetIncome        float64  `json:"estimated_net_income"`
	HasExistingClosingJournal bool     `json:"has_existing_closing_journal"`
}

type AccPeriodCloseInput struct {
	GenerateClosingJournal bool `json:"generate_closing_journal"`
	CarryForwardBalances   bool `json:"carry_forward_balances"`
	ForceIgnorePending     bool `json:"force_ignore_pending"`
}

type AccPeriodCloseResult struct {
	Period               AccPeriod               `json:"period"`
	ClosingJournalID     *int64                  `json:"closing_journal_id,omitempty"`
	ClosingJournalNo     string                  `json:"closing_journal_no,omitempty"`
	NetIncome            float64                 `json:"net_income"`
	CarriedAccountsCount int                     `json:"carried_accounts_count"`
	NextPeriodCode       string                  `json:"next_period_code,omitempty"`
	Readiness            AccPeriodCloseReadiness `json:"readiness"`
}

type AccUnpostedTarget struct {
	Module string `json:"module" binding:"required"`
	DocID  string `json:"doc_id" binding:"required"`
}

type AccUnpostedPreviewInput struct {
	EntityID int64  `json:"entity_id"`
	Module   string `json:"module" binding:"required"`
	DocID    string `json:"doc_id" binding:"required"`
}

type AccUnpostedPreviewLine struct {
	LineNo      int     `json:"line_no"`
	AccountID   int64   `json:"account_id"`
	AccountCode string  `json:"account_code"`
	AccountName string  `json:"account_name"`
	Debit       float64 `json:"debit"`
	Credit      float64 `json:"credit"`
	Memo        string  `json:"memo,omitempty"`
	EventCode   string  `json:"event_code,omitempty"`
	PartnerID   string  `json:"partner_id,omitempty"`
}

type AccUnpostedPreviewResult struct {
	Module      string                   `json:"module"`
	DocID       string                   `json:"doc_id"`
	DocNo       string                   `json:"doc_no"`
	JournalDate string                   `json:"journal_date"`
	JournalType string                   `json:"journal_type"`
	Description string                   `json:"description"`
	WillSkip    bool                     `json:"will_skip"`
	SkipReason  string                   `json:"skip_reason,omitempty"`
	TotalDebit  float64                  `json:"total_debit"`
	TotalCredit float64                  `json:"total_credit"`
	IsBalanced  bool                     `json:"is_balanced"`
	Lines       []AccUnpostedPreviewLine `json:"lines"`
}

type AccPostSelectedInput struct {
	EntityID int64               `json:"entity_id"`
	Items    []AccUnpostedTarget `json:"items" binding:"required,min=1"`
}

type AccPostSelectedItemResult struct {
	Module    string `json:"module"`
	DocID     string `json:"doc_id"`
	DocNo     string `json:"doc_no,omitempty"`
	Status    string `json:"status"` // POSTED, SKIPPED, FAILED
	JournalID *int64 `json:"journal_id,omitempty"`
	JournalNo string `json:"journal_no,omitempty"`
	Error     string `json:"error,omitempty"`
}

type AccPostSelectedResult struct {
	PostedCount  int                         `json:"posted_count"`
	SkippedCount int                         `json:"skipped_count"`
	FailedCount  int                         `json:"failed_count"`
	Results      []AccPostSelectedItemResult `json:"results"`
}

type AccountingRepository interface {
	ListCOA(ctx context.Context, tenantID *int64, entityID int64, accountType, search string, includeInactive bool) ([]AccCOA, error)
	UpsertCOA(ctx context.Context, tenantID *int64, in AccCOAUpsertInput, actor string) (*AccCOA, error)
	DeactivateCOA(ctx context.Context, tenantID *int64, accountID int64, actor string) error
	ListMappings(ctx context.Context, tenantID *int64, entityID int64) ([]AccMapping, error)
	UpsertMapping(ctx context.Context, tenantID *int64, in AccMappingUpsertInput, actor string) (*AccMapping, error)
	ListPeriods(ctx context.Context, tenantID *int64, entityID int64, fiscalYear int) ([]AccPeriod, error)
	EnsureYearPeriods(ctx context.Context, tenantID *int64, entityID int64, fiscalYear int) ([]AccPeriod, error)
	UpdatePeriodStatus(ctx context.Context, tenantID *int64, periodID int64, status, reason, actor string) (*AccPeriod, error)
	GetPeriodCloseReadiness(ctx context.Context, tenantID *int64, periodID int64) (*AccPeriodCloseReadiness, error)
	ExecutePeriodClose(ctx context.Context, tenantID *int64, periodID int64, in AccPeriodCloseInput, actor string) (*AccPeriodCloseResult, error)
	ListJournals(ctx context.Context, f AccJournalFilter) ([]AccJournalEntry, error)
	GetJournalByID(ctx context.Context, tenantID *int64, journalID int64) (*AccJournalEntry, error)
	CreateManualJournal(ctx context.Context, tenantID *int64, in AccJournalCreateInput, actor string) (*AccJournalEntry, error)
	PostDraftJournal(ctx context.Context, tenantID *int64, journalID int64, actor string) (*AccJournalEntry, error)
	ReverseJournal(ctx context.Context, tenantID *int64, journalID int64, in AccJournalReverseInput, actor string) (*AccJournalEntry, error)
	AutoPostPendingBatch(ctx context.Context, tenantID *int64, in AccAutoPostBatchInput, actor string) (*AccAutoPostBatchResult, error)
	ListUnpostedQueue(ctx context.Context, tenantID *int64, entityID int64, module string, limit int) ([]AccUnpostedItem, error)
	PreviewUnpostedItem(ctx context.Context, tenantID *int64, in AccUnpostedPreviewInput) (*AccUnpostedPreviewResult, error)
	PostSelectedUnposted(ctx context.Context, tenantID *int64, in AccPostSelectedInput, actor string) (*AccPostSelectedResult, error)
	// Finance Phase 1: Multi-Currency & Cash/Bank Treasury
	ListCurrencies(ctx context.Context, includeInactive bool) ([]FinCurrency, error)
	UpsertCurrency(ctx context.Context, in FinCurrencyUpsertInput) (*FinCurrency, error)
	ListExchangeRates(ctx context.Context, tenantID *int64, entityID int64, fromCurrency, rateType string, limit int) ([]FinExchangeRate, error)
	UpsertExchangeRate(ctx context.Context, tenantID *int64, in FinExchangeRateUpsertInput, actor string) (*FinExchangeRate, error)
	ResolveExchangeRate(ctx context.Context, tenantID *int64, entityID int64, fromCurrency, rateType, targetDate string) (*FinResolvedRate, error)
	GetCashBankPositions(ctx context.Context, tenantID *int64, entityID int64, asOfDate string) ([]FinCashPosition, error)
	ListCashVouchers(ctx context.Context, f FinCashVoucherFilter) ([]FinCashVoucher, error)
	GetCashVoucherByID(ctx context.Context, tenantID *int64, voucherID int64) (*FinCashVoucher, error)
	CreateCashVoucher(ctx context.Context, tenantID *int64, in FinCashVoucherCreateInput, actor string) (*FinCashVoucher, error)
	PostCashVoucher(ctx context.Context, tenantID *int64, voucherID int64, actor string) (*FinCashVoucher, error)
	VoidCashVoucher(ctx context.Context, tenantID *int64, voucherID int64, in FinCashVoucherVoidInput, actor string) (*FinCashVoucher, error)
	// Org Scope 4-Level & Lazy Financial Drill-Down (Holding -> Entity -> Branch -> Outlet)
	ResolveUserOrgScope(ctx context.Context, claims *AuthClaims) (*EffectiveOrgScope, error)
	GetScopedOrgHierarchy(ctx context.Context, claims *AuthClaims) (*ScopedOrgHierarchyResponse, error)
	GetFinancialScopeDrilldown(ctx context.Context, claims *AuthClaims, req AccScopeDrilldownRequest) (*AccScopeDrilldownResponse, error)
	ListReconciliations(ctx context.Context, tenantID *int64, entityID int64) ([]AccReconciliation, error)
	CreateReconciliation(ctx context.Context, tenantID *int64, in AccReconcileCreateInput, actor string) (*AccReconciliation, error)
	ListOpenItems(ctx context.Context, tenantID *int64, entityID int64, category, status string) ([]AccOpenItem, error)
	GetTrialBalance(ctx context.Context, tenantID *int64, entityID int64, startDate, endDate string, outletID *int64) ([]AccTrialBalanceRow, error)
	GetGeneralLedger(ctx context.Context, tenantID *int64, entityID, accountID int64, startDate, endDate string) (float64, []AccGeneralLedgerRow, error)
	GetProfitLoss(ctx context.Context, tenantID *int64, entityID int64, startDate, endDate string, outletID *int64, eventCode string) (*AccProfitLossReport, error)
	GetBalanceSheet(ctx context.Context, tenantID *int64, entityID int64, asOfDate string) (*AccBalanceSheetReport, error)
	GetCashFlowSummary(ctx context.Context, tenantID *int64, entityID int64, startDate, endDate string) ([]AccCashFlowRow, error)
	GetTaxSummary(ctx context.Context, tenantID *int64, entityID int64, startDate, endDate string) ([]AccTaxSummaryRow, error)
	GetPendingCutOffSummary(ctx context.Context, tenantID *int64, entityID int64) (*AccPendingCutOffSummary, error)
	// Finance Phase 2: AR Invoice B2B, AP Vendor Bill (3-Way Match), Partial Payment Allocation & HRIS 1202.01
	ListEventBillingCandidates(ctx context.Context, tenantID *int64, entityID int64, search string, limit int) ([]FinEventBillingCandidate, error)
	ListARInvoices(ctx context.Context, f FinDocListFilter) ([]FinARInvoice, error)
	GetARInvoiceByID(ctx context.Context, tenantID *int64, invoiceID int64) (*FinARInvoice, error)
	CreateARInvoice(ctx context.Context, tenantID *int64, in FinARInvoiceCreateInput, actor string) (*FinARInvoice, error)
	PostARInvoice(ctx context.Context, tenantID *int64, invoiceID int64, actor string) (*FinARInvoice, error)
	VoidARInvoice(ctx context.Context, tenantID *int64, invoiceID int64, reason, actor string) (*FinARInvoice, error)
	ListAPReceiptCandidates(ctx context.Context, tenantID *int64, entityID int64, vendorCode, search string, limit int) (*FinAPReceiptCandidatesResponse, error)
	PreviewAPBillThreeWayMatch(ctx context.Context, tenantID *int64, entityID int64, poID, grnID *int64, billAmount float64) (*FinThreeWayMatchPreview, error)
	ListAPBills(ctx context.Context, f FinDocListFilter) ([]FinAPBill, error)
	GetAPBillByID(ctx context.Context, tenantID *int64, billID int64) (*FinAPBill, error)
	CreateAPBill(ctx context.Context, tenantID *int64, in FinAPBillCreateInput, actor string) (*FinAPBill, error)
	PostAPBill(ctx context.Context, tenantID *int64, billID int64, actor string) (*FinAPBill, error)
	VoidAPBill(ctx context.Context, tenantID *int64, billID int64, reason, actor string) (*FinAPBill, error)
	ListPaymentAllocations(ctx context.Context, f FinDocListFilter, allocType string) ([]FinPaymentAllocation, error)
	GetPaymentAllocationByID(ctx context.Context, tenantID *int64, allocationID int64) (*FinPaymentAllocation, error)
	CreatePaymentAllocation(ctx context.Context, tenantID *int64, in FinPaymentAllocationCreateInput, actor string) (*FinPaymentAllocation, error)
	VoidPaymentAllocation(ctx context.Context, tenantID *int64, allocationID int64, reason, actor string) (*FinPaymentAllocation, error)
	ListHRISDeductionBatches(ctx context.Context, tenantID *int64, entityID int64) ([]FinHRISDeductionBatchRow, error)
	SettleHRISDeductionBatch(ctx context.Context, tenantID *int64, in FinHRISBatchSettleInput, actor string) (*FinPaymentAllocation, error)
	// Finance Phase 3: Fixed Assets (PSAK 216) & Month-End FX Revaluation (PSAK 221)
	ListFixedAssets(ctx context.Context, f AccFixedAssetFilter) ([]AccFixedAsset, error)
	GetFixedAssetByID(ctx context.Context, tenantID *int64, assetID int64) (*AccFixedAsset, error)
	CreateFixedAsset(ctx context.Context, tenantID *int64, in AccFixedAssetCreateInput, actor string) (*AccFixedAsset, error)
	PreviewMonthlyDepreciation(ctx context.Context, tenantID *int64, entityID int64, year, month int) (*AccDepreciationPreviewResult, error)
	RunMonthlyDepreciation(ctx context.Context, tenantID *int64, in AccRunDepreciationInput, actor string) (*AccRunDepreciationResult, error)
	ListDepreciationHistory(ctx context.Context, tenantID *int64, entityID, assetID int64, year int) ([]AccDepreciationScheduleRow, error)
	DisposeFixedAsset(ctx context.Context, tenantID *int64, assetID int64, in AccDisposeAssetInput, actor string) (*AccFixedAsset, error)
	PreviewFXRevaluation(ctx context.Context, tenantID *int64, entityID int64, revalDate string, ratesOverride map[string]float64) (*FinFXRevalPreview, error)
	ExecuteFXRevaluation(ctx context.Context, tenantID *int64, in FinFXRevalExecuteInput, actor string) (*FinFXRevaluation, error)
	ListFXRevaluations(ctx context.Context, tenantID *int64, entityID int64) ([]FinFXRevaluation, error)
	GetFXRevaluationByID(ctx context.Context, tenantID *int64, revalID int64) (*FinFXRevaluation, error)
	VoidFXRevaluation(ctx context.Context, tenantID *int64, revalID int64, reason, actor string) (*FinFXRevaluation, error)
	// Product Line Maintenance (Config-Driven Consignment vs Outright Accounting)
	ListProductLines(ctx context.Context, tenantID *int64, entityID int64, includeInactive bool) ([]AccProductLine, error)
	UpsertProductLine(ctx context.Context, tenantID *int64, in AccProductLineUpsertInput, actor string) (*AccProductLine, error)
	BulkAssignProductLine(ctx context.Context, tenantID *int64, in AccProductLineBulkAssignInput, actor string) (*AccProductLineBulkAssignResult, error)
}
