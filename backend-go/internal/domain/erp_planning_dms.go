package domain

import "time"

// ============================================================================
// ERP Fase 7E: Closed-Loop MRP, CRP Capacity Heatmap,
//              Cash Request + Budget Hard-Limit, DMS Revisions,
//              & Universal Document Comment Thread (cmt_mstr)
// ============================================================================

type MRPItemPolicy struct {
	PolicyID              int64     `json:"policy_id"`
	KodeProduk            string    `json:"kode_produk"`
	NamaProduk            string    `json:"nama_produk,omitempty"`
	PlanMethod            string    `json:"plan_method"`
	LotRule               string    `json:"lot_rule"`
	MOQQty                float64   `json:"moq_qty"`
	FOQQty                float64   `json:"foq_qty"`
	SafetyStock           float64   `json:"safety_stock"`
	LeadTimeDays          int       `json:"lead_time_days"`
	MakeOrBuy             string    `json:"make_or_buy"`
	PreferredSupplierCode string    `json:"preferred_supplier_code"`
	DefaultWarehouseID    *int64    `json:"default_warehouse_id,omitempty"`
	UpdatedAt             time.Time `json:"updated_at"`
}

type MRPItemPolicyInput struct {
	KodeProduk            string  `json:"kode_produk"`
	PlanMethod            string  `json:"plan_method"`
	LotRule               string  `json:"lot_rule"`
	MOQQty                float64 `json:"moq_qty"`
	FOQQty                float64 `json:"foq_qty"`
	SafetyStock           float64 `json:"safety_stock"`
	LeadTimeDays          int     `json:"lead_time_days"`
	MakeOrBuy             string  `json:"make_or_buy"`
	PreferredSupplierCode string  `json:"preferred_supplier_code"`
	DefaultWarehouseID    *int64  `json:"default_warehouse_id,omitempty"`
}

type MRPPlannedOrder struct {
	PlannedID       int64   `json:"planned_id"`
	RunID           int64   `json:"run_id"`
	KodeProduk      string  `json:"kode_produk"`
	NamaProduk      string  `json:"nama_produk"`
	BOMLevel        int     `json:"bom_level"`
	OrderType       string  `json:"order_type"`
	GrossReq        float64 `json:"gross_req"`
	OnHandNettable  float64 `json:"on_hand_nettable"`
	OpenSupply      float64 `json:"open_supply"`
	SafetyStock     float64 `json:"safety_stock"`
	NetReq          float64 `json:"net_req"`
	PlannedQty      float64 `json:"planned_qty"`
	DueDate         string  `json:"due_date"`
	ReleaseDate     string  `json:"release_date"`
	Status          string  `json:"status"`
	ReleasedDocType string  `json:"released_doc_type,omitempty"`
	ReleasedDocID   *int64  `json:"released_doc_id,omitempty"`
	ReleasedDocNo   string  `json:"released_doc_no,omitempty"`
}

type MRPRun struct {
	RunID             int64             `json:"run_id"`
	RunNo             string            `json:"run_no"`
	EntityID          int64             `json:"entity_id"`
	HorizonDays       int               `json:"horizon_days"`
	RunDate           string            `json:"run_date"`
	TotalSKUsAnalyzed int               `json:"total_skus_analyzed"`
	PlannedBuyCount   int               `json:"planned_buy_count"`
	PlannedMakeCount  int               `json:"planned_make_count"`
	Status            string            `json:"status"`
	Notes             string            `json:"notes,omitempty"`
	CreatedBy         string            `json:"created_by,omitempty"`
	CreatedAt         time.Time         `json:"created_at"`
	PlannedOrders     []MRPPlannedOrder `json:"planned_orders,omitempty"`
}

type MRPRunExecuteInput struct {
	HorizonDays int    `json:"horizon_days"`
	Notes       string `json:"notes"`
}

type CRPCapacityRow struct {
	WorkCenterID   int64   `json:"work_center_id"`
	WCCode         string  `json:"wc_code"`
	WCName         string  `json:"wc_name"`
	Department     string  `json:"department"`
	AvailableHours float64 `json:"available_hours"`
	LoadHours      float64 `json:"load_hours"`
	LoadPct        float64 `json:"load_pct"`
	OpenOpsCount   int     `json:"open_ops_count"`
	Status         string  `json:"status"`
}

// --- Cash Request ---

type FinCashRequest struct {
	CRQID                   int64      `json:"crq_id"`
	CRQNo                   string     `json:"crq_no"`
	EntityID                int64      `json:"entity_id"`
	RequestDate             string     `json:"request_date"`
	RequesterName           string     `json:"requester_name"`
	Department              string     `json:"department"`
	CostCenter              string     `json:"cost_center"`
	AccountID               *int64     `json:"account_id,omitempty"`
	AccountCode             string     `json:"account_code"`
	Purpose                 string     `json:"purpose"`
	Amount                  float64    `json:"amount"`
	BudgetID                *int64     `json:"budget_id,omitempty"`
	BudgetRemainingSnapshot float64    `json:"budget_remaining_snapshot"`
	BudgetCheckStatus       string     `json:"budget_check_status"`
	Status                  string     `json:"status"`
	ApprovedBy              string     `json:"approved_by,omitempty"`
	DisbursedBy             string     `json:"disbursed_by,omitempty"`
	DisbursedAt             *time.Time `json:"disbursed_at,omitempty"`
	Notes                   string     `json:"notes,omitempty"`
	CreatedBy               string     `json:"created_by,omitempty"`
	CreatedAt               time.Time  `json:"created_at"`
}

type FinCashRequestCreateInput struct {
	EntityID      int64   `json:"entity_id"`
	RequesterName string  `json:"requester_name"`
	Department    string  `json:"department"`
	CostCenter    string  `json:"cost_center"`
	AccountID     *int64  `json:"account_id,omitempty"`
	Purpose       string  `json:"purpose"`
	Amount        float64 `json:"amount"`
	BudgetID      *int64  `json:"budget_id,omitempty"`
	Notes         string  `json:"notes"`
}

// --- DMS ---

type DMSDocumentRev struct {
	RevID         int64     `json:"rev_id"`
	DocID         int64     `json:"doc_id"`
	RevNo         int       `json:"rev_no"`
	ChangeSummary string    `json:"change_summary"`
	MediaUUID     string    `json:"media_uuid"`
	FileName      string    `json:"file_name"`
	MimeType      string    `json:"mime_type"`
	ApprovedBy    string    `json:"approved_by,omitempty"`
	EffectiveDate string    `json:"effective_date"`
	CreatedBy     string    `json:"created_by,omitempty"`
	CreatedAt     time.Time `json:"created_at"`
}

type DMSDocument struct {
	DocID         int64            `json:"doc_id"`
	DocNo         string           `json:"doc_no"`
	EntityID      int64            `json:"entity_id"`
	DocCategory   string           `json:"doc_category"`
	Title         string           `json:"title"`
	LinkedDocType string           `json:"linked_doc_type"`
	LinkedDocNo   string           `json:"linked_doc_no"`
	CurrentRevNo  int              `json:"current_rev_no"`
	Status        string           `json:"status"`
	OwnerName     string           `json:"owner_name"`
	CreatedBy     string           `json:"created_by,omitempty"`
	CreatedAt     time.Time        `json:"created_at"`
	Revisions     []DMSDocumentRev `json:"revisions,omitempty"`
}

type DMSDocumentCreateInput struct {
	EntityID      int64  `json:"entity_id"`
	DocCategory   string `json:"doc_category"`
	Title         string `json:"title"`
	LinkedDocType string `json:"linked_doc_type"`
	LinkedDocNo   string `json:"linked_doc_no"`
	OwnerName     string `json:"owner_name"`
	ChangeSummary string `json:"change_summary"`
	MediaUUID     string `json:"media_uuid"`
	FileName      string `json:"file_name"`
	MimeType      string `json:"mime_type"`
}

type DMSRevisionAddInput struct {
	ChangeSummary string `json:"change_summary"`
	MediaUUID     string `json:"media_uuid"`
	FileName      string `json:"file_name"`
	MimeType      string `json:"mime_type"`
}

// --- Universal Comment Thread ---

type ERPDocComment struct {
	CommentID  int64     `json:"comment_id"`
	DocType    string    `json:"doc_type"`
	DocID      string    `json:"doc_id"`
	DocNo      string    `json:"doc_no"`
	AuthorName string    `json:"author_name"`
	Body       string    `json:"body"`
	IsInternal bool      `json:"is_internal"`
	CreatedAt  time.Time `json:"created_at"`
}

type ERPDocCommentInput struct {
	DocType    string `json:"doc_type"`
	DocID      string `json:"doc_id"`
	DocNo      string `json:"doc_no"`
	Body       string `json:"body"`
	IsInternal *bool  `json:"is_internal,omitempty"`
}
