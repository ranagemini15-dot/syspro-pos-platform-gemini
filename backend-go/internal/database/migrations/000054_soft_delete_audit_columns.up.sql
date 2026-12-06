-- 000054_soft_delete_audit_columns.up.sql
-- Menambahkan kolom audit soft-delete (deleted_at, deleted_by) pada tabel master & operasional
-- bernilai audit (t_terminal, t_user, t_paket, t_inv_location, t_user_role) agar penghapusan
-- dari UI selalu bersifat pure soft-decommission tanpa menghilangkan jejak audit historis.

BEGIN;

ALTER TABLE public.t_terminal
    ADD COLUMN IF NOT EXISTS deleted_at TIMESTAMPTZ,
    ADD COLUMN IF NOT EXISTS deleted_by VARCHAR(60);

CREATE INDEX IF NOT EXISTS idx_t_terminal_deleted_at
    ON public.t_terminal (deleted_at)
    WHERE deleted_at IS NULL;

ALTER TABLE public.t_user
    ADD COLUMN IF NOT EXISTS deleted_at TIMESTAMPTZ,
    ADD COLUMN IF NOT EXISTS deleted_by VARCHAR(60);

CREATE INDEX IF NOT EXISTS idx_t_user_deleted_at
    ON public.t_user (deleted_at)
    WHERE deleted_at IS NULL;

ALTER TABLE public.t_paket
    ADD COLUMN IF NOT EXISTS deleted_at TIMESTAMPTZ,
    ADD COLUMN IF NOT EXISTS deleted_by VARCHAR(60);

CREATE INDEX IF NOT EXISTS idx_t_paket_deleted_at
    ON public.t_paket (deleted_at)
    WHERE deleted_at IS NULL;

ALTER TABLE public.t_inv_location
    ADD COLUMN IF NOT EXISTS deleted_at TIMESTAMPTZ,
    ADD COLUMN IF NOT EXISTS deleted_by VARCHAR(60);

CREATE INDEX IF NOT EXISTS idx_t_inv_location_deleted_at
    ON public.t_inv_location (deleted_at)
    WHERE deleted_at IS NULL;

ALTER TABLE public.t_user_role
    ADD COLUMN IF NOT EXISTS deleted_at TIMESTAMPTZ,
    ADD COLUMN IF NOT EXISTS deleted_by VARCHAR(60);

COMMIT;
