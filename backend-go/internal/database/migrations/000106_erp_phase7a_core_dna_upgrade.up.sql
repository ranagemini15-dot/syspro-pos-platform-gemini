-- 000106_erp_phase7a_core_dna_upgrade.up.sql
-- ERP Fase 7A: Core DNA Enterprise Upgrade
--   1. Sub-Account GL (3-Segment GL) & 44-Key Product Line Posting Matrix
--   2. Multi-Tier Pricelist Engine (additive evolution of t_price_list & t_price_list_item)
--   3. Warehouse Governance Flags & WMS Assembly / Disassembly
--   4. Standard Cost Review & Rollup (SCT)
--   5. Backoffice Menu Registration (frmERPCoreDNA)

BEGIN;

-- ============================================================================
-- 1. EXPAND t_erp_doc_sequence UNTUK ASM (Assembly) & SCT (Standard Cost Run)
-- ============================================================================
DO $$
BEGIN
    IF EXISTS (
        SELECT 1 FROM pg_constraint
        WHERE conname = 'chk_erp_doc_sequence_doc_type'
          AND conrelid = 'public.t_erp_doc_sequence'::regclass
    ) THEN
        ALTER TABLE public.t_erp_doc_sequence
            DROP CONSTRAINT chk_erp_doc_sequence_doc_type;
    END IF;

    ALTER TABLE public.t_erp_doc_sequence
        ADD CONSTRAINT chk_erp_doc_sequence_doc_type
        CHECK (doc_type IN (
            'POS_INV','POS_RET','PO','IR','GRN','TRF','OPN','IC_INV','CASHFLOW',
            'ASN','STL','RTV','SINV',
            'PR','RFQ','SQ','SO','DO','PICK','PUT','CN','DN','BUD','APR','LC','MOVE','BST',
            'ASM','SCT'
        ));
END $$;

INSERT INTO public.t_erp_doc_sequence (tenant_id, doc_type, prefix, period_format, padding)
SELECT t.tenant_id, d.doc_type, d.prefix, 'YYMM', 5
FROM public.t_org_tenant t
CROSS JOIN (VALUES ('ASM', 'ASM'), ('SCT', 'SCT')) AS d(doc_type, prefix)
WHERE NOT EXISTS (
    SELECT 1 FROM public.t_erp_doc_sequence s
    WHERE s.tenant_id = t.tenant_id
      AND s.entity_id IS NULL
      AND s.outlet_id IS NULL
      AND s.doc_type = d.doc_type
);

-- ============================================================================
-- 2. SUB-ACCOUNT GL (3-SEGMENT GL) & 44-KEY PRODUCT LINE POSTING MATRIX
-- ============================================================================
CREATE TABLE IF NOT EXISTS public.t_acc_sub_account (
    sub_account_id BIGSERIAL PRIMARY KEY,
    tenant_id      BIGINT NOT NULL DEFAULT 1,
    entity_id      BIGINT,
    sub_code       VARCHAR(40) NOT NULL,
    sub_name       VARCHAR(150) NOT NULL,
    category       VARCHAR(40) NOT NULL DEFAULT 'GENERAL'
                   CHECK (category IN ('GENERAL','DEPARTMENT','PROJECT','CHANNEL','PARTNER','PRODUCT')),
    is_active      BOOLEAN NOT NULL DEFAULT TRUE,
    notes          TEXT,
    created_by     VARCHAR(60),
    updated_by     VARCHAR(60),
    created_at     TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at     TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE UNIQUE INDEX IF NOT EXISTS uq_acc_sub_account_code
    ON public.t_acc_sub_account (tenant_id, COALESCE(entity_id, 0), UPPER(sub_code));

ALTER TABLE public.t_acc_journal_line
    ADD COLUMN IF NOT EXISTS sub_account_id BIGINT REFERENCES public.t_acc_sub_account(sub_account_id),
    ADD COLUMN IF NOT EXISTS sub_account_code VARCHAR(40);

CREATE TABLE IF NOT EXISTS public.t_acc_posting_key_catalog (
    posting_key   VARCHAR(40) PRIMARY KEY,
    posting_group VARCHAR(30) NOT NULL,
    posting_label VARCHAR(120) NOT NULL,
    description   TEXT,
    sort_order    INT NOT NULL DEFAULT 0
);

INSERT INTO public.t_acc_posting_key_catalog (posting_key, posting_group, posting_label, description, sort_order)
VALUES
    -- CONSIGNMENT (5)
    ('CN_POCIACC', 'CONSIGNMENT', 'PO Consigned Inventory Acct', 'Akun persediaan titipan/konsinyasi dari penerimaan PO supplier', 101),
    ('CN_POCOACC', 'CONSIGNMENT', 'PO Consigned Offset Acct', 'Akun lawan/offset penerimaan PO barang konsinyasi supplier', 102),
    ('CN_SOCIACC', 'CONSIGNMENT', 'SO Consigned Inventory Acct', 'Akun persediaan konsinyasi yang dititipkan ke mitra/agen', 103),
    ('CN_SOCOACC', 'CONSIGNMENT', 'SO Consigned Offset Acct', 'Akun lawan/offset penjualan barang konsinyasi keluar', 104),
    ('CN_SOCTACC', 'CONSIGNMENT', 'SO Consigned In-Transit Acct', 'Akun barang konsinyasi dalam perjalanan (in-transit) ke mitra', 105),
    -- INVENTORY (6)
    ('INV_ACCT',   'INVENTORY', 'Inventory Acct', 'Akun persediaan utama pada neraca', 201),
    ('INV_CRAV',   'INVENTORY', 'Cost Revalue Acct', 'Akun selisih revaluasi biaya standar (Standard Cost Review)', 202),
    ('INV_DSCRP',  'INVENTORY', 'Inv Discrepancy Acct', 'Akun selisih stok opname / penyesuaian persediaan umum', 203),
    ('INV_DSCRP-', 'INVENTORY', 'Inventory Discrepancy Minus', 'Akun selisih stok opname kurang (kerugian/beban selisih)', 204),
    ('INV_DSCRP+', 'INVENTORY', 'Inventory Discrepancy Plus', 'Akun selisih stok opname lebih (pendapatan/penyesuaian lebih)', 205),
    ('INV_SCRP',   'INVENTORY', 'Scrap Account', 'Akun beban pemusnahan / scrap persediaan rusak', 206),
    -- PURCHASING (6)
    ('PRC_APRVACC', 'PURCHASING', 'AP Rate Variance Acct', 'Akun selisih kurs/tarif pada tagihan AP', 301),
    ('PRC_AUVACC',  'PURCHASING', 'AP Usage Variance Acct', 'Akun selisih kuantitas/pemakaian pada tagihan AP', 302),
    ('PRC_OAACC',   'PURCHASING', 'Overhead Applied Acct', 'Akun pembebanan overhead pembelian / landed cost', 303),
    ('PRC_PACC',    'PURCHASING', 'Purchases / AP Trade Acct', 'Akun utang usaha / pembelian barang dagang', 304),
    ('PRC_PORACC',  'PURCHASING', 'PO Receipts / GRNI Acct', 'Akun barang diterima belum ditagih (GRNI)', 305),
    ('PRC_PPVACC',  'PURCHASING', 'PO Price Variance Acct', 'Akun selisih harga PO vs tagihan vendor (PPV 3-Way Match)', 306),
    -- SALES_COGS (7)
    ('SL_CBACC',  'SALES_COGS', 'COGS Burden Acct', 'Akun HPP beban mesin / burden manufaktur', 401),
    ('SL_CLACC',  'SALES_COGS', 'COGS Labor Acct', 'Akun HPP tenaga kerja langsung (BTKL)', 402),
    ('SL_CMACC',  'SALES_COGS', 'COGS Material Acct', 'Akun HPP bahan baku / barang dagang utama', 403),
    ('SL_COACC',  'SALES_COGS', 'COGS Overhead / Promo Acct', 'Akun HPP overhead pabrik / beban promo penjualan', 404),
    ('SL_CSACC',  'SALES_COGS', 'COGS Subcontract Acct', 'Akun HPP jasa makloon / subkontrak luar', 405),
    ('SL_SLACC',  'SALES_COGS', 'Sales Revenue Acct', 'Akun pendapatan penjualan bruto', 406),
    ('SL_SLDACC', 'SALES_COGS', 'Sales Discount Acct', 'Akun potongan / diskon penjualan (kontra pendapatan)', 407),
    -- SERVICE (7)
    ('SV_AR', 'SERVICE', 'Accrued Revenue', 'Akun pendapatan jasa yang masih harus diterima', 501),
    ('SV_DR', 'SERVICE', 'Deferred Revenue', 'Akun pendapatan jasa diterima dimuka', 502),
    ('SV_ED', 'SERVICE', 'Expense Due', 'Akun beban jasa yang masih harus dibayar', 503),
    ('SV_SE', 'SERVICE', 'Service Expense', 'Akun beban langsung pelaksanaan jasa/event', 504),
    ('SV_SL', 'SERVICE', 'Service Labor', 'Akun biaya tenaga kerja jasa', 505),
    ('SV_SO', 'SERVICE', 'Service Overhead', 'Akun overhead operasional jasa', 506),
    ('SV_SR', 'SERVICE', 'Sales / Service Returns', 'Akun retur penjualan / layanan (kontra pendapatan)', 507),
    -- WORK_ORDER (13)
    ('WO_COP',         'WORK_ORDER', 'Cost of Production', 'Akun beban pokok produksi (Cost of Production)', 601),
    ('WO_COP-',        'WORK_ORDER', 'Work Order Output Minus', 'Akun pengurang hasil produksi WO', 602),
    ('WO_COP+',        'WORK_ORDER', 'Work Order Output Plus', 'Akun penambah hasil produksi WO', 603),
    ('WO_EXP_DET_ACC', 'WORK_ORDER', 'Expense Detail Account WIP', 'Akun rincian beban WIP per operasi/komponen', 604),
    ('WO_EXP_HED_ACC', 'WORK_ORDER', 'Expense Header Account WIP', 'Akun header kontrol beban WIP', 605),
    ('WO_FSACC',       'WORK_ORDER', 'Floor Stock Account', 'Akun persediaan lantai produksi (floor stock)', 606),
    ('WO_MRV',         'WORK_ORDER', 'Material Rate Variance', 'Akun selisih harga bahan baku produksi', 607),
    ('WO_MUV',         'WORK_ORDER', 'Material Usage Variance', 'Akun selisih pemakaian bahan baku vs BOM standar', 608),
    ('WO_MV',          'WORK_ORDER', 'Mix Variance', 'Akun selisih komposisi/mix bahan produksi', 609),
    ('WO_MVACC',       'WORK_ORDER', 'Method Variance Acct', 'Akun selisih metode/routing produksi', 610),
    ('WO_SBRV',        'WORK_ORDER', 'Subcontract Rate Variance', 'Akun selisih tarif jasa subkontrak/makloon', 611),
    ('WO_SUV',         'WORK_ORDER', 'Subcontract Usage Variance', 'Akun selisih kuantitas subkontrak/makloon', 612),
    ('WO_WIPACC',      'WORK_ORDER', 'Work in Process Acct', 'Akun persediaan barang dalam proses (WIP)', 613)
ON CONFLICT (posting_key) DO NOTHING;

CREATE TABLE IF NOT EXISTS public.t_acc_product_line_posting (
    posting_id      BIGSERIAL PRIMARY KEY,
    tenant_id       BIGINT NOT NULL DEFAULT 1,
    entity_id       BIGINT NOT NULL,
    product_line_id BIGINT NOT NULL REFERENCES public.t_acc_product_line(product_line_id) ON DELETE CASCADE,
    posting_key     VARCHAR(40) NOT NULL REFERENCES public.t_acc_posting_key_catalog(posting_key),
    account_id      BIGINT REFERENCES public.t_acc_coa(account_id),
    sub_account_id  BIGINT REFERENCES public.t_acc_sub_account(sub_account_id),
    cost_center     VARCHAR(60) NOT NULL DEFAULT '',
    notes           TEXT,
    updated_by      VARCHAR(60),
    updated_at      TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    CONSTRAINT uq_acc_pl_posting UNIQUE (tenant_id, entity_id, product_line_id, posting_key)
);

CREATE INDEX IF NOT EXISTS idx_acc_pl_posting_lookup
    ON public.t_acc_product_line_posting (tenant_id, entity_id, product_line_id);

-- Idempotent backfill dari 8 kolom legacy t_acc_product_line_account
INSERT INTO public.t_acc_product_line_posting (
    tenant_id, entity_id, product_line_id, posting_key, account_id, updated_by, updated_at
)
SELECT pa.tenant_id, pa.entity_id, pa.product_line_id, m.posting_key, m.account_id, 'migration-000106', NOW()
FROM public.t_acc_product_line_account pa
CROSS JOIN LATERAL (VALUES
    ('INV_ACCT',  pa.inventory_account_id),
    ('SL_SLACC',  pa.sales_account_id),
    ('SL_SLDACC', pa.discount_account_id),
    ('SV_SR',     pa.return_account_id),
    ('SL_CMACC',  pa.cogs_account_id),
    ('PRC_PACC',  pa.ap_account_id),
    ('INV_DSCRP', pa.opname_variance_account_id),
    ('SL_COACC',  pa.promo_expense_account_id)
) AS m(posting_key, account_id)
WHERE m.account_id IS NOT NULL
ON CONFLICT (tenant_id, entity_id, product_line_id, posting_key) DO NOTHING;

-- ============================================================================
-- 3. MULTI-TIER PRICELIST ENGINE (EVOLUSI ADITIF t_price_list & t_price_list_item)
-- ============================================================================
ALTER TABLE public.t_price_list
    ADD COLUMN IF NOT EXISTS so_type        VARCHAR(20) NOT NULL DEFAULT 'ALL',
    ADD COLUMN IF NOT EXISTS sales_channel  VARCHAR(60) NOT NULL DEFAULT '',
    ADD COLUMN IF NOT EXISTS sales_program  VARCHAR(80) NOT NULL DEFAULT '',
    ADD COLUMN IF NOT EXISTS customer_group VARCHAR(60) NOT NULL DEFAULT '',
    ADD COLUMN IF NOT EXISTS area_code      VARCHAR(60) NOT NULL DEFAULT '',
    ADD COLUMN IF NOT EXISTS is_project     BOOLEAN NOT NULL DEFAULT FALSE,
    ADD COLUMN IF NOT EXISTS is_internal    BOOLEAN NOT NULL DEFAULT FALSE,
    ADD COLUMN IF NOT EXISTS description    TEXT,
    ADD COLUMN IF NOT EXISTS created_by     VARCHAR(60),
    ADD COLUMN IF NOT EXISTS updated_by     VARCHAR(60),
    ADD COLUMN IF NOT EXISTS created_at     TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    ADD COLUMN IF NOT EXISTS updated_at     TIMESTAMPTZ NOT NULL DEFAULT NOW();

ALTER TABLE public.t_price_list_item
    ADD COLUMN IF NOT EXISTS payment_type         VARCHAR(20) NOT NULL DEFAULT 'ALL',
    ADD COLUMN IF NOT EXISTS discount_pct         NUMERIC(8,4) NOT NULL DEFAULT 0,
    ADD COLUMN IF NOT EXISTS next_discount_pct    NUMERIC(8,4) NOT NULL DEFAULT 0,
    ADD COLUMN IF NOT EXISTS dp_pct               NUMERIC(8,4) NOT NULL DEFAULT 0,
    ADD COLUMN IF NOT EXISTS installment_interval SMALLINT NOT NULL DEFAULT 0,
    ADD COLUMN IF NOT EXISTS installment_amount   NUMERIC(18,2) NOT NULL DEFAULT 0,
    ADD COLUMN IF NOT EXISTS commission_pct       NUMERIC(8,4) NOT NULL DEFAULT 0,
    ADD COLUMN IF NOT EXISTS area_code            VARCHAR(60) NOT NULL DEFAULT '',
    ADD COLUMN IF NOT EXISTS customer_group       VARCHAR(60) NOT NULL DEFAULT '',
    ADD COLUMN IF NOT EXISTS uom_code             VARCHAR(30) NOT NULL DEFAULT 'PCS',
    ADD COLUMN IF NOT EXISTS is_active            BOOLEAN NOT NULL DEFAULT TRUE,
    ADD COLUMN IF NOT EXISTS updated_at           TIMESTAMPTZ NOT NULL DEFAULT NOW();

CREATE INDEX IF NOT EXISTS idx_price_list_tenant_active
    ON public.t_price_list (tenant_id, is_active, priority DESC);

CREATE INDEX IF NOT EXISTS idx_price_list_item_sku
    ON public.t_price_list_item (price_list_id, kode_produk, min_qty DESC);

-- ============================================================================
-- 4. WAREHOUSE GOVERNANCE FLAGS & WMS ASSEMBLY / DISASSEMBLY
-- ============================================================================
ALTER TABLE public.t_inv_warehouse
    ADD COLUMN IF NOT EXISTS is_mrp_nettable     BOOLEAN NOT NULL DEFAULT TRUE,
    ADD COLUMN IF NOT EXISTS is_production_floor BOOLEAN NOT NULL DEFAULT FALSE,
    ADD COLUMN IF NOT EXISTS is_goods_in_transit BOOLEAN NOT NULL DEFAULT FALSE,
    ADD COLUMN IF NOT EXISTS is_consignment      BOOLEAN NOT NULL DEFAULT FALSE,
    ADD COLUMN IF NOT EXISTS partner_code        VARCHAR(60) NOT NULL DEFAULT '',
    ADD COLUMN IF NOT EXISTS project_code        VARCHAR(60) NOT NULL DEFAULT '';

ALTER TABLE public.t_inv_location
    ADD COLUMN IF NOT EXISTS is_mrp_nettable BOOLEAN NOT NULL DEFAULT TRUE,
    ADD COLUMN IF NOT EXISTS is_qc_hold      BOOLEAN NOT NULL DEFAULT FALSE,
    ADD COLUMN IF NOT EXISTS is_pickable     BOOLEAN NOT NULL DEFAULT TRUE;

UPDATE public.t_inv_warehouse
SET is_goods_in_transit = TRUE,
    is_mrp_nettable     = FALSE
WHERE UPPER(COALESCE(warehouse_type, '')) = 'TRANSIT'
  AND is_goods_in_transit = FALSE;

UPDATE public.t_inv_warehouse
SET is_mrp_nettable = FALSE
WHERE UPPER(COALESCE(warehouse_type, '')) = 'QUARANTINE'
  AND is_mrp_nettable = TRUE;

CREATE TABLE IF NOT EXISTS public.t_wms_assembly (
    assembly_id        BIGSERIAL PRIMARY KEY,
    assembly_no        VARCHAR(40) NOT NULL,
    tenant_id          BIGINT NOT NULL DEFAULT 1,
    entity_id          BIGINT NOT NULL,
    warehouse_id       BIGINT NOT NULL,
    location_id        BIGINT,
    assembly_type      VARCHAR(20) NOT NULL DEFAULT 'ASSEMBLY'
                       CHECK (assembly_type IN ('ASSEMBLY','DISASSEMBLY')),
    assembly_date      DATE NOT NULL DEFAULT CURRENT_DATE,
    parent_kode_produk VARCHAR(64) NOT NULL,
    parent_nama_produk VARCHAR(200) NOT NULL DEFAULT '',
    qty_parent         NUMERIC(18,3) NOT NULL CHECK (qty_parent > 0),
    unit_cost          NUMERIC(18,2) NOT NULL DEFAULT 0,
    total_cost         NUMERIC(18,2) NOT NULL DEFAULT 0,
    status             VARCHAR(20) NOT NULL DEFAULT 'DRAFT'
                       CHECK (status IN ('DRAFT','POSTED','VOID')),
    notes              TEXT,
    posted_by          VARCHAR(60),
    posted_at          TIMESTAMPTZ,
    created_by         VARCHAR(60),
    created_at         TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at         TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    CONSTRAINT uq_wms_assembly_no UNIQUE (tenant_id, assembly_no)
);

CREATE TABLE IF NOT EXISTS public.t_wms_assembly_item (
    item_id               BIGSERIAL PRIMARY KEY,
    assembly_id           BIGINT NOT NULL REFERENCES public.t_wms_assembly(assembly_id) ON DELETE CASCADE,
    seq                   INT NOT NULL DEFAULT 1,
    component_kode_produk VARCHAR(64) NOT NULL,
    component_nama_produk VARCHAR(200) NOT NULL DEFAULT '',
    qty_per_parent        NUMERIC(18,4) NOT NULL CHECK (qty_per_parent > 0),
    scrap_pct             NUMERIC(8,4) NOT NULL DEFAULT 0,
    total_qty             NUMERIC(18,3) NOT NULL DEFAULT 0,
    unit_cost             NUMERIC(18,2) NOT NULL DEFAULT 0,
    total_cost            NUMERIC(18,2) NOT NULL DEFAULT 0,
    source_location_id    BIGINT,
    batch_no              VARCHAR(64) NOT NULL DEFAULT ''
);

CREATE INDEX IF NOT EXISTS idx_wms_assembly_lookup
    ON public.t_wms_assembly (tenant_id, warehouse_id, status, assembly_date DESC);

-- ============================================================================
-- 5. STANDARD COST REVIEW & ROLLUP (t_fin_std_cost_run & t_fin_std_cost_item)
-- ============================================================================
CREATE TABLE IF NOT EXISTS public.t_fin_std_cost_run (
    run_id                  BIGSERIAL PRIMARY KEY,
    run_no                  VARCHAR(40) NOT NULL,
    tenant_id               BIGINT NOT NULL DEFAULT 1,
    entity_id               BIGINT NOT NULL,
    run_name                VARCHAR(160) NOT NULL,
    lookback_days           INT NOT NULL DEFAULT 90,
    deviation_threshold_pct NUMERIC(8,2) NOT NULL DEFAULT 15,
    status                  VARCHAR(20) NOT NULL DEFAULT 'DRAFT'
                            CHECK (status IN ('DRAFT','REVIEWING','POSTED','CANCELLED')),
    total_items             INT NOT NULL DEFAULT 0,
    high_variance_items     INT NOT NULL DEFAULT 0,
    total_reval_impact      NUMERIC(18,2) NOT NULL DEFAULT 0,
    journal_id              BIGINT,
    notes                   TEXT,
    posted_by               VARCHAR(60),
    posted_at               TIMESTAMPTZ,
    created_by              VARCHAR(60),
    created_at              TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at              TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    CONSTRAINT uq_fin_std_cost_run_no UNIQUE (tenant_id, run_no)
);

CREATE TABLE IF NOT EXISTS public.t_fin_std_cost_item (
    item_id           BIGSERIAL PRIMARY KEY,
    run_id            BIGINT NOT NULL REFERENCES public.t_fin_std_cost_run(run_id) ON DELETE CASCADE,
    kode_produk       VARCHAR(64) NOT NULL,
    nama_produk       VARCHAR(200) NOT NULL DEFAULT '',
    product_line_code VARCHAR(60) NOT NULL DEFAULT '',
    qty_on_hand       NUMERIC(18,3) NOT NULL DEFAULT 0,
    qty_hist          NUMERIC(18,3) NOT NULL DEFAULT 0,
    amt_hist          NUMERIC(18,2) NOT NULL DEFAULT 0,
    current_cost      NUMERIC(18,2) NOT NULL DEFAULT 0,
    calc_cost         NUMERIC(18,2) NOT NULL DEFAULT 0,
    deviation_pct     NUMERIC(10,2) NOT NULL DEFAULT 0,
    variance_flag     VARCHAR(20) NOT NULL DEFAULT 'NORMAL'
                      CHECK (variance_flag IN ('NORMAL','HIGH_VARIANCE','ZERO_HISTORY')),
    decision          VARCHAR(20) NOT NULL DEFAULT 'APPROVE_CALC'
                      CHECK (decision IN ('APPROVE_CALC','KEEP_CURRENT','MANUAL_OVERRIDE')),
    final_cost        NUMERIC(18,2) NOT NULL DEFAULT 0,
    reval_impact      NUMERIC(18,2) NOT NULL DEFAULT 0,
    override_reason   TEXT,
    source_note       VARCHAR(160) NOT NULL DEFAULT ''
);

CREATE INDEX IF NOT EXISTS idx_fin_std_cost_run_lookup
    ON public.t_fin_std_cost_run (tenant_id, entity_id, status, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_fin_std_cost_item_flag
    ON public.t_fin_std_cost_item (run_id, variance_flag, decision);

-- ============================================================================
-- 6. REGISTRASI MENU BACKOFFICE: ERP Core DNA & Pricing (Parent 7)
-- ============================================================================
DO $$
DECLARE
    v_is_active_bool BOOLEAN := FALSE;
    v_parent_id      INTEGER;
    v_menu_id        INTEGER;
    v_role_id        INTEGER;
BEGIN
    SELECT (data_type = 'boolean') INTO v_is_active_bool
    FROM information_schema.columns
    WHERE table_schema = 'public'
      AND table_name = 't_menu'
      AND column_name = 'is_active';

    SELECT menu_id INTO v_parent_id FROM public.t_menu WHERE menu_id = 7 LIMIT 1;

    SELECT menu_id INTO v_menu_id
    FROM public.t_menu
    WHERE LOWER(COALESCE(form_name, '')) = 'frmerpcoredna'
       OR LOWER(COALESCE(web_route, '')) = '/backoffice/erp-core-dna'
    LIMIT 1;

    IF v_menu_id IS NULL THEN
        SELECT COALESCE(MAX(menu_id), 116) + 1 INTO v_menu_id FROM public.t_menu;
        IF v_is_active_bool THEN
            INSERT INTO public.t_menu (
                menu_id, parent_id, menu_name, menu_caption, menu_icon,
                menu_url, form_name, web_route, menu_order, is_active, is_web_enabled,
                created_by, created_at, updated_by, updated_at
            ) VALUES (
                v_menu_id, v_parent_id, 'ERP Core DNA & Pricing', 'ERP Core DNA & Pricing', 'layers_icon',
                'Retail.frmERPCoreDNA', 'frmERPCoreDNA', '/backoffice/erp-core-dna', 3, TRUE, TRUE,
                'migration-000106', NOW(), 'migration-000106', NOW()
            );
        ELSE
            INSERT INTO public.t_menu (
                menu_id, parent_id, menu_name, menu_caption, menu_icon,
                menu_url, form_name, web_route, menu_order, is_active, is_web_enabled,
                created_by, created_at, updated_by, updated_at
            ) VALUES (
                v_menu_id, v_parent_id, 'ERP Core DNA & Pricing', 'ERP Core DNA & Pricing', 'layers_icon',
                'Retail.frmERPCoreDNA', 'frmERPCoreDNA', '/backoffice/erp-core-dna', 3, 'Y', TRUE,
                'migration-000106', NOW(), 'migration-000106', NOW()
            );
        END IF;
    ELSE
        UPDATE public.t_menu
        SET parent_id      = COALESCE(v_parent_id, parent_id),
            menu_name      = 'ERP Core DNA & Pricing',
            menu_caption   = 'ERP Core DNA & Pricing',
            menu_icon      = 'layers_icon',
            menu_url       = 'Retail.frmERPCoreDNA',
            form_name      = 'frmERPCoreDNA',
            web_route      = '/backoffice/erp-core-dna',
            menu_order     = 3,
            is_web_enabled = TRUE,
            updated_by     = 'migration-000106',
            updated_at     = NOW()
        WHERE menu_id = v_menu_id;

        IF v_is_active_bool THEN
            EXECUTE 'UPDATE public.t_menu SET is_active = TRUE WHERE menu_id = $1' USING v_menu_id;
        ELSE
            EXECUTE 'UPDATE public.t_menu SET is_active = ''Y'' WHERE menu_id = $1' USING v_menu_id;
        END IF;
    END IF;

    DELETE FROM public.t_role_menu_access
    WHERE menu_id = v_menu_id AND role_id IN (1, 2, 3, 5, 6, 99);

    INSERT INTO public.t_role_menu_access (
        role_id, menu_id, can_view, can_add, can_edit, can_delete,
        created_by, created_at, updated_by, updated_at
    )
    SELECT r.role_id, v_menu_id, TRUE, (r.role_id IN (1, 5, 6, 99)), (r.role_id IN (1, 5, 6, 99)), (r.role_id IN (1, 99)),
           'migration-000106', NOW(), 'migration-000106', NOW()
    FROM public.t_user_role r
    WHERE r.role_id IN (1, 3, 5, 6, 99);

    FOR v_role_id IN
        SELECT role_id FROM public.t_user_role
        WHERE role_id NOT IN (1, 2, 3, 5, 6, 99)
          AND (
              LOWER(COALESCE(role_name, '')) LIKE '%manager%'
              OR LOWER(COALESCE(role_name, '')) LIKE '%finance%'
              OR LOWER(COALESCE(role_name, '')) LIKE '%invent%'
              OR LOWER(COALESCE(role_name, '')) LIKE '%gudang%'
              OR LOWER(COALESCE(role_name, '')) LIKE '%acc%'
          )
    LOOP
        DELETE FROM public.t_role_menu_access
        WHERE menu_id = v_menu_id AND role_id = v_role_id;

        INSERT INTO public.t_role_menu_access (
            role_id, menu_id, can_view, can_add, can_edit, can_delete,
            created_by, created_at, updated_by, updated_at
        ) VALUES (
            v_role_id, v_menu_id, TRUE, FALSE, FALSE, FALSE,
            'migration-000106', NOW(), 'migration-000106', NOW()
        );
    END LOOP;

    IF pg_get_serial_sequence('public.t_menu', 'menu_id') IS NOT NULL THEN
        PERFORM setval(
            pg_get_serial_sequence('public.t_menu', 'menu_id'),
            COALESCE((SELECT MAX(menu_id) FROM public.t_menu), 1),
            TRUE
        );
    END IF;
END $$;

COMMIT;
