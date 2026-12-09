BEGIN;

ALTER TABLE public.t_paket
  ADD COLUMN IF NOT EXISTS sku_produk                VARCHAR(50),
  ADD COLUMN IF NOT EXISTS bundle_mode               VARCHAR(20) NOT NULL DEFAULT 'PRE_ASSEMBLED',
  ADD COLUMN IF NOT EXISTS hpp_paket                 NUMERIC(18,2) NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS allow_additional_discount BOOLEAN NOT NULL DEFAULT FALSE,
  ADD COLUMN IF NOT EXISTS allow_substitute          BOOLEAN NOT NULL DEFAULT TRUE,
  ADD COLUMN IF NOT EXISTS is_active                 BOOLEAN NOT NULL DEFAULT TRUE;

UPDATE public.t_paket
SET sku_produk = kode_paket
WHERE sku_produk IS NULL OR BTRIM(sku_produk) = '';

CREATE INDEX IF NOT EXISTS idx_t_paket_sku_produk
  ON public.t_paket (LOWER(BTRIM(sku_produk)));

ALTER TABLE public.t_paket_detail
  ADD COLUMN IF NOT EXISTS allow_substitute BOOLEAN NOT NULL DEFAULT TRUE,
  ADD COLUMN IF NOT EXISTS is_optional      BOOLEAN NOT NULL DEFAULT FALSE,
  ADD COLUMN IF NOT EXISTS allocated_pct    NUMERIC(7,4) NOT NULL DEFAULT 0;

CREATE INDEX IF NOT EXISTS idx_t_paket_detail_kode
  ON public.t_paket_detail (kode_paket, seq);

CREATE TABLE IF NOT EXISTS public.t_paket_substitute (
  substitute_id          BIGSERIAL PRIMARY KEY,
  kode_paket             VARCHAR(50) NOT NULL,
  primary_kode_produk    VARCHAR(50) NOT NULL,
  substitute_kode_produk VARCHAR(50) NOT NULL,
  priority               SMALLINT NOT NULL DEFAULT 1,
  qty_ratio              NUMERIC(12,4) NOT NULL DEFAULT 1 CHECK (qty_ratio > 0),
  max_hpp_diff           NUMERIC(18,2),
  is_active              BOOLEAN NOT NULL DEFAULT TRUE,
  created_by             VARCHAR(64),
  created_at             TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT uq_t_paket_substitute UNIQUE (kode_paket, primary_kode_produk, substitute_kode_produk),
  CONSTRAINT chk_t_paket_substitute_diff CHECK (primary_kode_produk <> substitute_kode_produk)
);

CREATE INDEX IF NOT EXISTS idx_t_paket_substitute_lookup
  ON public.t_paket_substitute (kode_paket, primary_kode_produk, priority)
  WHERE is_active = TRUE;

CREATE TABLE IF NOT EXISTS public.t_paket_assembly (
  assembly_id      BIGSERIAL PRIMARY KEY,
  assembly_no      VARCHAR(35) NOT NULL UNIQUE,
  assembly_type    VARCHAR(20) NOT NULL DEFAULT 'GENERATE'
                   CHECK (assembly_type IN ('GENERATE', 'DISASSEMBLE')),
  tenant_id        BIGINT,
  kode_cabang      VARCHAR(30) NOT NULL,
  kode_paket       VARCHAR(50) NOT NULL,
  sku_paket        VARCHAR(50) NOT NULL,
  qty_paket        NUMERIC(12,3) NOT NULL CHECK (qty_paket > 0),
  hpp_per_paket    NUMERIC(18,2) NOT NULL DEFAULT 0,
  total_hpp        NUMERIC(18,2) NOT NULL DEFAULT 0,
  has_substitution BOOLEAN NOT NULL DEFAULT FALSE,
  status           VARCHAR(20) NOT NULL DEFAULT 'POSTED'
                   CHECK (status IN ('POSTED', 'REVERSED')),
  notes            TEXT,
  created_by       VARCHAR(64),
  created_at       TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_t_paket_assembly_lookup
  ON public.t_paket_assembly (kode_cabang, kode_paket, created_at DESC);

CREATE TABLE IF NOT EXISTS public.t_paket_assembly_item (
  item_id             BIGSERIAL PRIMARY KEY,
  assembly_id         BIGINT NOT NULL REFERENCES public.t_paket_assembly(assembly_id) ON DELETE CASCADE,
  seq                 INTEGER NOT NULL DEFAULT 1,
  primary_kode_produk VARCHAR(50) NOT NULL,
  actual_kode_produk  VARCHAR(50) NOT NULL,
  is_substituted      BOOLEAN NOT NULL DEFAULT FALSE,
  qty_per_paket       NUMERIC(12,3) NOT NULL CHECK (qty_per_paket > 0),
  total_qty           NUMERIC(12,3) NOT NULL CHECK (total_qty > 0),
  hpp_unit            NUMERIC(18,2) NOT NULL DEFAULT 0,
  hpp_total           NUMERIC(18,2) NOT NULL DEFAULT 0
);

CREATE INDEX IF NOT EXISTS idx_t_paket_assembly_item_hdr
  ON public.t_paket_assembly_item (assembly_id, seq);

ALTER TABLE public.t_penjualan_detail
  ADD COLUMN IF NOT EXISTS is_bundle_parent  BOOLEAN NOT NULL DEFAULT FALSE,
  ADD COLUMN IF NOT EXISTS is_bundle_child   BOOLEAN NOT NULL DEFAULT FALSE,
  ADD COLUMN IF NOT EXISTS bundle_code       VARCHAR(50),
  ADD COLUMN IF NOT EXISTS bundle_parent_seq INTEGER,
  ADD COLUMN IF NOT EXISTS allocated_revenue NUMERIC(18,2) NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS hpp_snapshot      NUMERIC(18,2) NOT NULL DEFAULT 0;

CREATE INDEX IF NOT EXISTS idx_t_penjualan_detail_bundle
  ON public.t_penjualan_detail (kode_penjualan, bundle_parent_seq)
  WHERE bundle_code IS NOT NULL;

COMMIT;