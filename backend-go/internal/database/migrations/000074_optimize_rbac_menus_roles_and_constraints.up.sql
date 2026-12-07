-- ============================================================================
-- Migration 000074: Optimasi Menu, Roles & Hak Akses (RBAC)
-- 1. Registrasi 3 sub-modul baru Promo & Event (Batch Voucher, Simulator, Analitik ROI)
-- 2. Deduplikasi & constraint UNIQUE (role_id, menu_id) pada public.t_role_menu_access
-- 3. Pembersihan referensi menu nonaktif & isolasi ketat menu Admin/Dev
-- 4. Lengkapi matriks hak akses bawaan untuk Role 1, 2, 3, 4 (Gudang), 5 (Manajer Toko),
--    6 (Finance), 7 (SPV Acara), 10 (Supplier), 99 (Developer) + normalisasi urutan menu
-- 100% idempotent & aman dijalankan ulang.
-- ============================================================================
BEGIN;

-- 1. Pastikan 3 menu baru Optimasi Promo & Event terdaftar di grup 35 (Promosi & Event)
INSERT INTO public.t_menu (
    parent_id, menu_name, menu_caption, form_name, menu_url, web_route,
    is_web_enabled, menu_order, is_active, menu_icon, created_by, created_at
)
SELECT 35, v.menu_name, v.menu_name, v.form_name, 'Retail.' || v.form_name, v.web_route,
       TRUE, v.menu_order, TRUE, v.menu_icon, 'migration-000074', NOW()
FROM (VALUES
    ('Batch Voucher Unik',              'frmPromoVouchers',  '/backoffice/promos?tab=vouchers',  9,  'tag_icon'),
    ('Simulator Repricing & Margin',    'frmPromoSimulator', '/backoffice/promos?tab=simulator', 10, 'chart_icon'),
    ('Analitik ROI & Pembayaran Event', 'frmPromoAnalytics', '/backoffice/promos?tab=analytics', 11, 'chart_icon')
) AS v(menu_name, form_name, web_route, menu_order, menu_icon)
WHERE NOT EXISTS (
    SELECT 1 FROM public.t_menu m
    WHERE LOWER(BTRIM(COALESCE(m.form_name, ''))) = LOWER(v.form_name)
       OR BTRIM(COALESCE(m.web_route, '')) = v.web_route
);

-- 2. Normalisasi urutan menu_order 1..N per grup untuk semua menu aktif (perbaiki duplikat ord di PROD)
WITH ranked AS (
    SELECT
        menu_id,
        ROW_NUMBER() OVER (
            PARTITION BY COALESCE(parent_id, 0)
            ORDER BY COALESCE(menu_order, 999) ASC, menu_id ASC
        ) AS new_order
    FROM public.t_menu
    WHERE is_active = TRUE
)
UPDATE public.t_menu m
SET menu_order = r.new_order
FROM ranked r
WHERE m.menu_id = r.menu_id
  AND COALESCE(m.menu_order, 0) <> r.new_order;

-- 3. Bersihkan duplikat, referensi menu nonaktif/yatim di public.t_role_menu_access
DELETE FROM public.t_role_menu_access a
USING public.t_role_menu_access b
WHERE a.ctid < b.ctid
  AND a.role_id = b.role_id
  AND a.menu_id = b.menu_id;

DELETE FROM public.t_role_menu_access a
WHERE NOT EXISTS (SELECT 1 FROM public.t_menu m WHERE m.menu_id = a.menu_id AND m.is_active = TRUE)
   OR NOT EXISTS (SELECT 1 FROM public.t_user_role r WHERE r.role_id = a.role_id AND r.deleted_at IS NULL);

-- Tambahkan UNIQUE index (role_id, menu_id) agar baris duplikat tidak pernah terulang
CREATE UNIQUE INDEX IF NOT EXISTS uq_role_menu_access_pair
    ON public.t_role_menu_access (role_id, menu_id);

-- 4. Penyelarasan flag operasional role bawaan
-- Staf Gudang (role 4) butuh can_view_reports = TRUE agar bisa akses Laporan Posisi Stok & Riwayat Mutasi Stok
UPDATE public.t_user_role
SET can_view_reports = TRUE
WHERE role_id = 4 AND deleted_at IS NULL;

-- Pastikan default landing & mode portal role sistem konsisten
UPDATE public.t_user_role
SET access_mode = 'SUPPLIER_ONLY', default_landing = 'SUPPLIER'
WHERE role_id = 10 AND deleted_at IS NULL;

UPDATE public.t_user_role
SET default_landing = 'BACKOFFICE'
WHERE role_id IN (1, 99) AND deleted_at IS NULL AND COALESCE(default_landing, '') <> 'BACKOFFICE';

-- 5. Pastikan Role 10 (Supplier) tidak punya baris menu Backoffice, dan Role 2 (Kasir) ketat hanya Hardware + Password
DELETE FROM public.t_role_menu_access WHERE role_id = 10;

DELETE FROM public.t_role_menu_access
WHERE role_id = 2
  AND menu_id NOT IN (
      SELECT menu_id FROM public.t_menu
      WHERE menu_id = 8
         OR LOWER(BTRIM(COALESCE(form_name, ''))) IN ('frmsettinghardware', 'frmchangepassword')
  );

-- 6. Pastikan tidak ada role non-Dev (<> 99) yang punya menu DEV_ONLY, dan non-Admin (<> 1, 99) punya menu ADMIN_ONLY
DELETE FROM public.t_role_menu_access
WHERE role_id <> 99
  AND menu_id IN (
      SELECT menu_id FROM public.t_menu
      WHERE LOWER(BTRIM(COALESCE(form_name, ''))) IN (
          'frmbackupdb', 'frmrestoredb', 'frmsystemlog', 'frmentryupdate', 'frmqueryconsole'
      )
  );

DELETE FROM public.t_role_menu_access
WHERE role_id NOT IN (1, 99)
  AND menu_id IN (
      SELECT menu_id FROM public.t_menu
      WHERE LOWER(BTRIM(COALESCE(form_name, ''))) IN (
          'frmmasteruser', 'frmsettingakses', 'frmmastermenu', 'frmauditlog', 'frmdevicesessions',
          'frmsettingtoko', 'frmsettingglobal', 'frmadminsettingkasir', 'frmmasterterminal',
          'frmsettingcfd', 'frmsettingcommunication', 'frmintegrationhub', 'frmpaymentgateway',
          'frmdeviceallowlist', 'frmdocumentdesigner', 'frmreleasecontrol', 'frmreportfraudalerts',
          'frmmastertenant', 'frmmasterentity', 'frmmasterbranch', 'frmmasteroutlet'
      )
  );

-- 7. Role 99 (Developer): akses penuh ke seluruh menu aktif web
INSERT INTO public.t_role_menu_access (role_id, menu_id, can_view, can_add, can_edit, can_delete, created_by, created_at)
SELECT 99, m.menu_id, TRUE, TRUE, TRUE, TRUE, 'migration-000074', NOW()
FROM public.t_menu m
WHERE m.is_active = TRUE AND COALESCE(m.is_web_enabled, TRUE) = TRUE
ON CONFLICT (role_id, menu_id) DO UPDATE
SET can_view = TRUE, can_add = TRUE, can_edit = TRUE, can_delete = TRUE;

-- 8. Role 1 (Administrator): akses penuh ke seluruh menu aktif web kecuali DEV_ONLY
INSERT INTO public.t_role_menu_access (role_id, menu_id, can_view, can_add, can_edit, can_delete, created_by, created_at)
SELECT 1, m.menu_id, TRUE, TRUE, TRUE, TRUE, 'migration-000074', NOW()
FROM public.t_menu m
WHERE m.is_active = TRUE
  AND COALESCE(m.is_web_enabled, TRUE) = TRUE
  AND LOWER(BTRIM(COALESCE(m.form_name, ''))) NOT IN (
      'frmbackupdb', 'frmrestoredb', 'frmsystemlog', 'frmentryupdate', 'frmqueryconsole'
  )
ON CONFLICT (role_id, menu_id) DO UPDATE
SET can_view = TRUE, can_add = TRUE, can_edit = TRUE, can_delete = TRUE;

-- 9. Lengkapi matriks menu Role 3 (Supervisor), Role 4 (Staf Gudang), Role 5 (Manajer Toko),
--    Role 6 (Finance/Akuntan), dan Role 7 (SPV Acara / Event)
WITH role_grants(role_id, form_key, can_add, can_edit, can_delete) AS (
    VALUES
    -- Role 3: Supervisor Toko (tambahan modul modern melengkapi akses operasionalnya)
    (3, 'frmdashboard',           FALSE, FALSE, FALSE),
    (3, 'frmmastermembership',    TRUE,  TRUE,  FALSE),
    (3, 'frmmasterpic',           TRUE,  TRUE,  FALSE),
    (3, 'frmeventcalendar',       TRUE,  TRUE,  FALSE),
    (3, 'frmeventapprovals',      TRUE,  TRUE,  FALSE),
    (3, 'frmpromovouchers',       TRUE,  TRUE,  FALSE),
    (3, 'frmpromosimulator',      TRUE,  FALSE, FALSE),
    (3, 'frmpromoanalytics',      FALSE, FALSE, FALSE),
    (3, 'frmscmhub',              TRUE,  TRUE,  FALSE),
    (3, 'frmmonitorshifteod',     TRUE,  TRUE,  FALSE),
    (3, 'frmreportkomisipic',     FALSE, FALSE, FALSE),
    (3, 'frmreportsuppliersales', FALSE, FALSE, FALSE),

    -- Role 4: Staf Gudang (Warehouse Staff) — sebelumnya 0 menu!
    (4, 'frmdashboard',           FALSE, FALSE, FALSE),
    (4, 'frmproduk',              TRUE,  TRUE,  FALSE),
    (4, 'frmmasterkategori',      TRUE,  TRUE,  FALSE),
    (4, 'frmmasterpaketbundling', TRUE,  TRUE,  FALSE),
    (4, 'frmprinttagprice',       TRUE,  TRUE,  FALSE),
    (4, 'frmmastersuplier',       TRUE,  TRUE,  FALSE),
    (4, 'frmmasterwarehouse',     TRUE,  TRUE,  FALSE),
    (4, 'frmpembelian',           TRUE,  TRUE,  FALSE),
    (4, 'frmstokopname',          TRUE,  TRUE,  FALSE),
    (4, 'frmscmhub',              TRUE,  TRUE,  FALSE),
    (4, 'frmreportstok',          FALSE, FALSE, FALSE),
    (4, 'frmhistorystok',         FALSE, FALSE, FALSE),
    (4, 'frmreportsuppliersales', FALSE, FALSE, FALSE),
    (4, 'frmsettinghardware',     FALSE, TRUE,  FALSE),
    (4, 'frmchangepassword',      FALSE, TRUE,  FALSE),

    -- Role 5: Manajer Toko (Store Manager) — sebelumnya hanya 1 menu!
    (5, 'frmdashboard',             FALSE, FALSE, FALSE),
    (5, 'frmproduk',                TRUE,  TRUE,  FALSE),
    (5, 'frmmasterkategori',        TRUE,  TRUE,  FALSE),
    (5, 'frmmasterpaketbundling',   TRUE,  TRUE,  FALSE),
    (5, 'frmprinttagprice',         TRUE,  TRUE,  FALSE),
    (5, 'frmmastermember',          TRUE,  TRUE,  FALSE),
    (5, 'frmmastermembership',      TRUE,  TRUE,  FALSE),
    (5, 'frmmastersuplier',         TRUE,  TRUE,  FALSE),
    (5, 'frmmasterwiraniaga',       FALSE, FALSE, FALSE),
    (5, 'frmmasterbank',            FALSE, FALSE, FALSE),
    (5, 'frmsettingpayment',        FALSE, FALSE, FALSE),
    (5, 'frmmasterwarehouse',       TRUE,  TRUE,  FALSE),
    (5, 'frmmasterpromosinew',      TRUE,  TRUE,  FALSE),
    (5, 'frmmasterevent',           TRUE,  TRUE,  FALSE),
    (5, 'frmmasterpic',             TRUE,  TRUE,  FALSE),
    (5, 'frmeventcalendar',         TRUE,  TRUE,  FALSE),
    (5, 'frmwisataqurancms',        TRUE,  TRUE,  FALSE),
    (5, 'frmeventapprovals',        TRUE,  TRUE,  FALSE),
    (5, 'frmeventscheduleconfig',   TRUE,  TRUE,  FALSE),
    (5, 'frmpromovouchers',         TRUE,  TRUE,  FALSE),
    (5, 'frmpromosimulator',        TRUE,  FALSE, FALSE),
    (5, 'frmpromoanalytics',        FALSE, TRUE,  FALSE),
    (5, 'frmpenjualanpameran',      TRUE,  TRUE,  FALSE),
    (5, 'frmpembelian',             TRUE,  TRUE,  FALSE),
    (5, 'frmreturpameran',          TRUE,  TRUE,  FALSE),
    (5, 'frmstokopname',            TRUE,  TRUE,  FALSE),
    (5, 'frmscmhub',                TRUE,  TRUE,  FALSE),
    (5, 'frmreportpenjualan',       FALSE, FALSE, FALSE),
    (5, 'frmreportpenjualandetail', FALSE, FALSE, FALSE),
    (5, 'frmreportpenjualantotal',  FALSE, FALSE, FALSE),
    (5, 'frmreportpenjualanavg',    FALSE, FALSE, FALSE),
    (5, 'frmreportprofit',          FALSE, FALSE, FALSE),
    (5, 'frmreporthutang',          FALSE, FALSE, FALSE),
    (5, 'frmreportstok',            FALSE, FALSE, FALSE),
    (5, 'frmhistorystok',           FALSE, FALSE, FALSE),
    (5, 'frmreportsuppliersales',   FALSE, FALSE, FALSE),
    (5, 'frmmonitorshifteod',       TRUE,  TRUE,  FALSE),
    (5, 'frmreportkomisipic',       FALSE, FALSE, FALSE),
    (5, 'frmsettinghardware',       FALSE, TRUE,  FALSE),
    (5, 'frmchangepassword',        FALSE, TRUE,  FALSE),

    -- Role 6: Akuntan (Finance / Accounting) — sebelumnya hanya 1 menu!
    (6, 'frmdashboard',             FALSE, FALSE, FALSE),
    (6, 'frmmasterbank',            FALSE, FALSE, FALSE),
    (6, 'frmsettingpayment',        FALSE, FALSE, FALSE),
    (6, 'frmpenjualanpameran',      FALSE, FALSE, FALSE),
    (6, 'frmpembelian',             FALSE, FALSE, FALSE),
    (6, 'frmreturpameran',          FALSE, FALSE, FALSE),
    (6, 'frmreportpenjualan',       FALSE, FALSE, FALSE),
    (6, 'frmreportpenjualandetail', FALSE, FALSE, FALSE),
    (6, 'frmreportpenjualantotal',  FALSE, FALSE, FALSE),
    (6, 'frmreportpenjualanavg',    FALSE, FALSE, FALSE),
    (6, 'frmreportprofit',          FALSE, FALSE, FALSE),
    (6, 'frmreporthutang',          FALSE, FALSE, FALSE),
    (6, 'frmreportstok',            FALSE, FALSE, FALSE),
    (6, 'frmhistorystok',           FALSE, FALSE, FALSE),
    (6, 'frmreportsuppliersales',   FALSE, FALSE, FALSE),
    (6, 'frmmonitorshifteod',       FALSE, FALSE, FALSE),
    (6, 'frmreportkomisipic',       FALSE, FALSE, FALSE),
    (6, 'frmpromoanalytics',        FALSE, TRUE,  FALSE),
    (6, 'frmchangepassword',        FALSE, TRUE,  FALSE),

    -- Role 7: SPV Acara / Event — lengkapi modul Promo & Event + Wisata Quran + Analitik ROI
    (7, 'frmdashboard',             FALSE, FALSE, FALSE),
    (7, 'frmmastermember',          TRUE,  TRUE,  FALSE),
    (7, 'frmmastermembership',      FALSE, FALSE, FALSE),
    (7, 'frmmasterpromosinew',      TRUE,  TRUE,  FALSE),
    (7, 'frmmasterevent',           TRUE,  TRUE,  FALSE),
    (7, 'frmmasterpic',             TRUE,  TRUE,  FALSE),
    (7, 'frmeventcalendar',         TRUE,  TRUE,  FALSE),
    (7, 'frmwisataqurancms',        TRUE,  TRUE,  FALSE),
    (7, 'frmeventapprovals',        TRUE,  TRUE,  FALSE),
    (7, 'frmeventscheduleconfig',   TRUE,  TRUE,  FALSE),
    (7, 'frmpromovouchers',         TRUE,  TRUE,  FALSE),
    (7, 'frmpromosimulator',        TRUE,  FALSE, FALSE),
    (7, 'frmpromoanalytics',        FALSE, TRUE,  FALSE),
    (7, 'frmreportkomisipic',       FALSE, FALSE, FALSE),
    (7, 'frmchangepassword',        FALSE, TRUE,  FALSE)
),
resolved_leaves AS (
    SELECT rg.role_id, m.menu_id, m.parent_id, rg.can_add, rg.can_edit, rg.can_delete
    FROM role_grants rg
    JOIN public.t_user_role r ON r.role_id = rg.role_id AND r.deleted_at IS NULL
    JOIN public.t_menu m
      ON m.is_active = TRUE
     AND COALESCE(m.is_web_enabled, TRUE) = TRUE
     AND LOWER(BTRIM(COALESCE(m.form_name, ''))) = rg.form_key
)
INSERT INTO public.t_role_menu_access (role_id, menu_id, can_view, can_add, can_edit, can_delete, created_by, created_at)
SELECT role_id, menu_id, TRUE, can_add, can_edit, can_delete, 'migration-000074', NOW()
FROM resolved_leaves
ON CONFLICT (role_id, menu_id) DO NOTHING;

-- 10. Pastikan setiap role yang punya child menu otomatis memiliki akses VIEW pada folder induknya
INSERT INTO public.t_role_menu_access (role_id, menu_id, can_view, can_add, can_edit, can_delete, created_by, created_at)
SELECT DISTINCT a.role_id, m.parent_id, TRUE, FALSE, FALSE, FALSE, 'migration-000074', NOW()
FROM public.t_role_menu_access a
JOIN public.t_menu m ON m.menu_id = a.menu_id
WHERE a.can_view = TRUE
  AND m.parent_id IS NOT NULL
  AND a.role_id <> 10
ON CONFLICT (role_id, menu_id) DO UPDATE
SET can_view = TRUE;

COMMIT;
