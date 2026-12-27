import {
  Award,
  BadgePercent,
  BarChart3,
  Barcode,
  Building2,
  Calendar,
  ClipboardCheck,
  CreditCard,
  Database,
  FileSpreadsheet,
  FlaskConical,
  FolderKanban,
  Globe2,
  History,
  KeyRound,
  Landmark,
  Layers,
  LayoutDashboard,
  Link2,
  ListTree,
  Monitor,
  Package,
  PackagePlus,
  Printer,
  ReceiptText,
  RotateCcw,
  ScrollText,
  Settings,
  Shield,
  ShieldAlert,
  ShieldCheck,
  ShoppingCart,
  SlidersHorizontal,
  Store,
  Tag,
  Ticket,
  Truck,
  Users,
  UserCheck,
  Warehouse,
  type LucideIcon,
} from 'lucide-react';
import type { BackofficeMenuItem } from './backofficeApi';

export interface ResolvedMenuRoute {
  route: string;
  icon: LucideIcon;
  formKey: string;
}

export function extractFormKey(menuUrl?: string | null, formName?: string | null): string {
  const raw = (formName?.trim() || menuUrl?.trim() || '').trim();
  if (!raw) return '';
  const idx = raw.lastIndexOf('.');
  return (idx >= 0 ? raw.slice(idx + 1) : raw).trim();
}

const ROUTE_BY_FORM: Record<string, string> = {
  frmdashboard: '/backoffice',
  frmproduk: '/backoffice/produk',
  frmprinttagprice: '/backoffice/print-tag-price',
  frmmasterkategori: '/backoffice/master/kategori',
  frmmastermember: '/backoffice/master/pelanggan',
  frmmastersuplier: '/backoffice/master/supplier',
  frmmasterbank: '/backoffice/master/bank',
  frmsettingpayment: '/backoffice/master/payment',
  frmmasterwiraniaga: '/backoffice/master/karyawan',
  frmmastermembership: '/backoffice/master/membership',
  frmmastertenant: '/backoffice/company/tenant',
  frmmasterentity: '/backoffice/company/entity',
  frmmasterbranch: '/backoffice/company/branch',
  frmmasteroutlet: '/backoffice/outlets',
  frmmasterwarehouse: '/backoffice/warehouses',
  frmmasterpromosinew: '/backoffice/promos',
  frmmasterevent: '/backoffice/promos?tab=events',
  frmmasterpic: '/backoffice/promos?tab=pics',
  frmpromovouchers: '/backoffice/promos?tab=vouchers',
  frmpromosimulator: '/backoffice/promos?tab=simulator',
  frmpromoanalytics: '/backoffice/promos?tab=analytics',
  frmeventcalendar: '/backoffice/event-calendar',
  frmwisataqurancms: '/backoffice/event-calendar?tab=cms',
  frmeventapprovals: '/backoffice/event-calendar?tab=approvals',
  frmeventscheduleconfig: '/backoffice/event-calendar?tab=slots',
  frmreleasecontrol: '/backoffice/release-control',
  frmscmhub: '/backoffice/scm',
  frmmasterlookup: '/backoffice/master/lookup',
  frmcodemaster: '/backoffice/master/lookup',
  frmreportsuppliersales: '/backoffice/reports/supplier-sales',
  frmmonitorshifteod: '/backoffice/reports/shifts',
  frmreportkomisipic: '/backoffice/reports?tab=commissions',
  frmreportfraudalerts: '/backoffice/reports?tab=fraud',
  frmpenjualanpameran: '/backoffice/penjualan-pameran',
  frmmasterpaketbundling: '/backoffice/transaksi/paket',
  frmmasterpaket: '/backoffice/transaksi/paket',
  frmpembelian: '/backoffice/transaksi/pembelian',
  frmreturpameran: '/backoffice/transaksi/retur',
  frmstokopname: '/backoffice/transaksi/stok-opname',
  frmreportpenjualan: '/backoffice/reports',
  frmreportpenjualandetail: '/backoffice/reports?view=detail',
  frmreportpenjualantotal: '/backoffice/reports?view=total',
  frmreportpenjualanavg: '/backoffice/reports?view=avg',
  frmreportprofit: '/backoffice/reports?view=profit',
  frmreporthutang: '/backoffice/reports?view=hutang',
  frmreportstok: '/backoffice/reports/stok',
  frmhistorystok: '/backoffice/reports/history-stok',
  frmmastermenu: '/backoffice/menus',
  frmmasteruser: '/backoffice/users',
  frmdevicesessions: '/backoffice/users?tab=sessions',
  frmsettingakses: '/backoffice/role-access',
  frmsettingtoko: '/backoffice/settings/toko',
  frmsettingglobal: '/backoffice/settings/global',
  frmsettinghardware: '/backoffice/settings/hardware',
  frmsettingcommunication: '/backoffice/settings/communication',
  frmintegrationhub: '/backoffice/settings/integrations',
  frmpaymentgateway: '/backoffice/settings/payment-gateway',
  frmmediastorage: '/backoffice/settings/media-storage',
  frmerpapprovals: '/backoffice/approvals',
  frmsaleso2c: '/backoffice/sales-o2c',
  frmprocurementp2p: '/backoffice/procurement-p2p',
  frmwmsenterprise: '/backoffice/wms-enterprise',
  frmfinancecontrolling: '/backoffice/finance-controlling',
  frmexecutivebi: '/backoffice/executive-bi',
  frmerpcoredna: '/backoffice/erp-core-dna',
  frmerpcommercial: '/backoffice/erp-commercial',
  frmerpprintingops: '/backoffice/erp-printing-ops',
  frmerpmanufacturing: '/backoffice/erp-manufacturing',
  frmerpplanningdms: '/backoffice/erp-planning-dms',
  frmerpfinanceenterprise: '/backoffice/erp-finance-enterprise',
  frmerpmfgquality: '/backoffice/erp-mfg-quality',
  frmerpcommercialgrowth: '/backoffice/erp-commercial-growth',
  frmdeviceallowlist: '/backoffice/settings/device-allowlist',
  frmdocumentdesigner: '/backoffice/document-designer',
  frmsettingcfd: '/backoffice/settings/cfd',
  frmmasterterminal: '/backoffice/settings/terminal',
  frmadminsettingkasir: '/backoffice/settings/kasir',
  frmchangepassword: '/backoffice/settings/password',
  frmauditlog: '/backoffice/settings/audit',
  frmbackupdb: '/backoffice/settings/backup',
  frmrestoredb: '/backoffice/settings/restore',
  frmsystemlog: '/backoffice/settings/system-log',
  frmentryupdate: '/backoffice/settings/updater',
  frmqueryconsole: '/backoffice/settings/query-console',
};

export function resolveWebRouteFromLegacy(menuUrl?: string | null, formName?: string | null, explicitRoute?: string | null): string {
  if (explicitRoute && explicitRoute.trim()) return explicitRoute.trim();
  const fk = extractFormKey(menuUrl, formName).toLowerCase();
  return fk ? ROUTE_BY_FORM[fk] ?? '' : '';
}

/**
 * Fallback menu tree mirroring public.t_menu so the sidebar is NEVER stuck showing only Dashboard
 * if the backend API is still reloading or before a fresh login.
 */
export function buildFallbackMenuItems(roleId: number): BackofficeMenuItem[] {
  const isDev = roleId === 99;
  const isAdmin = roleId === 1 || isDev;
  const mk = (
    menu_id: number,
    parent_id: number | null,
    menu_name: string,
    web_route: string,
    form_name = '',
    menu_order = 1,
  ): BackofficeMenuItem => ({
    menu_id,
    parent_id,
    menu_name,
    form_name: form_name || null,
    menu_url: form_name ? `Retail.${form_name}` : null,
    web_route,
    is_web_enabled: true,
    menu_order,
    is_active: true,
    can_view: true,
    can_add: isAdmin,
    can_edit: isAdmin,
    can_delete: isDev,
  });

  if (roleId === 2) {
    return [
      mk(8, null, 'Pengaturan Toko & Perangkat', '', '', 1),
      mk(24, 8, 'Printer & Perangkat Lokal', '/backoffice/settings/hardware', 'frmSettingHardware', 1),
      mk(30, 8, 'Ganti Password & PIN', '/backoffice/settings/password', 'frmChangePassword', 2),
    ];
  }

  const base: BackofficeMenuItem[] = [
    mk(5, null, 'Master Data', '', '', 1),
    mk(10, 5, 'Data Barang (Produk)', '/backoffice/produk', 'frmProduk', 1),
    mk(11, 5, 'Data Kategori Barang', '/backoffice/master/kategori', 'frmMasterKategori', 2),
    mk(33, 5, 'Produk Set & Paket Bundling', '/backoffice/transaksi/paket', 'frmMasterPaketBundling', 3),
    mk(86, 5, 'Cetak Label Harga (Tag Price)', '/backoffice/print-tag-price', 'frmPrintTagPrice', 4),
    mk(12, 5, 'Data Pelanggan & Member', '/backoffice/master/pelanggan', 'frmMasterMember', 5),
    mk(94, 5, 'Master Membership & Loyalty', '/backoffice/master/membership', 'frmMasterMembership', 6),
    mk(13, 5, 'Data Supplier', '/backoffice/master/supplier', 'frmMasterSuplier', 7),
    mk(14, 5, 'Data Karyawan & Wiraniaga', '/backoffice/master/karyawan', 'frmMasterWiraniaga', 8),
    mk(37, 5, 'Master Bank & Rekening', '/backoffice/master/bank', 'frmMasterBank', 9),
    mk(52, 5, 'Metode Pembayaran (Payment)', '/backoffice/master/payment', 'frmSettingPayment', 10),

    mk(35, null, 'Promosi & Event', '', '', 2),
    mk(36, 35, 'Master Promosi & Diskon', '/backoffice/promos', 'frmMasterPromosiNew', 1),
    mk(76, 35, 'Master Event & Pameran', '/backoffice/promos?tab=events', 'frmMasterEvent', 2),
    mk(93, 35, 'Master PIC & Rombongan', '/backoffice/promos?tab=pics', 'frmMasterPIC', 3),
    mk(96, 35, 'Kontrol Rilis & Payment Outlet', '/backoffice/release-control', 'frmReleaseControl', 4),
    mk(100, 35, 'Kalender Event & Wisata Quran', '/backoffice/event-calendar', 'frmEventCalendar', 5),
    mk(101, 35, 'CMS & Landing Page Wisata', '/backoffice/event-calendar?tab=cms', 'frmWisataQuranCMS', 6),
    mk(103, 35, 'Approval Reservasi Wisata', '/backoffice/event-calendar?tab=approvals', 'frmEventApprovals', 7),
    mk(104, 35, 'Jadwal, Sesi & Paket Wisata', '/backoffice/event-calendar?tab=slots', 'frmEventScheduleConfig', 8),
    mk(110, 35, 'Batch Voucher Unik', '/backoffice/promos?tab=vouchers', 'frmPromoVouchers', 9),
    mk(111, 35, 'Simulator Repricing & Margin', '/backoffice/promos?tab=simulator', 'frmPromoSimulator', 10),
    mk(112, 35, 'Analitik ROI & Pembayaran Event', '/backoffice/promos?tab=analytics', 'frmPromoAnalytics', 11),

    mk(140, null, 'Penjualan & Komersial', '', 'grpSalesCommercial', 3),
    mk(15, 140, 'Daftar Transaksi Penjualan', '/backoffice/penjualan-pameran', 'frmPenjualanPameran', 1),
    mk(17, 140, 'Retur Penjualan', '/backoffice/transaksi/retur', 'frmReturPameran', 2),

    mk(6, null, 'Pengadaan & Gudang (P2P & WMS)', '', '', 4),
    mk(97, 6, 'Supply Chain (PO, GRN & Transfer)', '/backoffice/scm', 'frmSCMHub', 1),
    mk(16, 6, 'Pembelian (Stok Masuk)', '/backoffice/transaksi/pembelian', 'frmPembelian', 4),
    mk(18, 6, 'Stok Opname & Penyesuaian', '/backoffice/transaksi/stok-opname', 'frmStokOpname', 5),

    mk(141, null, 'Manufaktur, Cetak & Kualitas', '', 'grpManufacturingQMS', 5),

    mk(113, null, 'Akuntansi & Keuangan', '', 'frmAccountingGroup', 6),
    mk(114, 113, 'Master COA (Daftar Akun)', '/backoffice/accounting', 'frmAccountingCOA', 1),

    mk(7, null, 'Laporan & Analitik', '', '', 7),
    mk(22, 7, 'Grafik & Ringkasan Analisa', '/backoffice', 'frmDashboard', 1),
    mk(19, 7, 'Laporan Penjualan', '/backoffice/reports', 'frmReportPenjualan', 4),
    mk(48, 7, 'Laporan Penjualan Detail', '/backoffice/reports?view=detail', 'frmReportPenjualanDetail', 5),
    mk(49, 7, 'Laporan Rekap Penjualan', '/backoffice/reports?view=total', 'frmReportPenjualanTotal', 6),
    mk(47, 7, 'Laporan Rata-Rata Transaksi', '/backoffice/reports?view=avg', 'frmReportPenjualanAvg', 7),
    mk(21, 7, 'Laporan Laba Rugi (Profit)', '/backoffice/reports?view=profit', 'frmReportProfit', 8),
    mk(46, 7, 'Laporan Piutang & Deduksi', '/backoffice/reports?view=hutang', 'frmReportHutang', 9),
    mk(20, 7, 'Laporan Posisi Stok', '/backoffice/reports/stok', 'frmReportStok', 10),
    mk(45, 7, 'Riwayat Mutasi Stok', '/backoffice/reports/history-stok', 'frmHistoryStok', 11),
    mk(98, 7, 'Laporan Penjualan & Stok Supplier', '/backoffice/reports/supplier-sales', 'frmReportSupplierSales', 12),
    mk(99, 7, 'Monitor Shift & EOD Outlet', '/backoffice/reports/shifts', 'frmMonitorShiftEOD', 13),
    mk(105, 7, 'Laporan Komisi PIC Event', '/backoffice/reports?tab=commissions', 'frmReportKomisiPIC', 14),

    mk(8, null, 'Pengaturan Toko & Perangkat', '', '', 9),
    mk(24, 8, 'Printer & Perangkat Lokal', '/backoffice/settings/hardware', 'frmSettingHardware', 7),
    mk(30, 8, 'Ganti Password & PIN', '/backoffice/settings/password', 'frmChangePassword', 8),
  ];

  if (isAdmin) {
    base.push(
      mk(40, null, 'Struktur Organisasi', '', '', 8),
      mk(39, 40, 'Tenant / Holding', '/backoffice/company/tenant', 'frmMasterTenant', 1),
      mk(41, 40, 'Entitas (Badan Usaha)', '/backoffice/company/entity', 'frmMasterEntity', 2),
      mk(42, 40, 'Cabang (Branch)', '/backoffice/company/branch', 'frmMasterBranch', 3),
      mk(43, 40, 'Outlet & Lokasi Pameran', '/backoffice/outlets', 'frmMasterOutlet', 4),
      mk(95, 40, 'Gudang & Rak (Warehouse)', '/backoffice/warehouses', 'frmMasterWarehouse', 5),

      mk(23, 8, 'Identitas & Struk Toko', '/backoffice/settings/toko', 'frmSettingToko', 1),
      mk(51, 8, 'Pengaturan Umum (Pajak & Poin)', '/backoffice/settings/global', 'frmSettingGlobal', 2),
      mk(58, 8, 'Kebijakan Kasir POS', '/backoffice/settings/kasir', 'frmAdminSettingKasir', 3),
      mk(57, 8, 'Master Terminal POS', '/backoffice/settings/terminal', 'frmMasterTerminal', 4),
      mk(50, 8, 'Layar Pelanggan (CFD)', '/backoffice/settings/cfd', 'frmSettingCFD', 5),
      mk(87, 8, 'Komunikasi (Email/WA/Telegram)', '/backoffice/settings/communication', 'frmSettingCommunication', 6),
      mk(90, 8, 'Integrasi API & HRIS', '/backoffice/settings/integrations', 'frmIntegrationHub', 9),
      mk(102, 8, 'Payment Gateway (Dual-Mode)', '/backoffice/settings/payment-gateway', 'frmPaymentGateway', 10),
      mk(108, 8, 'Device Allowlist & Aktivasi', '/backoffice/settings/device-allowlist', 'frmDeviceAllowlist', 11),
      mk(109, 8, 'Desainer Dokumen (Print)', '/backoffice/document-designer', 'frmDocumentDesigner', 12),
      mk(110, 8, 'Penyimpanan Media & Dokumen', '/backoffice/settings/media-storage', 'frmMediaStorage', 13),

      // DNA-aligned ERP menus
      mk(117, 5, 'ERP Core DNA & Pricing', '/backoffice/erp-core-dna', 'frmERPCoreDNA', 16),
      mk(112, 140, 'Penjualan B2B (SQ/SO/DO/CN)', '/backoffice/sales-o2c', 'frmSalesO2C', 3),
      mk(118, 140, 'Commercial, Marketplace & Pajak', '/backoffice/erp-commercial', 'frmERPCommercial', 4),
      mk(124, 140, 'Project/BOQ, Funnel, Royalti & Smart Logistics', '/backoffice/erp-commercial-growth', 'frmERPCommercialGrowth', 5),
      mk(1130, 6, 'Pengadaan ERP (PR/RFQ/RTV/LC)', '/backoffice/procurement-p2p', 'frmProcurementP2P', 2),
      mk(1140, 6, 'WMS Enterprise (FEFO / ATP / Wave)', '/backoffice/wms-enterprise', 'frmWMSEnterprise', 3),
      mk(119, 141, 'Estimasi Cetak, PB & RIU', '/backoffice/erp-printing-ops', 'frmERPPrintingOps', 1),
      mk(120, 141, 'Manufaktur, OEE & CMMS', '/backoffice/erp-manufacturing', 'frmERPManufacturing', 2),
      mk(123, 141, 'Tarif Cetak, BOM Lanjut, CMMS Pro & QMS', '/backoffice/erp-mfg-quality', 'frmERPMfgQuality', 3),
      mk(121, 141, 'MRP, CRP, Cash Request & DMS', '/backoffice/erp-planning-dms', 'frmERPPlanningDMS', 4),
      mk(115, 113, 'Finance & Controlling ERP', '/backoffice/finance-controlling', 'frmFinanceControlling', 11),
      mk(122, 113, 'Finance Enterprise (FA, Valas & CashFlow)', '/backoffice/erp-finance-enterprise', 'frmERPFinanceEnterprise', 12),
      mk(116, 7, 'Executive BI & ATP Command', '/backoffice/executive-bi', 'frmExecutiveBI', 2),
      mk(1110, 7, 'Approval & Alur Dokumen ERP', '/backoffice/approvals', 'frmERPApprovals', 3),
      mk(106, 7, 'Deteksi Fraud & Anomali', '/backoffice/reports?tab=fraud', 'frmReportFraudAlerts', 15),

      mk(9, null, 'Administrator & Sistem', '', '', 10),
      mk(26, 9, 'Manajemen Pengguna (User)', '/backoffice/users', 'frmMasterUser', 1),
      mk(27, 9, 'Hak Akses & Role (Matrix)', '/backoffice/role-access', 'frmSettingAkses', 2),
      mk(25, 9, 'Manajemen Menu Aplikasi', '/backoffice/menus', 'frmMasterMenu', 3),
      mk(88, 9, 'Audit Trail Aktivitas', '/backoffice/settings/audit', 'frmAuditLog', 4),
      mk(107, 9, 'Sesi Online & Terminal', '/backoffice/users?tab=sessions', 'frmDeviceSessions', 10),
    );
  }

  if (isDev) {
    base.push(
      mk(31, 9, 'System Error Log', '/backoffice/settings/system-log', 'frmSystemLog', 5),
      mk(89, 9, 'SQL Query Console', '/backoffice/settings/query-console', 'frmQueryConsole', 6),
      mk(44, 9, 'Manajemen Updater Rilis', '/backoffice/settings/updater', 'frmEntryUpdate', 7),
      mk(28, 9, 'Backup Database', '/backoffice/settings/backup', 'frmBackupDB', 8),
      mk(29, 9, 'Restore Database', '/backoffice/settings/restore', 'frmRestoreDB', 9),
    );
  }

  return base;
}

const ICON_BY_FORM: Record<string, LucideIcon> = {
  frmdashboard: LayoutDashboard,
  frmproduk: Package,
  frmprinttagprice: Barcode,
  frmmasterkategori: Tag,
  frmmastermember: Users,
  frmmastersuplier: Truck,
  frmmasterbank: Landmark,
  frmsettingpayment: CreditCard,
  frmmasterwiraniaga: UserCheck,
  frmmastermembership: BadgePercent,
  frmmastertenant: Building2,
  frmmasterentity: Layers,
  frmmasterbranch: FolderKanban,
  frmmasteroutlet: Store,
  frmmasterwarehouse: Warehouse,
  frmmasterpromosinew: BadgePercent,
  frmmasterevent: BadgePercent,
  frmmasterpic: Users,
  frmpromovouchers: Ticket,
  frmpromosimulator: FlaskConical,
  frmpromoanalytics: BarChart3,
  frmeventcalendar: Calendar,
  frmwisataqurancms: Globe2,
  frmeventapprovals: ClipboardCheck,
  frmeventscheduleconfig: SlidersHorizontal,
  frmreleasecontrol: SlidersHorizontal,
  frmscmhub: Truck,
  frmreportsuppliersales: FileSpreadsheet,
  frmmonitorshifteod: ShieldCheck,
  frmreportkomisipic: Award,
  frmreportfraudalerts: ShieldAlert,
  frmpenjualanpameran: ReceiptText,
  frmmasterpaketbundling: PackagePlus,
  frmmasterpaket: PackagePlus,
  frmpembelian: ShoppingCart,
  frmreturpameran: RotateCcw,
  frmstokopname: ClipboardCheck,
  frmreportpenjualan: BarChart3,
  frmreportpenjualandetail: FileSpreadsheet,
  frmreportpenjualantotal: BarChart3,
  frmreportpenjualanavg: BarChart3,
  frmreportprofit: BarChart3,
  frmreporthutang: FileSpreadsheet,
  frmreportstok: Package,
  frmhistorystok: History,
  frmmastermenu: ListTree,
  frmmasteruser: Users,
  frmdevicesessions: Monitor,
  frmsettingakses: ShieldCheck,
  frmsettingtoko: Store,
  frmsettingglobal: Settings,
  frmsettinghardware: Printer,
  frmsettingcfd: Monitor,
  frmintegrationhub: Link2,
  frmpaymentgateway: CreditCard,
  frmdeviceallowlist: ShieldCheck,
  frmdocumentdesigner: Printer,
  frmmasterterminal: Monitor,
  frmadminsettingkasir: Settings,
  frmchangepassword: KeyRound,
  frmauditlog: ShieldCheck,
  frmbackupdb: Database,
  frmrestoredb: Database,
  frmsystemlog: ScrollText,
  frmentryupdate: Shield,
  frmqueryconsole: Database,
};

const ICON_BY_LEGACY_NAME: Record<string, LucideIcon> = {
  database_icon: Database,
  cart_icon: ShoppingCart,
  chart_icon: BarChart3,
  settings_icon: Settings,
  shield_icon: Shield,
  box_icon: Package,
  tag_icon: Tag,
  users_icon: Users,
  truck_icon: Truck,
  monitor_icon: Monitor,
  print_icon: Printer,
  menu_icon: ListTree,
  user_key_icon: Users,
  lock_open_icon: ShieldCheck,
  key_icon: KeyRound,
  log_icon: ScrollText,
};

export function resolveMenuIcon(item: Pick<BackofficeMenuItem, 'menu_url' | 'form_name' | 'menu_icon'>): LucideIcon {
  const fk = extractFormKey(item.menu_url, item.form_name).toLowerCase();
  if (fk && ICON_BY_FORM[fk]) return ICON_BY_FORM[fk];
  const ic = (item.menu_icon ?? '').trim().toLowerCase();
  if (ic && ICON_BY_LEGACY_NAME[ic]) return ICON_BY_LEGACY_NAME[ic];
  return FolderKanban;
}

export interface MenuTreeNode {
  item: BackofficeMenuItem;
  children: MenuTreeNode[];
}

export function buildMenuTree(items: BackofficeMenuItem[]): MenuTreeNode[] {
  const byId = new Map<number, MenuTreeNode>();
  for (const item of items) {
    byId.set(item.menu_id, { item, children: [] });
  }

  const roots: MenuTreeNode[] = [];
  for (const item of items) {
    const node = byId.get(item.menu_id)!;
    if (item.parent_id && byId.has(item.parent_id)) {
      byId.get(item.parent_id)!.children.push(node);
    } else {
      roots.push(node);
    }
  }

  const sortNodes = (list: MenuTreeNode[]) => {
    list.sort((a, b) => a.item.menu_order - b.item.menu_order || a.item.menu_id - b.item.menu_id);
    for (const n of list) sortNodes(n.children);
  };
  sortNodes(roots);

  // Prune empty folder groups that have no route and no visible children
  const prune = (list: MenuTreeNode[]): MenuTreeNode[] =>
    list
      .map((n) => ({ ...n, children: prune(n.children) }))
      .filter((n) => Boolean(n.item.web_route) || n.children.length > 0);

  return prune(roots);
}

export interface KnownLegacyFormSpec {
  form: string;
  route: string;
  label: string;
  recommendedParentId: number;
  categoryLabel: string;
  defaultIcon: string;
}

/**
 * Complete canonical registry of SYSPro forms with their rightful functional parent_id in public.t_menu:
 *  - 5:  Master Data
 *  - 35: Promosi & Event
 *  - 6:  Transaksi & Persediaan
 *  - 7:  Laporan & Analitik
 *  - 40: Struktur Organisasi
 *  - 8:  Pengaturan Toko & Perangkat
 *  - 9:  Administrator & Sistem
 */
export const KNOWN_LEGACY_FORMS: KnownLegacyFormSpec[] = [
  // 5 — Master Data
  { form: 'frmProduk', route: '/backoffice/produk', label: 'Data Barang (Produk)', recommendedParentId: 5, categoryLabel: 'Master Data', defaultIcon: 'box_icon' },
  { form: 'frmMasterKategori', route: '/backoffice/master/kategori', label: 'Data Kategori Barang', recommendedParentId: 5, categoryLabel: 'Master Data', defaultIcon: 'tag_icon' },
  { form: 'frmMasterPaketBundling', route: '/backoffice/transaksi/paket', label: 'Produk Set & Paket Bundling', recommendedParentId: 5, categoryLabel: 'Master Data', defaultIcon: 'box_icon' },
  { form: 'frmPrintTagPrice', route: '/backoffice/print-tag-price', label: 'Cetak Label Harga (Tag Price)', recommendedParentId: 5, categoryLabel: 'Master Data', defaultIcon: 'print_icon' },
  { form: 'frmMasterMember', route: '/backoffice/master/pelanggan', label: 'Data Pelanggan & Member', recommendedParentId: 5, categoryLabel: 'Master Data', defaultIcon: 'users_icon' },
  { form: 'frmMasterMembership', route: '/backoffice/master/membership', label: 'Master Membership & Loyalty', recommendedParentId: 5, categoryLabel: 'Master Data', defaultIcon: 'award_icon' },
  { form: 'frmMasterSuplier', route: '/backoffice/master/supplier', label: 'Data Supplier', recommendedParentId: 5, categoryLabel: 'Master Data', defaultIcon: 'truck_icon' },
  { form: 'frmMasterWiraniaga', route: '/backoffice/master/karyawan', label: 'Data Karyawan & Wiraniaga', recommendedParentId: 5, categoryLabel: 'Master Data', defaultIcon: 'user_suit_icon' },
  { form: 'frmMasterBank', route: '/backoffice/master/bank', label: 'Master Bank & Rekening', recommendedParentId: 5, categoryLabel: 'Master Data', defaultIcon: 'money_icon' },
  { form: 'frmSettingPayment', route: '/backoffice/master/payment', label: 'Metode Pembayaran (Payment)', recommendedParentId: 5, categoryLabel: 'Master Data', defaultIcon: 'money_icon' },

  // 35 — Promosi & Event
  { form: 'frmMasterPromosiNew', route: '/backoffice/promos', label: 'Master Promosi & Diskon', recommendedParentId: 35, categoryLabel: 'Promosi & Event', defaultIcon: 'tag_icon' },
  { form: 'frmMasterEvent', route: '/backoffice/promos?tab=events', label: 'Master Event & Pameran', recommendedParentId: 35, categoryLabel: 'Promosi & Event', defaultIcon: 'tag_icon' },
  { form: 'frmMasterPIC', route: '/backoffice/promos?tab=pics', label: 'Master PIC & Rombongan', recommendedParentId: 35, categoryLabel: 'Promosi & Event', defaultIcon: 'users_icon' },
  { form: 'frmReleaseControl', route: '/backoffice/release-control', label: 'Kontrol Rilis & Payment Outlet', recommendedParentId: 35, categoryLabel: 'Promosi & Event', defaultIcon: 'settings_icon' },
  { form: 'frmEventCalendar', route: '/backoffice/event-calendar', label: 'Kalender Event & Wisata Quran', recommendedParentId: 35, categoryLabel: 'Promosi & Event', defaultIcon: 'calendar_icon' },
  { form: 'frmWisataQuranCMS', route: '/backoffice/event-calendar?tab=cms', label: 'CMS & Landing Page Wisata', recommendedParentId: 35, categoryLabel: 'Promosi & Event', defaultIcon: 'globe_icon' },
  { form: 'frmEventApprovals', route: '/backoffice/event-calendar?tab=approvals', label: 'Approval Reservasi Wisata', recommendedParentId: 35, categoryLabel: 'Promosi & Event', defaultIcon: 'clipboard_icon' },
  { form: 'frmEventScheduleConfig', route: '/backoffice/event-calendar?tab=slots', label: 'Jadwal, Sesi & Paket Wisata', recommendedParentId: 35, categoryLabel: 'Promosi & Event', defaultIcon: 'settings_icon' },
  { form: 'frmPromoVouchers', route: '/backoffice/promos?tab=vouchers', label: 'Batch Voucher Unik', recommendedParentId: 35, categoryLabel: 'Promosi & Event', defaultIcon: 'tag_icon' },
  { form: 'frmPromoSimulator', route: '/backoffice/promos?tab=simulator', label: 'Simulator Repricing & Margin', recommendedParentId: 35, categoryLabel: 'Promosi & Event', defaultIcon: 'chart_icon' },
  { form: 'frmPromoAnalytics', route: '/backoffice/promos?tab=analytics', label: 'Analitik ROI & Pembayaran Event', recommendedParentId: 35, categoryLabel: 'Promosi & Event', defaultIcon: 'chart_icon' },

  // 6 — Pengadaan & Gudang (P2P & WMS)
  { form: 'frmPenjualanPameran', route: '/backoffice/penjualan-pameran', label: 'Daftar Transaksi Penjualan', recommendedParentId: 140, categoryLabel: 'Penjualan & Komersial', defaultIcon: 'monitor_icon' },
  { form: 'frmPembelian', route: '/backoffice/transaksi/pembelian', label: 'Pembelian (Stok Masuk)', recommendedParentId: 6, categoryLabel: 'Pengadaan & Gudang (P2P & WMS)', defaultIcon: 'import_icon' },
  { form: 'frmReturPameran', route: '/backoffice/transaksi/retur', label: 'Retur Penjualan', recommendedParentId: 140, categoryLabel: 'Penjualan & Komersial', defaultIcon: 'undo_icon' },
  { form: 'frmStokOpname', route: '/backoffice/transaksi/stok-opname', label: 'Stok Opname & Penyesuaian', recommendedParentId: 6, categoryLabel: 'Pengadaan & Gudang (P2P & WMS)', defaultIcon: 'clipboard_icon' },
  { form: 'frmSCMHub', route: '/backoffice/scm', label: 'Supply Chain (PO, GRN & Transfer)', recommendedParentId: 6, categoryLabel: 'Pengadaan & Gudang (P2P & WMS)', defaultIcon: 'truck_icon' },

  // 7 — Laporan & Analitik
  { form: 'frmDashboard', route: '/backoffice', label: 'Grafik & Ringkasan Analisa', recommendedParentId: 7, categoryLabel: 'Laporan & Analitik', defaultIcon: 'chart_pie' },
  { form: 'frmReportPenjualan', route: '/backoffice/reports', label: 'Laporan Penjualan', recommendedParentId: 7, categoryLabel: 'Laporan & Analitik', defaultIcon: 'report_sales' },
  { form: 'frmReportPenjualanDetail', route: '/backoffice/reports?view=detail', label: 'Laporan Penjualan Detail', recommendedParentId: 7, categoryLabel: 'Laporan & Analitik', defaultIcon: 'report_sales' },
  { form: 'frmReportPenjualanTotal', route: '/backoffice/reports?view=total', label: 'Laporan Rekap Penjualan', recommendedParentId: 7, categoryLabel: 'Laporan & Analitik', defaultIcon: 'report_sales' },
  { form: 'frmReportPenjualanAvg', route: '/backoffice/reports?view=avg', label: 'Laporan Rata-Rata Transaksi', recommendedParentId: 7, categoryLabel: 'Laporan & Analitik', defaultIcon: 'chart_icon' },
  { form: 'frmReportProfit', route: '/backoffice/reports?view=profit', label: 'Laporan Laba Rugi (Profit)', recommendedParentId: 7, categoryLabel: 'Laporan & Analitik', defaultIcon: 'money_icon' },
  { form: 'frmReportHutang', route: '/backoffice/reports?view=hutang', label: 'Laporan Piutang & Deduksi', recommendedParentId: 7, categoryLabel: 'Laporan & Analitik', defaultIcon: 'money_icon' },
  { form: 'frmReportStok', route: '/backoffice/reports/stok', label: 'Laporan Posisi Stok', recommendedParentId: 7, categoryLabel: 'Laporan & Analitik', defaultIcon: 'report_box' },
  { form: 'frmHistoryStok', route: '/backoffice/reports/history-stok', label: 'Riwayat Mutasi Stok', recommendedParentId: 7, categoryLabel: 'Laporan & Analitik', defaultIcon: 'report_box' },
  { form: 'frmReportSupplierSales', route: '/backoffice/reports/supplier-sales', label: 'Laporan Penjualan Supplier', recommendedParentId: 7, categoryLabel: 'Laporan & Analitik', defaultIcon: 'report_sales' },
  { form: 'frmMonitorShiftEOD', route: '/backoffice/reports/shifts', label: 'Monitor Shift & EOD Outlet', recommendedParentId: 7, categoryLabel: 'Laporan & Analitik', defaultIcon: 'shield_icon' },
  { form: 'frmReportKomisiPIC', route: '/backoffice/reports?tab=commissions', label: 'Laporan Komisi PIC Event', recommendedParentId: 7, categoryLabel: 'Laporan & Analitik', defaultIcon: 'award_icon' },
  { form: 'frmReportFraudAlerts', route: '/backoffice/reports?tab=fraud', label: 'Deteksi Fraud & Anomali', recommendedParentId: 7, categoryLabel: 'Laporan & Analitik', defaultIcon: 'shield_icon' },

  // 40 — Struktur Organisasi
  { form: 'frmMasterTenant', route: '/backoffice/company/tenant', label: 'Tenant / Holding', recommendedParentId: 40, categoryLabel: 'Struktur Organisasi', defaultIcon: 'shop_icon' },
  { form: 'frmMasterEntity', route: '/backoffice/company/entity', label: 'Entitas (Badan Usaha)', recommendedParentId: 40, categoryLabel: 'Struktur Organisasi', defaultIcon: 'database_icon' },
  { form: 'frmMasterBranch', route: '/backoffice/company/branch', label: 'Cabang (Branch)', recommendedParentId: 40, categoryLabel: 'Struktur Organisasi', defaultIcon: 'shop_icon' },
  { form: 'frmMasterOutlet', route: '/backoffice/outlets', label: 'Outlet & Lokasi Pameran', recommendedParentId: 40, categoryLabel: 'Struktur Organisasi', defaultIcon: 'shop_icon' },
  { form: 'frmMasterWarehouse', route: '/backoffice/warehouses', label: 'Gudang & Rak (Warehouse)', recommendedParentId: 40, categoryLabel: 'Struktur Organisasi', defaultIcon: 'box_icon' },

  // 8 — Pengaturan Toko & Perangkat
  { form: 'frmSettingToko', route: '/backoffice/settings/toko', label: 'Identitas & Struk Toko', recommendedParentId: 8, categoryLabel: 'Pengaturan Toko & Perangkat', defaultIcon: 'shop_icon' },
  { form: 'frmSettingGlobal', route: '/backoffice/settings/global', label: 'Pengaturan Umum (Pajak & Poin)', recommendedParentId: 8, categoryLabel: 'Pengaturan Toko & Perangkat', defaultIcon: 'settings_icon' },
  { form: 'frmAdminSettingKasir', route: '/backoffice/settings/kasir', label: 'Kebijakan Kasir POS', recommendedParentId: 8, categoryLabel: 'Pengaturan Toko & Perangkat', defaultIcon: 'settings_icon' },
  { form: 'frmMasterTerminal', route: '/backoffice/settings/terminal', label: 'Master Terminal POS', recommendedParentId: 8, categoryLabel: 'Pengaturan Toko & Perangkat', defaultIcon: 'monitor_icon' },
  { form: 'frmSettingCFD', route: '/backoffice/settings/cfd', label: 'Layar Pelanggan (CFD)', recommendedParentId: 8, categoryLabel: 'Pengaturan Toko & Perangkat', defaultIcon: 'monitor_icon' },
  { form: 'frmSettingCommunication', route: '/backoffice/settings/communication', label: 'Komunikasi (Email/WA/Telegram)', recommendedParentId: 8, categoryLabel: 'Pengaturan Toko & Perangkat', defaultIcon: 'settings_icon' },
  { form: 'frmSettingHardware', route: '/backoffice/settings/hardware', label: 'Printer & Perangkat Lokal', recommendedParentId: 8, categoryLabel: 'Pengaturan Toko & Perangkat', defaultIcon: 'print_icon' },
  { form: 'frmChangePassword', route: '/backoffice/settings/password', label: 'Ganti Password & PIN', recommendedParentId: 8, categoryLabel: 'Pengaturan Toko & Perangkat', defaultIcon: 'key_icon' },
  { form: 'frmIntegrationHub', route: '/backoffice/settings/integrations', label: 'Integrasi API & HRIS', recommendedParentId: 8, categoryLabel: 'Pengaturan Toko & Perangkat', defaultIcon: 'settings_icon' },
  { form: 'frmPaymentGateway', route: '/backoffice/settings/payment-gateway', label: 'Payment Gateway (Dual-Mode)', recommendedParentId: 8, categoryLabel: 'Pengaturan Toko & Perangkat', defaultIcon: 'money_icon' },
  { form: 'frmDeviceAllowlist', route: '/backoffice/settings/device-allowlist', label: 'Device Allowlist & Aktivasi', recommendedParentId: 8, categoryLabel: 'Pengaturan Toko & Perangkat', defaultIcon: 'shield_icon' },
  { form: 'frmDocumentDesigner', route: '/backoffice/document-designer', label: 'Desainer Dokumen (Print)', recommendedParentId: 8, categoryLabel: 'Pengaturan Toko & Perangkat', defaultIcon: 'print_icon' },
  { form: 'frmMediaStorage', route: '/backoffice/settings/media-storage', label: 'Penyimpanan Media & Dokumen', recommendedParentId: 8, categoryLabel: 'Pengaturan Toko & Perangkat', defaultIcon: 'hard_drive_icon' },
  { form: 'frmERPApprovals', route: '/backoffice/approvals', label: 'Approval & Alur Dokumen ERP', recommendedParentId: 7, categoryLabel: 'Laporan & Analitik', defaultIcon: 'clipboard_icon' },
  { form: 'frmSalesO2C', route: '/backoffice/sales-o2c', label: 'Penjualan B2B (SQ/SO/DO/CN)', recommendedParentId: 140, categoryLabel: 'Penjualan & Komersial', defaultIcon: 'clipboard_icon' },
  { form: 'frmProcurementP2P', route: '/backoffice/procurement-p2p', label: 'Pengadaan ERP (PR/RFQ/RTV/LC)', recommendedParentId: 6, categoryLabel: 'Pengadaan & Gudang (P2P & WMS)', defaultIcon: 'clipboard_icon' },
  { form: 'frmWMSEnterprise', route: '/backoffice/wms-enterprise', label: 'WMS Enterprise (FEFO / ATP / Wave)', recommendedParentId: 6, categoryLabel: 'Pengadaan & Gudang (P2P & WMS)', defaultIcon: 'warehouse_icon' },
  { form: 'frmFinanceControlling', route: '/backoffice/finance-controlling', label: 'Finance & Controlling ERP', recommendedParentId: 113, categoryLabel: 'Akuntansi & Keuangan', defaultIcon: 'bank_icon' },
  { form: 'frmExecutiveBI', route: '/backoffice/executive-bi', label: 'Executive BI & ATP Command', recommendedParentId: 7, categoryLabel: 'Laporan & Analitik', defaultIcon: 'chart_icon' },
  { form: 'frmERPCoreDNA', route: '/backoffice/erp-core-dna', label: 'ERP Core DNA & Pricing', recommendedParentId: 5, categoryLabel: 'Master Data', defaultIcon: 'layers_icon' },
  { form: 'frmERPCommercial', route: '/backoffice/erp-commercial', label: 'Commercial, Marketplace & Pajak', recommendedParentId: 140, categoryLabel: 'Penjualan & Komersial', defaultIcon: 'money_icon' },
  { form: 'frmERPPrintingOps', route: '/backoffice/erp-printing-ops', label: 'Estimasi Cetak, PB & RIU', recommendedParentId: 141, categoryLabel: 'Manufaktur, Cetak & Kualitas', defaultIcon: 'print_icon' },
  { form: 'frmERPManufacturing', route: '/backoffice/erp-manufacturing', label: 'Manufaktur, OEE & CMMS', recommendedParentId: 141, categoryLabel: 'Manufaktur, Cetak & Kualitas', defaultIcon: 'settings_icon' },
  { form: 'frmERPPlanningDMS', route: '/backoffice/erp-planning-dms', label: 'MRP, CRP, Cash Request & DMS', recommendedParentId: 141, categoryLabel: 'Manufaktur, Cetak & Kualitas', defaultIcon: 'calendar_icon' },
  { form: 'frmERPFinanceEnterprise', route: '/backoffice/erp-finance-enterprise', label: 'Finance Enterprise (FA, Valas & CashFlow)', recommendedParentId: 113, categoryLabel: 'Akuntansi & Keuangan', defaultIcon: 'money_icon' },
  { form: 'frmERPMfgQuality', route: '/backoffice/erp-mfg-quality', label: 'Tarif Cetak, BOM Lanjut, CMMS Pro & QMS', recommendedParentId: 141, categoryLabel: 'Manufaktur, Cetak & Kualitas', defaultIcon: 'settings_icon' },
  { form: 'frmERPCommercialGrowth', route: '/backoffice/erp-commercial-growth', label: 'Project/BOQ, Funnel, Royalti & Smart Logistics', recommendedParentId: 140, categoryLabel: 'Penjualan & Komersial', defaultIcon: 'chart_icon' },

  // 9 — Administrator & Sistem
  { form: 'frmMasterUser', route: '/backoffice/users', label: 'Manajemen Pengguna (User)', recommendedParentId: 9, categoryLabel: 'Administrator & Sistem', defaultIcon: 'user_key_icon' },
  { form: 'frmSettingAkses', route: '/backoffice/role-access', label: 'Hak Akses & Role (Matrix)', recommendedParentId: 9, categoryLabel: 'Administrator & Sistem', defaultIcon: 'lock_open_icon' },
  { form: 'frmMasterMenu', route: '/backoffice/menus', label: 'Manajemen Menu Aplikasi', recommendedParentId: 9, categoryLabel: 'Administrator & Sistem', defaultIcon: 'menu_icon' },
  { form: 'frmAuditLog', route: '/backoffice/settings/audit', label: 'Audit Trail Aktivitas', recommendedParentId: 9, categoryLabel: 'Administrator & Sistem', defaultIcon: 'shield_icon' },
  { form: 'frmDeviceSessions', route: '/backoffice/users?tab=sessions', label: 'Sesi Online & Terminal', recommendedParentId: 9, categoryLabel: 'Administrator & Sistem', defaultIcon: 'monitor_icon' },
  { form: 'frmSystemLog', route: '/backoffice/settings/system-log', label: 'System Error Log (Dev 99)', recommendedParentId: 9, categoryLabel: 'Administrator & Sistem', defaultIcon: 'log_icon' },
  { form: 'frmQueryConsole', route: '/backoffice/settings/query-console', label: 'SQL Query Console (Dev 99)', recommendedParentId: 9, categoryLabel: 'Administrator & Sistem', defaultIcon: 'database_icon' },
  { form: 'frmEntryUpdate', route: '/backoffice/settings/updater', label: 'Manajemen Updater Rilis (Dev 99)', recommendedParentId: 9, categoryLabel: 'Administrator & Sistem', defaultIcon: 'shield_icon' },
  { form: 'frmBackupDB', route: '/backoffice/settings/backup', label: 'Backup Database (Dev 99)', recommendedParentId: 9, categoryLabel: 'Administrator & Sistem', defaultIcon: 'save_db_icon' },
  { form: 'frmRestoreDB', route: '/backoffice/settings/restore', label: 'Restore Database (Dev 99)', recommendedParentId: 9, categoryLabel: 'Administrator & Sistem', defaultIcon: 'load_db_icon' },
];

export function findKnownFormSpec(formKeyOrUrl?: string | null): KnownLegacyFormSpec | undefined {
  const fk = extractFormKey(formKeyOrUrl, formKeyOrUrl).toLowerCase();
  if (!fk) return undefined;
  return KNOWN_LEGACY_FORMS.find((x) => x.form.toLowerCase() === fk);
}
