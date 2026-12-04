BEGIN;

-- =============================================================================
-- 000036_scm_inventory_request_and_grn_sources.up.sql
-- Supports real-world Group Retail & Exhibition Supply Chain flows:
--   1. Create public.t_scm_inventory_request & t_scm_inventory_request_item
--      (Store Replenishment, Event/Exhibition Support Request, Internal Procurement)
--   2. Extend public.t_scm_goods_receipt with 5 receipt_source modes:
--      - FROM_PO            (External Supplier Purchase Order)
--      - INVENTORY_REQUEST  (Fulfilling an Inventory Request)
--      - INTERNAL_PUSH      (Unsolicited drop/allocation from internal Group PT/Supplier)
--      - EVENT_SUPPORT      (Exhibition/Event stock support from Group)
--      - DIRECT_SUPPLIER    (Direct receiving from Supplier without PO)
--      plus request_id, source_entity_id, event_id & request_item_id
--   3. Extend t_erp_doc_sequence doc_type CHECK to include 'IR' & seed default 'IR'
-- =============================================================================

-- 1. Inventory Request (Permintaan Barang / Support Pameran)
CREATE TABLE IF NOT EXISTS public.t_scm_inventory_request (
    request_id           BIGSERIAL PRIMARY KEY,
    tenant_id            BIGINT        NOT NULL REFERENCES public.t_org_tenant (tenant_id) ON DELETE RESTRICT,
    request_no           VARCHAR(50)   NOT NULL,
    request_date         DATE          NOT NULL DEFAULT CURRENT_DATE,
    needed_date          DATE,
    request_type         VARCHAR(30)   NOT NULL DEFAULT 'STORE_REPLENISHMENT'
        CHECK (request_type IN ('STORE_REPLENISHMENT','EVENT_SUPPORT','INTERNAL_PROCUREMENT')),
    request_entity_id    BIGINT        NOT NULL REFERENCES public.t_org_entity (entity_id) ON DELETE RESTRICT,
    request_branch_id    BIGINT                 REFERENCES public.t_org_branch (branch_id) ON DELETE SET NULL,
    request_outlet_id    BIGINT                 REFERENCES public.t_org_outlet (outlet_id) ON DELETE SET NULL,
    request_warehouse_id BIGINT        NOT NULL REFERENCES public.t_inv_warehouse (warehouse_id) ON DELETE RESTRICT,
    source_entity_id     BIGINT                 REFERENCES public.t_org_entity (entity_id) ON DELETE SET NULL,
    source_warehouse_id  BIGINT                 REFERENCES public.t_inv_warehouse (warehouse_id) ON DELETE SET NULL,
    event_id             INTEGER                REFERENCES public.t_event (event_id) ON DELETE SET NULL,
    status               VARCHAR(30)   NOT NULL DEFAULT 'DRAFT'
        CHECK (status IN ('DRAFT','SUBMITTED','APPROVED','PARTIAL_FULFILLED','FULFILLED','CANCELLED')),
    notes                TEXT,
    approved_by          VARCHAR(50),
    approved_at          TIMESTAMPTZ,
    created_by           VARCHAR(50),
    created_at           TIMESTAMPTZ   NOT NULL DEFAULT NOW(),
    updated_by           VARCHAR(50),
    updated_at           TIMESTAMPTZ   NOT NULL DEFAULT NOW(),
    CONSTRAINT uq_scm_ir_tenant_no UNIQUE (tenant_id, request_no)
);

CREATE TABLE IF NOT EXISTS public.t_scm_inventory_request_item (
    request_item_id  BIGSERIAL PRIMARY KEY,
    tenant_id        BIGINT        NOT NULL REFERENCES public.t_org_tenant (tenant_id) ON DELETE RESTRICT,
    request_id       BIGINT        NOT NULL REFERENCES public.t_scm_inventory_request (request_id) ON DELETE CASCADE,
    seq              INTEGER       NOT NULL DEFAULT 1,
    kode_produk      VARCHAR(50)   NOT NULL REFERENCES public.t_produk (kode_produk) ON DELETE RESTRICT,
    nama_produk      VARCHAR(200),
    uom              VARCHAR(20)   NOT NULL DEFAULT 'PCS',
    qty_requested    NUMERIC(18,4) NOT NULL CHECK (qty_requested > 0),
    qty_fulfilled    NUMERIC(18,4) NOT NULL DEFAULT 0 CHECK (qty_fulfilled >= 0),
    est_unit_cost    NUMERIC(18,2) NOT NULL DEFAULT 0,
    notes            TEXT
);

CREATE INDEX IF NOT EXISTS idx_scm_ir_org_status ON public.t_scm_inventory_request (tenant_id, request_entity_id, request_warehouse_id, status, request_date DESC);
CREATE INDEX IF NOT EXISTS idx_scm_ir_item_req   ON public.t_scm_inventory_request_item (request_id, kode_produk);

-- 2. Extend public.t_scm_goods_receipt & items with 5 receipt sources & links
ALTER TABLE public.t_scm_goods_receipt
    ADD COLUMN IF NOT EXISTS receipt_source   VARCHAR(30) NOT NULL DEFAULT 'DIRECT_SUPPLIER',
    ADD COLUMN IF NOT EXISTS request_id       BIGINT,
    ADD COLUMN IF NOT EXISTS source_entity_id BIGINT,
    ADD COLUMN IF NOT EXISTS event_id         INTEGER;

ALTER TABLE public.t_scm_goods_receipt_item
    ADD COLUMN IF NOT EXISTS request_item_id  BIGINT;

UPDATE public.t_scm_goods_receipt
SET receipt_source = 'FROM_PO'
WHERE po_id IS NOT NULL AND receipt_source = 'DIRECT_SUPPLIER';

DO $$
BEGIN
    IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conrelid = 'public.t_scm_goods_receipt'::regclass AND conname = 'chk_scm_grn_receipt_source') THEN
        ALTER TABLE public.t_scm_goods_receipt
            ADD CONSTRAINT chk_scm_grn_receipt_source
            CHECK (receipt_source IN ('FROM_PO','INVENTORY_REQUEST','INTERNAL_PUSH','EVENT_SUPPORT','DIRECT_SUPPLIER'));
    END IF;
    IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conrelid = 'public.t_scm_goods_receipt'::regclass AND conname = 'fk_scm_grn_request') THEN
        ALTER TABLE public.t_scm_goods_receipt
            ADD CONSTRAINT fk_scm_grn_request FOREIGN KEY (request_id) REFERENCES public.t_scm_inventory_request (request_id) ON DELETE SET NULL;
    END IF;
    IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conrelid = 'public.t_scm_goods_receipt'::regclass AND conname = 'fk_scm_grn_source_entity') THEN
        ALTER TABLE public.t_scm_goods_receipt
            ADD CONSTRAINT fk_scm_grn_source_entity FOREIGN KEY (source_entity_id) REFERENCES public.t_org_entity (entity_id) ON DELETE SET NULL;
    END IF;
    IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conrelid = 'public.t_scm_goods_receipt'::regclass AND conname = 'fk_scm_grn_event') THEN
        ALTER TABLE public.t_scm_goods_receipt
            ADD CONSTRAINT fk_scm_grn_event FOREIGN KEY (event_id) REFERENCES public.t_event (event_id) ON DELETE SET NULL;
    END IF;
    IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conrelid = 'public.t_scm_goods_receipt_item'::regclass AND conname = 'fk_scm_grn_item_req_item') THEN
        ALTER TABLE public.t_scm_goods_receipt_item
            ADD CONSTRAINT fk_scm_grn_item_req_item FOREIGN KEY (request_item_id) REFERENCES public.t_scm_inventory_request_item (request_item_id) ON DELETE SET NULL;
    END IF;
END $$;

CREATE INDEX IF NOT EXISTS idx_scm_grn_source ON public.t_scm_goods_receipt (tenant_id, receipt_source, grn_date DESC);

-- 3. Extend t_erp_doc_sequence doc_type check to allow 'IR' (Inventory Request)
DO $$
DECLARE
    v_con TEXT;
BEGIN
    SELECT conname INTO v_con
    FROM pg_constraint
    WHERE conrelid = 'public.t_erp_doc_sequence'::regclass
      AND contype = 'c'
      AND pg_get_constraintdef(oid) LIKE '%doc_type%';

    IF v_con IS NOT NULL THEN
        EXECUTE format('ALTER TABLE public.t_erp_doc_sequence DROP CONSTRAINT %I', v_con);
    END IF;

    ALTER TABLE public.t_erp_doc_sequence
        ADD CONSTRAINT chk_erp_doc_sequence_doc_type
        CHECK (doc_type IN ('POS_INV','POS_RET','PO','IR','GRN','TRF','OPN','IC_INV','CASHFLOW'));
END $$;

INSERT INTO public.t_erp_doc_sequence (tenant_id, doc_type, prefix, period_format, padding)
SELECT t.tenant_id, 'IR', 'IR', 'YYMM', 5
FROM public.t_org_tenant t
WHERE COALESCE(t.is_active, TRUE) = TRUE
  AND NOT EXISTS (
      SELECT 1 FROM public.t_erp_doc_sequence s
      WHERE s.tenant_id = t.tenant_id AND s.entity_id IS NULL AND s.outlet_id IS NULL AND s.doc_type = 'IR'
  );

COMMIT;
