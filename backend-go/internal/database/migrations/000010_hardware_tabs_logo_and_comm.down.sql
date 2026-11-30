DELETE FROM public.t_role_menu_access
WHERE menu_id IN (SELECT menu_id FROM public.t_menu WHERE web_route = '/backoffice/settings/communication');

DELETE FROM public.t_menu WHERE web_route = '/backoffice/settings/communication';

ALTER TABLE public.t_terminal_setting
    DROP COLUMN IF EXISTS display_mode,
    DROP COLUMN IF EXISTS display_pairing_code,
    DROP COLUMN IF EXISTS is_show_display,
    DROP COLUMN IF EXISTS is_show_ads,
    DROP COLUMN IF EXISTS shop_name_header,
    DROP COLUMN IF EXISTS shop_address_header,
    DROP COLUMN IF EXISTS logo_url,
    DROP COLUMN IF EXISTS label_printer_name,
    DROP COLUMN IF EXISTS label_protocol,
    DROP COLUMN IF EXISTS label_media_sensor,
    DROP COLUMN IF EXISTS label_preset_name,
    DROP COLUMN IF EXISTS label_cols,
    DROP COLUMN IF EXISTS label_width_mm,
    DROP COLUMN IF EXISTS label_height_mm,
    DROP COLUMN IF EXISTS label_gap_col_mm,
    DROP COLUMN IF EXISTS label_gap_row_mm,
    DROP COLUMN IF EXISTS label_bm_offset_mm,
    DROP COLUMN IF EXISTS label_offset_x_mm,
    DROP COLUMN IF EXISTS label_offset_y_mm,
    DROP COLUMN IF EXISTS label_dpi,
    DROP COLUMN IF EXISTS label_darkness,
    DROP COLUMN IF EXISTS label_speed,
    DROP COLUMN IF EXISTS label_barcode_height,
    DROP COLUMN IF EXISTS label_show_name,
    DROP COLUMN IF EXISTS label_show_price;
