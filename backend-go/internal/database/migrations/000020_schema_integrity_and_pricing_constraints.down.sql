BEGIN;

ALTER TABLE public.t_discount_rules
  ADD COLUMN IF NOT EXISTS promotion_id INTEGER;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conrelid = 'public.t_promotion_benefits'::regclass
      AND conname = 't_promotion_benefits_promotion_fk'
  ) THEN
    ALTER TABLE public.t_promotion_benefits
      ADD CONSTRAINT t_promotion_benefits_promotion_fk
      FOREIGN KEY (promotion_id) REFERENCES public.t_promotion(promotion_id)
      ON UPDATE CASCADE ON DELETE CASCADE;
  END IF;
END $$;

ALTER TABLE public.t_event_promotion
  DROP CONSTRAINT IF EXISTS uq_event_promotion_pair;

ALTER TABLE public.t_user_scope
  DROP CONSTRAINT IF EXISTS t_user_scope_pkey;

ALTER TABLE public.t_sesi_kasir
  DROP CONSTRAINT IF EXISTS t_sesi_kasir_pkey;

COMMIT;
