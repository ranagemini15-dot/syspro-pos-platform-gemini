-- 000092_finance_multicurrency_cashbook.up.sql
-- Fase 1 Finance Modern: Multi-Currency & Kurs Harian (PSAK 221) + Modul Kas & Bank (BKM/BKK/Transfer/Kasbon)

BEGIN;

-- ============================================================================
-- 1. MASTER MATA UANG (MULTI-CURRENCY)
-- ============================================================================
CREATE TABLE IF NOT EXISTS public.t_acc_currency (
    currency_code    VARCHAR(3) PRIMARY KEY,
    currency_name    VARCHAR(80) NOT NULL,
    symbol           VARCHAR(12) NOT NULL,
    decimal_places   SMALLINT NOT NULL DEFAULT 2 CHECK (decimal_places BETWEEN 0 AND 4),
    is_base_currency BOOLEAN NOT NULL DEFAULT FALSE,
    is_active        BOOLEAN NOT NULL DEFAULT TRUE,
    created_at       TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at       TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

INSERT INTO public.t_acc_currency (currency_code, currency_name, symbol, decimal_places, is_base_currency, is_active)
VALUES
    ('IDR', 'Indonesian Rupiah', 'Rp',  0, TRUE,  TRUE),
    ('USD', 'US Dollar',         '$',   2, FALSE, TRUE),
    ('SGD', 'Singapore Dollar',  'S$',  2, FALSE, TRUE),
    ('MYR', 'Malaysian Ringgit', 'RM',  2, FALSE, TRUE),
    ('EUR', 'Euro',              'EUR', 2, FALSE, TRUE),
    ('SAR', 'Saudi Riyal',       'SAR', 2, FALSE, TRUE)
ON CONFLICT (currency_code) DO NOTHING;

-- ============================================================================
-- 2. RIWAYAT KURS HARIAN PER ENTITAS (TRANSACTION / BI_MIDDLE / TAX_KMK)
-- ============================================================================
CREATE TABLE IF NOT EXISTS public.t_acc_exchange_rate (
    rate_id        BIGSERIAL PRIMARY KEY,
    tenant_id      BIGINT NOT NULL,
    entity_id      BIGINT NOT NULL,
    from_currency  VARCHAR(3) NOT NULL REFERENCES public.t_acc_currency(currency_code),
    to_currency    VARCHAR(3) NOT NULL DEFAULT 'IDR' REFERENCES public.t_acc_currency(currency_code),
    rate_type      VARCHAR(20) NOT NULL DEFAULT 'TRANSACTION'
                   CHECK (rate_type IN ('TRANSACTION', 'BI_MIDDLE', 'TAX_KMK')),
    effective_date DATE NOT NULL,
    rate           NUMERIC(18,6) NOT NULL CHECK (rate > 0),
    source_note    VARCHAR(150),
    created_by     VARCHAR(50),
    created_at     TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at     TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    CONSTRAINT uq_acc_exchange_rate UNIQUE (entity_id, from_currency, to_currency, rate_type, effective_date)
);

CREATE INDEX IF NOT EXISTS idx_acc_fx_lookup
    ON public.t_acc_exchange_rate (entity_id, from_currency, to_currency, rate_type, effective_date DESC);

-- ============================================================================
-- 3. KOLOM ADITIF MULTI-CURRENCY PADA GL & SUB-LEDGER OPEN ITEMS
-- ============================================================================
ALTER TABLE public.t_acc_journal_entry
    ADD COLUMN IF NOT EXISTS currency_code VARCHAR(3) NOT NULL DEFAULT 'IDR',
    ADD COLUMN IF NOT EXISTS exchange_rate NUMERIC(18,6) NOT NULL DEFAULT 1;

ALTER TABLE public.t_acc_journal_line
    ADD COLUMN IF NOT EXISTS currency_code  VARCHAR(3) NOT NULL DEFAULT 'IDR',
    ADD COLUMN IF NOT EXISTS exchange_rate  NUMERIC(18,6) NOT NULL DEFAULT 1,
    ADD COLUMN IF NOT EXISTS foreign_debit  NUMERIC(18,2) NOT NULL DEFAULT 0,
    ADD COLUMN IF NOT EXISTS foreign_credit NUMERIC(18,2) NOT NULL DEFAULT 0;

ALTER TABLE public.t_acc_open_item
    ADD COLUMN IF NOT EXISTS currency_code           VARCHAR(3) NOT NULL DEFAULT 'IDR',
    ADD COLUMN IF NOT EXISTS exchange_rate           NUMERIC(18,6) NOT NULL DEFAULT 1,
    ADD COLUMN IF NOT EXISTS foreign_original_amount NUMERIC(18,2) NOT NULL DEFAULT 0,
    ADD COLUMN IF NOT EXISTS foreign_settled_amount  NUMERIC(18,2) NOT NULL DEFAULT 0;

-- ============================================================================
-- 4. PERLUASAN CHECK CONSTRAINT JOURNAL_TYPE & OPEN_ITEM CATEGORY (AMAN)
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
                'FIN_CASH_IN','FIN_CASH_OUT','FIN_TRANSFER','FIN_CASH_ADVANCE','FIN_ADVANCE_SETTLE','FX_REVALUATION'
            )
        );
END $$;

DO $$
DECLARE
    r RECORD;
BEGIN
    FOR r IN
        SELECT conname
        FROM pg_constraint
        WHERE conrelid = 'public.t_acc_open_item'::regclass
          AND contype = 'c'
          AND pg_get_constraintdef(oid) LIKE '%item_category%'
    LOOP
        EXECUTE format('ALTER TABLE public.t_acc_open_item DROP CONSTRAINT %I', r.conname);
    END LOOP;

    ALTER TABLE public.t_acc_open_item
        ADD CONSTRAINT chk_acc_open_item_category CHECK (
            item_category IN (
                'AP_SUPPLIER','AP_CONSIGNMENT','AP_PIC_COMMISSION',
                'AR_EMPLOYEE_DEDUCTION','EVENT_DP',
                'CASH_ADVANCE','AR_TRADE','AP_VENDOR_OPEX'
            )
        );
END $$;

-- ============================================================================
-- 5. MODUL KAS & BANK (BKM / BKK / TRANSFER / KASBON / PERTANGGUNGJAWABAN)
-- ============================================================================
CREATE TABLE IF NOT EXISTS public.t_fin_cash_voucher (
    voucher_id             BIGSERIAL PRIMARY KEY,
    voucher_no             VARCHAR(40) NOT NULL,
    tenant_id              BIGINT NOT NULL,
    entity_id              BIGINT NOT NULL,
    outlet_id              BIGINT,
    voucher_type           VARCHAR(30) NOT NULL
                           CHECK (voucher_type IN ('CASH_IN','CASH_OUT','BANK_TRANSFER','CASH_ADVANCE','ADVANCE_SETTLEMENT')),
    voucher_date           DATE NOT NULL,
    cash_account_id        BIGINT NOT NULL REFERENCES public.t_acc_coa(account_id),
    target_cash_account_id BIGINT REFERENCES public.t_acc_coa(account_id),
    advance_voucher_id     BIGINT REFERENCES public.t_fin_cash_voucher(voucher_id),
    currency_code          VARCHAR(3) NOT NULL DEFAULT 'IDR' REFERENCES public.t_acc_currency(currency_code),
    exchange_rate          NUMERIC(18,6) NOT NULL DEFAULT 1 CHECK (exchange_rate > 0),
    foreign_total_amount   NUMERIC(18,2) NOT NULL DEFAULT 0,
    base_total_amount      NUMERIC(18,2) NOT NULL DEFAULT 0,
    admin_fee_amount       NUMERIC(18,2) NOT NULL DEFAULT 0,
    partner_type           VARCHAR(20),
    partner_id             VARCHAR(64),
    partner_name           VARCHAR(150),
    reference_no           VARCHAR(100),
    attachment_url         TEXT,
    description            TEXT NOT NULL,
    status                 VARCHAR(20) NOT NULL DEFAULT 'DRAFT'
                           CHECK (status IN ('DRAFT','POSTED','VOIDED')),
    journal_id             BIGINT REFERENCES public.t_acc_journal_entry(journal_id),
    reversal_journal_id    BIGINT REFERENCES public.t_acc_journal_entry(journal_id),
    void_reason            VARCHAR(255),
    created_by             VARCHAR(50) NOT NULL,
    posted_by              VARCHAR(50),
    posted_at              TIMESTAMPTZ,
    voided_by              VARCHAR(50),
    voided_at              TIMESTAMPTZ,
    created_at             TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at             TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    CONSTRAINT uq_fin_cash_voucher_no UNIQUE (entity_id, voucher_no)
);

CREATE INDEX IF NOT EXISTS idx_fin_voucher_entity_date
    ON public.t_fin_cash_voucher (entity_id, voucher_date DESC, voucher_id DESC);
CREATE INDEX IF NOT EXISTS idx_fin_voucher_type_status
    ON public.t_fin_cash_voucher (entity_id, voucher_type, status);
CREATE INDEX IF NOT EXISTS idx_fin_voucher_advance
    ON public.t_fin_cash_voucher (advance_voucher_id) WHERE advance_voucher_id IS NOT NULL;

CREATE TABLE IF NOT EXISTS public.t_fin_cash_voucher_line (
    line_id        BIGSERIAL PRIMARY KEY,
    voucher_id     BIGINT NOT NULL REFERENCES public.t_fin_cash_voucher(voucher_id) ON DELETE CASCADE,
    line_no        INT NOT NULL,
    account_id     BIGINT NOT NULL REFERENCES public.t_acc_coa(account_id),
    foreign_amount NUMERIC(18,2) NOT NULL DEFAULT 0 CHECK (foreign_amount >= 0),
    base_amount    NUMERIC(18,2) NOT NULL DEFAULT 0 CHECK (base_amount >= 0),
    outlet_id      BIGINT,
    event_code     VARCHAR(50),
    cost_center    VARCHAR(60),
    partner_type   VARCHAR(20),
    partner_id     VARCHAR(64),
    memo           VARCHAR(255)
);

CREATE INDEX IF NOT EXISTS idx_fin_voucher_line_vid
    ON public.t_fin_cash_voucher_line (voucher_id, line_no);

-- ============================================================================
-- 6. SEED 10 AKUN COA FINANCE & MAPPING STANDAR UNTUK SEMUA ENTITAS AKTIF
-- ============================================================================
WITH ents AS (
    SELECT DISTINCT tenant_id, entity_id FROM public.t_acc_coa
),
new_coas(code, name, atype, nbal, rgrp, cfcat, is_rec, mkey, mdesc) AS (
    VALUES
        ('1103.01', 'Uang Muka Operasional / Kasbon Karyawan', 'ASSET',         'DEBIT',  'CURRENT_ASSET', 'OPERATING', TRUE,  'CASH_ADVANCE_ASSET', 'Akun aset kasbon / uang muka operasional karyawan'),
        ('1201.02', 'Piutang Usaha B2B / Institusi / Event',   'ASSET',         'DEBIT',  'RECEIVABLE',    'OPERATING', TRUE,  'AR_TRADE',           'Akun piutang usaha tagihan kredit B2B/Institusi'),
        ('1401.01', 'PPN Masukan (VAT Input)',                 'ASSET',         'DEBIT',  'TAX_ASSET',     'OPERATING', TRUE,  'VAT_INPUT',          'Akun PPN masukan atas pembelian/jasa kena pajak'),
        ('2201.02', 'Utang PPh Pasal 21',                      'LIABILITY',     'CREDIT', 'TAX_PAYABLE',   'OPERATING', TRUE,  'WHT_PPH21_PAYABLE',  'Utang pemotongan PPh 21'),
        ('2201.03', 'Utang PPh Pasal 23',                      'LIABILITY',     'CREDIT', 'TAX_PAYABLE',   'OPERATING', TRUE,  'WHT_PPH23_PAYABLE',  'Utang pemotongan PPh 23 jasa/sewa'),
        ('2201.04', 'Utang PPh Pasal 4(2) Final',              'LIABILITY',     'CREDIT', 'TAX_PAYABLE',   'OPERATING', TRUE,  'WHT_PPH4_2_PAYABLE', 'Utang pemotongan PPh Final 4(2)'),
        ('6105.01', 'Beban Administrasi Bank & Transfer',      'EXPENSE',       'DEBIT',  'OPEX',          'OPERATING', FALSE, 'BANK_ADMIN_FEE',     'Beban biaya administrasi bank & biaya transfer'),
        ('7202.01', 'Laba Selisih Kurs Terealisasi',           'OTHER_INCOME',  'CREDIT', 'OTHER_INCOME',  'OPERATING', FALSE, 'FX_GAIN_REALIZED',   'Laba selisih kurs valas terealisasi (PSAK 221)'),
        ('7103.01', 'Rugi Selisih Kurs Terealisasi',           'OTHER_EXPENSE', 'DEBIT',  'OTHER_EXPENSE', 'OPERATING', FALSE, 'FX_LOSS_REALIZED',   'Rugi selisih kurs valas terealisasi (PSAK 221)'),
        ('7103.02', 'Selisih Kurs Belum Terealisasi (Reval)',  'OTHER_EXPENSE', 'DEBIT',  'OTHER_EXPENSE', 'OPERATING', FALSE, 'FX_UNREALIZED',      'Selisih kurs revaluasi akhir bulan (PSAK 221)')
)
INSERT INTO public.t_acc_coa (
    tenant_id, entity_id, account_code, account_name, account_type, normal_balance,
    report_group, cashflow_category, level_depth, is_header, is_cash_bank, is_reconcilable,
    is_system_locked, is_active, created_by
)
SELECT
    e.tenant_id, e.entity_id, n.code, n.name, n.atype, n.nbal,
    n.rgrp, n.cfcat, 2, FALSE, FALSE, n.is_rec,
    TRUE, TRUE, 'migration_000092'
FROM ents e
CROSS JOIN new_coas n
ON CONFLICT (entity_id, account_code) DO NOTHING;

WITH map_defs(code, mkey, mdesc) AS (
    VALUES
        ('1103.01', 'CASH_ADVANCE_ASSET', 'Akun aset kasbon / uang muka operasional karyawan'),
        ('1201.02', 'AR_TRADE',           'Akun piutang usaha tagihan kredit B2B/Institusi'),
        ('1401.01', 'VAT_INPUT',          'Akun PPN masukan atas pembelian/jasa kena pajak'),
        ('2201.02', 'WHT_PPH21_PAYABLE',  'Utang pemotongan PPh 21'),
        ('2201.03', 'WHT_PPH23_PAYABLE',  'Utang pemotongan PPh 23 jasa/sewa'),
        ('2201.04', 'WHT_PPH4_2_PAYABLE', 'Utang pemotongan PPh Final 4(2)'),
        ('6105.01', 'BANK_ADMIN_FEE',     'Beban biaya administrasi bank & biaya transfer'),
        ('7202.01', 'FX_GAIN_REALIZED',   'Laba selisih kurs valas terealisasi (PSAK 221)'),
        ('7103.01', 'FX_LOSS_REALIZED',   'Rugi selisih kurs valas terealisasi (PSAK 221)'),
        ('7103.02', 'FX_UNREALIZED',      'Selisih kurs revaluasi akhir bulan (PSAK 221)')
)
INSERT INTO public.t_acc_mapping (
    tenant_id, entity_id, outlet_id, mapping_key, ref_code, account_id, description, is_active, updated_by
)
SELECT
    c.tenant_id, c.entity_id, NULL, d.mkey, '', c.account_id, d.mdesc, TRUE, 'migration_000092'
FROM public.t_acc_coa c
INNER JOIN map_defs d ON d.code = c.account_code
WHERE NOT EXISTS (
    SELECT 1 FROM public.t_acc_mapping m
    WHERE m.entity_id = c.entity_id
      AND COALESCE(m.outlet_id, 0) = 0
      AND m.mapping_key = d.mkey
      AND m.ref_code = ''
);

COMMIT;