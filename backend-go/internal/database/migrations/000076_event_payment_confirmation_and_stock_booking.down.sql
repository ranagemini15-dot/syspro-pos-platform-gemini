-- ============================================================================
-- Migration 000076 DOWN: Rollback Alur Konfirmasi Pembayaran & Stock Booking Event
-- ============================================================================
BEGIN;

DELETE FROM public.t_role_menu_access
WHERE menu_id IN (
    SELECT menu_id FROM public.t_menu
    WHERE LOWER(BTRIM(COALESCE(form_name, ''))) = 'frmeventpaymentverification'
);

DELETE FROM public.t_menu
WHERE LOWER(BTRIM(COALESCE(form_name, ''))) = 'frmeventpaymentverification';

DROP TABLE IF EXISTS public.t_event_stock_reservation;
DROP TABLE IF EXISTS public.t_event_payment_confirmation;
DROP TABLE IF EXISTS public.t_event_package_item;

ALTER TABLE public.t_event_package
    DROP COLUMN IF EXISTS default_warehouse_id,
    DROP COLUMN IF EXISTS default_kode_cabang,
    DROP COLUMN IF EXISTS kode_paket;

DROP INDEX IF EXISTS idx_t_event_payment_deadline;

ALTER TABLE public.t_event
    DROP COLUMN IF EXISTS stock_reservation_status,
    DROP COLUMN IF EXISTS last_confirmed_at,
    DROP COLUMN IF EXISTS payment_timer_remaining_sec,
    DROP COLUMN IF EXISTS payment_timer_paused,
    DROP COLUMN IF EXISTS payment_deadline_at;

COMMIT;
