-- 000101_erp_phase2_o2c_sq_so_do_cn.up.sql
-- ERP Fase 2: Order-to-Cash (O2C) B2B Lengkap
-- Sales Quotation (SQ) -> Sales Order (SO) -> Delivery Order (DO) -> AR Invoice & Sales Return / Credit Note (CN)

BEGIN;

-- ============================================================================
-- 1. SALES QUOTATION (PENAWARAN HARGA B2B)
-- ============================================================================
CREATE TABLE IF NOT EXISTS public.t_sls_quotation (
    quotation_id         BIGSERIAL PRIMARY KEY,
    quotation_no         VARCHAR(40) NOT NULL,
    rev_no               SMALLINT NOT NULL DEFAULT 1,
    tenant_id            BIGINT NOT NULL DEFAULT 1,
    entity_id            BIGINT NOT NULL,
    branch_id            BIGINT,
    outlet_id            BIGINT,
    warehouse_id         BIGINT,
    quotation_date       DATE NOT NULL,
    valid_until          DATE,
    customer_id          BIGINT,
    kode_customer        VARCHAR(64) NOT NULL,
    customer_name        VARCHAR(150) NOT NULL,
    payment_term_days    INT NOT NULL DEFAULT 0,
    currency_code        VARCHAR(10) NOT NULL DEFAULT 'IDR',
    subtotal             NUMERIC(18,2) NOT NULL DEFAULT 0,
    discount_amount      NUMERIC(18,2) NOT NULL DEFAULT 0,
    tax_pct              NUMERIC(5,2) NOT NULL DEFAULT 0,
    tax_amount           NUMERIC(18,2) NOT NULL DEFAULT 0,
    grand_total          NUMERIC(18,2) NOT NULL DEFAULT 0,
    status               VARCHAR(25) NOT NULL DEFAULT 'DRAFT'
                         CHECK (status IN ('DRAFT','SENT','APPROVED','CONVERTED','EXPIRED','REJECTED','CANCELLED')),
    converted_so_id      BIGINT,
    notes                TEXT,
    terms_and_conditions TEXT,
    created_by           VARCHAR(60),
    updated_by           VARCHAR(60),
    created_at           TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at           TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    CONSTRAINT uq_sls_quotation_no UNIQUE (tenant_id, quotation_no)
);

CREATE TABLE IF NOT EXISTS public.t_sls_quotation_item (
    quotation_item_id BIGSERIAL PRIMARY KEY,
    quotation_id      BIGINT NOT NULL REFERENCES public.t_sls_quotation(quotation_id) ON DELETE CASCADE,
    seq               INT NOT NULL DEFAULT 1,
    kode_produk       VARCHAR(64) NOT NULL,
    nama_produk       VARCHAR(200) NOT NULL,
    uom               VARCHAR(30) NOT NULL DEFAULT 'PCS',
    qty               NUMERIC(18,3) NOT NULL CHECK (qty > 0),
    unit_price        NUMERIC(18,2) NOT NULL DEFAULT 0,
    discount_pct      NUMERIC(5,2) NOT NULL DEFAULT 0,
    line_total        NUMERIC(18,2) NOT NULL DEFAULT 0,
    notes             TEXT
);

CREATE INDEX IF NOT EXISTS idx_sls_quotation_lookup
    ON public.t_sls_quotation (tenant_id, entity_id, status, quotation_date DESC);

-- ============================================================================
-- 2. SALES ORDER (PESANAN PENJUALAN B2B)
-- ============================================================================
CREATE TABLE IF NOT EXISTS public.t_sls_order (
    so_id                  BIGSERIAL PRIMARY KEY,
    so_no                  VARCHAR(40) NOT NULL,
    quotation_id           BIGINT REFERENCES public.t_sls_quotation(quotation_id),
    tenant_id              BIGINT NOT NULL DEFAULT 1,
    entity_id              BIGINT NOT NULL,
    branch_id              BIGINT,
    outlet_id              BIGINT,
    warehouse_id           BIGINT NOT NULL,
    order_date             DATE NOT NULL,
    expected_delivery_date DATE,
    customer_id            BIGINT,
    kode_customer          VARCHAR(64) NOT NULL,
    customer_name          VARCHAR(150) NOT NULL,
    customer_po_no         VARCHAR(80),
    shipping_address       TEXT,
    payment_term_days      INT NOT NULL DEFAULT 0,
    currency_code          VARCHAR(10) NOT NULL DEFAULT 'IDR',
    subtotal               NUMERIC(18,2) NOT NULL DEFAULT 0,
    discount_amount        NUMERIC(18,2) NOT NULL DEFAULT 0,
    tax_pct                NUMERIC(5,2) NOT NULL DEFAULT 0,
    tax_amount             NUMERIC(18,2) NOT NULL DEFAULT 0,
    grand_total            NUMERIC(18,2) NOT NULL DEFAULT 0,
    credit_check_status    VARCHAR(25) NOT NULL DEFAULT 'OK',
    credit_check_note      TEXT,
    approval_request_id    BIGINT,
    status                 VARCHAR(25) NOT NULL DEFAULT 'DRAFT'
                           CHECK (status IN ('DRAFT','PENDING_APPROVAL','CONFIRMED','PARTIAL_DELIVERED','DELIVERED','INVOICED','CLOSED','CANCELLED')),
    notes                  TEXT,
    confirmed_by           VARCHAR(60),
    confirmed_at           TIMESTAMPTZ,
    created_by             VARCHAR(60),
    updated_by             VARCHAR(60),
    created_at             TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at             TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    CONSTRAINT uq_sls_order_no UNIQUE (tenant_id, so_no)
);

CREATE TABLE IF NOT EXISTS public.t_sls_order_item (
    so_item_id        BIGSERIAL PRIMARY KEY,
    so_id             BIGINT NOT NULL REFERENCES public.t_sls_order(so_id) ON DELETE CASCADE,
    seq               INT NOT NULL DEFAULT 1,
    kode_produk       VARCHAR(64) NOT NULL,
    nama_produk       VARCHAR(200) NOT NULL,
    uom               VARCHAR(30) NOT NULL DEFAULT 'PCS',
    qty_ordered       NUMERIC(18,3) NOT NULL CHECK (qty_ordered > 0),
    qty_reserved      NUMERIC(18,3) NOT NULL DEFAULT 0,
    qty_delivered     NUMERIC(18,3) NOT NULL DEFAULT 0,
    qty_invoiced      NUMERIC(18,3) NOT NULL DEFAULT 0,
    unit_price        NUMERIC(18,2) NOT NULL DEFAULT 0,
    discount_pct      NUMERIC(5,2) NOT NULL DEFAULT 0,
    line_total        NUMERIC(18,2) NOT NULL DEFAULT 0,
    unit_hpp_snapshot NUMERIC(18,2) NOT NULL DEFAULT 0,
    notes             TEXT
);

CREATE INDEX IF NOT EXISTS idx_sls_order_lookup
    ON public.t_sls_order (tenant_id, entity_id, status, order_date DESC);

-- ============================================================================
-- 3. DELIVERY ORDER (SURAT JALAN)
-- ============================================================================
CREATE TABLE IF NOT EXISTS public.t_wms_delivery_order (
    do_id               BIGSERIAL PRIMARY KEY,
    do_no               VARCHAR(40) NOT NULL,
    so_id               BIGINT REFERENCES public.t_sls_order(so_id),
    so_no               VARCHAR(40),
    tenant_id           BIGINT NOT NULL DEFAULT 1,
    entity_id           BIGINT NOT NULL,
    branch_id           BIGINT,
    outlet_id           BIGINT,
    warehouse_id        BIGINT NOT NULL,
    do_date             DATE NOT NULL,
    customer_id         BIGINT,
    kode_customer       VARCHAR(64) NOT NULL,
    customer_name       VARCHAR(150) NOT NULL,
    shipping_address    TEXT,
    driver_name         VARCHAR(100),
    vehicle_no          VARCHAR(40),
    courier_name        VARCHAR(100),
    tracking_no         VARCHAR(100),
    pod_received_by     VARCHAR(100),
    pod_received_at     TIMESTAMPTZ,
    pod_attachment_uuid VARCHAR(64),
    ar_invoice_id       BIGINT,
    ar_invoice_no       VARCHAR(40),
    total_qty           NUMERIC(18,3) NOT NULL DEFAULT 0,
    total_cost_hpp      NUMERIC(18,2) NOT NULL DEFAULT 0,
    status              VARCHAR(25) NOT NULL DEFAULT 'DRAFT'
                        CHECK (status IN ('DRAFT','SHIPPED','DELIVERED','INVOICED','CANCELLED')),
    shipped_at          TIMESTAMPTZ,
    shipped_by          VARCHAR(60),
    notes               TEXT,
    created_by          VARCHAR(60),
    created_at          TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at          TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    CONSTRAINT uq_wms_delivery_order_no UNIQUE (tenant_id, do_no)
);

CREATE TABLE IF NOT EXISTS public.t_wms_delivery_order_item (
    do_item_id    BIGSERIAL PRIMARY KEY,
    do_id         BIGINT NOT NULL REFERENCES public.t_wms_delivery_order(do_id) ON DELETE CASCADE,
    so_item_id    BIGINT,
    location_id   BIGINT,
    kode_produk   VARCHAR(64) NOT NULL,
    nama_produk   VARCHAR(200) NOT NULL,
    uom           VARCHAR(30) NOT NULL DEFAULT 'PCS',
    batch_no      VARCHAR(60),
    expiry_date   DATE,
    qty_shipped   NUMERIC(18,3) NOT NULL CHECK (qty_shipped > 0),
    unit_price    NUMERIC(18,2) NOT NULL DEFAULT 0,
    unit_cost_hpp NUMERIC(18,2) NOT NULL DEFAULT 0,
    line_total    NUMERIC(18,2) NOT NULL DEFAULT 0,
    notes         TEXT
);

CREATE INDEX IF NOT EXISTS idx_wms_do_lookup
    ON public.t_wms_delivery_order (tenant_id, entity_id, status, do_date DESC);

-- ============================================================================
-- 4. SALES RETURN B2B & CREDIT NOTE (CN)
-- ============================================================================
CREATE TABLE IF NOT EXISTS public.t_sls_return_cn (
    return_id            BIGSERIAL PRIMARY KEY,
    cn_no                VARCHAR(40) NOT NULL,
    tenant_id            BIGINT NOT NULL DEFAULT 1,
    entity_id            BIGINT NOT NULL,
    branch_id            BIGINT,
    outlet_id            BIGINT,
    warehouse_id         BIGINT NOT NULL,
    so_id                BIGINT,
    do_id                BIGINT,
    ar_invoice_id        BIGINT,
    return_date          DATE NOT NULL,
    customer_id          BIGINT,
    kode_customer        VARCHAR(64) NOT NULL,
    customer_name        VARCHAR(150) NOT NULL,
    reason               TEXT NOT NULL,
    restock_to_warehouse BOOLEAN NOT NULL DEFAULT TRUE,
    subtotal             NUMERIC(18,2) NOT NULL DEFAULT 0,
    tax_pct              NUMERIC(5,2) NOT NULL DEFAULT 0,
    tax_amount           NUMERIC(18,2) NOT NULL DEFAULT 0,
    total_credit_amount  NUMERIC(18,2) NOT NULL DEFAULT 0,
    status               VARCHAR(20) NOT NULL DEFAULT 'DRAFT'
                         CHECK (status IN ('DRAFT','POSTED','CANCELLED')),
    posted_at            TIMESTAMPTZ,
    posted_by            VARCHAR(60),
    created_by           VARCHAR(60),
    created_at           TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at           TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    CONSTRAINT uq_sls_return_cn_no UNIQUE (tenant_id, cn_no)
);

CREATE TABLE IF NOT EXISTS public.t_sls_return_cn_item (
    return_item_id BIGSERIAL PRIMARY KEY,
    return_id      BIGINT NOT NULL REFERENCES public.t_sls_return_cn(return_id) ON DELETE CASCADE,
    do_item_id     BIGINT,
    location_id    BIGINT,
    kode_produk    VARCHAR(64) NOT NULL,
    nama_produk    VARCHAR(200) NOT NULL,
    uom            VARCHAR(30) NOT NULL DEFAULT 'PCS',
    qty_returned   NUMERIC(18,3) NOT NULL CHECK (qty_returned > 0),
    unit_price     NUMERIC(18,2) NOT NULL DEFAULT 0,
    unit_cost_hpp  NUMERIC(18,2) NOT NULL DEFAULT 0,
    line_total     NUMERIC(18,2) NOT NULL DEFAULT 0,
    notes          TEXT
);

CREATE INDEX IF NOT EXISTS idx_sls_return_cn_lookup
    ON public.t_sls_return_cn (tenant_id, entity_id, status, return_date DESC);

-- ============================================================================
-- 5. PERLUASAN ADITIF t_fin_ar_invoice UNTUK LINKING SO & DO
-- ============================================================================
ALTER TABLE public.t_fin_ar_invoice
    ADD COLUMN IF NOT EXISTS so_id BIGINT,
    ADD COLUMN IF NOT EXISTS do_id BIGINT;

-- ============================================================================
-- 6. REGISTRASI MENU BACKOFFICE: Penjualan B2B (SQ/SO/DO/CN) (Parent 6)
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
    WHERE LOWER(COALESCE(form_name, '')) = 'frmsaleso2c'
       OR LOWER(COALESCE(web_route, '')) = '/backoffice/sales-o2c'
    LIMIT 1;

    IF v_menu_id IS NULL THEN
        SELECT COALESCE(MAX(menu_id), 112) + 1 INTO v_menu_id FROM public.t_menu;
        IF v_is_active_bool THEN
            INSERT INTO public.t_menu (
                menu_id, parent_id, menu_name, menu_caption, menu_icon,
                menu_url, form_name, web_route, menu_order, is_active, is_web_enabled,
                created_by, created_at, updated_by, updated_at
            ) VALUES (
                v_menu_id, v_parent_id, 'Penjualan B2B (SQ/SO/DO/CN)', 'Penjualan B2B (SQ/SO/DO/CN)', 'clipboard_icon',
                'Retail.frmSalesO2C', 'frmSalesO2C', '/backoffice/sales-o2c', 16, TRUE, TRUE,
                'migration-000101', NOW(), 'migration-000101', NOW()
            );
        ELSE
            INSERT INTO public.t_menu (
                menu_id, parent_id, menu_name, menu_caption, menu_icon,
                menu_url, form_name, web_route, menu_order, is_active, is_web_enabled,
                created_by, created_at, updated_by, updated_at
            ) VALUES (
                v_menu_id, v_parent_id, 'Penjualan B2B (SQ/SO/DO/CN)', 'Penjualan B2B (SQ/SO/DO/CN)', 'clipboard_icon',
                'Retail.frmSalesO2C', 'frmSalesO2C', '/backoffice/sales-o2c', 16, 'Y', TRUE,
                'migration-000101', NOW(), 'migration-000101', NOW()
            );
        END IF;
    ELSE
        UPDATE public.t_menu
        SET parent_id      = COALESCE(v_parent_id, parent_id),
            menu_name      = 'Penjualan B2B (SQ/SO/DO/CN)',
            menu_caption   = 'Penjualan B2B (SQ/SO/DO/CN)',
            menu_icon      = 'clipboard_icon',
            menu_url       = 'Retail.frmSalesO2C',
            form_name      = 'frmSalesO2C',
            web_route      = '/backoffice/sales-o2c',
            menu_order     = 16,
            is_web_enabled = TRUE,
            updated_by     = 'migration-000101',
            updated_at     = NOW()
        WHERE menu_id = v_menu_id;

        IF v_is_active_bool THEN
            EXECUTE 'UPDATE public.t_menu SET is_active = TRUE WHERE menu_id = $1' USING v_menu_id;
        ELSE
            EXECUTE 'UPDATE public.t_menu SET is_active = ''Y'' WHERE menu_id = $1' USING v_menu_id;
        END IF;
    END IF;

    DELETE FROM public.t_role_menu_access
    WHERE menu_id = v_menu_id AND role_id IN (1, 2, 99);

    INSERT INTO public.t_role_menu_access (
        role_id, menu_id, can_view, can_add, can_edit, can_delete,
        created_by, created_at, updated_by, updated_at
    )
    SELECT r.role_id, v_menu_id, TRUE, TRUE, TRUE, TRUE,
           'migration-000101', NOW(), 'migration-000101', NOW()
    FROM public.t_user_role r
    WHERE r.role_id IN (1, 99);

    FOR v_role_id IN
        SELECT role_id FROM public.t_user_role
        WHERE role_id NOT IN (1, 2, 99)
          AND (
              LOWER(COALESCE(role_name, '')) LIKE '%manager%'
              OR LOWER(COALESCE(role_name, '')) LIKE '%spv%'
              OR LOWER(COALESCE(role_name, '')) LIKE '%supervisor%'
              OR LOWER(COALESCE(role_name, '')) LIKE '%sales%'
              OR LOWER(COALESCE(role_name, '')) LIKE '%finance%'
              OR LOWER(COALESCE(role_name, '')) LIKE '%keuangan%'
              OR LOWER(COALESCE(role_name, '')) LIKE '%akunt%'
              OR LOWER(COALESCE(role_name, '')) LIKE '%gudang%'
          )
    LOOP
        DELETE FROM public.t_role_menu_access
        WHERE menu_id = v_menu_id AND role_id = v_role_id;

        INSERT INTO public.t_role_menu_access (
            role_id, menu_id, can_view, can_add, can_edit, can_delete,
            created_by, created_at, updated_by, updated_at
        ) VALUES (
            v_role_id, v_menu_id, TRUE, TRUE, TRUE, FALSE,
            'migration-000101', NOW(), 'migration-000101', NOW()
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
