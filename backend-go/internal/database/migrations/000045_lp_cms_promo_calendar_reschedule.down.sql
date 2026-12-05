-- Rollback Migration 000045
BEGIN;

DROP TABLE IF EXISTS public.t_lp_cms_config;
DROP TABLE IF EXISTS public.t_event_blackout_date;

ALTER TABLE public.t_event
    DROP COLUMN IF EXISTS checked_in_by,
    DROP COLUMN IF EXISTS checked_in_at,
    DROP COLUMN IF EXISTS reschedule_request_status,
    DROP COLUMN IF EXISTS reschedule_requested_at,
    DROP COLUMN IF EXISTS reschedule_requested_slot,
    DROP COLUMN IF EXISTS reschedule_requested_date,
    DROP COLUMN IF EXISTS reschedule_reason,
    DROP COLUMN IF EXISTS rescheduled_from_slot,
    DROP COLUMN IF EXISTS rescheduled_from_date,
    DROP COLUMN IF EXISTS reschedule_count;

DROP INDEX IF EXISTS idx_t_promotion_public_active;

ALTER TABLE public.t_promotion
    DROP COLUMN IF EXISTS public_cta_label,
    DROP COLUMN IF EXISTS public_banner_url,
    DROP COLUMN IF EXISTS public_summary,
    DROP COLUMN IF EXISTS public_badge,
    DROP COLUMN IF EXISTS is_public_published;

COMMIT;
