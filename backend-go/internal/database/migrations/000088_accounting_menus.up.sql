BEGIN;

DO $$
DECLARE
    v_is_active_bool BOOLEAN := FALSE;
    v_group_id       INTEGER;
    v_menu_id        INTEGER;
    v_role_id        INTEGER;
    rec              RECORD;
BEGIN
    SELECT (data_type = 'boolean') INTO v_is_active_bool
    FROM information_schema.columns
    WHERE table_schema = 'public' AND table_name = 't_menu' AND column_name = 'is_active';

    -- 1. Buat / update Grup Induk: Akuntansi & Keuangan
    SELECT menu_id INTO v_group_id
    FROM public.t_menu
    WHERE LOWER(COALESCE(form_name, '')) = 'frmaccountinggroup'
       OR LOWER(COALESCE(menu_name, '')) = 'akuntansi & keuangan'
    LIMIT 1;

    IF v_group_id IS NULL THEN
        SELECT COALESCE(MAX(menu_id), 108) + 1 INTO v_group_id FROM public.t_menu;
        IF v_is_active_bool THEN
            INSERT INTO public.t_menu (
                menu_id, parent_id, menu_name, menu_caption, menu_icon,
                menu_url, form_name, web_route, menu_order, is_active, is_web_enabled,
                created_by, created_at, updated_by, updated_at
            ) VALUES (
                v_group_id, NULL, 'Akuntansi & Keuangan', 'Akuntansi & Keuangan', 'calculator_icon',
                'Retail.frmAccountingGroup', 'frmAccountingGroup', '/backoffice/accounting', 65, TRUE, TRUE,
                'migration-acc-menu', NOW(), 'migration-acc-menu', NOW()
            );
        ELSE
            INSERT INTO public.t_menu (
                menu_id, parent_id, menu_name, menu_caption, menu_icon,
                menu_url, form_name, web_route, menu_order, is_active, is_web_enabled,
                created_by, created_at, updated_by, updated_at
            ) VALUES (
                v_group_id, NULL, 'Akuntansi & Keuangan', 'Akuntansi & Keuangan', 'calculator_icon',
                'Retail.frmAccountingGroup', 'frmAccountingGroup', '/backoffice/accounting', 65, 'Y', TRUE,
                'migration-acc-menu', NOW(), 'migration-acc-menu', NOW()
            );
        END IF;
    ELSE
        UPDATE public.t_menu
        SET menu_name = 'Akuntansi & Keuangan',
            menu_caption = 'Akuntansi & Keuangan',
            form_name = 'frmAccountingGroup',
            web_route = '/backoffice/accounting',
            is_web_enabled = TRUE,
            updated_by = 'migration-acc-menu',
            updated_at = NOW()
        WHERE menu_id = v_group_id;
    END IF;

    -- Beri akses Grup Induk ke Admin (1), Developer (99), & role Finance/Akuntan (Blokir Kasir 2)
    DELETE FROM public.t_role_menu_access WHERE menu_id = v_group_id AND role_id IN (1, 2, 99);
    INSERT INTO public.t_role_menu_access (role_id, menu_id, can_view, can_add, can_edit, can_delete, created_by, created_at, updated_by, updated_at)
    SELECT r.role_id, v_group_id, TRUE, TRUE, TRUE, TRUE, 'migration-acc-menu', NOW(), 'migration-acc-menu', NOW()
    FROM public.t_user_role r WHERE r.role_id IN (1, 99);

    FOR v_role_id IN
        SELECT role_id FROM public.t_user_role
        WHERE role_id NOT IN (1, 2, 99)
          AND (LOWER(COALESCE(role_name,'')) LIKE '%akunt%' OR LOWER(COALESCE(role_name,'')) LIKE '%finance%' OR LOWER(COALESCE(role_name,'')) LIKE '%keuangan%')
    LOOP
        DELETE FROM public.t_role_menu_access WHERE menu_id = v_group_id AND role_id = v_role_id;
        INSERT INTO public.t_role_menu_access (role_id, menu_id, can_view, can_add, can_edit, can_delete, created_by, created_at, updated_by, updated_at)
        VALUES (v_role_id, v_group_id, TRUE, TRUE, TRUE, FALSE, 'migration-acc-menu', NOW(), 'migration-acc-menu', NOW());
    END LOOP;

    -- 2. Buat / update 6 Sub-Menu Akuntansi
    FOR rec IN
        SELECT * FROM (VALUES
            ('frmAccountingCOA',       'Master COA (Daftar Akun)',    'book_icon',      '/backoffice/accounting',                    1),
            ('frmAccountingMapping',   'Mapping Akun Auto-Post',      'git_icon',       '/backoffice/accounting?tab=mapping',        2),
            ('frmAccountingPeriods',   'Periode & Period Lock',       'calendar_icon',  '/backoffice/accounting?tab=periods',        3),
            ('frmAccountingJournals',  'Jurnal Umum & Auto-Post',     'file_icon',      '/backoffice/accounting?tab=journals',       4),
            ('frmAccountingReconcile', 'Rekonsiliasi Bank & EDC/MDR', 'landmark_icon',  '/backoffice/accounting?tab=reconciliation', 5),
            ('frmAccountingReports',   'Laporan Keuangan Enterprise', 'scale_icon',     '/backoffice/accounting?tab=reports',        6)
        ) AS t(form_name, menu_name, menu_icon, web_route, menu_order)
    LOOP
        SELECT menu_id INTO v_menu_id
        FROM public.t_menu
        WHERE LOWER(COALESCE(form_name, '')) = LOWER(rec.form_name)
        LIMIT 1;

        IF v_menu_id IS NULL THEN
            SELECT COALESCE(MAX(menu_id), v_group_id) + 1 INTO v_menu_id FROM public.t_menu;
            IF v_is_active_bool THEN
                INSERT INTO public.t_menu (
                    menu_id, parent_id, menu_name, menu_caption, menu_icon,
                    menu_url, form_name, web_route, menu_order, is_active, is_web_enabled,
                    created_by, created_at, updated_by, updated_at
                ) VALUES (
                    v_menu_id, v_group_id, rec.menu_name, rec.menu_name, rec.menu_icon,
                    'Retail.' || rec.form_name, rec.form_name, rec.web_route, rec.menu_order, TRUE, TRUE,
                    'migration-acc-menu', NOW(), 'migration-acc-menu', NOW()
                );
            ELSE
                INSERT INTO public.t_menu (
                    menu_id, parent_id, menu_name, menu_caption, menu_icon,
                    menu_url, form_name, web_route, menu_order, is_active, is_web_enabled,
                    created_by, created_at, updated_by, updated_at
                ) VALUES (
                    v_menu_id, v_group_id, rec.menu_name, rec.menu_name, rec.menu_icon,
                    'Retail.' || rec.form_name, rec.form_name, rec.web_route, rec.menu_order, 'Y', TRUE,
                    'migration-acc-menu', NOW(), 'migration-acc-menu', NOW()
                );
            END IF;
        ELSE
            UPDATE public.t_menu
            SET parent_id = v_group_id,
                menu_name = rec.menu_name,
                menu_caption = rec.menu_name,
                menu_icon = rec.menu_icon,
                menu_url = 'Retail.' || rec.form_name,
                web_route = rec.web_route,
                menu_order = rec.menu_order,
                is_web_enabled = TRUE,
                updated_by = 'migration-acc-menu',
                updated_at = NOW()
            WHERE menu_id = v_menu_id;
        END IF;

        DELETE FROM public.t_role_menu_access WHERE menu_id = v_menu_id AND role_id IN (1, 2, 99);
        INSERT INTO public.t_role_menu_access (role_id, menu_id, can_view, can_add, can_edit, can_delete, created_by, created_at, updated_by, updated_at)
        SELECT r.role_id, v_menu_id, TRUE, TRUE, TRUE, TRUE, 'migration-acc-menu', NOW(), 'migration-acc-menu', NOW()
        FROM public.t_user_role r WHERE r.role_id IN (1, 99);

        FOR v_role_id IN
            SELECT role_id FROM public.t_user_role
            WHERE role_id NOT IN (1, 2, 99)
              AND (LOWER(COALESCE(role_name,'')) LIKE '%akunt%' OR LOWER(COALESCE(role_name,'')) LIKE '%finance%' OR LOWER(COALESCE(role_name,'')) LIKE '%keuangan%')
        LOOP
            DELETE FROM public.t_role_menu_access WHERE menu_id = v_menu_id AND role_id = v_role_id;
            INSERT INTO public.t_role_menu_access (role_id, menu_id, can_view, can_add, can_edit, can_delete, created_by, created_at, updated_by, updated_at)
            VALUES (v_role_id, v_menu_id, TRUE, TRUE, TRUE, FALSE, 'migration-acc-menu', NOW(), 'migration-acc-menu', NOW());
        END LOOP;
    END LOOP;

    IF pg_get_serial_sequence('public.t_menu', 'menu_id') IS NOT NULL THEN
        PERFORM setval(pg_get_serial_sequence('public.t_menu', 'menu_id'), COALESCE((SELECT MAX(menu_id) FROM public.t_menu), 1), TRUE);
    END IF;
END $$;

COMMIT;