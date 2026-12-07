BEGIN;

DROP INDEX IF EXISTS public.uq_role_menu_access_pair;

DELETE FROM public.t_role_menu_access
WHERE created_by = 'migration-000074';

DELETE FROM public.t_menu
WHERE created_by = 'migration-000074'
  AND LOWER(BTRIM(COALESCE(form_name, ''))) IN ('frmpromovouchers', 'frmpromosimulator', 'frmpromoanalytics');

COMMIT;
