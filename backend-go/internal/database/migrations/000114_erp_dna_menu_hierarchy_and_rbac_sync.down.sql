-- ============================================================================
-- Migration 000114 DOWN: Restore pre-DNA menu hierarchy
-- ============================================================================
BEGIN;

DO $$
DECLARE
    v_sales_grp_id INT;
    v_mfg_grp_id   INT;
    v_acc_grp_id   INT;
BEGIN
    SELECT menu_id INTO v_sales_grp_id FROM public.t_menu WHERE LOWER(COALESCE(form_name, '')) = 'grpsalescommercial' LIMIT 1;
    SELECT menu_id INTO v_mfg_grp_id FROM public.t_menu WHERE LOWER(COALESCE(form_name, '')) = 'grpmanufacturingqms' LIMIT 1;
    SELECT menu_id INTO v_acc_grp_id FROM public.t_menu WHERE LOWER(COALESCE(form_name, '')) = 'frmaccountinggroup' OR menu_id = 113 LIMIT 1;

    -- Restore parent folder 6 label
    UPDATE public.t_menu
    SET menu_name = 'Transaksi & Persediaan', menu_caption = 'Transaksi & Persediaan',
        menu_order = 3, updated_by = 'migration-000114-down', updated_at = NOW()
    WHERE menu_id = 6;

    -- Restore top-level orders
    UPDATE public.t_menu SET menu_order = 1 WHERE menu_id = 5;
    UPDATE public.t_menu SET menu_order = 2 WHERE menu_id = 35;
    UPDATE public.t_menu SET menu_order = 4 WHERE menu_id = 7;
    UPDATE public.t_menu SET menu_order = 5 WHERE menu_id = 40;
    UPDATE public.t_menu SET menu_order = 6 WHERE menu_id = 8;
    UPDATE public.t_menu SET menu_order = 7 WHERE menu_id = 9;
    IF v_acc_grp_id IS NOT NULL THEN
        UPDATE public.t_menu SET menu_order = 65, web_route = '/backoffice/accounting' WHERE menu_id = v_acc_grp_id;
    END IF;

    -- Move children back to original folders (6 and 7)
    UPDATE public.t_menu SET parent_id = 6, menu_order = 1 WHERE LOWER(COALESCE(form_name, '')) = 'frmpenjualanpameran';
    UPDATE public.t_menu SET parent_id = 6, menu_order = 2 WHERE LOWER(COALESCE(form_name, '')) = 'frmpembelian';
    UPDATE public.t_menu SET parent_id = 6, menu_order = 3 WHERE LOWER(COALESCE(form_name, '')) = 'frmreturpameran';
    UPDATE public.t_menu SET parent_id = 6, menu_order = 4 WHERE LOWER(COALESCE(form_name, '')) = 'frmstokopname';
    UPDATE public.t_menu SET parent_id = 6, menu_order = 5 WHERE LOWER(COALESCE(form_name, '')) = 'frmscmhub';
    UPDATE public.t_menu SET parent_id = 6, menu_order = 15 WHERE LOWER(COALESCE(form_name, '')) = 'frmerpapprovals';
    UPDATE public.t_menu SET parent_id = 6, menu_order = 16 WHERE LOWER(COALESCE(form_name, '')) = 'frmsaleso2c';
    UPDATE public.t_menu SET parent_id = 6, menu_order = 17 WHERE LOWER(COALESCE(form_name, '')) = 'frmprocurementp2p';
    UPDATE public.t_menu SET parent_id = 6, menu_order = 18 WHERE LOWER(COALESCE(form_name, '')) = 'frmwmsenterprise';
    UPDATE public.t_menu SET parent_id = 6, menu_order = 19 WHERE LOWER(COALESCE(form_name, '')) = 'frmfinancecontrolling';
    UPDATE public.t_menu SET parent_id = 6, menu_order = 20 WHERE LOWER(COALESCE(form_name, '')) = 'frmerpcommercial';
    UPDATE public.t_menu SET parent_id = 6, menu_order = 21 WHERE LOWER(COALESCE(form_name, '')) = 'frmerpprintingops';
    UPDATE public.t_menu SET parent_id = 6, menu_order = 22 WHERE LOWER(COALESCE(form_name, '')) = 'frmerpmanufacturing';
    UPDATE public.t_menu SET parent_id = 6, menu_order = 23 WHERE LOWER(COALESCE(form_name, '')) = 'frmerpfinanceenterprise';
    UPDATE public.t_menu SET parent_id = 6, menu_order = 24 WHERE LOWER(COALESCE(form_name, '')) = 'frmerpmfgquality';
    UPDATE public.t_menu SET parent_id = 6, menu_order = 25 WHERE LOWER(COALESCE(form_name, '')) = 'frmerpcommercialgrowth';

    UPDATE public.t_menu SET parent_id = 7, menu_order = 1 WHERE LOWER(COALESCE(form_name, '')) = 'frmdashboard';
    UPDATE public.t_menu SET parent_id = 7, menu_order = 2 WHERE LOWER(COALESCE(form_name, '')) = 'frmexecutivebi';
    UPDATE public.t_menu SET parent_id = 7, menu_order = 3 WHERE LOWER(COALESCE(form_name, '')) = 'frmerpcoredna';
    UPDATE public.t_menu SET parent_id = 7, menu_order = 4 WHERE LOWER(COALESCE(form_name, '')) = 'frmerpplanningdms';

    -- Remove newly created folder groups
    IF v_sales_grp_id IS NOT NULL THEN
        DELETE FROM public.t_role_menu_access WHERE menu_id = v_sales_grp_id;
        DELETE FROM public.t_menu WHERE menu_id = v_sales_grp_id;
    END IF;
    IF v_mfg_grp_id IS NOT NULL THEN
        DELETE FROM public.t_role_menu_access WHERE menu_id = v_mfg_grp_id;
        DELETE FROM public.t_menu WHERE menu_id = v_mfg_grp_id;
    END IF;
END $$;

COMMIT;
