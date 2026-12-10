BEGIN;

DROP INDEX IF EXISTS public.idx_t_customer_acquisition_source;

ALTER TABLE public.t_customer
    DROP COLUMN IF EXISTS acquisition_source;

COMMIT;
