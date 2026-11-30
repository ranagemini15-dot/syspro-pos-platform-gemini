package postgres

import (
	"testing"
	"time"
)

func TestScheduleWIBRollover(t *testing.T) {
	// 2026-11-30 18:30:00 UTC == 2026-12-01 01:30:00 WIB (Tuesday)
	utc := time.Date(2026, 11, 30, 18, 30, 0, 0, time.UTC)
	dateStr, timeStr, dayCode := formatLocalSchedule(utc)
	if dateStr != "2026-12-01" || timeStr != "01:30:00" || dayCode != "TUE" {
		t.Fatalf("expected 2026-12-01 01:30:00 TUE, got %s %s %s", dateStr, timeStr, dayCode)
	}
}

func TestDevToolsSafetyGuards(t *testing.T) {
	t.Setenv("ALLOW_DEV_DANGER_TOOLS", "")
	if isDevDangerToolsEnabled() {
		t.Fatal("expected danger tools disabled when env empty")
	}
	t.Setenv("ALLOW_DEV_DANGER_TOOLS", "false")
	if isDevDangerToolsEnabled() {
		t.Fatal("expected danger tools disabled when env=false")
	}
	t.Setenv("ALLOW_DEV_DANGER_TOOLS", "TRUE")
	if !isDevDangerToolsEnabled() {
		t.Fatal("expected danger tools enabled when env=TRUE")
	}

	cases := []struct {
		sql      string
		readOnly bool
	}{
		{"-- header\n/* note */\nSELECT * FROM public.t_produk", true},
		{"WITH cte AS (SELECT 1) SELECT * FROM cte", true},
		{"WITH cte AS (DELETE FROM public.t_produk RETURNING *) SELECT * FROM cte", false},
		{"SELECT * INTO tmp_copy FROM public.t_produk", false},
		{"UPDATE public.t_produk SET harga = 0", false},
	}
	for _, tc := range cases {
		cleaned := stripLeadingSQLComments(tc.sql)
		if got := isReadOnlySQL(cleaned); got != tc.readOnly {
			t.Errorf("isReadOnlySQL(%q) = %v, want %v", tc.sql, got, tc.readOnly)
		}
	}
}

func TestMenuRouteAndActiveDays(t *testing.T) {
	url := "Retail.frmMasterEvent"
	if fk := ExtractFormKey(&url, nil); fk != "frmMasterEvent" {
		t.Fatalf("expected frmMasterEvent, got %q", fk)
	}
	if route := ResolveMenuWebRoute("frmMasterEvent"); route != "/backoffice/promos?tab=events" {
		t.Fatalf("unexpected route: %q", route)
	}
	if !isDeveloperOnlyForm("frmQueryConsole") || isDeveloperOnlyForm("frmProduk") {
		t.Fatal("unexpected isDeveloperOnlyForm classification")
	}

	days := normalizeActiveDays([]string{"mon", "FRI", "mon", "INVALID"})
	if len(days) != 2 || days[0] != "MON" || days[1] != "FRI" {
		t.Fatalf("unexpected normalized days: %+v", days)
	}
	if def := normalizeActiveDays(nil); len(def) != 7 {
		t.Fatalf("expected 7 default days, got %d", len(def))
	}
}
