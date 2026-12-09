package domain

import (
	"encoding/json"
	"testing"
)

func TestReceiptTemplateConfig_NormalizeAndJSON(t *testing.T) {
	def := NormalizeReceiptTemplateConfig(nil)
	if !def.ShowLogo || !def.ShowPaymentBankName || def.CustomerDisplayMode != "name_only" || def.SeparatorStyle != "dash" {
		t.Fatalf("default template mismatch: %+v", def)
	}

	custom := ReceiptTemplateConfig{
		ShowLogo:              false,
		ShowStoreAddress:      false,
		ShowCashierName:       false,
		CustomerDisplayMode:   "INVALID",
		ShowProductCode:       true,
		ShowItemDiscountPct:   false,
		ShowTotalItemQty:      false,
		ShowDiscountBreakdown: false,
		ShowPaymentBankName:   true,
		ShowFooterMessage:     true,
		ShowEReceiptQR:        true,
		SeparatorStyle:        "EQUALS",
	}
	norm := NormalizeReceiptTemplateConfig(&custom)
	if norm.CustomerDisplayMode != "name_only" || norm.SeparatorStyle != "equals" {
		t.Fatalf("normalize failed: %+v", norm)
	}

	raw, err := json.Marshal(norm)
	if err != nil {
		t.Fatalf("marshal error: %v", err)
	}
	parsed := DefaultReceiptTemplateConfig()
	if err := json.Unmarshal(raw, &parsed); err != nil {
		t.Fatalf("unmarshal error: %v", err)
	}
	if parsed.ShowLogo != false || !parsed.ShowProductCode || !parsed.ShowEReceiptQR || parsed.SeparatorStyle != "equals" {
		t.Fatalf("roundtrip mismatch: %+v", parsed)
	}
}
