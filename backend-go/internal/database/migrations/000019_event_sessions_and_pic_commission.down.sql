BEGIN;

DROP INDEX IF EXISTS public.idx_sesi_kasir_user_cabang_status;
DROP INDEX IF EXISTS public.idx_pjl_master_event_pic;
DROP INDEX IF EXISTS public.idx_t_event_active_schedule;

ALTER TABLE public.t_penjualan_master
  DROP COLUMN IF EXISTS pic_commission_paid_at,
  DROP COLUMN IF EXISTS pic_commission_status,
  DROP COLUMN IF EXISTS pic_commission_amount,
  DROP COLUMN IF EXISTS pic_commission_pct;

ALTER TABLE public.t_sales
  DROP COLUMN IF EXISTS default_commission_pct,
  DROP COLUMN IF EXISTS pic_type;

ALTER TABLE public.t_event
  DROP COLUMN IF EXISTS cancel_reason,
  DROP COLUMN IF EXISTS event_end_time,
  DROP COLUMN IF EXISTS event_start_time,
  DROP COLUMN IF EXISTS is_all_day,
  DROP COLUMN IF EXISTS is_active;

COMMIT;