ALTER TABLE public.t_discount_rules
  ADD COLUMN IF NOT EXISTS allowed_payment_rules JSONB NOT NULL DEFAULT '[]'::jsonb,
  ADD COLUMN IF NOT EXISTS excluded_payment_methods JSONB NOT NULL DEFAULT '[]'::jsonb,
  ADD COLUMN IF NOT EXISTS payment_match_mode VARCHAR(20) NOT NULL DEFAULT 'FULL';

COMMENT ON COLUMN public.t_discount_rules.allowed_payment_rules IS
  'Daftar syarat metode+bank (OR antar item, AND antara method & bank_codes). Contoh: [{"method":"credit_card","bank_codes":["CIMB"]},{"method":"debit_card","bank_codes":["BCA"]},{"method":"qris","bank_codes":[]}]';
COMMENT ON COLUMN public.t_discount_rules.excluded_payment_methods IS
  'Daftar metode pembayaran yang dilarang menerima aturan ini, mis. ["deduksi"].';
COMMENT ON COLUMN public.t_discount_rules.payment_match_mode IS
  'Mode validasi split payment: FULL (100% nominal pembayaran wajib memenuhi syarat) atau PROPORTIONAL.';

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1
    FROM pg_constraint
    WHERE conname = 'chk_discount_rules_payment_match_mode'
      AND conrelid = 'public.t_discount_rules'::regclass
  ) THEN
    ALTER TABLE public.t_discount_rules
      ADD CONSTRAINT chk_discount_rules_payment_match_mode
      CHECK (UPPER(payment_match_mode) IN ('FULL', 'PROPORTIONAL'));
  END IF;
END $$;
