-- 000007_optimize_fk_indexes_functions.down.sql
DROP TRIGGER IF EXISTS trg_t_produk_touch_updated_at ON public.t_produk;
DROP TRIGGER IF EXISTS trg_t_penjualan_master_touch_updated_at ON public.t_penjualan_master;
DROP FUNCTION IF EXISTS public.fn_touch_updated_at();
DROP FUNCTION IF EXISTS public.fn_get_available_stock(VARCHAR, VARCHAR);
DROP FUNCTION IF EXISTS public.fn_normalize_phone_id(TEXT);
