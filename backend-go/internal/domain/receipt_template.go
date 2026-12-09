package domain

import "strings"

// ReceiptTemplateConfig menyimpan konfigurasi tata letak struk global (disimpan di t_app_config: receipt.template_json).
// Elemen wajib audit (Nama Toko, No. Faktur, Tanggal/Waktu, Item & Qty & Subtotal, Diskon/Pembulatan != 0,
// Grand Total, Metode Bayar & Nominal, Watermark COPY #N, Blok TTD Deduksi) selalu terkunci ON.
type ReceiptTemplateConfig struct {
	ShowLogo              bool   `json:"show_logo"`
	ShowStoreAddress      bool   `json:"show_store_address"`
	ShowCashierName       bool   `json:"show_cashier_name"`
	CustomerDisplayMode   string `json:"customer_display_mode"` // "hidden" | "name_only" | "code_and_name"
	ShowProductCode       bool   `json:"show_product_code"`
	ShowItemDiscountPct   bool   `json:"show_item_discount_pct"`
	ShowTotalItemQty      bool   `json:"show_total_item_qty"`
	ShowDiscountBreakdown bool   `json:"show_discount_breakdown"`
	ShowPaymentBankName   bool   `json:"show_payment_bank_name"`
	ShowFooterMessage     bool   `json:"show_footer_message"`
	ShowEReceiptQR        bool   `json:"show_ereceipt_qr"`
	SeparatorStyle        string `json:"separator_style"` // "dash" | "equals" | "dot"
	ShowBundleItems       bool   `json:"show_bundle_items"`
}

func DefaultReceiptTemplateConfig() ReceiptTemplateConfig {
	return ReceiptTemplateConfig{
		ShowLogo:              true,
		ShowStoreAddress:      true,
		ShowCashierName:       true,
		CustomerDisplayMode:   "name_only",
		ShowProductCode:       false,
		ShowItemDiscountPct:   true,
		ShowBundleItems:       true,
		ShowTotalItemQty:      true,
		ShowDiscountBreakdown: true,
		ShowPaymentBankName:   true,
		ShowFooterMessage:     true,
		ShowEReceiptQR:        false,
		SeparatorStyle:        "dash",
	}
}

func NormalizeReceiptTemplateConfig(in *ReceiptTemplateConfig) ReceiptTemplateConfig {
	if in == nil {
		return DefaultReceiptTemplateConfig()
	}
	out := *in
	switch strings.ToLower(strings.TrimSpace(out.CustomerDisplayMode)) {
	case "hidden", "name_only", "code_and_name":
		out.CustomerDisplayMode = strings.ToLower(strings.TrimSpace(out.CustomerDisplayMode))
	default:
		out.CustomerDisplayMode = "name_only"
	}
	switch strings.ToLower(strings.TrimSpace(out.SeparatorStyle)) {
	case "dash", "equals", "dot":
		out.SeparatorStyle = strings.ToLower(strings.TrimSpace(out.SeparatorStyle))
	default:
		out.SeparatorStyle = "dash"
	}
	return out
}
