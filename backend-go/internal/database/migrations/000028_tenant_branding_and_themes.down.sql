BEGIN;

-- =============================================================================
-- 000028_tenant_branding_and_themes.down.sql
-- Symmetric rollback for 000028_tenant_branding_and_themes.up.sql
-- =============================================================================

ALTER TABLE public.t_org_tenant
    DROP COLUMN IF EXISTS primary_color,
    DROP COLUMN IF EXISTS default_theme_preset,
    DROP COLUMN IF EXISTS default_theme_mode,
    DROP COLUMN IF EXISTS app_subtitle,
    DROP COLUMN IF EXISTS app_title,
    DROP COLUMN IF EXISTS logo_url;

COMMIT;
