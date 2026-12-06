BEGIN;

ALTER TABLE public.t_lp_cms_config
  ADD COLUMN IF NOT EXISTS favicon_url TEXT;

COMMENT ON COLUMN public.t_lp_cms_config.favicon_url IS 'Custom browser tab favicon / apple-touch-icon URL for public landing page CMS (PNG, SVG, ICO, WEBP)';

COMMIT;
