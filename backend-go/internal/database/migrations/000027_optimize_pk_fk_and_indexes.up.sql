BEGIN;

-- =============================================================================
-- 000027_optimize_pk_fk_and_indexes.up.sql
-- Additive, idempotent database PK/FK/Index optimization:
-- 1. Add missing PRIMARY KEYs on all legacy tables without PK (0 NO-PK tables)
-- 2. Drop 16 duplicate/conflicting Foreign Key constraints
-- 3. Add missing core Foreign Keys (t_user_scope, discount log, bundling, etc.)
--    and validate fk_t_produk_suplier
-- 4. Add covering B-Tree indexes for unindexed active FKs & multi-tenant tenant_id
-- =============================================================================

-- -----------------------------------------------------------------------------
-- 1. PRIMARY KEYS FOR TABLES WITHOUT PRIMARY KEY
-- -----------------------------------------------------------------------------
DO $$
DECLARE
    pk_defs TEXT[][] := ARRAY[
        ARRAY['t_app_config',       't_app_config_pkey',       'config_key'],
        ARRAY['t_app_version',      't_app_version_pkey',      'id'],
        ARRAY['t_activity_log',     't_activity_log_pkey',     'id'],
        ARRAY['t_audit_log',        't_audit_log_pkey',        'log_id'],
        ARRAY['t_area',             't_area_pkey',             'area_id'],
        ARRAY['t_sales_type',       't_sales_type_pkey',       'kode_sales_type'],
        ARRAY['t_arus_kas',         't_arus_kas_pkey',         'id_arus'],
        ARRAY['t_pembelian_detail', 't_pembelian_detail_pkey', 'id_detail'],
        ARRAY['t_broadcast_msg',    't_broadcast_msg_pkey',    'id'],
        ARRAY['t_user_config',      't_user_config_pkey',      'user_id, config_key'],
        ARRAY['t_stok_pameran',     't_stok_pameran_pkey',     'kode_pameran, kode_barang']
    ];
    i INT;
    tbl TEXT;
    cname TEXT;
    cols TEXT;
BEGIN
    FOR i IN 1 .. array_length(pk_defs, 1) LOOP
        tbl := pk_defs[i][1];
        cname := pk_defs[i][2];
        cols := pk_defs[i][3];
        IF EXISTS (
            SELECT 1 FROM pg_class c
            JOIN pg_namespace n ON n.oid = c.relnamespace
            WHERE n.nspname = 'public' AND c.relname = tbl AND c.relkind = 'r'
        ) AND NOT EXISTS (
            SELECT 1 FROM pg_constraint con
            JOIN pg_class c ON c.oid = con.conrelid
            JOIN pg_namespace n ON n.oid = c.relnamespace
            WHERE n.nspname = 'public' AND c.relname = tbl AND con.contype = 'p'
        ) THEN
            EXECUTE format('ALTER TABLE public.%I ADD CONSTRAINT %I PRIMARY KEY (%s)', tbl, cname, cols);
        END IF;
    END LOOP;
END $$;

-- Additive surrogate BIGSERIAL PRIMARY KEYs for line-item & legacy detail tables
-- (Safe for auto-split promo lines with duplicate kode_produk per invoice)
DO $$
DECLARE
    surrogate_defs TEXT[][] := ARRAY[
        ARRAY['t_penjualan_detail',  'detail_id',    't_penjualan_detail_pkey'],
        ARRAY['t_so_detail',         'detail_id',    't_so_detail_pkey'],
        ARRAY['t_paket_detail',      'detail_id',    't_paket_detail_pkey'],
        ARRAY['t_retur_detail',      'detail_id',    't_retur_detail_pkey'],
        ARRAY['t_pindah_in_detail',  'detail_id',    't_pindah_in_detail_pkey'],
        ARRAY['t_pindah_out_detail', 'detail_id',    't_pindah_out_detail_pkey'],
        ARRAY['t_asmb',              'asmb_pk_id',   't_asmb_pkey'],
        ARRAY['t_asmbd_detail',      'detail_id',    't_asmbd_detail_pkey'],
        ARRAY['t_user_data',         'user_data_id', 't_user_data_pkey']
    ];
    i INT;
    tbl TEXT;
    col TEXT;
    cname TEXT;
BEGIN
    FOR i IN 1 .. array_length(surrogate_defs, 1) LOOP
        tbl := surrogate_defs[i][1];
        col := surrogate_defs[i][2];
        cname := surrogate_defs[i][3];
        IF EXISTS (
            SELECT 1 FROM pg_class c
            JOIN pg_namespace n ON n.oid = c.relnamespace
            WHERE n.nspname = 'public' AND c.relname = tbl AND c.relkind = 'r'
        ) AND NOT EXISTS (
            SELECT 1 FROM pg_constraint con
            JOIN pg_class c ON c.oid = con.conrelid
            JOIN pg_namespace n ON n.oid = c.relnamespace
            WHERE n.nspname = 'public' AND c.relname = tbl AND con.contype = 'p'
        ) THEN
            EXECUTE format('ALTER TABLE public.%I ADD COLUMN IF NOT EXISTS %I BIGSERIAL', tbl, col);
            EXECUTE format('ALTER TABLE public.%I ADD CONSTRAINT %I PRIMARY KEY (%I)', tbl, cname, col);
        END IF;
    END LOOP;
END $$;

-- -----------------------------------------------------------------------------
-- 2. REMOVE DUPLICATE / CONFLICTING FOREIGN KEYS
-- -----------------------------------------------------------------------------
ALTER TABLE public.t_bank                  DROP CONSTRAINT IF EXISTS bank_mstr_bank_code_fkey;
ALTER TABLE public.t_cashier_closing_shift DROP CONSTRAINT IF EXISTS t_closing_shift_pameran_id_fkey;
ALTER TABLE public.t_cashier_closing_shift DROP CONSTRAINT IF EXISTS t_closing_shift_shift_id_fkey;
ALTER TABLE public.t_cashier_open_shift    DROP CONSTRAINT IF EXISTS t_open_shift_pameran_id_fkey;
ALTER TABLE public.t_cashier_open_shift    DROP CONSTRAINT IF EXISTS t_open_shift_shift_id_fkey;
ALTER TABLE public.t_customer_membership   DROP CONSTRAINT IF EXISTS t_customer_membership_fk;
ALTER TABLE public.t_org_branch            DROP CONSTRAINT IF EXISTS t_branch_entity_id_fkey;
ALTER TABLE public.t_org_outlet            DROP CONSTRAINT IF EXISTS t_outlet_branch_id_fkey;
ALTER TABLE public.t_payment               DROP CONSTRAINT IF EXISTS fk_payment_penjualan;
ALTER TABLE public.t_promotion_assignment  DROP CONSTRAINT IF EXISTS fk_promo_assign;
ALTER TABLE public.t_promotion_customers   DROP CONSTRAINT IF EXISTS t_promotion_customers_promotion_fk;
ALTER TABLE public.t_promotion_products    DROP CONSTRAINT IF EXISTS t_promotion_products_promotion_fk;
ALTER TABLE public.t_retur_detail          DROP CONSTRAINT IF EXISTS t_retur_detail_fk;
ALTER TABLE public.t_role_menu_access      DROP CONSTRAINT IF EXISTS fk_role_menu_access_menu;
ALTER TABLE public.t_role_menu_access      DROP CONSTRAINT IF EXISTS fk_role_menu_access_role;
ALTER TABLE public.t_stok_pameran          DROP CONSTRAINT IF EXISTS t_stok_pameran_fk1;

-- -----------------------------------------------------------------------------
-- 3. ADD MISSING CORE FOREIGN KEYS & VALIDATE SAFE EXISTING FKS
-- -----------------------------------------------------------------------------
DO $$
DECLARE
    fk_defs TEXT[][] := ARRAY[
        -- Core RBAC & Multi-Tenant User Scope (NullMeansAll hierarchy)
        ARRAY['fk_user_scope_user',         't_user_scope',             'FOREIGN KEY (user_id) REFERENCES public.t_user(user_id) ON DELETE CASCADE'],
        ARRAY['fk_user_scope_role',         't_user_scope',             'FOREIGN KEY (role_id) REFERENCES public.t_user_role(role_id) ON UPDATE CASCADE'],
        ARRAY['fk_user_scope_tenant',       't_user_scope',             'FOREIGN KEY (tenant_id) REFERENCES public.t_org_tenant(tenant_id) ON UPDATE CASCADE'],
        ARRAY['fk_user_scope_entity',       't_user_scope',             'FOREIGN KEY (entity_id) REFERENCES public.t_org_entity(entity_id) ON UPDATE CASCADE ON DELETE CASCADE'],
        ARRAY['fk_user_scope_branch',       't_user_scope',             'FOREIGN KEY (branch_id) REFERENCES public.t_org_branch(branch_id) ON UPDATE CASCADE ON DELETE CASCADE'],
        ARRAY['fk_user_scope_outlet',       't_user_scope',             'FOREIGN KEY (outlet_id) REFERENCES public.t_org_outlet(outlet_id) ON UPDATE CASCADE ON DELETE CASCADE'],
        -- Discount audit log, bundling, purchasing, CFD feedback, QRIS log
        ARRAY['fk_pjl_disc_log_penjualan',  't_penjualan_discount_log', 'FOREIGN KEY (kode_penjualan) REFERENCES public.t_penjualan_master(kode_penjualan) ON DELETE CASCADE'],
        ARRAY['fk_pjl_disc_log_event',      't_penjualan_discount_log', 'FOREIGN KEY (event_id) REFERENCES public.t_event(event_id) ON DELETE SET NULL'],
        ARRAY['fk_pjl_disc_log_promotion',  't_penjualan_discount_log', 'FOREIGN KEY (promotion_id) REFERENCES public.t_promotion(promotion_id) ON DELETE SET NULL'],
        ARRAY['fk_paket_detail_produk',     't_paket_detail',           'FOREIGN KEY (kode_produk) REFERENCES public.t_produk(kode_produk) ON UPDATE CASCADE'],
        ARRAY['fk_pembelian_detail_produk', 't_pembelian_detail',       'FOREIGN KEY (kode_produk) REFERENCES public.t_produk(kode_produk) ON UPDATE CASCADE'],
        ARRAY['fk_cfd_feedback_penjualan',  't_cfd_feedback',           'FOREIGN KEY (kode_penjualan) REFERENCES public.t_penjualan_master(kode_penjualan) ON DELETE SET NULL'],
        ARRAY['fk_qris_log_penjualan',      't_qris_log',               'FOREIGN KEY (kode_penjualan) REFERENCES public.t_penjualan_master(kode_penjualan) ON DELETE CASCADE']
    ];
    i INT;
    cname TEXT;
    tbl TEXT;
    def TEXT;
BEGIN
    FOR i IN 1 .. array_length(fk_defs, 1) LOOP
        cname := fk_defs[i][1];
        tbl := fk_defs[i][2];
        def := fk_defs[i][3];
        IF EXISTS (
            SELECT 1 FROM pg_class c
            JOIN pg_namespace n ON n.oid = c.relnamespace
            WHERE n.nspname = 'public' AND c.relname = tbl AND c.relkind = 'r'
        ) AND NOT EXISTS (
            SELECT 1 FROM pg_constraint con
            JOIN pg_class c ON c.oid = con.conrelid
            JOIN pg_namespace n ON n.oid = c.relnamespace
            WHERE n.nspname = 'public' AND c.relname = tbl AND con.conname = cname
        ) THEN
            EXECUTE format('ALTER TABLE public.%I ADD CONSTRAINT %I %s NOT VALID', tbl, cname, def);
            BEGIN
                EXECUTE format('ALTER TABLE public.%I VALIDATE CONSTRAINT %I', tbl, cname);
            EXCEPTION WHEN foreign_key_violation THEN
                NULL;
            END;
        END IF;
    END LOOP;
END $$;

-- Validate fk_t_produk_suplier if it exists as NOT VALID and has 0 orphan rows
DO $$
BEGIN
    IF EXISTS (
        SELECT 1 FROM pg_constraint con
        JOIN pg_class c ON c.oid = con.conrelid
        JOIN pg_namespace n ON n.oid = c.relnamespace
        WHERE n.nspname = 'public' AND c.relname = 't_produk'
          AND con.conname = 'fk_t_produk_suplier' AND NOT con.convalidated
    ) THEN
        BEGIN
            ALTER TABLE public.t_produk VALIDATE CONSTRAINT fk_t_produk_suplier;
        EXCEPTION WHEN foreign_key_violation THEN
            NULL;
        END;
    END IF;
END $$;

-- -----------------------------------------------------------------------------
-- 4. B-TREE INDEXES FOR UNINDEXED ACTIVE FOREIGN KEYS
-- -----------------------------------------------------------------------------
-- Sales, Payments, Discount Log, Cancellations
CREATE INDEX IF NOT EXISTS idx_penjualan_master_kode_pameran  ON public.t_penjualan_master (kode_pameran);
CREATE INDEX IF NOT EXISTS idx_pjl_disc_log_kode_penjualan    ON public.t_penjualan_discount_log (kode_penjualan);
CREATE INDEX IF NOT EXISTS idx_pjl_disc_log_discount_id       ON public.t_penjualan_discount_log (discount_id);
CREATE INDEX IF NOT EXISTS idx_pjl_disc_log_event_id          ON public.t_penjualan_discount_log (event_id);
CREATE INDEX IF NOT EXISTS idx_pjl_disc_log_promotion_id      ON public.t_penjualan_discount_log (promotion_id);
CREATE INDEX IF NOT EXISTS idx_tx_cancel_kode_penjualan       ON public.t_transaction_cancel (kode_penjualan);
CREATE INDEX IF NOT EXISTS idx_tx_cancel_user_id              ON public.t_transaction_cancel (user_id);
CREATE INDEX IF NOT EXISTS idx_tx_cancel_pameran_id           ON public.t_transaction_cancel (pameran_id);
CREATE INDEX IF NOT EXISTS idx_cfd_feedback_penjualan         ON public.t_cfd_feedback (kode_penjualan);
CREATE INDEX IF NOT EXISTS idx_qris_log_penjualan             ON public.t_qris_log (kode_penjualan);

-- CRM, Membership & PIC/Sales
CREATE INDEX IF NOT EXISTS idx_customer_membership_tier       ON public.t_customer_membership (membership_id);
CREATE INDEX IF NOT EXISTS idx_membership_benefits_tier       ON public.t_membership_benefits (membership_id);
CREATE INDEX IF NOT EXISTS idx_loyalty_points_tx              ON public.t_customer_loyalty_points (transaction_id);
CREATE INDEX IF NOT EXISTS idx_sales_customer_id              ON public.t_sales (customer_id);
CREATE INDEX IF NOT EXISTS idx_sales_manager_id               ON public.t_sales (manager_id);
CREATE INDEX IF NOT EXISTS idx_sales_event_comm_event_id      ON public.t_sales_event_commission (event_id);
CREATE INDEX IF NOT EXISTS idx_sales_event_comm_sales_id      ON public.t_sales_event_commission (sales_id);

-- RBAC, Users, Menus & Org Hierarchy
CREATE INDEX IF NOT EXISTS idx_rma_role_menu                  ON public.t_role_menu_access (role_id, menu_id);
CREATE INDEX IF NOT EXISTS idx_rma_menu_id                    ON public.t_role_menu_access (menu_id);
CREATE INDEX IF NOT EXISTS idx_menu_parent_id                 ON public.t_menu (parent_id);
CREATE INDEX IF NOT EXISTS idx_user_role_id                   ON public.t_user (role_id);
CREATE INDEX IF NOT EXISTS idx_user_entity_id                 ON public.t_user (entity_id);
CREATE INDEX IF NOT EXISTS idx_user_branch_id                 ON public.t_user (branch_id);
CREATE INDEX IF NOT EXISTS idx_user_outlet_id                 ON public.t_user (outlet_id);
CREATE INDEX IF NOT EXISTS idx_user_default_outlet_id         ON public.t_user (default_outlet_id);
CREATE INDEX IF NOT EXISTS idx_user_pameran_id                ON public.t_user (pameran_id);
CREATE INDEX IF NOT EXISTS idx_user_scope_user_tenant         ON public.t_user_scope (user_id, tenant_id);
CREATE INDEX IF NOT EXISTS idx_user_scope_role_id             ON public.t_user_scope (role_id);
CREATE INDEX IF NOT EXISTS idx_user_scope_entity_id           ON public.t_user_scope (entity_id);
CREATE INDEX IF NOT EXISTS idx_user_scope_branch_id           ON public.t_user_scope (branch_id);
CREATE INDEX IF NOT EXISTS idx_user_scope_outlet_id           ON public.t_user_scope (outlet_id);
CREATE INDEX IF NOT EXISTS idx_org_branch_entity_id           ON public.t_org_branch (entity_id);
CREATE INDEX IF NOT EXISTS idx_org_outlet_branch_id           ON public.t_org_outlet (branch_id);
CREATE INDEX IF NOT EXISTS idx_terminal_outlet_id             ON public.t_terminal (outlet_id);

-- Products, Stock Opname, Bundling, Purchasing, Returns & Promos
CREATE INDEX IF NOT EXISTS idx_produk_kode_suplier            ON public.t_produk (kode_suplier);
CREATE INDEX IF NOT EXISTS idx_so_master_kode_pameran         ON public.t_so_master (kode_pameran);
CREATE INDEX IF NOT EXISTS idx_so_detail_nomor_so             ON public.t_so_detail (nomor_so);
CREATE INDEX IF NOT EXISTS idx_so_detail_kode_produk          ON public.t_so_detail (kode_produk);
CREATE INDEX IF NOT EXISTS idx_so_detail_kode_suplier         ON public.t_so_detail (kode_suplier);
CREATE INDEX IF NOT EXISTS idx_paket_detail_kode_paket        ON public.t_paket_detail (kode_paket);
CREATE INDEX IF NOT EXISTS idx_paket_detail_kode_produk       ON public.t_paket_detail (kode_produk);
CREATE INDEX IF NOT EXISTS idx_pembelian_detail_faktur        ON public.t_pembelian_detail (no_faktur_beli);
CREATE INDEX IF NOT EXISTS idx_pembelian_detail_produk        ON public.t_pembelian_detail (kode_produk);
CREATE INDEX IF NOT EXISTS idx_retur_detail_nomor             ON public.t_retur_detail (nomor_retur);
CREATE INDEX IF NOT EXISTS idx_retur_detail_produk            ON public.t_retur_detail (kode_produk);
CREATE INDEX IF NOT EXISTS idx_promotion_type_id              ON public.t_promotion (promotion_type_id);
CREATE INDEX IF NOT EXISTS idx_promo_benefits_promo_id        ON public.t_promotion_benefits (promotion_id);
CREATE INDEX IF NOT EXISTS idx_promo_benefits_discount_id     ON public.t_promotion_benefits (discount_id);
CREATE INDEX IF NOT EXISTS idx_promo_customers_promo_id       ON public.t_promotion_customers (promotion_id);
CREATE INDEX IF NOT EXISTS idx_event_promo_event_id           ON public.t_event_promotion (event_id);
CREATE INDEX IF NOT EXISTS idx_cfd_template_sched_tpl_id      ON public.t_cfd_template_schedule (template_id);

-- -----------------------------------------------------------------------------
-- 5. MULTI-TENANT ISOLATION LEADING INDEXES (tenant_id)
-- -----------------------------------------------------------------------------
CREATE INDEX IF NOT EXISTS idx_org_entity_tenant_id           ON public.t_org_entity (tenant_id);
CREATE INDEX IF NOT EXISTS idx_org_branch_tenant_id           ON public.t_org_branch (tenant_id);
CREATE INDEX IF NOT EXISTS idx_org_outlet_tenant_id           ON public.t_org_outlet (tenant_id);
CREATE INDEX IF NOT EXISTS idx_pameran_tenant_id              ON public.t_pameran (tenant_id);
CREATE INDEX IF NOT EXISTS idx_user_tenant_id                 ON public.t_user (tenant_id);
CREATE INDEX IF NOT EXISTS idx_user_scope_tenant_id           ON public.t_user_scope (tenant_id);
CREATE INDEX IF NOT EXISTS idx_customer_tenant_id             ON public.t_customer (tenant_id, is_employee, is_member);
CREATE INDEX IF NOT EXISTS idx_produk_tenant_id               ON public.t_produk (tenant_id, status_aktif, nama_produk);
CREATE INDEX IF NOT EXISTS idx_penjualan_master_tenant_date   ON public.t_penjualan_master (tenant_id, tanggal DESC, status);
CREATE INDEX IF NOT EXISTS idx_event_tenant_id                ON public.t_event (tenant_id, event_end_date);
CREATE INDEX IF NOT EXISTS idx_discount_rules_tenant_id       ON public.t_discount_rules (tenant_id, is_active, priority);
CREATE INDEX IF NOT EXISTS idx_promotion_tenant_id            ON public.t_promotion (tenant_id, is_active);
CREATE INDEX IF NOT EXISTS idx_sales_tenant_id                ON public.t_sales (tenant_id, is_active);
CREATE INDEX IF NOT EXISTS idx_sesi_kasir_tenant_id           ON public.t_sesi_kasir (tenant_id, status_sesi);
CREATE INDEX IF NOT EXISTS idx_membership_tenant_id           ON public.t_membership (tenant_id, is_active, tier_order);
CREATE INDEX IF NOT EXISTS idx_integration_clients_tenant_id  ON public.t_integration_clients (tenant_id, is_active);
CREATE INDEX IF NOT EXISTS idx_integration_logs_tenant_id     ON public.t_integration_logs (tenant_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_audit_log_tenant_id            ON public.t_audit_log (tenant_id);
CREATE INDEX IF NOT EXISTS idx_system_log_tenant_id           ON public.t_system_log (tenant_id);
CREATE INDEX IF NOT EXISTS idx_cfd_ads_tenant_id              ON public.t_cfd_ads (tenant_id);
CREATE INDEX IF NOT EXISTS idx_broadcast_msg_tenant_id        ON public.t_broadcast_msg (tenant_id);

COMMIT;
