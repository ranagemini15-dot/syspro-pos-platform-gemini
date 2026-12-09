package domain

import "time"

// --- 1. DAILY STOCK POSITION (AS-OF DATE / TIME-TRAVEL) ---

type DailyStockFilter struct {
	AsOfDate       string
	EntityID       *int64
	WarehouseID    *int64
	KodeSuplier    string
	Category       string
	Classification string
	Query          string
	OnlyNonZero    bool
}

type DailyStockRow struct {
	WarehouseID         int64   `json:"warehouse_id"`
	WarehouseCode       string  `json:"warehouse_code"`
	WarehouseName       string  `json:"warehouse_name"`
	KodeCabang          string  `json:"kode_cabang"`
	EntityName          string  `json:"entity_name"`
	KodeProduk          string  `json:"kode_produk"`
	KodeBarcode         string  `json:"kode_barcode"`
	NamaProduk          string  `json:"nama_produk"`
	Category            string  `json:"category"`
	StockClassification string  `json:"stock_classification"`
	KodeSuplier         string  `json:"kode_suplier"`
	NamaSuplier         string  `json:"nama_suplier"`
	Satuan              string  `json:"satuan"`
	OpeningQty          float64 `json:"opening_qty"`
	QtyIn               float64 `json:"qty_in"`
	QtyOut              float64 `json:"qty_out"`
	ClosingQty          float64 `json:"closing_qty"`
	CurrentQty          float64 `json:"current_qty"`
	DeltaSinceDate      float64 `json:"delta_since_date"`
	UnitHPP             float64 `json:"unit_hpp"`
	UnitPrice           float64 `json:"unit_price"`
	ValuationHPP        float64 `json:"valuation_hpp"`
	ValuationRetail     float64 `json:"valuation_retail"`
	FromSnapshot        bool    `json:"from_snapshot"`
}

type DailyStockSummary struct {
	TotalSKUs            int     `json:"total_skus"`
	PositiveStockSKUs    int     `json:"positive_stock_skus"`
	ZeroOrNegativeSKUs   int     `json:"zero_or_negative_skus"`
	TotalOpeningQty      float64 `json:"total_opening_qty"`
	TotalQtyIn           float64 `json:"total_qty_in"`
	TotalQtyOut          float64 `json:"total_qty_out"`
	TotalClosingQty      float64 `json:"total_closing_qty"`
	TotalCurrentQty      float64 `json:"total_current_qty"`
	TotalValuationHPP    float64 `json:"total_valuation_hpp"`
	TotalValuationRetail float64 `json:"total_valuation_retail"`
}

type DailyStockResult struct {
	AsOfDate          string            `json:"as_of_date"`
	HasLockedSnapshot bool              `json:"has_locked_snapshot"`
	SnapshotLockedAt  *time.Time        `json:"snapshot_locked_at,omitempty"`
	SnapshotLockedBy  *string           `json:"snapshot_locked_by,omitempty"`
	Summary           DailyStockSummary `json:"summary"`
	Items             []DailyStockRow   `json:"items"`
}

type DailyStockLedgerRow struct {
	Tanggal     string  `json:"tanggal"`
	NoTransaksi string  `json:"no_transaksi"`
	KodePameran string  `json:"kode_pameran"`
	Jumlah      float64 `json:"jumlah"`
	Keterangan  string  `json:"keterangan"`
}

type DailyStockSnapshotInput struct {
	AsOfDate    string `json:"as_of_date"`
	WarehouseID *int64 `json:"warehouse_id,omitempty"`
}

type DailyStockSnapshotResult struct {
	AsOfDate    string  `json:"as_of_date"`
	SavedRows   int     `json:"saved_rows"`
	TotalQty    float64 `json:"total_qty"`
	TotalValHPP float64 `json:"total_valuation_hpp"`
}

// --- 2. ENTERPRISE SCM STOCK OPNAME (FULL / CYCLE COUNT / BLIND COUNT) ---

type SCMOpname struct {
	OpnameID             int64           `json:"opname_id"`
	TenantID             int64           `json:"tenant_id"`
	EntityID             int64           `json:"entity_id"`
	EntityName           string          `json:"entity_name"`
	BranchID             *int64          `json:"branch_id,omitempty"`
	OutletID             *int64          `json:"outlet_id,omitempty"`
	WarehouseID          int64           `json:"warehouse_id"`
	WarehouseCode        string          `json:"warehouse_code"`
	WarehouseName        string          `json:"warehouse_name"`
	KodeCabang           string          `json:"kode_cabang"`
	OpnameNo             string          `json:"opname_no"`
	OpnameDate           string          `json:"opname_date"`
	OpnameScope          string          `json:"opname_scope"` // FULL | CYCLE_FSN | CYCLE_CATEGORY | CYCLE_SUPPLIER | CUSTOM
	Status               string          `json:"status"`       // COUNTING | SUBMITTED | POSTED | CANCELLED
	BlindCount           bool            `json:"blind_count"`
	FilterCategory       *string         `json:"filter_category,omitempty"`
	FilterClassification *string         `json:"filter_classification,omitempty"`
	FilterSupplier       *string         `json:"filter_supplier,omitempty"`
	TotalItems           int             `json:"total_items"`
	TotalCounted         int             `json:"total_counted"`
	TotalMatched         int             `json:"total_matched"`
	TotalSurplusQty      float64         `json:"total_surplus_qty"`
	TotalShortageQty     float64         `json:"total_shortage_qty"`
	SurplusValue         float64         `json:"surplus_value"`
	ShortageValue        float64         `json:"shortage_value"`
	VarianceValue        float64         `json:"variance_value"`
	Notes                *string         `json:"notes,omitempty"`
	CreatedBy            *string         `json:"created_by,omitempty"`
	CountedBy            *string         `json:"counted_by,omitempty"`
	SubmittedBy          *string         `json:"submitted_by,omitempty"`
	SubmittedAt          *time.Time      `json:"submitted_at,omitempty"`
	ApprovedBy           *string         `json:"approved_by,omitempty"`
	PostedAt             *time.Time      `json:"posted_at,omitempty"`
	CancelledBy          *string         `json:"cancelled_by,omitempty"`
	CancelledAt          *time.Time      `json:"cancelled_at,omitempty"`
	CancelReason         *string         `json:"cancel_reason,omitempty"`
	CreatedAt            time.Time       `json:"created_at"`
	Items                []SCMOpnameItem `json:"items,omitempty"`
}

type SCMOpnameItem struct {
	OpnameItemID        int64      `json:"opname_item_id"`
	OpnameID            int64      `json:"opname_id"`
	LocationID          *int64     `json:"location_id,omitempty"`
	KodeProduk          string     `json:"kode_produk"`
	NamaProduk          string     `json:"nama_produk"`
	KodeBarcode         string     `json:"kode_barcode"`
	Category            string     `json:"category"`
	StockClassification string     `json:"stock_classification"`
	KodeSuplier         string     `json:"kode_suplier"`
	Satuan              string     `json:"satuan"`
	BatchNo             *string    `json:"batch_no,omitempty"`
	QtySystem           float64    `json:"qty_system"`
	QtyCounted          float64    `json:"qty_counted"`
	QtyVariance         float64    `json:"qty_variance"`
	UnitCostHPP         float64    `json:"unit_cost_hpp"`
	VarianceValue       float64    `json:"variance_value"`
	IsCounted           bool       `json:"is_counted"`
	Reason              *string    `json:"reason,omitempty"`
	CountedBy           *string    `json:"counted_by,omitempty"`
	CountedAt           *time.Time `json:"counted_at,omitempty"`
}

type SCMOpnameCreateInput struct {
	WarehouseID          int64    `json:"warehouse_id" binding:"required"`
	OpnameDate           string   `json:"opname_date"`
	OpnameScope          string   `json:"opname_scope"` // FULL | CYCLE_FSN | CYCLE_CATEGORY | CYCLE_SUPPLIER | CUSTOM
	BlindCount           bool     `json:"blind_count"`
	FilterCategory       string   `json:"filter_category"`
	FilterClassification string   `json:"filter_classification"`
	FilterSupplier       string   `json:"filter_supplier"`
	IncludeZeroStock     bool     `json:"include_zero_stock"`
	CustomProductCodes   []string `json:"custom_product_codes,omitempty"`
	Notes                string   `json:"notes"`
}

type SCMOpnameCountLine struct {
	KodeProduk string  `json:"kode_produk" binding:"required"`
	QtyCounted float64 `json:"qty_counted"`
	Delta      float64 `json:"delta,omitempty"`
	Mode       string  `json:"mode,omitempty"` // "set" (default) | "increment"
	IsCounted  *bool   `json:"is_counted,omitempty"`
	Reason     string  `json:"reason,omitempty"`
}

type SCMOpnameSaveCountsInput struct {
	Items []SCMOpnameCountLine `json:"items" binding:"required"`
}

type SCMOpnameCancelInput struct {
	Reason string `json:"reason"`
}
