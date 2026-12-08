-- Rollback Migration 000081
BEGIN;

DROP INDEX IF EXISTS public.idx_scm_stock_opname_item_opname_id;
DROP INDEX IF EXISTS public.idx_scm_stock_opname_tenant_wh_status;
DROP INDEX IF EXISTS public.idx_scm_daily_snap_tenant_date_wh;
DROP INDEX IF EXISTS public.idx_t_stok_histori_pameran_produk_tgl;
DROP INDEX IF EXISTS public.idx_t_stok_histori_tanggal;

DROP TABLE IF EXISTS public.t_scm_daily_stock_snapshot;

ALTER TABLE public.t_scm_stock_opname_item
    DROP COLUMN IF EXISTS counted_by,
    DROP COLUMN IF EXISTS counted_at,
    DROP COLUMN IF EXISTS is_counted,
    DROP COLUMN IF EXISTS satuan,
    DROP COLUMN IF EXISTS kode_suplier,
    DROP COLUMN IF EXISTS stock_classification,
    DROP COLUMN IF EXISTS category,
    DROP COLUMN IF EXISTS kode_barcode,
    DROP COLUMN IF EXISTS nama_produk;

ALTER TABLE public.t_scm_stock_opname
    DROP COLUMN IF EXISTS cancel_reason,
    DROP COLUMN IF EXISTS cancelled_at,
    DROP COLUMN IF EXISTS cancelled_by,
    DROP COLUMN IF EXISTS submitted_at,
    DROP COLUMN IF EXISTS submitted_by,
    DROP COLUMN IF EXISTS created_by,
    DROP COLUMN IF EXISTS shortage_value,
    DROP COLUMN IF EXISTS surplus_value,
    DROP COLUMN IF EXISTS total_shortage_qty,
    DROP COLUMN IF EXISTS total_surplus_qty,
    DROP COLUMN IF EXISTS total_matched,
    DROP COLUMN IF EXISTS total_counted,
    DROP COLUMN IF EXISTS filter_supplier,
    DROP COLUMN IF EXISTS filter_classification,
    DROP COLUMN IF EXISTS filter_category,
    DROP COLUMN IF EXISTS blind_count;

COMMIT;
