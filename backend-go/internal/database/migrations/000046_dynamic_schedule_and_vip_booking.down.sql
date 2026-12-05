-- Rollback Migration 000046
BEGIN;

DROP INDEX IF EXISTS uq_t_event_locked_slot;
CREATE UNIQUE INDEX IF NOT EXISTS uq_t_event_locked_slot
    ON public.t_event (COALESCE(tenant_id, 0), event_category, event_start_date, UPPER(slot_code))
    WHERE approval_status = 'APPROVED'
      AND COALESCE(is_active, true) = true
      AND COALESCE(BTRIM(slot_code), '') <> '';

ALTER TABLE public.t_event
    DROP COLUMN IF EXISTS booking_tier;

DELETE FROM public.t_event_package
WHERE created_by = 'migration-000046' AND package_code IN ('VIP-250K', 'VIP-175K', 'VIP-CUSTOM');

ALTER TABLE public.t_event_package
    DROP COLUMN IF EXISTS package_tier;

ALTER TABLE public.t_event_slot_template
    DROP COLUMN IF EXISTS slot_type,
    DROP COLUMN IF EXISTS active_days;

ALTER TABLE public.t_lp_cms_config
    DROP COLUMN IF EXISTS vip_description,
    DROP COLUMN IF EXISTS vip_latest_time,
    DROP COLUMN IF EXISTS vip_earliest_time,
    DROP COLUMN IF EXISTS vip_max_participants,
    DROP COLUMN IF EXISTS vip_min_participants,
    DROP COLUMN IF EXISTS vip_allowed_days,
    DROP COLUMN IF EXISTS allow_vip_booking,
    DROP COLUMN IF EXISTS operational_days;

COMMIT;
