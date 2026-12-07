-- ============================================================================
-- Migration 000078: Klasifikasi Pergerakan Stok Produk, Multi-Target Aturan Diskon
--                   (Klasifikasi / Kategori / Produk), & Aturan Komisi vs Omzet PIC
-- 1. public.t_produk: tambah kolom stock_classification (FAST_MOVING | REGULAR |
--    SLOW_MOVING | DEAD_STOCK | NEW_ARRIVAL | LIMITED_EDITION, default REGULAR)
-- 2. public.t_discount_rules: tambah target_classifications, target_categories,
--    target_product_codes (JSONB multi-select) + update Diskon Karyawan 40%/30%
--    hanya berlaku untuk klasifikasi REGULAR (di luar itu 0%)
-- 3. public.t_sales: tambah origin_supplier_code (asal supplier/entitas PIC bernaung)
-- 4. public.t_penjualan_master: tambah pic_own_omzet & pic_commissionable_omzet
-- 100% additive & idempotent.
-- ============================================================================
BEGIN;

-- 1. Klasifikasi pergerakan stok di Master Produk
ALTER TABLE public.t_produk
    ADD COLUMN IF NOT EXISTS stock_classification VARCHAR(32) NOT NULL DEFAULT 'REGULAR';

CREATE INDEX IF NOT EXISTS idx_t_produk_stock_classification
    ON public.t_produk (stock_classification);

-- 2. Multi-target (Klasifikasi, Kategori, Produk Tertentu) pada t_discount_rules
ALTER TABLE public.t_discount_rules
    ADD COLUMN IF NOT EXISTS target_classifications JSONB NOT NULL DEFAULT '[]'::jsonb,
    ADD COLUMN IF NOT EXISTS target_categories JSONB NOT NULL DEFAULT '[]'::jsonb,
    ADD COLUMN IF NOT EXISTS target_product_codes JSONB NOT NULL DEFAULT '[]'::jsonb;

-- Backfill rule produk eksisting ke target_product_codes bila masih kosong
UPDATE public.t_discount_rules
SET target_product_codes = jsonb_build_array(BTRIM(target_id))
WHERE LOWER(COALESCE(applies_to, '')) = 'product'
  AND NULLIF(BTRIM(COALESCE(target_id, '')), '') IS NOT NULL
  AND (target_product_codes IS NULL OR jsonb_array_length(target_product_codes) = 0);

-- Backfill rule kategori eksisting ke target_categories bila masih kosong
UPDATE public.t_discount_rules
SET target_categories = jsonb_build_array(BTRIM(target_id))
WHERE LOWER(COALESCE(applies_to, '')) = 'category'
  AND NULLIF(BTRIM(COALESCE(target_id, '')), '') IS NOT NULL
  AND (target_categories IS NULL OR jsonb_array_length(target_categories) = 0);

-- Aturan Bisnis Baru: Diskon Karyawan 40% & 30% HANYA berlaku untuk produk klasifikasi REGULAR (di luar itu 0%)
UPDATE public.t_discount_rules
SET applies_to             = 'classification',
    target_id              = 'REGULAR',
    target_classifications = '["REGULAR"]'::jsonb
WHERE COALESCE(is_employee_only, FALSE) = TRUE
  AND LOWER(COALESCE(applies_to, 'all')) = 'all';

-- 3. Asal supplier / entitas tempat Sales PIC bernaung (mis. SMA, SEA, SDI, SDQ, SKI, DLC, MDN)
ALTER TABLE public.t_sales
    ADD COLUMN IF NOT EXISTS origin_supplier_code VARCHAR(30);

CREATE INDEX IF NOT EXISTS idx_t_sales_origin_supplier
    ON public.t_sales (origin_supplier_code)
    WHERE origin_supplier_code IS NOT NULL;

-- 4. Pemisahan snapshot Omzet Asal Sendiri vs Omzet Lintas-Supplier (berhak komisi) di t_penjualan_master
ALTER TABLE public.t_penjualan_master
    ADD COLUMN IF NOT EXISTS pic_own_omzet NUMERIC(18, 2) NOT NULL DEFAULT 0,
    ADD COLUMN IF NOT EXISTS pic_commissionable_omzet NUMERIC(18, 2) NOT NULL DEFAULT 0;

COMMIT;
