BEGIN;

-- =============================================================================
-- 000033_erp_pos_scm_database_foundation.up.sql
-- Comprehensive Multi-Tenant ERP + POS + SCM Database Foundation:
--   1. Complete tenant/entity/branch/outlet/warehouse isolation across existing
--      WMS, Pricing, Finance, RBAC, Operational, and Child tables (RLS-ready)
--   2. Link existing POS & Inventory transactions to t_inv_warehouse (warehouse_id)
--   3. Seed default warehouse bin ('MAIN') in t_inv_location for every warehouse
--   4. Create modern ERP & SCM tables:
--        - t_scm_purchase_order / t_scm_purchase_order_item
--        - t_scm_goods_receipt  / t_scm_goods_receipt_item (batch, expiry, landed cost)
--        - t_scm_stock_transfer / t_scm_stock_transfer_item (INTERNAL & INTER_COMPANY, IN_TRANSIT)
--        - t_scm_stock_opname   / t_scm_stock_opname_item
--        - t_erp_doc_sequence   (multi-entity document numbering)
--        - t_erp_intercompany_tx (inter-company settlement ledger)
--        - t_erp_journal_outbox  (transactional GL accounting outbox)
-- =============================================================================

-- -----------------------------------------------------------------------------
-- 1. EXTEND EXISTING WMS, PRICING, FINANCE, RBAC & OPERATIONAL TABLES
-- -----------------------------------------------------------------------------

-- 1A. WMS Core (t_inv_*)
ALTER TABLE public.t_inv_location
    ADD COLUMN IF NOT EXISTS tenant_id BIGINT,
    ADD COLUMN IF NOT EXISTS entity_id BIGINT;

ALTER TABLE public.t_inv_stock_on_hand
    ADD COLUMN IF NOT EXISTS tenant_id   BIGINT,
    ADD COLUMN IF NOT EXISTS entity_id   BIGINT,
    ADD COLUMN IF NOT EXISTS kode_produk VARCHAR(50);

ALTER TABLE public.t_inv_movement
    ADD COLUMN IF NOT EXISTS tenant_id              BIGINT,
    ADD COLUMN IF NOT EXISTS branch_id              BIGINT,
    ADD COLUMN IF NOT EXISTS outlet_id              BIGINT,
    ADD COLUMN IF NOT EXISTS is_intercompany        BOOLEAN NOT NULL DEFAULT FALSE,
    ADD COLUMN IF NOT EXISTS counterparty_entity_id BIGINT;

ALTER TABLE public.t_inv_transaction
    ADD COLUMN IF NOT EXISTS tenant_id   BIGINT,
    ADD COLUMN IF NOT EXISTS entity_id   BIGINT,
    ADD COLUMN IF NOT EXISTS kode_produk VARCHAR(50);

-- 1B. Multi-Level Price Lists (t_price_list / t_price_list_item)
ALTER TABLE public.t_price_list
    ADD COLUMN IF NOT EXISTS tenant_id     BIGINT,
    ADD COLUMN IF NOT EXISTS entity_id     BIGINT,
    ADD COLUMN IF NOT EXISTS branch_id     BIGINT,
    ADD COLUMN IF NOT EXISTS outlet_id     BIGINT,
    ADD COLUMN IF NOT EXISTS currency_code VARCHAR(10) NOT NULL DEFAULT 'IDR',
    ADD COLUMN IF NOT EXISTS priority      INTEGER     NOT NULL DEFAULT 10;

ALTER TABLE public.t_price_list_item
    ADD COLUMN IF NOT EXISTS tenant_id   BIGINT,
    ADD COLUMN IF NOT EXISTS kode_produk VARCHAR(50),
    ADD COLUMN IF NOT EXISTS min_qty     NUMERIC(18,4) NOT NULL DEFAULT 1;

-- 1C. Finance, Cost Center, Document Settings & Custom Roles
ALTER TABLE public.t_fin_profile
    ADD COLUMN IF NOT EXISTS tenant_id BIGINT,
    ADD COLUMN IF NOT EXISTS entity_id BIGINT;

ALTER TABLE public.t_fin_bank_account
    ADD COLUMN IF NOT EXISTS tenant_id BIGINT,
    ADD COLUMN IF NOT EXISTS entity_id BIGINT;

ALTER TABLE public.t_org_cost_center
    ADD COLUMN IF NOT EXISTS tenant_id BIGINT;

ALTER TABLE public.t_document_settings
    ADD COLUMN IF NOT EXISTS tenant_id BIGINT,
    ADD COLUMN IF NOT EXISTS entity_id BIGINT;

ALTER TABLE public.t_user_role
    ADD COLUMN IF NOT EXISTS tenant_id BIGINT;

-- 1D. Warehouse Linkage on Existing POS & Inventory Tables
ALTER TABLE public.t_penjualan_master ADD COLUMN IF NOT EXISTS warehouse_id BIGINT;
ALTER TABLE public.t_stok_lokasi      ADD COLUMN IF NOT EXISTS warehouse_id BIGINT;
ALTER TABLE public.t_stok_histori     ADD COLUMN IF NOT EXISTS warehouse_id BIGINT;
ALTER TABLE public.t_pembelian        ADD COLUMN IF NOT EXISTS warehouse_id BIGINT;
ALTER TABLE public.t_retur_master     ADD COLUMN IF NOT EXISTS warehouse_id BIGINT;

ALTER TABLE public.t_stok_pameran
    ADD COLUMN IF NOT EXISTS tenant_id    BIGINT,
    ADD COLUMN IF NOT EXISTS entity_id    BIGINT,
    ADD COLUMN IF NOT EXISTS branch_id    BIGINT,
    ADD COLUMN IF NOT EXISTS outlet_id    BIGINT,
    ADD COLUMN IF NOT EXISTS warehouse_id BIGINT;

ALTER TABLE public.t_so_master
    ADD COLUMN IF NOT EXISTS tenant_id    BIGINT,
    ADD COLUMN IF NOT EXISTS entity_id    BIGINT,
    ADD COLUMN IF NOT EXISTS branch_id    BIGINT,
    ADD COLUMN IF NOT EXISTS outlet_id    BIGINT,
    ADD COLUMN IF NOT EXISTS warehouse_id BIGINT;

ALTER TABLE public.t_pindah_out_master
    ADD COLUMN IF NOT EXISTS tenant_id    BIGINT,
    ADD COLUMN IF NOT EXISTS entity_id    BIGINT,
    ADD COLUMN IF NOT EXISTS branch_id    BIGINT,
    ADD COLUMN IF NOT EXISTS outlet_id    BIGINT,
    ADD COLUMN IF NOT EXISTS warehouse_id BIGINT;

ALTER TABLE public.t_pindah_in_master
    ADD COLUMN IF NOT EXISTS tenant_id    BIGINT,
    ADD COLUMN IF NOT EXISTS entity_id    BIGINT,
    ADD COLUMN IF NOT EXISTS branch_id    BIGINT,
    ADD COLUMN IF NOT EXISTS outlet_id    BIGINT,
    ADD COLUMN IF NOT EXISTS warehouse_id BIGINT;

-- 1E. Remaining Transaction, Audit, CRM & Child Tables (PostgreSQL RLS-Ready)
ALTER TABLE public.t_transaction_cancel
    ADD COLUMN IF NOT EXISTS tenant_id BIGINT,
    ADD COLUMN IF NOT EXISTS entity_id BIGINT,
    ADD COLUMN IF NOT EXISTS branch_id BIGINT,
    ADD COLUMN IF NOT EXISTS outlet_id BIGINT;

ALTER TABLE public.t_sales_event_commission
    ADD COLUMN IF NOT EXISTS tenant_id BIGINT,
    ADD COLUMN IF NOT EXISTS entity_id BIGINT,
    ADD COLUMN IF NOT EXISTS branch_id BIGINT,
    ADD COLUMN IF NOT EXISTS outlet_id BIGINT;

ALTER TABLE public.t_qris_log
    ADD COLUMN IF NOT EXISTS tenant_id BIGINT,
    ADD COLUMN IF NOT EXISTS entity_id BIGINT,
    ADD COLUMN IF NOT EXISTS branch_id BIGINT,
    ADD COLUMN IF NOT EXISTS outlet_id BIGINT;

ALTER TABLE public.t_penjualan_detail       ADD COLUMN IF NOT EXISTS tenant_id BIGINT;
ALTER TABLE public.t_payment                ADD COLUMN IF NOT EXISTS tenant_id BIGINT;
ALTER TABLE public.t_penjualan_discount_log ADD COLUMN IF NOT EXISTS tenant_id BIGINT;
ALTER TABLE public.t_customer_membership    ADD COLUMN IF NOT EXISTS tenant_id BIGINT;
ALTER TABLE public.t_customer_loyalty_points ADD COLUMN IF NOT EXISTS tenant_id BIGINT;
ALTER TABLE public.t_promotions             ADD COLUMN IF NOT EXISTS tenant_id BIGINT, ADD COLUMN IF NOT EXISTS entity_id BIGINT;

-- -----------------------------------------------------------------------------
-- 2. BACKFILL EXISTING DATA & SEED DEFAULT WAREHOUSE BINS ('MAIN')
-- -----------------------------------------------------------------------------
DO $$
DECLARE
    v_primary_tenant BIGINT;
    wh_rec RECORD;
BEGIN
    SELECT MIN(tenant_id) INTO v_primary_tenant
    FROM public.t_org_tenant
    WHERE COALESCE(is_active, TRUE) = TRUE;
    IF v_primary_tenant IS NULL THEN
        v_primary_tenant := 1;
    END IF;

    -- Seed default 'MAIN' storage bin in t_inv_location for every warehouse
    FOR wh_rec IN
        SELECT w.warehouse_id, w.tenant_id, w.entity_id
        FROM public.t_inv_warehouse w
        WHERE NOT EXISTS (
            SELECT 1 FROM public.t_inv_location l
            WHERE l.warehouse_id = w.warehouse_id AND UPPER(l.location_code) = 'MAIN'
        )
    LOOP
        INSERT INTO public.t_inv_location (
            warehouse_id, tenant_id, entity_id, location_code, location_name, location_type, is_active
        )
        VALUES (
            wh_rec.warehouse_id, COALESCE(wh_rec.tenant_id, v_primary_tenant), wh_rec.entity_id,
            'MAIN', 'Lokasi Utama Gudang', 'STORAGE', TRUE
        );
    END LOOP;

    -- Backfill warehouse_id from t_org_outlet.default_warehouse_id
    UPDATE public.t_penjualan_master m
    SET warehouse_id = o.default_warehouse_id
    FROM public.t_org_outlet o
    WHERE m.outlet_id = o.outlet_id AND m.warehouse_id IS NULL AND o.default_warehouse_id IS NOT NULL;

    UPDATE public.t_stok_lokasi sl
    SET warehouse_id = o.default_warehouse_id
    FROM public.t_org_outlet o
    WHERE sl.outlet_id = o.outlet_id AND sl.warehouse_id IS NULL AND o.default_warehouse_id IS NOT NULL;

    UPDATE public.t_stok_histori sh
    SET warehouse_id = o.default_warehouse_id
    FROM public.t_org_outlet o
    WHERE sh.outlet_id = o.outlet_id AND sh.warehouse_id IS NULL AND o.default_warehouse_id IS NOT NULL;

    UPDATE public.t_pembelian pb
    SET warehouse_id = o.default_warehouse_id
    FROM public.t_org_outlet o
    WHERE pb.outlet_id = o.outlet_id AND pb.warehouse_id IS NULL AND o.default_warehouse_id IS NOT NULL;

    UPDATE public.t_retur_master rm
    SET warehouse_id = o.default_warehouse_id
    FROM public.t_org_outlet o
    WHERE rm.outlet_id = o.outlet_id AND rm.warehouse_id IS NULL AND o.default_warehouse_id IS NOT NULL;

    -- Backfill t_stok_pameran, t_so_master, t_pindah_out_master, t_pindah_in_master
    UPDATE public.t_stok_pameran sp
    SET tenant_id = o.tenant_id, entity_id = o.entity_id, branch_id = o.branch_id,
        outlet_id = o.outlet_id, warehouse_id = o.default_warehouse_id
    FROM public.t_org_outlet o
    WHERE LOWER(BTRIM(COALESCE(sp.kode_pameran, ''))) = LOWER(BTRIM(o.outlet_code))
      AND sp.outlet_id IS NULL;
    UPDATE public.t_stok_pameran SET tenant_id = v_primary_tenant WHERE tenant_id IS NULL;

    UPDATE public.t_so_master so
    SET tenant_id = o.tenant_id, entity_id = o.entity_id, branch_id = o.branch_id,
        outlet_id = o.outlet_id, warehouse_id = o.default_warehouse_id
    FROM public.t_org_outlet o
    WHERE LOWER(BTRIM(COALESCE(so.kode_pameran, ''))) = LOWER(BTRIM(o.outlet_code))
      AND so.outlet_id IS NULL;
    UPDATE public.t_so_master SET tenant_id = v_primary_tenant WHERE tenant_id IS NULL;

    UPDATE public.t_pindah_out_master po
    SET tenant_id = o.tenant_id, entity_id = o.entity_id, branch_id = o.branch_id,
        outlet_id = o.outlet_id, warehouse_id = o.default_warehouse_id
    FROM public.t_org_outlet o
    WHERE LOWER(BTRIM(COALESCE(po.kode_pameran, ''))) = LOWER(BTRIM(o.outlet_code))
      AND po.outlet_id IS NULL;
    UPDATE public.t_pindah_out_master SET tenant_id = v_primary_tenant WHERE tenant_id IS NULL;

    UPDATE public.t_pindah_in_master pi
    SET tenant_id = o.tenant_id, entity_id = o.entity_id, branch_id = o.branch_id,
        outlet_id = o.outlet_id, warehouse_id = o.default_warehouse_id
    FROM public.t_org_outlet o
    WHERE LOWER(BTRIM(COALESCE(pi.kode_pameran, ''))) = LOWER(BTRIM(o.outlet_code))
      AND pi.outlet_id IS NULL;
    UPDATE public.t_pindah_in_master SET tenant_id = v_primary_tenant WHERE tenant_id IS NULL;

    -- Backfill Transaction / Cancel / Payment / Detail / Loyalty tables from parents
    UPDATE public.t_transaction_cancel tc
    SET tenant_id = COALESCE(m.tenant_id, v_primary_tenant),
        entity_id = m.entity_id, branch_id = m.branch_id, outlet_id = m.outlet_id
    FROM public.t_penjualan_master m
    WHERE tc.kode_penjualan = m.kode_penjualan AND tc.tenant_id IS NULL;
    UPDATE public.t_transaction_cancel SET tenant_id = v_primary_tenant WHERE tenant_id IS NULL;

    UPDATE public.t_qris_log ql
    SET tenant_id = COALESCE(m.tenant_id, v_primary_tenant),
        entity_id = m.entity_id, branch_id = m.branch_id, outlet_id = m.outlet_id
    FROM public.t_penjualan_master m
    WHERE ql.kode_penjualan = m.kode_penjualan AND ql.tenant_id IS NULL;
    UPDATE public.t_qris_log SET tenant_id = v_primary_tenant WHERE tenant_id IS NULL;

    UPDATE public.t_penjualan_detail d
    SET tenant_id = COALESCE(m.tenant_id, v_primary_tenant)
    FROM public.t_penjualan_master m
    WHERE d.kode_penjualan = m.kode_penjualan AND d.tenant_id IS NULL;
    UPDATE public.t_penjualan_detail SET tenant_id = v_primary_tenant WHERE tenant_id IS NULL;

    UPDATE public.t_payment p
    SET tenant_id = COALESCE(m.tenant_id, v_primary_tenant)
    FROM public.t_penjualan_master m
    WHERE p.kode_penjualan = m.kode_penjualan AND p.tenant_id IS NULL;
    UPDATE public.t_payment SET tenant_id = v_primary_tenant WHERE tenant_id IS NULL;

    UPDATE public.t_penjualan_discount_log dl
    SET tenant_id = COALESCE(m.tenant_id, v_primary_tenant)
    FROM public.t_penjualan_master m
    WHERE dl.kode_penjualan = m.kode_penjualan AND dl.tenant_id IS NULL;
    UPDATE public.t_penjualan_discount_log SET tenant_id = v_primary_tenant WHERE tenant_id IS NULL;

    UPDATE public.t_customer_membership cm
    SET tenant_id = COALESCE(c.tenant_id, v_primary_tenant)
    FROM public.t_customer c
    WHERE BTRIM(cm.customer_id::text) = BTRIM(c.customer_id::text) AND cm.tenant_id IS NULL;
    UPDATE public.t_customer_membership SET tenant_id = v_primary_tenant WHERE tenant_id IS NULL;

    UPDATE public.t_customer_loyalty_points lp
    SET tenant_id = COALESCE(c.tenant_id, v_primary_tenant)
    FROM public.t_customer c
    WHERE BTRIM(lp.customer_id::text) = BTRIM(c.customer_id::text) AND lp.tenant_id IS NULL;
    UPDATE public.t_customer_loyalty_points SET tenant_id = v_primary_tenant WHERE tenant_id IS NULL;

    UPDATE public.t_sales_event_commission SET tenant_id = v_primary_tenant WHERE tenant_id IS NULL;
    UPDATE public.t_promotions SET tenant_id = v_primary_tenant WHERE tenant_id IS NULL;
END $$;

-- -----------------------------------------------------------------------------
-- 3. NEW MODERN SCM TABLES (PROCUREMENT, GRN, STOCK TRANSFER, STOCK OPNAME)
-- -----------------------------------------------------------------------------

-- 3A. Purchase Order (Procurement)
CREATE TABLE IF NOT EXISTS public.t_scm_purchase_order (
    po_id            BIGSERIAL PRIMARY KEY,
    tenant_id        BIGINT        NOT NULL REFERENCES public.t_org_tenant (tenant_id) ON DELETE RESTRICT,
    entity_id        BIGINT        NOT NULL REFERENCES public.t_org_entity (entity_id) ON DELETE RESTRICT,
    branch_id        BIGINT                 REFERENCES public.t_org_branch (branch_id) ON DELETE SET NULL,
    outlet_id        BIGINT                 REFERENCES public.t_org_outlet (outlet_id) ON DELETE SET NULL,
    warehouse_id     BIGINT        NOT NULL REFERENCES public.t_inv_warehouse (warehouse_id) ON DELETE RESTRICT,
    po_no            VARCHAR(50)   NOT NULL,
    po_date          DATE          NOT NULL DEFAULT CURRENT_DATE,
    expected_date    DATE,
    kode_suplier     VARCHAR(50)            REFERENCES public.t_suplier (kode_suplier) ON DELETE RESTRICT,
    supplier_name    VARCHAR(150),
    currency_code    VARCHAR(10)   NOT NULL DEFAULT 'IDR',
    payment_term_day INTEGER       NOT NULL DEFAULT 0,
    subtotal         NUMERIC(18,2) NOT NULL DEFAULT 0,
    discount_amount  NUMERIC(18,2) NOT NULL DEFAULT 0,
    tax_amount       NUMERIC(18,2) NOT NULL DEFAULT 0,
    grand_total      NUMERIC(18,2) NOT NULL DEFAULT 0,
    status           VARCHAR(30)   NOT NULL DEFAULT 'DRAFT'
        CHECK (status IN ('DRAFT','SUBMITTED','APPROVED','PARTIAL_RECEIVED','RECEIVED','CLOSED','CANCELLED')),
    notes            TEXT,
    approved_by      VARCHAR(50),
    approved_at      TIMESTAMPTZ,
    created_by       VARCHAR(50),
    created_at       TIMESTAMPTZ   NOT NULL DEFAULT NOW(),
    updated_by       VARCHAR(50),
    updated_at       TIMESTAMPTZ   NOT NULL DEFAULT NOW(),
    CONSTRAINT uq_scm_po_tenant_no UNIQUE (tenant_id, po_no)
);

CREATE TABLE IF NOT EXISTS public.t_scm_purchase_order_item (
    po_item_id       BIGSERIAL PRIMARY KEY,
    tenant_id        BIGINT        NOT NULL REFERENCES public.t_org_tenant (tenant_id) ON DELETE RESTRICT,
    po_id            BIGINT        NOT NULL REFERENCES public.t_scm_purchase_order (po_id) ON DELETE CASCADE,
    seq              INTEGER       NOT NULL DEFAULT 1,
    kode_produk      VARCHAR(50)   NOT NULL REFERENCES public.t_produk (kode_produk) ON DELETE RESTRICT,
    nama_produk      VARCHAR(200),
    uom              VARCHAR(20)   NOT NULL DEFAULT 'PCS',
    qty_ordered      NUMERIC(18,4) NOT NULL CHECK (qty_ordered > 0),
    qty_received     NUMERIC(18,4) NOT NULL DEFAULT 0 CHECK (qty_received >= 0),
    unit_cost        NUMERIC(18,2) NOT NULL DEFAULT 0,
    discount_pct     NUMERIC(6,2)  NOT NULL DEFAULT 0,
    tax_pct          NUMERIC(6,2)  NOT NULL DEFAULT 0,
    line_total       NUMERIC(18,2) NOT NULL DEFAULT 0,
    notes            TEXT
);

-- 3B. Goods Receipt Note (GRN — Receiving with Batch, Expiry & Landed Cost)
CREATE TABLE IF NOT EXISTS public.t_scm_goods_receipt (
    grn_id           BIGSERIAL PRIMARY KEY,
    tenant_id        BIGINT        NOT NULL REFERENCES public.t_org_tenant (tenant_id) ON DELETE RESTRICT,
    entity_id        BIGINT        NOT NULL REFERENCES public.t_org_entity (entity_id) ON DELETE RESTRICT,
    branch_id        BIGINT                 REFERENCES public.t_org_branch (branch_id) ON DELETE SET NULL,
    outlet_id        BIGINT                 REFERENCES public.t_org_outlet (outlet_id) ON DELETE SET NULL,
    warehouse_id     BIGINT        NOT NULL REFERENCES public.t_inv_warehouse (warehouse_id) ON DELETE RESTRICT,
    po_id            BIGINT                 REFERENCES public.t_scm_purchase_order (po_id) ON DELETE SET NULL,
    grn_no           VARCHAR(50)   NOT NULL,
    grn_date         DATE          NOT NULL DEFAULT CURRENT_DATE,
    supplier_doc_no  VARCHAR(80),
    kode_suplier     VARCHAR(50)            REFERENCES public.t_suplier (kode_suplier) ON DELETE RESTRICT,
    total_qty        NUMERIC(18,4) NOT NULL DEFAULT 0,
    total_cost       NUMERIC(18,2) NOT NULL DEFAULT 0,
    landed_cost_add  NUMERIC(18,2) NOT NULL DEFAULT 0,
    status           VARCHAR(20)   NOT NULL DEFAULT 'POSTED'
        CHECK (status IN ('DRAFT','POSTED','CANCELLED')),
    notes            TEXT,
    received_by      VARCHAR(50),
    created_at       TIMESTAMPTZ   NOT NULL DEFAULT NOW(),
    updated_at       TIMESTAMPTZ   NOT NULL DEFAULT NOW(),
    CONSTRAINT uq_scm_grn_tenant_no UNIQUE (tenant_id, grn_no)
);

CREATE TABLE IF NOT EXISTS public.t_scm_goods_receipt_item (
    grn_item_id      BIGSERIAL PRIMARY KEY,
    tenant_id        BIGINT        NOT NULL REFERENCES public.t_org_tenant (tenant_id) ON DELETE RESTRICT,
    grn_id           BIGINT        NOT NULL REFERENCES public.t_scm_goods_receipt (grn_id) ON DELETE CASCADE,
    po_item_id       BIGINT                 REFERENCES public.t_scm_purchase_order_item (po_item_id) ON DELETE SET NULL,
    location_id      BIGINT                 REFERENCES public.t_inv_location (location_id) ON DELETE SET NULL,
    kode_produk      VARCHAR(50)   NOT NULL REFERENCES public.t_produk (kode_produk) ON DELETE RESTRICT,
    qty_received     NUMERIC(18,4) NOT NULL CHECK (qty_received > 0),
    unit_cost        NUMERIC(18,2) NOT NULL DEFAULT 0,
    landed_unit_cost NUMERIC(18,2) NOT NULL DEFAULT 0,
    batch_no         VARCHAR(60),
    expiry_date      DATE,
    notes            TEXT
);

-- 3C. Multi-Warehouse & Inter-Company Stock Transfer (with In-Transit Tracking)
CREATE TABLE IF NOT EXISTS public.t_scm_stock_transfer (
    transfer_id        BIGSERIAL PRIMARY KEY,
    tenant_id          BIGINT        NOT NULL REFERENCES public.t_org_tenant (tenant_id) ON DELETE RESTRICT,
    transfer_no        VARCHAR(50)   NOT NULL,
    transfer_date      DATE          NOT NULL DEFAULT CURRENT_DATE,
    transfer_mode      VARCHAR(20)   NOT NULL DEFAULT 'INTERNAL'
        CHECK (transfer_mode IN ('INTERNAL','INTER_COMPANY','CONSIGNMENT_EVENT')),
    from_entity_id     BIGINT        NOT NULL REFERENCES public.t_org_entity (entity_id) ON DELETE RESTRICT,
    from_branch_id     BIGINT                 REFERENCES public.t_org_branch (branch_id) ON DELETE SET NULL,
    from_outlet_id     BIGINT                 REFERENCES public.t_org_outlet (outlet_id) ON DELETE SET NULL,
    from_warehouse_id  BIGINT        NOT NULL REFERENCES public.t_inv_warehouse (warehouse_id) ON DELETE RESTRICT,
    to_entity_id       BIGINT        NOT NULL REFERENCES public.t_org_entity (entity_id) ON DELETE RESTRICT,
    to_branch_id       BIGINT                 REFERENCES public.t_org_branch (branch_id) ON DELETE SET NULL,
    to_outlet_id       BIGINT                 REFERENCES public.t_org_outlet (outlet_id) ON DELETE SET NULL,
    to_warehouse_id    BIGINT        NOT NULL REFERENCES public.t_inv_warehouse (warehouse_id) ON DELETE RESTRICT,
    status             VARCHAR(30)   NOT NULL DEFAULT 'DRAFT'
        CHECK (status IN ('DRAFT','APPROVED','IN_TRANSIT','PARTIAL_RECEIVED','RECEIVED','CANCELLED')),
    shipped_at         TIMESTAMPTZ,
    shipped_by         VARCHAR(50),
    received_at        TIMESTAMPTZ,
    received_by        VARCHAR(50),
    total_qty_shipped  NUMERIC(18,4) NOT NULL DEFAULT 0,
    total_qty_received NUMERIC(18,4) NOT NULL DEFAULT 0,
    total_value        NUMERIC(18,2) NOT NULL DEFAULT 0,
    notes              TEXT,
    created_by         VARCHAR(50),
    created_at         TIMESTAMPTZ   NOT NULL DEFAULT NOW(),
    updated_at         TIMESTAMPTZ   NOT NULL DEFAULT NOW(),
    CONSTRAINT uq_scm_transfer_tenant_no UNIQUE (tenant_id, transfer_no),
    CONSTRAINT chk_scm_transfer_diff_wh  CHECK (from_warehouse_id <> to_warehouse_id)
);

CREATE TABLE IF NOT EXISTS public.t_scm_stock_transfer_item (
    transfer_item_id BIGSERIAL PRIMARY KEY,
    tenant_id        BIGINT        NOT NULL REFERENCES public.t_org_tenant (tenant_id) ON DELETE RESTRICT,
    transfer_id      BIGINT        NOT NULL REFERENCES public.t_scm_stock_transfer (transfer_id) ON DELETE CASCADE,
    kode_produk      VARCHAR(50)   NOT NULL REFERENCES public.t_produk (kode_produk) ON DELETE RESTRICT,
    from_location_id BIGINT                 REFERENCES public.t_inv_location (location_id) ON DELETE SET NULL,
    to_location_id   BIGINT                 REFERENCES public.t_inv_location (location_id) ON DELETE SET NULL,
    batch_no         VARCHAR(60),
    expiry_date      DATE,
    qty_requested    NUMERIC(18,4) NOT NULL DEFAULT 0,
    qty_shipped      NUMERIC(18,4) NOT NULL DEFAULT 0,
    qty_received     NUMERIC(18,4) NOT NULL DEFAULT 0,
    unit_cost        NUMERIC(18,2) NOT NULL DEFAULT 0,
    transfer_price   NUMERIC(18,2) NOT NULL DEFAULT 0,
    notes            TEXT
);

-- 3D. Structured Cycle Count / Stock Opname Session
CREATE TABLE IF NOT EXISTS public.t_scm_stock_opname (
    opname_id        BIGSERIAL PRIMARY KEY,
    tenant_id        BIGINT        NOT NULL REFERENCES public.t_org_tenant (tenant_id) ON DELETE RESTRICT,
    entity_id        BIGINT        NOT NULL REFERENCES public.t_org_entity (entity_id) ON DELETE RESTRICT,
    branch_id        BIGINT                 REFERENCES public.t_org_branch (branch_id) ON DELETE SET NULL,
    outlet_id        BIGINT                 REFERENCES public.t_org_outlet (outlet_id) ON DELETE SET NULL,
    warehouse_id     BIGINT        NOT NULL REFERENCES public.t_inv_warehouse (warehouse_id) ON DELETE RESTRICT,
    opname_no        VARCHAR(50)   NOT NULL,
    opname_date      DATE          NOT NULL DEFAULT CURRENT_DATE,
    opname_scope     VARCHAR(20)   NOT NULL DEFAULT 'FULL' CHECK (opname_scope IN ('FULL','CYCLE','SPOT')),
    status           VARCHAR(20)   NOT NULL DEFAULT 'DRAFT' CHECK (status IN ('DRAFT','COUNTING','POSTED','CANCELLED')),
    total_items      INTEGER       NOT NULL DEFAULT 0,
    variance_value   NUMERIC(18,2) NOT NULL DEFAULT 0,
    notes            TEXT,
    counted_by       VARCHAR(50),
    approved_by      VARCHAR(50),
    posted_at        TIMESTAMPTZ,
    created_at       TIMESTAMPTZ   NOT NULL DEFAULT NOW(),
    updated_at       TIMESTAMPTZ   NOT NULL DEFAULT NOW(),
    CONSTRAINT uq_scm_opname_tenant_no UNIQUE (tenant_id, opname_no)
);

CREATE TABLE IF NOT EXISTS public.t_scm_stock_opname_item (
    opname_item_id   BIGSERIAL PRIMARY KEY,
    tenant_id        BIGINT        NOT NULL REFERENCES public.t_org_tenant (tenant_id) ON DELETE RESTRICT,
    opname_id        BIGINT        NOT NULL REFERENCES public.t_scm_stock_opname (opname_id) ON DELETE CASCADE,
    location_id      BIGINT                 REFERENCES public.t_inv_location (location_id) ON DELETE SET NULL,
    kode_produk      VARCHAR(50)   NOT NULL REFERENCES public.t_produk (kode_produk) ON DELETE RESTRICT,
    batch_no         VARCHAR(60),
    qty_system       NUMERIC(18,4) NOT NULL DEFAULT 0,
    qty_counted      NUMERIC(18,4) NOT NULL DEFAULT 0,
    qty_variance     NUMERIC(18,4) GENERATED ALWAYS AS (qty_counted - qty_system) STORED,
    unit_cost_hpp    NUMERIC(18,2) NOT NULL DEFAULT 0,
    variance_value   NUMERIC(18,2) GENERATED ALWAYS AS ((qty_counted - qty_system) * unit_cost_hpp) STORED,
    reason           VARCHAR(200)
);

-- -----------------------------------------------------------------------------
-- 4. NEW ERP GOVERNANCE & FINANCE TABLES (DOC SEQUENCE, INTER-CO, GL OUTBOX)
-- -----------------------------------------------------------------------------

-- 4A. Multi-Tenant / Multi-Entity Document Numbering Engine
CREATE TABLE IF NOT EXISTS public.t_erp_doc_sequence (
    sequence_id      BIGSERIAL PRIMARY KEY,
    tenant_id        BIGINT      NOT NULL REFERENCES public.t_org_tenant (tenant_id) ON DELETE RESTRICT,
    entity_id        BIGINT               REFERENCES public.t_org_entity (entity_id) ON DELETE CASCADE,
    outlet_id        BIGINT               REFERENCES public.t_org_outlet (outlet_id) ON DELETE CASCADE,
    doc_type         VARCHAR(30) NOT NULL
        CHECK (doc_type IN ('POS_INV','POS_RET','PO','GRN','TRF','OPN','IC_INV','CASHFLOW')),
    prefix           VARCHAR(20) NOT NULL,
    period_format    VARCHAR(12) NOT NULL DEFAULT 'YYMM',
    current_period   VARCHAR(12) NOT NULL DEFAULT '',
    last_number      BIGINT      NOT NULL DEFAULT 0,
    padding          INTEGER     NOT NULL DEFAULT 5,
    is_active        BOOLEAN     NOT NULL DEFAULT TRUE,
    updated_at       TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE UNIQUE INDEX IF NOT EXISTS uq_erp_doc_sequence_scope
    ON public.t_erp_doc_sequence (tenant_id, COALESCE(entity_id, 0), COALESCE(outlet_id, 0), doc_type);

-- Seed baseline tenant-level sequences for primary tenant
INSERT INTO public.t_erp_doc_sequence (tenant_id, doc_type, prefix, period_format, padding)
SELECT t.tenant_id, v.doc_type, v.prefix, 'YYMM', 5
FROM public.t_org_tenant t
CROSS JOIN (
    VALUES
        ('POS_INV',  'PJL'),
        ('POS_RET',  'RET'),
        ('PO',       'PO'),
        ('GRN',      'GRN'),
        ('TRF',      'TRF'),
        ('OPN',      'OPN'),
        ('IC_INV',   'IC'),
        ('CASHFLOW', 'KAS')
) AS v(doc_type, prefix)
WHERE COALESCE(t.is_active, TRUE) = TRUE
  AND NOT EXISTS (
      SELECT 1 FROM public.t_erp_doc_sequence s
      WHERE s.tenant_id = t.tenant_id
        AND s.entity_id IS NULL
        AND s.outlet_id IS NULL
        AND s.doc_type = v.doc_type
  );

-- 4B. Inter-Company Settlement Ledger (when goods/services cross Entity boundaries)
CREATE TABLE IF NOT EXISTS public.t_erp_intercompany_tx (
    interco_id        BIGSERIAL PRIMARY KEY,
    tenant_id         BIGINT        NOT NULL REFERENCES public.t_org_tenant (tenant_id) ON DELETE RESTRICT,
    seller_entity_id  BIGINT        NOT NULL REFERENCES public.t_org_entity (entity_id) ON DELETE RESTRICT,
    buyer_entity_id   BIGINT        NOT NULL REFERENCES public.t_org_entity (entity_id) ON DELETE RESTRICT,
    transfer_id       BIGINT                 REFERENCES public.t_scm_stock_transfer (transfer_id) ON DELETE SET NULL,
    seller_invoice_no VARCHAR(60)   NOT NULL,
    buyer_bill_no     VARCHAR(60),
    tx_date           DATE          NOT NULL DEFAULT CURRENT_DATE,
    currency_code     VARCHAR(10)   NOT NULL DEFAULT 'IDR',
    subtotal_amount   NUMERIC(18,2) NOT NULL DEFAULT 0,
    tax_amount        NUMERIC(18,2) NOT NULL DEFAULT 0,
    total_amount      NUMERIC(18,2) NOT NULL DEFAULT 0,
    paid_amount       NUMERIC(18,2) NOT NULL DEFAULT 0,
    settlement_status VARCHAR(20)   NOT NULL DEFAULT 'OPEN'
        CHECK (settlement_status IN ('OPEN','PARTIAL','SETTLED','CANCELLED')),
    settled_at        TIMESTAMPTZ,
    notes             TEXT,
    created_by        VARCHAR(50),
    created_at        TIMESTAMPTZ   NOT NULL DEFAULT NOW(),
    updated_at        TIMESTAMPTZ   NOT NULL DEFAULT NOW(),
    CONSTRAINT chk_erp_interco_diff_entity CHECK (seller_entity_id <> buyer_entity_id),
    CONSTRAINT uq_erp_interco_seller_inv   UNIQUE (tenant_id, seller_invoice_no)
);

-- 4C. Accounting / General Ledger Transactional Outbox
CREATE TABLE IF NOT EXISTS public.t_erp_journal_outbox (
    outbox_id        BIGSERIAL PRIMARY KEY,
    tenant_id        BIGINT        NOT NULL REFERENCES public.t_org_tenant (tenant_id) ON DELETE RESTRICT,
    entity_id        BIGINT        NOT NULL REFERENCES public.t_org_entity (entity_id) ON DELETE RESTRICT,
    branch_id        BIGINT                 REFERENCES public.t_org_branch (branch_id) ON DELETE SET NULL,
    outlet_id        BIGINT                 REFERENCES public.t_org_outlet (outlet_id) ON DELETE SET NULL,
    source_module    VARCHAR(30)   NOT NULL
        CHECK (source_module IN ('POS_SALE','POS_VOID','POS_RETURN','GRN','COGS','TRANSFER','INTERCO','CASHFLOW','EXPENSE','OPNAME')),
    source_doc_no    VARCHAR(60)   NOT NULL,
    posting_date     DATE          NOT NULL DEFAULT CURRENT_DATE,
    currency_code    VARCHAR(10)   NOT NULL DEFAULT 'IDR',
    total_debit      NUMERIC(18,2) NOT NULL DEFAULT 0,
    total_credit     NUMERIC(18,2) NOT NULL DEFAULT 0,
    payload_json     JSONB         NOT NULL DEFAULT '{}'::jsonb,
    status           VARCHAR(20)   NOT NULL DEFAULT 'PENDING'
        CHECK (status IN ('PENDING','POSTED','FAILED','SKIPPED')),
    external_ref_no  VARCHAR(100),
    error_message    TEXT,
    retry_count      INTEGER       NOT NULL DEFAULT 0,
    created_at       TIMESTAMPTZ   NOT NULL DEFAULT NOW(),
    posted_at        TIMESTAMPTZ,
    CONSTRAINT uq_erp_journal_outbox_idemp UNIQUE (tenant_id, source_module, source_doc_no)
);

-- -----------------------------------------------------------------------------
-- 5. FOREIGN KEYS & PERFORMANCE INDEXES FOR EXTENDED & NEW TABLES
-- -----------------------------------------------------------------------------
DO $$
DECLARE
    v_tbl TEXT;
BEGIN
    FOREACH v_tbl IN ARRAY ARRAY[
        't_inv_location', 't_inv_stock_on_hand', 't_inv_movement', 't_inv_transaction',
        't_price_list', 't_price_list_item', 't_fin_profile', 't_fin_bank_account',
        't_org_cost_center', 't_document_settings', 't_user_role',
        't_stok_pameran', 't_so_master', 't_pindah_out_master', 't_pindah_in_master',
        't_transaction_cancel', 't_sales_event_commission', 't_qris_log',
        't_penjualan_detail', 't_payment', 't_penjualan_discount_log',
        't_customer_membership', 't_customer_loyalty_points', 't_promotions'
    ]
    LOOP
        IF NOT EXISTS (
            SELECT 1 FROM pg_constraint
            WHERE conrelid = ('public.' || v_tbl)::regclass
              AND conname = 'fk_' || v_tbl || '_tenant'
        ) THEN
            EXECUTE format(
                'ALTER TABLE public.%I ADD CONSTRAINT %I FOREIGN KEY (tenant_id) REFERENCES public.t_org_tenant (tenant_id) ON DELETE RESTRICT',
                v_tbl, 'fk_' || v_tbl || '_tenant'
            );
        END IF;
    END LOOP;
END $$;

DO $$
DECLARE
    v_tbl TEXT;
BEGIN
    FOREACH v_tbl IN ARRAY ARRAY[
        't_penjualan_master', 't_stok_lokasi', 't_stok_histori', 't_pembelian',
        't_retur_master', 't_stok_pameran', 't_so_master', 't_pindah_out_master', 't_pindah_in_master'
    ]
    LOOP
        IF NOT EXISTS (
            SELECT 1 FROM pg_constraint
            WHERE conrelid = ('public.' || v_tbl)::regclass
              AND conname = 'fk_' || v_tbl || '_warehouse'
        ) THEN
            EXECUTE format(
                'ALTER TABLE public.%I ADD CONSTRAINT %I FOREIGN KEY (warehouse_id) REFERENCES public.t_inv_warehouse (warehouse_id) ON DELETE SET NULL',
                v_tbl, 'fk_' || v_tbl || '_warehouse'
            );
        END IF;
    END LOOP;
END $$;

-- Indexes on extended & new ERP/SCM tables
CREATE INDEX IF NOT EXISTS idx_inv_location_tenant_wh        ON public.t_inv_location (tenant_id, warehouse_id);
CREATE INDEX IF NOT EXISTS idx_inv_soh_tenant_wh_prod        ON public.t_inv_stock_on_hand (tenant_id, warehouse_id, kode_produk);
CREATE INDEX IF NOT EXISTS idx_inv_movement_tenant_entity    ON public.t_inv_movement (tenant_id, entity_id, movement_date DESC);
CREATE INDEX IF NOT EXISTS idx_inv_tx_tenant_wh_prod         ON public.t_inv_transaction (tenant_id, warehouse_id, kode_produk, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_price_list_scope              ON public.t_price_list (tenant_id, entity_id, branch_id, outlet_id, is_active);
CREATE INDEX IF NOT EXISTS idx_price_list_item_prod          ON public.t_price_list_item (tenant_id, price_list_id, kode_produk);
CREATE INDEX IF NOT EXISTS idx_penjualan_detail_tenant       ON public.t_penjualan_detail (tenant_id, kode_penjualan);
CREATE INDEX IF NOT EXISTS idx_payment_tenant                ON public.t_payment (tenant_id, kode_penjualan);
CREATE INDEX IF NOT EXISTS idx_stok_lokasi_wh                ON public.t_stok_lokasi (tenant_id, warehouse_id, kode_produk);
CREATE INDEX IF NOT EXISTS idx_stok_pameran_org              ON public.t_stok_pameran (tenant_id, outlet_id, kode_barang);
CREATE INDEX IF NOT EXISTS idx_so_master_org                 ON public.t_so_master (tenant_id, entity_id, outlet_id, tanggal DESC);
CREATE INDEX IF NOT EXISTS idx_tx_cancel_org                 ON public.t_transaction_cancel (tenant_id, entity_id, outlet_id);

CREATE INDEX IF NOT EXISTS idx_scm_po_org_status             ON public.t_scm_purchase_order (tenant_id, entity_id, warehouse_id, status, po_date DESC);
CREATE INDEX IF NOT EXISTS idx_scm_po_item_po                ON public.t_scm_purchase_order_item (po_id, kode_produk);
CREATE INDEX IF NOT EXISTS idx_scm_grn_org_date              ON public.t_scm_goods_receipt (tenant_id, entity_id, warehouse_id, grn_date DESC);
CREATE INDEX IF NOT EXISTS idx_scm_grn_item_expiry           ON public.t_scm_goods_receipt_item (tenant_id, kode_produk, expiry_date);
CREATE INDEX IF NOT EXISTS idx_scm_transfer_org_status       ON public.t_scm_stock_transfer (tenant_id, from_entity_id, to_entity_id, status, transfer_date DESC);
CREATE INDEX IF NOT EXISTS idx_scm_opname_org_status         ON public.t_scm_stock_opname (tenant_id, entity_id, warehouse_id, status, opname_date DESC);
CREATE INDEX IF NOT EXISTS idx_erp_interco_entities          ON public.t_erp_intercompany_tx (tenant_id, seller_entity_id, buyer_entity_id, settlement_status);
CREATE INDEX IF NOT EXISTS idx_erp_journal_outbox_pending    ON public.t_erp_journal_outbox (tenant_id, entity_id, status, posting_date) WHERE status IN ('PENDING','FAILED');

COMMIT;
