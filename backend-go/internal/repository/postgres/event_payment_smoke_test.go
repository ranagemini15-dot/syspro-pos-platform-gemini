package postgres

import (
	"context"
	"fmt"
	"os"
	"strings"
	"testing"

	"github.com/jackc/pgx/v5/pgxpool"
)

func loadEnvFileForTest(path string) map[string]string {
	b, _ := os.ReadFile(path)
	m := map[string]string{}
	for _, line := range strings.Split(string(b), "\n") {
		line = strings.TrimSpace(line)
		if line == "" || strings.HasPrefix(line, "#") {
			continue
		}
		if k, v, ok := strings.Cut(line, "="); ok {
			m[strings.TrimSpace(k)] = strings.Trim(strings.TrimSpace(v), `"'`)
		}
	}
	return m
}

func TestEventPublicBookingStatusLiveSmoke(t *testing.T) {
	envFile := strings.TrimSpace(os.Getenv("LIVE_SMOKE_ENV"))
	if envFile == "" {
		t.Skip("set LIVE_SMOKE_ENV=.env or .env.production.example to run live DB smoke test")
	}
	env := loadEnvFileForTest(envFile)
	dsn := fmt.Sprintf("postgres://%s:%s@%s:%s/%s?sslmode=%s",
		env["DB_USER"], env["DB_PASSWORD"], env["DB_HOST"], env["DB_PORT"], env["DB_NAME"], env["DB_SSLMODE"])
	ctx := context.Background()
	pool, err := pgxpool.New(ctx, dsn)
	if err != nil {
		t.Fatalf("connect: %v", err)
	}
	defer pool.Close()

	repo := NewBackofficeRepository(pool, nil)

	for _, code := range []string{"WQ-20261218-SEED03", "EVT-261200004"} {
		res, err := repo.GetPublicBookingStatus(ctx, code)
		if err != nil {
			t.Fatalf("GetPublicBookingStatus(%s) failed: %v", code, err)
		}
		if res.BookingCode == "" {
			t.Fatalf("empty booking_code for %s", code)
		}
		if len(res.BankAccounts) == 0 {
			t.Fatalf("expected >= 1 bank account on %s, got 0", code)
		}
		t.Logf("OK %s -> status=%s pay=%s est=%.0f banks=%d (%s %s)",
			res.BookingCode, res.ApprovalStatus, res.PaymentStatus, res.EstimatedPackageTotal,
			len(res.BankAccounts), res.BankAccounts[0].BankName, res.BankAccounts[0].BankAccountNumber)
	}

	cal, err := repo.ListEventCalendar(ctx, "2026-12", "", "", 0)
	if err != nil {
		t.Fatalf("ListEventCalendar failed: %v", err)
	}
	t.Logf("OK ListEventCalendar(2026-12) -> %d items", len(cal))

	confs, err := repo.ListEventPaymentConfirmations(ctx, "", 0)
	if err != nil {
		t.Fatalf("ListEventPaymentConfirmations failed: %v", err)
	}
	t.Logf("OK ListEventPaymentConfirmations -> %d items", len(confs))

	pkgs, err := repo.ListEventPackages(ctx, 1, "WISATA_QURAN", false)
	if err != nil {
		t.Fatalf("ListEventPackages failed: %v", err)
	}
	t.Logf("OK ListEventPackages -> %d items", len(pkgs))

	bundles, err := repo.ListPaketBundling(ctx)
	if err != nil {
		t.Fatalf("ListPaketBundling failed: %v", err)
	}
	for _, b := range bundles {
		capVal := -1
		if b.AvailablePackStock != nil {
			capVal = *b.AvailablePackStock
		}
		t.Logf("OK Bundle %s (%s) | barcode=%s synced=%v harga=%.0f normal=%.0f hpp=%.0f stock_cap=%d items=%d",
			b.KodePaket, b.NamaPaket, b.KodeBarcode, b.SyncedToProduk, b.HargaPaket, b.TotalHargaNormal, b.TotalHPP, capVal, len(b.Items))
	}

	// SCM full list & detail smoke checks (IR, PO, GRN, Transfer, Settlement)
	irs, err := repo.ListInventoryRequests(ctx, "ALL", "ALL", nil, "")
	if err != nil {
		t.Fatalf("ListInventoryRequests failed: %v", err)
	}
	pos, err := repo.ListPurchaseOrders(ctx, "ALL", nil, nil, "")
	if err != nil {
		t.Fatalf("ListPurchaseOrders failed: %v", err)
	}
	grns, err := repo.ListGoodsReceipts(ctx, nil, nil, "", "")
	if err != nil {
		t.Fatalf("ListGoodsReceipts failed: %v", err)
	}
	trs, err := repo.ListStockTransfers(ctx, "ALL", "ALL", nil, nil, "")
	if err != nil {
		t.Fatalf("ListStockTransfers failed: %v", err)
	}
	stts, err := repo.ListSupplierSettlements(ctx, 1, "", "", "ALL", false)
	if err != nil {
		t.Fatalf("ListSupplierSettlements failed: %v", err)
	}
	if len(stts) > 0 {
		if _, err := repo.GetSupplierSettlement(ctx, 1, "", stts[0].SettlementID, false); err != nil {
			t.Fatalf("GetSupplierSettlement(%d) failed: %v", stts[0].SettlementID, err)
		}
	}
	t.Logf("OK SCM Smoke: IR=%d PO=%d GRN=%d TR=%d Settlements=%d", len(irs), len(pos), len(grns), len(trs), len(stts))
}
