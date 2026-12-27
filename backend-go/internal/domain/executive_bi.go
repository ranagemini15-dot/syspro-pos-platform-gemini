package domain

import "time"

// ============================================================================
// POS <-> ERP ATP SYNC
// ============================================================================

type POSATPCheckItem struct {
	KodeProduk   string  `json:"kode_produk"`
	RequestedQty float64 `json:"requested_qty"`
}

type POSATPBatchCheckInput struct {
	KodeCabang  string            `json:"kode_cabang"`
	WarehouseID *int64            `json:"warehouse_id,omitempty"`
	Items       []POSATPCheckItem `json:"items"`
}

type POSATPCheckResult struct {
	KodeProduk      string  `json:"kode_produk"`
	WarehouseID     *int64  `json:"warehouse_id,omitempty"`
	RequestedQty    float64 `json:"requested_qty"`
	POSQtyAvailable float64 `json:"pos_qty_available"`
	WMSQtyOnHand    float64 `json:"wms_qty_on_hand"`
	WMSQtyReserved  float64 `json:"wms_qty_reserved"`
	WMSQtyQuar      float64 `json:"wms_qty_quarantine"`
	EffectiveATP    float64 `json:"effective_atp"`
	HasWMSLot       bool    `json:"has_wms_lot"`
	ExpiringSoon    bool    `json:"expiring_soon"`
	CanFulfill      bool    `json:"can_fulfill"`
}

type POSATPDriftItem struct {
	WarehouseID   int64   `json:"warehouse_id"`
	WarehouseName string  `json:"warehouse_name"`
	KodeCabang    string  `json:"kode_cabang"`
	KodeProduk    string  `json:"kode_produk"`
	NamaProduk    string  `json:"nama_produk"`
	POSQtyFisik   float64 `json:"pos_qty_fisik"`
	POSQtyBooked  float64 `json:"pos_qty_booked"`
	POSQtyAvail   float64 `json:"pos_qty_available"`
	WMSQtyOnHand  float64 `json:"wms_qty_on_hand"`
	WMSQtyResv    float64 `json:"wms_qty_reserved"`
	WMSQtyATP     float64 `json:"wms_qty_atp"`
	DriftQty      float64 `json:"drift_qty"`
}

type POSATPSyncRunInput struct {
	WarehouseID int64  `json:"warehouse_id"`
	SyncMode    string `json:"sync_mode,omitempty"` // WMS_TO_POS | FULL_RECONCILE
	Notes       string `json:"notes,omitempty"`
}

type POSATPSyncLog struct {
	SyncID        int64     `json:"sync_id"`
	TenantID      int64     `json:"tenant_id"`
	EntityID      int64     `json:"entity_id"`
	WarehouseID   int64     `json:"warehouse_id"`
	WarehouseName string    `json:"warehouse_name,omitempty"`
	KodeCabang    string    `json:"kode_cabang"`
	SyncMode      string    `json:"sync_mode"`
	SKUsChecked   int       `json:"skus_checked"`
	SKUsUpdated   int       `json:"skus_updated"`
	TotalVariance float64   `json:"total_variance"`
	Status        string    `json:"status"`
	Notes         string    `json:"notes,omitempty"`
	TriggeredBy   string    `json:"triggered_by,omitempty"`
	SyncedAt      time.Time `json:"synced_at"`
}

// ============================================================================
// EXECUTIVE BI COMMAND CENTER
// ============================================================================

type ExecutiveBIFilter struct {
	EntityID  *int64
	StartDate string
	EndDate   string
}

type ExecutiveBIEntityRow struct {
	EntityID    int64   `json:"entity_id"`
	EntityName  string  `json:"entity_name"`
	POSRevenue  float64 `json:"pos_revenue"`
	B2BRevenue  float64 `json:"b2b_revenue"`
	TotalRev    float64 `json:"total_revenue"`
	AROpen      float64 `json:"ar_open"`
	APOpen      float64 `json:"ap_open"`
	InvValue    float64 `json:"inventory_value"`
}

type ExecutiveBIDailyTrend struct {
	Date       string  `json:"date"`
	POSRevenue float64 `json:"pos_revenue"`
	B2BRevenue float64 `json:"b2b_revenue"`
	TotalRev   float64 `json:"total_revenue"`
}

type ExecutiveBIAlert struct {
	Code     string `json:"code"`
	Severity string `json:"severity"` // CRITICAL | WARNING | INFO
	Title    string `json:"title"`
	Detail   string `json:"detail"`
	Route    string `json:"route"`
}

type ExecutiveBIOverview struct {
	StartDate            string                  `json:"start_date"`
	EndDate              string                  `json:"end_date"`
	EntityID             *int64                  `json:"entity_id,omitempty"`
	POSRevenue           float64                 `json:"pos_revenue"`
	POSTxCount           int                     `json:"pos_tx_count"`
	B2BRevenue           float64                 `json:"b2b_revenue"`
	B2BInvoiceCount      int                     `json:"b2b_invoice_count"`
	TotalRevenue         float64                 `json:"total_revenue"`
	B2BSharePct          float64                 `json:"b2b_share_pct"`
	TotalAROpen          float64                 `json:"total_ar_open"`
	OverdueARAmount      float64                 `json:"overdue_ar_amount"`
	TotalAPOpen          float64                 `json:"total_ap_open"`
	OverdueAPAmount      float64                 `json:"overdue_ap_amount"`
	ICOpenAmount         float64                 `json:"ic_open_amount"`
	InventoryValue       float64                 `json:"inventory_value"`
	TotalLotCount        int                     `json:"total_lot_count"`
	ExpiringLots30d      int                     `json:"expiring_lots_30d"`
	ShortageSKUs         int                     `json:"shortage_skus"`
	OpenPutawayTasks     int                     `json:"open_putaway_tasks"`
	OpenPickWaves        int                     `json:"open_pick_waves"`
	OpenPRCount          int                     `json:"open_pr_count"`
	OpenRFQCount         int                     `json:"open_rfq_count"`
	PendingApprovals     int                     `json:"pending_approvals"`
	UnreconciledBankLine int                     `json:"unreconciled_bank_lines"`
	POSWMSDriftCount     int                     `json:"pos_wms_drift_count"`
	Entities             []ExecutiveBIEntityRow  `json:"entities"`
	DailyTrends          []ExecutiveBIDailyTrend `json:"daily_trends"`
	Alerts               []ExecutiveBIAlert      `json:"alerts"`
}

type ExecutiveBIKPISnapshot struct {
	SnapshotID      int64     `json:"snapshot_id"`
	TenantID        int64     `json:"tenant_id"`
	EntityID        *int64    `json:"entity_id,omitempty"`
	EntityName      string    `json:"entity_name,omitempty"`
	SnapshotDate    string    `json:"snapshot_date"`
	POSRevenue      float64   `json:"pos_revenue"`
	B2BRevenue      float64   `json:"b2b_revenue"`
	TotalAROpen     float64   `json:"total_ar_open"`
	TotalAPOpen     float64   `json:"total_ap_open"`
	InventoryValue  float64   `json:"inventory_value"`
	ATPShortageSKUs int       `json:"atp_shortage_skus"`
	ExpiringLots30d int       `json:"expiring_lots_30d"`
	PendingApprove  int       `json:"pending_approvals"`
	CreatedBy       string    `json:"created_by,omitempty"`
	CreatedAt       time.Time `json:"created_at"`
}
