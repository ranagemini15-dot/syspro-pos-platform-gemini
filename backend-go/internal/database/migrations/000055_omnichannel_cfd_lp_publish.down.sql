-- 000055_omnichannel_cfd_lp_publish.down.sql
BEGIN;

DROP INDEX IF EXISTS public.idx_t_event_omnichannel;
DROP INDEX IF EXISTS public.idx_t_discount_rules_omnichannel;
DROP INDEX IF EXISTS public.idx_t_promotion_show_on_cfd;

ALTER TABLE public.t_event
    DROP COLUMN IF EXISTS public_banner_url,
    DROP COLUMN IF EXISTS public_summary,
    DROP COLUMN IF EXISTS public_badge,
    DROP COLUMN IF EXISTS show_on_cfd,
    DROP COLUMN IF EXISTS is_public_published;

ALTER TABLE public.t_discount_rules
    DROP COLUMN IF EXISTS public_banner_url,
    DROP COLUMN IF EXISTS public_summary,
    DROP COLUMN IF EXISTS public_badge,
    DROP COLUMN IF EXISTS show_on_cfd,
    DROP COLUMN IF EXISTS is_public_published;

ALTER TABLE public.t_promotion
    DROP COLUMN IF EXISTS show_on_cfd;

COMMIT;
