-- ============================================================================
-- Migration 000073: Schema Parity (DEV <-> PROD) — Kolom, Primary Key,
-- Foreign Key & Index Integritas yang tertinggal dari migrasi awal.
-- 100% additive & idempotent.
-- ============================================================================
BEGIN;

-- 1. Kolom t_customer.entity_id (BIGINT)
ALTER TABLE public.t_customer
    ADD COLUMN IF NOT EXISTS entity_id BIGINT;

-- 2. Primary Key yang belum terpasang pada tabel legacy (aman jika belum ada PK & tidak ada duplikat)
DO $$
BEGIN
    IF NOT EXISTS (
        SELECT 1 FROM pg_constraint
        WHERE conrelid = 'public.t_sesi_kasir'::regclass AND contype = 'p'
    ) THEN
        IF NOT EXISTS (
            SELECT id_sesi FROM public.t_sesi_kasir
            WHERE id_sesi IS NULL
            UNION ALL
            SELECT id_sesi FROM public.t_sesi_kasir GROUP BY id_sesi HAVING COUNT(*) > 1
        ) THEN
            ALTER TABLE public.t_sesi_kasir ADD CONSTRAINT t_sesi_kasir_pkey PRIMARY KEY (id_sesi);
        END IF;
    END IF;

    IF NOT EXISTS (
        SELECT 1 FROM pg_constraint
        WHERE conrelid = 'public.t_user_scope'::regclass AND contype = 'p'
    ) THEN
        IF NOT EXISTS (
            SELECT scope_id FROM public.t_user_scope
            WHERE scope_id IS NULL
            UNION ALL
            SELECT scope_id FROM public.t_user_scope GROUP BY scope_id HAVING COUNT(*) > 1
        ) THEN
            ALTER TABLE public.t_user_scope ADD CONSTRAINT t_user_scope_pkey PRIMARY KEY (scope_id);
        END IF;
    END IF;
END $$;

-- 3. Unique & Foreign Key constraints integritas (NOT VALID jika ada data historis)
DO $$
BEGIN
    -- Deduplikasi aman t_event_promotion sebelum tambah UNIQUE (event_id, promotion_id)
    DELETE FROM public.t_event_promotion a
    USING public.t_event_promotion b
    WHERE a.ctid < b.ctid
      AND a.event_id = b.event_id
      AND a.promotion_id = b.promotion_id;

    IF NOT EXISTS (
        SELECT 1 FROM pg_constraint
        WHERE conrelid = 'public.t_event_promotion'::regclass AND conname = 'uq_event_promotion_pair'
    ) THEN
        ALTER TABLE public.t_event_promotion
            ADD CONSTRAINT uq_event_promotion_pair UNIQUE (event_id, promotion_id);
    END IF;

    IF NOT EXISTS (
        SELECT 1 FROM pg_constraint
        WHERE conrelid = 'public.t_event_promotion'::regclass AND conname = 'fk_event_promo_event'
    ) THEN
        ALTER TABLE public.t_event_promotion
            ADD CONSTRAINT fk_event_promo_event
            FOREIGN KEY (event_id) REFERENCES public.t_event(event_id)
            ON UPDATE CASCADE ON DELETE CASCADE NOT VALID;
    END IF;

    IF NOT EXISTS (
        SELECT 1 FROM pg_constraint
        WHERE conrelid = 'public.t_promotion'::regclass AND conname = 'fk_promotion_type'
    ) THEN
        ALTER TABLE public.t_promotion
            ADD CONSTRAINT fk_promotion_type
            FOREIGN KEY (promotion_type_id) REFERENCES public.t_promotion_type(promotion_type_id)
            ON UPDATE CASCADE NOT VALID;
    END IF;

    IF NOT EXISTS (
        SELECT 1 FROM pg_constraint
        WHERE conrelid = 'public.t_penjualan_detail'::regclass AND conname = 'fk_penjualan_detail_master'
    ) THEN
        ALTER TABLE public.t_penjualan_detail
            ADD CONSTRAINT fk_penjualan_detail_master
            FOREIGN KEY (kode_penjualan) REFERENCES public.t_penjualan_master(kode_penjualan)
            ON DELETE CASCADE NOT VALID;
    END IF;
END $$;

-- 4. Index pencarian cepat pada t_customer, t_event, & t_user_sessions
CREATE INDEX IF NOT EXISTS idx_customer_phone ON public.t_customer (telepon_customer);
CREATE INDEX IF NOT EXISTS idx_customer_nama_lower ON public.t_customer (LOWER(nama_customer));
CREATE INDEX IF NOT EXISTS idx_customer_flags ON public.t_customer (is_member, is_employee);
CREATE INDEX IF NOT EXISTS idx_t_event_active_schedule ON public.t_event (event_start_date, event_end_date) WHERE COALESCE(is_active, TRUE) = TRUE;
CREATE INDEX IF NOT EXISTS idx_user_sessions_user_active ON public.t_user_sessions (user_id, status) WHERE status = 'ACTIVE';

-- Unique index kode_customer (hanya dibuat jika data bersih tanpa duplikat)
DO $$
BEGIN
    IF NOT EXISTS (SELECT 1 FROM pg_indexes WHERE schemaname = 'public' AND indexname = 'uq_t_customer_kode_customer') THEN
        IF NOT EXISTS (
            SELECT kode_customer FROM public.t_customer
            WHERE kode_customer IS NOT NULL
            GROUP BY kode_customer HAVING COUNT(*) > 1
        ) THEN
            CREATE UNIQUE INDEX uq_t_customer_kode_customer ON public.t_customer (kode_customer);
        END IF;
    END IF;

    IF NOT EXISTS (SELECT 1 FROM pg_indexes WHERE schemaname = 'public' AND indexname = 'uq_t_customer_kode_lower') THEN
        IF NOT EXISTS (
            SELECT LOWER(BTRIM(kode_customer)) FROM public.t_customer
            WHERE kode_customer IS NOT NULL
            GROUP BY LOWER(BTRIM(kode_customer)) HAVING COUNT(*) > 1
        ) THEN
            CREATE UNIQUE INDEX uq_t_customer_kode_lower ON public.t_customer ((LOWER(BTRIM(kode_customer))));
        END IF;
    END IF;
END $$;

COMMIT;
