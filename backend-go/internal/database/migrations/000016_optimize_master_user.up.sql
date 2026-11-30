-- 000016_optimize_master_user.up.sql
-- Add B-tree indexes on public.t_user and public.t_user_scope for fast frmMasterUser & login lookups.

CREATE INDEX IF NOT EXISTS idx_t_user_lower_username
    ON public.t_user (LOWER(user_name));

CREATE INDEX IF NOT EXISTS idx_t_user_role_id
    ON public.t_user (role_id);

CREATE INDEX IF NOT EXISTS idx_t_user_active
    ON public.t_user (active);

CREATE INDEX IF NOT EXISTS idx_t_user_scope_user_id
    ON public.t_user_scope (user_id);

CREATE INDEX IF NOT EXISTS idx_t_user_scope_role_id
    ON public.t_user_scope (role_id);
