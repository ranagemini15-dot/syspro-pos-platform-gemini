-- 000103_erp_phase4_wms_enterprise.up.sql
-- ERP Fase 4: WMS Enterprise
-- Lot/Batch FEFO, Stock Reservation / ATP, Putaway & QC Queue,
-- Bin-to-Bin Move, Wave Pick/Pack & Auto-Replenishment Min/Max -> PR

BEGIN;

-- ============================================================================
-- 1. EXPAND t_erp_doc_sequence UNTUK PICK, PUT, MOVE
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
            'PR','RFQ','SQ','SO','DO','PICK','PUT','CN','DN','BUD','APR','LC','MOVE'
        ));
END $$;

INSERT INTO public.t_erp_doc_sequence (tenant_id, doc_type, prefix, period_format, padding)
SELECT t.tenant_id, d.doc_type, d.prefix, 'YYMM', 5
FROM public.t_org_tenant t
CROSS JOIN (VALUES ('PICK', 'PCK'), ('PUT', 'PUT'), ('MOVE', 'MOV')) AS d(doc_type, prefix)
WHERE NOT EXISTS (
    SELECT 1 FROM public.t_erp_doc_sequence s
    WHERE s.tenant_id = t.tenant_id
      AND s.entity_id IS NULL
      AND s.outlet_id IS NULL
      AND s.doc_type = d.doc_type
);

-- ============================================================================
-- 2. LOT / BATCH / EXPIRY BALANCE (t_wms_stock_lot)
-- ============================================================================
CREATE TABLE IF NOT EXISTS public.t_wms_stock_lot (
    lot_id       BIGSERIAL PRIMARY KEY,
    tenant_id    BIGINT NOT NULL DEFAULT 1,
    entity_id    BIGINT NOT NULL,
    warehouse_id BIGINT NOT NULL,
    location_id  BIGINT,
    kode_produk  VARCHAR(64) NOT NULL,
    batch_no     VARCHAR(64) NOT NULL DEFAULT '',
    mfg_date     DATE,
    expiry_date  DATE,
    qc_status    VARCHAR(20) NOT NULL DEFAULT 'AVAILABLE'
                 CHECK (qc_status IN ('AVAILABLE','QUARANTINE','BLOCKED','EXPIRED')),
    grn_id       BIGINT,
    qty_on_hand  NUMERIC(18,3) NOT NULL DEFAULT 0,
    qty_reserved NUMERIC(18,3) NOT NULL DEFAULT 0,
    unit_cost    NUMERIC(18,2) NOT NULL DEFAULT 0,
    received_at  TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    notes        TEXT,
    updated_at   TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE UNIQUE INDEX IF NOT EXISTS uq_wms_stock_lot_key
    ON public.t_wms_stock_lot (tenant_id, warehouse_id, COALESCE(location_id, 0), kode_produk, batch_no);

CREATE INDEX IF NOT EXISTS idx_wms_stock_lot_fefo
    ON public.t_wms_stock_lot (tenant_id, warehouse_id, kode_produk, qc_status, expiry_date ASC NULLS LAST, received_at ASC);

-- Idempotent backfill dari t_inv_stock_on_hand yang sudah ada
INSERT INTO public.t_wms_stock_lot (
    tenant_id, entity_id, warehouse_id, location_id, kode_produk,
    batch_no, expiry_date, qc_status, qty_on_hand, qty_reserved, unit_cost, received_at, updated_at
)
SELECT
    COALESCE(s.tenant_id, w.tenant_id, 1),
    COALESCE(s.entity_id, w.entity_id, 1),
    s.warehouse_id,
    s.location_id,
    s.kode_produk,
    COALESCE(NULLIF(BTRIM(s.batch_no), ''), ''),
    s.expiry_date,
    'AVAILABLE',
    COALESCE(s.qty_on_hand, 0),
    COALESCE(s.qty_reserved, 0),
    COALESCE(s.avg_cost, 0),
    COALESCE(s.updated_at, NOW()),
    NOW()
FROM public.t_inv_stock_on_hand s
LEFT JOIN public.t_inv_warehouse w ON w.warehouse_id = s.warehouse_id
WHERE COALESCE(s.qty_on_hand, 0) > 0
  AND COALESCE(BTRIM(s.kode_produk), '') <> ''
ON CONFLICT (tenant_id, warehouse_id, COALESCE(location_id, 0), kode_produk, batch_no) DO NOTHING;

-- ============================================================================
-- 3. STOCK RESERVATION / ATP (t_wms_stock_reservation)
-- ============================================================================
CREATE TABLE IF NOT EXISTS public.t_wms_stock_reservation (
    reservation_id  BIGSERIAL PRIMARY KEY,
    tenant_id       BIGINT NOT NULL DEFAULT 1,
    entity_id       BIGINT NOT NULL,
    warehouse_id    BIGINT NOT NULL,
    location_id     BIGINT,
    lot_id          BIGINT REFERENCES public.t_wms_stock_lot(lot_id),
    kode_produk     VARCHAR(64) NOT NULL,
    source_doc_type VARCHAR(20) NOT NULL DEFAULT 'SO'
                    CHECK (source_doc_type IN ('SO','DO','TRF','POS','MANUAL')),
    source_doc_id   BIGINT,
    source_doc_no   VARCHAR(60),
    qty_reserved    NUMERIC(18,3) NOT NULL CHECK (qty_reserved > 0),
    qty_fulfilled   NUMERIC(18,3) NOT NULL DEFAULT 0,
    status          VARCHAR(20) NOT NULL DEFAULT 'ACTIVE'
                    CHECK (status IN ('ACTIVE','FULFILLED','RELEASED','EXPIRED')),
    expires_at      TIMESTAMPTZ,
    notes           TEXT,
    created_by      VARCHAR(60),
    created_at      TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at      TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_wms_res_active
    ON public.t_wms_stock_reservation (tenant_id, warehouse_id, kode_produk, status);

-- ============================================================================
-- 4. PUTAWAY & QC QUEUE (t_wms_putaway_task)
-- ============================================================================
CREATE TABLE IF NOT EXISTS public.t_wms_putaway_task (
    putaway_id       BIGSERIAL PRIMARY KEY,
    putaway_no       VARCHAR(40) NOT NULL,
    tenant_id        BIGINT NOT NULL DEFAULT 1,
    entity_id        BIGINT NOT NULL,
    warehouse_id     BIGINT NOT NULL,
    grn_id           BIGINT,
    grn_no           VARCHAR(40),
    kode_produk      VARCHAR(64) NOT NULL,
    nama_produk      VARCHAR(200) NOT NULL,
    batch_no         VARCHAR(64) NOT NULL DEFAULT '',
    expiry_date      DATE,
    from_location_id BIGINT,
    to_location_id   BIGINT,
    qty_expected     NUMERIC(18,3) NOT NULL CHECK (qty_expected > 0),
    qty_putaway      NUMERIC(18,3) NOT NULL DEFAULT 0,
    unit_cost        NUMERIC(18,2) NOT NULL DEFAULT 0,
    qc_status        VARCHAR(20) NOT NULL DEFAULT 'PENDING_QC'
                     CHECK (qc_status IN ('PENDING_QC','PASSED','QUARANTINE','REJECTED')),
    status           VARCHAR(20) NOT NULL DEFAULT 'OPEN'
                     CHECK (status IN ('OPEN','IN_PROGRESS','COMPLETED','CANCELLED')),
    assigned_to      VARCHAR(60),
    qc_notes         TEXT,
    completed_by     VARCHAR(60),
    completed_at     TIMESTAMPTZ,
    created_by       VARCHAR(60),
    created_at       TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at       TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    CONSTRAINT uq_wms_putaway_no UNIQUE (tenant_id, putaway_no)
);

CREATE INDEX IF NOT EXISTS idx_wms_putaway_lookup
    ON public.t_wms_putaway_task (tenant_id, warehouse_id, status, created_at DESC);

-- ============================================================================
-- 5. BIN-TO-BIN MOVE (t_wms_bin_move)
-- ============================================================================
CREATE TABLE IF NOT EXISTS public.t_wms_bin_move (
    move_id          BIGSERIAL PRIMARY KEY,
    move_no          VARCHAR(40) NOT NULL,
    tenant_id        BIGINT NOT NULL DEFAULT 1,
    entity_id        BIGINT NOT NULL,
    warehouse_id     BIGINT NOT NULL,
    kode_produk      VARCHAR(64) NOT NULL,
    nama_produk      VARCHAR(200) NOT NULL,
    batch_no         VARCHAR(64) NOT NULL DEFAULT '',
    from_location_id BIGINT NOT NULL,
    to_location_id   BIGINT NOT NULL,
    qty              NUMERIC(18,3) NOT NULL CHECK (qty > 0),
    reason           VARCHAR(160) NOT NULL DEFAULT 'RELOCATION',
    status           VARCHAR(20) NOT NULL DEFAULT 'POSTED'
                     CHECK (status IN ('POSTED','CANCELLED')),
    moved_by         VARCHAR(60),
    moved_at         TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    CONSTRAINT uq_wms_bin_move_no UNIQUE (tenant_id, move_no)
);

CREATE INDEX IF NOT EXISTS idx_wms_bin_move_lookup
    ON public.t_wms_bin_move (tenant_id, warehouse_id, moved_at DESC);

-- ============================================================================
-- 6. WAVE PICK / PACK (t_wms_pick_wave & t_wms_pick_wave_item)
-- ============================================================================
CREATE TABLE IF NOT EXISTS public.t_wms_pick_wave (
    wave_id         BIGSERIAL PRIMARY KEY,
    wave_no         VARCHAR(40) NOT NULL,
    tenant_id       BIGINT NOT NULL DEFAULT 1,
    entity_id       BIGINT NOT NULL,
    warehouse_id    BIGINT NOT NULL,
    strategy        VARCHAR(10) NOT NULL DEFAULT 'FEFO'
                    CHECK (strategy IN ('FEFO','FIFO')),
    source_doc_type VARCHAR(20) NOT NULL DEFAULT 'SO'
                    CHECK (source_doc_type IN ('SO','DO','TRF','MANUAL')),
    source_doc_id   BIGINT,
    source_doc_no   VARCHAR(60),
    status          VARCHAR(20) NOT NULL DEFAULT 'RELEASED'
                    CHECK (status IN ('DRAFT','RELEASED','PICKING','PACKED','COMPLETED','CANCELLED')),
    picker_name     VARCHAR(80),
    packer_name     VARCHAR(80),
    packed_packages INT NOT NULL DEFAULT 0,
    notes           TEXT,
    created_by      VARCHAR(60),
    created_at      TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at      TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    CONSTRAINT uq_wms_pick_wave_no UNIQUE (tenant_id, wave_no)
);

CREATE TABLE IF NOT EXISTS public.t_wms_pick_wave_item (
    wave_item_id  BIGSERIAL PRIMARY KEY,
    wave_id       BIGINT NOT NULL REFERENCES public.t_wms_pick_wave(wave_id) ON DELETE CASCADE,
    seq           INT NOT NULL DEFAULT 1,
    kode_produk   VARCHAR(64) NOT NULL,
    nama_produk   VARCHAR(200) NOT NULL,
    location_id   BIGINT,
    location_code VARCHAR(40),
    lot_id        BIGINT,
    batch_no      VARCHAR(64) NOT NULL DEFAULT '',
    expiry_date   DATE,
    qty_requested NUMERIC(18,3) NOT NULL CHECK (qty_requested > 0),
    qty_picked    NUMERIC(18,3) NOT NULL DEFAULT 0,
    qty_packed    NUMERIC(18,3) NOT NULL DEFAULT 0,
    pick_status   VARCHAR(20) NOT NULL DEFAULT 'OPEN'
                  CHECK (pick_status IN ('OPEN','PICKED','PACKED','SHORT'))
);

CREATE INDEX IF NOT EXISTS idx_wms_wave_lookup
    ON public.t_wms_pick_wave (tenant_id, warehouse_id, status, created_at DESC);

-- ============================================================================
-- 7. AUTO-REPLENISHMENT MIN/MAX RULE (t_wms_replenishment_rule)
-- ============================================================================
CREATE TABLE IF NOT EXISTS public.t_wms_replenishment_rule (
    rule_id            BIGSERIAL PRIMARY KEY,
    tenant_id          BIGINT NOT NULL DEFAULT 1,
    entity_id          BIGINT NOT NULL,
    warehouse_id       BIGINT NOT NULL,
    kode_produk        VARCHAR(64) NOT NULL,
    min_qty            NUMERIC(18,3) NOT NULL DEFAULT 0 CHECK (min_qty >= 0),
    max_qty            NUMERIC(18,3) NOT NULL DEFAULT 0 CHECK (max_qty >= 0),
    reorder_qty        NUMERIC(18,3) NOT NULL DEFAULT 0 CHECK (reorder_qty >= 0),
    preferred_supplier VARCHAR(64),
    is_active          BOOLEAN NOT NULL DEFAULT TRUE,
    updated_by         VARCHAR(60),
    updated_at         TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    CONSTRAINT uq_wms_replenish_rule UNIQUE (tenant_id, warehouse_id, kode_produk)
);

-- ============================================================================
-- 8. REGISTRASI MENU BACKOFFICE: WMS Enterprise (FEFO / ATP / Wave) (Parent 6)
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
    WHERE LOWER(COALESCE(form_name, '')) = 'frmwmsenterprise'
       OR LOWER(COALESCE(web_route, '')) = '/backoffice/wms-enterprise'
    LIMIT 1;

    IF v_menu_id IS NULL THEN
        SELECT COALESCE(MAX(menu_id), 114) + 1 INTO v_menu_id FROM public.t_menu;
        IF v_is_active_bool THEN
            INSERT INTO public.t_menu (
                menu_id, parent_id, menu_name, menu_caption, menu_icon,
                menu_url, form_name, web_route, menu_order, is_active, is_web_enabled,
                created_by, created_at, updated_by, updated_at
            ) VALUES (
                v_menu_id, v_parent_id, 'WMS Enterprise (FEFO / ATP / Wave)', 'WMS Enterprise (FEFO / ATP / Wave)', 'warehouse_icon',
                'Retail.frmWMSEnterprise', 'frmWMSEnterprise', '/backoffice/wms-enterprise', 18, TRUE, TRUE,
                'migration-000103', NOW(), 'migration-000103', NOW()
            );
        ELSE
            INSERT INTO public.t_menu (
                menu_id, parent_id, menu_name, menu_caption, menu_icon,
                menu_url, form_name, web_route, menu_order, is_active, is_web_enabled,
                created_by, created_at, updated_by, updated_at
            ) VALUES (
                v_menu_id, v_parent_id, 'WMS Enterprise (FEFO / ATP / Wave)', 'WMS Enterprise (FEFO / ATP / Wave)', 'warehouse_icon',
                'Retail.frmWMSEnterprise', 'frmWMSEnterprise', '/backoffice/wms-enterprise', 18, 'Y', TRUE,
                'migration-000103', NOW(), 'migration-000103', NOW()
            );
        END IF;
    ELSE
        UPDATE public.t_menu
        SET parent_id      = COALESCE(v_parent_id, parent_id),
            menu_name      = 'WMS Enterprise (FEFO / ATP / Wave)',
            menu_caption   = 'WMS Enterprise (FEFO / ATP / Wave)',
            menu_icon      = 'warehouse_icon',
            menu_url       = 'Retail.frmWMSEnterprise',
            form_name      = 'frmWMSEnterprise',
            web_route      = '/backoffice/wms-enterprise',
            menu_order     = 18,
            is_web_enabled = TRUE,
            updated_by     = 'migration-000103',
            updated_at     = NOW()
        WHERE menu_id = v_menu_id;

        IF v_is_active_bool THEN
            EXECUTE 'UPDATE public.t_menu SET is_active = TRUE WHERE menu_id = $1' USING v_menu_id;
        ELSE
            EXECUTE 'UPDATE public.t_menu SET is_active = ''Y'' WHERE menu_id = $1' USING v_menu_id;
        END IF;
    END IF;

    DELETE FROM public.t_role_menu_access
    WHERE menu_id = v_menu_id AND role_id IN (1, 2, 4, 5, 6, 99);

    INSERT INTO public.t_role_menu_access (
        role_id, menu_id, can_view, can_add, can_edit, can_delete,
        created_by, created_at, updated_by, updated_at
    )
    SELECT r.role_id, v_menu_id, TRUE, TRUE, TRUE, (r.role_id IN (1, 99)),
           'migration-000103', NOW(), 'migration-000103', NOW()
    FROM public.t_user_role r
    WHERE r.role_id IN (1, 4, 5, 6, 99);

    FOR v_role_id IN
        SELECT role_id FROM public.t_user_role
        WHERE role_id NOT IN (1, 2, 4, 5, 6, 99)
          AND (
              LOWER(COALESCE(role_name, '')) LIKE '%spv%'
              OR LOWER(COALESCE(role_name, '')) LIKE '%supervisor%'
              OR LOWER(COALESCE(role_name, '')) LIKE '%gudang%'
              OR LOWER(COALESCE(role_name, '')) LIKE '%warehouse%'
              OR LOWER(COALESCE(role_name, '')) LIKE '%logistik%'
          )
    LOOP
        DELETE FROM public.t_role_menu_access
        WHERE menu_id = v_menu_id AND role_id = v_role_id;

        INSERT INTO public.t_role_menu_access (
            role_id, menu_id, can_view, can_add, can_edit, can_delete,
            created_by, created_at, updated_by, updated_at
        ) VALUES (
            v_role_id, v_menu_id, TRUE, TRUE, TRUE, FALSE,
            'migration-000103', NOW(), 'migration-000103', NOW()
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
