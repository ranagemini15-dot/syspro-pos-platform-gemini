BEGIN;

-- Symmetric rollback (keep table intact; drop only additive columns if rolled back)
ALTER TABLE public.t_user_sessions
    DROP COLUMN IF EXISTS role_name,
    DROP COLUMN IF EXISTS user_name;

COMMIT;
