-- Rollback 000003: Remove web_route & is_web_enabled columns from public.t_menu
ALTER TABLE public.t_menu
    DROP COLUMN IF EXISTS web_route,
    DROP COLUMN IF EXISTS is_web_enabled;
