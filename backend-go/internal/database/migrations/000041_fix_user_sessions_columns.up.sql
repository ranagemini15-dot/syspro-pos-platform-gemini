BEGIN;

-- =============================================================================
-- 000041_fix_user_sessions_columns.up.sql
-- Ensures legacy public.t_user_sessions tables (created prior to 000037 without
-- user_name & role_name) receive the missing columns and supporting indexes so
-- cashier single-device lock (409 CASHIER_ALREADY_ONLINE) & session audit work.
-- =============================================================================

ALTER TABLE public.t_user_sessions
    ADD COLUMN IF NOT EXISTS user_name VARCHAR(60) NOT NULL DEFAULT '',
    ADD COLUMN IF NOT EXISTS role_name VARCHAR(80) NOT NULL DEFAULT '';

CREATE INDEX IF NOT EXISTS idx_user_sessions_user_status
    ON public.t_user_sessions (user_id, status, last_seen_at DESC);

CREATE INDEX IF NOT EXISTS idx_user_sessions_tenant_status
    ON public.t_user_sessions (tenant_id, status, last_seen_at DESC);

CREATE INDEX IF NOT EXISTS idx_user_sessions_device
    ON public.t_user_sessions (user_id, device_id, status);

COMMIT;
