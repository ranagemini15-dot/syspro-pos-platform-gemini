-- 000100_erp_phase1_workflow_docflow_credit.up.sql
-- ERP Fase 1: Unified Multi-Step Approval Engine, Document Flow Graph (t_erp_doc_link),
-- Expanded ERP Document Sequences, serta Customer/Vendor Credit & Tax Master.

BEGIN;

-- ============================================================================
-- 1. EXPAND t_erp_doc_sequence UNTUK SELURUH DOKUMEN ERP (O2C, P2P, WMS, FIN)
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
            'PR','RFQ','SQ','SO','DO','PICK','PUT','CN','DN','BUD','APR'
        ));
END $$;

INSERT INTO public.t_erp_doc_sequence (tenant_id, doc_type, prefix, period_format, padding)
SELECT t.tenant_id, d.doc_type, d.prefix, 'YYMM', 5
FROM public.t_org_tenant t
CROSS JOIN (VALUES
    ('PR','PR'),
    ('RFQ','RFQ'),
    ('SQ','SQ'),
    ('SO','SO'),
    ('DO','DO'),
    ('PICK','PCK'),
    ('PUT','PUT'),
    ('CN','CN'),
    ('DN','DN'),
    ('BUD','BUD'),
    ('APR','APR')
) AS d(doc_type, prefix)
WHERE NOT EXISTS (
    SELECT 1 FROM public.t_erp_doc_sequence s
    WHERE s.tenant_id = t.tenant_id
      AND s.entity_id IS NULL
      AND s.outlet_id IS NULL
      AND s.doc_type = d.doc_type
);

-- ============================================================================
-- 2. PERLUASAN ADITIF t_customer (CREDIT CONTROL & TAX B2B)
-- ============================================================================
ALTER TABLE public.t_customer
    ADD COLUMN IF NOT EXISTS credit_limit          NUMERIC(18,2) NOT NULL DEFAULT 0,
    ADD COLUMN IF NOT EXISTS payment_term_days     INTEGER NOT NULL DEFAULT 0,
    ADD COLUMN IF NOT EXISTS is_credit_hold        BOOLEAN NOT NULL DEFAULT FALSE,
    ADD COLUMN IF NOT EXISTS credit_hold_reason    TEXT,
    ADD COLUMN IF NOT EXISTS npwp                  VARCHAR(40),
    ADD COLUMN IF NOT EXISTS is_pkp                BOOLEAN NOT NULL DEFAULT FALSE,
    ADD COLUMN IF NOT EXISTS customer_segment      VARCHAR(30) NOT NULL DEFAULT 'RETAIL',
    ADD COLUMN IF NOT EXISTS default_price_list_id BIGINT;

-- ============================================================================
-- 3. PERLUASAN ADITIF t_suplier (TAX, WHT & BANK MASTER)
-- ============================================================================
ALTER TABLE public.t_suplier
    ADD COLUMN IF NOT EXISTS npwp              VARCHAR(40),
    ADD COLUMN IF NOT EXISTS is_pkp            BOOLEAN NOT NULL DEFAULT FALSE,
    ADD COLUMN IF NOT EXISTS default_wht_code  VARCHAR(20) NOT NULL DEFAULT 'NONE',
    ADD COLUMN IF NOT EXISTS default_wht_rate  NUMERIC(5,2) NOT NULL DEFAULT 0,
    ADD COLUMN IF NOT EXISTS bank_name         VARCHAR(80),
    ADD COLUMN IF NOT EXISTS bank_account_no   VARCHAR(60),
    ADD COLUMN IF NOT EXISTS bank_account_name VARCHAR(120),
    ADD COLUMN IF NOT EXISTS credit_limit      NUMERIC(18,2) NOT NULL DEFAULT 0;

-- ============================================================================
-- 4. UNIFIED APPROVAL MATRIX (ATURAN APPROVAL BERJENJANG)
-- ============================================================================
CREATE TABLE IF NOT EXISTS public.t_erp_approval_matrix (
    rule_id                   BIGSERIAL PRIMARY KEY,
    tenant_id                 BIGINT NOT NULL DEFAULT 1,
    entity_id                 BIGINT,
    branch_id                 BIGINT,
    doc_type                  VARCHAR(30) NOT NULL,
    rule_name                 VARCHAR(150) NOT NULL,
    step_order                SMALLINT NOT NULL DEFAULT 1 CHECK (step_order >= 1),
    min_amount                NUMERIC(18,2) NOT NULL DEFAULT 0,
    max_amount                NUMERIC(18,2),
    approver_role_id          INTEGER NOT NULL,
    approver_user_id          INTEGER,
    require_comment_on_reject BOOLEAN NOT NULL DEFAULT TRUE,
    notify_whatsapp           BOOLEAN NOT NULL DEFAULT FALSE,
    is_active                 BOOLEAN NOT NULL DEFAULT TRUE,
    created_by                VARCHAR(60),
    updated_by                VARCHAR(60),
    created_at                TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at                TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_erp_approval_matrix_lookup
    ON public.t_erp_approval_matrix (tenant_id, doc_type, is_active, step_order);

-- ============================================================================
-- 5. ANTRIAN PERMINTAAN APPROVAL (APPROVAL INBOX)
-- ============================================================================
CREATE TABLE IF NOT EXISTS public.t_erp_approval_request (
    request_id           BIGSERIAL PRIMARY KEY,
    request_no           VARCHAR(40) NOT NULL,
    tenant_id            BIGINT NOT NULL DEFAULT 1,
    entity_id            BIGINT,
    branch_id            BIGINT,
    outlet_id            BIGINT,
    doc_type             VARCHAR(30) NOT NULL,
    doc_id               VARCHAR(64) NOT NULL,
    doc_no               VARCHAR(80) NOT NULL,
    doc_title            VARCHAR(200) NOT NULL,
    doc_amount           NUMERIC(18,2) NOT NULL DEFAULT 0,
    currency_code        VARCHAR(10) NOT NULL DEFAULT 'IDR',
    current_step         SMALLINT NOT NULL DEFAULT 1,
    total_steps          SMALLINT NOT NULL DEFAULT 1,
    status               VARCHAR(20) NOT NULL DEFAULT 'PENDING'
                         CHECK (status IN ('PENDING','APPROVED','REJECTED','REVISION','CANCELLED')),
    requested_by         VARCHAR(60) NOT NULL,
    requested_by_user_id INTEGER,
    requested_at         TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    completed_at         TIMESTAMPTZ,
    notes                TEXT,
    payload_snapshot     JSONB NOT NULL DEFAULT '{}'::jsonb,
    updated_at           TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    CONSTRAINT uq_erp_approval_req_no UNIQUE (tenant_id, request_no)
);

CREATE INDEX IF NOT EXISTS idx_erp_approval_req_inbox
    ON public.t_erp_approval_request (tenant_id, status, doc_type, requested_at DESC);

CREATE INDEX IF NOT EXISTS idx_erp_approval_req_doc
    ON public.t_erp_approval_request (tenant_id, doc_type, doc_id);

-- ============================================================================
-- 6. JEJAK AUDIT KEPUTUSAN APPROVAL
-- ============================================================================
CREATE TABLE IF NOT EXISTS public.t_erp_approval_log (
    log_id           BIGSERIAL PRIMARY KEY,
    request_id       BIGINT NOT NULL REFERENCES public.t_erp_approval_request(request_id) ON DELETE CASCADE,
    step_order       SMALLINT NOT NULL DEFAULT 1,
    rule_id          BIGINT,
    approver_role_id INTEGER,
    actor_user_id    INTEGER,
    actor_username   VARCHAR(60) NOT NULL,
    action           VARCHAR(25) NOT NULL
                     CHECK (action IN ('SUBMIT','APPROVE','REJECT','REQUEST_REVISION','CANCEL','AUTO_APPROVE')),
    comment          TEXT,
    acted_at         TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_erp_approval_log_req
    ON public.t_erp_approval_log (request_id, acted_at ASC);

-- ============================================================================
-- 7. GRAF ALUR DOKUMEN END-TO-END (DOCUMENT FLOW GRAPH)
-- ============================================================================
CREATE TABLE IF NOT EXISTS public.t_erp_doc_link (
    link_id         BIGSERIAL PRIMARY KEY,
    tenant_id       BIGINT NOT NULL DEFAULT 1,
    entity_id       BIGINT,
    source_doc_type VARCHAR(30) NOT NULL,
    source_doc_id   VARCHAR(64) NOT NULL,
    source_doc_no   VARCHAR(80) NOT NULL,
    target_doc_type VARCHAR(30) NOT NULL,
    target_doc_id   VARCHAR(64) NOT NULL,
    target_doc_no   VARCHAR(80) NOT NULL,
    link_type       VARCHAR(30) NOT NULL DEFAULT 'CONVERTED_TO'
                    CHECK (link_type IN (
                        'CONVERTED_TO','FULFILLED_BY','BILLED_BY','RETURNED_BY',
                        'PAID_BY','APPROVED_BY','INTERCOMPANY_MIRROR','RELATED'
                    )),
    amount          NUMERIC(18,2) NOT NULL DEFAULT 0,
    notes           TEXT,
    created_by      VARCHAR(60),
    created_at      TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE UNIQUE INDEX IF NOT EXISTS uq_erp_doc_link_edge
    ON public.t_erp_doc_link (tenant_id, source_doc_type, source_doc_id, target_doc_type, target_doc_id, link_type);

CREATE INDEX IF NOT EXISTS idx_erp_doc_link_src
    ON public.t_erp_doc_link (tenant_id, source_doc_type, source_doc_id);

CREATE INDEX IF NOT EXISTS idx_erp_doc_link_dst
    ON public.t_erp_doc_link (tenant_id, target_doc_type, target_doc_id);

-- ============================================================================
-- 8. REGISTRASI MENU BACKOFFICE: Approval & Alur Dokumen ERP (Parent 6)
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
    WHERE LOWER(COALESCE(form_name, '')) = 'frmerpapprovals'
       OR LOWER(COALESCE(web_route, '')) = '/backoffice/approvals'
    LIMIT 1;

    IF v_menu_id IS NULL THEN
        SELECT COALESCE(MAX(menu_id), 111) + 1 INTO v_menu_id FROM public.t_menu;
        IF v_is_active_bool THEN
            INSERT INTO public.t_menu (
                menu_id, parent_id, menu_name, menu_caption, menu_icon,
                menu_url, form_name, web_route, menu_order, is_active, is_web_enabled,
                created_by, created_at, updated_by, updated_at
            ) VALUES (
                v_menu_id, v_parent_id, 'Approval & Alur Dokumen ERP', 'Approval & Alur Dokumen ERP', 'clipboard_icon',
                'Retail.frmERPApprovals', 'frmERPApprovals', '/backoffice/approvals', 15, TRUE, TRUE,
                'migration-000100', NOW(), 'migration-000100', NOW()
            );
        ELSE
            INSERT INTO public.t_menu (
                menu_id, parent_id, menu_name, menu_caption, menu_icon,
                menu_url, form_name, web_route, menu_order, is_active, is_web_enabled,
                created_by, created_at, updated_by, updated_at
            ) VALUES (
                v_menu_id, v_parent_id, 'Approval & Alur Dokumen ERP', 'Approval & Alur Dokumen ERP', 'clipboard_icon',
                'Retail.frmERPApprovals', 'frmERPApprovals', '/backoffice/approvals', 15, 'Y', TRUE,
                'migration-000100', NOW(), 'migration-000100', NOW()
            );
        END IF;
    ELSE
        UPDATE public.t_menu
        SET parent_id      = COALESCE(v_parent_id, parent_id),
            menu_name      = 'Approval & Alur Dokumen ERP',
            menu_caption   = 'Approval & Alur Dokumen ERP',
            menu_icon      = 'clipboard_icon',
            menu_url       = 'Retail.frmERPApprovals',
            form_name      = 'frmERPApprovals',
            web_route      = '/backoffice/approvals',
            menu_order     = 15,
            is_web_enabled = TRUE,
            updated_by     = 'migration-000100',
            updated_at     = NOW()
        WHERE menu_id = v_menu_id;

        IF v_is_active_bool THEN
            EXECUTE 'UPDATE public.t_menu SET is_active = TRUE WHERE menu_id = $1' USING v_menu_id;
        ELSE
            EXECUTE 'UPDATE public.t_menu SET is_active = ''Y'' WHERE menu_id = $1' USING v_menu_id;
        END IF;
    END IF;

    -- Grant penuh untuk Admin (1) & Developer (99); blokir mutlak Kasir (2)
    DELETE FROM public.t_role_menu_access
    WHERE menu_id = v_menu_id AND role_id IN (1, 2, 99);

    INSERT INTO public.t_role_menu_access (
        role_id, menu_id, can_view, can_add, can_edit, can_delete,
        created_by, created_at, updated_by, updated_at
    )
    SELECT r.role_id, v_menu_id, TRUE, TRUE, TRUE, TRUE,
           'migration-000100', NOW(), 'migration-000100', NOW()
    FROM public.t_user_role r
    WHERE r.role_id IN (1, 99);

    -- Grant operasional untuk role Manager / Supervisor / Finance / Purchasing / Warehouse
    FOR v_role_id IN
        SELECT role_id FROM public.t_user_role
        WHERE role_id NOT IN (1, 2, 99)
          AND (
              LOWER(COALESCE(role_name, '')) LIKE '%manager%'
              OR LOWER(COALESCE(role_name, '')) LIKE '%spv%'
              OR LOWER(COALESCE(role_name, '')) LIKE '%supervisor%'
              OR LOWER(COALESCE(role_name, '')) LIKE '%finance%'
              OR LOWER(COALESCE(role_name, '')) LIKE '%keuangan%'
              OR LOWER(COALESCE(role_name, '')) LIKE '%akunt%'
              OR LOWER(COALESCE(role_name, '')) LIKE '%purchas%'
              OR LOWER(COALESCE(role_name, '')) LIKE '%pengadaan%'
              OR LOWER(COALESCE(role_name, '')) LIKE '%gudang%'
          )
    LOOP
        DELETE FROM public.t_role_menu_access
        WHERE menu_id = v_menu_id AND role_id = v_role_id;

        INSERT INTO public.t_role_menu_access (
            role_id, menu_id, can_view, can_add, can_edit, can_delete,
            created_by, created_at, updated_by, updated_at
        ) VALUES (
            v_role_id, v_menu_id, TRUE, TRUE, TRUE, FALSE,
            'migration-000100', NOW(), 'migration-000100', NOW()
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
