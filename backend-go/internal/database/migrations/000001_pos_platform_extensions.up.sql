-- +goose Up
-- Minimal non-breaking extensions for SYSPro POS Web & Mobile migration.
-- Preserves all existing VB.NET core tables and columns.

-- 1. Durable idempotency log table for offline-resilient Mobile POS & double-submit protection.
CREATE TABLE IF NOT EXISTS public.t_api_idempotency (
    idempotency_key VARCHAR(128) PRIMARY KEY,
    method          VARCHAR(10)  NOT NULL,
    path            VARCHAR(255) NOT NULL,
    user_id         INTEGER      NOT NULL,
    status_code     INTEGER      NOT NULL,
    response_body   JSONB        NOT NULL,
    created_at      TIMESTAMPTZ  NOT NULL DEFAULT NOW(),
    expires_at      TIMESTAMPTZ  NOT NULL DEFAULT (NOW() + INTERVAL '24 hours')
);

CREATE INDEX IF NOT EXISTS idx_t_api_idempotency_expires_at
    ON public.t_api_idempotency (expires_at);

-- 2. Add idempotency_key to t_penjualan_master when the table exists (safe for Stage 1 & Stage 2).
DO $$
BEGIN
    IF EXISTS (
        SELECT 1
        FROM information_schema.tables
        WHERE table_schema = 'public'
          AND table_name = 't_penjualan_master'
    ) THEN
        ALTER TABLE public.t_penjualan_master
            ADD COLUMN IF NOT EXISTS idempotency_key VARCHAR(128);

        CREATE UNIQUE INDEX IF NOT EXISTS uq_t_penjualan_master_idempotency_key
            ON public.t_penjualan_master (idempotency_key)
            WHERE idempotency_key IS NOT NULL;
    END IF;
END
$$;

-- 3. Performance index for fast barcode lookup on t_produk (when present).
DO $$
BEGIN
    IF EXISTS (
        SELECT 1
        FROM information_schema.columns
        WHERE table_schema = 'public'
          AND table_name = 't_produk'
          AND column_name = 'kode_barcode'
    ) THEN
        CREATE INDEX IF NOT EXISTS idx_t_produk_kode_barcode
            ON public.t_produk (kode_barcode);
    END IF;
END
$$;

-- 4. Performance index for active cashier session lookup on t_sesi_kasir.
DO $$
BEGIN
    IF EXISTS (
        SELECT 1
        FROM information_schema.tables
        WHERE table_schema = 'public'
          AND table_name = 't_sesi_kasir'
    ) THEN
        CREATE INDEX IF NOT EXISTS idx_t_sesi_kasir_user_cabang_status
            ON public.t_sesi_kasir (user_id, kode_cabang, status_sesi);
    END IF;
END
$$;
