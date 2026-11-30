-- 000016_optimize_master_user.down.sql
DROP INDEX IF EXISTS public.idx_t_user_scope_role_id;
DROP INDEX IF EXISTS public.idx_t_user_scope_user_id;
DROP INDEX IF EXISTS public.idx_t_user_active;
DROP INDEX IF EXISTS public.idx_t_user_role_id;
DROP INDEX IF EXISTS public.idx_t_user_lower_username;
