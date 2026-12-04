BEGIN;

-- =============================================================================
-- 000031_multitenant_operational_and_master_scoping.up.sql
-- Phase 3 Multi-Tenant Data Ownership Hardening:
--   - Category 2 (Tenant-Level Shared Master): add tenant_id + backfill + FK + index
--   - Category 3 (Entity/PT-Level Financial Master): add tenant_id + entity_id (nullable)
--   - Category 4 (Outlet/Store-Level Operational & Transactions): add 4-level snapshot
--     (tenant_id, entity_id, branch_id, outlet_id) + automatic backfill + FKs + indexes
-- =============================================================================

-- -----------------------------------------------------------------------------
-- 1. CATEGORY 2: TENANT-LEVEL SHARED MASTERS (tenant_id)
-- -----------------------------------------------------------------------------
ALTER TABLE public.t_kategori     ADD COLUMN IF NOT EXISTS tenant_id BIGINT;
ALTER TABLE public.t_suplier      ADD COLUMN IF NOT EXISTS tenant_id BIGINT;
ALTER TABLE public.t_satuan       ADD COLUMN IF NOT EXISTS tenant_id BIGINT;
ALTER TABLE public.t_paket        ADD COLUMN IF NOT EXISTS tenant_id BIGINT;
ALTER TABLE public.t_pay_methode  ADD COLUMN IF NOT EXISTS tenant_id BIGINT;
ALTER TABLE public.t_app_config   ADD COLUMN IF NOT EXISTS tenant_id BIGINT;
ALTER TABLE public.t_cfd_ticker   ADD COLUMN IF NOT EXISTS tenant_id BIGINT;
ALTER TABLE public.t_cfd_template ADD COLUMN IF NOT EXISTS tenant_id BIGINT;

-- -----------------------------------------------------------------------------
-- 2. CATEGORY 3: ENTITY / PT-LEVEL MASTER (tenant_id + optional entity_id)
-- -----------------------------------------------------------------------------
ALTER TABLE public.t_bank
    ADD COLUMN IF NOT EXISTS tenant_id BIGINT,
    ADD COLUMN IF NOT EXISTS entity_id BIGINT;

-- -----------------------------------------------------------------------------
-- 3. CATEGORY 4: OUTLET / STORE-LEVEL OPERATIONAL & TRANSACTIONS (4-level)
-- -----------------------------------------------------------------------------
ALTER TABLE public.t_sesi_kasir
    ADD COLUMN IF NOT EXISTS entity_id BIGINT,
    ADD COLUMN IF NOT EXISTS branch_id BIGINT,
    ADD COLUMN IF NOT EXISTS outlet_id BIGINT;

ALTER TABLE public.t_arus_kas
    ADD COLUMN IF NOT EXISTS tenant_id BIGINT,
    ADD COLUMN IF NOT EXISTS entity_id BIGINT,
    ADD COLUMN IF NOT EXISTS branch_id BIGINT,
    ADD COLUMN IF NOT EXISTS outlet_id BIGINT;

ALTER TABLE public.t_stok_lokasi
    ADD COLUMN IF NOT EXISTS tenant_id BIGINT,
    ADD COLUMN IF NOT EXISTS entity_id BIGINT,
    ADD COLUMN IF NOT EXISTS branch_id BIGINT,
    ADD COLUMN IF NOT EXISTS outlet_id BIGINT;

ALTER TABLE public.t_stok_histori
    ADD COLUMN IF NOT EXISTS tenant_id BIGINT,
    ADD COLUMN IF NOT EXISTS entity_id BIGINT,
    ADD COLUMN IF NOT EXISTS branch_id BIGINT,
    ADD COLUMN IF NOT EXISTS outlet_id BIGINT;

ALTER TABLE public.t_pembelian
    ADD COLUMN IF NOT EXISTS tenant_id BIGINT,
    ADD COLUMN IF NOT EXISTS entity_id BIGINT,
    ADD COLUMN IF NOT EXISTS branch_id BIGINT,
    ADD COLUMN IF NOT EXISTS outlet_id BIGINT;

ALTER TABLE public.t_retur_master
    ADD COLUMN IF NOT EXISTS tenant_id BIGINT,
    ADD COLUMN IF NOT EXISTS entity_id BIGINT,
    ADD COLUMN IF NOT EXISTS branch_id BIGINT,
    ADD COLUMN IF NOT EXISTS outlet_id BIGINT;

ALTER TABLE public.t_pengeluaran
    ADD COLUMN IF NOT EXISTS tenant_id BIGINT,
    ADD COLUMN IF NOT EXISTS entity_id BIGINT,
    ADD COLUMN IF NOT EXISTS branch_id BIGINT,
    ADD COLUMN IF NOT EXISTS outlet_id BIGINT;

ALTER TABLE public.t_terminal
    ADD COLUMN IF NOT EXISTS tenant_id BIGINT,
    ADD COLUMN IF NOT EXISTS entity_id BIGINT,
    ADD COLUMN IF NOT EXISTS branch_id BIGINT;

ALTER TABLE public.t_terminal_setting
    ADD COLUMN IF NOT EXISTS tenant_id BIGINT,
    ADD COLUMN IF NOT EXISTS outlet_id BIGINT;

ALTER TABLE public.t_cfd_feedback
    ADD COLUMN IF NOT EXISTS tenant_id BIGINT,
    ADD COLUMN IF NOT EXISTS entity_id BIGINT,
    ADD COLUMN IF NOT EXISTS branch_id BIGINT,
    ADD COLUMN IF NOT EXISTS outlet_id BIGINT;

-- -----------------------------------------------------------------------------
-- 4. BACKFILL FROM PRIMARY TENANT & SSOT t_org_outlet
-- -----------------------------------------------------------------------------
DO $$
DECLARE
    v_primary_tenant BIGINT;
BEGIN
    SELECT MIN(tenant_id) INTO v_primary_tenant
    FROM public.t_org_tenant
    WHERE COALESCE(is_active, TRUE) = TRUE;

    IF v_primary_tenant IS NULL THEN
        v_primary_tenant := 1;
    END IF;

    -- Backfill Category 2 & 3 tenant_id
    UPDATE public.t_kategori     SET tenant_id = v_primary_tenant WHERE tenant_id IS NULL;
    UPDATE public.t_suplier      SET tenant_id = v_primary_tenant WHERE tenant_id IS NULL;
    UPDATE public.t_satuan       SET tenant_id = v_primary_tenant WHERE tenant_id IS NULL;
    UPDATE public.t_paket        SET tenant_id = v_primary_tenant WHERE tenant_id IS NULL;
    UPDATE public.t_pay_methode  SET tenant_id = v_primary_tenant WHERE tenant_id IS NULL;
    UPDATE public.t_app_config   SET tenant_id = v_primary_tenant WHERE tenant_id IS NULL;
    UPDATE public.t_cfd_ticker   SET tenant_id = v_primary_tenant WHERE tenant_id IS NULL;
    UPDATE public.t_cfd_template SET tenant_id = v_primary_tenant WHERE tenant_id IS NULL;
    UPDATE public.t_bank         SET tenant_id = v_primary_tenant WHERE tenant_id IS NULL;

    -- Backfill Category 4 operational tables by matching outlet_code (kode_cabang / kode_pameran)
    UPDATE public.t_sesi_kasir s
    SET outlet_id = o.outlet_id, branch_id = o.branch_id, entity_id = o.entity_id, tenant_id = COALESCE(o.tenant_id, s.tenant_id, v_primary_tenant)
    FROM public.t_org_outlet o
    WHERE LOWER(BTRIM(COALESCE(s.kode_cabang, ''))) = LOWER(BTRIM(o.outlet_code))
      AND (s.outlet_id IS NULL OR s.branch_id IS NULL OR s.entity_id IS NULL);
    UPDATE public.t_sesi_kasir SET tenant_id = v_primary_tenant WHERE tenant_id IS NULL;

    UPDATE public.t_arus_kas a
    SET outlet_id = o.outlet_id, branch_id = o.branch_id, entity_id = o.entity_id, tenant_id = COALESCE(o.tenant_id, v_primary_tenant)
    FROM public.t_org_outlet o
    WHERE LOWER(BTRIM(COALESCE(a.kode_cabang, ''))) = LOWER(BTRIM(o.outlet_code))
      AND (a.outlet_id IS NULL OR a.branch_id IS NULL OR a.entity_id IS NULL);
    UPDATE public.t_arus_kas SET tenant_id = v_primary_tenant WHERE tenant_id IS NULL;

    UPDATE public.t_stok_lokasi sl
    SET outlet_id = o.outlet_id, branch_id = o.branch_id, entity_id = o.entity_id, tenant_id = COALESCE(o.tenant_id, v_primary_tenant)
    FROM public.t_org_outlet o
    WHERE LOWER(BTRIM(COALESCE(sl.kode_cabang, ''))) = LOWER(BTRIM(o.outlet_code))
      AND (sl.outlet_id IS NULL OR sl.branch_id IS NULL OR sl.entity_id IS NULL);
    UPDATE public.t_stok_lokasi SET tenant_id = v_primary_tenant WHERE tenant_id IS NULL;

    UPDATE public.t_stok_histori sh
    SET outlet_id = o.outlet_id, branch_id = o.branch_id, entity_id = o.entity_id, tenant_id = COALESCE(o.tenant_id, v_primary_tenant)
    FROM public.t_org_outlet o
    WHERE LOWER(BTRIM(COALESCE(sh.kode_pameran, ''))) = LOWER(BTRIM(o.outlet_code))
      AND (sh.outlet_id IS NULL OR sh.branch_id IS NULL OR sh.entity_id IS NULL);
    UPDATE public.t_stok_histori SET tenant_id = v_primary_tenant WHERE tenant_id IS NULL;

    UPDATE public.t_pembelian pb
    SET outlet_id = o.outlet_id, branch_id = o.branch_id, entity_id = o.entity_id, tenant_id = COALESCE(o.tenant_id, v_primary_tenant)
    FROM public.t_org_outlet o
    WHERE LOWER(BTRIM(COALESCE(pb.kode_cabang, ''))) = LOWER(BTRIM(o.outlet_code))
      AND (pb.outlet_id IS NULL OR pb.branch_id IS NULL OR pb.entity_id IS NULL);
    UPDATE public.t_pembelian SET tenant_id = v_primary_tenant WHERE tenant_id IS NULL;

    UPDATE public.t_retur_master rm
    SET outlet_id = o.outlet_id, branch_id = o.branch_id, entity_id = o.entity_id, tenant_id = COALESCE(o.tenant_id, v_primary_tenant)
    FROM public.t_org_outlet o
    WHERE LOWER(BTRIM(COALESCE(rm.kode_pameran, ''))) = LOWER(BTRIM(o.outlet_code))
      AND (rm.outlet_id IS NULL OR rm.branch_id IS NULL OR rm.entity_id IS NULL);
    UPDATE public.t_retur_master SET tenant_id = v_primary_tenant WHERE tenant_id IS NULL;

    UPDATE public.t_pengeluaran pg
    SET outlet_id = o.outlet_id, branch_id = o.branch_id, entity_id = o.entity_id, tenant_id = COALESCE(o.tenant_id, v_primary_tenant)
    FROM public.t_org_outlet o
    WHERE LOWER(BTRIM(COALESCE(pg.kode_cabang, ''))) = LOWER(BTRIM(o.outlet_code))
      AND (pg.outlet_id IS NULL OR pg.branch_id IS NULL OR pg.entity_id IS NULL);
    UPDATE public.t_pengeluaran SET tenant_id = v_primary_tenant WHERE tenant_id IS NULL;

    -- Backfill t_terminal from its existing outlet_id
    UPDATE public.t_terminal tm
    SET tenant_id = o.tenant_id, entity_id = o.entity_id, branch_id = o.branch_id
    FROM public.t_org_outlet o
    WHERE tm.outlet_id = o.outlet_id
      AND (tm.tenant_id IS NULL OR tm.entity_id IS NULL OR tm.branch_id IS NULL);
    UPDATE public.t_terminal SET tenant_id = v_primary_tenant WHERE tenant_id IS NULL;

    -- Backfill t_terminal_setting from matching t_terminal (if terminal_name matches terminal_code/name)
    UPDATE public.t_terminal_setting ts
    SET tenant_id = COALESCE(tm.tenant_id, v_primary_tenant),
        outlet_id = COALESCE(ts.outlet_id, tm.outlet_id)
    FROM public.t_terminal tm
    WHERE LOWER(BTRIM(COALESCE(ts.terminal_name, ''))) IN (LOWER(BTRIM(COALESCE(tm.terminal_code, ''))), LOWER(BTRIM(COALESCE(tm.terminal_name, ''))))
      AND (ts.tenant_id IS NULL OR ts.outlet_id IS NULL);
    UPDATE public.t_terminal_setting SET tenant_id = v_primary_tenant WHERE tenant_id IS NULL;

    -- Backfill t_cfd_feedback from t_penjualan_master
    UPDATE public.t_cfd_feedback fb
    SET tenant_id = COALESCE(m.tenant_id, v_primary_tenant),
        entity_id = m.entity_id,
        branch_id = m.branch_id,
        outlet_id = m.outlet_id
    FROM public.t_penjualan_master m
    WHERE fb.kode_penjualan = m.kode_penjualan
      AND (fb.tenant_id IS NULL OR fb.outlet_id IS NULL);
    UPDATE public.t_cfd_feedback SET tenant_id = v_primary_tenant WHERE tenant_id IS NULL;
END $$;

-- -----------------------------------------------------------------------------
-- 5. FOREIGN KEYS & COMPOSITE PERFORMANCE INDEXES
-- -----------------------------------------------------------------------------
DO $$
DECLARE
    v_tbl TEXT;
BEGIN
    FOREACH v_tbl IN ARRAY ARRAY[
        't_kategori', 't_suplier', 't_satuan', 't_paket', 't_pay_methode',
        't_app_config', 't_cfd_ticker', 't_cfd_template', 't_bank',
        't_arus_kas', 't_stok_lokasi', 't_stok_histori', 't_pembelian',
        't_retur_master', 't_pengeluaran', 't_terminal', 't_terminal_setting', 't_cfd_feedback'
    ]
    LOOP
        IF NOT EXISTS (
            SELECT 1 FROM pg_constraint
            WHERE conrelid = ('public.' || v_tbl)::regclass
              AND conname = 'fk_' || v_tbl || '_tenant'
        ) THEN
            EXECUTE format(
                'ALTER TABLE public.%I ADD CONSTRAINT %I FOREIGN KEY (tenant_id) REFERENCES public.t_org_tenant (tenant_id) ON DELETE RESTRICT',
                v_tbl, 'fk_' || v_tbl || '_tenant'
            );
        END IF;
    END LOOP;
END $$;

DO $$
BEGIN
    IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conrelid = 'public.t_bank'::regclass AND conname = 'fk_t_bank_entity') THEN
        ALTER TABLE public.t_bank
            ADD CONSTRAINT fk_t_bank_entity FOREIGN KEY (entity_id) REFERENCES public.t_org_entity (entity_id) ON DELETE SET NULL;
    END IF;
END $$;

DO $$
DECLARE
    v_tbl TEXT;
BEGIN
    FOREACH v_tbl IN ARRAY ARRAY[
        't_sesi_kasir', 't_arus_kas', 't_stok_lokasi', 't_stok_histori',
        't_pembelian', 't_retur_master', 't_pengeluaran', 't_cfd_feedback'
    ]
    LOOP
        IF NOT EXISTS (
            SELECT 1 FROM pg_constraint
            WHERE conrelid = ('public.' || v_tbl)::regclass
              AND conname = 'fk_' || v_tbl || '_outlet'
        ) THEN
            EXECUTE format(
                'ALTER TABLE public.%I ADD CONSTRAINT %I FOREIGN KEY (outlet_id) REFERENCES public.t_org_outlet (outlet_id) ON DELETE SET NULL',
                v_tbl, 'fk_' || v_tbl || '_outlet'
            );
        END IF;
    END LOOP;
END $$;

-- B-Tree Indexes for fast multi-tenant & org-scoped queries
CREATE INDEX IF NOT EXISTS idx_t_kategori_tenant       ON public.t_kategori (tenant_id);
CREATE INDEX IF NOT EXISTS idx_t_suplier_tenant        ON public.t_suplier (tenant_id);
CREATE INDEX IF NOT EXISTS idx_t_satuan_tenant         ON public.t_satuan (tenant_id);
CREATE INDEX IF NOT EXISTS idx_t_paket_tenant          ON public.t_paket (tenant_id);
CREATE INDEX IF NOT EXISTS idx_t_pay_methode_tenant    ON public.t_pay_methode (tenant_id);
CREATE INDEX IF NOT EXISTS idx_t_bank_tenant_entity    ON public.t_bank (tenant_id, entity_id);
CREATE INDEX IF NOT EXISTS idx_t_app_config_tenant     ON public.t_app_config (tenant_id);
CREATE INDEX IF NOT EXISTS idx_t_cfd_ticker_tenant     ON public.t_cfd_ticker (tenant_id);
CREATE INDEX IF NOT EXISTS idx_t_cfd_template_tenant   ON public.t_cfd_template (tenant_id);

CREATE INDEX IF NOT EXISTS idx_t_sesi_kasir_org        ON public.t_sesi_kasir (tenant_id, entity_id, branch_id, outlet_id);
CREATE INDEX IF NOT EXISTS idx_t_arus_kas_org          ON public.t_arus_kas (tenant_id, entity_id, branch_id, outlet_id);
CREATE INDEX IF NOT EXISTS idx_t_stok_lokasi_org       ON public.t_stok_lokasi (tenant_id, outlet_id, kode_produk);
CREATE INDEX IF NOT EXISTS idx_t_stok_histori_org      ON public.t_stok_histori (tenant_id, outlet_id, tanggal DESC);
CREATE INDEX IF NOT EXISTS idx_t_pembelian_org         ON public.t_pembelian (tenant_id, entity_id, branch_id, outlet_id);
CREATE INDEX IF NOT EXISTS idx_t_retur_master_org      ON public.t_retur_master (tenant_id, entity_id, branch_id, outlet_id);
CREATE INDEX IF NOT EXISTS idx_t_pengeluaran_org       ON public.t_pengeluaran (tenant_id, entity_id, branch_id, outlet_id);
CREATE INDEX IF NOT EXISTS idx_t_terminal_org          ON public.t_terminal (tenant_id, outlet_id);
CREATE INDEX IF NOT EXISTS idx_t_terminal_setting_org  ON public.t_terminal_setting (tenant_id, outlet_id);
CREATE INDEX IF NOT EXISTS idx_t_cfd_feedback_org      ON public.t_cfd_feedback (tenant_id, outlet_id);

COMMIT;
