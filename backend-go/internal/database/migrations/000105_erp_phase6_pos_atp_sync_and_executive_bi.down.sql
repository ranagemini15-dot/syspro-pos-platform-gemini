-- 000105_erp_phase6_pos_atp_sync_and_executive_bi.down.sql
-- Rollback simetris ERP Fase 6 POS <-> ERP ATP Sync & Executive BI

BEGIN;

DELETE FROM public.t_role_menu_access
WHERE menu_id IN (
    SELECT menu_id FROM public.t_menu
    WHERE LOWER(COALESCE(form_name, '')) = 'frmexecutivebi'
       OR LOWER(COALESCE(web_route, '')) = '/backoffice/executive-bi'
);

DELETE FROM public.t_menu
WHERE LOWER(COALESCE(form_name, '')) = 'frmexecutivebi'
   OR LOWER(COALESCE(web_route, '')) = '/backoffice/executive-bi';

DROP TABLE IF EXISTS public.t_erp_bi_kpi_snapshot;
DROP TABLE IF EXISTS public.t_erp_pos_atp_sync_log;

COMMIT;
