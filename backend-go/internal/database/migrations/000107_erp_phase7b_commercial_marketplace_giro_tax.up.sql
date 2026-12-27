-- 000107_erp_phase7b_commercial_marketplace_giro_tax.up.sql
-- ERP Fase 7B: Commercial O2C/P2P Upgrade, Marketplace Settlement Multi-Platform,
--              Giro/Cek Mundur & Clearing, Seri Faktur Pajak & CoreTax XML

BEGIN;

-- ============================================================================
-- 1. EXPAND t_erp_doc_sequence UNTUK MKS, GIR, TI, AR_INV, AP_BIL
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
            'MKS','GIR','TI','AR_INV','AP_BIL'
        ));
END $$;

INSERT INTO public.t_erp_doc_sequence (tenant_id, doc_type, prefix, period_format, padding)
SELECT t.tenant_id, d.doc_type, d.prefix, 'YYMM', 5
FROM public.t_org_tenant t
CROSS JOIN (VALUES
    ('MKS', 'MKS'),
    ('GIR', 'GIR'),
    ('TI', 'TI'),
    ('AR_INV', 'INV'),
    ('AP_BIL', 'BIL')
) AS d(doc_type, prefix)
WHERE NOT EXISTS (
    SELECT 1 FROM public.t_erp_doc_sequence s
    WHERE s.tenant_id = t.tenant_id
      AND s.entity_id IS NULL
      AND s.outlet_id IS NULL
      AND s.doc_type = d.doc_type
);

-- ============================================================================
-- 2. SO/PO SCHEDULES, BLANKET PO & MULTI-DO / MULTI-GRN BRIDGE TABLES
-- ============================================================================
CREATE TABLE IF NOT EXISTS public.t_sls_order_schedule (
    schedule_id BIGSERIAL PRIMARY KEY,
    tenant_id   BIGINT NOT NULL DEFAULT 1,
    so_id       BIGINT NOT NULL REFERENCES public.t_sls_order(so_id) ON DELETE CASCADE,
    term_seq    INT NOT NULL DEFAULT 1,
    term_type   VARCHAR(20) NOT NULL DEFAULT 'INSTALLMENT'
                CHECK (term_type IN ('DP','INSTALLMENT','FINAL','RETENTION')),
    due_date    DATE NOT NULL,
    amount      NUMERIC(18,2) NOT NULL CHECK (amount > 0),
    paid_amount NUMERIC(18,2) NOT NULL DEFAULT 0,
    status      VARCHAR(20) NOT NULL DEFAULT 'OPEN'
                CHECK (status IN ('OPEN','PARTIAL','PAID','OVERDUE')),
    notes       TEXT,
    created_at  TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.t_pur_order_schedule (
    schedule_id   BIGSERIAL PRIMARY KEY,
    tenant_id     BIGINT NOT NULL DEFAULT 1,
    po_id         BIGINT NOT NULL REFERENCES public.t_scm_purchase_order(po_id) ON DELETE CASCADE,
    schedule_kind VARCHAR(20) NOT NULL DEFAULT 'PAYMENT'
                  CHECK (schedule_kind IN ('PAYMENT','DELIVERY')),
    term_seq      INT NOT NULL DEFAULT 1,
    due_date      DATE NOT NULL,
    amount        NUMERIC(18,2) NOT NULL DEFAULT 0,
    qty_expected  NUMERIC(18,3) NOT NULL DEFAULT 0,
    status        VARCHAR(20) NOT NULL DEFAULT 'OPEN'
                  CHECK (status IN ('OPEN','PARTIAL','DONE','OVERDUE')),
    notes         TEXT,
    created_at    TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

ALTER TABLE public.t_scm_purchase_order
    ADD COLUMN IF NOT EXISTS po_kind                VARCHAR(20) NOT NULL DEFAULT 'STANDARD',
    ADD COLUMN IF NOT EXISTS blanket_valid_until    DATE,
    ADD COLUMN IF NOT EXISTS blanket_ceiling_amount NUMERIC(18,2) NOT NULL DEFAULT 0;

CREATE TABLE IF NOT EXISTS public.t_fin_ar_invoice_do_link (
    link_id       BIGSERIAL PRIMARY KEY,
    tenant_id     BIGINT NOT NULL DEFAULT 1,
    invoice_id    BIGINT NOT NULL REFERENCES public.t_fin_ar_invoice(invoice_id) ON DELETE CASCADE,
    do_id         BIGINT NOT NULL REFERENCES public.t_wms_delivery_order(do_id),
    do_no         VARCHAR(40) NOT NULL,
    billed_amount NUMERIC(18,2) NOT NULL DEFAULT 0,
    created_at    TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    CONSTRAINT uq_ar_inv_do_link UNIQUE (invoice_id, do_id)
);

CREATE TABLE IF NOT EXISTS public.t_fin_ap_bill_grn_link (
    link_id       BIGSERIAL PRIMARY KEY,
    tenant_id     BIGINT NOT NULL DEFAULT 1,
    bill_id       BIGINT NOT NULL REFERENCES public.t_fin_ap_bill(bill_id) ON DELETE CASCADE,
    grn_id        BIGINT NOT NULL REFERENCES public.t_scm_goods_receipt(grn_id),
    grn_no        VARCHAR(40) NOT NULL,
    grn_amount    NUMERIC(18,2) NOT NULL DEFAULT 0,
    billed_amount NUMERIC(18,2) NOT NULL DEFAULT 0,
    ppv_amount    NUMERIC(18,2) NOT NULL DEFAULT 0,
    created_at    TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    CONSTRAINT uq_ap_bill_grn_link UNIQUE (bill_id, grn_id)
);

-- ============================================================================
-- 3. OMNICHANNEL MARKETPLACE SETTLEMENT ENGINE
-- ============================================================================
CREATE TABLE IF NOT EXISTS public.t_mkt_settlement_batch (
    batch_id            BIGSERIAL PRIMARY KEY,
    batch_no            VARCHAR(40) NOT NULL,
    tenant_id           BIGINT NOT NULL DEFAULT 1,
    entity_id           BIGINT NOT NULL,
    platform            VARCHAR(30) NOT NULL
                        CHECK (platform IN ('SHOPEE','TOKOPEDIA','TIKTOK','LAZADA','BLIBLI','OTHER')),
    store_name          VARCHAR(120) NOT NULL,
    period_start        DATE NOT NULL,
    period_end          DATE NOT NULL,
    total_orders        INT NOT NULL DEFAULT 0,
    gross_sales         NUMERIC(18,2) NOT NULL DEFAULT 0,
    total_platform_fees NUMERIC(18,2) NOT NULL DEFAULT 0,
    total_pph22         NUMERIC(18,2) NOT NULL DEFAULT 0,
    net_payout          NUMERIC(18,2) NOT NULL DEFAULT 0,
    bank_account_id     BIGINT,
    status              VARCHAR(20) NOT NULL DEFAULT 'DRAFT'
                        CHECK (status IN ('DRAFT','RECONCILED','POSTED','CANCELLED')),
    journal_id          BIGINT,
    notes               TEXT,
    posted_by           VARCHAR(60),
    posted_at           TIMESTAMPTZ,
    created_by          VARCHAR(60),
    created_at          TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at          TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    CONSTRAINT uq_mkt_batch_no UNIQUE (tenant_id, batch_no)
);

CREATE TABLE IF NOT EXISTS public.t_mkt_settlement_order (
    order_line_id        BIGSERIAL PRIMARY KEY,
    batch_id             BIGINT NOT NULL REFERENCES public.t_mkt_settlement_batch(batch_id) ON DELETE CASCADE,
    marketplace_order_no VARCHAR(80) NOT NULL,
    order_date           DATE NOT NULL,
    buyer_name           VARCHAR(120) NOT NULL DEFAULT '',
    gross_amount         NUMERIC(18,2) NOT NULL DEFAULT 0,
    voucher_seller       NUMERIC(18,2) NOT NULL DEFAULT 0,
    shipping_subsidy     NUMERIC(18,2) NOT NULL DEFAULT 0,
    admin_fee            NUMERIC(18,2) NOT NULL DEFAULT 0,
    service_fee          NUMERIC(18,2) NOT NULL DEFAULT 0,
    pph22_amount         NUMERIC(18,2) NOT NULL DEFAULT 0,
    net_amount           NUMERIC(18,2) NOT NULL DEFAULT 0,
    fee_breakdown        JSONB NOT NULL DEFAULT '{}'::jsonb,
    matched_so_id        BIGINT,
    status               VARCHAR(20) NOT NULL DEFAULT 'UNMATCHED'
                         CHECK (status IN ('UNMATCHED','MATCHED','DISPUTED'))
);

CREATE INDEX IF NOT EXISTS idx_mkt_batch_lookup
    ON public.t_mkt_settlement_batch (tenant_id, platform, status, period_end DESC);

-- ============================================================================
-- 4. GIRO / CEK MUNDUR & BANK CLEARING
-- ============================================================================
CREATE TABLE IF NOT EXISTS public.t_fin_giro_cheque (
    giro_id             BIGSERIAL PRIMARY KEY,
    giro_no             VARCHAR(40) NOT NULL,
    instrument_no       VARCHAR(60) NOT NULL,
    tenant_id           BIGINT NOT NULL DEFAULT 1,
    entity_id           BIGINT NOT NULL,
    direction           VARCHAR(20) NOT NULL
                        CHECK (direction IN ('INCOMING_AR','OUTGOING_AP')),
    instrument_type     VARCHAR(20) NOT NULL DEFAULT 'GIRO'
                        CHECK (instrument_type IN ('GIRO','CHEQUE')),
    partner_code        VARCHAR(64) NOT NULL,
    partner_name        VARCHAR(150) NOT NULL,
    bank_name           VARCHAR(100) NOT NULL,
    bank_account_id     BIGINT,
    issue_date          DATE NOT NULL,
    maturity_date       DATE NOT NULL,
    amount              NUMERIC(18,2) NOT NULL CHECK (amount > 0),
    discount_amount     NUMERIC(18,2) NOT NULL DEFAULT 0,
    bank_admin_fee      NUMERIC(18,2) NOT NULL DEFAULT 0,
    net_clearing_amount NUMERIC(18,2) NOT NULL DEFAULT 0,
    ref_doc_type        VARCHAR(20) NOT NULL DEFAULT 'AR_INVOICE'
                        CHECK (ref_doc_type IN ('AR_INVOICE','AP_BILL','SO','PO','OTHER')),
    ref_doc_id          BIGINT,
    ref_doc_no          VARCHAR(60) NOT NULL DEFAULT '',
    statement_line_id   BIGINT REFERENCES public.t_fin_bank_statement_line(stmt_line_id),
    status              VARCHAR(20) NOT NULL DEFAULT 'RECEIVED'
                        CHECK (status IN ('RECEIVED','DEPOSITED','CLEARED','BOUNCED','CANCELLED')),
    clearing_date       DATE,
    bounce_reason       TEXT,
    journal_id          BIGINT,
    notes               TEXT,
    cleared_by          VARCHAR(60),
    created_by          VARCHAR(60),
    created_at          TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at          TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    CONSTRAINT uq_fin_giro_no UNIQUE (tenant_id, giro_no)
);

CREATE INDEX IF NOT EXISTS idx_fin_giro_maturity
    ON public.t_fin_giro_cheque (tenant_id, status, maturity_date ASC);

-- ============================================================================
-- 5. SERI FAKTUR PAJAK (NSFP) & CORETAX INDONESIA
-- ============================================================================
CREATE TABLE IF NOT EXISTS public.t_fin_tax_invoice_series (
    series_id   BIGSERIAL PRIMARY KEY,
    tenant_id   BIGINT NOT NULL DEFAULT 1,
    entity_id   BIGINT NOT NULL,
    fiscal_year SMALLINT NOT NULL,
    prefix_code VARCHAR(10) NOT NULL DEFAULT '010',
    start_no    BIGINT NOT NULL,
    end_no      BIGINT NOT NULL,
    current_no  BIGINT NOT NULL,
    is_active   BOOLEAN NOT NULL DEFAULT TRUE,
    notes       TEXT,
    created_by  VARCHAR(60),
    created_at  TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    CHECK (end_no >= start_no)
);

CREATE TABLE IF NOT EXISTS public.t_fin_tax_invoice (
    tax_invoice_id          BIGSERIAL PRIMARY KEY,
    tenant_id               BIGINT NOT NULL DEFAULT 1,
    entity_id               BIGINT NOT NULL,
    series_id               BIGINT REFERENCES public.t_fin_tax_invoice_series(series_id),
    tax_invoice_no          VARCHAR(30) NOT NULL,
    tx_code                 VARCHAR(4) NOT NULL DEFAULT '01',
    replacement_seq         SMALLINT NOT NULL DEFAULT 0,
    original_tax_invoice_id BIGINT REFERENCES public.t_fin_tax_invoice(tax_invoice_id),
    invoice_date            DATE NOT NULL,
    ar_invoice_id           BIGINT REFERENCES public.t_fin_ar_invoice(invoice_id),
    ar_invoice_no           VARCHAR(40) NOT NULL DEFAULT '',
    buyer_npwp              VARCHAR(30) NOT NULL DEFAULT '',
    buyer_nik               VARCHAR(30) NOT NULL DEFAULT '',
    buyer_name              VARCHAR(160) NOT NULL,
    buyer_address           TEXT NOT NULL DEFAULT '',
    dpp_amount              NUMERIC(18,2) NOT NULL DEFAULT 0,
    ppn_rate                NUMERIC(5,2) NOT NULL DEFAULT 11,
    ppn_amount              NUMERIC(18,2) NOT NULL DEFAULT 0,
    ppnbm_amount            NUMERIC(18,2) NOT NULL DEFAULT 0,
    status                  VARCHAR(20) NOT NULL DEFAULT 'ISSUED'
                            CHECK (status IN ('DRAFT','ISSUED','REPLACED','CANCELLED')),
    coretax_exported_at     TIMESTAMPTZ,
    notes                   TEXT,
    created_by              VARCHAR(60),
    created_at              TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at              TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    CONSTRAINT uq_fin_tax_invoice_no UNIQUE (tenant_id, tax_invoice_no)
);

CREATE INDEX IF NOT EXISTS idx_fin_tax_invoice_lookup
    ON public.t_fin_tax_invoice (tenant_id, entity_id, status, invoice_date DESC);

-- ============================================================================
-- 6. REGISTRASI MENU BACKOFFICE: Commercial, Marketplace & Pajak (Parent 6)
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
    WHERE LOWER(COALESCE(form_name, '')) = 'frmerpcommercial'
       OR LOWER(COALESCE(web_route, '')) = '/backoffice/erp-commercial'
    LIMIT 1;

    IF v_menu_id IS NULL THEN
        SELECT COALESCE(MAX(menu_id), 117) + 1 INTO v_menu_id FROM public.t_menu;
        IF v_is_active_bool THEN
            INSERT INTO public.t_menu (
                menu_id, parent_id, menu_name, menu_caption, menu_icon,
                menu_url, form_name, web_route, menu_order, is_active, is_web_enabled,
                created_by, created_at, updated_by, updated_at
            ) VALUES (
                v_menu_id, v_parent_id, 'Commercial, Marketplace & Pajak', 'Commercial, Marketplace & Pajak', 'money_icon',
                'Retail.frmERPCommercial', 'frmERPCommercial', '/backoffice/erp-commercial', 20, TRUE, TRUE,
                'migration-000107', NOW(), 'migration-000107', NOW()
            );
        ELSE
            INSERT INTO public.t_menu (
                menu_id, parent_id, menu_name, menu_caption, menu_icon,
                menu_url, form_name, web_route, menu_order, is_active, is_web_enabled,
                created_by, created_at, updated_by, updated_at
            ) VALUES (
                v_menu_id, v_parent_id, 'Commercial, Marketplace & Pajak', 'Commercial, Marketplace & Pajak', 'money_icon',
                'Retail.frmERPCommercial', 'frmERPCommercial', '/backoffice/erp-commercial', 20, 'Y', TRUE,
                'migration-000107', NOW(), 'migration-000107', NOW()
            );
        END IF;
    ELSE
        UPDATE public.t_menu
        SET parent_id      = COALESCE(v_parent_id, parent_id),
            menu_name      = 'Commercial, Marketplace & Pajak',
            menu_caption   = 'Commercial, Marketplace & Pajak',
            menu_icon      = 'money_icon',
            menu_url       = 'Retail.frmERPCommercial',
            form_name      = 'frmERPCommercial',
            web_route      = '/backoffice/erp-commercial',
            menu_order     = 20,
            is_web_enabled = TRUE,
            updated_by     = 'migration-000107',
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
           'migration-000107', NOW(), 'migration-000107', NOW()
    FROM public.t_user_role r
    WHERE r.role_id IN (1, 3, 5, 6, 99);

    FOR v_role_id IN
        SELECT role_id FROM public.t_user_role
        WHERE role_id NOT IN (1, 2, 3, 5, 6, 99)
          AND (
              LOWER(COALESCE(role_name, '')) LIKE '%manager%'
              OR LOWER(COALESCE(role_name, '')) LIKE '%finance%'
              OR LOWER(COALESCE(role_name, '')) LIKE '%sales%'
              OR LOWER(COALESCE(role_name, '')) LIKE '%tax%'
              OR LOWER(COALESCE(role_name, '')) LIKE '%procure%'
          )
    LOOP
        DELETE FROM public.t_role_menu_access
        WHERE menu_id = v_menu_id AND role_id = v_role_id;

        INSERT INTO public.t_role_menu_access (
            role_id, menu_id, can_view, can_add, can_edit, can_delete,
            created_by, created_at, updated_by, updated_at
        ) VALUES (
            v_role_id, v_menu_id, TRUE, FALSE, FALSE, FALSE,
            'migration-000107', NOW(), 'migration-000107', NOW()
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
