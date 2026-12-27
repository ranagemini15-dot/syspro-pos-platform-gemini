package service

import (
	"context"
	"fmt"
	"math"
	"sort"
	"strings"

	"syspro-pos/backend/internal/domain"
)

type WMSEnterpriseRepository interface {
	ListLots(ctx context.Context, filter domain.WMSListFilter) ([]domain.WMSStockLot, error)
	UpsertLot(ctx context.Context, in domain.WMSLotUpsertInput, actor string) (*domain.WMSStockLot, error)
	UpdateLotQC(ctx context.Context, lotID int64, qcStatus, notes, actor string) (*domain.WMSStockLot, error)

	ListATPSummary(ctx context.Context, warehouseID *int64, search string) ([]domain.WMSATPSummary, error)
	ListReservations(ctx context.Context, filter domain.WMSListFilter) ([]domain.WMSStockReservation, error)
	CreateReservation(ctx context.Context, in domain.WMSReservationCreateInput, actor string) (*domain.WMSStockReservation, error)
	ReleaseReservation(ctx context.Context, reservationID int64, status, actor string) (*domain.WMSStockReservation, error)

	ListPutawayTasks(ctx context.Context, filter domain.WMSListFilter) ([]domain.WMSPutawayTask, error)
	CreatePutawayTask(ctx context.Context, in domain.WMSPutawayCreateInput, actor string) (*domain.WMSPutawayTask, error)
	CompletePutawayTask(ctx context.Context, putawayID int64, in domain.WMSPutawayCompleteInput, actor string) (*domain.WMSPutawayTask, error)

	ListBinMoves(ctx context.Context, filter domain.WMSListFilter) ([]domain.WMSBinMove, error)
	CreateBinMove(ctx context.Context, in domain.WMSBinMoveCreateInput, actor string) (*domain.WMSBinMove, error)

	ListPickWaves(ctx context.Context, filter domain.WMSListFilter) ([]domain.WMSPickWave, error)
	GetPickWave(ctx context.Context, waveID int64) (*domain.WMSPickWave, error)
	CreatePickWave(ctx context.Context, in domain.WMSPickWaveCreateInput, actor string) (*domain.WMSPickWave, error)
	ConfirmPickWave(ctx context.Context, waveID int64, in domain.WMSPickConfirmInput, actor string) (*domain.WMSPickWave, error)

	ListReplenishmentRules(ctx context.Context, warehouseID *int64, search string) ([]domain.WMSReplenishmentRule, error)
	UpsertReplenishmentRule(ctx context.Context, in domain.WMSReplenishmentRuleInput, actor string) (*domain.WMSReplenishmentRule, error)
	DeleteReplenishmentRule(ctx context.Context, ruleID int64) error
	ScanReplenishmentSuggestions(ctx context.Context, warehouseID *int64) ([]domain.WMSReplenishmentSuggestion, error)
	GeneratePRFromReplenishment(ctx context.Context, in domain.WMSReplenishPRInput, actor string) (*domain.WMSReplenishPRResult, error)
}

func round3WMS(v float64) float64 {
	return math.Round(v*1000) / 1000
}

// ComputeATP returns non-negative Available-to-Promise quantity (onHand - reserved).
func ComputeATP(onHand, reserved float64) float64 {
	atp := round3WMS(onHand - reserved)
	if atp < 0 {
		return 0
	}
	return atp
}

// PlanPickAllocation allocates requestedQty across AVAILABLE candidate lots
// using either FEFO (earliest expiry first, empty expiry last) or FIFO (earliest received first).
// Returns the allocated wave items and any unallocated shortage quantity.
func PlanPickAllocation(strategy string, requestedQty float64, lots []domain.WMSStockLot) ([]domain.WMSPickWaveItem, float64) {
	strat := strings.ToUpper(strings.TrimSpace(strategy))
	if strat != "FIFO" {
		strat = "FEFO"
	}
	rem := round3WMS(requestedQty)
	if rem <= 0 {
		return nil, 0
	}

	candidates := make([]domain.WMSStockLot, 0, len(lots))
	for _, l := range lots {
		if strings.ToUpper(strings.TrimSpace(l.QCStatus)) != "AVAILABLE" {
			continue
		}
		avail := round3WMS(l.QtyOnHand - l.QtyReserved)
		if avail <= 0 {
			continue
		}
		candidates = append(candidates, l)
	}

	sort.SliceStable(candidates, func(i, j int) bool {
		a, b := candidates[i], candidates[j]
		if strat == "FEFO" {
			ae, be := strings.TrimSpace(a.ExpiryDate), strings.TrimSpace(b.ExpiryDate)
			if ae != be {
				if ae == "" {
					return false
				}
				if be == "" {
					return true
				}
				return ae < be
			}
		}
		if !a.ReceivedAt.Equal(b.ReceivedAt) {
			return a.ReceivedAt.Before(b.ReceivedAt)
		}
		return a.LotID < b.LotID
	})

	items := make([]domain.WMSPickWaveItem, 0, len(candidates))
	for _, l := range candidates {
		if rem <= 0 {
			break
		}
		avail := round3WMS(l.QtyOnHand - l.QtyReserved)
		take := math.Min(rem, avail)
		take = round3WMS(take)
		if take <= 0 {
			continue
		}
		lotID := l.LotID
		items = append(items, domain.WMSPickWaveItem{
			KodeProduk:   l.KodeProduk,
			NamaProduk:   l.NamaProduk,
			LocationID:   l.LocationID,
			LocationCode: l.LocationCode,
			LotID:        &lotID,
			BatchNo:      l.BatchNo,
			ExpiryDate:   l.ExpiryDate,
			QtyRequested: take,
			PickStatus:   "OPEN",
		})
		rem = round3WMS(rem - take)
	}

	if rem < 0 {
		rem = 0
	}
	return items, rem
}

// ComputeReplenishmentSuggestion determines whether ATP is below minQty and returns the suggested order qty.
func ComputeReplenishmentSuggestion(atp, minQty, maxQty, reorderQty float64) (bool, float64) {
	if minQty <= 0 || atp >= minQty {
		return false, 0
	}
	deficit := maxQty - atp
	if deficit < 0 {
		deficit = 0
	}
	suggested := reorderQty
	if deficit > suggested {
		suggested = deficit
	}
	suggested = round3WMS(suggested)
	if suggested <= 0 {
		suggested = 1
	}
	return true, suggested
}

type WMSEnterpriseService struct {
	repo WMSEnterpriseRepository
}

func NewWMSEnterpriseService(repo WMSEnterpriseRepository) *WMSEnterpriseService {
	return &WMSEnterpriseService{repo: repo}
}

func (s *WMSEnterpriseService) ListLots(ctx context.Context, filter domain.WMSListFilter) ([]domain.WMSStockLot, error) {
	return s.repo.ListLots(ctx, filter)
}

func (s *WMSEnterpriseService) UpsertLot(ctx context.Context, in domain.WMSLotUpsertInput, actor string) (*domain.WMSStockLot, error) {
	if in.WarehouseID <= 0 {
		return nil, fmt.Errorf("%w: warehouse_id wajib diisi", domain.ErrInvalidInput)
	}
	in.KodeProduk = strings.TrimSpace(in.KodeProduk)
	if in.KodeProduk == "" {
		return nil, fmt.Errorf("%w: kode_produk wajib diisi", domain.ErrInvalidInput)
	}
	in.BatchNo = strings.TrimSpace(in.BatchNo)
	in.QCStatus = strings.ToUpper(strings.TrimSpace(in.QCStatus))
	if in.QCStatus == "" {
		in.QCStatus = "AVAILABLE"
	}
	if !isValidLotQCStatus(in.QCStatus) {
		return nil, fmt.Errorf("%w: qc_status lot tidak valid (%s)", domain.ErrInvalidInput, in.QCStatus)
	}
	return s.repo.UpsertLot(ctx, in, actor)
}

func (s *WMSEnterpriseService) UpdateLotQC(ctx context.Context, lotID int64, in domain.WMSLotQCUpdateInput, actor string) (*domain.WMSStockLot, error) {
	if lotID <= 0 {
		return nil, fmt.Errorf("%w: lot_id tidak valid", domain.ErrInvalidInput)
	}
	status := strings.ToUpper(strings.TrimSpace(in.QCStatus))
	if !isValidLotQCStatus(status) {
		return nil, fmt.Errorf("%w: qc_status tidak valid (%s)", domain.ErrInvalidInput, status)
	}
	return s.repo.UpdateLotQC(ctx, lotID, status, strings.TrimSpace(in.Notes), actor)
}

func isValidLotQCStatus(st string) bool {
	switch st {
	case "AVAILABLE", "QUARANTINE", "BLOCKED", "EXPIRED":
		return true
	default:
		return false
	}
}

func (s *WMSEnterpriseService) ListATPSummary(ctx context.Context, warehouseID *int64, search string) ([]domain.WMSATPSummary, error) {
	return s.repo.ListATPSummary(ctx, warehouseID, search)
}

func (s *WMSEnterpriseService) ListReservations(ctx context.Context, filter domain.WMSListFilter) ([]domain.WMSStockReservation, error) {
	return s.repo.ListReservations(ctx, filter)
}

func (s *WMSEnterpriseService) CreateReservation(ctx context.Context, in domain.WMSReservationCreateInput, actor string) (*domain.WMSStockReservation, error) {
	if in.WarehouseID <= 0 {
		return nil, fmt.Errorf("%w: warehouse_id wajib diisi", domain.ErrInvalidInput)
	}
	in.KodeProduk = strings.TrimSpace(in.KodeProduk)
	if in.KodeProduk == "" {
		return nil, fmt.Errorf("%w: kode_produk wajib diisi", domain.ErrInvalidInput)
	}
	if in.QtyReserved <= 0 {
		return nil, fmt.Errorf("%w: qty_reserved harus lebih dari 0", domain.ErrInvalidInput)
	}
	in.SourceDocType = strings.ToUpper(strings.TrimSpace(in.SourceDocType))
	if in.SourceDocType == "" {
		in.SourceDocType = "MANUAL"
	}
	switch in.SourceDocType {
	case "SO", "DO", "TRF", "POS", "MANUAL":
	default:
		return nil, fmt.Errorf("%w: source_doc_type tidak valid", domain.ErrInvalidInput)
	}
	return s.repo.CreateReservation(ctx, in, actor)
}

func (s *WMSEnterpriseService) ReleaseReservation(ctx context.Context, reservationID int64, status, actor string) (*domain.WMSStockReservation, error) {
	if reservationID <= 0 {
		return nil, fmt.Errorf("%w: reservation_id tidak valid", domain.ErrInvalidInput)
	}
	st := strings.ToUpper(strings.TrimSpace(status))
	if st == "" {
		st = "RELEASED"
	}
	if st != "RELEASED" && st != "FULFILLED" && st != "EXPIRED" {
		return nil, fmt.Errorf("%w: status rilis reservasi tidak valid", domain.ErrInvalidInput)
	}
	return s.repo.ReleaseReservation(ctx, reservationID, st, actor)
}

func (s *WMSEnterpriseService) ListPutawayTasks(ctx context.Context, filter domain.WMSListFilter) ([]domain.WMSPutawayTask, error) {
	return s.repo.ListPutawayTasks(ctx, filter)
}

func (s *WMSEnterpriseService) CreatePutawayTask(ctx context.Context, in domain.WMSPutawayCreateInput, actor string) (*domain.WMSPutawayTask, error) {
	if in.WarehouseID <= 0 {
		return nil, fmt.Errorf("%w: warehouse_id wajib diisi", domain.ErrInvalidInput)
	}
	in.KodeProduk = strings.TrimSpace(in.KodeProduk)
	if in.KodeProduk == "" {
		return nil, fmt.Errorf("%w: kode_produk wajib diisi", domain.ErrInvalidInput)
	}
	if in.QtyExpected <= 0 {
		return nil, fmt.Errorf("%w: qty_expected harus lebih dari 0", domain.ErrInvalidInput)
	}
	return s.repo.CreatePutawayTask(ctx, in, actor)
}

func (s *WMSEnterpriseService) CompletePutawayTask(ctx context.Context, putawayID int64, in domain.WMSPutawayCompleteInput, actor string) (*domain.WMSPutawayTask, error) {
	if putawayID <= 0 {
		return nil, fmt.Errorf("%w: putaway_id tidak valid", domain.ErrInvalidInput)
	}
	in.QCStatus = strings.ToUpper(strings.TrimSpace(in.QCStatus))
	if in.QCStatus == "" {
		in.QCStatus = "PASSED"
	}
	switch in.QCStatus {
	case "PASSED", "QUARANTINE", "REJECTED":
	default:
		return nil, fmt.Errorf("%w: qc_status putaway tidak valid", domain.ErrInvalidInput)
	}
	if in.QCStatus != "REJECTED" && in.QtyPutaway <= 0 {
		return nil, fmt.Errorf("%w: qty_putaway harus lebih dari 0", domain.ErrInvalidInput)
	}
	return s.repo.CompletePutawayTask(ctx, putawayID, in, actor)
}

func (s *WMSEnterpriseService) ListBinMoves(ctx context.Context, filter domain.WMSListFilter) ([]domain.WMSBinMove, error) {
	return s.repo.ListBinMoves(ctx, filter)
}

func (s *WMSEnterpriseService) CreateBinMove(ctx context.Context, in domain.WMSBinMoveCreateInput, actor string) (*domain.WMSBinMove, error) {
	if in.WarehouseID <= 0 {
		return nil, fmt.Errorf("%w: warehouse_id wajib diisi", domain.ErrInvalidInput)
	}
	in.KodeProduk = strings.TrimSpace(in.KodeProduk)
	if in.KodeProduk == "" {
		return nil, fmt.Errorf("%w: kode_produk wajib diisi", domain.ErrInvalidInput)
	}
	if in.FromLocationID <= 0 || in.ToLocationID <= 0 {
		return nil, fmt.Errorf("%w: bin asal dan bin tujuan wajib dipilih", domain.ErrInvalidInput)
	}
	if in.FromLocationID == in.ToLocationID {
		return nil, fmt.Errorf("%w: bin asal dan bin tujuan tidak boleh sama", domain.ErrInvalidInput)
	}
	if in.Qty <= 0 {
		return nil, fmt.Errorf("%w: qty pindah harus lebih dari 0", domain.ErrInvalidInput)
	}
	if strings.TrimSpace(in.Reason) == "" {
		in.Reason = "RELOCATION"
	}
	return s.repo.CreateBinMove(ctx, in, actor)
}

func (s *WMSEnterpriseService) ListPickWaves(ctx context.Context, filter domain.WMSListFilter) ([]domain.WMSPickWave, error) {
	return s.repo.ListPickWaves(ctx, filter)
}

func (s *WMSEnterpriseService) GetPickWave(ctx context.Context, waveID int64) (*domain.WMSPickWave, error) {
	return s.repo.GetPickWave(ctx, waveID)
}

func (s *WMSEnterpriseService) CreatePickWave(ctx context.Context, in domain.WMSPickWaveCreateInput, actor string) (*domain.WMSPickWave, error) {
	if in.WarehouseID <= 0 {
		return nil, fmt.Errorf("%w: warehouse_id wajib diisi", domain.ErrInvalidInput)
	}
	in.Strategy = strings.ToUpper(strings.TrimSpace(in.Strategy))
	if in.Strategy == "" {
		in.Strategy = "FEFO"
	}
	if in.Strategy != "FEFO" && in.Strategy != "FIFO" {
		return nil, fmt.Errorf("%w: strategi wave harus FEFO atau FIFO", domain.ErrInvalidInput)
	}
	if len(in.Items) == 0 {
		return nil, fmt.Errorf("%w: minimal 1 item untuk wave pick", domain.ErrInvalidInput)
	}
	for _, it := range in.Items {
		if strings.TrimSpace(it.KodeProduk) == "" || it.QtyRequested <= 0 {
			return nil, fmt.Errorf("%w: setiap item wave wajib memiliki kode_produk dan qty > 0", domain.ErrInvalidInput)
		}
	}
	in.SourceDocType = strings.ToUpper(strings.TrimSpace(in.SourceDocType))
	if in.SourceDocType == "" {
		in.SourceDocType = "MANUAL"
	}
	return s.repo.CreatePickWave(ctx, in, actor)
}

func (s *WMSEnterpriseService) ConfirmPickWave(ctx context.Context, waveID int64, in domain.WMSPickConfirmInput, actor string) (*domain.WMSPickWave, error) {
	if waveID <= 0 {
		return nil, fmt.Errorf("%w: wave_id tidak valid", domain.ErrInvalidInput)
	}
	in.Action = strings.ToUpper(strings.TrimSpace(in.Action))
	if in.Action == "" {
		in.Action = "PICK"
	}
	if in.Action != "PICK" && in.Action != "PACK" && in.Action != "COMPLETE" {
		return nil, fmt.Errorf("%w: action wave harus PICK, PACK, atau COMPLETE", domain.ErrInvalidInput)
	}
	return s.repo.ConfirmPickWave(ctx, waveID, in, actor)
}

func (s *WMSEnterpriseService) ListReplenishmentRules(ctx context.Context, warehouseID *int64, search string) ([]domain.WMSReplenishmentRule, error) {
	return s.repo.ListReplenishmentRules(ctx, warehouseID, search)
}

func (s *WMSEnterpriseService) UpsertReplenishmentRule(ctx context.Context, in domain.WMSReplenishmentRuleInput, actor string) (*domain.WMSReplenishmentRule, error) {
	if in.WarehouseID <= 0 {
		return nil, fmt.Errorf("%w: warehouse_id wajib diisi", domain.ErrInvalidInput)
	}
	in.KodeProduk = strings.TrimSpace(in.KodeProduk)
	if in.KodeProduk == "" {
		return nil, fmt.Errorf("%w: kode_produk wajib diisi", domain.ErrInvalidInput)
	}
	if in.MinQty < 0 || in.MaxQty < 0 || in.ReorderQty < 0 {
		return nil, fmt.Errorf("%w: min_qty, max_qty, dan reorder_qty tidak boleh negatif", domain.ErrInvalidInput)
	}
	if in.MaxQty > 0 && in.MaxQty < in.MinQty {
		return nil, fmt.Errorf("%w: max_qty harus >= min_qty", domain.ErrInvalidInput)
	}
	return s.repo.UpsertReplenishmentRule(ctx, in, actor)
}

func (s *WMSEnterpriseService) DeleteReplenishmentRule(ctx context.Context, ruleID int64) error {
	if ruleID <= 0 {
		return fmt.Errorf("%w: rule_id tidak valid", domain.ErrInvalidInput)
	}
	return s.repo.DeleteReplenishmentRule(ctx, ruleID)
}

func (s *WMSEnterpriseService) ScanReplenishmentSuggestions(ctx context.Context, warehouseID *int64) ([]domain.WMSReplenishmentSuggestion, error) {
	return s.repo.ScanReplenishmentSuggestions(ctx, warehouseID)
}

func (s *WMSEnterpriseService) GeneratePRFromReplenishment(ctx context.Context, in domain.WMSReplenishPRInput, actor string) (*domain.WMSReplenishPRResult, error) {
	if in.WarehouseID <= 0 {
		return nil, fmt.Errorf("%w: warehouse_id wajib diisi", domain.ErrInvalidInput)
	}
	return s.repo.GeneratePRFromReplenishment(ctx, in, actor)
}
