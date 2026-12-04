BEGIN;

DELETE FROM public.t_role_menu_access
WHERE menu_id IN (
  SELECT menu_id FROM public.t_menu
  WHERE web_route = '/backoffice/promos?tab=pics'
     OR LOWER(COALESCE(form_name, '')) = 'frmmasterpic'
);

DELETE FROM public.t_menu
WHERE web_route = '/backoffice/promos?tab=pics'
   OR LOWER(COALESCE(form_name, '')) = 'frmmasterpic';

COMMIT;
