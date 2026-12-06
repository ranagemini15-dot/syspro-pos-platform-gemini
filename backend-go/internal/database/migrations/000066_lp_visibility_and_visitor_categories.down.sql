BEGIN;

DROP INDEX IF EXISTS public.idx_t_event_visitor_category;

ALTER TABLE public.t_event
    DROP COLUMN IF EXISTS visitor_category_name,
    DROP COLUMN IF EXISTS visitor_category_id;

DROP TABLE IF EXISTS public.t_visitor_group_category;

ALTER TABLE public.t_lp_cms_config
    DROP COLUMN IF EXISTS section_visibility_json;

COMMIT;
