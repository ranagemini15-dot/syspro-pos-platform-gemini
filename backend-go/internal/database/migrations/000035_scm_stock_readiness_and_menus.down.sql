BEGIN;

DELETE FROM public.t_role_menu_access
WHERE menu_id IN (
    SELECT menu_id FROM public.t_menu
    WHERE web_route IN ('/backoffice/scm', '/backoffice/release-control', '/backoffice/reports/supplier-sales')
       OR LOWER(COALESCE(form_name,'')) IN ('frmscmhub', 'frmreleasecontrol', 'frmreportsuppliersales')
);

DELETE FROM public.t_menu
WHERE web_route IN ('/backoffice/scm', '/backoffice/release-control', '/backoffice/reports/supplier-sales')
   OR LOWER(COALESCE(form_name,'')) IN ('frmscmhub', 'frmreleasecontrol', 'frmreportsuppliersales');

DROP INDEX IF EXISTS public.uq_inv_soh_wh_loc_sku_batch;

COMMIT;
