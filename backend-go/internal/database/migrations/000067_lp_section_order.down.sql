BEGIN;

ALTER TABLE public.t_lp_cms_config
    DROP COLUMN IF EXISTS section_order_json;

COMMIT;
