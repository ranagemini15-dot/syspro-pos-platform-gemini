BEGIN;

-- =============================================================================
-- 000034_central_release_and_payment_channel_scoping.up.sql
-- Central Release Distribution Control, Outlet Payment/QRIS Channel Control,
-- WMS Rack/Bin Metadata, and Backoffice Warehouse Management Menu Registration:
--   1. Add release_scope & target_outlet_types on t_discount_rules, t_promotion,
--      t_event, t_price_list, t_paket, t_bank, t_pay_methode
--   2. Add branch_id & outlet_id on t_bank and entity_id/branch_id/outlet_id on t_pay_methode
--   3. Create reusable Multi-Target Scope Assignment table: public.t_org_scope_target
--      (supports multi-select Entity/Branch/Outlet/OutletType with INCLUDE/EXCLUDE rules)
--   4. Create granular Payment/Bank/QRIS per-Outlet control: public.t_payment_channel_config
--   5. Enrich public.t_inv_location with WMS aisle/rack/bin/is_default/audit metadata
--   6. Register menu "Gudang & Rak (Warehouse)" (/backoffice/warehouses) in public.t_menu
-- =============================================================================

-- -----------------------------------------------------------------------------
-- 1. CENTRAL RELEASE SCOPE ON TRANSACTIONAL MASTERS
-- -----------------------------------------------------------------------------
ALTER TABLE public.t_discount_rules
    ADD COLUMN IF NOT EXISTS release_scope       VARCHAR(30) NOT NULL DEFAULT 'ALL_TENANT',
    ADD COLUMN IF NOT EXISTS target_outlet_types TEXT[];

ALTER TABLE public.t_promotion
    ADD COLUMN IF NOT EXISTS release_scope       VARCHAR(30) NOT NULL DEFAULT 'ALL_TENANT',
    ADD COLUMN IF NOT EXISTS target_outlet_types TEXT[];

ALTER TABLE public.t_event
    ADD COLUMN IF NOT EXISTS release_scope       VARCHAR(30) NOT NULL DEFAULT 'ALL_TENANT',
    ADD COLUMN IF NOT EXISTS target_outlet_types TEXT[];

ALTER TABLE public.t_price_list
    ADD COLUMN IF NOT EXISTS release_scope       VARCHAR(30) NOT NULL DEFAULT 'ALL_TENANT',
    ADD COLUMN IF NOT EXISTS target_outlet_types TEXT[];

ALTER TABLE public.t_paket
    ADD COLUMN IF NOT EXISTS branch_id           BIGINT,
    ADD COLUMN IF NOT EXISTS outlet_id           BIGINT,
    ADD COLUMN IF NOT EXISTS release_scope       VARCHAR(30) NOT NULL DEFAULT 'ALL_TENANT',
    ADD COLUMN IF NOT EXISTS target_outlet_types TEXT[];

ALTER TABLE public.t_bank
    ADD COLUMN IF NOT EXISTS branch_id           BIGINT,
    ADD COLUMN IF NOT EXISTS outlet_id           BIGINT,
    ADD COLUMN IF NOT EXISTS release_scope       VARCHAR(30) NOT NULL DEFAULT 'ALL_TENANT',
    ADD COLUMN IF NOT EXISTS target_outlet_types TEXT[];

ALTER TABLE public.t_pay_methode
    ADD COLUMN IF NOT EXISTS entity_id           BIGINT,
    ADD COLUMN IF NOT EXISTS branch_id           BIGINT,
    ADD COLUMN IF NOT EXISTS outlet_id           BIGINT,
    ADD COLUMN IF NOT EXISTS release_scope       VARCHAR(30) NOT NULL DEFAULT 'ALL_TENANT',
    ADD COLUMN IF NOT EXISTS target_outlet_types TEXT[];

-- Add CHECK constraints for release_scope & FKs idempotently
DO $$
DECLARE
    v_tbl TEXT;
BEGIN
    FOREACH v_tbl IN ARRAY ARRAY[
        't_discount_rules', 't_promotion', 't_event', 't_price_list',
        't_paket', 't_bank', 't_pay_methode'
    ]
    LOOP
        IF NOT EXISTS (
            SELECT 1 FROM pg_constraint
            WHERE conrelid = ('public.' || v_tbl)::regclass
              AND conname = 'chk_' || v_tbl || '_release_scope'
        ) THEN
            EXECUTE format(
                'ALTER TABLE public.%I ADD CONSTRAINT %I CHECK (release_scope IN (''ALL_TENANT'', ''BY_OUTLET_TYPE'', ''SPECIFIC_TARGETS''))',
                v_tbl, 'chk_' || v_tbl || '_release_scope'
            );
        END IF;
    END LOOP;

    -- Additional org FKs on t_paket, t_bank, t_pay_methode
    IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conrelid = 'public.t_paket'::regclass AND conname = 'fk_t_paket_branch') THEN
        ALTER TABLE public.t_paket ADD CONSTRAINT fk_t_paket_branch FOREIGN KEY (branch_id) REFERENCES public.t_org_branch (branch_id) ON DELETE SET NULL;
    END IF;
    IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conrelid = 'public.t_paket'::regclass AND conname = 'fk_t_paket_outlet') THEN
        ALTER TABLE public.t_paket ADD CONSTRAINT fk_t_paket_outlet FOREIGN KEY (outlet_id) REFERENCES public.t_org_outlet (outlet_id) ON DELETE SET NULL;
    END IF;

    IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conrelid = 'public.t_bank'::regclass AND conname = 'fk_t_bank_branch') THEN
        ALTER TABLE public.t_bank ADD CONSTRAINT fk_t_bank_branch FOREIGN KEY (branch_id) REFERENCES public.t_org_branch (branch_id) ON DELETE SET NULL;
    END IF;
    IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conrelid = 'public.t_bank'::regclass AND conname = 'fk_t_bank_outlet') THEN
        ALTER TABLE public.t_bank ADD CONSTRAINT fk_t_bank_outlet FOREIGN KEY (outlet_id) REFERENCES public.t_org_outlet (outlet_id) ON DELETE SET NULL;
    END IF;

    IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conrelid = 'public.t_pay_methode'::regclass AND conname = 'fk_t_pay_methode_entity') THEN
        ALTER TABLE public.t_pay_methode ADD CONSTRAINT fk_t_pay_methode_entity FOREIGN KEY (entity_id) REFERENCES public.t_org_entity (entity_id) ON DELETE SET NULL;
    END IF;
    IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conrelid = 'public.t_pay_methode'::regclass AND conname = 'fk_t_pay_methode_branch') THEN
        ALTER TABLE public.t_pay_methode ADD CONSTRAINT fk_t_pay_methode_branch FOREIGN KEY (branch_id) REFERENCES public.t_org_branch (branch_id) ON DELETE SET NULL;
    END IF;
    IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conrelid = 'public.t_pay_methode'::regclass AND conname = 'fk_t_pay_methode_outlet') THEN
        ALTER TABLE public.t_pay_methode ADD CONSTRAINT fk_t_pay_methode_outlet FOREIGN KEY (outlet_id) REFERENCES public.t_org_outlet (outlet_id) ON DELETE SET NULL;
    END IF;
END $$;

-- Backfill t_bank.outlet_id from legacy bank_pameran_id -> t_pameran.outlet_id when present
UPDATE public.t_bank b
SET outlet_id = p.outlet_id,
    branch_id = COALESCE(b.branch_id, o.branch_id),
    entity_id = COALESCE(b.entity_id, o.entity_id),
    release_scope = 'SPECIFIC_TARGETS'
FROM public.t_pameran p
JOIN public.t_org_outlet o ON o.outlet_id = p.outlet_id
WHERE b.bank_pameran_id IS NOT NULL
  AND b.outlet_id IS NULL
  AND p.pameran_id = b.bank_pameran_id;

-- Normalize release_scope when explicit single-target org columns are already populated
UPDATE public.t_discount_rules
SET release_scope = 'SPECIFIC_TARGETS'
WHERE release_scope = 'ALL_TENANT'
  AND (entity_id IS NOT NULL OR branch_id IS NOT NULL OR outlet_id IS NOT NULL);

UPDATE public.t_promotion
SET release_scope = 'SPECIFIC_TARGETS'
WHERE release_scope = 'ALL_TENANT'
  AND (entity_id IS NOT NULL OR branch_id IS NOT NULL OR outlet_id IS NOT NULL);

UPDATE public.t_event
SET release_scope = 'SPECIFIC_TARGETS'
WHERE release_scope = 'ALL_TENANT'
  AND (entity_id IS NOT NULL OR branch_id IS NOT NULL OR outlet_id IS NOT NULL);

UPDATE public.t_price_list
SET release_scope = 'SPECIFIC_TARGETS'
WHERE release_scope = 'ALL_TENANT'
  AND (entity_id IS NOT NULL OR branch_id IS NOT NULL OR outlet_id IS NOT NULL);

CREATE INDEX IF NOT EXISTS idx_t_bank_scope        ON public.t_bank (tenant_id, entity_id, branch_id, outlet_id, is_active);
CREATE INDEX IF NOT EXISTS idx_t_pay_methode_scope ON public.t_pay_methode (tenant_id, entity_id, branch_id, outlet_id);

-- -----------------------------------------------------------------------------
-- 2. MULTI-TARGET SCOPE ASSIGNMENT TABLE (INCLUDE / EXCLUDE MATRIX)
-- -----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.t_org_scope_target (
    target_id      BIGSERIAL PRIMARY KEY,
    tenant_id      BIGINT      NOT NULL REFERENCES public.t_org_tenant (tenant_id) ON DELETE RESTRICT,
    resource_type  VARCHAR(40) NOT NULL
        CHECK (resource_type IN ('DISCOUNT_RULE','PROMOTION','EVENT','PRICE_LIST','PAKET','BANK','PAYMENT_METHOD')),
    resource_id    VARCHAR(64) NOT NULL,
    rule_effect    VARCHAR(16) NOT NULL DEFAULT 'INCLUDE'
        CHECK (rule_effect IN ('INCLUDE','EXCLUDE')),
    entity_id      BIGINT               REFERENCES public.t_org_entity (entity_id) ON DELETE CASCADE,
    branch_id      BIGINT               REFERENCES public.t_org_branch (branch_id) ON DELETE CASCADE,
    outlet_id      BIGINT               REFERENCES public.t_org_outlet (outlet_id) ON DELETE CASCADE,
    outlet_type    VARCHAR(30),
    is_active      BOOLEAN     NOT NULL DEFAULT TRUE,
    created_by     VARCHAR(50),
    created_at     TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    CONSTRAINT chk_org_scope_target_has_dimension
        CHECK (entity_id IS NOT NULL OR branch_id IS NOT NULL OR outlet_id IS NOT NULL OR NULLIF(BTRIM(COALESCE(outlet_type, '')), '') IS NOT NULL)
);

CREATE INDEX IF NOT EXISTS idx_org_scope_target_lookup
    ON public.t_org_scope_target (tenant_id, resource_type, resource_id, rule_effect, is_active);
CREATE INDEX IF NOT EXISTS idx_org_scope_target_outlet
    ON public.t_org_scope_target (tenant_id, outlet_id, resource_type) WHERE outlet_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_org_scope_target_entity
    ON public.t_org_scope_target (tenant_id, entity_id, resource_type) WHERE entity_id IS NOT NULL;

-- -----------------------------------------------------------------------------
-- 3. GRANULAR PAYMENT / BANK / QRIS CHANNEL CONFIG PER ENTITY / BRANCH / OUTLET
-- -----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.t_payment_channel_config (
    config_id           BIGSERIAL PRIMARY KEY,
    tenant_id           BIGINT        NOT NULL REFERENCES public.t_org_tenant (tenant_id) ON DELETE RESTRICT,
    entity_id           BIGINT                 REFERENCES public.t_org_entity (entity_id) ON DELETE CASCADE,
    branch_id           BIGINT                 REFERENCES public.t_org_branch (branch_id) ON DELETE CASCADE,
    outlet_id           BIGINT                 REFERENCES public.t_org_outlet (outlet_id) ON DELETE CASCADE,
    id_payment          INTEGER       NOT NULL REFERENCES public.t_pay_methode (id_payment) ON DELETE CASCADE,
    bank_id             INTEGER                REFERENCES public.t_bank (bank_id) ON DELETE SET NULL,
    is_enabled          BOOLEAN       NOT NULL DEFAULT TRUE,
    is_default          BOOLEAN       NOT NULL DEFAULT FALSE,
    mdr_percent         NUMERIC(6,3)  NOT NULL DEFAULT 0,
    fixed_fee           NUMERIC(18,2) NOT NULL DEFAULT 0,
    qris_nmid_override  VARCHAR(64),
    qris_mid_override   VARCHAR(64),
    qris_raw_override   TEXT,
    notes               TEXT,
    created_by          VARCHAR(50),
    updated_by          VARCHAR(50),
    created_at          TIMESTAMPTZ   NOT NULL DEFAULT NOW(),
    updated_at          TIMESTAMPTZ   NOT NULL DEFAULT NOW()
);

CREATE UNIQUE INDEX IF NOT EXISTS uq_payment_channel_config_scope
    ON public.t_payment_channel_config (
        tenant_id,
        COALESCE(entity_id, 0),
        COALESCE(branch_id, 0),
        COALESCE(outlet_id, 0),
        id_payment,
        COALESCE(bank_id, 0)
    );
CREATE INDEX IF NOT EXISTS idx_payment_channel_config_outlet
    ON public.t_payment_channel_config (tenant_id, outlet_id, is_enabled);

-- -----------------------------------------------------------------------------
-- 4. ENRICH WMS RACK / BIN METADATA ON public.t_inv_location
-- -----------------------------------------------------------------------------
ALTER TABLE public.t_inv_location
    ADD COLUMN IF NOT EXISTS aisle       VARCHAR(30),
    ADD COLUMN IF NOT EXISTS rack        VARCHAR(30),
    ADD COLUMN IF NOT EXISTS bin         VARCHAR(30),
    ADD COLUMN IF NOT EXISTS description TEXT,
    ADD COLUMN IF NOT EXISTS is_default  BOOLEAN     NOT NULL DEFAULT FALSE,
    ADD COLUMN IF NOT EXISTS created_by  VARCHAR(50),
    ADD COLUMN IF NOT EXISTS updated_by  VARCHAR(50),
    ADD COLUMN IF NOT EXISTS created_at  TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    ADD COLUMN IF NOT EXISTS updated_at  TIMESTAMPTZ NOT NULL DEFAULT NOW();

UPDATE public.t_inv_location
SET is_default = TRUE
WHERE UPPER(BTRIM(location_code)) = 'MAIN'
  AND is_default = FALSE;

CREATE UNIQUE INDEX IF NOT EXISTS uq_inv_location_wh_code
    ON public.t_inv_location (warehouse_id, UPPER(BTRIM(location_code)));

-- -----------------------------------------------------------------------------
-- 5. REGISTER BACKOFFICE MENU "Gudang & Rak (Warehouse)" UNDER STRUKTUR ORGANISASI
-- -----------------------------------------------------------------------------
DO $$
DECLARE
    v_parent_id INTEGER;
    v_menu_id   INTEGER;
BEGIN
    SELECT menu_id INTO v_parent_id
    FROM public.t_menu
    WHERE menu_id = 40
       OR (parent_id IS NULL AND LOWER(menu_name) LIKE '%organisasi%')
    ORDER BY CASE WHEN menu_id = 40 THEN 0 ELSE 1 END, menu_id
    LIMIT 1;

    SELECT menu_id INTO v_menu_id
    FROM public.t_menu
    WHERE web_route = '/backoffice/warehouses'
       OR LOWER(COALESCE(form_name, '')) = 'frmmasterwarehouse'
    LIMIT 1;

    IF v_menu_id IS NULL THEN
        SELECT COALESCE(MAX(menu_id), 0) + 1 INTO v_menu_id FROM public.t_menu;
        INSERT INTO public.t_menu (
            menu_id, parent_id, menu_name, menu_caption, menu_icon,
            menu_url, form_name, web_route, is_web_enabled,
            menu_order, is_active, created_at, created_by
        )
        VALUES (
            v_menu_id, v_parent_id, 'Gudang & Rak (Warehouse)', 'Gudang & Rak (Warehouse)', 'warehouse',
            'Retail.frmMasterWarehouse', 'frmMasterWarehouse', '/backoffice/warehouses', TRUE,
            5, TRUE, NOW(), 'SYSTEM'
        );
    ELSE
        UPDATE public.t_menu
        SET parent_id      = COALESCE(v_parent_id, parent_id),
            menu_name      = 'Gudang & Rak (Warehouse)',
            menu_caption   = 'Gudang & Rak (Warehouse)',
            menu_url       = 'Retail.frmMasterWarehouse',
            form_name      = 'frmMasterWarehouse',
            web_route      = '/backoffice/warehouses',
            is_web_enabled = TRUE,
            is_active      = TRUE,
            updated_at     = NOW(),
            updated_by     = 'SYSTEM'
        WHERE menu_id = v_menu_id;
    END IF;

    IF EXISTS (SELECT 1 FROM pg_class WHERE relkind = 'S' AND relname = 't_menu_menu_id_seq') THEN
        PERFORM setval('public.t_menu_menu_id_seq', COALESCE((SELECT MAX(menu_id) FROM public.t_menu), 1), TRUE);
    END IF;

    DELETE FROM public.t_role_menu_access
    WHERE menu_id = v_menu_id AND role_id IN (1, 99);

    INSERT INTO public.t_role_menu_access (role_id, menu_id, can_view, can_add, can_edit, can_delete, created_at, created_by)
    SELECT r.role_id, v_menu_id, TRUE, TRUE, TRUE, TRUE, NOW(), 'SYSTEM'
    FROM public.t_user_role r
    WHERE r.role_id IN (1, 99);
END $$;

COMMIT;
