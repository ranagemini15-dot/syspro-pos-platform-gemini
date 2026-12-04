BEGIN;

-- =============================================================================
-- 000029_unify_multitenant_org_hierarchy.up.sql
-- Phase 1 Multi-Tenant Org Unification & Integrity:
-- 1. Repair orphan t_org_entity.tenant_id rows & validate fk_org_entity_tenant
-- 2. Extend t_org_outlet as Single Source of Truth (SSOT) for Store & Exhibition
-- 3. Enforce Composite Tenant FKs (impossible to drift parent-child across tenants)
-- 4. Bridge t_pameran.outlet_id <-> t_org_outlet (backfill all active outlets)
-- 5. Add (entity_id, branch_id, outlet_id) hierarchy snapshot to t_penjualan_master
-- =============================================================================

-- -----------------------------------------------------------------------------
-- 1. REPAIR ORPHAN ENTITY TENANT_ID & VALIDATE FK
-- -----------------------------------------------------------------------------
DO $$
DECLARE
    v_primary_tenant BIGINT;
BEGIN
    SELECT MIN(tenant_id) INTO v_primary_tenant
    FROM public.t_org_tenant
    WHERE COALESCE(is_active, TRUE) = TRUE;

    IF v_primary_tenant IS NOT NULL THEN
        UPDATE public.t_org_entity e
        SET tenant_id = v_primary_tenant,
            updated_at = NOW()
        WHERE e.tenant_id IS NULL
           OR NOT EXISTS (
               SELECT 1 FROM public.t_org_tenant t WHERE t.tenant_id = e.tenant_id
           );
    END IF;
END $$;

DO $$
BEGIN
    IF EXISTS (
        SELECT 1 FROM pg_constraint con
        JOIN pg_class c ON c.oid = con.conrelid
        JOIN pg_namespace n ON n.oid = c.relnamespace
        WHERE n.nspname = 'public' AND c.relname = 't_org_entity'
          AND con.conname = 'fk_org_entity_tenant' AND NOT con.convalidated
    ) THEN
        ALTER TABLE public.t_org_entity VALIDATE CONSTRAINT fk_org_entity_tenant;
    END IF;
END $$;

-- -----------------------------------------------------------------------------
-- 2. EXTEND t_org_outlet AS SSOT & SYNC PARENT LINEAGE
-- -----------------------------------------------------------------------------
ALTER TABLE public.t_org_outlet
    ADD COLUMN IF NOT EXISTS entity_id        BIGINT,
    ADD COLUMN IF NOT EXISTS alamat           TEXT,
    ADD COLUMN IF NOT EXISTS kota             VARCHAR(100),
    ADD COLUMN IF NOT EXISTS rounding_mode    VARCHAR(20) NOT NULL DEFAULT 'NONE',
    ADD COLUMN IF NOT EXISTS rounding_value   INTEGER     NOT NULL DEFAULT 100,
    ADD COLUMN IF NOT EXISTS is_tax_included  BOOLEAN     NOT NULL DEFAULT TRUE,
    ADD COLUMN IF NOT EXISTS is_current_event BOOLEAN     NOT NULL DEFAULT FALSE;

-- Sync branch.tenant_id strictly from parent entity.tenant_id
UPDATE public.t_org_branch b
SET tenant_id = e.tenant_id
FROM public.t_org_entity e
WHERE b.entity_id = e.entity_id
  AND (b.tenant_id IS DISTINCT FROM e.tenant_id);

-- Sync outlet.tenant_id & outlet.entity_id strictly from parent branch -> entity
UPDATE public.t_org_outlet o
SET tenant_id = b.tenant_id,
    entity_id = b.entity_id
FROM public.t_org_branch b
WHERE o.branch_id = b.branch_id
  AND (o.tenant_id IS DISTINCT FROM b.tenant_id OR o.entity_id IS DISTINCT FROM b.entity_id);

-- Backfill operational fields on t_org_outlet from existing t_pameran matches
UPDATE public.t_org_outlet o
SET
    alamat           = COALESCE(NULLIF(BTRIM(o.alamat), ''), p.alamat_lokasi),
    kota             = COALESCE(NULLIF(BTRIM(o.kota), ''), p.kota),
    rounding_mode    = COALESCE(NULLIF(BTRIM(p.rounding_mode), ''), o.rounding_mode, 'NONE'),
    rounding_value   = COALESCE(NULLIF(p.rounding_value, 0), o.rounding_value, 100),
    is_tax_included  = COALESCE(p.is_tax_included, o.is_tax_included, TRUE),
    is_current_event = (UPPER(COALESCE(BTRIM(p.is_current_event::text), 'N')) IN ('Y', '1', 'TRUE', 'T')),
    tax_rate         = COALESCE(NULLIF(o.tax_rate, 0), COALESCE(p.tax_rate, 0)),
    service_charge_rate = COALESCE(NULLIF(o.service_charge_rate, 0), COALESCE(p.service_charge_rate, 0)),
    receipt_header   = COALESCE(NULLIF(BTRIM(o.receipt_header), ''), p.header_struk_1),
    receipt_header_2 = COALESCE(NULLIF(BTRIM(o.receipt_header_2), ''), p.header_struk_2),
    receipt_footer   = COALESCE(NULLIF(BTRIM(o.receipt_footer), ''), p.footer_struk_1),
    receipt_footer_2 = COALESCE(NULLIF(BTRIM(o.receipt_footer_2), ''), p.footer_struk_2)
FROM public.t_pameran p
WHERE LOWER(BTRIM(p.kode_pameran)) = LOWER(BTRIM(o.outlet_code));

-- -----------------------------------------------------------------------------
-- 3. COMPOSITE TENANT UNIQUE KEYS & COMPOSITE FOREIGN KEYS
-- -----------------------------------------------------------------------------
DO $$
BEGIN
    IF NOT EXISTS (
        SELECT 1 FROM pg_constraint WHERE conrelid = 'public.t_org_entity'::regclass AND conname = 'uq_org_entity_tenant_pair'
    ) THEN
        ALTER TABLE public.t_org_entity ADD CONSTRAINT uq_org_entity_tenant_pair UNIQUE (tenant_id, entity_id);
    END IF;

    IF NOT EXISTS (
        SELECT 1 FROM pg_constraint WHERE conrelid = 'public.t_org_branch'::regclass AND conname = 'uq_org_branch_tenant_pair'
    ) THEN
        ALTER TABLE public.t_org_branch ADD CONSTRAINT uq_org_branch_tenant_pair UNIQUE (tenant_id, branch_id);
    END IF;

    IF NOT EXISTS (
        SELECT 1 FROM pg_constraint WHERE conrelid = 'public.t_org_outlet'::regclass AND conname = 'uq_org_outlet_tenant_pair'
    ) THEN
        ALTER TABLE public.t_org_outlet ADD CONSTRAINT uq_org_outlet_tenant_pair UNIQUE (tenant_id, outlet_id);
    END IF;

    IF NOT EXISTS (
        SELECT 1 FROM pg_constraint WHERE conrelid = 'public.t_org_branch'::regclass AND conname = 'fk_org_branch_tenant_entity'
    ) THEN
        ALTER TABLE public.t_org_branch
            ADD CONSTRAINT fk_org_branch_tenant_entity
            FOREIGN KEY (tenant_id, entity_id)
            REFERENCES public.t_org_entity (tenant_id, entity_id)
            ON UPDATE CASCADE;
    END IF;

    IF NOT EXISTS (
        SELECT 1 FROM pg_constraint WHERE conrelid = 'public.t_org_outlet'::regclass AND conname = 'fk_org_outlet_tenant_branch'
    ) THEN
        ALTER TABLE public.t_org_outlet
            ADD CONSTRAINT fk_org_outlet_tenant_branch
            FOREIGN KEY (tenant_id, branch_id)
            REFERENCES public.t_org_branch (tenant_id, branch_id)
            ON UPDATE CASCADE;
    END IF;

    IF NOT EXISTS (
        SELECT 1 FROM pg_constraint WHERE conrelid = 'public.t_org_outlet'::regclass AND conname = 'fk_org_outlet_tenant_entity'
    ) THEN
        ALTER TABLE public.t_org_outlet
            ADD CONSTRAINT fk_org_outlet_tenant_entity
            FOREIGN KEY (tenant_id, entity_id)
            REFERENCES public.t_org_entity (tenant_id, entity_id)
            ON UPDATE CASCADE;
    END IF;
END $$;

CREATE INDEX IF NOT EXISTS idx_org_outlet_tenant_entity ON public.t_org_outlet (tenant_id, entity_id, branch_id);

-- -----------------------------------------------------------------------------
-- 4. BRIDGE t_pameran <-> t_org_outlet (BACKWARD-COMPATIBLE SYNC)
-- -----------------------------------------------------------------------------
ALTER TABLE public.t_pameran
    ADD COLUMN IF NOT EXISTS outlet_id BIGINT;

-- Link existing t_pameran rows to matching t_org_outlet
UPDATE public.t_pameran p
SET outlet_id = o.outlet_id,
    tenant_id = COALESCE(o.tenant_id, p.tenant_id)
FROM public.t_org_outlet o
WHERE LOWER(BTRIM(p.kode_pameran)) = LOWER(BTRIM(o.outlet_code))
  AND (p.outlet_id IS DISTINCT FROM o.outlet_id OR p.tenant_id IS DISTINCT FROM o.tenant_id);

-- Ensure every active outlet in t_org_outlet has a synchronized bridge row in t_pameran
DO $$
DECLARE
    rec RECORD;
    v_next_id INT;
BEGIN
    SELECT COALESCE(MAX(pameran_id), 0) INTO v_next_id FROM public.t_pameran;
    FOR rec IN
        SELECT o.*
        FROM public.t_org_outlet o
        WHERE COALESCE(o.is_active, TRUE) = TRUE
          AND NOT EXISTS (
              SELECT 1 FROM public.t_pameran p WHERE LOWER(BTRIM(p.kode_pameran)) = LOWER(BTRIM(o.outlet_code))
          )
        ORDER BY o.outlet_id ASC
    LOOP
        v_next_id := v_next_id + 1;
        INSERT INTO public.t_pameran (
            pameran_id, tenant_id, outlet_id, kode_pameran, nama_pameran,
            is_current_event, tax_rate, service_charge_rate, rounding_mode, rounding_value,
            currency_symbol, is_tax_included, header_struk_1, header_struk_2,
            footer_struk_1, footer_struk_2, alamat_lokasi, kota, telepon, email, npwp,
            tipe_lokasi, is_active, tanggal_entry, created_at
        ) VALUES (
            v_next_id, rec.tenant_id, rec.outlet_id, rec.outlet_code, rec.outlet_name,
            CASE WHEN rec.is_current_event THEN 'Y' ELSE 'N' END,
            COALESCE(rec.tax_rate, 0), COALESCE(rec.service_charge_rate, 0),
            COALESCE(NULLIF(rec.rounding_mode, ''), 'NONE'), COALESCE(rec.rounding_value, 100),
            'Rp', COALESCE(rec.is_tax_included, TRUE),
            rec.receipt_header, rec.receipt_header_2, rec.receipt_footer, rec.receipt_footer_2,
            rec.alamat, rec.kota, rec.phone, rec.email, rec.npwp,
            COALESCE(NULLIF(rec.outlet_type, ''), 'STORE'), TRUE, NOW(), NOW()
        );
    END LOOP;
END $$;

DO $$
BEGIN
    IF NOT EXISTS (
        SELECT 1 FROM pg_constraint WHERE conrelid = 'public.t_pameran'::regclass AND conname = 'fk_pameran_outlet'
    ) THEN
        ALTER TABLE public.t_pameran
            ADD CONSTRAINT fk_pameran_outlet
            FOREIGN KEY (outlet_id) REFERENCES public.t_org_outlet (outlet_id) ON DELETE SET NULL;
    END IF;
END $$;

CREATE INDEX IF NOT EXISTS idx_pameran_outlet_id ON public.t_pameran (outlet_id);

-- -----------------------------------------------------------------------------
-- 5. HIERARCHY SNAPSHOT COLUMNS ON t_penjualan_master
-- -----------------------------------------------------------------------------
ALTER TABLE public.t_penjualan_master
    ADD COLUMN IF NOT EXISTS entity_id BIGINT,
    ADD COLUMN IF NOT EXISTS branch_id BIGINT,
    ADD COLUMN IF NOT EXISTS outlet_id BIGINT;

UPDATE public.t_penjualan_master m
SET
    outlet_id = o.outlet_id,
    branch_id = o.branch_id,
    entity_id = o.entity_id,
    tenant_id = COALESCE(o.tenant_id, m.tenant_id)
FROM public.t_org_outlet o
WHERE LOWER(BTRIM(COALESCE(m.kode_pameran, ''))) = LOWER(BTRIM(o.outlet_code))
  AND (m.outlet_id IS NULL OR m.branch_id IS NULL OR m.entity_id IS NULL);

DO $$
BEGIN
    IF NOT EXISTS (
        SELECT 1 FROM pg_constraint WHERE conrelid = 'public.t_penjualan_master'::regclass AND conname = 'fk_penjualan_master_outlet'
    ) THEN
        ALTER TABLE public.t_penjualan_master
            ADD CONSTRAINT fk_penjualan_master_outlet
            FOREIGN KEY (outlet_id) REFERENCES public.t_org_outlet (outlet_id) ON DELETE SET NULL NOT VALID;
        ALTER TABLE public.t_penjualan_master VALIDATE CONSTRAINT fk_penjualan_master_outlet;
    END IF;

    IF NOT EXISTS (
        SELECT 1 FROM pg_constraint WHERE conrelid = 'public.t_penjualan_master'::regclass AND conname = 'fk_penjualan_master_branch'
    ) THEN
        ALTER TABLE public.t_penjualan_master
            ADD CONSTRAINT fk_penjualan_master_branch
            FOREIGN KEY (branch_id) REFERENCES public.t_org_branch (branch_id) ON DELETE SET NULL NOT VALID;
        ALTER TABLE public.t_penjualan_master VALIDATE CONSTRAINT fk_penjualan_master_branch;
    END IF;

    IF NOT EXISTS (
        SELECT 1 FROM pg_constraint WHERE conrelid = 'public.t_penjualan_master'::regclass AND conname = 'fk_penjualan_master_entity'
    ) THEN
        ALTER TABLE public.t_penjualan_master
            ADD CONSTRAINT fk_penjualan_master_entity
            FOREIGN KEY (entity_id) REFERENCES public.t_org_entity (entity_id) ON DELETE SET NULL NOT VALID;
        ALTER TABLE public.t_penjualan_master VALIDATE CONSTRAINT fk_penjualan_master_entity;
    END IF;
END $$;

CREATE INDEX IF NOT EXISTS idx_penjualan_master_org_date
    ON public.t_penjualan_master (tenant_id, entity_id, branch_id, outlet_id, tanggal DESC);

COMMIT;
