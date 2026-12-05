-- Migration 000047: Dedicated Backoffice Menu for Landing Page & CMS Wisata Quran (frmWisataQuranCMS)
BEGIN;

DO $$
DECLARE
    v_parent_id INTEGER;
    v_menu_id   INTEGER;
    v_spv_role  INTEGER;
BEGIN
    SELECT menu_id INTO v_parent_id
    FROM public.t_menu
    WHERE menu_id = 35
       OR LOWER(COALESCE(menu_name, '')) LIKE '%promosi%'
    ORDER BY CASE WHEN menu_id = 35 THEN 0 ELSE 1 END
    LIMIT 1;

    SELECT menu_id INTO v_menu_id
    FROM public.t_menu
    WHERE LOWER(COALESCE(form_name, '')) = 'frmwisataqurancms'
       OR LOWER(COALESCE(menu_url, '')) LIKE '%frmwisataqurancms%'
    LIMIT 1;

    IF v_menu_id IS NULL THEN
        SELECT COALESCE(MAX(menu_id), 100) + 1 INTO v_menu_id FROM public.t_menu;
        INSERT INTO public.t_menu (
            menu_id, parent_id, menu_name, menu_caption, menu_icon,
            menu_url, form_name, web_route, menu_order, is_active, is_web_enabled,
            created_by, created_at, updated_by, updated_at
        )
        VALUES (
            v_menu_id, v_parent_id, 'CMS & Landing Page Wisata', 'CMS & Landing Page Wisata', 'globe_icon',
            'Retail.frmWisataQuranCMS', 'frmWisataQuranCMS', '/backoffice/event-calendar?tab=cms', 6, 'Y', TRUE,
            'migration-000047', NOW(), 'migration-000047', NOW()
        );
    ELSE
        UPDATE public.t_menu
        SET parent_id      = COALESCE(v_parent_id, parent_id),
            menu_name      = 'CMS & Landing Page Wisata',
            menu_caption   = 'CMS & Landing Page Wisata',
            menu_icon      = 'globe_icon',
            menu_url       = 'Retail.frmWisataQuranCMS',
            form_name      = 'frmWisataQuranCMS',
            web_route      = '/backoffice/event-calendar?tab=cms',
            menu_order     = 6,
            is_active      = 'Y',
            is_web_enabled = TRUE,
            updated_by     = 'migration-000047',
            updated_at     = NOW()
        WHERE menu_id = v_menu_id;
    END IF;

    PERFORM setval(
        pg_get_serial_sequence('public.t_menu', 'menu_id'),
        COALESCE((SELECT MAX(menu_id) FROM public.t_menu), 1),
        TRUE
    );

    -- Grant access to Administrator (1) and Developer (99)
    DELETE FROM public.t_role_menu_access
    WHERE menu_id = v_menu_id AND role_id IN (1, 99);

    INSERT INTO public.t_role_menu_access (
        role_id, menu_id, can_view, can_add, can_edit, can_delete,
        created_by, created_at, updated_by, updated_at
    )
    SELECT r.role_id, v_menu_id, TRUE, TRUE, TRUE, TRUE,
           'migration-000047', NOW(), 'migration-000047', NOW()
    FROM public.t_user_role r
    WHERE r.role_id IN (1, 99);

    -- Grant access to SPV Acara / Event role
    SELECT role_id INTO v_spv_role
    FROM public.t_user_role
    WHERE LOWER(COALESCE(role_name, '')) LIKE '%spv acara%'
       OR LOWER(COALESCE(role_name, '')) LIKE '%spv event%'
    ORDER BY role_id ASC
    LIMIT 1;

    IF v_spv_role IS NOT NULL THEN
        DELETE FROM public.t_role_menu_access
        WHERE menu_id = v_menu_id AND role_id = v_spv_role;

        INSERT INTO public.t_role_menu_access (
            role_id, menu_id, can_view, can_add, can_edit, can_delete,
            created_by, created_at, updated_by, updated_at
        )
        VALUES (
            v_spv_role, v_menu_id, TRUE, TRUE, TRUE, TRUE,
            'migration-000047', NOW(), 'migration-000047', NOW()
        );
    END IF;
END $$;

COMMIT;
