import { useEffect, useMemo, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { ArrowUpRight, RefreshCw, Shield, UserPlus, X } from 'lucide-react';
import { backofficeApi, type BackofficeUserRow } from '../../lib/backofficeApi';
import { APIError } from '../../lib/api';
import { ROLE_ID_DEVELOPER, isDeveloperRole } from '../../lib/roleAccess';
import { useAuthStore } from '../../store/authStore';
import { useFormShortcuts } from '../../hooks/useFormShortcuts';
import { exportToExcel, exportToPDF } from '../../lib/exportUtils';
import { ExportButtons } from '../../components/common/ExportButtons';
import type { DraftScopeRow, QuickCardFilter, UserKpiStats } from '../../components/backoffice/users/usersRbacHelpers';
import { UsersMasterGrid } from '../../components/backoffice/users/UsersMasterGrid';
import { UserDetailAndRolesSection } from '../../components/backoffice/users/UserDetailAndRolesSection';
import { UserFormSection } from '../../components/backoffice/users/UserFormSection';
import { ResetCredentialsModal } from '../../components/backoffice/users/ResetCredentialsModal';
import { DeviceSessionsPanel } from '../../components/backoffice/users/DeviceSessionsPanel';

const EXPORT_COLUMNS = [
  { key: 'user_id', header: 'ID' },
  { key: 'user_name', header: 'Username' },
  { key: 'full_name', header: 'Nama Lengkap' },
  { key: 'user_type', header: 'Jenis Akun' },
  { key: 'employee_nik', header: 'NIK / SPV' },
  { key: 'valid_until', header: 'Berlaku S/D' },
  { key: 'role_name', header: 'Role' },
  { key: 'user_scope_level', header: 'Level Scope' },
  { key: 'scope_summary', header: 'Wilayah Kerja' },
  { key: 'pin_status', header: 'PIN' },
  { key: 'email', header: 'Email' },
  { key: 'phone', header: 'Telepon' },
  { key: 'status_aktif', header: 'Status' },
  { key: 'last_login', header: 'Login Terakhir' },
];

export function UsersRbacPage() {
  const authUser = useAuthStore((s) => s.user);
  const authRole = useAuthStore((s) => s.role);
  const callerIsDeveloper = isDeveloperRole(authUser?.role_id ?? authRole?.role_id);

  const [searchParams, setSearchParams] = useSearchParams();
  const [viewMode, setViewModeState] = useState<'list' | 'form' | 'sessions'>(() =>
    searchParams.get('tab') === 'sessions' ? 'sessions' : 'list',
  );

  useEffect(() => {
    const tab = searchParams.get('tab');
    if (tab === 'sessions') {
      setViewModeState('sessions');
    } else if (viewMode === 'sessions') {
      setViewModeState('list');
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [searchParams]);

  const setViewMode = (next: 'list' | 'form' | 'sessions') => {
    setViewModeState(next);
    if (next === 'sessions') {
      setSearchParams({ tab: 'sessions' }, { replace: true });
    } else if (searchParams.has('tab')) {
      setSearchParams({}, { replace: true });
    }
  };
  const [editingUser, setEditingUser] = useState<BackofficeUserRow | null>(null);
  const [formInitialScopes, setFormInitialScopes] = useState<DraftScopeRow[]>([]);
  const [formKey, setFormKey] = useState(0);

  const [selectedUser, setSelectedUser] = useState<BackofficeUserRow | null>(null);
  const [resetTarget, setResetTarget] = useState<BackofficeUserRow | null>(null);
  const [feedback, setFeedback] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);
  const [userSearch, setUserSearch] = useState('');
  const [roleFilter, setRoleFilter] = useState<number>(0); // 0 = all, -1 = no role
  const [userTypeFilter, setUserTypeFilter] = useState<'ALL' | 'EMPLOYEE' | 'OUTSOURCE' | 'SYSTEM'>('ALL');
  const [statusFilter, setStatusFilter] = useState<'all' | 'active' | 'inactive'>('all');
  const [quickFilter, setQuickFilter] = useState<QuickCardFilter>('all');
  const [togglingUserId, setTogglingUserId] = useState<number | null>(null);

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

  const { data: customersData } = useQuery({
    queryKey: ['bo-hris-employees-lookup'],
    queryFn: () => backofficeApi.listActiveEmployees(''),
    staleTime: 60_000,
  });

  const { data: eventsData } = useQuery({
    queryKey: ['bo-active-events-for-users'],
    queryFn: () => backofficeApi.listEvents({ ongoing: true }),
    staleTime: 60_000,
  });

  const activeEmployees = useMemo(
    () => (customersData?.items ?? []).filter((c) => c.is_employee),
    [customersData?.items],
  );

  const activeEvents = useMemo(() => {
    const todayWIB = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Jakarta' }).format(new Date());
    const closedStatuses = new Set(['batal', 'dibatalkan', 'cancelled', 'canceled', 'selesai', 'closed', 'nonaktif']);
    const list = (eventsData?.items ?? []).filter((ev) => {
      if (editingUser?.event_id && ev.event_id === editingUser.event_id) return true;
      if (ev.is_active === false || ev.event_closed_at) return false;
      const st = (ev.event_status ?? '').trim().toLowerCase();
      if (closedStatuses.has(st)) return false;
      const endDate = (ev.event_end_date ?? '').slice(0, 10);
      return !endDate || endDate >= todayWIB;
    });
    return [...list].sort((a, b) => {
      const aStart = (a.event_start_date ?? '').slice(0, 10);
      const aEnd = (a.event_end_date ?? '').slice(0, 10);
      const bStart = (b.event_start_date ?? '').slice(0, 10);
      const bEnd = (b.event_end_date ?? '').slice(0, 10);
      const aOngoing = aStart <= todayWIB && aEnd >= todayWIB ? 0 : 1;
      const bOngoing = bStart <= todayWIB && bEnd >= todayWIB ? 0 : 1;
      if (aOngoing !== bOngoing) return aOngoing - bOngoing;
      return aStart.localeCompare(bStart);
    });
  }, [eventsData?.items, editingUser?.event_id]);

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

  const stats: UserKpiStats = useMemo(() => {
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
    return { total: allUsers.length, activeCount, inactiveCount, pinCount, incompleteCount, roleCounts };
  }, [allUsers]);

  const filteredUsers = useMemo(() => {
    const q = userSearch.trim().toLowerCase();
    return allUsers.filter((u) => {
      if (quickFilter === 'pin' && !u.has_pin) return false;
      if (quickFilter === 'incomplete' && u.role_id && u.scope_count > 0) return false;
      if (roleFilter === -1 && u.role_id) return false;
      if (roleFilter > 0 && u.role_id !== roleFilter) return false;
      if (userTypeFilter !== 'ALL' && (u.user_type || 'EMPLOYEE') !== userTypeFilter) return false;
      if (statusFilter === 'active' && !u.active) return false;
      if (statusFilter === 'inactive' && u.active) return false;
      if (!q) return true;
      return (
        u.user_name.toLowerCase().includes(q) ||
        (u.full_name ?? '').toLowerCase().includes(q) ||
        (u.employee_nik ?? '').toLowerCase().includes(q) ||
        (u.email ?? '').toLowerCase().includes(q) ||
        (u.phone ?? '').toLowerCase().includes(q) ||
        (u.role_name ?? '').toLowerCase().includes(q) ||
        (u.scope_summary ?? '').toLowerCase().includes(q)
      );
    });
  }, [allUsers, userSearch, roleFilter, userTypeFilter, statusFilter, quickFilter]);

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
    Boolean(userSearch.trim()) || roleFilter !== 0 || userTypeFilter !== 'ALL' || statusFilter !== 'all' || quickFilter !== 'all';

  const resetAllFilters = () => {
    setUserSearch('');
    setRoleFilter(0);
    setUserTypeFilter('ALL');
    setStatusFilter('all');
    setQuickFilter('all');
  };

  const openNewUser = () => {
    setFeedback(null);
    setEditingUser(null);
    setFormInitialScopes([]);
    setFormKey((k) => k + 1);
    setViewMode('form');
  };

  const openEditUser = async (u: BackofficeUserRow) => {
    setFeedback(null);
    setEditingUser(u);
    try {
      const scRes = await backofficeApi.listUserScopes(u.user_id);
      setFormInitialScopes(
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
      setFormInitialScopes([]);
    }
    setFormKey((k) => k + 1);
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
        user_type: u.user_type || 'EMPLOYEE',
        employee_nik: u.employee_nik || u.supervisor_nik || '-',
        valid_until: u.valid_until || '-',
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
                  columns: EXPORT_COLUMNS,
                })
              }
              onExportPdf={() =>
                exportToPDF({
                  title: 'Daftar Pengguna & RBAC (t_user)',
                  fileName: 'manajemen-pengguna',
                  rows: exportRows,
                  columns: EXPORT_COLUMNS,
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
          className={`rounded-xl px-4 py-2.5 text-xs font-semibold flex items-center justify-between gap-2 ${feedback.type === 'ok'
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

      {viewMode !== 'form' && (
        <div className="inline-flex rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-1 shadow-xs text-xs">
          <button
            type="button"
            onClick={() => setViewMode('list')}
            className={`px-3.5 py-1.5 rounded-lg font-bold transition ${
              viewMode === 'list'
                ? 'bg-indigo-600 text-white shadow-xs'
                : 'text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
            }`}
          >
            Pengguna &amp; Role
          </button>
          <button
            type="button"
            onClick={() => setViewMode('sessions')}
            className={`px-3.5 py-1.5 rounded-lg font-bold transition ${
              viewMode === 'sessions'
                ? 'bg-indigo-600 text-white shadow-xs'
                : 'text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
            }`}
          >
            Sesi Online &amp; Terminal
          </button>
        </div>
      )}

      {viewMode === 'sessions' ? (
        <DeviceSessionsPanel />
      ) : viewMode === 'form' ? (
        <UserFormSection
          key={formKey}
          editingUser={editingUser}
          initialScopes={formInitialScopes}
          allUsers={allUsers}
          activeEmployees={activeEmployees}
          activeEvents={activeEvents}
          manageableRoles={manageableRoles}
          orgData={orgData}
          authUserId={authUser?.user_id}
          callerIsDeveloper={callerIsDeveloper}
          onCancel={() => setViewMode('list')}
          onSaved={(msg) => {
            setFeedback({ type: 'ok', text: msg });
            setViewMode('list');
            void refetchUsers();
            void refetchSelectedScopes();
          }}
          onError={(errMsg) => setFeedback(errMsg ? { type: 'err', text: errMsg } : null)}
        />
      ) : (
        <>
          <UsersMasterGrid
            stats={stats}
            totalCount={usersData?.count ?? 0}
            filteredUsers={filteredUsers}
            manageableRoles={manageableRoles}
            selectedUser={selectedUser}
            authUserId={authUser?.user_id}
            callerIsDeveloper={callerIsDeveloper}
            togglingUserId={togglingUserId}
            userSearch={userSearch}
            roleFilter={roleFilter}
            userTypeFilter={userTypeFilter}
            statusFilter={statusFilter}
            quickFilter={quickFilter}
            hasActiveFilters={hasActiveFilters}
            onChangeSearch={setUserSearch}
            onChangeRoleFilter={setRoleFilter}
            onChangeUserTypeFilter={setUserTypeFilter}
            onChangeStatusFilter={(val) => {
              setStatusFilter(val);
              if (quickFilter === 'active' || quickFilter === 'inactive') setQuickFilter('all');
            }}
            onApplyQuickCard={applyQuickCard}
            onResetFilters={resetAllFilters}
            onSelectUser={setSelectedUser}
            onToggleStatus={(u) => void handleToggleStatus(u)}
            onOpenResetModal={(u) => {
              setFeedback(null);
              setResetTarget(u);
            }}
            onOpenEditUser={(u) => void openEditUser(u)}
            onDeleteUser={(u) => void handleDeleteUser(u)}
          />

          <UserDetailAndRolesSection
            selectedUser={selectedUser}
            selectedScopes={selectedScopesData?.items ?? []}
            callerIsDeveloper={callerIsDeveloper}
            manageableRoles={manageableRoles}
            roleCounts={stats.roleCounts}
            onEditSelectedUser={(u) => void openEditUser(u)}
          />
        </>
      )}

      {resetTarget && (
        <ResetCredentialsModal
          target={resetTarget}
          onClose={() => setResetTarget(null)}
          onSaved={(msg) => {
            setFeedback({ type: 'ok', text: msg });
            setResetTarget(null);
            void refetchUsers();
          }}
        />
      )}
    </div>
  );
}