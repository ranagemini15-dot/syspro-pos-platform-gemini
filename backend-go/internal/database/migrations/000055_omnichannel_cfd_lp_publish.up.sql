-- 000055_omnichannel_cfd_lp_publish.up.sql
-- Memungkinkan Promo (t_promotion), Diskon (t_discount_rules), dan Event (t_event)
-- dipilih (opt-in) untuk tayang di Landing Page Publik (/wisata-quran) dan/atau Layar Pelanggan (CFD).

BEGIN;

-- 1. Tambah kolom show_on_cfd pada public.t_promotion
ALTER TABLE public.t_promotion
    ADD COLUMN IF NOT EXISTS show_on_cfd BOOLEAN NOT NULL DEFAULT FALSE;

CREATE INDEX IF NOT EXISTS idx_t_promotion_show_on_cfd
    ON public.t_promotion (show_on_cfd, is_active)
    WHERE COALESCE(is_deleted, false) = false AND show_on_cfd = TRUE;

-- 2. Tambah kolom publikasi omnichannel (LP & CFD) pada public.t_discount_rules
ALTER TABLE public.t_discount_rules
    ADD COLUMN IF NOT EXISTS is_public_published BOOLEAN NOT NULL DEFAULT FALSE,
    ADD COLUMN IF NOT EXISTS show_on_cfd         BOOLEAN NOT NULL DEFAULT FALSE,
    ADD COLUMN IF NOT EXISTS public_badge        VARCHAR(60),
    ADD COLUMN IF NOT EXISTS public_summary      TEXT,
    ADD COLUMN IF NOT EXISTS public_banner_url   TEXT;

CREATE INDEX IF NOT EXISTS idx_t_discount_rules_omnichannel
    ON public.t_discount_rules (is_active, is_public_published, show_on_cfd)
    WHERE is_public_published = TRUE OR show_on_cfd = TRUE;

-- 3. Tambah kolom publikasi omnichannel (LP & CFD) pada public.t_event
ALTER TABLE public.t_event
    ADD COLUMN IF NOT EXISTS is_public_published BOOLEAN NOT NULL DEFAULT FALSE,
    ADD COLUMN IF NOT EXISTS show_on_cfd         BOOLEAN NOT NULL DEFAULT FALSE,
    ADD COLUMN IF NOT EXISTS public_badge        VARCHAR(60),
    ADD COLUMN IF NOT EXISTS public_summary      TEXT,
    ADD COLUMN IF NOT EXISTS public_banner_url   TEXT;

CREATE INDEX IF NOT EXISTS idx_t_event_omnichannel
    ON public.t_event (is_active, is_public_published, show_on_cfd)
    WHERE is_public_published = TRUE OR show_on_cfd = TRUE;

COMMIT;
