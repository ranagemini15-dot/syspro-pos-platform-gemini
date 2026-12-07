package service

import (
	"context"
	"errors"
	"strings"
	"testing"
	"time"

	"syspro-pos/backend/internal/domain"
)

func testIntPtr(v int) *int {
	return &v
}

type mockProductRepo struct {
	products  map[string]domain.Product
	customers map[string]domain.Customer
}

func (m *mockProductRepo) FindByScanCode(_ context.Context, code string, _ string) (*domain.Product, error) {
	for _, p := range m.products {
		if (p.KodeBarcode != nil && *p.KodeBarcode == code) || p.KodeProduk == code {
			cp := p
			return &cp, nil
		}
	}
	return nil, domain.ErrNotFound
}

func (m *mockProductRepo) FindByKodeProdukBatch(_ context.Context, codes []string, _ string) (map[string]domain.Product, error) {
	out := make(map[string]domain.Product, len(codes))
	for _, c := range codes {
		if p, ok := m.products[c]; ok {
			out[c] = p
		}
	}
	return out, nil
}

func (m *mockProductRepo) SearchProducts(_ context.Context, _ string, _ string, _ string, _, _ int) ([]domain.Product, error) {
	return nil, nil
}

func (m *mockProductRepo) SearchCustomers(_ context.Context, _ string, _ int) ([]domain.Customer, error) {
	return nil, nil
}

func (m *mockProductRepo) FindCustomerByCode(_ context.Context, custKode string) (*domain.Customer, error) {
	if c, ok := m.customers[custKode]; ok {
		cp := c
		return &cp, nil
	}
	return nil, domain.ErrNotFound
}

type mockPromoRepo struct {
	rules        []domain.DiscountRule
	benefits     []domain.PromotionBenefit
	voucher      *domain.PromoCodeVoucher
	purchasedQty map[string]map[string]float64
	hasPurchase  map[string]bool
}

func (m *mockPromoRepo) GetCustomerValidPurchasedQty(_ context.Context, custKode string, productCodes []string) (map[string]float64, error) {
	out := make(map[string]float64)
	if byCust, ok := m.purchasedQty[custKode]; ok {
		for _, code := range productCodes {
			if q, ok := byCust[code]; ok {
				out[code] = q
			}
		}
	}
	return out, nil
}

func (m *mockPromoRepo) HasCustomerValidPurchase(_ context.Context, custKode string) (bool, error) {
	if m.hasPurchase != nil {
		return m.hasPurchase[custKode], nil
	}
	return false, nil
}

func (m *mockPromoRepo) FindActiveDiscountRules(_ context.Context, _ time.Time, _, _, _ string) ([]domain.DiscountRule, error) {
	return m.rules, nil
}

func (m *mockPromoRepo) FindActivePromotionBenefits(_ context.Context, _ time.Time, _, _ string) ([]domain.PromotionBenefit, error) {
	return m.benefits, nil
}

func (m *mockPromoRepo) FindActivePromoCodeVoucher(_ context.Context, _ time.Time, promoCode string) (*domain.PromoCodeVoucher, error) {
	if m.voucher != nil && strings.EqualFold(m.voucher.PromotionCode, promoCode) {
		return m.voucher, nil
	}
	return nil, domain.ErrNotFound
}

type spyBroadcaster struct {
	events []string
}

func (s *spyBroadcaster) Broadcast(_ string, eventType string, _ any) error {
	s.events = append(s.events, eventType)
	return nil
}

type mockSalesRepo struct {
	lastSave     domain.SaveSaleParams
	voided       bool
	reprintCount int
}

func (m *mockSalesRepo) CreateFinalSale(_ context.Context, params domain.SaveSaleParams) (*domain.SaleTransaction, error) {
	m.lastSave = params
	return &domain.SaleTransaction{
		Master: domain.SaleMaster{
			KodePenjualan: "PJL-261100001",
			Status:        domain.SaleStatusNormal,
			Total:         params.Subtotal,
			Diskon:        params.TotalDiscount,
			GrandTotal:    params.GrandTotal,
			Uang:          params.Uang,
			Kembalian:     params.Kembalian,
		},
	}, nil
}

func (m *mockSalesRepo) CreateHoldSale(_ context.Context, params domain.SaveSaleParams) (*domain.SaleTransaction, error) {
	return &domain.SaleTransaction{Master: domain.SaleMaster{KodePenjualan: "PJL-261100002", Status: domain.SaleStatusHold}}, nil
}

func (m *mockSalesRepo) ListHeldSales(_ context.Context, _, _ string, _ int) ([]domain.SaleTransaction, error) {
	return nil, nil
}

func (m *mockSalesRepo) VoidSale(_ context.Context, params domain.VoidSaleParams) (*domain.SaleTransaction, *domain.TransactionCancel, error) {
	m.voided = true
	return &domain.SaleTransaction{Master: domain.SaleMaster{KodePenjualan: params.KodePenjualan, Status: domain.SaleStatusVoid}},
		&domain.TransactionCancel{CancelID: 1, KodePenjualan: params.KodePenjualan, Status: "approved"}, nil
}

func (m *mockSalesRepo) GetSaleByCode(_ context.Context, kode string) (*domain.SaleTransaction, error) {
	return &domain.SaleTransaction{Master: domain.SaleMaster{KodePenjualan: kode}}, nil
}

func (m *mockSalesRepo) RecordReprint(_ context.Context, _ string, _ string) (int, time.Time, error) {
	m.reprintCount++
	return m.reprintCount, time.Now(), nil
}

func TestParseScanInput(t *testing.T) {
	qty, code, err := ParseScanInput("5*20004224")
	if err != nil || qty != 5 || code != "20004224" {
		t.Fatalf("expected qty=5 code=20004224, got qty=%v code=%q err=%v", qty, code, err)
	}

	qty, code, err = ParseScanInput("20004224")
	if err != nil || qty != 1 || code != "20004224" {
		t.Fatalf("expected qty=1 code=20004224, got qty=%v code=%q err=%v", qty, code, err)
	}

	if _, _, err := ParseScanInput("0*20004224"); !errors.Is(err, domain.ErrInvalidInput) {
		t.Fatalf("expected ErrInvalidInput for zero multiplier, got %v", err)
	}
}

func TestRepricingEngine_BestPriceBogoUpsellAndOrderIndependence(t *testing.T) {
	prodRepo := &mockProductRepo{
		products: map[string]domain.Product{
			"BK-001": {KodeProduk: "BK-001", NamaProduk: "Buku Algoritma", Harga: 100000, Diskon: 10, KodeBarcode: strPtr("20004224")},
			"BK-002": {KodeProduk: "BK-002", NamaProduk: "Buku Desain", Harga: 50000, Diskon: 0, KodeBarcode: strPtr("20004225")},
		},
		customers: map[string]domain.Customer{
			"MEM-01": {CustomerID: 1, KodeCustomer: "MEM-01", NamaCustomer: "Budi Member", IsMember: true, MembershipActive: true},
		},
	}

	promoRepo := &mockPromoRepo{
		rules: []domain.DiscountRule{
			{
				DiscountID:    1,
				DiscountName:  "Promo Member 25%",
				DiscountType:  "percentage",
				DiscountValue: 25,
				MinQuantity:   1,
				AppliesTo:     "product",
				TargetID:      strPtr("BK-001"),
				CustomerGroup: "member",
				DiscountDay:   "all",
			},
			{
				DiscountID:             2,
				DiscountName:           "BOGO Member Buku Desain",
				DiscountType:           "buy_x_get_y",
				MinQuantity:            2,
				SecondaryDiscountValue: 1,
				AppliesTo:              "product",
				TargetID:               strPtr("BK-002"),
				CustomerGroup:          "member",
				DiscountDay:            "all",
			},
		},
		voucher: &domain.PromoCodeVoucher{
			PromotionID:   99,
			PromotionCode: "HEMAT15K",
			PromotionName: "Voucher 15rb",
			DiscountType:  "fixed",
			DiscountValue: 15000,
			MinPurchase:   100000,
		},
	}

	spy := &spyBroadcaster{}
	engine := NewRepricingEngine(prodRepo, promoRepo, nil, nil, spy)

	// Case 1: Non-member scans BK-001 & BK-002 -> gets member upsell prompts & master 10% on BK-001
	res1, err := engine.Reprice(context.Background(), domain.RepriceCartInput{
		TerminalID: "TERM-01",
		Items: []domain.CartItemInput{
			{KodeProduk: "BK-001", Qty: 1},
			{KodeProduk: "BK-002", Qty: 1},
			{KodeProduk: "BK-002", Qty: 1, IsPromoBonus: true}, // stale bonus line must be stripped!
		},
	})
	if err != nil {
		t.Fatalf("reprice case 1 failed: %v", err)
	}
	if len(res1.Items) != 2 {
		t.Fatalf("expected stale bonus line to be stripped (2 items), got %d", len(res1.Items))
	}
	if res1.GrandTotal != 140000 { // 90,000 + 50,000
		t.Fatalf("expected grand_total 140000, got %.2f", res1.GrandTotal)
	}

	hasMemberBenefitOffer := false
	hasMemberBogoAvailable := false
	for _, up := range res1.UpsellPrompts {
		if up.Type == "MEMBER_BENEFIT_OFFER" && up.KodeProduk == "BK-001" && up.RequiresMember {
			hasMemberBenefitOffer = true
		}
		if up.Type == "MEMBER_BOGO_AVAILABLE" && up.KodeProduk == "BK-002" && up.RequiresMember {
			hasMemberBogoAvailable = true
		}
	}
	if !hasMemberBenefitOffer || !hasMemberBogoAvailable {
		t.Fatalf("expected MEMBER_BENEFIT_OFFER (BK-001) and MEMBER_BOGO_AVAILABLE (BK-002), got %+v", res1.UpsellPrompts)
	}

	// Case 2: Same cart after inputting member MEM-01 (order-independent!) + qty=2 on BK-002 + voucher HEMAT15K
	res2, err := engine.Reprice(context.Background(), domain.RepriceCartInput{
		TerminalID: "TERM-01",
		CustKode:   "MEM-01",
		PromoCode:  "HEMAT15K",
		Items: []domain.CartItemInput{
			{KodeProduk: "BK-001", Qty: 1},
			{KodeProduk: "BK-002", Qty: 2},
		},
	})
	if err != nil {
		t.Fatalf("reprice case 2 failed: %v", err)
	}
	// Best-Price on BK-001 picks 25% (25,000) instead of master 10% (10,000) -> 75,000
	// BK-002 qty=2 -> 100,000 + auto bonus row qty=1 free (50,000 saved)
	// Cart voucher HEMAT15K -> -15,000 => GrandTotal = 160,000
	if len(res2.Items) != 3 || !res2.Items[2].IsPromoBonus || res2.Items[2].Qty != 1 {
		t.Fatalf("expected 3 items with 1 BOGO bonus row, got %+v", res2.Items)
	}
	if res2.GrandTotal != 160000 {
		t.Fatalf("expected grand_total 160000, got %.2f (itemDisc=%.2f, cartDisc=%.2f)", res2.GrandTotal, res2.ItemDiscountTotal, res2.CartDiscountTotal)
	}
	if res2.TotalSaved != 90000 { // 25k + 15k + 50k bonus value
		t.Fatalf("expected total_saved 90000, got %.2f", res2.TotalSaved)
	}
	if len(spy.events) < 2 || spy.events[len(spy.events)-1] != "UPDATE_CART" {
		t.Fatalf("expected UPDATE_CART broadcasts, got %+v", spy.events)
	}
}

func TestQRISService_BuildDynamicQRIS(t *testing.T) {
	// Minimal valid static EMVCo QRIS sample:
	// 00=01, 01=11 (static), 53=360 (IDR), 58=ID, 59=SYSPRO, 60=JAKARTA, 63=0000
	staticRaw := "00020101021153033605802ID5906SYSPRO6007JAKARTA63040000"
	spy := &spyBroadcaster{}
	svc := NewQRISService(spy)

	res, err := svc.BuildDynamicQRIS(QRISGenerateInput{
		StaticQRISRaw: staticRaw,
		Amount:        125000,
		TerminalID:    "TERM-01",
	})
	if err != nil {
		t.Fatalf("BuildDynamicQRIS failed: %v", err)
	}
	if !strings.Contains(res.Payload, "010212") {
		t.Fatalf("expected dynamic tag 01=12 in payload: %s", res.Payload)
	}
	if !strings.Contains(res.Payload, "5406125000") {
		t.Fatalf("expected amount tag 54=125000 in payload: %s", res.Payload)
	}
	bodyWithoutCRC := res.Payload[:len(res.Payload)-4]
	if expectedCRC := ComputeCRC16CCITT([]byte(bodyWithoutCRC)); expectedCRC != res.CRC {
		t.Fatalf("CRC mismatch: got %s want %s", res.CRC, expectedCRC)
	}
	if len(spy.events) != 1 || spy.events[0] != "SHOW_QRIS" {
		t.Fatalf("expected SHOW_QRIS broadcast, got %+v", spy.events)
	}
}

func TestQRISService_BuildDynamicQRIS_InvalidInputs(t *testing.T) {
	svc := NewQRISService(nil)

	if _, err := svc.BuildDynamicQRIS(QRISGenerateInput{
		StaticQRISRaw: "00020101021153033605802ID5906SYSPRO6007JAKARTA63040000",
		Amount:        0,
	}); err == nil {
		t.Fatalf("expected error for zero QRIS amount")
	}

	if _, err := svc.BuildDynamicQRIS(QRISGenerateInput{
		StaticQRISRaw: "",
		Amount:        50000,
	}); err == nil {
		t.Fatalf("expected error for empty static QRIS payload")
	}
}

func TestSalesService_CheckoutAndVoidPermissions(t *testing.T) {
	prodRepo := &mockProductRepo{
		products: map[string]domain.Product{
			"BK-001": {KodeProduk: "BK-001", NamaProduk: "Buku Go", Harga: 50000},
		},
	}
	spy := &spyBroadcaster{}
	repricing := NewRepricingEngine(prodRepo, &mockPromoRepo{}, nil, nil, spy)
	salesRepo := &mockSalesRepo{}
	salesSvc := NewSalesService(salesRepo, nil, nil, repricing, spy)

	cashier := &domain.AuthClaims{
		UserID:      10,
		UserName:    "kasir10",
		Permissions: map[string]bool{domain.PermCancelTransaction: false},
	}

	// Insufficient payment rejected
	_, err := salesSvc.CreateFinalSale(context.Background(), cashier, "idem-1", CreateTransactionInput{
		KodeCabang:    "OUT01",
		PaymentMethod: "cash",
		Uang:          20000,
		Items:         []domain.CartItemInput{{KodeProduk: "BK-001", Qty: 1}},
	})
	if !errors.Is(err, domain.ErrInsufficientPayment) {
		t.Fatalf("expected ErrInsufficientPayment, got %v", err)
	}

	// Sufficient payment succeeds with change and TX_DONE broadcast
	txRes, err := salesSvc.CreateFinalSale(context.Background(), cashier, "idem-2", CreateTransactionInput{
		KodeCabang:    "OUT01",
		TerminalID:    "TERM-01",
		PaymentMethod: "cash",
		Uang:          100000,
		Items:         []domain.CartItemInput{{KodeProduk: "BK-001", Qty: 1}},
	})
	if err != nil {
		t.Fatalf("expected checkout to succeed, got %v", err)
	}
	if txRes.Master.Kembalian != 50000 {
		t.Fatalf("expected kembalian 50000, got %.2f", txRes.Master.Kembalian)
	}

	// Cashier without can_cancel_transaction and without supervisor approved_by cannot void
	_, err = salesSvc.VoidSale(context.Background(), txRes.Master.KodePenjualan, cashier, VoidTransactionInput{
		CancelReason: "Salah input",
	})
	if !errors.Is(err, domain.ErrForbidden) {
		t.Fatalf("expected ErrForbidden on unauthorized void, got %v", err)
	}

	// Void with supervisor approval succeeds
	voidRes, err := salesSvc.VoidSale(context.Background(), txRes.Master.KodePenjualan, cashier, VoidTransactionInput{
		CancelReason: "Salah input",
		ApprovedBy:   "spv01",
	})
	if err != nil || voidRes.Transaction.Master.Status != domain.SaleStatusVoid || !salesRepo.voided {
		t.Fatalf("expected approved void to succeed, got res=%+v err=%v", voidRes, err)
	}
}

func TestRepricingEngine_EmployeeAutoSplitQuotaAndMergeOnWalkIn(t *testing.T) {
	prodRepo := &mockProductRepo{
		products: map[string]domain.Product{
			"BK-EMP": {KodeProduk: "BK-EMP", NamaProduk: "Quran Premium", Harga: 100000, Diskon: 15, KodeBarcode: strPtr("8880001")},
		},
		customers: map[string]domain.Customer{
			"EMP-01": {CustomerID: 10, KodeCustomer: "EMP-01", NamaCustomer: "Andi Karyawan", IsEmployee: true},
		},
	}
	promoRepo := &mockPromoRepo{
		rules: []domain.DiscountRule{
			{
				DiscountID:             10,
				DiscountName:           "Diskon Karyawan Kuota 2 (40%/30%)",
				DiscountType:           "percentage",
				DiscountValue:          40,
				SecondaryDiscountValue: 30,
				MinQuantity:            1,
				MaxQuantity:            testIntPtr(2),
				AppliesTo:              "all",
				IsEmployeeOnly:         true,
				CustomerGroup:          "employee",
				DiscountDay:            "all",
			},
		},
		// Employee already bought 1 valid (non-cancelled) pcs before -> 1 pcs remaining @ 40% quota!
		purchasedQty: map[string]map[string]float64{
			"EMP-01": {"BK-EMP": 1},
		},
		hasPurchase: map[string]bool{"EMP-01": true},
	}

	engine := NewRepricingEngine(prodRepo, promoRepo, nil, nil, nil)

	// Buy 3 pcs as employee with 1 remaining quota -> MUST auto-split into 1 pcs @ 40% and 2 pcs @ 30%
	resSplit, err := engine.Reprice(context.Background(), domain.RepriceCartInput{
		CustKode: "EMP-01",
		Items:    []domain.CartItemInput{{KodeProduk: "BK-EMP", Qty: 3}},
	})
	if err != nil {
		t.Fatalf("employee auto-split reprice failed: %v", err)
	}
	if len(resSplit.Items) != 2 {
		t.Fatalf("expected 2 split rows (1@40%% + 2@30%%), got %d: %+v", len(resSplit.Items), resSplit.Items)
	}
	if resSplit.Items[0].Qty != 1 || resSplit.Items[0].DiskonPersen != 40 || resSplit.Items[0].Total != 60000 {
		t.Fatalf("unexpected tier-1 split row: %+v", resSplit.Items[0])
	}
	if resSplit.Items[1].Qty != 2 || resSplit.Items[1].DiskonPersen != 30 || resSplit.Items[1].Total != 140000 || !resSplit.Items[1].IsSplitLine {
		t.Fatalf("unexpected tier-2 split row: %+v", resSplit.Items[1])
	}
	if resSplit.GrandTotal != 200000 {
		t.Fatalf("expected grand_total 200000, got %.2f", resSplit.GrandTotal)
	}
	hasQuotaAlert := false
	for _, a := range resSplit.Alerts {
		if a.Type == "EMPLOYEE_QUOTA" {
			hasQuotaAlert = true
		}
	}
	if !hasQuotaAlert {
		t.Fatalf("expected EMPLOYEE_QUOTA alert, got %+v", resSplit.Alerts)
	}

	// Switch customer back to Umum (0.00.0000) passing the 2 previously split rows -> MUST merge back to 1 row (qty=3) and keep base_diskon 15%!
	resMerged, err := engine.Reprice(context.Background(), domain.RepriceCartInput{
		CustKode: "0.00.0000",
		Items: []domain.CartItemInput{
			{KodeProduk: "BK-EMP", Qty: 1},
			{KodeProduk: "BK-EMP", Qty: 2, IsSplitLine: true},
		},
	})
	if err != nil {
		t.Fatalf("walk-in merge reprice failed: %v", err)
	}
	if len(resMerged.Items) != 1 || resMerged.Items[0].Qty != 3 || resMerged.Items[0].DiskonPersen != 15 || resMerged.GrandTotal != 255000 {
		t.Fatalf("expected 1 merged row qty=3 preserving master 15%% discount (255000), got %+v", resMerged.Items)
	}
}

func TestRepricingEngine_EmployeeNoHardcodedFallbackWhenRuleInactive(t *testing.T) {
	prodRepo := &mockProductRepo{
		products: map[string]domain.Product{
			"BK-EMP": {KodeProduk: "BK-EMP", NamaProduk: "Quran Premium", Harga: 100000, Diskon: 15, KodeBarcode: strPtr("8880001")},
		},
		customers: map[string]domain.Customer{
			"EMP-01": {CustomerID: 10, KodeCustomer: "EMP-01", NamaCustomer: "Andi Karyawan", IsEmployee: true},
		},
	}
	// Tidak ada rule karyawan aktif di t_discount_rules -> tidak boleh ada hardcoded 40%/30%
	engine := NewRepricingEngine(prodRepo, &mockPromoRepo{}, nil, nil, nil)

	res, err := engine.Reprice(context.Background(), domain.RepriceCartInput{
		CustKode: "EMP-01",
		Items:    []domain.CartItemInput{{KodeProduk: "BK-EMP", Qty: 3}},
	})
	if err != nil {
		t.Fatalf("reprice failed: %v", err)
	}
	if len(res.Items) != 1 || res.Items[0].DiskonPersen != 15 || res.Items[0].DiscountSource != "MASTER_PRODUCT" || res.GrandTotal != 255000 {
		t.Fatalf("expected clean fallback to MASTER_PRODUCT 15%% (255000), got %+v", res.Items)
	}
}

func TestRepricingEngine_CrossSellProductA_DiscountProductB_And_MemberExtraDiscount(t *testing.T) {
	prodBName := "Buku Pendamping B"
	prodBCode := "BK-B"
	memName := "Silver"
	memID := int64(1)

	prodRepo := &mockProductRepo{
		products: map[string]domain.Product{
			"BK-A": {KodeProduk: "BK-A", NamaProduk: "Al-Quran Utama A", Harga: 200000, Diskon: 0, StatusAktif: "Y"},
			"BK-B": {KodeProduk: "BK-B", NamaProduk: prodBName, Harga: 100000, Diskon: 0, StatusAktif: "Y"},
		},
		customers: map[string]domain.Customer{
			"CST-MEM": {
				CustomerID:         50,
				KodeCustomer:       "CST-MEM",
				NamaCustomer:       "Ibu Siti Member",
				IsMember:           true,
				MembershipID:       &memID,
				MembershipName:     &memName,
				MembershipActive:   true,
				MembershipDiscount: 5,
			},
		},
	}

	promoRepo := &mockPromoRepo{
		benefits: []domain.PromotionBenefit{
			// 1. Cross-sell: Buy BK-A -> BK-B gets 30% off!
			{
				PromotionID:        101,
				PromotionName:      "Promo Paket Beli A Diskon B",
				PromotionTypeID:    4,
				PromotionTypeName:  "Cross-Sell / Bundle",
				BenefitID:          1,
				BenefitType:        "discount",
				DiscountPercentage: 30,
				BogoProductID:      &prodBCode,
				BogoProductName:    &prodBName,
				LinkedProductIDs:   []string{"BK-A"},
			},
			// 2. Standalone Product Promo on BK-A (10% off for everyone)
			{
				PromotionID:        102,
				PromotionName:      "Promo Reguler Produk A",
				PromotionTypeID:    1,
				PromotionTypeName:  "Promo Produk",
				BenefitID:          2,
				BenefitType:        "discount",
				DiscountPercentage: 10,
				LinkedProductIDs:   []string{"BK-A"},
			},
			// 3. Member Extra Benefit on BK-A (+10% extra discount for Members!)
			{
				PromotionID:        103,
				PromotionName:      "Tambahan Diskon Member A",
				PromotionTypeID:    2,
				PromotionTypeName:  "Benefit Member",
				BenefitID:          3,
				BenefitType:        "discount",
				DiscountPercentage: 10,
				LinkedProductIDs:   []string{"BK-A"},
				LinkedCustomerIDs:  []string{"MEMBER"},
			},
		},
	}

	engine := NewRepricingEngine(prodRepo, promoRepo, nil, nil, nil)

	// Case 1: Walk-in customer buys only BK-A -> gets 10% product promo + Cross-Sell Popup for BK-B + Member Benefit Popup!
	resWalkIn, err := engine.Reprice(context.Background(), domain.RepriceCartInput{
		Items: []domain.CartItemInput{{KodeProduk: "BK-A", Qty: 1}},
	})
	if err != nil {
		t.Fatalf("walk-in reprice failed: %v", err)
	}
	if resWalkIn.GrandTotal != 180000 {
		t.Fatalf("expected walk-in grand total 180000 (10%% off 200k), got %.2f", resWalkIn.GrandTotal)
	}
	hasCrossSellPopup := false
	hasMemberPopup := false
	for _, up := range resWalkIn.UpsellPrompts {
		if up.Type == "CROSS_SELL_OFFER" && up.KodeProduk == "BK-B" {
			hasCrossSellPopup = true
		}
		if up.Type == "MEMBER_BENEFIT_OFFER" && up.RequiresMember {
			hasMemberPopup = true
		}
	}
	if !hasCrossSellPopup {
		t.Fatalf("expected CROSS_SELL_OFFER prompt for BK-B, got %+v", resWalkIn.UpsellPrompts)
	}
	if !hasMemberPopup {
		t.Fatalf("expected MEMBER_BENEFIT_OFFER prompt for non-member, got %+v", resWalkIn.UpsellPrompts)
	}

	// Case 2: Member buys BK-B FIRST, then BK-A (order-independent!):
	// - BK-A: 200k - 10% (20k) = 180k, then +10% Member Extra Discount on remaining 180k (18k) -> 162k!
	// - BK-B: 100k - 30% Cross-Sell (30k) = 70k, then +5% Silver tier on remaining 70k (3.5k) -> 66.5k!
	resMember, err := engine.Reprice(context.Background(), domain.RepriceCartInput{
		CustKode: "CST-MEM",
		Items: []domain.CartItemInput{
			{KodeProduk: "BK-B", Qty: 1},
			{KodeProduk: "BK-A", Qty: 1},
		},
	})
	if err != nil {
		t.Fatalf("member cross-sell reprice failed: %v", err)
	}
	if resMember.Items[0].KodeProduk != "BK-B" || resMember.Items[0].Total != 66500 {
		t.Fatalf("expected BK-B net total 66500 (30%% cross-sell + 5%% Silver), got %+v", resMember.Items[0])
	}
	if resMember.Items[1].KodeProduk != "BK-A" || resMember.Items[1].Total != 162000 {
		t.Fatalf("expected BK-A net total 162000 (10%% promo + 10%% member extra), got %+v", resMember.Items[1])
	}
	if resMember.GrandTotal != 228500 {
		t.Fatalf("expected grand total 228500, got %.2f", resMember.GrandTotal)
	}
}

func TestRepricingEngine_EmployeeOnlyRegularAndMultiTargetRules(t *testing.T) {
	catAnak := "Buku Anak & Edukasi"
	catIslami := "Buku Islami & Referensi"
	catAlquran := "Al-Quran"
	empCust := domain.Customer{
		CustomerID:   99,
		KodeCustomer: "EMP-001",
		NamaCustomer: "Budi Karyawan",
		IsEmployee:   true,
	}

	prodRepo := &mockProductRepo{
		customers: map[string]domain.Customer{empCust.KodeCustomer: empCust},
		products: map[string]domain.Product{
			"REG-ANAK": {
				KodeProduk:          "REG-ANAK",
				NamaProduk:          "Buku Anak Regular",
				Category:            &catAnak,
				StockClassification: domain.StockClassRegular,
				Harga:               100000,
			},
			"FAST-ANAK": {
				KodeProduk:          "FAST-ANAK",
				NamaProduk:          "Buku Anak Fast Moving",
				Category:            &catAnak,
				StockClassification: domain.StockClassFastMoving,
				Harga:               100000,
			},
			"SLOW-ISLAMI": {
				KodeProduk:          "SLOW-ISLAMI",
				NamaProduk:          "Buku Islami Slow Moving",
				Category:            &catIslami,
				StockClassification: domain.StockClassSlowMoving,
				Harga:               100000,
			},
			"REG-QURAN": {
				KodeProduk:          "REG-QURAN",
				NamaProduk:          "Al-Quran Regular",
				Category:            &catAlquran,
				StockClassification: domain.StockClassRegular,
				Harga:               100000,
			},
		},
	}

	// 1) Employee 40%/30% rule strictly for REGULAR classification only!
	empRule := domain.DiscountRule{
		DiscountID:             3,
		DiscountName:           "Diskon Karyawan 40%/30% (Regular Only)",
		DiscountType:           "percentage",
		DiscountValue:          40,
		SecondaryDiscountValue: 30,
		MaxQuantity:            testIntPtr(2),
		AppliesTo:              "classification",
		TargetClassifications:  []string{"REGULAR"},
		IsEmployeeOnly:         true,
		CustomerGroup:          "employee",
		Priority:               1,
		IsActive:               true,
		Tier2TriggerType:       "qty_history_quota",
		Tier2TriggerValue:      2,
		Tier2ApplyMode:         "slab",
	}

	engineEmp := NewRepricingEngine(prodRepo, &mockPromoRepo{rules: []domain.DiscountRule{empRule}}, nil, nil, nil)
	resEmp, err := engineEmp.Reprice(context.Background(), domain.RepriceCartInput{
		CustKode: "EMP-001",
		Items: []domain.CartItemInput{
			{KodeProduk: "REG-ANAK", Qty: 3},   // 2 @ 40% (120k) + 1 @ 30% (70k) = 190k
			{KodeProduk: "FAST-ANAK", Qty: 1},  // FAST_MOVING -> 0% discount = 100k
			{KodeProduk: "SLOW-ISLAMI", Qty: 1}, // SLOW_MOVING -> 0% discount = 100k
		},
	})
	if err != nil {
		t.Fatalf("employee reprice failed: %v", err)
	}
	if resEmp.Items[0].Total != 120000 || resEmp.Items[1].Total != 70000 {
		t.Fatalf("expected REGULAR employee split 120000 + 70000, got %+v and %+v", resEmp.Items[0], resEmp.Items[1])
	}
	if resEmp.Items[2].KodeProduk != "FAST-ANAK" || resEmp.Items[2].DiskonAngka != 0 || resEmp.Items[2].Total != 100000 {
		t.Fatalf("expected FAST_MOVING employee item to get 0%% discount, got %+v", resEmp.Items[2])
	}
	if resEmp.Items[3].KodeProduk != "SLOW-ISLAMI" || resEmp.Items[3].DiskonAngka != 0 || resEmp.Items[3].Total != 100000 {
		t.Fatalf("expected SLOW_MOVING employee item to get 0%% discount, got %+v", resEmp.Items[3])
	}

	// 2) Multi-category, classification_category (AND), and multi-product rules for general customer
	multiRules := []domain.DiscountRule{
		{
			DiscountID:            11,
			DiscountName:          "Promo Multi-Kategori (Anak + Islami) 10%",
			DiscountType:          "percentage",
			DiscountValue:         10,
			AppliesTo:             "category",
			TargetCategories:      []string{"Buku Anak & Edukasi", "Buku Islami & Referensi"},
			CustomerGroup:         "all",
			Priority:              5,
			IsActive:              true,
		},
		{
			DiscountID:            12,
			DiscountName:          "Promo Regular + Buku Anak 20%",
			DiscountType:          "percentage",
			DiscountValue:         20,
			AppliesTo:             "classification_category",
			TargetClassifications: []string{"REGULAR"},
			TargetCategories:      []string{"Buku Anak & Edukasi"},
			CustomerGroup:         "all",
			Priority:              2,
			IsActive:              true,
		},
		{
			DiscountID:         13,
			DiscountName:       "Promo Multi Produk Pilihan 25%",
			DiscountType:       "percentage",
			DiscountValue:      25,
			AppliesTo:          "product",
			TargetProductCodes: []string{"SLOW-ISLAMI", "REG-QURAN"},
			CustomerGroup:      "all",
			Priority:           1,
			IsActive:           true,
		},
	}

	engineMulti := NewRepricingEngine(prodRepo, &mockPromoRepo{rules: multiRules}, nil, nil, nil)
	resMulti, err := engineMulti.Reprice(context.Background(), domain.RepriceCartInput{
		Items: []domain.CartItemInput{
			{KodeProduk: "REG-ANAK", Qty: 1},    // matches rule 12 (20%) & 11 (10%) -> best 20% = 80k
			{KodeProduk: "FAST-ANAK", Qty: 1},   // does NOT match rule 12 (FAST_MOVING), matches rule 11 (10%) -> 90k
			{KodeProduk: "SLOW-ISLAMI", Qty: 1}, // matches rule 13 (25%) & 11 (10%) -> best 25% = 75k
			{KodeProduk: "REG-QURAN", Qty: 1},   // matches rule 13 (25%) -> 75k
		},
	})
	if err != nil {
		t.Fatalf("multi-target reprice failed: %v", err)
	}
	if resMulti.Items[0].Total != 80000 {
		t.Fatalf("expected REG-ANAK total 80000 (20%% classification_category), got %+v", resMulti.Items[0])
	}
	if resMulti.Items[1].Total != 90000 {
		t.Fatalf("expected FAST-ANAK total 90000 (10%% multi-category only), got %+v", resMulti.Items[1])
	}
	if resMulti.Items[2].Total != 75000 {
		t.Fatalf("expected SLOW-ISLAMI total 75000 (25%% multi-product), got %+v", resMulti.Items[2])
	}
	if resMulti.Items[3].Total != 75000 {
		t.Fatalf("expected REG-QURAN total 75000 (25%% multi-product), got %+v", resMulti.Items[3])
	}
}
