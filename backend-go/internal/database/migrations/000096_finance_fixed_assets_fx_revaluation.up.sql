-- 000096_finance_fixed_assets_fx_revaluation.up.sql
-- Fase 3 Finance: Aset Tetap & Penyusutan Otomatis (PSAK 216) + Revaluasi Kurs Akhir Bulan (PSAK 221)

BEGIN;

-- ============================================================================
-- 1. PERLUASAN CHECK CONSTRAINT journal_type UNTUK ASET TETAP (PSAK 216)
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
                'FIN_AR_INVOICE','FIN_AP_BILL','FIN_AR_RECEIPT','FIN_AP_PAYMENT','FIN_HRIS_SETTLE',
                'FIXED_ASSET_ACQ','FIXED_ASSET_DEPR','FIXED_ASSET_DISPOSAL'
            )
        );
END $$;

-- ============================================================================
-- 2. SEED AKUN COA & MAPPING ASET TETAP (PSAK 216) + FX UNREALIZED (PSAK 221)
-- ============================================================================
WITH ents AS (
    SELECT DISTINCT tenant_id, entity_id FROM public.t_acc_coa
),
phase3_coas(code, name, atype, nbal, rgrp, cfcat) AS (
    VALUES
        ('1501.01', 'Aset Tetap — Peralatan Toko, IT & Inventaris',        'ASSET',         'DEBIT',  'FIXED_ASSET',   'INVESTING'),
        ('1509.01', 'Akumulasi Penyusutan Aset Tetap',                     'ASSET',         'CREDIT', 'FIXED_ASSET',   'OPERATING'),
        ('6201.01', 'Beban Penyusutan Aset Tetap',                         'EXPENSE',       'DEBIT',  'OPEX',          'OPERATING'),
        ('7103.02', 'Rugi Selisih Kurs Belum Terealisasi (Revaluasi)',     'OTHER_EXPENSE', 'DEBIT',  'OTHER_EXPENSE', 'OPERATING'),
        ('7104.01', 'Rugi Pelepasan / Penghapusan Aset Tetap',             'OTHER_EXPENSE', 'DEBIT',  'OTHER_EXPENSE', 'INVESTING'),
        ('7202.02', 'Laba Selisih Kurs Belum Terealisasi (Revaluasi)',     'OTHER_INCOME',  'CREDIT', 'OTHER_INCOME',  'OPERATING'),
        ('7203.01', 'Laba Pelepasan / Penjualan Aset Tetap',               'OTHER_INCOME',  'CREDIT', 'OTHER_INCOME',  'INVESTING')
)
INSERT INTO public.t_acc_coa (
    tenant_id, entity_id, account_code, account_name, account_type, normal_balance,
    report_group, cashflow_category, level_depth, is_header, is_cash_bank, is_reconcilable,
    is_system_locked, is_active, created_by
)
SELECT
    e.tenant_id, e.entity_id, x.code, x.name, x.atype, x.nbal,
    x.rgrp, x.cfcat, 2, FALSE, FALSE, FALSE,
    TRUE, TRUE, 'migration_000096'
FROM ents e
CROSS JOIN phase3_coas x
ON CONFLICT (entity_id, account_code) DO NOTHING;

WITH map_defs(code, mkey, mdesc) AS (
    VALUES
        ('1501.01', 'FIXED_ASSET_DEFAULT',  'Akun default perolehan aset tetap'),
        ('1509.01', 'ACCUM_DEPRECIATION',   'Akun kontra-aset akumulasi penyusutan aset tetap'),
        ('6201.01', 'DEPRECIATION_EXPENSE', 'Beban penyusutan bulanan aset tetap (PSAK 216)'),
        ('7103.02', 'FX_LOSS_UNREALIZED',   'Rugi selisih kurs belum terealisasi akhir bulan (PSAK 221)'),
        ('7104.01', 'ASSET_DISPOSAL_LOSS',  'Rugi pelepasan atau penghapusan aset tetap'),
        ('7202.02', 'FX_GAIN_UNREALIZED',   'Laba selisih kurs belum terealisasi akhir bulan (PSAK 221)'),
        ('7203.01', 'ASSET_DISPOSAL_GAIN',  'Laba pelepasan atau penjualan aset tetap')
)
INSERT INTO public.t_acc_mapping (
    tenant_id, entity_id, outlet_id, mapping_key, ref_code, account_id, description, is_active, updated_by
)
SELECT
    c.tenant_id, c.entity_id, NULL, d.mkey, '', c.account_id, d.mdesc, TRUE, 'migration_000096'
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
-- 3. MASTER ASET TETAP & JADWAL PENYUSUTAN (PSAK 216)
-- ============================================================================
CREATE TABLE IF NOT EXISTS public.t_acc_fixed_asset (
    asset_id                 BIGSERIAL PRIMARY KEY,
    asset_code               VARCHAR(40) NOT NULL,
    tenant_id                BIGINT NOT NULL,
    entity_id                BIGINT NOT NULL,
    branch_id                BIGINT,
    outlet_id                BIGINT,
    asset_name               VARCHAR(160) NOT NULL,
    category                 VARCHAR(30) NOT NULL DEFAULT 'EQUIPMENT'
                             CHECK (category IN ('EQUIPMENT','IT_HARDWARE','VEHICLE','FURNITURE','LEASEHOLD','BUILDING','OTHER')),
    acquisition_date         DATE NOT NULL,
    acquisition_cost         NUMERIC(18,2) NOT NULL CHECK (acquisition_cost > 0),
    salvage_value            NUMERIC(18,2) NOT NULL DEFAULT 0 CHECK (salvage_value >= 0),
    useful_life_months       INT NOT NULL CHECK (useful_life_months > 0),
    depreciation_method      VARCHAR(24) NOT NULL DEFAULT 'STRAIGHT_LINE'
                             CHECK (depreciation_method IN ('STRAIGHT_LINE','DECLINING_BALANCE')),
    accumulated_depreciation NUMERIC(18,2) NOT NULL DEFAULT 0 CHECK (accumulated_depreciation >= 0),
    last_depreciation_date   DATE,
    asset_account_id         BIGINT NOT NULL REFERENCES public.t_acc_coa(account_id),
    accum_depr_account_id    BIGINT NOT NULL REFERENCES public.t_acc_coa(account_id),
    depr_expense_account_id  BIGINT NOT NULL REFERENCES public.t_acc_coa(account_id),
    acquisition_journal_id   BIGINT REFERENCES public.t_acc_journal_entry(journal_id),
    source_doc_no            VARCHAR(80),
    location_note            VARCHAR(150),
    notes                    TEXT,
    status                   VARCHAR(24) NOT NULL DEFAULT 'ACTIVE'
                             CHECK (status IN ('ACTIVE','FULLY_DEPRECIATED','DISPOSED')),
    disposal_date            DATE,
    disposal_proceeds        NUMERIC(18,2) NOT NULL DEFAULT 0,
    disposal_gain_loss       NUMERIC(18,2) NOT NULL DEFAULT 0,
    disposal_reason          VARCHAR(255),
    disposal_journal_id      BIGINT REFERENCES public.t_acc_journal_entry(journal_id),
    created_by               VARCHAR(50) NOT NULL,
    created_at               TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at               TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    CONSTRAINT uq_acc_fixed_asset_code UNIQUE (entity_id, asset_code),
    CONSTRAINT chk_acc_fixed_asset_salvage CHECK (salvage_value <= acquisition_cost)
);

CREATE INDEX IF NOT EXISTS idx_acc_fixed_asset_scope
    ON public.t_acc_fixed_asset (entity_id, branch_id, outlet_id, status);

CREATE TABLE IF NOT EXISTS public.t_acc_depreciation_schedule (
    schedule_id         BIGSERIAL PRIMARY KEY,
    tenant_id           BIGINT NOT NULL,
    entity_id           BIGINT NOT NULL,
    asset_id            BIGINT NOT NULL REFERENCES public.t_acc_fixed_asset(asset_id) ON DELETE CASCADE,
    period_year         INT NOT NULL,
    period_month        INT NOT NULL CHECK (period_month BETWEEN 1 AND 12),
    depreciation_date   DATE NOT NULL,
    depreciation_amount NUMERIC(18,2) NOT NULL CHECK (depreciation_amount > 0),
    accum_after         NUMERIC(18,2) NOT NULL DEFAULT 0,
    book_value_after    NUMERIC(18,2) NOT NULL DEFAULT 0,
    journal_id          BIGINT REFERENCES public.t_acc_journal_entry(journal_id),
    status              VARCHAR(20) NOT NULL DEFAULT 'POSTED' CHECK (status IN ('POSTED','REVERSED')),
    created_by          VARCHAR(50) NOT NULL,
    created_at          TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    CONSTRAINT uq_acc_depr_asset_period UNIQUE (asset_id, period_year, period_month)
);

CREATE INDEX IF NOT EXISTS idx_acc_depr_sched_period
    ON public.t_acc_depreciation_schedule (entity_id, period_year, period_month);

-- ============================================================================
-- 4. REVALUASI KURS AKHIR BULAN (UNREALIZED FX REVALUATION — PSAK 221)
-- ============================================================================
CREATE TABLE IF NOT EXISTS public.t_fin_fx_revaluation (
    reval_id            BIGSERIAL PRIMARY KEY,
    reval_no            VARCHAR(40) NOT NULL,
    tenant_id           BIGINT NOT NULL,
    entity_id           BIGINT NOT NULL,
    reval_date          DATE NOT NULL,
    auto_reverse_date   DATE,
    total_gain_base     NUMERIC(18,2) NOT NULL DEFAULT 0,
    total_loss_base     NUMERIC(18,2) NOT NULL DEFAULT 0,
    net_gain_loss_base  NUMERIC(18,2) NOT NULL DEFAULT 0,
    description         TEXT NOT NULL,
    status              VARCHAR(20) NOT NULL DEFAULT 'POSTED' CHECK (status IN ('POSTED','VOIDED')),
    journal_id          BIGINT REFERENCES public.t_acc_journal_entry(journal_id),
    auto_rev_journal_id BIGINT REFERENCES public.t_acc_journal_entry(journal_id),
    void_journal_id     BIGINT REFERENCES public.t_acc_journal_entry(journal_id),
    void_reason         VARCHAR(255),
    created_by          VARCHAR(50) NOT NULL,
    voided_by           VARCHAR(50),
    voided_at           TIMESTAMPTZ,
    created_at          TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    CONSTRAINT uq_fin_fx_reval_no UNIQUE (entity_id, reval_no)
);

CREATE INDEX IF NOT EXISTS idx_fin_fx_reval_entity_date
    ON public.t_fin_fx_revaluation (entity_id, reval_date DESC, reval_id DESC);

CREATE TABLE IF NOT EXISTS public.t_fin_fx_revaluation_line (
    line_id          BIGSERIAL PRIMARY KEY,
    reval_id         BIGINT NOT NULL REFERENCES public.t_fin_fx_revaluation(reval_id) ON DELETE CASCADE,
    source_kind      VARCHAR(20) NOT NULL CHECK (source_kind IN ('CASH_BANK','OPEN_ITEM')),
    open_item_id     BIGINT REFERENCES public.t_acc_open_item(open_item_id),
    account_id       BIGINT NOT NULL REFERENCES public.t_acc_coa(account_id),
    reference_label  VARCHAR(120) NOT NULL,
    partner_type     VARCHAR(20),
    partner_id       VARCHAR(64),
    currency_code    VARCHAR(3) NOT NULL,
    foreign_balance  NUMERIC(18,2) NOT NULL DEFAULT 0,
    carrying_base    NUMERIC(18,2) NOT NULL DEFAULT 0,
    closing_rate     NUMERIC(18,6) NOT NULL CHECK (closing_rate > 0),
    revalued_base    NUMERIC(18,2) NOT NULL DEFAULT 0,
    diff_base        NUMERIC(18,2) NOT NULL DEFAULT 0 -- >0 Gain, <0 Loss
);

CREATE INDEX IF NOT EXISTS idx_fin_fx_reval_line_rid ON public.t_fin_fx_revaluation_line (reval_id);

COMMIT;