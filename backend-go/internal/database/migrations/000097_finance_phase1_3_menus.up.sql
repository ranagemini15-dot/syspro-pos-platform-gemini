-- 000097_finance_phase1_3_menus.up.sql
-- Menambahkan 4 sub-menu Finance Fase 1-3 di bawah grup Akuntansi & Keuangan (frmAccountingGroup)
-- beserta hak akses RBAC (Admin=1, Developer=99, Finance/Akuntan; blokir Kasir=2).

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
    WHERE table_schema = 'public'
      AND table_name = 't_menu'
      AND column_name = 'is_active';

    -- 1. Temukan grup induk Akuntansi & Keuangan (atau buat jika belum ada)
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
                'migration-000097', NOW(), 'migration-000097', NOW()
            );
        ELSE
            INSERT INTO public.t_menu (
                menu_id, parent_id, menu_name, menu_caption, menu_icon,
                menu_url, form_name, web_route, menu_order, is_active, is_web_enabled,
                created_by, created_at, updated_by, updated_at
            ) VALUES (
                v_group_id, NULL, 'Akuntansi & Keuangan', 'Akuntansi & Keuangan', 'calculator_icon',
                'Retail.frmAccountingGroup', 'frmAccountingGroup', '/backoffice/accounting', 65, 'Y', TRUE,
                'migration-000097', NOW(), 'migration-000097', NOW()
            );
        END IF;
    END IF;

    -- 2. Upsert 4 Sub-Menu Finance Baru (Fase 1-3)
    FOR rec IN
        SELECT * FROM (VALUES
            ('frmFinanceCashbook',    'Kas & Bank (BKM/BKK/Kasbon)', 'money_icon',     '/backoffice/accounting?tab=cashbook',   5),
            ('frmFinanceArap',        'AR / AP & Pelunasan HRIS',    'clipboard_icon', '/backoffice/accounting?tab=arap',       6),
            ('frmFinanceFixedAssets', 'Aset Tetap & Penyusutan',     'book_icon',      '/backoffice/accounting?tab=assets',     7),
            ('frmFinanceCurrencies',  'Kurs, Valas & Revaluasi',     'scale_icon',     '/backoffice/accounting?tab=currencies', 8)
        ) AS t(form_name, menu_name, menu_icon, web_route, menu_order)
    LOOP
        SELECT menu_id INTO v_menu_id
        FROM public.t_menu
        WHERE LOWER(COALESCE(form_name, '')) = LOWER(rec.form_name)
           OR LOWER(COALESCE(web_route, '')) = LOWER(rec.web_route)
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
                    'migration-000097', NOW(), 'migration-000097', NOW()
                );
            ELSE
                INSERT INTO public.t_menu (
                    menu_id, parent_id, menu_name, menu_caption, menu_icon,
                    menu_url, form_name, web_route, menu_order, is_active, is_web_enabled,
                    created_by, created_at, updated_by, updated_at
                ) VALUES (
                    v_menu_id, v_group_id, rec.menu_name, rec.menu_name, rec.menu_icon,
                    'Retail.' || rec.form_name, rec.form_name, rec.web_route, rec.menu_order, 'Y', TRUE,
                    'migration-000097', NOW(), 'migration-000097', NOW()
                );
            END IF;
        ELSE
            UPDATE public.t_menu
            SET parent_id      = v_group_id,
                menu_name      = rec.menu_name,
                menu_caption   = rec.menu_name,
                menu_icon      = rec.menu_icon,
                menu_url       = 'Retail.' || rec.form_name,
                form_name      = rec.form_name,
                web_route      = rec.web_route,
                menu_order     = rec.menu_order,
                is_web_enabled = TRUE,
                updated_by     = 'migration-000097',
                updated_at     = NOW()
            WHERE menu_id = v_menu_id;

            IF v_is_active_bool THEN
                EXECUTE 'UPDATE public.t_menu SET is_active = TRUE WHERE menu_id = $1' USING v_menu_id;
            ELSE
                EXECUTE 'UPDATE public.t_menu SET is_active = ''Y'' WHERE menu_id = $1' USING v_menu_id;
            END IF;
        END IF;

        -- Akses penuh untuk Administrator (1) & Developer (99); pastikan Kasir (2) diblokir
        DELETE FROM public.t_role_menu_access
        WHERE menu_id = v_menu_id AND role_id IN (1, 2, 99);

        INSERT INTO public.t_role_menu_access (
            role_id, menu_id, can_view, can_add, can_edit, can_delete,
            created_by, created_at, updated_by, updated_at
        )
        SELECT r.role_id, v_menu_id, TRUE, TRUE, TRUE, TRUE,
               'migration-000097', NOW(), 'migration-000097', NOW()
        FROM public.t_user_role r
        WHERE r.role_id IN (1, 99);

        -- Akses operasional untuk role Akuntansi / Finance / Keuangan
        FOR v_role_id IN
            SELECT role_id FROM public.t_user_role
            WHERE role_id NOT IN (1, 2, 99)
              AND (
                  LOWER(COALESCE(role_name, '')) LIKE '%akunt%'
                  OR LOWER(COALESCE(role_name, '')) LIKE '%finance%'
                  OR LOWER(COALESCE(role_name, '')) LIKE '%keuangan%'
              )
        LOOP
            DELETE FROM public.t_role_menu_access
            WHERE menu_id = v_menu_id AND role_id = v_role_id;

            INSERT INTO public.t_role_menu_access (
                role_id, menu_id, can_view, can_add, can_edit, can_delete,
                created_by, created_at, updated_by, updated_at
            ) VALUES (
                v_role_id, v_menu_id, TRUE, TRUE, TRUE, FALSE,
                'migration-000097', NOW(), 'migration-000097', NOW()
            );
        END LOOP;
    END LOOP;

    -- 3. Rapikan urutan Rekonsiliasi (9) & Laporan Enterprise (10) agar selaras dengan tab AccountingHubPage
    UPDATE public.t_menu
    SET menu_order = 9, updated_by = 'migration-000097', updated_at = NOW()
    WHERE parent_id = v_group_id AND LOWER(COALESCE(form_name, '')) = 'frmaccountingreconcile';

    UPDATE public.t_menu
    SET menu_order = 10, updated_by = 'migration-000097', updated_at = NOW()
    WHERE parent_id = v_group_id AND LOWER(COALESCE(form_name, '')) = 'frmaccountingreports';

    IF pg_get_serial_sequence('public.t_menu', 'menu_id') IS NOT NULL THEN
        PERFORM setval(
            pg_get_serial_sequence('public.t_menu', 'menu_id'),
            COALESCE((SELECT MAX(menu_id) FROM public.t_menu), 1),
            TRUE
        );
    END IF;
END $$;

COMMIT;