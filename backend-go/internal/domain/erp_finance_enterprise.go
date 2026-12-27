package domain

import "time"

// ============================================================================
// ERP Fase 8A: Finance Enterprise Lanjutan
//   1. Fixed Assets (FA) Full Lifecycle
//   2. Multi-Currency & Forex Revaluation
//   3. Treasury Cash Advance (Bon Sementara / Dropping) & Cross-Budget
//   4. Direct/Indirect Cash Flow & Rosetta Financial Statement Mapper
// ============================================================================

type FAMovement struct {
	MoveID       int64     `json:"move_id"`
	AssetID      int64     `json:"asset_id"`
	MoveType     string    `json:"move_type"`
	MoveDate     string    `json:"move_date"`
	FromAssignee string    `json:"from_assignee"`
	ToAssignee   string    `json:"to_assignee"`
	FromLocation string    `json:"from_location"`
	ToLocation   string    `json:"to_location"`
	Notes        string    `json:"notes,omitempty"`
	CreatedBy    string    `json:"created_by,omitempty"`
	CreatedAt    time.Time `json:"created_at"`
}

type FAAsset struct {
	AssetID              int64        `json:"asset_id"`
	AssetNo              string       `json:"asset_no"`
	EntityID             int64        `json:"entity_id"`
	AssetName            string       `json:"asset_name"`
	AssetCategory        string       `json:"asset_category"`
	SerialNo             string       `json:"serial_no"`
	Barcode              string       `json:"barcode"`
	AcquisitionDate      string       `json:"acquisition_date"`
	ServiceDate          string       `json:"service_date"`
	AcquisitionCost      float64      `json:"acquisition_cost"`
	SalvageValue         float64      `json:"salvage_value"`
	UsefulLifeMonths     int          `json:"useful_life_months"`
	DeprMethod           string       `json:"depr_method"`
	AccumDepr            float64      `json:"accum_depr"`
	NetBookValue         float64      `json:"net_book_value"`
	LastDeprPeriod       string       `json:"last_depr_period"`
	AssignedTo           string       `json:"assigned_to"`
	Department           string       `json:"department"`
	LocationName         string       `json:"location_name"`
	RefPONo              string       `json:"ref_po_no"`
	AssetAccountID       *int64       `json:"asset_account_id,omitempty"`
	DeprExpenseAccountID *int64       `json:"depr_expense_account_id,omitempty"`
	AccumDeprAccountID   *int64       `json:"accum_depr_account_id,omitempty"`
	Status               string       `json:"status"`
	DisposalDate         string       `json:"disposal_date,omitempty"`
	DisposalAmount       float64      `json:"disposal_amount"`
	DisposalGainLoss     float64      `json:"disposal_gain_loss"`
	DisposalJournalID    *int64       `json:"disposal_journal_id,omitempty"`
	Notes                string       `json:"notes,omitempty"`
	CreatedBy            string       `json:"created_by,omitempty"`
	CreatedAt            time.Time    `json:"created_at"`
	Movements            []FAMovement `json:"movements,omitempty"`
}

type FAAssetCreateInput struct {
	EntityID             int64   `json:"entity_id"`
	AssetName            string  `json:"asset_name"`
	AssetCategory        string  `json:"asset_category"`
	SerialNo             string  `json:"serial_no"`
	Barcode              string  `json:"barcode"`
	AcquisitionDate      string  `json:"acquisition_date"`
	ServiceDate          string  `json:"service_date"`
	AcquisitionCost      float64 `json:"acquisition_cost"`
	SalvageValue         float64 `json:"salvage_value"`
	UsefulLifeMonths     int     `json:"useful_life_months"`
	DeprMethod           string  `json:"depr_method"`
	AssignedTo           string  `json:"assigned_to"`
	Department           string  `json:"department"`
	LocationName         string  `json:"location_name"`
	RefPONo              string  `json:"ref_po_no"`
	AssetAccountID       *int64  `json:"asset_account_id,omitempty"`
	DeprExpenseAccountID *int64  `json:"depr_expense_account_id,omitempty"`
	AccumDeprAccountID   *int64  `json:"accum_depr_account_id,omitempty"`
	Notes                string  `json:"notes"`
}

type FAMoveInput struct {
	MoveType   string `json:"move_type"`
	ToAssignee string `json:"to_assignee"`
	ToLocation string `json:"to_location"`
	Notes      string `json:"notes"`
}

type FADisposeInput struct {
	DisposalDate   string  `json:"disposal_date"`
	DisposalAmount float64 `json:"disposal_amount"`
	Notes          string  `json:"notes"`
}

type FADepreciationLine struct {
	LineID      int64   `json:"line_id"`
	RunID       int64   `json:"run_id"`
	AssetID     int64   `json:"asset_id"`
	AssetNo     string  `json:"asset_no"`
	AssetName   string  `json:"asset_name"`
	DeprMethod  string  `json:"depr_method"`
	DeprAmount  float64 `json:"depr_amount"`
	AccumBefore float64 `json:"accum_before"`
	AccumAfter  float64 `json:"accum_after"`
	NBVAfter    float64 `json:"nbv_after"`
}

type FADepreciationRun struct {
	RunID           int64                `json:"run_id"`
	RunNo           string               `json:"run_no"`
	EntityID        int64                `json:"entity_id"`
	PeriodYM        string               `json:"period_ym"`
	AssetCount      int                  `json:"asset_count"`
	TotalDeprAmount float64              `json:"total_depr_amount"`
	JournalID       *int64               `json:"journal_id,omitempty"`
	Status          string               `json:"status"`
	CreatedBy       string               `json:"created_by,omitempty"`
	CreatedAt       time.Time            `json:"created_at"`
	Lines           []FADepreciationLine `json:"lines,omitempty"`
}

type FADeprRunExecuteInput struct {
	EntityID int64  `json:"entity_id"`
	PeriodYM string `json:"period_ym"`
}

// --- Multi-Currency & Forex ---

type ERPCurrency struct {
	CurrencyID          int64     `json:"currency_id"`
	CurrencyCode        string    `json:"currency_code"`
	CurrencyName        string    `json:"currency_name"`
	Symbol              string    `json:"symbol"`
	IsBase              bool      `json:"is_base"`
	IsActive            bool      `json:"is_active"`
	UnrealGainAccountID *int64    `json:"unreal_gain_account_id,omitempty"`
	UnrealLossAccountID *int64    `json:"unreal_loss_account_id,omitempty"`
	RealGainAccountID   *int64    `json:"real_gain_account_id,omitempty"`
	RealLossAccountID   *int64    `json:"real_loss_account_id,omitempty"`
	UpdatedAt           time.Time `json:"updated_at"`
}

type ERPCurrencyUpsertInput struct {
	CurrencyCode        string `json:"currency_code"`
	CurrencyName        string `json:"currency_name"`
	Symbol              string `json:"symbol"`
	IsBase              bool   `json:"is_base"`
	IsActive            *bool  `json:"is_active,omitempty"`
	UnrealGainAccountID *int64 `json:"unreal_gain_account_id,omitempty"`
	UnrealLossAccountID *int64 `json:"unreal_loss_account_id,omitempty"`
	RealGainAccountID   *int64 `json:"real_gain_account_id,omitempty"`
	RealLossAccountID   *int64 `json:"real_loss_account_id,omitempty"`
}

type ERPExchangeRate struct {
	RateID        int64     `json:"rate_id"`
	CurrencyCode  string    `json:"currency_code"`
	EffectiveDate string    `json:"effective_date"`
	RateToBase    float64   `json:"rate_to_base"`
	Source        string    `json:"source"`
	CreatedBy     string    `json:"created_by,omitempty"`
	CreatedAt     time.Time `json:"created_at"`
}

type ERPExchangeRateInput struct {
	CurrencyCode  string  `json:"currency_code"`
	EffectiveDate string  `json:"effective_date"`
	RateToBase    float64 `json:"rate_to_base"`
	Source        string  `json:"source"`
}

type FinForexReval struct {
	RevalID        int64     `json:"reval_id"`
	RevalNo        string    `json:"reval_no"`
	EntityID       int64     `json:"entity_id"`
	PeriodYM       string    `json:"period_ym"`
	CurrencyCode   string    `json:"currency_code"`
	ForeignBalance float64   `json:"foreign_balance"`
	BookRate       float64   `json:"book_rate"`
	ClosingRate    float64   `json:"closing_rate"`
	GainLossAmount float64   `json:"gain_loss_amount"`
	JournalID      *int64    `json:"journal_id,omitempty"`
	Status         string    `json:"status"`
	Notes          string    `json:"notes,omitempty"`
	CreatedBy      string    `json:"created_by,omitempty"`
	CreatedAt      time.Time `json:"created_at"`
}

type FinForexRevalInput struct {
	EntityID       int64   `json:"entity_id"`
	PeriodYM       string  `json:"period_ym"`
	CurrencyCode   string  `json:"currency_code"`
	ForeignBalance float64 `json:"foreign_balance"`
	BookRate       float64 `json:"book_rate"`
	ClosingRate    float64 `json:"closing_rate"`
	Notes          string  `json:"notes"`
}

// --- Treasury Cash Advance & Cross-Budget ---

type FinCashAdvance struct {
	AdvID             int64      `json:"adv_id"`
	AdvNo             string     `json:"adv_no"`
	EntityID          int64      `json:"entity_id"`
	AdvType           string     `json:"adv_type"`
	RequestDate       string     `json:"request_date"`
	HolderName        string     `json:"holder_name"`
	Department        string     `json:"department"`
	Purpose           string     `json:"purpose"`
	AmountRequested   float64    `json:"amount_requested"`
	AmountDisbursed   float64    `json:"amount_disbursed"`
	AmountRealized    float64    `json:"amount_realized"`
	AmountRefunded    float64    `json:"amount_refunded"`
	DisbursedAt       *time.Time `json:"disbursed_at,omitempty"`
	SettledAt         *time.Time `json:"settled_at,omitempty"`
	DisburseJournalID *int64     `json:"disburse_journal_id,omitempty"`
	SettleJournalID   *int64     `json:"settle_journal_id,omitempty"`
	Status            string     `json:"status"`
	ApprovedBy        string     `json:"approved_by,omitempty"`
	Notes             string     `json:"notes,omitempty"`
	CreatedBy         string     `json:"created_by,omitempty"`
	CreatedAt         time.Time  `json:"created_at"`
}

type FinCashAdvanceCreateInput struct {
	EntityID        int64   `json:"entity_id"`
	AdvType         string  `json:"adv_type"`
	HolderName      string  `json:"holder_name"`
	Department      string  `json:"department"`
	Purpose         string  `json:"purpose"`
	AmountRequested float64 `json:"amount_requested"`
	Notes           string  `json:"notes"`
}

type FinCashAdvanceSettleInput struct {
	AmountRealized float64 `json:"amount_realized"`
	Notes          string  `json:"notes"`
}

type FinCrossBudget struct {
	CBGID           int64      `json:"cbg_id"`
	CBGNo           string     `json:"cbg_no"`
	EntityID        int64      `json:"entity_id"`
	BudgetID        int64      `json:"budget_id"`
	BudgetNo        string     `json:"budget_no,omitempty"`
	FromLineID      int64      `json:"from_line_id"`
	ToLineID        int64      `json:"to_line_id"`
	FromAccountCode string     `json:"from_account_code"`
	ToAccountCode   string     `json:"to_account_code"`
	TransferAmount  float64    `json:"transfer_amount"`
	Reason          string     `json:"reason"`
	Status          string     `json:"status"`
	ApprovedBy      string     `json:"approved_by,omitempty"`
	ApprovedAt      *time.Time `json:"approved_at,omitempty"`
	CreatedBy       string     `json:"created_by,omitempty"`
	CreatedAt       time.Time  `json:"created_at"`
}

type FinCrossBudgetCreateInput struct {
	EntityID       int64   `json:"entity_id"`
	BudgetID       int64   `json:"budget_id"`
	FromLineID     int64   `json:"from_line_id"`
	ToLineID       int64   `json:"to_line_id"`
	TransferAmount float64 `json:"transfer_amount"`
	Reason         string  `json:"reason"`
}

// --- Cash Flow & Rosetta Statement Mapper ---

type FinCFRule struct {
	RuleID        int64  `json:"rule_id"`
	Method        string `json:"method"`
	Section       string `json:"section"`
	LineLabel     string `json:"line_label"`
	AccountPrefix string `json:"account_prefix"`
	SignFactor    int    `json:"sign_factor"`
	Seq           int    `json:"seq"`
	IsActive      bool   `json:"is_active"`
}

type FinCFRuleInput struct {
	RuleID        int64  `json:"rule_id"`
	Method        string `json:"method"`
	Section       string `json:"section"`
	LineLabel     string `json:"line_label"`
	AccountPrefix string `json:"account_prefix"`
	SignFactor    int    `json:"sign_factor"`
	Seq           int    `json:"seq"`
	IsActive      *bool  `json:"is_active,omitempty"`
}

type FinCashFlowLine struct {
	Section       string  `json:"section"`
	LineLabel     string  `json:"line_label"`
	AccountPrefix string  `json:"account_prefix"`
	Amount        float64 `json:"amount"`
}

type FinCashFlowReport struct {
	EntityID       int64             `json:"entity_id"`
	Year           int               `json:"year"`
	Month          int               `json:"month"`
	Method         string            `json:"method"`
	Lines          []FinCashFlowLine `json:"lines"`
	OperatingTotal float64           `json:"operating_total"`
	InvestingTotal float64           `json:"investing_total"`
	FinancingTotal float64           `json:"financing_total"`
	NetCashChange  float64           `json:"net_cash_change"`
}

type FinRosettaRule struct {
	RuleID        int64  `json:"rule_id"`
	GroupID       int64  `json:"group_id"`
	AccountPrefix string `json:"account_prefix"`
	Label         string `json:"label"`
	SignFactor    int    `json:"sign_factor"`
	Seq           int    `json:"seq"`
}

type FinRosettaGroup struct {
	GroupID       int64            `json:"group_id"`
	GroupCode     string           `json:"group_code"`
	GroupName     string           `json:"group_name"`
	StatementType string           `json:"statement_type"`
	Seq           int              `json:"seq"`
	DefaultSign   int              `json:"default_sign"`
	Rules         []FinRosettaRule `json:"rules,omitempty"`
}

type FinRosettaGroupInput struct {
	GroupCode     string `json:"group_code"`
	GroupName     string `json:"group_name"`
	StatementType string `json:"statement_type"`
	Seq           int    `json:"seq"`
	DefaultSign   int    `json:"default_sign"`
}

type FinRosettaRuleInput struct {
	GroupID       int64  `json:"group_id"`
	AccountPrefix string `json:"account_prefix"`
	Label         string `json:"label"`
	SignFactor    int    `json:"sign_factor"`
	Seq           int    `json:"seq"`
}

type FinRosettaReportRow struct {
	GroupCode     string  `json:"group_code"`
	GroupName     string  `json:"group_name"`
	StatementType string  `json:"statement_type"`
	Amount        float64 `json:"amount"`
}

type FinRosettaReport struct {
	EntityID   int64                 `json:"entity_id"`
	Year       int                   `json:"year"`
	Month      int                   `json:"month"`
	Rows       []FinRosettaReportRow `json:"rows"`
	GrandTotal float64               `json:"grand_total"`
}
