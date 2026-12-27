-- 000112_erp_phase8b_printing_mfg_cmms_qms.up.sql
-- ERP Fase 8B: Printing Rate Masters, BOM Advanced & Tool/Reason/Pareto,
--              CMMS Pro (PM Checklist Template & Meter-Based Trigger),
--              & Quality Management System (QMS: IQC/IPQC/FQC & NCR/CAPA)

BEGIN;

-- ============================================================================
-- 1. EXPAND t_erp_doc_sequence UNTUK QCI, NCR, PMT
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
            'QCI','NCR','PMT'
        ));
END $$;

INSERT INTO public.t_erp_doc_sequence (tenant_id, doc_type, prefix, period_format, padding)
SELECT t.tenant_id, d.doc_type, d.prefix, 'YYMM', 5
FROM public.t_org_tenant t
CROSS JOIN (VALUES ('QCI','QCI'), ('NCR','NCR'), ('PMT','PMT')) AS d(doc_type, prefix)
WHERE NOT EXISTS (
    SELECT 1 FROM public.t_erp_doc_sequence s
    WHERE s.tenant_id = t.tenant_id
      AND s.entity_id IS NULL
      AND s.outlet_id IS NULL
      AND s.doc_type = d.doc_type
);

-- ============================================================================
-- 2. MASTER TARIF PERCETAKAN TERSTRUKTUR (6 TABEL)
-- ============================================================================
CREATE TABLE IF NOT EXISTS public.t_prn_rate_paper (
    paper_id        BIGSERIAL PRIMARY KEY,
    tenant_id       BIGINT NOT NULL DEFAULT 1,
    paper_code      VARCHAR(40) NOT NULL,
    paper_name      VARCHAR(150) NOT NULL,
    gramasi         INT NOT NULL DEFAULT 70,
    plano_size      VARCHAR(40) NOT NULL DEFAULT '65x100',
    price_per_kg    NUMERIC(18,2) NOT NULL DEFAULT 0,
    price_per_rim   NUMERIC(18,2) NOT NULL DEFAULT 0,
    price_per_sheet NUMERIC(18,2) NOT NULL DEFAULT 0,
    is_active       BOOLEAN NOT NULL DEFAULT TRUE,
    updated_at      TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    CONSTRAINT uq_prn_rate_paper UNIQUE (tenant_id, paper_code)
);

INSERT INTO public.t_prn_rate_paper (tenant_id, paper_code, paper_name, gramasi, plano_size, price_per_kg, price_per_rim, price_per_sheet)
SELECT t.tenant_id, v.code, v.name, v.gsm, v.plano, v.kg, v.rim, v.sht
FROM public.t_org_tenant t
CROSS JOIN (VALUES
    ('HVS70-65X100', 'HVS 70gr Plano 65x100',       70,  '65x100', 18500, 475000, 950),
    ('AC260-65X100', 'Art Carton 260gr 65x100',    260,  '65x100', 21000, 1600000, 3200),
    ('BP55-65X100',  'Book Paper 55gr 65x100',      55,  '65x100', 22500, 440000, 880)
) AS v(code, name, gsm, plano, kg, rim, sht)
ON CONFLICT (tenant_id, paper_code) DO NOTHING;

CREATE TABLE IF NOT EXISTS public.t_prn_rate_plate (
    plate_id       BIGSERIAL PRIMARY KEY,
    tenant_id      BIGINT NOT NULL DEFAULT 1,
    plate_code     VARCHAR(40) NOT NULL,
    plate_name     VARCHAR(120) NOT NULL,
    plate_cost     NUMERIC(18,2) NOT NULL DEFAULT 0,
    print_run_cost NUMERIC(18,2) NOT NULL DEFAULT 0,
    is_active      BOOLEAN NOT NULL DEFAULT TRUE,
    updated_at     TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    CONSTRAINT uq_prn_rate_plate UNIQUE (tenant_id, plate_code)
);

INSERT INTO public.t_prn_rate_plate (tenant_id, plate_code, plate_name, plate_cost, print_run_cost)
SELECT t.tenant_id, v.code, v.name, v.pc, v.rc
FROM public.t_org_tenant t
CROSS JOIN (VALUES
    ('PLT-52', 'Plate CTP SM-52', 45000, 120000),
    ('PLT-74', 'Plate CTP SM-74', 55000, 185000)
) AS v(code, name, pc, rc)
ON CONFLICT (tenant_id, plate_code) DO NOTHING;

CREATE TABLE IF NOT EXISTS public.t_prn_rate_imposition (
    imp_id             BIGSERIAL PRIMARY KEY,
    tenant_id          BIGINT NOT NULL DEFAULT 1,
    imp_code           VARCHAR(40) NOT NULL,
    imp_name           VARCHAR(120) NOT NULL,
    up_count           INT NOT NULL DEFAULT 16,
    foil_matras_cost   NUMERIC(18,2) NOT NULL DEFAULT 0,
    emboss_matras_cost NUMERIC(18,2) NOT NULL DEFAULT 0,
    is_active          BOOLEAN NOT NULL DEFAULT TRUE,
    CONSTRAINT uq_prn_rate_imp UNIQUE (tenant_id, imp_code)
);

INSERT INTO public.t_prn_rate_imposition (tenant_id, imp_code, imp_name, up_count, foil_matras_cost, emboss_matras_cost)
SELECT t.tenant_id, v.code, v.name, v.up, v.foil, v.emb
FROM public.t_org_tenant t
CROSS JOIN (VALUES
    ('IMP-16UP', 'Imposisi 16 Halaman (A5)', 16, 150000, 175000),
    ('IMP-8UP',  'Imposisi 8 Halaman (A4)',   8, 200000, 225000)
) AS v(code, name, up, foil, emb)
ON CONFLICT (tenant_id, imp_code) DO NOTHING;

CREATE TABLE IF NOT EXISTS public.t_prn_rate_finishing (
    fin_id     BIGSERIAL PRIMARY KEY,
    tenant_id  BIGINT NOT NULL DEFAULT 1,
    fin_code   VARCHAR(40) NOT NULL,
    fin_name   VARCHAR(120) NOT NULL,
    fin_type   VARCHAR(30) NOT NULL DEFAULT 'FINISHING',
    unit_cost  NUMERIC(18,2) NOT NULL DEFAULT 0,
    min_charge NUMERIC(18,2) NOT NULL DEFAULT 0,
    is_active  BOOLEAN NOT NULL DEFAULT TRUE,
    CONSTRAINT uq_prn_rate_fin UNIQUE (tenant_id, fin_code)
);

INSERT INTO public.t_prn_rate_finishing (tenant_id, fin_code, fin_name, fin_type, unit_cost, min_charge)
SELECT t.tenant_id, v.code, v.name, v.ftype, v.uc, v.mc
FROM public.t_org_tenant t
CROSS JOIN (VALUES
    ('LAM-DOFF',  'Laminasi Doff',   'LAMINASI', 650,  350000),
    ('LEM-PANAS', 'Jilid Lem Panas', 'BINDING',  1200, 500000),
    ('HARDCOVER', 'Hardcover Board', 'BINDING',  6500, 1500000)
) AS v(code, name, ftype, uc, mc)
ON CONFLICT (tenant_id, fin_code) DO NOTHING;

CREATE TABLE IF NOT EXISTS public.t_prn_rate_bop_btkl (
    bop_id        BIGSERIAL PRIMARY KEY,
    tenant_id     BIGINT NOT NULL DEFAULT 1,
    rate_code     VARCHAR(40) NOT NULL,
    work_stage    VARCHAR(100) NOT NULL,
    bop_per_unit  NUMERIC(18,2) NOT NULL DEFAULT 0,
    btkl_per_unit NUMERIC(18,2) NOT NULL DEFAULT 0,
    insheet_pct   NUMERIC(6,2) NOT NULL DEFAULT 5,
    is_active     BOOLEAN NOT NULL DEFAULT TRUE,
    CONSTRAINT uq_prn_rate_bop UNIQUE (tenant_id, rate_code)
);

INSERT INTO public.t_prn_rate_bop_btkl (tenant_id, rate_code, work_stage, bop_per_unit, btkl_per_unit, insheet_pct)
SELECT t.tenant_id, v.code, v.stage, v.bop, v.btkl, v.insh
FROM public.t_org_tenant t
CROSS JOIN (VALUES
    ('STAGE-CETAK', 'Proses Cetak Offset', 1200, 650, 5),
    ('STAGE-JILID', 'Proses Jilid & Potong', 850, 550, 3)
) AS v(code, stage, bop, btkl, insh)
ON CONFLICT (tenant_id, rate_code) DO NOTHING;

CREATE TABLE IF NOT EXISTS public.t_prn_moq_tier (
    tier_id        BIGSERIAL PRIMARY KEY,
    tenant_id      BIGINT NOT NULL DEFAULT 1,
    tier_name      VARCHAR(80) NOT NULL,
    min_qty        INT NOT NULL,
    max_qty        INT NOT NULL DEFAULT 0,
    margin_adj_pct NUMERIC(6,2) NOT NULL DEFAULT 0,
    is_active      BOOLEAN NOT NULL DEFAULT TRUE
);

INSERT INTO public.t_prn_moq_tier (tenant_id, tier_name, min_qty, max_qty, margin_adj_pct, is_active)
SELECT t.tenant_id, v.name, v.mn, v.mx, v.adj, TRUE
FROM public.t_org_tenant t
CROSS JOIN (VALUES
    ('500-1000',  500,  1000,  5),
    ('1001-5000', 1001, 5000,  0),
    ('5001+',     5001, 0,    -3)
) AS v(name, mn, mx, adj)
WHERE NOT EXISTS (
    SELECT 1 FROM public.t_prn_moq_tier e WHERE e.tenant_id = t.tenant_id AND e.tier_name = v.name
);

-- ============================================================================
-- 3. BOM ADVANCED, TOOL MASTER & REASON CODES (3 TABEL)
-- ============================================================================
CREATE TABLE IF NOT EXISTS public.t_mfg_bom_substitute (
    sub_id                 BIGSERIAL PRIMARY KEY,
    tenant_id              BIGINT NOT NULL DEFAULT 1,
    primary_kode_produk    VARCHAR(64) NOT NULL,
    substitute_kode_produk VARCHAR(64) NOT NULL,
    substitute_nama_produk VARCHAR(200) NOT NULL DEFAULT '',
    conversion_ratio       NUMERIC(12,4) NOT NULL DEFAULT 1 CHECK (conversion_ratio > 0),
    priority               INT NOT NULL DEFAULT 1,
    is_active              BOOLEAN NOT NULL DEFAULT TRUE,
    created_by             VARCHAR(60),
    created_at             TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    CONSTRAINT uq_mfg_bom_sub UNIQUE (tenant_id, primary_kode_produk, substitute_kode_produk)
);

CREATE TABLE IF NOT EXISTS public.t_mfg_tool (
    tool_id         BIGSERIAL PRIMARY KEY,
    tenant_id       BIGINT NOT NULL DEFAULT 1,
    tool_code       VARCHAR(40) NOT NULL,
    tool_name       VARCHAR(150) NOT NULL,
    tool_type       VARCHAR(40) NOT NULL DEFAULT 'DIE_MATRAS',
    work_center_id  BIGINT REFERENCES public.t_mfg_work_center(work_center_id),
    usage_count     INT NOT NULL DEFAULT 0,
    max_usage_limit INT NOT NULL DEFAULT 10000,
    status          VARCHAR(20) NOT NULL DEFAULT 'READY'
                    CHECK (status IN ('READY','IN_USE','MAINTENANCE','RETIRED')),
    updated_at      TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    CONSTRAINT uq_mfg_tool_code UNIQUE (tenant_id, tool_code)
);

CREATE TABLE IF NOT EXISTS public.t_mfg_reason_code (
    reason_id   BIGSERIAL PRIMARY KEY,
    tenant_id   BIGINT NOT NULL DEFAULT 1,
    reason_type VARCHAR(20) NOT NULL CHECK (reason_type IN ('DOWNTIME','REJECT')),
    reason_code VARCHAR(40) NOT NULL,
    category    VARCHAR(60) NOT NULL DEFAULT 'MECHANICAL',
    reason_name VARCHAR(150) NOT NULL,
    is_active   BOOLEAN NOT NULL DEFAULT TRUE,
    CONSTRAINT uq_mfg_reason_code UNIQUE (tenant_id, reason_type, reason_code)
);

INSERT INTO public.t_mfg_reason_code (tenant_id, reason_type, reason_code, category, reason_name)
SELECT t.tenant_id, v.rtype, v.code, v.cat, v.name
FROM public.t_org_tenant t
CROSS JOIN (VALUES
    ('DOWNTIME', 'DT-MECH',   'MECHANICAL', 'Kerusakan Mekanis'),
    ('DOWNTIME', 'DT-ELEC',   'ELECTRICAL', 'Gangguan Listrik / Sensor'),
    ('DOWNTIME', 'DT-MAT',    'MATERIAL',   'Tunggu Bahan / Kertas'),
    ('REJECT',   'REJ-COLOR', 'PRINTING',   'Warna Melenceng / Register')
) AS v(rtype, code, cat, name)
ON CONFLICT (tenant_id, reason_type, reason_code) DO NOTHING;

-- ============================================================================
-- 4. CMMS PRO: PM CHECKLIST TEMPLATE & MACHINE METER LOG (3 TABEL)
-- ============================================================================
CREATE TABLE IF NOT EXISTS public.t_cmms_pm_template (
    tmpl_id              BIGSERIAL PRIMARY KEY,
    tmpl_no              VARCHAR(40) NOT NULL,
    tenant_id            BIGINT NOT NULL DEFAULT 1,
    tmpl_name            VARCHAR(150) NOT NULL,
    machine_category     VARCHAR(60) NOT NULL DEFAULT 'OFFSET',
    interval_days        INT NOT NULL DEFAULT 30,
    interval_meter_hours NUMERIC(12,2) NOT NULL DEFAULT 0,
    est_duration_min     INT NOT NULL DEFAULT 60,
    need_machine_stop    BOOLEAN NOT NULL DEFAULT TRUE,
    is_active            BOOLEAN NOT NULL DEFAULT TRUE,
    created_by           VARCHAR(60),
    created_at           TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    CONSTRAINT uq_cmms_pm_tmpl_no UNIQUE (tenant_id, tmpl_no)
);

CREATE TABLE IF NOT EXISTS public.t_cmms_pm_template_task (
    task_id       BIGSERIAL PRIMARY KEY,
    tmpl_id       BIGINT NOT NULL REFERENCES public.t_cmms_pm_template(tmpl_id) ON DELETE CASCADE,
    seq           INT NOT NULL DEFAULT 10,
    task_name     VARCHAR(180) NOT NULL,
    pm_method     VARCHAR(40) NOT NULL DEFAULT 'INSPECT',
    pass_standard VARCHAR(180) NOT NULL DEFAULT '',
    require_photo BOOLEAN NOT NULL DEFAULT FALSE,
    is_mandatory  BOOLEAN NOT NULL DEFAULT TRUE
);

CREATE TABLE IF NOT EXISTS public.t_cmms_meter_log (
    meter_id      BIGSERIAL PRIMARY KEY,
    tenant_id     BIGINT NOT NULL DEFAULT 1,
    machine_id    BIGINT NOT NULL REFERENCES public.t_cmms_machine(machine_id) ON DELETE CASCADE,
    log_date      DATE NOT NULL DEFAULT CURRENT_DATE,
    meter_reading NUMERIC(14,2) NOT NULL CHECK (meter_reading >= 0),
    delta_hours   NUMERIC(14,2) NOT NULL DEFAULT 0,
    recorded_by   VARCHAR(60),
    notes         TEXT,
    created_at    TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- ============================================================================
-- 5. QUALITY MANAGEMENT SYSTEM (QMS: IQC/IPQC/FQC & NCR/CAPA — 3 TABEL)
-- ============================================================================
CREATE TABLE IF NOT EXISTS public.t_qms_inspection (
    insp_id             BIGSERIAL PRIMARY KEY,
    insp_no             VARCHAR(40) NOT NULL,
    tenant_id           BIGINT NOT NULL DEFAULT 1,
    entity_id           BIGINT NOT NULL,
    insp_type           VARCHAR(15) NOT NULL CHECK (insp_type IN ('IQC','IPQC','FQC')),
    ref_doc_type        VARCHAR(20) NOT NULL DEFAULT '',
    ref_doc_no          VARCHAR(60) NOT NULL DEFAULT '',
    kode_produk         VARCHAR(64) NOT NULL,
    nama_produk         VARCHAR(200) NOT NULL DEFAULT '',
    batch_no            VARCHAR(60) NOT NULL DEFAULT '',
    qty_sample          NUMERIC(18,3) NOT NULL DEFAULT 1,
    qty_passed          NUMERIC(18,3) NOT NULL DEFAULT 0,
    qty_failed          NUMERIC(18,3) NOT NULL DEFAULT 0,
    result              VARCHAR(20) NOT NULL DEFAULT 'PENDING'
                        CHECK (result IN ('PENDING','PASS','FAIL','HOLD')),
    inspector_name      VARCHAR(100) NOT NULL DEFAULT '',
    evidence_media_uuid VARCHAR(64) NOT NULL DEFAULT '',
    notes               TEXT,
    inspected_at        TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    created_by          VARCHAR(60),
    created_at          TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    CONSTRAINT uq_qms_insp_no UNIQUE (tenant_id, insp_no)
);

CREATE TABLE IF NOT EXISTS public.t_qms_inspection_item (
    item_id        BIGSERIAL PRIMARY KEY,
    insp_id        BIGINT NOT NULL REFERENCES public.t_qms_inspection(insp_id) ON DELETE CASCADE,
    seq            INT NOT NULL DEFAULT 1,
    parameter_name VARCHAR(150) NOT NULL,
    spec_target    VARCHAR(100) NOT NULL DEFAULT '',
    actual_value   VARCHAR(100) NOT NULL DEFAULT '',
    is_pass        BOOLEAN NOT NULL DEFAULT TRUE
);

CREATE TABLE IF NOT EXISTS public.t_qms_ncr (
    ncr_id            BIGSERIAL PRIMARY KEY,
    ncr_no            VARCHAR(40) NOT NULL,
    tenant_id         BIGINT NOT NULL DEFAULT 1,
    entity_id         BIGINT NOT NULL,
    insp_id           BIGINT REFERENCES public.t_qms_inspection(insp_id),
    kode_produk       VARCHAR(64) NOT NULL DEFAULT '',
    severity          VARCHAR(20) NOT NULL DEFAULT 'MAJOR'
                      CHECK (severity IN ('MINOR','MAJOR','CRITICAL')),
    issue_description TEXT NOT NULL,
    root_cause        TEXT NOT NULL DEFAULT '',
    corrective_action TEXT NOT NULL DEFAULT '',
    preventive_action TEXT NOT NULL DEFAULT '',
    disposition       VARCHAR(30) NOT NULL DEFAULT 'REWORK'
                      CHECK (disposition IN ('REWORK','SCRAP','RETURN_VENDOR','USE_AS_IS','PENDING')),
    status            VARCHAR(20) NOT NULL DEFAULT 'OPEN'
                      CHECK (status IN ('OPEN','INVESTIGATING','CAPA_APPLIED','CLOSED')),
    pic_name          VARCHAR(100) NOT NULL DEFAULT '',
    closed_by         VARCHAR(60),
    closed_at         TIMESTAMPTZ,
    created_by        VARCHAR(60),
    created_at        TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at        TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    CONSTRAINT uq_qms_ncr_no UNIQUE (tenant_id, ncr_no)
);

-- ============================================================================
-- 6. MENU REGISTRATION (frmERPMfgQuality)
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
    WHERE form_name = 'frmERPMfgQuality' OR web_route = '/backoffice/erp-mfg-quality'
    LIMIT 1;

    IF v_menu_id IS NULL THEN
        SELECT COALESCE(MAX(menu_id), 122) + 1 INTO v_menu_id FROM public.t_menu;
        IF v_is_active_bool THEN
            INSERT INTO public.t_menu (
                menu_id, parent_id, menu_name, menu_caption, menu_icon,
                menu_url, form_name, web_route, menu_order, is_active, is_web_enabled,
                created_by, created_at, updated_by, updated_at
            ) VALUES (
                v_menu_id, v_parent_id, 'Tarif Cetak, BOM Lanjut, CMMS Pro & QMS', 'Tarif Cetak, BOM Lanjut, CMMS Pro & QMS', 'settings_icon',
                'Retail.frmERPMfgQuality', 'frmERPMfgQuality', '/backoffice/erp-mfg-quality', 24, TRUE, TRUE,
                'migration-000112', NOW(), 'migration-000112', NOW()
            );
        ELSE
            INSERT INTO public.t_menu (
                menu_id, parent_id, menu_name, menu_caption, menu_icon,
                menu_url, form_name, web_route, menu_order, is_active, is_web_enabled,
                created_by, created_at, updated_by, updated_at
            ) VALUES (
                v_menu_id, v_parent_id, 'Tarif Cetak, BOM Lanjut, CMMS Pro & QMS', 'Tarif Cetak, BOM Lanjut, CMMS Pro & QMS', 'settings_icon',
                'Retail.frmERPMfgQuality', 'frmERPMfgQuality', '/backoffice/erp-mfg-quality', 24, 'Y', TRUE,
                'migration-000112', NOW(), 'migration-000112', NOW()
            );
        END IF;
    ELSE
        UPDATE public.t_menu
        SET parent_id      = COALESCE(v_parent_id, parent_id),
            menu_name      = 'Tarif Cetak, BOM Lanjut, CMMS Pro & QMS',
            menu_caption   = 'Tarif Cetak, BOM Lanjut, CMMS Pro & QMS',
            menu_icon      = 'settings_icon',
            menu_url       = 'Retail.frmERPMfgQuality',
            form_name      = 'frmERPMfgQuality',
            web_route      = '/backoffice/erp-mfg-quality',
            menu_order     = 24,
            is_web_enabled = TRUE,
            updated_by     = 'migration-000112',
            updated_at     = NOW()
        WHERE menu_id = v_menu_id;

        IF v_is_active_bool THEN
            EXECUTE 'UPDATE public.t_menu SET is_active = TRUE WHERE menu_id = $1' USING v_menu_id;
        ELSE
            EXECUTE 'UPDATE public.t_menu SET is_active = ''Y'' WHERE menu_id = $1' USING v_menu_id;
        END IF;
    END IF;

    DELETE FROM public.t_role_menu_access
    WHERE menu_id = v_menu_id AND role_id IN (1, 2, 3, 4, 5, 99);

    INSERT INTO public.t_role_menu_access (
        role_id, menu_id, can_view, can_add, can_edit, can_delete,
        created_by, created_at, updated_by, updated_at
    )
    SELECT r.role_id, v_menu_id, TRUE, (r.role_id IN (1, 4, 5, 99)), (r.role_id IN (1, 4, 5, 99)), (r.role_id IN (1, 99)),
           'migration-000112', NOW(), 'migration-000112', NOW()
    FROM public.t_user_role r
    WHERE r.role_id IN (1, 3, 4, 5, 99);

    FOR v_role_id IN
        SELECT role_id FROM public.t_user_role
        WHERE role_id NOT IN (1, 2, 3, 4, 5, 99)
          AND (
              LOWER(COALESCE(role_name, '')) LIKE '%produks%'
              OR LOWER(COALESCE(role_name, '')) LIKE '%ppic%'
              OR LOWER(COALESCE(role_name, '')) LIKE '%qa%'
              OR LOWER(COALESCE(role_name, '')) LIKE '%qc%'
              OR LOWER(COALESCE(role_name, '')) LIKE '%maint%'
          )
    LOOP
        DELETE FROM public.t_role_menu_access WHERE menu_id = v_menu_id AND role_id = v_role_id;
        INSERT INTO public.t_role_menu_access (
            role_id, menu_id, can_view, can_add, can_edit, can_delete,
            created_by, created_at, updated_by, updated_at
        ) VALUES (
            v_role_id, v_menu_id, TRUE, FALSE, FALSE, FALSE,
            'migration-000112', NOW(), 'migration-000112', NOW()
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
