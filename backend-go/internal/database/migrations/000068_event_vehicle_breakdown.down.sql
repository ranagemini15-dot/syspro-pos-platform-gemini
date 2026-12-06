BEGIN;

ALTER TABLE public.t_event
    DROP COLUMN IF EXISTS vehicle_breakdown_json;

COMMIT;
