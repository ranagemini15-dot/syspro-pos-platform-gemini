-- Migration 000051: Add 6 missing backoffice menus from recent developments:
--   1. Payment Gateway (Dual-Mode)  -> /backoffice/settings/payment-gateway  (Parent 8)
--   2. Approval Reservasi Wisata    -> /backoffice/event-calendar?tab=approvals (Parent 35)
--   3. Jadwal, Sesi & Paket Wisata  -> /backoffice/event-calendar?tab=slots     (Parent 35)
--   4. Laporan Komisi PIC Event     -> /backoffice/reports?tab=commissions      (Parent 7)
--   5. Deteksi Fraud & Anomali      -> /backoffice/reports?tab=fraud            (Parent 7)
--   6. Sesi Online & Terminal       -> /backoffice/users?tab=sessions           (Parent 9)

BEGIN;

DO $$
DECLARE
    rec RECORD;
    v_parent_id INTEGER;
    v_menu_id   INTEGER;
    v_role_id   INTEGER;
BEGIN
    FOR rec IN
        SELECT *
        FROM (VALUES
            (8,  'frmPaymentGateway',      'Payment Gateway (Dual-Mode)', 'money_icon',     '/backoffice/settings/payment-gateway',    10, FALSE, FALSE),
            (35, 'frmEventApprovals',      'Approval Reservasi Wisata',   'clipboard_icon', '/backoffice/event-calendar?tab=approvals', 7, TRUE,  FALSE),
            (35, 'frmEventScheduleConfig', 'Jadwal, Sesi & Paket Wisata', 'settings_icon',  '/backoffice/event-calendar?tab=slots',     8, TRUE,  FALSE),
            (7,  'frmReportKomisiPIC',     'Laporan Komisi PIC Event',    'award_icon',     '/backoffice/reports?tab=commissions',     12, TRUE,  TRUE),
            (7,  'frmReportFraudAlerts',   'Deteksi Fraud & Anomali',     'shield_icon',    '/backoffice/reports?tab=fraud',           13, FALSE, FALSE),
            (9,  'frmDeviceSessions',      'Sesi Online & Terminal',      'monitor_icon',   '/backoffice/users?tab=sessions',          10, FALSE, FALSE)
        ) AS t(parent_id, form_name, menu_name, menu_icon, web_route, menu_order, grant_spv, grant_finance)
    LOOP
        SELECT menu_id INTO v_parent_id
        FROM public.t_menu
        WHERE menu_id = rec.parent_id
        LIMIT 1;

        SELECT menu_id INTO v_menu_id
        FROM public.t_menu
        WHERE LOWER(COALESCE(form_name, '')) = LOWER(rec.form_name)
           OR LOWER(COALESCE(menu_url, '')) LIKE '%.' || LOWER(rec.form_name)
        LIMIT 1;

        IF v_menu_id IS NULL THEN
            SELECT COALESCE(MAX(menu_id), 101) + 1 INTO v_menu_id FROM public.t_menu;
            INSERT INTO public.t_menu (
                menu_id, parent_id, menu_name, menu_caption, menu_icon,
                menu_url, form_name, web_route, menu_order, is_active, is_web_enabled,
                created_by, created_at, updated_by, updated_at
            )
            VALUES (
                v_menu_id, v_parent_id, rec.menu_name, rec.menu_name, rec.menu_icon,
                'Retail.' || rec.form_name, rec.form_name, rec.web_route, rec.menu_order, 'Y', TRUE,
                'migration-000051', NOW(), 'migration-000051', NOW()
            );
        ELSE
            UPDATE public.t_menu
            SET parent_id      = COALESCE(v_parent_id, parent_id),
                menu_name      = rec.menu_name,
                menu_caption   = rec.menu_name,
                menu_icon      = rec.menu_icon,
                menu_url       = 'Retail.' || rec.form_name,
                form_name      = rec.form_name,
                web_route      = rec.web_route,
                menu_order     = rec.menu_order,
                is_active      = 'Y',
                is_web_enabled = TRUE,
                updated_by     = 'migration-000051',
                updated_at     = NOW()
            WHERE menu_id = v_menu_id;
        END IF;

        -- Grant full access to Administrator (1) and Developer (99)
        DELETE FROM public.t_role_menu_access
        WHERE menu_id = v_menu_id AND role_id IN (1, 99);

        INSERT INTO public.t_role_menu_access (
            role_id, menu_id, can_view, can_add, can_edit, can_delete,
            created_by, created_at, updated_by, updated_at
        )
        SELECT r.role_id, v_menu_id, TRUE, TRUE, TRUE, TRUE,
               'migration-000051', NOW(), 'migration-000051', NOW()
        FROM public.t_user_role r
        WHERE r.role_id IN (1, 99);

        -- Grant to SPV Acara / Event where applicable (NEVER Cashier role_id = 2)
        IF rec.grant_spv THEN
            FOR v_role_id IN
                SELECT role_id
                FROM public.t_user_role
                WHERE role_id NOT IN (1, 2, 99)
                  AND (
                      LOWER(COALESCE(role_name, '')) LIKE '%spv acara%'
                      OR LOWER(COALESCE(role_name, '')) LIKE '%spv event%'
                  )
            LOOP
                DELETE FROM public.t_role_menu_access
                WHERE menu_id = v_menu_id AND role_id = v_role_id;

                INSERT INTO public.t_role_menu_access (
                    role_id, menu_id, can_view, can_add, can_edit, can_delete,
                    created_by, created_at, updated_by, updated_at
                )
                VALUES (
                    v_role_id, v_menu_id, TRUE,
                    (rec.form_name <> 'frmReportKomisiPIC'),
                    (rec.form_name <> 'frmReportKomisiPIC'),
                    FALSE,
                    'migration-000051', NOW(), 'migration-000051', NOW()
                );
            END LOOP;
        END IF;

        -- Grant view-only access to Finance / Akuntan roles for commission report
        IF rec.grant_finance THEN
            FOR v_role_id IN
                SELECT role_id
                FROM public.t_user_role
                WHERE role_id NOT IN (1, 2, 99)
                  AND (
                      LOWER(COALESCE(role_name, '')) LIKE '%akunt%'
                      OR LOWER(COALESCE(role_name, '')) LIKE '%finance%'
                      OR LOWER(COALESCE(role_name, '')) LIKE '%keuangan%'
                  )
            LOOP
                DELETE FROM public.t_role_menu_access
                WHERE menu_id = v_menu_id AND role_id = v_role_id;

                INSERT INTO public.t_role_menu_access (
                    role_id, menu_id, can_view, can_add, can_edit, can_delete,
                    created_by, created_at, updated_by, updated_at
                )
                VALUES (
                    v_role_id, v_menu_id, TRUE, FALSE, FALSE, FALSE,
                    'migration-000051', NOW(), 'migration-000051', NOW()
                );
            END LOOP;
        END IF;
    END LOOP;

    PERFORM setval(
        pg_get_serial_sequence('public.t_menu', 'menu_id'),
        COALESCE((SELECT MAX(menu_id) FROM public.t_menu), 1),
        TRUE
    );
END $$;

COMMIT;
