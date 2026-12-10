BEGIN;

DROP INDEX IF EXISTS public.idx_t_cfd_feedback_customer_id;

ALTER TABLE public.t_cfd_feedback
    DROP COLUMN IF EXISTS claimed_at,
    DROP COLUMN IF EXISTS claimed_amount,
    DROP COLUMN IF EXISTS membership_claimed,
    DROP COLUMN IF EXISTS customer_id,
    DROP COLUMN IF EXISTS customer_phone,
    DROP COLUMN IF EXISTS customer_name;

COMMIT;
