-- 000101_erp_phase2_o2c_sq_so_do_cn.down.sql
-- Rollback simetris ERP Fase 2 O2C

BEGIN;

DELETE FROM public.t_role_menu_access
WHERE menu_id IN (
    SELECT menu_id FROM public.t_menu
    WHERE LOWER(COALESCE(form_name, '')) = 'frmsaleso2c'
       OR LOWER(COALESCE(web_route, '')) = '/backoffice/sales-o2c'
);

DELETE FROM public.t_menu
WHERE LOWER(COALESCE(form_name, '')) = 'frmsaleso2c'
   OR LOWER(COALESCE(web_route, '')) = '/backoffice/sales-o2c';

ALTER TABLE public.t_fin_ar_invoice
    DROP COLUMN IF EXISTS do_id,
    DROP COLUMN IF EXISTS so_id;

DROP TABLE IF EXISTS public.t_sls_return_cn_item;
DROP TABLE IF EXISTS public.t_sls_return_cn;
DROP TABLE IF EXISTS public.t_wms_delivery_order_item;
DROP TABLE IF EXISTS public.t_wms_delivery_order;
DROP TABLE IF EXISTS public.t_sls_order_item;
DROP TABLE IF EXISTS public.t_sls_order;
DROP TABLE IF EXISTS public.t_sls_quotation_item;
DROP TABLE IF EXISTS public.t_sls_quotation;

COMMIT;
