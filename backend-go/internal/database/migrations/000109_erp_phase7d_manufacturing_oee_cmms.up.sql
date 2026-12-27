-- 000109_erp_phase7d_manufacturing_oee_cmms.up.sql
-- ERP Fase 7D: Manufacturing Core (Multi-Level BOM, Work Center & Routing),
--              Work Order Lifecycle (WO -> WOCI -> LBRF OEE -> WOR), & Machine CMMS

BEGIN;

-- ============================================================================
-- 1. EXPAND t_erp_doc_sequence UNTUK BOM, WO, WOCI, WOR, MWO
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
            'BOM','WO','WOCI','WOR','MWO'
        ));
END $$;

INSERT INTO public.t_erp_doc_sequence (tenant_id, doc_type, prefix, period_format, padding)
SELECT t.tenant_id, d.doc_type, d.prefix, 'YYMM', 5
FROM public.t_org_tenant t
CROSS JOIN (VALUES
    ('BOM', 'BOM'),
    ('WO', 'WO'),
    ('WOCI', 'WOCI'),
    ('WOR', 'WOR'),
    ('MWO', 'MWO')
) AS d(doc_type, prefix)
WHERE NOT EXISTS (
    SELECT 1 FROM public.t_erp_doc_sequence s
    WHERE s.tenant_id = t.tenant_id
      AND s.entity_id IS NULL
      AND s.outlet_id IS NULL
      AND s.doc_type = d.doc_type
);

-- ============================================================================
-- 2. MULTI-LEVEL BOM (t_mfg_bom & t_mfg_bom_item)
-- ============================================================================
CREATE TABLE IF NOT EXISTS public.t_mfg_bom (
    bom_id             BIGSERIAL PRIMARY KEY,
    bom_code           VARCHAR(40) NOT NULL,
    tenant_id          BIGINT NOT NULL DEFAULT 1,
    entity_id          BIGINT NOT NULL,
    parent_kode_produk VARCHAR(64) NOT NULL,
    parent_nama_produk VARCHAR(200) NOT NULL DEFAULT '',
    bom_version        VARCHAR(20) NOT NULL DEFAULT '1.0',
    base_qty           NUMERIC(18,3) NOT NULL DEFAULT 1 CHECK (base_qty > 0),
    yield_pct          NUMERIC(6,2) NOT NULL DEFAULT 100,
    is_active          BOOLEAN NOT NULL DEFAULT TRUE,
    notes              TEXT,
    created_by         VARCHAR(60),
    created_at         TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at         TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    CONSTRAINT uq_mfg_bom_code UNIQUE (tenant_id, bom_code)
);

CREATE TABLE IF NOT EXISTS public.t_mfg_bom_item (
    bom_item_id           BIGSERIAL PRIMARY KEY,
    bom_id                BIGINT NOT NULL REFERENCES public.t_mfg_bom(bom_id) ON DELETE CASCADE,
    seq                   INT NOT NULL DEFAULT 1,
    component_kode_produk VARCHAR(64) NOT NULL,
    component_nama_produk VARCHAR(200) NOT NULL DEFAULT '',
    qty_per_base          NUMERIC(18,4) NOT NULL CHECK (qty_per_base > 0),
    insheet_pct           NUMERIC(6,2) NOT NULL DEFAULT 0,
    scrap_pct             NUMERIC(6,2) NOT NULL DEFAULT 0,
    lead_time_offset_days INT NOT NULL DEFAULT 0,
    is_phantom            BOOLEAN NOT NULL DEFAULT FALSE,
    op_seq                INT NOT NULL DEFAULT 10,
    notes                 TEXT
);

-- ============================================================================
-- 3. WORK CENTER & STANDARD ROUTING
-- ============================================================================
CREATE TABLE IF NOT EXISTS public.t_mfg_work_center (
    work_center_id          BIGSERIAL PRIMARY KEY,
    tenant_id               BIGINT NOT NULL DEFAULT 1,
    entity_id               BIGINT NOT NULL,
    wc_code                 VARCHAR(40) NOT NULL,
    wc_name                 VARCHAR(150) NOT NULL,
    department              VARCHAR(80) NOT NULL DEFAULT 'Produksi',
    labor_rate_per_hour     NUMERIC(18,2) NOT NULL DEFAULT 0,
    machine_bop_rate_per_hour NUMERIC(18,2) NOT NULL DEFAULT 0,
    daily_capacity_hours    NUMERIC(8,2) NOT NULL DEFAULT 8,
    efficiency_pct          NUMERIC(6,2) NOT NULL DEFAULT 85,
    is_active               BOOLEAN NOT NULL DEFAULT TRUE,
    created_at              TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at              TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    CONSTRAINT uq_mfg_wc_code UNIQUE (tenant_id, wc_code)
);

CREATE TABLE IF NOT EXISTS public.t_mfg_routing (
    routing_id   BIGSERIAL PRIMARY KEY,
    tenant_id    BIGINT NOT NULL DEFAULT 1,
    entity_id    BIGINT NOT NULL,
    routing_code VARCHAR(40) NOT NULL,
    routing_name VARCHAR(160) NOT NULL,
    kode_produk  VARCHAR(64) NOT NULL DEFAULT '',
    is_active    BOOLEAN NOT NULL DEFAULT TRUE,
    created_at   TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    CONSTRAINT uq_mfg_routing_code UNIQUE (tenant_id, routing_code)
);

CREATE TABLE IF NOT EXISTS public.t_mfg_routing_op (
    op_id                BIGSERIAL PRIMARY KEY,
    routing_id           BIGINT NOT NULL REFERENCES public.t_mfg_routing(routing_id) ON DELETE CASCADE,
    op_seq               INT NOT NULL DEFAULT 10,
    work_center_id       BIGINT NOT NULL REFERENCES public.t_mfg_work_center(work_center_id),
    op_name              VARCHAR(150) NOT NULL,
    setup_minutes        NUMERIC(10,2) NOT NULL DEFAULT 0,
    run_minutes_per_unit NUMERIC(10,4) NOT NULL DEFAULT 0,
    ideal_rate_per_hour  NUMERIC(12,2) NOT NULL DEFAULT 100
);

-- ============================================================================
-- 4. WORK ORDER LIFECYCLE & SHOP-FLOOR OEE
-- ============================================================================
CREATE TABLE IF NOT EXISTS public.t_mfg_work_order (
    wo_id                BIGSERIAL PRIMARY KEY,
    wo_no                VARCHAR(40) NOT NULL,
    tenant_id            BIGINT NOT NULL DEFAULT 1,
    entity_id            BIGINT NOT NULL,
    warehouse_id         BIGINT NOT NULL,
    bom_id               BIGINT REFERENCES public.t_mfg_bom(bom_id),
    routing_id           BIGINT REFERENCES public.t_mfg_routing(routing_id),
    kode_produk          VARCHAR(64) NOT NULL,
    nama_produk          VARCHAR(200) NOT NULL DEFAULT '',
    qty_planned          NUMERIC(18,3) NOT NULL CHECK (qty_planned > 0),
    qty_completed        NUMERIC(18,3) NOT NULL DEFAULT 0,
    qty_scrapped         NUMERIC(18,3) NOT NULL DEFAULT 0,
    start_date           DATE NOT NULL DEFAULT CURRENT_DATE,
    due_date             DATE NOT NULL DEFAULT CURRENT_DATE,
    source_so_id         BIGINT,
    source_estimate_id   BIGINT,
    std_material_cost    NUMERIC(18,2) NOT NULL DEFAULT 0,
    actual_material_cost NUMERIC(18,2) NOT NULL DEFAULT 0,
    actual_labor_bop_cost NUMERIC(18,2) NOT NULL DEFAULT 0,
    wip_variance_cost    NUMERIC(18,2) NOT NULL DEFAULT 0,
    status               VARCHAR(25) NOT NULL DEFAULT 'DRAFT'
                         CHECK (status IN ('DRAFT','RELEASED','IN_PROGRESS','COMPLETED','CLOSED','CANCELLED')),
    journal_id           BIGINT,
    notes                TEXT,
    created_by           VARCHAR(60),
    created_at           TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at           TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    CONSTRAINT uq_mfg_wo_no UNIQUE (tenant_id, wo_no)
);

CREATE TABLE IF NOT EXISTS public.t_mfg_wo_material (
    wo_mat_id             BIGSERIAL PRIMARY KEY,
    wo_id                 BIGINT NOT NULL REFERENCES public.t_mfg_work_order(wo_id) ON DELETE CASCADE,
    seq                   INT NOT NULL DEFAULT 1,
    component_kode_produk VARCHAR(64) NOT NULL,
    component_nama_produk VARCHAR(200) NOT NULL DEFAULT '',
    qty_required          NUMERIC(18,3) NOT NULL DEFAULT 0,
    qty_issued            NUMERIC(18,3) NOT NULL DEFAULT 0,
    unit_cost             NUMERIC(18,2) NOT NULL DEFAULT 0,
    total_cost            NUMERIC(18,2) NOT NULL DEFAULT 0,
    batch_no              VARCHAR(64) NOT NULL DEFAULT ''
);

CREATE TABLE IF NOT EXISTS public.t_mfg_wo_operation (
    wo_op_id         BIGSERIAL PRIMARY KEY,
    wo_id            BIGINT NOT NULL REFERENCES public.t_mfg_work_order(wo_id) ON DELETE CASCADE,
    op_seq           INT NOT NULL DEFAULT 10,
    work_center_id   BIGINT NOT NULL REFERENCES public.t_mfg_work_center(work_center_id),
    op_name          VARCHAR(150) NOT NULL,
    planned_minutes  NUMERIC(12,2) NOT NULL DEFAULT 0,
    actual_minutes   NUMERIC(12,2) NOT NULL DEFAULT 0,
    downtime_minutes NUMERIC(12,2) NOT NULL DEFAULT 0,
    qty_good         NUMERIC(18,3) NOT NULL DEFAULT 0,
    qty_defect       NUMERIC(18,3) NOT NULL DEFAULT 0,
    status           VARCHAR(20) NOT NULL DEFAULT 'PENDING'
                     CHECK (status IN ('PENDING','RUNNING','DONE'))
);

CREATE TABLE IF NOT EXISTS public.t_mfg_shopfloor_log (
    log_id               BIGSERIAL PRIMARY KEY,
    tenant_id            BIGINT NOT NULL DEFAULT 1,
    wo_id                BIGINT NOT NULL REFERENCES public.t_mfg_work_order(wo_id) ON DELETE CASCADE,
    wo_op_id             BIGINT REFERENCES public.t_mfg_wo_operation(wo_op_id),
    work_center_id       BIGINT REFERENCES public.t_mfg_work_center(work_center_id),
    log_date             DATE NOT NULL DEFAULT CURRENT_DATE,
    shift_code           VARCHAR(20) NOT NULL DEFAULT 'SHIFT-1',
    operator_name        VARCHAR(100) NOT NULL DEFAULT '',
    planned_minutes      NUMERIC(10,2) NOT NULL DEFAULT 480,
    run_minutes          NUMERIC(10,2) NOT NULL DEFAULT 0,
    downtime_minutes     NUMERIC(10,2) NOT NULL DEFAULT 0,
    downtime_reason      VARCHAR(120) NOT NULL DEFAULT '',
    qty_good             NUMERIC(18,3) NOT NULL DEFAULT 0,
    qty_defect           NUMERIC(18,3) NOT NULL DEFAULT 0,
    defect_reason        VARCHAR(120) NOT NULL DEFAULT '',
    ideal_rate_per_hour  NUMERIC(12,2) NOT NULL DEFAULT 100,
    oee_availability_pct NUMERIC(6,2) NOT NULL DEFAULT 0,
    oee_performance_pct  NUMERIC(6,2) NOT NULL DEFAULT 0,
    oee_quality_pct      NUMERIC(6,2) NOT NULL DEFAULT 0,
    oee_pct              NUMERIC(6,2) NOT NULL DEFAULT 0,
    labor_bop_cost       NUMERIC(18,2) NOT NULL DEFAULT 0,
    created_by           VARCHAR(60),
    created_at           TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_mfg_wo_lookup
    ON public.t_mfg_work_order (tenant_id, status, due_date ASC);

-- ============================================================================
-- 5. MACHINE CMMS & PREVENTIVE MAINTENANCE
-- ============================================================================
CREATE TABLE IF NOT EXISTS public.t_cmms_machine (
    machine_id        BIGSERIAL PRIMARY KEY,
    tenant_id         BIGINT NOT NULL DEFAULT 1,
    entity_id         BIGINT NOT NULL,
    machine_code      VARCHAR(40) NOT NULL,
    machine_name      VARCHAR(160) NOT NULL,
    work_center_id    BIGINT REFERENCES public.t_mfg_work_center(work_center_id),
    serial_no         VARCHAR(80) NOT NULL DEFAULT '',
    meter_hours       NUMERIC(12,2) NOT NULL DEFAULT 0,
    status            VARCHAR(25) NOT NULL DEFAULT 'RUNNING'
                      CHECK (status IN ('RUNNING','MAINTENANCE','BREAKDOWN','RETIRED')),
    last_service_date DATE,
    notes             TEXT,
    created_at        TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at        TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    CONSTRAINT uq_cmms_machine_code UNIQUE (tenant_id, machine_code)
);

CREATE TABLE IF NOT EXISTS public.t_cmms_pm_schedule (
    pm_id         BIGSERIAL PRIMARY KEY,
    tenant_id     BIGINT NOT NULL DEFAULT 1,
    machine_id    BIGINT NOT NULL REFERENCES public.t_cmms_machine(machine_id) ON DELETE CASCADE,
    pm_title      VARCHAR(160) NOT NULL,
    interval_days INT NOT NULL DEFAULT 30 CHECK (interval_days > 0),
    last_done_date DATE,
    next_due_date DATE NOT NULL,
    checklist     TEXT,
    is_active     BOOLEAN NOT NULL DEFAULT TRUE,
    created_at    TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.t_cmms_maint_wo (
    mwo_id          BIGSERIAL PRIMARY KEY,
    mwo_no          VARCHAR(40) NOT NULL,
    tenant_id       BIGINT NOT NULL DEFAULT 1,
    entity_id       BIGINT NOT NULL,
    machine_id      BIGINT NOT NULL REFERENCES public.t_cmms_machine(machine_id),
    pm_id           BIGINT REFERENCES public.t_cmms_pm_schedule(pm_id),
    maint_type      VARCHAR(25) NOT NULL DEFAULT 'PREVENTIVE'
                    CHECK (maint_type IN ('PREVENTIVE','CORRECTIVE','CALIBRATION')),
    priority        VARCHAR(15) NOT NULL DEFAULT 'MEDIUM'
                    CHECK (priority IN ('LOW','MEDIUM','HIGH','CRITICAL')),
    reported_date   DATE NOT NULL DEFAULT CURRENT_DATE,
    completed_date  DATE,
    technician_name VARCHAR(100) NOT NULL DEFAULT '',
    downtime_hours  NUMERIC(8,2) NOT NULL DEFAULT 0,
    parts_cost      NUMERIC(18,2) NOT NULL DEFAULT 0,
    labor_cost      NUMERIC(18,2) NOT NULL DEFAULT 0,
    status          VARCHAR(20) NOT NULL DEFAULT 'OPEN'
                    CHECK (status IN ('OPEN','IN_PROGRESS','COMPLETED','CANCELLED')),
    issue_summary   TEXT NOT NULL DEFAULT '',
    resolution_note TEXT,
    created_by      VARCHAR(60),
    created_at      TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at      TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    CONSTRAINT uq_cmms_mwo_no UNIQUE (tenant_id, mwo_no)
);

-- ============================================================================
-- 6. REGISTRASI MENU BACKOFFICE: Manufaktur, OEE & CMMS (Parent 6)
-- ============================================================================
DO $$
DECLARE
    v_is_active_bool BOOLEAN := FALSE;
    v_parent_id      INTEGER;
    v_menu_id        INTEGER;
    v_role_id        INTEGER;
BEGIN
    SELECT (data_type = 'boolean') INTO v_is_active_bool
    FROM information_schema.columns
    WHERE table_schema = 'public'
      AND table_name = 't_menu'
      AND column_name = 'is_active';

    SELECT menu_id INTO v_parent_id FROM public.t_menu WHERE menu_id = 6 LIMIT 1;

    SELECT menu_id INTO v_menu_id
    FROM public.t_menu
    WHERE LOWER(COALESCE(form_name, '')) = 'frmerpmanufacturing'
       OR LOWER(COALESCE(web_route, '')) = '/backoffice/erp-manufacturing'
    LIMIT 1;

    IF v_menu_id IS NULL THEN
        SELECT COALESCE(MAX(menu_id), 119) + 1 INTO v_menu_id FROM public.t_menu;
        IF v_is_active_bool THEN
            INSERT INTO public.t_menu (
                menu_id, parent_id, menu_name, menu_caption, menu_icon,
                menu_url, form_name, web_route, menu_order, is_active, is_web_enabled,
                created_by, created_at, updated_by, updated_at
            ) VALUES (
                v_menu_id, v_parent_id, 'Manufaktur, OEE & CMMS', 'Manufaktur, OEE & CMMS', 'settings_icon',
                'Retail.frmERPManufacturing', 'frmERPManufacturing', '/backoffice/erp-manufacturing', 22, TRUE, TRUE,
                'migration-000109', NOW(), 'migration-000109', NOW()
            );
        ELSE
            INSERT INTO public.t_menu (
                menu_id, parent_id, menu_name, menu_caption, menu_icon,
                menu_url, form_name, web_route, menu_order, is_active, is_web_enabled,
                created_by, created_at, updated_by, updated_at
            ) VALUES (
                v_menu_id, v_parent_id, 'Manufaktur, OEE & CMMS', 'Manufaktur, OEE & CMMS', 'settings_icon',
                'Retail.frmERPManufacturing', 'frmERPManufacturing', '/backoffice/erp-manufacturing', 22, 'Y', TRUE,
                'migration-000109', NOW(), 'migration-000109', NOW()
            );
        END IF;
    ELSE
        UPDATE public.t_menu
        SET parent_id      = COALESCE(v_parent_id, parent_id),
            menu_name      = 'Manufaktur, OEE & CMMS',
            menu_caption   = 'Manufaktur, OEE & CMMS',
            menu_icon      = 'settings_icon',
            menu_url       = 'Retail.frmERPManufacturing',
            form_name      = 'frmERPManufacturing',
            web_route      = '/backoffice/erp-manufacturing',
            menu_order     = 22,
            is_web_enabled = TRUE,
            updated_by     = 'migration-000109',
            updated_at     = NOW()
        WHERE menu_id = v_menu_id;

        IF v_is_active_bool THEN
            EXECUTE 'UPDATE public.t_menu SET is_active = TRUE WHERE menu_id = $1' USING v_menu_id;
        ELSE
            EXECUTE 'UPDATE public.t_menu SET is_active = ''Y'' WHERE menu_id = $1' USING v_menu_id;
        END IF;
    END IF;

    DELETE FROM public.t_role_menu_access
    WHERE menu_id = v_menu_id AND role_id IN (1, 2, 3, 5, 6, 99);

    INSERT INTO public.t_role_menu_access (
        role_id, menu_id, can_view, can_add, can_edit, can_delete,
        created_by, created_at, updated_by, updated_at
    )
    SELECT r.role_id, v_menu_id, TRUE, (r.role_id IN (1, 5, 6, 99)), (r.role_id IN (1, 5, 6, 99)), (r.role_id IN (1, 99)),
           'migration-000109', NOW(), 'migration-000109', NOW()
    FROM public.t_user_role r
    WHERE r.role_id IN (1, 3, 5, 6, 99);

    FOR v_role_id IN
        SELECT role_id FROM public.t_user_role
        WHERE role_id NOT IN (1, 2, 3, 5, 6, 99)
          AND (
              LOWER(COALESCE(role_name, '')) LIKE '%manager%'
              OR LOWER(COALESCE(role_name, '')) LIKE '%produks%'
              OR LOWER(COALESCE(role_name, '')) LIKE '%ppic%'
              OR LOWER(COALESCE(role_name, '')) LIKE '%teknis%'
              OR LOWER(COALESCE(role_name, '')) LIKE '%maint%'
          )
    LOOP
        DELETE FROM public.t_role_menu_access
        WHERE menu_id = v_menu_id AND role_id = v_role_id;

        INSERT INTO public.t_role_menu_access (
            role_id, menu_id, can_view, can_add, can_edit, can_delete,
            created_by, created_at, updated_by, updated_at
        ) VALUES (
            v_role_id, v_menu_id, TRUE, FALSE, FALSE, FALSE,
            'migration-000109', NOW(), 'migration-000109', NOW()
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
