BEGIN;

-- 1. Header Berita Acara Closing Penjualan & Pembayaran Supplier (Anti Double Reporting)
CREATE TABLE IF NOT EXISTS public.t_scm_supplier_settlement (
  settlement_id         BIGSERIAL PRIMARY KEY,
  tenant_id             BIGINT NOT NULL DEFAULT 1,
  settlement_no         VARCHAR(50) NOT NULL,
  kode_suplier          VARCHAR(50) NOT NULL,
  supplier_name         VARCHAR(200),
  business_model        VARCHAR(20) NOT NULL DEFAULT 'CONSIGNMENT',
  period_start          DATE NOT NULL,
  period_end            DATE NOT NULL,
  total_transactions    INTEGER NOT NULL DEFAULT 0,
  total_sku             INTEGER NOT NULL DEFAULT 0,
  total_qty_sold        NUMERIC(18,2) NOT NULL DEFAULT 0,
  total_hpp_payable     NUMERIC(18,2) NOT NULL DEFAULT 0,
  total_retail_net      NUMERIC(18,2) NOT NULL DEFAULT 0,
  deduction_amount      NUMERIC(18,2) NOT NULL DEFAULT 0,
  deduction_note        TEXT,
  net_payable_amount    NUMERIC(18,2) NOT NULL DEFAULT 0,
  status                VARCHAR(25) NOT NULL DEFAULT 'CLOSED',
  notes                 TEXT,
  closed_by             VARCHAR(100),
  closed_at             TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  supplier_confirmed_by VARCHAR(100),
  supplier_confirmed_at TIMESTAMPTZ,
  supplier_note         TEXT,
  paid_at               TIMESTAMPTZ,
  paid_by               VARCHAR(100),
  payment_method        VARCHAR(50),
  payment_ref           VARCHAR(120),
  payment_proof_url     TEXT,
  voided_at             TIMESTAMPTZ,
  voided_by             VARCHAR(100),
  void_reason           TEXT,
  created_at            TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at            TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT uq_t_scm_supplier_settlement_no UNIQUE (tenant_id, settlement_no)
);

CREATE INDEX IF NOT EXISTS idx_t_scm_supplier_settlement_sup
  ON public.t_scm_supplier_settlement (tenant_id, kode_suplier, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_t_scm_supplier_settlement_status
  ON public.t_scm_supplier_settlement (tenant_id, status, period_end DESC);

-- 2. Snapshot Detail Baris Penjualan yang Dikunci per Berita Acara Closing
CREATE TABLE IF NOT EXISTS public.t_scm_supplier_settlement_line (
  line_id        BIGSERIAL PRIMARY KEY,
  tenant_id      BIGINT NOT NULL DEFAULT 1,
  settlement_id  BIGINT NOT NULL REFERENCES public.t_scm_supplier_settlement(settlement_id) ON DELETE CASCADE,
  kode_penjualan VARCHAR(80) NOT NULL,
  sale_date      DATE NOT NULL,
  outlet_name    VARCHAR(120),
  kode_produk    VARCHAR(50) NOT NULL,
  nama_produk    VARCHAR(255),
  qty_sold       NUMERIC(18,2) NOT NULL DEFAULT 0,
  unit_hpp       NUMERIC(18,2) NOT NULL DEFAULT 0,
  total_hpp      NUMERIC(18,2) NOT NULL DEFAULT 0,
  retail_net     NUMERIC(18,2) NOT NULL DEFAULT 0
);

CREATE INDEX IF NOT EXISTS idx_t_scm_supplier_settlement_line_hdr
  ON public.t_scm_supplier_settlement_line (settlement_id);

-- 3. Kunci Anti-Double-Reporting Langsung pada Baris Penjualan POS (t_penjualan_detail)
-- NULL = belum di-closing (siap dilaporkan), NOT NULL = sudah terkunci pada settlement_id tersebut
ALTER TABLE public.t_penjualan_detail
  ADD COLUMN IF NOT EXISTS supplier_settlement_id BIGINT REFERENCES public.t_scm_supplier_settlement(settlement_id) ON DELETE SET NULL;

COMMENT ON COLUMN public.t_penjualan_detail.supplier_settlement_id IS 'Kunci anti-double-reporting: NULL = belum di-closing ke supplier; terisi = terkunci ke Berita Acara t_scm_supplier_settlement';

CREATE INDEX IF NOT EXISTS idx_t_penjualan_detail_supplier_settlement
  ON public.t_penjualan_detail (supplier_settlement_id);

COMMIT;
