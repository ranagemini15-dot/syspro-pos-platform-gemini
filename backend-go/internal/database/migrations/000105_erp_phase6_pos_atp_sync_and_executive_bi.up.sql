-- 000105_erp_phase6_pos_atp_sync_and_executive_bi.up.sql
-- ERP Fase 6: POS <-> ERP ATP Sync & Executive BI Command Center

BEGIN;

-- ============================================================================
-- 1. LOG SINKRONISASI ATP WMS -> POS (t_erp_pos_atp_sync_log)
-- ============================================================================
CREATE TABLE IF NOT EXISTS public.t_erp_pos_atp_sync_log (
    sync_id        BIGSERIAL PRIMARY KEY,
    tenant_id      BIGINT NOT NULL DEFAULT 1,
    entity_id      BIGINT NOT NULL,
    warehouse_id   BIGINT NOT NULL,
    kode_cabang    VARCHAR(60) NOT NULL,
    sync_mode      VARCHAR(30) NOT NULL DEFAULT 'WMS_TO_POS'
                   CHECK (sync_mode IN ('WMS_TO_POS','FULL_RECONCILE')),
    skus_checked   INT NOT NULL DEFAULT 0,
    skus_updated   INT NOT NULL DEFAULT 0,
    total_variance NUMERIC(18,3) NOT NULL DEFAULT 0,
    status         VARCHAR(20) NOT NULL DEFAULT 'SUCCESS'
                   CHECK (status IN ('SUCCESS','FAILED')),
    notes          TEXT,
    triggered_by   VARCHAR(60),
    synced_at      TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_pos_atp_sync_log
    ON public.t_erp_pos_atp_sync_log (tenant_id, warehouse_id, synced_at DESC);

-- ============================================================================
-- 2. SNAPSHOT KPI EKSEKUTIF HARIAN (t_erp_bi_kpi_snapshot)
-- ============================================================================
CREATE TABLE IF NOT EXISTS public.t_erp_bi_kpi_snapshot (
    snapshot_id       BIGSERIAL PRIMARY KEY,
    tenant_id         BIGINT NOT NULL DEFAULT 1,
    entity_id         BIGINT,
    snapshot_date     DATE NOT NULL,
    pos_revenue       NUMERIC(18,2) NOT NULL DEFAULT 0,
    b2b_revenue       NUMERIC(18,2) NOT NULL DEFAULT 0,
    total_ar_open     NUMERIC(18,2) NOT NULL DEFAULT 0,
    total_ap_open     NUMERIC(18,2) NOT NULL DEFAULT 0,
    inventory_value   NUMERIC(18,2) NOT NULL DEFAULT 0,
    atp_shortage_skus INT NOT NULL DEFAULT 0,
    expiring_lots_30d INT NOT NULL DEFAULT 0,
    pending_approvals INT NOT NULL DEFAULT 0,
    created_by        VARCHAR(60),
    created_at        TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE UNIQUE INDEX IF NOT EXISTS uq_erp_bi_snapshot_day
    ON public.t_erp_bi_kpi_snapshot (tenant_id, COALESCE(entity_id, 0), snapshot_date);

-- ============================================================================
-- 3. REGISTRASI MENU BACKOFFICE: Executive BI & ATP Command (Parent 7)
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
    WHERE LOWER(COALESCE(form_name, '')) = 'frmexecutivebi'
       OR LOWER(COALESCE(web_route, '')) = '/backoffice/executive-bi'
    LIMIT 1;

    IF v_menu_id IS NULL THEN
        SELECT COALESCE(MAX(menu_id), 116) + 1 INTO v_menu_id FROM public.t_menu;
        IF v_is_active_bool THEN
            INSERT INTO public.t_menu (
                menu_id, parent_id, menu_name, menu_caption, menu_icon,
                menu_url, form_name, web_route, menu_order, is_active, is_web_enabled,
                created_by, created_at, updated_by, updated_at
            ) VALUES (
                v_menu_id, v_parent_id, 'Executive BI & ATP Command', 'Executive BI & ATP Command', 'chart_icon',
                'Retail.frmExecutiveBI', 'frmExecutiveBI', '/backoffice/executive-bi', 2, TRUE, TRUE,
                'migration-000105', NOW(), 'migration-000105', NOW()
            );
        ELSE
            INSERT INTO public.t_menu (
                menu_id, parent_id, menu_name, menu_caption, menu_icon,
                menu_url, form_name, web_route, menu_order, is_active, is_web_enabled,
                created_by, created_at, updated_by, updated_at
            ) VALUES (
                v_menu_id, v_parent_id, 'Executive BI & ATP Command', 'Executive BI & ATP Command', 'chart_icon',
                'Retail.frmExecutiveBI', 'frmExecutiveBI', '/backoffice/executive-bi', 2, 'Y', TRUE,
                'migration-000105', NOW(), 'migration-000105', NOW()
            );
        END IF;
    ELSE
        UPDATE public.t_menu
        SET parent_id      = COALESCE(v_parent_id, parent_id),
            menu_name      = 'Executive BI & ATP Command',
            menu_caption   = 'Executive BI & ATP Command',
            menu_icon      = 'chart_icon',
            menu_url       = 'Retail.frmExecutiveBI',
            form_name      = 'frmExecutiveBI',
            web_route      = '/backoffice/executive-bi',
            menu_order     = 2,
            is_web_enabled = TRUE,
            updated_by     = 'migration-000105',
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
    SELECT r.role_id, v_menu_id, TRUE, (r.role_id IN (1, 5, 6, 99)), (r.role_id IN (1, 5, 99)), (r.role_id IN (1, 99)),
           'migration-000105', NOW(), 'migration-000105', NOW()
    FROM public.t_user_role r
    WHERE r.role_id IN (1, 3, 5, 6, 99);

    FOR v_role_id IN
        SELECT role_id FROM public.t_user_role
        WHERE role_id NOT IN (1, 2, 3, 5, 6, 99)
          AND (
              LOWER(COALESCE(role_name, '')) LIKE '%manager%'
              OR LOWER(COALESCE(role_name, '')) LIKE '%spv%'
              OR LOWER(COALESCE(role_name, '')) LIKE '%finance%'
              OR LOWER(COALESCE(role_name, '')) LIKE '%direk%'
              OR LOWER(COALESCE(role_name, '')) LIKE '%exec%'
          )
    LOOP
        DELETE FROM public.t_role_menu_access
        WHERE menu_id = v_menu_id AND role_id = v_role_id;

        INSERT INTO public.t_role_menu_access (
            role_id, menu_id, can_view, can_add, can_edit, can_delete,
            created_by, created_at, updated_by, updated_at
        ) VALUES (
            v_role_id, v_menu_id, TRUE, FALSE, FALSE, FALSE,
            'migration-000105', NOW(), 'migration-000105', NOW()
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
