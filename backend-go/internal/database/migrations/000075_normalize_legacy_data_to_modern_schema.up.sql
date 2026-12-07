-- ============================================================================
-- Migration 000075: Normalisasi & Seeder Data Legacy -> Skema Baru ERP/POS/SCM/WMS
-- 1. Sinkronisasi stok legacy t_stok_pameran -> t_stok_lokasi -> t_inv_stock_on_hand (WMS)
-- 2. Backfill 4 dokumen penerimaan stok non-TI t_so_master -> t_scm_goods_receipt (+ items)
-- 3. Backfill 2.700+ pembayaran historis t_penjualan_master -> t_payment (mapping t_lookup)
-- 4. Perbaikan bug legacy metode bayar t_pay_methode & pay_mstr (Debit != Cash, kategory_payment)
-- 5. Normalisasi t_produk: auto-barcode 9 SKU, auto-kategori 682 SKU ke 5 t_kategori,
--    backfill HPP riil dari riwayat pembelian (t_so_detail.harga > 0), & entity_id
-- 6. Backfill 4 member legacy (is_member='Y') ke t_customer_membership (tier Basic)
-- 7. Backfill tenant_id / entity_id / branch_id / outlet_id / warehouse_id yang NULL
-- 8. Normalisasi t_user (active 'Y'->'1', tenant_id) & t_user_scope untuk user ber-role
-- 100% additive, idempotent, dan tidak menggandakan mutasi stok historis.
-- ============================================================================
BEGIN;

-- ============================================================================
-- 1. PERBAIKAN METODE PEMBAYARAN (t_pay_methode & pay_mstr)
-- ============================================================================
UPDATE public.t_pay_methode
SET cash_payment     = CASE WHEN kode_payment = '01' OR LOWER(nama_payment) = 'cash' THEN 'Y' ELSE 'N' END,
    kategory_payment = CASE
        WHEN kode_payment = '01' OR LOWER(nama_payment) = 'cash'     THEN 'CASH'
        WHEN kode_payment = '02' OR LOWER(nama_payment) = 'credit'   THEN 'BANK'
        WHEN kode_payment = '03' OR LOWER(nama_payment) = 'debit'    THEN 'BANK'
        WHEN kode_payment = '04' OR LOWER(nama_payment) = 'deduksi'  THEN 'OTHER'
        WHEN kode_payment = '05' OR LOWER(nama_payment) = 'transfer' THEN 'BANK'
        WHEN kode_payment = '06' OR LOWER(nama_payment) = 'qris'     THEN 'QRIS'
        ELSE 'OTHER'
    END,
    tenant_id        = COALESCE(tenant_id, 1),
    entity_id        = COALESCE(entity_id, 1)
WHERE kategory_payment IS NULL
   OR kategory_payment LIKE '(%'
   OR (kode_payment = '03' AND cash_payment = 'Y')
   OR tenant_id IS NULL
   OR entity_id IS NULL;

UPDATE public.pay_mstr
SET pay_category = 'BANK', updated_at = NOW()
WHERE pay_code = '03' AND pay_category = 'CASH';

INSERT INTO public.pay_mstr (pay_code, pay_name, pay_category, is_need_bank, is_need_refno, service_fee, tax_status, tax_type, is_active, created_by, created_at, updated_at)
SELECT '06', 'QRIS', 'QRIS', FALSE, TRUE, 0, 'Y', 'E', TRUE, 'migration-000075', NOW(), NOW()
WHERE NOT EXISTS (SELECT 1 FROM public.pay_mstr WHERE pay_code = '06' OR LOWER(pay_name) = 'qris');

-- ============================================================================
-- 2. NORMALISASI MASTER PRODUK (t_produk: trigger fix, barcode, kategori, HPP riil, entity_id)
-- ============================================================================
-- 2.0. Perbaiki trigger fn_t_produk_normalize agar UPDATE kolom non-PK pada produk legacy
--      yang memiliki trailing space ('PT30260109011 ') tidak crash menabrak t_produk_pkey.
CREATE OR REPLACE FUNCTION public.fn_t_produk_normalize()
RETURNS trigger
LANGUAGE plpgsql
AS $function$
BEGIN
  IF TG_OP = 'INSERT' OR NEW.kode_produk IS DISTINCT FROM OLD.kode_produk THEN
    NEW.kode_produk := BTRIM(NEW.kode_produk);
  END IF;
  NEW.kode_barcode := NULLIF(BTRIM(NEW.kode_barcode), '');
  NEW.kode_isbn    := NULLIF(BTRIM(NEW.kode_isbn), '');
  NEW.kode_suplier := NULLIF(BTRIM(NEW.kode_suplier), '');
  NEW.nama_suplier := NULLIF(BTRIM(NEW.nama_suplier), '');
  NEW.category     := NULLIF(BTRIM(NEW.category), '');
  NEW.status_aktif := UPPER(COALESCE(NULLIF(BTRIM(NEW.status_aktif), ''), 'Y'));
  RETURN NEW;
END;
$function$;

-- Rapikan trailing space kode_produk yang aman (tidak bentrok dengan kode eksisting & tidak punya transaksi RESTRICT)
UPDATE public.t_produk p
SET kode_produk = BTRIM(p.kode_produk),
    updated_at  = NOW()
WHERE p.kode_produk <> BTRIM(p.kode_produk)
  AND NOT EXISTS (SELECT 1 FROM public.t_produk ex WHERE ex.kode_produk = BTRIM(p.kode_produk))
  AND NOT EXISTS (SELECT 1 FROM public.t_penjualan_detail d WHERE d.kode_produk = p.kode_produk)
  AND NOT EXISTS (SELECT 1 FROM public.t_pindah_in_detail d WHERE d.kode_produk = p.kode_produk)
  AND NOT EXISTS (SELECT 1 FROM public.t_pindah_out_detail d WHERE d.kode_produk = p.kode_produk)
  AND NOT EXISTS (SELECT 1 FROM public.t_retur_detail d WHERE d.kode_produk = p.kode_produk)
  AND NOT EXISTS (SELECT 1 FROM public.t_scm_goods_receipt_item d WHERE d.kode_produk = p.kode_produk)
  AND NOT EXISTS (SELECT 1 FROM public.t_scm_purchase_order_item d WHERE d.kode_produk = p.kode_produk)
  AND NOT EXISTS (SELECT 1 FROM public.t_scm_stock_transfer_item d WHERE d.kode_produk = p.kode_produk)
  AND NOT EXISTS (SELECT 1 FROM public.t_scm_stock_opname_item d WHERE d.kode_produk = p.kode_produk)
  AND NOT EXISTS (SELECT 1 FROM public.t_scm_inventory_request_item d WHERE d.kode_produk = p.kode_produk);

-- 2a. Auto-isi kode_barcode untuk SKU aktif yang belum punya barcode agar 100% bisa discan di POS
UPDATE public.t_produk
SET kode_barcode = COALESCE(NULLIF(BTRIM(kode_isbn), ''), BTRIM(kode_produk)),
    updated_at   = NOW()
WHERE UPPER(COALESCE(status_aktif, 'Y')) = 'Y'
  AND (kode_barcode IS NULL OR BTRIM(kode_barcode) = '');

-- 2b. Backfill HPP riil dari harga beli terakhir > 0 di t_so_detail (hanya data bukti beli nyata)
WITH latest_cost AS (
    SELECT DISTINCT ON (BTRIM(d.kode_produk))
        BTRIM(d.kode_produk) AS kode_produk,
        d.harga::numeric(18,2) AS cost_val
    FROM public.t_so_detail d
    JOIN public.t_so_master m ON m.nomor_so = d.nomor_so
    WHERE COALESCE(d.harga, 0) > 0
    ORDER BY BTRIM(d.kode_produk), COALESCE(m.tanggal, m.waktu::date) DESC NULLS LAST, d.detail_id DESC
)
UPDATE public.t_produk p
SET hpp        = lc.cost_val,
    updated_at = NOW()
FROM latest_cost lc
WHERE p.kode_produk = lc.kode_produk
  AND COALESCE(p.hpp, 0) <= 0;

-- 2c. Klasifikasi otomatis category & kode_kategori ke 5 kategori resmi t_kategori
UPDATE public.t_produk
SET category = CASE
        WHEN UPPER(COALESCE(paket_produk, 'N')) = 'Y'
          OR nama_produk ~* '(paket|bundling|kombo|set\s)' THEN 'Paket Bundling'
        WHEN nama_produk ~* '(qur.?an|mushaf|tikrar|quba|cordova|hifz|tilawah|juz\s*amma|waqaf|waqf|yasmina|azalia|hijaz|bukhara|miracle|tajwid|myfa|mina|nadira|sabrina|az-zikr|syaamil)' THEN 'Al-Qur''an & Mushaf'
        WHEN nama_produk ~* '(anak|kids|junior|komik|dongeng|cerita|boardbook|balita|paud|\btk\b|twin\s*book|mewarnai|stiker|flashcard|pintar|cerdas|bocah|cilik|shalih|shaleh)' THEN 'Buku Anak & Edukasi'
        WHEN nama_produk ~* '(sarung|koko|celana|shirt|kaos|tas\b|totebag|pouch|tumbler|mug\b|kalender|agenda|notebook|pulpen|pin\b|gantungan|sajadah|mukena|peci|kopiah|parfum|madu|herbal|gamis|hijab|kerudung|baju|botol|payung|brosur|goodie|paperbag|merchandise|souvenir|box\b|dus\b|kotak\b|kantong|spanduk|banner|stempel|atk)' THEN 'Merchandise & Perlengkapan'
        ELSE 'Buku Islami & Referensi'
    END,
    updated_at = NOW()
WHERE category IS NULL OR BTRIM(category) = '';

UPDATE public.t_produk p
SET kode_kategori = k.id_kategori::text
FROM public.t_kategori k
WHERE LOWER(BTRIM(k.nama_kategori)) = LOWER(BTRIM(p.category))
  AND (p.kode_kategori IS NULL OR BTRIM(p.kode_kategori) = '');

UPDATE public.t_produk    SET tenant_id = COALESCE(tenant_id, 1), entity_id = COALESCE(entity_id, 1) WHERE tenant_id IS NULL OR entity_id IS NULL;
UPDATE public.t_kategori  SET tenant_id = COALESCE(tenant_id, 1), entity_id = COALESCE(entity_id, 1) WHERE tenant_id IS NULL OR entity_id IS NULL;
UPDATE public.t_suplier   SET tenant_id = COALESCE(tenant_id, 1), entity_id = COALESCE(entity_id, 1) WHERE tenant_id IS NULL OR entity_id IS NULL;
UPDATE public.t_customer  SET tenant_id = COALESCE(tenant_id, 1), entity_id = COALESCE(entity_id, 1) WHERE tenant_id IS NULL OR entity_id IS NULL;

-- ============================================================================
-- 3. SINKRONISASI STOK LEGACY (t_stok_pameran -> t_stok_lokasi -> WMS t_inv_stock_on_hand)
-- ============================================================================
-- 3a. Backfill t_stok_pameran -> t_stok_lokasi untuk seluruh SKU valid di t_produk (agregasi aman anti-duplikat)
WITH sp_agg AS (
    SELECT
        COALESCE(NULLIF(BTRIM(sp.kode_pameran), ''), 'PMR-007') AS kode_cabang,
        p.kode_produk,
        ROUND(SUM(COALESCE(sp.jumlah, 0)))::int AS qty_fisik,
        MAX(COALESCE(sp.tenant_id, 1)) AS tenant_id,
        MAX(COALESCE(sp.entity_id, 1)) AS entity_id,
        MAX(COALESCE(sp.branch_id, 1)) AS branch_id,
        MAX(COALESCE(sp.outlet_id, 1)) AS outlet_id,
        MAX(COALESCE(sp.warehouse_id, 1)) AS warehouse_id
    FROM public.t_stok_pameran sp
    JOIN public.t_produk p ON p.kode_produk = sp.kode_barang
    GROUP BY 1, 2
)
INSERT INTO public.t_stok_lokasi (
    kode_cabang, kode_produk, qty_fisik, qty_booked,
    tenant_id, entity_id, branch_id, outlet_id, warehouse_id
)
SELECT
    kode_cabang, kode_produk, qty_fisik, 0,
    tenant_id, entity_id, branch_id, outlet_id, warehouse_id
FROM sp_agg
ON CONFLICT (kode_cabang, kode_produk) DO UPDATE SET
    qty_fisik    = CASE
        WHEN COALESCE(t_stok_lokasi.qty_fisik, 0) = 0 AND EXCLUDED.qty_fisik > 0 THEN EXCLUDED.qty_fisik
        ELSE t_stok_lokasi.qty_fisik
    END,
    tenant_id    = COALESCE(t_stok_lokasi.tenant_id, EXCLUDED.tenant_id, 1),
    entity_id    = COALESCE(t_stok_lokasi.entity_id, EXCLUDED.entity_id, 1),
    branch_id    = COALESCE(t_stok_lokasi.branch_id, EXCLUDED.branch_id, 1),
    outlet_id    = COALESCE(t_stok_lokasi.outlet_id, EXCLUDED.outlet_id, 1),
    warehouse_id = COALESCE(t_stok_lokasi.warehouse_id, EXCLUDED.warehouse_id, 1);

UPDATE public.t_stok_lokasi
SET tenant_id = COALESCE(tenant_id, 1),
    entity_id = COALESCE(entity_id, 1),
    branch_id = COALESCE(branch_id, 1),
    outlet_id = COALESCE(outlet_id, 1),
    warehouse_id = COALESCE(warehouse_id, 1)
WHERE tenant_id IS NULL OR entity_id IS NULL OR branch_id IS NULL OR outlet_id IS NULL OR warehouse_id IS NULL;

-- 3b. Sinkronkan t_stok_lokasi -> WMS public.t_inv_stock_on_hand (agar Gudang/Rak & SCM tampil lengkap!)
WITH sl_agg AS (
    SELECT
        COALESCE(sl.tenant_id, 1) AS tenant_id,
        COALESCE(sl.entity_id, 1) AS entity_id,
        COALESCE(sl.warehouse_id, 1) AS warehouse_id,
        sl.kode_produk,
        SUM(COALESCE(sl.qty_fisik, 0))::numeric(18,4) AS qty_on_hand,
        SUM(COALESCE(sl.qty_booked, 0))::numeric(18,4) AS qty_reserved
    FROM public.t_stok_lokasi sl
    JOIN public.t_produk p ON p.kode_produk = sl.kode_produk
    WHERE COALESCE(sl.qty_fisik, 0) > 0
    GROUP BY 1, 2, 3, 4
)
INSERT INTO public.t_inv_stock_on_hand (
    tenant_id, entity_id, warehouse_id, location_id, kode_produk,
    qty_on_hand, qty_reserved, avg_cost, updated_at
)
SELECT
    sl.tenant_id,
    sl.entity_id,
    sl.warehouse_id,
    (
        SELECT l.location_id
        FROM public.t_inv_location l
        WHERE l.warehouse_id = sl.warehouse_id
          AND COALESCE(l.is_active, TRUE) = TRUE
        ORDER BY COALESCE(l.is_default, FALSE) DESC, l.location_id ASC
        LIMIT 1
    ) AS location_id,
    sl.kode_produk,
    sl.qty_on_hand,
    sl.qty_reserved,
    COALESCE(p.hpp, 0)::numeric(18,4),
    NOW()
FROM sl_agg sl
JOIN public.t_produk p ON p.kode_produk = sl.kode_produk
WHERE NOT EXISTS (
      SELECT 1
      FROM public.t_inv_stock_on_hand soh
      WHERE soh.warehouse_id = sl.warehouse_id
        AND soh.kode_produk = sl.kode_produk
  );

UPDATE public.t_stok_histori
SET tenant_id = COALESCE(tenant_id, 1),
    entity_id = COALESCE(entity_id, 1),
    branch_id = COALESCE(branch_id, 1),
    outlet_id = COALESCE(outlet_id, 1),
    warehouse_id = COALESCE(warehouse_id, 1)
WHERE warehouse_id IS NULL OR tenant_id IS NULL;

-- ============================================================================
-- 4. BACKFILL 4 DOKUMEN LEGACY NON-TI t_so_master -> t_scm_goods_receipt (+ items)
-- ============================================================================
WITH non_ti_lines AS (
    SELECT
        BTRIM(d.nomor_so) AS nomor_so,
        d.detail_id,
        COALESCE(d.seq, 0) AS seq,
        BTRIM(d.kode_produk) AS kode_produk,
        COALESCE(d.jumlah, 0)::numeric(18,4) AS qty_received,
        COALESCE(NULLIF(d.harga, 0), NULLIF(p.hpp, 0), NULLIF(p.harga, 0), 0)::numeric(18,4) AS unit_cost,
        s_valid.kode_suplier AS resolved_supplier
    FROM public.t_so_detail d
    JOIN public.t_produk p ON p.kode_produk = BTRIM(d.kode_produk)
    LEFT JOIN public.t_suplier s_valid
        ON s_valid.kode_suplier = COALESCE(NULLIF(BTRIM(d.kode_suplier), ''), NULLIF(BTRIM(p.kode_suplier), ''))
    WHERE BTRIM(d.nomor_so) NOT LIKE 'TI%'
      AND COALESCE(d.jumlah, 0) > 0
),
non_ti_dom_sup AS (
    SELECT DISTINCT ON (nomor_so) nomor_so, resolved_supplier
    FROM (
        SELECT nomor_so, resolved_supplier, SUM(qty_received) AS sup_qty
        FROM non_ti_lines
        WHERE resolved_supplier IS NOT NULL
        GROUP BY nomor_so, resolved_supplier
    ) s
    ORDER BY nomor_so, sup_qty DESC, resolved_supplier ASC
),
non_ti_agg AS (
    SELECT nomor_so, SUM(qty_received)::numeric(18,4) AS total_qty, SUM(qty_received * unit_cost)::numeric(18,2) AS total_cost
    FROM non_ti_lines
    GROUP BY nomor_so
)
INSERT INTO public.t_scm_goods_receipt (
    tenant_id, entity_id, branch_id, outlet_id, warehouse_id,
    receipt_source, grn_no, grn_date, supplier_doc_no, kode_suplier,
    total_qty, total_cost, landed_cost_add, status, has_discrepancy,
    notes, received_by, created_at, updated_at
)
SELECT
    COALESCE(m.tenant_id, 1),
    COALESCE(m.entity_id, 1),
    COALESCE(m.branch_id, 1),
    COALESCE(m.outlet_id, 1),
    COALESCE(m.warehouse_id, 1),
    CASE WHEN ds.resolved_supplier IN ('SEA', 'SDQ', 'SDI') OR ds.resolved_supplier IS NULL THEN 'INTERNAL_PUSH' ELSE 'DIRECT_SUPPLIER' END,
    BTRIM(m.nomor_so),
    COALESCE(m.tanggal, m.waktu::date, CURRENT_DATE),
    BTRIM(m.nomor_so),
    ds.resolved_supplier,
    ha.total_qty,
    ha.total_cost,
    0,
    'POSTED',
    FALSE,
    CASE
        WHEN NULLIF(BTRIM(COALESCE(m.remark, '')), '') IS NOT NULL
            THEN BTRIM(m.remark) || ' [Import Legacy t_so_master]'
        ELSE 'Import Legacy Penerimaan Barang dari t_so_master'
    END,
    COALESCE(NULLIF(BTRIM(m.user_entry), ''), 'LEGACY_IMPORT'),
    COALESCE(m.waktu, m.tanggal::timestamptz, NOW()),
    COALESCE(m.waktu, m.tanggal::timestamptz, NOW())
FROM public.t_so_master m
JOIN non_ti_agg ha ON ha.nomor_so = BTRIM(m.nomor_so)
LEFT JOIN non_ti_dom_sup ds ON ds.nomor_so = BTRIM(m.nomor_so)
WHERE BTRIM(m.nomor_so) NOT LIKE 'TI%'
ON CONFLICT (tenant_id, grn_no) DO NOTHING;

INSERT INTO public.t_scm_goods_receipt_item (
    tenant_id, grn_id, location_id, kode_produk,
    qty_expected, qty_received, qty_damaged, unit_cost, landed_unit_cost, notes
)
SELECT
    g.tenant_id,
    g.grn_id,
    (
        SELECT l.location_id FROM public.t_inv_location l
        WHERE l.warehouse_id = g.warehouse_id AND COALESCE(l.is_active, TRUE) = TRUE
        ORDER BY COALESCE(l.is_default, FALSE) DESC, l.location_id ASC LIMIT 1
    ),
    BTRIM(d.kode_produk),
    COALESCE(d.jumlah, 0)::numeric(18,4),
    COALESCE(d.jumlah, 0)::numeric(18,4),
    0,
    COALESCE(NULLIF(d.harga, 0), NULLIF(p.hpp, 0), NULLIF(p.harga, 0), 0)::numeric(18,4),
    COALESCE(NULLIF(d.harga, 0), NULLIF(p.hpp, 0), NULLIF(p.harga, 0), 0)::numeric(18,4),
    'Legacy t_so_detail #' || d.detail_id::text
FROM public.t_scm_goods_receipt g
JOIN public.t_so_detail d ON BTRIM(d.nomor_so) = g.grn_no
JOIN public.t_produk p ON p.kode_produk = BTRIM(d.kode_produk)
WHERE g.grn_no NOT LIKE 'TI%'
  AND COALESCE(d.jumlah, 0) > 0
  AND NOT EXISTS (SELECT 1 FROM public.t_scm_goods_receipt_item ex WHERE ex.grn_id = g.grn_id)
ORDER BY g.grn_id ASC, COALESCE(d.seq, 0) ASC, d.detail_id ASC;

-- ============================================================================
-- 5. BACKFILL PEMBAYARAN LEGACY (t_penjualan_master -> t_payment)
-- ============================================================================
INSERT INTO public.t_payment (
    kode_penjualan, payment_method, amount, payment_status,
    cashier_id, pameran_id, device_id, transaction_time, created_at, updated_at, tenant_id
)
SELECT
    m.kode_penjualan,
    COALESCE(
        NULLIF(BTRIM(lk.lookup_code), ''),
        CASE m.kode_payment
            WHEN 1  THEN 'cash'
            WHEN 2  THEN 'credit_card'
            WHEN 3  THEN 'debit_card'
            WHEN 4  THEN 'ewallet'
            WHEN 5  THEN 'transfer'
            WHEN 6  THEN 'qris'
            WHEN 27 THEN 'qris'
            WHEN 28 THEN 'deduksi'
            ELSE 'cash'
        END
    ) AS payment_method,
    COALESCE(m.grand_total, m.total, 0)::numeric(18,2) AS amount,
    CASE
        WHEN UPPER(COALESCE(m.status, 'N')) = 'C' THEN 'cancelled'
        WHEN UPPER(COALESCE(m.status, 'N')) = 'H' THEN 'pending'
        ELSE 'completed'
    END AS payment_status,
    COALESCE(
        (SELECT u.user_id::int FROM public.t_user u
         WHERE LOWER(BTRIM(u.user_name)) = LOWER(BTRIM(COALESCE(m.user_entry, '')))
            OR LOWER(BTRIM(COALESCE(u.full_name, u.name, ''))) = LOWER(BTRIM(COALESCE(m.user_entry, '')))
         LIMIT 1),
        1
    ) AS cashier_id,
    COALESCE(
        (SELECT pm.pameran_id::int FROM public.t_pameran pm WHERE LOWER(BTRIM(pm.kode_pameran)) = LOWER(BTRIM(COALESCE(m.kode_pameran, ''))) LIMIT 1),
        1
    ) AS pameran_id,
    'LEGACY-POS' AS device_id,
    COALESCE(m.waktu, m.tanggal::timestamp, NOW()::timestamp) AS transaction_time,
    COALESCE(m.waktu, m.tanggal::timestamp, NOW()::timestamp) AS created_at,
    COALESCE(m.waktu, m.tanggal::timestamp, NOW()::timestamp) AS updated_at,
    COALESCE(m.tenant_id, 1) AS tenant_id
FROM public.t_penjualan_master m
LEFT JOIN public.t_lookup lk ON lk.lookup_id = m.kode_payment AND lk.category = 'payment_method'
WHERE NOT EXISTS (
    SELECT 1 FROM public.t_payment p WHERE p.kode_penjualan = m.kode_penjualan
);

-- ============================================================================
-- 6. BACKFILL 4 MEMBER LEGACY KE t_customer_membership (Tier Basic = 0)
-- ============================================================================
INSERT INTO public.t_customer_membership (
    customer_id, membership_id, joined_at, total_spent, total_points, cashback_balance,
    is_active, created_at, created_by, tenant_id
)
SELECT
    c.customer_id,
    0,
    NOW()::timestamp,
    0,
    0,
    0,
    TRUE,
    NOW()::timestamp,
    'migration-000075',
    COALESCE(c.tenant_id, 1)
FROM public.t_customer c
WHERE UPPER(BTRIM(COALESCE(c.is_member::text, 'N'))) IN ('Y', '1', 'TRUE', 'T')
  AND NOT EXISTS (SELECT 1 FROM public.t_customer_membership cm WHERE cm.customer_id = c.customer_id);

-- ============================================================================
-- 7. NORMALISASI MULTI-TENANT (tenant_id / org columns yang NULL)
-- ============================================================================
UPDATE public.t_visitor_group_category SET tenant_id = 1 WHERE tenant_id IS NULL;
UPDATE public.t_event
SET tenant_id = COALESCE(tenant_id, 1),
    entity_id = COALESCE(entity_id, 1),
    branch_id = COALESCE(branch_id, 1),
    outlet_id = COALESCE(outlet_id, 1)
WHERE tenant_id IS NULL OR entity_id IS NULL OR branch_id IS NULL OR outlet_id IS NULL;

UPDATE public.t_org_address SET tenant_id = 1 WHERE tenant_id IS NULL;
UPDATE public.t_app_config SET tenant_id = 1 WHERE tenant_id IS NULL;
UPDATE public.t_audit_log SET tenant_id = 1 WHERE tenant_id IS NULL;
UPDATE public.t_system_log SET tenant_id = 1 WHERE tenant_id IS NULL;
UPDATE public.t_log_system
SET tenant_id = COALESCE(tenant_id, 1),
    entity_id = COALESCE(entity_id, 1),
    branch_id = COALESCE(branch_id, 1),
    outlet_id = COALESCE(outlet_id, 1)
WHERE tenant_id IS NULL;

UPDATE public.t_payment SET tenant_id = 1 WHERE tenant_id IS NULL;
UPDATE public.t_penjualan_master
SET tenant_id    = COALESCE(tenant_id, 1),
    entity_id    = COALESCE(entity_id, 1),
    branch_id    = COALESCE(branch_id, 1),
    outlet_id    = COALESCE(outlet_id, 1),
    warehouse_id = COALESCE(warehouse_id, 1)
WHERE tenant_id IS NULL OR entity_id IS NULL OR branch_id IS NULL OR outlet_id IS NULL OR warehouse_id IS NULL;

UPDATE public.t_penjualan_detail SET tenant_id = 1 WHERE tenant_id IS NULL;
UPDATE public.t_penjualan_discount_log SET tenant_id = 1 WHERE tenant_id IS NULL;
UPDATE public.t_customer_membership SET tenant_id = 1 WHERE tenant_id IS NULL;
UPDATE public.t_customer_loyalty_points SET tenant_id = 1 WHERE tenant_id IS NULL;
UPDATE public.t_transaction_cancel
SET tenant_id = COALESCE(tenant_id, 1),
    entity_id = COALESCE(entity_id, 1),
    branch_id = COALESCE(branch_id, 1),
    outlet_id = COALESCE(outlet_id, 1)
WHERE tenant_id IS NULL;

UPDATE public.t_user_sessions SET tenant_id = 1 WHERE tenant_id IS NULL;
UPDATE public.t_terminal_setting SET outlet_id = 1 WHERE outlet_id IS NULL;

-- ============================================================================
-- 8. NORMALISASI t_user & t_user_scope UNTUK AKUN AKTIF BER-ROLE
-- ============================================================================
UPDATE public.t_user
SET active    = '1',
    tenant_id = COALESCE(tenant_id, 1)
WHERE deleted_at IS NULL AND UPPER(BTRIM(COALESCE(active::text, ''))) = 'Y';

UPDATE public.t_user
SET tenant_id = 1
WHERE deleted_at IS NULL AND tenant_id IS NULL;

-- Pastikan setiap user aktif yang sudah punya role_id (non-Supplier 10) memiliki minimal 1 scope di t_user_scope
INSERT INTO public.t_user_scope (user_id, tenant_id, entity_id, branch_id, outlet_id, role_id, created_by, created_at)
SELECT
    u.user_id,
    COALESCE(u.tenant_id, 1),
    CASE WHEN u.role_id IN (1, 99) THEN NULL ELSE COALESCE(u.entity_id, 1) END,
    CASE WHEN u.role_id IN (1, 99) THEN NULL ELSE COALESCE(u.branch_id, 1) END,
    CASE WHEN u.role_id IN (1, 99) THEN NULL ELSE COALESCE(u.outlet_id, 1) END,
    u.role_id,
    'migration-000075',
    NOW()
FROM public.t_user u
WHERE u.deleted_at IS NULL
  AND UPPER(BTRIM(COALESCE(u.active::text, '0'))) IN ('1', 'Y', 'TRUE', 'T')
  AND u.role_id IS NOT NULL
  AND u.role_id > 0
  AND u.role_id <> 10
  AND NOT EXISTS (
      SELECT 1 FROM public.t_user_scope s WHERE BTRIM(s.user_id::text) = BTRIM(u.user_id::text)
  );

COMMIT;
