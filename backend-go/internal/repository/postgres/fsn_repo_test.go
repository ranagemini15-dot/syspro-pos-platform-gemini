package postgres

import (
	"testing"

	"syspro-pos/backend/internal/domain"
)

func TestFSNHelpersAndNormalize(t *testing.T) {
	rx := buildFSNKeywordRegex("limited, edisi terbatas, (new), limited")
	if rx != `(limited|edisi terbatas|\(new\))` {
		t.Fatalf("unexpected keyword regex: %s", rx)
	}
	if empty := buildFSNKeywordRegex(" , , "); empty != "" {
		t.Fatalf("expected empty regex, got %q", empty)
	}

	prefixes := parseFSNCodePrefixes("pt3026, PT3027 , pt3026, ")
	if len(prefixes) != 2 || prefixes[0] != "PT3026" || prefixes[1] != "PT3027" {
		t.Fatalf("unexpected prefixes: %+v", prefixes)
	}

	cfg := domain.FSNConfig{
		ShortWindowDays:        2,
		LongWindowDays:         5,
		NewArrivalDays:         999,
		FastMinQtyShort:        0,
		RegularMinQtyShort:     -1,
		LimitedKeywords:        "  limited,signature  ",
		NewArrivalCodePrefixes: " PT3026 ",
	}
	cfg.Normalize()
	if cfg.ShortWindowDays != 7 || cfg.LongWindowDays != 30 || cfg.NewArrivalDays != 365 {
		t.Fatalf("unexpected normalized windows: short=%d long=%d new=%d", cfg.ShortWindowDays, cfg.LongWindowDays, cfg.NewArrivalDays)
	}
	if cfg.FastMinQtyShort != 1 || cfg.RegularMinQtyShort != 1 {
		t.Fatalf("expected min qty clamped to 1, got fast=%.1f reg=%.1f", cfg.FastMinQtyShort, cfg.RegularMinQtyShort)
	}
	if cfg.LimitedKeywords != "limited,signature" || cfg.NewArrivalCodePrefixes != "PT3026" {
		t.Fatalf("expected trimmed strings, got %q / %q", cfg.LimitedKeywords, cfg.NewArrivalCodePrefixes)
	}
}
