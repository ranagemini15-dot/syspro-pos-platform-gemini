BEGIN;

DELETE FROM public.t_role_menu_access
WHERE menu_id IN (
  SELECT menu_id FROM public.t_menu
  WHERE web_route = '/backoffice/settings/integrations'
     OR LOWER(COALESCE(form_name, '')) = 'frmintegrationhub'
);

DELETE FROM public.t_menu
WHERE web_route = '/backoffice/settings/integrations'
   OR LOWER(COALESCE(form_name, '')) = 'frmintegrationhub';

COMMIT;
