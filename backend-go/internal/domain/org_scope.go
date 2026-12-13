package domain

// OrgScopeGrant merepresentasikan 1 baris hak akses area dari t_user_scope (NullMeansAll).
type OrgScopeGrant struct {
	TenantID *int64 `json:"tenant_id,omitempty"`
	EntityID *int64 `json:"entity_id,omitempty"`
	BranchID *int64 `json:"branch_id,omitempty"`
	OutletID *int64 `json:"outlet_id,omitempty"`
}

// EffectiveOrgScope adalah batas otorisasi area efektif user login yang ditegakkan di server.
type EffectiveOrgScope struct {
	CeilingLevel     string          `json:"ceiling_level"` // HOLDING, ENTITY, BRANCH, OUTLET
	CanConsolidate   bool            `json:"can_consolidate"`
	TenantID         *int64          `json:"tenant_id,omitempty"`
	LockedEntityID   *int64          `json:"locked_entity_id,omitempty"`
	LockedBranchID   *int64          `json:"locked_branch_id,omitempty"`
	LockedOutletID   *int64          `json:"locked_outlet_id,omitempty"`
	AllowedEntityIDs []int64         `json:"allowed_entity_ids"`
	AllowedBranchIDs []int64         `json:"allowed_branch_ids"`
	AllowedOutletIDs []int64         `json:"allowed_outlet_ids"`
	Grants           []OrgScopeGrant `json:"grants,omitempty"`
}

// ScopedOrgHierarchyResponse mengembalikan hierarki organisasi yang sudah disaring ketat
// sesuai t_user_scope milik user login (untuk <OrgScopeBar />).
type ScopedOrgHierarchyResponse struct {
	EffectiveScope EffectiveOrgScope `json:"effective_scope"`
	Tenants        []OrgTenantOption `json:"tenants"`
	Entities       []OrgEntityOption `json:"entities"`
	Branches       []OrgBranchOption `json:"branches"`
	Outlets        []OrgOutletOption `json:"outlets"`
}

// AccScopeDrilldownRequest adalah parameter query untuk laporan drill-down hierarkis 4-level.
type AccScopeDrilldownRequest struct {
	Level     string `json:"level"` // HOLDING, ENTITY, BRANCH, OUTLET
	EntityID  *int64 `json:"entity_id,omitempty"`
	BranchID  *int64 `json:"branch_id,omitempty"`
	OutletID  *int64 `json:"outlet_id,omitempty"`
	StartDate string `json:"start_date"`
	EndDate   string `json:"end_date"`
	AsOfDate  string `json:"as_of_date"`
}

// AccScopeDrilldownNode adalah 1 baris agregasi P&L + Posisi Kas pada level tertentu
// (termasuk baris Kantor Pusat / Unallocated agar jumlah anak selalu 100% = induk).
type AccScopeDrilldownNode struct {
	NodeLevel     string  `json:"node_level"` // ENTITY, BRANCH, OUTLET
	NodeID        int64   `json:"node_id"`
	NodeCode      string  `json:"node_code"`
	NodeName      string  `json:"node_name"`
	EntityID      *int64  `json:"entity_id,omitempty"`
	BranchID      *int64  `json:"branch_id,omitempty"`
	OutletID      *int64  `json:"outlet_id,omitempty"`
	HasChildren   bool    `json:"has_children"`
	IsUnallocated bool    `json:"is_unallocated"`
	Revenue       float64 `json:"revenue"`
	COGS          float64 `json:"cogs"`
	GrossProfit   float64 `json:"gross_profit"`
	Expense       float64 `json:"expense"`
	OtherNet      float64 `json:"other_net"`
	NetProfit     float64 `json:"net_profit"`
	CashBalance   float64 `json:"cash_balance"`
}

type AccScopeDrilldownSummary struct {
	Revenue     float64 `json:"revenue"`
	COGS        float64 `json:"cogs"`
	GrossProfit float64 `json:"gross_profit"`
	Expense     float64 `json:"expense"`
	OtherNet    float64 `json:"other_net"`
	NetProfit   float64 `json:"net_profit"`
	CashBalance float64 `json:"cash_balance"`
}

type AccScopeDrilldownResponse struct {
	CurrentLevel      string                   `json:"current_level"` // HOLDING, ENTITY, BRANCH, OUTLET
	ChildLevel        string                   `json:"child_level"`   // ENTITY, BRANCH, OUTLET, NONE
	ScopeLabel        string                   `json:"scope_label"`
	StartDate         string                   `json:"start_date"`
	EndDate           string                   `json:"end_date"`
	AsOfDate          string                   `json:"as_of_date"`
	IsConsolidated    bool                     `json:"is_consolidated"`
	ConsolidationNote string                   `json:"consolidation_note,omitempty"`
	EffectiveScope    EffectiveOrgScope        `json:"effective_scope"`
	Summary           AccScopeDrilldownSummary `json:"summary"`
	Nodes             []AccScopeDrilldownNode  `json:"nodes"`
}
