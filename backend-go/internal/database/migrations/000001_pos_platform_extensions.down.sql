-- +goose Down
DROP INDEX IF EXISTS public.idx_t_sesi_kasir_user_cabang_status;
DROP INDEX IF EXISTS public.idx_t_produk_kode_barcode;
DROP INDEX IF EXISTS public.uq_t_penjualan_master_idempotency_key;

DO $$
BEGIN
    IF EXISTS (
        SELECT 1
        FROM information_schema.columns
        WHERE table_schema = 'public'
          AND table_name = 't_penjualan_master'
          AND column_name = 'idempotency_key'
    ) THEN
        ALTER TABLE public.t_penjualan_master
            DROP COLUMN IF EXISTS idempotency_key;
    END IF;
END
$$;

DROP TABLE IF EXISTS public.t_api_idempotency;
