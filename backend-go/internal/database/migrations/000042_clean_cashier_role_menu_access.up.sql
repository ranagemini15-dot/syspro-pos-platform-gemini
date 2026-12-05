BEGIN;

-- 1. Pastikan menu operasional lokal kasir (Printer & Ganti Password) serta Monitor Shift EOD aktif & valid di t_menu
UPDATE public.t_menu
SET web_route = '/backoffice/reports/shifts',
    form_name = 'frmMonitorShiftEOD',
    menu_url = 'Retail.frmMonitorShiftEOD',
    is_web_enabled = TRUE
WHERE LOWER(COALESCE(form_name, '')) = 'frmmonitorshifteod'
   OR LOWER(COALESCE(web_route, '')) = '/backoffice/reports/shifts';

UPDATE public.t_menu
SET form_name = 'frmReportSupplierSales',
    menu_url = 'Retail.frmReportSupplierSales',
    is_web_enabled = TRUE
WHERE LOWER(COALESCE(web_route, '')) = '/backoffice/reports/supplier-sales'
  AND COALESCE(BTRIM(form_name), '') = '';

-- 2. Standarisasi mode akses role Kasir (role_id = 2):
--    Login selalu langsung masuk ke Layar Kasir POS (default_landing = 'POS').
--    Akses Backoffice untuk role 2 dibatasi ketat hanya pada perangkat lokal (Printer & Ganti Password/PIN).
UPDATE public.t_user_role
SET access_mode = CASE
        WHEN UPPER(COALESCE(access_mode, '')) = 'CASHIER_ONLY' THEN 'CASHIER_ONLY'
        ELSE 'BOTH'
    END,
    default_landing = 'POS'
WHERE role_id = 2;

-- 3. Bersihkan matriks t_role_menu_access role_id = 2 dari menu Backoffice yang ditolak 403 oleh RequireBackofficeAccess(),
--    lalu aktifkan hanya grup "Pengaturan Toko & Perangkat" (parent_id=8) -> Printer & Perangkat Lokal + Ganti Password & PIN.
DELETE FROM public.t_role_menu_access
WHERE role_id = 2;

INSERT INTO public.t_role_menu_access (role_id, menu_id, can_view, can_add, can_edit, can_delete, created_at, created_by)
SELECT
    2,
    m.menu_id,
    TRUE,
    FALSE,
    CASE
        WHEN LOWER(COALESCE(m.form_name, '')) IN ('frmsettinghardware', 'frmchangepassword') THEN TRUE
        ELSE FALSE
    END,
    FALSE,
    NOW(),
    'migration_000042'
FROM public.t_menu m
WHERE COALESCE(m.is_active::text, 'true') IN ('true', 't', '1', 'Y', 'y')
  AND (
      m.menu_id = 8
      OR LOWER(COALESCE(m.form_name, '')) IN ('frmsettinghardware', 'frmchangepassword')
      OR LOWER(COALESCE(m.web_route, '')) IN ('/backoffice/settings/hardware', '/backoffice/settings/password')
  )
ON CONFLICT DO NOTHING;

COMMIT;
