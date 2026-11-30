-- 000017_role_portal_access_mode.down.sql
ALTER TABLE public.t_user_role
    DROP COLUMN IF EXISTS default_landing,
    DROP COLUMN IF EXISTS access_mode;
