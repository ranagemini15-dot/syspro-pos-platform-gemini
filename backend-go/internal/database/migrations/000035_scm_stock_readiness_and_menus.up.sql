BEGIN;

-- =============================================================================
-- 000035_scm_stock_readiness_and_menus.up.sql
--   1. Make t_inv_stock_on_hand.product_id nullable (primary SKU key is kode_produk)
--      and add unique index on (warehouse_id, COALESCE(location_id,0), kode_produk, COALESCE(batch_no,''))
--      for deterministic WMS upsert on GRN & Stock Transfer
--   2. Register Backoffice Menus in public.t_menu & t_role_menu_access (roles 1 & 99):
--      - Supply Chain (PO, GRN & Transfer) -> /backoffice/scm
--      - Kontrol Rilis & Payment Outlet    -> /backoffice/release-control
--      - Laporan Penjualan & Stok Supplier -> /backoffice/reports/supplier-sales
-- =============================================================================

-- 1. Harden t_inv_stock_on_hand for kode_produk-based WMS upsert
ALTER TABLE public.t_inv_stock_on_hand
    ALTER COLUMN product_id DROP NOT NULL;

CREATE UNIQUE INDEX IF NOT EXISTS uq_inv_soh_wh_loc_sku_batch
    ON public.t_inv_stock_on_hand (
        warehouse_id,
        COALESCE(location_id, 0),
        kode_produk,
        COALESCE(batch_no, '')
    )
    WHERE kode_produk IS NOT NULL;

-- 2. Register Menus idempotently
DO $$
DECLARE
    v_parent_trx   INTEGER;
    v_parent_promo INTEGER;
    v_parent_rpt   INTEGER;
    v_menu_id      INTEGER;
BEGIN
    SELECT menu_id INTO v_parent_trx
    FROM public.t_menu
    WHERE menu_id = 6 OR (parent_id IS NULL AND LOWER(menu_name) LIKE '%transaksi%')
    ORDER BY CASE WHEN menu_id = 6 THEN 0 ELSE 1 END, menu_id LIMIT 1;

    SELECT menu_id INTO v_parent_promo
    FROM public.t_menu
    WHERE menu_id = 35 OR (parent_id IS NULL AND LOWER(menu_name) LIKE '%promosi%')
    ORDER BY CASE WHEN menu_id = 35 THEN 0 ELSE 1 END, menu_id LIMIT 1;

    SELECT menu_id INTO v_parent_rpt
    FROM public.t_menu
    WHERE menu_id = 7 OR (parent_id IS NULL AND LOWER(menu_name) LIKE '%laporan%')
    ORDER BY CASE WHEN menu_id = 7 THEN 0 ELSE 1 END, menu_id LIMIT 1;

    -- Menu A: Supply Chain (PO, GRN & Transfer)
    SELECT menu_id INTO v_menu_id FROM public.t_menu
    WHERE web_route = '/backoffice/scm' OR LOWER(COALESCE(form_name,'')) = 'frmscmhub' LIMIT 1;
    IF v_menu_id IS NULL THEN
        SELECT COALESCE(MAX(menu_id), 0) + 1 INTO v_menu_id FROM public.t_menu;
        INSERT INTO public.t_menu (
            menu_id, parent_id, menu_name, menu_caption, menu_icon,
            menu_url, form_name, web_route, is_web_enabled, menu_order, is_active, created_at, created_by
        ) VALUES (
            v_menu_id, v_parent_trx, 'Supply Chain (PO, GRN & Transfer)', 'Supply Chain (PO, GRN & Transfer)', 'truck',
            'Retail.frmSCMHub', 'frmSCMHub', '/backoffice/scm', TRUE, 5, TRUE, NOW(), 'SYSTEM'
        );
    END IF;
    DELETE FROM public.t_role_menu_access WHERE menu_id = v_menu_id AND role_id IN (1, 99);
    INSERT INTO public.t_role_menu_access (role_id, menu_id, can_view, can_add, can_edit, can_delete, created_at, created_by)
    SELECT r.role_id, v_menu_id, TRUE, TRUE, TRUE, TRUE, NOW(), 'SYSTEM' FROM public.t_user_role r WHERE r.role_id IN (1, 99);

    -- Menu B: Kontrol Rilis & Payment Outlet
    v_menu_id := NULL;
    SELECT menu_id INTO v_menu_id FROM public.t_menu
    WHERE web_route = '/backoffice/release-control' OR LOWER(COALESCE(form_name,'')) = 'frmreleasecontrol' LIMIT 1;
    IF v_menu_id IS NULL THEN
        SELECT COALESCE(MAX(menu_id), 0) + 1 INTO v_menu_id FROM public.t_menu;
        INSERT INTO public.t_menu (
            menu_id, parent_id, menu_name, menu_caption, menu_icon,
            menu_url, form_name, web_route, is_web_enabled, menu_order, is_active, created_at, created_by
        ) VALUES (
            v_menu_id, v_parent_promo, 'Kontrol Rilis & Payment Outlet', 'Kontrol Rilis & Payment Outlet', 'sliders',
            'Retail.frmReleaseControl', 'frmReleaseControl', '/backoffice/release-control', TRUE, 4, TRUE, NOW(), 'SYSTEM'
        );
    END IF;
    DELETE FROM public.t_role_menu_access WHERE menu_id = v_menu_id AND role_id IN (1, 99);
    INSERT INTO public.t_role_menu_access (role_id, menu_id, can_view, can_add, can_edit, can_delete, created_at, created_by)
    SELECT r.role_id, v_menu_id, TRUE, TRUE, TRUE, TRUE, NOW(), 'SYSTEM' FROM public.t_user_role r WHERE r.role_id IN (1, 99);

    -- Menu C: Laporan Penjualan & Stok Supplier
    v_menu_id := NULL;
    SELECT menu_id INTO v_menu_id FROM public.t_menu
    WHERE web_route = '/backoffice/reports/supplier-sales' OR LOWER(COALESCE(form_name,'')) = 'frmreportsuppliersales' LIMIT 1;
    IF v_menu_id IS NULL THEN
        SELECT COALESCE(MAX(menu_id), 0) + 1 INTO v_menu_id FROM public.t_menu;
        INSERT INTO public.t_menu (
            menu_id, parent_id, menu_name, menu_caption, menu_icon,
            menu_url, form_name, web_route, is_web_enabled, menu_order, is_active, created_at, created_by
        ) VALUES (
            v_menu_id, v_parent_rpt, 'Laporan Penjualan & Stok Supplier', 'Laporan Penjualan & Stok Supplier', 'file-spreadsheet',
            'Retail.frmReportSupplierSales', 'frmReportSupplierSales', '/backoffice/reports/supplier-sales', TRUE, 10, TRUE, NOW(), 'SYSTEM'
        );
    END IF;
    DELETE FROM public.t_role_menu_access WHERE menu_id = v_menu_id AND role_id IN (1, 99);
    INSERT INTO public.t_role_menu_access (role_id, menu_id, can_view, can_add, can_edit, can_delete, created_at, created_by)
    SELECT r.role_id, v_menu_id, TRUE, TRUE, TRUE, TRUE, NOW(), 'SYSTEM' FROM public.t_user_role r WHERE r.role_id IN (1, 99);

    IF EXISTS (SELECT 1 FROM pg_class WHERE relkind = 'S' AND relname = 't_menu_menu_id_seq') THEN
        PERFORM setval('public.t_menu_menu_id_seq', COALESCE((SELECT MAX(menu_id) FROM public.t_menu), 1), TRUE);
    END IF;
END $$;

COMMIT;
