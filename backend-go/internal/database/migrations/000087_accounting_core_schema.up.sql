BEGIN;

-- ============================================================================
-- 1. MASTER CHART OF ACCOUNTS (COA) — 1 SET PEMBUKUAN PER ENTITY (PT/CV)
-- ============================================================================
CREATE TABLE IF NOT EXISTS public.t_acc_coa (
    account_id          BIGSERIAL PRIMARY KEY,
    tenant_id           BIGINT NOT NULL,
    entity_id           BIGINT NOT NULL,
    parent_account_id   BIGINT REFERENCES public.t_acc_coa(account_id),
    account_code        VARCHAR(30) NOT NULL,
    account_name        VARCHAR(150) NOT NULL,
    account_type        VARCHAR(20) NOT NULL
                        CHECK (account_type IN ('ASSET','LIABILITY','EQUITY','REVENUE','COGS','EXPENSE','OTHER_INCOME','OTHER_EXPENSE')),
    normal_balance      VARCHAR(10) NOT NULL
                        CHECK (normal_balance IN ('DEBIT','CREDIT')),
    report_group        VARCHAR(50) NOT NULL DEFAULT 'GENERAL',
    cashflow_category   VARCHAR(20)
                        CHECK (cashflow_category IS NULL OR cashflow_category IN ('OPERATING','INVESTING','FINANCING')),
    level_depth         SMALLINT NOT NULL DEFAULT 1,
    is_header           BOOLEAN NOT NULL DEFAULT FALSE,
    is_cash_bank        BOOLEAN NOT NULL DEFAULT FALSE,
    is_reconcilable     BOOLEAN NOT NULL DEFAULT FALSE,
    is_system_locked    BOOLEAN NOT NULL DEFAULT FALSE,
    is_active           BOOLEAN NOT NULL DEFAULT TRUE,
    created_at          TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at          TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    created_by          VARCHAR(50),
    updated_by          VARCHAR(50),
    CONSTRAINT uq_acc_coa_entity_code UNIQUE (entity_id, account_code)
);

CREATE INDEX IF NOT EXISTS idx_acc_coa_entity_type ON public.t_acc_coa (entity_id, account_type, is_active);
CREATE INDEX IF NOT EXISTS idx_acc_coa_parent ON public.t_acc_coa (parent_account_id);

-- ============================================================================
-- 2. ACCOUNT MAPPING MATRIX (ATURAN AUTO-POSTING POS / EVENT / SCM)
-- ============================================================================
CREATE TABLE IF NOT EXISTS public.t_acc_mapping (
    mapping_id          BIGSERIAL PRIMARY KEY,
    tenant_id           BIGINT NOT NULL,
    entity_id           BIGINT NOT NULL,
    outlet_id           BIGINT, -- NULL = default seluruh outlet pada entity_id (NullMeansAll)
    mapping_key         VARCHAR(60) NOT NULL,
    ref_code            VARCHAR(60) NOT NULL DEFAULT '',
    account_id          BIGINT NOT NULL REFERENCES public.t_acc_coa(account_id),
    description         VARCHAR(200),
    is_active           BOOLEAN NOT NULL DEFAULT TRUE,
    updated_at          TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_by          VARCHAR(50)
);

CREATE UNIQUE INDEX IF NOT EXISTS uq_acc_mapping_scope
    ON public.t_acc_mapping (entity_id, COALESCE(outlet_id, 0), mapping_key, ref_code);

-- ============================================================================
-- 3. KONTROL PERIODE AKUNTANSI & PERIOD LOCK
-- ============================================================================
CREATE TABLE IF NOT EXISTS public.t_acc_period (
    period_id           BIGSERIAL PRIMARY KEY,
    tenant_id           BIGINT NOT NULL,
    entity_id           BIGINT NOT NULL,
    fiscal_year         SMALLINT NOT NULL,
    period_month        SMALLINT NOT NULL CHECK (period_month BETWEEN 1 AND 12),
    period_code         VARCHAR(10) NOT NULL,
    start_date          DATE NOT NULL,
    end_date            DATE NOT NULL,
    status              VARCHAR(20) NOT NULL DEFAULT 'OPEN'
                        CHECK (status IN ('OPEN', 'SOFT_LOCKED', 'CLOSED')),
    closed_at           TIMESTAMPTZ,
    closed_by           VARCHAR(50),
    reopened_at         TIMESTAMPTZ,
    reopened_by         VARCHAR(50),
    reopen_reason       VARCHAR(255),
    closing_journal_id  BIGINT,
    created_at          TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    CONSTRAINT uq_acc_period_entity_ym UNIQUE (entity_id, fiscal_year, period_month)
);

-- ============================================================================
-- 4. HEADER JURNAL UMUM (GENERAL LEDGER HEADER — IMMUTABLE)
-- ============================================================================
CREATE TABLE IF NOT EXISTS public.t_acc_journal_entry (
    journal_id              BIGSERIAL PRIMARY KEY,
    journal_no              VARCHAR(40) NOT NULL,
    tenant_id               BIGINT NOT NULL,
    entity_id               BIGINT NOT NULL,
    branch_id               BIGINT,
    outlet_id               BIGINT,
    period_id               BIGINT NOT NULL REFERENCES public.t_acc_period(period_id),
    journal_date            DATE NOT NULL,
    posting_date            TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    journal_type            VARCHAR(30) NOT NULL
                            CHECK (journal_type IN (
                                'AUTO_POS','AUTO_POS_VOID','AUTO_EOD','AUTO_GOODS_ISSUE',
                                'AUTO_EVENT_DP','AUTO_PURCHASE','AUTO_OPNAME','AUTO_SETTLEMENT',
                                'AUTO_COMMISSION','AUTO_RECONCILE','MANUAL','ADJUSTMENT','CLOSING','REVERSAL'
                            )),
    source_module           VARCHAR(40) NOT NULL,
    source_doc_id           VARCHAR(64),
    source_doc_no           VARCHAR(64),
    status                  VARCHAR(20) NOT NULL DEFAULT 'DRAFT'
                            CHECK (status IN ('DRAFT', 'POSTED', 'REVERSED')),
    reversal_of_journal_id  BIGINT REFERENCES public.t_acc_journal_entry(journal_id),
    reversed_by_journal_id  BIGINT REFERENCES public.t_acc_journal_entry(journal_id),
    reversal_reason         VARCHAR(255),
    total_debit             NUMERIC(18,2) NOT NULL DEFAULT 0,
    total_credit            NUMERIC(18,2) NOT NULL DEFAULT 0,
    description             TEXT NOT NULL,
    idempotency_key         VARCHAR(100),
    created_by              VARCHAR(50) NOT NULL,
    approved_by             VARCHAR(50),
    posted_by               VARCHAR(50),
    posted_at               TIMESTAMPTZ,
    created_at              TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    CONSTRAINT uq_acc_journal_no UNIQUE (entity_id, journal_no),
    CONSTRAINT chk_acc_journal_balanced CHECK (status <> 'POSTED' OR (total_debit = total_credit AND total_debit >= 0))
);

CREATE UNIQUE INDEX IF NOT EXISTS uq_acc_journal_idempotency
    ON public.t_acc_journal_entry (entity_id, idempotency_key)
    WHERE idempotency_key IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_acc_journal_date ON public.t_acc_journal_entry (entity_id, journal_date, status);
CREATE INDEX IF NOT EXISTS idx_acc_journal_source ON public.t_acc_journal_entry (source_module, source_doc_no);

-- ============================================================================
-- 5. DETAIL BARIS JURNAL (GENERAL LEDGER LINES — MULTI-DIMENSI)
-- ============================================================================
CREATE TABLE IF NOT EXISTS public.t_acc_journal_line (
    line_id             BIGSERIAL PRIMARY KEY,
    journal_id          BIGINT NOT NULL REFERENCES public.t_acc_journal_entry(journal_id) ON DELETE CASCADE,
    line_no             INT NOT NULL,
    account_id          BIGINT NOT NULL REFERENCES public.t_acc_coa(account_id),
    debit               NUMERIC(18,2) NOT NULL DEFAULT 0,
    credit              NUMERIC(18,2) NOT NULL DEFAULT 0,
    branch_id           BIGINT,
    outlet_id           BIGINT,
    warehouse_id        BIGINT,
    event_code          VARCHAR(50),
    cost_center         VARCHAR(60),
    partner_type        VARCHAR(20),
    partner_id          VARCHAR(64),
    tax_code            VARCHAR(20),
    tax_rate            NUMERIC(5,2) NOT NULL DEFAULT 0,
    tax_base_amount     NUMERIC(18,2) NOT NULL DEFAULT 0,
    cashflow_category   VARCHAR(20),
    is_reconciled       BOOLEAN NOT NULL DEFAULT FALSE,
    reconciliation_id   BIGINT,
    memo                VARCHAR(255),
    CONSTRAINT chk_acc_line_amounts CHECK (debit >= 0 AND credit >= 0 AND NOT (debit > 0 AND credit > 0))
);

CREATE INDEX IF NOT EXISTS idx_acc_line_journal ON public.t_acc_journal_line (journal_id, line_no);
CREATE INDEX IF NOT EXISTS idx_acc_line_account ON public.t_acc_journal_line (account_id, is_reconciled);
CREATE INDEX IF NOT EXISTS idx_acc_line_partner ON public.t_acc_journal_line (partner_type, partner_id) WHERE partner_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_acc_line_event ON public.t_acc_journal_line (event_code) WHERE event_code IS NOT NULL;

-- ============================================================================
-- 6. SALDO PERIODE PER AKUN (TRIAL BALANCE & NERACA BERKECEPATAN TINGGI)
-- ============================================================================
CREATE TABLE IF NOT EXISTS public.t_acc_period_balance (
    balance_id          BIGSERIAL PRIMARY KEY,
    entity_id           BIGINT NOT NULL,
    period_id           BIGINT NOT NULL REFERENCES public.t_acc_period(period_id),
    account_id          BIGINT NOT NULL REFERENCES public.t_acc_coa(account_id),
    outlet_id           BIGINT NOT NULL DEFAULT 0,
    opening_debit       NUMERIC(18,2) NOT NULL DEFAULT 0,
    opening_credit      NUMERIC(18,2) NOT NULL DEFAULT 0,
    period_debit        NUMERIC(18,2) NOT NULL DEFAULT 0,
    period_credit       NUMERIC(18,2) NOT NULL DEFAULT 0,
    closing_debit       NUMERIC(18,2) NOT NULL DEFAULT 0,
    closing_credit      NUMERIC(18,2) NOT NULL DEFAULT 0,
    updated_at          TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    CONSTRAINT uq_acc_period_balance UNIQUE (entity_id, period_id, account_id, outlet_id)
);

-- ============================================================================
-- 7. SUB-LEDGER OPEN ITEMS (SUMBER AP/AR AGING & REKONSILIASI GL)
-- ============================================================================
CREATE TABLE IF NOT EXISTS public.t_acc_open_item (
    open_item_id        BIGSERIAL PRIMARY KEY,
    tenant_id           BIGINT NOT NULL,
    entity_id           BIGINT NOT NULL,
    outlet_id           BIGINT,
    item_category       VARCHAR(30) NOT NULL
                        CHECK (item_category IN ('AP_SUPPLIER','AP_CONSIGNMENT','AP_PIC_COMMISSION','AR_EMPLOYEE_DEDUCTION','EVENT_DP')),
    account_id          BIGINT NOT NULL REFERENCES public.t_acc_coa(account_id),
    partner_type        VARCHAR(20) NOT NULL,
    partner_id          VARCHAR(64) NOT NULL,
    partner_name        VARCHAR(150),
    source_module       VARCHAR(40) NOT NULL,
    source_doc_no       VARCHAR(64) NOT NULL,
    journal_id          BIGINT REFERENCES public.t_acc_journal_entry(journal_id),
    doc_date            DATE NOT NULL,
    due_date            DATE NOT NULL,
    original_amount     NUMERIC(18,2) NOT NULL,
    settled_amount      NUMERIC(18,2) NOT NULL DEFAULT 0,
    remaining_amount    NUMERIC(18,2) GENERATED ALWAYS AS (original_amount - settled_amount) STORED,
    status              VARCHAR(20) NOT NULL DEFAULT 'OPEN'
                        CHECK (status IN ('OPEN', 'PARTIAL', 'SETTLED', 'VOID')),
    last_settled_at     TIMESTAMPTZ,
    created_at          TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_acc_open_item_aging
    ON public.t_acc_open_item (entity_id, item_category, status, due_date);
CREATE INDEX IF NOT EXISTS idx_acc_open_item_partner
    ON public.t_acc_open_item (partner_type, partner_id, status);

-- ============================================================================
-- 8. REKONSILIASI BANK, SAFE DROP & NON-TUNAI (EDC / QRIS / MDR)
-- ============================================================================
CREATE TABLE IF NOT EXISTS public.t_acc_reconciliation (
    reconciliation_id   BIGSERIAL PRIMARY KEY,
    reconcile_no        VARCHAR(40) NOT NULL,
    tenant_id           BIGINT NOT NULL,
    entity_id           BIGINT NOT NULL,
    outlet_id           BIGINT,
    reconcile_type      VARCHAR(30) NOT NULL
                        CHECK (reconcile_type IN ('SAFE_DROP_DEPOSIT','EDC_QRIS_SETTLEMENT','BANK_STATEMENT')),
    clearing_account_id BIGINT NOT NULL REFERENCES public.t_acc_coa(account_id),
    bank_account_id     BIGINT NOT NULL REFERENCES public.t_acc_coa(account_id),
    reconcile_date      DATE NOT NULL,
    bank_ref_no         VARCHAR(100),
    expected_amount     NUMERIC(18,2) NOT NULL DEFAULT 0,
    actual_bank_amount  NUMERIC(18,2) NOT NULL DEFAULT 0,
    mdr_fee_amount      NUMERIC(18,2) NOT NULL DEFAULT 0,
    variance_amount     NUMERIC(18,2) GENERATED ALWAYS AS (actual_bank_amount + mdr_fee_amount - expected_amount) STORED,
    variance_reason     VARCHAR(255),
    journal_id          BIGINT REFERENCES public.t_acc_journal_entry(journal_id),
    status              VARCHAR(20) NOT NULL DEFAULT 'DRAFT'
                        CHECK (status IN ('DRAFT', 'POSTED', 'VOID')),
    created_by          VARCHAR(50) NOT NULL,
    verified_by         VARCHAR(50),
    created_at          TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    CONSTRAINT uq_acc_reconcile_no UNIQUE (entity_id, reconcile_no)
);

-- ============================================================================
-- 9. PENYESUAIAN ADITIF AMAN PADA TABEL OPERASIONAL EKSISTING (PENDING CUT-OFF)
-- ============================================================================
DO $$
BEGIN
    IF to_regclass('public.t_penjualan_master') IS NOT NULL THEN
        ALTER TABLE public.t_penjualan_master
            ADD COLUMN IF NOT EXISTS gl_journal_id      BIGINT,
            ADD COLUMN IF NOT EXISTS gl_posting_status  VARCHAR(20) NOT NULL DEFAULT 'PENDING',
            ADD COLUMN IF NOT EXISTS gl_posted_at       TIMESTAMPTZ;

        CREATE INDEX IF NOT EXISTS idx_pjl_master_gl_pending
            ON public.t_penjualan_master (tanggal, status)
            WHERE gl_posting_status = 'PENDING' AND status IN ('N', 'C');
    END IF;

    IF to_regclass('public.t_goods_issue_master') IS NOT NULL THEN
        ALTER TABLE public.t_goods_issue_master
            ADD COLUMN IF NOT EXISTS gl_journal_id      BIGINT,
            ADD COLUMN IF NOT EXISTS gl_posting_status  VARCHAR(20) NOT NULL DEFAULT 'PENDING',
            ADD COLUMN IF NOT EXISTS gl_posted_at       TIMESTAMPTZ;
    END IF;

    IF to_regclass('public.t_store_eod_closings') IS NOT NULL THEN
        ALTER TABLE public.t_store_eod_closings
            ADD COLUMN IF NOT EXISTS gl_journal_id      BIGINT,
            ADD COLUMN IF NOT EXISTS gl_posting_status  VARCHAR(20) NOT NULL DEFAULT 'PENDING',
            ADD COLUMN IF NOT EXISTS gl_posted_at       TIMESTAMPTZ;
    END IF;

    IF to_regclass('public.t_event_deposit') IS NOT NULL THEN
        ALTER TABLE public.t_event_deposit
            ADD COLUMN IF NOT EXISTS gl_journal_id      BIGINT,
            ADD COLUMN IF NOT EXISTS gl_posting_status  VARCHAR(20) NOT NULL DEFAULT 'PENDING',
            ADD COLUMN IF NOT EXISTS gl_posted_at       TIMESTAMPTZ;
    END IF;
END $$;

-- ============================================================================
-- 10. SEED DEFAULT COA RITEL & PAMERAN INDONESIA + ACCOUNT MAPPING + PERIODE
--     Otomatis dibuatkan untuk setiap entity_id aktif di public.t_org_entity
-- ============================================================================
DO $$
DECLARE
    v_ent       RECORD;
    v_year      SMALLINT := EXTRACT(YEAR FROM (NOW() AT TIME ZONE 'Asia/Jakarta'))::SMALLINT;
    v_month     SMALLINT;
    v_start     DATE;
    v_end       DATE;
    v_coa       RECORD;
    v_parent_id BIGINT;
    v_map       RECORD;
    v_acc_id    BIGINT;
BEGIN
    IF to_regclass('public.t_org_entity') IS NULL THEN
        RETURN;
    END IF;

    FOR v_ent IN
        SELECT entity_id, COALESCE(tenant_id, 1) AS tenant_id
        FROM public.t_org_entity
        ORDER BY entity_id
    LOOP
        -- 10A. Seed Periode Fiskal 12 Bulan (OPEN) untuk tahun berjalan
        FOR v_month IN 1..12 LOOP
            v_start := make_date(v_year, v_month, 1);
            v_end   := (v_start + INTERVAL '1 month - 1 day')::DATE;
            INSERT INTO public.t_acc_period (
                tenant_id, entity_id, fiscal_year, period_month, period_code,
                start_date, end_date, status
            )
            VALUES (
                v_ent.tenant_id, v_ent.entity_id, v_year, v_month,
                to_char(v_start, 'YYYY-MM'), v_start, v_end, 'OPEN'
            )
            ON CONFLICT (entity_id, fiscal_year, period_month) DO NOTHING;
        END LOOP;

        -- 10B. Seed Default COA Ritel & Pameran Indonesia (Header -> Detail)
        FOR v_coa IN
            SELECT * FROM (VALUES
                -- Level 1 Headers
                (NULL::VARCHAR, '1000',    'ASET',                                   'ASSET',         'DEBIT',  'ASSET',           NULL::VARCHAR, 1, TRUE,  FALSE, FALSE, TRUE),
                (NULL::VARCHAR, '2000',    'KEWAJIBAN / LIABILITAS',                 'LIABILITY',     'CREDIT', 'LIABILITY',       NULL::VARCHAR, 1, TRUE,  FALSE, FALSE, TRUE),
                (NULL::VARCHAR, '3000',    'EKUITAS',                                'EQUITY',        'CREDIT', 'EQUITY',          NULL::VARCHAR, 1, TRUE,  FALSE, FALSE, TRUE),
                (NULL::VARCHAR, '4000',    'PENDAPATAN USAHA',                       'REVENUE',       'CREDIT', 'REVENUE',         NULL::VARCHAR, 1, TRUE,  FALSE, FALSE, TRUE),
                (NULL::VARCHAR, '5000',    'BEBAN POKOK PENJUALAN (HPP)',            'COGS',          'DEBIT',  'COGS',            NULL::VARCHAR, 1, TRUE,  FALSE, FALSE, TRUE),
                (NULL::VARCHAR, '6000',    'BEBAN OPERASIONAL & PEMASARAN',          'EXPENSE',       'DEBIT',  'EXPENSE',         NULL::VARCHAR, 1, TRUE,  FALSE, FALSE, TRUE),
                (NULL::VARCHAR, '7000',    'PENDAPATAN & BEBAN LAIN-LAIN',           'OTHER_EXPENSE', 'DEBIT',  'OTHER',           NULL::VARCHAR, 1, TRUE,  FALSE, FALSE, TRUE),

                -- Level 2 Sub-Headers
                ('1000', '1100',    'Kas, Bank & Setara Kas',                        'ASSET',         'DEBIT',  'CASH_BANK',       NULL::VARCHAR, 2, TRUE,  FALSE, FALSE, TRUE),
                ('1000', '1200',    'Piutang & Clearing Non-Tunai',                  'ASSET',         'DEBIT',  'RECEIVABLE',      NULL::VARCHAR, 2, TRUE,  FALSE, FALSE, TRUE),
                ('1000', '1300',    'Persediaan Barang Dagang',                      'ASSET',         'DEBIT',  'INVENTORY',       NULL::VARCHAR, 2, TRUE,  FALSE, FALSE, TRUE),
                ('2000', '2100',    'Kewajiban Lancar & Utang Usaha',                'LIABILITY',     'CREDIT', 'CURRENT_LIAB',    NULL::VARCHAR, 2, TRUE,  FALSE, FALSE, TRUE),
                ('2000', '2200',    'Utang Pajak & Uang Muka Pelanggan',             'LIABILITY',     'CREDIT', 'TAX_DEFERRED',    NULL::VARCHAR, 2, TRUE,  FALSE, FALSE, TRUE),

                -- Level 3 Postable Accounts: Aset
                ('1100', '1101.01', 'Kas Laci Kasir / Cash Drawer',                  'ASSET',         'DEBIT',  'CASH_BANK',       'OPERATING',   3, FALSE, TRUE,  TRUE,  TRUE),
                ('1100', '1101.02', 'Kas Dalam Perjalanan / Safe Drop',              'ASSET',         'DEBIT',  'CASH_BANK',       'OPERATING',   3, FALSE, TRUE,  TRUE,  TRUE),
                ('1100', '1102.01', 'Bank Operasional Utama',                        'ASSET',         'DEBIT',  'CASH_BANK',       'OPERATING',   3, FALSE, TRUE,  TRUE,  TRUE),
                ('1200', '1201.01', 'Clearing Piutang EDC / QRIS / Payment Gateway', 'ASSET',         'DEBIT',  'RECEIVABLE',      'OPERATING',   3, FALSE, FALSE, TRUE,  TRUE),
                ('1200', '1202.01', 'Piutang Deduksi Gaji Karyawan (HRIS)',          'ASSET',         'DEBIT',  'RECEIVABLE',      'OPERATING',   3, FALSE, FALSE, TRUE,  TRUE),
                ('1300', '1301.01', 'Persediaan Barang Milik Sendiri',               'ASSET',         'DEBIT',  'INVENTORY',       'OPERATING',   3, FALSE, FALSE, FALSE, TRUE),

                -- Level 3 Postable Accounts: Kewajiban
                ('2100', '2101.01', 'Utang Usaha Supplier (Putus / Outright)',       'LIABILITY',     'CREDIT', 'AP_SUPPLIER',     'OPERATING',   3, FALSE, FALSE, TRUE,  TRUE),
                ('2100', '2101.02', 'Utang Konsinyasi Supplier',                     'LIABILITY',     'CREDIT', 'AP_CONSIGNMENT',  'OPERATING',   3, FALSE, FALSE, TRUE,  TRUE),
                ('2100', '2102.01', 'Utang Komisi PIC Event / Sales',                'LIABILITY',     'CREDIT', 'AP_COMMISSION',   'OPERATING',   3, FALSE, FALSE, TRUE,  TRUE),
                ('2200', '2201.01', 'Utang PPN Keluaran (VAT Output)',               'LIABILITY',     'CREDIT', 'TAX_PAYABLE',     'OPERATING',   3, FALSE, FALSE, TRUE,  TRUE),
                ('2200', '2202.01', 'Uang Muka / DP Pelanggan Event',                'LIABILITY',     'CREDIT', 'DEFERRED_REV',    'OPERATING',   3, FALSE, FALSE, TRUE,  TRUE),

                -- Level 2 Postable Accounts: Ekuitas
                ('3000', '3101.01', 'Modal Disetor / Ekuitas Awal',                  'EQUITY',        'CREDIT', 'EQUITY',          'FINANCING',   2, FALSE, FALSE, FALSE, TRUE),
                ('3000', '3201.01', 'Laba Ditahan (Retained Earnings)',              'EQUITY',        'CREDIT', 'EQUITY',          NULL::VARCHAR, 2, FALSE, FALSE, FALSE, TRUE),

                -- Level 2 Postable Accounts: Pendapatan
                ('4000', '4101.01', 'Penjualan Reguler Toko & Pameran',              'REVENUE',       'CREDIT', 'SALES_REV',       'OPERATING',   2, FALSE, FALSE, FALSE, TRUE),
                ('4000', '4101.02', 'Pendapatan Service Charge',                     'REVENUE',       'CREDIT', 'SALES_REV',       'OPERATING',   2, FALSE, FALSE, FALSE, TRUE),
                ('4000', '4102.01', 'Diskon & Potongan Penjualan',                   'REVENUE',       'DEBIT',  'SALES_CONTRA',    'OPERATING',   2, FALSE, FALSE, FALSE, TRUE),
                ('4000', '4103.01', 'Retur & Pembatalan Penjualan',                  'REVENUE',       'DEBIT',  'SALES_CONTRA',    'OPERATING',   2, FALSE, FALSE, FALSE, TRUE),

                -- Level 2 Postable Accounts: HPP
                ('5000', '5101.01', 'HPP Penjualan Barang Milik Sendiri',            'COGS',          'DEBIT',  'COGS',            'OPERATING',   2, FALSE, FALSE, FALSE, TRUE),
                ('5000', '5101.02', 'HPP / Hak Setor Penjualan Konsinyasi',          'COGS',          'DEBIT',  'COGS',            'OPERATING',   2, FALSE, FALSE, FALSE, TRUE),
                ('5000', '5102.01', 'Selisih / Penyesuaian Stok Opname',             'COGS',          'DEBIT',  'COGS_VARIANCE',   'OPERATING',   2, FALSE, FALSE, FALSE, TRUE),

                -- Level 2 Postable Accounts: Beban Operasional & Promosi
                ('6000', '6101.01', 'Beban Promosi, Hadiah & Sponsorship (INTERNAL)','EXPENSE',       'DEBIT',  'PROMO_EXPENSE',   'OPERATING',   2, FALSE, FALSE, FALSE, TRUE),
                ('6000', '6102.01', 'Beban Komisi PIC Event / Sales',                'EXPENSE',       'DEBIT',  'COMMISSION_EXP',  'OPERATING',   2, FALSE, FALSE, FALSE, TRUE),
                ('6000', '6103.01', 'Beban Biaya MDR EDC / QRIS / Payment Gateway',  'EXPENSE',       'DEBIT',  'MDR_EXPENSE',     'OPERATING',   2, FALSE, FALSE, FALSE, TRUE),
                ('6000', '6104.01', 'Beban Operasional Kas Kecil Shift (Petty Cash)','EXPENSE',       'DEBIT',  'OPEX',            'OPERATING',   2, FALSE, FALSE, FALSE, TRUE),

                -- Level 2 Postable Accounts: Lain-Lain
                ('7000', '7101.01', 'Selisih Kas Shift (Cash Over/Short)',           'OTHER_EXPENSE', 'DEBIT',  'OTHER_EXPENSE',   'OPERATING',   2, FALSE, FALSE, FALSE, TRUE),
                ('7000', '7102.01', 'Selisih Pembulatan Tunai (Cash Rounding)',      'OTHER_EXPENSE', 'DEBIT',  'OTHER_EXPENSE',   'OPERATING',   2, FALSE, FALSE, FALSE, TRUE),
                ('7000', '7201.01', 'Pendapatan DP Event Hangus / Lain-Lain',        'OTHER_INCOME',  'CREDIT', 'OTHER_INCOME',    'OPERATING',   2, FALSE, FALSE, FALSE, TRUE)
            ) AS t(parent_code, code, name, acc_type, norm_bal, rep_grp, cf_cat, depth, is_hdr, is_cb, is_rec, is_lock)
        LOOP
            v_parent_id := NULL;
            IF v_coa.parent_code IS NOT NULL THEN
                SELECT account_id INTO v_parent_id
                FROM public.t_acc_coa
                WHERE entity_id = v_ent.entity_id AND account_code = v_coa.parent_code
                LIMIT 1;
            END IF;

            INSERT INTO public.t_acc_coa (
                tenant_id, entity_id, parent_account_id, account_code, account_name,
                account_type, normal_balance, report_group, cashflow_category,
                level_depth, is_header, is_cash_bank, is_reconcilable, is_system_locked,
                is_active, created_by, updated_by
            )
            VALUES (
                v_ent.tenant_id, v_ent.entity_id, v_parent_id, v_coa.code, v_coa.name,
                v_coa.acc_type, v_coa.norm_bal, v_coa.rep_grp, v_coa.cf_cat,
                v_coa.depth, v_coa.is_hdr, v_coa.is_cb, v_coa.is_rec, v_coa.is_lock,
                TRUE, 'migration-accounting-core', 'migration-accounting-core'
            )
            ON CONFLICT (entity_id, account_code) DO NOTHING;
        END LOOP;

        -- 10C. Seed Default Account Mapping Matrix (outlet_id = NULL -> NullMeansAll)
        FOR v_map IN
            SELECT * FROM (VALUES
                ('CASH_DRAWER',             '', '1101.01', 'Kas Laci Kasir / Cash Drawer default'),
                ('CASH_IN_TRANSIT',         '', '1101.02', 'Setoran Safe Drop / Kas Dalam Perjalanan'),
                ('BANK_MAIN',               '', '1102.01', 'Rekening Bank Operasional Utama'),
                ('PAYMENT_CLEARING',        '', '1201.01', 'Clearing Non-Tunai EDC / QRIS / Gateway'),
                ('AR_EMPLOYEE_DEDUCTION',   '', '1202.01', 'Piutang Deduksi Potong Gaji Karyawan'),
                ('INVENTORY_OWNED',         '', '1301.01', 'Persediaan Barang Dagang Milik Sendiri'),
                ('AP_SUPPLIER_OUTRIGHT',    '', '2101.01', 'Utang Pembelian Supplier Putus'),
                ('AP_SUPPLIER_CONSIGNMENT', '', '2101.02', 'Utang Hak Setor Konsinyasi Supplier'),
                ('AP_PIC_COMMISSION',       '', '2102.01', 'Utang Komisi PIC Event / Sales'),
                ('VAT_OUTPUT',              '', '2201.01', 'Utang PPN Keluaran (PKP)'),
                ('EVENT_DP_LIABILITY',      '', '2202.01', 'Utang Uang Muka / DP Pelanggan Event'),
                ('RETAINED_EARNINGS',       '', '3201.01', 'Laba Ditahan untuk Jurnal Penutup'),
                ('SALES_REVENUE',           '', '4101.01', 'Pendapatan Penjualan Reguler POS & Event'),
                ('SERVICE_CHARGE_REV',      '', '4101.02', 'Pendapatan Service Charge Outlet'),
                ('SALES_DISCOUNT',          '', '4102.01', 'Contra-Revenue Diskon Penjualan'),
                ('SALES_RETURN',            '', '4103.01', 'Contra-Revenue Retur / Void Penjualan'),
                ('COGS_REGULAR',            '', '5101.01', 'HPP Barang Milik Sendiri'),
                ('COGS_CONSIGNMENT',        '', '5101.02', 'HPP / Beban Hak Setor Barang Konsinyasi'),
                ('STOCK_OPNAME_VARIANCE',   '', '5102.01', 'Selisih Penyesuaian Stok Opname'),
                ('PROMO_GIFT_EXPENSE',      '', '6101.01', 'Beban Hadiah Complimentary & Goods Issue INTERNAL'),
                ('PIC_COMMISSION_EXPENSE',  '', '6102.01', 'Beban Komisi PIC Event'),
                ('MDR_EXPENSE',             '', '6103.01', 'Beban Biaya MDR EDC / QRIS'),
                ('SHIFT_PETTY_EXPENSE',     '', '6104.01', 'Beban Kas Keluar Operasional Shift'),
                ('CASH_OVER_SHORT',         '', '7101.01', 'Selisih Kas Tutup Shift'),
                ('CASH_ROUNDING',           '', '7102.01', 'Selisih Pembulatan Tunai (Cash-Only)'),
                ('EVENT_DP_FORFEITED_REV',  '', '7201.01', 'Pendapatan DP Event Hangus')
            ) AS m(m_key, r_code, acc_code, descr)
        LOOP
            SELECT account_id INTO v_acc_id
            FROM public.t_acc_coa
            WHERE entity_id = v_ent.entity_id AND account_code = v_map.acc_code
            LIMIT 1;

            IF v_acc_id IS NOT NULL THEN
                INSERT INTO public.t_acc_mapping (
                    tenant_id, entity_id, outlet_id, mapping_key, ref_code,
                    account_id, description, is_active, updated_by
                )
                VALUES (
                    v_ent.tenant_id, v_ent.entity_id, NULL, v_map.m_key, v_map.r_code,
                    v_acc_id, v_map.descr, TRUE, 'migration-accounting-core'
                )
                ON CONFLICT DO NOTHING;
            END IF;
        END LOOP;
    END LOOP;
END $$;

COMMIT;