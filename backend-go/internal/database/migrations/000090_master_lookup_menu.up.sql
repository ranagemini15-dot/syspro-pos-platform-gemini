BEGIN;

DO $$
DECLARE
    v_is_active_bool BOOLEAN := FALSE;
    v_parent_id      INTEGER := 5;
    v_menu_id        INTEGER;
    v_role_id        INTEGER;
BEGIN
    SELECT (data_type = 'boolean') INTO v_is_active_bool
    FROM information_schema.columns
    WHERE table_schema = 'public' AND table_name = 't_menu' AND column_name = 'is_active';

    SELECT menu_id INTO v_parent_id FROM public.t_menu WHERE menu_id = 5 LIMIT 1;

    SELECT menu_id INTO v_menu_id
    FROM public.t_menu
    WHERE LOWER(COALESCE(form_name, '')) = 'frmmasterlookup'
    LIMIT 1;

    IF v_menu_id IS NULL THEN
        SELECT COALESCE(MAX(menu_id), 115) + 1 INTO v_menu_id FROM public.t_menu;
        IF v_is_active_bool THEN
            INSERT INTO public.t_menu (
                menu_id, parent_id, menu_name, menu_caption, menu_icon,
                menu_url, form_name, web_route, menu_order, is_active, is_web_enabled,
                created_by, created_at, updated_by, updated_at
            ) VALUES (
                v_menu_id, v_parent_id, 'Master Kode & Lookup', 'Master Kode & Lookup', 'database_icon',
                'Retail.frmMasterLookup', 'frmMasterLookup', '/backoffice/master/lookup', 15, TRUE, TRUE,
                'migration-lookup-menu', NOW(), 'migration-lookup-menu', NOW()
            );
        ELSE
            INSERT INTO public.t_menu (
                menu_id, parent_id, menu_name, menu_caption, menu_icon,
                menu_url, form_name, web_route, menu_order, is_active, is_web_enabled,
                created_by, created_at, updated_by, updated_at
            ) VALUES (
                v_menu_id, v_parent_id, 'Master Kode & Lookup', 'Master Kode & Lookup', 'database_icon',
                'Retail.frmMasterLookup', 'frmMasterLookup', '/backoffice/master/lookup', 15, 'Y', TRUE,
                'migration-lookup-menu', NOW(), 'migration-lookup-menu', NOW()
            );
        END IF;
    ELSE
        UPDATE public.t_menu
        SET parent_id = COALESCE(v_parent_id, parent_id),
            menu_name = 'Master Kode & Lookup',
            menu_caption = 'Master Kode & Lookup',
            menu_url = 'Retail.frmMasterLookup',
            web_route = '/backoffice/master/lookup',
            is_web_enabled = TRUE,
            updated_by = 'migration-lookup-menu',
            updated_at = NOW()
        WHERE menu_id = v_menu_id;
    END IF;

    DELETE FROM public.t_role_menu_access WHERE menu_id = v_menu_id AND role_id IN (1, 2, 99);
    INSERT INTO public.t_role_menu_access (role_id, menu_id, can_view, can_add, can_edit, can_delete, created_by, created_at, updated_by, updated_at)
    SELECT r.role_id, v_menu_id, TRUE, TRUE, TRUE, TRUE, 'migration-lookup-menu', NOW(), 'migration-lookup-menu', NOW()
    FROM public.t_user_role r WHERE r.role_id IN (1, 99);

    FOR v_role_id IN
        SELECT role_id FROM public.t_user_role
        WHERE role_id NOT IN (1, 2, 99)
          AND (LOWER(COALESCE(role_name,'')) LIKE '%akunt%' OR LOWER(COALESCE(role_name,'')) LIKE '%finance%' OR LOWER(COALESCE(role_name,'')) LIKE '%keuangan%')
    LOOP
        DELETE FROM public.t_role_menu_access WHERE menu_id = v_menu_id AND role_id = v_role_id;
        INSERT INTO public.t_role_menu_access (role_id, menu_id, can_view, can_add, can_edit, can_delete, created_by, created_at, updated_by, updated_at)
        VALUES (v_role_id, v_menu_id, TRUE, FALSE, FALSE, FALSE, 'migration-lookup-menu', NOW(), 'migration-lookup-menu', NOW());
    END LOOP;

    IF pg_get_serial_sequence('public.t_menu', 'menu_id') IS NOT NULL THEN
        PERFORM setval(pg_get_serial_sequence('public.t_menu', 'menu_id'), COALESCE((SELECT MAX(menu_id) FROM public.t_menu), 1), TRUE);
    END IF;
    RAISE NOTICE 'MASTER_LOOKUP_MENU_OK => menu_id=%', v_menu_id;
END $$;

COMMIT;