package domain

import "time"

type WMSListFilter struct {
	WarehouseID *int64
	Status      string
	QCStatus    string
	Search      string
	Limit       int
}

// ============================================================================
// LOT / BATCH / EXPIRY BALANCE
// ============================================================================

type WMSStockLot struct {
	LotID          int64     `json:"lot_id"`
	TenantID       int64     `json:"tenant_id"`
	EntityID       int64     `json:"entity_id"`
	WarehouseID    int64     `json:"warehouse_id"`
	WarehouseName  string    `json:"warehouse_name,omitempty"`
	LocationID     *int64    `json:"location_id,omitempty"`
	LocationCode   string    `json:"location_code,omitempty"`
	KodeProduk     string    `json:"kode_produk"`
	NamaProduk     string    `json:"nama_produk,omitempty"`
	BatchNo        string    `json:"batch_no"`
	MfgDate        string    `json:"mfg_date,omitempty"`
	ExpiryDate     string    `json:"expiry_date,omitempty"`
	QCStatus       string    `json:"qc_status"`
	GRNID          *int64    `json:"grn_id,omitempty"`
	QtyOnHand      float64   `json:"qty_on_hand"`
	QtyReserved    float64   `json:"qty_reserved"`
	QtyAvailable   float64   `json:"qty_available"`
	UnitCost       float64   `json:"unit_cost"`
	DaysToExpiry   *int      `json:"days_to_expiry,omitempty"`
	IsExpiringSoon bool      `json:"is_expiring_soon"`
	ReceivedAt     time.Time `json:"received_at"`
	Notes          string    `json:"notes,omitempty"`
	UpdatedAt      time.Time `json:"updated_at"`
}

type WMSLotUpsertInput struct {
	WarehouseID int64   `json:"warehouse_id"`
	LocationID  *int64  `json:"location_id,omitempty"`
	KodeProduk  string  `json:"kode_produk"`
	BatchNo     string  `json:"batch_no"`
	MfgDate     string  `json:"mfg_date,omitempty"`
	ExpiryDate  string  `json:"expiry_date,omitempty"`
	QCStatus    string  `json:"qc_status,omitempty"`
	QtyDelta    float64 `json:"qty_delta"`
	UnitCost    float64 `json:"unit_cost"`
	Notes       string  `json:"notes,omitempty"`
}

type WMSLotQCUpdateInput struct {
	QCStatus string `json:"qc_status"`
	Notes    string `json:"notes,omitempty"`
}

// ============================================================================
// ATP & STOCK RESERVATION
// ============================================================================

type WMSATPSummary struct {
	WarehouseID   int64   `json:"warehouse_id"`
	WarehouseName string  `json:"warehouse_name,omitempty"`
	KodeProduk    string  `json:"kode_produk"`
	NamaProduk    string  `json:"nama_produk"`
	QtyOnHand     float64 `json:"qty_on_hand"`
	QtyQuarantine float64 `json:"qty_quarantine"`
	QtyReserved   float64 `json:"qty_reserved"`
	QtyATP        float64 `json:"qty_atp"`
	LotCount      int     `json:"lot_count"`
}

type WMSStockReservation struct {
	ReservationID int64      `json:"reservation_id"`
	TenantID      int64      `json:"tenant_id"`
	EntityID      int64      `json:"entity_id"`
	WarehouseID   int64      `json:"warehouse_id"`
	WarehouseName string     `json:"warehouse_name,omitempty"`
	LocationID    *int64     `json:"location_id,omitempty"`
	LocationCode  string     `json:"location_code,omitempty"`
	LotID         *int64     `json:"lot_id,omitempty"`
	BatchNo       string     `json:"batch_no,omitempty"`
	KodeProduk    string     `json:"kode_produk"`
	NamaProduk    string     `json:"nama_produk,omitempty"`
	SourceDocType string     `json:"source_doc_type"`
	SourceDocID   *int64     `json:"source_doc_id,omitempty"`
	SourceDocNo   string     `json:"source_doc_no,omitempty"`
	QtyReserved   float64    `json:"qty_reserved"`
	QtyFulfilled  float64    `json:"qty_fulfilled"`
	Status        string     `json:"status"`
	ExpiresAt     *time.Time `json:"expires_at,omitempty"`
	Notes         string     `json:"notes,omitempty"`
	CreatedBy     string     `json:"created_by,omitempty"`
	CreatedAt     time.Time  `json:"created_at"`
	UpdatedAt     time.Time  `json:"updated_at"`
}

type WMSReservationCreateInput struct {
	WarehouseID   int64   `json:"warehouse_id"`
	LocationID    *int64  `json:"location_id,omitempty"`
	LotID         *int64  `json:"lot_id,omitempty"`
	KodeProduk    string  `json:"kode_produk"`
	SourceDocType string  `json:"source_doc_type"`
	SourceDocID   *int64  `json:"source_doc_id,omitempty"`
	SourceDocNo   string  `json:"source_doc_no,omitempty"`
	QtyReserved   float64 `json:"qty_reserved"`
	Notes         string  `json:"notes,omitempty"`
}

// ============================================================================
// PUTAWAY & QC QUEUE
// ============================================================================

type WMSPutawayTask struct {
	PutawayID        int64      `json:"putaway_id"`
	PutawayNo        string     `json:"putaway_no"`
	TenantID         int64      `json:"tenant_id"`
	EntityID         int64      `json:"entity_id"`
	WarehouseID      int64      `json:"warehouse_id"`
	WarehouseName    string     `json:"warehouse_name,omitempty"`
	GRNID            *int64     `json:"grn_id,omitempty"`
	GRNNo            string     `json:"grn_no,omitempty"`
	KodeProduk       string     `json:"kode_produk"`
	NamaProduk       string     `json:"nama_produk"`
	BatchNo          string     `json:"batch_no"`
	ExpiryDate       string     `json:"expiry_date,omitempty"`
	FromLocationID   *int64     `json:"from_location_id,omitempty"`
	FromLocationCode string     `json:"from_location_code,omitempty"`
	ToLocationID     *int64     `json:"to_location_id,omitempty"`
	ToLocationCode   string     `json:"to_location_code,omitempty"`
	QtyExpected      float64    `json:"qty_expected"`
	QtyPutaway       float64    `json:"qty_putaway"`
	UnitCost         float64    `json:"unit_cost"`
	QCStatus         string     `json:"qc_status"`
	Status           string     `json:"status"`
	AssignedTo       string     `json:"assigned_to,omitempty"`
	QCNotes          string     `json:"qc_notes,omitempty"`
	CompletedBy      string     `json:"completed_by,omitempty"`
	CompletedAt      *time.Time `json:"completed_at,omitempty"`
	CreatedBy        string     `json:"created_by,omitempty"`
	CreatedAt        time.Time  `json:"created_at"`
	UpdatedAt        time.Time  `json:"updated_at"`
}

type WMSPutawayCreateInput struct {
	WarehouseID    int64   `json:"warehouse_id"`
	GRNID          *int64  `json:"grn_id,omitempty"`
	GRNNo          string  `json:"grn_no,omitempty"`
	KodeProduk     string  `json:"kode_produk"`
	NamaProduk     string  `json:"nama_produk,omitempty"`
	BatchNo        string  `json:"batch_no,omitempty"`
	ExpiryDate     string  `json:"expiry_date,omitempty"`
	FromLocationID *int64  `json:"from_location_id,omitempty"`
	ToLocationID   *int64  `json:"to_location_id,omitempty"`
	QtyExpected    float64 `json:"qty_expected"`
	UnitCost       float64 `json:"unit_cost"`
	AssignedTo     string  `json:"assigned_to,omitempty"`
	QCNotes        string  `json:"qc_notes,omitempty"`
}

type WMSPutawayCompleteInput struct {
	ToLocationID *int64  `json:"to_location_id,omitempty"`
	QtyPutaway   float64 `json:"qty_putaway"`
	QCStatus     string  `json:"qc_status"`
	QCNotes      string  `json:"qc_notes,omitempty"`
}

// ============================================================================
// BIN-TO-BIN MOVE
// ============================================================================

type WMSBinMove struct {
	MoveID           int64     `json:"move_id"`
	MoveNo           string    `json:"move_no"`
	TenantID         int64     `json:"tenant_id"`
	EntityID         int64     `json:"entity_id"`
	WarehouseID      int64     `json:"warehouse_id"`
	WarehouseName    string    `json:"warehouse_name,omitempty"`
	KodeProduk       string    `json:"kode_produk"`
	NamaProduk       string    `json:"nama_produk"`
	BatchNo          string    `json:"batch_no"`
	FromLocationID   int64     `json:"from_location_id"`
	FromLocationCode string    `json:"from_location_code,omitempty"`
	ToLocationID     int64     `json:"to_location_id"`
	ToLocationCode   string    `json:"to_location_code,omitempty"`
	Qty              float64   `json:"qty"`
	Reason           string    `json:"reason"`
	Status           string    `json:"status"`
	MovedBy          string    `json:"moved_by,omitempty"`
	MovedAt          time.Time `json:"moved_at"`
}

type WMSBinMoveCreateInput struct {
	WarehouseID    int64   `json:"warehouse_id"`
	KodeProduk     string  `json:"kode_produk"`
	BatchNo        string  `json:"batch_no,omitempty"`
	FromLocationID int64   `json:"from_location_id"`
	ToLocationID   int64   `json:"to_location_id"`
	Qty            float64 `json:"qty"`
	Reason         string  `json:"reason,omitempty"`
}

// ============================================================================
// WAVE PICK / PACK
// ============================================================================

type WMSPickWaveItem struct {
	WaveItemID   int64   `json:"wave_item_id"`
	WaveID       int64   `json:"wave_id"`
	Seq          int     `json:"seq"`
	KodeProduk   string  `json:"kode_produk"`
	NamaProduk   string  `json:"nama_produk"`
	LocationID   *int64  `json:"location_id,omitempty"`
	LocationCode string  `json:"location_code,omitempty"`
	LotID        *int64  `json:"lot_id,omitempty"`
	BatchNo      string  `json:"batch_no"`
	ExpiryDate   string  `json:"expiry_date,omitempty"`
	QtyRequested float64 `json:"qty_requested"`
	QtyPicked    float64 `json:"qty_picked"`
	QtyPacked    float64 `json:"qty_packed"`
	PickStatus   string  `json:"pick_status"`
}

type WMSPickWave struct {
	WaveID         int64             `json:"wave_id"`
	WaveNo         string            `json:"wave_no"`
	TenantID       int64             `json:"tenant_id"`
	EntityID       int64             `json:"entity_id"`
	WarehouseID    int64             `json:"warehouse_id"`
	WarehouseName  string            `json:"warehouse_name,omitempty"`
	Strategy       string            `json:"strategy"`
	SourceDocType  string            `json:"source_doc_type"`
	SourceDocID    *int64            `json:"source_doc_id,omitempty"`
	SourceDocNo    string            `json:"source_doc_no,omitempty"`
	Status         string            `json:"status"`
	PickerName     string            `json:"picker_name,omitempty"`
	PackerName     string            `json:"packer_name,omitempty"`
	PackedPackages int               `json:"packed_packages"`
	Notes          string            `json:"notes,omitempty"`
	CreatedBy      string            `json:"created_by,omitempty"`
	CreatedAt      time.Time         `json:"created_at"`
	UpdatedAt      time.Time         `json:"updated_at"`
	ItemCount      int               `json:"item_count,omitempty"`
	ShortCount     int               `json:"short_count,omitempty"`
	Items          []WMSPickWaveItem `json:"items,omitempty"`
}

type WMSPickWaveLineInput struct {
	KodeProduk   string  `json:"kode_produk"`
	QtyRequested float64 `json:"qty_requested"`
}

type WMSPickWaveCreateInput struct {
	WarehouseID   int64                  `json:"warehouse_id"`
	Strategy      string                 `json:"strategy"`
	SourceDocType string                 `json:"source_doc_type"`
	SourceDocID   *int64                 `json:"source_doc_id,omitempty"`
	SourceDocNo   string                 `json:"source_doc_no,omitempty"`
	Notes         string                 `json:"notes,omitempty"`
	Items         []WMSPickWaveLineInput `json:"items"`
}

type WMSPickConfirmInput struct {
	Action         string `json:"action"` // PICK | PACK | COMPLETE
	PickerName     string `json:"picker_name,omitempty"`
	PackerName     string `json:"packer_name,omitempty"`
	PackedPackages int    `json:"packed_packages"`
	Notes          string `json:"notes,omitempty"`
}

// ============================================================================
// AUTO-REPLENISHMENT MIN/MAX -> PR
// ============================================================================

type WMSReplenishmentRule struct {
	RuleID            int64     `json:"rule_id"`
	TenantID          int64     `json:"tenant_id"`
	EntityID          int64     `json:"entity_id"`
	WarehouseID       int64     `json:"warehouse_id"`
	WarehouseName     string    `json:"warehouse_name,omitempty"`
	KodeProduk        string    `json:"kode_produk"`
	NamaProduk        string    `json:"nama_produk,omitempty"`
	MinQty            float64   `json:"min_qty"`
	MaxQty            float64   `json:"max_qty"`
	ReorderQty        float64   `json:"reorder_qty"`
	PreferredSupplier string    `json:"preferred_supplier,omitempty"`
	IsActive          bool      `json:"is_active"`
	UpdatedBy         string    `json:"updated_by,omitempty"`
	UpdatedAt         time.Time `json:"updated_at"`
}

type WMSReplenishmentRuleInput struct {
	WarehouseID       int64   `json:"warehouse_id"`
	KodeProduk        string  `json:"kode_produk"`
	MinQty            float64 `json:"min_qty"`
	MaxQty            float64 `json:"max_qty"`
	ReorderQty        float64 `json:"reorder_qty"`
	PreferredSupplier string  `json:"preferred_supplier,omitempty"`
	IsActive          *bool   `json:"is_active,omitempty"`
}

type WMSReplenishmentSuggestion struct {
	RuleID            int64   `json:"rule_id"`
	WarehouseID       int64   `json:"warehouse_id"`
	WarehouseName     string  `json:"warehouse_name,omitempty"`
	KodeProduk        string  `json:"kode_produk"`
	NamaProduk        string  `json:"nama_produk"`
	QtyOnHand         float64 `json:"qty_on_hand"`
	QtyReserved       float64 `json:"qty_reserved"`
	QtyATP            float64 `json:"qty_atp"`
	MinQty            float64 `json:"min_qty"`
	MaxQty            float64 `json:"max_qty"`
	ReorderQty        float64 `json:"reorder_qty"`
	SuggestedOrderQty float64 `json:"suggested_order_qty"`
	EstUnitCost       float64 `json:"est_unit_cost"`
	EstLineTotal      float64 `json:"est_line_total"`
	PreferredSupplier string  `json:"preferred_supplier,omitempty"`
	NeedsReorder      bool    `json:"needs_reorder"`
}

type WMSReplenishPRInput struct {
	WarehouseID int64    `json:"warehouse_id"`
	KodeProduks []string `json:"kode_produks,omitempty"`
	Notes       string   `json:"notes,omitempty"`
}

type WMSReplenishPRResult struct {
	PRID           int64   `json:"pr_id"`
	PRNo           string  `json:"pr_no"`
	ItemCount      int     `json:"item_count"`
	EstimatedTotal float64 `json:"estimated_total"`
}
