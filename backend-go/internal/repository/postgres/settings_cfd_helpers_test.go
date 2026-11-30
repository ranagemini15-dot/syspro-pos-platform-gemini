package postgres

import "testing"

func TestCFDAndSettingsHelpers(t *testing.T) {
	if got := slugifyTemplateCode("  Promo Ramadhan 1448H!  "); got != "promo-ramadhan-1448h" {
		t.Fatalf("unexpected slug: %q", got)
	}
	if got := slugifyTemplateCode("!!!"); got != "custom-template" {
		t.Fatalf("expected fallback slug, got %q", got)
	}

	if got := clampUTF8("  Al-Qur'an Syaamil  ", 8); got != "Al-Qur'a" {
		t.Fatalf("unexpected clampUTF8: %q", got)
	}

	if !parseConfigBool("", true) || parseConfigBool("false", true) || parseConfigBool("0", true) || parseConfigBool("NO", true) || !parseConfigBool("true", false) {
		t.Fatal("parseConfigBool behavior mismatch")
	}

	raw := "  TERM-02  "
	if got := derefString(&raw); got != "TERM-02" {
		t.Fatalf("expected TERM-02, got %q", got)
	}
	if got := derefString(nil); got != "" {
		t.Fatalf("expected empty string for nil pointer, got %q", got)
	}

	hw := defaultHardwareSetting(" ")
	if hw.TerminalName != "TERM-01" || hw.CustomerDisplayPort != "/display/TERM-01" || hw.LabelDPI != 203 {
		t.Fatalf("unexpected defaultHardwareSetting: %+v", hw)
	}

	pos := defaultPOSSettings()
	if pos.CFDIdleIntervalSec != 6 || pos.MaxCashierDiscountPct != 100 {
		t.Fatalf("unexpected defaultPOSSettings: %+v", pos)
	}
}
