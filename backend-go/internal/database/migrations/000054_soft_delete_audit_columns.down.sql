-- 000054_soft_delete_audit_columns.down.sql
BEGIN;

DROP INDEX IF EXISTS public.idx_t_inv_location_deleted_at;
DROP INDEX IF EXISTS public.idx_t_paket_deleted_at;
DROP INDEX IF EXISTS public.idx_t_user_deleted_at;
DROP INDEX IF EXISTS public.idx_t_terminal_deleted_at;

ALTER TABLE public.t_user_role
    DROP COLUMN IF EXISTS deleted_by,
    DROP COLUMN IF EXISTS deleted_at;

ALTER TABLE public.t_inv_location
    DROP COLUMN IF EXISTS deleted_by,
    DROP COLUMN IF EXISTS deleted_at;

ALTER TABLE public.t_paket
    DROP COLUMN IF EXISTS deleted_by,
    DROP COLUMN IF EXISTS deleted_at;

ALTER TABLE public.t_user
    DROP COLUMN IF EXISTS deleted_by,
    DROP COLUMN IF EXISTS deleted_at;

ALTER TABLE public.t_terminal
    DROP COLUMN IF EXISTS deleted_by,
    DROP COLUMN IF EXISTS deleted_at;

COMMIT;
