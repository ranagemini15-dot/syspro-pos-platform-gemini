BEGIN;

DROP INDEX IF EXISTS public.idx_user_sessions_user_active;
DROP INDEX IF EXISTS public.idx_t_event_active_schedule;
DROP INDEX IF EXISTS public.idx_customer_flags;
DROP INDEX IF EXISTS public.idx_customer_nama_lower;
DROP INDEX IF EXISTS public.idx_customer_phone;
DROP INDEX IF EXISTS public.uq_t_customer_kode_lower;
DROP INDEX IF EXISTS public.uq_t_customer_kode_customer;

ALTER TABLE public.t_penjualan_detail DROP CONSTRAINT IF EXISTS fk_penjualan_detail_master;
ALTER TABLE public.t_promotion DROP CONSTRAINT IF EXISTS fk_promotion_type;
ALTER TABLE public.t_event_promotion DROP CONSTRAINT IF EXISTS fk_event_promo_event;
ALTER TABLE public.t_event_promotion DROP CONSTRAINT IF EXISTS uq_event_promotion_pair;
ALTER TABLE public.t_customer DROP COLUMN IF EXISTS entity_id;

COMMIT;
