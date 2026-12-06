BEGIN;

ALTER TABLE public.t_lp_cms_config
  DROP COLUMN IF EXISTS favicon_url;

COMMIT;
