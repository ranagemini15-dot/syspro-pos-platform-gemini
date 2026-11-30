-- 000004_enable_deduksi_and_qris_payment.up.sql
-- Additive, idempotent migration to support dynamic t_pay_methode (including Deduksi / Potong Gaji & QRIS)
-- in public.t_payment and public.t_penjualan_detail without breaking any legacy data.

-- 1. Expand payment_method CHECK constraint on public.t_payment to allow 'deduksi' and 'qris'
ALTER TABLE public.t_payment
    DROP CONSTRAINT IF EXISTS t_payment_payment_method_check;

ALTER TABLE public.t_payment
    ADD CONSTRAINT t_payment_payment_method_check
    CHECK ((payment_method)::text = ANY (ARRAY[
        'cash'::text,
        'credit_card'::text,
        'debit_card'::text,
        'ewallet'::text,
        'transfer'::text,
        'qris'::text,
        'deduksi'::text
    ]));

-- 2. Expand payment_method CHECK constraint on public.t_penjualan_detail to allow 'deduksi' and 'qris'
ALTER TABLE public.t_penjualan_detail
    DROP CONSTRAINT IF EXISTS t_penjualan_detail_payment_method_check;

ALTER TABLE public.t_penjualan_detail
    ADD CONSTRAINT t_penjualan_detail_payment_method_check
    CHECK ((payment_method)::text = ANY (ARRAY[
        'cash'::text,
        'credit_card'::text,
        'debit_card'::text,
        'ewallet'::text,
        'transfer'::text,
        'qris'::text,
        'deduksi'::text
    ]));

-- 3. Ensure QRIS exists in public.t_pay_methode alongside Cash, Credit, Debit, Deduksi, Transfer
--    so administrators can dynamically toggle every payment method via payment_active ('Y'/'N').
INSERT INTO public.t_pay_methode (
    id_payment,
    kode_payment,
    nama_payment,
    cash_payment,
    tax_status_payment,
    tax_type_payment,
    payment_active,
    kategory_payment
)
SELECT
    COALESCE((SELECT MAX(id_payment) FROM public.t_pay_methode), 0) + 1,
    '06',
    'QRIS',
    'N',
    'Y',
    'E',
    'Y',
    'QRIS'
WHERE NOT EXISTS (
    SELECT 1 FROM public.t_pay_methode WHERE LOWER(BTRIM(COALESCE(nama_payment, ''))) = 'qris'
);

-- 4. Ensure Deduksi exists in public.t_pay_methode (if not already present)
INSERT INTO public.t_pay_methode (
    id_payment,
    kode_payment,
    nama_payment,
    cash_payment,
    tax_status_payment,
    tax_type_payment,
    payment_active,
    kategory_payment
)
SELECT
    COALESCE((SELECT MAX(id_payment) FROM public.t_pay_methode), 0) + 1,
    '04',
    'Deduksi',
    'N',
    'Y',
    'E',
    'Y',
    'OTHER'
WHERE NOT EXISTS (
    SELECT 1 FROM public.t_pay_methode WHERE LOWER(BTRIM(COALESCE(nama_payment, ''))) LIKE '%deduksi%'
);
