-- 000052_terminal_device_allowlist.down.sql
BEGIN;
DROP TABLE IF EXISTS public.t_terminal_pairing_codes;
DROP INDEX IF EXISTS public.uq_t_terminal_device_id;
DROP INDEX IF EXISTS public.idx_t_terminal_device_status;
DELETE FROM public.t_app_config WHERE config_key = 'pos.device_allowlist_mode';
COMMIT;