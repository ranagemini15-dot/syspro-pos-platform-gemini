-- ============================================================================
-- Migration 000071: Backfill / Seeder Legacy Import Penerimaan Barang (TI%)
-- dari public.t_so_master + public.t_so_detail ke public.t_scm_goods_receipt
-- & public.t_scm_goods_receipt_item agar tampil penuh di modul SCM GRN
-- dan Portal B2B Supplier tanpa menggandakan mutasi stok (stok & t_stok_histori
-- sudah tercatat saat import legacy).
-- Idempotent & aman dijalankan ulang.
-- ============================================================================
BEGIN;

WITH ti_line_enriched AS (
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
    WHERE BTRIM(d.nomor_so) LIKE 'TI%'
      AND COALESCE(d.jumlah, 0) > 0
),
ti_dominant_supplier AS (
    SELECT DISTINCT ON (nomor_so)
        nomor_so,
        resolved_supplier
    FROM (
        SELECT
            nomor_so,
            resolved_supplier,
            SUM(qty_received) AS sup_qty
        FROM ti_line_enriched
        WHERE resolved_supplier IS NOT NULL
        GROUP BY nomor_so, resolved_supplier
    ) agg_sup
    ORDER BY nomor_so, sup_qty DESC, resolved_supplier ASC
),
ti_header_agg AS (
    SELECT
        nomor_so,
        SUM(qty_received)::numeric(18,4) AS total_qty,
        SUM(qty_received * unit_cost)::numeric(18,2) AS total_cost
    FROM ti_line_enriched
    GROUP BY nomor_so
),
default_wh AS (
    SELECT warehouse_id
    FROM public.t_inv_warehouse
    ORDER BY warehouse_id ASC
    LIMIT 1
)
INSERT INTO public.t_scm_goods_receipt (
    tenant_id,
    entity_id,
    branch_id,
    outlet_id,
    warehouse_id,
    receipt_source,
    grn_no,
    grn_date,
    supplier_doc_no,
    kode_suplier,
    total_qty,
    total_cost,
    landed_cost_add,
    status,
    has_discrepancy,
    notes,
    received_by,
    created_at,
    updated_at
)
SELECT
    COALESCE(m.tenant_id, 1) AS tenant_id,
    COALESCE(m.entity_id, 1) AS entity_id,
    m.branch_id,
    m.outlet_id,
    COALESCE(m.warehouse_id, (SELECT warehouse_id FROM default_wh)) AS warehouse_id,
    CASE
        WHEN ds.resolved_supplier IN ('SEA', 'SDQ', 'SDI') OR ds.resolved_supplier IS NULL THEN 'INTERNAL_PUSH'
        ELSE 'DIRECT_SUPPLIER'
    END AS receipt_source,
    BTRIM(m.nomor_so) AS grn_no,
    COALESCE(m.tanggal, m.waktu::date, CURRENT_DATE) AS grn_date,
    BTRIM(m.nomor_so) AS supplier_doc_no,
    ds.resolved_supplier AS kode_suplier,
    ha.total_qty,
    ha.total_cost,
    0 AS landed_cost_add,
    'POSTED' AS status,
    FALSE AS has_discrepancy,
    CASE
        WHEN NULLIF(BTRIM(COALESCE(m.remark, '')), '') IS NOT NULL
            THEN BTRIM(m.remark) || ' [Import Legacy TI dari t_so_master]'
        ELSE 'Import Legacy Penerimaan Barang (TI) dari t_so_master'
    END AS notes,
    COALESCE(NULLIF(BTRIM(m.user_entry), ''), 'LEGACY_IMPORT') AS received_by,
    COALESCE(m.waktu, m.tanggal::timestamptz, NOW()) AS created_at,
    COALESCE(m.waktu, m.tanggal::timestamptz, NOW()) AS updated_at
FROM public.t_so_master m
JOIN ti_header_agg ha ON ha.nomor_so = BTRIM(m.nomor_so)
LEFT JOIN ti_dominant_supplier ds ON ds.nomor_so = BTRIM(m.nomor_so)
WHERE BTRIM(m.nomor_so) LIKE 'TI%'
ON CONFLICT (tenant_id, grn_no) DO NOTHING;

-- Insert detail items untuk setiap GRN TI yang baru di-seed (idempotent: skip jika sudah punya item)
INSERT INTO public.t_scm_goods_receipt_item (
    tenant_id,
    grn_id,
    location_id,
    kode_produk,
    qty_expected,
    qty_received,
    qty_damaged,
    unit_cost,
    landed_unit_cost,
    notes
)
SELECT
    g.tenant_id,
    g.grn_id,
    (
        SELECT l.location_id
        FROM public.t_inv_location l
        WHERE l.warehouse_id = g.warehouse_id
          AND COALESCE(l.is_active, TRUE) = TRUE
        ORDER BY COALESCE(l.is_default, FALSE) DESC, l.location_id ASC
        LIMIT 1
    ) AS location_id,
    BTRIM(d.kode_produk) AS kode_produk,
    COALESCE(d.jumlah, 0)::numeric(18,4) AS qty_expected,
    COALESCE(d.jumlah, 0)::numeric(18,4) AS qty_received,
    0 AS qty_damaged,
    COALESCE(NULLIF(d.harga, 0), NULLIF(p.hpp, 0), NULLIF(p.harga, 0), 0)::numeric(18,4) AS unit_cost,
    COALESCE(NULLIF(d.harga, 0), NULLIF(p.hpp, 0), NULLIF(p.harga, 0), 0)::numeric(18,4) AS landed_unit_cost,
    CASE
        WHEN COALESCE(NULLIF(BTRIM(d.kode_suplier), ''), NULLIF(BTRIM(p.kode_suplier), '')) IS NOT NULL
         AND COALESCE(NULLIF(BTRIM(d.kode_suplier), ''), NULLIF(BTRIM(p.kode_suplier), '')) <> COALESCE(g.kode_suplier, '')
            THEN 'Supplier item: ' || COALESCE(NULLIF(BTRIM(d.kode_suplier), ''), NULLIF(BTRIM(p.kode_suplier), '')) || ' (Legacy t_so_detail #' || d.detail_id::text || ')'
        ELSE 'Legacy t_so_detail #' || d.detail_id::text
    END AS notes
FROM public.t_scm_goods_receipt g
JOIN public.t_so_detail d ON BTRIM(d.nomor_so) = g.grn_no
JOIN public.t_produk p ON p.kode_produk = BTRIM(d.kode_produk)
WHERE g.grn_no LIKE 'TI%'
  AND COALESCE(d.jumlah, 0) > 0
  AND NOT EXISTS (
      SELECT 1
      FROM public.t_scm_goods_receipt_item existing
      WHERE existing.grn_id = g.grn_id
  )
ORDER BY g.grn_id ASC, COALESCE(d.seq, 0) ASC, d.detail_id ASC;

COMMIT;
