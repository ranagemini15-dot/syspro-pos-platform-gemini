-- +goose Up
-- Safe additive migration synchronizing missing POS tables & columns required by
-- PointOfSales2022WebApiCorlabVer2NullMeansAll and syspro-pos-platform (backend-go).
-- Never drops or modifies existing core columns.

-- 1. Missing outlet session flag (referenced in frmMasterOutlet.vb & Stage 1 API)
ALTER TABLE public.t_org_outlet
    ADD COLUMN IF NOT EXISTS use_sesi_kasir BOOLEAN DEFAULT TRUE;

-- 2. Missing product barcode & supplier name columns on t_produk (referenced in Stage 2 scan API)
ALTER TABLE public.t_produk
    ADD COLUMN IF NOT EXISTS kode_barcode VARCHAR(50),
    ADD COLUMN IF NOT EXISTS nama_suplier VARCHAR(100);

CREATE INDEX IF NOT EXISTS idx_produk_kode_barcode
    ON public.t_produk (kode_barcode)
    WHERE kode_barcode IS NOT NULL AND BTRIM(kode_barcode) <> '';

-- 3. Document numbering / print settings table (referenced in frmSettingDocument.vb)
CREATE TABLE IF NOT EXISTS public.t_document_settings (
    doc_code      VARCHAR(50)  NOT NULL,
    setting_key   VARCHAR(100) NOT NULL,
    setting_value TEXT,
    updated_at    TIMESTAMPTZ  NOT NULL DEFAULT NOW(),
    CONSTRAINT t_document_settings_pkey PRIMARY KEY (doc_code, setting_key)
);

-- 4. Reference lookup tables used by Purchasing & AP reports (frmPembelianBrowse.vb / frmReportHutang.vb)
CREATE TABLE IF NOT EXISTS public.t_jns_transaksi (
    kode       VARCHAR(20)  PRIMARY KEY,
    nama       VARCHAR(100) NOT NULL,
    keterangan TEXT,
    is_active  BOOLEAN      NOT NULL DEFAULT TRUE
);

CREATE TABLE IF NOT EXISTS public.t_perjanjian (
    kode       VARCHAR(20)  PRIMARY KEY,
    nama       VARCHAR(100) NOT NULL,
    keterangan TEXT,
    is_active  BOOLEAN      NOT NULL DEFAULT TRUE
);
