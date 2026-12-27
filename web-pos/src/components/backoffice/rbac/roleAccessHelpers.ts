import { LayoutDashboard, MonitorSmartphone, ShoppingCart } from 'lucide-react';
import type { BackofficeMenuItem } from '../../../lib/backofficeApi';
import { extractFormKey } from '../../../lib/menuRegistry';
import { ROLE_ID_ADMIN, ROLE_ID_CASHIER, ROLE_ID_DEVELOPER, ROLE_ID_SUPPLIER } from '../../../lib/roleAccess';
import type { RoleAccessMode, RoleDefaultLanding } from '../../../types/pos';

export interface PermState {
    can_view: boolean;
    can_add: boolean;
    can_edit: boolean;
    can_delete: boolean;
}

export interface RoleFormState {
    role_id: number;
    role_name: string;
    description: string;
    access_mode: RoleAccessMode;
    default_landing: RoleDefaultLanding;
    can_cancel_transaction: boolean;
    can_edit_transaction: boolean;
    can_give_discount: boolean;
    can_issue_refund: boolean;
    can_manage_inventory: boolean;
    can_manage_users: boolean;
    can_view_reports: boolean;
    can_override_price: boolean;
    can_process_membership: boolean;
    clone_menu_from_role_id: number;
    menu_preset: string;
}

export const DEV_ONLY_FORMS = new Set([
    'frmbackupdb',
    'frmrestoredb',
    'frmsystemlog',
    'frmentryupdate',
    'frmqueryconsole',
]);

export const ADMIN_ONLY_FORMS = new Set([
    'frmmasteruser',
    'frmsettingakses',
    'frmmastermenu',
    'frmauditlog',
    'frmdevicesessions',
    'frmsettingtoko',
    'frmsettingglobal',
    'frmadminsettingkasir',
    'frmmasterterminal',
    'frmsettingcfd',
    'frmsettingcommunication',
    'frmintegrationhub',
    'frmpaymentgateway',
    'frmmediastorage',
    'frmdeviceallowlist',
    'frmdocumentdesigner',
    'frmreleasecontrol',
    'frmreportfraudalerts',
    'frmmastertenant',
    'frmmasterentity',
    'frmmasterbranch',
    'frmmasteroutlet',
]);

export const CASHIER_ALLOWED_BACKOFFICE_FORMS = new Set([
    'frmsettinghardware',
    'frmchangepassword',
]);

export const ROLE_MENU_PRESET_FORMS: Record<string, { label: string; forms: string[] }> = {
    supervisor: {
        label: 'Supervisor Toko',
        forms: [
            'frmdashboard', 'frmproduk', 'frmprinttagprice', 'frmmasterkategori', 'frmmastermember',
            'frmmastermembership', 'frmmastersuplier', 'frmmasterwiraniaga', 'frmmasterbank', 'frmsettingpayment',
            'frmmasterpromosinew', 'frmmasterevent', 'frmmasterpic', 'frmeventcalendar', 'frmeventapprovals',
            'frmpromovouchers', 'frmpromosimulator', 'frmpromoanalytics',
            'frmpenjualanpameran', 'frmpembelian', 'frmreturpameran', 'frmstokopname', 'frmscmhub',
            'frmerpapprovals', 'frmsaleso2c', 'frmexecutivebi', 'frmerpcommercialgrowth',
            'frmmasterpaket', 'frmmasterpaketbundling',
            'frmreportpenjualan', 'frmreportprofit', 'frmreportstok', 'frmhistorystok',
            'frmreportsuppliersales', 'frmmonitorshifteod', 'frmreportkomisipic',
            'frmsettinghardware', 'frmchangepassword',
        ],
    },
    manager: {
        label: 'Manajer Toko',
        forms: [
            'frmdashboard', 'frmproduk', 'frmprinttagprice', 'frmmasterkategori', 'frmmastermember',
            'frmmastermembership', 'frmmastersuplier', 'frmmasterwiraniaga', 'frmmasterbank',
            'frmsettingpayment', 'frmmasterwarehouse', 'frmerpcoredna',
            'frmmasterpromosinew', 'frmmasterevent', 'frmmasterpic',
            'frmeventcalendar', 'frmwisataqurancms', 'frmeventapprovals', 'frmeventscheduleconfig',
            'frmpromovouchers', 'frmpromosimulator', 'frmpromoanalytics',
            'frmpenjualanpameran', 'frmpembelian', 'frmreturpameran', 'frmstokopname', 'frmscmhub',
            'frmerpapprovals', 'frmsaleso2c', 'frmprocurementp2p', 'frmwmsenterprise',
            'frmfinancecontrolling', 'frmexecutivebi', 'frmerpcommercial', 'frmerpprintingops',
            'frmerpmanufacturing', 'frmerpplanningdms', 'frmerpfinanceenterprise',
            'frmerpmfgquality', 'frmerpcommercialgrowth',
            'frmmasterpaket', 'frmmasterpaketbundling',
            'frmreportpenjualan', 'frmreportpenjualandetail', 'frmreportpenjualantotal',
            'frmreportpenjualanavg', 'frmreportprofit', 'frmreporthutang',
            'frmreportstok', 'frmhistorystok', 'frmreportsuppliersales',
            'frmmonitorshifteod', 'frmreportkomisipic',
            'frmsettinghardware', 'frmchangepassword',
        ],
    },
    gudang: {
        label: 'Staf Gudang / Inventory',
        forms: [
            'frmdashboard', 'frmproduk', 'frmprinttagprice', 'frmmasterkategori', 'frmmastersuplier',
            'frmmasterwarehouse', 'frmpembelian', 'frmstokopname', 'frmscmhub',
            'frmprocurementp2p', 'frmwmsenterprise', 'frmerpprintingops', 'frmerpmanufacturing',
            'frmerpmfgquality', 'frmerpplanningdms', 'frmerpcommercialgrowth',
            'frmmasterpaket', 'frmmasterpaketbundling',
            'frmreportstok', 'frmhistorystok', 'frmreportsuppliersales',
            'frmsettinghardware', 'frmchangepassword',
        ],
    },
    produksi_qa: {
        label: 'Produksi, PPIC & QA',
        forms: [
            'frmdashboard', 'frmproduk', 'frmmasterwarehouse', 'frmstokopname', 'frmwmsenterprise',
            'frmerpprintingops', 'frmerpmanufacturing', 'frmerpmfgquality', 'frmerpplanningdms',
            'frmreportstok', 'frmhistorystok', 'frmsettinghardware', 'frmchangepassword',
        ],
    },
    sales_b2b: {
        label: 'Sales & Commercial B2B',
        forms: [
            'frmdashboard', 'frmproduk', 'frmmasterkategori', 'frmmastermember', 'frmmastermembership',
            'frmpenjualanpameran', 'frmreturpameran', 'frmsaleso2c', 'frmerpcommercial', 'frmerpcommercialgrowth',
            'frmerpapprovals', 'frmexecutivebi', 'frmreportpenjualan', 'frmreportstok', 'frmchangepassword',
        ],
    },
    finance: {
        label: 'Finance / Akuntan',
        forms: [
            'frmdashboard', 'frmmasterbank', 'frmsettingpayment', 'frmmasterlookup', 'frmerpcoredna',
            'frmaccountingcoa', 'frmaccountingmapping', 'frmaccountingperiods', 'frmaccountingjournals',
            'frmfinancecashbook', 'frmfinancearap', 'frmfinancefixedassets', 'frmfinancecurrencies',
            'frmaccountingreconcile', 'frmaccountingreports', 'frmfinancecontrolling', 'frmerpfinanceenterprise',
            'frmerpapprovals', 'frmsaleso2c', 'frmprocurementp2p', 'frmerpcommercial', 'frmerpplanningdms', 'frmexecutivebi',
            'frmpenjualanpameran', 'frmpembelian', 'frmreturpameran',
            'frmreportpenjualan', 'frmreportpenjualandetail', 'frmreportpenjualantotal',
            'frmreportpenjualanavg', 'frmreportprofit', 'frmreporthutang',
            'frmreportstok', 'frmhistorystok', 'frmreportsuppliersales',
            'frmmonitorshifteod', 'frmreportkomisipic', 'frmpromoanalytics',
            'frmchangepassword',
        ],
    },
    spv_event: {
        label: 'SPV Acara / Event',
        forms: [
            'frmdashboard', 'frmmastermember', 'frmmastermembership',
            'frmmasterpromosinew', 'frmmasterevent', 'frmmasterpic',
            'frmeventcalendar', 'frmwisataqurancms', 'frmeventapprovals', 'frmeventscheduleconfig',
            'frmpromovouchers', 'frmpromosimulator', 'frmpromoanalytics',
            'frmreportkomisipic', 'frmchangepassword',
        ],
    },
};

export function getMenuRoleRestriction(
    item: Pick<BackofficeMenuItem, 'menu_id' | 'parent_id' | 'menu_url' | 'form_name' | 'web_route'>,
    targetRoleId: number,
): 'DEV_ONLY' | 'ADMIN_ONLY' | 'CASHIER_BLOCKED' | 'SUPPLIER_ISOLATED' | null {
    if (targetRoleId === ROLE_ID_DEVELOPER) return null;
    if (targetRoleId === ROLE_ID_SUPPLIER) return 'SUPPLIER_ISOLATED';
    const fk = extractFormKey(item.menu_url, item.form_name).toLowerCase();
    if (fk && DEV_ONLY_FORMS.has(fk)) return 'DEV_ONLY';
    if (targetRoleId !== ROLE_ID_ADMIN && fk && ADMIN_ONLY_FORMS.has(fk)) return 'ADMIN_ONLY';
    if (targetRoleId === ROLE_ID_CASHIER) {
        // Folder "Pengaturan Toko & Perangkat" (menu_id = 8) tetap bisa di-toggle karena membawahi Printer & Ganti Password
        if (!item.parent_id && !item.web_route) {
            return item.menu_id === 8 ? null : 'CASHIER_BLOCKED';
        }
        if (fk && CASHIER_ALLOWED_BACKOFFICE_FORMS.has(fk)) return null;
        if (
            item.web_route === '/backoffice/settings/hardware' ||
            item.web_route === '/backoffice/settings/password'
        ) {
            return null;
        }
        return 'CASHIER_BLOCKED';
    }
    return null;
}

export const PORTAL_MODE_OPTIONS: Array<{
    mode: RoleAccessMode;
    title: string;
    subtitle: string;
    example: string;
    icon: typeof MonitorSmartphone;
}> = [
        {
            mode: 'BOTH',
            title: 'Backoffice & Menu Kasir POS',
            subtitle: 'Bisa bertransaksi di Layar Kasir POS (/pos) sekaligus membuka menu Backoffice sesuai matriks.',
            example: 'Supervisor Toko, Kepala Toko, Admin',
            icon: MonitorSmartphone,
        },
        {
            mode: 'BACKOFFICE_ONLY',
            title: 'Khusus Backoffice Saja',
            subtitle: 'Saat login langsung masuk Backoffice (/backoffice). Layar Kasir POS disembunyikan.',
            example: 'Gudang / Inventory, Finance',
            icon: LayoutDashboard,
        },
        {
            mode: 'CASHIER_ONLY',
            title: 'Menu Kasir POS Saja',
            subtitle: 'Saat login langsung masuk Layar Kasir POS (/pos) tanpa akses ke halaman Backoffice.',
            example: 'Kasir Reguler, SPG Pameran',
            icon: ShoppingCart,
        },
    ];

export const ROLE_PERMISSION_FIELDS: Array<{
    key: keyof Pick<
        RoleFormState,
        | 'can_manage_inventory'
        | 'can_view_reports'
        | 'can_give_discount'
        | 'can_override_price'
        | 'can_cancel_transaction'
        | 'can_edit_transaction'
        | 'can_issue_refund'
        | 'can_process_membership'
        | 'can_manage_users'
    >;
    label: string;
    desc: string;
}> = [
        { key: 'can_manage_inventory', label: 'Kelola Inventory & Stok', desc: 'Produk, Pembelian, Stok Opname, Paket Bundling' },
        { key: 'can_view_reports', label: 'Lihat Laporan & Analitik', desc: 'Laporan Penjualan, Stok, History Stok & Laba' },
        { key: 'can_give_discount', label: 'Beri Diskon Manual / Promo', desc: 'Diskon kasir & kelola aturan promosi/event' },
        { key: 'can_override_price', label: 'Override Harga POS', desc: 'Ubah harga satuan atau jual saat stok minus' },
        { key: 'can_cancel_transaction', label: 'Void / Batal Transaksi', desc: 'Membatalkan faktur transaksi di kasir' },
        { key: 'can_edit_transaction', label: 'Edit Transaksi', desc: 'Mengoreksi data transaksi penjualan' },
        { key: 'can_issue_refund', label: 'Retur & Refund', desc: 'Proses retur barang & pengembalian dana' },
        { key: 'can_process_membership', label: 'Kelola Member & CRM', desc: 'Daftar & proses poin/cashback pelanggan' },
        { key: 'can_manage_users', label: 'Kelola User & Outlet', desc: 'Manajemen user, outlet & pengaturan sistem' },
    ];

export const ROLE_TEMPLATES: Array<{
    id: string;
    label: string;
    role_name: string;
    description: string;
    access_mode: RoleAccessMode;
    default_landing: RoleDefaultLanding;
    menu_preset: string;
    flags: Partial<RoleFormState>;
}> = [
        {
            id: 'supervisor',
            label: 'Supervisor Toko',
            role_name: 'Supervisor Toko',
            description:
                'Akses Kasir POS & Backoffice — otorisasi PIN diskon, override harga, void, retur, promo & laporan harian',
            access_mode: 'BOTH',
            default_landing: 'POS',
            menu_preset: 'supervisor',
            flags: {
                can_cancel_transaction: true,
                can_edit_transaction: true,
                can_give_discount: true,
                can_issue_refund: true,
                can_manage_inventory: true,
                can_view_reports: true,
                can_override_price: true,
                can_process_membership: true,
            },
        },
        {
            id: 'gudang',
            label: 'Gudang / Inventory',
            role_name: 'Gudang',
            description: 'Khusus Backoffice — kelola stok, pembelian, stok opname, master produk & cetak label harga',
            access_mode: 'BACKOFFICE_ONLY',
            default_landing: 'BACKOFFICE',
            menu_preset: 'gudang',
            flags: {
                can_manage_inventory: true,
                can_view_reports: true,
            },
        },
        {
            id: 'finance',
            label: 'Finance / Accounting',
            role_name: 'Finance',
            description: 'Khusus Backoffice — rekap laporan penjualan, profit, komisi event & master bank/payment',
            access_mode: 'BACKOFFICE_ONLY',
            default_landing: 'BACKOFFICE',
            menu_preset: 'finance',
            flags: {
                can_view_reports: true,
                can_issue_refund: true,
            },
        },
        {
            id: 'manager',
            label: 'Manajer Toko',
            role_name: 'Manajer Toko',
            description:
                'Akses penuh operasional toko (Master, Promo/Event, SCM, Shift/EOD & semua Laporan) tanpa ubah pengaturan sistem',
            access_mode: 'BOTH',
            default_landing: 'BACKOFFICE',
            menu_preset: 'manager',
            flags: {
                can_cancel_transaction: true,
                can_edit_transaction: true,
                can_give_discount: true,
                can_issue_refund: true,
                can_manage_inventory: true,
                can_view_reports: true,
                can_override_price: true,
                can_process_membership: true,
            },
        },
        {
            id: 'spv_event',
            label: 'SPV Acara / Event',
            role_name: 'SPV Acara / Event',
            description: 'Khusus Backoffice — kelola Kalender Event (Wisata Quran, Kunjungan, Bazaar), Promo/Voucher & Analitik ROI',
            access_mode: 'BACKOFFICE_ONLY',
            default_landing: 'BACKOFFICE',
            menu_preset: 'spv_event',
            flags: {
                can_give_discount: true,
                can_view_reports: true,
                can_process_membership: true,
            },
        },
        {
            id: 'kasir',
            label: 'SPG / Kasir Pameran',
            role_name: 'Kasir Pameran',
            description: 'Khusus Menu Kasir POS — operasional transaksi kasir pameran & pendaftaran member CRM',
            access_mode: 'CASHIER_ONLY',
            default_landing: 'POS',
            menu_preset: 'kasir',
            flags: {
                can_process_membership: true,
            },
        },
        {
            id: 'produksi_qa',
            label: 'Produksi, PPIC & QA',
            role_name: 'Produksi & QA',
            description: 'Khusus Backoffice — kelola Estimasi Cetak, Manufaktur (WO/OEE/CMMS), QMS/NCR & MRP/CRP',
            access_mode: 'BACKOFFICE_ONLY',
            default_landing: 'BACKOFFICE',
            menu_preset: 'produksi_qa',
            flags: {
                can_manage_inventory: true,
                can_view_reports: true,
            },
        },
        {
            id: 'sales_b2b',
            label: 'Sales & Commercial B2B',
            role_name: 'Sales B2B',
            description: 'Khusus Backoffice — kelola SQ/SO/DO, Commercial, Project/BOQ, Sales Plan & Funnel',
            access_mode: 'BACKOFFICE_ONLY',
            default_landing: 'BACKOFFICE',
            menu_preset: 'sales_b2b',
            flags: {
                can_give_discount: true,
                can_view_reports: true,
                can_process_membership: true,
            },
        },
        {
            id: 'custom',
            label: 'Custom Kosong',
            role_name: '',
            description: '',
            access_mode: 'BOTH',
            default_landing: 'POS',
            menu_preset: '',
            flags: {},
        },
    ];

export function emptyRoleForm(): RoleFormState {
    return {
        role_id: 0,
        role_name: '',
        description: '',
        access_mode: 'BOTH',
        default_landing: 'POS',
        can_cancel_transaction: false,
        can_edit_transaction: false,
        can_give_discount: false,
        can_issue_refund: false,
        can_manage_inventory: false,
        can_manage_users: false,
        can_view_reports: false,
        can_override_price: false,
        can_process_membership: false,
        clone_menu_from_role_id: 0,
        menu_preset: '',
    };
}

export function buildMatrixExportConfig(
    roleLabel: string,
    selectedRoleId: number,
    portalMode: RoleAccessMode,
    orderedTree: Array<{ item: BackofficeMenuItem; depth: number }>,
    perms: Record<number, PermState>,
) {
    return {
        title: `Matriks Hak Akses Role — ${roleLabel} (${portalMode})`,
        fileName: `hak-akses-role-${selectedRoleId}`,
        rows: orderedTree.map(({ item, depth }) => {
            const p = perms[item.menu_id] ?? { can_view: false, can_add: false, can_edit: false, can_delete: false };
            return {
                menu_id: item.menu_id,
                menu_name: `${'  '.repeat(depth)}${item.menu_name}`,
                web_route: item.web_route ?? item.menu_url ?? '-',
                can_view: p.can_view,
                can_add: p.can_add,
                can_edit: p.can_edit,
                can_delete: p.can_delete,
            };
        }),
        columns: [
            { key: 'menu_id', header: 'ID Menu' },
            { key: 'menu_name', header: 'Nama Menu' },
            { key: 'web_route', header: 'Route / Form' },
            { key: 'can_view', header: 'View' },
            { key: 'can_add', header: 'Add' },
            { key: 'can_edit', header: 'Edit' },
            { key: 'can_delete', header: 'Delete' },
        ],
    };
}