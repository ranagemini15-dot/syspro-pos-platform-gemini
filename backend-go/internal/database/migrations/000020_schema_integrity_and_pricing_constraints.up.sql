BEGIN;

-- 1. Ensure PRIMARY KEY on public.t_sesi_kasir (id_sesi)
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conrelid = 'public.t_sesi_kasir'::regclass AND contype = 'p'
  ) THEN
    ALTER TABLE public.t_sesi_kasir
      ADD CONSTRAINT t_sesi_kasir_pkey PRIMARY KEY (id_sesi);
  END IF;
END $$;

-- 2. Ensure PRIMARY KEY on public.t_user_scope (scope_id)
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conrelid = 'public.t_user_scope'::regclass AND contype = 'p'
  ) THEN
    ALTER TABLE public.t_user_scope
      ADD CONSTRAINT t_user_scope_pkey PRIMARY KEY (scope_id);
  END IF;
END $$;

-- 3. Ensure UNIQUE (event_id, promotion_id) on public.t_event_promotion (README §5B)
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conrelid = 'public.t_event_promotion'::regclass
      AND conname = 'uq_event_promotion_pair'
  ) THEN
    ALTER TABLE public.t_event_promotion
      ADD CONSTRAINT uq_event_promotion_pair UNIQUE (event_id, promotion_id);
  END IF;
END $$;

-- 4. Remove duplicate Foreign Key on public.t_promotion_benefits (keep fk_promo_benefits_promo)
ALTER TABLE public.t_promotion_benefits
  DROP CONSTRAINT IF EXISTS t_promotion_benefits_promotion_fk;

-- 5. Remove unused legacy promotion_id column from public.t_discount_rules (README §5B)
--    only when no active promotion link remains unmigrated to t_promotion_benefits.
DO $$
DECLARE
  has_col boolean;
BEGIN
  SELECT EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = 'public'
      AND table_name = 't_discount_rules'
      AND column_name = 'promotion_id'
  ) INTO has_col;

  IF has_col THEN
    ALTER TABLE public.t_discount_rules DROP COLUMN promotion_id;
  END IF;
END $$;

COMMIT;
