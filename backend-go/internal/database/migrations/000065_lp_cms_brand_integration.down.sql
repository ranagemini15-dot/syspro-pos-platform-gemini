BEGIN;

ALTER TABLE public.t_lp_cms_config
    DROP COLUMN IF EXISTS seo_og_image_url,
    DROP COLUMN IF EXISTS seo_description,
    DROP COLUMN IF EXISTS seo_title,
    DROP COLUMN IF EXISTS footer_description,
    DROP COLUMN IF EXISTS social_links_json,
    DROP COLUMN IF EXISTS cs_email,
    DROP COLUMN IF EXISTS cs_phone,
    DROP COLUMN IF EXISTS target_audiences_json,
    DROP COLUMN IF EXISTS highlights_json,
    DROP COLUMN IF EXISTS announcement_text,
    DROP COLUMN IF EXISTS main_website_label,
    DROP COLUMN IF EXISTS main_website_url,
    DROP COLUMN IF EXISTS brand_tagline,
    DROP COLUMN IF EXISTS brand_name,
    DROP COLUMN IF EXISTS secondary_logo_url,
    DROP COLUMN IF EXISTS brand_logo_url;

COMMIT;
