-- 000038_perf_pg_trgm_and_covering_indexes.up.sql
-- Optimasi pencarian produk, stok lokasi, pelanggan/HRIS, dan evaluasi promo/diskon (PostgreSQL 11+)

BEGIN;

-- ============================================================================
-- 0. Prasyarat Ekstensi Trigram (mencegah error operator class gin_trgm_ops)
-- ============================================================================
CREATE EXTENSION IF NOT EXISTS pg_trgm WITH SCHEMA public;

-- ============================================================================
-- 1. Katalog Produk & Scan Barcode (public.t_produk)
-- ============================================================================
-- Pencarian teks bebas ILIKE '%...%' pada nama, kode SKU, barcode, dan ISBN
CREATE INDEX IF NOT EXISTS idx_produk_nama_trgm
    ON public.t_produk USING gin (nama_produk public.gin_trgm_ops);

CREATE INDEX IF NOT EXISTS idx_produk_kode_trgm
    ON public.t_produk USING gin (kode_produk public.gin_trgm_ops);

CREATE INDEX IF NOT EXISTS idx_produk_barcode_trgm
    ON public.t_produk USING gin (kode_barcode public.gin_trgm_ops);

CREATE INDEX IF NOT EXISTS idx_produk_isbn_trgm
    ON public.t_produk USING gin (kode_isbn public.gin_trgm_ops);

-- Covering Index untuk scan barcode ketat kasir (status_aktif = 'Y') -> Index-Only Scan
CREATE INDEX IF NOT EXISTS idx_produk_active_barcode_cover
    ON public.t_produk ((BTRIM(kode_barcode)))
    INCLUDE (kode_produk, nama_produk, harga, diskon, category)
    WHERE BTRIM(COALESCE(status_aktif, 'N')) = 'Y'
      AND kode_barcode IS NOT NULL
      AND BTRIM(kode_barcode) <> '';

-- Filter kategori & daftar produk aktif yang sargable (selaras LOWER/BTRIM di Go)
CREATE INDEX IF NOT EXISTS idx_produk_active_category_lower
    ON public.t_produk ((LOWER(COALESCE(category, ''))), nama_produk)
    WHERE BTRIM(COALESCE(status_aktif, 'N')) = 'Y';

-- Filter & laporan penjualan per supplier
CREATE INDEX IF NOT EXISTS idx_produk_kode_suplier
    ON public.t_produk (kode_suplier)
    WHERE kode_suplier IS NOT NULL AND BTRIM(kode_suplier) <> '';

-- ============================================================================
-- 2. Lookup Stok Lokasi & Fallback Stok Pameran (t_stok_lokasi, t_stok_pameran)
-- ============================================================================
DO $$
BEGIN
    IF to_regclass('public.t_stok_lokasi') IS NOT NULL THEN
        IF EXISTS (
            SELECT 1 FROM information_schema.columns
            WHERE table_schema = 'public' AND table_name = 't_stok_lokasi' AND column_name = 'rak_display'
        ) THEN
            EXECUTE '
                CREATE INDEX IF NOT EXISTS idx_stok_lokasi_produk_cabang_lower
                    ON public.t_stok_lokasi (kode_produk, LOWER(kode_cabang))
                    INCLUDE (qty_fisik, qty_booked, rak_display)
            ';
        ELSE
            EXECUTE '
                CREATE INDEX IF NOT EXISTS idx_stok_lokasi_produk_cabang_lower
                    ON public.t_stok_lokasi (kode_produk, LOWER(kode_cabang))
                    INCLUDE (qty_fisik, qty_booked)
            ';
        END IF;
    END IF;

    IF to_regclass('public.t_stok_pameran') IS NOT NULL THEN
        EXECUTE '
            CREATE INDEX IF NOT EXISTS idx_stok_pameran_kode_barang_qty
                ON public.t_stok_pameran (kode_barang)
                INCLUDE (jumlah)
        ';
    END IF;
END $$;

-- ============================================================================
-- 3. Pencarian Pelanggan, Member & Karyawan HRIS (t_customer, t_customer_membership)
-- ============================================================================
CREATE INDEX IF NOT EXISTS idx_customer_kode_lower
    ON public.t_customer ((LOWER(BTRIM(kode_customer))));

CREATE INDEX IF NOT EXISTS idx_customer_nama_sort
    ON public.t_customer (nama_customer, customer_id);

CREATE INDEX IF NOT EXISTS idx_customer_nama_trgm
    ON public.t_customer USING gin (nama_customer public.gin_trgm_ops);

CREATE INDEX IF NOT EXISTS idx_customer_kode_trgm
    ON public.t_customer USING gin (kode_customer public.gin_trgm_ops);

-- Pencarian No. HP/WA (08... / 628...) tahan tanda hubung/spasi
CREATE INDEX IF NOT EXISTS idx_customer_phone_digits_trgm
    ON public.t_customer USING gin (
        (REGEXP_REPLACE(COALESCE(telepon_customer, ''), '[^0-9]', '', 'g')) public.gin_trgm_ops
    );

CREATE INDEX IF NOT EXISTS idx_customer_active_flags
    ON public.t_customer (is_employee, is_member, nama_customer);

DO $$
BEGIN
    IF to_regclass('public.t_customer_membership') IS NOT NULL THEN
        EXECUTE '
            CREATE INDEX IF NOT EXISTS idx_customer_membership_active_cover
                ON public.t_customer_membership (customer_id)
                INCLUDE (membership_id, total_points, cashback_balance, total_spent)
                WHERE is_active IS TRUE
        ';
    END IF;
END $$;

-- ============================================================================
-- 4. Evaluasi Promo, Diskon Tier 2 & Event (t_promotion*, t_discount_rules, t_event*)
-- ============================================================================
-- Window promo aktif (mengecualikan promo nonaktif / soft-deleted)
CREATE INDEX IF NOT EXISTS idx_promotion_active_window
    ON public.t_promotion (promotion_id DESC, start_date, end_date)
    WHERE is_active IS TRUE AND is_deleted IS NOT TRUE;

-- Covering index target produk promo & relasi discount_id
CREATE INDEX IF NOT EXISTS idx_promo_products_prod_promo_desc
    ON public.t_promotion_products (product_id, promotion_id DESC)
    INCLUDE (discount_id);

-- Covering index benefit promo untuk promo_badge & repricing tanpa heap fetch
DO $$
BEGIN
    IF EXISTS (
        SELECT 1 FROM information_schema.columns
        WHERE table_schema = 'public' AND table_name = 't_promotion_benefits' AND column_name = 'discount_id'
    ) THEN
        EXECUTE '
            CREATE INDEX IF NOT EXISTS idx_promo_benefits_promo_cover
                ON public.t_promotion_benefits (promotion_id)
                INCLUDE (benefit_type, discount_id, discount_percentage, discount_fixed_amount, cashback_amount, bogo_product_id, min_purchase_amount, max_discount_amount)
        ';
    ELSE
        EXECUTE '
            CREATE INDEX IF NOT EXISTS idx_promo_benefits_promo_cover
                ON public.t_promotion_benefits (promotion_id)
                INCLUDE (benefit_type, discount_percentage, discount_fixed_amount, cashback_amount, bogo_product_id, min_purchase_amount, max_discount_amount)
        ';
    END IF;
END $$;

-- Assignment promo per lokasi (catatan skema: kolom kode_pameran menyimpan promotion_id)
CREATE INDEX IF NOT EXISTS idx_promo_assignment_promo_loc
    ON public.t_promotion_assignment (kode_pameran, LOWER(location_code));

-- Target pelanggan khusus promo
DO $$
BEGIN
    IF to_regclass('public.t_promotion_customers') IS NOT NULL THEN
        EXECUTE '
            CREATE INDEX IF NOT EXISTS idx_promo_customers_promo_cust
                ON public.t_promotion_customers (promotion_id, customer_id)
        ';
    END IF;

    IF to_regclass('public.t_discount_rules') IS NOT NULL THEN
        EXECUTE '
            CREATE INDEX IF NOT EXISTS idx_discount_rules_eval_active
                ON public.t_discount_rules (applies_to, priority, discount_id)
                WHERE is_active IS TRUE
        ';
    END IF;

    IF to_regclass('public.t_event_promotion') IS NOT NULL THEN
        EXECUTE '
            CREATE INDEX IF NOT EXISTS idx_event_promotion_promo_event
                ON public.t_event_promotion (promotion_id, event_id)
        ';
    END IF;
END $$;

-- ============================================================================
-- 5. Optimasi HOT Update (fillfactor = 90) untuk Tabel Tinggi Update
-- ============================================================================
ALTER TABLE public.t_produk SET (fillfactor = 90);
ALTER TABLE public.t_customer SET (fillfactor = 90);

DO $$
BEGIN
    IF to_regclass('public.t_stok_lokasi') IS NOT NULL THEN
        EXECUTE 'ALTER TABLE public.t_stok_lokasi SET (fillfactor = 90)';
    END IF;
    IF to_regclass('public.t_sesi_kasir') IS NOT NULL THEN
        EXECUTE 'ALTER TABLE public.t_sesi_kasir SET (fillfactor = 90)';
    END IF;
    IF to_regclass('public.t_user_sessions') IS NOT NULL THEN
        EXECUTE 'ALTER TABLE public.t_user_sessions SET (fillfactor = 90)';
    END IF;
END $$;

-- ============================================================================
-- 6. Segarkan Statistik Query Planner PostgreSQL
-- ============================================================================
ANALYZE public.t_produk;
ANALYZE public.t_customer;
ANALYZE public.t_promotion;
ANALYZE public.t_promotion_products;
ANALYZE public.t_promotion_benefits;
ANALYZE public.t_promotion_assignment;

DO $$
BEGIN
    IF to_regclass('public.t_stok_lokasi') IS NOT NULL THEN EXECUTE 'ANALYZE public.t_stok_lokasi'; END IF;
    IF to_regclass('public.t_stok_pameran') IS NOT NULL THEN EXECUTE 'ANALYZE public.t_stok_pameran'; END IF;
    IF to_regclass('public.t_customer_membership') IS NOT NULL THEN EXECUTE 'ANALYZE public.t_customer_membership'; END IF;
    IF to_regclass('public.t_promotion_customers') IS NOT NULL THEN EXECUTE 'ANALYZE public.t_promotion_customers'; END IF;
    IF to_regclass('public.t_discount_rules') IS NOT NULL THEN EXECUTE 'ANALYZE public.t_discount_rules'; END IF;
    IF to_regclass('public.t_event_promotion') IS NOT NULL THEN EXECUTE 'ANALYZE public.t_event_promotion'; END IF;
END $$;

COMMIT;