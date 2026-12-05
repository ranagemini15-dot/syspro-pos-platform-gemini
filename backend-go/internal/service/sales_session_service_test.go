package service

import (
	"context"
	"errors"
	"strconv"
	"testing"

	"syspro-pos/backend/internal/domain"
)

type stubOutletRepo struct {
	domain.OutletRepository
	outlet *domain.Outlet
	err    error
}

func (s *stubOutletRepo) FindByCodeOrID(_ context.Context, _ string, _ *int64) (*domain.Outlet, error) {
	if s.err != nil {
		return nil, s.err
	}
	if s.outlet == nil {
		return nil, domain.ErrNotFound
	}
	return s.outlet, nil
}

type stubSessionRepo struct {
	domain.SessionRepository
	activeSession *domain.CashierSession
	findErr       error

	openedModal        float64
	closedSessionID    int64
	closedCanOverride  bool
	closedPhysicalCash float64

	cfSessionID int64
	cfJenis     string
	cfJumlah    float64
}

func (s *stubSessionRepo) FindActiveSession(_ context.Context, _ int64, _ string) (*domain.CashierSession, error) {
	if s.findErr != nil {
		return nil, s.findErr
	}
	if s.activeSession == nil {
		return nil, domain.ErrNotFound
	}
	return s.activeSession, nil
}

func (s *stubSessionRepo) OpenSession(_ context.Context, userID int64, kodeCabang string, modalAwal float64) (*domain.CashierSession, error) {
	s.openedModal = modalAwal
	return &domain.CashierSession{
		IDSesi:     101,
		UserID:     strconv.FormatInt(userID, 10),
		KodeCabang: kodeCabang,
		ModalAwal:  modalAwal,
	}, nil
}

func (s *stubSessionRepo) CloseSession(_ context.Context, sessionID int64, _ int64, _ string, canOverrideOwner bool, totalUangFisik float64) (*domain.CloseSessionResult, error) {
	s.closedSessionID = sessionID
	s.closedCanOverride = canOverrideOwner
	s.closedPhysicalCash = totalUangFisik
	return &domain.CloseSessionResult{}, nil
}

func (s *stubSessionRepo) RecordCashFlow(_ context.Context, sessionID int64, _ string, jenis, _ string, jumlah float64, _ string) (*domain.ShiftCashFlowRow, error) {
	s.cfSessionID = sessionID
	s.cfJenis = jenis
	s.cfJumlah = jumlah
	return &domain.ShiftCashFlowRow{}, nil
}

func (s *stubSessionRepo) GetShiftSummary(_ context.Context, session *domain.CashierSession) (*domain.ShiftSummaryResult, error) {
	return &domain.ShiftSummaryResult{
		Session:          session,
		ExpectedCash:     session.ModalAwal + session.TotalPenjualanSistem,
		PaymentBreakdown: []domain.ShiftPaymentSummary{},
		CashFlows:        []domain.ShiftCashFlowRow{},
	}, nil
}

func TestSalesService_SingleCashLegUnderpaymentMustFail(t *testing.T) {
	prodRepo := &mockProductRepo{
		products: map[string]domain.Product{
			"BK-001": {KodeProduk: "BK-001", NamaProduk: "Al-Quran A5", Harga: 50000},
		},
	}
	repricing := NewRepricingEngine(prodRepo, &mockPromoRepo{}, nil, nil, nil)
	salesRepo := &mockSalesRepo{}
	svc := NewSalesService(salesRepo, nil, nil, repricing, nil)
	cashier := &domain.AuthClaims{UserID: 2, UserName: "kasir02"}

	// Uang=0 dan single cash payment leg hanya Rp 20.000 untuk tagihan Rp 50.000 WAJIB ditolak
	_, err := svc.CreateFinalSale(context.Background(), cashier, "idem-underpay-leg", CreateTransactionInput{
		KodeCabang:    "OUT01",
		PaymentMethod: "cash",
		Uang:          0,
		Items:         []domain.CartItemInput{{KodeProduk: "BK-001", Qty: 1}},
		Payments:      []domain.SalePaymentInput{{PaymentMethod: "cash", Amount: 20000}},
	})
	if !errors.Is(err, domain.ErrInsufficientPayment) {
		t.Fatalf("expected ErrInsufficientPayment for underpaid single cash leg, got %v", err)
	}

	// Leg pembayaran negatif/nol WAJIB ditolak
	_, err = svc.CreateFinalSale(context.Background(), cashier, "idem-neg-leg", CreateTransactionInput{
		KodeCabang:    "OUT01",
		PaymentMethod: "cash",
		Uang:          50000,
		Items:         []domain.CartItemInput{{KodeProduk: "BK-001", Qty: 1}},
		Payments:      []domain.SalePaymentInput{{PaymentMethod: "qris", Amount: -10000}, {PaymentMethod: "cash", Amount: 60000}},
	})
	if !errors.Is(err, domain.ErrInvalidInput) {
		t.Fatalf("expected ErrInvalidInput for negative payment leg, got %v", err)
	}

	// Single cash leg Rp 100.000 untuk tagihan Rp 50.000: lolos, kembalian Rp 50.000, settlement leg tersimpan Rp 50.000
	res, err := svc.CreateFinalSale(context.Background(), cashier, "idem-ok-leg", CreateTransactionInput{
		KodeCabang:    "OUT01",
		PaymentMethod: "cash",
		Uang:          0,
		Items:         []domain.CartItemInput{{KodeProduk: "BK-001", Qty: 1}},
		Payments:      []domain.SalePaymentInput{{PaymentMethod: "cash", Amount: 100000}},
	})
	if err != nil {
		t.Fatalf("expected valid cash leg checkout to succeed, got %v", err)
	}
	if res.Master.Kembalian != 50000 {
		t.Fatalf("expected kembalian 50000, got %.2f", res.Master.Kembalian)
	}
	if len(salesRepo.lastSave.Payments) != 1 || salesRepo.lastSave.Payments[0].Amount != 50000 {
		t.Fatalf("expected saved single cash leg amount normalized to 50000, got %+v", salesRepo.lastSave.Payments)
	}
}

func TestSalesService_DeduksiRequiresVerifiedEmployeeFromDB(t *testing.T) {
	prodRepo := &mockProductRepo{
		products: map[string]domain.Product{
			"BK-001": {KodeProduk: "BK-001", NamaProduk: "Al-Quran A5", Harga: 75000},
		},
		customers: map[string]domain.Customer{
			"CUST-REG": {CustomerID: 1, KodeCustomer: "CUST-REG", NamaCustomer: "Pembeli Umum", IsEmployee: false},
			"EMP-99":   {CustomerID: 99, KodeCustomer: "EMP-99", NamaCustomer: "Rina Staff", IsEmployee: true},
		},
	}
	repricing := NewRepricingEngine(prodRepo, &mockPromoRepo{}, nil, nil, nil)
	salesRepo := &mockSalesRepo{}
	svc := NewSalesService(salesRepo, nil, nil, repricing, nil)
	cashier := &domain.AuthClaims{UserID: 2, UserName: "kasir02"}

	// Spoofed IsEmployee=true pada pelanggan non-karyawan WAJIB ditolak
	_, err := svc.CreateFinalSale(context.Background(), cashier, "idem-deduksi-spoof", CreateTransactionInput{
		KodeCabang:    "OUT01",
		CustKode:      "CUST-REG",
		IsEmployee:    true,
		PaymentMethod: "deduksi",
		Uang:          75000,
		Items:         []domain.CartItemInput{{KodeProduk: "BK-001", Qty: 1}},
	})
	if !errors.Is(err, domain.ErrInvalidInput) {
		t.Fatalf("expected ErrInvalidInput when non-employee spoofs Deduksi, got %v", err)
	}

	// Karyawan terverifikasi di DB berhasil, tanpa kembalian tunai
	res, err := svc.CreateFinalSale(context.Background(), cashier, "idem-deduksi-ok", CreateTransactionInput{
		KodeCabang:    "OUT01",
		CustKode:      "EMP-99",
		PaymentMethod: "deduksi",
		Uang:          100000,
		Items:         []domain.CartItemInput{{KodeProduk: "BK-001", Qty: 1}},
	})
	if err != nil {
		t.Fatalf("expected verified employee Deduksi to succeed, got %v", err)
	}
	if res.Master.GrandTotal != 75000 || res.Master.Uang != 75000 || res.Master.Kembalian != 0 {
		t.Fatalf("expected pure deduksi exact total=75000 uang=75000 kembalian=0, got %+v", res.Master)
	}
}

func TestSalesService_LoyaltyRedeemSplitPaymentAndEventPIC(t *testing.T) {
	prodRepo := &mockProductRepo{
		products: map[string]domain.Product{
			"BK-001": {KodeProduk: "BK-001", NamaProduk: "Buku Sirah", Harga: 100000},
		},
		customers: map[string]domain.Customer{
			"MEM-01": {
				CustomerID:       12,
				KodeCustomer:     "MEM-01",
				NamaCustomer:     "Ahmad Member",
				IsMember:         true,
				MembershipActive: true,
				TotalPoints:      100,   // Rp 10.000
				CashbackBalance:  15000, // Rp 15.000
			},
		},
	}
	repricing := NewRepricingEngine(prodRepo, &mockPromoRepo{}, nil, nil, nil)
	salesRepo := &mockSalesRepo{}
	svc := NewSalesService(salesRepo, nil, nil, repricing, nil)
	cashier := &domain.AuthClaims{UserID: 5, UserName: "kasir05"}

	// Poin melebihi saldo WAJIB ditolak
	_, err := svc.CreateFinalSale(context.Background(), cashier, "idem-pts-fail", CreateTransactionInput{
		KodeCabang:    "OUT01",
		CustKode:      "MEM-01",
		RedeemPoints:  200,
		PaymentMethod: "qris",
		Uang:          100000,
		Items:         []domain.CartItemInput{{KodeProduk: "BK-001", Qty: 1}},
	})
	if !errors.Is(err, domain.ErrInvalidInput) {
		t.Fatalf("expected ErrInvalidInput for excessive points redeem, got %v", err)
	}

	// Redeem 50 poin (Rp 5.000) + Cashback Rp 10.000 => GrandTotal Rp 85.000
	// Split payment QRIS Rp 50.000 + Cash Rp 40.000 => TotalPaid Rp 90.000, Kembalian Rp 5.000
	picID := int64(42)
	res, err := svc.CreateFinalSale(context.Background(), cashier, "idem-split-event", CreateTransactionInput{
		KodeCabang:     "OUT01",
		EventCode:      "EVT-WQ-S1",
		PicEventID:     &picID,
		CustKode:       "MEM-01",
		RedeemPoints:   50,
		RedeemCashback: 10000,
		Items:          []domain.CartItemInput{{KodeProduk: "BK-001", Qty: 1}},
		Payments: []domain.SalePaymentInput{
			{PaymentMethod: "qris", Amount: 50000},
			{PaymentMethod: "cash", Amount: 40000},
		},
	})
	if err != nil {
		t.Fatalf("expected split + loyalty + event checkout to succeed, got %v", err)
	}
	if res.Master.GrandTotal != 85000 || res.Master.Kembalian != 5000 {
		t.Fatalf("expected grand_total=85000 kembalian=5000, got %+v", res.Master)
	}
	// Split payment cash leg harus disimpan sebagai kas bersih masuk laci (40.000 - 5.000 = 35.000)
	if len(salesRepo.lastSave.Payments) != 2 || salesRepo.lastSave.Payments[1].Amount != 35000 {
		t.Fatalf("expected net split cash leg amount=35000, got %+v", salesRepo.lastSave.Payments)
	}
	if salesRepo.lastSave.EventCode != "EVT-WQ-S1" || salesRepo.lastSave.PicEventID == nil || *salesRepo.lastSave.PicEventID != 42 {
		t.Fatalf("expected EventCode=EVT-WQ-S1 and PicEventID=42 forwarded, got code=%q pic=%v", salesRepo.lastSave.EventCode, salesRepo.lastSave.PicEventID)
	}
	if salesRepo.lastSave.IdempotencyKey != "idem-split-event" {
		t.Fatalf("expected idempotency key forwarded, got %q", salesRepo.lastSave.IdempotencyKey)
	}
}

func TestSessionService_GuardOpenCloseAndCashFlowValidation(t *testing.T) {
	outletRepo := &stubOutletRepo{
		outlet: &domain.Outlet{OutletCode: "OUT01", UseSesiKasir: true},
	}
	sessionRepo := &stubSessionRepo{}
	svc := NewSessionService(sessionRepo, outletRepo)

	// 1. Outlet dengan use_sesi_kasir=true tanpa sesi aktif -> MustOpenSession=true
	info, err := svc.GetActiveSession(context.Background(), 7, "OUT01", nil)
	if err != nil {
		t.Fatalf("GetActiveSession failed: %v", err)
	}
	if !info.UseSesiKasir || !info.MustOpenSession || info.HasActiveSession {
		t.Fatalf("expected MustOpenSession=true HasActiveSession=false, got %+v", info)
	}

	// 2. Modal awal negatif ditolak
	if _, err := svc.OpenSession(context.Background(), 7, OpenSessionInput{KodeCabang: "OUT01", ModalAwal: -1000}); !errors.Is(err, domain.ErrInvalidInput) {
		t.Fatalf("expected ErrInvalidInput for negative modal_awal, got %v", err)
	}

	// 3. Buka sesi valid
	opened, err := svc.OpenSession(context.Background(), 7, OpenSessionInput{KodeCabang: "OUT01", ModalAwal: 200000})
	if err != nil || opened.IDSesi != 101 {
		t.Fatalf("expected session 101 opened, got %+v err=%v", opened, err)
	}
	sessionRepo.activeSession = opened

	// 4. RecordCashFlow: jenis invalid & nominal <= 0 wajib ditolak
	if _, err := svc.RecordCashFlow(context.Background(), 7, ShiftCashFlowInput{
		KodeCabang:     "OUT01",
		JenisTransaksi: "TRANSFER",
		Jumlah:         10000,
	}); !errors.Is(err, domain.ErrInvalidInput) {
		t.Fatalf("expected ErrInvalidInput for invalid jenis_transaksi, got %v", err)
	}
	if _, err := svc.RecordCashFlow(context.Background(), 7, ShiftCashFlowInput{
		KodeCabang:     "OUT01",
		JenisTransaksi: "KELUAR",
		Jumlah:         0,
	}); !errors.Is(err, domain.ErrInvalidInput) {
		t.Fatalf("expected ErrInvalidInput for zero cash flow amount, got %v", err)
	}
	if _, err := svc.RecordCashFlow(context.Background(), 7, ShiftCashFlowInput{
		KodeCabang:     "OUT01",
		JenisTransaksi: "keluar",
		Kategori:       "Operasional",
		Jumlah:         25000,
	}); err != nil || sessionRepo.cfJenis != "KELUAR" || sessionRepo.cfSessionID != 101 {
		t.Fatalf("expected normalized KELUAR cashflow on session 101, got jenis=%q id=%d err=%v", sessionRepo.cfJenis, sessionRepo.cfSessionID, err)
	}

	// 5. CloseSession: resolve via kode_cabang saat id_sesi=0 & cek hak override
	cashier := &domain.AuthClaims{UserID: 7, UserName: "kasir07", IsSuperAdmin: false}
	if _, err := svc.CloseSession(context.Background(), 0, cashier, CloseSessionInput{
		KodeCabang:     "OUT01",
		TotalUangFisik: 350000,
	}); err != nil {
		t.Fatalf("CloseSession failed: %v", err)
	}
	if sessionRepo.closedSessionID != 101 || sessionRepo.closedCanOverride || sessionRepo.closedPhysicalCash != 350000 {
		t.Fatalf("unexpected close session call: id=%d override=%v cash=%.2f", sessionRepo.closedSessionID, sessionRepo.closedCanOverride, sessionRepo.closedPhysicalCash)
	}

	// 6. CloseSession oleh SuperAdmin mengaktifkan canOverrideOwner=true
	admin := &domain.AuthClaims{UserID: 1, UserName: "dev99", IsSuperAdmin: true}
	if _, err := svc.CloseSession(context.Background(), 101, admin, CloseSessionInput{
		TotalUangFisik: 350000,
	}); err != nil || !sessionRepo.closedCanOverride {
		t.Fatalf("expected SuperAdmin override=true, got override=%v err=%v", sessionRepo.closedCanOverride, err)
	}
}
