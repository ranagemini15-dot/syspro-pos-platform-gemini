-- 000040_shift_erp_paket2.down.sql

BEGIN;

DELETE FROM public.t_role_menu_access
WHERE menu_id IN (SELECT menu_id FROM public.t_menu WHERE web_route = '/backoffice/reports/shifts');

DELETE FROM public.t_menu WHERE web_route = '/backoffice/reports/shifts';

DROP TABLE IF EXISTS public.t_store_eod_closings;
DROP INDEX IF EXISTS public.idx_sesi_kasir_cabang_waktu;

ALTER TABLE public.t_sesi_kasir
    DROP COLUMN IF EXISTS force_close_reason,
    DROP COLUMN IF EXISTS force_closed_by,
    DROP COLUMN IF EXISTS is_force_closed,
    DROP COLUMN IF EXISTS non_cash_variance_total,
    DROP COLUMN IF EXISTS non_cash_reconciliation;

ALTER TABLE public.t_arus_kas
    DROP COLUMN IF EXISTS verified_at,
    DROP COLUMN IF EXISTS verified_by,
    DROP COLUMN IF EXISTS is_safe_drop;

COMMIT;