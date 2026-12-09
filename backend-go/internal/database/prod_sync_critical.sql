-- prod_sync_critical.sql
-- Sinkronisasi idempoten skema kritis POS (Checkout, Complimentary, Cash Rounding, Shift ERP, Goods Issue)
BEGIN;

-- 1. Master Penjualan: Pembulatan tunai, copy struk, & snapshot komisi PIC
ALTER TABLE public.t_penjualan_master
  ADD COLUMN IF NOT EXISTS rounding_amount        NUMERIC(15,2) NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS reprint_count          INTEGER NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS last_reprint_at        TIMESTAMP WITH TIME ZONE,
  ADD COLUMN IF NOT EXISTS last_reprint_by        VARCHAR(64),
  ADD COLUMN IF NOT EXISTS pic_own_supplier_omzet NUMERIC(18,2) NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS pic_non_supplier_omzet NUMERIC(18,2) NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS pic_commission_pct     NUMERIC(5,2)  NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS pic_commission_amount  NUMERIC(18,2) NOT NULL DEFAULT 0;

-- 2. Detail Penjualan: 6 kolom Complimentary & HPP Snapshot
ALTER TABLE public.t_penjualan_detail
  ADD COLUMN IF NOT EXISTS is_complimentary          BOOLEAN NOT NULL DEFAULT FALSE,
  ADD COLUMN IF NOT EXISTS complimentary_reason      VARCHAR(40),
  ADD COLUMN IF NOT EXISTS cost_bearer               VARCHAR(20),
  ADD COLUMN IF NOT EXISTS complimentary_approved_by VARCHAR(64),
  ADD COLUMN IF NOT EXISTS complimentary_note        TEXT,
  ADD COLUMN IF NOT EXISTS hpp_snapshot              NUMERIC(18,2) NOT NULL DEFAULT 0;

-- 3. Constraint metode pembayaran (NOT VALID agar tidak gagal pada data historis lama)
ALTER TABLE public.t_penjualan_detail
  DROP CONSTRAINT IF EXISTS t_penjualan_detail_payment_method_check;

ALTER TABLE public.t_penjualan_detail
  ADD CONSTRAINT t_penjualan_detail_payment_method_check
  CHECK (
    payment_method IS NULL
    OR LOWER(BTRIM(payment_method::text)) = ANY (
      ARRAY['cash', 'credit_card', 'debit_card', 'ewallet', 'transfer', 'qris', 'deduksi']::text[]
    )
  ) NOT VALID;

-- 4. Normalisasi kode QRIS huruf kecil pada t_lookup
UPDATE public.t_lookup
SET lookup_code = 'qris', updated_at = NOW()
WHERE category = 'payment_method' AND lookup_code = 'QRIS';

-- 5. Shift ERP & Arus Kas (000039 & 000040)
ALTER TABLE public.t_sesi_kasir
  ADD COLUMN IF NOT EXISTS opening_denominations   JSONB,
  ADD COLUMN IF NOT EXISTS closing_denominations   JSONB,
  ADD COLUMN IF NOT EXISTS variance_reason         TEXT,
  ADD COLUMN IF NOT EXISTS verified_by             VARCHAR(64),
  ADD COLUMN IF NOT EXISTS verified_at             TIMESTAMP WITH TIME ZONE,
  ADD COLUMN IF NOT EXISTS retained_float          NUMERIC(15,2) NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS cash_to_deposit         NUMERIC(15,2) NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS blind_closing_used      BOOLEAN NOT NULL DEFAULT FALSE,
  ADD COLUMN IF NOT EXISTS non_cash_reconciliation JSONB,
  ADD COLUMN IF NOT EXISTS non_cash_variance_total NUMERIC(15,2) NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS is_force_closed         BOOLEAN NOT NULL DEFAULT FALSE,
  ADD COLUMN IF NOT EXISTS force_closed_by         VARCHAR(64),
  ADD COLUMN IF NOT EXISTS force_close_reason      TEXT;

ALTER TABLE public.t_arus_kas
  ADD COLUMN IF NOT EXISTS is_safe_drop BOOLEAN NOT NULL DEFAULT FALSE,
  ADD COLUMN IF NOT EXISTS verified_by  VARCHAR(64),
  ADD COLUMN IF NOT EXISTS verified_at  TIMESTAMP WITH TIME ZONE;

CREATE TABLE IF NOT EXISTS public.t_store_eod_closings (
  eod_id                  BIGSERIAL PRIMARY KEY,
  tenant_id               BIGINT,
  kode_cabang             VARCHAR(50) NOT NULL,
  business_date           DATE NOT NULL,
  total_shifts            INTEGER NOT NULL DEFAULT 0,
  total_gross_sales       NUMERIC(15,2) NOT NULL DEFAULT 0,
  total_cash_sales        NUMERIC(15,2) NOT NULL DEFAULT 0,
  total_non_cash_sales    NUMERIC(15,2) NOT NULL DEFAULT 0,
  total_safe_drop         NUMERIC(15,2) NOT NULL DEFAULT 0,
  total_cash_to_deposit   NUMERIC(15,2) NOT NULL DEFAULT 0,
  total_retained_float    NUMERIC(15,2) NOT NULL DEFAULT 0,
  total_cash_variance     NUMERIC(15,2) NOT NULL DEFAULT 0,
  total_non_cash_variance NUMERIC(15,2) NOT NULL DEFAULT 0,
  payment_summary         JSONB,
  notes                   TEXT,
  closed_by               VARCHAR(64) NOT NULL,
  closed_at               TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT NOW(),
  status                  VARCHAR(20) NOT NULL DEFAULT 'LOCKED'
);

-- 6. Pastikan aturan Diskon Karyawan level item selalu Priority = 1 & is_stackable = FALSE (Best-Price)
UPDATE public.t_discount_rules
SET
  priority         = 1,
  is_stackable     = FALSE,
  is_employee_only = TRUE,
  updated_by       = 'auto_migrate',
  updated_at       = NOW()
WHERE (
    COALESCE(is_employee_only, false) = true
    OR LOWER(BTRIM(COALESCE(customer_group, ''))) IN ('employee', 'karyawan')
  )
  AND LOWER(BTRIM(COALESCE(applies_to, 'all'))) <> 'invoice'
  AND (
    COALESCE(priority, 0) <> 1
    OR COALESCE(is_stackable, true) <> false
    OR COALESCE(is_employee_only, false) <> true
  );

COMMIT;