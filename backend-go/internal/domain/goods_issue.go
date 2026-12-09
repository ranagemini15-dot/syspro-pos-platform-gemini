package domain

import (
	"context"
	"strings"
	"time"
)

const (
	ComplimentaryReasonHadiahEvent        = "HADIAH_EVENT"
	ComplimentaryReasonBonusVIP           = "BONUS_VIP"
	ComplimentaryReasonPromoGWP           = "PROMO_GWP"
	ComplimentaryReasonKompensasiKomplain = "KOMPENSASI_KOMPLAIN"
	ComplimentaryReasonSponsorship        = "SPONSORSHIP"

	CostBearerInternal = "INTERNAL"
	CostBearerSupplier = "SUPPLIER"

	DiscountSourceComplimentary = "COMPLIMENTARY"
	ComplimentaryReceiptLabel   = "[HADIAH / FREE GIFT]"

	GoodsIssueTypeSponsorship      = "SPONSORSHIP"
	GoodsIssueTypeHadiahEvent      = "HADIAH_EVENT"
	GoodsIssueTypeSampleDisplay    = "SAMPLE_DISPLAY"
	GoodsIssueTypeWakafCSR         = "WAKAF_CSR"
	GoodsIssueTypeKonsumsiInternal = "KONSUMSI_INTERNAL"

	GoodsIssueStatusDraft    = "DRAFT"
	GoodsIssueStatusApproved = "APPROVED"
	GoodsIssueStatusVoided   = "VOIDED"
)

func IsValidComplimentaryReason(v string) bool {
	switch strings.ToUpper(strings.TrimSpace(v)) {
	case ComplimentaryReasonHadiahEvent,
		ComplimentaryReasonBonusVIP,
		ComplimentaryReasonPromoGWP,
		ComplimentaryReasonKompensasiKomplain,
		ComplimentaryReasonSponsorship:
		return true
	default:
		return false
	}
}

func IsValidCostBearer(v string) bool {
	switch strings.ToUpper(strings.TrimSpace(v)) {
	case CostBearerInternal, CostBearerSupplier:
		return true
	default:
		return false
	}
}

func IsValidGoodsIssueType(v string) bool {
	switch strings.ToUpper(strings.TrimSpace(v)) {
	case GoodsIssueTypeSponsorship,
		GoodsIssueTypeHadiahEvent,
		GoodsIssueTypeSampleDisplay,
		GoodsIssueTypeWakafCSR,
		GoodsIssueTypeKonsumsiInternal:
		return true
	default:
		return false
	}
}

type GoodsIssue struct {
	IssueID        int64            `json:"issue_id"`
	TenantID       int64            `json:"tenant_id"`
	NoIssue        string           `json:"no_issue"`
	Tanggal        time.Time        `json:"tanggal"`
	KodePameran    string           `json:"kode_pameran"`
	KodeCabang     string           `json:"kode_cabang"`
	WarehouseID    *int64           `json:"warehouse_id,omitempty"`
	IssueType      string           `json:"issue_type"`
	RecipientName  string           `json:"recipient_name"`
	RecipientOrg   *string          `json:"recipient_org,omitempty"`
	CostCenter     string           `json:"cost_center"`
	EventCode      *string          `json:"event_code,omitempty"`
	CostBearer     string           `json:"cost_bearer"`
	Status         string           `json:"status"`
	TotalQty       float64          `json:"total_qty"`
	TotalHPP       float64          `json:"total_hpp"`
	TotalRetailRef float64          `json:"total_retail_ref"`
	Notes          *string          `json:"notes,omitempty"`
	CreatedBy      string           `json:"created_by"`
	CreatedAt      time.Time        `json:"created_at"`
	ApprovedBy     *string          `json:"approved_by,omitempty"`
	ApprovedAt     *time.Time       `json:"approved_at,omitempty"`
	VoidedBy       *string          `json:"voided_by,omitempty"`
	VoidedAt       *time.Time       `json:"voided_at,omitempty"`
	VoidReason     *string          `json:"void_reason,omitempty"`
	Items          []GoodsIssueItem `json:"items,omitempty"`
}

type GoodsIssueItem struct {
	DetailID             int64   `json:"detail_id"`
	IssueID              int64   `json:"issue_id"`
	Seq                  int     `json:"seq"`
	KodeProduk           string  `json:"kode_produk"`
	NamaProduk           string  `json:"nama_produk"`
	Satuan               *string `json:"satuan,omitempty"`
	Qty                  float64 `json:"qty"`
	HargaRetailRef       float64 `json:"harga_retail_ref"`
	HPPUnit              float64 `json:"hpp_unit"`
	TotalHPP             float64 `json:"total_hpp"`
	KodeSuplier          *string `json:"kode_suplier,omitempty"`
	SupplierSettlementID *int64  `json:"supplier_settlement_id,omitempty"`
	ItemNote             *string `json:"item_note,omitempty"`
}

type GoodsIssueItemInput struct {
	KodeProduk string  `json:"kode_produk" binding:"required"`
	Qty        float64 `json:"qty" binding:"required,gt=0"`
	ItemNote   string  `json:"item_note"`
}

type GoodsIssueCreateInput struct {
	KodePameran   string                `json:"kode_pameran" binding:"required"`
	KodeCabang    string                `json:"kode_cabang"`
	WarehouseID   *int64                `json:"warehouse_id"`
	Tanggal       string                `json:"tanggal"`
	IssueType     string                `json:"issue_type" binding:"required"`
	RecipientName string                `json:"recipient_name" binding:"required"`
	RecipientOrg  string                `json:"recipient_org"`
	CostCenter    string                `json:"cost_center" binding:"required"`
	EventCode     string                `json:"event_code"`
	CostBearer    string                `json:"cost_bearer" binding:"required"`
	Notes         string                `json:"notes"`
	Items         []GoodsIssueItemInput `json:"items" binding:"required,min=1"`
}

type GoodsIssueApproveInput struct {
	SupervisorPIN      string `json:"supervisor_pin"`
	SupervisorUserName string `json:"supervisor_username"`
}

type GoodsIssueVoidInput struct {
	VoidReason         string `json:"void_reason" binding:"required"`
	SupervisorPIN      string `json:"supervisor_pin"`
	SupervisorUserName string `json:"supervisor_username"`
}

type GoodsIssueListFilter struct {
	TenantID    *int64
	StartDate   string
	EndDate     string
	KodePameran string
	Status      string
	IssueType   string
	CostBearer  string
	Search      string
	Limit       int
}

type GoodsIssueSalesGridRow struct {
	Source         string  `json:"source,omitempty"`
	IssueID        int64   `json:"issue_id"`
	NoIssue        string  `json:"no_issue"`
	Tanggal        string  `json:"tanggal"`
	KodePameran    string  `json:"kode_pameran"`
	IssueType      string  `json:"issue_type"`
	PaymentType    string  `json:"payment_type"`
	CostBearer     string  `json:"cost_bearer"`
	RecipientName  string  `json:"recipient_name"`
	CostCenter     string  `json:"cost_center"`
	KodeProduk     string  `json:"kode_produk"`
	NamaProduk     string  `json:"nama_produk"`
	Qty            float64 `json:"qty"`
	Omzet          float64 `json:"omzet"`
	HPPUnit        float64 `json:"hpp_unit"`
	TotalHPP       float64 `json:"total_hpp"`
	HargaRetailRef float64 `json:"harga_retail_ref"`
	ApprovedBy     string  `json:"approved_by"`
}

type GoodsIssueRepository interface {
	CreateDraft(ctx context.Context, tenantID int64, actor string, in GoodsIssueCreateInput) (*GoodsIssue, error)
	List(ctx context.Context, filter GoodsIssueListFilter) ([]GoodsIssue, error)
	GetByID(ctx context.Context, tenantID *int64, issueID int64) (*GoodsIssue, error)
	Approve(ctx context.Context, tenantID *int64, issueID int64, approvedBy string) (*GoodsIssue, error)
	Void(ctx context.Context, tenantID *int64, issueID int64, voidedBy, reason string) (*GoodsIssue, error)
	ListApprovedForSalesGrid(ctx context.Context, tenantID *int64, startDate, endDate, kodePameran string) ([]GoodsIssueSalesGridRow, float64, error)
}
