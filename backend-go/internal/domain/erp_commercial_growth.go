package domain

import "time"

// ============================================================================
// ERP Fase 8C: Project/BOQ -> PR, Sales Plan & Funnel,
//              Royalti & Insentif Penjualan, & Smart Logistics (QR/RFID)
// ============================================================================

type PrjProject struct {
	ProjectID       int64     `json:"project_id"`
	ProjectNo       string    `json:"project_no"`
	EntityID        int64     `json:"entity_id"`
	ProjectName     string    `json:"project_name"`
	ProjectType     string    `json:"project_type"`
	CustomerName    string    `json:"customer_name"`
	SalespersonName string    `json:"salesperson_name"`
	StartDate       string    `json:"start_date"`
	EndDate         string    `json:"end_date"`
	ContractValue   float64   `json:"contract_value"`
	Status          string    `json:"status"`
	Notes           string    `json:"notes,omitempty"`
	CreatedBy       string    `json:"created_by,omitempty"`
	CreatedAt       time.Time `json:"created_at"`
}

type PrjBOQItem struct {
	BOQItemID      int64   `json:"boq_item_id"`
	BOQID          int64   `json:"boq_id"`
	Seq            int     `json:"seq"`
	KodeProduk     string  `json:"kode_produk"`
	ItemDesc       string  `json:"item_desc"`
	UOM            string  `json:"uom"`
	QtyPlan        float64 `json:"qty_plan"`
	QtyPRGenerated float64 `json:"qty_pr_generated"`
	EstUnitCost    float64 `json:"est_unit_cost"`
	EstLineTotal   float64 `json:"est_line_total"`
}

type PrjBOQ struct {
	BOQID         int64        `json:"boq_id"`
	BOQNo         string       `json:"boq_no"`
	EntityID      int64        `json:"entity_id"`
	ProjectID     int64        `json:"project_id"`
	ProjectNo     string       `json:"project_no,omitempty"`
	WarehouseID   int64        `json:"warehouse_id"`
	BOQDate       string       `json:"boq_date"`
	TotalEstCost  float64      `json:"total_est_cost"`
	Status        string       `json:"status"`
	GeneratedPRID *int64       `json:"generated_pr_id,omitempty"`
	GeneratedPRNo string       `json:"generated_pr_no,omitempty"`
	ApprovedBy    string       `json:"approved_by,omitempty"`
	Notes         string       `json:"notes,omitempty"`
	CreatedBy     string       `json:"created_by,omitempty"`
	CreatedAt     time.Time    `json:"created_at"`
	Items         []PrjBOQItem `json:"items,omitempty"`
}

type PrjMarketingOrder struct {
	MKOID              int64     `json:"mko_id"`
	MKONo              string    `json:"mko_no"`
	EntityID           int64     `json:"entity_id"`
	ProjectID          *int64    `json:"project_id,omitempty"`
	CustomerName       string    `json:"customer_name"`
	KodeProduk         string    `json:"kode_produk"`
	NamaProduk         string    `json:"nama_produk"`
	QtyOrder           float64   `json:"qty_order"`
	TargetDeliveryDate string    `json:"target_delivery_date"`
	Status             string    `json:"status"`
	Notes              string    `json:"notes,omitempty"`
	CreatedAt          time.Time `json:"created_at"`
}

// --- Sales Plan & Funnel ---

type SlsPlanTarget struct {
	TargetID        int64   `json:"target_id"`
	PlanID          int64   `json:"plan_id"`
	SalespersonName string  `json:"salesperson_name"`
	Channel         string  `json:"channel"`
	KodeProduk      string  `json:"kode_produk"`
	TargetQty       float64 `json:"target_qty"`
	TargetAmount    float64 `json:"target_amount"`
	ActualAmount    float64 `json:"actual_amount"`
}

type SlsPlanTargetInput struct {
	SalespersonName string  `json:"salesperson_name"`
	Channel         string  `json:"channel"`
	KodeProduk      string  `json:"kode_produk"`
	TargetQty       float64 `json:"target_qty"`
	TargetAmount    float64 `json:"target_amount"`
}

type SlsPlan struct {
	PlanID      int64           `json:"plan_id"`
	EntityID    int64           `json:"entity_id"`
	PlanYear    int             `json:"plan_year"`
	PlanMonth   int             `json:"plan_month"`
	PlanName    string          `json:"plan_name"`
	TotalTarget float64         `json:"total_target"`
	Status      string          `json:"status"`
	CreatedBy   string          `json:"created_by,omitempty"`
	CreatedAt   time.Time       `json:"created_at"`
	Targets     []SlsPlanTarget `json:"targets,omitempty"`
}

type SlsFunnelLead struct {
	LeadID            int64     `json:"lead_id"`
	EntityID          int64     `json:"entity_id"`
	LeadTitle         string    `json:"lead_title"`
	CustomerName      string    `json:"customer_name"`
	SalespersonName   string    `json:"salesperson_name"`
	Stage             string    `json:"stage"`
	EstValue          float64   `json:"est_value"`
	ProbabilityPct    int       `json:"probability_pct"`
	ExpectedCloseDate string    `json:"expected_close_date"`
	LinkedDocNo       string    `json:"linked_doc_no"`
	Notes             string    `json:"notes,omitempty"`
	UpdatedAt         time.Time `json:"updated_at"`
}

// --- Royalty & Incentive ---

type SlsRoyaltyRule struct {
	RuleID     int64   `json:"rule_id"`
	AuthorName string  `json:"author_name"`
	KodeProduk string  `json:"kode_produk"`
	CalcBasis  string  `json:"calc_basis"`
	RateValue  float64 `json:"rate_value"`
	IsActive   bool    `json:"is_active"`
}

type SlsRoyaltyLine struct {
	LineID        int64   `json:"line_id"`
	RunID         int64   `json:"run_id"`
	AuthorName    string  `json:"author_name"`
	KodeProduk    string  `json:"kode_produk"`
	QtySold       float64 `json:"qty_sold"`
	SalesAmount   float64 `json:"sales_amount"`
	CalcBasis     string  `json:"calc_basis"`
	RateValue     float64 `json:"rate_value"`
	RoyaltyAmount float64 `json:"royalty_amount"`
}

type SlsRoyaltyRun struct {
	RunID           int64            `json:"run_id"`
	RunNo           string           `json:"run_no"`
	EntityID        int64            `json:"entity_id"`
	PeriodYM        string           `json:"period_ym"`
	TotalSalesBasis float64          `json:"total_sales_basis"`
	TotalRoyalty    float64          `json:"total_royalty"`
	Status          string           `json:"status"`
	ApprovedBy      string           `json:"approved_by,omitempty"`
	CreatedBy       string           `json:"created_by,omitempty"`
	CreatedAt       time.Time        `json:"created_at"`
	Lines           []SlsRoyaltyLine `json:"lines,omitempty"`
}

type SlsIncentiveRule struct {
	IncRuleID         int64   `json:"inc_rule_id"`
	RuleName          string  `json:"rule_name"`
	MinAchievementPct float64 `json:"min_achievement_pct"`
	MaxAchievementPct float64 `json:"max_achievement_pct"`
	BonusPct          float64 `json:"bonus_pct"`
	FlatBonus         float64 `json:"flat_bonus"`
	IsActive          bool    `json:"is_active"`
}

type SlsIncentiveRun struct {
	IncRunID        int64     `json:"inc_run_id"`
	RunNo           string    `json:"run_no"`
	EntityID        int64     `json:"entity_id"`
	PeriodYM        string    `json:"period_ym"`
	SalespersonName string    `json:"salesperson_name"`
	TargetAmount    float64   `json:"target_amount"`
	ActualAmount    float64   `json:"actual_amount"`
	AchievementPct  float64   `json:"achievement_pct"`
	BonusAmount     float64   `json:"bonus_amount"`
	Status          string    `json:"status"`
	CreatedAt       time.Time `json:"created_at"`
}

type SlsIncentiveGenInput struct {
	EntityID        int64   `json:"entity_id"`
	PeriodYM        string  `json:"period_ym"`
	SalespersonName string  `json:"salesperson_name"`
	TargetAmount    float64 `json:"target_amount"`
	ActualAmount    float64 `json:"actual_amount"`
}

// --- Smart Logistics ---

type WMSSubLocation struct {
	SubLocID    int64   `json:"sub_loc_id"`
	WarehouseID int64   `json:"warehouse_id"`
	ZoneCode    string  `json:"zone_code"`
	AisleCode   string  `json:"aisle_code"`
	RackCode    string  `json:"rack_code"`
	BinCode     string  `json:"bin_code"`
	FullCode    string  `json:"full_code"`
	CapacityQty float64 `json:"capacity_qty"`
	IsActive    bool    `json:"is_active"`
}

type WMSQRLabel struct {
	QRID          int64      `json:"qr_id"`
	QRCode        string     `json:"qr_code"`
	LabelType     string     `json:"label_type"`
	RefCode       string     `json:"ref_code"`
	LabelTitle    string     `json:"label_title"`
	PrintCount    int        `json:"print_count"`
	LastPrintedAt *time.Time `json:"last_printed_at,omitempty"`
	CreatedAt     time.Time  `json:"created_at"`
}

type WMSQRBatchInput struct {
	LabelType string   `json:"label_type"`
	RefCodes  []string `json:"ref_codes"`
}

type WMSScanAuditLog struct {
	ScanID       int64     `json:"scan_id"`
	QRCode       string    `json:"qr_code"`
	ScanMode     string    `json:"scan_mode"`
	LocationCode string    `json:"location_code"`
	ScannedQty   float64   `json:"scanned_qty"`
	ScannedBy    string    `json:"scanned_by,omitempty"`
	ScannedAt    time.Time `json:"scanned_at"`
}
