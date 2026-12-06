-- Rollback Migration 000053: Remove frmDeviceAllowlist menu
BEGIN;

DELETE FROM public.t_role_menu_access
WHERE menu_id IN (
    SELECT menu_id FROM public.t_menu
    WHERE LOWER(COALESCE(form_name, '')) = 'frmdeviceallowlist'
);

DELETE FROM public.t_menu
WHERE LOWER(COALESCE(form_name, '')) = 'frmdeviceallowlist';

COMMIT;
