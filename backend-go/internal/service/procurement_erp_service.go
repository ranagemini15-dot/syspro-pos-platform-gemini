package service

import (
	"context"
	"fmt"
	"math"
	"strings"

	"syspro-pos/backend/internal/domain"
)

// ProcurementERPRepository abstracts persistence for PR, RFQ, RTV/DN, and Landed Cost.
type ProcurementERPRepository interface {
	ListPRs(ctx context.Context, f domain.P2PListFilter) ([]domain.PurchaseRequisition, error)
	GetPR(ctx context.Context, prID int64) (*domain.PurchaseRequisition, error)
	CreatePR(ctx context.Context, in domain.PurchaseRequisitionCreateInput, actor string) (*domain.PurchaseRequisition, error)
	ApprovePR(ctx context.Context, prID int64, actor string) (*domain.PurchaseRequisition, error)
	CancelPR(ctx context.Context, prID int64, actor string) (*domain.PurchaseRequisition, error)
	ConvertPRToPO(ctx context.Context, prID int64, kodeSuplier, supplierName, actor string) (int64, string, error)
	ConvertPRToRFQ(ctx context.Context, prID int64, actor string) (*domain.PurchaseRFQ, error)

	ListRFQs(ctx context.Context, f domain.P2PListFilter) ([]domain.PurchaseRFQ, error)
	GetRFQ(ctx context.Context, rfqID int64) (*domain.PurchaseRFQ, error)
	CreateRFQ(ctx context.Context, in domain.PurchaseRFQCreateInput, actor string) (*domain.PurchaseRFQ, error)
	AddRFQQuote(ctx context.Context, rfqID int64, in domain.PurchaseRFQQuoteInput) (*domain.PurchaseRFQ, error)
	AwardRFQToPO(ctx context.Context, rfqID, quoteID int64, actor string) (int64, string, error)

	ListPurchaseReturnDNs(ctx context.Context, f domain.P2PListFilter) ([]domain.PurchaseReturnDN, error)
	GetPurchaseReturnDN(ctx context.Context, rtvID int64) (*domain.PurchaseReturnDN, error)
	CreatePurchaseReturnDN(ctx context.Context, in domain.PurchaseReturnDNCreateInput, actor string) (*domain.PurchaseReturnDN, error)
	PostPurchaseReturnDN(ctx context.Context, rtvID int64, actor string) (*domain.PurchaseReturnDN, error)

	ListLandedCosts(ctx context.Context, f domain.P2PListFilter) ([]domain.LandedCostVoucher, error)
	GetLandedCost(ctx context.Context, lcID int64) (*domain.LandedCostVoucher, error)
	CreateLandedCost(ctx context.Context, in domain.LandedCostCreateInput, actor string) (*domain.LandedCostVoucher, error)
	PostLandedCost(ctx context.Context, lcID int64, actor string) (*domain.LandedCostVoucher, error)
}

// AllocateLandedCost distributes totalCost across items proportionally BY_VALUE or BY_QTY,
// adjusting the final item by any rounding remainder so sum(allocated_cost) == totalCost.
func AllocateLandedCost(items []domain.LandedCostItem, totalCost float64, method string) []domain.LandedCostItem {
	out := make([]domain.LandedCostItem, len(items))
	copy(out, items)
	if len(out) == 0 || totalCost <= 0 {
		return out
	}
	useQty := strings.EqualFold(strings.TrimSpace(method), "BY_QTY")
	var denominator float64
	for _, it := range out {
		if useQty {
			denominator += it.QtyReceived
		} else {
			denominator += it.BaseValue
		}
	}
	if denominator <= 0 {
		useQty = true
		denominator = 0
		for _, it := range out {
			denominator += it.QtyReceived
		}
	}
	if denominator <= 0 {
		return out
	}

	totalRounded := math.Round(totalCost*100) / 100
	var assigned float64
	for i := range out {
		var weight float64
		if useQty {
			weight = out[i].QtyReceived / denominator
		} else {
			weight = out[i].BaseValue / denominator
		}
		var alloc float64
		if i == len(out)-1 {
			alloc = math.Round((totalRounded-assigned)*100) / 100
		} else {
			alloc = math.Round(totalRounded*weight*100) / 100
			assigned = math.Round((assigned+alloc)*100) / 100
		}
		out[i].AllocatedCost = alloc
		if out[i].QtyReceived > 0 {
			out[i].AddedUnitCost = math.Round((alloc/out[i].QtyReceived)*100) / 100
		}
	}
	return out
}

type ProcurementERPService struct {
	repo ProcurementERPRepository
}

func NewProcurementERPService(repo ProcurementERPRepository) *ProcurementERPService {
	return &ProcurementERPService{repo: repo}
}

func (s *ProcurementERPService) ListPRs(ctx context.Context, f domain.P2PListFilter) ([]domain.PurchaseRequisition, error) {
	return s.repo.ListPRs(ctx, f)
}
func (s *ProcurementERPService) GetPR(ctx context.Context, id int64) (*domain.PurchaseRequisition, error) {
	return s.repo.GetPR(ctx, id)
}
func (s *ProcurementERPService) CreatePR(ctx context.Context, in domain.PurchaseRequisitionCreateInput, actor string) (*domain.PurchaseRequisition, error) {
	if in.WarehouseID <= 0 {
		return nil, fmt.Errorf("%w: gudang tujuan (warehouse_id) wajib dipilih", domain.ErrInvalidInput)
	}
	if len(in.Items) == 0 {
		return nil, fmt.Errorf("%w: minimal 1 item permintaan pembelian wajib diisi", domain.ErrInvalidInput)
	}
	for i, it := range in.Items {
		if strings.TrimSpace(it.KodeProduk) == "" || it.QtyRequested <= 0 {
			return nil, fmt.Errorf("%w: baris #%d wajib memiliki kode_produk dan qty > 0", domain.ErrInvalidInput, i+1)
		}
	}
	return s.repo.CreatePR(ctx, in, actor)
}
func (s *ProcurementERPService) ApprovePR(ctx context.Context, id int64, actor string) (*domain.PurchaseRequisition, error) {
	return s.repo.ApprovePR(ctx, id, actor)
}
func (s *ProcurementERPService) CancelPR(ctx context.Context, id int64, actor string) (*domain.PurchaseRequisition, error) {
	return s.repo.CancelPR(ctx, id, actor)
}
func (s *ProcurementERPService) ConvertPRToPO(ctx context.Context, id int64, kodeSuplier, supplierName, actor string) (int64, string, error) {
	if strings.TrimSpace(kodeSuplier) == "" {
		return 0, "", fmt.Errorf("%w: kode_suplier wajib diisi untuk menerbitkan PO", domain.ErrInvalidInput)
	}
	return s.repo.ConvertPRToPO(ctx, id, kodeSuplier, supplierName, actor)
}
func (s *ProcurementERPService) ConvertPRToRFQ(ctx context.Context, id int64, actor string) (*domain.PurchaseRFQ, error) {
	return s.repo.ConvertPRToRFQ(ctx, id, actor)
}

func (s *ProcurementERPService) ListRFQs(ctx context.Context, f domain.P2PListFilter) ([]domain.PurchaseRFQ, error) {
	return s.repo.ListRFQs(ctx, f)
}
func (s *ProcurementERPService) GetRFQ(ctx context.Context, id int64) (*domain.PurchaseRFQ, error) {
	return s.repo.GetRFQ(ctx, id)
}
func (s *ProcurementERPService) CreateRFQ(ctx context.Context, in domain.PurchaseRFQCreateInput, actor string) (*domain.PurchaseRFQ, error) {
	if in.WarehouseID <= 0 {
		return nil, fmt.Errorf("%w: warehouse_id wajib dipilih", domain.ErrInvalidInput)
	}
	if strings.TrimSpace(in.Title) == "" {
		return nil, fmt.Errorf("%w: judul RFQ wajib diisi", domain.ErrInvalidInput)
	}
	if len(in.Items) == 0 {
		return nil, fmt.Errorf("%w: minimal 1 item RFQ wajib diisi", domain.ErrInvalidInput)
	}
	return s.repo.CreateRFQ(ctx, in, actor)
}
func (s *ProcurementERPService) AddRFQQuote(ctx context.Context, rfqID int64, in domain.PurchaseRFQQuoteInput) (*domain.PurchaseRFQ, error) {
	if strings.TrimSpace(in.KodeSuplier) == "" || strings.TrimSpace(in.SupplierName) == "" {
		return nil, fmt.Errorf("%w: kode dan nama supplier wajib diisi", domain.ErrInvalidInput)
	}
	if in.TotalQuoted <= 0 && len(in.QuoteItems) == 0 {
		return nil, fmt.Errorf("%w: total penawaran atau rincian harga item wajib diisi", domain.ErrInvalidInput)
	}
	return s.repo.AddRFQQuote(ctx, rfqID, in)
}
func (s *ProcurementERPService) AwardRFQToPO(ctx context.Context, rfqID, quoteID int64, actor string) (int64, string, error) {
	if quoteID <= 0 {
		return 0, "", fmt.Errorf("%w: quote_id pemenang wajib dipilih", domain.ErrInvalidInput)
	}
	return s.repo.AwardRFQToPO(ctx, rfqID, quoteID, actor)
}

func (s *ProcurementERPService) ListPurchaseReturnDNs(ctx context.Context, f domain.P2PListFilter) ([]domain.PurchaseReturnDN, error) {
	return s.repo.ListPurchaseReturnDNs(ctx, f)
}
func (s *ProcurementERPService) GetPurchaseReturnDN(ctx context.Context, id int64) (*domain.PurchaseReturnDN, error) {
	return s.repo.GetPurchaseReturnDN(ctx, id)
}
func (s *ProcurementERPService) CreatePurchaseReturnDN(ctx context.Context, in domain.PurchaseReturnDNCreateInput, actor string) (*domain.PurchaseReturnDN, error) {
	if in.WarehouseID <= 0 {
		return nil, fmt.Errorf("%w: warehouse_id wajib dipilih", domain.ErrInvalidInput)
	}
	if strings.TrimSpace(in.KodeSuplier) == "" || strings.TrimSpace(in.SupplierName) == "" {
		return nil, fmt.Errorf("%w: supplier wajib diisi", domain.ErrInvalidInput)
	}
	if strings.TrimSpace(in.Reason) == "" {
		return nil, fmt.Errorf("%w: alasan retur ke supplier wajib diisi", domain.ErrInvalidInput)
	}
	if len(in.Items) == 0 {
		return nil, fmt.Errorf("%w: minimal 1 item retur wajib diisi", domain.ErrInvalidInput)
	}
	return s.repo.CreatePurchaseReturnDN(ctx, in, actor)
}
func (s *ProcurementERPService) PostPurchaseReturnDN(ctx context.Context, id int64, actor string) (*domain.PurchaseReturnDN, error) {
	return s.repo.PostPurchaseReturnDN(ctx, id, actor)
}

func (s *ProcurementERPService) ListLandedCosts(ctx context.Context, f domain.P2PListFilter) ([]domain.LandedCostVoucher, error) {
	return s.repo.ListLandedCosts(ctx, f)
}
func (s *ProcurementERPService) GetLandedCost(ctx context.Context, id int64) (*domain.LandedCostVoucher, error) {
	return s.repo.GetLandedCost(ctx, id)
}
func (s *ProcurementERPService) CreateLandedCost(ctx context.Context, in domain.LandedCostCreateInput, actor string) (*domain.LandedCostVoucher, error) {
	if in.GRNID <= 0 {
		return nil, fmt.Errorf("%w: grn_id wajib dipilih", domain.ErrInvalidInput)
	}
	if in.TotalCost <= 0 {
		return nil, fmt.Errorf("%w: total_cost harus > 0", domain.ErrInvalidInput)
	}
	method := strings.ToUpper(strings.TrimSpace(in.AllocationMethod))
	if method != "BY_QTY" {
		method = "BY_VALUE"
	}
	in.AllocationMethod = method
	return s.repo.CreateLandedCost(ctx, in, actor)
}
func (s *ProcurementERPService) PostLandedCost(ctx context.Context, id int64, actor string) (*domain.LandedCostVoucher, error) {
	return s.repo.PostLandedCost(ctx, id, actor)
}
