BEGIN;

ALTER TABLE public.t_penjualan_detail
  ADD COLUMN IF NOT EXISTS is_complimentary          BOOLEAN NOT NULL DEFAULT FALSE,
  ADD COLUMN IF NOT EXISTS complimentary_reason      VARCHAR(40),
  ADD COLUMN IF NOT EXISTS cost_bearer               VARCHAR(20),
  ADD COLUMN IF NOT EXISTS complimentary_approved_by VARCHAR(64),
  ADD COLUMN IF NOT EXISTS complimentary_note        TEXT,
  ADD COLUMN IF NOT EXISTS hpp_snapshot              NUMERIC(18,2) NOT NULL DEFAULT 0;

ALTER TABLE public.t_penjualan_detail
  DROP CONSTRAINT IF EXISTS chk_penjualan_detail_comp_reason,
  ADD CONSTRAINT chk_penjualan_detail_comp_reason
    CHECK (
      complimentary_reason IS NULL OR complimentary_reason IN (
        'HADIAH_EVENT', 'BONUS_VIP', 'PROMO_GWP', 'KOMPENSASI_KOMPLAIN', 'SPONSORSHIP'
      )
    );

ALTER TABLE public.t_penjualan_detail
  DROP CONSTRAINT IF EXISTS chk_penjualan_detail_cost_bearer,
  ADD CONSTRAINT chk_penjualan_detail_cost_bearer
    CHECK (cost_bearer IS NULL OR cost_bearer IN ('INTERNAL', 'SUPPLIER'));

CREATE INDEX IF NOT EXISTS idx_penjualan_detail_complimentary
  ON public.t_penjualan_detail (is_complimentary, cost_bearer)
  WHERE is_complimentary = TRUE;

CREATE TABLE IF NOT EXISTS public.t_goods_issue_master (
  issue_id          BIGSERIAL PRIMARY KEY,
  tenant_id         BIGINT NOT NULL DEFAULT 1,
  no_issue          VARCHAR(30) NOT NULL UNIQUE,
  tanggal           TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  kode_pameran      VARCHAR(50) NOT NULL,
  kode_cabang       VARCHAR(50) NOT NULL,
  warehouse_id      BIGINT,
  issue_type        VARCHAR(30) NOT NULL CHECK (
                      issue_type IN (
                        'SPONSORSHIP', 'HADIAH_EVENT', 'SAMPLE_DISPLAY',
                        'WAKAF_CSR', 'KONSUMSI_INTERNAL'
                      )
                    ),
  recipient_name    VARCHAR(150) NOT NULL,
  recipient_org     VARCHAR(150),
  cost_center       VARCHAR(100) NOT NULL,
  event_code        VARCHAR(50),
  cost_bearer       VARCHAR(20) NOT NULL DEFAULT 'INTERNAL' CHECK (
                      cost_bearer IN ('INTERNAL', 'SUPPLIER')
                    ),
  status            VARCHAR(20) NOT NULL DEFAULT 'DRAFT' CHECK (
                      status IN ('DRAFT', 'APPROVED', 'VOIDED')
                    ),
  total_qty         NUMERIC(18,2) NOT NULL DEFAULT 0,
  total_hpp         NUMERIC(18,2) NOT NULL DEFAULT 0,
  total_retail_ref  NUMERIC(18,2) NOT NULL DEFAULT 0,
  notes             TEXT,
  created_by        VARCHAR(64) NOT NULL,
  created_at        TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  approved_by       VARCHAR(64),
  approved_at       TIMESTAMPTZ,
  voided_by         VARCHAR(64),
  voided_at         TIMESTAMPTZ,
  void_reason       TEXT,
  updated_at        TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.t_goods_issue_detail (
  detail_id               BIGSERIAL PRIMARY KEY,
  issue_id                BIGINT NOT NULL REFERENCES public.t_goods_issue_master(issue_id) ON DELETE CASCADE,
  seq                     INT NOT NULL DEFAULT 1,
  kode_produk             VARCHAR(50) NOT NULL,
  nama_produk             VARCHAR(200) NOT NULL,
  satuan                  VARCHAR(30),
  qty                     NUMERIC(18,2) NOT NULL CHECK (qty > 0),
  harga_retail_ref        NUMERIC(18,2) NOT NULL DEFAULT 0,
  hpp_unit                NUMERIC(18,2) NOT NULL DEFAULT 0,
  total_hpp               NUMERIC(18,2) NOT NULL DEFAULT 0,
  kode_suplier            VARCHAR(50),
  supplier_settlement_id  BIGINT,
  item_note               TEXT
);

CREATE INDEX IF NOT EXISTS idx_goods_issue_master_filter
  ON public.t_goods_issue_master (tenant_id, status, tanggal DESC, kode_pameran);

CREATE INDEX IF NOT EXISTS idx_goods_issue_detail_issue
  ON public.t_goods_issue_detail (issue_id);

CREATE INDEX IF NOT EXISTS idx_goods_issue_detail_supplier_open
  ON public.t_goods_issue_detail (kode_suplier, supplier_settlement_id)
  WHERE supplier_settlement_id IS NULL;

COMMIT;