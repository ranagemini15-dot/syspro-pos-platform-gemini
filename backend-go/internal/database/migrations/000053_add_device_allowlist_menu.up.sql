-- Migration 000053: Add dedicated Backoffice menu for Enterprise Device Allowlist (frmDeviceAllowlist)
-- Parent 8 (Pengaturan Toko & Perangkat), route: /backoffice/settings/device-allowlist
-- Strictly Admin (role_id = 1) and Developer (role_id = 99) ONLY (NEVER Cashier role_id = 2).

BEGIN;

DO $$
DECLARE
    v_parent_id INTEGER;
    v_menu_id   INTEGER;
BEGIN
    SELECT menu_id INTO v_parent_id
    FROM public.t_menu
    WHERE menu_id = 8
    LIMIT 1;

    SELECT menu_id INTO v_menu_id
    FROM public.t_menu
    WHERE LOWER(COALESCE(form_name, '')) = 'frmdeviceallowlist'
       OR LOWER(COALESCE(menu_url, '')) LIKE '%.frmdeviceallowlist'
    LIMIT 1;

    IF v_menu_id IS NULL THEN
        SELECT COALESCE(MAX(menu_id), 106) + 1 INTO v_menu_id FROM public.t_menu;
        INSERT INTO public.t_menu (
            menu_id, parent_id, menu_name, menu_caption, menu_icon,
            menu_url, form_name, web_route, menu_order, is_active, is_web_enabled,
            created_by, created_at, updated_by, updated_at
        )
        VALUES (
            v_menu_id, v_parent_id, 'Device Allowlist & Aktivasi', 'Device Allowlist & Aktivasi', 'shield_icon',
            'Retail.frmDeviceAllowlist', 'frmDeviceAllowlist', '/backoffice/settings/device-allowlist', 11, 'Y', TRUE,
            'migration-000053', NOW(), 'migration-000053', NOW()
        );
    ELSE
        UPDATE public.t_menu
        SET parent_id      = COALESCE(v_parent_id, parent_id),
            menu_name      = 'Device Allowlist & Aktivasi',
            menu_caption   = 'Device Allowlist & Aktivasi',
            menu_icon      = 'shield_icon',
            menu_url       = 'Retail.frmDeviceAllowlist',
            form_name      = 'frmDeviceAllowlist',
            web_route      = '/backoffice/settings/device-allowlist',
            menu_order     = 11,
            is_active      = 'Y',
            is_web_enabled = TRUE,
            updated_by     = 'migration-000053',
            updated_at     = NOW()
        WHERE menu_id = v_menu_id;
    END IF;

    PERFORM setval(
        pg_get_serial_sequence('public.t_menu', 'menu_id'),
        COALESCE((SELECT MAX(menu_id) FROM public.t_menu), 1),
        TRUE
    );

    DELETE FROM public.t_role_menu_access
    WHERE menu_id = v_menu_id AND role_id IN (1, 99);

    INSERT INTO public.t_role_menu_access (
        role_id, menu_id, can_view, can_add, can_edit, can_delete,
        created_by, created_at, updated_by, updated_at
    )
    SELECT r.role_id, v_menu_id, TRUE, TRUE, TRUE, TRUE,
           'migration-000053', NOW(), 'migration-000053', NOW()
    FROM public.t_user_role r
    WHERE r.role_id IN (1, 99);
END $$;

COMMIT;
