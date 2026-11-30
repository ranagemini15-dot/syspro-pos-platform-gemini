-- 000018_optimize_t_menu_hierarchy.up.sql
-- Reorganizes, deduplicates, fixes typos, restores missing core menus, and assigns clean sequential menu_order in public.t_menu
-- so every menu strictly sits under the parent group matching its business function.

BEGIN;

-- 1. Root Groups (parent_id IS NULL): clean order 1..7 & icons
UPDATE public.t_menu SET menu_name = 'Master Data',                        menu_order = 1, menu_icon = 'database_icon', parent_id = NULL, form_name = NULL, menu_url = NULL, web_route = NULL, is_active = TRUE, is_web_enabled = TRUE WHERE menu_id = 5;
UPDATE public.t_menu SET menu_name = 'Promosi & Event',                    menu_order = 2, menu_icon = 'tag_icon',      parent_id = NULL, form_name = NULL, menu_url = NULL, web_route = NULL, is_active = TRUE, is_web_enabled = TRUE WHERE menu_id = 35;
UPDATE public.t_menu SET menu_name = 'Transaksi & Persediaan',             menu_order = 3, menu_icon = 'cart_icon',     parent_id = NULL, form_name = NULL, menu_url = NULL, web_route = NULL, is_active = TRUE, is_web_enabled = TRUE WHERE menu_id = 6;
UPDATE public.t_menu SET menu_name = 'Laporan & Analitik',                 menu_order = 4, menu_icon = 'chart_icon',    parent_id = NULL, form_name = NULL, menu_url = NULL, web_route = NULL, is_active = TRUE, is_web_enabled = TRUE WHERE menu_id = 7;
UPDATE public.t_menu SET menu_name = 'Struktur Organisasi',                menu_order = 5, menu_icon = 'shop_icon',     parent_id = NULL, form_name = NULL, menu_url = NULL, web_route = NULL, is_active = TRUE, is_web_enabled = TRUE WHERE menu_id = 40;
UPDATE public.t_menu SET menu_name = 'Pengaturan Toko & Perangkat',        menu_order = 6, menu_icon = 'settings_icon', parent_id = NULL, form_name = NULL, menu_url = NULL, web_route = NULL, is_active = TRUE, is_web_enabled = TRUE WHERE menu_id = 8;
UPDATE public.t_menu SET menu_name = 'Administrator & Sistem',             menu_order = 7, menu_icon = 'shield_icon',   parent_id = NULL, form_name = NULL, menu_url = NULL, web_route = NULL, is_active = TRUE, is_web_enabled = TRUE WHERE menu_id = 9;

-- 2. Soft-disable misplaced / orphan / duplicate legacy entries (preserving FK integrity)
UPDATE public.t_menu
SET is_active = FALSE, is_web_enabled = FALSE, menu_order = 99
WHERE menu_id IN (34, 38, 54, 56);

-- 3. Group 5 — Master Data (Products, Categories, Bundles, Tag Price, Customers, Suppliers, Staff, Banks, Payment Methods)
UPDATE public.t_menu SET parent_id = 5, menu_order = 1, menu_name = 'Data Barang (Produk)',           form_name = 'frmProduk',              menu_url = 'Retail.frmProduk',              web_route = '/backoffice/produk',          menu_icon = 'box_icon',       is_active = TRUE, is_web_enabled = TRUE WHERE menu_id = 10;
UPDATE public.t_menu SET parent_id = 5, menu_order = 2, menu_name = 'Data Kategori Barang',           form_name = 'frmMasterKategori',      menu_url = 'Retail.frmMasterKategori',      web_route = '/backoffice/master/kategori', menu_icon = 'tag_icon',       is_active = TRUE, is_web_enabled = TRUE WHERE menu_id = 11;
UPDATE public.t_menu SET parent_id = 5, menu_order = 3, menu_name = 'Produk Set & Paket Bundling',    form_name = 'frmMasterPaketBundling', menu_url = 'Retail.frmMasterPaketBundling', web_route = '/backoffice/transaksi/paket', menu_icon = 'box_icon',       is_active = TRUE, is_web_enabled = TRUE WHERE menu_id = 33;
UPDATE public.t_menu SET parent_id = 5, menu_order = 4, menu_name = 'Cetak Label Harga (Tag Price)',  form_name = 'frmPrintTagPrice',       menu_url = 'Retail.frmPrintTagPrice',       web_route = '/backoffice/print-tag-price', menu_icon = 'print_icon',     is_active = TRUE, is_web_enabled = TRUE WHERE menu_id = 86;
UPDATE public.t_menu SET parent_id = 5, menu_order = 5, menu_name = 'Data Pelanggan & Member',        form_name = 'frmMasterMember',        menu_url = 'Retail.frmMasterMember',        web_route = '/backoffice/master/pelanggan',menu_icon = 'users_icon',     is_active = TRUE, is_web_enabled = TRUE WHERE menu_id = 12;
UPDATE public.t_menu SET parent_id = 5, menu_order = 6, menu_name = 'Data Supplier',                  form_name = 'frmMasterSuplier',       menu_url = 'Retail.frmMasterSuplier',       web_route = '/backoffice/master/supplier', menu_icon = 'truck_icon',     is_active = TRUE, is_web_enabled = TRUE WHERE menu_id = 13;
UPDATE public.t_menu SET parent_id = 5, menu_order = 7, menu_name = 'Data Karyawan & Wiraniaga',      form_name = 'frmMasterWiraniaga',     menu_url = 'Retail.frmMasterWiraniaga',     web_route = '/backoffice/master/karyawan', menu_icon = 'user_suit_icon', is_active = TRUE, is_web_enabled = TRUE WHERE menu_id = 14;
UPDATE public.t_menu SET parent_id = 5, menu_order = 8, menu_name = 'Master Bank & Rekening',         form_name = 'frmMasterBank',          menu_url = 'Retail.frmMasterBank',          web_route = '/backoffice/master/bank',     menu_icon = 'money_icon',     is_active = TRUE, is_web_enabled = TRUE WHERE menu_id = 37;
UPDATE public.t_menu SET parent_id = 5, menu_order = 9, menu_name = 'Metode Pembayaran (Payment)',    form_name = 'frmSettingPayment',      menu_url = 'Retail.frmSettingPayment',      web_route = '/backoffice/master/payment',  menu_icon = 'money_icon',     is_active = TRUE, is_web_enabled = TRUE WHERE menu_id = 52;

-- 4. Group 35 — Promosi & Event
UPDATE public.t_menu SET parent_id = 35, menu_order = 1, menu_name = 'Master Promosi & Diskon',       form_name = 'frmMasterPromosiNew',    menu_url = 'Retail.frmMasterPromosiNew',    web_route = '/backoffice/promos',            menu_icon = 'tag_icon', is_active = TRUE, is_web_enabled = TRUE WHERE menu_id = 36;
UPDATE public.t_menu SET parent_id = 35, menu_order = 2, menu_name = 'Master Event & Pameran',        form_name = 'frmMasterEvent',         menu_url = 'Retail.frmMasterEvent',         web_route = '/backoffice/promos?tab=events', menu_icon = 'tag_icon', is_active = TRUE, is_web_enabled = TRUE WHERE menu_id = 76;

-- 5. Group 6 — Transaksi & Persediaan (Operational documents only)
UPDATE public.t_menu SET parent_id = 6, menu_order = 1, menu_name = 'Daftar Transaksi Penjualan',     form_name = 'frmPenjualanPameran',    menu_url = 'Retail.frmPenjualanPameran',    web_route = '/backoffice/penjualan-pameran',     menu_icon = 'monitor_icon',   is_active = TRUE, is_web_enabled = TRUE WHERE menu_id = 15;
UPDATE public.t_menu SET parent_id = 6, menu_order = 2, menu_name = 'Pembelian (Stok Masuk)',         form_name = 'frmPembelian',           menu_url = 'Retail.frmPembelian',           web_route = '/backoffice/transaksi/pembelian',   menu_icon = 'import_icon',    is_active = TRUE, is_web_enabled = TRUE WHERE menu_id = 16;
UPDATE public.t_menu SET parent_id = 6, menu_order = 3, menu_name = 'Retur Penjualan',                form_name = 'frmReturPameran',        menu_url = 'Retail.frmReturPameran',        web_route = '/backoffice/transaksi/retur',       menu_icon = 'undo_icon',      is_active = TRUE, is_web_enabled = TRUE WHERE menu_id = 17;
UPDATE public.t_menu SET parent_id = 6, menu_order = 4, menu_name = 'Stok Opname & Penyesuaian',      form_name = 'frmStokOpname',          menu_url = 'Retail.frmStokOpname',          web_route = '/backoffice/transaksi/stok-opname', menu_icon = 'clipboard_icon', is_active = TRUE, is_web_enabled = TRUE WHERE menu_id = 18;

-- 6. Group 7 — Laporan & Analitik (Fix 'Reatil.' typo & 'frmReportHutang' raw name, clean order 1..9)
UPDATE public.t_menu SET parent_id = 7, menu_order = 1, menu_name = 'Grafik & Ringkasan Analisa',     form_name = 'frmDashboard',             menu_url = 'Retail.frmDashboard',             web_route = '/backoffice',                      menu_icon = 'chart_pie',    is_active = TRUE, is_web_enabled = TRUE WHERE menu_id = 22;
UPDATE public.t_menu SET parent_id = 7, menu_order = 2, menu_name = 'Laporan Penjualan',              form_name = 'frmReportPenjualan',       menu_url = 'Retail.frmReportPenjualan',       web_route = '/backoffice/reports',              menu_icon = 'report_sales', is_active = TRUE, is_web_enabled = TRUE WHERE menu_id = 19;
UPDATE public.t_menu SET parent_id = 7, menu_order = 3, menu_name = 'Laporan Penjualan Detail',       form_name = 'frmReportPenjualanDetail', menu_url = 'Retail.frmReportPenjualanDetail', web_route = '/backoffice/reports?view=detail',  menu_icon = 'report_sales', is_active = TRUE, is_web_enabled = TRUE WHERE menu_id = 48;
UPDATE public.t_menu SET parent_id = 7, menu_order = 4, menu_name = 'Laporan Rekap Penjualan',        form_name = 'frmReportPenjualanTotal',  menu_url = 'Retail.frmReportPenjualanTotal',  web_route = '/backoffice/reports?view=total',   menu_icon = 'report_sales', is_active = TRUE, is_web_enabled = TRUE WHERE menu_id = 49;
UPDATE public.t_menu SET parent_id = 7, menu_order = 5, menu_name = 'Laporan Rata-Rata Transaksi',    form_name = 'frmReportPenjualanAvg',    menu_url = 'Retail.frmReportPenjualanAvg',    web_route = '/backoffice/reports?view=avg',     menu_icon = 'chart_icon',   is_active = TRUE, is_web_enabled = TRUE WHERE menu_id = 47;
UPDATE public.t_menu SET parent_id = 7, menu_order = 6, menu_name = 'Laporan Laba Rugi (Profit)',     form_name = 'frmReportProfit',          menu_url = 'Retail.frmReportProfit',          web_route = '/backoffice/reports?view=profit',  menu_icon = 'money_icon',   is_active = TRUE, is_web_enabled = TRUE WHERE menu_id = 21;
UPDATE public.t_menu SET parent_id = 7, menu_order = 7, menu_name = 'Laporan Piutang & Deduksi',      form_name = 'frmReportHutang',          menu_url = 'Retail.frmReportHutang',          web_route = '/backoffice/reports?view=hutang',  menu_icon = 'money_icon',   is_active = TRUE, is_web_enabled = TRUE WHERE menu_id = 46;
UPDATE public.t_menu SET parent_id = 7, menu_order = 8, menu_name = 'Laporan Posisi Stok',            form_name = 'frmReportStok',            menu_url = 'Retail.frmReportStok',            web_route = '/backoffice/reports/stok',         menu_icon = 'report_box',   is_active = TRUE, is_web_enabled = TRUE WHERE menu_id = 20;
UPDATE public.t_menu SET parent_id = 7, menu_order = 9, menu_name = 'Riwayat Mutasi Stok',            form_name = 'frmHistoryStok',           menu_url = 'Retail.frmHistoryStok',           web_route = '/backoffice/reports/history-stok', menu_icon = 'report_box',   is_active = TRUE, is_web_enabled = TRUE WHERE menu_id = 45;

-- 7. Group 40 — Struktur Organisasi (Tenant -> Entity -> Branch -> Outlet)
UPDATE public.t_menu SET parent_id = 40, menu_order = 1, menu_name = 'Tenant / Holding',              form_name = 'frmMasterTenant', menu_url = 'Retail.frmMasterTenant', web_route = '/backoffice/company/tenant', menu_icon = 'shop_icon',     is_active = TRUE, is_web_enabled = TRUE WHERE menu_id = 39;
UPDATE public.t_menu SET parent_id = 40, menu_order = 2, menu_name = 'Entitas (Badan Usaha)',         form_name = 'frmMasterEntity', menu_url = 'Retail.frmMasterEntity', web_route = '/backoffice/company/entity', menu_icon = 'database_icon', is_active = TRUE, is_web_enabled = TRUE WHERE menu_id = 41;
UPDATE public.t_menu SET parent_id = 40, menu_order = 3, menu_name = 'Cabang (Branch)',               form_name = 'frmMasterBranch', menu_url = 'Retail.frmMasterBranch', web_route = '/backoffice/company/branch', menu_icon = 'shop_icon',     is_active = TRUE, is_web_enabled = TRUE WHERE menu_id = 42;
UPDATE public.t_menu SET parent_id = 40, menu_order = 4, menu_name = 'Outlet & Lokasi Pameran',       form_name = 'frmMasterOutlet', menu_url = 'Retail.frmMasterOutlet', web_route = '/backoffice/outlets',        menu_icon = 'shop_icon',     is_active = TRUE, is_web_enabled = TRUE WHERE menu_id = 43;

-- 8. Group 8 — Pengaturan Toko & Perangkat (Store, POS Policy, Terminal, CFD, Communication, Local Printer, Personal Password/PIN)
UPDATE public.t_menu SET parent_id = 8, menu_order = 1, menu_name = 'Identitas & Struk Toko',         form_name = 'frmSettingToko',          menu_url = 'Retail.frmSettingToko',          web_route = '/backoffice/settings/toko',          menu_icon = 'shop_icon',     is_active = TRUE, is_web_enabled = TRUE WHERE menu_id = 23;
UPDATE public.t_menu SET parent_id = 8, menu_order = 2, menu_name = 'Pengaturan Umum (Pajak & Poin)', form_name = 'frmSettingGlobal',        menu_url = 'Retail.frmSettingGlobal',        web_route = '/backoffice/settings/global',        menu_icon = 'settings_icon', is_active = TRUE, is_web_enabled = TRUE WHERE menu_id = 51;
UPDATE public.t_menu SET parent_id = 8, menu_order = 3, menu_name = 'Kebijakan Kasir POS',            form_name = 'frmAdminSettingKasir',    menu_url = 'Retail.frmAdminSettingKasir',    web_route = '/backoffice/settings/kasir',         menu_icon = 'settings_icon', is_active = TRUE, is_web_enabled = TRUE WHERE menu_id = 58;
UPDATE public.t_menu SET parent_id = 8, menu_order = 4, menu_name = 'Master Terminal POS',            form_name = 'frmMasterTerminal',       menu_url = 'Retail.frmMasterTerminal',       web_route = '/backoffice/settings/terminal',      menu_icon = 'monitor_icon',  is_active = TRUE, is_web_enabled = TRUE WHERE menu_id = 57;
UPDATE public.t_menu SET parent_id = 8, menu_order = 5, menu_name = 'Layar Pelanggan (CFD)',          form_name = 'frmSettingCFD',           menu_url = 'Retail.frmSettingCFD',           web_route = '/backoffice/settings/cfd',           menu_icon = 'monitor_icon',  is_active = TRUE, is_web_enabled = TRUE WHERE menu_id = 50;
UPDATE public.t_menu SET parent_id = 8, menu_order = 6, menu_name = 'Komunikasi (Email/WA/Telegram)', form_name = 'frmSettingCommunication', menu_url = 'Retail.frmSettingCommunication', web_route = '/backoffice/settings/communication', menu_icon = 'settings_icon', is_active = TRUE, is_web_enabled = TRUE WHERE menu_id = 87;
UPDATE public.t_menu SET parent_id = 8, menu_order = 7, menu_name = 'Printer & Perangkat Lokal',      form_name = 'frmSettingHardware',      menu_url = 'Retail.frmSettingHardware',      web_route = '/backoffice/settings/hardware',      menu_icon = 'print_icon',    is_active = TRUE, is_web_enabled = TRUE WHERE menu_id = 24;
UPDATE public.t_menu SET parent_id = 8, menu_order = 8, menu_name = 'Ganti Password & PIN',           form_name = 'frmChangePassword',       menu_url = 'Retail.frmChangePassword',       web_route = '/backoffice/settings/password',      menu_icon = 'key_icon',      is_active = TRUE, is_web_enabled = TRUE WHERE menu_id = 30;

-- 9. Group 9 — Administrator & Sistem (RBAC, Menu Management, Audit Trail, System Logs, Updater, SQL Console, DB Backup/Restore)
UPDATE public.t_menu SET parent_id = 9, menu_order = 1, menu_name = 'Manajemen Pengguna (User)',      form_name = 'frmMasterUser',   menu_url = 'Retail.frmMasterUser',   web_route = '/backoffice/users',            menu_icon = 'user_key_icon', is_active = TRUE, is_web_enabled = TRUE WHERE menu_id = 26;

INSERT INTO public.t_menu (menu_id, parent_id, menu_name, form_name, menu_url, web_route, menu_order, menu_icon, is_active, is_web_enabled, created_by, created_at)
VALUES
    (27, 9, 'Hak Akses & Role (Matrix)', 'frmSettingAkses',  'Retail.frmSettingAkses',  '/backoffice/role-access',            2, 'lock_open_icon', TRUE, TRUE, 'system', NOW()),
    (25, 9, 'Manajemen Menu Aplikasi',   'frmMasterMenu',    'Retail.frmMasterMenu',    '/backoffice/menus',                  3, 'menu_icon',      TRUE, TRUE, 'system', NOW()),
    (88, 9, 'Audit Trail Aktivitas',     'frmAuditLog',      'Retail.frmAuditLog',      '/backoffice/settings/audit',         4, 'shield_icon',    TRUE, TRUE, 'system', NOW()),
    (31, 9, 'System Error Log',          'frmSystemLog',     'Retail.frmSystemLog',     '/backoffice/settings/system-log',    5, 'log_icon',       TRUE, TRUE, 'system', NOW()),
    (89, 9, 'SQL Query Console',         'frmQueryConsole',  'Retail.frmQueryConsole',  '/backoffice/settings/query-console', 6, 'database_icon',  TRUE, TRUE, 'system', NOW())
ON CONFLICT (menu_id) DO UPDATE
SET parent_id      = EXCLUDED.parent_id,
    menu_name      = EXCLUDED.menu_name,
    form_name      = EXCLUDED.form_name,
    menu_url       = EXCLUDED.menu_url,
    web_route      = EXCLUDED.web_route,
    menu_order     = EXCLUDED.menu_order,
    menu_icon      = EXCLUDED.menu_icon,
    is_active      = TRUE,
    is_web_enabled = TRUE,
    updated_at     = NOW();

UPDATE public.t_menu SET parent_id = 9, menu_order = 7, menu_name = 'Manajemen Updater Rilis',        form_name = 'frmEntryUpdate', menu_url = 'Retail.frmEntryUpdate', web_route = '/backoffice/settings/updater', menu_icon = 'shield_icon',  is_active = TRUE, is_web_enabled = TRUE WHERE menu_id = 44;
UPDATE public.t_menu SET parent_id = 9, menu_order = 8, menu_name = 'Backup Database',                form_name = 'frmBackupDB',    menu_url = 'Retail.frmBackupDB',    web_route = '/backoffice/settings/backup',  menu_icon = 'save_db_icon', is_active = TRUE, is_web_enabled = TRUE WHERE menu_id = 28;
UPDATE public.t_menu SET parent_id = 9, menu_order = 9, menu_name = 'Restore Database',               form_name = 'frmRestoreDB',   menu_url = 'Retail.frmRestoreDB',   web_route = '/backoffice/settings/restore', menu_icon = 'load_db_icon', is_active = TRUE, is_web_enabled = TRUE WHERE menu_id = 29;

-- Advance sequence safely past highest menu_id
SELECT setval('public.t_menu_menu_id_seq', GREATEST((SELECT COALESCE(MAX(menu_id), 1) FROM public.t_menu), 90), true);

-- Ensure Administrator (1) has full CRUD access in t_role_menu_access to Admin menus (25, 26, 27, 88) & Pengaturan parent (8, 9)
INSERT INTO public.t_role_menu_access (role_id, menu_id, can_view, can_add, can_edit, can_delete, created_at, created_by)
SELECT 1, m.menu_id, TRUE, TRUE, TRUE, TRUE, NOW(), 'system'
FROM public.t_menu m
WHERE m.menu_id IN (8, 9, 25, 26, 27, 30, 88)
  AND NOT EXISTS (
      SELECT 1 FROM public.t_role_menu_access r WHERE r.role_id = 1 AND r.menu_id = m.menu_id
  );

-- Ensure Super Admin (99) has full CRUD access in t_role_menu_access to all active menus
INSERT INTO public.t_role_menu_access (role_id, menu_id, can_view, can_add, can_edit, can_delete, created_at, created_by)
SELECT 99, m.menu_id, TRUE, TRUE, TRUE, TRUE, NOW(), 'system'
FROM public.t_menu m
WHERE m.is_active = TRUE
  AND NOT EXISTS (
      SELECT 1 FROM public.t_role_menu_access r WHERE r.role_id = 99 AND r.menu_id = m.menu_id
  );

-- Ensure any role that has active children under a parent also has can_view = TRUE on the parent folder
INSERT INTO public.t_role_menu_access (role_id, menu_id, can_view, can_add, can_edit, can_delete, created_at, created_by)
SELECT DISTINCT r.role_id, m.parent_id, TRUE, FALSE, FALSE, FALSE, NOW(), 'system'
FROM public.t_role_menu_access r
JOIN public.t_menu m ON m.menu_id = r.menu_id
WHERE r.can_view = TRUE
  AND m.parent_id IS NOT NULL
  AND NOT EXISTS (
      SELECT 1 FROM public.t_role_menu_access rp WHERE rp.role_id = r.role_id AND rp.menu_id = m.parent_id
  );

COMMIT;
