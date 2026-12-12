package service

import (
	"context"
	"fmt"
	"math"
	"strings"
	"time"

	"syspro-pos/backend/internal/domain"
)

type CreateTransactionInput struct {
	KodePameran           string                    `json:"kode_pameran"`
	KodeCabang            string                    `json:"kode_cabang"`
	TerminalID            string                    `json:"terminal_id"`
	DeviceID              string                    `json:"device_id"`
	KodeSalesType         *int                      `json:"kode_sales_type"`
	EventCode             string                    `json:"event_code"`
	PromoCode             string                    `json:"promo_code"`
	PicEventID            *int64                    `json:"pic_event_id"`
	CustKode              string                    `json:"cust_kode"`
	CustName              string                    `json:"cust_name"`
	CustPhone             string                    `json:"cust_phone"`
	IsEmployee            bool                      `json:"is_employee"`
	EmployeeDiscPc        float64                   `json:"employee_discount_percent"`
	GlobalDiscountPercent float64                   `json:"global_discount_percent"`
	GlobalDiscountAmount  float64                   `json:"global_discount_amount"`
	KodePayment           *int                      `json:"kode_payment"`
	PaymentMethod         string                    `json:"payment_method"`
	NamaBank              string                    `json:"nama_bank"`
	NomorRekening         string                    `json:"nomor_rekening"`
	Keterangan            string                    `json:"keterangan"`
	Uang                  float64                   `json:"uang"`
	QRISPayload           string                    `json:"qris_payload"`
	RedeemPoints          float64                   `json:"redeem_points"`
	RedeemCashback        float64                   `json:"redeem_cashback"`
	Items                 []domain.CartItemInput    `json:"items" binding:"required,min=1"`
	Payments              []domain.SalePaymentInput `json:"payments"`
}

type VoidTransactionInput struct {
	KodeCabang     string `json:"kode_cabang"`
	CancelReason   string `json:"cancel_reason" binding:"required"`
	ApprovedBy     string `json:"approved_by"`
	CancelEvidence string `json:"cancel_evidence"`
	Remarks        string `json:"remarks"`
}

type VoidTransactionResult struct {
	Transaction domain.SaleTransaction    `json:"transaction"`
	CancelLog   *domain.TransactionCancel `json:"cancel_log,omitempty"`
}

type DeduksiWebhookDispatcher interface {
	DispatchDeduksiWebhook(ctx context.Context, evt domain.HRISDeduksiWebhookEvent)
}

type SalesService struct {
	posAutoPoster interface {
		AutoPostSingleSaleIfEnabled(ctx context.Context, kodePenjualan, actor string) error
	}
	salesRepo         domain.SalesRepository
	outletRepo        domain.OutletRepository
	pameranRepo       domain.PameranRepository
	repricing         *RepricingEngine
	broadcaster       DisplayBroadcaster
	webhookDispatcher DeduksiWebhookDispatcher
}

func (s *SalesService) SetWebhookDispatcher(d DeduksiWebhookDispatcher) {
	s.webhookDispatcher = d
}

func NewSalesService(
	salesRepo domain.SalesRepository,
	outletRepo domain.OutletRepository,
	pameranRepo domain.PameranRepository,
	repricing *RepricingEngine,
	broadcaster DisplayBroadcaster,
) *SalesService {
	return &SalesService{
		salesRepo:   salesRepo,
		outletRepo:  outletRepo,
		pameranRepo: pameranRepo,
		repricing:   repricing,
		broadcaster: broadcaster,
	}
}

// CreateFinalSale deterministically reprices the cart server-side, applies automatic Cash-Only Rounding
// strictly for cash payment components (keeping QRIS/Transfer/Card/Deduksi exact to Rp 1),
// validates payment sufficiency & employee payroll eligibility strictly against DB truth,
// persists atomically into PostgreSQL, and broadcasts TX_DONE.

// SetPOSAutoPoster memasang hook opsional untuk auto-posting jurnal POS asinkron pasca-checkout
// (hanya aktif apabila t_app_config 'accounting.auto_post_pos_on_checkout' bernilai true).
func (s *SalesService) SetPOSAutoPoster(p interface {
	AutoPostSingleSaleIfEnabled(ctx context.Context, kodePenjualan, actor string) error
}) {
	s.posAutoPoster = p
}
func (s *SalesService) CreateFinalSale(
	ctx context.Context,
	actor *domain.AuthClaims,
	idempotencyKey string,
	input CreateTransactionInput,
) (*domain.SaleTransaction, error) {
	if actor == nil {
		return nil, domain.ErrForbidden
	}
	if len(input.Items) == 0 {
		return nil, domain.ErrEmptyCart
	}

	// Tolak leg pembayaran bernilai <= 0 sebelum kalkulasi uang berjalan
	for i, leg := range input.Payments {
		if leg.Amount < 0 || math.IsNaN(leg.Amount) || math.IsInf(leg.Amount, 0) {
			return nil, fmt.Errorf("%w: nominal metode pembayaran ke-%d harus lebih besar dari 0", domain.ErrInvalidInput, i+1)
		}
	}

	priced, err := s.repricing.Reprice(ctx, domain.RepriceCartInput{
		KodePameran:           input.KodePameran,
		KodeCabang:            input.KodeCabang,
		CustKode:              input.CustKode,
		IsEmployee:            input.IsEmployee,
		EventCode:             input.EventCode,
		PromoCode:             input.PromoCode,
		EmployeeDiscPc:        input.EmployeeDiscPc,
		GlobalDiscountPercent: input.GlobalDiscountPercent,
		GlobalDiscountAmount:  input.GlobalDiscountAmount,
		Items:                 input.Items,
		PaymentMethod:         input.PaymentMethod,
		NamaBank:              input.NamaBank,
		Payments:              buildPaymentContextFromCheckout(input),
	})
	if err != nil {
		return nil, err
	}
	if len(priced.Items) == 0 {
		return nil, domain.ErrEmptyCart
	}

	for i := range priced.Items {
		if !priced.Items[i].IsComplimentary {
			continue
		}
		if strings.TrimSpace(priced.Items[i].ComplimentaryApprovedBy) == "" {
			if actor.IsAdminOrDeveloper() {
				priced.Items[i].ComplimentaryApprovedBy = actor.UserName
			} else {
				return nil, fmt.Errorf(
					"%w: item hadiah %s wajib menyertakan otorisasi PIN Supervisor (complimentary_approved_by)",
					domain.ErrForbidden,
					priced.Items[i].KodeProduk,
				)
			}
		}
	}

	// Optional Member Loyalty Redeem (1 Point = Rp 100 + Cashback Balance)
	const pointValueRp = 100.0
	redeemPts := input.RedeemPoints
	redeemCb := input.RedeemCashback
	if redeemPts < 0 {
		redeemPts = 0
	}
	if redeemCb < 0 {
		redeemCb = 0
	}
	loyaltyRedeemRp := 0.0
	if redeemPts > 0 || redeemCb > 0 {
		if priced.Customer == nil || strings.TrimSpace(input.CustKode) == "" {
			return nil, fmt.Errorf("%w: tukar poin/cashback hanya tersedia untuk Member terdaftar", domain.ErrInvalidInput)
		}
		if redeemPts > priced.Customer.TotalPoints {
			return nil, fmt.Errorf("%w: saldo poin tidak mencukupi (tersedia %.0f poin)", domain.ErrInvalidInput, priced.Customer.TotalPoints)
		}
		if redeemCb > priced.Customer.CashbackBalance {
			return nil, fmt.Errorf("%w: saldo cashback tidak mencukupi (tersedia Rp %.0f)", domain.ErrInvalidInput, priced.Customer.CashbackBalance)
		}
		baseBeforeLoyalty := priced.GrandTotal
		loyaltyRedeemRp = roundMoney(redeemPts*pointValueRp + redeemCb)
		if loyaltyRedeemRp > priced.GrandTotal {
			loyaltyRedeemRp = priced.GrandTotal
		}
		priced.TotalDiscount = roundMoney(priced.TotalDiscount + loyaltyRedeemRp)
		priced.GrandTotal = roundMoney(priced.GrandTotal - loyaltyRedeemRp)
		if loyaltyRedeemRp > 0 {
			priced.AppliedDiscounts = append(priced.AppliedDiscounts, domain.AppliedDiscountLog{
				ApplyStage:     "INVOICE",
				Priority:       98,
				DiscountName:   fmt.Sprintf("Redeem Loyalty (%.0f Poin + Cashback Rp %.0f)", redeemPts, redeemCb),
				BaseAmount:     baseBeforeLoyalty,
				DiscountAmount: loyaltyRedeemRp,
			})
		}
	}

	primaryMethod := strings.TrimSpace(input.PaymentMethod)
	if primaryMethod == "" && len(input.Payments) > 0 {
		primaryMethod = input.Payments[0].PaymentMethod
	}
	if primaryMethod == "" {
		primaryMethod = domain.PaymentMethodCash
	}

	paymentsForSave := make([]domain.SalePaymentInput, len(input.Payments))
	copy(paymentsForSave, input.Payments)

	// Enforce payroll deduction (Deduksi / Potong Gaji) strictly against DB t_customer.is_employee = true.
	usesDeduksi := isDeduksiPaymentMethod(primaryMethod)
	for _, leg := range paymentsForSave {
		if isDeduksiPaymentMethod(leg.PaymentMethod) {
			usesDeduksi = true
			break
		}
	}
	if usesDeduksi {
		isEmpCustomer := priced.Customer != nil && priced.Customer.IsEmployee
		if strings.TrimSpace(input.CustKode) == "" || !isEmpCustomer {
			return nil, fmt.Errorf("%w: pembayaran Deduksi (Potong Gaji) wajib memilih pelanggan berstatus Karyawan terdaftar di master", domain.ErrInvalidInput)
		}
	}

	// Cash-Only Rounding: pembulatan otomatis khusus porsi Tunai; Non-Tunai tetap eksak sampai Rp 1.
	exactTotal := math.Round(priced.GrandTotal)
	hasCashLeg := false
	nonCashSum := 0.0
	if len(paymentsForSave) > 0 {
		for _, leg := range paymentsForSave {
			if isCashPaymentMethod(leg.PaymentMethod) {
				hasCashLeg = true
			} else {
				nonCashSum += leg.Amount
			}
		}
	} else if isCashPaymentMethod(primaryMethod) {
		hasCashLeg = true
	}

	roundingAmount := 0.0
	finalGrandTotal := exactTotal
	if hasCashLeg {
		rMode, rUnit := priced.RoundingMode, priced.RoundingValue
		if rMode == "" {
			rMode, rUnit = s.repricing.ResolveCashRounding(ctx, input.KodePameran, input.KodeCabang)
		}
		rawCashDue := math.Max(0, exactTotal-nonCashSum)
		_, rDiff := applyCashRounding(rawCashDue, rMode, rUnit)
		roundingAmount = rDiff
		finalGrandTotal = roundMoney(exactTotal + rDiff)
	}
	priced.RoundingAmount = roundingAmount
	priced.GrandTotal = finalGrandTotal

	// Validasi nominal > 0 hanya berlaku untuk transaksi berbayar (Grand Total > 0).
	// Untuk transaksi 100% Hadiah/Complimentary (Grand Total == Rp 0), pembayaran Rp 0 sah.
	if finalGrandTotal > 0 {
		for i, leg := range paymentsForSave {
			if leg.Amount <= 0 {
				return nil, fmt.Errorf("%w: nominal metode pembayaran ke-%d harus lebih besar dari 0", domain.ErrInvalidInput, i+1)
			}
		}
	} else {
		input.Uang = 0
		if len(paymentsForSave) > 1 {
			paymentsForSave = paymentsForSave[:1]
		}
		if len(paymentsForSave) == 1 {
			paymentsForSave[0].Amount = 0
		}
	}

	// Hitung total pembayaran aktual SEBELUM normalisasi leg tunai agar kurang bayar tidak pernah lolos.
	totalPaid := input.Uang
	if len(paymentsForSave) > 0 {
		var legsSum float64
		for _, leg := range paymentsForSave {
			legsSum += leg.Amount
		}
		if totalPaid <= 0 {
			totalPaid = legsSum
		}
	}
	if totalPaid < priced.GrandTotal {
		return nil, fmt.Errorf("%w: paid %.2f < grand_total %.2f", domain.ErrInsufficientPayment, totalPaid, priced.GrandTotal)
	}

	change := roundMoney(totalPaid - priced.GrandTotal)

	// Setelah validasi kecukupan bayar lulus, simpan nominal settlement tunai bersih (uang masuk - kembalian)
	// agar perhitungan expected_cash pada shift kasir 100% akurat baik single maupun split payment.
	if len(paymentsForSave) == 1 && isCashPaymentMethod(paymentsForSave[0].PaymentMethod) {
		paymentsForSave[0].Amount = finalGrandTotal
	} else if len(paymentsForSave) > 1 && change > 0 {
		remChange := change
		for i := range paymentsForSave {
			if remChange <= 0 {
				break
			}
			if isCashPaymentMethod(paymentsForSave[i].PaymentMethod) {
				deduct := math.Min(paymentsForSave[i].Amount, remChange)
				paymentsForSave[i].Amount = roundMoney(paymentsForSave[i].Amount - deduct)
				remChange = roundMoney(remChange - deduct)
			}
		}
	}

	// Pure payroll deduction never returns cash change.
	if usesDeduksi && len(paymentsForSave) <= 1 && isDeduksiPaymentMethod(primaryMethod) {
		totalPaid = priced.GrandTotal
		change = 0
		if len(paymentsForSave) == 1 {
			paymentsForSave[0].Amount = priced.GrandTotal
		}
	}

	custName := strings.TrimSpace(input.CustName)
	custPhone := strings.TrimSpace(input.CustPhone)
	if priced.Customer != nil {
		if custName == "" {
			custName = priced.Customer.NamaCustomer
		}
		if custPhone == "" && priced.Customer.TeleponCustomer != nil {
			custPhone = *priced.Customer.TeleponCustomer
		}
	}

	deviceID := strings.TrimSpace(input.DeviceID)
	if deviceID == "" {
		deviceID = strings.TrimSpace(input.TerminalID)
	}

	txResult, err := s.salesRepo.CreateFinalSale(ctx, domain.SaveSaleParams{
		KodePameran:      input.KodePameran,
		PameranID:        actor.PameranID,
		KodeCabang:       input.KodeCabang,
		KodeSalesType:    input.KodeSalesType,
		EventCode:        input.EventCode,
		PromoCode:        priced.AppliedPromoCode,
		PromoCodeID:      priced.AppliedPromoID,
		PicEventID:       input.PicEventID,
		CustKode:         input.CustKode,
		CustName:         custName,
		CustPhone:        custPhone,
		KodePayment:      input.KodePayment,
		NamaBank:         input.NamaBank,
		NomorRekening:    input.NomorRekening,
		Keterangan:       input.Keterangan,
		CashierUserID:    actor.UserID,
		CashierName:      actor.UserName,
		DeviceID:         deviceID,
		PaymentMethod:    primaryMethod,
		Subtotal:         priced.Subtotal,
		TotalDiscount:    priced.TotalDiscount,
		RoundingAmount:   roundingAmount,
		GrandTotal:       priced.GrandTotal,
		Uang:             totalPaid,
		Kembalian:        change,
		QRISPayload:      input.QRISPayload,
		IdempotencyKey:   idempotencyKey,
		RedeemPoints:     redeemPts,
		RedeemCashback:   redeemCb,
		Items:            priced.Items,
		Payments:         paymentsForSave,
		AppliedDiscounts: priced.AppliedDiscounts,
	})
	if err != nil {
		return nil, err
	}
	if len(txResult.AppliedDiscounts) == 0 && len(priced.AppliedDiscounts) > 0 {
		txResult.AppliedDiscounts = priced.AppliedDiscounts
	}

	if s.broadcaster != nil && strings.TrimSpace(input.TerminalID) != "" {
		term := strings.TrimSpace(input.TerminalID)
		_ = s.broadcaster.Broadcast(term, "HIDE_QRIS", nil)
		_ = s.broadcaster.Broadcast(term, "TX_DONE", map[string]any{
			"kode_penjualan":  txResult.Master.KodePenjualan,
			"rounding_amount": txResult.Master.RoundingAmount,
			"grand_total":     txResult.Master.GrandTotal,
			"uang":            txResult.Master.Uang,
			"kembalian":       txResult.Master.Kembalian,
		})
	}

	if usesDeduksi && s.webhookDispatcher != nil {
		var deduksiAmt float64
		for _, leg := range paymentsForSave {
			if isDeduksiPaymentMethod(leg.PaymentMethod) {
				deduksiAmt += leg.Amount
			}
		}
		if deduksiAmt <= 0 {
			deduksiAmt = txResult.Master.GrandTotal
		}
		var tenantID int64
		if actor.TenantID != nil {
			tenantID = *actor.TenantID
		} else if tid := domain.EffectiveTenantWriteID(ctx); tid != nil {
			tenantID = *tid
		}
		var dept string
		if priced.Customer != nil && priced.Customer.Remark != nil {
			dept = strings.TrimSpace(*priced.Customer.Remark)
		}
		wib := time.FixedZone("WIB", 7*3600)
		s.webhookDispatcher.DispatchDeduksiWebhook(ctx, domain.HRISDeduksiWebhookEvent{
			Event:         "sale.deduksi.created",
			TenantID:      tenantID,
			KodePenjualan: txResult.Master.KodePenjualan,
			EmployeeNIK:   strings.TrimSpace(input.CustKode),
			EmployeeName:  custName,
			Department:    dept,
			Amount:        roundMoney(deduksiAmt),
			TimestampWIB:  txResult.Master.Waktu.In(wib).Format(time.RFC3339),
		})
	}

	if s.posAutoPoster != nil && txResult != nil && strings.TrimSpace(txResult.Master.KodePenjualan) != "" {
		kode := txResult.Master.KodePenjualan
		actorName := actor.UserName
		go func() {
			bgCtx, cancel := context.WithTimeout(context.Background(), 10*time.Second)
			defer cancel()
			_ = s.posAutoPoster.AutoPostSingleSaleIfEnabled(bgCtx, kode, actorName)
		}()
	}

	return txResult, nil
}

// CreateHoldSale reprices and saves a temporary held transaction (status = 'H') without deducting stock.
func (s *SalesService) CreateHoldSale(ctx context.Context, actor *domain.AuthClaims, input CreateTransactionInput) (*domain.SaleTransaction, error) {
	if actor == nil {
		return nil, domain.ErrForbidden
	}
	if len(input.Items) == 0 {
		return nil, domain.ErrEmptyCart
	}

	priced, err := s.repricing.Reprice(ctx, domain.RepriceCartInput{
		KodePameran:           input.KodePameran,
		KodeCabang:            input.KodeCabang,
		CustKode:              input.CustKode,
		IsEmployee:            input.IsEmployee,
		EventCode:             input.EventCode,
		PromoCode:             input.PromoCode,
		EmployeeDiscPc:        input.EmployeeDiscPc,
		GlobalDiscountPercent: input.GlobalDiscountPercent,
		GlobalDiscountAmount:  input.GlobalDiscountAmount,
		Items:                 input.Items,
	})
	if err != nil {
		return nil, err
	}
	if len(priced.Items) == 0 {
		return nil, domain.ErrEmptyCart
	}

	custName := strings.TrimSpace(input.CustName)
	custPhone := strings.TrimSpace(input.CustPhone)
	if priced.Customer != nil {
		if custName == "" {
			custName = priced.Customer.NamaCustomer
		}
		if custPhone == "" && priced.Customer.TeleponCustomer != nil {
			custPhone = *priced.Customer.TeleponCustomer
		}
	}

	return s.salesRepo.CreateHoldSale(ctx, domain.SaveSaleParams{
		KodePameran:   input.KodePameran,
		PameranID:     actor.PameranID,
		KodeCabang:    input.KodeCabang,
		KodeSalesType: input.KodeSalesType,
		EventCode:     input.EventCode,
		PromoCodeID:   priced.AppliedPromoID,
		PicEventID:    input.PicEventID,
		CustKode:      input.CustKode,
		CustName:      custName,
		CustPhone:     custPhone,
		Keterangan:    input.Keterangan,
		CashierUserID: actor.UserID,
		CashierName:   actor.UserName,
		DeviceID:      input.DeviceID,
		PaymentMethod: domain.PaymentMethodCash,
		Subtotal:      priced.Subtotal,
		TotalDiscount: priced.TotalDiscount,
		GrandTotal:    priced.GrandTotal,
		Items:         priced.Items,
	})
}

func (s *SalesService) ListHeldSales(ctx context.Context, kodePameran, userEntry string, limit int) ([]domain.SaleTransaction, error) {
	return s.salesRepo.ListHeldSales(ctx, kodePameran, userEntry, limit)
}

func (s *SalesService) VoidSale(
	ctx context.Context,
	kodePenjualan string,
	actor *domain.AuthClaims,
	input VoidTransactionInput,
) (*VoidTransactionResult, error) {
	if actor == nil {
		return nil, domain.ErrForbidden
	}
	if strings.TrimSpace(kodePenjualan) == "" {
		return nil, fmt.Errorf("%w: kode_penjualan is required", domain.ErrInvalidInput)
	}
	if strings.TrimSpace(input.CancelReason) == "" {
		return nil, fmt.Errorf("%w: cancel_reason is required", domain.ErrInvalidInput)
	}

	// Require can_cancel_transaction permission or explicit supervisor approval metadata.
	if !actor.HasPermission(domain.PermCancelTransaction) && strings.TrimSpace(input.ApprovedBy) == "" {
		return nil, domain.ErrForbidden
	}

	approvedBy := strings.TrimSpace(input.ApprovedBy)
	if approvedBy == "" {
		approvedBy = actor.UserName
	}

	txRes, cancelLog, err := s.salesRepo.VoidSale(ctx, domain.VoidSaleParams{
		KodePenjualan:  kodePenjualan,
		KodeCabang:     input.KodeCabang,
		ActorUserID:    actor.UserID,
		ApprovedBy:     approvedBy,
		CancelReason:   strings.TrimSpace(input.CancelReason),
		CancelEvidence: input.CancelEvidence,
		Remarks:        input.Remarks,
	})
	if err != nil {
		return nil, err
	}

	if s.webhookDispatcher != nil && txRes != nil {
		var deduksiAmt float64
		for _, leg := range txRes.Payments {
			if isDeduksiPaymentMethod(leg.PaymentMethod) {
				deduksiAmt += leg.Amount
			}
		}
		if deduksiAmt > 0 {
			var tenantID int64
			if actor.TenantID != nil {
				tenantID = *actor.TenantID
			} else if tid := domain.EffectiveTenantWriteID(ctx); tid != nil {
				tenantID = *tid
			}
			var empNIK, empName string
			if txRes.Master.CustKode != nil {
				empNIK = strings.TrimSpace(*txRes.Master.CustKode)
			}
			if txRes.Master.CustName != nil {
				empName = strings.TrimSpace(*txRes.Master.CustName)
			}
			wib := time.FixedZone("WIB", 7*3600)
			s.webhookDispatcher.DispatchDeduksiWebhook(ctx, domain.HRISDeduksiWebhookEvent{
				Event:         "sale.deduksi.voided",
				TenantID:      tenantID,
				KodePenjualan: txRes.Master.KodePenjualan,
				EmployeeNIK:   empNIK,
				EmployeeName:  empName,
				Amount:        roundMoney(deduksiAmt),
				TimestampWIB:  time.Now().In(wib).Format(time.RFC3339),
			})
		}
	}

	return &VoidTransactionResult{
		Transaction: *txRes,
		CancelLog:   cancelLog,
	}, nil
}

// GetReceipt builds a structured receipt payload using Cascading Org Branding:
// Store/Outlet (t_org_outlet) -> Entity/PT (t_org_entity) -> Tenant/Holding (t_org_tenant),
// with fallback to legacy t_pameran rows and automatic PKP legal/NPWP line.
func (s *SalesService) GetReceipt(ctx context.Context, kodePenjualan string, kodeCabang string) (*domain.ReceiptPayload, error) {
	sale, err := s.salesRepo.GetSaleByCode(ctx, kodePenjualan)
	if err != nil {
		return nil, err
	}

	currency := "Rp"
	logoURL := ""
	headers := make([]string, 0, 5)
	footers := make([]string, 0, 2)

	lookupCode := strings.TrimSpace(kodeCabang)
	if sale.Master.KodePameran != nil && strings.TrimSpace(*sale.Master.KodePameran) != "" {
		lookupCode = strings.TrimSpace(*sale.Master.KodePameran)
	}

	var outlet *domain.Outlet
	if s.outletRepo != nil && lookupCode != "" {
		if o, err := s.outletRepo.FindByCodeOrID(ctx, lookupCode, nil); err == nil && o != nil {
			outlet = o
		}
	}

	if outlet != nil {
		// 1. Logo cascade: Store -> Entity/PT -> Tenant/Holding
		logoURL = firstNonEmpty(outlet.LogoURL, outlet.EntityLogoURL, outlet.TenantLogoURL)

		// 2. Shop name header cascade: Outlet receipt_header -> Outlet name -> Entity name -> Tenant brand
		headerTitle := firstNonEmpty(ptrStr(outlet.ReceiptHeader), outlet.OutletName, outlet.EntityName, outlet.TenantBrandName)
		if headerTitle != "" {
			headers = appendUniqueLine(headers, headerTitle)
		}

		// 3. Address / phone cascade: Outlet receipt_header_2 / alamat + kota + phone -> Entity alamat + phone
		if h2 := ptrStr(outlet.ReceiptHeader2); h2 != "" {
			headers = appendUniqueLine(headers, h2)
		}
		if addr := ptrStr(outlet.Alamat); addr != "" {
			headers = appendUniqueLine(headers, addr)
		} else if len(headers) <= 1 && strings.TrimSpace(outlet.EntityAlamat) != "" {
			headers = appendUniqueLine(headers, strings.TrimSpace(outlet.EntityAlamat))
		}
		if city := ptrStr(outlet.Kota); city != "" {
			headers = appendUniqueLine(headers, city)
		}
		phone := firstNonEmpty(ptrStr(outlet.Phone), outlet.EntityPhone)
		if phone != "" {
			if !strings.HasPrefix(strings.ToLower(phone), "telp") {
				phone = "Telp: " + phone
			}
			headers = appendUniqueLine(headers, phone)
		}

		// 4. Automatic legal entity + NPWP line when outlet is PKP
		if outlet.IsPKP {
			legal := firstNonEmpty(outlet.EntityLegalName, outlet.EntityName)
			npwp := strings.TrimSpace(outlet.EntityNPWP)
			if legal != "" && npwp != "" {
				headers = appendUniqueLine(headers, fmt.Sprintf("%s • NPWP: %s", legal, npwp))
			} else if legal != "" {
				headers = appendUniqueLine(headers, legal)
			} else if npwp != "" {
				headers = appendUniqueLine(headers, "NPWP: "+npwp)
			}
		}

		footers = appendNonEmpty(footers, outlet.ReceiptFooter, outlet.ReceiptFooter2)
	}

	if sale.Master.KodePameran != nil && s.pameranRepo != nil {
		if p, err := s.pameranRepo.FindByKodePameran(ctx, *sale.Master.KodePameran); err == nil && p != nil {
			if p.CurrencySymbol != nil && strings.TrimSpace(*p.CurrencySymbol) != "" {
				currency = strings.TrimSpace(*p.CurrencySymbol)
			}
			if len(headers) == 0 {
				headers = appendNonEmpty(headers, p.HeaderStruk1, p.HeaderStruk2)
			}
			if len(footers) == 0 {
				footers = appendNonEmpty(footers, p.FooterStruk1, p.FooterStruk2)
			}
		}
	}

	return &domain.ReceiptPayload{
		KodePenjualan:    sale.Master.KodePenjualan,
		Tanggal:          sale.Master.Tanggal,
		Waktu:            sale.Master.Waktu,
		Status:           sale.Master.Status,
		CashierName:      sale.Master.UserEntry,
		KodePameran:      sale.Master.KodePameran,
		CurrencySymbol:   currency,
		LogoURL:          logoURL,
		HeaderLines:      headers,
		FooterLines:      footers,
		CustomerCode:     sale.Master.CustKode,
		CustomerName:     sale.Master.CustName,
		Items:            sale.Items,
		NamaBank:         sale.Master.NamaBank,
		Payments:         enrichReceiptPayments(sale.Payments, sale.Master.NamaBank),
		AppliedDiscounts: sale.AppliedDiscounts,
		Subtotal:         sale.Master.Total,
		TotalDiscount:    sale.Master.Diskon,
		RoundingAmount:   sale.Master.RoundingAmount,
		GrandTotal:       sale.Master.GrandTotal,
		UangDiterima:     sale.Master.Uang,
		Kembalian:        sale.Master.Kembalian,
	}, nil
}

func ptrStr(p *string) string {
	if p == nil {
		return ""
	}
	return strings.TrimSpace(*p)
}

func firstNonEmpty(vals ...string) string {
	for _, v := range vals {
		if t := strings.TrimSpace(v); t != "" {
			return t
		}
	}
	return ""
}

func appendUniqueLine(dst []string, line string) []string {
	clean := strings.TrimSpace(line)
	if clean == "" {
		return dst
	}
	for _, existing := range dst {
		if strings.EqualFold(strings.TrimSpace(existing), clean) {
			return dst
		}
	}
	return append(dst, clean)
}

func appendNonEmpty(dst []string, ptrs ...*string) []string {
	for _, p := range ptrs {
		if p != nil && strings.TrimSpace(*p) != "" {
			dst = append(dst, strings.TrimSpace(*p))
		}
	}
	return dst
}

func isCashPaymentMethod(raw string) bool {
	s := strings.ToLower(strings.TrimSpace(raw))
	return s == "" || s == domain.PaymentMethodCash || s == "tunai" || s == "01"
}

func isDeduksiPaymentMethod(raw string) bool {
	s := strings.ToLower(strings.TrimSpace(raw))
	return s == domain.PaymentMethodDeduksi ||
		strings.Contains(s, "deduksi") ||
		strings.Contains(s, "potong") ||
		strings.Contains(s, "payroll") ||
		strings.Contains(s, "gaji")
}

// ReprintReceipt increments reprint_count for a sale, enforces supervisor PIN on Copy #2+,
// and returns a copy-marked ReceiptPayload stamped with server reprint time and actor.
func (s *SalesService) ReprintReceipt(
	ctx context.Context,
	actor *domain.AuthClaims,
	authSvc *AuthService,
	input domain.ReprintReceiptInput,
) (*domain.ReprintReceiptResult, error) {
	if actor == nil {
		return nil, domain.ErrForbidden
	}
	code := strings.TrimSpace(input.KodePenjualan)
	if code == "" {
		return nil, fmt.Errorf("%w: kode_penjualan is required", domain.ErrInvalidInput)
	}

	existingSale, err := s.salesRepo.GetSaleByCode(ctx, code)
	if err != nil {
		return nil, err
	}

	nextCopyNumber := existingSale.Master.ReprintCount + 1
	printedBy := strings.TrimSpace(actor.UserName)
	if printedBy == "" && actor.UserID > 0 {
		printedBy = fmt.Sprintf("user-%d", actor.UserID)
	}
	if printedBy == "" {
		printedBy = "kasir"
	}

	// Copy #1 diizinkan langsung oleh kasir; Copy #2 ke atas wajib otorisasi PIN Supervisor
	if nextCopyNumber >= 2 {
		pin := strings.TrimSpace(input.SupervisorPIN)
		if pin == "" {
			return nil, fmt.Errorf("%w: pencetakan Copy #%d memerlukan otorisasi PIN Supervisor", domain.ErrForbidden, nextCopyNumber)
		}
		if authSvc != nil {
			pinRes, pinErr := authSvc.VerifySupervisorPIN(ctx, VerifyPINInput{
				PinCode:            pin,
				RequiredPermission: domain.PermCancelTransaction,
			})
			if pinErr != nil || pinRes == nil || !pinRes.Authorized {
				return nil, fmt.Errorf("%w: PIN Supervisor tidak valid atau tidak memiliki hak otorisasi", domain.ErrInvalidPIN)
			}
			if strings.TrimSpace(pinRes.Supervisor.UserName) != "" {
				printedBy = fmt.Sprintf("%s (SPV: %s)", printedBy, strings.TrimSpace(pinRes.Supervisor.UserName))
			}
		}
	}

	count, reprintedAt, err := s.salesRepo.RecordReprint(ctx, code, printedBy)
	if err != nil {
		return nil, err
	}

	receipt, err := s.GetReceipt(ctx, code, input.KodeCabang)
	if err != nil {
		return nil, err
	}

	srcLabel := strings.TrimSpace(input.Source)
	if srcLabel == "" {
		srcLabel = "POS"
	}
	tCopy := reprintedAt
	receipt.IsCopy = true
	receipt.ReprintCount = count
	receipt.ReprintedAt = &tCopy
	receipt.ReprintedBy = printedBy
	receipt.ReprintSource = srcLabel

	return &domain.ReprintReceiptResult{
		Receipt:      receipt,
		ReprintCount: count,
		ReprintedAt:  tCopy,
		ReprintedBy:  printedBy,
		Source:       srcLabel,
	}, nil
}
