package domain

import "time"

// ============================================================================
// ERP Fase 7C: Normalized Book/Printing Cost Estimator (modern calc_mstr),
//              Internal Material Request & Packing (PB),
//              Unplanned Receipt/Issue & Sample (RIU)
// ============================================================================

type PrintEstimateComp struct {
	CompID         int64   `json:"comp_id"`
	EstimateID     int64   `json:"estimate_id"`
	Seq            int     `json:"seq"`
	CompType       string  `json:"comp_type"`
	CompName       string  `json:"comp_name"`
	PaperSKU       string  `json:"paper_sku"`
	Pages          int     `json:"pages"`
	ImpositionUp   int     `json:"imposition_up"`
	ColorsFront    int     `json:"colors_front"`
	ColorsBack     int     `json:"colors_back"`
	InsheetPct     float64 `json:"insheet_pct"`
	PlanoSheets    float64 `json:"plano_sheets"`
	PaperUnitPrice float64 `json:"paper_unit_price"`
	MaterialCost   float64 `json:"material_cost"`
	PlateQty       int     `json:"plate_qty"`
	PlateUnitCost  float64 `json:"plate_unit_cost"`
	PlateCost      float64 `json:"plate_cost"`
	MachineBOPBTKL float64 `json:"machine_bop_btkl"`
	FinishingCost  float64 `json:"finishing_cost"`
	SubtotalCost   float64 `json:"subtotal_cost"`
	Notes          string  `json:"notes,omitempty"`
}

type PrintEstimate struct {
	EstimateID              int64               `json:"estimate_id"`
	EstimateNo              string              `json:"estimate_no"`
	TenantID                int64               `json:"tenant_id"`
	EntityID                int64               `json:"entity_id"`
	EstimateDate            string              `json:"estimate_date"`
	CustomerCode            string              `json:"customer_code"`
	CustomerName            string              `json:"customer_name"`
	BookTitle               string              `json:"book_title"`
	KodeProduk              string              `json:"kode_produk"`
	Oplah                   int                 `json:"oplah"`
	TrimWidthCm             float64             `json:"trim_width_cm"`
	TrimHeightCm            float64             `json:"trim_height_cm"`
	BindingType             string              `json:"binding_type"`
	MarginPct               float64             `json:"margin_pct"`
	TotalMaterialCost       float64             `json:"total_material_cost"`
	TotalPlateCost          float64             `json:"total_plate_cost"`
	TotalPrintLaborBOP      float64             `json:"total_print_labor_bop"`
	TotalFinishingOutsource float64             `json:"total_finishing_outsource"`
	TotalHPP                float64             `json:"total_hpp"`
	HPPPerCopy              float64             `json:"hpp_per_copy"`
	SuggestedPricePerCopy   float64             `json:"suggested_price_per_copy"`
	ConvertedSQID           *int64              `json:"converted_sq_id,omitempty"`
	ConvertedSQNo           string              `json:"converted_sq_no,omitempty"`
	Status                  string              `json:"status"`
	Notes                   string              `json:"notes,omitempty"`
	CreatedBy               string              `json:"created_by,omitempty"`
	CreatedAt               time.Time           `json:"created_at"`
	Components              []PrintEstimateComp `json:"components,omitempty"`
}

type PrintEstimateCompInput struct {
	CompType       string  `json:"comp_type"`
	CompName       string  `json:"comp_name"`
	PaperSKU       string  `json:"paper_sku"`
	Pages          int     `json:"pages"`
	ImpositionUp   int     `json:"imposition_up"`
	ColorsFront    int     `json:"colors_front"`
	ColorsBack     int     `json:"colors_back"`
	InsheetPct     float64 `json:"insheet_pct"`
	PaperUnitPrice float64 `json:"paper_unit_price"`
	PlateQty       int     `json:"plate_qty"`
	PlateUnitCost  float64 `json:"plate_unit_cost"`
	MachineBOPBTKL float64 `json:"machine_bop_btkl"`
	FinishingCost  float64 `json:"finishing_cost"`
	Notes          string  `json:"notes"`
}

type PrintEstimateCreateInput struct {
	EntityID     int64                    `json:"entity_id"`
	EstimateDate string                   `json:"estimate_date"`
	CustomerCode string                   `json:"customer_code"`
	CustomerName string                   `json:"customer_name"`
	BookTitle    string                   `json:"book_title"`
	KodeProduk   string                   `json:"kode_produk"`
	Oplah        int                      `json:"oplah"`
	TrimWidthCm  float64                  `json:"trim_width_cm"`
	TrimHeightCm float64                  `json:"trim_height_cm"`
	BindingType  string                   `json:"binding_type"`
	MarginPct    float64                  `json:"margin_pct"`
	Notes        string                   `json:"notes"`
	Components   []PrintEstimateCompInput `json:"components"`
}

type PrintEstimatePreviewResult struct {
	Oplah                   int                 `json:"oplah"`
	MarginPct               float64             `json:"margin_pct"`
	TotalMaterialCost       float64             `json:"total_material_cost"`
	TotalPlateCost          float64             `json:"total_plate_cost"`
	TotalPrintLaborBOP      float64             `json:"total_print_labor_bop"`
	TotalFinishingOutsource float64             `json:"total_finishing_outsource"`
	TotalHPP                float64             `json:"total_hpp"`
	HPPPerCopy              float64             `json:"hpp_per_copy"`
	SuggestedPricePerCopy   float64             `json:"suggested_price_per_copy"`
	Components              []PrintEstimateComp `json:"components"`
}

// --- Internal Request & Packing (PB) ---

type InternalRequestPBItem struct {
	PBItemID     int64   `json:"pb_item_id"`
	PBID         int64   `json:"pb_id"`
	Seq          int     `json:"seq"`
	KodeProduk   string  `json:"kode_produk"`
	NamaProduk   string  `json:"nama_produk"`
	QtyRequested float64 `json:"qty_requested"`
	QtyIssued    float64 `json:"qty_issued"`
	UnitCost     float64 `json:"unit_cost"`
	BatchNo      string  `json:"batch_no"`
	Notes        string  `json:"notes,omitempty"`
}

type InternalRequestPB struct {
	PBID              int64                   `json:"pb_id"`
	PBNo              string                  `json:"pb_no"`
	TenantID          int64                   `json:"tenant_id"`
	EntityID          int64                   `json:"entity_id"`
	PBDate            string                  `json:"pb_date"`
	FromWarehouseID   int64                   `json:"from_warehouse_id"`
	FromWarehouseName string                  `json:"from_warehouse_name,omitempty"`
	ToWarehouseID     *int64                  `json:"to_warehouse_id,omitempty"`
	ToWarehouseName   string                  `json:"to_warehouse_name,omitempty"`
	Department        string                  `json:"department"`
	RequesterName     string                  `json:"requester_name"`
	PurposeType       string                  `json:"purpose_type"`
	PackedColli       int                     `json:"packed_colli"`
	PackingNote       string                  `json:"packing_note,omitempty"`
	Status            string                  `json:"status"`
	ApprovedBy        string                  `json:"approved_by,omitempty"`
	IssuedBy          string                  `json:"issued_by,omitempty"`
	IssuedAt          *time.Time              `json:"issued_at,omitempty"`
	Notes             string                  `json:"notes,omitempty"`
	CreatedBy         string                  `json:"created_by,omitempty"`
	CreatedAt         time.Time               `json:"created_at"`
	Items             []InternalRequestPBItem `json:"items,omitempty"`
}

type InternalRequestPBItemInput struct {
	KodeProduk   string  `json:"kode_produk"`
	QtyRequested float64 `json:"qty_requested"`
	BatchNo      string  `json:"batch_no"`
	Notes        string  `json:"notes"`
}

type InternalRequestPBCreateInput struct {
	FromWarehouseID int64                        `json:"from_warehouse_id"`
	ToWarehouseID   *int64                       `json:"to_warehouse_id,omitempty"`
	Department      string                       `json:"department"`
	RequesterName   string                       `json:"requester_name"`
	PurposeType     string                       `json:"purpose_type"`
	Notes           string                       `json:"notes"`
	Items           []InternalRequestPBItemInput `json:"items"`
}

type PBPackInput struct {
	PackedColli int    `json:"packed_colli"`
	PackingNote string `json:"packing_note"`
}

// --- Unplanned Receipt / Issue & Sample (RIU) ---

type UnplannedRIUItem struct {
	RIUItemID  int64   `json:"riu_item_id"`
	RIUID      int64   `json:"riu_id"`
	Seq        int     `json:"seq"`
	KodeProduk string  `json:"kode_produk"`
	NamaProduk string  `json:"nama_produk"`
	Qty        float64 `json:"qty"`
	UnitCost   float64 `json:"unit_cost"`
	LineValue  float64 `json:"line_value"`
	BatchNo    string  `json:"batch_no"`
	Notes      string  `json:"notes,omitempty"`
}

type UnplannedRIU struct {
	RIUID         int64              `json:"riu_id"`
	RIUNo         string             `json:"riu_no"`
	TenantID      int64              `json:"tenant_id"`
	EntityID      int64              `json:"entity_id"`
	WarehouseID   int64              `json:"warehouse_id"`
	WarehouseName string             `json:"warehouse_name,omitempty"`
	TxDate        string             `json:"tx_date"`
	TxDirection   string             `json:"tx_direction"`
	ReasonCode    string             `json:"reason_code"`
	CostCenter    string             `json:"cost_center"`
	RecipientName string             `json:"recipient_name"`
	TotalQty      float64            `json:"total_qty"`
	TotalValue    float64            `json:"total_value"`
	Status        string             `json:"status"`
	JournalID     *int64             `json:"journal_id,omitempty"`
	Notes         string             `json:"notes,omitempty"`
	PostedBy      string             `json:"posted_by,omitempty"`
	PostedAt      *time.Time         `json:"posted_at,omitempty"`
	CreatedBy     string             `json:"created_by,omitempty"`
	CreatedAt     time.Time          `json:"created_at"`
	Items         []UnplannedRIUItem `json:"items,omitempty"`
}

type UnplannedRIUItemInput struct {
	KodeProduk string  `json:"kode_produk"`
	Qty        float64 `json:"qty"`
	UnitCost   float64 `json:"unit_cost"`
	BatchNo    string  `json:"batch_no"`
	Notes      string  `json:"notes"`
}

type UnplannedRIUCreateInput struct {
	WarehouseID   int64                   `json:"warehouse_id"`
	TxDate        string                  `json:"tx_date"`
	TxDirection   string                  `json:"tx_direction"`
	ReasonCode    string                  `json:"reason_code"`
	CostCenter    string                  `json:"cost_center"`
	RecipientName string                  `json:"recipient_name"`
	Notes         string                  `json:"notes"`
	Items         []UnplannedRIUItemInput `json:"items"`
}
