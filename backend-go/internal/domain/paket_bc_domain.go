package domain

// --- Paket B: Paket Bundling (t_paket + t_paket_detail) ---

type PaketDetailItem struct {
	KodeProduk      string                `json:"kode_produk" binding:"required"`
	NamaProduk      string                `json:"nama_produk,omitempty"`
	Jumlah          float64               `json:"jumlah" binding:"required,gt=0"`
	Harga           float64               `json:"harga"`
	HPP             float64               `json:"hpp,omitempty"`
	QtyFisik        int                   `json:"qty_fisik,omitempty"`
	QtyBooked       int                   `json:"qty_booked,omitempty"`
	QtyAvailable    int                   `json:"qty_available,omitempty"`
	Seq             int                   `json:"seq"`
	HPPUnit         float64               `json:"hpp_unit,omitempty"`
	AllowSubstitute bool                  `json:"allow_substitute"`
	IsOptional      bool                  `json:"is_optional"`
	AllocatedPct    float64               `json:"allocated_pct"`
	Substitutes     []PaketSubstituteItem `json:"substitutes,omitempty"`
}

type PaketBundlingRow struct {
	KodePaket               string            `json:"kode_paket"`
	NamaPaket               string            `json:"nama_paket"`
	SatuanPaket             string            `json:"satuan_paket"`
	HargaPaket              float64           `json:"harga_paket"`
	DiskonPaket             float64           `json:"diskon_paket"`
	PajakPaket              float64           `json:"pajak_paket"`
	KodeEvent               string            `json:"kode_event"`
	Remark                  string            `json:"remark"`
	KodeBarcode             string            `json:"kode_barcode,omitempty"`
	SyncedToProduk          bool              `json:"synced_to_produk"`
	TotalHargaNormal        float64           `json:"total_harga_normal"`
	TotalHPP                float64           `json:"total_hpp"`
	AvailablePackStock      *int              `json:"available_pack_stock,omitempty"`
	Items                   []PaketDetailItem `json:"items"`
	SkuProduk               string            `json:"sku_produk,omitempty"`
	BundleMode              string            `json:"bundle_mode"`
	HPPPaket                float64           `json:"hpp_paket"`
	AllowAdditionalDiscount bool              `json:"allow_additional_discount"`
	AllowSubstitute         bool              `json:"allow_substitute"`
	IsActive                bool              `json:"is_active"`
	StockPaket              float64           `json:"stock_paket"`
}

type PaketBundlingUpsertInput struct {
	KodePaket               string                `json:"kode_paket"`
	NamaPaket               string                `json:"nama_paket" binding:"required"`
	SatuanPaket             string                `json:"satuan_paket"`
	HargaPaket              float64               `json:"harga_paket"`
	DiskonPaket             float64               `json:"diskon_paket"`
	KodeEvent               string                `json:"kode_event"`
	Remark                  string                `json:"remark"`
	KodeBarcode             string                `json:"kode_barcode"`
	SyncToProduk            *bool                 `json:"sync_to_produk"`
	Items                   []PaketDetailItem     `json:"items"`
	BundleMode              string                `json:"bundle_mode"`
	AllowAdditionalDiscount *bool                 `json:"allow_additional_discount,omitempty"`
	AllowSubstitute         *bool                 `json:"allow_substitute,omitempty"`
	IsActive                *bool                 `json:"is_active,omitempty"`
	Substitutes             []PaketSubstituteItem `json:"substitutes,omitempty"`
}

// --- Paket B: Rekap Potong Gaji HRD (Deduksi) ---

type DeduksiReportRow struct {
	KodePenjualan string  `json:"kode_penjualan"`
	Tanggal       string  `json:"tanggal"`
	KodePameran   string  `json:"kode_pameran"`
	CustKode      string  `json:"cust_kode"`
	CustName      string  `json:"cust_name"`
	CustPhone     string  `json:"cust_phone"`
	Amount        float64 `json:"amount"`
	GrandTotal    float64 `json:"grand_total"`
	Keterangan    string  `json:"keterangan"`
	UserEntry     string  `json:"user_entry"`
	ReportedBatch string  `json:"reported_batch,omitempty"`
	ReportedAt    string  `json:"reported_at,omitempty"`
}

type LockDeduksiPayrollInput struct {
	StartDate string `json:"tgl_awal" binding:"required"`
	EndDate   string `json:"tgl_akhir" binding:"required"`
}

type LockDeduksiPayrollResult struct {
	BatchNo     string  `json:"batch_no"`
	LockedCount int64   `json:"locked_count"`
	TotalAmount float64 `json:"total_amount"`
}

// --- Paket B: Komisi PIC Event ---

type EventCommissionRow struct {
	EventID               int64   `json:"event_id"`
	KodeEvent             string  `json:"kode_event"`
	NamaEvent             string  `json:"nama_event"`
	EventStartDate        string  `json:"event_start_date"`
	EventEndDate          string  `json:"event_end_date"`
	IsAllDay              bool    `json:"is_all_day"`
	EventStartTime        string  `json:"event_start_time"`
	EventEndTime          string  `json:"event_end_time"`
	SesiJam               string  `json:"sesi_jam"`
	EventStatus           string  `json:"event_status"`
	IsActive              bool    `json:"is_active"`
	SalesID               int64   `json:"sales_id"`
	NamaPIC               string  `json:"nama_pic"`
	KodeCustomer          string  `json:"kode_customer"`
	PICType               string  `json:"pic_type"`
	OriginSupplierCode    string  `json:"origin_supplier_code,omitempty"`
	TxCount               int64   `json:"tx_count"`
	TotalOmzet            float64 `json:"total_omzet"`
	OwnSupplierOmzet      float64 `json:"own_supplier_omzet"`
	CommissionableOmzet   float64 `json:"commissionable_omzet"`
	CommPercentage        float64 `json:"commission_percentage"`
	CommissionAmount      float64 `json:"commission_amount"`
	AlreadyPaidTxCount    int64   `json:"already_paid_tx_count"`
	AlreadyPaidOmzet      float64 `json:"already_paid_omzet"`
	AlreadyPaidCommission float64 `json:"already_paid_commission"`
	SettlementNo          string  `json:"settlement_no,omitempty"`
	IsPaid                bool    `json:"is_paid"`
	PaidDate              string  `json:"paid_date"`
}

type SettleCommissionInput struct {
	EventID              int64   `json:"event_id" binding:"required"`
	SalesID              int64   `json:"sales_id" binding:"required"`
	CommissionPercentage float64 `json:"commission_percentage"`
	CommissionAmount     float64 `json:"commission_amount"`
	IsPaid               bool    `json:"is_paid"`
	StartDate            string  `json:"tgl_awal,omitempty"`
	EndDate              string  `json:"tgl_akhir,omitempty"`
	Notes                string  `json:"notes,omitempty"`
}

// --- Paket C: Smart CFD Signage (t_cfd_ads, t_cfd_ticker, t_broadcast_msg) ---

type CFDAdRow struct {
	ID          int64  `json:"id"`
	SlotName    string `json:"slot_name"`
	TargetLevel string `json:"target_level"`
	TargetID    string `json:"target_id"`
	MediaURL    string `json:"media_url"`
	IsActive    bool   `json:"is_active"`
	ShowIdle    bool   `json:"show_idle"`
	ShowSide    bool   `json:"show_side"`
	FileName    string `json:"file_name"`
	SortOrder   int    `json:"sort_order"`
	StartDate   string `json:"start_date"`
	EndDate     string `json:"end_date"`
	StartTime   string `json:"start_time"`
	EndTime     string `json:"end_time"`
}

type CFDUpsellItem struct {
	KodeProduk string  `json:"kode_produk"`
	NamaProduk string  `json:"nama_produk"`
	Harga      float64 `json:"harga"`
	ImageURL   string  `json:"image_url"`
	PromoBadge string  `json:"promo_badge"`
}

type CFDFeedbackRow struct {
	ID            int64                 `json:"id"`
	KodePenjualan string                `json:"kode_penjualan"`
	TerminalID    string                `json:"terminal_id"`
	Rating        int                   `json:"rating"`
	Comment       string                `json:"comment"`
	CreatedAt     string                `json:"created_at"`
	CustomerName  string                `json:"customer_name,omitempty"`
	CustomerPhone string                `json:"customer_phone,omitempty"`
	CustomerID    *int64                `json:"customer_id,omitempty"`
	MemberCard    *PublicMemberCardInfo `json:"member_card,omitempty"`
}

type CFDFeedbackSummary struct {
	AverageRating float64          `json:"average_rating"`
	TotalCount    int64            `json:"total_count"`
	Items         []CFDFeedbackRow `json:"items"`
}

type CFDPrefsRequest struct {
	IdleIntervalSec int    `json:"idle_interval_sec"`
	ShowThankYouQR  bool   `json:"show_thankyou_qr"`
	FeedbackBaseURL string `json:"feedback_base_url"`
}

type PublicReceiptItem struct {
	KodeProduk   string  `json:"kode_produk"`
	NamaProduk   string  `json:"nama_produk"`
	Qty          float64 `json:"qty"`
	Harga        float64 `json:"harga"`
	DiskonPersen float64 `json:"diskon_persen"`
	Total        float64 `json:"total"`
}

type PublicReceiptPayload struct {
	KodePenjualan    string                `json:"kode_penjualan"`
	Tanggal          string                `json:"tanggal"`
	StoreName        string                `json:"store_name"`
	StoreAddress     string                `json:"store_address"`
	LogoURL          string                `json:"logo_url"`
	ReceiptFooter    string                `json:"receipt_footer"`
	Subtotal         float64               `json:"subtotal"`
	Diskon           float64               `json:"diskon"`
	GrandTotal       float64               `json:"grand_total"`
	Uang             float64               `json:"uang"`
	Kembalian        float64               `json:"kembalian"`
	Items            []PublicReceiptItem   `json:"items"`
	ExistingFeedback *CFDFeedbackRow       `json:"existing_feedback,omitempty"`
	CustomerName     string                `json:"customer_name,omitempty"`
	CustomerPhone    string                `json:"customer_phone,omitempty"`
	MemberCard       *PublicMemberCardInfo `json:"member_card,omitempty"`
}

type CFDTickerRow struct {
	ID          int64  `json:"id"`
	Message     string `json:"message" binding:"required"`
	TargetLevel string `json:"target_level"`
	TargetID    string `json:"target_id"`
	IsActive    bool   `json:"is_active"`
}

type BroadcastMsgRow struct {
	ID          int64  `json:"id"`
	TargetLevel string `json:"target_level"`
	TargetID    string `json:"target_id"`
	MessageText string `json:"message_text" binding:"required"`
	StartTime   string `json:"start_time"`
	EndTime     string `json:"end_time"`
	IsActive    bool   `json:"is_active"`
}

type CFDTemplateRow struct {
	ID                int64  `json:"id"`
	TemplateCode      string `json:"template_code"`
	TemplateName      string `json:"template_name" binding:"required"`
	Category          string `json:"category"`
	LayoutMode        string `json:"layout_mode"`
	BgFrom            string `json:"bg_from"`
	BgVia             string `json:"bg_via"`
	BgTo              string `json:"bg_to"`
	AccentColor       string `json:"accent_color"`
	Ornament          string `json:"ornament"`
	GreetingBadge     string `json:"greeting_badge"`
	Headline          string `json:"headline"`
	Subheadline       string `json:"subheadline"`
	TickerOverride    string `json:"ticker_override"`
	ShowClock         bool   `json:"show_clock"`
	ShowPromos        bool   `json:"show_promos"`
	ShowBroadcast     bool   `json:"show_broadcast"`
	ShowPaymentBadges bool   `json:"show_payment_badges"`
	ShowTicker        bool   `json:"show_ticker"`
	IsDefault         bool   `json:"is_default"`
	IsActive          bool   `json:"is_active"`
}

type CFDTemplateScheduleRow struct {
	ID           int64  `json:"id"`
	TemplateID   int64  `json:"template_id" binding:"required"`
	TemplateName string `json:"template_name,omitempty"`
	TemplateCode string `json:"template_code,omitempty"`
	LayoutMode   string `json:"layout_mode,omitempty"`
	AccentColor  string `json:"accent_color,omitempty"`
	ScheduleName string `json:"schedule_name" binding:"required"`
	StartDate    string `json:"start_date" binding:"required"`
	EndDate      string `json:"end_date" binding:"required"`
	StartTime    string `json:"start_time"`
	EndTime      string `json:"end_time"`
	RepeatYearly bool   `json:"repeat_yearly"`
	Priority     int    `json:"priority"`
	IsActive     bool   `json:"is_active"`
}

type CFDPromoShowcaseItem struct {
	SourceType     string `json:"source_type"` // PROMO | DISCOUNT | EVENT
	SourceID       int64  `json:"source_id"`
	Title          string `json:"title"`
	Badge          string `json:"badge"`
	Summary        string `json:"summary"`
	BenefitSummary string `json:"benefit_summary"`
	BannerURL      string `json:"banner_url"`
	PeriodText     string `json:"period_text"`
	CTALabel       string `json:"cta_label"`
}

type CFDSignagePayload struct {
	Ads                []CFDAdRow               `json:"ads"`
	Tickers            []CFDTickerRow           `json:"tickers"`
	Broadcasts         []BroadcastMsgRow        `json:"broadcasts"`
	StoreName          string                   `json:"store_name"`
	StoreAddress       string                   `json:"store_address"`
	LogoURL            string                   `json:"logo_url"`
	IdleIntervalSec    int                      `json:"idle_interval_sec"`
	ActivePromos       []string                 `json:"active_promos"`
	PromoShowcases     []CFDPromoShowcaseItem   `json:"promo_showcases"`
	ShowThankYouQR     bool                     `json:"show_thankyou_qr"`
	FeedbackBaseURL    string                   `json:"feedback_base_url"`
	UpsellProducts     []CFDUpsellItem          `json:"upsell_products"`
	ActiveTemplate     *CFDTemplateRow          `json:"active_template,omitempty"`
	ActiveScheduleName string                   `json:"active_schedule_name,omitempty"`
	Templates          []CFDTemplateRow         `json:"templates,omitempty"`
	Schedules          []CFDTemplateScheduleRow `json:"schedules,omitempty"`
}

// --- Paket C: Enterprise Audit Trail (t_audit_log) ---

type AuditLogRow struct {
	LogID           int64  `json:"log_id"`
	UserID          string `json:"user_id"`
	ActionType      string `json:"action_type"`
	TableName       string `json:"table_name"`
	RecordID        string `json:"record_id"`
	ActionTimestamp string `json:"action_timestamp"`
	OldValue        string `json:"old_value"`
	NewValue        string `json:"new_value"`
	IPAddress       string `json:"ip_address"`
	DeviceInfo      string `json:"device_info"`
	Notes           string `json:"notes"`
}

type POSSettings struct {
	// Cashier policy (frmSettingCashier)
	AllowNegativeStock     bool    `json:"allow_negative_stock"`
	RequireShiftOpen       bool    `json:"require_shift_open"`
	AutoPrintReceipt       bool    `json:"auto_print_receipt"`
	AutoKickDrawer         bool    `json:"auto_kick_drawer"`
	AllowManualDiscount    bool    `json:"allow_manual_discount"`
	MaxCashierDiscountPct  float64 `json:"max_cashier_discount_pct"`
	BlindClosing           bool    `json:"blind_closing"`
	ShiftVarianceTolerance float64 `json:"shift_variance_tolerance"`
	BlockCloseIfHeld       bool    `json:"block_close_if_held"`
	CashDrawerLimit        float64 `json:"cash_drawer_limit"`
	CashOutPINThreshold    float64 `json:"cash_out_pin_threshold"`

	// Store / Outlet info & receipt (frmSettingToko)
	StoreDisplayName string `json:"store_display_name"`
	StoreAddress     string `json:"store_address"`
	StorePhone       string `json:"store_phone"`
	ReceiptHeader    string `json:"receipt_header"`
	ReceiptFooter    string `json:"receipt_footer"`
	StoreLogoURL     string `json:"store_logo_url"`

	// Global system policy (frmSettingGlobal)
	DefaultTaxPPNPct         float64 `json:"default_tax_ppn_pct"`
	TaxInclusive             bool    `json:"tax_inclusive"`
	EnableLoyaltyPoints      bool    `json:"enable_loyalty_points"`
	CFDIdleIntervalSec       int     `json:"cfd_idle_interval_sec"`
	IdleTimeoutCashierMin    int     `json:"idle_timeout_cashier_min"`
	IdleTimeoutBackofficeMin int     `json:"idle_timeout_backoffice_min"`
	IdleWarningSec           int     `json:"idle_warning_sec"`
	// Global audit-compliant receipt layout template (t_app_config: receipt.template_json)
	ReceiptTemplate *ReceiptTemplateConfig `json:"receipt_template,omitempty"`
	// Regional system policy (frmSettingGlobal)
	RegionalLocale       string `json:"regional_locale"`
	RegionalTimezone     string `json:"regional_timezone"`
	RegionalDateFormat   string `json:"regional_date_format"`
	RegionalTimeFormat   string `json:"regional_time_format"`
	RegionalCurrencyCode string `json:"regional_currency_code"`
}

type TerminalUpsertInput struct {
	TerminalID   int64   `json:"terminal_id"`
	TerminalCode string  `json:"terminal_code"`
	TerminalName string  `json:"terminal_name" binding:"required"`
	OutletID     int64   `json:"outlet_id" binding:"required"`
	MachineName  *string `json:"machine_name"`
	IPAddress    *string `json:"ip_address"`
	MacAddress   *string `json:"mac_address"`
	IsActive     bool    `json:"is_active"`
}

// TerminalHardwareSetting maps public.t_terminal_setting (frmSettingHardware 4-tab legacy UI).
type TerminalHardwareSetting struct {
	SettingID    int64  `json:"setting_id"`
	TerminalName string `json:"terminal_name" binding:"required"`

	// Tab 1: Customer Display (CFD)
	DisplayMode         string `json:"display_mode"`
	CustomerDisplayPort string `json:"customer_display_port"`
	DisplayPairingCode  string `json:"display_pairing_code"`
	IsShowDisplay       bool   `json:"is_show_display"`
	IsShowAds           bool   `json:"is_show_ads"`

	// Tab 2: Printer Kasir (Printer Nota) & Identitas Toko + Logo Nota
	PrinterName           string `json:"printer_name"`
	ReportPrinterName     string `json:"report_printer_name"`
	PaperSize             string `json:"paper_size"`
	PrintMode             int    `json:"print_mode"`
	PrinterConnectionType int    `json:"printer_connection_type"`
	IsAutoCut             bool   `json:"is_auto_cut"`
	IsAutoPrint           bool   `json:"is_auto_print"`
	RawPrintLineCount     int    `json:"raw_print_line_count"`
	FooterMessage         string `json:"footer_message"`
	ShopNameHeader        string `json:"shop_name_header"`
	ShopAddressHeader     string `json:"shop_address_header"`
	LogoURL               string `json:"logo_url"`

	// Tab 3: Printer Label / Barcode (TSPL / ZPL / Windows)
	LabelPrinterName   string  `json:"label_printer_name"`
	LabelProtocol      string  `json:"label_protocol"`
	LabelMediaSensor   string  `json:"label_media_sensor"`
	LabelPresetName    string  `json:"label_preset_name"`
	LabelCols          int     `json:"label_cols"`
	LabelWidthMM       float64 `json:"label_width_mm"`
	LabelHeightMM      float64 `json:"label_height_mm"`
	LabelGapColMM      float64 `json:"label_gap_col_mm"`
	LabelGapRowMM      float64 `json:"label_gap_row_mm"`
	LabelBmOffsetMM    float64 `json:"label_bm_offset_mm"`
	LabelOffsetXMM     float64 `json:"label_offset_x_mm"`
	LabelOffsetYMM     float64 `json:"label_offset_y_mm"`
	LabelDPI           int     `json:"label_dpi"`
	LabelDarkness      int     `json:"label_darkness"`
	LabelSpeed         int     `json:"label_speed"`
	LabelBarcodeHeight int     `json:"label_barcode_height"`
	LabelShowName      bool    `json:"label_show_name"`
	LabelShowPrice     bool    `json:"label_show_price"`

	// Tab 4: Cash Drawer
	CashDrawerPort   string `json:"cash_drawer_port"`
	IsAutoOpenDrawer bool   `json:"is_auto_open_drawer"`

	UpdatedAt string `json:"updated_at"`
	UpdatedBy string `json:"updated_by"`
}

// CommunicationSettings maps public.t_email_config + t_app_config (Email SMTP, WhatsApp Gateway, Telegram Bot, Support WA).
type CommunicationSettings struct {
	SMTPHost            string `json:"smtp_host"`
	SMTPPort            int    `json:"smtp_port"`
	SMTPUser            string `json:"smtp_user"`
	SMTPPass            string `json:"smtp_pass"`
	SenderName          string `json:"sender_name"`
	IsSSL               bool   `json:"is_ssl"`
	WaAPIURL            string `json:"wa_api_url"`
	WaAPIToken          string `json:"wa_api_token"`
	WaDefaultNumber     string `json:"wa_default_number"`
	WaSendMode          string `json:"wa_send_mode"`
	WaFallbackToWaMe    bool   `json:"wa_fallback_to_wame"`
	WaAutoSendReceipt   bool   `json:"wa_auto_send_receipt"`
	WaAuthMode          string `json:"wa_auth_mode"`
	WaSessionName       string `json:"wa_session_name"`
	TelegramToken       string `json:"telegram_bot_token"`
	TelegramChatID      string `json:"telegram_chat_id"`
	SupportWAEnabled    bool   `json:"support_whatsapp_enabled"`
	SupportWASupervisor string `json:"support_whatsapp_supervisor_default"`
	SupportWAHelpdesk   string `json:"support_whatsapp_helpdesk_number"`
}

// PublicSupportContacts is a lightweight pre-login payload for contextual WhatsApp escalation buttons.
type PublicSupportContacts struct {
	Enabled          bool   `json:"enabled"`
	SupervisorNumber string `json:"supervisor_number"`
	SupervisorSource string `json:"supervisor_source"` // OUTLET | DEFAULT | FALLBACK | NONE
	HelpdeskNumber   string `json:"helpdesk_number"`
	OutletName       string `json:"outlet_name,omitempty"`
}
