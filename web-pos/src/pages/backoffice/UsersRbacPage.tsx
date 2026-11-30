import { useMemo, useState, type FormEvent } from 'react';
import { Link } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import {
  AlertTriangle,
  ArrowUpRight,
  Check,
  Clock,
  Dices,
  Eye,
  EyeOff,
  KeyRound,
  Layers,
  Lock,
  Mail,
  Pencil,
  Phone,
  Plus,
  RefreshCw,
  Search,
  Shield,
  Sparkles,
  Trash2,
  UserCheck,
  UserPlus,
  Users,
  UserX,
  X,
} from 'lucide-react';
import {
  backofficeApi,
  type BackofficeUserRow,
  type UserScopeInput,
} from '../../lib/backofficeApi';
import { APIError } from '../../lib/api';
import { ROLE_ID_DEVELOPER, isDeveloperRole } from '../../lib/roleAccess';
import { useAuthStore } from '../../store/authStore';
import { useFormShortcuts } from '../../hooks/useFormShortcuts';
import { exportToExcel, exportToPDF } from '../../lib/exportUtils';
import { ExportButtons } from '../../components/common/ExportButtons';

interface DraftScopeRow extends UserScopeInput {
  tenant_name: string;
  entity_name: string;
  branch_name: string;
  outlet_name: string;
  role_name: string;
}

type QuickCardFilter = 'all' | 'active' | 'inactive' | 'pin' | 'incomplete';

function generateRandomPin(): string {
  const arr = new Uint32Array(1);
  if (typeof crypto !== 'undefined' && crypto.getRandomValues) {
    crypto.getRandomValues(arr);
    return String(100000 + (arr[0] % 900000));
  }
  return String(Math.floor(100000 + Math.random() * 900000));
}

function getPasswordStrength(pw: string): { label: string; score: number; color: string } {
  if (!pw) return { label: '', score: 0, color: 'bg-slate-200 dark:bg-slate-700' };
  let score = 0;
  if (pw.length >= 4) score += 1;
  if (pw.length >= 8) score += 1;
  if (/[A-Z]/.test(pw) && /[a-z]/.test(pw)) score += 1;
  if (/\d/.test(pw) || /[^A-Za-z0-9]/.test(pw)) score += 1;
  if (score <= 1) return { label: 'Lemah', score: 1, color: 'bg-rose-500' };
  if (score <= 2) return { label: 'Cukup', score: 2, color: 'bg-amber-500' };
  if (score === 3) return { label: 'Baik', score: 3, color: 'bg-sky-500' };
  return { label: 'Kuat', score: 4, color: 'bg-emerald-500' };
}

function scopeLevelBadgeClass(level: string | null | undefined): string {
  switch ((level ?? 'OUTLET').toUpperCase()) {
    case 'TENANT':
      return 'bg-purple-100 dark:bg-purple-950/70 text-purple-700 dark:text-purple-300';
    case 'ENTITY':
      return 'bg-sky-100 dark:bg-sky-950/70 text-sky-700 dark:text-sky-300';
    case 'BRANCH':
      return 'bg-amber-100 dark:bg-amber-950/70 text-amber-800 dark:text-amber-300';
    default:
      return 'bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300';
  }
}

/**
 * Porting & Optimasi Penuh frmMasterUser.vb ("Manajemen Pengguna — User & Akses Hierarki"):
 * - KPI Summary Cards interaktif (Total, Aktif, Non-Aktif, PIN Aktif, Belum Ada Role/Scope)
 * - Quick Toggle Status Aktif/Non-Aktif & Modal Reset Password/PIN 1-klik (tanpa merusak scope)
 * - Master-Detail responsif (Mobile Cards + Desktop Table) + Full Dark Mode
 * - Form Tambah/Edit dengan Role Utama tersinkron, Validasi Username real-time, Password Strength,
 *   Generator PIN 6 digit, proteksi PIN lama (`clear_pin`), dan Auto-Scope NullMeansAll
 * - Matriks 9 Izin Role (`t_user_role`) lengkap + jumlah user + tautan ke `frmSettingAkses`
 */
export function UsersRbacPage() {
  const authUser = useAuthStore((s) => s.user);
  const authRole = useAuthStore((s) => s.role);
  const callerIsDeveloper = isDeveloperRole(authUser?.role_id ?? authRole?.role_id);

  const [viewMode, setViewMode] = useState<'list' | 'form'>('list');
  const [selectedUser, setSelectedUser] = useState<BackofficeUserRow | null>(null);
  const [feedback, setFeedback] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);
  const [userSearch, setUserSearch] = useState('');
  const [roleFilter, setRoleFilter] = useState<number>(0); // 0 = all, -1 = no role
  const [statusFilter, setStatusFilter] = useState<'all' | 'active' | 'inactive'>('all');
  const [quickFilter, setQuickFilter] = useState<QuickCardFilter>('all');
  const [togglingUserId, setTogglingUserId] = useState<number | null>(null);

  // Quick Reset Credentials Modal State
  const [resetTarget, setResetTarget] = useState<BackofficeUserRow | null>(null);
  const [resetPassword, setResetPassword] = useState('');
  const [resetConfirm, setResetConfirm] = useState('');
  const [resetShowPw, setResetShowPw] = useState(false);
  const [resetPin, setResetPin] = useState('');
  const [resetClearPin, setResetClearPin] = useState(false);
  const [resetting, setResetting] = useState(false);

  // User Form State
  const [editingId, setEditingId] = useState<number>(0);
  const [editingHasPin, setEditingHasPin] = useState(false);
  const [userName, setUserName] = useState('');
  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState('');
  const [phone, setPhone] = useState('');
  const [pinCode, setPinCode] = useState('');
  const [clearPin, setClearPin] = useState(false);
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [active, setActive] = useState(true);
  const [primaryRoleId, setPrimaryRoleId] = useState<number>(0);
  const [draftScopes, setDraftScopes] = useState<DraftScopeRow[]>([]);
  const [saving, setSaving] = useState(false);

  // Cascading NullMeansAll Scope Picker State (0 = SEMUA / NULL)
  const [pickTenantId, setPickTenantId] = useState<number>(0);
  const [pickEntityId, setPickEntityId] = useState<number>(0);
  const [pickBranchId, setPickBranchId] = useState<number>(0);
  const [pickOutletId, setPickOutletId] = useState<number>(0);
  const [pickRoleId, setPickRoleId] = useState<number>(0);

  const {
    data: usersData,
    isFetching: usersFetching,
    refetch: refetchUsers,
  } = useQuery({
    queryKey: ['bo-users'],
    queryFn: backofficeApi.listUsers,
  });

  const { data: rolesData } = useQuery({
    queryKey: ['bo-roles'],
    queryFn: backofficeApi.listRoles,
  });

  const { data: orgData } = useQuery({
    queryKey: ['bo-org-hierarchy'],
    queryFn: backofficeApi.orgHierarchy,
  });

  const { data: selectedScopesData, refetch: refetchSelectedScopes } = useQuery({
    queryKey: ['bo-user-scopes', selectedUser?.user_id],
    queryFn: () => backofficeApi.listUserScopes(selectedUser!.user_id),
    enabled: Boolean(selectedUser?.user_id),
  });

  // README §3: Strictly only Developer (role_id = 99) may see or assign role_id = 99.
  const manageableRoles = useMemo(
    () => (rolesData?.items ?? []).filter((r) => callerIsDeveloper || r.role_id !== ROLE_ID_DEVELOPER),
    [rolesData?.items, callerIsDeveloper],
  );

  const allUsers = usersData?.items ?? [];

  // KPI metrics + user count per role
  const stats = useMemo(() => {
    let activeCount = 0;
    let inactiveCount = 0;
    let pinCount = 0;
    let incompleteCount = 0;
    const roleCounts = new Map<number, number>();

    for (const u of allUsers) {
      if (u.active) activeCount += 1;
      else inactiveCount += 1;
      if (u.has_pin) pinCount += 1;
      if (!u.role_id || u.scope_count === 0) incompleteCount += 1;
      if (u.role_id) {
        roleCounts.set(u.role_id, (roleCounts.get(u.role_id) ?? 0) + 1);
      }
    }
    return {
      total: allUsers.length,
      activeCount,
      inactiveCount,
      pinCount,
      incompleteCount,
      roleCounts,
    };
  }, [allUsers]);

  const filteredUsers = useMemo(() => {
    const q = userSearch.trim().toLowerCase();
    return allUsers.filter((u) => {
      if (quickFilter === 'pin' && !u.has_pin) return false;
      if (quickFilter === 'incomplete' && u.role_id && u.scope_count > 0) return false;
      if (roleFilter === -1 && u.role_id) return false;
      if (roleFilter > 0 && u.role_id !== roleFilter) return false;
      if (statusFilter === 'active' && !u.active) return false;
      if (statusFilter === 'inactive' && u.active) return false;
      if (!q) return true;
      return (
        u.user_name.toLowerCase().includes(q) ||
        (u.full_name ?? '').toLowerCase().includes(q) ||
        (u.email ?? '').toLowerCase().includes(q) ||
        (u.phone ?? '').toLowerCase().includes(q) ||
        (u.role_name ?? '').toLowerCase().includes(q) ||
        (u.scope_summary ?? '').toLowerCase().includes(q)
      );
    });
  }, [allUsers, userSearch, roleFilter, statusFilter, quickFilter]);

  const applyQuickCard = (card: QuickCardFilter) => {
    setQuickFilter(card);
    if (card === 'all') {
      setStatusFilter('all');
      setRoleFilter(0);
    } else if (card === 'active') {
      setStatusFilter('active');
      setRoleFilter(0);
    } else if (card === 'inactive') {
      setStatusFilter('inactive');
      setRoleFilter(0);
    } else if (card === 'pin' || card === 'incomplete') {
      setStatusFilter('all');
      setRoleFilter(0);
    }
  };

  const hasActiveFilters =
    Boolean(userSearch.trim()) || roleFilter !== 0 || statusFilter !== 'all' || quickFilter !== 'all';

  const resetAllFilters = () => {
    setUserSearch('');
    setRoleFilter(0);
    setStatusFilter('all');
    setQuickFilter('all');
  };

  const filteredEntities = useMemo(
    () => (orgData?.entities ?? []).filter((e) => e.tenant_id === pickTenantId),
    [orgData?.entities, pickTenantId],
  );
  const filteredBranches = useMemo(
    () => (orgData?.branches ?? []).filter((b) => b.entity_id === pickEntityId),
    [orgData?.branches, pickEntityId],
  );
  const filteredOutlets = useMemo(
    () => (orgData?.outlets ?? []).filter((o) => o.branch_id === pickBranchId),
    [orgData?.outlets, pickBranchId],
  );

  // Real-time username validation for new users
  const usernameIssue = useMemo(() => {
    if (editingId > 0 || !userName) return '';
    if (/\s/.test(userName)) return 'Username tidak boleh mengandung spasi.';
    if (allUsers.some((u) => u.user_name.toLowerCase() === userName.trim().toLowerCase())) {
      return `Username "${userName.trim()}" sudah dipakai user lain.`;
    }
    return '';
  }, [editingId, userName, allUsers]);

  const pwStrength = useMemo(() => getPasswordStrength(password), [password]);
  const resetPwStrength = useMemo(() => getPasswordStrength(resetPassword), [resetPassword]);

  const derivedScopeLevel = useMemo(() => {
    if (draftScopes.length === 0) return 'OUTLET';
    const s0 = draftScopes[0];
    if (!s0.entity_id) return 'TENANT';
    if (!s0.branch_id) return 'ENTITY';
    if (!s0.outlet_id) return 'BRANCH';
    return 'OUTLET';
  }, [draftScopes]);

  const openNewUser = () => {
    const defaultRole = manageableRoles.find((r) => r.role_id !== ROLE_ID_DEVELOPER)?.role_id ?? manageableRoles[0]?.role_id ?? 0;
    setFeedback(null);
    setEditingId(0);
    setEditingHasPin(false);
    setUserName('');
    setFullName('');
    setEmail('');
    setPhone('');
    setPinCode('');
    setClearPin(false);
    setPassword('');
    setConfirmPassword('');
    setShowPassword(false);
    setActive(true);
    setPrimaryRoleId(defaultRole);
    setDraftScopes([]);
    setPickTenantId(orgData?.tenants[0]?.tenant_id ?? 0);
    setPickEntityId(0);
    setPickBranchId(0);
    setPickOutletId(0);
    setPickRoleId(defaultRole);
    setViewMode('form');
  };

  useFormShortcuts({
    onAdd: viewMode === 'list' && !resetTarget ? openNewUser : undefined,
    onEdit:
      viewMode === 'list' &&
      !resetTarget &&
      selectedUser &&
      (callerIsDeveloper || selectedUser.role_id !== ROLE_ID_DEVELOPER)
        ? () => void openEditUser(selectedUser)
        : undefined,
    onCancel: resetTarget
      ? () => setResetTarget(null)
      : viewMode === 'form'
        ? () => setViewMode('list')
        : undefined,
  });

  const openEditUser = async (u: BackofficeUserRow) => {
    const defaultRole =
      u.role_id ??
      manageableRoles.find((r) => r.role_id !== ROLE_ID_DEVELOPER)?.role_id ??
      manageableRoles[0]?.role_id ??
      0;
    setFeedback(null);
    setEditingId(u.user_id);
    setEditingHasPin(u.has_pin);
    setUserName(u.user_name);
    setFullName(u.full_name ?? u.user_name);
    setEmail(u.email ?? '');
    setPhone(u.phone ?? '');
    setPinCode('');
    setClearPin(false);
    setPassword('');
    setConfirmPassword('');
    setShowPassword(false);
    setActive(u.active);
    setPrimaryRoleId(defaultRole);
    setPickTenantId(orgData?.tenants[0]?.tenant_id ?? 0);
    setPickEntityId(0);
    setPickBranchId(0);
    setPickOutletId(0);
    setPickRoleId(defaultRole);

    try {
      const scRes = await backofficeApi.listUserScopes(u.user_id);
      setDraftScopes(
        (scRes.items ?? []).map((s) => ({
          tenant_id: s.tenant_id ?? 0,
          tenant_name: s.tenant_name,
          entity_id: s.entity_id,
          entity_name: s.entity_name,
          branch_id: s.branch_id,
          branch_name: s.branch_name,
          outlet_id: s.outlet_id,
          outlet_name: s.outlet_name,
          role_id: s.role_id ?? 0,
          role_name: s.role_name,
        })),
      );
    } catch {
      setDraftScopes([]);
    }
    setViewMode('form');
  };

  const handleAddScope = (useTenantWideDefault = false) => {
    const tenantId = useTenantWideDefault ? orgData?.tenants[0]?.tenant_id ?? pickTenantId : pickTenantId;
    const roleId = useTenantWideDefault ? primaryRoleId || pickRoleId : pickRoleId || primaryRoleId;
    if (!tenantId) {
      setFeedback({ type: 'err', text: 'Pilih Tenant (Holding) terlebih dahulu.' });
      return;
    }
    if (!roleId) {
      setFeedback({ type: 'err', text: 'Pilih Role / Jabatan terlebih dahulu.' });
      return;
    }

    const tenant = orgData?.tenants.find((t) => t.tenant_id === tenantId);
    const entity = !useTenantWideDefault && pickEntityId > 0 ? filteredEntities.find((e) => e.entity_id === pickEntityId) : null;
    const branch =
      !useTenantWideDefault && pickEntityId > 0 && pickBranchId > 0
        ? filteredBranches.find((b) => b.branch_id === pickBranchId)
        : null;
    const outlet =
      !useTenantWideDefault && pickEntityId > 0 && pickBranchId > 0 && pickOutletId > 0
        ? filteredOutlets.find((o) => o.outlet_id === pickOutletId)
        : null;
    const role = manageableRoles.find((r) => r.role_id === roleId);

    const nextRow: DraftScopeRow = {
      tenant_id: tenantId,
      tenant_name: tenant?.tenant_name ?? `#${tenantId}`,
      entity_id: entity ? entity.entity_id : null,
      entity_name: entity ? entity.entity_name : '- SEMUA ENTITY -',
      branch_id: branch ? branch.branch_id : null,
      branch_name: branch ? branch.branch_name : '- SEMUA BRANCH -',
      outlet_id: outlet ? outlet.outlet_id : null,
      outlet_name: outlet ? outlet.outlet_name : '- SEMUA OUTLET -',
      role_id: roleId,
      role_name: role?.role_name ?? `#${roleId}`,
    };

    const isDup = draftScopes.some(
      (r) =>
        r.tenant_id === nextRow.tenant_id &&
        r.entity_id === nextRow.entity_id &&
        r.branch_id === nextRow.branch_id &&
        r.outlet_id === nextRow.outlet_id &&
        r.role_id === nextRow.role_id,
    );
    if (isDup) {
      setFeedback({ type: 'err', text: 'Scope wilayah dan jabatan tersebut sudah ada di daftar.' });
      return;
    }

    setFeedback(null);
    setDraftScopes((prev) => [...prev, nextRow]);
    if (!primaryRoleId) setPrimaryRoleId(roleId);
  };

  const handleSave = async (e: FormEvent) => {
    e.preventDefault();
    setFeedback(null);

    if (usernameIssue) {
      setFeedback({ type: 'err', text: usernameIssue });
      return;
    }
    if (editingId === 0 && !password) {
      setFeedback({ type: 'err', text: 'Password wajib diisi untuk user baru.' });
      return;
    }
    if (password && password.length < 4) {
      setFeedback({ type: 'err', text: 'Password minimal 4 karakter.' });
      return;
    }
    if (password && password !== confirmPassword) {
      setFeedback({ type: 'err', text: 'Konfirmasi password tidak sama.' });
      return;
    }
    if (!clearPin && pinCode && pinCode.length !== 6) {
      setFeedback({ type: 'err', text: 'PIN harus tepat 6 angka (atau kosongkan).' });
      return;
    }

    setSaving(true);
    try {
      const effectiveRoleId = draftScopes[0]?.role_id || primaryRoleId || pickRoleId || null;
      await backofficeApi.upsertUser({
        user_id: editingId,
        user_name: userName.trim(),
        full_name: fullName.trim(),
        email: email.trim(),
        phone: phone.trim(),
        password: password || undefined,
        pin_code: clearPin ? '' : pinCode.trim(),
        clear_pin: clearPin,
        role_id: effectiveRoleId,
        active,
        replace_scopes: true,
        scopes: draftScopes.map((s) => ({
          tenant_id: s.tenant_id,
          entity_id: s.entity_id,
          branch_id: s.branch_id,
          outlet_id: s.outlet_id,
          role_id: s.role_id,
        })),
      });
      setFeedback({
        type: 'ok',
        text: `Data user "${userName.trim()}" dan ${draftScopes.length} scope hierarki berhasil disimpan.`,
      });
      setViewMode('list');
      void refetchUsers();
      void refetchSelectedScopes();
    } catch (err) {
      setFeedback({ type: 'err', text: err instanceof APIError ? err.message : 'Gagal menyimpan user.' });
    } finally {
      setSaving(false);
    }
  };

  const handleToggleStatus = async (u: BackofficeUserRow) => {
    if (u.user_name.toLowerCase() === 'admin' && u.active) {
      setFeedback({ type: 'err', text: 'User ADMIN tidak boleh dinonaktifkan.' });
      return;
    }
    if (authUser?.user_id === u.user_id && u.active) {
      setFeedback({ type: 'err', text: 'Tidak dapat menonaktifkan akun Anda sendiri yang sedang login.' });
      return;
    }
    setTogglingUserId(u.user_id);
    setFeedback(null);
    try {
      const nextActive = !u.active;
      await backofficeApi.setUserStatus(u.user_id, nextActive);
      setFeedback({
        type: 'ok',
        text: `User "${u.user_name}" berhasil ${nextActive ? 'diaktifkan' : 'dinonaktifkan'}.`,
      });
      void refetchUsers();
    } catch (err) {
      setFeedback({
        type: 'err',
        text: err instanceof APIError ? err.message : 'Gagal mengubah status user.',
      });
    } finally {
      setTogglingUserId(null);
    }
  };

  const openResetModal = (u: BackofficeUserRow) => {
    setFeedback(null);
    setResetTarget(u);
    setResetPassword('');
    setResetConfirm('');
    setResetShowPw(false);
    setResetPin('');
    setResetClearPin(false);
  };

  const handleResetCredentials = async (e: FormEvent) => {
    e.preventDefault();
    if (!resetTarget) return;
    if (!resetPassword && !resetPin && !resetClearPin) {
      setFeedback({ type: 'err', text: 'Isi password baru, PIN 6 digit baru, atau centang Hapus PIN.' });
      return;
    }
    if (resetPassword && resetPassword.length < 4) {
      setFeedback({ type: 'err', text: 'Password baru minimal 4 karakter.' });
      return;
    }
    if (resetPassword && resetPassword !== resetConfirm) {
      setFeedback({ type: 'err', text: 'Konfirmasi password baru tidak sama.' });
      return;
    }
    if (!resetClearPin && resetPin && resetPin.length !== 6) {
      setFeedback({ type: 'err', text: 'PIN baru harus tepat 6 digit angka.' });
      return;
    }

    setResetting(true);
    setFeedback(null);
    try {
      await backofficeApi.resetUserCredentials(resetTarget.user_id, {
        password: resetPassword || undefined,
        pin_code: resetClearPin ? undefined : resetPin || undefined,
        clear_pin: resetClearPin,
      });
      setFeedback({
        type: 'ok',
        text: `Kredensial "${resetTarget.user_name}" berhasil diperbarui.`,
      });
      setResetTarget(null);
      void refetchUsers();
    } catch (err) {
      setFeedback({
        type: 'err',
        text: err instanceof APIError ? err.message : 'Gagal mereset kredensial user.',
      });
    } finally {
      setResetting(false);
    }
  };

  const handleDeleteUser = async (u: BackofficeUserRow) => {
    if (u.user_name.toLowerCase() === 'admin') {
      setFeedback({ type: 'err', text: 'User ADMIN tidak boleh dihapus!' });
      return;
    }
    if (authUser?.user_id === u.user_id) {
      setFeedback({ type: 'err', text: 'Akun yang sedang login tidak boleh dihapus!' });
      return;
    }
    if (!window.confirm(`Hapus permanen user "${u.user_name}" beserta seluruh akses scope-nya?`)) return;

    setFeedback(null);
    try {
      await backofficeApi.deleteUser(u.user_id);
      if (selectedUser?.user_id === u.user_id) setSelectedUser(null);
      setFeedback({ type: 'ok', text: `User "${u.user_name}" berhasil dihapus.` });
      void refetchUsers();
    } catch (err) {
      setFeedback({ type: 'err', text: err instanceof APIError ? err.message : 'Gagal menghapus user.' });
    }
  };

  const exportRows = useMemo(
    () =>
      filteredUsers.map((u) => ({
        user_id: u.user_id,
        user_name: u.user_name,
        full_name: u.full_name || '-',
        role_name: u.role_name || '-',
        user_scope_level: u.user_scope_level || 'OUTLET',
        scope_summary: u.scope_summary || (u.scope_count > 0 ? `${u.scope_count} scope` : 'Belum diatur'),
        pin_status: u.has_pin ? 'Aktif' : 'Tidak',
        email: u.email || '-',
        phone: u.phone || '-',
        status_aktif: u.active ? 'Aktif' : 'Non-Aktif',
        last_login: u.last_login || '-',
      })),
    [filteredUsers],
  );

  const exportColumns = [
    { key: 'user_id', header: 'ID' },
    { key: 'user_name', header: 'Username' },
    { key: 'full_name', header: 'Nama Lengkap' },
    { key: 'role_name', header: 'Role' },
    { key: 'user_scope_level', header: 'Level Scope' },
    { key: 'scope_summary', header: 'Wilayah Kerja' },
    { key: 'pin_status', header: 'PIN' },
    { key: 'email', header: 'Email' },
    { key: 'phone', header: 'Telepon' },
    { key: 'status_aktif', header: 'Status' },
    { key: 'last_login', header: 'Login Terakhir' },
  ];

  const isEditingProtectedActive =
    editingId > 0 &&
    (userName.toLowerCase() === 'admin' || authUser?.user_id === editingId);

  return (
    <div className="space-y-5">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl sm:text-2xl font-bold text-slate-900 dark:text-white">
            Manajemen Pengguna (frmMasterUser)
          </h1>
          <p className="text-xs sm:text-sm text-slate-500 dark:text-slate-400">
            Kelola akun user, PIN 6 digit aman, role RBAC, dan akses hierarki multi-scope (Tenant → Entity → Branch → Outlet).
          </p>
        </div>

        {viewMode === 'list' ? (
          <div className="flex flex-wrap items-center gap-2">
            <Link
              to="/backoffice/role-access"
              className="px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 hover:bg-slate-50 dark:hover:bg-slate-800 text-xs font-semibold text-slate-700 dark:text-slate-200 inline-flex items-center gap-1.5"
            >
              <Shield className="h-3.5 w-3.5 text-indigo-600 dark:text-indigo-400" />
              Kelola Role
              <ArrowUpRight className="h-3 w-3 opacity-60" />
            </Link>
            <button
              type="button"
              onClick={() => void refetchUsers()}
              disabled={usersFetching}
              title="Muat ulang daftar user"
              className="p-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 hover:bg-slate-50 dark:hover:bg-slate-800 text-slate-600 dark:text-slate-300"
            >
              <RefreshCw className={`h-4 w-4 ${usersFetching ? 'animate-spin' : ''}`} />
            </button>
            <ExportButtons
              onExportExcel={() =>
                exportToExcel({
                  title: 'Daftar Pengguna & RBAC (t_user)',
                  fileName: 'manajemen-pengguna',
                  rows: exportRows,
                  columns: exportColumns,
                })
              }
              onExportPdf={() =>
                exportToPDF({
                  title: 'Daftar Pengguna & RBAC (t_user)',
                  fileName: 'manajemen-pengguna',
                  rows: exportRows,
                  columns: exportColumns,
                })
              }
              disabled={exportRows.length === 0}
            />
            <button
              type="button"
              onClick={openNewUser}
              className="px-4 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-bold flex items-center gap-1.5 shadow-sm"
            >
              <UserPlus className="h-4 w-4" />
              User Baru
            </button>
          </div>
        ) : (
          <button
            type="button"
            onClick={() => setViewMode('list')}
            className="px-4 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 hover:bg-slate-50 dark:hover:bg-slate-800 text-xs font-semibold text-slate-700 dark:text-slate-200"
          >
            ← Kembali ke Daftar User
          </button>
        )}
      </div>

      {feedback && (
        <div
          className={`rounded-xl px-4 py-2.5 text-xs font-semibold flex items-center justify-between gap-2 ${
            feedback.type === 'ok'
              ? 'bg-emerald-50 dark:bg-emerald-950/50 text-emerald-800 dark:text-emerald-200 border border-emerald-200 dark:border-emerald-800'
              : 'bg-rose-50 dark:bg-rose-950/50 text-rose-700 dark:text-rose-200 border border-rose-200 dark:border-rose-800'
          }`}
        >
          <span>{feedback.text}</span>
          <button type="button" onClick={() => setFeedback(null)} className="opacity-60 hover:opacity-100">
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      )}

      {viewMode === 'form' ? (
        <form onSubmit={handleSave} className="space-y-5">
          {/* Section 1: User Identity, Primary Role & Security */}
          <div className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-5 sm:p-6 shadow-sm space-y-4 text-xs">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="font-bold text-sm text-slate-900 dark:text-white">
                {editingId > 0 ? `Edit User #${editingId} (${userName})` : 'Data Pengguna Baru'}
              </h2>
              <span className={`px-2.5 py-0.5 rounded-full font-mono text-[10px] font-bold ${scopeLevelBadgeClass(derivedScopeLevel)}`}>
                Level Akses: {derivedScopeLevel}
              </span>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
              <div>
                <label className="font-semibold text-slate-600 dark:text-slate-300">Username *</label>
                <input
                  required
                  disabled={editingId > 0}
                  maxLength={30}
                  value={userName}
                  onChange={(e) => setUserName(e.target.value.replace(/\s+/g, ''))}
                  placeholder="gudang01 / kasir01"
                  className={`mt-1 w-full rounded-xl border px-3 py-2 bg-white dark:bg-slate-800 dark:text-white disabled:bg-slate-100 dark:disabled:bg-slate-800/60 ${
                    usernameIssue ? 'border-rose-400 focus:ring-rose-500' : 'border-slate-300 dark:border-slate-700'
                  }`}
                />
                {usernameIssue && (
                  <p className="mt-1 text-[11px] font-medium text-rose-600 dark:text-rose-400">{usernameIssue}</p>
                )}
              </div>

              <div>
                <label className="font-semibold text-slate-600 dark:text-slate-300">Nama Lengkap *</label>
                <input
                  required
                  maxLength={50}
                  value={fullName}
                  onChange={(e) => setFullName(e.target.value)}
                  placeholder="Nama Lengkap Pengguna"
                  className="mt-1 w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 dark:text-white px-3 py-2"
                />
              </div>

              <div>
                <label className="font-semibold text-slate-600 dark:text-slate-300">Role Utama *</label>
                <select
                  required
                  value={primaryRoleId}
                  onChange={(e) => {
                    const nextRole = Number(e.target.value);
                    setPrimaryRoleId(nextRole);
                    setPickRoleId(nextRole);
                  }}
                  className="mt-1 w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 dark:text-white px-3 py-2"
                >
                  <option value={0}>-- Pilih Role Utama --</option>
                  {manageableRoles.map((r) => (
                    <option key={r.role_id} value={r.role_id}>
                      {r.role_name} (#{r.role_id})
                    </option>
                  ))}
                </select>
                <p className="mt-1 text-[10px] text-slate-400 dark:text-slate-500">
                  Otomatis diselaraskan dengan jabatan pada Scope pertama.
                </p>
              </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
              <div>
                <label className="font-semibold text-slate-600 dark:text-slate-300">Email</label>
                <input
                  type="email"
                  maxLength={50}
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="user@toko.id"
                  className="mt-1 w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 dark:text-white px-3 py-2"
                />
              </div>
              <div>
                <label className="font-semibold text-slate-600 dark:text-slate-300">Telepon</label>
                <input
                  maxLength={15}
                  value={phone}
                  onChange={(e) => setPhone(e.target.value)}
                  placeholder="0812..."
                  className="mt-1 w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 dark:text-white px-3 py-2"
                />
              </div>
              <div>
                <div className="flex items-center justify-between">
                  <label className="font-semibold text-slate-600 dark:text-slate-300">
                    PIN Login Cepat (6 Angka)
                  </label>
                  <button
                    type="button"
                    disabled={clearPin}
                    onClick={() => {
                      setClearPin(false);
                      setPinCode(generateRandomPin());
                    }}
                    className="inline-flex items-center gap-1 text-[10px] font-bold text-indigo-600 dark:text-indigo-400 hover:underline disabled:opacity-40"
                  >
                    <Dices className="h-3 w-3" /> Acak PIN
                  </button>
                </div>
                <input
                  maxLength={6}
                  disabled={clearPin}
                  inputMode="numeric"
                  value={pinCode}
                  onChange={(e) => setPinCode(e.target.value.replace(/\D/g, '').slice(0, 6))}
                  placeholder={editingHasPin ? '•••••• (kosong = pertahankan PIN lama)' : '123456 (opsional)'}
                  className="mt-1 w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 dark:text-white disabled:bg-slate-100 dark:disabled:bg-slate-800/50 px-3 py-2 font-mono tracking-widest"
                />
                {editingId > 0 && editingHasPin && (
                  <label className="mt-1.5 inline-flex items-center gap-1.5 text-[11px] font-medium text-rose-600 dark:text-rose-400 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={clearPin}
                      onChange={(e) => {
                        setClearPin(e.target.checked);
                        if (e.target.checked) setPinCode('');
                      }}
                      className="rounded border-rose-300 text-rose-600"
                    />
                    Hapus PIN tersimpan saat ini
                  </label>
                )}
              </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div>
                <label className="font-semibold text-slate-600 dark:text-slate-300">
                  Password {editingId === 0 ? '*' : '(kosongkan jika tidak ubah)'}
                </label>
                <div className="relative mt-1">
                  <input
                    required={editingId === 0}
                    type={showPassword ? 'text' : 'password'}
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="Minimal 4 karakter"
                    className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 dark:text-white px-3 py-2 pr-9"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword((v) => !v)}
                    className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700 dark:hover:text-slate-200"
                  >
                    {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                  </button>
                </div>
                {password && (
                  <div className="mt-1.5 flex items-center gap-2">
                    <div className="flex-1 grid grid-cols-4 gap-1 h-1.5">
                      {[1, 2, 3, 4].map((step) => (
                        <div
                          key={step}
                          className={`rounded-full ${
                            step <= pwStrength.score ? pwStrength.color : 'bg-slate-200 dark:bg-slate-700'
                          }`}
                        />
                      ))}
                    </div>
                    <span className="text-[10px] font-bold text-slate-500 dark:text-slate-400">
                      {pwStrength.label}
                    </span>
                  </div>
                )}
              </div>

              <div>
                <label className="font-semibold text-slate-600 dark:text-slate-300">Konfirmasi Password</label>
                <input
                  type={showPassword ? 'text' : 'password'}
                  value={confirmPassword}
                  onChange={(e) => setConfirmPassword(e.target.value)}
                  placeholder="Ulangi password"
                  className="mt-1 w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 dark:text-white px-3 py-2"
                />
                {confirmPassword && password !== confirmPassword && (
                  <p className="mt-1 text-[11px] font-medium text-rose-600 dark:text-rose-400">
                    Konfirmasi password belum cocok.
                  </p>
                )}
              </div>
            </div>

            <div className="pt-1 flex flex-wrap items-center justify-between gap-2">
              <label className="inline-flex items-center gap-2 font-semibold text-slate-700 dark:text-slate-200 cursor-pointer">
                <input
                  type="checkbox"
                  checked={active}
                  disabled={isEditingProtectedActive}
                  onChange={(e) => setActive(e.target.checked)}
                  className="rounded border-slate-300 text-indigo-600 disabled:opacity-50"
                />
                Status User Aktif
                {isEditingProtectedActive && (
                  <span className="text-[10px] font-normal text-slate-400">
                    (akun admin / akun sendiri tidak boleh dinonaktifkan)
                  </span>
                )}
              </label>
            </div>
          </div>

          {/* Section 2: Cascading NullMeansAll Scope Builder (frmMasterUser.vb Region 3) */}
          <div className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-5 sm:p-6 shadow-sm space-y-4 text-xs">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h2 className="font-bold text-sm text-slate-900 dark:text-white flex items-center gap-2">
                  <Layers className="h-4 w-4 text-indigo-600 dark:text-indigo-400" />
                  Akses Hierarki Wilayah Kerja (`t_user_scope` — NullMeansAll)
                </h2>
                <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
                  Biarkan &quot;- SEMUA ... -&quot; (NULL) untuk memberi akses penuh ke seluruh cabang/outlet di bawah level tersebut.
                </p>
              </div>
              {draftScopes.length === 0 && (orgData?.tenants?.length ?? 0) > 0 && (primaryRoleId > 0 || pickRoleId > 0) && (
                <button
                  type="button"
                  onClick={() => handleAddScope(true)}
                  className="px-3 py-1.5 rounded-lg bg-indigo-50 dark:bg-indigo-950/60 hover:bg-indigo-100 dark:hover:bg-indigo-900/60 text-indigo-700 dark:text-indigo-300 border border-indigo-200 dark:border-indigo-800 text-[11px] font-bold inline-flex items-center gap-1.5"
                >
                  <Sparkles className="h-3.5 w-3.5" />
                  Auto-Tambah Scope Global Tenant
                </button>
              )}
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-6 gap-2.5 items-end bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700 rounded-xl p-3.5">
              <div>
                <label className="font-semibold text-slate-600 dark:text-slate-300">1. Tenant (Holding)</label>
                <select
                  value={pickTenantId}
                  onChange={(e) => {
                    setPickTenantId(Number(e.target.value));
                    setPickEntityId(0);
                    setPickBranchId(0);
                    setPickOutletId(0);
                  }}
                  className="mt-1 w-full rounded-lg border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-900 dark:text-white px-2.5 py-2"
                >
                  <option value={0}>-- Pilih Tenant --</option>
                  {(orgData?.tenants ?? []).map((t) => (
                    <option key={t.tenant_id} value={t.tenant_id}>
                      {t.tenant_name}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="font-semibold text-slate-600 dark:text-slate-300">2. Entity (Anak)</label>
                <select
                  disabled={!pickTenantId}
                  value={pickEntityId}
                  onChange={(e) => {
                    setPickEntityId(Number(e.target.value));
                    setPickBranchId(0);
                    setPickOutletId(0);
                  }}
                  className="mt-1 w-full rounded-lg border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-900 dark:text-white disabled:bg-slate-100 dark:disabled:bg-slate-800 px-2.5 py-2"
                >
                  <option value={0}>- SEMUA ENTITY -</option>
                  {filteredEntities.map((ent) => (
                    <option key={ent.entity_id} value={ent.entity_id}>
                      {ent.entity_name}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="font-semibold text-slate-600 dark:text-slate-300">3. Branch (Cucu)</label>
                <select
                  disabled={pickEntityId === 0}
                  value={pickBranchId}
                  onChange={(e) => {
                    setPickBranchId(Number(e.target.value));
                    setPickOutletId(0);
                  }}
                  className="mt-1 w-full rounded-lg border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-900 dark:text-white disabled:bg-slate-100 dark:disabled:bg-slate-800 px-2.5 py-2"
                >
                  <option value={0}>- SEMUA BRANCH -</option>
                  {filteredBranches.map((br) => (
                    <option key={br.branch_id} value={br.branch_id}>
                      {br.branch_name}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="font-semibold text-slate-600 dark:text-slate-300">4. Outlet (Cicit)</label>
                <select
                  disabled={pickBranchId === 0}
                  value={pickOutletId}
                  onChange={(e) => setPickOutletId(Number(e.target.value))}
                  className="mt-1 w-full rounded-lg border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-900 dark:text-white disabled:bg-slate-100 dark:disabled:bg-slate-800 px-2.5 py-2"
                >
                  <option value={0}>- SEMUA OUTLET -</option>
                  {filteredOutlets.map((o) => (
                    <option key={o.outlet_id} value={o.outlet_id}>
                      {o.outlet_name}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="font-semibold text-slate-600 dark:text-slate-300">5. Role / Jabatan</label>
                <select
                  value={pickRoleId}
                  onChange={(e) => setPickRoleId(Number(e.target.value))}
                  className="mt-1 w-full rounded-lg border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-900 dark:text-white px-2.5 py-2"
                >
                  <option value={0}>-- Pilih Role --</option>
                  {manageableRoles.map((r) => (
                    <option key={r.role_id} value={r.role_id}>
                      {r.role_name} (#{r.role_id})
                    </option>
                  ))}
                </select>
              </div>

              <button
                type="button"
                onClick={() => handleAddScope(false)}
                className="rounded-lg bg-slate-900 dark:bg-indigo-600 hover:bg-slate-800 dark:hover:bg-indigo-700 text-white py-2 px-3 font-bold flex items-center justify-center gap-1"
              >
                <Plus className="h-3.5 w-3.5" /> Tambah Scope
              </button>
            </div>

            {/* Draft Scopes Table */}
            <div className="rounded-xl border border-slate-200 dark:border-slate-700 overflow-x-auto">
              <table className="w-full text-xs">
                <thead className="bg-slate-50 dark:bg-slate-800/80 text-[11px] uppercase text-slate-500 dark:text-slate-400 border-b border-slate-200 dark:border-slate-700">
                  <tr>
                    <th className="py-2 pl-4 text-left">Tenant (Holding)</th>
                    <th className="py-2 text-left">Entity (Anak)</th>
                    <th className="py-2 text-left">Branch (Cucu)</th>
                    <th className="py-2 text-left">Outlet (Cicit)</th>
                    <th className="py-2 text-left">Jabatan</th>
                    <th className="py-2 pr-4 text-right">Hapus</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                  {draftScopes.length === 0 ? (
                    <tr>
                      <td colSpan={6} className="py-5 text-center text-slate-400 dark:text-slate-500">
                        Belum ada scope ditambahkan. Pilih Tenant &amp; Role lalu klik &quot;Tambah Scope&quot; atau &quot;Auto-Tambah Scope Global Tenant&quot;.
                      </td>
                    </tr>
                  ) : (
                    draftScopes.map((sc, idx) => (
                      <tr key={`${sc.tenant_id}-${sc.entity_id}-${sc.branch_id}-${sc.outlet_id}-${sc.role_id}-${idx}`}>
                        <td className="py-2 pl-4 font-semibold text-slate-900 dark:text-white">{sc.tenant_name}</td>
                        <td className="py-2 text-slate-700 dark:text-slate-300">{sc.entity_name}</td>
                        <td className="py-2 text-slate-700 dark:text-slate-300">{sc.branch_name}</td>
                        <td className="py-2 text-slate-700 dark:text-slate-300">{sc.outlet_name}</td>
                        <td className="py-2 font-semibold text-indigo-700 dark:text-indigo-400">{sc.role_name}</td>
                        <td className="py-2 pr-4 text-right">
                          <button
                            type="button"
                            onClick={() => setDraftScopes((prev) => prev.filter((_, i) => i !== idx))}
                            className="p-1 rounded hover:bg-rose-100 dark:hover:bg-rose-950 text-rose-600 dark:text-rose-400"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>

            <div className="flex justify-end gap-2.5 pt-2">
              <button
                type="button"
                onClick={() => setViewMode('list')}
                className="px-4 py-2.5 rounded-xl border border-slate-300 dark:border-slate-700 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800"
              >
                Batal
              </button>
              <button
                type="submit"
                disabled={saving || Boolean(usernameIssue)}
                className="px-6 py-2.5 rounded-xl bg-indigo-600 hover:bg-indigo-700 disabled:opacity-50 text-white text-xs font-bold shadow-sm"
              >
                {saving ? 'Menyimpan Atomik...' : 'Simpan User & Scope'}
              </button>
            </div>
          </div>
        </form>
      ) : (
        <>
          {/* KPI Summary Strip (Clickable Quick Filters) */}
          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-3">
            <button
              type="button"
              onClick={() => applyQuickCard('all')}
              className={`text-left rounded-2xl p-3.5 border transition shadow-sm ${
                quickFilter === 'all' && statusFilter === 'all' && roleFilter === 0
                  ? 'bg-indigo-50/80 dark:bg-indigo-950/40 border-indigo-300 dark:border-indigo-700'
                  : 'bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-800 hover:border-slate-300 dark:hover:border-slate-700'
              }`}
            >
              <div className="flex items-center justify-between text-[11px] font-semibold text-slate-500 dark:text-slate-400">
                <span>Total Pengguna</span>
                <Users className="h-4 w-4 text-indigo-500" />
              </div>
              <div className="mt-1 text-2xl font-extrabold text-slate-900 dark:text-white">{stats.total}</div>
            </button>

            <button
              type="button"
              onClick={() => applyQuickCard('active')}
              className={`text-left rounded-2xl p-3.5 border transition shadow-sm ${
                quickFilter === 'active'
                  ? 'bg-emerald-50/80 dark:bg-emerald-950/40 border-emerald-300 dark:border-emerald-700'
                  : 'bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-800 hover:border-slate-300 dark:hover:border-slate-700'
              }`}
            >
              <div className="flex items-center justify-between text-[11px] font-semibold text-slate-500 dark:text-slate-400">
                <span>User Aktif</span>
                <UserCheck className="h-4 w-4 text-emerald-500" />
              </div>
              <div className="mt-1 text-2xl font-extrabold text-emerald-700 dark:text-emerald-400">
                {stats.activeCount}
              </div>
            </button>

            <button
              type="button"
              onClick={() => applyQuickCard('inactive')}
              className={`text-left rounded-2xl p-3.5 border transition shadow-sm ${
                quickFilter === 'inactive'
                  ? 'bg-slate-100 dark:bg-slate-800 border-slate-400 dark:border-slate-600'
                  : 'bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-800 hover:border-slate-300 dark:hover:border-slate-700'
              }`}
            >
              <div className="flex items-center justify-between text-[11px] font-semibold text-slate-500 dark:text-slate-400">
                <span>Non-Aktif</span>
                <UserX className="h-4 w-4 text-slate-400" />
              </div>
              <div className="mt-1 text-2xl font-extrabold text-slate-700 dark:text-slate-300">
                {stats.inactiveCount}
              </div>
            </button>

            <button
              type="button"
              onClick={() => applyQuickCard('pin')}
              className={`text-left rounded-2xl p-3.5 border transition shadow-sm ${
                quickFilter === 'pin'
                  ? 'bg-sky-50/80 dark:bg-sky-950/40 border-sky-300 dark:border-sky-700'
                  : 'bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-800 hover:border-slate-300 dark:hover:border-slate-700'
              }`}
            >
              <div className="flex items-center justify-between text-[11px] font-semibold text-slate-500 dark:text-slate-400">
                <span>PIN Login Aktif</span>
                <KeyRound className="h-4 w-4 text-sky-500" />
              </div>
              <div className="mt-1 text-2xl font-extrabold text-sky-700 dark:text-sky-400">{stats.pinCount}</div>
            </button>

            <button
              type="button"
              onClick={() => applyQuickCard('incomplete')}
              className={`col-span-2 sm:col-span-1 text-left rounded-2xl p-3.5 border transition shadow-sm ${
                quickFilter === 'incomplete'
                  ? 'bg-amber-50/90 dark:bg-amber-950/40 border-amber-300 dark:border-amber-700'
                  : 'bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-800 hover:border-slate-300 dark:hover:border-slate-700'
              }`}
            >
              <div className="flex items-center justify-between text-[11px] font-semibold text-slate-500 dark:text-slate-400">
                <span>Belum Lengkap</span>
                <AlertTriangle className="h-4 w-4 text-amber-500" />
              </div>
              <div className="mt-1 flex items-baseline gap-1.5">
                <span className="text-2xl font-extrabold text-amber-700 dark:text-amber-400">
                  {stats.incompleteCount}
                </span>
                <span className="text-[10px] text-slate-400">tanpa role/scope</span>
              </div>
            </button>
          </div>

          {/* Filter & Search Bar */}
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 px-4 py-3 shadow-sm text-xs">
            <div className="flex flex-wrap items-center gap-2 flex-1">
              <div className="relative min-w-[200px] flex-1 max-w-sm">
                <Search className="h-3.5 w-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
                <input
                  value={userSearch}
                  onChange={(e) => setUserSearch(e.target.value)}
                  placeholder="Cari username, nama, role, wilayah, email..."
                  className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 dark:text-white pl-8 pr-7 py-1.5 text-xs focus:outline-none focus:ring-2 focus:ring-indigo-500"
                />
                {userSearch && (
                  <button
                    type="button"
                    onClick={() => setUserSearch('')}
                    className="absolute right-2 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700 dark:hover:text-slate-200"
                  >
                    <X className="h-3.5 w-3.5" />
                  </button>
                )}
              </div>
              <select
                value={roleFilter}
                onChange={(e) => setRoleFilter(Number(e.target.value))}
                className="rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 dark:text-white px-2.5 py-1.5 text-xs"
              >
                <option value={0}>Semua Role</option>
                <option value={-1}>Belum Ada Role</option>
                {manageableRoles.map((r) => (
                  <option key={r.role_id} value={r.role_id}>
                    {r.role_name}
                  </option>
                ))}
              </select>
              <select
                value={statusFilter}
                onChange={(e) => {
                  const val = e.target.value as 'all' | 'active' | 'inactive';
                  setStatusFilter(val);
                  if (quickFilter === 'active' || quickFilter === 'inactive') setQuickFilter('all');
                }}
                className="rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 dark:text-white px-2.5 py-1.5 text-xs"
              >
                <option value="all">Semua Status</option>
                <option value="active">Aktif</option>
                <option value="inactive">Non-Aktif</option>
              </select>
              {hasActiveFilters && (
                <button
                  type="button"
                  onClick={resetAllFilters}
                  className="px-2.5 py-1.5 rounded-lg bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-600 dark:text-slate-300 font-semibold"
                >
                  Reset Filter
                </button>
              )}
            </div>
            <div className="flex items-center gap-2 text-[11px] font-semibold text-slate-500 dark:text-slate-400">
              <span>
                Tampil: <strong className="text-slate-900 dark:text-white">{filteredUsers.length}</strong> /{' '}
                {usersData?.count ?? 0}
              </span>
            </div>
          </div>

          {/* Master Grid (Mobile Cards + Desktop Table) */}
          <div className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-sm overflow-hidden">
            <div className="px-4 py-3 bg-slate-50 dark:bg-slate-800/80 border-b border-slate-200 dark:border-slate-800 text-xs font-bold text-slate-600 dark:text-slate-300 flex flex-wrap items-center justify-between gap-2">
              <span>
                DAFTAR PENGGUNA ({filteredUsers.length}) — Klik baris untuk melihat detail scope wilayah kerja
              </span>
              <span className="text-[10px] font-medium text-slate-400">
                Shortcut: <kbd className="px-1.5 py-0.5 rounded bg-white dark:bg-slate-700 border border-slate-200 dark:border-slate-600">F2</kbd> User Baru
              </span>
            </div>

            {/* Mobile Card List */}
            <div className="md:hidden divide-y divide-slate-100 dark:divide-slate-800">
              {filteredUsers.length === 0 ? (
                <div className="py-8 text-center text-xs text-slate-400">
                  Tidak ada pengguna yang cocok dengan filter.
                </div>
              ) : (
                filteredUsers.map((u) => {
                  const isSel = selectedUser?.user_id === u.user_id;
                  const isProtectedDev = !callerIsDeveloper && u.role_id === ROLE_ID_DEVELOPER;
                  const isSelf = authUser?.user_id === u.user_id;
                  const isAdminAccount = u.user_name.toLowerCase() === 'admin';
                  return (
                    <div
                      key={u.user_id}
                      onClick={() => setSelectedUser(u)}
                      className={`p-4 space-y-2.5 cursor-pointer transition ${
                        isSel ? 'bg-indigo-50/70 dark:bg-indigo-950/40' : ''
                      }`}
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div>
                          <div className="flex items-center gap-1.5 flex-wrap">
                            <span className="font-mono text-[10px] text-slate-400">#{u.user_id}</span>
                            <span className="font-bold text-sm text-slate-900 dark:text-white">{u.user_name}</span>
                            {isSelf && (
                              <span className="px-1.5 py-0.5 rounded bg-indigo-100 dark:bg-indigo-950 text-indigo-700 dark:text-indigo-300 text-[10px] font-bold">
                                Anda
                              </span>
                            )}
                          </div>
                          <div className="text-xs text-slate-600 dark:text-slate-300">{u.full_name || '—'}</div>
                        </div>
                        <button
                          type="button"
                          disabled={isProtectedDev || isSelf || (isAdminAccount && u.active) || togglingUserId === u.user_id}
                          onClick={(e) => {
                            e.stopPropagation();
                            void handleToggleStatus(u);
                          }}
                          className={`px-2.5 py-1 rounded-full text-[10px] font-bold disabled:opacity-60 ${
                            u.active
                              ? 'bg-emerald-100 dark:bg-emerald-950 text-emerald-800 dark:text-emerald-300'
                              : 'bg-slate-200 dark:bg-slate-800 text-slate-600 dark:text-slate-400'
                          }`}
                        >
                          {togglingUserId === u.user_id ? '...' : u.active ? 'Aktif' : 'Non-Aktif'}
                        </button>
                      </div>

                      <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
                        <span className="px-2 py-0.5 rounded-md bg-slate-100 dark:bg-slate-800 font-semibold text-slate-700 dark:text-slate-200">
                          {u.role_name || 'Belum Ada Role'}
                        </span>
                        <span className={`px-2 py-0.5 rounded-md font-mono text-[10px] font-bold ${scopeLevelBadgeClass(u.user_scope_level)}`}>
                          {u.user_scope_level || 'OUTLET'}
                        </span>
                        <span className="px-2 py-0.5 rounded-md bg-slate-50 dark:bg-slate-800/80 text-slate-600 dark:text-slate-300">
                          {u.scope_count > 0 ? `${u.scope_count} scope` : '0 scope'}
                        </span>
                        {u.has_pin && (
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-indigo-100 dark:bg-indigo-950 text-indigo-700 dark:text-indigo-300 font-semibold">
                            <KeyRound className="h-3 w-3" /> PIN
                          </span>
                        )}
                      </div>

                      {!isProtectedDev && (
                        <div className="flex items-center justify-end gap-1.5 pt-1" onClick={(e) => e.stopPropagation()}>
                          <button
                            type="button"
                            onClick={() => openResetModal(u)}
                            className="px-2.5 py-1.5 rounded-lg bg-amber-50 dark:bg-amber-950/50 text-amber-700 dark:text-amber-300 text-[11px] font-semibold inline-flex items-center gap-1"
                          >
                            <Lock className="h-3 w-3" /> Reset
                          </button>
                          <button
                            type="button"
                            onClick={() => void openEditUser(u)}
                            className="px-2.5 py-1.5 rounded-lg bg-indigo-50 dark:bg-indigo-950/50 text-indigo-700 dark:text-indigo-300 text-[11px] font-semibold inline-flex items-center gap-1"
                          >
                            <Pencil className="h-3 w-3" /> Edit
                          </button>
                          {!isAdminAccount && !isSelf && (
                            <button
                              type="button"
                              onClick={() => void handleDeleteUser(u)}
                              className="p-1.5 rounded-lg bg-rose-50 dark:bg-rose-950/50 text-rose-600 dark:text-rose-400"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </button>
                          )}
                        </div>
                      )}
                    </div>
                  );
                })
              )}
            </div>

            {/* Desktop Table */}
            <div className="hidden md:block overflow-x-auto">
              <table className="w-full text-xs">
                <thead className="bg-slate-50/70 dark:bg-slate-800/60 text-[11px] uppercase text-slate-500 dark:text-slate-400 border-b border-slate-200 dark:border-slate-800">
                  <tr>
                    <th className="py-2.5 pl-4 text-left">ID</th>
                    <th className="py-2.5 text-left">Pengguna</th>
                    <th className="py-2.5 text-left">Role &amp; Level</th>
                    <th className="py-2.5 text-left">Wilayah Kerja (Scope)</th>
                    <th className="py-2.5 text-center">PIN</th>
                    <th className="py-2.5 text-center">Status</th>
                    <th className="py-2.5 pr-4 text-right">Aksi</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                  {filteredUsers.length === 0 ? (
                    <tr>
                      <td colSpan={7} className="py-8 text-center text-slate-400 dark:text-slate-500">
                        Tidak ada pengguna yang cocok dengan filter pencarian.
                      </td>
                    </tr>
                  ) : (
                    filteredUsers.map((u) => {
                      const isSel = selectedUser?.user_id === u.user_id;
                      const isProtectedDev = !callerIsDeveloper && u.role_id === ROLE_ID_DEVELOPER;
                      const isSelf = authUser?.user_id === u.user_id;
                      const isAdminAccount = u.user_name.toLowerCase() === 'admin';

                      return (
                        <tr
                          key={u.user_id}
                          onClick={() => setSelectedUser(u)}
                          className={`cursor-pointer transition ${
                            isSel
                              ? 'bg-indigo-50/80 dark:bg-indigo-950/50'
                              : 'hover:bg-slate-50 dark:hover:bg-slate-800/40'
                          }`}
                        >
                          <td className="py-2.5 pl-4 font-mono text-slate-500 dark:text-slate-400">{u.user_id}</td>
                          <td className="py-2.5">
                            <div className="flex items-center gap-1.5">
                              <span className="font-bold text-slate-900 dark:text-white">{u.user_name}</span>
                              {isSelf && (
                                <span className="px-1.5 py-0.5 rounded bg-indigo-100 dark:bg-indigo-950 text-indigo-700 dark:text-indigo-300 text-[10px] font-bold">
                                  Anda
                                </span>
                              )}
                              {u.is_login && (
                                <span
                                  title="Sedang aktif login"
                                  className="h-2 w-2 rounded-full bg-emerald-500 inline-block"
                                />
                              )}
                            </div>
                            <div className="text-[11px] text-slate-600 dark:text-slate-300">{u.full_name || '—'}</div>
                            {(u.email || u.phone || u.last_login) && (
                              <div className="mt-0.5 flex flex-wrap items-center gap-2 text-[10px] text-slate-400">
                                {u.email && (
                                  <span className="inline-flex items-center gap-0.5">
                                    <Mail className="h-2.5 w-2.5" /> {u.email}
                                  </span>
                                )}
                                {u.phone && (
                                  <span className="inline-flex items-center gap-0.5">
                                    <Phone className="h-2.5 w-2.5" /> {u.phone}
                                  </span>
                                )}
                                {u.last_login && (
                                  <span className="inline-flex items-center gap-0.5">
                                    <Clock className="h-2.5 w-2.5" /> {u.last_login}
                                  </span>
                                )}
                              </div>
                            )}
                          </td>
                          <td className="py-2.5">
                            <div className="font-semibold text-slate-800 dark:text-slate-200">
                              {u.role_id ? (
                                u.role_name
                              ) : (
                                <span className="text-amber-600 dark:text-amber-400 italic">Belum ada role</span>
                              )}
                            </div>
                            <span
                              className={`mt-0.5 inline-block px-1.5 py-0.5 rounded font-mono text-[10px] font-bold ${scopeLevelBadgeClass(
                                u.user_scope_level,
                              )}`}
                            >
                              {u.user_scope_level || 'OUTLET'}
                            </span>
                          </td>
                          <td className="py-2.5 max-w-[220px]">
                            {u.scope_count > 0 ? (
                              <div>
                                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-indigo-50 dark:bg-indigo-950/60 text-indigo-700 dark:text-indigo-300 font-semibold text-[10px]">
                                  <Layers className="h-2.5 w-2.5" /> {u.scope_count} scope
                                </span>
                                {u.scope_summary && (
                                  <div className="mt-0.5 text-[11px] text-slate-500 dark:text-slate-400 truncate" title={u.scope_summary}>
                                    {u.scope_summary}
                                  </div>
                                )}
                              </div>
                            ) : (
                              <span className="text-[11px] text-amber-600 dark:text-amber-400 font-medium">
                                Belum diatur
                              </span>
                            )}
                          </td>
                          <td className="py-2.5 text-center">
                            {u.has_pin ? (
                              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-indigo-100 dark:bg-indigo-950 text-indigo-700 dark:text-indigo-300 font-semibold">
                                <KeyRound className="h-3 w-3" /> Aktif
                              </span>
                            ) : (
                              <span className="text-slate-300 dark:text-slate-600">—</span>
                            )}
                          </td>
                          <td className="py-2.5 text-center" onClick={(e) => e.stopPropagation()}>
                            <button
                              type="button"
                              disabled={isProtectedDev || isSelf || (isAdminAccount && u.active) || togglingUserId === u.user_id}
                              onClick={() => void handleToggleStatus(u)}
                              title={
                                isProtectedDev
                                  ? 'User Developer dilindungi'
                                  : isSelf || (isAdminAccount && u.active)
                                    ? 'Akun ini tidak dapat dinonaktifkan'
                                    : u.active
                                      ? 'Klik untuk nonaktifkan user'
                                      : 'Klik untuk aktifkan user'
                              }
                              className={`px-2.5 py-0.5 rounded-full font-bold transition disabled:cursor-not-allowed disabled:opacity-70 ${
                                u.active
                                  ? 'bg-emerald-100 hover:bg-emerald-200 dark:bg-emerald-950 dark:hover:bg-emerald-900 text-emerald-800 dark:text-emerald-300'
                                  : 'bg-slate-200 hover:bg-slate-300 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-600 dark:text-slate-400'
                              }`}
                            >
                              {togglingUserId === u.user_id ? '...' : u.active ? 'Aktif' : 'Non-Aktif'}
                            </button>
                          </td>
                          <td className="py-2.5 pr-4 text-right" onClick={(e) => e.stopPropagation()}>
                            {isProtectedDev ? (
                              <span className="text-[10px] font-semibold text-purple-600 dark:text-purple-300 px-2 py-0.5 rounded bg-purple-50 dark:bg-purple-950/60">
                                Dilindungi (99)
                              </span>
                            ) : (
                              <div className="inline-flex items-center gap-1">
                                <button
                                  type="button"
                                  onClick={() => openResetModal(u)}
                                  title="Reset Password / PIN 6 Digit"
                                  className="p-1.5 rounded-lg hover:bg-amber-100 dark:hover:bg-amber-950 text-amber-700 dark:text-amber-400"
                                >
                                  <Lock className="h-3.5 w-3.5" />
                                </button>
                                <button
                                  type="button"
                                  onClick={() => void openEditUser(u)}
                                  title="Edit User & Scope"
                                  className="p-1.5 rounded-lg hover:bg-indigo-100 dark:hover:bg-indigo-950 text-indigo-700 dark:text-indigo-400"
                                >
                                  <Pencil className="h-3.5 w-3.5" />
                                </button>
                                {!isAdminAccount && !isSelf && (
                                  <button
                                    type="button"
                                    onClick={() => void handleDeleteUser(u)}
                                    title="Hapus User"
                                    className="p-1.5 rounded-lg hover:bg-rose-100 dark:hover:bg-rose-950 text-rose-600 dark:text-rose-400"
                                  >
                                    <Trash2 className="h-3.5 w-3.5" />
                                  </button>
                                )}
                              </div>
                            )}
                          </td>
                        </tr>
                      );
                    })
                  )}
                </tbody>
              </table>
            </div>
          </div>

          {/* Detail Grid (t_user_scope) */}
          <div className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-sm overflow-hidden">
            <div className="px-4 py-3 bg-slate-50 dark:bg-slate-800/80 border-b border-slate-200 dark:border-slate-800 text-xs font-bold text-slate-600 dark:text-slate-300 flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Layers className="h-4 w-4 text-indigo-600 dark:text-indigo-400" />
                <span>
                  DETAIL WILAYAH KERJA (SCOPE){' '}
                  {selectedUser ? `— ${selectedUser.user_name}` : '(Pilih user di tabel atas)'}
                </span>
              </div>
              {selectedUser && (callerIsDeveloper || selectedUser.role_id !== ROLE_ID_DEVELOPER) && (
                <button
                  type="button"
                  onClick={() => void openEditUser(selectedUser)}
                  className="px-2.5 py-1 rounded-lg bg-indigo-50 dark:bg-indigo-950/60 hover:bg-indigo-100 dark:hover:bg-indigo-900 text-indigo-700 dark:text-indigo-300 text-[11px] font-bold inline-flex items-center gap-1"
                >
                  <Pencil className="h-3 w-3" /> Kelola Scope User Ini
                </button>
              )}
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-xs">
                <thead className="bg-slate-50/60 dark:bg-slate-800/50 text-[11px] uppercase text-slate-500 dark:text-slate-400 border-b border-slate-200 dark:border-slate-800">
                  <tr>
                    <th className="py-2 pl-4 text-left">Tenant</th>
                    <th className="py-2 text-left">Entity</th>
                    <th className="py-2 text-left">Branch</th>
                    <th className="py-2 text-left">Outlet</th>
                    <th className="py-2 pr-4 text-left">Role / Jabatan</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                  {!selectedUser ? (
                    <tr>
                      <td colSpan={5} className="py-5 text-center text-slate-400 dark:text-slate-500">
                        Klik salah satu baris user untuk melihat cakupan akses hierarkinya.
                      </td>
                    </tr>
                  ) : (selectedScopesData?.items ?? []).length === 0 ? (
                    <tr>
                      <td colSpan={5} className="py-5 text-center text-slate-400 dark:text-slate-500">
                        User ini belum memiliki baris di `t_user_scope` (klik &quot;Kelola Scope User Ini&quot; untuk menambahkan).
                      </td>
                    </tr>
                  ) : (
                    selectedScopesData?.items.map((s) => (
                      <tr key={s.scope_id}>
                        <td className="py-2 pl-4 font-semibold text-slate-900 dark:text-white">{s.tenant_name}</td>
                        <td className="py-2 text-slate-700 dark:text-slate-300">{s.entity_name}</td>
                        <td className="py-2 text-slate-700 dark:text-slate-300">{s.branch_name}</td>
                        <td className="py-2 text-slate-700 dark:text-slate-300">{s.outlet_name}</td>
                        <td className="py-2 pr-4 font-semibold text-indigo-700 dark:text-indigo-400">{s.role_name}</td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>

          {/* Role RBAC Matrix (All 9 Permissions + User Count + Link to frmSettingAkses) */}
          <div className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-sm overflow-hidden">
            <div className="px-4 py-3 bg-slate-50 dark:bg-slate-800/80 border-b border-slate-200 dark:border-slate-800 text-xs font-bold text-slate-600 dark:text-slate-300 flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Shield className="h-4 w-4 text-indigo-600 dark:text-indigo-400" />
                <span>MATRIKS HAK AKSES ROLE (`t_user_role`)</span>
              </div>
              <Link
                to="/backoffice/role-access"
                className="text-[11px] font-bold text-indigo-600 dark:text-indigo-400 hover:underline inline-flex items-center gap-1"
              >
                Buat / Edit Role &amp; Matriks Menu (frmSettingAkses)
                <ArrowUpRight className="h-3.5 w-3.5" />
              </Link>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-xs">
                <thead className="bg-slate-50/60 dark:bg-slate-800/50 text-[11px] uppercase text-slate-500 dark:text-slate-400 border-b border-slate-200 dark:border-slate-800">
                  <tr>
                    <th className="py-2.5 pl-4 text-left">Role</th>
                    <th className="py-2.5 text-center">User</th>
                    <th className="py-2.5 text-center">Void</th>
                    <th className="py-2.5 text-center">Edit Tx</th>
                    <th className="py-2.5 text-center">Diskon</th>
                    <th className="py-2.5 text-center">Refund</th>
                    <th className="py-2.5 text-center">Inventori</th>
                    <th className="py-2.5 text-center">Users</th>
                    <th className="py-2.5 text-center">Laporan</th>
                    <th className="py-2.5 text-center">Override</th>
                    <th className="py-2.5 text-center pr-4">Member</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                  {manageableRoles.map((r) => (
                    <tr key={r.role_id} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/30">
                      <td className="py-2.5 pl-4">
                        <div className="font-bold text-slate-900 dark:text-white">
                          #{r.role_id} {r.role_name}
                        </div>
                        {r.description && (
                          <div className="text-[10px] text-slate-400 dark:text-slate-500">{r.description}</div>
                        )}
                      </td>
                      <td className="py-2.5 text-center">
                        <span className="px-2 py-0.5 rounded-full bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 font-bold text-[10px]">
                          {stats.roleCounts.get(r.role_id) ?? 0}
                        </span>
                      </td>
                      {[
                        r.can_cancel_transaction,
                        r.can_edit_transaction,
                        r.can_give_discount,
                        r.can_issue_refund,
                        r.can_manage_inventory,
                        r.can_manage_users,
                        r.can_view_reports,
                        r.can_override_price,
                        r.can_process_membership,
                      ].map((flag, i) => (
                        <td key={i} className="py-2.5 text-center">
                          {flag ? (
                            <Check className="h-4 w-4 text-emerald-600 dark:text-emerald-400 mx-auto" />
                          ) : (
                            <X className="h-4 w-4 text-slate-300 dark:text-slate-600 mx-auto" />
                          )}
                        </td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </>
      )}

      {/* Quick Reset Password / PIN Modal */}
      {resetTarget && (
        <div className="fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-xs flex items-center justify-center p-4">
          <form
            onSubmit={handleResetCredentials}
            className="w-full max-w-md rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 shadow-2xl overflow-hidden text-xs"
          >
            <div className="px-5 py-4 bg-slate-50 dark:bg-slate-800/80 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Lock className="h-4 w-4 text-amber-600 dark:text-amber-400" />
                <div>
                  <h3 className="font-bold text-sm text-slate-900 dark:text-white">Reset Kredensial Cepat</h3>
                  <p className="text-[11px] text-slate-500 dark:text-slate-400">
                    User: <strong>{resetTarget.user_name}</strong> ({resetTarget.full_name || '-'})
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setResetTarget(null)}
                className="p-1 rounded-lg hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-500"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="p-5 space-y-4">
              <div>
                <label className="font-semibold text-slate-600 dark:text-slate-300">
                  Password Baru (opsional — kosongkan jika tidak ubah)
                </label>
                <div className="relative mt-1">
                  <input
                    type={resetShowPw ? 'text' : 'password'}
                    value={resetPassword}
                    onChange={(e) => setResetPassword(e.target.value)}
                    placeholder="Minimal 4 karakter"
                    className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 dark:text-white px-3 py-2 pr-9"
                  />
                  <button
                    type="button"
                    onClick={() => setResetShowPw((v) => !v)}
                    className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700 dark:hover:text-slate-200"
                  >
                    {resetShowPw ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                  </button>
                </div>
                {resetPassword && (
                  <div className="mt-1.5 flex items-center gap-2">
                    <div className="flex-1 grid grid-cols-4 gap-1 h-1.5">
                      {[1, 2, 3, 4].map((step) => (
                        <div
                          key={step}
                          className={`rounded-full ${
                            step <= resetPwStrength.score ? resetPwStrength.color : 'bg-slate-200 dark:bg-slate-700'
                          }`}
                        />
                      ))}
                    </div>
                    <span className="text-[10px] font-bold text-slate-500">{resetPwStrength.label}</span>
                  </div>
                )}
              </div>

              {resetPassword && (
                <div>
                  <label className="font-semibold text-slate-600 dark:text-slate-300">Konfirmasi Password Baru</label>
                  <input
                    type={resetShowPw ? 'text' : 'password'}
                    value={resetConfirm}
                    onChange={(e) => setResetConfirm(e.target.value)}
                    placeholder="Ulangi password baru"
                    className="mt-1 w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 dark:text-white px-3 py-2"
                  />
                </div>
              )}

              <div className="pt-1 border-t border-slate-100 dark:border-slate-800">
                <div className="flex items-center justify-between">
                  <label className="font-semibold text-slate-600 dark:text-slate-300">
                    PIN 6 Digit Baru (opsional)
                  </label>
                  <button
                    type="button"
                    disabled={resetClearPin}
                    onClick={() => {
                      setResetClearPin(false);
                      setResetPin(generateRandomPin());
                    }}
                    className="inline-flex items-center gap-1 text-[10px] font-bold text-indigo-600 dark:text-indigo-400 hover:underline disabled:opacity-40"
                  >
                    <Dices className="h-3 w-3" /> Acak PIN
                  </button>
                </div>
                <input
                  maxLength={6}
                  disabled={resetClearPin}
                  inputMode="numeric"
                  value={resetPin}
                  onChange={(e) => setResetPin(e.target.value.replace(/\D/g, '').slice(0, 6))}
                  placeholder={resetTarget.has_pin ? 'PIN saat ini aktif — isi 6 digit untuk ganti' : 'Isi 6 digit angka'}
                  className="mt-1 w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 dark:text-white disabled:bg-slate-100 dark:disabled:bg-slate-800/50 px-3 py-2 font-mono tracking-widest"
                />
                {resetTarget.has_pin && (
                  <label className="mt-2 inline-flex items-center gap-1.5 text-[11px] font-medium text-rose-600 dark:text-rose-400 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={resetClearPin}
                      onChange={(e) => {
                        setResetClearPin(e.target.checked);
                        if (e.target.checked) setResetPin('');
                      }}
                      className="rounded border-rose-300 text-rose-600"
                    />
                    Hapus PIN tersimpan saat ini
                  </label>
                )}
              </div>
            </div>

            <div className="px-5 py-3.5 bg-slate-50 dark:bg-slate-800/60 border-t border-slate-200 dark:border-slate-800 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setResetTarget(null)}
                className="px-4 py-2 rounded-xl border border-slate-300 dark:border-slate-700 font-semibold text-slate-700 dark:text-slate-200"
              >
                Batal
              </button>
              <button
                type="submit"
                disabled={resetting}
                className="px-4 py-2 rounded-xl bg-amber-600 hover:bg-amber-700 disabled:opacity-50 text-white font-bold shadow-sm"
              >
                {resetting ? 'Menyimpan...' : 'Simpan Kredensial'}
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
