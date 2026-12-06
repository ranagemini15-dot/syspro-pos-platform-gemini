BEGIN;

DROP INDEX IF EXISTS public.idx_t_promo_voucher_event;
DROP INDEX IF EXISTS public.idx_t_promo_voucher_batch;
DROP INDEX IF EXISTS public.idx_t_promo_voucher_tenant_status;
DROP TABLE IF EXISTS public.t_promo_voucher;

ALTER TABLE public.t_event
  DROP COLUMN IF EXISTS payment_notes,
  DROP COLUMN IF EXISTS paid_amount,
  DROP COLUMN IF EXISTS dp_amount,
  DROP COLUMN IF EXISTS payment_status;

ALTER TABLE public.t_discount_rules
  DROP COLUMN IF EXISTS outlet_codes,
  DROP COLUMN IF EXISTS min_margin_pct,
  DROP COLUMN IF EXISTS used_budget_amount,
  DROP COLUMN IF EXISTS max_budget_amount,
  DROP COLUMN IF EXISTS max_per_customer,
  DROP COLUMN IF EXISTS used_redemptions,
  DROP COLUMN IF EXISTS max_total_redemptions;

COMMIT;
