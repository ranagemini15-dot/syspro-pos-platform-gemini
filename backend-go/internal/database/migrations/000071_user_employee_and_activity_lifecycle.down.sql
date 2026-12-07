-- 000071_user_employee_and_activity_lifecycle.down.sql
BEGIN;
DROP TRIGGER IF EXISTS trg_sync_user_on_employee_change ON public.t_customer;
DROP TRIGGER IF EXISTS trg_sync_user_on_event_lifecycle ON public.t_event;
DROP TRIGGER IF EXISTS trg_sync_user_on_pameran_lifecycle ON public.t_pameran;
DROP FUNCTION IF EXISTS public.fn_sync_user_on_employee_change();
DROP FUNCTION IF EXISTS public.fn_sync_user_on_event_lifecycle();
DROP FUNCTION IF EXISTS public.fn_sync_user_on_pameran_lifecycle();
ALTER TABLE public.t_user DROP CONSTRAINT IF EXISTS fk_user_event;
ALTER TABLE public.t_user DROP COLUMN IF EXISTS event_id;
COMMIT;