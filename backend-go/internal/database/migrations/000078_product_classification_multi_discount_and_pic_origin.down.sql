-- ============================================================================
-- Migration 000078 DOWN
-- ============================================================================
BEGIN;

ALTER TABLE public.t_penjualan_master
    DROP COLUMN IF EXISTS pic_commissionable_omzet,
    DROP COLUMN IF EXISTS pic_own_omzet;

DROP INDEX IF EXISTS idx_t_sales_origin_supplier;
ALTER TABLE public.t_sales
    DROP COLUMN IF EXISTS origin_supplier_code;

UPDATE public.t_discount_rules
SET applies_to = 'all', target_id = NULL
WHERE COALESCE(is_employee_only, FALSE) = TRUE
  AND LOWER(COALESCE(applies_to, '')) = 'classification'
  AND target_id = 'REGULAR';

ALTER TABLE public.t_discount_rules
    DROP COLUMN IF EXISTS target_product_codes,
    DROP COLUMN IF EXISTS target_categories,
    DROP COLUMN IF EXISTS target_classifications;

DROP INDEX IF EXISTS idx_t_produk_stock_classification;
ALTER TABLE public.t_produk
    DROP COLUMN IF EXISTS stock_classification;

COMMIT;
