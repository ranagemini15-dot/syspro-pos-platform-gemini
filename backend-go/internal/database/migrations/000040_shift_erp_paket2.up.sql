-- 000040_shift_erp_paket2.up.sql
-- Paket 2 ERP Shift: Safe Drop ber-PIN, Rekonsiliasi Non-Tunai, Force Close, & Konsolidasi EOD Outlet

BEGIN;

ALTER TABLE public.t_arus_kas
    ADD COLUMN IF NOT EXISTS is_safe_drop BOOLEAN NOT NULL DEFAULT FALSE,
    ADD COLUMN IF NOT EXISTS verified_by  VARCHAR(64),
    ADD COLUMN IF NOT EXISTS verified_at  TIMESTAMP WITH TIME ZONE;

ALTER TABLE public.t_sesi_kasir
    ADD COLUMN IF NOT EXISTS non_cash_reconciliation JSONB,
    ADD COLUMN IF NOT EXISTS non_cash_variance_total NUMERIC(15,2) NOT NULL DEFAULT 0,
    ADD COLUMN IF NOT EXISTS is_force_closed         BOOLEAN NOT NULL DEFAULT FALSE,
    ADD COLUMN IF NOT EXISTS force_closed_by         VARCHAR(64),
    ADD COLUMN IF NOT EXISTS force_close_reason      TEXT;

CREATE TABLE IF NOT EXISTS public.t_store_eod_closings (
    eod_id                  BIGSERIAL PRIMARY KEY,
    tenant_id               BIGINT,
    kode_cabang             VARCHAR(50) NOT NULL,
    business_date           DATE NOT NULL,
    total_shifts            INTEGER NOT NULL DEFAULT 0,
    total_gross_sales       NUMERIC(15,2) NOT NULL DEFAULT 0,
    total_cash_sales        NUMERIC(15,2) NOT NULL DEFAULT 0,
    total_non_cash_sales    NUMERIC(15,2) NOT NULL DEFAULT 0,
    total_safe_drop         NUMERIC(15,2) NOT NULL DEFAULT 0,
    total_cash_to_deposit   NUMERIC(15,2) NOT NULL DEFAULT 0,
    total_retained_float    NUMERIC(15,2) NOT NULL DEFAULT 0,
    total_cash_variance     NUMERIC(15,2) NOT NULL DEFAULT 0,
    total_non_cash_variance NUMERIC(15,2) NOT NULL DEFAULT 0,
    payment_summary         JSONB,
    notes                   TEXT,
    closed_by               VARCHAR(64) NOT NULL,
    closed_at               TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT NOW(),
    status                  VARCHAR(20) NOT NULL DEFAULT 'LOCKED'
);

CREATE UNIQUE INDEX IF NOT EXISTS uq_store_eod_cabang_date
    ON public.t_store_eod_closings (LOWER(kode_cabang), business_date);

CREATE INDEX IF NOT EXISTS idx_store_eod_tenant_date
    ON public.t_store_eod_closings (tenant_id, business_date DESC);

CREATE INDEX IF NOT EXISTS idx_sesi_kasir_cabang_waktu
    ON public.t_sesi_kasir (kode_cabang, waktu_buka DESC);

DO $$
DECLARE
    v_menu_id BIGINT;
BEGIN
    SELECT menu_id INTO v_menu_id
    FROM public.t_menu
    WHERE web_route = '/backoffice/reports/shifts'
    LIMIT 1;

    IF v_menu_id IS NULL THEN
        INSERT INTO public.t_menu (
            parent_id, menu_name, menu_caption, form_name, menu_url,
            web_route, is_web_enabled, is_active, menu_order, menu_icon, created_by, created_at
        )
        VALUES (
            7, 'Monitor Shift & EOD Outlet', 'Monitor Shift & EOD Outlet',
            'frmMonitorShiftEOD', 'Retail.frmMonitorShiftEOD',
            '/backoffice/reports/shifts', TRUE, TRUE, 12, 'shield-check', 'system', NOW()
        )
        RETURNING menu_id INTO v_menu_id;
    ELSE
        UPDATE public.t_menu
        SET parent_id = 7,
            menu_name = 'Monitor Shift & EOD Outlet',
            menu_caption = 'Monitor Shift & EOD Outlet',
            is_web_enabled = TRUE,
            is_active = TRUE
        WHERE menu_id = v_menu_id;
    END IF;

    INSERT INTO public.t_role_menu_access (role_id, menu_id, can_view, can_add, can_edit, can_delete, created_at, created_by)
    SELECT r_id, v_menu_id, TRUE, TRUE, TRUE, FALSE, NOW(), 'system'
    FROM (VALUES (1), (99)) AS roles(r_id)
    WHERE NOT EXISTS (
        SELECT 1 FROM public.t_role_menu_access a
        WHERE a.role_id = roles.r_id AND a.menu_id = v_menu_id
    );
END $$;

COMMIT;