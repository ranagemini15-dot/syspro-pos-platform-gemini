BEGIN;

DROP INDEX IF EXISTS public.idx_t_event_wq_active_hold;

ALTER TABLE public.t_event
  DROP COLUMN IF EXISTS hold_expires_at;

COMMIT;
