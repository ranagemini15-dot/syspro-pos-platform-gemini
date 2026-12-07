-- Rollback Migration 000079: kembalikan stock_classification semua produk ke default REGULAR.
-- (Normalisasi teks/satuan/nama_suplier/hpp bersifat data hygiene non-destruktif.)
BEGIN;

UPDATE public.t_produk
SET stock_classification = 'REGULAR',
    updated_at           = NOW();

COMMIT;
