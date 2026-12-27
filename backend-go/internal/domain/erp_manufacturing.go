package domain

import "time"

// ============================================================================
// ERP Fase 7D: Manufacturing Core (BOM, Work Center, Routing, WO/WOCI/WOR),
//              Shop-Floor OEE (LBRF), & Machine CMMS
// ============================================================================

type MfgBOMItem struct {
	BOMItemID           int64   `json:"bom_item_id"`
	BOMID               int64   `json:"bom_id"`
	Seq                 int     `json:"seq"`
	ComponentKodeProduk string  `json:"component_kode_produk"`
	ComponentNamaProduk string  `json:"component_nama_produk"`
	QtyPerBase          float64 `json:"qty_per_base"`
	InsheetPct          float64 `json:"insheet_pct"`
	ScrapPct            float64 `json:"scrap_pct"`
	LeadTimeOffsetDays  int     `json:"lead_time_offset_days"`
	IsPhantom           bool    `json:"is_phantom"`
	OpSeq               int     `json:"op_seq"`
	Notes               string  `json:"notes,omitempty"`
}

type MfgBOM struct {
	BOMID            int64        `json:"bom_id"`
	BOMCode          string       `json:"bom_code"`
	TenantID         int64        `json:"tenant_id"`
	EntityID         int64        `json:"entity_id"`
	ParentKodeProduk string       `json:"parent_kode_produk"`
	ParentNamaProduk string       `json:"parent_nama_produk"`
	BOMVersion       string       `json:"bom_version"`
	BaseQty          float64      `json:"base_qty"`
	YieldPct         float64      `json:"yield_pct"`
	IsActive         bool         `json:"is_active"`
	Notes            string       `json:"notes,omitempty"`
	ItemCount        int          `json:"item_count"`
	Items            []MfgBOMItem `json:"items,omitempty"`
	CreatedAt        time.Time    `json:"created_at"`
}

type MfgBOMItemInput struct {
	ComponentKodeProduk string  `json:"component_kode_produk"`
	QtyPerBase          float64 `json:"qty_per_base"`
	InsheetPct          float64 `json:"insheet_pct"`
	ScrapPct            float64 `json:"scrap_pct"`
	LeadTimeOffsetDays  int     `json:"lead_time_offset_days"`
	IsPhantom           bool    `json:"is_phantom"`
	OpSeq               int     `json:"op_seq"`
	Notes               string  `json:"notes"`
}

type MfgBOMCreateInput struct {
	EntityID         int64             `json:"entity_id"`
	BOMCode          string            `json:"bom_code"`
	ParentKodeProduk string            `json:"parent_kode_produk"`
	BOMVersion       string            `json:"bom_version"`
	BaseQty          float64           `json:"base_qty"`
	YieldPct         float64           `json:"yield_pct"`
	Notes            string            `json:"notes"`
	Items            []MfgBOMItemInput `json:"items"`
}

type MfgWorkCenter struct {
	WorkCenterID         int64   `json:"work_center_id"`
	EntityID             int64   `json:"entity_id"`
	WCCode               string  `json:"wc_code"`
	WCName               string  `json:"wc_name"`
	Department           string  `json:"department"`
	LaborRatePerHour     float64 `json:"labor_rate_per_hour"`
	MachineBOPRatePerHr  float64 `json:"machine_bop_rate_per_hour"`
	DailyCapacityHours   float64 `json:"daily_capacity_hours"`
	EfficiencyPct        float64 `json:"efficiency_pct"`
	IsActive             bool    `json:"is_active"`
}

type MfgWorkCenterUpsertInput struct {
	WorkCenterID        int64   `json:"work_center_id"`
	EntityID            int64   `json:"entity_id"`
	WCCode              string  `json:"wc_code"`
	WCName              string  `json:"wc_name"`
	Department          string  `json:"department"`
	LaborRatePerHour    float64 `json:"labor_rate_per_hour"`
	MachineBOPRatePerHr float64 `json:"machine_bop_rate_per_hour"`
	DailyCapacityHours  float64 `json:"daily_capacity_hours"`
	EfficiencyPct       float64 `json:"efficiency_pct"`
}

type MfgRoutingOp struct {
	OpID              int64   `json:"op_id"`
	OpSeq             int     `json:"op_seq"`
	WorkCenterID      int64   `json:"work_center_id"`
	WCCode            string  `json:"wc_code,omitempty"`
	WCName            string  `json:"wc_name,omitempty"`
	OpName            string  `json:"op_name"`
	SetupMinutes      float64 `json:"setup_minutes"`
	RunMinutesPerUnit float64 `json:"run_minutes_per_unit"`
	IdealRatePerHour  float64 `json:"ideal_rate_per_hour"`
}

type MfgRouting struct {
	RoutingID   int64          `json:"routing_id"`
	RoutingCode string         `json:"routing_code"`
	RoutingName string         `json:"routing_name"`
	KodeProduk  string         `json:"kode_produk"`
	IsActive    bool           `json:"is_active"`
	Ops         []MfgRoutingOp `json:"ops,omitempty"`
}

type MfgRoutingCreateInput struct {
	EntityID    int64          `json:"entity_id"`
	RoutingCode string         `json:"routing_code"`
	RoutingName string         `json:"routing_name"`
	KodeProduk  string         `json:"kode_produk"`
	Ops         []MfgRoutingOp `json:"ops"`
}

type MfgWOMaterial struct {
	WOMatID             int64   `json:"wo_mat_id"`
	Seq                 int     `json:"seq"`
	ComponentKodeProduk string  `json:"component_kode_produk"`
	ComponentNamaProduk string  `json:"component_nama_produk"`
	QtyRequired         float64 `json:"qty_required"`
	QtyIssued           float64 `json:"qty_issued"`
	UnitCost            float64 `json:"unit_cost"`
	TotalCost           float64 `json:"total_cost"`
	BatchNo             string  `json:"batch_no"`
}

type MfgWOOperation struct {
	WOOpID          int64   `json:"wo_op_id"`
	OpSeq           int     `json:"op_seq"`
	WorkCenterID    int64   `json:"work_center_id"`
	WCCode          string  `json:"wc_code,omitempty"`
	OpName          string  `json:"op_name"`
	PlannedMinutes  float64 `json:"planned_minutes"`
	ActualMinutes   float64 `json:"actual_minutes"`
	DowntimeMinutes float64 `json:"downtime_minutes"`
	QtyGood         float64 `json:"qty_good"`
	QtyDefect       float64 `json:"qty_defect"`
	Status          string  `json:"status"`
}

type MfgWorkOrder struct {
	WOID               int64            `json:"wo_id"`
	WONo               string           `json:"wo_no"`
	EntityID           int64            `json:"entity_id"`
	WarehouseID        int64            `json:"warehouse_id"`
	WarehouseName      string           `json:"warehouse_name,omitempty"`
	BOMID              *int64           `json:"bom_id,omitempty"`
	RoutingID          *int64           `json:"routing_id,omitempty"`
	KodeProduk         string           `json:"kode_produk"`
	NamaProduk         string           `json:"nama_produk"`
	QtyPlanned         float64          `json:"qty_planned"`
	QtyCompleted       float64          `json:"qty_completed"`
	QtyScrapped        float64          `json:"qty_scrapped"`
	StartDate          string           `json:"start_date"`
	DueDate            string           `json:"due_date"`
	StdMaterialCost    float64          `json:"std_material_cost"`
	ActualMaterialCost float64          `json:"actual_material_cost"`
	ActualLaborBOPCost float64          `json:"actual_labor_bop_cost"`
	WIPVarianceCost    float64          `json:"wip_variance_cost"`
	Status             string           `json:"status"`
	JournalID          *int64           `json:"journal_id,omitempty"`
	Notes              string           `json:"notes,omitempty"`
	CreatedBy          string           `json:"created_by,omitempty"`
	CreatedAt          time.Time        `json:"created_at"`
	Materials          []MfgWOMaterial  `json:"materials,omitempty"`
	Operations         []MfgWOOperation `json:"operations,omitempty"`
}

type MfgWOCreateInput struct {
	WarehouseID int64   `json:"warehouse_id"`
	BOMID       *int64  `json:"bom_id,omitempty"`
	RoutingID   *int64  `json:"routing_id,omitempty"`
	KodeProduk  string  `json:"kode_produk"`
	QtyPlanned  float64 `json:"qty_planned"`
	StartDate   string  `json:"start_date"`
	DueDate     string  `json:"due_date"`
	Notes       string  `json:"notes"`
}

type MfgWOReceiveInput struct {
	QtyGood    float64 `json:"qty_good"`
	QtyScrapped float64 `json:"qty_scrapped"`
	BatchNo    string  `json:"batch_no"`
}

type MfgShopFloorLog struct {
	LogID              int64     `json:"log_id"`
	WOID               int64     `json:"wo_id"`
	WONo               string    `json:"wo_no,omitempty"`
	WOOpID             *int64    `json:"wo_op_id,omitempty"`
	WorkCenterID       *int64    `json:"work_center_id,omitempty"`
	WCCode             string    `json:"wc_code,omitempty"`
	LogDate            string    `json:"log_date"`
	ShiftCode          string    `json:"shift_code"`
	OperatorName       string    `json:"operator_name"`
	PlannedMinutes     float64   `json:"planned_minutes"`
	RunMinutes         float64   `json:"run_minutes"`
	DowntimeMinutes    float64   `json:"downtime_minutes"`
	DowntimeReason     string    `json:"downtime_reason"`
	QtyGood            float64   `json:"qty_good"`
	QtyDefect          float64   `json:"qty_defect"`
	DefectReason       string    `json:"defect_reason"`
	IdealRatePerHour   float64   `json:"ideal_rate_per_hour"`
	OEEAvailabilityPct float64   `json:"oee_availability_pct"`
	OEEPerformancePct  float64   `json:"oee_performance_pct"`
	OEEQualityPct      float64   `json:"oee_quality_pct"`
	OEEPct             float64   `json:"oee_pct"`
	LaborBOPCost       float64   `json:"labor_bop_cost"`
	CreatedAt          time.Time `json:"created_at"`
}

type MfgShopFloorLogInput struct {
	WOID             int64   `json:"wo_id"`
	WOOpID           *int64  `json:"wo_op_id,omitempty"`
	WorkCenterID     *int64  `json:"work_center_id,omitempty"`
	ShiftCode        string  `json:"shift_code"`
	OperatorName     string  `json:"operator_name"`
	PlannedMinutes   float64 `json:"planned_minutes"`
	RunMinutes       float64 `json:"run_minutes"`
	DowntimeMinutes  float64 `json:"downtime_minutes"`
	DowntimeReason   string  `json:"downtime_reason"`
	QtyGood          float64 `json:"qty_good"`
	QtyDefect        float64 `json:"qty_defect"`
	DefectReason     string  `json:"defect_reason"`
	IdealRatePerHour float64 `json:"ideal_rate_per_hour"`
}

type OEEMetrics struct {
	AvailabilityPct float64 `json:"availability_pct"`
	PerformancePct  float64 `json:"performance_pct"`
	QualityPct      float64 `json:"quality_pct"`
	OEEPct          float64 `json:"oee_pct"`
}

// --- CMMS ---

type CMMSMachine struct {
	MachineID       int64   `json:"machine_id"`
	EntityID        int64   `json:"entity_id"`
	MachineCode     string  `json:"machine_code"`
	MachineName     string  `json:"machine_name"`
	WorkCenterID    *int64  `json:"work_center_id,omitempty"`
	WCCode          string  `json:"wc_code,omitempty"`
	SerialNo        string  `json:"serial_no"`
	MeterHours      float64 `json:"meter_hours"`
	Status          string  `json:"status"`
	LastServiceDate string  `json:"last_service_date,omitempty"`
	Notes           string  `json:"notes,omitempty"`
}

type CMMSMachineUpsertInput struct {
	MachineID    int64   `json:"machine_id"`
	EntityID     int64   `json:"entity_id"`
	MachineCode  string  `json:"machine_code"`
	MachineName  string  `json:"machine_name"`
	WorkCenterID *int64  `json:"work_center_id,omitempty"`
	SerialNo     string  `json:"serial_no"`
	MeterHours   float64 `json:"meter_hours"`
	Status       string  `json:"status"`
	Notes        string  `json:"notes"`
}

type CMMSPMSchedule struct {
	PMID         int64  `json:"pm_id"`
	MachineID    int64  `json:"machine_id"`
	MachineCode  string `json:"machine_code,omitempty"`
	MachineName  string `json:"machine_name,omitempty"`
	PMTitle      string `json:"pm_title"`
	IntervalDays int    `json:"interval_days"`
	LastDoneDate string `json:"last_done_date,omitempty"`
	NextDueDate  string `json:"next_due_date"`
	Checklist    string `json:"checklist,omitempty"`
	IsActive     bool   `json:"is_active"`
}

type CMMSPMScheduleInput struct {
	MachineID    int64  `json:"machine_id"`
	PMTitle      string `json:"pm_title"`
	IntervalDays int    `json:"interval_days"`
	NextDueDate  string `json:"next_due_date"`
	Checklist    string `json:"checklist"`
}

type CMMSMaintWO struct {
	MWOID          int64   `json:"mwo_id"`
	MWONo          string  `json:"mwo_no"`
	MachineID      int64   `json:"machine_id"`
	MachineCode    string  `json:"machine_code,omitempty"`
	MachineName    string  `json:"machine_name,omitempty"`
	PMID           *int64  `json:"pm_id,omitempty"`
	MaintType      string  `json:"maint_type"`
	Priority       string  `json:"priority"`
	ReportedDate   string  `json:"reported_date"`
	CompletedDate  string  `json:"completed_date,omitempty"`
	TechnicianName string  `json:"technician_name"`
	DowntimeHours  float64 `json:"downtime_hours"`
	PartsCost      float64 `json:"parts_cost"`
	LaborCost      float64 `json:"labor_cost"`
	Status         string  `json:"status"`
	IssueSummary   string  `json:"issue_summary"`
	ResolutionNote string  `json:"resolution_note,omitempty"`
	CreatedBy      string  `json:"created_by,omitempty"`
}

type CMMSMaintWOCreateInput struct {
	MachineID      int64  `json:"machine_id"`
	PMID           *int64 `json:"pm_id,omitempty"`
	MaintType      string `json:"maint_type"`
	Priority       string `json:"priority"`
	TechnicianName string `json:"technician_name"`
	IssueSummary   string `json:"issue_summary"`
}

type CMMSMaintWOCompleteInput struct {
	DowntimeHours  float64 `json:"downtime_hours"`
	PartsCost      float64 `json:"parts_cost"`
	LaborCost      float64 `json:"labor_cost"`
	ResolutionNote string  `json:"resolution_note"`
}
