package postgres

import (
	"context"
	"encoding/json"
	"fmt"
	"strconv"
	"strings"

	"github.com/jackc/pgx/v5"

	"syspro-pos/backend/internal/database"
	"syspro-pos/backend/internal/domain"
)

// --- 1. ENTERPRISE AUDIT TRAIL (t_audit_log) ---

func (r *BackofficeRepository) RecordAuditLog(ctx context.Context, userID, actionType, tableName, recordID string, oldVal, newVal any, ipAddr, notes string) {
	oldJSON, _ := json.Marshal(oldVal)
	newJSON, _ := json.Marshal(newVal)
	_, _ = r.pool.Exec(ctx, `
		INSERT INTO public.t_audit_log (user_id, action_type, table_name, record_id, action_timestamp, old_value, new_value, ip_address, device_info, notes)
		VALUES ($1, $2, $3, $4, NOW(), $5, $6, NULLIF($7, ''), 'SYSPro Web POS', NULLIF($8, ''))
	`, truncateString(userID, 50), truncateString(actionType, 30), truncateString(tableName, 50),
		truncateString(recordID, 60), string(oldJSON), string(newJSON), truncateString(ipAddr, 45), truncateString(notes, 200))
}

func (r *BackofficeRepository) ListAuditLogs(ctx context.Context, tableFilter, actionFilter string, limit int) ([]domain.AuditLogRow, error) {
	if limit <= 0 || limit > 300 {
		limit = 150
	}
	rows, err := r.pool.Query(ctx, `
		SELECT COALESCE(log_id, 0), COALESCE(user_id, ''), COALESCE(action_type, ''),
		       COALESCE(table_name, ''), COALESCE(record_id, ''),
		       COALESCE(TO_CHAR(action_timestamp, 'YYYY-MM-DD HH24:MI:SS'), ''),
		       COALESCE(old_value, ''), COALESCE(new_value, ''),
		       COALESCE(ip_address, ''), COALESCE(device_info, ''), COALESCE(notes, '')
		FROM public.t_audit_log
		WHERE ($1 = '' OR LOWER(COALESCE(table_name, '')) = LOWER($1))
		  AND ($2 = '' OR LOWER(COALESCE(action_type, '')) = LOWER($2))
		ORDER BY action_timestamp DESC, log_id DESC
		LIMIT $3
	`, strings.TrimSpace(tableFilter), strings.TrimSpace(actionFilter), limit)
	if err != nil {
		return nil, err
	}
	defer rows.Close()

	out := make([]domain.AuditLogRow, 0)
	for rows.Next() {
		var row domain.AuditLogRow
		if err := rows.Scan(
			&row.LogID, &row.UserID, &row.ActionType, &row.TableName, &row.RecordID,
			&row.ActionTimestamp, &row.OldValue, &row.NewValue,
			&row.IPAddress, &row.DeviceInfo, &row.Notes,
		); err != nil {
			return nil, err
		}
		out = append(out, row)
	}
	return out, rows.Err()
}

// --- 2. POS, STORE & GLOBAL SETTINGS (t_app_config) ---

func parseConfigBool(raw string, def bool) bool {
	trimmed := strings.ToLower(strings.TrimSpace(raw))
	if trimmed == "" {
		return def
	}
	return trimmed != "false" && trimmed != "0" && trimmed != "no"
}

func defaultPOSSettings() domain.POSSettings {
	return domain.POSSettings{
		AllowNegativeStock:       true,
		RequireShiftOpen:         false,
		AutoPrintReceipt:         true,
		AutoKickDrawer:           true,
		AllowManualDiscount:      true,
		MaxCashierDiscountPct:    100,
		BlindClosing:             false,
		ShiftVarianceTolerance:   5000,
		BlockCloseIfHeld:         true,
		CashDrawerLimit:          5000000,
		CashOutPINThreshold:      500000,
		StoreDisplayName:         "Syaamil Store",
		StoreAddress:             "",
		StorePhone:               "",
		ReceiptHeader:            "",
		ReceiptFooter:            "Terima kasih telah berbelanja!",
		DefaultTaxPPNPct:         0,
		TaxInclusive:             true,
		EnableLoyaltyPoints:      true,
		CFDIdleIntervalSec:       6,
		IdleTimeoutCashierMin:    15,
		IdleTimeoutBackofficeMin: 15,
		IdleWarningSec:           60,
		RegionalLocale:           "id-ID",
		RegionalTimezone:         "Asia/Jakarta",
		RegionalDateFormat:       "DD/MM/YYYY",
		RegionalTimeFormat:       "24H",
		RegionalCurrencyCode:     "IDR",
	}
}

func (r *BackofficeRepository) GetPOSSettings(ctx context.Context) (*domain.POSSettings, error) {
	out := defaultPOSSettings()
	rows, err := r.pool.Query(ctx, `
		SELECT config_key, COALESCE(config_value, '')
		FROM public.t_app_config
		WHERE COALESCE(is_active, true) = true
	`)
	if err != nil {
		if out.ReceiptTemplate == nil {
			defTpl := domain.DefaultReceiptTemplateConfig()
			out.ReceiptTemplate = &defTpl
		}
		return &out, nil
	}
	defer rows.Close()

	for rows.Next() {
		var k, v string
		if err := rows.Scan(&k, &v); err != nil {
			continue
		}
		switch k {
		case "pos.allow_negative_stock":
			out.AllowNegativeStock = parseConfigBool(v, true)
		case "pos.require_shift_open":
			out.RequireShiftOpen = parseConfigBool(v, false)
		case "pos.auto_print_receipt":
			out.AutoPrintReceipt = parseConfigBool(v, true)
		case "pos.auto_kick_drawer":
			out.AutoKickDrawer = parseConfigBool(v, true)
		case "pos.allow_manual_discount":
			out.AllowManualDiscount = parseConfigBool(v, true)
		case "pos.max_cashier_discount_pct":
			if f, err := strconv.ParseFloat(strings.TrimSpace(v), 64); err == nil && f >= 0 && f <= 100 {
				out.MaxCashierDiscountPct = f
			}
		case "pos.blind_closing":
			out.BlindClosing = parseConfigBool(v, false)
		case "pos.shift_variance_tolerance":
			if f, err := strconv.ParseFloat(strings.TrimSpace(v), 64); err == nil && f >= 0 && f <= 10000000 {
				out.ShiftVarianceTolerance = f
			}
		case "pos.block_close_if_held":
			out.BlockCloseIfHeld = parseConfigBool(v, true)
		case "pos.cash_drawer_limit":
			if f, err := strconv.ParseFloat(strings.TrimSpace(v), 64); err == nil && f >= 0 && f <= 500000000 {
				out.CashDrawerLimit = f
			}
		case "pos.cash_out_pin_threshold":
			if f, err := strconv.ParseFloat(strings.TrimSpace(v), 64); err == nil && f >= 0 && f <= 100000000 {
				out.CashOutPINThreshold = f
			}
		case "store.display_name":
			if strings.TrimSpace(v) != "" {
				out.StoreDisplayName = v
			}
		case "store.address":
			out.StoreAddress = v
		case "store.phone":
			out.StorePhone = v
		case "store.receipt_header":
			out.ReceiptHeader = v
		case "store.receipt_footer":
			out.ReceiptFooter = v
		case "store.logo_url":
			out.StoreLogoURL = v
		case "global.default_tax_ppn_pct":
			if f, err := strconv.ParseFloat(strings.TrimSpace(v), 64); err == nil && f >= 0 && f <= 100 {
				out.DefaultTaxPPNPct = f
			}
		case "global.tax_inclusive":
			out.TaxInclusive = parseConfigBool(v, true)
		case "global.enable_loyalty_points":
			out.EnableLoyaltyPoints = parseConfigBool(v, true)
		case "global.cfd_idle_interval_sec":
			if n, err := strconv.Atoi(strings.TrimSpace(v)); err == nil && n >= 2 && n <= 60 {
				out.CFDIdleIntervalSec = n
			}
		case "receipt.template_json":
			if strings.TrimSpace(v) != "" {
				tpl := domain.DefaultReceiptTemplateConfig()
				if err := json.Unmarshal([]byte(v), &tpl); err == nil {
					norm := domain.NormalizeReceiptTemplateConfig(&tpl)
					out.ReceiptTemplate = &norm
				}
			}
		case "global.idle_timeout_cashier_min":
			if n, err := strconv.Atoi(strings.TrimSpace(v)); err == nil && n >= 0 && n <= 240 {
				out.IdleTimeoutCashierMin = n
			}
		case "global.idle_timeout_backoffice_min":
			if n, err := strconv.Atoi(strings.TrimSpace(v)); err == nil && n >= 0 && n <= 240 {
				out.IdleTimeoutBackofficeMin = n
			}
		case "global.regional_locale":
			if v = strings.TrimSpace(v); v != "" {
				out.RegionalLocale = v
			}
		case "global.regional_timezone":
			if v = strings.TrimSpace(v); v != "" {
				out.RegionalTimezone = v
			}
		case "global.regional_date_format":
			if v = strings.TrimSpace(v); v != "" {
				out.RegionalDateFormat = v
			}
		case "global.regional_time_format":
			if v = strings.TrimSpace(v); v != "" {
				out.RegionalTimeFormat = v
			}
		case "global.regional_currency_code":
			if v = strings.TrimSpace(v); v != "" {
				out.RegionalCurrencyCode = v
			}
		case "global.idle_warning_sec":
			if n, err := strconv.Atoi(strings.TrimSpace(v)); err == nil && n >= 10 && n <= 300 {
				out.IdleWarningSec = n
			}
		}
	}
	if out.ReceiptTemplate == nil {
		defTpl := domain.DefaultReceiptTemplateConfig()
		out.ReceiptTemplate = &defTpl
	}
	return &out, nil
}

func (r *BackofficeRepository) SavePOSSettings(ctx context.Context, in domain.POSSettings, actor string) (*domain.POSSettings, error) {
	oldCfg, _ := r.GetPOSSettings(ctx)
	if in.ShiftVarianceTolerance < 0 {
		in.ShiftVarianceTolerance = 0
	} else if in.ShiftVarianceTolerance > 10000000 {
		in.ShiftVarianceTolerance = 10000000
	}
	if in.CashDrawerLimit < 0 {
		in.CashDrawerLimit = 0
	} else if in.CashDrawerLimit > 500000000 {
		in.CashDrawerLimit = 500000000
	}
	if in.CashOutPINThreshold < 0 {
		in.CashOutPINThreshold = 0
	} else if in.CashOutPINThreshold > 100000000 {
		in.CashOutPINThreshold = 100000000
	}
	if in.MaxCashierDiscountPct < 0 {
		in.MaxCashierDiscountPct = 0
	} else if in.MaxCashierDiscountPct > 100 {
		in.MaxCashierDiscountPct = 100
	}
	if in.DefaultTaxPPNPct < 0 {
		in.DefaultTaxPPNPct = 0
	} else if in.DefaultTaxPPNPct > 100 {
		in.DefaultTaxPPNPct = 100
	}
	if in.CFDIdleIntervalSec < 2 {
		in.CFDIdleIntervalSec = 6
	}
	if in.IdleTimeoutCashierMin < 0 {
		in.IdleTimeoutCashierMin = 0
	} else if in.IdleTimeoutCashierMin > 240 {
		in.IdleTimeoutCashierMin = 240
	}
	if in.IdleTimeoutBackofficeMin < 0 {
		in.IdleTimeoutBackofficeMin = 0
	} else if in.IdleTimeoutBackofficeMin > 240 {
		in.IdleTimeoutBackofficeMin = 240
	}
	if in.IdleWarningSec <= 0 {
		in.IdleWarningSec = 60
	} else if in.IdleWarningSec < 10 {
		in.IdleWarningSec = 10
	} else if in.IdleWarningSec > 300 {
		in.IdleWarningSec = 300
	}

	in.RegionalLocale = strings.TrimSpace(in.RegionalLocale)
	if in.RegionalLocale == "" {
		in.RegionalLocale = "id-ID"
	}
	switch strings.TrimSpace(in.RegionalTimezone) {
	case "Asia/Jakarta", "Asia/Makassar", "Asia/Jayapura":
		in.RegionalTimezone = strings.TrimSpace(in.RegionalTimezone)
	default:
		in.RegionalTimezone = "Asia/Jakarta"
	}
	switch strings.ToUpper(strings.TrimSpace(in.RegionalDateFormat)) {
	case "DD/MM/YYYY", "DD-MM-YYYY", "DD MMM YYYY", "YYYY-MM-DD":
		in.RegionalDateFormat = strings.ToUpper(strings.TrimSpace(in.RegionalDateFormat))
	default:
		in.RegionalDateFormat = "DD/MM/YYYY"
	}
	if strings.EqualFold(strings.TrimSpace(in.RegionalTimeFormat), "12H") {
		in.RegionalTimeFormat = "12H"
	} else {
		in.RegionalTimeFormat = "24H"
	}
	in.RegionalCurrencyCode = strings.ToUpper(strings.TrimSpace(in.RegionalCurrencyCode))
	if in.RegionalCurrencyCode == "" {
		in.RegionalCurrencyCode = "IDR"
	}

	type kv struct {
		key, val, desc, cat string
	}
	entries := []kv{
		{"global.regional_locale", in.RegionalLocale, "Locale format angka & bahasa sistem (id-ID / en-GB / en-US)", "global"},
		{"global.regional_timezone", in.RegionalTimezone, "Zona waktu standar sistem (Asia/Jakarta, Asia/Makassar, Asia/Jayapura)", "global"},
		{"global.regional_date_format", in.RegionalDateFormat, "Format tampilan tanggal sistem (DD/MM/YYYY, DD-MM-YYYY, DD MMM YYYY, YYYY-MM-DD)", "global"},
		{"global.regional_time_format", in.RegionalTimeFormat, "Format jam sistem (24H atau 12H)", "global"},
		{"global.regional_currency_code", in.RegionalCurrencyCode, "Kode mata uang dasar sistem (IDR, USD, SGD, MYR)", "global"},
		{"pos.allow_negative_stock", strconv.FormatBool(in.AllowNegativeStock), "Izinkan transaksi kasir saat stok produk 0 atau minus tanpa PIN supervisor", "pos"},
		{"pos.require_shift_open", strconv.FormatBool(in.RequireShiftOpen), "Wajibkan kasir membuka shift sebelum transaksi", "pos"},
		{"pos.auto_print_receipt", strconv.FormatBool(in.AutoPrintReceipt), "Cetak struk otomatis setelah pembayaran berhasil", "pos"},
		{"pos.auto_kick_drawer", strconv.FormatBool(in.AutoKickDrawer), "Buka laci kasir otomatis untuk transaksi tunai", "pos"},
		{"pos.allow_manual_discount", strconv.FormatBool(in.AllowManualDiscount), "Izinkan diskon manual di layar kasir", "pos"},
		{"pos.max_cashier_discount_pct", strconv.FormatFloat(in.MaxCashierDiscountPct, 'f', -1, 64), "Batas maksimum diskon manual kasir (%)", "pos"},
		{"pos.blind_closing", strconv.FormatBool(in.BlindClosing), "Sembunyikan ekspektasi kas sistem sebelum kasir menginput hitungan fisik (Blind Closing)", "pos"},
		{"pos.shift_variance_tolerance", strconv.FormatFloat(in.ShiftVarianceTolerance, 'f', -1, 64), "Batas toleransi selisih kas tutup shift sebelum wajib alasan & PIN Supervisor (Rp)", "pos"},
		{"pos.block_close_if_held", strconv.FormatBool(in.BlockCloseIfHeld), "Blokir tutup shift jika masih ada transaksi Hold yang belum diselesaikan", "pos"},
		{"pos.cash_drawer_limit", strconv.FormatFloat(in.CashDrawerLimit, 'f', -1, 64), "Batas maksimal uang tunai di laci sebelum peringatan Safe Drop (Rp)", "pos"},
		{"pos.cash_out_pin_threshold", strconv.FormatFloat(in.CashOutPINThreshold, 'f', -1, 64), "Nominal kas keluar yang mewajibkan PIN 6-digit Supervisor (Rp)", "pos"},
		{"store.display_name", strings.TrimSpace(in.StoreDisplayName), "Nama toko pada header struk & layar", "store"},
		{"store.address", strings.TrimSpace(in.StoreAddress), "Alamat toko pada struk", "store"},
		{"store.phone", strings.TrimSpace(in.StorePhone), "Nomor telepon toko pada struk", "store"},
		{"store.receipt_header", strings.TrimSpace(in.ReceiptHeader), "Catatan header struk", "store"},
		{"store.receipt_footer", strings.TrimSpace(in.ReceiptFooter), "Catatan footer struk", "store"},
		{"store.logo_url", strings.TrimSpace(in.StoreLogoURL), "URL logo struk default toko", "store"},
		{"global.default_tax_ppn_pct", strconv.FormatFloat(in.DefaultTaxPPNPct, 'f', -1, 64), "Tarif PPN default (%)", "global"},
		{"global.tax_inclusive", strconv.FormatBool(in.TaxInclusive), "Harga produk sudah termasuk pajak (PPN inklusif)", "global"},
		{"global.enable_loyalty_points", strconv.FormatBool(in.EnableLoyaltyPoints), "Aktifkan perolehan & penukaran poin member", "global"},
		{"global.cfd_idle_interval_sec", strconv.Itoa(in.CFDIdleIntervalSec), "Interval rotasi slide banner CFD (detik)", "global"},
		{"global.idle_timeout_cashier_min", strconv.Itoa(in.IdleTimeoutCashierMin), "Batas diam auto-logout layar Kasir (menit, 0 = nonaktif)", "global"},
		{"global.idle_timeout_backoffice_min", strconv.Itoa(in.IdleTimeoutBackofficeMin), "Batas diam auto-logout layar Backoffice/Admin (menit, 0 = nonaktif)", "global"},
		{"global.idle_warning_sec", strconv.Itoa(in.IdleWarningSec), "Durasi hitung mundur peringatan sebelum auto-logout idle (detik)", "global"},
	}
	tplCfg := domain.NormalizeReceiptTemplateConfig(in.ReceiptTemplate)
	in.ReceiptTemplate = &tplCfg
	if tplBytes, mErr := json.Marshal(tplCfg); mErr == nil {
		entries = append(entries, kv{
			"receipt.template_json",
			string(tplBytes),
			"Konfigurasi tata letak struk global (JSON)",
			"store",
		})
	}

	err := database.WithTx(ctx, r.pool, pgx.TxOptions{}, func(tx pgx.Tx) error {
		for _, e := range entries {
			if err := upsertAppConfigTx(ctx, tx, e.key, e.val, e.desc, e.cat); err != nil {
				return err
			}
		}
		return nil
	})
	if err != nil {
		return nil, err
	}
	r.RecordAuditLog(ctx, actor, "UPDATE", "t_app_config", "pos_global_store_settings", oldCfg, in, "", "Update Pengaturan POS / Toko / Global")
	return &in, nil
}

func upsertAppConfigTx(ctx context.Context, tx pgx.Tx, key, val, desc, cat string) error {
	tag, err := tx.Exec(ctx, `
		UPDATE public.t_app_config
		SET config_value = $2,
		    description = COALESCE(NULLIF($3, ''), description),
		    category = COALESCE(NULLIF($4, ''), category),
		    is_active = true,
		    updated_at = NOW()
		WHERE config_key = $1
	`, key, val, desc, cat)
	if err != nil {
		return err
	}
	if tag.RowsAffected() > 0 {
		return nil
	}
	_, err = tx.Exec(ctx, `
		INSERT INTO public.t_app_config (config_key, config_value, description, category, is_active, updated_at)
		VALUES ($1, $2, $3, $4, true, NOW())
	`, key, val, desc, cat)
	return err
}

// --- 3. MASTER TERMINAL POS (t_terminal) ---

func derefString(s *string) string {
	if s == nil {
		return ""
	}
	return strings.TrimSpace(*s)
}

func (r *BackofficeRepository) UpsertTerminal(ctx context.Context, in domain.TerminalUpsertInput, actor string) (*domain.TerminalRow, error) {
	code := strings.ToUpper(strings.TrimSpace(in.TerminalCode))
	name := strings.TrimSpace(in.TerminalName)
	if name == "" {
		return nil, fmt.Errorf("nama terminal wajib diisi")
	}

	var out domain.TerminalRow
	if in.TerminalID > 0 {
		err := r.pool.QueryRow(ctx, `
			UPDATE public.t_terminal
			SET terminal_code = COALESCE(NULLIF($2, ''), terminal_code),
			    terminal_name = $3,
			    outlet_id = $4,
			    machine_name = NULLIF($5, ''),
			    ip_address = NULLIF($6, ''),
			    mac_address = NULLIF($7, ''),
			    is_active = $8,
			    updated_at = NOW()
			WHERE terminal_id = $1
			RETURNING terminal_id, terminal_code, terminal_name, outlet_id, machine_name, ip_address, COALESCE(is_active, true)
		`, in.TerminalID, code, name, in.OutletID, derefString(in.MachineName), derefString(in.IPAddress), derefString(in.MacAddress), in.IsActive).
			Scan(&out.TerminalID, &out.TerminalCode, &out.TerminalName, &out.OutletID, &out.MachineName, &out.IPAddress, &out.IsActive)
		if err != nil {
			return nil, err
		}
		r.RecordAuditLog(ctx, actor, "UPDATE", "t_terminal", out.TerminalCode, nil, out, "", "Update master terminal POS")
		return &out, nil
	}

	var nextID int64
	_ = r.pool.QueryRow(ctx, `SELECT COALESCE(MAX(terminal_id), 0) + 1 FROM public.t_terminal`).Scan(&nextID)
	if code == "" {
		for seq := nextID; seq < nextID+500; seq++ {
			cand := fmt.Sprintf("TERM-%02d", seq)
			var exists bool
			_ = r.pool.QueryRow(ctx, `SELECT EXISTS(SELECT 1 FROM public.t_terminal WHERE UPPER(terminal_code) = $1)`, cand).Scan(&exists)
			if !exists {
				code = cand
				break
			}
		}
		if code == "" {
			code = fmt.Sprintf("TERM-%d", nextID)
		}
	}
	err := r.pool.QueryRow(ctx, `
		INSERT INTO public.t_terminal (terminal_id, terminal_code, terminal_name, outlet_id, machine_name, ip_address, mac_address, is_active, created_at, updated_at)
		VALUES ($1, $2, $3, $4, NULLIF($5, ''), NULLIF($6, ''), NULLIF($7, ''), $8, NOW(), NOW())
		RETURNING terminal_id, terminal_code, terminal_name, outlet_id, machine_name, ip_address, COALESCE(is_active, true)
	`, nextID, code, name, in.OutletID, derefString(in.MachineName), derefString(in.IPAddress), derefString(in.MacAddress), in.IsActive).
		Scan(&out.TerminalID, &out.TerminalCode, &out.TerminalName, &out.OutletID, &out.MachineName, &out.IPAddress, &out.IsActive)
	if err != nil {
		return nil, err
	}
	r.RecordAuditLog(ctx, actor, "INSERT", "t_terminal", code, nil, out, "", "Tambah master terminal POS")
	return &out, nil
}

func (r *BackofficeRepository) SetTerminalStatus(ctx context.Context, terminalID int64, active bool, actor string) error {
	_, err := r.pool.Exec(ctx, `
		UPDATE public.t_terminal SET is_active = $2, updated_at = NOW() WHERE terminal_id = $1
	`, terminalID, active)
	if err == nil {
		r.RecordAuditLog(ctx, actor, "UPDATE", "t_terminal", strconv.FormatInt(terminalID, 10), nil, map[string]any{"is_active": active}, "", "Toggle status terminal POS")
	}
	return err
}

// --- 4. HARDWARE SETTINGS (t_terminal_setting / frmSettingHardware 4-Tab) ---

func defaultHardwareSetting(terminalName string) domain.TerminalHardwareSetting {
	term := strings.TrimSpace(terminalName)
	if term == "" {
		term = "TERM-01"
	}
	return domain.TerminalHardwareSetting{
		TerminalName:          term,
		DisplayMode:           "Universal Web/HDMI",
		CustomerDisplayPort:   "/display/" + term,
		DisplayPairingCode:    "SEC-1024",
		IsShowDisplay:         true,
		IsShowAds:             true,
		PrinterName:           "Default Thermal Printer",
		ReportPrinterName:     "",
		PaperSize:             "80mm",
		PrintMode:             1,
		PrinterConnectionType: 0,
		IsAutoCut:             true,
		IsAutoPrint:           true,
		RawPrintLineCount:     4,
		FooterMessage:         "",
		ShopNameHeader:        "",
		ShopAddressHeader:     "",
		LogoURL:               "",
		LabelPrinterName:      "",
		LabelProtocol:         "TSPL",
		LabelMediaSensor:      "GAP",
		LabelPresetName:       "33 x 15 mm (2 Kolom - Xprinter)",
		LabelCols:             2,
		LabelWidthMM:          33,
		LabelHeightMM:         15,
		LabelGapColMM:         2,
		LabelGapRowMM:         2,
		LabelBmOffsetMM:       0,
		LabelOffsetXMM:        1.5,
		LabelOffsetYMM:        1.0,
		LabelDPI:              203,
		LabelDarkness:         8,
		LabelSpeed:            4,
		LabelBarcodeHeight:    44,
		LabelShowName:         true,
		LabelShowPrice:        true,
		CashDrawerPort:        "Printer Driven",
		IsAutoOpenDrawer:      true,
	}
}

const hardwareSelectCols = `
	setting_id,
	COALESCE(terminal_name, ''),
	COALESCE(display_mode, 'Universal Web/HDMI'),
	COALESCE(customer_display_port, ''),
	COALESCE(display_pairing_code, ''),
	COALESCE(is_show_display, true),
	COALESCE(is_show_ads, true),
	COALESCE(printer_name, ''),
	COALESCE(report_printer_name, ''),
	COALESCE(paper_size, '80mm'),
	COALESCE(print_mode, 1),
	COALESCE(printer_connection_type, 0),
	COALESCE(is_auto_cut, true),
	COALESCE(is_auto_print, true),
	COALESCE(raw_print_line_count, 4),
	COALESCE(footer_message, ''),
	COALESCE(shop_name_header, ''),
	COALESCE(shop_address_header, ''),
	COALESCE(logo_url, ''),
	COALESCE(label_printer_name, ''),
	COALESCE(label_protocol, 'TSPL'),
	COALESCE(label_media_sensor, 'GAP'),
	COALESCE(label_preset_name, '33 x 15 mm (2 Kolom - Xprinter)'),
	COALESCE(label_cols, 2),
	COALESCE(label_width_mm, 33)::float8,
	COALESCE(label_height_mm, 15)::float8,
	COALESCE(label_gap_col_mm, 2)::float8,
	COALESCE(label_gap_row_mm, 2)::float8,
	COALESCE(label_bm_offset_mm, 0)::float8,
	COALESCE(label_offset_x_mm, 1.5)::float8,
	COALESCE(label_offset_y_mm, 1.0)::float8,
	COALESCE(label_dpi, 203),
	COALESCE(label_darkness, 8),
	COALESCE(label_speed, 4),
	COALESCE(label_barcode_height, 44),
	COALESCE(label_show_name, true),
	COALESCE(label_show_price, true),
	COALESCE(cash_drawer_port, 'Printer Driven'),
	COALESCE(is_auto_open_drawer, true),
	COALESCE(TO_CHAR(updated_at, 'YYYY-MM-DD HH24:MI:SS'), ''),
	COALESCE(updated_by, '')
`

func scanHardwareRow(scan func(dest ...any) error, h *domain.TerminalHardwareSetting) error {
	return scan(
		&h.SettingID, &h.TerminalName,
		&h.DisplayMode, &h.CustomerDisplayPort, &h.DisplayPairingCode, &h.IsShowDisplay, &h.IsShowAds,
		&h.PrinterName, &h.ReportPrinterName, &h.PaperSize, &h.PrintMode, &h.PrinterConnectionType,
		&h.IsAutoCut, &h.IsAutoPrint, &h.RawPrintLineCount, &h.FooterMessage,
		&h.ShopNameHeader, &h.ShopAddressHeader, &h.LogoURL,
		&h.LabelPrinterName, &h.LabelProtocol, &h.LabelMediaSensor, &h.LabelPresetName,
		&h.LabelCols, &h.LabelWidthMM, &h.LabelHeightMM, &h.LabelGapColMM, &h.LabelGapRowMM,
		&h.LabelBmOffsetMM, &h.LabelOffsetXMM, &h.LabelOffsetYMM, &h.LabelDPI,
		&h.LabelDarkness, &h.LabelSpeed, &h.LabelBarcodeHeight, &h.LabelShowName, &h.LabelShowPrice,
		&h.CashDrawerPort, &h.IsAutoOpenDrawer,
		&h.UpdatedAt, &h.UpdatedBy,
	)
}

func (r *BackofficeRepository) ListHardwareSettings(ctx context.Context) ([]domain.TerminalHardwareSetting, error) {
	rows, err := r.pool.Query(ctx, `SELECT `+hardwareSelectCols+` FROM public.t_terminal_setting ORDER BY terminal_name ASC`)
	if err != nil {
		return nil, err
	}
	defer rows.Close()

	out := make([]domain.TerminalHardwareSetting, 0)
	for rows.Next() {
		var h domain.TerminalHardwareSetting
		if err := scanHardwareRow(rows.Scan, &h); err != nil {
			return nil, err
		}
		out = append(out, h)
	}
	return out, rows.Err()
}

func (r *BackofficeRepository) GetHardwareSetting(ctx context.Context, terminalName string) (*domain.TerminalHardwareSetting, error) {
	term := strings.TrimSpace(terminalName)
	if term == "" {
		term = "TERM-01"
	}
	var h domain.TerminalHardwareSetting
	err := scanHardwareRow(r.pool.QueryRow(ctx, `
		SELECT `+hardwareSelectCols+`
		FROM public.t_terminal_setting
		WHERE LOWER(terminal_name) = LOWER($1)
		LIMIT 1
	`, term).Scan, &h)
	if err != nil {
		def := defaultHardwareSetting(term)
		return &def, nil
	}
	return &h, nil
}

func (r *BackofficeRepository) SaveHardwareSetting(ctx context.Context, in domain.TerminalHardwareSetting, actor string) (*domain.TerminalHardwareSetting, error) {
	// Printer driver names are device-local cache only; never persist to DB.
	in.PrinterName = ""
	in.ReportPrinterName = ""
	in.LabelPrinterName = ""

	term := strings.TrimSpace(in.TerminalName)
	if term == "" {
		return nil, fmt.Errorf("terminal_name wajib diisi")
	}
	if strings.TrimSpace(in.PaperSize) == "" {
		in.PaperSize = "80mm"
	}
	if strings.TrimSpace(in.DisplayMode) == "" {
		in.DisplayMode = "Universal Web/HDMI"
	}
	if strings.TrimSpace(in.LabelProtocol) == "" {
		in.LabelProtocol = "TSPL"
	}
	if strings.TrimSpace(in.LabelMediaSensor) == "" {
		in.LabelMediaSensor = "GAP"
	}
	if in.LabelCols <= 0 {
		in.LabelCols = 2
	}
	if in.LabelWidthMM <= 0 {
		in.LabelWidthMM = 33
	}
	if in.LabelHeightMM <= 0 {
		in.LabelHeightMM = 15
	}
	if in.LabelDPI <= 0 {
		in.LabelDPI = 203
	}
	if in.LabelDarkness <= 0 {
		in.LabelDarkness = 8
	}
	if in.LabelSpeed <= 0 {
		in.LabelSpeed = 4
	}
	if in.LabelBarcodeHeight <= 0 {
		in.LabelBarcodeHeight = 44
	}
	if in.RawPrintLineCount < 0 {
		in.RawPrintLineCount = 4
	}

	var existingID int64
	_ = r.pool.QueryRow(ctx, `
		SELECT setting_id FROM public.t_terminal_setting WHERE LOWER(terminal_name) = LOWER($1) LIMIT 1
	`, term).Scan(&existingID)

	if existingID > 0 {
		_, err := r.pool.Exec(ctx, `
			UPDATE public.t_terminal_setting
			SET terminal_name = $2,
			    display_mode = $3,
			    customer_display_port = $4,
			    display_pairing_code = $5,
			    is_show_display = $6,
			    is_show_ads = $7,
			    printer_name = $8,
			    report_printer_name = $9,
			    paper_size = $10,
			    print_mode = $11,
			    printer_connection_type = $12,
			    is_auto_cut = $13,
			    is_auto_print = $14,
			    raw_print_line_count = $15,
			    footer_message = $16,
			    shop_name_header = $17,
			    shop_address_header = $18,
			    logo_url = $19,
			    label_printer_name = $20,
			    label_protocol = $21,
			    label_media_sensor = $22,
			    label_preset_name = $23,
			    label_cols = $24,
			    label_width_mm = $25,
			    label_height_mm = $26,
			    label_gap_col_mm = $27,
			    label_gap_row_mm = $28,
			    label_bm_offset_mm = $29,
			    label_offset_x_mm = $30,
			    label_offset_y_mm = $31,
			    label_dpi = $32,
			    label_darkness = $33,
			    label_speed = $34,
			    label_barcode_height = $35,
			    label_show_name = $36,
			    label_show_price = $37,
			    cash_drawer_port = $38,
			    is_auto_open_drawer = $39,
			    updated_at = NOW(),
			    updated_by = $40
			WHERE setting_id = $1
		`, existingID, term,
			strings.TrimSpace(in.DisplayMode), strings.TrimSpace(in.CustomerDisplayPort), strings.TrimSpace(in.DisplayPairingCode),
			in.IsShowDisplay, in.IsShowAds,
			strings.TrimSpace(in.PrinterName), strings.TrimSpace(in.ReportPrinterName), strings.TrimSpace(in.PaperSize),
			in.PrintMode, in.PrinterConnectionType, in.IsAutoCut, in.IsAutoPrint, in.RawPrintLineCount,
			strings.TrimSpace(in.FooterMessage), strings.TrimSpace(in.ShopNameHeader), strings.TrimSpace(in.ShopAddressHeader), strings.TrimSpace(in.LogoURL),
			strings.TrimSpace(in.LabelPrinterName), strings.TrimSpace(in.LabelProtocol), strings.TrimSpace(in.LabelMediaSensor), strings.TrimSpace(in.LabelPresetName),
			in.LabelCols, in.LabelWidthMM, in.LabelHeightMM, in.LabelGapColMM, in.LabelGapRowMM,
			in.LabelBmOffsetMM, in.LabelOffsetXMM, in.LabelOffsetYMM, in.LabelDPI,
			in.LabelDarkness, in.LabelSpeed, in.LabelBarcodeHeight, in.LabelShowName, in.LabelShowPrice,
			strings.TrimSpace(in.CashDrawerPort), in.IsAutoOpenDrawer, actor)
		if err != nil {
			return nil, err
		}
	} else {
		var nextID int64
		_ = r.pool.QueryRow(ctx, `SELECT COALESCE(MAX(setting_id), 0) + 1 FROM public.t_terminal_setting`).Scan(&nextID)
		_, err := r.pool.Exec(ctx, `
			INSERT INTO public.t_terminal_setting (
				setting_id, tenant_id, terminal_name,
				display_mode, customer_display_port, display_pairing_code, is_show_display, is_show_ads,
				printer_name, report_printer_name, paper_size, print_mode, printer_connection_type,
				is_auto_cut, is_auto_print, raw_print_line_count, footer_message,
				shop_name_header, shop_address_header, logo_url,
				label_printer_name, label_protocol, label_media_sensor, label_preset_name,
				label_cols, label_width_mm, label_height_mm, label_gap_col_mm, label_gap_row_mm,
				label_bm_offset_mm, label_offset_x_mm, label_offset_y_mm, label_dpi,
				label_darkness, label_speed, label_barcode_height, label_show_name, label_show_price,
				cash_drawer_port, is_auto_open_drawer, updated_at, updated_by
			) VALUES (
				$1, $2, $3,
				$4, $5, $6, $7, $8,
				$9, $10, $11, $12, $13,
				$14, $15, $16, $17,
				$18, $19, $20,
				$21, $22, $23, $24,
				$25, $26, $27, $28, $29,
				$30, $31, $32, $33,
				$34, $35, $36, $37, $38,
				$39, $40, NOW(), $41
			)
		`, nextID, effectiveWriteTenantID(ctx), term,
			strings.TrimSpace(in.DisplayMode), strings.TrimSpace(in.CustomerDisplayPort), strings.TrimSpace(in.DisplayPairingCode),
			in.IsShowDisplay, in.IsShowAds,
			strings.TrimSpace(in.PrinterName), strings.TrimSpace(in.ReportPrinterName), strings.TrimSpace(in.PaperSize),
			in.PrintMode, in.PrinterConnectionType, in.IsAutoCut, in.IsAutoPrint, in.RawPrintLineCount,
			strings.TrimSpace(in.FooterMessage), strings.TrimSpace(in.ShopNameHeader), strings.TrimSpace(in.ShopAddressHeader), strings.TrimSpace(in.LogoURL),
			strings.TrimSpace(in.LabelPrinterName), strings.TrimSpace(in.LabelProtocol), strings.TrimSpace(in.LabelMediaSensor), strings.TrimSpace(in.LabelPresetName),
			in.LabelCols, in.LabelWidthMM, in.LabelHeightMM, in.LabelGapColMM, in.LabelGapRowMM,
			in.LabelBmOffsetMM, in.LabelOffsetXMM, in.LabelOffsetYMM, in.LabelDPI,
			in.LabelDarkness, in.LabelSpeed, in.LabelBarcodeHeight, in.LabelShowName, in.LabelShowPrice,
			strings.TrimSpace(in.CashDrawerPort), in.IsAutoOpenDrawer, actor)
		if err != nil {
			return nil, err
		}
	}
	r.RecordAuditLog(ctx, actor, "UPSERT", "t_terminal_setting", term, nil, in, "", "Update pengaturan hardware & logo nota terminal POS")
	return r.GetHardwareSetting(ctx, term)
}

// --- 5. COMMUNICATION SETTINGS (t_email_config + t_app_config) ---

func normalizeIndoWhatsAppNumber(raw string) string {
	var b strings.Builder
	for _, r := range raw {
		if r >= '0' && r <= '9' {
			b.WriteRune(r)
		}
	}
	digits := b.String()
	if digits == "" {
		return ""
	}
	if strings.HasPrefix(digits, "0") {
		digits = "62" + digits[1:]
	} else if strings.HasPrefix(digits, "8") {
		digits = "62" + digits
	}
	if len(digits) < 9 || len(digits) > 16 {
		return ""
	}
	return digits
}

func (r *BackofficeRepository) GetCommunicationSettings(ctx context.Context) (*domain.CommunicationSettings, error) {
	out := &domain.CommunicationSettings{
		SMTPPort:          587,
		IsSSL:             true,
		SupportWAEnabled:  true,
		WaSendMode:        "wa_me",
		WaFallbackToWaMe:  true,
		WaAutoSendReceipt: true,
		WaAuthMode:        "waha",
		WaSessionName:     "default",
	}
	_ = r.pool.QueryRow(ctx, `
		SELECT COALESCE(smtp_host, ''), COALESCE(smtp_port, 587), COALESCE(smtp_user, ''),
		       COALESCE(smtp_pass, ''), COALESCE(sender_name, ''), COALESCE(is_ssl, true)
		FROM public.t_email_config
		ORDER BY id DESC
		LIMIT 1
	`).Scan(&out.SMTPHost, &out.SMTPPort, &out.SMTPUser, &out.SMTPPass, &out.SenderName, &out.IsSSL)

	rows, err := r.pool.Query(ctx, `
		SELECT config_key, COALESCE(config_value, '')
		FROM public.t_app_config
		WHERE config_key IN (
			'WA_API_URL', 'WA_API_TOKEN', 'WA_DEFAULT_NUMBER', 'WA_SEND_MODE', 'WA_FALLBACK_TO_WAME', 'WA_AUTO_SEND_RECEIPT', 'WA_AUTH_MODE', 'WA_SESSION_NAME',
			'TELEGRAM_BOT_TOKEN', 'TELEGRAM_CHAT_ID',
			'support.whatsapp_enabled', 'support.whatsapp_supervisor_default', 'support.whatsapp_helpdesk_number'
		)
	`)
	if err == nil {
		defer rows.Close()
		for rows.Next() {
			var k, v string
			if err := rows.Scan(&k, &v); err != nil {
				continue
			}
			switch k {
			case "WA_API_URL":
				out.WaAPIURL = v
			case "WA_API_TOKEN":
				out.WaAPIToken = v
			case "WA_DEFAULT_NUMBER":
				out.WaDefaultNumber = v
			case "WA_SEND_MODE":
				if strings.EqualFold(strings.TrimSpace(v), "gateway") {
					out.WaSendMode = "gateway"
				} else {
					out.WaSendMode = "wa_me"
				}
			case "WA_FALLBACK_TO_WAME":
				out.WaFallbackToWaMe = !strings.EqualFold(strings.TrimSpace(v), "false") && strings.TrimSpace(v) != "0"
			case "WA_AUTO_SEND_RECEIPT":
				out.WaAutoSendReceipt = !strings.EqualFold(strings.TrimSpace(v), "false") && strings.TrimSpace(v) != "0"
			case "WA_AUTH_MODE":
				switch strings.ToLower(strings.TrimSpace(v)) {
				case "evolution", "waha", "bearer", "x-api-key", "body", "raw":
					out.WaAuthMode = strings.ToLower(strings.TrimSpace(v))
				default:
					out.WaAuthMode = "waha"
				}
			case "WA_SESSION_NAME":
				if strings.TrimSpace(v) != "" {
					out.WaSessionName = strings.TrimSpace(v)
				}

			case "TELEGRAM_BOT_TOKEN":
				out.TelegramToken = v
			case "TELEGRAM_CHAT_ID":
				out.TelegramChatID = v
			case "support.whatsapp_enabled":
				out.SupportWAEnabled = !strings.EqualFold(strings.TrimSpace(v), "false") && strings.TrimSpace(v) != "0"
			case "support.whatsapp_supervisor_default":
				out.SupportWASupervisor = v
			case "support.whatsapp_helpdesk_number":
				out.SupportWAHelpdesk = v
			}
		}
	}
	return out, nil
}

func (r *BackofficeRepository) SaveCommunicationSettings(ctx context.Context, in domain.CommunicationSettings, actor string) (*domain.CommunicationSettings, error) {
	if in.SMTPPort <= 0 {
		in.SMTPPort = 587
	}
	normSup := normalizeIndoWhatsAppNumber(in.SupportWASupervisor)
	if normSup == "" {
		normSup = strings.TrimSpace(in.SupportWASupervisor)
	}
	normHelp := normalizeIndoWhatsAppNumber(in.SupportWAHelpdesk)
	if normHelp == "" {
		normHelp = strings.TrimSpace(in.SupportWAHelpdesk)
	}
	waSendMode := "wa_me"
	if strings.EqualFold(strings.TrimSpace(in.WaSendMode), "gateway") {
		waSendMode = "gateway"
	}
	waFallbackVal := "false"
	if in.WaFallbackToWaMe {
		waFallbackVal = "true"
	}
	waAutoSendVal := "false"
	if in.WaAutoSendReceipt {
		waAutoSendVal = "true"
	}
	waAuthMode := strings.ToLower(strings.TrimSpace(in.WaAuthMode))
	if waAuthMode != "evolution" && waAuthMode != "waha" && waAuthMode != "bearer" && waAuthMode != "x-api-key" && waAuthMode != "body" && waAuthMode != "raw" {
		waAuthMode = "waha"
	}
	waSessionName := strings.TrimSpace(in.WaSessionName)
	if waSessionName == "" {
		waSessionName = "default"
	}
	enabledVal := "true"
	if !in.SupportWAEnabled {
		enabledVal = "false"
	}

	err := database.WithTx(ctx, r.pool, pgx.TxOptions{}, func(tx pgx.Tx) error {
		if _, err := tx.Exec(ctx, `DELETE FROM public.t_email_config`); err != nil {
			return err
		}
		if _, err := tx.Exec(ctx, `
			INSERT INTO public.t_email_config (id, smtp_host, smtp_port, smtp_user, smtp_pass, sender_name, is_ssl, is_active)
			VALUES (1, $1, $2, $3, $4, $5, $6, true)
		`, strings.TrimSpace(in.SMTPHost), in.SMTPPort, strings.TrimSpace(in.SMTPUser), in.SMTPPass, strings.TrimSpace(in.SenderName), in.IsSSL); err != nil {
			return err
		}

		entries := []struct {
			k, v, d string
		}{
			{"WA_API_URL", strings.TrimSpace(in.WaAPIURL), "WhatsApp Gateway API Endpoint URL"},
			{"WA_API_TOKEN", strings.TrimSpace(in.WaAPIToken), "WhatsApp Gateway API Token"},
			{"WA_DEFAULT_NUMBER", strings.TrimSpace(in.WaDefaultNumber), "Nomor WhatsApp Pengirim / Default"},
			{"WA_SEND_MODE", waSendMode, "Mode kirim WhatsApp POS (gateway / wa_me)"},
			{"WA_FALLBACK_TO_WAME", waFallbackVal, "Fallback otomatis ke wa.me jika Gateway WA gagal"},
			{"WA_AUTO_SEND_RECEIPT", waAutoSendVal, "Otomatis kirim struk PDF via WA Gateway setelah checkout jika customer punya nomor HP"},
			{"WA_AUTH_MODE", waAuthMode, "Format autentikasi token WA Gateway (raw / bearer / x-api-key / body)"},
			{"WA_SESSION_NAME", waSessionName, "Nama session WAHA (default: default)"},
			{"TELEGRAM_BOT_TOKEN", strings.TrimSpace(in.TelegramToken), "Telegram Bot API Token"},
			{"TELEGRAM_CHAT_ID", strings.TrimSpace(in.TelegramChatID), "Telegram Group / Admin Chat ID"},
			{"support.whatsapp_enabled", enabledVal, "Aktifkan tombol bantuan & eskalasi WhatsApp kontekstual"},
			{"support.whatsapp_supervisor_default", normSup, "Nomor WA Supervisor default (fallback bila outlet belum punya nomor PIC)"},
			{"support.whatsapp_helpdesk_number", normHelp, "Nomor WA Helpdesk IT global SYSPro POS"},
		}
		for _, e := range entries {
			if err := upsertAppConfigTx(ctx, tx, e.k, e.v, e.d, "COMMUNICATION"); err != nil {
				return err
			}
		}
		return nil
	})
	if err != nil {
		return nil, err
	}
	r.RecordAuditLog(ctx, actor, "UPDATE", "t_email_config", "communication", nil, map[string]any{
		"smtp_host": in.SMTPHost, "smtp_port": in.SMTPPort, "smtp_user": in.SMTPUser,
		"wa_api_url": in.WaAPIURL, "telegram_chat_id": in.TelegramChatID,
		"support_whatsapp_enabled":            in.SupportWAEnabled,
		"support_whatsapp_supervisor_default": normSup,
		"support_whatsapp_helpdesk_number":    normHelp,
	}, "", "Update pengaturan komunikasi (Email SMTP, WhatsApp, Telegram, Support WA)")
	return r.GetCommunicationSettings(ctx)
}

// GetPublicSupportContacts returns normalized WhatsApp contacts for Supervisor (outlet PIC -> default)
// and IT Helpdesk without exposing any sensitive credentials or tokens.
func (r *BackofficeRepository) GetPublicSupportContacts(ctx context.Context, outletID int64) (*domain.PublicSupportContacts, error) {
	out := &domain.PublicSupportContacts{
		Enabled:          true,
		SupervisorSource: "NONE",
	}

	var defaultSup, helpdesk, waFallback string
	rows, err := r.pool.Query(ctx, `
		SELECT config_key, COALESCE(config_value, '')
		FROM public.t_app_config
		WHERE config_key IN (
			'support.whatsapp_enabled',
			'support.whatsapp_supervisor_default',
			'support.whatsapp_helpdesk_number',
			'WA_DEFAULT_NUMBER'
		)
	`)
	if err == nil {
		defer rows.Close()
		for rows.Next() {
			var k, v string
			if err := rows.Scan(&k, &v); err != nil {
				continue
			}
			switch k {
			case "support.whatsapp_enabled":
				out.Enabled = !strings.EqualFold(strings.TrimSpace(v), "false") && strings.TrimSpace(v) != "0"
			case "support.whatsapp_supervisor_default":
				defaultSup = normalizeIndoWhatsAppNumber(v)
			case "support.whatsapp_helpdesk_number":
				helpdesk = normalizeIndoWhatsAppNumber(v)
			case "WA_DEFAULT_NUMBER":
				waFallback = normalizeIndoWhatsAppNumber(v)
			}
		}
	}

	if !out.Enabled {
		return out, nil
	}

	if outletID > 0 {
		var oName, oPhone string
		if qErr := r.pool.QueryRow(ctx, `
			SELECT COALESCE(outlet_name, ''), COALESCE(phone, '')
			FROM public.t_org_outlet
			WHERE outlet_id = $1
			LIMIT 1
		`, outletID).Scan(&oName, &oPhone); qErr == nil {
			out.OutletName = strings.TrimSpace(oName)
			if normOutlet := normalizeIndoWhatsAppNumber(oPhone); normOutlet != "" {
				out.SupervisorNumber = normOutlet
				out.SupervisorSource = "OUTLET"
			}
		}
	}

	if out.SupervisorNumber == "" && defaultSup != "" {
		out.SupervisorNumber = defaultSup
		out.SupervisorSource = "DEFAULT"
	} else if out.SupervisorNumber == "" && waFallback != "" {
		out.SupervisorNumber = waFallback
		out.SupervisorSource = "FALLBACK"
	}

	if helpdesk != "" {
		out.HelpdeskNumber = helpdesk
	} else if waFallback != "" {
		out.HelpdeskNumber = waFallback
	}

	return out, nil
}
