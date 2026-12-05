BEGIN;

DELETE FROM public.t_role_menu_access WHERE created_by = 'migration_000043';
DELETE FROM public.t_menu WHERE created_by = 'migration_000043';
DROP TABLE IF EXISTS public.t_event_slot_template;
DROP INDEX IF EXISTS public.idx_t_event_wq_approved_slot_lock;
DROP INDEX IF EXISTS public.idx_t_event_booking_code_uniq;
DROP INDEX IF EXISTS public.idx_t_event_calendar_lookup;

COMMIT;
