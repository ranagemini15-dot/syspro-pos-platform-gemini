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
}
