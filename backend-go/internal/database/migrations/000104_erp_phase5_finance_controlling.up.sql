-- 000104_erp_phase5_finance_controlling.up.sql
-- ERP Fase 5: Finance & Controlling
-- Budget & Variance, Bank Statement CSV/MT940 Auto-Reconcile,
-- Inter-Company Auto-Mirroring & Consolidated Holding, Tax Center PPN/PPh

BEGIN;

-- ============================================================================
-- 1. EXPAND t_erp_doc_sequence UNTUK BST (Bank Statement) & SEED BUD/BST/IC_INV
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
            'PR','RFQ','SQ','SO','DO','PICK','PUT','CN','DN','BUD','APR','LC','MOVE','BST'
        ));
END $$;

INSERT INTO public.t_erp_doc_sequence (tenant_id, doc_type, prefix, period_format, padding)
SELECT t.tenant_id, d.doc_type, d.prefix, 'YYMM', 5
FROM public.t_org_tenant t
CROSS JOIN (VALUES ('BUD', 'BUD'), ('BST', 'BST'), ('IC_INV', 'IC')) AS d(doc_type, prefix)
WHERE NOT EXISTS (
    SELECT 1 FROM public.t_erp_doc_sequence s
    WHERE s.tenant_id = t.tenant_id
      AND s.entity_id IS NULL
      AND s.outlet_id IS NULL
      AND s.doc_type = d.doc_type
);

-- ============================================================================
-- 2. BUDGET & VARIANCE (t_fin_budget & t_fin_budget_line)
-- ============================================================================
CREATE TABLE IF NOT EXISTS public.t_fin_budget (
    budget_id          BIGSERIAL PRIMARY KEY,
    budget_no          VARCHAR(40) NOT NULL,
    tenant_id          BIGINT NOT NULL DEFAULT 1,
    entity_id          BIGINT NOT NULL,
    fiscal_year        SMALLINT NOT NULL,
    budget_name        VARCHAR(160) NOT NULL,
    cost_center        VARCHAR(60) NOT NULL DEFAULT '',
    status             VARCHAR(20) NOT NULL DEFAULT 'DRAFT'
                       CHECK (status IN ('DRAFT','APPROVED','LOCKED','CANCELLED')),
    enforce_hard_limit BOOLEAN NOT NULL DEFAULT FALSE,
    total_budget       NUMERIC(18,2) NOT NULL DEFAULT 0,
    notes              TEXT,
    approved_by        VARCHAR(60),
    approved_at        TIMESTAMPTZ,
    created_by         VARCHAR(60),
    created_at         TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at         TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    CONSTRAINT uq_fin_budget_no UNIQUE (tenant_id, budget_no)
);

CREATE TABLE IF NOT EXISTS public.t_fin_budget_line (
    line_id      BIGSERIAL PRIMARY KEY,
    budget_id    BIGINT NOT NULL REFERENCES public.t_fin_budget(budget_id) ON DELETE CASCADE,
    account_id   BIGINT NOT NULL REFERENCES public.t_acc_coa(account_id),
    account_code VARCHAR(30) NOT NULL,
    account_name VARCHAR(150) NOT NULL,
    cost_center  VARCHAR(60) NOT NULL DEFAULT '',
    m01          NUMERIC(18,2) NOT NULL DEFAULT 0,
    m02          NUMERIC(18,2) NOT NULL DEFAULT 0,
    m03          NUMERIC(18,2) NOT NULL DEFAULT 0,
    m04          NUMERIC(18,2) NOT NULL DEFAULT 0,
    m05          NUMERIC(18,2) NOT NULL DEFAULT 0,
    m06          NUMERIC(18,2) NOT NULL DEFAULT 0,
    m07          NUMERIC(18,2) NOT NULL DEFAULT 0,
    m08          NUMERIC(18,2) NOT NULL DEFAULT 0,
    m09          NUMERIC(18,2) NOT NULL DEFAULT 0,
    m10          NUMERIC(18,2) NOT NULL DEFAULT 0,
    m11          NUMERIC(18,2) NOT NULL DEFAULT 0,
    m12          NUMERIC(18,2) NOT NULL DEFAULT 0,
    annual_total NUMERIC(18,2) NOT NULL DEFAULT 0
);

CREATE INDEX IF NOT EXISTS idx_fin_budget_lookup
    ON public.t_fin_budget (tenant_id, entity_id, fiscal_year, status);

-- ============================================================================
-- 3. BANK STATEMENT IMPORT & AUTO-RECONCILE
-- ============================================================================
CREATE TABLE IF NOT EXISTS public.t_fin_bank_statement (
    statement_id    BIGSERIAL PRIMARY KEY,
    statement_no    VARCHAR(40) NOT NULL,
    tenant_id       BIGINT NOT NULL DEFAULT 1,
    entity_id       BIGINT NOT NULL,
    cash_account_id BIGINT NOT NULL REFERENCES public.t_acc_coa(account_id),
    source_format   VARCHAR(20) NOT NULL DEFAULT 'CSV'
                    CHECK (source_format IN ('CSV','MT940','MANUAL')),
    statement_date  DATE NOT NULL,
    opening_balance NUMERIC(18,2) NOT NULL DEFAULT 0,
    closing_balance NUMERIC(18,2) NOT NULL DEFAULT 0,
    total_lines     INT NOT NULL DEFAULT 0,
    matched_lines   INT NOT NULL DEFAULT 0,
    status          VARCHAR(20) NOT NULL DEFAULT 'IMPORTED'
                    CHECK (status IN ('IMPORTED','RECONCILING','RECONCILED')),
    notes           TEXT,
    imported_by     VARCHAR(60),
    created_at      TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at      TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    CONSTRAINT uq_fin_bank_stmt_no UNIQUE (tenant_id, statement_no)
);

CREATE TABLE IF NOT EXISTS public.t_fin_bank_statement_line (
    stmt_line_id            BIGSERIAL PRIMARY KEY,
    statement_id            BIGINT NOT NULL REFERENCES public.t_fin_bank_statement(statement_id) ON DELETE CASCADE,
    line_no                 INT NOT NULL,
    tx_date                 DATE NOT NULL,
    value_date              DATE,
    direction               VARCHAR(10) NOT NULL CHECK (direction IN ('CREDIT','DEBIT')),
    amount                  NUMERIC(18,2) NOT NULL CHECK (amount > 0),
    reference_no            VARCHAR(120) NOT NULL DEFAULT '',
    description             TEXT NOT NULL DEFAULT '',
    match_status            VARCHAR(20) NOT NULL DEFAULT 'UNMATCHED'
                            CHECK (match_status IN ('UNMATCHED','AUTO_MATCHED','MANUAL_MATCHED','IGNORED')),
    matched_journal_line_id BIGINT REFERENCES public.t_acc_journal_line(line_id),
    match_score             INT NOT NULL DEFAULT 0,
    matched_by              VARCHAR(60),
    matched_at              TIMESTAMPTZ
);

CREATE INDEX IF NOT EXISTS idx_fin_bank_stmt_lookup
    ON public.t_fin_bank_statement (tenant_id, entity_id, statement_date DESC);

-- ============================================================================
-- 4. EXTEND t_erp_intercompany_tx (AUTO-MIRRORING & CONSOLIDATION ELIMINATION)
-- ============================================================================
ALTER TABLE public.t_erp_intercompany_tx
    ADD COLUMN IF NOT EXISTS seller_ar_invoice_id        BIGINT,
    ADD COLUMN IF NOT EXISTS buyer_ap_bill_id            BIGINT,
    ADD COLUMN IF NOT EXISTS eliminated_in_consolidation BOOLEAN NOT NULL DEFAULT TRUE;

-- ============================================================================
-- 5. REGISTRASI MENU BACKOFFICE: Finance & Controlling ERP (Parent 6)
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
    WHERE LOWER(COALESCE(form_name, '')) = 'frmfinancecontrolling'
       OR LOWER(COALESCE(web_route, '')) = '/backoffice/finance-controlling'
    LIMIT 1;

    IF v_menu_id IS NULL THEN
        SELECT COALESCE(MAX(menu_id), 115) + 1 INTO v_menu_id FROM public.t_menu;
        IF v_is_active_bool THEN
            INSERT INTO public.t_menu (
                menu_id, parent_id, menu_name, menu_caption, menu_icon,
                menu_url, form_name, web_route, menu_order, is_active, is_web_enabled,
                created_by, created_at, updated_by, updated_at
            ) VALUES (
                v_menu_id, v_parent_id, 'Finance & Controlling ERP', 'Finance & Controlling ERP', 'bank_icon',
                'Retail.frmFinanceControlling', 'frmFinanceControlling', '/backoffice/finance-controlling', 19, TRUE, TRUE,
                'migration-000104', NOW(), 'migration-000104', NOW()
            );
        ELSE
            INSERT INTO public.t_menu (
                menu_id, parent_id, menu_name, menu_caption, menu_icon,
                menu_url, form_name, web_route, menu_order, is_active, is_web_enabled,
                created_by, created_at, updated_by, updated_at
            ) VALUES (
                v_menu_id, v_parent_id, 'Finance & Controlling ERP', 'Finance & Controlling ERP', 'bank_icon',
                'Retail.frmFinanceControlling', 'frmFinanceControlling', '/backoffice/finance-controlling', 19, 'Y', TRUE,
                'migration-000104', NOW(), 'migration-000104', NOW()
            );
        END IF;
    ELSE
        UPDATE public.t_menu
        SET parent_id      = COALESCE(v_parent_id, parent_id),
            menu_name      = 'Finance & Controlling ERP',
            menu_caption   = 'Finance & Controlling ERP',
            menu_icon      = 'bank_icon',
            menu_url       = 'Retail.frmFinanceControlling',
            form_name      = 'frmFinanceControlling',
            web_route      = '/backoffice/finance-controlling',
            menu_order     = 19,
            is_web_enabled = TRUE,
            updated_by     = 'migration-000104',
            updated_at     = NOW()
        WHERE menu_id = v_menu_id;

        IF v_is_active_bool THEN
            EXECUTE 'UPDATE public.t_menu SET is_active = TRUE WHERE menu_id = $1' USING v_menu_id;
        ELSE
            EXECUTE 'UPDATE public.t_menu SET is_active = ''Y'' WHERE menu_id = $1' USING v_menu_id;
        END IF;
    END IF;

    DELETE FROM public.t_role_menu_access
    WHERE menu_id = v_menu_id AND role_id IN (1, 2, 5, 6, 99);

    INSERT INTO public.t_role_menu_access (
        role_id, menu_id, can_view, can_add, can_edit, can_delete,
        created_by, created_at, updated_by, updated_at
    )
    SELECT r.role_id, v_menu_id, TRUE, TRUE, TRUE, (r.role_id IN (1, 99)),
           'migration-000104', NOW(), 'migration-000104', NOW()
    FROM public.t_user_role r
    WHERE r.role_id IN (1, 5, 6, 99);

    FOR v_role_id IN
        SELECT role_id FROM public.t_user_role
        WHERE role_id NOT IN (1, 2, 5, 6, 99)
          AND (
              LOWER(COALESCE(role_name, '')) LIKE '%finance%'
              OR LOWER(COALESCE(role_name, '')) LIKE '%keuangan%'
              OR LOWER(COALESCE(role_name, '')) LIKE '%akunt%'
              OR LOWER(COALESCE(role_name, '')) LIKE '%controller%'
              OR LOWER(COALESCE(role_name, '')) LIKE '%tax%'
          )
    LOOP
        DELETE FROM public.t_role_menu_access
        WHERE menu_id = v_menu_id AND role_id = v_role_id;

        INSERT INTO public.t_role_menu_access (
            role_id, menu_id, can_view, can_add, can_edit, can_delete,
            created_by, created_at, updated_by, updated_at
        ) VALUES (
            v_role_id, v_menu_id, TRUE, TRUE, TRUE, FALSE,
            'migration-000104', NOW(), 'migration-000104', NOW()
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
