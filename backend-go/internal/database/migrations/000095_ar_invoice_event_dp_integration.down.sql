-- 000095_ar_invoice_event_dp_integration.down.sql
BEGIN;

DROP INDEX IF EXISTS public.idx_fin_ar_inv_booking;
DROP INDEX IF EXISTS public.idx_fin_ar_inv_event;

ALTER TABLE public.t_fin_ar_invoice
    DROP COLUMN IF EXISTS dp_offset_detail,
    DROP COLUMN IF EXISTS net_ar_base,
    DROP COLUMN IF EXISTS net_ar_foreign,
    DROP COLUMN IF EXISTS dp_applied_base,
    DROP COLUMN IF EXISTS dp_applied_foreign,
    DROP COLUMN IF EXISTS booking_code,
    DROP COLUMN IF EXISTS event_id;

COMMIT;