BEGIN;

-- =============================================================================
-- 000030_org_level_branding_and_receipt_cascade.up.sql
-- Adds org-level branding & contact columns for Cascading Receipt Resolution:
--   Printer Override -> Store (t_org_outlet) -> Entity/PT (t_org_entity) -> Tenant (t_org_tenant)
-- =============================================================================

ALTER TABLE public.t_org_entity
    ADD COLUMN IF NOT EXISTS logo_url VARCHAR(255),
    ADD COLUMN IF NOT EXISTS alamat   TEXT,
    ADD COLUMN IF NOT EXISTS phone    VARCHAR(50);

ALTER TABLE public.t_org_outlet
    ADD COLUMN IF NOT EXISTS logo_url VARCHAR(255),
    ADD COLUMN IF NOT EXISTS phone    VARCHAR(50);

-- Backfill outlet phone from bridged t_pameran when missing
UPDATE public.t_org_outlet o
SET phone = COALESCE(NULLIF(BTRIM(o.phone), ''), NULLIF(BTRIM(p.telepon), ''))
FROM public.t_pameran p
WHERE LOWER(BTRIM(p.kode_pameran)) = LOWER(BTRIM(o.outlet_code))
  AND (o.phone IS NULL OR BTRIM(o.phone) = '')
  AND p.telepon IS NOT NULL AND BTRIM(p.telepon) <> '';

COMMIT;
