-- Migration 000003: Add web_route & is_web_enabled to public.t_menu (additive, non-breaking for VB.NET desktop)
-- Synchronizes all legacy Retail.frm* menu_url entries with canonical web-pos routes.

ALTER TABLE public.t_menu
    ADD COLUMN IF NOT EXISTS web_route VARCHAR(255),
    ADD COLUMN IF NOT EXISTS is_web_enabled BOOLEAN NOT NULL DEFAULT TRUE;

-- Backfill form_name from menu_url where missing
UPDATE public.t_menu
SET form_name = SUBSTRING(BTRIM(menu_url) FROM '[^.]+$')
WHERE (form_name IS NULL OR BTRIM(form_name) = '')
  AND menu_url IS NOT NULL
  AND BTRIM(menu_url) <> '';

-- Populate canonical web_route for every menu item based on menu_url / form_name / menu_name
UPDATE public.t_menu
SET web_route = CASE LOWER(COALESCE(NULLIF(BTRIM(form_name), ''), SUBSTRING(BTRIM(COALESCE(menu_url, '')) FROM '[^.]+$'), ''))
    WHEN 'frmdashboard'            THEN '/backoffice'
    WHEN 'frmproduk'               THEN '/backoffice/produk'
    WHEN 'frmprinttagprice'        THEN '/backoffice/print-tag-price'
    WHEN 'frmmasterkategori'       THEN '/backoffice/master/kategori'
    WHEN 'frmmastermember'         THEN '/backoffice/master/pelanggan'
    WHEN 'frmmastersuplier'        THEN '/backoffice/master/supplier'
    WHEN 'frmmasterbank'           THEN '/backoffice/master/bank'
    WHEN 'frmsettingpayment'       THEN '/backoffice/master/payment'
    WHEN 'frmmasterwiraniaga'      THEN '/backoffice/master/karyawan'
    WHEN 'frmmastertenant'         THEN '/backoffice/company/tenant'
    WHEN 'frmmasterentity'         THEN '/backoffice/company/entity'
    WHEN 'frmmasterbranch'         THEN '/backoffice/company/branch'
    WHEN 'frmmasteroutlet'         THEN '/backoffice/outlets'
    WHEN 'frmmasterpromosinew'     THEN '/backoffice/promos'
    WHEN 'frmmasterevent'          THEN '/backoffice/promos?tab=events'
    WHEN 'frmpenjualanpameran'     THEN '/backoffice/penjualan-pameran'
    WHEN 'frmmasterpaketbundling'  THEN '/backoffice/transaksi/paket'
    WHEN 'frmmasterpaket'          THEN '/backoffice/transaksi/paket'
    WHEN 'frmpembelian'            THEN '/backoffice/transaksi/pembelian'
    WHEN 'frmreturpameran'         THEN '/backoffice/transaksi/retur'
    WHEN 'frmstokopname'           THEN '/backoffice/transaksi/stok-opname'
    WHEN 'frmreportpenjualan'      THEN '/backoffice/reports'
    WHEN 'frmreportpenjualandetail' THEN '/backoffice/reports?view=detail'
    WHEN 'frmreportpenjualantotal' THEN '/backoffice/reports?view=total'
    WHEN 'frmreportpenjualanavg'   THEN '/backoffice/reports?view=avg'
    WHEN 'frmreportprofit'         THEN '/backoffice/reports?view=profit'
    WHEN 'frmreporthutang'         THEN '/backoffice/reports?view=hutang'
    WHEN 'frmreportstok'           THEN '/backoffice/reports/stok'
    WHEN 'frmhistorystok'          THEN '/backoffice/reports/history-stok'
    WHEN 'frmmastermenu'           THEN '/backoffice/menus'
    WHEN 'frmmasteruser'           THEN '/backoffice/users'
    WHEN 'frmsettingakses'         THEN '/backoffice/role-access'
    WHEN 'frmsettingtoko'          THEN '/backoffice/settings/toko'
    WHEN 'frmsettingglobal'        THEN '/backoffice/settings/global'
    WHEN 'frmsettinghardware'      THEN '/backoffice/settings/hardware'
    WHEN 'frmsettingcfd'           THEN '/backoffice/settings/cfd'
    WHEN 'frmmasterterminal'       THEN '/backoffice/settings/terminal'
    WHEN 'frmadminsettingkasir'    THEN '/backoffice/settings/kasir'
    WHEN 'frmchangepassword'       THEN '/backoffice/settings/password'
    WHEN 'frmbackupdb'             THEN '/backoffice/settings/backup'
    WHEN 'frmrestoredb'            THEN '/backoffice/settings/restore'
    WHEN 'frmsystemlog'            THEN '/backoffice/settings/system-log'
    WHEN 'frmentryupdate'          THEN '/backoffice/settings/updater'
    ELSE web_route
END
WHERE (web_route IS NULL OR BTRIM(web_route) = '');

-- Also map child menus that had NULL menu_url in legacy DB (Organisasi & Import Stock)
UPDATE public.t_menu
SET web_route = '/backoffice/company/tenant'
WHERE LOWER(BTRIM(menu_name)) = 'organisasi' AND parent_id IS NOT NULL AND (web_route IS NULL OR BTRIM(web_route) = '');

UPDATE public.t_menu
SET web_route = '/backoffice/transaksi/stok-opname'
WHERE LOWER(BTRIM(menu_name)) = 'import stock' AND parent_id IS NOT NULL AND (web_route IS NULL OR BTRIM(web_route) = '');
