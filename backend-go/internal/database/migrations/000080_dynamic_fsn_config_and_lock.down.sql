-- Rollback Migration 000080
BEGIN;

DROP TABLE IF EXISTS public.t_fsn_config;

DROP INDEX IF EXISTS public.idx_t_produk_classification_locked;

ALTER TABLE public.t_produk
    DROP COLUMN IF EXISTS classification_updated_at,
    DROP COLUMN IF EXISTS classification_source,
    DROP COLUMN IF EXISTS classification_locked;

COMMIT;
