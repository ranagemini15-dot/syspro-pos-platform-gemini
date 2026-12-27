-- 000099_dynamic_media_storage.down.sql
-- Rollback simetris Dynamic Multi-Provider Media & Hardcopy Document Storage

BEGIN;

DELETE FROM public.t_role_menu_access
WHERE menu_id IN (
    SELECT menu_id FROM public.t_menu
    WHERE LOWER(COALESCE(form_name, '')) = 'frmmediastorage'
       OR LOWER(COALESCE(web_route, '')) = '/backoffice/settings/media-storage'
);

DELETE FROM public.t_menu
WHERE LOWER(COALESCE(form_name, '')) = 'frmmediastorage'
   OR LOWER(COALESCE(web_route, '')) = '/backoffice/settings/media-storage';

DROP TABLE IF EXISTS public.t_erp_document_attachment;
DROP TABLE IF EXISTS public.t_media_storage_profile;

COMMIT;
