-- Migration 000065: Enterprise Brand, Logo, Website Integration, Highlights, Social & SEO for Wisata Quran LP CMS
-- 100% additive on public.t_lp_cms_config so existing tenants keep all content intact.

BEGIN;

ALTER TABLE public.t_lp_cms_config
    ADD COLUMN IF NOT EXISTS brand_logo_url        TEXT,
    ADD COLUMN IF NOT EXISTS secondary_logo_url    TEXT,
    ADD COLUMN IF NOT EXISTS brand_name            VARCHAR(120),
    ADD COLUMN IF NOT EXISTS brand_tagline         VARCHAR(200),
    ADD COLUMN IF NOT EXISTS main_website_url      TEXT,
    ADD COLUMN IF NOT EXISTS main_website_label    VARCHAR(80),
    ADD COLUMN IF NOT EXISTS announcement_text     TEXT,
    ADD COLUMN IF NOT EXISTS highlights_json       JSONB NOT NULL DEFAULT '[]'::jsonb,
    ADD COLUMN IF NOT EXISTS target_audiences_json JSONB NOT NULL DEFAULT '[]'::jsonb,
    ADD COLUMN IF NOT EXISTS cs_phone              VARCHAR(50),
    ADD COLUMN IF NOT EXISTS cs_email              VARCHAR(120),
    ADD COLUMN IF NOT EXISTS social_links_json     JSONB NOT NULL DEFAULT '{}'::jsonb,
    ADD COLUMN IF NOT EXISTS footer_description    TEXT,
    ADD COLUMN IF NOT EXISTS seo_title             VARCHAR(160),
    ADD COLUMN IF NOT EXISTS seo_description       TEXT,
    ADD COLUMN IF NOT EXISTS seo_og_image_url      TEXT;

COMMIT;
