-- 000017_role_portal_access_mode.up.sql
-- Adds portal access control (BOTH, BACKOFFICE_ONLY, CASHIER_ONLY) and default_landing (POS, BACKOFFICE) to public.t_user_role.

ALTER TABLE public.t_user_role
    ADD COLUMN IF NOT EXISTS access_mode VARCHAR(20) NOT NULL DEFAULT 'BOTH',
    ADD COLUMN IF NOT EXISTS default_landing VARCHAR(20) NOT NULL DEFAULT 'POS';

-- Cashier (role_id = 2) defaults to CASHIER_ONLY; Gudang/Finance custom roles default to BACKOFFICE_ONLY.
UPDATE public.t_user_role
SET access_mode = 'CASHIER_ONLY',
    default_landing = 'POS'
WHERE role_id = 2;

UPDATE public.t_user_role
SET access_mode = 'BACKOFFICE_ONLY',
    default_landing = 'BACKOFFICE'
WHERE role_id NOT IN (1, 2, 99)
  AND (LOWER(role_name) LIKE '%gudang%' OR LOWER(role_name) LIKE '%finance%' OR LOWER(role_name) LIKE '%inventory%');
