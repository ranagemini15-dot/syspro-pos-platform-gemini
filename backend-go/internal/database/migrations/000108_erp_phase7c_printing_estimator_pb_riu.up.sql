-- 000108_erp_phase7c_printing_estimator_pb_riu.up.sql
-- ERP Fase 7C: Normalized Book/Printing Cost Estimator (modern calc_mstr),
--              Permintaan Barang Internal & Packing (PB),
--              Unplanned Receipt/Issue & Sample (RIU)

BEGIN;

-- ============================================================================
-- 1. EXPAND t_erp_doc_sequence UNTUK EST, PB, RIU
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
            'ASM','SCT',
            'MKS','GIR','TI','AR_INV','AP_BIL',
            'EST','PB','RIU'
        ));
END $$;

INSERT INTO public.t_erp_doc_sequence (tenant_id, doc_type, prefix, period_format, padding)
SELECT t.tenant_id, d.doc_type, d.prefix, 'YYMM', 5
FROM public.t_org_tenant t
CROSS JOIN (VALUES
    ('EST', 'EST'),
    ('PB', 'PB'),
    ('RIU', 'RIU')
) AS d(doc_type, prefix)
WHERE NOT EXISTS (
    SELECT 1 FROM public.t_erp_doc_sequence s
    WHERE s.tenant_id = t.tenant_id
      AND s.entity_id IS NULL
      AND s.outlet_id IS NULL
      AND s.doc_type = d.doc_type
);

-- ============================================================================
-- 2. NORMALIZED PRINTING COST ESTIMATOR (MODERN calc_mstr)
-- ============================================================================
CREATE TABLE IF NOT EXISTS public.t_mfg_print_estimate (
    estimate_id               BIGSERIAL PRIMARY KEY,
    estimate_no               VARCHAR(40) NOT NULL,
    tenant_id                 BIGINT NOT NULL DEFAULT 1,
    entity_id                 BIGINT NOT NULL,
    estimate_date             DATE NOT NULL DEFAULT CURRENT_DATE,
    customer_code             VARCHAR(64) NOT NULL DEFAULT '',
    customer_name             VARCHAR(160) NOT NULL DEFAULT '',
    book_title                VARCHAR(200) NOT NULL,
    kode_produk               VARCHAR(64) NOT NULL DEFAULT '',
    oplah                     INT NOT NULL CHECK (oplah > 0),
    trim_width_cm             NUMERIC(6,2) NOT NULL DEFAULT 14.8,
    trim_height_cm            NUMERIC(6,2) NOT NULL DEFAULT 21.0,
    binding_type              VARCHAR(40) NOT NULL DEFAULT 'SOFTCOVER'
                              CHECK (binding_type IN ('SOFTCOVER','HARDCOVER','STAPLE','SPIRAL','BOARD_BOOK','OTHER')),
    margin_pct                NUMERIC(6,2) NOT NULL DEFAULT 25,
    total_material_cost       NUMERIC(18,2) NOT NULL DEFAULT 0,
    total_plate_cost          NUMERIC(18,2) NOT NULL DEFAULT 0,
    total_print_labor_bop     NUMERIC(18,2) NOT NULL DEFAULT 0,
    total_finishing_outsource NUMERIC(18,2) NOT NULL DEFAULT 0,
    total_hpp                 NUMERIC(18,2) NOT NULL DEFAULT 0,
    hpp_per_copy              NUMERIC(18,2) NOT NULL DEFAULT 0,
    suggested_price_per_copy  NUMERIC(18,2) NOT NULL DEFAULT 0,
    converted_sq_id           BIGINT,
    converted_sq_no           VARCHAR(40) NOT NULL DEFAULT '',
    status                    VARCHAR(20) NOT NULL DEFAULT 'DRAFT'
                              CHECK (status IN ('DRAFT','APPROVED','CONVERTED_SQ','CANCELLED')),
    notes                     TEXT,
    created_by                VARCHAR(60),
    created_at                TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at                TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    CONSTRAINT uq_mfg_print_est_no UNIQUE (tenant_id, estimate_no)
);

CREATE TABLE IF NOT EXISTS public.t_mfg_print_estimate_comp (
    comp_id          BIGSERIAL PRIMARY KEY,
    estimate_id      BIGINT NOT NULL REFERENCES public.t_mfg_print_estimate(estimate_id) ON DELETE CASCADE,
    seq              INT NOT NULL DEFAULT 1,
    comp_type        VARCHAR(25) NOT NULL
                     CHECK (comp_type IN ('ISI','COVER','SISIPAN','KARTON','FINISHING','OUTSOURCE')),
    comp_name        VARCHAR(150) NOT NULL,
    paper_sku        VARCHAR(64) NOT NULL DEFAULT '',
    pages            INT NOT NULL DEFAULT 0,
    imposition_up    INT NOT NULL DEFAULT 16,
    colors_front     SMALLINT NOT NULL DEFAULT 4,
    colors_back      SMALLINT NOT NULL DEFAULT 4,
    insheet_pct      NUMERIC(6,2) NOT NULL DEFAULT 5,
    plano_sheets     NUMERIC(18,2) NOT NULL DEFAULT 0,
    paper_unit_price NUMERIC(18,2) NOT NULL DEFAULT 0,
    material_cost    NUMERIC(18,2) NOT NULL DEFAULT 0,
    plate_qty        INT NOT NULL DEFAULT 0,
    plate_unit_cost  NUMERIC(18,2) NOT NULL DEFAULT 0,
    plate_cost       NUMERIC(18,2) NOT NULL DEFAULT 0,
    machine_bop_btkl NUMERIC(18,2) NOT NULL DEFAULT 0,
    finishing_cost   NUMERIC(18,2) NOT NULL DEFAULT 0,
    subtotal_cost    NUMERIC(18,2) NOT NULL DEFAULT 0,
    notes            TEXT
);

CREATE INDEX IF NOT EXISTS idx_mfg_print_est_lookup
    ON public.t_mfg_print_estimate (tenant_id, entity_id, status, estimate_date DESC);

-- ============================================================================
-- 3. INTERNAL MATERIAL REQUEST & PACKING (PB)
-- ============================================================================
CREATE TABLE IF NOT EXISTS public.t_inv_internal_request (
    pb_id             BIGSERIAL PRIMARY KEY,
    pb_no             VARCHAR(40) NOT NULL,
    tenant_id         BIGINT NOT NULL DEFAULT 1,
    entity_id         BIGINT NOT NULL,
    pb_date           DATE NOT NULL DEFAULT CURRENT_DATE,
    from_warehouse_id BIGINT NOT NULL,
    to_warehouse_id   BIGINT,
    department        VARCHAR(80) NOT NULL DEFAULT '',
    requester_name    VARCHAR(80) NOT NULL DEFAULT '',
    purpose_type      VARCHAR(30) NOT NULL DEFAULT 'PRODUCTION'
                      CHECK (purpose_type IN ('PRODUCTION','PACKING','INTERNAL_TRANSFER','EVENT','OFFICE')),
    packed_colli      INT NOT NULL DEFAULT 0,
    packing_note      TEXT,
    status            VARCHAR(25) NOT NULL DEFAULT 'DRAFT'
                      CHECK (status IN ('DRAFT','APPROVED','PACKED','ISSUED','CANCELLED')),
    approved_by       VARCHAR(60),
    issued_by         VARCHAR(60),
    issued_at         TIMESTAMPTZ,
    notes             TEXT,
    created_by        VARCHAR(60),
    created_at        TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at        TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    CONSTRAINT uq_inv_pb_no UNIQUE (tenant_id, pb_no)
);

CREATE TABLE IF NOT EXISTS public.t_inv_internal_request_item (
    pb_item_id    BIGSERIAL PRIMARY KEY,
    pb_id         BIGINT NOT NULL REFERENCES public.t_inv_internal_request(pb_id) ON DELETE CASCADE,
    seq           INT NOT NULL DEFAULT 1,
    kode_produk   VARCHAR(64) NOT NULL,
    nama_produk   VARCHAR(200) NOT NULL DEFAULT '',
    qty_requested NUMERIC(18,3) NOT NULL CHECK (qty_requested > 0),
    qty_issued    NUMERIC(18,3) NOT NULL DEFAULT 0,
    unit_cost     NUMERIC(18,2) NOT NULL DEFAULT 0,
    batch_no      VARCHAR(64) NOT NULL DEFAULT '',
    notes         TEXT
);

CREATE INDEX IF NOT EXISTS idx_inv_pb_lookup
    ON public.t_inv_internal_request (tenant_id, from_warehouse_id, status, pb_date DESC);

-- ============================================================================
-- 4. UNPLANNED RECEIPT / ISSUE & SAMPLE (RIU)
-- ============================================================================
CREATE TABLE IF NOT EXISTS public.t_inv_unplanned_tx (
    riu_id         BIGSERIAL PRIMARY KEY,
    riu_no         VARCHAR(40) NOT NULL,
    tenant_id      BIGINT NOT NULL DEFAULT 1,
    entity_id      BIGINT NOT NULL,
    warehouse_id   BIGINT NOT NULL,
    tx_date        DATE NOT NULL DEFAULT CURRENT_DATE,
    tx_direction   VARCHAR(20) NOT NULL CHECK (tx_direction IN ('RECEIPT','ISSUE')),
    reason_code    VARCHAR(30) NOT NULL DEFAULT 'SAMPLE'
                   CHECK (reason_code IN ('SAMPLE','SCRAP','DONATION','FOUND_STOCK','ADJUSTMENT','INTERNAL_USE','R_AND_D')),
    cost_center    VARCHAR(60) NOT NULL DEFAULT '',
    recipient_name VARCHAR(120) NOT NULL DEFAULT '',
    total_qty      NUMERIC(18,3) NOT NULL DEFAULT 0,
    total_value    NUMERIC(18,2) NOT NULL DEFAULT 0,
    status         VARCHAR(20) NOT NULL DEFAULT 'DRAFT' CHECK (status IN ('DRAFT','POSTED','VOID')),
    journal_id     BIGINT,
    notes          TEXT,
    posted_by      VARCHAR(60),
    posted_at      TIMESTAMPTZ,
    created_by     VARCHAR(60),
    created_at     TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at     TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    CONSTRAINT uq_inv_riu_no UNIQUE (tenant_id, riu_no)
);

CREATE TABLE IF NOT EXISTS public.t_inv_unplanned_tx_item (
    riu_item_id BIGSERIAL PRIMARY KEY,
    riu_id      BIGINT NOT NULL REFERENCES public.t_inv_unplanned_tx(riu_id) ON DELETE CASCADE,
    seq         INT NOT NULL DEFAULT 1,
    kode_produk VARCHAR(64) NOT NULL,
    nama_produk VARCHAR(200) NOT NULL DEFAULT '',
    qty         NUMERIC(18,3) NOT NULL CHECK (qty > 0),
    unit_cost   NUMERIC(18,2) NOT NULL DEFAULT 0,
    line_value  NUMERIC(18,2) NOT NULL DEFAULT 0,
    batch_no    VARCHAR(64) NOT NULL DEFAULT '',
    notes       TEXT
);

CREATE INDEX IF NOT EXISTS idx_inv_riu_lookup
    ON public.t_inv_unplanned_tx (tenant_id, warehouse_id, status, tx_date DESC);

-- ============================================================================
-- 5. REGISTRASI MENU BACKOFFICE: Estimasi Cetak, PB & RIU (Parent 6)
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

    SELECT menu_id INTO v_parent_id FROM public.t_menu WHERE menu_id = 6 LIMIT 1;

    SELECT menu_id INTO v_menu_id
    FROM public.t_menu
    WHERE LOWER(COALESCE(form_name, '')) = 'frmerpprintingops'
       OR LOWER(COALESCE(web_route, '')) = '/backoffice/erp-printing-ops'
    LIMIT 1;

    IF v_menu_id IS NULL THEN
        SELECT COALESCE(MAX(menu_id), 118) + 1 INTO v_menu_id FROM public.t_menu;
        IF v_is_active_bool THEN
            INSERT INTO public.t_menu (
                menu_id, parent_id, menu_name, menu_caption, menu_icon,
                menu_url, form_name, web_route, menu_order, is_active, is_web_enabled,
                created_by, created_at, updated_by, updated_at
            ) VALUES (
                v_menu_id, v_parent_id, 'Estimasi Cetak, PB & RIU', 'Estimasi Cetak, PB & RIU', 'print_icon',
                'Retail.frmERPPrintingOps', 'frmERPPrintingOps', '/backoffice/erp-printing-ops', 21, TRUE, TRUE,
                'migration-000108', NOW(), 'migration-000108', NOW()
            );
        ELSE
            INSERT INTO public.t_menu (
                menu_id, parent_id, menu_name, menu_caption, menu_icon,
                menu_url, form_name, web_route, menu_order, is_active, is_web_enabled,
                created_by, created_at, updated_by, updated_at
            ) VALUES (
                v_menu_id, v_parent_id, 'Estimasi Cetak, PB & RIU', 'Estimasi Cetak, PB & RIU', 'print_icon',
                'Retail.frmERPPrintingOps', 'frmERPPrintingOps', '/backoffice/erp-printing-ops', 21, 'Y', TRUE,
                'migration-000108', NOW(), 'migration-000108', NOW()
            );
        END IF;
    ELSE
        UPDATE public.t_menu
        SET parent_id      = COALESCE(v_parent_id, parent_id),
            menu_name      = 'Estimasi Cetak, PB & RIU',
            menu_caption   = 'Estimasi Cetak, PB & RIU',
            menu_icon      = 'print_icon',
            menu_url       = 'Retail.frmERPPrintingOps',
            form_name      = 'frmERPPrintingOps',
            web_route      = '/backoffice/erp-printing-ops',
            menu_order     = 21,
            is_web_enabled = TRUE,
            updated_by     = 'migration-000108',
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
           'migration-000108', NOW(), 'migration-000108', NOW()
    FROM public.t_user_role r
    WHERE r.role_id IN (1, 3, 5, 6, 99);

    FOR v_role_id IN
        SELECT role_id FROM public.t_user_role
        WHERE role_id NOT IN (1, 2, 3, 5, 6, 99)
          AND (
              LOWER(COALESCE(role_name, '')) LIKE '%manager%'
              OR LOWER(COALESCE(role_name, '')) LIKE '%produks%'
              OR LOWER(COALESCE(role_name, '')) LIKE '%ppic%'
              OR LOWER(COALESCE(role_name, '')) LIKE '%gudang%'
              OR LOWER(COALESCE(role_name, '')) LIKE '%estim%'
          )
    LOOP
        DELETE FROM public.t_role_menu_access
        WHERE menu_id = v_menu_id AND role_id = v_role_id;

        INSERT INTO public.t_role_menu_access (
            role_id, menu_id, can_view, can_add, can_edit, can_delete,
            created_by, created_at, updated_by, updated_at
        ) VALUES (
            v_role_id, v_menu_id, TRUE, FALSE, FALSE, FALSE,
            'migration-000108', NOW(), 'migration-000108', NOW()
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
