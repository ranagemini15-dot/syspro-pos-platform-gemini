BEGIN;

DROP TABLE IF EXISTS public.t_event_package;

ALTER TABLE public.t_event_slot_template
    DROP COLUMN IF EXISTS min_participants;

ALTER TABLE public.t_event
    DROP COLUMN IF EXISTS data_confirmed,
    DROP COLUMN IF EXISTS referral_sources,
    DROP COLUMN IF EXISTS estimated_package_total,
    DROP COLUMN IF EXISTS package_price_per_pax,
    DROP COLUMN IF EXISTS package_name,
    DROP COLUMN IF EXISTS package_code,
    DROP COLUMN IF EXISTS vehicle_count,
    DROP COLUMN IF EXISTS vehicle_type,
    DROP COLUMN IF EXISTS visitor_origin_city;

COMMIT;
