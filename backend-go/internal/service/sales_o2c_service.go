package service

import (
	"context"
	"fmt"
	"math"
	"strings"

	"syspro-pos/backend/internal/domain"
)

// SalesO2CRepository abstracts persistence for SQ, SO, DO, and Sales Return / CN.
type SalesO2CRepository interface {
	ListQuotations(ctx context.Context, f domain.O2CListFilter) ([]domain.SalesQuotation, error)
	GetQuotation(ctx context.Context, quotationID int64) (*domain.SalesQuotation, error)
	CreateQuotation(ctx context.Context, in domain.SalesQuotationCreateInput, lineTotals []float64, subtotal, taxAmount, grandTotal float64, actor string) (*domain.SalesQuotation, error)
	UpdateQuotationStatus(ctx context.Context, quotationID int64, status, actor string) (*domain.SalesQuotation, error)
	ConvertQuotationToSO(ctx context.Context, quotationID, warehouseID int64, actor string) (*domain.SalesOrder, error)

	ListSalesOrders(ctx context.Context, f domain.O2CListFilter) ([]domain.SalesOrder, error)
	GetSalesOrder(ctx context.Context, soID int64) (*domain.SalesOrder, error)
	CreateSalesOrder(ctx context.Context, in domain.SalesOrderCreateInput, lineTotals []float64, subtotal, taxAmount, grandTotal float64, actor string) (*domain.SalesOrder, error)
	ConfirmSalesOrder(ctx context.Context, soID int64, actor string) (*domain.SalesOrder, error)
	CancelSalesOrder(ctx context.Context, soID int64, actor string) (*domain.SalesOrder, error)

	ListDeliveryOrders(ctx context.Context, f domain.O2CListFilter) ([]domain.DeliveryOrder, error)
	GetDeliveryOrder(ctx context.Context, doID int64) (*domain.DeliveryOrder, error)
	CreateDeliveryOrder(ctx context.Context, in domain.DeliveryOrderCreateInput, actor string) (*domain.DeliveryOrder, error)
	ShipDeliveryOrder(ctx context.Context, doID int64, actor string) (*domain.DeliveryOrder, error)
	MarkDeliveryOrderDelivered(ctx context.Context, doID int64, in domain.DeliveryOrderPODInput, actor string) (*domain.DeliveryOrder, error)
	ConvertDOToARInvoice(ctx context.Context, doID int64, actor string) (*domain.FinARInvoice, error)

	ListSalesReturnCNs(ctx context.Context, f domain.O2CListFilter) ([]domain.SalesReturnCN, error)
	GetSalesReturnCN(ctx context.Context, returnID int64) (*domain.SalesReturnCN, error)
	CreateSalesReturnCN(ctx context.Context, in domain.SalesReturnCNCreateInput, actor string) (*domain.SalesReturnCN, error)
	PostSalesReturnCN(ctx context.Context, returnID int64, actor string) (*domain.SalesReturnCN, error)
}

func round2Money(v float64) float64 {
	return math.Round(v*100) / 100
}

// CalcO2CTotals computes net line totals, subtotal, tax amount, and grand total cleanly.
func CalcO2CTotals(items []domain.O2CLinePayload, headerDiscount, taxPct float64) (lineTotals []float64, subtotal, taxAmount, grandTotal float64) {
	lineTotals = make([]float64, len(items))
	for i, it := range items {
		disc := it.DiscountPct
		if disc < 0 {
			disc = 0
		}
		if disc > 100 {
			disc = 100
		}
		lt := round2Money(it.Qty * it.UnitPrice * (1 - disc/100))
		if lt < 0 {
			lt = 0
		}
		lineTotals[i] = lt
		subtotal = round2Money(subtotal + lt)
	}
	if headerDiscount < 0 {
		headerDiscount = 0
	}
	if headerDiscount > subtotal {
		headerDiscount = subtotal
	}
	taxable := round2Money(subtotal - headerDiscount)
	if taxPct < 0 {
		taxPct = 0
	}
	taxAmount = round2Money(taxable * taxPct / 100)
	grandTotal = round2Money(taxable + taxAmount)
	return
}

type SalesO2CService struct {
	repo SalesO2CRepository
}

func NewSalesO2CService(repo SalesO2CRepository) *SalesO2CService {
	return &SalesO2CService{repo: repo}
}

func validateO2CLines(items []domain.O2CLinePayload) error {
	if len(items) == 0 {
		return fmt.Errorf("%w: minimal 1 item barang wajib dimasukkan", domain.ErrInvalidInput)
	}
	for i, it := range items {
		if strings.TrimSpace(it.KodeProduk) == "" {
			return fmt.Errorf("%w: baris #%d kode_produk wajib diisi", domain.ErrInvalidInput, i+1)
		}
		if it.Qty <= 0 {
			return fmt.Errorf("%w: baris #%d qty harus > 0", domain.ErrInvalidInput, i+1)
		}
		if it.UnitPrice < 0 {
			return fmt.Errorf("%w: baris #%d harga satuan tidak boleh negatif", domain.ErrInvalidInput, i+1)
		}
	}
	return nil
}

func (s *SalesO2CService) ListQuotations(ctx context.Context, f domain.O2CListFilter) ([]domain.SalesQuotation, error) {
	return s.repo.ListQuotations(ctx, f)
}
func (s *SalesO2CService) GetQuotation(ctx context.Context, id int64) (*domain.SalesQuotation, error) {
	return s.repo.GetQuotation(ctx, id)
}
func (s *SalesO2CService) CreateQuotation(ctx context.Context, in domain.SalesQuotationCreateInput, actor string) (*domain.SalesQuotation, error) {
	if strings.TrimSpace(in.KodeCustomer) == "" || strings.TrimSpace(in.CustomerName) == "" {
		return nil, fmt.Errorf("%w: pelanggan wajib diisi", domain.ErrInvalidInput)
	}
	if err := validateO2CLines(in.Items); err != nil {
		return nil, err
	}
	lt, sub, tax, grand := CalcO2CTotals(in.Items, in.DiscountAmount, in.TaxPct)
	return s.repo.CreateQuotation(ctx, in, lt, sub, tax, grand, actor)
}
func (s *SalesO2CService) UpdateQuotationStatus(ctx context.Context, id int64, status, actor string) (*domain.SalesQuotation, error) {
	st := strings.ToUpper(strings.TrimSpace(status))
	switch st {
	case "DRAFT", "SENT", "APPROVED", "REJECTED", "EXPIRED", "CANCELLED":
	default:
		return nil, fmt.Errorf("%w: status penawaran tidak valid: %s", domain.ErrInvalidInput, status)
	}
	return s.repo.UpdateQuotationStatus(ctx, id, st, actor)
}
func (s *SalesO2CService) ConvertQuotationToSO(ctx context.Context, id, warehouseID int64, actor string) (*domain.SalesOrder, error) {
	return s.repo.ConvertQuotationToSO(ctx, id, warehouseID, actor)
}

func (s *SalesO2CService) ListSalesOrders(ctx context.Context, f domain.O2CListFilter) ([]domain.SalesOrder, error) {
	return s.repo.ListSalesOrders(ctx, f)
}
func (s *SalesO2CService) GetSalesOrder(ctx context.Context, id int64) (*domain.SalesOrder, error) {
	return s.repo.GetSalesOrder(ctx, id)
}
func (s *SalesO2CService) CreateSalesOrder(ctx context.Context, in domain.SalesOrderCreateInput, actor string) (*domain.SalesOrder, error) {
	if in.WarehouseID <= 0 {
		return nil, fmt.Errorf("%w: gudang pengiriman (warehouse_id) wajib dipilih", domain.ErrInvalidInput)
	}
	if strings.TrimSpace(in.KodeCustomer) == "" || strings.TrimSpace(in.CustomerName) == "" {
		return nil, fmt.Errorf("%w: pelanggan wajib diisi", domain.ErrInvalidInput)
	}
	if err := validateO2CLines(in.Items); err != nil {
		return nil, err
	}
	lt, sub, tax, grand := CalcO2CTotals(in.Items, in.DiscountAmount, in.TaxPct)
	return s.repo.CreateSalesOrder(ctx, in, lt, sub, tax, grand, actor)
}
func (s *SalesO2CService) ConfirmSalesOrder(ctx context.Context, id int64, actor string) (*domain.SalesOrder, error) {
	return s.repo.ConfirmSalesOrder(ctx, id, actor)
}
func (s *SalesO2CService) CancelSalesOrder(ctx context.Context, id int64, actor string) (*domain.SalesOrder, error) {
	return s.repo.CancelSalesOrder(ctx, id, actor)
}

func (s *SalesO2CService) ListDeliveryOrders(ctx context.Context, f domain.O2CListFilter) ([]domain.DeliveryOrder, error) {
	return s.repo.ListDeliveryOrders(ctx, f)
}
func (s *SalesO2CService) GetDeliveryOrder(ctx context.Context, id int64) (*domain.DeliveryOrder, error) {
	return s.repo.GetDeliveryOrder(ctx, id)
}
func (s *SalesO2CService) CreateDeliveryOrder(ctx context.Context, in domain.DeliveryOrderCreateInput, actor string) (*domain.DeliveryOrder, error) {
	if in.SOID <= 0 {
		return nil, fmt.Errorf("%w: so_id wajib dipilih", domain.ErrInvalidInput)
	}
	return s.repo.CreateDeliveryOrder(ctx, in, actor)
}
func (s *SalesO2CService) ShipDeliveryOrder(ctx context.Context, id int64, actor string) (*domain.DeliveryOrder, error) {
	return s.repo.ShipDeliveryOrder(ctx, id, actor)
}
func (s *SalesO2CService) MarkDeliveryOrderDelivered(ctx context.Context, id int64, in domain.DeliveryOrderPODInput, actor string) (*domain.DeliveryOrder, error) {
	return s.repo.MarkDeliveryOrderDelivered(ctx, id, in, actor)
}
func (s *SalesO2CService) ConvertDOToARInvoice(ctx context.Context, id int64, actor string) (*domain.FinARInvoice, error) {
	return s.repo.ConvertDOToARInvoice(ctx, id, actor)
}

func (s *SalesO2CService) ListSalesReturnCNs(ctx context.Context, f domain.O2CListFilter) ([]domain.SalesReturnCN, error) {
	return s.repo.ListSalesReturnCNs(ctx, f)
}
func (s *SalesO2CService) GetSalesReturnCN(ctx context.Context, id int64) (*domain.SalesReturnCN, error) {
	return s.repo.GetSalesReturnCN(ctx, id)
}
func (s *SalesO2CService) CreateSalesReturnCN(ctx context.Context, in domain.SalesReturnCNCreateInput, actor string) (*domain.SalesReturnCN, error) {
	if in.WarehouseID <= 0 {
		return nil, fmt.Errorf("%w: warehouse_id wajib dipilih", domain.ErrInvalidInput)
	}
	if strings.TrimSpace(in.KodeCustomer) == "" || strings.TrimSpace(in.CustomerName) == "" {
		return nil, fmt.Errorf("%w: pelanggan wajib diisi", domain.ErrInvalidInput)
	}
	if strings.TrimSpace(in.Reason) == "" {
		return nil, fmt.Errorf("%w: alasan retur wajib diisi", domain.ErrInvalidInput)
	}
	if len(in.Items) == 0 {
		return nil, fmt.Errorf("%w: minimal 1 item retur wajib diisi", domain.ErrInvalidInput)
	}
	return s.repo.CreateSalesReturnCN(ctx, in, actor)
}
func (s *SalesO2CService) PostSalesReturnCN(ctx context.Context, id int64, actor string) (*domain.SalesReturnCN, error) {
	return s.repo.PostSalesReturnCN(ctx, id, actor)
}
