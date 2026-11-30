-- Extend public.t_terminal_setting to support full legacy frmSettingHardware tabs:
-- 1) Customer Display (CFD), 2) Printer Kasir + Identitas Toko & Logo Nota, 3) Printer Label/Barcode, 4) Cash Drawer
ALTER TABLE public.t_terminal_setting
    ADD COLUMN IF NOT EXISTS display_mode VARCHAR(50) DEFAULT 'Universal Web/HDMI',
    ADD COLUMN IF NOT EXISTS display_pairing_code VARCHAR(50) DEFAULT '',
    ADD COLUMN IF NOT EXISTS is_show_display BOOLEAN DEFAULT TRUE,
    ADD COLUMN IF NOT EXISTS is_show_ads BOOLEAN DEFAULT TRUE,
    ADD COLUMN IF NOT EXISTS shop_name_header VARCHAR(150) DEFAULT '',
    ADD COLUMN IF NOT EXISTS shop_address_header TEXT DEFAULT '',
    ADD COLUMN IF NOT EXISTS logo_url TEXT DEFAULT '',
    ADD COLUMN IF NOT EXISTS label_printer_name VARCHAR(150) DEFAULT '',
    ADD COLUMN IF NOT EXISTS label_protocol VARCHAR(30) DEFAULT 'TSPL',
    ADD COLUMN IF NOT EXISTS label_media_sensor VARCHAR(30) DEFAULT 'GAP',
    ADD COLUMN IF NOT EXISTS label_preset_name VARCHAR(120) DEFAULT '33 x 15 mm (2 Kolom - Xprinter)',
    ADD COLUMN IF NOT EXISTS label_cols INTEGER DEFAULT 2,
    ADD COLUMN IF NOT EXISTS label_width_mm NUMERIC(8,2) DEFAULT 33,
    ADD COLUMN IF NOT EXISTS label_height_mm NUMERIC(8,2) DEFAULT 15,
    ADD COLUMN IF NOT EXISTS label_gap_col_mm NUMERIC(8,2) DEFAULT 2,
    ADD COLUMN IF NOT EXISTS label_gap_row_mm NUMERIC(8,2) DEFAULT 2,
    ADD COLUMN IF NOT EXISTS label_bm_offset_mm NUMERIC(8,2) DEFAULT 0,
    ADD COLUMN IF NOT EXISTS label_offset_x_mm NUMERIC(8,2) DEFAULT 1.5,
    ADD COLUMN IF NOT EXISTS label_offset_y_mm NUMERIC(8,2) DEFAULT 1.0,
    ADD COLUMN IF NOT EXISTS label_dpi INTEGER DEFAULT 203,
    ADD COLUMN IF NOT EXISTS label_darkness INTEGER DEFAULT 8,
    ADD COLUMN IF NOT EXISTS label_speed INTEGER DEFAULT 4,
    ADD COLUMN IF NOT EXISTS label_barcode_height INTEGER DEFAULT 44,
    ADD COLUMN IF NOT EXISTS label_show_name BOOLEAN DEFAULT TRUE,
    ADD COLUMN IF NOT EXISTS label_show_price BOOLEAN DEFAULT TRUE;

-- Add dedicated Communication Settings menu under Pengaturan (parent_id = 8) if missing
DO $$
DECLARE
    v_menu_id INTEGER;
BEGIN
    SELECT menu_id INTO v_menu_id
    FROM public.t_menu
    WHERE web_route = '/backoffice/settings/communication'
       OR LOWER(COALESCE(form_name, '')) = 'frmsettingcommunication'
    LIMIT 1;

    IF v_menu_id IS NULL THEN
        SELECT COALESCE(MAX(menu_id), 0) + 1 INTO v_menu_id FROM public.t_menu;
        INSERT INTO public.t_menu (menu_id, parent_id, menu_name, form_name, menu_url, web_route, is_web_enabled, menu_order, menu_icon, is_active)
        VALUES (v_menu_id, 8, 'Komunikasi (Email/WA/Telegram)', 'frmSettingCommunication', 'Retail.frmSettingCommunication', '/backoffice/settings/communication', TRUE, 59, 'Mail', TRUE);
    END IF;

    -- Grant access strictly to Developer (99) & Administrator (1) per README §3 Role Isolation
    INSERT INTO public.t_role_menu_access (role_id, menu_id, can_view, can_add, can_edit, can_delete)
    SELECT r_id, v_menu_id, TRUE, TRUE, TRUE, TRUE
    FROM (VALUES (99), (1)) AS roles(r_id)
    WHERE NOT EXISTS (
        SELECT 1 FROM public.t_role_menu_access a WHERE a.role_id = roles.r_id AND a.menu_id = v_menu_id
    );
END $$;
