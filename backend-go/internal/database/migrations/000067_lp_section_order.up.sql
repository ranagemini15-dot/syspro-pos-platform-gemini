-- Migration 000067: Drag-and-drop section ordering (section_order_json) for Wisata Quran LP CMS

BEGIN;

ALTER TABLE public.t_lp_cms_config
    ADD COLUMN IF NOT EXISTS section_order_json JSONB NOT NULL DEFAULT '[]'::jsonb;

COMMIT;
