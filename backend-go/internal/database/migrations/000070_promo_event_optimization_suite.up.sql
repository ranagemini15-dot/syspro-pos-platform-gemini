BEGIN;

-- =============================================================================
-- Migration 000070: Promo, Discount & Event Optimization Suite
-- 1. Kuota penukaran, anggaran subsidi, proteksi margin HPP & multi-outlet pada t_discount_rules
-- 2. Status DP / Pelunasan paket kunjungan pada t_event
-- 3. Batch Voucher Unik / Single-Use (public.t_promo_voucher)
-- =============================================================================

-- 1. Additive columns on public.t_discount_rules
ALTER TABLE public.t_discount_rules
  ADD COLUMN IF NOT EXISTS max_total_redemptions INTEGER,
  ADD COLUMN IF NOT EXISTS used_redemptions INTEGER NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS max_per_customer INTEGER,
  ADD COLUMN IF NOT EXISTS max_budget_amount NUMERIC(15,2),
  ADD COLUMN IF NOT EXISTS used_budget_amount NUMERIC(15,2) NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS min_margin_pct NUMERIC(6,2),
  ADD COLUMN IF NOT EXISTS outlet_codes JSONB NOT NULL DEFAULT '[]'::jsonb;

-- 2. Additive payment/DP columns on public.t_event
ALTER TABLE public.t_event
  ADD COLUMN IF NOT EXISTS payment_status VARCHAR(30) NOT NULL DEFAULT 'UNPAID',
  ADD COLUMN IF NOT EXISTS dp_amount NUMERIC(15,2) NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS paid_amount NUMERIC(15,2) NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS payment_notes TEXT;

-- 3. Unique / Single-Use Batch Voucher Table
CREATE TABLE IF NOT EXISTS public.t_promo_voucher (
  voucher_id          BIGSERIAL PRIMARY KEY,
  tenant_id           BIGINT NOT NULL DEFAULT 1,
  voucher_code        VARCHAR(60) NOT NULL UNIQUE,
  batch_code          VARCHAR(40) NOT NULL,
  batch_name          VARCHAR(150) NOT NULL DEFAULT '',
  discount_id         BIGINT REFERENCES public.t_discount_rules(discount_id) ON DELETE SET NULL,
  promotion_id        BIGINT REFERENCES public.t_promotion(promotion_id) ON DELETE SET NULL,
  event_id            BIGINT REFERENCES public.t_event(event_id) ON DELETE SET NULL,
  discount_type       VARCHAR(20) NOT NULL DEFAULT 'percentage',
  discount_value      NUMERIC(15,2) NOT NULL DEFAULT 0,
  max_discount_amount NUMERIC(15,2) NOT NULL DEFAULT 0,
  min_purchase_amount NUMERIC(15,2) NOT NULL DEFAULT 0,
  max_uses            INTEGER NOT NULL DEFAULT 1,
  used_count          INTEGER NOT NULL DEFAULT 0,
  expires_at          TIMESTAMPTZ,
  recipient_name      VARCHAR(150),
  status              VARCHAR(20) NOT NULL DEFAULT 'ACTIVE',
  redeemed_at         TIMESTAMPTZ,
  redeemed_by         VARCHAR(60),
  redeemed_invoice    VARCHAR(60),
  created_by          VARCHAR(50),
  created_at          TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at          TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_t_promo_voucher_tenant_status
  ON public.t_promo_voucher (tenant_id, status);
CREATE INDEX IF NOT EXISTS idx_t_promo_voucher_batch
  ON public.t_promo_voucher (batch_code);
CREATE INDEX IF NOT EXISTS idx_t_promo_voucher_event
  ON public.t_promo_voucher (event_id) WHERE event_id IS NOT NULL;

COMMIT;
