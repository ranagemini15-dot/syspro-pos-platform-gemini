-- 000049_fix_qris_lookup_code_case.down.sql
BEGIN;
UPDATE public.t_lookup
SET lookup_code = 'QRIS',
    updated_at  = NOW()
WHERE category = 'payment_method'
  AND lookup_code = 'qris'
  AND NOT EXISTS (
      SELECT 1 FROM public.t_lookup WHERE lookup_code = 'QRIS'
  );
COMMIT;