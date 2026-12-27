package domain

import "time"

// ============================================================================
// BUDGET & VARIANCE
// ============================================================================

type FinBudgetLine struct {
	LineID      int64   `json:"line_id"`
	BudgetID    int64   `json:"budget_id"`
	AccountID   int64   `json:"account_id"`
	AccountCode string  `json:"account_code"`
	AccountName string  `json:"account_name"`
	CostCenter  string  `json:"cost_center,omitempty"`
	M01         float64 `json:"m01"`
	M02         float64 `json:"m02"`
	M03         float64 `json:"m03"`
	M04         float64 `json:"m04"`
	M05         float64 `json:"m05"`
	M06         float64 `json:"m06"`
	M07         float64 `json:"m07"`
	M08         float64 `json:"m08"`
	M09         float64 `json:"m09"`
	M10         float64 `json:"m10"`
	M11         float64 `json:"m11"`
	M12         float64 `json:"m12"`
	AnnualTotal float64 `json:"annual_total"`
}

type FinBudget struct {
	BudgetID         int64           `json:"budget_id"`
	BudgetNo         string          `json:"budget_no"`
	TenantID         int64           `json:"tenant_id"`
	EntityID         int64           `json:"entity_id"`
	EntityName       string          `json:"entity_name,omitempty"`
	FiscalYear       int             `json:"fiscal_year"`
	BudgetName       string          `json:"budget_name"`
	CostCenter       string          `json:"cost_center,omitempty"`
	Status           string          `json:"status"`
	EnforceHardLimit bool            `json:"enforce_hard_limit"`
	TotalBudget      float64         `json:"total_budget"`
	Notes            string          `json:"notes,omitempty"`
	ApprovedBy       string          `json:"approved_by,omitempty"`
	ApprovedAt       *time.Time      `json:"approved_at,omitempty"`
	CreatedBy        string          `json:"created_by,omitempty"`
	CreatedAt        time.Time       `json:"created_at"`
	UpdatedAt        time.Time       `json:"updated_at"`
	LineCount        int             `json:"line_count,omitempty"`
	Lines            []FinBudgetLine `json:"lines,omitempty"`
}

type FinBudgetLineInput struct {
	AccountID   int64   `json:"account_id"`
	CostCenter  string  `json:"cost_center,omitempty"`
	AnnualTotal float64 `json:"annual_total,omitempty"`
	M01         float64 `json:"m01,omitempty"`
	M02         float64 `json:"m02,omitempty"`
	M03         float64 `json:"m03,omitempty"`
	M04         float64 `json:"m04,omitempty"`
	M05         float64 `json:"m05,omitempty"`
	M06         float64 `json:"m06,omitempty"`
	M07         float64 `json:"m07,omitempty"`
	M08         float64 `json:"m08,omitempty"`
	M09         float64 `json:"m09,omitempty"`
	M10         float64 `json:"m10,omitempty"`
	M11         float64 `json:"m11,omitempty"`
	M12         float64 `json:"m12,omitempty"`
}

type FinBudgetCreateInput struct {
	EntityID         int64                `json:"entity_id"`
	FiscalYear       int                  `json:"fiscal_year"`
	BudgetName       string               `json:"budget_name"`
	CostCenter       string               `json:"cost_center,omitempty"`
	EnforceHardLimit bool                 `json:"enforce_hard_limit"`
	Notes            string               `json:"notes,omitempty"`
	Lines            []FinBudgetLineInput `json:"lines"`
}

type FinBudgetVarianceRow struct {
	AccountID   int64   `json:"account_id"`
	AccountCode string  `json:"account_code"`
	AccountName string  `json:"account_name"`
	AccountType string  `json:"account_type"`
	CostCenter  string  `json:"cost_center,omitempty"`
	BudgetTotal float64 `json:"budget_total"`
	ActualTotal float64 `json:"actual_total"`
	Variance    float64 `json:"variance"`
	UtilPct     float64 `json:"util_pct"`
	OverBudget  bool    `json:"over_budget"`
}

type FinBudgetVarianceReport struct {
	BudgetID    int64                  `json:"budget_id"`
	BudgetNo    string                 `json:"budget_no"`
	BudgetName  string                 `json:"budget_name"`
	EntityID    int64                  `json:"entity_id"`
	EntityName  string                 `json:"entity_name,omitempty"`
	FiscalYear  int                    `json:"fiscal_year"`
	TotalBudget float64                `json:"total_budget"`
	TotalActual float64                `json:"total_actual"`
	TotalVar    float64                `json:"total_variance"`
	Rows        []FinBudgetVarianceRow `json:"rows"`
}

// ============================================================================
// BANK STATEMENT IMPORT & AUTO-RECONCILE (CSV / MT940)
// ============================================================================

type FinBankStatementLine struct {
	StmtLineID           int64      `json:"stmt_line_id"`
	StatementID          int64      `json:"statement_id"`
	LineNo               int        `json:"line_no"`
	TxDate               string     `json:"tx_date"`
	ValueDate            string     `json:"value_date,omitempty"`
	Direction            string     `json:"direction"` // CREDIT | DEBIT
	Amount               float64    `json:"amount"`
	ReferenceNo          string     `json:"reference_no,omitempty"`
	Description          string     `json:"description,omitempty"`
	MatchStatus          string     `json:"match_status"`
	MatchedJournalLineID *int64     `json:"matched_journal_line_id,omitempty"`
	MatchScore           int        `json:"match_score"`
	MatchedBy            string     `json:"matched_by,omitempty"`
	MatchedAt            *time.Time `json:"matched_at,omitempty"`
}

type FinBankStatement struct {
	StatementID    int64                  `json:"statement_id"`
	StatementNo    string                 `json:"statement_no"`
	TenantID       int64                  `json:"tenant_id"`
	EntityID       int64                  `json:"entity_id"`
	EntityName     string                 `json:"entity_name,omitempty"`
	CashAccountID  int64                  `json:"cash_account_id"`
	AccountCode    string                 `json:"account_code,omitempty"`
	AccountName    string                 `json:"account_name,omitempty"`
	SourceFormat   string                 `json:"source_format"`
	StatementDate  string                 `json:"statement_date"`
	OpeningBalance float64                `json:"opening_balance"`
	ClosingBalance float64                `json:"closing_balance"`
	TotalLines     int                    `json:"total_lines"`
	MatchedLines   int                    `json:"matched_lines"`
	Status         string                 `json:"status"`
	Notes          string                 `json:"notes,omitempty"`
	ImportedBy     string                 `json:"imported_by,omitempty"`
	CreatedAt      time.Time              `json:"created_at"`
	UpdatedAt      time.Time              `json:"updated_at"`
	Lines          []FinBankStatementLine `json:"lines,omitempty"`
}

type FinBankStatementLineInput struct {
	TxDate      string  `json:"tx_date"`
	ValueDate   string  `json:"value_date,omitempty"`
	Direction   string  `json:"direction"`
	Amount      float64 `json:"amount"`
	ReferenceNo string  `json:"reference_no,omitempty"`
	Description string  `json:"description,omitempty"`
}

type FinBankStatementImportInput struct {
	EntityID       int64                       `json:"entity_id"`
	CashAccountID  int64                       `json:"cash_account_id"`
	SourceFormat   string                      `json:"source_format"` // CSV | MT940 | MANUAL
	StatementDate  string                      `json:"statement_date"`
	OpeningBalance float64                     `json:"opening_balance"`
	ClosingBalance float64                     `json:"closing_balance"`
	RawContent     string                      `json:"raw_content,omitempty"`
	Notes          string                      `json:"notes,omitempty"`
	Lines          []FinBankStatementLineInput `json:"lines,omitempty"`
}

type FinBankReconcileResult struct {
	StatementID  int64  `json:"statement_id"`
	MatchedCount int    `json:"matched_count"`
	TotalMatched int    `json:"total_matched"`
	TotalLines   int    `json:"total_lines"`
	Status       string `json:"status"`
}

type FinBankLineMatchInput struct {
	MatchStatus          string `json:"match_status"` // MANUAL_MATCHED | IGNORED | UNMATCHED
	MatchedJournalLineID *int64 `json:"matched_journal_line_id,omitempty"`
}

// ============================================================================
// INTER-COMPANY & CONSOLIDATED HOLDING
// ============================================================================

type InterCompanyTx struct {
	IntercoID        int64      `json:"interco_id"`
	TenantID         int64      `json:"tenant_id"`
	SellerEntityID   int64      `json:"seller_entity_id"`
	SellerEntityName string     `json:"seller_entity_name,omitempty"`
	BuyerEntityID    int64      `json:"buyer_entity_id"`
	BuyerEntityName  string     `json:"buyer_entity_name,omitempty"`
	TransferID       *int64     `json:"transfer_id,omitempty"`
	SellerInvoiceNo  string     `json:"seller_invoice_no"`
	BuyerBillNo      string     `json:"buyer_bill_no,omitempty"`
	TxDate           string     `json:"tx_date"`
	CurrencyCode     string     `json:"currency_code"`
	SubtotalAmount   float64    `json:"subtotal_amount"`
	TaxAmount        float64    `json:"tax_amount"`
	TotalAmount      float64    `json:"total_amount"`
	PaidAmount       float64    `json:"paid_amount"`
	SettlementStatus string     `json:"settlement_status"`
	SettledAt        *time.Time `json:"settled_at,omitempty"`
	Eliminated       bool       `json:"eliminated_in_consolidation"`
	Notes            string     `json:"notes,omitempty"`
	CreatedBy        string     `json:"created_by,omitempty"`
	CreatedAt        time.Time  `json:"created_at"`
}

type InterCompanyCreateInput struct {
	SellerEntityID int64   `json:"seller_entity_id"`
	BuyerEntityID  int64   `json:"buyer_entity_id"`
	TxDate         string  `json:"tx_date"`
	SubtotalAmount float64 `json:"subtotal_amount"`
	TaxAmount      float64 `json:"tax_amount"`
	Notes          string  `json:"notes,omitempty"`
}

type InterCompanySettleInput struct {
	PaidAmount float64 `json:"paid_amount"`
}

type ConsolidationEntitySummary struct {
	EntityID    int64   `json:"entity_id"`
	EntityName  string  `json:"entity_name"`
	Revenue     float64 `json:"revenue"`
	COGS        float64 `json:"cogs"`
	Expense     float64 `json:"expense"`
	NetProfit   float64 `json:"net_profit"`
	Assets      float64 `json:"assets"`
	Liabilities float64 `json:"liabilities"`
	Equity      float64 `json:"equity"`
}

type ConsolidationReport struct {
	FiscalYear           int                          `json:"fiscal_year"`
	PeriodMonth          int                          `json:"period_month"`
	Entities             []ConsolidationEntitySummary `json:"entities"`
	GrossRevenue         float64                      `json:"gross_revenue"`
	GrossCOGS            float64                      `json:"gross_cogs"`
	GrossExpense         float64                      `json:"gross_expense"`
	GrossNetProfit       float64                      `json:"gross_net_profit"`
	GrossAssets          float64                      `json:"gross_assets"`
	GrossLiabilities     float64                      `json:"gross_liabilities"`
	GrossEquity          float64                      `json:"gross_equity"`
	ICRevenueElimination float64                      `json:"ic_revenue_elimination"`
	ICOpenElimination    float64                      `json:"ic_open_elimination"`
	NetRevenue           float64                      `json:"net_revenue"`
	NetCOGS              float64                      `json:"net_cogs"`
	NetExpense           float64                      `json:"net_expense"`
	NetProfit            float64                      `json:"net_profit"`
	NetAssets            float64                      `json:"net_assets"`
	NetLiabilities       float64                      `json:"net_liabilities"`
	NetEquity            float64                      `json:"net_equity"`
}

// ============================================================================
// TAX CENTER (PPN KELUARAN/MASUKAN & PPH)
// ============================================================================

type TaxCenterFilter struct {
	EntityID *int64
	Year     int
	Month    int
}

type TaxCenterLine struct {
	TaxType    string  `json:"tax_type"` // PPN_OUT | PPN_IN | PPH21 | PPH23 | PPH4_2
	DocModule  string  `json:"doc_module"`
	DocNo      string  `json:"doc_no"`
	DocDate    string  `json:"doc_date"`
	Partner    string  `json:"partner"`
	TaxCode    string  `json:"tax_code"`
	TaxRate    float64 `json:"tax_rate"`
	DPPBase    float64 `json:"dpp_base"`
	TaxAmount  float64 `json:"tax_amount"`
	EntityID   int64   `json:"entity_id"`
	EntityName string  `json:"entity_name,omitempty"`
}

type TaxCenterSummary struct {
	Year             int             `json:"year"`
	Month            int             `json:"month"`
	EntityID         *int64          `json:"entity_id,omitempty"`
	PPNOutTotal      float64         `json:"ppn_out_total"`
	PPNInTotal       float64         `json:"ppn_in_total"`
	PPNNetPayable    float64         `json:"ppn_net_payable"`
	PPh21Total       float64         `json:"pph21_total"`
	PPh23Total       float64         `json:"pph23_total"`
	PPh42Total       float64         `json:"pph42_total"`
	TotalPPh         float64         `json:"total_pph"`
	POSSalesDPPCount int             `json:"pos_sales_count"`
	POSSalesGross    float64         `json:"pos_sales_gross"`
	Lines            []TaxCenterLine `json:"lines"`
}
