BEGIN;

ALTER TABLE public.t_cfd_feedback
    ADD COLUMN IF NOT EXISTS customer_name      VARCHAR(75),
    ADD COLUMN IF NOT EXISTS customer_phone     VARCHAR(45),
    ADD COLUMN IF NOT EXISTS customer_id        INTEGER REFERENCES public.t_customer(customer_id) ON DELETE SET NULL,
    ADD COLUMN IF NOT EXISTS membership_claimed BOOLEAN NOT NULL DEFAULT FALSE,
    ADD COLUMN IF NOT EXISTS claimed_amount     NUMERIC(14,2) NOT NULL DEFAULT 0,
    ADD COLUMN IF NOT EXISTS claimed_at         TIMESTAMPTZ;

CREATE INDEX IF NOT EXISTS idx_t_cfd_feedback_customer_id
    ON public.t_cfd_feedback (customer_id)
    WHERE customer_id IS NOT NULL;

COMMIT;
