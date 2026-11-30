-- +goose Down
DROP TABLE IF EXISTS public.t_perjanjian;
DROP TABLE IF EXISTS public.t_jns_transaksi;
DROP TABLE IF EXISTS public.t_document_settings;
DROP INDEX IF EXISTS public.idx_produk_kode_barcode;

ALTER TABLE public.t_produk
    DROP COLUMN IF EXISTS nama_suplier,
    DROP COLUMN IF EXISTS kode_barcode;

ALTER TABLE public.t_org_outlet
    DROP COLUMN IF EXISTS use_sesi_kasir;
