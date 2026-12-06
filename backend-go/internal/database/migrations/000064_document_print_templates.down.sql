BEGIN;

DELETE FROM public.t_role_menu_access
WHERE menu_id IN (
    SELECT menu_id FROM public.t_menu
    WHERE LOWER(COALESCE(form_name, '')) = 'frmdocumentdesigner'
       OR LOWER(COALESCE(web_route, '')) = '/backoffice/document-designer'
);

DELETE FROM public.t_menu
WHERE LOWER(COALESCE(form_name, '')) = 'frmdocumentdesigner'
   OR LOWER(COALESCE(web_route, '')) = '/backoffice/document-designer';

DROP TABLE IF EXISTS public.t_doc_print_template;

COMMIT;
