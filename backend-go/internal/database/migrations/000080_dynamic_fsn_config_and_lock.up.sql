-- ============================================================================
-- Migration 000080: Dynamic FSN Classification Config & Manual Lock Protection
-- 1. public.t_produk:
--    - classification_locked (BOOLEAN DEFAULT FALSE): mengunci klasifikasi manual
--      agar tidak tertimpa saat Rekalibrasi FSN Otomatis dijalankan.
--    - classification_source (VARCHAR(20) DEFAULT 'AUTO_FSN'): 'AUTO_FSN' | 'MANUAL'
--    - classification_updated_at (TIMESTAMPTZ): jejak waktu update klasifikasi terakhir.
-- 2. public.t_fsn_config:
--    - Konfigurasi parameter FSN dinamis per tenant (window hari, ambang batas qty/tx/bulan,
--      keyword Limited/Seasonal, prefix kode New Arrival, & audit rekalibrasi terakhir).
-- 100% additive & idempotent.
-- ============================================================================
BEGIN;

ALTER TABLE public.t_produk
    ADD COLUMN IF NOT EXISTS classification_locked BOOLEAN NOT NULL DEFAULT FALSE,
    ADD COLUMN IF NOT EXISTS classification_source VARCHAR(20) NOT NULL DEFAULT 'AUTO_FSN',
    ADD COLUMN IF NOT EXISTS classification_updated_at TIMESTAMPTZ;

CREATE INDEX IF NOT EXISTS idx_t_produk_classification_locked
    ON public.t_produk (classification_locked)
    WHERE classification_locked IS TRUE;

CREATE TABLE IF NOT EXISTS public.t_fsn_config (
    config_id                 BIGSERIAL PRIMARY KEY,
    tenant_id                 BIGINT NOT NULL UNIQUE,
    short_window_days         INT NOT NULL DEFAULT 180 CHECK (short_window_days >= 7 AND short_window_days <= 730),
    long_window_days          INT NOT NULL DEFAULT 365 CHECK (long_window_days >= 30 AND long_window_days <= 1825),
    new_arrival_days          INT NOT NULL DEFAULT 90 CHECK (new_arrival_days >= 7 AND new_arrival_days <= 365),
    fast_min_qty_short        NUMERIC(14, 2) NOT NULL DEFAULT 25,
    fast_min_qty_freq         NUMERIC(14, 2) NOT NULL DEFAULT 15,
    fast_min_tx_short         INT NOT NULL DEFAULT 8,
    fast_min_qty_long         NUMERIC(14, 2) NOT NULL DEFAULT 40,
    fast_min_active_months    INT NOT NULL DEFAULT 5,
    fast_min_qty_recent       NUMERIC(14, 2) NOT NULL DEFAULT 5,
    regular_min_qty_short     NUMERIC(14, 2) NOT NULL DEFAULT 4,
    regular_min_tx_short      INT NOT NULL DEFAULT 3,
    regular_min_qty_long      NUMERIC(14, 2) NOT NULL DEFAULT 8,
    regular_min_active_months INT NOT NULL DEFAULT 4,
    limited_keywords          TEXT NOT NULL DEFAULT 'limited,edisi terbatas,eksklusif,exclusive,exlusive,special edition,signature,ramadhan,ramadan',
    new_arrival_code_prefixes TEXT NOT NULL DEFAULT 'PT3026',
    respect_manual_lock       BOOLEAN NOT NULL DEFAULT TRUE,
    last_recalibrated_at      TIMESTAMPTZ,
    last_recalibrated_by      VARCHAR(60),
    updated_at                TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_by                VARCHAR(60)
);

-- Seed default FSN config untuk semua tenant aktif di t_org_tenant (idempoten)
INSERT INTO public.t_fsn_config (tenant_id, last_recalibrated_at, last_recalibrated_by, updated_by)
SELECT t.tenant_id, NOW(), 'migration_000079', 'migration_000080'
FROM public.t_org_tenant t
ON CONFLICT (tenant_id) DO NOTHING;

-- Fallback seed tenant_id = 1 jika belum ada
INSERT INTO public.t_fsn_config (tenant_id, last_recalibrated_at, last_recalibrated_by, updated_by)
VALUES (1, NOW(), 'migration_000079', 'migration_000080')
ON CONFLICT (tenant_id) DO NOTHING;

-- Backfill jejak waktu klasifikasi awal dari 000079
UPDATE public.t_produk
SET classification_updated_at = COALESCE(updated_at, NOW())
WHERE classification_updated_at IS NULL;

COMMIT;
