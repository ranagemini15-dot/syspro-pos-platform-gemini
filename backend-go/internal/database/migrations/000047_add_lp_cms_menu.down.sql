-- Rollback Migration 000047
BEGIN;

DELETE FROM public.t_role_menu_access
WHERE menu_id IN (
    SELECT menu_id FROM public.t_menu
    WHERE LOWER(COALESCE(form_name, '')) = 'frmwisataqurancms'
);

DELETE FROM public.t_menu
WHERE LOWER(COALESCE(form_name, '')) = 'frmwisataqurancms';

COMMIT;
