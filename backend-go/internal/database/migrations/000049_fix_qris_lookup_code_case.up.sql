-- 000049_fix_qris_lookup_code_case.up.sql
-- Menyeragamkan lookup_code 'QRIS' -> 'qris' (lookup_id = 27) agar lolos FK fk_payment_method (case-sensitive).

BEGIN;

-- 1. Pastikan fk_payment_method memakai ON UPDATE CASCADE agar baris lama di t_payment ikut terbarui aman
DO $$
DECLARE
    v_confupdtype "char";
BEGIN
    SELECT confupdtype INTO v_confupdtype
    FROM pg_constraint
    WHERE conrelid = 'public.t_payment'::regclass
      AND conname = 'fk_payment_method';

    IF FOUND AND v_confupdtype <> 'c' THEN
        ALTER TABLE public.t_payment DROP CONSTRAINT fk_payment_method;
        ALTER TABLE public.t_payment
            ADD CONSTRAINT fk_payment_method
            FOREIGN KEY (payment_method)
            REFERENCES public.t_lookup(lookup_code)
            ON UPDATE CASCADE ON DELETE RESTRICT;
    END IF;
END $$;

-- 2. Ubah 'QRIS' -> 'qris' pada baris lookup_id = 27 (tanpa menghapus ID-nya)
UPDATE public.t_lookup
SET lookup_code = 'qris',
    updated_at  = NOW()
WHERE category = 'payment_method'
  AND lookup_code = 'QRIS'
  AND NOT EXISTS (
      SELECT 1 FROM public.t_lookup WHERE lookup_code = 'qris'
  );

-- 3. Seragamkan baris lama di t_penjualan_detail bila ada yang tersimpan 'QRIS'
UPDATE public.t_penjualan_detail
SET payment_method = 'qris'
WHERE payment_method = 'QRIS';

COMMIT;