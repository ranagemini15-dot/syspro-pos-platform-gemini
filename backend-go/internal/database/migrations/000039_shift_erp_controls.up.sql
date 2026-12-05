-- 000039_shift_erp_controls.up.sql
-- Penambahan kolom pengendalian kas ERP pada public.t_sesi_kasir
-- (Denomination Counter, Blind Closing, Variance Reason, Supervisor Approval, Retained Float & Deposit)

BEGIN;

ALTER TABLE public.t_sesi_kasir
    ADD COLUMN IF NOT EXISTS opening_denominations JSONB,
    ADD COLUMN IF NOT EXISTS closing_denominations JSONB,
    ADD COLUMN IF NOT EXISTS variance_reason       TEXT,
    ADD COLUMN IF NOT EXISTS verified_by           VARCHAR(64),
    ADD COLUMN IF NOT EXISTS verified_at           TIMESTAMP WITH TIME ZONE,
    ADD COLUMN IF NOT EXISTS retained_float        NUMERIC(15,2) NOT NULL DEFAULT 0,
    ADD COLUMN IF NOT EXISTS cash_to_deposit       NUMERIC(15,2) NOT NULL DEFAULT 0,
    ADD COLUMN IF NOT EXISTS blind_closing_used    BOOLEAN NOT NULL DEFAULT FALSE;

COMMENT ON COLUMN public.t_sesi_kasir.opening_denominations IS 'Rincian pecahan uang modal awal (JSONB array {denom, qty, subtotal})';
COMMENT ON COLUMN public.t_sesi_kasir.closing_denominations IS 'Rincian pecahan uang fisik saat tutup shift (JSONB array {denom, qty, subtotal})';
COMMENT ON COLUMN public.t_sesi_kasir.variance_reason       IS 'Alasan selisih kas wajib diisi jika |selisih| melebihi batas toleransi';
COMMENT ON COLUMN public.t_sesi_kasir.verified_by           IS 'Username Supervisor/Admin yang mengotorisasi selisih kas via PIN';
COMMENT ON COLUMN public.t_sesi_kasir.retained_float        IS 'Uang fisik yang ditinggal di laci sebagai modal awal shift berikutnya';
COMMENT ON COLUMN public.t_sesi_kasir.cash_to_deposit       IS 'Uang fisik yang disetor ke brankas/bank (total_uang_fisik - retained_float)';
COMMENT ON COLUMN public.t_sesi_kasir.blind_closing_used    IS 'TRUE jika shift ditutup menggunakan mode Blind Closing anti-fraud';

COMMIT;