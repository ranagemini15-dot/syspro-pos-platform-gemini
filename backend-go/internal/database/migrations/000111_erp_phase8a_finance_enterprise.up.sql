-- 000111_erp_phase8a_finance_enterprise.up.sql
-- ERP Fase 8A: Finance Enterprise Lanjutan
--   1. Fixed Assets (FA) Full Lifecycle
--   2. Multi-Currency & Forex Revaluation
--   3. Treasury Cash Advance (Bon Sementara / Petty Cash / Dropping) & Cross-Budget Reallocation
--   4. Direct/Indirect Cash Flow Rule & Rosetta Financial Statement Mapper

BEGIN;

-- ============================================================================
-- 1. EXPAND t_erp_doc_sequence UNTUK FA, DEP, FXR, ADV, CBG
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
            'FA','DEP','FXR','ADV','CBG'
        ));
END $$;

INSERT INTO public.t_erp_doc_sequence (tenant_id, doc_type, prefix, period_format, padding)
SELECT t.tenant_id, d.doc_type, d.prefix, 'YYMM', 5
FROM public.t_org_tenant t
CROSS JOIN (VALUES ('FA','FA'), ('DEP','DEP'), ('FXR','FXR'), ('ADV','ADV'), ('CBG','CBG')) AS d(doc_type, prefix)
WHERE NOT EXISTS (
    SELECT 1 FROM public.t_erp_doc_sequence s
    WHERE s.tenant_id = t.tenant_id
      AND s.entity_id IS NULL
      AND s.outlet_id IS NULL
      AND s.doc_type = d.doc_type
);

-- ============================================================================
-- 2. FIXED ASSETS (FA) FULL LIFECYCLE
-- ============================================================================
CREATE TABLE IF NOT EXISTS public.t_fa_asset (
    asset_id                BIGSERIAL PRIMARY KEY,
    asset_no                VARCHAR(40) NOT NULL,
    tenant_id               BIGINT NOT NULL DEFAULT 1,
    entity_id               BIGINT NOT NULL,
    asset_name              VARCHAR(200) NOT NULL,
    asset_category          VARCHAR(60) NOT NULL DEFAULT 'PERALATAN',
    serial_no               VARCHAR(80) NOT NULL DEFAULT '',
    barcode                 VARCHAR(80) NOT NULL DEFAULT '',
    acquisition_date        DATE NOT NULL DEFAULT CURRENT_DATE,
    service_date            DATE NOT NULL DEFAULT CURRENT_DATE,
    acquisition_cost        NUMERIC(18,2) NOT NULL CHECK (acquisition_cost > 0),
    salvage_value           NUMERIC(18,2) NOT NULL DEFAULT 0 CHECK (salvage_value >= 0),
    useful_life_months      INT NOT NULL DEFAULT 60 CHECK (useful_life_months > 0),
    depr_method             VARCHAR(25) NOT NULL DEFAULT 'STRAIGHT_LINE'
                            CHECK (depr_method IN ('STRAIGHT_LINE','DECLINING_BALANCE')),
    accum_depr              NUMERIC(18,2) NOT NULL DEFAULT 0,
    net_book_value          NUMERIC(18,2) NOT NULL DEFAULT 0,
    last_depr_period        VARCHAR(7) NOT NULL DEFAULT '',
    assigned_to             VARCHAR(100) NOT NULL DEFAULT '',
    department              VARCHAR(80) NOT NULL DEFAULT '',
    location_name           VARCHAR(120) NOT NULL DEFAULT '',
    ref_po_no               VARCHAR(60) NOT NULL DEFAULT '',
    asset_account_id        BIGINT REFERENCES public.t_acc_coa(account_id),
    depr_expense_account_id BIGINT REFERENCES public.t_acc_coa(account_id),
    accum_depr_account_id   BIGINT REFERENCES public.t_acc_coa(account_id),
    status                  VARCHAR(20) NOT NULL DEFAULT 'ACTIVE'
                            CHECK (status IN ('DRAFT','ACTIVE','DISPOSED','RETIRED')),
    disposal_date           DATE,
    disposal_amount         NUMERIC(18,2) NOT NULL DEFAULT 0,
    disposal_gain_loss      NUMERIC(18,2) NOT NULL DEFAULT 0,
    disposal_journal_id     BIGINT,
    notes                   TEXT,
    created_by              VARCHAR(60),
    created_at              TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at              TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    CONSTRAINT uq_fa_asset_no UNIQUE (tenant_id, asset_no)
);

CREATE TABLE IF NOT EXISTS public.t_fa_depreciation_run (
    run_id            BIGSERIAL PRIMARY KEY,
    run_no            VARCHAR(40) NOT NULL,
    tenant_id         BIGINT NOT NULL DEFAULT 1,
    entity_id         BIGINT NOT NULL,
    period_ym         VARCHAR(7) NOT NULL,
    asset_count       INT NOT NULL DEFAULT 0,
    total_depr_amount NUMERIC(18,2) NOT NULL DEFAULT 0,
    journal_id        BIGINT,
    status            VARCHAR(20) NOT NULL DEFAULT 'POSTED'
                      CHECK (status IN ('POSTED','REVERSED')),
    created_by        VARCHAR(60),
    created_at        TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    CONSTRAINT uq_fa_depr_run_no UNIQUE (tenant_id, run_no),
    CONSTRAINT uq_fa_depr_run_period UNIQUE (tenant_id, entity_id, period_ym)
);

CREATE TABLE IF NOT EXISTS public.t_fa_depreciation_line (
    line_id      BIGSERIAL PRIMARY KEY,
    run_id       BIGINT NOT NULL REFERENCES public.t_fa_depreciation_run(run_id) ON DELETE CASCADE,
    asset_id     BIGINT NOT NULL REFERENCES public.t_fa_asset(asset_id),
    asset_no     VARCHAR(40) NOT NULL,
    asset_name   VARCHAR(200) NOT NULL,
    depr_method  VARCHAR(25) NOT NULL,
    depr_amount  NUMERIC(18,2) NOT NULL,
    accum_before NUMERIC(18,2) NOT NULL,
    accum_after  NUMERIC(18,2) NOT NULL,
    nbv_after    NUMERIC(18,2) NOT NULL
);

CREATE TABLE IF NOT EXISTS public.t_fa_movement (
    move_id       BIGSERIAL PRIMARY KEY,
    tenant_id     BIGINT NOT NULL DEFAULT 1,
    asset_id      BIGINT NOT NULL REFERENCES public.t_fa_asset(asset_id) ON DELETE CASCADE,
    move_type     VARCHAR(25) NOT NULL CHECK (move_type IN ('ASSIGN','TRANSFER','RETURN','RETIRE')),
    move_date     DATE NOT NULL DEFAULT CURRENT_DATE,
    from_assignee VARCHAR(100) NOT NULL DEFAULT '',
    to_assignee   VARCHAR(100) NOT NULL DEFAULT '',
    from_location VARCHAR(120) NOT NULL DEFAULT '',
    to_location   VARCHAR(120) NOT NULL DEFAULT '',
    notes         TEXT,
    created_by    VARCHAR(60),
    created_at    TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- ============================================================================
-- 3. MULTI-CURRENCY & FOREX REVALUATION
-- ============================================================================
CREATE TABLE IF NOT EXISTS public.t_fin_currency (
    currency_id          BIGSERIAL PRIMARY KEY,
    tenant_id            BIGINT NOT NULL DEFAULT 1,
    currency_code        VARCHAR(10) NOT NULL,
    currency_name        VARCHAR(80) NOT NULL,
    symbol               VARCHAR(10) NOT NULL DEFAULT '',
    is_base              BOOLEAN NOT NULL DEFAULT FALSE,
    is_active            BOOLEAN NOT NULL DEFAULT TRUE,
    unreal_gain_account_id BIGINT REFERENCES public.t_acc_coa(account_id),
    unreal_loss_account_id BIGINT REFERENCES public.t_acc_coa(account_id),
    real_gain_account_id   BIGINT REFERENCES public.t_acc_coa(account_id),
    real_loss_account_id   BIGINT REFERENCES public.t_acc_coa(account_id),
    updated_by           VARCHAR(60),
    updated_at           TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    CONSTRAINT uq_fin_currency UNIQUE (tenant_id, currency_code)
);

INSERT INTO public.t_fin_currency (tenant_id, currency_code, currency_name, symbol, is_base, is_active, updated_by)
SELECT t.tenant_id, c.code, c.name, c.sym, c.is_base, TRUE, 'migration-000111'
FROM public.t_org_tenant t
CROSS JOIN (VALUES
    ('IDR', 'Rupiah Indonesia', 'Rp', TRUE),
    ('USD', 'US Dollar', '$', FALSE),
    ('SGD', 'Singapore Dollar', 'S$', FALSE),
    ('EUR', 'Euro', 'EUR', FALSE)
) AS c(code, name, sym, is_base)
ON CONFLICT (tenant_id, currency_code) DO NOTHING;

CREATE TABLE IF NOT EXISTS public.t_fin_exchange_rate (
    rate_id        BIGSERIAL PRIMARY KEY,
    tenant_id      BIGINT NOT NULL DEFAULT 1,
    currency_code  VARCHAR(10) NOT NULL,
    effective_date DATE NOT NULL,
    rate_to_base   NUMERIC(18,6) NOT NULL CHECK (rate_to_base > 0),
    source         VARCHAR(40) NOT NULL DEFAULT 'MANUAL',
    created_by     VARCHAR(60),
    created_at     TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    CONSTRAINT uq_fin_exchange_rate UNIQUE (tenant_id, currency_code, effective_date)
);

CREATE TABLE IF NOT EXISTS public.t_fin_forex_reval (
    reval_id         BIGSERIAL PRIMARY KEY,
    reval_no         VARCHAR(40) NOT NULL,
    tenant_id        BIGINT NOT NULL DEFAULT 1,
    entity_id        BIGINT NOT NULL,
    period_ym        VARCHAR(7) NOT NULL,
    currency_code    VARCHAR(10) NOT NULL,
    foreign_balance  NUMERIC(18,2) NOT NULL,
    book_rate        NUMERIC(18,6) NOT NULL,
    closing_rate     NUMERIC(18,6) NOT NULL,
    gain_loss_amount NUMERIC(18,2) NOT NULL,
    journal_id       BIGINT,
    status           VARCHAR(20) NOT NULL DEFAULT 'POSTED',
    notes            TEXT,
    created_by       VARCHAR(60),
    created_at       TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    CONSTRAINT uq_fin_forex_reval_no UNIQUE (tenant_id, reval_no)
);

-- ============================================================================
-- 4. TREASURY CASH ADVANCE (BON SEMENTARA / DROPPING) & CROSS-BUDGET
-- ============================================================================
CREATE TABLE IF NOT EXISTS public.t_fin_cash_advance (
    adv_id              BIGSERIAL PRIMARY KEY,
    adv_no              VARCHAR(40) NOT NULL,
    tenant_id           BIGINT NOT NULL DEFAULT 1,
    entity_id           BIGINT NOT NULL,
    adv_type            VARCHAR(25) NOT NULL DEFAULT 'CASH_ADVANCE'
                        CHECK (adv_type IN ('CASH_ADVANCE','PETTY_CASH','DROPPING')),
    request_date        DATE NOT NULL DEFAULT CURRENT_DATE,
    holder_name         VARCHAR(100) NOT NULL,
    department          VARCHAR(80) NOT NULL DEFAULT '',
    purpose             TEXT NOT NULL,
    amount_requested    NUMERIC(18,2) NOT NULL CHECK (amount_requested > 0),
    amount_disbursed    NUMERIC(18,2) NOT NULL DEFAULT 0,
    amount_realized     NUMERIC(18,2) NOT NULL DEFAULT 0,
    amount_refunded     NUMERIC(18,2) NOT NULL DEFAULT 0,
    disbursed_at        TIMESTAMPTZ,
    settled_at          TIMESTAMPTZ,
    disburse_journal_id BIGINT,
    settle_journal_id   BIGINT,
    status              VARCHAR(20) NOT NULL DEFAULT 'SUBMITTED'
                        CHECK (status IN ('SUBMITTED','APPROVED','DISBURSED','SETTLED','REJECTED')),
    approved_by         VARCHAR(60),
    notes               TEXT,
    created_by          VARCHAR(60),
    created_at          TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at          TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    CONSTRAINT uq_fin_cash_advance_no UNIQUE (tenant_id, adv_no)
);

CREATE TABLE IF NOT EXISTS public.t_fin_cross_budget (
    cbg_id            BIGSERIAL PRIMARY KEY,
    cbg_no            VARCHAR(40) NOT NULL,
    tenant_id         BIGINT NOT NULL DEFAULT 1,
    entity_id         BIGINT NOT NULL,
    budget_id         BIGINT NOT NULL REFERENCES public.t_fin_budget(budget_id),
    from_line_id      BIGINT NOT NULL REFERENCES public.t_fin_budget_line(line_id),
    to_line_id        BIGINT NOT NULL REFERENCES public.t_fin_budget_line(line_id),
    from_account_code VARCHAR(30) NOT NULL DEFAULT '',
    to_account_code   VARCHAR(30) NOT NULL DEFAULT '',
    transfer_amount   NUMERIC(18,2) NOT NULL CHECK (transfer_amount > 0),
    reason            TEXT NOT NULL,
    status            VARCHAR(20) NOT NULL DEFAULT 'SUBMITTED'
                      CHECK (status IN ('SUBMITTED','APPROVED','REJECTED')),
    approved_by       VARCHAR(60),
    approved_at       TIMESTAMPTZ,
    created_by        VARCHAR(60),
    created_at        TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    CONSTRAINT uq_fin_cross_budget_no UNIQUE (tenant_id, cbg_no)
);

-- ============================================================================
-- 5. DIRECT/INDIRECT CASH FLOW RULE & ROSETTA STATEMENT MAPPER
-- ============================================================================
CREATE TABLE IF NOT EXISTS public.t_fin_cf_rule (
    rule_id        BIGSERIAL PRIMARY KEY,
    tenant_id      BIGINT NOT NULL DEFAULT 1,
    method         VARCHAR(15) NOT NULL DEFAULT 'DIRECT' CHECK (method IN ('DIRECT','INDIRECT')),
    section        VARCHAR(25) NOT NULL CHECK (section IN ('OPERATING','INVESTING','FINANCING')),
    line_label     VARCHAR(150) NOT NULL,
    account_prefix VARCHAR(30) NOT NULL,
    sign_factor    SMALLINT NOT NULL DEFAULT 1 CHECK (sign_factor IN (-1, 1)),
    seq            INT NOT NULL DEFAULT 10,
    is_active      BOOLEAN NOT NULL DEFAULT TRUE,
    updated_by     VARCHAR(60),
    updated_at     TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

INSERT INTO public.t_fin_cf_rule (tenant_id, method, section, line_label, account_prefix, sign_factor, seq, is_active, updated_by)
SELECT t.tenant_id, r.method, r.section, r.lbl, r.pref, r.sgn, r.seq, TRUE, 'migration-000111'
FROM public.t_org_tenant t
CROSS JOIN (VALUES
    ('DIRECT', 'OPERATING', 'Penerimaan Kas dari Penjualan', '4', 1, 10),
    ('DIRECT', 'OPERATING', 'Pembayaran HPP & Bahan Baku', '5', -1, 20),
    ('DIRECT', 'OPERATING', 'Pembayaran Beban Operasional', '6', -1, 30),
    ('DIRECT', 'INVESTING', 'Perolehan / Mutasi Aset Tetap', '15', -1, 40),
    ('DIRECT', 'FINANCING', 'Penerimaan / Pelunasan Kewajiban', '2', 1, 50),
    ('DIRECT', 'FINANCING', 'Setoran Modal / Ekuitas', '3', 1, 60)
) AS r(method, section, lbl, pref, sgn, seq)
WHERE NOT EXISTS (
    SELECT 1 FROM public.t_fin_cf_rule e
    WHERE e.tenant_id = t.tenant_id AND e.method = r.method AND e.account_prefix = r.pref AND e.line_label = r.lbl
);

CREATE TABLE IF NOT EXISTS public.t_fin_rosetta_group (
    group_id       BIGSERIAL PRIMARY KEY,
    tenant_id      BIGINT NOT NULL DEFAULT 1,
    group_code     VARCHAR(30) NOT NULL,
    group_name     VARCHAR(150) NOT NULL,
    statement_type VARCHAR(25) NOT NULL DEFAULT 'PL' CHECK (statement_type IN ('PL','BS','CF','CUSTOM')),
    seq            INT NOT NULL DEFAULT 10,
    default_sign   SMALLINT NOT NULL DEFAULT 1 CHECK (default_sign IN (-1, 1)),
    CONSTRAINT uq_fin_rosetta_group UNIQUE (tenant_id, group_code)
);

CREATE TABLE IF NOT EXISTS public.t_fin_rosetta_rule (
    rule_id        BIGSERIAL PRIMARY KEY,
    group_id       BIGINT NOT NULL REFERENCES public.t_fin_rosetta_group(group_id) ON DELETE CASCADE,
    account_prefix VARCHAR(30) NOT NULL,
    label          VARCHAR(150) NOT NULL DEFAULT '',
    sign_factor    SMALLINT NOT NULL DEFAULT 1 CHECK (sign_factor IN (-1, 1)),
    seq            INT NOT NULL DEFAULT 10
);

INSERT INTO public.t_fin_rosetta_group (tenant_id, group_code, group_name, statement_type, seq, default_sign)
SELECT t.tenant_id, g.code, g.name, g.stype, g.seq, g.sgn
FROM public.t_org_tenant t
CROSS JOIN (VALUES
    ('REV',   'Pendapatan Usaha (Revenue)',    'PL', 10,  1),
    ('COGS',  'Harga Pokok Penjualan (COGS)',  'PL', 20, -1),
    ('OPEX',  'Beban Operasional (OPEX)',      'PL', 30, -1),
    ('OTHER', 'Pendapatan / Beban Lain-lain',  'PL', 40,  1)
) AS g(code, name, stype, seq, sgn)
ON CONFLICT (tenant_id, group_code) DO NOTHING;

INSERT INTO public.t_fin_rosetta_rule (group_id, account_prefix, label, sign_factor, seq)
SELECT rg.group_id, r.pref, r.lbl, r.sgn, r.seq
FROM public.t_fin_rosetta_group rg
JOIN (VALUES
    ('REV',   '4', 'Akun Pendapatan (4xxx)',  1, 10),
    ('COGS',  '5', 'Akun HPP (5xxx)',        -1, 10),
    ('OPEX',  '6', 'Akun Beban (6xxx)',      -1, 10),
    ('OTHER', '7', 'Pendapatan Lain (7xxx)',  1, 10),
    ('OTHER', '8', 'Beban Lain (8xxx)',      -1, 20)
) AS r(gcode, pref, lbl, sgn, seq) ON r.gcode = rg.group_code
WHERE NOT EXISTS (
    SELECT 1 FROM public.t_fin_rosetta_rule ex
    WHERE ex.group_id = rg.group_id AND ex.account_prefix = r.pref
);

-- ============================================================================
-- 6. MENU REGISTRATION (frmERPFinanceEnterprise)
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
    WHERE form_name = 'frmERPFinanceEnterprise' OR web_route = '/backoffice/erp-finance-enterprise'
    LIMIT 1;

    IF v_menu_id IS NULL THEN
        SELECT COALESCE(MAX(menu_id), 121) + 1 INTO v_menu_id FROM public.t_menu;
        IF v_is_active_bool THEN
            INSERT INTO public.t_menu (
                menu_id, parent_id, menu_name, menu_caption, menu_icon,
                menu_url, form_name, web_route, menu_order, is_active, is_web_enabled,
                created_by, created_at, updated_by, updated_at
            ) VALUES (
                v_menu_id, v_parent_id, 'Finance Enterprise (FA, Valas & CashFlow)', 'Finance Enterprise (FA, Valas & CashFlow)', 'money_icon',
                'Retail.frmERPFinanceEnterprise', 'frmERPFinanceEnterprise', '/backoffice/erp-finance-enterprise', 23, TRUE, TRUE,
                'migration-000111', NOW(), 'migration-000111', NOW()
            );
        ELSE
            INSERT INTO public.t_menu (
                menu_id, parent_id, menu_name, menu_caption, menu_icon,
                menu_url, form_name, web_route, menu_order, is_active, is_web_enabled,
                created_by, created_at, updated_by, updated_at
            ) VALUES (
                v_menu_id, v_parent_id, 'Finance Enterprise (FA, Valas & CashFlow)', 'Finance Enterprise (FA, Valas & CashFlow)', 'money_icon',
                'Retail.frmERPFinanceEnterprise', 'frmERPFinanceEnterprise', '/backoffice/erp-finance-enterprise', 23, 'Y', TRUE,
                'migration-000111', NOW(), 'migration-000111', NOW()
            );
        END IF;
    ELSE
        UPDATE public.t_menu
        SET parent_id      = COALESCE(v_parent_id, parent_id),
            menu_name      = 'Finance Enterprise (FA, Valas & CashFlow)',
            menu_caption   = 'Finance Enterprise (FA, Valas & CashFlow)',
            menu_icon      = 'money_icon',
            menu_url       = 'Retail.frmERPFinanceEnterprise',
            form_name      = 'frmERPFinanceEnterprise',
            web_route      = '/backoffice/erp-finance-enterprise',
            menu_order     = 23,
            is_web_enabled = TRUE,
            updated_by     = 'migration-000111',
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
    SELECT r.role_id, v_menu_id, TRUE, (r.role_id IN (1, 5, 6, 99)), (r.role_id IN (1, 5, 6, 99)), (r.role_id IN (1, 99)),
           'migration-000111', NOW(), 'migration-000111', NOW()
    FROM public.t_user_role r
    WHERE r.role_id IN (1, 5, 6, 99);

    FOR v_role_id IN
        SELECT role_id FROM public.t_user_role
        WHERE role_id NOT IN (1, 2, 5, 6, 99)
          AND (
              LOWER(COALESCE(role_name, '')) LIKE '%finance%'
              OR LOWER(COALESCE(role_name, '')) LIKE '%akunt%'
              OR LOWER(COALESCE(role_name, '')) LIKE '%manager%'
          )
    LOOP
        DELETE FROM public.t_role_menu_access WHERE menu_id = v_menu_id AND role_id = v_role_id;
        INSERT INTO public.t_role_menu_access (
            role_id, menu_id, can_view, can_add, can_edit, can_delete,
            created_by, created_at, updated_by, updated_at
        ) VALUES (
            v_role_id, v_menu_id, TRUE, FALSE, FALSE, FALSE,
            'migration-000111', NOW(), 'migration-000111', NOW()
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
