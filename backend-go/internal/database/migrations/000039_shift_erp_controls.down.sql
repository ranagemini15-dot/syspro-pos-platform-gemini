-- 000039_shift_erp_controls.down.sql

BEGIN;

ALTER TABLE public.t_sesi_kasir
    DROP COLUMN IF EXISTS blind_closing_used,
    DROP COLUMN IF EXISTS cash_to_deposit,
    DROP COLUMN IF EXISTS retained_float,
    DROP COLUMN IF EXISTS verified_at,
    DROP COLUMN IF EXISTS verified_by,
    DROP COLUMN IF EXISTS variance_reason,
    DROP COLUMN IF EXISTS closing_denominations,
    DROP COLUMN IF EXISTS opening_denominations;

COMMIT;