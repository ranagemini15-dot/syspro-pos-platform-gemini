-- 000102_erp_phase3_p2p_pr_rfq_rtv_dn_landed_cost.up.sql
-- ERP Fase 3: Procure-to-Pay (P2P) Lengkap
-- PR Formal -> RFQ & Vendor Comparison -> PO -> RTV / AP Debit Note & Landed Cost Allocation

BEGIN;

-- ============================================================================
-- 1. EXPAND t_erp_doc_sequence UNTUK LANDED COST (LC)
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
            'PR','RFQ','SQ','SO','DO','PICK','PUT','CN','DN','BUD','APR','LC'
        ));
END $$;

INSERT INTO public.t_erp_doc_sequence (tenant_id, doc_type, prefix, period_format, padding)
SELECT t.tenant_id, 'LC', 'LC', 'YYMM', 5
FROM public.t_org_tenant t
WHERE NOT EXISTS (
    SELECT 1 FROM public.t_erp_doc_sequence s
    WHERE s.tenant_id = t.tenant_id
      AND s.entity_id IS NULL
      AND s.outlet_id IS NULL
      AND s.doc_type = 'LC'
);

-- ============================================================================
-- 2. PURCHASE REQUISITION (PR FORMAL)
-- ============================================================================
CREATE TABLE IF NOT EXISTS public.t_pur_requisition (
    pr_id               BIGSERIAL PRIMARY KEY,
    pr_no               VARCHAR(40) NOT NULL,
    tenant_id           BIGINT NOT NULL DEFAULT 1,
    entity_id           BIGINT NOT NULL,
    branch_id           BIGINT,
    outlet_id           BIGINT,
    warehouse_id        BIGINT NOT NULL,
    pr_type             VARCHAR(30) NOT NULL DEFAULT 'STOCK'
                        CHECK (pr_type IN ('STOCK','OPEX','CAPEX_ASSET','EVENT')),
    pr_date             DATE NOT NULL,
    needed_date         DATE,
    requester_name      VARCHAR(80),
    department          VARCHAR(80),
    cost_center         VARCHAR(60),
    estimated_total     NUMERIC(18,2) NOT NULL DEFAULT 0,
    status              VARCHAR(25) NOT NULL DEFAULT 'DRAFT'
                        CHECK (status IN ('DRAFT','SUBMITTED','APPROVED','CONVERTED','REJECTED','CANCELLED')),
    approval_request_id BIGINT,
    converted_po_id     BIGINT,
    notes               TEXT,
    approved_by         VARCHAR(60),
    approved_at         TIMESTAMPTZ,
    created_by          VARCHAR(60),
    updated_by          VARCHAR(60),
    created_at          TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at          TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    CONSTRAINT uq_pur_requisition_no UNIQUE (tenant_id, pr_no)
);

CREATE TABLE IF NOT EXISTS public.t_pur_requisition_item (
    pr_item_id         BIGSERIAL PRIMARY KEY,
    pr_id              BIGINT NOT NULL REFERENCES public.t_pur_requisition(pr_id) ON DELETE CASCADE,
    seq                INT NOT NULL DEFAULT 1,
    kode_produk        VARCHAR(64) NOT NULL,
    item_desc          VARCHAR(200) NOT NULL,
    uom                VARCHAR(30) NOT NULL DEFAULT 'PCS',
    qty_requested      NUMERIC(18,3) NOT NULL CHECK (qty_requested > 0),
    qty_ordered_po     NUMERIC(18,3) NOT NULL DEFAULT 0,
    est_unit_cost      NUMERIC(18,2) NOT NULL DEFAULT 0,
    est_line_total     NUMERIC(18,2) NOT NULL DEFAULT 0,
    preferred_supplier VARCHAR(64),
    notes              TEXT
);

CREATE INDEX IF NOT EXISTS idx_pur_pr_lookup
    ON public.t_pur_requisition (tenant_id, entity_id, status, pr_date DESC);

-- ============================================================================
-- 3. RFQ & VENDOR COMPARISON
-- ============================================================================
CREATE TABLE IF NOT EXISTS public.t_pur_rfq (
    rfq_id                BIGSERIAL PRIMARY KEY,
    rfq_no                VARCHAR(40) NOT NULL,
    pr_id                 BIGINT REFERENCES public.t_pur_requisition(pr_id),
    tenant_id             BIGINT NOT NULL DEFAULT 1,
    entity_id             BIGINT NOT NULL,
    branch_id             BIGINT,
    outlet_id             BIGINT,
    warehouse_id          BIGINT NOT NULL,
    rfq_date              DATE NOT NULL,
    closing_date          DATE,
    title                 VARCHAR(180) NOT NULL,
    status                VARCHAR(25) NOT NULL DEFAULT 'OPEN'
                          CHECK (status IN ('DRAFT','OPEN','EVALUATING','AWARDED','CANCELLED')),
    awarded_supplier_code VARCHAR(64),
    awarded_po_id         BIGINT,
    notes                 TEXT,
    created_by            VARCHAR(60),
    created_at            TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at            TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    CONSTRAINT uq_pur_rfq_no UNIQUE (tenant_id, rfq_no)
);

CREATE TABLE IF NOT EXISTS public.t_pur_rfq_item (
    rfq_item_id   BIGSERIAL PRIMARY KEY,
    rfq_id        BIGINT NOT NULL REFERENCES public.t_pur_rfq(rfq_id) ON DELETE CASCADE,
    seq           INT NOT NULL DEFAULT 1,
    kode_produk   VARCHAR(64) NOT NULL,
    item_desc     VARCHAR(200) NOT NULL,
    uom           VARCHAR(30) NOT NULL DEFAULT 'PCS',
    qty_requested NUMERIC(18,3) NOT NULL CHECK (qty_requested > 0),
    notes         TEXT
);

CREATE TABLE IF NOT EXISTS public.t_pur_rfq_quote (
    quote_id          BIGSERIAL PRIMARY KEY,
    rfq_id            BIGINT NOT NULL REFERENCES public.t_pur_rfq(rfq_id) ON DELETE CASCADE,
    kode_suplier      VARCHAR(64) NOT NULL,
    supplier_name     VARCHAR(150) NOT NULL,
    lead_time_days    INT NOT NULL DEFAULT 7,
    payment_term_days INT NOT NULL DEFAULT 30,
    total_quoted      NUMERIC(18,2) NOT NULL DEFAULT 0,
    quote_items       JSONB NOT NULL DEFAULT '[]'::jsonb,
    notes             TEXT,
    is_winner         BOOLEAN NOT NULL DEFAULT FALSE,
    quoted_at         TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_pur_rfq_lookup
    ON public.t_pur_rfq (tenant_id, entity_id, status, rfq_date DESC);

-- ============================================================================
-- 4. PURCHASE RETURN (RTV) & AP DEBIT NOTE (DN)
-- ============================================================================
CREATE TABLE IF NOT EXISTS public.t_pur_return_dn (
    rtv_id             BIGSERIAL PRIMARY KEY,
    dn_no              VARCHAR(40) NOT NULL,
    tenant_id          BIGINT NOT NULL DEFAULT 1,
    entity_id          BIGINT NOT NULL,
    branch_id          BIGINT,
    outlet_id          BIGINT,
    warehouse_id       BIGINT NOT NULL,
    po_id              BIGINT,
    grn_id             BIGINT,
    ap_bill_id         BIGINT,
    return_date        DATE NOT NULL,
    kode_suplier       VARCHAR(64) NOT NULL,
    supplier_name      VARCHAR(150) NOT NULL,
    reason             TEXT NOT NULL,
    deduct_stock       BOOLEAN NOT NULL DEFAULT TRUE,
    subtotal           NUMERIC(18,2) NOT NULL DEFAULT 0,
    tax_pct            NUMERIC(5,2) NOT NULL DEFAULT 0,
    tax_amount         NUMERIC(18,2) NOT NULL DEFAULT 0,
    total_debit_amount NUMERIC(18,2) NOT NULL DEFAULT 0,
    status             VARCHAR(20) NOT NULL DEFAULT 'DRAFT'
                       CHECK (status IN ('DRAFT','POSTED','CANCELLED')),
    posted_at          TIMESTAMPTZ,
    posted_by          VARCHAR(60),
    created_by         VARCHAR(60),
    created_at         TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at         TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    CONSTRAINT uq_pur_return_dn_no UNIQUE (tenant_id, dn_no)
);

CREATE TABLE IF NOT EXISTS public.t_pur_return_dn_item (
    rtv_item_id  BIGSERIAL PRIMARY KEY,
    rtv_id       BIGINT NOT NULL REFERENCES public.t_pur_return_dn(rtv_id) ON DELETE CASCADE,
    location_id  BIGINT,
    kode_produk  VARCHAR(64) NOT NULL,
    nama_produk  VARCHAR(200) NOT NULL,
    uom          VARCHAR(30) NOT NULL DEFAULT 'PCS',
    qty_returned NUMERIC(18,3) NOT NULL CHECK (qty_returned > 0),
    unit_cost    NUMERIC(18,2) NOT NULL DEFAULT 0,
    line_total   NUMERIC(18,2) NOT NULL DEFAULT 0,
    notes        TEXT
);

CREATE INDEX IF NOT EXISTS idx_pur_rtv_lookup
    ON public.t_pur_return_dn (tenant_id, entity_id, status, return_date DESC);

-- ============================================================================
-- 5. LANDED COST ALLOCATION VOUCHER
-- ============================================================================
CREATE TABLE IF NOT EXISTS public.t_pur_landed_cost (
    landed_cost_id    BIGSERIAL PRIMARY KEY,
    lc_no             VARCHAR(40) NOT NULL,
    tenant_id         BIGINT NOT NULL DEFAULT 1,
    entity_id         BIGINT NOT NULL,
    warehouse_id      BIGINT NOT NULL,
    grn_id            BIGINT NOT NULL REFERENCES public.t_scm_goods_receipt(grn_id),
    grn_no            VARCHAR(60),
    cost_date         DATE NOT NULL,
    vendor_code       VARCHAR(64),
    vendor_name       VARCHAR(150),
    cost_category     VARCHAR(40) NOT NULL DEFAULT 'FREIGHT',
    allocation_method VARCHAR(20) NOT NULL DEFAULT 'BY_VALUE'
                      CHECK (allocation_method IN ('BY_VALUE','BY_QTY')),
    total_cost        NUMERIC(18,2) NOT NULL DEFAULT 0,
    status            VARCHAR(20) NOT NULL DEFAULT 'DRAFT'
                      CHECK (status IN ('DRAFT','POSTED','CANCELLED')),
    notes             TEXT,
    posted_at         TIMESTAMPTZ,
    posted_by         VARCHAR(60),
    created_by        VARCHAR(60),
    created_at        TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at        TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    CONSTRAINT uq_pur_landed_cost_no UNIQUE (tenant_id, lc_no)
);

CREATE TABLE IF NOT EXISTS public.t_pur_landed_cost_item (
    lc_item_id      BIGSERIAL PRIMARY KEY,
    landed_cost_id  BIGINT NOT NULL REFERENCES public.t_pur_landed_cost(landed_cost_id) ON DELETE CASCADE,
    grn_item_id     BIGINT,
    kode_produk     VARCHAR(64) NOT NULL,
    nama_produk     VARCHAR(200) NOT NULL,
    qty_received    NUMERIC(18,3) NOT NULL DEFAULT 0,
    base_value      NUMERIC(18,2) NOT NULL DEFAULT 0,
    allocated_cost  NUMERIC(18,2) NOT NULL DEFAULT 0,
    added_unit_cost NUMERIC(18,2) NOT NULL DEFAULT 0
);

CREATE INDEX IF NOT EXISTS idx_pur_lc_lookup
    ON public.t_pur_landed_cost (tenant_id, entity_id, status, cost_date DESC);

-- ============================================================================
-- 6. PERLUASAN ADITIF t_scm_purchase_order & t_fin_ap_bill
-- ============================================================================
ALTER TABLE public.t_scm_purchase_order
    ADD COLUMN IF NOT EXISTS pr_id          BIGINT,
    ADD COLUMN IF NOT EXISTS rfq_id         BIGINT,
    ADD COLUMN IF NOT EXISTS dp_amount      NUMERIC(18,2) NOT NULL DEFAULT 0,
    ADD COLUMN IF NOT EXISTS dp_paid_amount NUMERIC(18,2) NOT NULL DEFAULT 0;

ALTER TABLE public.t_fin_ap_bill
    ADD COLUMN IF NOT EXISTS debit_note_id   BIGINT,
    ADD COLUMN IF NOT EXISTS dp_applied_base NUMERIC(18,2) NOT NULL DEFAULT 0;

-- ============================================================================
-- 7. REGISTRASI MENU BACKOFFICE: Pengadaan ERP (PR/RFQ/RTV/LC) (Parent 6)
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
    WHERE LOWER(COALESCE(form_name, '')) = 'frmprocurementp2p'
       OR LOWER(COALESCE(web_route, '')) = '/backoffice/procurement-p2p'
    LIMIT 1;

    IF v_menu_id IS NULL THEN
        SELECT COALESCE(MAX(menu_id), 113) + 1 INTO v_menu_id FROM public.t_menu;
        IF v_is_active_bool THEN
            INSERT INTO public.t_menu (
                menu_id, parent_id, menu_name, menu_caption, menu_icon,
                menu_url, form_name, web_route, menu_order, is_active, is_web_enabled,
                created_by, created_at, updated_by, updated_at
            ) VALUES (
                v_menu_id, v_parent_id, 'Pengadaan ERP (PR/RFQ/RTV/LC)', 'Pengadaan ERP (PR/RFQ/RTV/LC)', 'clipboard_icon',
                'Retail.frmProcurementP2P', 'frmProcurementP2P', '/backoffice/procurement-p2p', 17, TRUE, TRUE,
                'migration-000102', NOW(), 'migration-000102', NOW()
            );
        ELSE
            INSERT INTO public.t_menu (
                menu_id, parent_id, menu_name, menu_caption, menu_icon,
                menu_url, form_name, web_route, menu_order, is_active, is_web_enabled,
                created_by, created_at, updated_by, updated_at
            ) VALUES (
                v_menu_id, v_parent_id, 'Pengadaan ERP (PR/RFQ/RTV/LC)', 'Pengadaan ERP (PR/RFQ/RTV/LC)', 'clipboard_icon',
                'Retail.frmProcurementP2P', 'frmProcurementP2P', '/backoffice/procurement-p2p', 17, 'Y', TRUE,
                'migration-000102', NOW(), 'migration-000102', NOW()
            );
        END IF;
    ELSE
        UPDATE public.t_menu
        SET parent_id      = COALESCE(v_parent_id, parent_id),
            menu_name      = 'Pengadaan ERP (PR/RFQ/RTV/LC)',
            menu_caption   = 'Pengadaan ERP (PR/RFQ/RTV/LC)',
            menu_icon      = 'clipboard_icon',
            menu_url       = 'Retail.frmProcurementP2P',
            form_name      = 'frmProcurementP2P',
            web_route      = '/backoffice/procurement-p2p',
            menu_order     = 17,
            is_web_enabled = TRUE,
            updated_by     = 'migration-000102',
            updated_at     = NOW()
        WHERE menu_id = v_menu_id;

        IF v_is_active_bool THEN
            EXECUTE 'UPDATE public.t_menu SET is_active = TRUE WHERE menu_id = $1' USING v_menu_id;
        ELSE
            EXECUTE 'UPDATE public.t_menu SET is_active = ''Y'' WHERE menu_id = $1' USING v_menu_id;
        END IF;
    END IF;

    DELETE FROM public.t_role_menu_access
    WHERE menu_id = v_menu_id AND role_id IN (1, 2, 99);

    INSERT INTO public.t_role_menu_access (
        role_id, menu_id, can_view, can_add, can_edit, can_delete,
        created_by, created_at, updated_by, updated_at
    )
    SELECT r.role_id, v_menu_id, TRUE, TRUE, TRUE, TRUE,
           'migration-000102', NOW(), 'migration-000102', NOW()
    FROM public.t_user_role r
    WHERE r.role_id IN (1, 99);

    FOR v_role_id IN
        SELECT role_id FROM public.t_user_role
        WHERE role_id NOT IN (1, 2, 99)
          AND (
              LOWER(COALESCE(role_name, '')) LIKE '%manager%'
              OR LOWER(COALESCE(role_name, '')) LIKE '%spv%'
              OR LOWER(COALESCE(role_name, '')) LIKE '%supervisor%'
              OR LOWER(COALESCE(role_name, '')) LIKE '%purchas%'
              OR LOWER(COALESCE(role_name, '')) LIKE '%pengadaan%'
              OR LOWER(COALESCE(role_name, '')) LIKE '%finance%'
              OR LOWER(COALESCE(role_name, '')) LIKE '%keuangan%'
              OR LOWER(COALESCE(role_name, '')) LIKE '%akunt%'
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
            'migration-000102', NOW(), 'migration-000102', NOW()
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
