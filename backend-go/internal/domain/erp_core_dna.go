package domain

import "time"

// ============================================================================
// ERP Fase 7A: Core DNA Enterprise Upgrade
//   1. Sub-Account GL (3-Segment GL) & 44-Key Product Line Posting Matrix
//   2. Multi-Tier Pricelist Engine & Simulator
//   3. Warehouse Governance Flags & WMS Assembly / Disassembly
//   4. Standard Cost Review & Rollup (SCT)
// ============================================================================

type AccSubAccount struct {
	SubAccountID int64     `json:"sub_account_id"`
	TenantID     int64     `json:"tenant_id"`
	EntityID     *int64    `json:"entity_id,omitempty"`
	SubCode      string    `json:"sub_code"`
	SubName      string    `json:"sub_name"`
	Category     string    `json:"category"`
	IsActive     bool      `json:"is_active"`
	Notes        string    `json:"notes,omitempty"`
	CreatedBy    string    `json:"created_by,omitempty"`
	UpdatedBy    string    `json:"updated_by,omitempty"`
	CreatedAt    time.Time `json:"created_at"`
	UpdatedAt    time.Time `json:"updated_at"`
}

type AccSubAccountUpsertInput struct {
	SubAccountID int64  `json:"sub_account_id"`
	EntityID     *int64 `json:"entity_id,omitempty"`
	SubCode      string `json:"sub_code"`
	SubName      string `json:"sub_name"`
	Category     string `json:"category"`
	IsActive     *bool  `json:"is_active,omitempty"`
	Notes        string `json:"notes"`
}

type AccPostingKeyCatalog struct {
	PostingKey   string `json:"posting_key"`
	PostingGroup string `json:"posting_group"`
	PostingLabel string `json:"posting_label"`
	Description  string `json:"description"`
	SortOrder    int    `json:"sort_order"`
}

type AccProductLinePosting struct {
	PostingKey     string     `json:"posting_key"`
	PostingGroup   string     `json:"posting_group"`
	PostingLabel   string     `json:"posting_label"`
	Description    string     `json:"description"`
	SortOrder      int        `json:"sort_order"`
	PostingID      *int64     `json:"posting_id,omitempty"`
	AccountID      *int64     `json:"account_id,omitempty"`
	AccountCode    *string    `json:"account_code,omitempty"`
	AccountName    *string    `json:"account_name,omitempty"`
	SubAccountID   *int64     `json:"sub_account_id,omitempty"`
	SubAccountCode *string    `json:"sub_account_code,omitempty"`
	CostCenter     string     `json:"cost_center"`
	Notes          string     `json:"notes,omitempty"`
	UpdatedBy      *string    `json:"updated_by,omitempty"`
	UpdatedAt      *time.Time `json:"updated_at,omitempty"`
}

type AccProductLinePostingItemInput struct {
	PostingKey   string `json:"posting_key"`
	AccountID    *int64 `json:"account_id"`
	SubAccountID *int64 `json:"sub_account_id"`
	CostCenter   string `json:"cost_center"`
	Notes        string `json:"notes"`
}

type AccProductLinePostingBatchInput struct {
	EntityID      int64                            `json:"entity_id"`
	ProductLineID int64                            `json:"product_line_id"`
	Items         []AccProductLinePostingItemInput `json:"items"`
}

// --- Multi-Tier Pricelist Engine ---

type ERPPriceList struct {
	PriceListID   int64              `json:"price_list_id"`
	TenantID      int64              `json:"tenant_id"`
	EntityID      *int64             `json:"entity_id,omitempty"`
	PriceListCode string             `json:"price_list_code"`
	PriceListName string             `json:"price_list_name"`
	CurrencyCode  string             `json:"currency_code"`
	Priority      int                `json:"priority"`
	SOType        string             `json:"so_type"`
	SalesChannel  string             `json:"sales_channel"`
	SalesProgram  string             `json:"sales_program"`
	CustomerGroup string             `json:"customer_group"`
	AreaCode      string             `json:"area_code"`
	ValidFrom     string             `json:"valid_from,omitempty"`
	ValidTo       string             `json:"valid_to,omitempty"`
	IsProject     bool               `json:"is_project"`
	IsInternal    bool               `json:"is_internal"`
	IsActive      bool               `json:"is_active"`
	Description   string             `json:"description,omitempty"`
	ItemCount     int                `json:"item_count"`
	Items         []ERPPriceListItem `json:"items,omitempty"`
	UpdatedAt     time.Time          `json:"updated_at"`
}

type ERPPriceListUpsertInput struct {
	PriceListID   int64  `json:"price_list_id"`
	EntityID      *int64 `json:"entity_id,omitempty"`
	PriceListCode string `json:"price_list_code"`
	PriceListName string `json:"price_list_name"`
	CurrencyCode  string `json:"currency_code"`
	Priority      int    `json:"priority"`
	SOType        string `json:"so_type"`
	SalesChannel  string `json:"sales_channel"`
	SalesProgram  string `json:"sales_program"`
	CustomerGroup string `json:"customer_group"`
	AreaCode      string `json:"area_code"`
	ValidFrom     string `json:"valid_from"`
	ValidTo       string `json:"valid_to"`
	IsProject     bool   `json:"is_project"`
	IsInternal    bool   `json:"is_internal"`
	IsActive      *bool  `json:"is_active,omitempty"`
	Description   string `json:"description"`
}

type ERPPriceListItem struct {
	PriceListItemID     int64   `json:"price_list_item_id"`
	PriceListID         int64   `json:"price_list_id"`
	KodeProduk          string  `json:"kode_produk"`
	NamaProduk          string  `json:"nama_produk"`
	UOMCode             string  `json:"uom_code"`
	PaymentType         string  `json:"payment_type"`
	MinQty              float64 `json:"min_qty"`
	Price               float64 `json:"price"`
	DiscountPct         float64 `json:"discount_pct"`
	NextDiscountPct     float64 `json:"next_discount_pct"`
	DPPct               float64 `json:"dp_pct"`
	InstallmentInterval int     `json:"installment_interval"`
	InstallmentAmount   float64 `json:"installment_amount"`
	CommissionPct       float64 `json:"commission_pct"`
	AreaCode            string  `json:"area_code"`
	CustomerGroup       string  `json:"customer_group"`
	IsActive            bool    `json:"is_active"`
}

type ERPPriceListItemUpsertInput struct {
	PriceListItemID     int64   `json:"price_list_item_id"`
	KodeProduk          string  `json:"kode_produk"`
	UOMCode             string  `json:"uom_code"`
	PaymentType         string  `json:"payment_type"`
	MinQty              float64 `json:"min_qty"`
	Price               float64 `json:"price"`
	DiscountPct         float64 `json:"discount_pct"`
	NextDiscountPct     float64 `json:"next_discount_pct"`
	DPPct               float64 `json:"dp_pct"`
	InstallmentInterval int     `json:"installment_interval"`
	InstallmentAmount   float64 `json:"installment_amount"`
	CommissionPct       float64 `json:"commission_pct"`
	AreaCode            string  `json:"area_code"`
	CustomerGroup       string  `json:"customer_group"`
	IsActive            *bool   `json:"is_active,omitempty"`
}

type PricelistEvalRequest struct {
	KodeProduk    string  `json:"kode_produk"`
	Qty           float64 `json:"qty"`
	AsOfDate      string  `json:"as_of_date"`
	SOType        string  `json:"so_type"`
	SalesChannel  string  `json:"sales_channel"`
	SalesProgram  string  `json:"sales_program"`
	CustomerGroup string  `json:"customer_group"`
	AreaCode      string  `json:"area_code"`
	PaymentType   string  `json:"payment_type"`
}

type PricelistEvalCandidate struct {
	PriceListID         int64   `json:"price_list_id"`
	PriceListCode       string  `json:"price_list_code"`
	PriceListName       string  `json:"price_list_name"`
	CurrencyCode        string  `json:"currency_code"`
	Priority            int     `json:"priority"`
	SOType              string  `json:"so_type"`
	SalesChannel        string  `json:"sales_channel"`
	SalesProgram        string  `json:"sales_program"`
	HeaderCustomerGroup string  `json:"header_customer_group"`
	HeaderAreaCode      string  `json:"header_area_code"`
	ValidFrom           string  `json:"valid_from,omitempty"`
	ValidTo             string  `json:"valid_to,omitempty"`
	HeaderActive        bool    `json:"header_active"`
	PriceListItemID     int64   `json:"price_list_item_id"`
	KodeProduk          string  `json:"kode_produk"`
	UOMCode             string  `json:"uom_code"`
	PaymentType         string  `json:"payment_type"`
	MinQty              float64 `json:"min_qty"`
	Price               float64 `json:"price"`
	DiscountPct         float64 `json:"discount_pct"`
	NextDiscountPct     float64 `json:"next_discount_pct"`
	DPPct               float64 `json:"dp_pct"`
	InstallmentInterval int     `json:"installment_interval"`
	InstallmentAmount   float64 `json:"installment_amount"`
	CommissionPct       float64 `json:"commission_pct"`
	ItemAreaCode        string  `json:"item_area_code"`
	ItemCustomerGroup   string  `json:"item_customer_group"`
	ItemActive          bool    `json:"item_active"`
	Specificity         int     `json:"specificity"`
	NetUnitPrice        float64 `json:"net_unit_price"`
}

type PricelistEvalResult struct {
	Source              string                   `json:"source"`
	KodeProduk          string                   `json:"kode_produk"`
	NamaProduk          string                   `json:"nama_produk,omitempty"`
	Qty                 float64                  `json:"qty"`
	AsOfDate            string                   `json:"as_of_date"`
	Matched             bool                     `json:"matched"`
	PriceListID         *int64                   `json:"price_list_id,omitempty"`
	PriceListCode       string                   `json:"price_list_code,omitempty"`
	PriceListName       string                   `json:"price_list_name,omitempty"`
	CurrencyCode        string                   `json:"currency_code"`
	BasePrice           float64                  `json:"base_price"`
	DiscountPct         float64                  `json:"discount_pct"`
	NextDiscountPct     float64                  `json:"next_discount_pct"`
	EffectiveDiscPct    float64                  `json:"effective_disc_pct"`
	NetUnitPrice        float64                  `json:"net_unit_price"`
	LineTotal           float64                  `json:"line_total"`
	DPPct               float64                  `json:"dp_pct"`
	DPAmount            float64                  `json:"dp_amount"`
	InstallmentInterval int                      `json:"installment_interval"`
	InstallmentAmount   float64                  `json:"installment_amount"`
	CommissionPct       float64                  `json:"commission_pct"`
	CommissionAmount    float64                  `json:"commission_amount"`
	Explanation         string                   `json:"explanation"`
	MatchedCandidates   []PricelistEvalCandidate `json:"matched_candidates"`
}

// --- Warehouse Governance & Assembly/Kitting ---

type WarehouseGovernanceItem struct {
	WarehouseID       int64   `json:"warehouse_id"`
	EntityID          *int64  `json:"entity_id,omitempty"`
	EntityName        string  `json:"entity_name,omitempty"`
	BranchName        string  `json:"branch_name,omitempty"`
	WarehouseCode     string  `json:"warehouse_code"`
	WarehouseName     string  `json:"warehouse_name"`
	WarehouseType     string  `json:"warehouse_type"`
	IsActive          bool    `json:"is_active"`
	IsMRPNettable     bool    `json:"is_mrp_nettable"`
	IsProductionFloor bool    `json:"is_production_floor"`
	IsGoodsInTransit  bool    `json:"is_goods_in_transit"`
	IsConsignment     bool    `json:"is_consignment"`
	PartnerCode       string  `json:"partner_code"`
	ProjectCode       string  `json:"project_code"`
	ActiveSKUCount    int     `json:"active_sku_count"`
	TotalStockQty     float64 `json:"total_stock_qty"`
}

type WarehouseGovernanceUpdateInput struct {
	IsMRPNettable     bool   `json:"is_mrp_nettable"`
	IsProductionFloor bool   `json:"is_production_floor"`
	IsGoodsInTransit  bool   `json:"is_goods_in_transit"`
	IsConsignment     bool   `json:"is_consignment"`
	PartnerCode       string `json:"partner_code"`
	ProjectCode       string `json:"project_code"`
}

type WMSAssemblyItem struct {
	ItemID              int64   `json:"item_id"`
	AssemblyID          int64   `json:"assembly_id"`
	Seq                 int     `json:"seq"`
	ComponentKodeProduk string  `json:"component_kode_produk"`
	ComponentNamaProduk string  `json:"component_nama_produk"`
	QtyPerParent        float64 `json:"qty_per_parent"`
	ScrapPct            float64 `json:"scrap_pct"`
	TotalQty            float64 `json:"total_qty"`
	UnitCost            float64 `json:"unit_cost"`
	TotalCost           float64 `json:"total_cost"`
	SourceLocationID    *int64  `json:"source_location_id,omitempty"`
	BatchNo             string  `json:"batch_no"`
}

type WMSAssembly struct {
	AssemblyID       int64             `json:"assembly_id"`
	AssemblyNo       string            `json:"assembly_no"`
	TenantID         int64             `json:"tenant_id"`
	EntityID         int64             `json:"entity_id"`
	WarehouseID      int64             `json:"warehouse_id"`
	WarehouseName    string            `json:"warehouse_name,omitempty"`
	LocationID       *int64            `json:"location_id,omitempty"`
	AssemblyType     string            `json:"assembly_type"`
	AssemblyDate     string            `json:"assembly_date"`
	ParentKodeProduk string            `json:"parent_kode_produk"`
	ParentNamaProduk string            `json:"parent_nama_produk"`
	QtyParent        float64           `json:"qty_parent"`
	UnitCost         float64           `json:"unit_cost"`
	TotalCost        float64           `json:"total_cost"`
	Status           string            `json:"status"`
	Notes            string            `json:"notes,omitempty"`
	PostedBy         string            `json:"posted_by,omitempty"`
	PostedAt         *time.Time        `json:"posted_at,omitempty"`
	CreatedBy        string            `json:"created_by,omitempty"`
	CreatedAt        time.Time         `json:"created_at"`
	Items            []WMSAssemblyItem `json:"items,omitempty"`
}

type WMSAssemblyItemInput struct {
	ComponentKodeProduk string  `json:"component_kode_produk"`
	QtyPerParent        float64 `json:"qty_per_parent"`
	ScrapPct            float64 `json:"scrap_pct"`
	UnitCost            float64 `json:"unit_cost"`
	SourceLocationID    *int64  `json:"source_location_id,omitempty"`
	BatchNo             string  `json:"batch_no"`
}

type WMSAssemblyCreateInput struct {
	WarehouseID      int64                  `json:"warehouse_id"`
	LocationID       *int64                 `json:"location_id,omitempty"`
	AssemblyType     string                 `json:"assembly_type"`
	AssemblyDate     string                 `json:"assembly_date"`
	ParentKodeProduk string                 `json:"parent_kode_produk"`
	QtyParent        float64                `json:"qty_parent"`
	Notes            string                 `json:"notes"`
	Items            []WMSAssemblyItemInput `json:"items"`
}

// --- Standard Cost Review & Rollup (SCT) ---

type FinStdCostItem struct {
	ItemID          int64   `json:"item_id"`
	RunID           int64   `json:"run_id"`
	KodeProduk      string  `json:"kode_produk"`
	NamaProduk      string  `json:"nama_produk"`
	ProductLineCode string  `json:"product_line_code"`
	QtyOnHand       float64 `json:"qty_on_hand"`
	QtyHist         float64 `json:"qty_hist"`
	AmtHist         float64 `json:"amt_hist"`
	CurrentCost     float64 `json:"current_cost"`
	CalcCost        float64 `json:"calc_cost"`
	DeviationPct    float64 `json:"deviation_pct"`
	VarianceFlag    string  `json:"variance_flag"`
	Decision        string  `json:"decision"`
	FinalCost       float64 `json:"final_cost"`
	RevalImpact     float64 `json:"reval_impact"`
	OverrideReason  string  `json:"override_reason,omitempty"`
	SourceNote      string  `json:"source_note"`
}

type FinStdCostRun struct {
	RunID                 int64            `json:"run_id"`
	RunNo                 string           `json:"run_no"`
	TenantID              int64            `json:"tenant_id"`
	EntityID              int64            `json:"entity_id"`
	RunName               string           `json:"run_name"`
	LookbackDays          int              `json:"lookback_days"`
	DeviationThresholdPct float64          `json:"deviation_threshold_pct"`
	Status                string           `json:"status"`
	TotalItems            int              `json:"total_items"`
	HighVarianceItems     int              `json:"high_variance_items"`
	TotalRevalImpact      float64          `json:"total_reval_impact"`
	JournalID             *int64           `json:"journal_id,omitempty"`
	Notes                 string           `json:"notes,omitempty"`
	PostedBy              string           `json:"posted_by,omitempty"`
	PostedAt              *time.Time       `json:"posted_at,omitempty"`
	CreatedBy             string           `json:"created_by,omitempty"`
	CreatedAt             time.Time        `json:"created_at"`
	Items                 []FinStdCostItem `json:"items,omitempty"`
}

type FinStdCostRunCreateInput struct {
	EntityID              int64   `json:"entity_id"`
	RunName               string  `json:"run_name"`
	LookbackDays          int     `json:"lookback_days"`
	DeviationThresholdPct float64 `json:"deviation_threshold_pct"`
	Notes                 string  `json:"notes"`
}

type FinStdCostItemDecisionInput struct {
	Decision       string   `json:"decision"`
	FinalCost      *float64 `json:"final_cost,omitempty"`
	OverrideReason string   `json:"override_reason"`
}
