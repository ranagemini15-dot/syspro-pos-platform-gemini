-- 000038_perf_pg_trgm_and_covering_indexes.down.sql
-- Rollback indeks performa (ekstensi pg_trgm dipertahankan agar tidak memutus objek lain)

BEGIN;

DROP INDEX IF EXISTS public.idx_produk_nama_trgm;
DROP INDEX IF EXISTS public.idx_produk_kode_trgm;
DROP INDEX IF EXISTS public.idx_produk_barcode_trgm;
DROP INDEX IF EXISTS public.idx_produk_isbn_trgm;
DROP INDEX IF EXISTS public.idx_produk_active_barcode_cover;
DROP INDEX IF EXISTS public.idx_produk_active_category_lower;
DROP INDEX IF EXISTS public.idx_produk_kode_suplier;

DROP INDEX IF EXISTS public.idx_stok_lokasi_produk_cabang_lower;
DROP INDEX IF EXISTS public.idx_stok_pameran_kode_barang_qty;

DROP INDEX IF EXISTS public.idx_customer_kode_lower;
DROP INDEX IF EXISTS public.idx_customer_nama_sort;
DROP INDEX IF EXISTS public.idx_customer_nama_trgm;
DROP INDEX IF EXISTS public.idx_customer_kode_trgm;
DROP INDEX IF EXISTS public.idx_customer_phone_digits_trgm;
DROP INDEX IF EXISTS public.idx_customer_active_flags;
DROP INDEX IF EXISTS public.idx_customer_membership_active_cover;

DROP INDEX IF EXISTS public.idx_promotion_active_window;
DROP INDEX IF EXISTS public.idx_promo_products_prod_promo_desc;
DROP INDEX IF EXISTS public.idx_promo_benefits_promo_cover;
DROP INDEX IF EXISTS public.idx_promo_assignment_promo_loc;
DROP INDEX IF EXISTS public.idx_promo_customers_promo_cust;
DROP INDEX IF EXISTS public.idx_discount_rules_eval_active;
DROP INDEX IF EXISTS public.idx_event_promotion_promo_event;

ALTER TABLE public.t_produk RESET (fillfactor);
ALTER TABLE public.t_customer RESET (fillfactor);

DO $$
BEGIN
    IF to_regclass('public.t_stok_lokasi') IS NOT NULL THEN
        EXECUTE 'ALTER TABLE public.t_stok_lokasi RESET (fillfactor)';
    END IF;
    IF to_regclass('public.t_sesi_kasir') IS NOT NULL THEN
        EXECUTE 'ALTER TABLE public.t_sesi_kasir RESET (fillfactor)';
    END IF;
    IF to_regclass('public.t_user_sessions') IS NOT NULL THEN
        EXECUTE 'ALTER TABLE public.t_user_sessions RESET (fillfactor)';
    END IF;
END $$;

COMMIT;