-- ============================================================================
-- Migration 000114: ERP DNA Menu Hierarchy & 100% RBAC Matrix Synchronization
-- Reorganizes public.t_menu into 10 clean DNA-aligned parent folders and
-- synchronizes public.t_role_menu_access across all 15 ERP menus.
-- ============================================================================
BEGIN;

DO $$
DECLARE
    v_is_active_bool BOOLEAN := FALSE;
    v_sales_grp_id   INT;
    v_mfg_grp_id     INT;
    v_acc_grp_id     INT;
    v_mid            INT;
    v_ord            INT;
    v_erp_forms      TEXT[] := ARRAY[
        'frmmediastorage',
        'frmerpapprovals',
        'frmsaleso2c',
        'frmprocurementp2p',
        'frmwmsenterprise',
        'frmfinancecontrolling',
        'frmexecutivebi',
        'frmerpcoredna',
        'frmerpcommercial',
        'frmerpprintingops',
        'frmerpmanufacturing',
        'frmerpplanningdms',
        'frmerpfinanceenterprise',
        'frmerpmfgquality',
        'frmerpcommercialgrowth'
    ];
    v_role3_forms    TEXT[] := ARRAY['frmerpapprovals', 'frmsaleso2c', 'frmexecutivebi', 'frmerpcommercialgrowth'];
    v_role4_forms    TEXT[] := ARRAY['frmprocurementp2p', 'frmwmsenterprise', 'frmerpprintingops', 'frmerpmanufacturing', 'frmerpmfgquality', 'frmerpplanningdms', 'frmerpcommercialgrowth'];
    v_role5_forms    TEXT[] := ARRAY[
        'frmerpapprovals', 'frmsaleso2c', 'frmprocurementp2p', 'frmwmsenterprise',
        'frmfinancecontrolling', 'frmexecutivebi', 'frmerpcoredna', 'frmerpcommercial',
        'frmerpprintingops', 'frmerpmanufacturing', 'frmerpplanningdms',
        'frmerpfinanceenterprise', 'frmerpmfgquality', 'frmerpcommercialgrowth'
    ];
    v_role6_edit     TEXT[] := ARRAY[
        'frmerpapprovals', 'frmfinancecontrolling', 'frmerpfinanceenterprise',
        'frmerpcommercial', 'frmerpcoredna', 'frmexecutivebi', 'frmerpplanningdms'
    ];
    v_role6_view     TEXT[] := ARRAY['frmsaleso2c', 'frmprocurementp2p'];
BEGIN
    SELECT data_type = 'boolean'
    INTO v_is_active_bool
    FROM information_schema.columns
    WHERE table_schema = 'public' AND table_name = 't_menu' AND column_name = 'is_active';

    -- 1. Create or update DNA parent folder: grpSalesCommercial
    SELECT menu_id INTO v_sales_grp_id
    FROM public.t_menu
    WHERE LOWER(COALESCE(form_name, '')) = 'grpsalescommercial'
    LIMIT 1;

    IF v_sales_grp_id IS NULL THEN
        SELECT COALESCE(MAX(menu_id), 130) + 1 INTO v_sales_grp_id FROM public.t_menu;
        IF v_is_active_bool THEN
            INSERT INTO public.t_menu (
                menu_id, parent_id, menu_name, menu_caption, menu_icon,
                menu_url, form_name, web_route, menu_order, is_active, is_web_enabled,
                created_by, created_at, updated_by, updated_at
            ) VALUES (
                v_sales_grp_id, NULL, 'Penjualan & Komersial', 'Penjualan & Komersial', 'shopping_cart_icon',
                NULL, 'grpSalesCommercial', NULL, 3, TRUE, TRUE,
                'migration-000114', NOW(), 'migration-000114', NOW()
            );
        ELSE
            INSERT INTO public.t_menu (
                menu_id, parent_id, menu_name, menu_caption, menu_icon,
                menu_url, form_name, web_route, menu_order, is_active, is_web_enabled,
                created_by, created_at, updated_by, updated_at
            ) VALUES (
                v_sales_grp_id, NULL, 'Penjualan & Komersial', 'Penjualan & Komersial', 'shopping_cart_icon',
                NULL, 'grpSalesCommercial', NULL, 3, 'Y', TRUE,
                'migration-000114', NOW(), 'migration-000114', NOW()
            );
        END IF;
    ELSE
        UPDATE public.t_menu
        SET parent_id = NULL, menu_name = 'Penjualan & Komersial', menu_caption = 'Penjualan & Komersial',
            form_name = 'grpSalesCommercial', web_route = NULL, menu_order = 3, is_web_enabled = TRUE,
            updated_by = 'migration-000114', updated_at = NOW()
        WHERE menu_id = v_sales_grp_id;
    END IF;

    -- 2. Create or update DNA parent folder: grpManufacturingQMS
    SELECT menu_id INTO v_mfg_grp_id
    FROM public.t_menu
    WHERE LOWER(COALESCE(form_name, '')) = 'grpmanufacturingqms'
    LIMIT 1;

    IF v_mfg_grp_id IS NULL THEN
        SELECT COALESCE(MAX(menu_id), 130) + 1 INTO v_mfg_grp_id FROM public.t_menu;
        IF v_is_active_bool THEN
            INSERT INTO public.t_menu (
                menu_id, parent_id, menu_name, menu_caption, menu_icon,
                menu_url, form_name, web_route, menu_order, is_active, is_web_enabled,
                created_by, created_at, updated_by, updated_at
            ) VALUES (
                v_mfg_grp_id, NULL, 'Manufaktur, Cetak & Kualitas', 'Manufaktur, Cetak & Kualitas', 'settings_icon',
                NULL, 'grpManufacturingQMS', NULL, 5, TRUE, TRUE,
                'migration-000114', NOW(), 'migration-000114', NOW()
            );
        ELSE
            INSERT INTO public.t_menu (
                menu_id, parent_id, menu_name, menu_caption, menu_icon,
                menu_url, form_name, web_route, menu_order, is_active, is_web_enabled,
                created_by, created_at, updated_by, updated_at
            ) VALUES (
                v_mfg_grp_id, NULL, 'Manufaktur, Cetak & Kualitas', 'Manufaktur, Cetak & Kualitas', 'settings_icon',
                NULL, 'grpManufacturingQMS', NULL, 5, 'Y', TRUE,
                'migration-000114', NOW(), 'migration-000114', NOW()
            );
        END IF;
    ELSE
        UPDATE public.t_menu
        SET parent_id = NULL, menu_name = 'Manufaktur, Cetak & Kualitas', menu_caption = 'Manufaktur, Cetak & Kualitas',
            form_name = 'grpManufacturingQMS', web_route = NULL, menu_order = 5, is_web_enabled = TRUE,
            updated_by = 'migration-000114', updated_at = NOW()
        WHERE menu_id = v_mfg_grp_id;
    END IF;

    -- 3. Locate Accounting folder (frmAccountingGroup / menu_id = 113)
    SELECT menu_id INTO v_acc_grp_id
    FROM public.t_menu
    WHERE LOWER(COALESCE(form_name, '')) = 'frmaccountinggroup' OR menu_id = 113
    ORDER BY CASE WHEN LOWER(COALESCE(form_name, '')) = 'frmaccountinggroup' THEN 0 ELSE 1 END
    LIMIT 1;

    -- 4. Order all 10 top-level DNA folders
    UPDATE public.t_menu SET menu_order = 1, updated_by = 'migration-000114', updated_at = NOW() WHERE menu_id = 5;
    UPDATE public.t_menu SET menu_order = 2, updated_by = 'migration-000114', updated_at = NOW() WHERE menu_id = 35;
    UPDATE public.t_menu SET menu_order = 3, web_route = NULL, updated_by = 'migration-000114', updated_at = NOW() WHERE menu_id = v_sales_grp_id;
    UPDATE public.t_menu
    SET menu_name = 'Pengadaan & Gudang (P2P & WMS)', menu_caption = 'Pengadaan & Gudang (P2P & WMS)',
        menu_order = 4, updated_by = 'migration-000114', updated_at = NOW()
    WHERE menu_id = 6;
    UPDATE public.t_menu SET menu_order = 5, web_route = NULL, updated_by = 'migration-000114', updated_at = NOW() WHERE menu_id = v_mfg_grp_id;
    IF v_acc_grp_id IS NOT NULL THEN
        UPDATE public.t_menu
        SET parent_id = NULL, menu_order = 6, web_route = NULL, updated_by = 'migration-000114', updated_at = NOW()
        WHERE menu_id = v_acc_grp_id;
    END IF;
    UPDATE public.t_menu SET menu_order = 7, updated_by = 'migration-000114', updated_at = NOW() WHERE menu_id = 7;
    UPDATE public.t_menu SET menu_order = 8, updated_by = 'migration-000114', updated_at = NOW() WHERE menu_id = 40;
    UPDATE public.t_menu SET menu_order = 9, updated_by = 'migration-000114', updated_at = NOW() WHERE menu_id = 8;
    UPDATE public.t_menu SET menu_order = 10, updated_by = 'migration-000114', updated_at = NOW() WHERE menu_id = 9;

    -- 5. Move children into DNA folders
    -- Folder 5: Master Data (+ frmERPCoreDNA)
    UPDATE public.t_menu
    SET parent_id = 5, menu_order = 16, updated_by = 'migration-000114', updated_at = NOW()
    WHERE LOWER(COALESCE(form_name, '')) = 'frmerpcoredna';

    -- Folder grpSalesCommercial: Sales & Commercial
    UPDATE public.t_menu SET parent_id = v_sales_grp_id, menu_order = 1, updated_by = 'migration-000114', updated_at = NOW()
    WHERE LOWER(COALESCE(form_name, '')) = 'frmpenjualanpameran';
    UPDATE public.t_menu SET parent_id = v_sales_grp_id, menu_order = 2, updated_by = 'migration-000114', updated_at = NOW()
    WHERE LOWER(COALESCE(form_name, '')) = 'frmreturpameran';
    UPDATE public.t_menu SET parent_id = v_sales_grp_id, menu_order = 3, updated_by = 'migration-000114', updated_at = NOW()
    WHERE LOWER(COALESCE(form_name, '')) = 'frmsaleso2c';
    UPDATE public.t_menu SET parent_id = v_sales_grp_id, menu_order = 4, updated_by = 'migration-000114', updated_at = NOW()
    WHERE LOWER(COALESCE(form_name, '')) = 'frmerpcommercial';
    UPDATE public.t_menu SET parent_id = v_sales_grp_id, menu_order = 5, updated_by = 'migration-000114', updated_at = NOW()
    WHERE LOWER(COALESCE(form_name, '')) = 'frmerpcommercialgrowth';

    -- Folder 6: Pengadaan & Gudang (P2P & WMS)
    UPDATE public.t_menu SET parent_id = 6, menu_order = 1, updated_by = 'migration-000114', updated_at = NOW()
    WHERE LOWER(COALESCE(form_name, '')) = 'frmscmhub';
    UPDATE public.t_menu SET parent_id = 6, menu_order = 2, updated_by = 'migration-000114', updated_at = NOW()
    WHERE LOWER(COALESCE(form_name, '')) = 'frmprocurementp2p';
    UPDATE public.t_menu SET parent_id = 6, menu_order = 3, updated_by = 'migration-000114', updated_at = NOW()
    WHERE LOWER(COALESCE(form_name, '')) = 'frmwmsenterprise';
    UPDATE public.t_menu SET parent_id = 6, menu_order = 4, updated_by = 'migration-000114', updated_at = NOW()
    WHERE LOWER(COALESCE(form_name, '')) = 'frmpembelian';
    UPDATE public.t_menu SET parent_id = 6, menu_order = 5, updated_by = 'migration-000114', updated_at = NOW()
    WHERE LOWER(COALESCE(form_name, '')) = 'frmstokopname';

    -- Folder grpManufacturingQMS: Manufacturing, Printing & Quality
    UPDATE public.t_menu SET parent_id = v_mfg_grp_id, menu_order = 1, updated_by = 'migration-000114', updated_at = NOW()
    WHERE LOWER(COALESCE(form_name, '')) = 'frmerpprintingops';
    UPDATE public.t_menu SET parent_id = v_mfg_grp_id, menu_order = 2, updated_by = 'migration-000114', updated_at = NOW()
    WHERE LOWER(COALESCE(form_name, '')) = 'frmerpmanufacturing';
    UPDATE public.t_menu SET parent_id = v_mfg_grp_id, menu_order = 3, updated_by = 'migration-000114', updated_at = NOW()
    WHERE LOWER(COALESCE(form_name, '')) = 'frmerpmfgquality';
    UPDATE public.t_menu SET parent_id = v_mfg_grp_id, menu_order = 4, updated_by = 'migration-000114', updated_at = NOW()
    WHERE LOWER(COALESCE(form_name, '')) = 'frmerpplanningdms';

    -- Folder Accounting: Akuntansi & Keuangan (+ Controlling & Finance Enterprise)
    IF v_acc_grp_id IS NOT NULL THEN
        UPDATE public.t_menu SET parent_id = v_acc_grp_id, menu_order = 11, updated_by = 'migration-000114', updated_at = NOW()
        WHERE LOWER(COALESCE(form_name, '')) = 'frmfinancecontrolling';
        UPDATE public.t_menu SET parent_id = v_acc_grp_id, menu_order = 12, updated_by = 'migration-000114', updated_at = NOW()
        WHERE LOWER(COALESCE(form_name, '')) = 'frmerpfinanceenterprise';
    END IF;

    -- Folder 7: Laporan & Analitik (Dashboard=1, Executive BI=2, Approvals=3, rest>=4)
    UPDATE public.t_menu SET parent_id = 7, menu_order = 1, updated_by = 'migration-000114', updated_at = NOW()
    WHERE LOWER(COALESCE(form_name, '')) = 'frmdashboard';
    UPDATE public.t_menu SET parent_id = 7, menu_order = 2, updated_by = 'migration-000114', updated_at = NOW()
    WHERE LOWER(COALESCE(form_name, '')) = 'frmexecutivebi';
    UPDATE public.t_menu SET parent_id = 7, menu_order = 3, updated_by = 'migration-000114', updated_at = NOW()
    WHERE LOWER(COALESCE(form_name, '')) = 'frmerpapprovals';

    v_ord := 4;
    FOR v_mid IN
        SELECT menu_id FROM public.t_menu
        WHERE parent_id = 7
          AND LOWER(COALESCE(form_name, '')) NOT IN ('frmdashboard', 'frmexecutivebi', 'frmerpapprovals')
        ORDER BY COALESCE(menu_order, 0) ASC, menu_id ASC
    LOOP
        UPDATE public.t_menu SET menu_order = v_ord WHERE menu_id = v_mid;
        v_ord := v_ord + 1;
    END LOOP;

    -- 6. Strict Role Isolation: remove Cashier (2) & Supplier (10) from all 15 ERP menus + 2 new folders
    DELETE FROM public.t_role_menu_access rma
    USING public.t_menu m
    WHERE rma.menu_id = m.menu_id
      AND rma.role_id IN (2, 10)
      AND (
          LOWER(COALESCE(m.form_name, '')) = ANY(v_erp_forms)
          OR m.menu_id IN (v_sales_grp_id, v_mfg_grp_id)
      );

    -- 7. Full CRUD for Admin (1) and Developer (99) on all 15 ERP menus + 2 new folders
    INSERT INTO public.t_role_menu_access (
        role_id, menu_id, can_view, can_add, can_edit, can_delete,
        created_by, created_at, updated_by, updated_at
    )
    SELECT r.role_id, m.menu_id, TRUE, TRUE, TRUE, TRUE,
           'migration-000114', NOW(), 'migration-000114', NOW()
    FROM public.t_user_role r
    CROSS JOIN public.t_menu m
    WHERE r.role_id IN (1, 99)
      AND (
          LOWER(COALESCE(m.form_name, '')) = ANY(v_erp_forms)
          OR m.menu_id IN (v_sales_grp_id, v_mfg_grp_id)
      )
    ON CONFLICT (role_id, menu_id) DO UPDATE
    SET can_view = TRUE, can_add = TRUE, can_edit = TRUE, can_delete = TRUE,
        updated_by = 'migration-000114', updated_at = NOW();

    -- 8. Proportional default access for built-in backoffice roles (3, 4, 5, 6)
    -- Role 3 (Supervisor)
    IF EXISTS (SELECT 1 FROM public.t_user_role WHERE role_id = 3) THEN
        INSERT INTO public.t_role_menu_access (role_id, menu_id, can_view, can_add, can_edit, can_delete, created_by, created_at, updated_by, updated_at)
        SELECT 3, m.menu_id, TRUE, TRUE, TRUE, FALSE, 'migration-000114', NOW(), 'migration-000114', NOW()
        FROM public.t_menu m
        WHERE LOWER(COALESCE(m.form_name, '')) = ANY(v_role3_forms)
        ON CONFLICT (role_id, menu_id) DO UPDATE
        SET can_view = TRUE, can_add = TRUE, can_edit = TRUE, updated_by = 'migration-000114', updated_at = NOW();
    END IF;

    -- Role 4 (Staf Gudang)
    IF EXISTS (SELECT 1 FROM public.t_user_role WHERE role_id = 4) THEN
        INSERT INTO public.t_role_menu_access (role_id, menu_id, can_view, can_add, can_edit, can_delete, created_by, created_at, updated_by, updated_at)
        SELECT 4, m.menu_id, TRUE, TRUE, TRUE, FALSE, 'migration-000114', NOW(), 'migration-000114', NOW()
        FROM public.t_menu m
        WHERE LOWER(COALESCE(m.form_name, '')) = ANY(v_role4_forms)
        ON CONFLICT (role_id, menu_id) DO UPDATE
        SET can_view = TRUE, can_add = TRUE, can_edit = TRUE, updated_by = 'migration-000114', updated_at = NOW();
    END IF;

    -- Role 5 (Manajer Toko)
    IF EXISTS (SELECT 1 FROM public.t_user_role WHERE role_id = 5) THEN
        INSERT INTO public.t_role_menu_access (role_id, menu_id, can_view, can_add, can_edit, can_delete, created_by, created_at, updated_by, updated_at)
        SELECT 5, m.menu_id, TRUE, TRUE, TRUE, FALSE, 'migration-000114', NOW(), 'migration-000114', NOW()
        FROM public.t_menu m
        WHERE LOWER(COALESCE(m.form_name, '')) = ANY(v_role5_forms)
        ON CONFLICT (role_id, menu_id) DO UPDATE
        SET can_view = TRUE, can_add = TRUE, can_edit = TRUE, updated_by = 'migration-000114', updated_at = NOW();
    END IF;

    -- Role 6 (Akuntan / Finance)
    IF EXISTS (SELECT 1 FROM public.t_user_role WHERE role_id = 6) THEN
        INSERT INTO public.t_role_menu_access (role_id, menu_id, can_view, can_add, can_edit, can_delete, created_by, created_at, updated_by, updated_at)
        SELECT 6, m.menu_id, TRUE, TRUE, TRUE, FALSE, 'migration-000114', NOW(), 'migration-000114', NOW()
        FROM public.t_menu m
        WHERE LOWER(COALESCE(m.form_name, '')) = ANY(v_role6_edit)
        ON CONFLICT (role_id, menu_id) DO UPDATE
        SET can_view = TRUE, can_add = TRUE, can_edit = TRUE, updated_by = 'migration-000114', updated_at = NOW();

        INSERT INTO public.t_role_menu_access (role_id, menu_id, can_view, can_add, can_edit, can_delete, created_by, created_at, updated_by, updated_at)
        SELECT 6, m.menu_id, TRUE, FALSE, FALSE, FALSE, 'migration-000114', NOW(), 'migration-000114', NOW()
        FROM public.t_menu m
        WHERE LOWER(COALESCE(m.form_name, '')) = ANY(v_role6_view)
        ON CONFLICT (role_id, menu_id) DO UPDATE
        SET can_view = TRUE, updated_by = 'migration-000114', updated_at = NOW();
    END IF;

    -- 9. Auto-ensure parent folders are visible (can_view = TRUE) for every role with visible child menus
    INSERT INTO public.t_role_menu_access (role_id, menu_id, can_view, can_add, can_edit, can_delete, created_by, created_at, updated_by, updated_at)
    SELECT DISTINCT rma.role_id, m.parent_id, TRUE, FALSE, FALSE, FALSE,
           'migration-000114', NOW(), 'migration-000114', NOW()
    FROM public.t_role_menu_access rma
    INNER JOIN public.t_menu m ON m.menu_id = rma.menu_id
    WHERE rma.can_view = TRUE
      AND m.parent_id IS NOT NULL
      AND rma.role_id NOT IN (2, 10)
    ON CONFLICT (role_id, menu_id) DO UPDATE
    SET can_view = TRUE, updated_by = 'migration-000114', updated_at = NOW();

    -- 10. Sync sequence if present
    IF pg_get_serial_sequence('public.t_menu', 'menu_id') IS NOT NULL THEN
        PERFORM setval(
            pg_get_serial_sequence('public.t_menu', 'menu_id'),
            COALESCE((SELECT MAX(menu_id) FROM public.t_menu), 1),
            TRUE
        );
    END IF;
END $$;

COMMIT;
