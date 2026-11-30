-- CFD Advanced Optimizations:
-- 1. Playlist ordering (sort_order) & Dayparting / Date Scheduling (start_date, end_date, start_time, end_time) on t_cfd_ads
-- 2. Customer E-Receipt & Satisfaction Feedback table (t_cfd_feedback)

ALTER TABLE public.t_cfd_ads
    ADD COLUMN IF NOT EXISTS sort_order INTEGER NOT NULL DEFAULT 0,
    ADD COLUMN IF NOT EXISTS start_date DATE,
    ADD COLUMN IF NOT EXISTS end_date DATE,
    ADD COLUMN IF NOT EXISTS start_time TIME,
    ADD COLUMN IF NOT EXISTS end_time TIME;

-- Backfill existing rows with deterministic ascending sort_order
UPDATE public.t_cfd_ads
SET sort_order = id
WHERE sort_order = 0;

CREATE INDEX IF NOT EXISTS idx_t_cfd_ads_sort_order
    ON public.t_cfd_ads (sort_order ASC, id ASC);

CREATE TABLE IF NOT EXISTS public.t_cfd_feedback (
    id BIGSERIAL PRIMARY KEY,
    kode_penjualan VARCHAR(64),
    terminal_id VARCHAR(64),
    rating SMALLINT NOT NULL CHECK (rating BETWEEN 1 AND 5),
    comment TEXT,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_t_cfd_feedback_created_at
    ON public.t_cfd_feedback (created_at DESC);

CREATE UNIQUE INDEX IF NOT EXISTS ux_t_cfd_feedback_kode_penjualan
    ON public.t_cfd_feedback (kode_penjualan)
    WHERE kode_penjualan IS NOT NULL AND kode_penjualan <> '';
