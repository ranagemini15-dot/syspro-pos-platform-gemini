package domain

import "time"

// ============================================================================
// FASE 3A: ASET TETAP & PENYUSUTAN OTOMATIS (PSAK 216)
// ============================================================================

type AccFixedAsset struct {
	AssetID                 int64     `json:"asset_id"`
	AssetCode               string    `json:"asset_code"`
	TenantID                int64     `json:"tenant_id"`
	EntityID                int64     `json:"entity_id"`
	BranchID                *int64    `json:"branch_id,omitempty"`
	OutletID                *int64    `json:"outlet_id,omitempty"`
	AssetName               string    `json:"asset_name"`
	Category                string    `json:"category"` // EQUIPMENT, IT_HARDWARE, VEHICLE, FURNITURE, LEASEHOLD, BUILDING, OTHER
	AcquisitionDate         string    `json:"acquisition_date"`
	AcquisitionCost         float64   `json:"acquisition_cost"`
	SalvageValue            float64   `json:"salvage_value"`
	UsefulLifeMonths        int       `json:"useful_life_months"`
	DepreciationMethod      string    `json:"depreciation_method"` // STRAIGHT_LINE, DECLINING_BALANCE
	AccumulatedDepreciation float64   `json:"accumulated_depreciation"`
	BookValue               float64   `json:"book_value"`
	MonthlyDeprEstimate     float64   `json:"monthly_depr_estimate"`
	LastDepreciationDate    *string   `json:"last_depreciation_date,omitempty"`
	AssetAccountID          int64     `json:"asset_account_id"`
	AssetAccountCode        string    `json:"asset_account_code"`
	AssetAccountName        string    `json:"asset_account_name"`
	AccumDeprAccountID      int64     `json:"accum_depr_account_id"`
	AccumDeprAccountCode    string    `json:"accum_depr_account_code"`
	DeprExpenseAccountID    int64     `json:"depr_expense_account_id"`
	DeprExpenseAccountCode  string    `json:"depr_expense_account_code"`
	AcquisitionJournalID    *int64    `json:"acquisition_journal_id,omitempty"`
	AcquisitionJournalNo    *string   `json:"acquisition_journal_no,omitempty"`
	SourceDocNo             *string   `json:"source_doc_no,omitempty"`
	LocationNote            *string   `json:"location_note,omitempty"`
	Notes                   *string   `json:"notes,omitempty"`
	Status                  string    `json:"status"` // ACTIVE, FULLY_DEPRECIATED, DISPOSED
	DisposalDate            *string   `json:"disposal_date,omitempty"`
	DisposalProceeds        float64   `json:"disposal_proceeds"`
	DisposalGainLoss        float64   `json:"disposal_gain_loss"`
	DisposalReason          *string   `json:"disposal_reason,omitempty"`
	DisposalJournalID       *int64    `json:"disposal_journal_id,omitempty"`
	DisposalJournalNo       *string   `json:"disposal_journal_no,omitempty"`
	CreatedBy               string    `json:"created_by"`
	CreatedAt               time.Time `json:"created_at"`
}

type AccFixedAssetCreateInput struct {
	EntityID               int64   `json:"entity_id"`
	BranchID               *int64  `json:"branch_id,omitempty"`
	OutletID               *int64  `json:"outlet_id,omitempty"`
	AssetCode              string  `json:"asset_code,omitempty"`
	AssetName              string  `json:"asset_name" binding:"required"`
	Category               string  `json:"category"`
	AcquisitionDate        string  `json:"acquisition_date" binding:"required"`
	AcquisitionCost        float64 `json:"acquisition_cost" binding:"required,gt=0"`
	SalvageValue           float64 `json:"salvage_value"`
	UsefulLifeMonths       int     `json:"useful_life_months" binding:"required,gt=0"`
	DepreciationMethod     string  `json:"depreciation_method"` // STRAIGHT_LINE, DECLINING_BALANCE
	InitialAccumDepr       float64 `json:"initial_accum_depr"`
	AssetAccountID         int64   `json:"asset_account_id"`
	AccumDeprAccountID     int64   `json:"accum_depr_account_id"`
	DeprExpenseAccountID   int64   `json:"depr_expense_account_id"`
	PostAcquisitionJournal bool    `json:"post_acquisition_journal"`
	OffsetAccountID        int64   `json:"offset_account_id"`
	SourceDocNo            string  `json:"source_doc_no"`
	LocationNote           string  `json:"location_note"`
	Notes                  string  `json:"notes"`
}

type AccFixedAssetFilter struct {
	TenantID *int64
	EntityID int64
	BranchID *int64
	OutletID *int64
	Status   string
	Category string
	Search   string
}

type AccDepreciationScheduleRow struct {
	ScheduleID         int64     `json:"schedule_id"`
	AssetID            int64     `json:"asset_id"`
	AssetCode          string    `json:"asset_code"`
	AssetName          string    `json:"asset_name"`
	PeriodYear         int       `json:"period_year"`
	PeriodMonth        int       `json:"period_month"`
	DepreciationDate   string    `json:"depreciation_date"`
	DepreciationAmount float64   `json:"depreciation_amount"`
	AccumAfter         float64   `json:"accum_after"`
	BookValueAfter     float64   `json:"book_value_after"`
	JournalID          *int64    `json:"journal_id,omitempty"`
	JournalNo          *string   `json:"journal_no,omitempty"`
	Status             string    `json:"status"`
	CreatedBy          string    `json:"created_by"`
	CreatedAt          time.Time `json:"created_at"`
}

type AccDepreciationPreviewItem struct {
	AssetID              int64   `json:"asset_id"`
	AssetCode            string  `json:"asset_code"`
	AssetName            string  `json:"asset_name"`
	Category             string  `json:"category"`
	BranchID             *int64  `json:"branch_id,omitempty"`
	OutletID             *int64  `json:"outlet_id,omitempty"`
	DepreciationMethod   string  `json:"depreciation_method"`
	AcquisitionCost      float64 `json:"acquisition_cost"`
	SalvageValue         float64 `json:"salvage_value"`
	AccumulatedBefore    float64 `json:"accumulated_before"`
	BookValueBefore      float64 `json:"book_value_before"`
	DepreciationAmount   float64 `json:"depreciation_amount"`
	BookValueAfter       float64 `json:"book_value_after"`
	DeprExpenseAccountID int64   `json:"depr_expense_account_id"`
	AccumDeprAccountID   int64   `json:"accum_depr_account_id"`
}

type AccDepreciationPreviewResult struct {
	EntityID         int64                        `json:"entity_id"`
	PeriodYear       int                          `json:"period_year"`
	PeriodMonth      int                          `json:"period_month"`
	DepreciationDate string                       `json:"depreciation_date"`
	EligibleCount    int                          `json:"eligible_count"`
	TotalAmount      float64                      `json:"total_amount"`
	Items            []AccDepreciationPreviewItem `json:"items"`
}

type AccRunDepreciationInput struct {
	EntityID    int64 `json:"entity_id"`
	PeriodYear  int   `json:"period_year" binding:"required"`
	PeriodMonth int   `json:"period_month" binding:"required,min=1,max=12"`
}

type AccRunDepreciationResult struct {
	EntityID         int64   `json:"entity_id"`
	PeriodYear       int     `json:"period_year"`
	PeriodMonth      int     `json:"period_month"`
	DepreciationDate string  `json:"depreciation_date"`
	AssetsPosted     int     `json:"assets_posted"`
	TotalAmount      float64 `json:"total_amount"`
	JournalID        int64   `json:"journal_id"`
	JournalNo        string  `json:"journal_no"`
}

type AccDisposeAssetInput struct {
	DisposalDate     string  `json:"disposal_date" binding:"required"`
	DisposalProceeds float64 `json:"disposal_proceeds"`
	CashAccountID    int64   `json:"cash_account_id"`
	Reason           string  `json:"reason" binding:"required"`
}

// ============================================================================
// FASE 3B: REVALUASI KURS AKHIR BULAN (UNREALIZED FX REVALUATION — PSAK 221)
// ============================================================================

type FinFXRevalLine struct {
	LineID         int64   `json:"line_id,omitempty"`
	SourceKind     string  `json:"source_kind"` // CASH_BANK, OPEN_ITEM
	OpenItemID     *int64  `json:"open_item_id,omitempty"`
	AccountID      int64   `json:"account_id"`
	AccountCode    string  `json:"account_code"`
	AccountName    string  `json:"account_name"`
	ReferenceLabel string  `json:"reference_label"`
	PartnerType    *string `json:"partner_type,omitempty"`
	PartnerID      *string `json:"partner_id,omitempty"`
	CurrencyCode   string  `json:"currency_code"`
	ForeignBalance float64 `json:"foreign_balance"`
	CarryingBase   float64 `json:"carrying_base"`
	ClosingRate    float64 `json:"closing_rate"`
	RevaluedBase   float64 `json:"revalued_base"`
	DiffBase       float64 `json:"diff_base"` // >0 Gain, <0 Loss
}

type FinFXRevalPreview struct {
	EntityID        int64            `json:"entity_id"`
	RevalDate       string           `json:"reval_date"`
	TotalGainBase   float64          `json:"total_gain_base"`
	TotalLossBase   float64          `json:"total_loss_base"`
	NetGainLossBase float64          `json:"net_gain_loss_base"`
	MissingRates    []string         `json:"missing_rates,omitempty"`
	Lines           []FinFXRevalLine `json:"lines"`
}

type FinFXRevalExecuteInput struct {
	EntityID           int64              `json:"entity_id"`
	RevalDate          string             `json:"reval_date" binding:"required"`
	AutoReverseNextDay bool               `json:"auto_reverse_next_day"`
	RatesOverride      map[string]float64 `json:"rates_override,omitempty"`
	Description        string             `json:"description"`
}

type FinFXRevaluation struct {
	RevalID          int64            `json:"reval_id"`
	RevalNo          string           `json:"reval_no"`
	TenantID         int64            `json:"tenant_id"`
	EntityID         int64            `json:"entity_id"`
	RevalDate        string           `json:"reval_date"`
	AutoReverseDate  *string          `json:"auto_reverse_date,omitempty"`
	TotalGainBase    float64          `json:"total_gain_base"`
	TotalLossBase    float64          `json:"total_loss_base"`
	NetGainLossBase  float64          `json:"net_gain_loss_base"`
	Description      string           `json:"description"`
	Status           string           `json:"status"`
	JournalID        *int64           `json:"journal_id,omitempty"`
	JournalNo        *string          `json:"journal_no,omitempty"`
	AutoRevJournalID *int64           `json:"auto_rev_journal_id,omitempty"`
	AutoRevJournalNo *string          `json:"auto_rev_journal_no,omitempty"`
	VoidJournalID    *int64           `json:"void_journal_id,omitempty"`
	VoidReason       *string          `json:"void_reason,omitempty"`
	CreatedBy        string           `json:"created_by"`
	CreatedAt        time.Time        `json:"created_at"`
	Lines            []FinFXRevalLine `json:"lines,omitempty"`
}
