-- ============================================================================
-- Migration 000079: Normalisasi Data public.t_produk & Klasifikasi Pergerakan Stok
--                   Berbasis Analisa Historis Penjualan (FSN Movement Analysis)
--
-- Tahap 1 — Normalisasi Master Produk (t_produk):
--   1. Bersihkan karakter kontrol (CR/LF/TAB) & spasi ganda/berlebih pada nama,
--      barcode, ISBN, kategori, kode_suplier (tanpa mengubah PK kode_produk yg
--      terikat FK ON UPDATE RESTRICT).
--   2. Standarisasi satuan (13 variasi legacy -> EKS, PCS, PKT, PACK, UNIT).
--   3. Sinkronisasi nama_suplier dari public.t_suplier berdasarkan kode_suplier.
--   4. Koreksi kategori produk merchandise yang keliru masuk Al-Qur'an / Buku.
--   5. Normalisasi hpp/harga/diskon NULL -> 0, status_aktif -> 'Y'/'N',
--      dan paket_produk -> 'Y'/'N'.
--
-- Tahap 2 — Klasifikasi Pergerakan Stok (stock_classification):
--   Analisa berbasis historis penjualan valid (t_penjualan_master status='N' +
--   t_penjualan_detail) menggunakan kombinasi velocity 180 hari, 365 hari,
--   konsistensi bulan aktif, recency, dan atribut produk:
--   - LIMITED_EDITION : Produk edisi terbatas / eksklusif / signature / seasonal Ramadhan.
--   - NEW_ARRIVAL     : Produk rilis baru 2026 (PT3026*) dengan first_sold <= 90 hari atau baru masuk.
--   - FAST_MOVING     : Top movers (qty_180d >= 25, atau qty_180d >= 15 & tx_180d >= 8,
--                       atau qty_365d >= 40 & bulan aktif >= 5 & qty_180d >= 5).
--   - REGULAR         : Penjualan stabil/normal (qty_180d >= 4, atau tx_180d >= 3,
--                       atau qty_365d >= 8, atau bulan aktif >= 4).
--   - SLOW_MOVING     : Pernah terjual (all-time > 0) tapi sangat jarang / dorman.
--   - DEAD_STOCK      : 0 penjualan sepanjang seluruh periode historis.
--
-- 100% idempotent & aman dijalankan ulang untuk rekalibrasi berkala.
-- ============================================================================
BEGIN;

-- 1. Bersihkan spasi berlebih & karakter kontrol pada kolom non-PK t_produk
UPDATE public.t_produk
SET nama_produk  = BTRIM(REGEXP_REPLACE(REGEXP_REPLACE(COALESCE(nama_produk, ''), E'[\\r\\n\\t]+', ' ', 'g'), ' {2,}', ' ', 'g')),
    kode_barcode = NULLIF(BTRIM(REGEXP_REPLACE(COALESCE(kode_barcode, ''), E'[\\r\\n\\t\\s]+', '', 'g')), ''),
    kode_isbn    = NULLIF(BTRIM(REGEXP_REPLACE(COALESCE(kode_isbn, ''), E'[\\r\\n\\t]+', '', 'g')), ''),
    kode_suplier = NULLIF(UPPER(BTRIM(COALESCE(kode_suplier, ''))), ''),
    category     = NULLIF(BTRIM(REGEXP_REPLACE(COALESCE(category, ''), ' {2,}', ' ', 'g')), ''),
    hpp          = COALESCE(hpp, 0),
    harga        = COALESCE(harga, 0),
    diskon       = COALESCE(diskon, 0),
    status_aktif = CASE WHEN UPPER(BTRIM(COALESCE(status_aktif, 'Y'))) = 'N' THEN 'N' ELSE 'Y' END;

-- 2. Standarisasi kolom satuan menjadi kode baku UPPERCASE
UPDATE public.t_produk
SET satuan = CASE LOWER(BTRIM(COALESCE(satuan, '')))
    WHEN 'eks'   THEN 'EKS'
    WHEN 'pcs'   THEN 'PCS'
    WHEN 'pkt'   THEN 'PKT'
    WHEN 'paket' THEN 'PKT'
    WHEN 'pack'  THEN 'PACK'
    WHEN 'unt1'  THEN 'UNIT'
    WHEN 'unit'  THEN 'UNIT'
    WHEN ''      THEN 'PCS'
    ELSE UPPER(BTRIM(satuan))
END;

-- 3. Sinkronisasi nama_suplier dari master public.t_suplier berdasarkan kode_suplier
UPDATE public.t_produk p
SET nama_suplier = BTRIM(s.nama_suplier)
FROM public.t_suplier s
WHERE UPPER(BTRIM(COALESCE(p.kode_suplier, ''))) = UPPER(BTRIM(s.kode_suplier))
  AND NULLIF(BTRIM(COALESCE(s.nama_suplier, '')), '') IS NOT NULL
  AND COALESCE(BTRIM(p.nama_suplier), '') IS DISTINCT FROM BTRIM(s.nama_suplier);

-- 4. Koreksi kategori produk Merchandise & Perlengkapan yang salah masuk kategori Al-Qur'an / Buku
UPDATE public.t_produk
SET category = 'Merchandise & Perlengkapan'
WHERE BTRIM(kode_produk) IN (
    'Merchandise02',  -- Sticker Wisata Quran / Syaamil
    'Merchandise03',  -- Kipas Wisata Quran
    'Merchandise04',  -- Magnet Wisata Quran
    'PT59300000954',  -- Tas Ransel
    'PT98300003477',  -- Tas Quran MyFA
    'PT99800003998',  -- Boneka Ayu dan Gagah
    'PT99800004402',  -- Boneka Syaamil
    'PT99800004702'   -- Boneka Tangan "Hand Puppet" - BBM RIKO
)
  AND COALESCE(category, '') <> 'Merchandise & Perlengkapan';

-- 5. Normalisasi flag paket_produk ('Y' untuk bundling/t_paket, 'N' untuk lainnya)
UPDATE public.t_produk p
SET paket_produk = CASE
    WHEN COALESCE(p.category, '') = 'Paket Bundling'
      OR EXISTS (SELECT 1 FROM public.t_paket pm WHERE pm.kode_paket = p.kode_produk)
    THEN 'Y'
    ELSE 'N'
END
WHERE NULLIF(BTRIM(COALESCE(p.paket_produk, '')), '') IS NULL
   OR UPPER(BTRIM(p.paket_produk)) NOT IN ('Y', 'N');

-- 6. Klasifikasi Pergerakan Stok (stock_classification) dari Analisa Historis Penjualan
WITH maxd AS (
    SELECT COALESCE(MAX(COALESCE(tanggal, waktu::date)), CURRENT_DATE) AS max_tgl
    FROM public.t_penjualan_master
    WHERE UPPER(COALESCE(status, 'N')) = 'N'
),
sales AS (
    SELECT
        d.kode_produk,
        SUM(COALESCE(d.jumlah, 0)) AS total_qty,
        COUNT(DISTINCT m.kode_penjualan) AS total_tx,
        COUNT(DISTINCT DATE_TRUNC('month', COALESCE(m.tanggal, m.waktu::date))) AS active_months,
        SUM(CASE
            WHEN COALESCE(m.tanggal, m.waktu::date) >= (SELECT max_tgl FROM maxd) - INTERVAL '180 days'
            THEN COALESCE(d.jumlah, 0) ELSE 0
        END) AS qty_180d,
        COUNT(DISTINCT CASE
            WHEN COALESCE(m.tanggal, m.waktu::date) >= (SELECT max_tgl FROM maxd) - INTERVAL '180 days'
            THEN m.kode_penjualan
        END) AS tx_180d,
        SUM(CASE
            WHEN COALESCE(m.tanggal, m.waktu::date) >= (SELECT max_tgl FROM maxd) - INTERVAL '365 days'
            THEN COALESCE(d.jumlah, 0) ELSE 0
        END) AS qty_365d,
        MIN(COALESCE(m.tanggal, m.waktu::date)) AS first_sold,
        MAX(COALESCE(m.tanggal, m.waktu::date)) AS last_sold
    FROM public.t_penjualan_detail d
    INNER JOIN public.t_penjualan_master m
        ON m.kode_penjualan = d.kode_penjualan
    WHERE UPPER(COALESCE(m.status, 'N')) = 'N'
    GROUP BY d.kode_produk
),
computed AS (
    SELECT
        p.kode_produk,
        CASE
            -- 1. Edisi Terbatas / Eksklusif / Signature / Seasonal Ramadhan
            WHEN p.nama_produk ~* '(limited|edisi terbatas|eksklusif|exclusive|exlusive|special edition|signature|ramadhan|ramadan)'
                THEN 'LIMITED_EDITION'
            -- 2. Produk Rilis Baru 2026 (PT3026*) yang baru mulai terjual <= 90 hari terakhir atau baru masuk
            WHEN p.kode_produk LIKE 'PT3026%'
             AND (s.first_sold IS NULL OR s.first_sold >= (SELECT max_tgl FROM maxd) - INTERVAL '90 days')
                THEN 'NEW_ARRIVAL'
            -- 3. Fast Moving (Top Movers — kontributor utama volume & omzet)
            WHEN COALESCE(s.qty_180d, 0) >= 25
              OR (COALESCE(s.qty_180d, 0) >= 15 AND COALESCE(s.tx_180d, 0) >= 8)
              OR (COALESCE(s.qty_365d, 0) >= 40 AND COALESCE(s.active_months, 0) >= 5 AND COALESCE(s.qty_180d, 0) >= 5)
                THEN 'FAST_MOVING'
            -- 4. Regular (Perputaran normal/stabil — eligible Diskon Karyawan 40%/30%)
            WHEN COALESCE(s.qty_180d, 0) >= 4
              OR COALESCE(s.tx_180d, 0) >= 3
              OR COALESCE(s.qty_365d, 0) >= 8
              OR COALESCE(s.active_months, 0) >= 4
                THEN 'REGULAR'
            -- 5. Slow Moving (Pernah terjual tapi sangat jarang / dorman > 180 hari)
            WHEN COALESCE(s.total_qty, 0) > 0
                THEN 'SLOW_MOVING'
            -- 6. Dead Stock (0 penjualan sepanjang historis)
            ELSE 'DEAD_STOCK'
        END AS next_classification
    FROM public.t_produk p
    LEFT JOIN sales s ON s.kode_produk = p.kode_produk
)
UPDATE public.t_produk p
SET stock_classification = c.next_classification,
    updated_at           = NOW()
FROM computed c
WHERE p.kode_produk = c.kode_produk
  AND COALESCE(p.stock_classification, '') IS DISTINCT FROM c.next_classification;

COMMIT;
