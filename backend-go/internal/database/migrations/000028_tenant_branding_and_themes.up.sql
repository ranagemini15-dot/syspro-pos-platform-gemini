BEGIN;

-- =============================================================================
-- 000028_tenant_branding_and_themes.up.sql
-- Additive multi-tenant branding & default theme settings on public.t_org_tenant
-- =============================================================================

ALTER TABLE public.t_org_tenant
    ADD COLUMN IF NOT EXISTS logo_url             TEXT,
    ADD COLUMN IF NOT EXISTS app_title            VARCHAR(100),
    ADD COLUMN IF NOT EXISTS app_subtitle         VARCHAR(150),
    ADD COLUMN IF NOT EXISTS default_theme_mode   VARCHAR(20) NOT NULL DEFAULT 'dark',
    ADD COLUMN IF NOT EXISTS default_theme_preset VARCHAR(30) NOT NULL DEFAULT 'syaamil',
    ADD COLUMN IF NOT EXISTS primary_color        VARCHAR(20);

-- Backfill active default tenant with Syaamil Group branding when empty
UPDATE public.t_org_tenant
SET
    brand_name           = COALESCE(NULLIF(BTRIM(brand_name), ''), 'Syaamil Group'),
    app_title            = COALESCE(NULLIF(BTRIM(app_title), ''), COALESCE(NULLIF(BTRIM(brand_name), ''), 'Syaamil Group')),
    app_subtitle         = COALESCE(NULLIF(BTRIM(app_subtitle), ''), 'SYSPro Point of Sales'),
    logo_url             = COALESCE(NULLIF(BTRIM(logo_url), ''), '/syaamil-group-logo.svg'),
    default_theme_mode   = COALESCE(NULLIF(BTRIM(default_theme_mode), ''), 'dark'),
    default_theme_preset = COALESCE(NULLIF(BTRIM(default_theme_preset), ''), 'syaamil')
WHERE tenant_id = (
    SELECT MIN(tenant_id)
    FROM public.t_org_tenant
    WHERE COALESCE(is_active, TRUE) = TRUE
);

COMMIT;
