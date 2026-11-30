-- 000007_optimize_fk_indexes_functions.up.sql
-- Additive, idempotent database optimization:
-- 1. Optimization audit/link columns (id_sesi, created_at, updated_at)
-- 2. Unique indexes on natural/surrogate keys so Foreign Keys can bind cleanly
-- 3. Validated Foreign Keys across Org, RBAC, CRM, Sales, Promotions, & Inventory
-- 4. High-impact B-Tree performance indexes for POS scan, CRM lookup, & Backoffice reports
-- 5. PostgreSQL helper functions (fn_normalize_phone_id, fn_get_available_stock, fn_touch_updated_at)

-- ============================================================
-- 1. OPTIMIZATION COLUMNS
-- ============================================================
ALTER TABLE public.t_penjualan_master
    ADD COLUMN IF NOT EXISTS id_sesi BIGINT,
    ADD COLUMN IF NOT EXISTS created_at TIMESTAMPTZ DEFAULT NOW(),
    ADD COLUMN IF NOT EXISTS updated_at TIMESTAMPTZ DEFAULT NOW();

ALTER TABLE public.t_arus_kas
    ADD COLUMN IF NOT EXISTS id_sesi BIGINT,
    ADD COLUMN IF NOT EXISTS created_at TIMESTAMPTZ DEFAULT NOW();

ALTER TABLE public.t_produk
    ADD COLUMN IF NOT EXISTS updated_at TIMESTAMPTZ DEFAULT NOW();

-- ============================================================
-- 2. UNIQUE INDEXES FOR PRIMARY/BUSINESS KEYS (Safe & Idempotent)
-- ============================================================
CREATE UNIQUE INDEX IF NOT EXISTS uq_t_produk_kode_produk ON public.t_produk (kode_produk);
CREATE UNIQUE INDEX IF NOT EXISTS uq_t_customer_kode_customer ON public.t_customer (kode_customer);
CREATE UNIQUE INDEX IF NOT EXISTS uq_t_penjualan_master_kode ON public.t_penjualan_master (kode_penjualan);
CREATE UNIQUE INDEX IF NOT EXISTS uq_t_user_user_id ON public.t_user (user_id);
CREATE UNIQUE INDEX IF NOT EXISTS uq_t_user_role_role_id ON public.t_user_role (role_id);
CREATE UNIQUE INDEX IF NOT EXISTS uq_t_menu_menu_id ON public.t_menu (menu_id);
CREATE UNIQUE INDEX IF NOT EXISTS uq_t_org_tenant_id ON public.t_org_tenant (tenant_id);
CREATE UNIQUE INDEX IF NOT EXISTS uq_t_org_entity_id ON public.t_org_entity (entity_id);
CREATE UNIQUE INDEX IF NOT EXISTS uq_t_org_branch_id ON public.t_org_branch (branch_id);
CREATE UNIQUE INDEX IF NOT EXISTS uq_t_org_outlet_id ON public.t_org_outlet (outlet_id);
CREATE UNIQUE INDEX IF NOT EXISTS uq_t_membership_id ON public.t_membership (membership_id);
CREATE UNIQUE INDEX IF NOT EXISTS uq_t_promotion_id ON public.t_promotion (promotion_id);
CREATE UNIQUE INDEX IF NOT EXISTS uq_t_promotion_type_id ON public.t_promotion_type (promotion_type_id);
CREATE UNIQUE INDEX IF NOT EXISTS uq_t_event_kode_event ON public.t_event (kode_event);
CREATE UNIQUE INDEX IF NOT EXISTS uq_t_sesi_kasir_id ON public.t_sesi_kasir (id_sesi);
CREATE UNIQUE INDEX IF NOT EXISTS uq_t_bank_id ON public.t_bank (bank_id);
CREATE UNIQUE INDEX IF NOT EXISTS uq_t_pay_methode_id ON public.t_pay_methode (id_payment);
CREATE UNIQUE INDEX IF NOT EXISTS uq_t_sales_id ON public.t_sales (sales_id);
CREATE UNIQUE INDEX IF NOT EXISTS uq_t_pameran_kode ON public.t_pameran (kode_pameran);
CREATE UNIQUE INDEX IF NOT EXISTS uq_t_suplier_kode ON public.t_suplier (kode_suplier);
CREATE UNIQUE INDEX IF NOT EXISTS uq_t_stok_lokasi_cabang_produk ON public.t_stok_lokasi (kode_cabang, kode_produk);
CREATE UNIQUE INDEX IF NOT EXISTS uq_t_retur_master_nomor ON public.t_retur_master (nomor_retur);
CREATE UNIQUE INDEX IF NOT EXISTS uq_t_pembelian_faktur ON public.t_pembelian (no_faktur_beli);
CREATE UNIQUE INDEX IF NOT EXISTS uq_t_terminal_code ON public.t_terminal (terminal_code);

-- ============================================================
-- 3. FOREIGN KEYS (Idempotent helper)
-- ============================================================
DO $$
DECLARE
    fk_sql TEXT;
    fk_defs TEXT[][] := ARRAY[
        ARRAY['fk_org_entity_tenant',        'public.t_org_entity',          'FOREIGN KEY (tenant_id) REFERENCES public.t_org_tenant(tenant_id) ON UPDATE CASCADE'],
        ARRAY['fk_org_branch_entity',        'public.t_org_branch',          'FOREIGN KEY (entity_id) REFERENCES public.t_org_entity(entity_id) ON UPDATE CASCADE'],
        ARRAY['fk_org_outlet_branch',        'public.t_org_outlet',          'FOREIGN KEY (branch_id) REFERENCES public.t_org_branch(branch_id) ON UPDATE CASCADE'],
        ARRAY['fk_terminal_outlet',          'public.t_terminal',            'FOREIGN KEY (outlet_id) REFERENCES public.t_org_outlet(outlet_id) ON UPDATE CASCADE'],
        ARRAY['fk_rma_role',                 'public.t_role_menu_access',    'FOREIGN KEY (role_id) REFERENCES public.t_user_role(role_id) ON DELETE CASCADE'],
        ARRAY['fk_rma_menu',                 'public.t_role_menu_access',    'FOREIGN KEY (menu_id) REFERENCES public.t_menu(menu_id) ON DELETE CASCADE'],
        ARRAY['fk_cust_membership_tier',     'public.t_customer_membership', 'FOREIGN KEY (membership_id) REFERENCES public.t_membership(membership_id) ON UPDATE CASCADE'],
        ARRAY['fk_penjualan_detail_master',  'public.t_penjualan_detail',    'FOREIGN KEY (kode_penjualan) REFERENCES public.t_penjualan_master(kode_penjualan) ON DELETE CASCADE'],
        ARRAY['fk_payment_master',           'public.t_payment',             'FOREIGN KEY (kode_penjualan) REFERENCES public.t_penjualan_master(kode_penjualan) ON DELETE CASCADE'],
        ARRAY['fk_promotion_type',           'public.t_promotion',           'FOREIGN KEY (promotion_type_id) REFERENCES public.t_promotion_type(promotion_type_id) ON UPDATE CASCADE'],
        ARRAY['fk_promo_benefits_promo',     'public.t_promotion_benefits',  'FOREIGN KEY (promotion_id) REFERENCES public.t_promotion(promotion_id) ON DELETE CASCADE'],
        ARRAY['fk_promo_products_promo',     'public.t_promotion_products',  'FOREIGN KEY (promotion_id) REFERENCES public.t_promotion(promotion_id) ON DELETE CASCADE'],
        ARRAY['fk_promo_customers_promo',    'public.t_promotion_customers', 'FOREIGN KEY (promotion_id) REFERENCES public.t_promotion(promotion_id) ON DELETE CASCADE'],
        ARRAY['fk_promo_assign_promo',       'public.t_promotion_assignment','FOREIGN KEY (kode_pameran) REFERENCES public.t_promotion(promotion_id) ON DELETE CASCADE'],
        ARRAY['fk_event_promo_promo',        'public.t_event_promotion',     'FOREIGN KEY (promotion_id) REFERENCES public.t_promotion(promotion_id) ON DELETE CASCADE'],
        ARRAY['fk_retur_detail_master',      'public.t_retur_detail',        'FOREIGN KEY (nomor_retur) REFERENCES public.t_retur_master(nomor_retur) ON DELETE CASCADE'],
        ARRAY['fk_pembelian_detail_master',  'public.t_pembelian_detail',    'FOREIGN KEY (no_faktur_beli) REFERENCES public.t_pembelian(no_faktur_beli) ON DELETE CASCADE'],
        ARRAY['fk_stok_lokasi_produk',       'public.t_stok_lokasi',         'FOREIGN KEY (kode_produk) REFERENCES public.t_produk(kode_produk) ON UPDATE CASCADE'],
        ARRAY['fk_stok_pameran_produk',      'public.t_stok_pameran',        'FOREIGN KEY (kode_barang) REFERENCES public.t_produk(kode_produk) ON UPDATE CASCADE']
    ];
    i INT;
    tbl_name TEXT;
BEGIN
    FOR i IN 1 .. array_length(fk_defs, 1) LOOP
        tbl_name := split_part(fk_defs[i][2], '.', 2);
        IF NOT EXISTS (
            SELECT 1 FROM pg_constraint c
            JOIN pg_class cl ON cl.oid = c.conrelid
            JOIN pg_namespace ns ON ns.oid = cl.relnamespace
            WHERE ns.nspname = 'public' AND cl.relname = tbl_name AND c.conname = fk_defs[i][1]
        ) THEN
            fk_sql := format('ALTER TABLE %s ADD CONSTRAINT %I %s NOT VALID', fk_defs[i][2], fk_defs[i][1], fk_defs[i][3]);
            EXECUTE fk_sql;
            BEGIN
                EXECUTE format('ALTER TABLE %s VALIDATE CONSTRAINT %I', fk_defs[i][2], fk_defs[i][1]);
            EXCEPTION WHEN foreign_key_violation THEN
                -- Legacy orphan rows exist; constraint remains active (NOT VALID) for all new writes.
                NULL;
            END;
        END IF;
    END LOOP;
END $$;

-- ============================================================
-- 4. PERFORMANCE INDEXES
-- ============================================================
CREATE INDEX IF NOT EXISTS idx_produk_aktif_nama ON public.t_produk (status_aktif, nama_produk);
CREATE INDEX IF NOT EXISTS idx_produk_barcode_trim ON public.t_produk (BTRIM(COALESCE(kode_barcode, '')));
CREATE INDEX IF NOT EXISTS idx_produk_category ON public.t_produk (category);

CREATE INDEX IF NOT EXISTS idx_customer_phone ON public.t_customer (telepon_customer);
CREATE INDEX IF NOT EXISTS idx_customer_nama_lower ON public.t_customer (LOWER(nama_customer));
CREATE INDEX IF NOT EXISTS idx_customer_flags ON public.t_customer (is_member, is_employee);

CREATE INDEX IF NOT EXISTS idx_penjualan_master_date_status ON public.t_penjualan_master (tanggal, status, kode_pameran);
CREATE INDEX IF NOT EXISTS idx_penjualan_master_waktu ON public.t_penjualan_master (waktu DESC);
CREATE INDEX IF NOT EXISTS idx_penjualan_master_cust ON public.t_penjualan_master (cust_kode);
CREATE INDEX IF NOT EXISTS idx_penjualan_master_event ON public.t_penjualan_master (event_code);
CREATE INDEX IF NOT EXISTS idx_penjualan_detail_kode ON public.t_penjualan_detail (kode_penjualan);
CREATE INDEX IF NOT EXISTS idx_penjualan_detail_produk ON public.t_penjualan_detail (kode_produk);

CREATE INDEX IF NOT EXISTS idx_payment_kode_penjualan ON public.t_payment (kode_penjualan);
CREATE INDEX IF NOT EXISTS idx_payment_method_status ON public.t_payment (payment_method, payment_status);

CREATE INDEX IF NOT EXISTS idx_event_end_date_status ON public.t_event (event_end_date, event_status);
CREATE INDEX IF NOT EXISTS idx_promotion_active_dates ON public.t_promotion (is_active, is_deleted, start_date, end_date);
CREATE INDEX IF NOT EXISTS idx_stok_histori_produk_tgl ON public.t_stok_histori (kode_produk, tanggal DESC);
CREATE INDEX IF NOT EXISTS idx_stok_histori_pameran_tgl ON public.t_stok_histori (kode_pameran, tanggal DESC);
CREATE INDEX IF NOT EXISTS idx_arus_kas_cabang_ref ON public.t_arus_kas (kode_cabang, no_referensi, tanggal DESC);

-- ============================================================
-- 5. POSTGRESQL HELPER FUNCTIONS & TRIGGERS
-- ============================================================
CREATE OR REPLACE FUNCTION public.fn_normalize_phone_id(raw_phone TEXT)
RETURNS TEXT
LANGUAGE plpgsql
IMMUTABLE
AS $$
DECLARE
    digits TEXT;
BEGIN
    digits := REGEXP_REPLACE(COALESCE(raw_phone, ''), '[^0-9]', '', 'g');
    IF digits = '' THEN
        RETURN '';
    ELSIF digits LIKE '08%' THEN
        RETURN '62' || SUBSTRING(digits FROM 2);
    ELSIF digits LIKE '8%' THEN
        RETURN '62' || digits;
    END IF;
    RETURN digits;
END;
$$;

CREATE OR REPLACE FUNCTION public.fn_get_available_stock(p_kode_produk VARCHAR, p_kode_cabang VARCHAR DEFAULT '')
RETURNS NUMERIC
LANGUAGE plpgsql
STABLE
AS $$
DECLARE
    v_qty NUMERIC;
BEGIN
    IF COALESCE(BTRIM(p_kode_cabang), '') <> '' THEN
        SELECT (COALESCE(qty_fisik, 0) - COALESCE(qty_booked, 0))::numeric
        INTO v_qty
        FROM public.t_stok_lokasi
        WHERE kode_produk = p_kode_produk AND LOWER(kode_cabang) = LOWER(p_kode_cabang)
        LIMIT 1;
        IF v_qty IS NOT NULL THEN
            RETURN v_qty;
        END IF;
    END IF;

    SELECT COALESCE(SUM(COALESCE(jumlah, 0)), 0)::numeric
    INTO v_qty
    FROM public.t_stok_pameran
    WHERE kode_barang = p_kode_produk
      AND (COALESCE(BTRIM(p_kode_cabang), '') = '' OR LOWER(COALESCE(kode_pameran, '')) = LOWER(p_kode_cabang));

    RETURN COALESCE(v_qty, 0);
END;
$$;

CREATE OR REPLACE FUNCTION public.fn_touch_updated_at()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
BEGIN
    NEW.updated_at := NOW();
    RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_t_produk_touch_updated_at ON public.t_produk;
CREATE TRIGGER trg_t_produk_touch_updated_at
    BEFORE UPDATE ON public.t_produk
    FOR EACH ROW EXECUTE FUNCTION public.fn_touch_updated_at();

DROP TRIGGER IF EXISTS trg_t_penjualan_master_touch_updated_at ON public.t_penjualan_master;
CREATE TRIGGER trg_t_penjualan_master_touch_updated_at
    BEFORE UPDATE ON public.t_penjualan_master
    FOR EACH ROW EXECUTE FUNCTION public.fn_touch_updated_at();
