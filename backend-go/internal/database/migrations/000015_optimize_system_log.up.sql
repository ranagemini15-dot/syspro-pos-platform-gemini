-- Migration 000015: Repair & optimize public.t_system_log for frmSystemLog
-- Root cause fixed:
--   1. public.t_system_log.log_id was NOT NULL without a DEFAULT sequence, causing inserts omitting log_id to fail.
--   2. public.t_system_log had zero indexes, causing full sequential scans on date/category/module filtering.

CREATE SEQUENCE IF NOT EXISTS public.t_system_log_id_seq;

-- Ensure sequence is synchronized above any existing id/log_id
SELECT setval(
    'public.t_system_log_id_seq',
    GREATEST(
        1,
        COALESCE((SELECT MAX(GREATEST(COALESCE(id, 0), COALESCE(log_id, 0))) FROM public.t_system_log), 0)
    ),
    (SELECT COUNT(*) > 0 FROM public.t_system_log)
);

-- Set DEFAULT on log_id so both legacy VB.NET Logger.vb and Golang backend inserts always succeed
ALTER TABLE public.t_system_log
    ALTER COLUMN log_id SET DEFAULT nextval('public.t_system_log_id_seq'::regclass),
    ALTER COLUMN id SET DEFAULT nextval('public.t_system_log_id_seq'::regclass),
    ALTER COLUMN log_time SET DEFAULT NOW(),
    ALTER COLUMN created_at SET DEFAULT NOW(),
    ALTER COLUMN app_version TYPE VARCHAR(50);

-- Performance indexes for frmSystemLog date-range, category, module, and user queries
CREATE INDEX IF NOT EXISTS idx_t_system_log_time_desc
    ON public.t_system_log (log_time DESC NULLS LAST);

CREATE INDEX IF NOT EXISTS idx_t_system_log_category_time
    ON public.t_system_log (event_category, log_time DESC NULLS LAST);

CREATE INDEX IF NOT EXISTS idx_t_system_log_module_time
    ON public.t_system_log (module_name, log_time DESC NULLS LAST);

CREATE INDEX IF NOT EXISTS idx_t_system_log_username_time
    ON public.t_system_log (username, log_time DESC NULLS LAST);
