import { useEffect, useMemo, useState, type FormEvent } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import {
  CheckSquare,
  Copy,
  LayoutDashboard,
  Lock,
  MonitorSmartphone,
  Pencil,
  Plus,
  RefreshCw,
  Save,
  Search,
  ShieldCheck,
  ShoppingCart,
  Sparkles,
  Trash2,
  X,
} from 'lucide-react';
import { backofficeApi, type BackofficeMenuItem } from '../../lib/backofficeApi';
import { APIError } from '../../lib/api';
import { extractFormKey } from '../../lib/menuRegistry';
import {
  ROLE_ID_ADMIN,
  ROLE_ID_CASHIER,
  ROLE_ID_DEVELOPER,
  isDeveloperRole,
  resolveRoleAccessMode,
  resolveSessionRoleId,
} from '../../lib/roleAccess';
import { useAuthStore } from '../../store/authStore';
import { useFormShortcuts } from '../../hooks/useFormShortcuts';
import { LoadingSpinner } from '../../components/common/LoadingSpinner';
import { exportToExcel, exportToPDF } from '../../lib/exportUtils';
import { ExportButtons } from '../../components/common/ExportButtons';
import type { RoleAccessMode, RoleDefaultLanding, UserRole } from '../../types/pos';

interface PermState {
  can_view: boolean;
  can_add: boolean;
  can_edit: boolean;
  can_delete: boolean;
}

interface RoleFormState {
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

const DEV_ONLY_FORMS = new Set([
  'frmbackupdb',
  'frmrestoredb',
  'frmsystemlog',
  'frmentryupdate',
  'frmqueryconsole',
]);

const ADMIN_ONLY_FORMS = new Set([
  'frmmasteruser',
  'frmsettingakses',
  'frmmastermenu',
  'frmauditlog',
  'frmsettingglobal',
  'frmadminsettingkasir',
  'frmmasterterminal',
  'frmmastertenant',
  'frmmasterentity',
  'frmmasterbranch',
  'frmmasteroutlet',
]);

function getMenuRoleRestriction(
  item: Pick<BackofficeMenuItem, 'menu_url' | 'form_name'>,
  targetRoleId: number,
): 'DEV_ONLY' | 'ADMIN_ONLY' | null {
  if (targetRoleId === ROLE_ID_DEVELOPER) return null;
  const fk = extractFormKey(item.menu_url, item.form_name).toLowerCase();
  if (!fk) return null;
  if (DEV_ONLY_FORMS.has(fk)) return 'DEV_ONLY';
  if (targetRoleId !== ROLE_ID_ADMIN && ADMIN_ONLY_FORMS.has(fk)) return 'ADMIN_ONLY';
  return null;
}

const PORTAL_MODE_OPTIONS: Array<{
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

const ROLE_PERMISSION_FIELDS: Array<{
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

const ROLE_TEMPLATES: Array<{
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
    description: 'Akses Kasir POS & Backoffice — otorisasi PIN diskon, override harga, void, retur, promo & laporan harian',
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

function emptyRoleForm(): RoleFormState {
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

/**
 * Porting & Penguatan frmSettingAkses.vb ("Matriks Hak Akses Role — t_user_role & t_role_menu_access"):
 * - Pengaturan Mode Akses Aplikasi Role: Backoffice & Kasir POS (BOTH), Khusus Backoffice Saja (BACKOFFICE_ONLY),
 *   atau Menu Kasir POS Saja (CASHIER_ONLY) untuk role non-admin seperti Supervisor Toko, Gudang, Finance, Kasir
 * - Pilihan Halaman Awal saat Login (Layar Kasir POS / Backoffice) untuk role mode BOTH
 * - Strict Role Isolation (README §3): Role 99 khusus Developer, menu khusus Admin/Dev diberi penanda jelas
 */
export function RoleAccessMatrixPage() {
  const queryClient = useQueryClient();
  const { user, role, scopes } = useAuthStore();
  const callerRoleId = resolveSessionRoleId(user?.role_id, role?.role_id, scopes);
  const callerIsDev = isDeveloperRole(callerRoleId);

  const [selectedRoleId, setSelectedRoleId] = useState<number>(0);
  const [portalMode, setPortalMode] = useState<RoleAccessMode>('BOTH');
  const [defaultLanding, setDefaultLanding] = useState<RoleDefaultLanding>('POS');
  const [perms, setPerms] = useState<Record<number, PermState>>({});
  const [menuSearch, setMenuSearch] = useState('');
  const [copyFromRoleId, setCopyFromRoleId] = useState<number>(0);
  const [isDirty, setIsDirty] = useState(false);
  const [saving, setSaving] = useState(false);
  const [feedback, setFeedback] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  // Create / Edit Role Modal state
  const [roleModalOpen, setRoleModalOpen] = useState(false);
  const [roleForm, setRoleForm] = useState<RoleFormState>(emptyRoleForm);
  const [roleSaving, setRoleSaving] = useState(false);

  const { data: rolesData, refetch: refetchRoles } = useQuery({
    queryKey: ['bo-roles'],
    queryFn: backofficeApi.listRoles,
  });

  const manageableRoles = useMemo(
    () => (rolesData?.items ?? []).filter((r) => callerIsDev || r.role_id !== ROLE_ID_DEVELOPER),
    [rolesData?.items, callerIsDev],
  );

  const activeRole: UserRole | undefined = useMemo(
    () => manageableRoles.find((r) => r.role_id === selectedRoleId),
    [manageableRoles, selectedRoleId],
  );

  const isCoreRole =
    selectedRoleId === ROLE_ID_ADMIN ||
    selectedRoleId === ROLE_ID_CASHIER ||
    selectedRoleId === ROLE_ID_DEVELOPER;

  const isAdminOrDevTarget =
    selectedRoleId === ROLE_ID_ADMIN || selectedRoleId === ROLE_ID_DEVELOPER;

  useEffect(() => {
    if (selectedRoleId === 0 && manageableRoles.length > 0) {
      setSelectedRoleId(manageableRoles[0].role_id);
    } else if (selectedRoleId > 0 && manageableRoles.length > 0 && !manageableRoles.some((r) => r.role_id === selectedRoleId)) {
      setSelectedRoleId(manageableRoles[0].role_id);
    }
  }, [manageableRoles, selectedRoleId]);

  useEffect(() => {
    if (!activeRole) return;
    const resolvedMode = resolveRoleAccessMode(activeRole.role_id, activeRole, 1);
    setPortalMode(resolvedMode);
    if (resolvedMode === 'BACKOFFICE_ONLY') {
      setDefaultLanding('BACKOFFICE');
    } else if (resolvedMode === 'CASHIER_ONLY') {
      setDefaultLanding('POS');
    } else {
      setDefaultLanding(activeRole.default_landing === 'BACKOFFICE' ? 'BACKOFFICE' : 'POS');
    }
  }, [activeRole]);

  const {
    data: matrixData,
    isLoading,
    refetch,
  } = useQuery({
    queryKey: ['bo-role-menu-matrix', selectedRoleId],
    queryFn: () => backofficeApi.getRoleMenuAccess(selectedRoleId),
    enabled: selectedRoleId > 0,
  });

  const menus = matrixData?.items ?? [];

  useEffect(() => {
    const next: Record<number, PermState> = {};
    for (const m of menus) {
      const restricted = getMenuRoleRestriction(m, selectedRoleId) !== null;
      next[m.menu_id] = restricted
        ? { can_view: false, can_add: false, can_edit: false, can_delete: false }
        : {
            can_view: m.can_view,
            can_add: m.can_add,
            can_edit: m.can_edit,
            can_delete: m.can_delete,
          };
    }
    setPerms(next);
    setIsDirty(false);
  }, [menus, selectedRoleId]);

  const orderedTree = useMemo(() => {
    const byParent = new Map<number | null, BackofficeMenuItem[]>();
    for (const m of menus) {
      const key = m.parent_id ?? null;
      const arr = byParent.get(key) ?? [];
      arr.push(m);
      byParent.set(key, arr);
    }
    const result: Array<{ item: BackofficeMenuItem; depth: number }> = [];
    const walk = (parentId: number | null, depth: number) => {
      const list = byParent.get(parentId) ?? [];
      for (const item of list) {
        result.push({ item, depth });
        walk(item.menu_id, depth + 1);
      }
    };
    walk(null, 0);
    return result;
  }, [menus]);

  const menuById = useMemo(() => {
    const map = new Map<number, BackofficeMenuItem>();
    for (const m of menus) map.set(m.menu_id, m);
    return map;
  }, [menus]);

  const parentMap = useMemo(() => {
    const map = new Map<number, number | null>();
    for (const m of menus) map.set(m.menu_id, m.parent_id ?? null);
    return map;
  }, [menus]);

  const childrenMap = useMemo(() => {
    const map = new Map<number, number[]>();
    for (const m of menus) {
      if (m.parent_id) {
        const list = map.get(m.parent_id) ?? [];
        list.push(m.menu_id);
        map.set(m.parent_id, list);
      }
    }
    return map;
  }, [menus]);

  const enableAncestorsView = (draft: Record<number, PermState>, menuId: number) => {
    let p = parentMap.get(menuId) ?? null;
    while (p) {
      const cur = draft[p] ?? { can_view: false, can_add: false, can_edit: false, can_delete: false };
      draft[p] = { ...cur, can_view: true };
      p = parentMap.get(p) ?? null;
    }
  };

  const applyRecursive = (draft: Record<number, PermState>, menuId: number, checked: boolean) => {
    const item = menuById.get(menuId);
    if (item && getMenuRoleRestriction(item, selectedRoleId) !== null) {
      draft[menuId] = { can_view: false, can_add: false, can_edit: false, can_delete: false };
    } else {
      draft[menuId] = {
        can_view: checked,
        can_add: checked,
        can_edit: checked,
        can_delete: checked,
      };
    }
    for (const childId of childrenMap.get(menuId) ?? []) {
      applyRecursive(draft, childId, checked);
    }
  };

  const toggleRowAll = (menuId: number, checked: boolean) => {
    setIsDirty(true);
    setPerms((prev) => {
      const next = { ...prev };
      applyRecursive(next, menuId, checked);
      if (checked) enableAncestorsView(next, menuId);
      return next;
    });
  };

  const toggleCell = (menuId: number, field: keyof PermState, val: boolean) => {
    const item = menuById.get(menuId);
    if (item && getMenuRoleRestriction(item, selectedRoleId) !== null) return;

    setIsDirty(true);
    setPerms((prev) => {
      const next = { ...prev };
      const cur = next[menuId] ?? { can_view: false, can_add: false, can_edit: false, can_delete: false };
      if (field === 'can_view' && !val) {
        next[menuId] = { can_view: false, can_add: false, can_edit: false, can_delete: false };
      } else if (field !== 'can_view' && val) {
        next[menuId] = { ...cur, [field]: true, can_view: true };
        enableAncestorsView(next, menuId);
      } else {
        next[menuId] = { ...cur, [field]: val };
        if (field === 'can_view' && val) enableAncestorsView(next, menuId);
      }
      return next;
    });
  };

  const applyBulkPreset = (mode: 'view' | 'all' | 'none') => {
    setIsDirty(true);
    const next: Record<number, PermState> = {};
    for (const m of menus) {
      if (getMenuRoleRestriction(m, selectedRoleId) !== null) {
        next[m.menu_id] = { can_view: false, can_add: false, can_edit: false, can_delete: false };
        continue;
      }
      next[m.menu_id] = {
        can_view: mode !== 'none',
        can_add: mode === 'all',
        can_edit: mode === 'all',
        can_delete: mode === 'all',
      };
    }
    setPerms(next);
  };

  const handleSelectPortalMode = (nextMode: RoleAccessMode) => {
    if (isAdminOrDevTarget && nextMode === 'CASHIER_ONLY') return;
    setPortalMode(nextMode);
    if (nextMode === 'BACKOFFICE_ONLY') setDefaultLanding('BACKOFFICE');
    if (nextMode === 'CASHIER_ONLY') setDefaultLanding('POS');
    setIsDirty(true);
  };

  const handleCopyFromRole = async () => {
    if (!copyFromRoleId || copyFromRoleId === selectedRoleId) return;
    try {
      const src = await backofficeApi.getRoleMenuAccess(copyFromRoleId);
      const next: Record<number, PermState> = {};
      for (const m of src.items ?? []) {
        if (getMenuRoleRestriction(m, selectedRoleId) !== null) {
          next[m.menu_id] = { can_view: false, can_add: false, can_edit: false, can_delete: false };
          continue;
        }
        next[m.menu_id] = {
          can_view: m.can_view,
          can_add: m.can_add,
          can_edit: m.can_edit,
          can_delete: m.can_delete,
        };
      }
      setPerms(next);
      setIsDirty(true);
      setFeedback({ type: 'ok', text: 'Hak akses berhasil disalin ke draft. Klik Simpan Matrix (Ctrl+S) untuk menerapkan.' });
    } catch (err) {
      setFeedback({ type: 'err', text: err instanceof APIError ? err.message : 'Gagal menyalin hak akses role.' });
    }
  };

  const openCreateRoleModal = () => {
    setFeedback(null);
    const spvTpl = ROLE_TEMPLATES[0];
    setRoleForm({
      ...emptyRoleForm(),
      role_name: spvTpl.role_name,
      description: spvTpl.description,
      access_mode: spvTpl.access_mode,
      default_landing: spvTpl.default_landing,
      menu_preset: spvTpl.menu_preset,
      ...spvTpl.flags,
    });
    setRoleModalOpen(true);
  };

  const openEditRoleModal = () => {
    if (!activeRole) return;
    setFeedback(null);
    const resolvedMode = resolveRoleAccessMode(activeRole.role_id, activeRole, 1);
    setRoleForm({
      role_id: activeRole.role_id,
      role_name: activeRole.role_name,
      description: activeRole.description ?? '',
      access_mode: resolvedMode,
      default_landing:
        resolvedMode === 'BACKOFFICE_ONLY'
          ? 'BACKOFFICE'
          : resolvedMode === 'CASHIER_ONLY'
            ? 'POS'
            : activeRole.default_landing === 'BACKOFFICE'
              ? 'BACKOFFICE'
              : 'POS',
      can_cancel_transaction: activeRole.can_cancel_transaction,
      can_edit_transaction: activeRole.can_edit_transaction,
      can_give_discount: activeRole.can_give_discount,
      can_issue_refund: activeRole.can_issue_refund,
      can_manage_inventory: activeRole.can_manage_inventory,
      can_manage_users: activeRole.can_manage_users,
      can_view_reports: activeRole.can_view_reports,
      can_override_price: activeRole.can_override_price,
      can_process_membership: activeRole.can_process_membership,
      clone_menu_from_role_id: 0,
      menu_preset: '',
    });
    setRoleModalOpen(true);
  };

  const applyRoleTemplate = (tplId: string) => {
    const tpl = ROLE_TEMPLATES.find((t) => t.id === tplId);
    if (!tpl) return;
    setRoleForm({
      ...emptyRoleForm(),
      role_name: tpl.role_name,
      description: tpl.description,
      access_mode: tpl.access_mode,
      default_landing: tpl.default_landing,
      menu_preset: tpl.menu_preset,
      ...tpl.flags,
    });
  };

  const handleSaveRole = async (e: FormEvent) => {
    e.preventDefault();
    if (!roleForm.role_name.trim()) {
      setFeedback({ type: 'err', text: 'Nama role wajib diisi.' });
      return;
    }
    setRoleSaving(true);
    setFeedback(null);
    try {
      const saved = await backofficeApi.upsertRole({
        role_id: roleForm.role_id || undefined,
        role_name: roleForm.role_name.trim(),
        description: roleForm.description.trim(),
        access_mode: roleForm.access_mode,
        default_landing: roleForm.default_landing,
        can_cancel_transaction: roleForm.can_cancel_transaction,
        can_edit_transaction: roleForm.can_edit_transaction,
        can_give_discount: roleForm.can_give_discount,
        can_issue_refund: roleForm.can_issue_refund,
        can_manage_inventory: roleForm.can_manage_inventory,
        can_manage_users: roleForm.can_manage_users,
        can_view_reports: roleForm.can_view_reports,
        can_override_price: roleForm.can_override_price,
        can_process_membership: roleForm.can_process_membership,
        clone_menu_from_role_id: roleForm.role_id === 0 ? roleForm.clone_menu_from_role_id : 0,
        menu_preset: roleForm.role_id === 0 && roleForm.clone_menu_from_role_id === 0 ? roleForm.menu_preset : '',
      });
      setRoleModalOpen(false);
      await refetchRoles();
      setSelectedRoleId(saved.role_id);
      if (role?.role_id === saved.role_id) {
        useAuthStore.setState({ role: saved });
      }
      void queryClient.invalidateQueries({ queryKey: ['bo-role-menu-matrix'] });
      void queryClient.invalidateQueries({ queryKey: ['bo-roles'] });
      void queryClient.invalidateQueries({ queryKey: ['bo-nav-menus'] });
      setFeedback({
        type: 'ok',
        text:
          roleForm.role_id > 0
            ? `Role "${saved.role_name}" (role_id: ${saved.role_id}) berhasil diperbarui.`
            : `Role baru "${saved.role_name}" (role_id: ${saved.role_id}) berhasil dibuat!`,
      });
    } catch (err) {
      setFeedback({
        type: 'err',
        text: err instanceof APIError ? err.message : 'Gagal menyimpan role.',
      });
    } finally {
      setRoleSaving(false);
    }
  };

  const handleDeleteRole = async () => {
    if (!activeRole || isCoreRole) return;
    if (!window.confirm(`Hapus role "${activeRole.role_name}" (role_id: ${activeRole.role_id}) beserta matriks akses menunya?`)) {
      return;
    }
    setFeedback(null);
    try {
      await backofficeApi.deleteRole(activeRole.role_id);
      await refetchRoles();
      setSelectedRoleId(0);
      setFeedback({ type: 'ok', text: `Role "${activeRole.role_name}" berhasil dihapus.` });
    } catch (err) {
      setFeedback({ type: 'err', text: err instanceof APIError ? err.message : 'Gagal menghapus role.' });
    }
  };

  const filteredTree = useMemo(() => {
    const q = menuSearch.trim().toLowerCase();
    if (!q) return orderedTree;
    return orderedTree.filter(
      ({ item }) =>
        item.menu_name.toLowerCase().includes(q) ||
        (item.web_route ?? '').toLowerCase().includes(q) ||
        (item.menu_url ?? '').toLowerCase().includes(q),
    );
  }, [orderedTree, menuSearch]);

  const handleSave = async () => {
    if (!selectedRoleId) return;
    setSaving(true);
    setFeedback(null);
    try {
      const payload = menus.map((m) => {
        if (getMenuRoleRestriction(m, selectedRoleId) !== null) {
          return { menu_id: m.menu_id, can_view: false, can_add: false, can_edit: false, can_delete: false };
        }
        const p = perms[m.menu_id] ?? { can_view: false, can_add: false, can_edit: false, can_delete: false };
        return {
          menu_id: m.menu_id,
          can_view: p.can_view || p.can_add || p.can_edit || p.can_delete,
          can_add: p.can_add,
          can_edit: p.can_edit,
          can_delete: p.can_delete,
        };
      });
      await backofficeApi.saveRoleMenuAccess(selectedRoleId, payload, {
        access_mode: portalMode,
        default_landing: defaultLanding,
      });
      setIsDirty(false);
      await refetchRoles();
      if (role && role.role_id === selectedRoleId) {
        useAuthStore.setState({
          role: { ...role, access_mode: portalMode, default_landing: defaultLanding },
        });
      }
      setFeedback({
        type: 'ok',
        text: `Mode akses (${portalMode}) & matriks menu untuk "${activeRole?.role_name ?? selectedRoleId}" berhasil disimpan.`,
      });
      void refetch();
      void queryClient.invalidateQueries({ queryKey: ['bo-nav-menus'] });
    } catch (err) {
      setFeedback({ type: 'err', text: err instanceof APIError ? err.message : 'Gagal menyimpan hak akses.' });
    } finally {
      setSaving(false);
    }
  };

  useFormShortcuts({
    onSave: () => {
      if (!roleModalOpen) void handleSave();
    },
  });

  const isMatrixLockedByCashierMode = portalMode === 'CASHIER_ONLY';

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-extrabold text-slate-900 dark:text-white flex items-center gap-2">
            <ShieldCheck className="h-5 w-5 text-indigo-600 dark:text-indigo-400" />
            Setting Hak Akses &amp; Manajemen Role (frmSettingAkses)
          </h1>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
            Atur apakah role (misal <strong>Supervisor Toko</strong>, <strong>Gudang</strong>, Kasir) mengakses <strong>Backoffice &amp; Kasir POS</strong>, <strong>Backoffice Saja</strong>, atau <strong>Menu Kasir POS Saja</strong>.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <select
            value={selectedRoleId}
            onChange={(e) => setSelectedRoleId(Number(e.target.value))}
            className="rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 dark:text-white px-3.5 py-2 text-xs font-bold min-w-[210px]"
          >
            {manageableRoles.map((r) => (
              <option key={r.role_id} value={r.role_id}>
                {r.role_name} (role_id: {r.role_id})
              </option>
            ))}
          </select>

          <button
            type="button"
            onClick={openCreateRoleModal}
            className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white px-3.5 py-2 text-xs font-bold shadow-sm"
          >
            <Plus className="h-3.5 w-3.5" />
            Buat Role Baru
          </button>

          {activeRole && (
            <button
              type="button"
              onClick={openEditRoleModal}
              className="inline-flex items-center gap-1 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 hover:bg-slate-50 dark:hover:bg-slate-700 px-3 py-2 text-xs font-semibold dark:text-slate-200"
              title="Edit nama, deskripsi, mode akses & izin operasional role ini"
            >
              <Pencil className="h-3.5 w-3.5 text-indigo-500" />
              Edit Role
            </button>
          )}

          {activeRole && !isCoreRole && (
            <button
              type="button"
              onClick={() => void handleDeleteRole()}
              className="inline-flex items-center gap-1 rounded-xl border border-rose-200 dark:border-rose-800 bg-rose-50 dark:bg-rose-950/40 text-rose-700 dark:text-rose-300 hover:bg-rose-100 px-3 py-2 text-xs font-semibold"
              title="Hapus role custom ini"
            >
              <Trash2 className="h-3.5 w-3.5" />
              Hapus
            </button>
          )}

          <ExportButtons
            disabled={orderedTree.length === 0}
            onExportExcel={() => {
              const roleLabel = activeRole?.role_name || `Role ${selectedRoleId}`;
              exportToExcel({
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
              });
            }}
            onExportPdf={() => {
              const roleLabel = activeRole?.role_name || `Role ${selectedRoleId}`;
              exportToPDF({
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
              });
            }}
          />
          <button
            type="button"
            onClick={() => void refetch()}
            className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 text-xs font-semibold dark:text-slate-200"
          >
            <RefreshCw className="h-3.5 w-3.5" />
            Refresh
          </button>
          <button
            type="button"
            disabled={saving || !selectedRoleId}
            onClick={() => void handleSave()}
            className="inline-flex items-center gap-1.5 rounded-xl bg-indigo-600 hover:bg-indigo-700 disabled:opacity-50 text-white px-4 py-2 text-xs font-bold shadow-sm"
          >
            <Save className="h-3.5 w-3.5" />
            {saving ? 'Menyimpan...' : isDirty ? 'Simpan Perubahan* (Ctrl+S)' : 'Simpan Matrix (Ctrl+S)'}
          </button>
        </div>
      </div>

      {/* Portal Access Mode Selector Card (Backoffice & Kasir POS / Backoffice Saja / Menu Kasir POS Saja) */}
      {activeRole && (
        <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 shadow-sm space-y-3.5 text-xs">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-2">
              <span className="font-extrabold text-sm text-slate-900 dark:text-white">{activeRole.role_name}</span>
              <span className="font-mono text-[10px] px-2 py-0.5 rounded-full bg-indigo-100 dark:bg-indigo-950 text-indigo-700 dark:text-indigo-300 font-bold">
                role_id: {activeRole.role_id}
              </span>
              {activeRole.description && (
                <span className="text-[11px] text-slate-500 dark:text-slate-400">{activeRole.description}</span>
              )}
            </div>
            <button
              type="button"
              onClick={openEditRoleModal}
              className="text-[11px] font-bold text-indigo-600 dark:text-indigo-400 hover:underline shrink-0"
            >
              Ubah Izin Operasional POS →
            </button>
          </div>

          {/* 3-Card Segmented Portal Mode Picker */}
          <div className="grid grid-cols-1 md:grid-cols-3 gap-2.5">
            {PORTAL_MODE_OPTIONS.map((opt) => {
              const Icon = opt.icon;
              const selected = portalMode === opt.mode;
              const disabledOpt = isAdminOrDevTarget && opt.mode === 'CASHIER_ONLY';
              return (
                <button
                  key={opt.mode}
                  type="button"
                  disabled={disabledOpt}
                  onClick={() => handleSelectPortalMode(opt.mode)}
                  className={`text-left rounded-xl border p-3 transition flex items-start gap-2.5 ${
                    selected
                      ? 'border-indigo-500 bg-indigo-50/80 dark:bg-indigo-950/50 ring-1 ring-indigo-500'
                      : disabledOpt
                        ? 'border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-800/30 opacity-45 cursor-not-allowed'
                        : 'border-slate-200 dark:border-slate-800 hover:border-indigo-300 dark:hover:border-indigo-700 bg-slate-50/40 dark:bg-slate-800/40'
                  }`}
                >
                  <div
                    className={`mt-0.5 h-8 w-8 rounded-lg flex items-center justify-center shrink-0 ${
                      selected
                        ? 'bg-indigo-600 text-white'
                        : 'bg-slate-200/80 dark:bg-slate-800 text-slate-600 dark:text-slate-300'
                    }`}
                  >
                    <Icon className="h-4 w-4" />
                  </div>
                  <div className="min-w-0 space-y-0.5">
                    <div className="font-extrabold text-slate-900 dark:text-white flex items-center gap-1.5">
                      <span>{opt.title}</span>
                    </div>
                    <p className="text-[11px] text-slate-500 dark:text-slate-400 leading-snug">{opt.subtitle}</p>
                    <div className="text-[10px] font-semibold text-indigo-600 dark:text-indigo-400 pt-0.5">
                      Contoh: {opt.example}
                    </div>
                  </div>
                </button>
              );
            })}
          </div>

          {/* Default Landing Selector when mode === 'BOTH' + 9 Operational Permission Badges */}
          <div className="flex flex-wrap items-center justify-between gap-3 pt-1 border-t border-slate-100 dark:border-slate-800">
            <div className="flex flex-wrap gap-1.5">
              {ROLE_PERMISSION_FIELDS.map((f) => {
                const granted = Boolean(activeRole[f.key]);
                return (
                  <span
                    key={f.key}
                    className={`px-2 py-0.5 rounded-full text-[10px] font-bold border ${
                      granted
                        ? 'bg-emerald-50 dark:bg-emerald-950/50 text-emerald-700 dark:text-emerald-300 border-emerald-200 dark:border-emerald-800'
                        : 'bg-slate-50 dark:bg-slate-800/70 text-slate-400 border-slate-200 dark:border-slate-700 line-through'
                    }`}
                  >
                    {f.label}
                  </span>
                );
              })}
            </div>

            {portalMode === 'BOTH' && (
              <div className="flex items-center gap-2 text-[11px] font-semibold text-slate-600 dark:text-slate-300">
                <span>Saat Login Masuk ke:</span>
                <div className="inline-flex rounded-lg border border-slate-200 dark:border-slate-700 p-0.5 bg-slate-100 dark:bg-slate-800">
                  <button
                    type="button"
                    onClick={() => {
                      setDefaultLanding('POS');
                      setIsDirty(true);
                    }}
                    className={`px-2.5 py-1 rounded-md font-bold transition ${
                      defaultLanding === 'POS'
                        ? 'bg-white dark:bg-slate-900 text-indigo-700 dark:text-indigo-300 shadow-2xs'
                        : 'text-slate-500'
                    }`}
                  >
                    Layar Kasir POS
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setDefaultLanding('BACKOFFICE');
                      setIsDirty(true);
                    }}
                    className={`px-2.5 py-1 rounded-md font-bold transition ${
                      defaultLanding === 'BACKOFFICE'
                        ? 'bg-white dark:bg-slate-900 text-indigo-700 dark:text-indigo-300 shadow-2xs'
                        : 'text-slate-500'
                    }`}
                  >
                    Backoffice
                  </button>
                </div>
              </div>
            )}
          </div>
        </div>
      )}

      {feedback && (
        <div
          className={`rounded-xl px-4 py-2.5 text-xs font-semibold border ${
            feedback.type === 'ok'
              ? 'bg-emerald-50 dark:bg-emerald-950/50 text-emerald-800 dark:text-emerald-300 border-emerald-200 dark:border-emerald-800'
              : 'bg-rose-50 dark:bg-rose-950/50 text-rose-700 dark:text-rose-300 border-rose-200 dark:border-rose-800'
          }`}
        >
          {feedback.text}
        </div>
      )}

      {isMatrixLockedByCashierMode && (
        <div className="rounded-2xl border border-amber-300 dark:border-amber-800 bg-amber-50 dark:bg-amber-950/40 px-4 py-3 text-xs text-amber-900 dark:text-amber-200 flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2 font-semibold">
            <ShoppingCart className="h-4 w-4 text-amber-600 shrink-0" />
            <span>
              Role <strong>{activeRole?.role_name}</strong> saat ini disetel <strong>Menu Kasir POS Saja</strong> — user tidak akan melihat tombol atau halaman Backoffice. Ubah ke <strong>Backoffice &amp; Menu Kasir POS</strong> di atas jika ingin memberi akses menu Backoffice (misal untuk Supervisor Toko).
            </span>
          </div>
          <button
            type="button"
            onClick={() => handleSelectPortalMode('BOTH')}
            className="px-3 py-1.5 rounded-lg bg-amber-600 hover:bg-amber-700 text-white font-bold shrink-0"
          >
            Aktifkan Backoffice &amp; Kasir
          </button>
        </div>
      )}

      {/* Toolbar: Search + Quick Presets + Copy From Role */}
      <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 px-3.5 py-2.5 text-xs shadow-sm">
        <div className="relative min-w-[200px] flex-1 max-w-xs">
          <Search className="h-3.5 w-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
          <input
            value={menuSearch}
            onChange={(e) => setMenuSearch(e.target.value)}
            placeholder="Cari menu / route / form..."
            className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 dark:text-white pl-8 pr-3 py-1.5 text-xs focus:outline-none focus:ring-2 focus:ring-indigo-500"
          />
        </div>
        <div className="flex flex-wrap items-center gap-1.5">
          <button
            type="button"
            disabled={isMatrixLockedByCashierMode}
            onClick={() => applyBulkPreset('view')}
            className="rounded-lg border border-slate-200 dark:border-slate-700 px-2.5 py-1.5 font-semibold hover:bg-slate-100 dark:hover:bg-slate-800 disabled:opacity-40"
          >
            Semua View
          </button>
          <button
            type="button"
            disabled={isMatrixLockedByCashierMode}
            onClick={() => applyBulkPreset('all')}
            className="rounded-lg border border-emerald-200 dark:border-emerald-800 bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-300 px-2.5 py-1.5 font-semibold disabled:opacity-40"
          >
            Buka Semua
          </button>
          <button
            type="button"
            disabled={isMatrixLockedByCashierMode}
            onClick={() => applyBulkPreset('none')}
            className="rounded-lg border border-rose-200 dark:border-rose-800 bg-rose-50 dark:bg-rose-950/40 text-rose-700 dark:text-rose-300 px-2.5 py-1.5 font-semibold disabled:opacity-40"
          >
            Kosongkan
          </button>
          <div className="hidden sm:block h-4 w-px bg-slate-200 dark:bg-slate-700 mx-1" />
          <select
            value={copyFromRoleId}
            disabled={isMatrixLockedByCashierMode}
            onChange={(e) => setCopyFromRoleId(Number(e.target.value))}
            className="rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 dark:text-white px-2.5 py-1.5 text-xs disabled:opacity-40"
          >
            <option value={0}>Salin dari Role...</option>
            {manageableRoles
              .filter((r) => r.role_id !== selectedRoleId)
              .map((r) => (
                <option key={r.role_id} value={r.role_id}>
                  {r.role_name}
                </option>
              ))}
          </select>
          <button
            type="button"
            disabled={isMatrixLockedByCashierMode || !copyFromRoleId || copyFromRoleId === selectedRoleId}
            onClick={() => void handleCopyFromRole()}
            className="inline-flex items-center gap-1 rounded-lg bg-slate-800 dark:bg-slate-700 disabled:opacity-40 text-white px-2.5 py-1.5 font-semibold"
          >
            <Copy className="h-3 w-3" /> Salin
          </button>
        </div>
      </div>

      <div
        className={`rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 shadow-sm overflow-hidden transition ${
          isMatrixLockedByCashierMode ? 'opacity-55 pointer-events-none select-none' : ''
        }`}
      >
        {isLoading ? (
          <LoadingSpinner label="Memuat matriks hak akses menu..." />
        ) : (
          <div className="overflow-x-auto max-h-[65vh] overflow-y-auto">
            <table className="w-full min-w-[680px] text-xs">
              <thead className="sticky top-0 z-10 bg-slate-50 dark:bg-slate-800 text-[11px] uppercase text-slate-500 dark:text-slate-400 border-b border-slate-200 dark:border-slate-700">
                <tr>
                  <th className="py-2.5 pl-4 text-left w-10">
                    <CheckSquare className="h-3.5 w-3.5" />
                  </th>
                  <th className="py-2.5 text-left">Hierarki Menu Backoffice (`t_menu`)</th>
                  <th className="py-2.5 text-left">Route / Form</th>
                  <th className="py-2.5 text-center w-24">View</th>
                  <th className="py-2.5 text-center w-24">Add</th>
                  <th className="py-2.5 text-center w-24">Edit</th>
                  <th className="py-2.5 pr-4 text-center w-24">Delete</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {filteredTree.map(({ item, depth }) => {
                  const restriction = getMenuRoleRestriction(item, selectedRoleId);
                  const isRestrictedRow = restriction !== null;
                  const p = perms[item.menu_id] ?? { can_view: false, can_add: false, can_edit: false, can_delete: false };
                  const anyOn = !isRestrictedRow && (p.can_view || p.can_add || p.can_edit || p.can_delete);
                  const isFolder = depth === 0 && !item.web_route;

                  return (
                    <tr
                      key={item.menu_id}
                      className={
                        isFolder
                          ? 'bg-slate-50/90 dark:bg-slate-800/60 font-bold'
                          : isRestrictedRow
                            ? 'bg-slate-50/40 dark:bg-slate-900/40 opacity-60'
                            : 'hover:bg-slate-50 dark:hover:bg-slate-800/40'
                      }
                    >
                      <td className="py-2 pl-4">
                        <input
                          type="checkbox"
                          disabled={isRestrictedRow}
                          checked={anyOn}
                          onChange={(e) => toggleRowAll(item.menu_id, e.target.checked)}
                          title="Pilih / Hapus semua izin baris & sub-menu"
                          className="rounded border-slate-300 dark:border-slate-600 text-indigo-600 disabled:opacity-40"
                        />
                      </td>
                      <td className="py-2" style={{ paddingLeft: `${depth * 20}px` }}>
                        <div className="flex items-center gap-2 flex-wrap">
                          <span className={isFolder ? 'text-indigo-700 dark:text-indigo-300' : 'text-slate-800 dark:text-slate-100'}>
                            {depth > 0 ? '↳ ' : ''}
                            {item.menu_name}
                          </span>
                          {restriction === 'DEV_ONLY' && (
                            <span className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded bg-purple-100 dark:bg-purple-950 text-purple-700 dark:text-purple-300 text-[9px] font-bold">
                              <Lock className="h-2.5 w-2.5" /> Khusus Dev (99)
                            </span>
                          )}
                          {restriction === 'ADMIN_ONLY' && (
                            <span className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded bg-slate-200 dark:bg-slate-800 text-slate-600 dark:text-slate-400 text-[9px] font-bold">
                              <Lock className="h-2.5 w-2.5" /> Khusus Admin
                            </span>
                          )}
                        </div>
                      </td>
                      <td className="py-2 font-mono text-[11px] text-slate-400">
                        {item.web_route || item.menu_url || '(Grup Induk)'}
                      </td>
                      {(['can_view', 'can_add', 'can_edit', 'can_delete'] as const).map((col) => (
                        <td key={col} className="py-2 text-center">
                          <input
                            type="checkbox"
                            disabled={isRestrictedRow}
                            checked={!isRestrictedRow && p[col]}
                            onChange={(e) => toggleCell(item.menu_id, col, e.target.checked)}
                            className="rounded border-slate-300 dark:border-slate-600 text-indigo-600 disabled:opacity-40"
                          />
                        </td>
                      ))}
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Modal Buat / Edit Role Baru (t_user_role) */}
      {roleModalOpen && (
        <div className="fixed inset-0 z-50 bg-slate-950/75 backdrop-blur-xs flex items-end sm:items-center justify-center p-0 sm:p-4">
          <div className="w-full max-w-2xl rounded-t-3xl sm:rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-2xl overflow-hidden flex flex-col max-h-[94dvh]">
            <div className="px-5 py-4 bg-slate-900 dark:bg-slate-950 text-white flex items-center justify-between gap-2">
              <div className="flex items-center gap-2.5">
                <ShieldCheck className="h-5 w-5 text-emerald-400" />
                <div>
                  <h2 className="text-sm font-bold">
                    {roleForm.role_id > 0 ? `Edit Role #${roleForm.role_id} (${roleForm.role_name})` : 'Buat Role Baru (t_user_role)'}
                  </h2>
                  <p className="text-[11px] text-slate-400">
                    Pilih mode akses (Backoffice &amp; Kasir POS / Backoffice Saja / Kasir Saja) dan izin operasional
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setRoleModalOpen(false)}
                className="p-1.5 rounded-lg hover:bg-slate-800 text-slate-300"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <form onSubmit={handleSaveRole} className="p-5 overflow-y-auto space-y-4 text-xs flex-1 pb-safe">
              {roleForm.role_id === 0 && (
                <div className="space-y-1.5">
                  <div className="text-[11px] font-bold uppercase tracking-wider text-slate-500 flex items-center gap-1">
                    <Sparkles className="h-3.5 w-3.5 text-amber-500" /> Preset Cepat Role
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    {ROLE_TEMPLATES.map((tpl) => {
                      const active = roleForm.menu_preset === tpl.menu_preset && roleForm.role_name === tpl.role_name;
                      return (
                        <button
                          key={tpl.id}
                          type="button"
                          onClick={() => applyRoleTemplate(tpl.id)}
                          className={`px-3 py-1.5 rounded-xl border text-[11px] font-bold transition ${
                            active
                              ? 'bg-indigo-600 text-white border-indigo-600 shadow-xs'
                              : 'bg-slate-50 dark:bg-slate-800 text-slate-700 dark:text-slate-200 border-slate-200 dark:border-slate-700 hover:border-indigo-400'
                          }`}
                        >
                          {tpl.label}
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="font-semibold text-slate-700 dark:text-slate-200">Nama Role (maks. 30 karakter) *</label>
                  <input
                    required
                    maxLength={30}
                    value={roleForm.role_name}
                    onChange={(e) => setRoleForm((f) => ({ ...f, role_name: e.target.value }))}
                    placeholder="Contoh: Supervisor Toko / Gudang / Finance"
                    className="mt-1 w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 dark:text-white px-3 py-2 text-sm font-semibold focus:border-indigo-500 outline-none"
                  />
                </div>
                <div>
                  <label className="font-semibold text-slate-700 dark:text-slate-200">Deskripsi Role</label>
                  <input
                    value={roleForm.description}
                    onChange={(e) => setRoleForm((f) => ({ ...f, description: e.target.value }))}
                    placeholder="Keterangan singkat cakupan tugas role..."
                    className="mt-1 w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 dark:text-white px-3 py-2 text-xs focus:border-indigo-500 outline-none"
                  />
                </div>
              </div>

              {/* Portal Access Mode in Modal */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="font-semibold text-slate-700 dark:text-slate-200">Mode Akses Aplikasi *</label>
                  <select
                    value={roleForm.access_mode}
                    onChange={(e) => {
                      const m = e.target.value as RoleAccessMode;
                      setRoleForm((f) => ({
                        ...f,
                        access_mode: m,
                        default_landing:
                          m === 'BACKOFFICE_ONLY' ? 'BACKOFFICE' : m === 'CASHIER_ONLY' ? 'POS' : f.default_landing,
                      }));
                    }}
                    className="mt-1 w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 dark:text-white px-3 py-2 font-semibold"
                  >
                    <option value="BOTH">Backoffice &amp; Menu Kasir POS (Supervisor / Admin)</option>
                    <option value="BACKOFFICE_ONLY">Khusus Backoffice Saja (Gudang / Finance)</option>
                    {roleForm.role_id !== ROLE_ID_ADMIN && roleForm.role_id !== ROLE_ID_DEVELOPER && (
                      <option value="CASHIER_ONLY">Menu Kasir POS Saja (Kasir / SPG)</option>
                    )}
                  </select>
                </div>

                <div>
                  <label className="font-semibold text-slate-700 dark:text-slate-200">Halaman Awal Saat Login</label>
                  <select
                    disabled={roleForm.access_mode !== 'BOTH'}
                    value={roleForm.default_landing}
                    onChange={(e) => setRoleForm((f) => ({ ...f, default_landing: e.target.value as RoleDefaultLanding }))}
                    className="mt-1 w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 dark:text-white disabled:opacity-60 px-3 py-2 font-semibold"
                  >
                    <option value="POS">Layar Kasir POS (/pos)</option>
                    <option value="BACKOFFICE">Backoffice (/backoffice)</option>
                  </select>
                </div>
              </div>

              {/* 9 Operational Permission Flags */}
              <div>
                <label className="block text-[11px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400 mb-2">
                  Izin Operasional Role (<span className="font-mono">t_user_role</span>)
                </label>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  {ROLE_PERMISSION_FIELDS.map((f) => (
                    <label
                      key={f.key}
                      className="flex items-start justify-between gap-2.5 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-800/40 p-2.5 cursor-pointer hover:border-indigo-400"
                    >
                      <div className="min-w-0">
                        <div className="font-bold text-slate-900 dark:text-white">{f.label}</div>
                        <div className="text-[10px] text-slate-500 dark:text-slate-400 leading-snug">{f.desc}</div>
                      </div>
                      <input
                        type="checkbox"
                        checked={Boolean(roleForm[f.key])}
                        onChange={(e) => setRoleForm((prev) => ({ ...prev, [f.key]: e.target.checked }))}
                        className="mt-0.5 h-4 w-4 rounded border-slate-300 text-indigo-600 shrink-0"
                      />
                    </label>
                  ))}
                </div>
              </div>

              {roleForm.role_id === 0 && roleForm.access_mode !== 'CASHIER_ONLY' && (
                <div className="rounded-xl border border-indigo-200 dark:border-indigo-800/70 bg-indigo-50/60 dark:bg-indigo-950/30 p-3 space-y-2">
                  <div className="font-bold text-indigo-900 dark:text-indigo-200">
                    Inisialisasi Awal Matriks Menu Backoffice (<span className="font-mono">t_role_menu_access</span>)
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                    <div>
                      <label className="block text-[11px] font-semibold text-slate-600 dark:text-slate-300 mb-1">
                        Paket Menu Bawaan
                      </label>
                      <select
                        value={roleForm.menu_preset}
                        disabled={roleForm.clone_menu_from_role_id > 0}
                        onChange={(e) => setRoleForm((f) => ({ ...f, menu_preset: e.target.value }))}
                        className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 dark:text-white px-2.5 py-2 disabled:opacity-50"
                      >
                        <option value="">Kosong (Atur manual di matriks)</option>
                        <option value="supervisor">Paket Menu Supervisor (Master, Promo, Transaksi, Laporan)</option>
                        <option value="gudang">Paket Menu Gudang (Produk, Label, Beli, Opname, Stok)</option>
                        <option value="finance">Paket Menu Finance (Laporan, Profit, Bank, Payment)</option>
                        <option value="kasir">Paket Menu Kasir Minimal</option>
                      </select>
                    </div>
                    <div>
                      <label className="block text-[11px] font-semibold text-slate-600 dark:text-slate-300 mb-1">
                        Atau Salin Persis dari Role
                      </label>
                      <select
                        value={roleForm.clone_menu_from_role_id}
                        onChange={(e) => setRoleForm((f) => ({ ...f, clone_menu_from_role_id: Number(e.target.value) }))}
                        className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 dark:text-white px-2.5 py-2"
                      >
                        <option value={0}>-- Gunakan Paket Menu di Kiri --</option>
                        {manageableRoles.map((r) => (
                          <option key={r.role_id} value={r.role_id}>
                            Salin dari {r.role_name} (role_id: {r.role_id})
                          </option>
                        ))}
                      </select>
                    </div>
                  </div>
                </div>
              )}

              <div className="flex justify-end gap-2 pt-2 border-t border-slate-100 dark:border-slate-800">
                <button
                  type="button"
                  onClick={() => setRoleModalOpen(false)}
                  className="rounded-xl border border-slate-300 dark:border-slate-700 px-4 py-2 font-semibold dark:text-slate-200"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  disabled={roleSaving}
                  className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 text-white px-5 py-2 font-bold shadow-sm"
                >
                  <Save className="h-3.5 w-3.5" />
                  {roleSaving ? 'Menyimpan...' : roleForm.role_id > 0 ? 'Simpan Perubahan Role' : 'Simpan Role Baru'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
