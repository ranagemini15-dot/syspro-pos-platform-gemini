-- Migration 000068: Multi-vehicle breakdown JSONB on public.t_event (e.g. 1 Bus Pariwisata + 3 Angkot)

BEGIN;

ALTER TABLE public.t_event
    ADD COLUMN IF NOT EXISTS vehicle_breakdown_json JSONB NOT NULL DEFAULT '[]'::jsonb;

COMMIT;
