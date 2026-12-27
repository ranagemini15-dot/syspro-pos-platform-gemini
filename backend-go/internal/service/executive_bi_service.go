package service

import (
	"context"
	"fmt"
	"math"
	"strings"
	"time"

	"syspro-pos/backend/internal/domain"
)

type ExecutiveBIRepository interface {
	CheckPOSATPBatch(ctx context.Context, in domain.POSATPBatchCheckInput) ([]domain.POSATPCheckResult, error)
	ListPOSATPDrift(ctx context.Context, warehouseID *int64, search string) ([]domain.POSATPDriftItem, error)
	RunPOSATPSync(ctx context.Context, in domain.POSATPSyncRunInput, actor string) (*domain.POSATPSyncLog, error)
	ListPOSATPSyncLogs(ctx context.Context, warehouseID *int64) ([]domain.POSATPSyncLog, error)

	GetExecutiveOverview(ctx context.Context, filter domain.ExecutiveBIFilter) (*domain.ExecutiveBIOverview, error)
	CaptureKPISnapshot(ctx context.Context, entityID *int64, actor string) (*domain.ExecutiveBIKPISnapshot, error)
	ListKPISnapshots(ctx context.Context, entityID *int64, limit int) ([]domain.ExecutiveBIKPISnapshot, error)
}

// EvaluatePOSATP decides effective ATP visible to POS cashier.
// When WMS lot records exist for the warehouse/SKU, WMS ATP (AVAILABLE on_hand - reserved) is authoritative.
func EvaluatePOSATP(requestedQty, posAvail, wmsOnHand, wmsReserved float64, hasWMSLot bool) (float64, bool) {
	effective := posAvail
	if hasWMSLot {
		effective = ComputeATP(wmsOnHand, wmsReserved)
	} else if effective < 0 {
		effective = 0
	}
	effective = math.Round(effective*1000) / 1000
	return effective, requestedQty <= effective
}

// ComputeB2BSharePct calculates B2B revenue percentage of total revenue.
func ComputeB2BSharePct(posRev, b2bRev float64) float64 {
	total := posRev + b2bRev
	if total <= 0 {
		return 0
	}
	return math.Round((b2bRev/total)*1000) / 10
}

// BuildExecutiveAlerts generates prioritized actionable executive alerts from live KPIs.
func BuildExecutiveAlerts(ov domain.ExecutiveBIOverview) []domain.ExecutiveBIAlert {
	alerts := []domain.ExecutiveBIAlert{}
	if ov.OverdueARAmount > 0 {
		alerts = append(alerts, domain.ExecutiveBIAlert{
			Code:     "AR_OVERDUE",
			Severity: "CRITICAL",
			Title:    "Piutang B2B Jatuh Tempo",
			Detail:   fmt.Sprintf("Terdapat saldo piutang lewat jatuh tempo sebesar Rp %.0f.", ov.OverdueARAmount),
			Route:    "/backoffice/sales-o2c",
		})
	}
	if ov.OverdueAPAmount > 0 {
		alerts = append(alerts, domain.ExecutiveBIAlert{
			Code:     "AP_OVERDUE",
			Severity: "CRITICAL",
			Title:    "Utang Supplier Jatuh Tempo",
			Detail:   fmt.Sprintf("Terdapat tagihan supplier lewat jatuh tempo sebesar Rp %.0f.", ov.OverdueAPAmount),
			Route:    "/backoffice/accounting",
		})
	}
	if ov.ExpiringLots30d > 0 {
		alerts = append(alerts, domain.ExecutiveBIAlert{
			Code:     "LOT_EXPIRING",
			Severity: "WARNING",
			Title:    fmt.Sprintf("%d Lot Mendekati Kedaluwarsa", ov.ExpiringLots30d),
			Detail:   "Terdapat batch aktif dengan sisa masa simpan <= 30 hari. Prioritaskan strategi FEFO.",
			Route:    "/backoffice/wms-enterprise",
		})
	}
	if ov.ShortageSKUs > 0 {
		alerts = append(alerts, domain.ExecutiveBIAlert{
			Code:     "ATP_SHORTAGE",
			Severity: "WARNING",
			Title:    fmt.Sprintf("%d SKU Di Bawah Stok Minimum", ov.ShortageSKUs),
			Detail:   "ATP gudang berada di bawah batas Min/Max. Gunakan 1-Klik PR Otomatis di WMS Enterprise.",
			Route:    "/backoffice/wms-enterprise",
		})
	}
	if ov.POSWMSDriftCount > 0 {
		alerts = append(alerts, domain.ExecutiveBIAlert{
			Code:     "POS_WMS_DRIFT",
			Severity: "WARNING",
			Title:    fmt.Sprintf("%d SKU Selisih Stok POS vs WMS", ov.POSWMSDriftCount),
			Detail:   "Jalankan sinkronisasi WMS -> POS ATP agar ketersediaan kasir selalu akurat.",
			Route:    "/backoffice/executive-bi",
		})
	}
	if ov.PendingApprovals > 0 {
		alerts = append(alerts, domain.ExecutiveBIAlert{
			Code:     "PENDING_APPROVAL",
			Severity: "INFO",
			Title:    fmt.Sprintf("%d Pengajuan Menunggu Persetujuan", ov.PendingApprovals),
			Detail:   "Dokumen ERP tertahan di Inbox Approval dan membutuhkan tindak lanjut.",
			Route:    "/backoffice/approvals",
		})
	}
	if ov.UnreconciledBankLine > 0 {
		alerts = append(alerts, domain.ExecutiveBIAlert{
			Code:     "BANK_UNRECONCILED",
			Severity: "INFO",
			Title:    fmt.Sprintf("%d Mutasi Bank Belum Rekonsiliasi", ov.UnreconciledBankLine),
			Detail:   "Jalankan Auto-Reconcile pada modul Finance & Controlling.",
			Route:    "/backoffice/finance-controlling",
		})
	}
	return alerts
}

type ExecutiveBIService struct {
	repo ExecutiveBIRepository
}

func NewExecutiveBIService(repo ExecutiveBIRepository) *ExecutiveBIService {
	return &ExecutiveBIService{repo: repo}
}

func (s *ExecutiveBIService) CheckPOSATPBatch(ctx context.Context, in domain.POSATPBatchCheckInput) ([]domain.POSATPCheckResult, error) {
	if len(in.Items) == 0 {
		return []domain.POSATPCheckResult{}, nil
	}
	return s.repo.CheckPOSATPBatch(ctx, in)
}

func (s *ExecutiveBIService) ListPOSATPDrift(ctx context.Context, warehouseID *int64, search string) ([]domain.POSATPDriftItem, error) {
	return s.repo.ListPOSATPDrift(ctx, warehouseID, search)
}

func (s *ExecutiveBIService) RunPOSATPSync(ctx context.Context, in domain.POSATPSyncRunInput, actor string) (*domain.POSATPSyncLog, error) {
	if in.WarehouseID <= 0 {
		return nil, fmt.Errorf("%w: warehouse_id wajib diisi", domain.ErrInvalidInput)
	}
	in.SyncMode = strings.ToUpper(strings.TrimSpace(in.SyncMode))
	if in.SyncMode == "" {
		in.SyncMode = "WMS_TO_POS"
	}
	if in.SyncMode != "WMS_TO_POS" && in.SyncMode != "FULL_RECONCILE" {
		return nil, fmt.Errorf("%w: sync_mode tidak valid", domain.ErrInvalidInput)
	}
	return s.repo.RunPOSATPSync(ctx, in, actor)
}

func (s *ExecutiveBIService) ListPOSATPSyncLogs(ctx context.Context, warehouseID *int64) ([]domain.POSATPSyncLog, error) {
	return s.repo.ListPOSATPSyncLogs(ctx, warehouseID)
}

func (s *ExecutiveBIService) GetExecutiveOverview(ctx context.Context, filter domain.ExecutiveBIFilter) (*domain.ExecutiveBIOverview, error) {
	now := time.Now()
	if strings.TrimSpace(filter.StartDate) == "" {
		filter.StartDate = time.Date(now.Year(), now.Month(), 1, 0, 0, 0, 0, now.Location()).Format("2006-01-02")
	}
	if strings.TrimSpace(filter.EndDate) == "" {
		filter.EndDate = now.Format("2006-01-02")
	}
	return s.repo.GetExecutiveOverview(ctx, filter)
}

func (s *ExecutiveBIService) CaptureKPISnapshot(ctx context.Context, entityID *int64, actor string) (*domain.ExecutiveBIKPISnapshot, error) {
	return s.repo.CaptureKPISnapshot(ctx, entityID, actor)
}

func (s *ExecutiveBIService) ListKPISnapshots(ctx context.Context, entityID *int64, limit int) ([]domain.ExecutiveBIKPISnapshot, error) {
	if limit <= 0 || limit > 365 {
		limit = 30
	}
	return s.repo.ListKPISnapshots(ctx, entityID, limit)
}
