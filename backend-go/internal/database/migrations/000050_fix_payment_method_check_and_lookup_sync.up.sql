-- 000050_fix_payment_method_check_and_lookup_sync.up.sql
-- Memastikan constraint t_payment_payment_method_check mencakup seluruh 7 metode kanonik
-- (cash, credit_card, debit_card, ewallet, transfer, qris, deduksi), fk_payment_method ON UPDATE CASCADE,
-- dan menyelaraskan public.t_lookup(category='payment_method') tanpa duplikat huruf besar 'QRIS'.

BEGIN;

-- 1. Pastikan fk_payment_method memakai ON UPDATE CASCADE ON DELETE RESTRICT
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

-- 2. Perbarui CHECK constraint t_payment_payment_method_check agar mendukung qris & deduksi (fix PROD)
ALTER TABLE public.t_payment
    DROP CONSTRAINT IF EXISTS t_payment_payment_method_check;

ALTER TABLE public.t_payment
    ADD CONSTRAINT t_payment_payment_method_check
    CHECK (
        (payment_method)::text = ANY (
            ARRAY[
                'cash'::text,
                'credit_card'::text,
                'debit_card'::text,
                'ewallet'::text,
                'transfer'::text,
                'qris'::text,
                'deduksi'::text
            ]
        )
    );

-- 3. Pastikan semua 7 lookup_code kanonik tersedia di public.t_lookup
INSERT INTO public.t_lookup (category, lookup_code, lookup_value, is_active, created_at, updated_at)
SELECT v.category, v.lookup_code, v.lookup_value, true, NOW(), NOW()
FROM (
    VALUES
        ('payment_method', 'cash',        'Cash Payment'),
        ('payment_method', 'credit_card', 'Credit Card'),
        ('payment_method', 'debit_card',  'Debit Card'),
        ('payment_method', 'ewallet',     'E-Wallet'),
        ('payment_method', 'transfer',    'Bank Transfer'),
        ('payment_method', 'qris',        'QRIS'),
        ('payment_method', 'deduksi',     'Deduksi Gaji')
) AS v(category, lookup_code, lookup_value)
WHERE NOT EXISTS (
    SELECT 1
    FROM public.t_lookup x
    WHERE LOWER(BTRIM(COALESCE(x.lookup_code, ''))) = v.lookup_code
);

-- 4. Jika terdapat baris 'QRIS' (uppercase) sekaligus 'qris' (lowercase), alihkan referensi ke 'qris'
--    lalu nonaktifkan baris duplikat 'QRIS'; jika hanya 'QRIS' yang ada, ubah menjadi 'qris'.
DO $$
DECLARE
    v_upper_id INTEGER;
    v_lower_id INTEGER;
BEGIN
    SELECT lookup_id INTO v_upper_id
    FROM public.t_lookup
    WHERE category = 'payment_method' AND lookup_code = 'QRIS'
    ORDER BY lookup_id ASC
    LIMIT 1;

    SELECT lookup_id INTO v_lower_id
    FROM public.t_lookup
    WHERE category = 'payment_method' AND lookup_code = 'qris'
    ORDER BY lookup_id ASC
    LIMIT 1;

    IF v_upper_id IS NOT NULL AND v_lower_id IS NULL THEN
        UPDATE public.t_lookup
        SET lookup_code = 'qris',
            updated_at  = NOW()
        WHERE lookup_id = v_upper_id;

        UPDATE public.t_penjualan_detail
        SET payment_method = 'qris'
        WHERE payment_method = 'QRIS';
    ELSIF v_upper_id IS NOT NULL AND v_lower_id IS NOT NULL AND v_upper_id <> v_lower_id THEN
        UPDATE public.t_payment
        SET payment_method = 'qris',
            updated_at     = NOW()
        WHERE payment_method = 'QRIS';

        UPDATE public.t_penjualan_detail
        SET payment_method = 'qris'
        WHERE payment_method = 'QRIS';

        UPDATE public.t_penjualan_master
        SET kode_payment = v_lower_id
        WHERE kode_payment = v_upper_id;

        UPDATE public.t_lookup
        SET is_active  = FALSE,
            updated_at = NOW()
        WHERE lookup_id = v_upper_id;
    END IF;
END $$;

COMMIT;
