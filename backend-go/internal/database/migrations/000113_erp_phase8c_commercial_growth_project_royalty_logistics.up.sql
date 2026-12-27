-- 000113_erp_phase8c_commercial_growth_project_royalty_logistics.up.sql
-- ERP Fase 8C: Project/BOQ -> 1-Klik PR & Marketing Order,
--              Sales Plan/Target Import & Sales Funnel Pipeline,
--              Mesin Royalti & Insentif Penjualan,
--              & Smart Logistics (Sub-Location, QR Label Batch & Scan Audit)

BEGIN;

-- ============================================================================
-- 1. EXPAND t_erp_doc_sequence UNTUK PRJ, BOQ, MKO, RYL, INC, QRL
-- ============================================================================
DO $$
BEGIN
    IF EXISTS (
        SELECT 1 FROM pg_constraint
        WHERE conname = 'chk_erp_doc_sequence_doc_type'
          AND conrelid = 'public.t_erp_doc_sequence'::regclass
    ) THEN
        ALTER TABLE public.t_erp_doc_sequence
            DROP CONSTRAINT chk_erp_doc_sequence_doc_type;
    END IF;

    ALTER TABLE public.t_erp_doc_sequence
        ADD CONSTRAINT chk_erp_doc_sequence_doc_type
        CHECK (doc_type IN (
            'POS_INV','POS_RET','PO','IR','GRN','TRF','OPN','IC_INV','CASHFLOW',
            'ASN','STL','RTV','SINV',
            'PR','RFQ','SQ','SO','DO','PICK','PUT','CN','DN','BUD','APR','LC','MOVE','BST',
            'ASM','SCT',
            'MKS','GIR','TI','AR_INV','AP_BIL',
            'EST','PB','RIU',
            'BOM','WO','WOCI','WOR','MWO',
            'MRP','CRQ','DMS',
            'FA','DEP','FXR','ADV','CBG',
            'QCI','NCR','PMT',
            'PRJ','BOQ','MKO','RYL','INC','QRL'
        ));
END $$;

INSERT INTO public.t_erp_doc_sequence (tenant_id, doc_type, prefix, period_format, padding)
SELECT t.tenant_id, d.doc_type, d.prefix, 'YYMM', 5
FROM public.t_org_tenant t
CROSS JOIN (VALUES ('PRJ','PRJ'), ('BOQ','BOQ'), ('MKO','MKO'), ('RYL','RYL'), ('INC','INC'), ('QRL','QRL')) AS d(doc_type, prefix)
WHERE NOT EXISTS (
    SELECT 1 FROM public.t_erp_doc_sequence s
    WHERE s.tenant_id = t.tenant_id
      AND s.entity_id IS NULL
      AND s.outlet_id IS NULL
      AND s.doc_type = d.doc_type
);

-- ============================================================================
-- 2. PROJECT, BOQ -> 1-KLIK PR & MARKETING ORDER (4 TABEL)
-- ============================================================================
CREATE TABLE IF NOT EXISTS public.t_prj_project (
    project_id       BIGSERIAL PRIMARY KEY,
    project_no       VARCHAR(40) NOT NULL,
    tenant_id        BIGINT NOT NULL DEFAULT 1,
    entity_id        BIGINT NOT NULL,
    project_name     VARCHAR(200) NOT NULL,
    project_type     VARCHAR(40) NOT NULL DEFAULT 'PUBLISHING',
    customer_name    VARCHAR(150) NOT NULL DEFAULT '',
    salesperson_name VARCHAR(100) NOT NULL DEFAULT '',
    start_date       DATE NOT NULL DEFAULT CURRENT_DATE,
    end_date         DATE NOT NULL DEFAULT CURRENT_DATE,
    contract_value   NUMERIC(18,2) NOT NULL DEFAULT 0,
    status           VARCHAR(20) NOT NULL DEFAULT 'ACTIVE'
                     CHECK (status IN ('DRAFT','ACTIVE','ON_HOLD','COMPLETED','CANCELLED')),
    notes            TEXT,
    created_by       VARCHAR(60),
    created_at       TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at       TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    CONSTRAINT uq_prj_project_no UNIQUE (tenant_id, project_no)
);

CREATE TABLE IF NOT EXISTS public.t_prj_boq (
    boq_id          BIGSERIAL PRIMARY KEY,
    boq_no          VARCHAR(40) NOT NULL,
    tenant_id       BIGINT NOT NULL DEFAULT 1,
    entity_id       BIGINT NOT NULL,
    project_id      BIGINT NOT NULL REFERENCES public.t_prj_project(project_id) ON DELETE CASCADE,
    warehouse_id    BIGINT NOT NULL DEFAULT 1,
    boq_date        DATE NOT NULL DEFAULT CURRENT_DATE,
    total_est_cost  NUMERIC(18,2) NOT NULL DEFAULT 0,
    status          VARCHAR(20) NOT NULL DEFAULT 'DRAFT'
                    CHECK (status IN ('DRAFT','APPROVED','PR_GENERATED','CLOSED')),
    generated_pr_id BIGINT,
    generated_pr_no VARCHAR(40) NOT NULL DEFAULT '',
    approved_by     VARCHAR(60),
    notes           TEXT,
    created_by      VARCHAR(60),
    created_at      TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    CONSTRAINT uq_prj_boq_no UNIQUE (tenant_id, boq_no)
);

CREATE TABLE IF NOT EXISTS public.t_prj_boq_item (
    boq_item_id      BIGSERIAL PRIMARY KEY,
    boq_id           BIGINT NOT NULL REFERENCES public.t_prj_boq(boq_id) ON DELETE CASCADE,
    seq              INT NOT NULL DEFAULT 1,
    kode_produk      VARCHAR(64) NOT NULL,
    item_desc        VARCHAR(200) NOT NULL DEFAULT '',
    uom              VARCHAR(30) NOT NULL DEFAULT 'PCS',
    qty_plan         NUMERIC(18,3) NOT NULL CHECK (qty_plan > 0),
    qty_pr_generated NUMERIC(18,3) NOT NULL DEFAULT 0,
    est_unit_cost    NUMERIC(18,2) NOT NULL DEFAULT 0,
    est_line_total   NUMERIC(18,2) NOT NULL DEFAULT 0
);

CREATE TABLE IF NOT EXISTS public.t_prj_marketing_order (
    mko_id               BIGSERIAL PRIMARY KEY,
    mko_no               VARCHAR(40) NOT NULL,
    tenant_id            BIGINT NOT NULL DEFAULT 1,
    entity_id            BIGINT NOT NULL,
    project_id           BIGINT REFERENCES public.t_prj_project(project_id),
    customer_name        VARCHAR(150) NOT NULL,
    kode_produk          VARCHAR(64) NOT NULL,
    nama_produk          VARCHAR(200) NOT NULL DEFAULT '',
    qty_order            NUMERIC(18,3) NOT NULL CHECK (qty_order > 0),
    target_delivery_date DATE NOT NULL DEFAULT CURRENT_DATE,
    status               VARCHAR(20) NOT NULL DEFAULT 'OPEN'
                         CHECK (status IN ('OPEN','RELEASED','COMPLETED','CANCELLED')),
    notes                TEXT,
    created_by           VARCHAR(60),
    created_at           TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    CONSTRAINT uq_prj_mko_no UNIQUE (tenant_id, mko_no)
);

-- ============================================================================
-- 3. SALES PLAN, TARGET IMPORT & FUNNEL PIPELINE (3 TABEL)
-- ============================================================================
CREATE TABLE IF NOT EXISTS public.t_sls_plan (
    plan_id      BIGSERIAL PRIMARY KEY,
    tenant_id    BIGINT NOT NULL DEFAULT 1,
    entity_id    BIGINT NOT NULL,
    plan_year    INT NOT NULL,
    plan_month   INT NOT NULL CHECK (plan_month BETWEEN 1 AND 12),
    plan_name    VARCHAR(150) NOT NULL,
    total_target NUMERIC(18,2) NOT NULL DEFAULT 0,
    status       VARCHAR(20) NOT NULL DEFAULT 'ACTIVE'
                 CHECK (status IN ('DRAFT','ACTIVE','CLOSED')),
    created_by   VARCHAR(60),
    created_at   TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    CONSTRAINT uq_sls_plan UNIQUE (tenant_id, entity_id, plan_year, plan_month, plan_name)
);

CREATE TABLE IF NOT EXISTS public.t_sls_plan_target (
    target_id        BIGSERIAL PRIMARY KEY,
    plan_id          BIGINT NOT NULL REFERENCES public.t_sls_plan(plan_id) ON DELETE CASCADE,
    salesperson_name VARCHAR(100) NOT NULL,
    channel          VARCHAR(40) NOT NULL DEFAULT 'B2B',
    kode_produk      VARCHAR(64) NOT NULL DEFAULT '',
    target_qty       NUMERIC(18,3) NOT NULL DEFAULT 0,
    target_amount    NUMERIC(18,2) NOT NULL DEFAULT 0,
    actual_amount    NUMERIC(18,2) NOT NULL DEFAULT 0
);

CREATE TABLE IF NOT EXISTS public.t_sls_funnel_lead (
    lead_id             BIGSERIAL PRIMARY KEY,
    tenant_id           BIGINT NOT NULL DEFAULT 1,
    entity_id           BIGINT NOT NULL,
    lead_title          VARCHAR(200) NOT NULL,
    customer_name       VARCHAR(150) NOT NULL,
    salesperson_name    VARCHAR(100) NOT NULL DEFAULT '',
    stage               VARCHAR(20) NOT NULL DEFAULT 'LEAD'
                        CHECK (stage IN ('LEAD','EST_SQ','SO','WON','LOST')),
    est_value           NUMERIC(18,2) NOT NULL DEFAULT 0,
    probability_pct     INT NOT NULL DEFAULT 25 CHECK (probability_pct BETWEEN 0 AND 100),
    expected_close_date DATE NOT NULL DEFAULT CURRENT_DATE,
    linked_doc_no       VARCHAR(60) NOT NULL DEFAULT '',
    notes               TEXT,
    updated_at          TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    created_by          VARCHAR(60),
    created_at          TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- ============================================================================
-- 4. MESIN ROYALTI & INSENTIF PENJUALAN (5 TABEL)
-- ============================================================================
CREATE TABLE IF NOT EXISTS public.t_sls_royalty_rule (
    rule_id     BIGSERIAL PRIMARY KEY,
    tenant_id   BIGINT NOT NULL DEFAULT 1,
    author_name VARCHAR(150) NOT NULL,
    kode_produk VARCHAR(64) NOT NULL,
    calc_basis  VARCHAR(20) NOT NULL DEFAULT 'PCT_NET_SALES'
                CHECK (calc_basis IN ('PCT_NET_SALES','FIXED_PER_UNIT')),
    rate_value  NUMERIC(18,4) NOT NULL CHECK (rate_value >= 0),
    is_active   BOOLEAN NOT NULL DEFAULT TRUE,
    updated_at  TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    CONSTRAINT uq_sls_royalty_rule UNIQUE (tenant_id, author_name, kode_produk)
);

CREATE TABLE IF NOT EXISTS public.t_sls_royalty_run (
    run_id            BIGSERIAL PRIMARY KEY,
    run_no            VARCHAR(40) NOT NULL,
    tenant_id         BIGINT NOT NULL DEFAULT 1,
    entity_id         BIGINT NOT NULL,
    period_ym         VARCHAR(7) NOT NULL,
    total_sales_basis NUMERIC(18,2) NOT NULL DEFAULT 0,
    total_royalty     NUMERIC(18,2) NOT NULL DEFAULT 0,
    status            VARCHAR(20) NOT NULL DEFAULT 'DRAFT'
                      CHECK (status IN ('DRAFT','APPROVED','PAID')),
    approved_by       VARCHAR(60),
    created_by        VARCHAR(60),
    created_at        TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    CONSTRAINT uq_sls_royalty_run_no UNIQUE (tenant_id, run_no)
);

CREATE TABLE IF NOT EXISTS public.t_sls_royalty_line (
    line_id        BIGSERIAL PRIMARY KEY,
    run_id         BIGINT NOT NULL REFERENCES public.t_sls_royalty_run(run_id) ON DELETE CASCADE,
    author_name    VARCHAR(150) NOT NULL,
    kode_produk    VARCHAR(64) NOT NULL,
    qty_sold       NUMERIC(18,3) NOT NULL DEFAULT 0,
    sales_amount   NUMERIC(18,2) NOT NULL DEFAULT 0,
    calc_basis     VARCHAR(20) NOT NULL,
    rate_value     NUMERIC(18,4) NOT NULL,
    royalty_amount NUMERIC(18,2) NOT NULL
);

CREATE TABLE IF NOT EXISTS public.t_sls_incentive_rule (
    inc_rule_id         BIGSERIAL PRIMARY KEY,
    tenant_id           BIGINT NOT NULL DEFAULT 1,
    rule_name           VARCHAR(120) NOT NULL,
    min_achievement_pct NUMERIC(6,2) NOT NULL,
    max_achievement_pct NUMERIC(6,2) NOT NULL DEFAULT 999,
    bonus_pct           NUMERIC(6,2) NOT NULL DEFAULT 0,
    flat_bonus          NUMERIC(18,2) NOT NULL DEFAULT 0,
    is_active           BOOLEAN NOT NULL DEFAULT TRUE
);

INSERT INTO public.t_sls_incentive_rule (tenant_id, rule_name, min_achievement_pct, max_achievement_pct, bonus_pct, flat_bonus, is_active)
SELECT t.tenant_id, v.name, v.mn, v.mx, v.bp, v.fb, TRUE
FROM public.t_org_tenant t
CROSS JOIN (VALUES
    ('Tier 1 (80-99%)',    80,  99.99,  1.0, 0),
    ('Tier 2 (100-119%)', 100, 119.99,  2.5, 0),
    ('Tier 3 (120%+)',    120, 999.00,  4.0, 0)
) AS v(name, mn, mx, bp, fb)
WHERE NOT EXISTS (
    SELECT 1 FROM public.t_sls_incentive_rule e WHERE e.tenant_id = t.tenant_id AND e.rule_name = v.name
);

CREATE TABLE IF NOT EXISTS public.t_sls_incentive_run (
    inc_run_id       BIGSERIAL PRIMARY KEY,
    run_no           VARCHAR(40) NOT NULL,
    tenant_id        BIGINT NOT NULL DEFAULT 1,
    entity_id        BIGINT NOT NULL,
    period_ym        VARCHAR(7) NOT NULL,
    salesperson_name VARCHAR(100) NOT NULL,
    target_amount    NUMERIC(18,2) NOT NULL DEFAULT 0,
    actual_amount    NUMERIC(18,2) NOT NULL DEFAULT 0,
    achievement_pct  NUMERIC(8,2) NOT NULL DEFAULT 0,
    bonus_amount     NUMERIC(18,2) NOT NULL DEFAULT 0,
    status           VARCHAR(20) NOT NULL DEFAULT 'DRAFT'
                     CHECK (status IN ('DRAFT','APPROVED','PAID')),
    created_by       VARCHAR(60),
    created_at       TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    CONSTRAINT uq_sls_incentive_run_no UNIQUE (tenant_id, run_no)
);

-- ============================================================================
-- 5. SMART LOGISTICS: SUB-LOCATION, QR LABEL & SCAN AUDIT (3 TABEL)
-- ============================================================================
CREATE TABLE IF NOT EXISTS public.t_wms_sub_location (
    sub_loc_id   BIGSERIAL PRIMARY KEY,
    tenant_id    BIGINT NOT NULL DEFAULT 1,
    warehouse_id BIGINT NOT NULL,
    zone_code    VARCHAR(30) NOT NULL,
    aisle_code   VARCHAR(30) NOT NULL DEFAULT 'A1',
    rack_code    VARCHAR(30) NOT NULL DEFAULT 'R1',
    bin_code     VARCHAR(40) NOT NULL,
    full_code    VARCHAR(120) NOT NULL,
    capacity_qty NUMERIC(18,3) NOT NULL DEFAULT 0,
    is_active    BOOLEAN NOT NULL DEFAULT TRUE,
    CONSTRAINT uq_wms_sub_loc UNIQUE (tenant_id, warehouse_id, full_code)
);

CREATE TABLE IF NOT EXISTS public.t_wms_qr_label (
    qr_id           BIGSERIAL PRIMARY KEY,
    qr_code         VARCHAR(80) NOT NULL,
    tenant_id       BIGINT NOT NULL DEFAULT 1,
    label_type      VARCHAR(25) NOT NULL DEFAULT 'LOCATION'
                    CHECK (label_type IN ('LOCATION','SKU','PALLET','ASSET')),
    ref_code        VARCHAR(80) NOT NULL,
    label_title     VARCHAR(180) NOT NULL,
    print_count     INT NOT NULL DEFAULT 0,
    last_printed_at TIMESTAMPTZ,
    created_by      VARCHAR(60),
    created_at      TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    CONSTRAINT uq_wms_qr_code UNIQUE (tenant_id, qr_code)
);

CREATE TABLE IF NOT EXISTS public.t_wms_scan_audit_log (
    scan_id       BIGSERIAL PRIMARY KEY,
    tenant_id     BIGINT NOT NULL DEFAULT 1,
    qr_code       VARCHAR(80) NOT NULL,
    scan_mode     VARCHAR(20) NOT NULL DEFAULT 'QR'
                  CHECK (scan_mode IN ('QR','RFID','BARCODE')),
    location_code VARCHAR(80) NOT NULL DEFAULT '',
    scanned_qty   NUMERIC(18,3) NOT NULL DEFAULT 1,
    scanned_by    VARCHAR(60),
    scanned_at    TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- ============================================================================
-- 6. MENU REGISTRATION (frmERPCommercialGrowth)
-- ============================================================================
DO $$
DECLARE
    v_menu_id INT;
    v_parent_id INT := 6;
    v_is_active_bool BOOLEAN := FALSE;
    v_role_id INT;
BEGIN
    SELECT data_type = 'boolean'
    INTO v_is_active_bool
    FROM information_schema.columns
    WHERE table_schema = 'public' AND table_name = 't_menu' AND column_name = 'is_active';

    SELECT menu_id INTO v_menu_id
    FROM public.t_menu
    WHERE form_name = 'frmERPCommercialGrowth' OR web_route = '/backoffice/erp-commercial-growth'
    LIMIT 1;

    IF v_menu_id IS NULL THEN
        SELECT COALESCE(MAX(menu_id), 123) + 1 INTO v_menu_id FROM public.t_menu;
        IF v_is_active_bool THEN
            INSERT INTO public.t_menu (
                menu_id, parent_id, menu_name, menu_caption, menu_icon,
                menu_url, form_name, web_route, menu_order, is_active, is_web_enabled,
                created_by, created_at, updated_by, updated_at
            ) VALUES (
                v_menu_id, v_parent_id, 'Project/BOQ, Funnel, Royalti & Smart Logistics', 'Project/BOQ, Funnel, Royalti & Smart Logistics', 'chart_icon',
                'Retail.frmERPCommercialGrowth', 'frmERPCommercialGrowth', '/backoffice/erp-commercial-growth', 25, TRUE, TRUE,
                'migration-000113', NOW(), 'migration-000113', NOW()
            );
        ELSE
            INSERT INTO public.t_menu (
                menu_id, parent_id, menu_name, menu_caption, menu_icon,
                menu_url, form_name, web_route, menu_order, is_active, is_web_enabled,
                created_by, created_at, updated_by, updated_at
            ) VALUES (
                v_menu_id, v_parent_id, 'Project/BOQ, Funnel, Royalti & Smart Logistics', 'Project/BOQ, Funnel, Royalti & Smart Logistics', 'chart_icon',
                'Retail.frmERPCommercialGrowth', 'frmERPCommercialGrowth', '/backoffice/erp-commercial-growth', 25, 'Y', TRUE,
                'migration-000113', NOW(), 'migration-000113', NOW()
            );
        END IF;
    ELSE
        UPDATE public.t_menu
        SET parent_id      = COALESCE(v_parent_id, parent_id),
            menu_name      = 'Project/BOQ, Funnel, Royalti & Smart Logistics',
            menu_caption   = 'Project/BOQ, Funnel, Royalti & Smart Logistics',
            menu_icon      = 'chart_icon',
            menu_url       = 'Retail.frmERPCommercialGrowth',
            form_name      = 'frmERPCommercialGrowth',
            web_route      = '/backoffice/erp-commercial-growth',
            menu_order     = 25,
            is_web_enabled = TRUE,
            updated_by     = 'migration-000113',
            updated_at     = NOW()
        WHERE menu_id = v_menu_id;

        IF v_is_active_bool THEN
            EXECUTE 'UPDATE public.t_menu SET is_active = TRUE WHERE menu_id = $1' USING v_menu_id;
        ELSE
            EXECUTE 'UPDATE public.t_menu SET is_active = ''Y'' WHERE menu_id = $1' USING v_menu_id;
        END IF;
    END IF;

    DELETE FROM public.t_role_menu_access
    WHERE menu_id = v_menu_id AND role_id IN (1, 2, 3, 4, 5, 6, 99);

    INSERT INTO public.t_role_menu_access (
        role_id, menu_id, can_view, can_add, can_edit, can_delete,
        created_by, created_at, updated_by, updated_at
    )
    SELECT r.role_id, v_menu_id, TRUE, (r.role_id IN (1, 4, 5, 6, 99)), (r.role_id IN (1, 4, 5, 6, 99)), (r.role_id IN (1, 99)),
           'migration-000113', NOW(), 'migration-000113', NOW()
    FROM public.t_user_role r
    WHERE r.role_id IN (1, 3, 4, 5, 6, 99);

    FOR v_role_id IN
        SELECT role_id FROM public.t_user_role
        WHERE role_id NOT IN (1, 2, 3, 4, 5, 6, 99)
          AND (
              LOWER(COALESCE(role_name, '')) LIKE '%sales%'
              OR LOWER(COALESCE(role_name, '')) LIKE '%marketing%'
              OR LOWER(COALESCE(role_name, '')) LIKE '%manager%'
              OR LOWER(COALESCE(role_name, '')) LIKE '%finance%'
          )
    LOOP
        DELETE FROM public.t_role_menu_access WHERE menu_id = v_menu_id AND role_id = v_role_id;
        INSERT INTO public.t_role_menu_access (
            role_id, menu_id, can_view, can_add, can_edit, can_delete,
            created_by, created_at, updated_by, updated_at
        ) VALUES (
            v_role_id, v_menu_id, TRUE, FALSE, FALSE, FALSE,
            'migration-000113', NOW(), 'migration-000113', NOW()
        );
    END LOOP;

    IF pg_get_serial_sequence('public.t_menu', 'menu_id') IS NOT NULL THEN
        PERFORM setval(
            pg_get_serial_sequence('public.t_menu', 'menu_id'),
            COALESCE((SELECT MAX(menu_id) FROM public.t_menu), 1),
            TRUE
        );
    END IF;
END $$;

COMMIT;
