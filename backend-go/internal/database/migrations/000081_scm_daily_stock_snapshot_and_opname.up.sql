-- ============================================================================
-- Migration 000081: SCM Daily Stock Snapshot (As-Of Date / Time-Travel) &
--                   Skema Stock Opname Enterprise (Full / Cycle Count / Blind Count)
-- 1. public.t_scm_daily_stock_snapshot: arsip snapshot posisi stok harian per gudang & SKU
--    + indeks percepatan reverse-ledger pada public.t_stok_histori
-- 2. public.t_scm_stock_opname & t_scm_stock_opname_item: perluasan kolom aditif
--    untuk mode Blind Count, Cycle Count (FSN/Kategori/Supplier), flag is_counted,
--    ringkasan surplus/shortage, & audit trail approval/cancel.
-- 100% additive & idempotent.
-- ============================================================================
BEGIN;

-- 1. Indeks percepatan query Daily Stock (As-Of Date Reverse-Ledger) pada t_stok_histori
CREATE INDEX IF NOT EXISTS idx_t_stok_histori_tanggal
    ON public.t_stok_histori (tanggal DESC);

CREATE INDEX IF NOT EXISTS idx_t_stok_histori_pameran_produk_tgl
    ON public.t_stok_histori (kode_pameran, kode_produk, tanggal DESC);

-- 2. Tabel Arsip Snapshot Stok Harian (Closing Balance per Gudang x SKU x Tanggal)
CREATE TABLE IF NOT EXISTS public.t_scm_daily_stock_snapshot (
    snapshot_id      BIGSERIAL PRIMARY KEY,
    tenant_id        BIGINT NOT NULL DEFAULT 1,
    entity_id        BIGINT,
    branch_id        BIGINT,
    outlet_id        BIGINT,
    warehouse_id     BIGINT NOT NULL,
    kode_cabang      VARCHAR(40) NOT NULL,
    snapshot_date    DATE NOT NULL,
    kode_produk      VARCHAR(64) NOT NULL,
    opening_qty      NUMERIC(18, 2) NOT NULL DEFAULT 0,
    qty_in           NUMERIC(18, 2) NOT NULL DEFAULT 0,
    qty_out          NUMERIC(18, 2) NOT NULL DEFAULT 0,
    closing_qty      NUMERIC(18, 2) NOT NULL DEFAULT 0,
    unit_hpp         NUMERIC(18, 2) NOT NULL DEFAULT 0,
    unit_price       NUMERIC(18, 2) NOT NULL DEFAULT 0,
    valuation_hpp    NUMERIC(18, 2) NOT NULL DEFAULT 0,
    valuation_retail NUMERIC(18, 2) NOT NULL DEFAULT 0,
    is_locked        BOOLEAN NOT NULL DEFAULT TRUE,
    created_by       VARCHAR(60),
    created_at       TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at       TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    CONSTRAINT uq_scm_daily_stock_snap UNIQUE (snapshot_date, warehouse_id, kode_produk)
);

CREATE INDEX IF NOT EXISTS idx_scm_daily_snap_tenant_date_wh
    ON public.t_scm_daily_stock_snapshot (tenant_id, snapshot_date DESC, warehouse_id);

-- 3. Perluasan Aditif public.t_scm_stock_opname (Cycle Count, Blind Count, Surplus/Shortage, Audit)
ALTER TABLE public.t_scm_stock_opname
    ADD COLUMN IF NOT EXISTS blind_count           BOOLEAN NOT NULL DEFAULT TRUE,
    ADD COLUMN IF NOT EXISTS filter_category       VARCHAR(120),
    ADD COLUMN IF NOT EXISTS filter_classification VARCHAR(32),
    ADD COLUMN IF NOT EXISTS filter_supplier       VARCHAR(40),
    ADD COLUMN IF NOT EXISTS total_counted         INTEGER NOT NULL DEFAULT 0,
    ADD COLUMN IF NOT EXISTS total_matched         INTEGER NOT NULL DEFAULT 0,
    ADD COLUMN IF NOT EXISTS total_surplus_qty     NUMERIC(18, 2) NOT NULL DEFAULT 0,
    ADD COLUMN IF NOT EXISTS total_shortage_qty    NUMERIC(18, 2) NOT NULL DEFAULT 0,
    ADD COLUMN IF NOT EXISTS surplus_value         NUMERIC(18, 2) NOT NULL DEFAULT 0,
    ADD COLUMN IF NOT EXISTS shortage_value        NUMERIC(18, 2) NOT NULL DEFAULT 0,
    ADD COLUMN IF NOT EXISTS created_by            VARCHAR(60),
    ADD COLUMN IF NOT EXISTS submitted_by          VARCHAR(60),
    ADD COLUMN IF NOT EXISTS submitted_at          TIMESTAMPTZ,
    ADD COLUMN IF NOT EXISTS cancelled_by          VARCHAR(60),
    ADD COLUMN IF NOT EXISTS cancelled_at          TIMESTAMPTZ,
    ADD COLUMN IF NOT EXISTS cancel_reason         TEXT;

CREATE INDEX IF NOT EXISTS idx_scm_stock_opname_tenant_wh_status
    ON public.t_scm_stock_opname (tenant_id, warehouse_id, status, opname_date DESC);

-- 4. Perluasan Aditif public.t_scm_stock_opname_item (Snapshot Metadata & is_counted)
ALTER TABLE public.t_scm_stock_opname_item
    ADD COLUMN IF NOT EXISTS nama_produk          VARCHAR(255),
    ADD COLUMN IF NOT EXISTS kode_barcode         VARCHAR(64),
    ADD COLUMN IF NOT EXISTS category             VARCHAR(120),
    ADD COLUMN IF NOT EXISTS stock_classification VARCHAR(32),
    ADD COLUMN IF NOT EXISTS kode_suplier         VARCHAR(40),
    ADD COLUMN IF NOT EXISTS satuan               VARCHAR(30),
    ADD COLUMN IF NOT EXISTS is_counted           BOOLEAN NOT NULL DEFAULT FALSE,
    ADD COLUMN IF NOT EXISTS counted_at           TIMESTAMPTZ,
    ADD COLUMN IF NOT EXISTS counted_by           VARCHAR(60);

CREATE INDEX IF NOT EXISTS idx_scm_stock_opname_item_opname_id
    ON public.t_scm_stock_opname_item (opname_id, kode_produk);

COMMIT;
