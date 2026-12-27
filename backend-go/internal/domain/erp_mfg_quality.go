package domain

import "time"

// ============================================================================
// ERP Fase 8B: Printing Rate Masters, BOM Advanced & Pareto,
//              CMMS Pro (PM Template & Meter Trigger),
//              & Quality Management System (QMS: IQC/IPQC/FQC & NCR/CAPA)
// ============================================================================

type PrnRatePaper struct {
	PaperID       int64     `json:"paper_id"`
	PaperCode     string    `json:"paper_code"`
	PaperName     string    `json:"paper_name"`
	Gramasi       int       `json:"gramasi"`
	PlanoSize     string    `json:"plano_size"`
	PricePerKg    float64   `json:"price_per_kg"`
	PricePerRim   float64   `json:"price_per_rim"`
	PricePerSheet float64   `json:"price_per_sheet"`
	IsActive      bool      `json:"is_active"`
	UpdatedAt     time.Time `json:"updated_at"`
}

type PrnRatePlate struct {
	PlateID      int64     `json:"plate_id"`
	PlateCode    string    `json:"plate_code"`
	PlateName    string    `json:"plate_name"`
	PlateCost    float64   `json:"plate_cost"`
	PrintRunCost float64   `json:"print_run_cost"`
	IsActive     bool      `json:"is_active"`
	UpdatedAt    time.Time `json:"updated_at"`
}

type PrnRateImposition struct {
	ImpID            int64   `json:"imp_id"`
	ImpCode          string  `json:"imp_code"`
	ImpName          string  `json:"imp_name"`
	UpCount          int     `json:"up_count"`
	FoilMatrasCost   float64 `json:"foil_matras_cost"`
	EmbossMatrasCost float64 `json:"emboss_matras_cost"`
	IsActive         bool    `json:"is_active"`
}

type PrnRateFinishing struct {
	FinID     int64   `json:"fin_id"`
	FinCode   string  `json:"fin_code"`
	FinName   string  `json:"fin_name"`
	FinType   string  `json:"fin_type"`
	UnitCost  float64 `json:"unit_cost"`
	MinCharge float64 `json:"min_charge"`
	IsActive  bool    `json:"is_active"`
}

type PrnRateBOPBTKL struct {
	BOPID       int64   `json:"bop_id"`
	RateCode    string  `json:"rate_code"`
	WorkStage   string  `json:"work_stage"`
	BOPPerUnit  float64 `json:"bop_per_unit"`
	BTKLPerUnit float64 `json:"btkl_per_unit"`
	InsheetPct  float64 `json:"insheet_pct"`
	IsActive    bool    `json:"is_active"`
}

type PrnMOQTier struct {
	TierID       int64   `json:"tier_id"`
	TierName     string  `json:"tier_name"`
	MinQty       int     `json:"min_qty"`
	MaxQty       int     `json:"max_qty"`
	MarginAdjPct float64 `json:"margin_adj_pct"`
	IsActive     bool    `json:"is_active"`
}

// --- BOM Advanced, Tool & Reason / Pareto ---

type MfgBOMSubstitute struct {
	SubID                int64     `json:"sub_id"`
	PrimaryKodeProduk    string    `json:"primary_kode_produk"`
	SubstituteKodeProduk string    `json:"substitute_kode_produk"`
	SubstituteNamaProduk string    `json:"substitute_nama_produk"`
	ConversionRatio      float64   `json:"conversion_ratio"`
	Priority             int       `json:"priority"`
	IsActive             bool      `json:"is_active"`
	CreatedAt            time.Time `json:"created_at"`
}

type BOMWhereUsedRow struct {
	BOMID            int64   `json:"bom_id"`
	BOMCode          string  `json:"bom_code"`
	ParentKodeProduk string  `json:"parent_kode_produk"`
	ParentNamaProduk string  `json:"parent_nama_produk"`
	QtyPerBase       float64 `json:"qty_per_base"`
	BaseQty          float64 `json:"base_qty"`
	InsheetPct       float64 `json:"insheet_pct"`
	ScrapPct         float64 `json:"scrap_pct"`
}

type BOMSimulatePickInput struct {
	BOMID       int64   `json:"bom_id"`
	QtyPlan     float64 `json:"qty_plan"`
	WarehouseID int64   `json:"warehouse_id"`
}

type BOMSimulatedPickRow struct {
	ComponentKodeProduk string  `json:"component_kode_produk"`
	ComponentNamaProduk string  `json:"component_nama_produk"`
	QtyRequired         float64 `json:"qty_required"`
	QtyOnHand           float64 `json:"qty_on_hand"`
	QtyShort            float64 `json:"qty_short"`
	Status              string  `json:"status"`
	SubstituteOptions   string  `json:"substitute_options,omitempty"`
}

type MfgTool struct {
	ToolID        int64     `json:"tool_id"`
	ToolCode      string    `json:"tool_code"`
	ToolName      string    `json:"tool_name"`
	ToolType      string    `json:"tool_type"`
	WorkCenterID  *int64    `json:"work_center_id,omitempty"`
	WCCode        string    `json:"wc_code,omitempty"`
	UsageCount    int       `json:"usage_count"`
	MaxUsageLimit int       `json:"max_usage_limit"`
	Status        string    `json:"status"`
	UpdatedAt     time.Time `json:"updated_at"`
}

type MfgReasonCode struct {
	ReasonID   int64  `json:"reason_id"`
	ReasonType string `json:"reason_type"`
	ReasonCode string `json:"reason_code"`
	Category   string `json:"category"`
	ReasonName string `json:"reason_name"`
	IsActive   bool   `json:"is_active"`
}

type DowntimeParetoRow struct {
	Reason        string  `json:"reason"`
	EventsCount   int     `json:"events_count"`
	TotalMinutes  float64 `json:"total_minutes"`
	SharePct      float64 `json:"share_pct"`
	CumulativePct float64 `json:"cumulative_pct"`
}

// --- CMMS Pro ---

type CMMSPMTemplateTask struct {
	TaskID       int64  `json:"task_id"`
	TmplID       int64  `json:"tmpl_id"`
	Seq          int    `json:"seq"`
	TaskName     string `json:"task_name"`
	PMMethod     string `json:"pm_method"`
	PassStandard string `json:"pass_standard"`
	RequirePhoto bool   `json:"require_photo"`
	IsMandatory  bool   `json:"is_mandatory"`
}

type CMMSPMTemplate struct {
	TmplID             int64                `json:"tmpl_id"`
	TmplNo             string               `json:"tmpl_no"`
	TmplName           string               `json:"tmpl_name"`
	MachineCategory    string               `json:"machine_category"`
	IntervalDays       int                  `json:"interval_days"`
	IntervalMeterHours float64              `json:"interval_meter_hours"`
	EstDurationMin     int                  `json:"est_duration_min"`
	NeedMachineStop    bool                 `json:"need_machine_stop"`
	IsActive           bool                 `json:"is_active"`
	Tasks              []CMMSPMTemplateTask `json:"tasks,omitempty"`
}

type CMMSMeterLog struct {
	MeterID      int64     `json:"meter_id"`
	MachineID    int64     `json:"machine_id"`
	MachineCode  string    `json:"machine_code,omitempty"`
	MachineName  string    `json:"machine_name,omitempty"`
	LogDate      string    `json:"log_date"`
	MeterReading float64   `json:"meter_reading"`
	DeltaHours   float64   `json:"delta_hours"`
	RecordedBy   string    `json:"recorded_by,omitempty"`
	Notes        string    `json:"notes,omitempty"`
	CreatedAt    time.Time `json:"created_at"`
}

type CMMSPMTriggerStatus struct {
	MachineID     int64   `json:"machine_id"`
	MachineCode   string  `json:"machine_code"`
	MachineName   string  `json:"machine_name"`
	PMTitle       string  `json:"pm_title"`
	NextDueDate   string  `json:"next_due_date"`
	CurrentMeter  float64 `json:"current_meter"`
	DaysUntilDue  int     `json:"days_until_due"`
	IsDue         bool    `json:"is_due"`
	TriggerReason string  `json:"trigger_reason"`
}

// --- QMS ---

type QMSInspectionItem struct {
	ItemID        int64  `json:"item_id"`
	InspID        int64  `json:"insp_id"`
	Seq           int    `json:"seq"`
	ParameterName string `json:"parameter_name"`
	SpecTarget    string `json:"spec_target"`
	ActualValue   string `json:"actual_value"`
	IsPass        bool   `json:"is_pass"`
}

type QMSInspectionItemInput struct {
	ParameterName string `json:"parameter_name"`
	SpecTarget    string `json:"spec_target"`
	ActualValue   string `json:"actual_value"`
	IsPass        bool   `json:"is_pass"`
}

type QMSInspection struct {
	InspID            int64               `json:"insp_id"`
	InspNo            string              `json:"insp_no"`
	EntityID          int64               `json:"entity_id"`
	InspType          string              `json:"insp_type"`
	RefDocType        string              `json:"ref_doc_type"`
	RefDocNo          string              `json:"ref_doc_no"`
	KodeProduk        string              `json:"kode_produk"`
	NamaProduk        string              `json:"nama_produk"`
	BatchNo           string              `json:"batch_no"`
	QtySample         float64             `json:"qty_sample"`
	QtyPassed         float64             `json:"qty_passed"`
	QtyFailed         float64             `json:"qty_failed"`
	Result            string              `json:"result"`
	InspectorName     string              `json:"inspector_name"`
	EvidenceMediaUUID string              `json:"evidence_media_uuid"`
	Notes             string              `json:"notes,omitempty"`
	InspectedAt       time.Time           `json:"inspected_at"`
	Items             []QMSInspectionItem `json:"items,omitempty"`
}

type QMSInspectionCreateInput struct {
	EntityID          int64                    `json:"entity_id"`
	InspType          string                   `json:"insp_type"`
	RefDocType        string                   `json:"ref_doc_type"`
	RefDocNo          string                   `json:"ref_doc_no"`
	KodeProduk        string                   `json:"kode_produk"`
	NamaProduk        string                   `json:"nama_produk"`
	BatchNo           string                   `json:"batch_no"`
	QtySample         float64                  `json:"qty_sample"`
	QtyPassed         float64                  `json:"qty_passed"`
	QtyFailed         float64                  `json:"qty_failed"`
	InspectorName     string                   `json:"inspector_name"`
	EvidenceMediaUUID string                   `json:"evidence_media_uuid"`
	Notes             string                   `json:"notes"`
	AutoCreateNCR     bool                     `json:"auto_create_ncr"`
	Items             []QMSInspectionItemInput `json:"items"`
}

type QMSNCR struct {
	NCRID            int64      `json:"ncr_id"`
	NCRNo            string     `json:"ncr_no"`
	EntityID         int64      `json:"entity_id"`
	InspID           *int64     `json:"insp_id,omitempty"`
	KodeProduk       string     `json:"kode_produk"`
	Severity         string     `json:"severity"`
	IssueDescription string     `json:"issue_description"`
	RootCause        string     `json:"root_cause"`
	CorrectiveAction string     `json:"corrective_action"`
	PreventiveAction string     `json:"preventive_action"`
	Disposition      string     `json:"disposition"`
	Status           string     `json:"status"`
	PICName          string     `json:"pic_name"`
	ClosedBy         string     `json:"closed_by,omitempty"`
	ClosedAt         *time.Time `json:"closed_at,omitempty"`
	CreatedBy        string     `json:"created_by,omitempty"`
	CreatedAt        time.Time  `json:"created_at"`
}

type QMSNCRCreateInput struct {
	EntityID         int64  `json:"entity_id"`
	InspID           *int64 `json:"insp_id,omitempty"`
	KodeProduk       string `json:"kode_produk"`
	Severity         string `json:"severity"`
	IssueDescription string `json:"issue_description"`
	Disposition      string `json:"disposition"`
	PICName          string `json:"pic_name"`
}

type QMSNCRCAPAInput struct {
	RootCause        string `json:"root_cause"`
	CorrectiveAction string `json:"corrective_action"`
	PreventiveAction string `json:"preventive_action"`
	Disposition      string `json:"disposition"`
	PICName          string `json:"pic_name"`
}
