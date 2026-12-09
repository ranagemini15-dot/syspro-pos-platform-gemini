ALTER TABLE public.t_discount_rules
  DROP CONSTRAINT IF EXISTS chk_discount_rules_payment_match_mode;

ALTER TABLE public.t_discount_rules
  DROP COLUMN IF EXISTS payment_match_mode,
  DROP COLUMN IF EXISTS excluded_payment_methods,
  DROP COLUMN IF EXISTS allowed_payment_rules;
