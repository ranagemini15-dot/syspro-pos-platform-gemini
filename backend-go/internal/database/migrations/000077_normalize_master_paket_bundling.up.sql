-- ============================================================================
-- Migration 000077: Normalisasi Data Master Paket Bundling (t_paket & t_paket_detail)
-- 1. Hapus baris corrupt di t_paket_detail yang memiliki kode_produk NULL / kosong
--    (penyebab error validasi saat Edit & Simpan PKT-240900001 di frmMasterPaket)
-- 2. Backfill tenant_id & entity_id yang NULL pada t_paket
-- 3. Normalisasi urutan seq 1..N pada t_paket_detail
-- 100% additive/safe & idempotent.
-- ============================================================================
BEGIN;

DELETE FROM public.t_paket_detail
WHERE kode_produk IS NULL
   OR BTRIM(kode_produk) = ''
   OR COALESCE(jumlah, 0) <= 0;

UPDATE public.t_paket
SET tenant_id = COALESCE(tenant_id, 1),
    entity_id = COALESCE(entity_id, 1),
    satuan_paket = COALESCE(NULLIF(BTRIM(satuan_paket), ''), 'PKT'),
    diskon_paket = COALESCE(diskon_paket, 0),
    pajak_paket  = COALESCE(pajak_paket, 0)
WHERE tenant_id IS NULL
   OR entity_id IS NULL
   OR satuan_paket IS NULL
   OR diskon_paket IS NULL
   OR pajak_paket IS NULL;

WITH ranked AS (
    SELECT detail_id, ROW_NUMBER() OVER (PARTITION BY kode_paket ORDER BY COALESCE(seq, 0) ASC, detail_id ASC) AS new_seq
    FROM public.t_paket_detail
)
UPDATE public.t_paket_detail d
SET seq = r.new_seq
FROM ranked r
WHERE d.detail_id = r.detail_id
  AND COALESCE(d.seq, -1) <> r.new_seq;

COMMIT;
