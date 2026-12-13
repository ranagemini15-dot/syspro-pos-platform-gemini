-- 000098_accounting_product_line.down.sql
BEGIN;

DROP INDEX IF EXISTS public.idx_produk_product_line;
ALTER TABLE public.t_produk DROP COLUMN IF EXISTS product_line_code;
ALTER TABLE public.t_penjualan_detail DROP COLUMN IF EXISTS product_line_code;

DO $$
BEGIN
    IF to_regclass('public.t_scm_goods_receipt_item') IS NOT NULL THEN
        ALTER TABLE public.t_scm_goods_receipt_item DROP COLUMN IF EXISTS product_line_code;
    END IF;
    IF to_regclass('public.t_goods_issue_detail') IS NOT NULL THEN
        ALTER TABLE public.t_goods_issue_detail DROP COLUMN IF EXISTS product_line_code;
    END IF;
END $$;

DROP TABLE IF EXISTS public.t_acc_product_line_account;
DROP TABLE IF EXISTS public.t_acc_product_line;

COMMIT;