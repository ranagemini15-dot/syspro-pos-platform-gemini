BEGIN;

-- 1. Digital PO Acknowledge fields on public.t_scm_purchase_order
ALTER TABLE public.t_scm_purchase_order
  ADD COLUMN IF NOT EXISTS supplier_ack_status VARCHAR(20) NOT NULL DEFAULT 'PENDING',
  ADD COLUMN IF NOT EXISTS supplier_ack_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS supplier_ack_by VARCHAR(100),
  ADD COLUMN IF NOT EXISTS supplier_eta_date DATE,
  ADD COLUMN IF NOT EXISTS supplier_ack_note TEXT;

COMMENT ON COLUMN public.t_scm_purchase_order.supplier_ack_status IS 'Status konfirmasi PO oleh supplier: PENDING | ACKNOWLEDGED | PARTIAL_ACK | REJECTED';
COMMENT ON COLUMN public.t_scm_purchase_order.supplier_eta_date IS 'Estimasi tanggal kirim/tiba yang dikonfirmasi supplier melalui B2B Portal';

-- 2. Advance Shipping Notice (ASN / e-Surat Jalan Digital ber-QR)
CREATE TABLE IF NOT EXISTS public.t_scm_asn_shipment (
  asn_id           BIGSERIAL PRIMARY KEY,
  tenant_id        BIGINT NOT NULL DEFAULT 1,
  entity_id        BIGINT NOT NULL,
  warehouse_id     BIGINT NOT NULL,
  po_id            BIGINT REFERENCES public.t_scm_purchase_order(po_id) ON DELETE SET NULL,
  kode_suplier     VARCHAR(50) NOT NULL,
  asn_no           VARCHAR(50) NOT NULL,
  qr_token         VARCHAR(64) NOT NULL UNIQUE,
  supplier_sj_no   VARCHAR(100),
  ship_date        DATE NOT NULL DEFAULT CURRENT_DATE,
  eta_date         DATE,
  carrier_name     VARCHAR(120),
  tracking_no      VARCHAR(120),
  driver_name      VARCHAR(120),
  driver_phone     VARCHAR(40),
  total_qty        NUMERIC(18,2) NOT NULL DEFAULT 0,
  total_colli      INTEGER NOT NULL DEFAULT 1,
  status           VARCHAR(20) NOT NULL DEFAULT 'SHIPPED',
  notes            TEXT,
  grn_id           BIGINT REFERENCES public.t_scm_goods_receipt(grn_id) ON DELETE SET NULL,
  created_by       VARCHAR(100),
  created_at       TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at       TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT uq_t_scm_asn_tenant_no UNIQUE (tenant_id, asn_no)
);

CREATE INDEX IF NOT EXISTS idx_t_scm_asn_supplier
  ON public.t_scm_asn_shipment (tenant_id, kode_suplier, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_t_scm_asn_po
  ON public.t_scm_asn_shipment (po_id)
  WHERE po_id IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_t_scm_asn_status
  ON public.t_scm_asn_shipment (tenant_id, status, created_at DESC);

CREATE TABLE IF NOT EXISTS public.t_scm_asn_shipment_item (
  asn_item_id      BIGSERIAL PRIMARY KEY,
  tenant_id        BIGINT NOT NULL DEFAULT 1,
  asn_id           BIGINT NOT NULL REFERENCES public.t_scm_asn_shipment(asn_id) ON DELETE CASCADE,
  po_item_id       BIGINT REFERENCES public.t_scm_purchase_order_item(po_item_id) ON DELETE SET NULL,
  kode_produk      VARCHAR(50) NOT NULL,
  nama_produk      VARCHAR(255),
  kode_barcode     VARCHAR(100),
  uom              VARCHAR(30) DEFAULT 'PCS',
  qty_shipped      NUMERIC(18,2) NOT NULL DEFAULT 0,
  qty_received     NUMERIC(18,2) NOT NULL DEFAULT 0,
  unit_cost        NUMERIC(18,2) NOT NULL DEFAULT 0,
  batch_no         VARCHAR(80),
  expiry_date      DATE,
  notes            TEXT
);

CREATE INDEX IF NOT EXISTS idx_t_scm_asn_item_asn
  ON public.t_scm_asn_shipment_item (asn_id);

-- 3. Extend GRN header & items with ASN reference + Discrepancy Tracking & Photo Proof
ALTER TABLE public.t_scm_goods_receipt
  ADD COLUMN IF NOT EXISTS asn_id BIGINT REFERENCES public.t_scm_asn_shipment(asn_id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS asn_no VARCHAR(50),
  ADD COLUMN IF NOT EXISTS has_discrepancy BOOLEAN NOT NULL DEFAULT FALSE,
  ADD COLUMN IF NOT EXISTS discrepancy_summary TEXT;

ALTER TABLE public.t_scm_goods_receipt_item
  ADD COLUMN IF NOT EXISTS asn_item_id BIGINT REFERENCES public.t_scm_asn_shipment_item(asn_item_id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS qty_expected NUMERIC(18,2) NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS qty_damaged NUMERIC(18,2) NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS discrepancy_reason VARCHAR(50),
  ADD COLUMN IF NOT EXISTS discrepancy_note TEXT,
  ADD COLUMN IF NOT EXISTS discrepancy_photo_url TEXT;

CREATE INDEX IF NOT EXISTS idx_t_scm_grn_asn
  ON public.t_scm_goods_receipt (asn_id)
  WHERE asn_id IS NOT NULL;

COMMIT;
