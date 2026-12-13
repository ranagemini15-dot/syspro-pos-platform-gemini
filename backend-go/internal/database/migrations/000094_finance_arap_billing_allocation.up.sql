-- 000094_finance_arap_billing_allocation.up.sql
-- Fase 2 Finance: AR Invoice B2B, AP Vendor Bill + 3-Way Match,
-- Partial Payment Allocation (Multi-Currency FX Gain/Loss + PPh), & HRIS 1202.01 Batch Settlement.

BEGIN;

-- ============================================================================
-- 1. PERLUASAN OPEN ITEMS (branch_id + BACKFILL FOREIGN AMOUNT IDR LAMA)
-- ============================================================================
ALTER TABLE public.t_acc_open_item
    ADD COLUMN IF NOT EXISTS branch_id BIGINT;

UPDATE public.t_acc_open_item oi
SET branch_id = o.branch_id
FROM public.t_org_outlet o
WHERE oi.outlet_id = o.outlet_id
  AND oi.branch_id IS NULL
  AND o.branch_id IS NOT NULL;

UPDATE public.t_acc_open_item
SET foreign_original_amount = original_amount,
    foreign_settled_amount  = settled_amount
WHERE COALESCE(currency_code, 'IDR') = 'IDR'
  AND COALESCE(foreign_original_amount, 0) = 0
  AND original_amount > 0;

CREATE INDEX IF NOT EXISTS idx_acc_open_item_scope
    ON public.t_acc_open_item (entity_id, branch_id, outlet_id, item_category, status);

-- ============================================================================
-- 2. PERLUASAN CHECK CONSTRAINT journal_type UNTUK AR/AP & ALLOCATION
-- ============================================================================
DO $$
DECLARE
    r RECORD;
BEGIN
    FOR r IN
        SELECT conname
        FROM pg_constraint
        WHERE conrelid = 'public.t_acc_journal_entry'::regclass
          AND contype = 'c'
          AND pg_get_constraintdef(oid) LIKE '%journal_type%'
    LOOP
        EXECUTE format('ALTER TABLE public.t_acc_journal_entry DROP CONSTRAINT %I', r.conname);
    END LOOP;

    ALTER TABLE public.t_acc_journal_entry
        ADD CONSTRAINT chk_acc_journal_type CHECK (
            journal_type IN (
                'AUTO_POS','AUTO_POS_VOID','AUTO_EOD','AUTO_GOODS_ISSUE',
                'AUTO_EVENT_DP','AUTO_PURCHASE','AUTO_OPNAME','AUTO_SETTLEMENT',
                'AUTO_COMMISSION','AUTO_RECONCILE','MANUAL','ADJUSTMENT','CLOSING','REVERSAL',
                'FIN_CASH_IN','FIN_CASH_OUT','FIN_TRANSFER','FIN_CASH_ADVANCE','FIN_ADVANCE_SETTLE','FX_REVALUATION',
                'FIN_AR_INVOICE','FIN_AP_BILL','FIN_AR_RECEIPT','FIN_AP_PAYMENT','FIN_HRIS_SETTLE'
            )
        );
END $$;

-- ============================================================================
-- 3. SEED 2 AKUN COA & MAPPING TAMBAHAN (1401.02 PPh 23 Prepaid & 2101.03 AP Opex)
-- ============================================================================
WITH ents AS (
    SELECT DISTINCT tenant_id, entity_id FROM public.t_acc_coa
),
extra_coas(code, name, atype, nbal, rgrp, cfcat, is_rec) AS (
    VALUES
        ('1401.02', 'PPh Pasal 23 Dibayar Dimuka (Dipotong Pelanggan)', 'ASSET',     'DEBIT',  'TAX_ASSET',  'OPERATING', TRUE),
        ('2101.03', 'Utang Vendor Operasional / Jasa / Non-Dagang',     'LIABILITY', 'CREDIT', 'PAYABLE',    'OPERATING', TRUE)
)
INSERT INTO public.t_acc_coa (
    tenant_id, entity_id, account_code, account_name, account_type, normal_balance,
    report_group, cashflow_category, level_depth, is_header, is_cash_bank, is_reconcilable,
    is_system_locked, is_active, created_by
)
SELECT
    e.tenant_id, e.entity_id, x.code, x.name, x.atype, x.nbal,
    x.rgrp, x.cfcat, 2, FALSE, FALSE, x.is_rec,
    TRUE, TRUE, 'migration_000094'
FROM ents e
CROSS JOIN extra_coas x
ON CONFLICT (entity_id, account_code) DO NOTHING;

WITH map_defs(code, mkey, mdesc) AS (
    VALUES
        ('1401.02', 'WHT_PPH23_PREPAID', 'PPh 23 dipotong pelanggan saat pelunasan AR B2B'),
        ('2101.03', 'AP_VENDOR_OPEX',    'Utang vendor operasional, sewa, utilitas & jasa non-dagang')
)
INSERT INTO public.t_acc_mapping (
    tenant_id, entity_id, outlet_id, mapping_key, ref_code, account_id, description, is_active, updated_by
)
SELECT
    c.tenant_id, c.entity_id, NULL, d.mkey, '', c.account_id, d.mdesc, TRUE, 'migration_000094'
FROM public.t_acc_coa c
INNER JOIN map_defs d ON d.code = c.account_code
WHERE NOT EXISTS (
    SELECT 1 FROM public.t_acc_mapping m
    WHERE m.entity_id = c.entity_id
      AND COALESCE(m.outlet_id, 0) = 0
      AND m.mapping_key = d.mkey
      AND m.ref_code = ''
);

-- ============================================================================
-- 4. AR INVOICE B2B / INSTITUSI / EVENT
-- ============================================================================
CREATE TABLE IF NOT EXISTS public.t_fin_ar_invoice (
    invoice_id          BIGSERIAL PRIMARY KEY,
    invoice_no          VARCHAR(40) NOT NULL,
    tenant_id           BIGINT NOT NULL,
    entity_id           BIGINT NOT NULL,
    branch_id           BIGINT,
    outlet_id           BIGINT,
    customer_code       VARCHAR(64) NOT NULL,
    customer_name       VARCHAR(150) NOT NULL,
    invoice_date        DATE NOT NULL,
    due_date            DATE NOT NULL,
    payment_term_days   INT NOT NULL DEFAULT 30,
    currency_code       VARCHAR(3) NOT NULL DEFAULT 'IDR' REFERENCES public.t_acc_currency(currency_code),
    exchange_rate       NUMERIC(18,6) NOT NULL DEFAULT 1 CHECK (exchange_rate > 0),
    subtotal_foreign    NUMERIC(18,2) NOT NULL DEFAULT 0,
    tax_foreign         NUMERIC(18,2) NOT NULL DEFAULT 0,
    total_foreign       NUMERIC(18,2) NOT NULL DEFAULT 0,
    subtotal_base       NUMERIC(18,2) NOT NULL DEFAULT 0,
    tax_base            NUMERIC(18,2) NOT NULL DEFAULT 0,
    total_base          NUMERIC(18,2) NOT NULL DEFAULT 0,
    paid_foreign_amount NUMERIC(18,2) NOT NULL DEFAULT 0,
    paid_base_amount    NUMERIC(18,2) NOT NULL DEFAULT 0,
    tax_code            VARCHAR(20) NOT NULL DEFAULT 'NON_TAX',
    tax_rate            NUMERIC(5,2) NOT NULL DEFAULT 0,
    event_code          VARCHAR(50),
    reference_no        VARCHAR(100),
    description         TEXT NOT NULL,
    status              VARCHAR(20) NOT NULL DEFAULT 'DRAFT'
                        CHECK (status IN ('DRAFT','POSTED','PARTIAL','PAID','VOIDED')),
    journal_id          BIGINT REFERENCES public.t_acc_journal_entry(journal_id),
    reversal_journal_id BIGINT REFERENCES public.t_acc_journal_entry(journal_id),
    void_reason         VARCHAR(255),
    created_by          VARCHAR(50) NOT NULL,
    posted_by           VARCHAR(50),
    posted_at           TIMESTAMPTZ,
    voided_by           VARCHAR(50),
    voided_at           TIMESTAMPTZ,
    created_at          TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at          TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    CONSTRAINT uq_fin_ar_invoice_no UNIQUE (entity_id, invoice_no)
);

CREATE INDEX IF NOT EXISTS idx_fin_ar_inv_scope_date
    ON public.t_fin_ar_invoice (entity_id, branch_id, outlet_id, invoice_date DESC, invoice_id DESC);
CREATE INDEX IF NOT EXISTS idx_fin_ar_inv_status
    ON public.t_fin_ar_invoice (entity_id, status, due_date);

CREATE TABLE IF NOT EXISTS public.t_fin_ar_invoice_line (
    line_id        BIGSERIAL PRIMARY KEY,
    invoice_id     BIGINT NOT NULL REFERENCES public.t_fin_ar_invoice(invoice_id) ON DELETE CASCADE,
    line_no        INT NOT NULL,
    account_id     BIGINT NOT NULL REFERENCES public.t_acc_coa(account_id),
    item_desc      VARCHAR(255) NOT NULL,
    qty            NUMERIC(14,2) NOT NULL DEFAULT 1 CHECK (qty > 0),
    unit_price     NUMERIC(18,2) NOT NULL DEFAULT 0 CHECK (unit_price >= 0),
    foreign_amount NUMERIC(18,2) NOT NULL DEFAULT 0 CHECK (foreign_amount >= 0),
    base_amount    NUMERIC(18,2) NOT NULL DEFAULT 0 CHECK (base_amount >= 0),
    event_code     VARCHAR(50),
    cost_center    VARCHAR(60)
);

CREATE INDEX IF NOT EXISTS idx_fin_ar_inv_line_id ON public.t_fin_ar_invoice_line (invoice_id, line_no);

-- ============================================================================
-- 5. AP VENDOR BILL + 3-WAY MATCH (PO / GRN / TAGIHAN VENDOR)
-- ============================================================================
CREATE TABLE IF NOT EXISTS public.t_fin_ap_bill (
    bill_id               BIGSERIAL PRIMARY KEY,
    bill_no               VARCHAR(40) NOT NULL,
    tenant_id             BIGINT NOT NULL,
    entity_id             BIGINT NOT NULL,
    branch_id             BIGINT,
    outlet_id             BIGINT,
    bill_category         VARCHAR(20) NOT NULL DEFAULT 'OPEX'
                          CHECK (bill_category IN ('SUPPLIER_PO','OPEX','CONSIGNMENT')),
    vendor_code           VARCHAR(64) NOT NULL,
    vendor_name           VARCHAR(150) NOT NULL,
    vendor_invoice_no     VARCHAR(100),
    po_id                 BIGINT REFERENCES public.t_scm_purchase_order(po_id),
    po_no                 VARCHAR(60),
    grn_id                BIGINT REFERENCES public.t_scm_goods_receipt(grn_id),
    grn_no                VARCHAR(60),
    match_status          VARCHAR(24) NOT NULL DEFAULT 'NON_PO'
                          CHECK (match_status IN ('NON_PO','MATCHED','VARIANCE_PRICE','VARIANCE_QTY','OVER_BILLED')),
    po_total_amount       NUMERIC(18,2) NOT NULL DEFAULT 0,
    grn_total_amount      NUMERIC(18,2) NOT NULL DEFAULT 0,
    match_variance_amount NUMERIC(18,2) NOT NULL DEFAULT 0,
    grn_already_accrued   BOOLEAN NOT NULL DEFAULT FALSE,
    bill_date             DATE NOT NULL,
    due_date              DATE NOT NULL,
    payment_term_days     INT NOT NULL DEFAULT 30,
    currency_code         VARCHAR(3) NOT NULL DEFAULT 'IDR' REFERENCES public.t_acc_currency(currency_code),
    exchange_rate         NUMERIC(18,6) NOT NULL DEFAULT 1 CHECK (exchange_rate > 0),
    subtotal_foreign      NUMERIC(18,2) NOT NULL DEFAULT 0,
    tax_foreign           NUMERIC(18,2) NOT NULL DEFAULT 0,
    wht_code              VARCHAR(20) NOT NULL DEFAULT 'NONE'
                          CHECK (wht_code IN ('NONE','PPH21','PPH23','PPH4_2')),
    wht_rate              NUMERIC(5,2) NOT NULL DEFAULT 0,
    wht_foreign           NUMERIC(18,2) NOT NULL DEFAULT 0,
    total_foreign         NUMERIC(18,2) NOT NULL DEFAULT 0, -- Net payable (Subtotal + PPN - PPh)
    subtotal_base         NUMERIC(18,2) NOT NULL DEFAULT 0,
    tax_base              NUMERIC(18,2) NOT NULL DEFAULT 0,
    wht_base              NUMERIC(18,2) NOT NULL DEFAULT 0,
    total_base            NUMERIC(18,2) NOT NULL DEFAULT 0,
    paid_foreign_amount   NUMERIC(18,2) NOT NULL DEFAULT 0,
    paid_base_amount      NUMERIC(18,2) NOT NULL DEFAULT 0,
    tax_code              VARCHAR(20) NOT NULL DEFAULT 'NON_TAX',
    tax_rate              NUMERIC(5,2) NOT NULL DEFAULT 0,
    event_code            VARCHAR(50),
    description           TEXT NOT NULL,
    status                VARCHAR(20) NOT NULL DEFAULT 'DRAFT'
                          CHECK (status IN ('DRAFT','POSTED','PARTIAL','PAID','VOIDED')),
    journal_id            BIGINT REFERENCES public.t_acc_journal_entry(journal_id),
    reversal_journal_id   BIGINT REFERENCES public.t_acc_journal_entry(journal_id),
    void_reason           VARCHAR(255),
    created_by            VARCHAR(50) NOT NULL,
    posted_by             VARCHAR(50),
    posted_at             TIMESTAMPTZ,
    voided_by             VARCHAR(50),
    voided_at             TIMESTAMPTZ,
    created_at            TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at            TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    CONSTRAINT uq_fin_ap_bill_no UNIQUE (entity_id, bill_no)
);

CREATE INDEX IF NOT EXISTS idx_fin_ap_bill_scope_date
    ON public.t_fin_ap_bill (entity_id, branch_id, outlet_id, bill_date DESC, bill_id DESC);
CREATE INDEX IF NOT EXISTS idx_fin_ap_bill_po_grn
    ON public.t_fin_ap_bill (po_id, grn_id) WHERE po_id IS NOT NULL OR grn_id IS NOT NULL;

CREATE TABLE IF NOT EXISTS public.t_fin_ap_bill_line (
    line_id        BIGSERIAL PRIMARY KEY,
    bill_id        BIGINT NOT NULL REFERENCES public.t_fin_ap_bill(bill_id) ON DELETE CASCADE,
    line_no        INT NOT NULL,
    account_id     BIGINT NOT NULL REFERENCES public.t_acc_coa(account_id),
    item_desc      VARCHAR(255) NOT NULL,
    qty            NUMERIC(14,2) NOT NULL DEFAULT 1 CHECK (qty > 0),
    unit_price     NUMERIC(18,2) NOT NULL DEFAULT 0 CHECK (unit_price >= 0),
    foreign_amount NUMERIC(18,2) NOT NULL DEFAULT 0 CHECK (foreign_amount >= 0),
    base_amount    NUMERIC(18,2) NOT NULL DEFAULT 0 CHECK (base_amount >= 0),
    event_code     VARCHAR(50),
    cost_center    VARCHAR(60)
);

CREATE INDEX IF NOT EXISTS idx_fin_ap_bill_line_id ON public.t_fin_ap_bill_line (bill_id, line_no);

-- ============================================================================
-- 6. PARTIAL PAYMENT ALLOCATION (AR RECEIPT / AP PAYMENT / HRIS 1202.01 SETTLE)
-- ============================================================================
CREATE TABLE IF NOT EXISTS public.t_fin_payment_allocation (
    allocation_id         BIGSERIAL PRIMARY KEY,
    allocation_no         VARCHAR(40) NOT NULL,
    tenant_id             BIGINT NOT NULL,
    entity_id             BIGINT NOT NULL,
    branch_id             BIGINT,
    outlet_id             BIGINT,
    allocation_type       VARCHAR(24) NOT NULL
                          CHECK (allocation_type IN ('AR_RECEIPT','AP_PAYMENT','HRIS_SETTLEMENT')),
    payment_date          DATE NOT NULL,
    cash_account_id       BIGINT NOT NULL REFERENCES public.t_acc_coa(account_id),
    currency_code         VARCHAR(3) NOT NULL DEFAULT 'IDR' REFERENCES public.t_acc_currency(currency_code),
    exchange_rate         NUMERIC(18,6) NOT NULL DEFAULT 1 CHECK (exchange_rate > 0),
    total_allocated_foreign NUMERIC(18,2) NOT NULL DEFAULT 0,
    total_allocated_base  NUMERIC(18,2) NOT NULL DEFAULT 0,
    total_wht_base        NUMERIC(18,2) NOT NULL DEFAULT 0,
    total_fx_gain_loss    NUMERIC(18,2) NOT NULL DEFAULT 0, -- >0 Gain, <0 Loss
    bank_admin_fee_base   NUMERIC(18,2) NOT NULL DEFAULT 0,
    net_cash_base         NUMERIC(18,2) NOT NULL DEFAULT 0,
    partner_type          VARCHAR(20),
    partner_id            VARCHAR(64),
    partner_name          VARCHAR(150),
    hris_batch_no         VARCHAR(60),
    reference_no          VARCHAR(100),
    description           TEXT NOT NULL,
    status                VARCHAR(20) NOT NULL DEFAULT 'POSTED'
                          CHECK (status IN ('POSTED','VOIDED')),
    journal_id            BIGINT REFERENCES public.t_acc_journal_entry(journal_id),
    reversal_journal_id   BIGINT REFERENCES public.t_acc_journal_entry(journal_id),
    void_reason           VARCHAR(255),
    created_by            VARCHAR(50) NOT NULL,
    voided_by             VARCHAR(50),
    voided_at             TIMESTAMPTZ,
    created_at            TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at            TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    CONSTRAINT uq_fin_payment_alloc_no UNIQUE (entity_id, allocation_no)
);

CREATE INDEX IF NOT EXISTS idx_fin_pay_alloc_scope
    ON public.t_fin_payment_allocation (entity_id, branch_id, outlet_id, payment_date DESC);

CREATE TABLE IF NOT EXISTS public.t_fin_payment_allocation_line (
    alloc_line_id             BIGSERIAL PRIMARY KEY,
    allocation_id             BIGINT NOT NULL REFERENCES public.t_fin_payment_allocation(allocation_id) ON DELETE CASCADE,
    open_item_id              BIGINT NOT NULL REFERENCES public.t_acc_open_item(open_item_id),
    source_module             VARCHAR(40) NOT NULL,
    source_doc_no             VARCHAR(64) NOT NULL,
    open_item_currency        VARCHAR(3) NOT NULL DEFAULT 'IDR',
    original_exchange_rate    NUMERIC(18,6) NOT NULL DEFAULT 1,
    allocated_foreign_amount  NUMERIC(18,2) NOT NULL CHECK (allocated_foreign_amount > 0),
    allocated_orig_base       NUMERIC(18,2) NOT NULL DEFAULT 0,
    allocated_settled_base    NUMERIC(18,2) NOT NULL DEFAULT 0,
    fx_gain_loss_base         NUMERIC(18,2) NOT NULL DEFAULT 0,
    wht_code                  VARCHAR(20) NOT NULL DEFAULT 'NONE',
    wht_foreign_amount        NUMERIC(18,2) NOT NULL DEFAULT 0,
    wht_base_amount           NUMERIC(18,2) NOT NULL DEFAULT 0,
    memo                      VARCHAR(255)
);

CREATE INDEX IF NOT EXISTS idx_fin_pay_alloc_line_aid ON public.t_fin_payment_allocation_line (allocation_id);
CREATE INDEX IF NOT EXISTS idx_fin_pay_alloc_line_oid ON public.t_fin_payment_allocation_line (open_item_id);

COMMIT;