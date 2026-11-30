DROP TABLE IF EXISTS public.t_cfd_feedback;

DROP INDEX IF EXISTS public.idx_t_cfd_ads_sort_order;

ALTER TABLE public.t_cfd_ads
    DROP COLUMN IF EXISTS end_time,
    DROP COLUMN IF EXISTS start_time,
    DROP COLUMN IF EXISTS end_date,
    DROP COLUMN IF EXISTS start_date,
    DROP COLUMN IF EXISTS sort_order;
