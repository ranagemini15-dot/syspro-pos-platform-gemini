package service

import (
	"context"
	"encoding/csv"
	"encoding/xml"
	"fmt"
	"math"
	"strconv"
	"strings"
	"time"

	"syspro-pos/backend/internal/domain"
)

type ERPCommercialRepository interface {
	ListSOSchedules(ctx context.Context, soID *int64) ([]domain.SalesOrderSchedule, error)
	CreateSOSchedule(ctx context.Context, in domain.SalesOrderScheduleInput, actor string) (*domain.SalesOrderSchedule, error)
	ListPOSchedules(ctx context.Context, poID *int64) ([]domain.PurchaseOrderSchedule, error)
	CreatePOSchedule(ctx context.Context, in domain.PurchaseOrderScheduleInput, actor string) (*domain.PurchaseOrderSchedule, error)

	ListUnbilledDOs(ctx context.Context) ([]domain.UnbilledDOCandidate, error)
	ConsolidateDOsToARInvoice(ctx context.Context, in domain.ConsolidateDOsToARInput, actor string) (*domain.ConsolidatedARResult, error)
	ListUnbilledGRNs(ctx context.Context) ([]domain.UnbilledGRNCandidate, error)
	ConsolidateGRNsToAPBill(ctx context.Context, in domain.ConsolidateGRNsToAPInput, actor string) (*domain.ConsolidatedAPResult, error)

	ListMktBatches(ctx context.Context, platform string) ([]domain.MktSettlementBatch, error)
	GetMktBatch(ctx context.Context, batchID int64) (*domain.MktSettlementBatch, error)
	CreateMktBatch(ctx context.Context, in domain.MktSettlementCreateInput, actor string) (*domain.MktSettlementBatch, error)
	PostMktBatch(ctx context.Context, batchID int64, actor string) (*domain.MktSettlementBatch, error)

	ListGiros(ctx context.Context, status, direction string) ([]domain.FinGiroCheque, error)
	GetGiro(ctx context.Context, giroID int64) (*domain.FinGiroCheque, error)
	CreateGiro(ctx context.Context, in domain.FinGiroCreateInput, actor string) (*domain.FinGiroCheque, error)
	DepositGiro(ctx context.Context, giroID int64, actor string) (*domain.FinGiroCheque, error)
	ClearGiro(ctx context.Context, giroID int64, in domain.FinGiroClearInput, actor string) (*domain.FinGiroCheque, error)
	BounceGiro(ctx context.Context, giroID int64, reason, actor string) (*domain.FinGiroCheque, error)

	ListTaxSeries(ctx context.Context) ([]domain.FinTaxInvoiceSeries, error)
	CreateTaxSeries(ctx context.Context, in domain.FinTaxSeriesCreateInput, actor string) (*domain.FinTaxInvoiceSeries, error)
	ListTaxInvoices(ctx context.Context, status string) ([]domain.FinTaxInvoice, error)
	IssueTaxInvoice(ctx context.Context, in domain.FinTaxInvoiceIssueInput, actor string) (*domain.FinTaxInvoice, error)
	ReplaceTaxInvoice(ctx context.Context, taxInvoiceID int64, in domain.FinTaxInvoiceReplaceInput, actor string) (*domain.FinTaxInvoice, error)
	CancelTaxInvoice(ctx context.Context, taxInvoiceID int64, notes, actor string) (*domain.FinTaxInvoice, error)
	MarkCoreTaxExported(ctx context.Context, ids []int64) error
}

type ERPCommercialService struct {
	repo ERPCommercialRepository
}

func NewERPCommercialService(repo ERPCommercialRepository) *ERPCommercialService {
	return &ERPCommercialService{repo: repo}
}

func round2Com(v float64) float64 {
	return math.Round(v*100) / 100
}

// ComputeMarketplaceSettlementTotals calculates gross, total fees, PPh 22, and net payout deterministically.
func ComputeMarketplaceSettlementTotals(orders []domain.MktSettlementOrderInput) ([]domain.MktSettlementOrder, float64, float64, float64, float64) {
	out := make([]domain.MktSettlementOrder, 0, len(orders))
	var sumGross, sumFees, sumPPh22, sumNet float64
	for _, o := range orders {
		no := strings.TrimSpace(o.MarketplaceOrderNo)
		if no == "" {
			continue
		}
		dt := strings.TrimSpace(o.OrderDate)
		if dt == "" {
			dt = time.Now().Format("2006-01-02")
		}
		fees := o.VoucherSeller + o.ShippingSubsidy + o.AdminFee + o.ServiceFee
		bd := make(map[string]float64)
		for k, v := range o.FeeBreakdown {
			bd[k] = round2Com(v)
			fees += v
		}
		fees = round2Com(fees)
		pph := round2Com(o.PPh22Amount)
		gross := round2Com(o.GrossAmount)
		net := round2Com(gross - fees - pph)
		sumGross += gross
		sumFees += fees
		sumPPh22 += pph
		sumNet += net
		out = append(out, domain.MktSettlementOrder{
			MarketplaceOrderNo: no,
			OrderDate:          dt,
			BuyerName:          strings.TrimSpace(o.BuyerName),
			GrossAmount:        gross,
			VoucherSeller:      round2Com(o.VoucherSeller),
			ShippingSubsidy:    round2Com(o.ShippingSubsidy),
			AdminFee:           round2Com(o.AdminFee),
			ServiceFee:         round2Com(o.ServiceFee),
			PPh22Amount:        pph,
			NetAmount:          net,
			FeeBreakdown:       bd,
			Status:             "UNMATCHED",
		})
	}
	return out, round2Com(sumGross), round2Com(sumFees), round2Com(sumPPh22), round2Com(sumNet)
}

// ParseMarketplaceSettlementCSV parses CSV: order_no,order_date,buyer,gross,voucher,shipping,admin_fee,service_fee,pph22.
func ParseMarketplaceSettlementCSV(raw string) ([]domain.MktSettlementOrderInput, error) {
	raw = strings.TrimSpace(raw)
	if raw == "" {
		return nil, fmt.Errorf("%w: isi CSV settlement kosong", domain.ErrInvalidInput)
	}
	r := csv.NewReader(strings.NewReader(raw))
	r.FieldsPerRecord = -1
	r.TrimLeadingSpace = true
	recs, err := r.ReadAll()
	if err != nil {
		return nil, fmt.Errorf("%w: format CSV tidak valid: %v", domain.ErrInvalidInput, err)
	}
	start := 0
	if len(recs) > 0 && len(recs[0]) > 0 {
		h0 := strings.ToLower(strings.TrimSpace(recs[0][0]))
		if strings.Contains(h0, "order") || strings.Contains(h0, "pesanan") || strings.Contains(h0, "no") {
			start = 1
		}
	}
	pf := func(row []string, idx int) float64 {
		if idx >= len(row) {
			return 0
		}
		v, _ := strconv.ParseFloat(strings.ReplaceAll(strings.TrimSpace(row[idx]), ",", ""), 64)
		return math.Abs(v)
	}
	ps := func(row []string, idx int) string {
		if idx >= len(row) {
			return ""
		}
		return strings.TrimSpace(row[idx])
	}
	orders := make([]domain.MktSettlementOrderInput, 0)
	for i := start; i < len(recs); i++ {
		row := recs[i]
		no := ps(row, 0)
		if no == "" {
			continue
		}
		orders = append(orders, domain.MktSettlementOrderInput{
			MarketplaceOrderNo: no,
			OrderDate:          ps(row, 1),
			BuyerName:          ps(row, 2),
			GrossAmount:        pf(row, 3),
			VoucherSeller:      pf(row, 4),
			ShippingSubsidy:    pf(row, 5),
			AdminFee:           pf(row, 6),
			ServiceFee:         pf(row, 7),
			PPh22Amount:        pf(row, 8),
		})
	}
	if len(orders) == 0 {
		return nil, fmt.Errorf("%w: tidak ada baris pesanan valid di CSV", domain.ErrInvalidInput)
	}
	return orders, nil
}

// ComputeThreeWayMatchPPV computes purchase price variance between total GRN accrual and vendor bill.
func ComputeThreeWayMatchPPV(grnTotal, billedTotal, tolerancePct float64) domain.ThreeWayMatchPPVSummary {
	if tolerancePct <= 0 {
		tolerancePct = 2.0
	}
	grn := round2Com(grnTotal)
	bill := round2Com(billedTotal)
	ppv := round2Com(bill - grn)
	varPct := 0.0
	if grn > 0 {
		varPct = round2Com((math.Abs(ppv) / grn) * 100)
	} else if bill > 0 {
		varPct = 100
	}
	status := "MATCHED"
	if math.Abs(ppv) >= 0.01 {
		if varPct <= tolerancePct {
			status = "PPV_WITHIN_TOLERANCE"
		} else {
			status = "PPV_EXCEEDED"
		}
	}
	return domain.ThreeWayMatchPPVSummary{
		GRNTotal:    grn,
		BilledTotal: bill,
		PPVAmount:   ppv,
		VariancePct: varPct,
		MatchStatus: status,
	}
}

// ComputeGiroNetClearing computes net bank clearing amount after discount and admin fee.
func ComputeGiroNetClearing(amount, discount, adminFee float64) (float64, error) {
	net := round2Com(amount - discount - adminFee)
	if net < 0 {
		return 0, fmt.Errorf("%w: nilai bersih cair giro tidak boleh negatif", domain.ErrInvalidInput)
	}
	return net, nil
}

// FormatTaxInvoiceNumber produces standard Indonesia Faktur Pajak / CoreTax formatted number.
func FormatTaxInvoiceNumber(txCode string, replacementSeq int, prefix string, seqNo int64) string {
	tx := strings.TrimSpace(txCode)
	if tx == "" {
		tx = "01"
	}
	if len(tx) == 1 {
		tx = "0" + tx
	}
	pr := strings.TrimSpace(prefix)
	if pr == "" {
		pr = "010"
	}
	return fmt.Sprintf("%s%d.%s-%08d", tx, replacementSeq, pr, seqNo)
}

type coreTaxBulkXML struct {
	XMLName xml.Name         `xml:"TaxInvoiceBulk"`
	TIN     string           `xml:"TIN"`
	List    []coreTaxItemXML `xml:"ListOfTaxInvoice>TaxInvoice"`
}

type coreTaxItemXML struct {
	TaxInvoiceNo string  `xml:"TaxInvoiceNo"`
	InvoiceDate  string  `xml:"TaxInvoiceDate"`
	TrxCode      string  `xml:"TrxCode"`
	RefDesc      string  `xml:"RefDesc"`
	BuyerTIN     string  `xml:"BuyerTIN"`
	BuyerNIK     string  `xml:"BuyerNIK"`
	BuyerName    string  `xml:"BuyerName"`
	BuyerAddress string  `xml:"BuyerAddress"`
	DPP          float64 `xml:"TaxBase"`
	PPNRate      float64 `xml:"VATRate"`
	PPN          float64 `xml:"VAT"`
	PPNBM        float64 `xml:"STLG"`
	Status       string  `xml:"Status"`
}

// BuildCoreTaxXML generates valid DJP CoreTax-ready XML export.
func BuildCoreTaxXML(sellerTIN string, invoices []domain.FinTaxInvoice) string {
	items := make([]coreTaxItemXML, 0, len(invoices))
	for _, inv := range invoices {
		items = append(items, coreTaxItemXML{
			TaxInvoiceNo: inv.TaxInvoiceNo,
			InvoiceDate:  inv.InvoiceDate,
			TrxCode:      inv.TxCode,
			RefDesc:      inv.ARInvoiceNo,
			BuyerTIN:     inv.BuyerNPWP,
			BuyerNIK:     inv.BuyerNIK,
			BuyerName:    inv.BuyerName,
			BuyerAddress: inv.BuyerAddress,
			DPP:          inv.DPPAmount,
			PPNRate:      inv.PPNRate,
			PPN:          inv.PPNAmount,
			PPNBM:        inv.PPNBMAmount,
			Status:       inv.Status,
		})
	}
	doc := coreTaxBulkXML{TIN: strings.TrimSpace(sellerTIN), List: items}
	b, _ := xml.MarshalIndent(doc, "", "  ")
	return xml.Header + string(b)
}

// --- Service Methods ---

func (s *ERPCommercialService) ListSOSchedules(ctx context.Context, soID *int64) ([]domain.SalesOrderSchedule, error) {
	return s.repo.ListSOSchedules(ctx, soID)
}
func (s *ERPCommercialService) CreateSOSchedule(ctx context.Context, in domain.SalesOrderScheduleInput, actor string) (*domain.SalesOrderSchedule, error) {
	if in.SOID <= 0 || in.Amount <= 0 || strings.TrimSpace(in.DueDate) == "" {
		return nil, fmt.Errorf("%w: so_id, due_date, dan amount > 0 wajib diisi", domain.ErrInvalidInput)
	}
	in.TermType = strings.ToUpper(strings.TrimSpace(in.TermType))
	if in.TermType == "" {
		in.TermType = "INSTALLMENT"
	}
	return s.repo.CreateSOSchedule(ctx, in, actor)
}
func (s *ERPCommercialService) ListPOSchedules(ctx context.Context, poID *int64) ([]domain.PurchaseOrderSchedule, error) {
	return s.repo.ListPOSchedules(ctx, poID)
}
func (s *ERPCommercialService) CreatePOSchedule(ctx context.Context, in domain.PurchaseOrderScheduleInput, actor string) (*domain.PurchaseOrderSchedule, error) {
	if in.POID <= 0 || strings.TrimSpace(in.DueDate) == "" {
		return nil, fmt.Errorf("%w: po_id dan due_date wajib diisi", domain.ErrInvalidInput)
	}
	in.ScheduleKind = strings.ToUpper(strings.TrimSpace(in.ScheduleKind))
	if in.ScheduleKind == "" {
		in.ScheduleKind = "PAYMENT"
	}
	return s.repo.CreatePOSchedule(ctx, in, actor)
}
func (s *ERPCommercialService) ListUnbilledDOs(ctx context.Context) ([]domain.UnbilledDOCandidate, error) {
	return s.repo.ListUnbilledDOs(ctx)
}
func (s *ERPCommercialService) ConsolidateDOsToARInvoice(ctx context.Context, in domain.ConsolidateDOsToARInput, actor string) (*domain.ConsolidatedARResult, error) {
	if len(in.DOIDs) == 0 {
		return nil, fmt.Errorf("%w: pilih minimal 1 Surat Jalan (DO)", domain.ErrInvalidInput)
	}
	return s.repo.ConsolidateDOsToARInvoice(ctx, in, actor)
}
func (s *ERPCommercialService) ListUnbilledGRNs(ctx context.Context) ([]domain.UnbilledGRNCandidate, error) {
	return s.repo.ListUnbilledGRNs(ctx)
}
func (s *ERPCommercialService) ConsolidateGRNsToAPBill(ctx context.Context, in domain.ConsolidateGRNsToAPInput, actor string) (*domain.ConsolidatedAPResult, error) {
	if len(in.GRNIDs) == 0 {
		return nil, fmt.Errorf("%w: pilih minimal 1 Penerimaan Barang (GRN)", domain.ErrInvalidInput)
	}
	return s.repo.ConsolidateGRNsToAPBill(ctx, in, actor)
}

func (s *ERPCommercialService) ListMktBatches(ctx context.Context, platform string) ([]domain.MktSettlementBatch, error) {
	return s.repo.ListMktBatches(ctx, platform)
}
func (s *ERPCommercialService) GetMktBatch(ctx context.Context, batchID int64) (*domain.MktSettlementBatch, error) {
	return s.repo.GetMktBatch(ctx, batchID)
}
func (s *ERPCommercialService) CreateMktBatch(ctx context.Context, in domain.MktSettlementCreateInput, actor string) (*domain.MktSettlementBatch, error) {
	in.Platform = strings.ToUpper(strings.TrimSpace(in.Platform))
	in.StoreName = strings.TrimSpace(in.StoreName)
	if in.Platform == "" || in.StoreName == "" || len(in.Orders) == 0 {
		return nil, fmt.Errorf("%w: platform, store_name, dan minimal 1 order wajib diisi", domain.ErrInvalidInput)
	}
	return s.repo.CreateMktBatch(ctx, in, actor)
}
func (s *ERPCommercialService) ImportMktBatchCSV(ctx context.Context, in domain.MktSettlementCSVImportInput, actor string) (*domain.MktSettlementBatch, error) {
	orders, err := ParseMarketplaceSettlementCSV(in.CSVContent)
	if err != nil {
		return nil, err
	}
	return s.CreateMktBatch(ctx, domain.MktSettlementCreateInput{
		EntityID:    in.EntityID,
		Platform:    in.Platform,
		StoreName:   in.StoreName,
		PeriodStart: in.PeriodStart,
		PeriodEnd:   in.PeriodEnd,
		Notes:       in.Notes,
		Orders:      orders,
	}, actor)
}
func (s *ERPCommercialService) PostMktBatch(ctx context.Context, batchID int64, actor string) (*domain.MktSettlementBatch, error) {
	return s.repo.PostMktBatch(ctx, batchID, actor)
}

func (s *ERPCommercialService) ListGiros(ctx context.Context, status, direction string) ([]domain.FinGiroCheque, error) {
	return s.repo.ListGiros(ctx, status, direction)
}
func (s *ERPCommercialService) GetGiro(ctx context.Context, giroID int64) (*domain.FinGiroCheque, error) {
	return s.repo.GetGiro(ctx, giroID)
}
func (s *ERPCommercialService) CreateGiro(ctx context.Context, in domain.FinGiroCreateInput, actor string) (*domain.FinGiroCheque, error) {
	in.InstrumentNo = strings.TrimSpace(in.InstrumentNo)
	in.Direction = strings.ToUpper(strings.TrimSpace(in.Direction))
	in.InstrumentType = strings.ToUpper(strings.TrimSpace(in.InstrumentType))
	if in.InstrumentType == "" {
		in.InstrumentType = "GIRO"
	}
	if in.InstrumentNo == "" || in.PartnerName == "" || in.BankName == "" || in.Amount <= 0 || in.MaturityDate == "" {
		return nil, fmt.Errorf("%w: nomor giro/cek, partner, bank, jatuh tempo, dan nominal > 0 wajib diisi", domain.ErrInvalidInput)
	}
	return s.repo.CreateGiro(ctx, in, actor)
}
func (s *ERPCommercialService) DepositGiro(ctx context.Context, giroID int64, actor string) (*domain.FinGiroCheque, error) {
	return s.repo.DepositGiro(ctx, giroID, actor)
}
func (s *ERPCommercialService) ClearGiro(ctx context.Context, giroID int64, in domain.FinGiroClearInput, actor string) (*domain.FinGiroCheque, error) {
	return s.repo.ClearGiro(ctx, giroID, in, actor)
}
func (s *ERPCommercialService) BounceGiro(ctx context.Context, giroID int64, reason, actor string) (*domain.FinGiroCheque, error) {
	reason = strings.TrimSpace(reason)
	if reason == "" {
		return nil, fmt.Errorf("%w: alasan giro tolak (bounce_reason) wajib diisi", domain.ErrInvalidInput)
	}
	return s.repo.BounceGiro(ctx, giroID, reason, actor)
}

func (s *ERPCommercialService) ListTaxSeries(ctx context.Context) ([]domain.FinTaxInvoiceSeries, error) {
	return s.repo.ListTaxSeries(ctx)
}
func (s *ERPCommercialService) CreateTaxSeries(ctx context.Context, in domain.FinTaxSeriesCreateInput, actor string) (*domain.FinTaxInvoiceSeries, error) {
	if in.EndNo < in.StartNo || in.StartNo <= 0 {
		return nil, fmt.Errorf("%w: rentang nomor seri faktur pajak tidak valid", domain.ErrInvalidInput)
	}
	if in.FiscalYear <= 0 {
		in.FiscalYear = time.Now().Year()
	}
	if strings.TrimSpace(in.PrefixCode) == "" {
		in.PrefixCode = "010"
	}
	return s.repo.CreateTaxSeries(ctx, in, actor)
}
func (s *ERPCommercialService) ListTaxInvoices(ctx context.Context, status string) ([]domain.FinTaxInvoice, error) {
	return s.repo.ListTaxInvoices(ctx, status)
}
func (s *ERPCommercialService) IssueTaxInvoice(ctx context.Context, in domain.FinTaxInvoiceIssueInput, actor string) (*domain.FinTaxInvoice, error) {
	if in.SeriesID <= 0 {
		return nil, fmt.Errorf("%w: series_id (NSFP) wajib dipilih", domain.ErrInvalidInput)
	}
	if in.ARInvoiceID == nil && strings.TrimSpace(in.BuyerName) == "" {
		return nil, fmt.Errorf("%w: buyer_name wajib diisi jika tidak menautkan AR Invoice", domain.ErrInvalidInput)
	}
	if in.PPNRate <= 0 {
		in.PPNRate = 11
	}
	return s.repo.IssueTaxInvoice(ctx, in, actor)
}
func (s *ERPCommercialService) ReplaceTaxInvoice(ctx context.Context, taxInvoiceID int64, in domain.FinTaxInvoiceReplaceInput, actor string) (*domain.FinTaxInvoice, error) {
	return s.repo.ReplaceTaxInvoice(ctx, taxInvoiceID, in, actor)
}
func (s *ERPCommercialService) CancelTaxInvoice(ctx context.Context, taxInvoiceID int64, notes, actor string) (*domain.FinTaxInvoice, error) {
	return s.repo.CancelTaxInvoice(ctx, taxInvoiceID, notes, actor)
}
func (s *ERPCommercialService) ExportCoreTaxXML(ctx context.Context, sellerTIN string) (string, error) {
	list, err := s.repo.ListTaxInvoices(ctx, "ISSUED")
	if err != nil {
		return "", err
	}
	ids := make([]int64, 0, len(list))
	for _, inv := range list {
		ids = append(ids, inv.TaxInvoiceID)
	}
	if len(ids) > 0 {
		_ = s.repo.MarkCoreTaxExported(ctx, ids)
	}
	return BuildCoreTaxXML(sellerTIN, list), nil
}
