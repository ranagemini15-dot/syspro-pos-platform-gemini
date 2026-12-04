BEGIN;

-- =============================================================================
-- 000032_entity_scoping_and_warehouse_foundation.up.sql
-- Phase 4 ERP-Grade Entity Isolation & Multi-Warehouse Foundation:
--   1. Add Hierarchical Scope (entity_id = NULL -> Semua PT / Holding, Non-NULL -> Khusus PT)
--      on t_produk, t_kategori, t_suplier, t_paket, t_discount_rules, t_promotion, t_event
--   2. Add 4-level targeting (branch_id, outlet_id nullable) on t_discount_rules, t_promotion, t_event
--   3. Upgrade t_inv_warehouse with (tenant_id, entity_id, branch_id nullable, outlet_id)
--      & link t_org_outlet.default_warehouse_id with automatic default warehouse backfill
-- =============================================================================

-- -----------------------------------------------------------------------------
-- 1. ENTITY-LEVEL SCOPING ON CATALOG & PROMO MASTERS
-- -----------------------------------------------------------------------------
ALTER TABLE public.t_produk         ADD COLUMN IF NOT EXISTS entity_id BIGINT;
ALTER TABLE public.t_kategori       ADD COLUMN IF NOT EXISTS entity_id BIGINT;
ALTER TABLE public.t_suplier        ADD COLUMN IF NOT EXISTS entity_id BIGINT;
ALTER TABLE public.t_paket          ADD COLUMN IF NOT EXISTS entity_id BIGINT;

ALTER TABLE public.t_discount_rules
    ADD COLUMN IF NOT EXISTS entity_id BIGINT,
    ADD COLUMN IF NOT EXISTS branch_id BIGINT,
    ADD COLUMN IF NOT EXISTS outlet_id BIGINT;

ALTER TABLE public.t_promotion
    ADD COLUMN IF NOT EXISTS entity_id BIGINT,
    ADD COLUMN IF NOT EXISTS branch_id BIGINT,
    ADD COLUMN IF NOT EXISTS outlet_id BIGINT;

ALTER TABLE public.t_event
    ADD COLUMN IF NOT EXISTS entity_id BIGINT,
    ADD COLUMN IF NOT EXISTS branch_id BIGINT,
    ADD COLUMN IF NOT EXISTS outlet_id BIGINT;

-- Foreign Keys for entity_id (ON DELETE SET NULL keeps data safe if entity archived)
DO $$
DECLARE
    v_tbl TEXT;
BEGIN
    FOREACH v_tbl IN ARRAY ARRAY[
        't_produk', 't_kategori', 't_suplier', 't_paket',
        't_discount_rules', 't_promotion', 't_event'
    ]
    LOOP
        IF NOT EXISTS (
            SELECT 1 FROM pg_constraint
            WHERE conrelid = ('public.' || v_tbl)::regclass
              AND conname = 'fk_' || v_tbl || '_entity'
        ) THEN
            EXECUTE format(
                'ALTER TABLE public.%I ADD CONSTRAINT %I FOREIGN KEY (entity_id) REFERENCES public.t_org_entity (entity_id) ON DELETE SET NULL',
                v_tbl, 'fk_' || v_tbl || '_entity'
            );
        END IF;
    END LOOP;
END $$;

DO $$
DECLARE
    v_tbl TEXT;
BEGIN
    FOREACH v_tbl IN ARRAY ARRAY['t_discount_rules', 't_promotion', 't_event']
    LOOP
        IF NOT EXISTS (
            SELECT 1 FROM pg_constraint
            WHERE conrelid = ('public.' || v_tbl)::regclass
              AND conname = 'fk_' || v_tbl || '_branch'
        ) THEN
            EXECUTE format(
                'ALTER TABLE public.%I ADD CONSTRAINT %I FOREIGN KEY (branch_id) REFERENCES public.t_org_branch (branch_id) ON DELETE SET NULL',
                v_tbl, 'fk_' || v_tbl || '_branch'
            );
        END IF;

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

-- Composite indexes for fast entity-scoped lookups
CREATE INDEX IF NOT EXISTS idx_t_produk_tenant_entity     ON public.t_produk (tenant_id, entity_id, status_aktif);
CREATE INDEX IF NOT EXISTS idx_t_kategori_tenant_entity   ON public.t_kategori (tenant_id, entity_id);
CREATE INDEX IF NOT EXISTS idx_t_suplier_tenant_entity    ON public.t_suplier (tenant_id, entity_id);
CREATE INDEX IF NOT EXISTS idx_t_paket_tenant_entity      ON public.t_paket (tenant_id, entity_id);
CREATE INDEX IF NOT EXISTS idx_t_discount_rules_scope     ON public.t_discount_rules (tenant_id, entity_id, branch_id, outlet_id);
CREATE INDEX IF NOT EXISTS idx_t_promotion_scope          ON public.t_promotion (tenant_id, entity_id, branch_id, outlet_id);
CREATE INDEX IF NOT EXISTS idx_t_event_scope              ON public.t_event (tenant_id, entity_id, branch_id, outlet_id);

-- -----------------------------------------------------------------------------
-- 2. MULTI-WAREHOUSE FOUNDATION (t_inv_warehouse <-> t_org_outlet)
-- -----------------------------------------------------------------------------
ALTER TABLE public.t_inv_warehouse
    ADD COLUMN IF NOT EXISTS tenant_id BIGINT,
    ADD COLUMN IF NOT EXISTS entity_id BIGINT,
    ADD COLUMN IF NOT EXISTS outlet_id BIGINT;

-- Allow branch_id to be NULL for Entity-level Central Distribution Centers (CENTRAL_DC)
ALTER TABLE public.t_inv_warehouse
    ALTER COLUMN branch_id DROP NOT NULL;

DO $$
BEGIN
    IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conrelid = 'public.t_inv_warehouse'::regclass AND conname = 'fk_inv_warehouse_tenant_entity') THEN
        ALTER TABLE public.t_inv_warehouse
            ADD CONSTRAINT fk_inv_warehouse_tenant_entity
            FOREIGN KEY (tenant_id, entity_id)
            REFERENCES public.t_org_entity (tenant_id, entity_id)
            ON UPDATE CASCADE;
    END IF;

    IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conrelid = 'public.t_inv_warehouse'::regclass AND conname = 'fk_inv_warehouse_outlet') THEN
        ALTER TABLE public.t_inv_warehouse
            ADD CONSTRAINT fk_inv_warehouse_outlet
            FOREIGN KEY (outlet_id)
            REFERENCES public.t_org_outlet (outlet_id)
            ON DELETE SET NULL;
    END IF;
END $$;

CREATE INDEX IF NOT EXISTS idx_inv_warehouse_org ON public.t_inv_warehouse (tenant_id, entity_id, branch_id, outlet_id);

-- Add default_warehouse_id pointer on t_org_outlet
ALTER TABLE public.t_org_outlet
    ADD COLUMN IF NOT EXISTS default_warehouse_id BIGINT;

DO $$
BEGIN
    IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conrelid = 'public.t_org_outlet'::regclass AND conname = 'fk_org_outlet_default_warehouse') THEN
        ALTER TABLE public.t_org_outlet
            ADD CONSTRAINT fk_org_outlet_default_warehouse
            FOREIGN KEY (default_warehouse_id)
            REFERENCES public.t_inv_warehouse (warehouse_id)
            ON DELETE SET NULL;
    END IF;
END $$;

-- Seed 1 default operational warehouse for every active outlet that does not yet have one
DO $$
DECLARE
    rec RECORD;
    v_wh_id BIGINT;
    v_wh_code TEXT;
    v_wh_type TEXT;
BEGIN
    FOR rec IN
        SELECT o.outlet_id, o.tenant_id, o.entity_id, o.branch_id,
               o.outlet_code, o.outlet_name, COALESCE(NULLIF(BTRIM(o.outlet_type), ''), 'STORE') AS otype,
               o.alamat, o.phone
        FROM public.t_org_outlet o
        WHERE o.default_warehouse_id IS NULL
          AND o.tenant_id IS NOT NULL
          AND o.entity_id IS NOT NULL
        ORDER BY o.outlet_id ASC
    LOOP
        v_wh_code := 'WH-' || UPPER(BTRIM(rec.outlet_code));
        IF UPPER(rec.otype) IN ('EXHIBITION', 'POPUP') THEN
            v_wh_type := 'EXHIBITION_STOCK';
        ELSIF UPPER(rec.otype) = 'WAREHOUSE' THEN
            v_wh_type := 'CENTRAL_DC';
        ELSE
            v_wh_type := 'STORE_STOCK';
        END IF;

        SELECT warehouse_id INTO v_wh_id
        FROM public.t_inv_warehouse
        WHERE outlet_id = rec.outlet_id OR LOWER(warehouse_code) = LOWER(v_wh_code)
        LIMIT 1;

        IF v_wh_id IS NULL THEN
            INSERT INTO public.t_inv_warehouse (
                tenant_id, entity_id, branch_id, outlet_id,
                warehouse_code, warehouse_name, warehouse_type,
                address, phone, allow_negative_stock, is_active, created_by, created_at
            )
            VALUES (
                rec.tenant_id, rec.entity_id, rec.branch_id, rec.outlet_id,
                v_wh_code, 'Gudang ' || rec.outlet_name, v_wh_type,
                rec.alamat, rec.phone, TRUE, TRUE, 'migration_000032', NOW()
            )
            RETURNING warehouse_id INTO v_wh_id;
        END IF;

        UPDATE public.t_org_outlet
        SET default_warehouse_id = v_wh_id
        WHERE outlet_id = rec.outlet_id;
    END LOOP;
END $$;

COMMIT;
