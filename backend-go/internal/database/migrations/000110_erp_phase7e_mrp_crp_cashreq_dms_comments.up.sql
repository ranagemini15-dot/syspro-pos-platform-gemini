-- 000110_erp_phase7e_mrp_crp_cashreq_dms_comments.up.sql
-- ERP Fase 7E: Closed-Loop MRP Netting, CRP Capacity Heatmap,
--              Cash Request + Budget Hard-Limit Gate,
--              DMS Document Revision Control & Universal Comment Thread (cmt_mstr)

BEGIN;

-- ============================================================================
-- 1. EXPAND t_erp_doc_sequence UNTUK MRP, CRQ, DMS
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
            'MRP','CRQ','DMS'
        ));
END $$;

INSERT INTO public.t_erp_doc_sequence (tenant_id, doc_type, prefix, period_format, padding)
SELECT t.tenant_id, d.doc_type, d.prefix, 'YYMM', 5
FROM public.t_org_tenant t
CROSS JOIN (VALUES ('MRP','MRP'), ('CRQ','CRQ'), ('DMS','DMS')) AS d(doc_type, prefix)
WHERE NOT EXISTS (
    SELECT 1 FROM public.t_erp_doc_sequence s
    WHERE s.tenant_id = t.tenant_id
      AND s.entity_id IS NULL
      AND s.outlet_id IS NULL
      AND s.doc_type = d.doc_type
);

-- ============================================================================
-- 2. CLOSED-LOOP MRP (POLICY, RUN & PLANNED ORDER)
-- ============================================================================
CREATE TABLE IF NOT EXISTS public.t_mrp_item_policy (
    policy_id               BIGSERIAL PRIMARY KEY,
    tenant_id               BIGINT NOT NULL DEFAULT 1,
    kode_produk             VARCHAR(64) NOT NULL,
    plan_method             VARCHAR(20) NOT NULL DEFAULT 'MRP'
                            CHECK (plan_method IN ('MRP','REORDER_POINT','MANUAL')),
    lot_rule                VARCHAR(15) NOT NULL DEFAULT 'LFL'
                            CHECK (lot_rule IN ('LFL','MOQ','FOQ')),
    moq_qty                 NUMERIC(18,3) NOT NULL DEFAULT 1,
    foq_qty                 NUMERIC(18,3) NOT NULL DEFAULT 0,
    safety_stock            NUMERIC(18,3) NOT NULL DEFAULT 0,
    lead_time_days          INT NOT NULL DEFAULT 7,
    make_or_buy             VARCHAR(10) NOT NULL DEFAULT 'BUY'
                            CHECK (make_or_buy IN ('MAKE','BUY')),
    preferred_supplier_code VARCHAR(64) NOT NULL DEFAULT '',
    default_warehouse_id    BIGINT,
    updated_by              VARCHAR(60),
    updated_at              TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    CONSTRAINT uq_mrp_item_policy UNIQUE (tenant_id, kode_produk)
);

CREATE TABLE IF NOT EXISTS public.t_mrp_run (
    run_id              BIGSERIAL PRIMARY KEY,
    run_no              VARCHAR(40) NOT NULL,
    tenant_id           BIGINT NOT NULL DEFAULT 1,
    entity_id           BIGINT NOT NULL,
    horizon_days        INT NOT NULL DEFAULT 30,
    run_date            DATE NOT NULL DEFAULT CURRENT_DATE,
    total_skus_analyzed INT NOT NULL DEFAULT 0,
    planned_buy_count   INT NOT NULL DEFAULT 0,
    planned_make_count  INT NOT NULL DEFAULT 0,
    status              VARCHAR(20) NOT NULL DEFAULT 'COMPLETED'
                        CHECK (status IN ('COMPLETED','RELEASED','CANCELLED')),
    notes               TEXT,
    created_by          VARCHAR(60),
    created_at          TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    CONSTRAINT uq_mrp_run_no UNIQUE (tenant_id, run_no)
);

CREATE TABLE IF NOT EXISTS public.t_mrp_planned_order (
    planned_id        BIGSERIAL PRIMARY KEY,
    run_id            BIGINT NOT NULL REFERENCES public.t_mrp_run(run_id) ON DELETE CASCADE,
    kode_produk       VARCHAR(64) NOT NULL,
    nama_produk       VARCHAR(200) NOT NULL DEFAULT '',
    bom_level         INT NOT NULL DEFAULT 0,
    order_type        VARCHAR(10) NOT NULL CHECK (order_type IN ('BUY','MAKE')),
    gross_req         NUMERIC(18,3) NOT NULL DEFAULT 0,
    on_hand_nettable  NUMERIC(18,3) NOT NULL DEFAULT 0,
    open_supply       NUMERIC(18,3) NOT NULL DEFAULT 0,
    safety_stock      NUMERIC(18,3) NOT NULL DEFAULT 0,
    net_req           NUMERIC(18,3) NOT NULL DEFAULT 0,
    planned_qty       NUMERIC(18,3) NOT NULL DEFAULT 0,
    due_date          DATE NOT NULL,
    release_date      DATE NOT NULL,
    status            VARCHAR(20) NOT NULL DEFAULT 'PLANNED'
                      CHECK (status IN ('PLANNED','RELEASED','CANCELLED')),
    released_doc_type VARCHAR(10) NOT NULL DEFAULT '',
    released_doc_id   BIGINT,
    released_doc_no   VARCHAR(40) NOT NULL DEFAULT ''
);

-- ============================================================================
-- 3. CASH REQUEST + BUDGET HARD-LIMIT GATE
-- ============================================================================
CREATE TABLE IF NOT EXISTS public.t_fin_cash_request (
    crq_id                  BIGSERIAL PRIMARY KEY,
    crq_no                  VARCHAR(40) NOT NULL,
    tenant_id               BIGINT NOT NULL DEFAULT 1,
    entity_id               BIGINT NOT NULL,
    request_date            DATE NOT NULL DEFAULT CURRENT_DATE,
    requester_name          VARCHAR(100) NOT NULL,
    department              VARCHAR(80) NOT NULL DEFAULT '',
    cost_center             VARCHAR(60) NOT NULL DEFAULT '',
    account_id              BIGINT REFERENCES public.t_acc_coa(account_id),
    account_code            VARCHAR(30) NOT NULL DEFAULT '',
    purpose                 TEXT NOT NULL,
    amount                  NUMERIC(18,2) NOT NULL CHECK (amount > 0),
    budget_id               BIGINT REFERENCES public.t_fin_budget(budget_id),
    budget_remaining_snapshot NUMERIC(18,2) NOT NULL DEFAULT 0,
    budget_check_status     VARCHAR(25) NOT NULL DEFAULT 'OK'
                            CHECK (budget_check_status IN ('OK','OVER_BUDGET_WARN','NO_BUDGET')),
    status                  VARCHAR(20) NOT NULL DEFAULT 'DRAFT'
                            CHECK (status IN ('DRAFT','SUBMITTED','APPROVED','DISBURSED','REJECTED')),
    approved_by             VARCHAR(60),
    disbursed_by            VARCHAR(60),
    disbursed_at            TIMESTAMPTZ,
    notes                   TEXT,
    created_by              VARCHAR(60),
    created_at              TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at              TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    CONSTRAINT uq_fin_crq_no UNIQUE (tenant_id, crq_no)
);

-- ============================================================================
-- 4. DMS DOCUMENT REVISION CONTROL
-- ============================================================================
CREATE TABLE IF NOT EXISTS public.t_dms_document (
    doc_id          BIGSERIAL PRIMARY KEY,
    doc_no          VARCHAR(40) NOT NULL,
    tenant_id       BIGINT NOT NULL DEFAULT 1,
    entity_id       BIGINT NOT NULL,
    doc_category    VARCHAR(30) NOT NULL DEFAULT 'SOP'
                    CHECK (doc_category IN ('SOP','DESIGN_PRINT','CONTRACT','SPEC_BOM','QUALITY','TAX','OTHER')),
    title           VARCHAR(200) NOT NULL,
    linked_doc_type VARCHAR(30) NOT NULL DEFAULT '',
    linked_doc_no   VARCHAR(60) NOT NULL DEFAULT '',
    current_rev_no  INT NOT NULL DEFAULT 1,
    status          VARCHAR(20) NOT NULL DEFAULT 'EFFECTIVE'
                    CHECK (status IN ('DRAFT','EFFECTIVE','OBSOLETE')),
    owner_name      VARCHAR(100) NOT NULL DEFAULT '',
    created_by      VARCHAR(60),
    created_at      TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at      TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    CONSTRAINT uq_dms_doc_no UNIQUE (tenant_id, doc_no)
);

CREATE TABLE IF NOT EXISTS public.t_dms_document_rev (
    rev_id         BIGSERIAL PRIMARY KEY,
    doc_id         BIGINT NOT NULL REFERENCES public.t_dms_document(doc_id) ON DELETE CASCADE,
    rev_no         INT NOT NULL,
    change_summary TEXT NOT NULL DEFAULT '',
    media_uuid     VARCHAR(64) NOT NULL DEFAULT '',
    file_name      VARCHAR(200) NOT NULL DEFAULT '',
    mime_type      VARCHAR(100) NOT NULL DEFAULT '',
    approved_by    VARCHAR(60),
    effective_date DATE NOT NULL DEFAULT CURRENT_DATE,
    created_by     VARCHAR(60),
    created_at     TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    CONSTRAINT uq_dms_doc_rev UNIQUE (doc_id, rev_no)
);

-- ============================================================================
-- 5. UNIVERSAL DOCUMENT COMMENT THREAD (cmt_mstr)
-- ============================================================================
CREATE TABLE IF NOT EXISTS public.t_erp_doc_comment (
    comment_id  BIGSERIAL PRIMARY KEY,
    tenant_id   BIGINT NOT NULL DEFAULT 1,
    doc_type    VARCHAR(30) NOT NULL,
    doc_id      VARCHAR(64) NOT NULL,
    doc_no      VARCHAR(60) NOT NULL DEFAULT '',
    author_name VARCHAR(80) NOT NULL,
    body        TEXT NOT NULL,
    is_internal BOOLEAN NOT NULL DEFAULT TRUE,
    created_at  TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_erp_doc_comment_lookup
    ON public.t_erp_doc_comment (tenant_id, doc_type, doc_id, created_at ASC);

-- ============================================================================
-- 6. REGISTRASI MENU BACKOFFICE: MRP, CRP, Cash Request & DMS (Parent 7)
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

    SELECT menu_id INTO v_parent_id FROM public.t_menu WHERE menu_id = 7 LIMIT 1;

    SELECT menu_id INTO v_menu_id
    FROM public.t_menu
    WHERE LOWER(COALESCE(form_name, '')) = 'frmerpplanningdms'
       OR LOWER(COALESCE(web_route, '')) = '/backoffice/erp-planning-dms'
    LIMIT 1;

    IF v_menu_id IS NULL THEN
        SELECT COALESCE(MAX(menu_id), 120) + 1 INTO v_menu_id FROM public.t_menu;
        IF v_is_active_bool THEN
            INSERT INTO public.t_menu (
                menu_id, parent_id, menu_name, menu_caption, menu_icon,
                menu_url, form_name, web_route, menu_order, is_active, is_web_enabled,
                created_by, created_at, updated_by, updated_at
            ) VALUES (
                v_menu_id, v_parent_id, 'MRP, CRP, Cash Request & DMS', 'MRP, CRP, Cash Request & DMS', 'chart_icon',
                'Retail.frmERPPlanningDMS', 'frmERPPlanningDMS', '/backoffice/erp-planning-dms', 4, TRUE, TRUE,
                'migration-000110', NOW(), 'migration-000110', NOW()
            );
        ELSE
            INSERT INTO public.t_menu (
                menu_id, parent_id, menu_name, menu_caption, menu_icon,
                menu_url, form_name, web_route, menu_order, is_active, is_web_enabled,
                created_by, created_at, updated_by, updated_at
            ) VALUES (
                v_menu_id, v_parent_id, 'MRP, CRP, Cash Request & DMS', 'MRP, CRP, Cash Request & DMS', 'chart_icon',
                'Retail.frmERPPlanningDMS', 'frmERPPlanningDMS', '/backoffice/erp-planning-dms', 4, 'Y', TRUE,
                'migration-000110', NOW(), 'migration-000110', NOW()
            );
        END IF;
    ELSE
        UPDATE public.t_menu
        SET parent_id      = COALESCE(v_parent_id, parent_id),
            menu_name      = 'MRP, CRP, Cash Request & DMS',
            menu_caption   = 'MRP, CRP, Cash Request & DMS',
            menu_icon      = 'chart_icon',
            menu_url       = 'Retail.frmERPPlanningDMS',
            form_name      = 'frmERPPlanningDMS',
            web_route      = '/backoffice/erp-planning-dms',
            menu_order     = 4,
            is_web_enabled = TRUE,
            updated_by     = 'migration-000110',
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
           'migration-000110', NOW(), 'migration-000110', NOW()
    FROM public.t_user_role r
    WHERE r.role_id IN (1, 3, 5, 6, 99);

    FOR v_role_id IN
        SELECT role_id FROM public.t_user_role
        WHERE role_id NOT IN (1, 2, 3, 5, 6, 99)
          AND (
              LOWER(COALESCE(role_name, '')) LIKE '%manager%'
              OR LOWER(COALESCE(role_name, '')) LIKE '%ppic%'
              OR LOWER(COALESCE(role_name, '')) LIKE '%finance%'
              OR LOWER(COALESCE(role_name, '')) LIKE '%produks%'
              OR LOWER(COALESCE(role_name, '')) LIKE '%qa%'
          )
    LOOP
        DELETE FROM public.t_role_menu_access
        WHERE menu_id = v_menu_id AND role_id = v_role_id;

        INSERT INTO public.t_role_menu_access (
            role_id, menu_id, can_view, can_add, can_edit, can_delete,
            created_by, created_at, updated_by, updated_at
        ) VALUES (
            v_role_id, v_menu_id, TRUE, FALSE, FALSE, FALSE,
            'migration-000110', NOW(), 'migration-000110', NOW()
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
