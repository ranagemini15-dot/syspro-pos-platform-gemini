import { useMemo } from 'react';
import {
    AlertTriangle,
    Clock,
    KeyRound,
    Layers,
    Lock,
    Mail,
    Pencil,
    Phone,
    Search,
    Trash2,
    UserCheck,
    Users,
    UserX,
    X,
} from 'lucide-react';
import type { BackofficeUserRow } from '../../../lib/backofficeApi';
import { ROLE_ID_DEVELOPER } from '../../../lib/roleAccess';
import type { UserRole } from '../../../types/pos';
import { DataGridTable } from '../../common/DataGridTable';
import { type DataGridColumn, useDataGrid } from '../../../hooks/useDataGrid';
import {
    scopeLevelBadgeClass,
    userTypeBadgeMeta,
    type QuickCardFilter,
    type UserKpiStats,
} from './usersRbacHelpers';

interface UsersMasterGridProps {
    stats: UserKpiStats;
    totalCount: number;
    filteredUsers: BackofficeUserRow[];
    manageableRoles: UserRole[];
    selectedUser: BackofficeUserRow | null;
    authUserId?: number;
    callerIsDeveloper: boolean;
    togglingUserId: number | null;
    userSearch: string;
    roleFilter: number;
    userTypeFilter: 'ALL' | 'EMPLOYEE' | 'OUTSOURCE' | 'SYSTEM';
    statusFilter: 'all' | 'active' | 'inactive';
    quickFilter: QuickCardFilter;
    hasActiveFilters: boolean;
    onChangeSearch: (q: string) => void;
    onChangeRoleFilter: (roleId: number) => void;
    onChangeUserTypeFilter: (t: 'ALL' | 'EMPLOYEE' | 'OUTSOURCE' | 'SYSTEM') => void;
    onChangeStatusFilter: (status: 'all' | 'active' | 'inactive') => void;
    onApplyQuickCard: (card: QuickCardFilter) => void;
    onResetFilters: () => void;
    onSelectUser: (u: BackofficeUserRow) => void;
    onToggleStatus: (u: BackofficeUserRow) => void;
    onOpenResetModal: (u: BackofficeUserRow) => void;
    onOpenEditUser: (u: BackofficeUserRow) => void;
    onDeleteUser: (u: BackofficeUserRow) => void;
}

export function UsersMasterGrid({
    stats,
    totalCount,
    filteredUsers,
    manageableRoles,
    selectedUser,
    authUserId,
    callerIsDeveloper,
    togglingUserId,
    userSearch,
    roleFilter,
    userTypeFilter,
    statusFilter,
    quickFilter,
    hasActiveFilters,
    onChangeSearch,
    onChangeRoleFilter,
    onChangeUserTypeFilter,
    onChangeStatusFilter,
    onApplyQuickCard,
    onResetFilters,
    onSelectUser,
    onToggleStatus,
    onOpenResetModal,
    onOpenEditUser,
    onDeleteUser,
}: UsersMasterGridProps) {
    const columns = useMemo<DataGridColumn<BackofficeUserRow>[]>(
        () => [
            {
                key: 'user_id',
                header: 'ID',
                render: (u) => <span className="font-mono text-slate-500 dark:text-slate-400">{u.user_id}</span>,
            },
            {
                key: 'user_name',
                header: 'Pengguna',
                accessor: (u) => `${u.user_name} ${u.full_name ?? ''} ${u.employee_nik ?? ''} ${u.email ?? ''} ${u.phone ?? ''}`,
                render: (u) => {
                    const isSelf = authUserId === u.user_id;
                    const meta = userTypeBadgeMeta(u.user_type);
                    return (
                        <div>
                            <div className="flex items-center gap-1.5 flex-wrap">
                                <span className="font-bold text-slate-900 dark:text-white">{u.user_name}</span>
                                <span className={`px-1.5 py-0.5 rounded text-[10px] font-bold ${meta.className}`}>
                                    {meta.label}
                                </span>
                                {u.is_expired && (
                                    <span className="px-1.5 py-0.5 rounded bg-rose-100 dark:bg-rose-950 text-rose-700 dark:text-rose-300 text-[10px] font-bold">
                                        Kedaluwarsa
                                    </span>
                                )}
                                {isSelf && (
                                    <span className="px-1.5 py-0.5 rounded bg-indigo-100 dark:bg-indigo-950 text-indigo-700 dark:text-indigo-300 text-[10px] font-bold">
                                        Anda
                                    </span>
                                )}
                                {u.is_login && (
                                    <span title="Sedang aktif login" className="h-2 w-2 rounded-full bg-emerald-500 inline-block" />
                                )}
                            </div>
                            <div className="text-[11px] text-slate-600 dark:text-slate-300">
                                {u.full_name || '—'}
                                {u.employee_nik && (
                                    <span className="ml-1.5 font-mono text-[10px] text-emerald-700 dark:text-emerald-400">
                                        NIK: {u.employee_nik}
                                    </span>
                                )}
                                {u.event_name ? (
                                    <span
                                        className={`ml-1.5 inline-flex items-center px-1.5 py-0.5 rounded font-mono text-[10px] font-semibold ${
                                            u.event_is_active
                                                ? 'bg-emerald-50 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300'
                                                : 'bg-rose-50 dark:bg-rose-950/60 text-rose-700 dark:text-rose-300'
                                        }`}
                                    >
                                        Event: {u.event_name}
                                        {u.event_start_date && u.event_end_date
                                            ? ` (${u.event_start_date} s/d ${u.event_end_date})`
                                            : ''}
                                    </span>
                                ) : u.valid_until ? (
                                    <span className="ml-1.5 font-mono text-[10px] text-amber-700 dark:text-amber-400">
                                        s/d {u.valid_until}
                                    </span>
                                ) : null}
                            </div>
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
                        </div>
                    );
                },
            },
            {
                key: 'role_name',
                header: 'Role & Level',
                accessor: (u) => `${u.role_name || ''} ${u.user_scope_level || 'OUTLET'}`,
                render: (u) => (
                    <div>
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
                    </div>
                ),
            },
            {
                key: 'scope_summary',
                header: 'Wilayah Kerja (Scope)',
                accessor: (u) => `${u.scope_count} scope ${u.scope_summary ?? ''}`,
                render: (u) =>
                    u.scope_count > 0 ? (
                        <div className="max-w-[220px]">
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
                        <span className="text-[11px] text-amber-600 dark:text-amber-400 font-medium">Belum diatur</span>
                    ),
            },
            {
                key: 'has_pin',
                header: 'PIN',
                align: 'center',
                accessor: (u) => (u.has_pin ? 'Aktif' : 'Tidak'),
                render: (u) =>
                    u.has_pin ? (
                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-indigo-100 dark:bg-indigo-950 text-indigo-700 dark:text-indigo-300 font-semibold text-[11px]">
                            <KeyRound className="h-3 w-3" /> Aktif
                        </span>
                    ) : (
                        <span className="text-slate-300 dark:text-slate-600">—</span>
                    ),
            },
            {
                key: 'active',
                header: 'Status',
                align: 'center',
                accessor: (u) => (u.active ? 'Aktif' : 'Non-Aktif'),
                render: (u) => {
                    const isProtectedDev = !callerIsDeveloper && u.role_id === ROLE_ID_DEVELOPER;
                    const isSelf = authUserId === u.user_id;
                    const isAdminAccount = u.user_name.toLowerCase() === 'admin';
                    return (
                        <button
                            type="button"
                            disabled={
                                isProtectedDev || isSelf || (isAdminAccount && u.active) || togglingUserId === u.user_id
                            }
                            onClick={(e) => {
                                e.stopPropagation();
                                onToggleStatus(u);
                            }}
                            title={
                                isProtectedDev
                                    ? 'User Developer dilindungi'
                                    : isSelf || (isAdminAccount && u.active)
                                        ? 'Akun ini tidak dapat dinonaktifkan'
                                        : u.active
                                            ? 'Klik untuk nonaktifkan user'
                                            : 'Klik untuk aktifkan user'
                            }
                            className={`px-2.5 py-0.5 rounded-full font-bold text-[11px] transition disabled:cursor-not-allowed disabled:opacity-70 ${
                                u.active
                                    ? 'bg-emerald-100 hover:bg-emerald-200 dark:bg-emerald-950 dark:hover:bg-emerald-900 text-emerald-800 dark:text-emerald-300'
                                    : 'bg-slate-200 hover:bg-slate-300 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-600 dark:text-slate-400'
                            }`}
                        >
                            {togglingUserId === u.user_id ? '...' : u.active ? 'Aktif' : 'Non-Aktif'}
                        </button>
                    );
                },
            },
            {
                key: '_actions',
                header: 'Aksi',
                align: 'right',
                sortable: false,
                filterable: false,
                render: (u) => {
                    const isProtectedDev = !callerIsDeveloper && u.role_id === ROLE_ID_DEVELOPER;
                    const isSelf = authUserId === u.user_id;
                    const isAdminAccount = u.user_name.toLowerCase() === 'admin';
                    return (
                        <div className="inline-flex items-center gap-1" onClick={(e) => e.stopPropagation()}>
                            {isProtectedDev ? (
                                <span className="text-[10px] font-semibold text-purple-600 dark:text-purple-300 px-2 py-0.5 rounded bg-purple-50 dark:bg-purple-950/60">
                                    Dilindungi (99)
                                </span>
                            ) : (
                                <>
                                    <button
                                        type="button"
                                        onClick={() => onOpenResetModal(u)}
                                        title="Reset Password / PIN 6 Digit"
                                        className="p-1.5 rounded-lg hover:bg-amber-100 dark:hover:bg-amber-950 text-amber-700 dark:text-amber-400"
                                    >
                                        <Lock className="h-3.5 w-3.5" />
                                    </button>
                                    <button
                                        type="button"
                                        onClick={() => onOpenEditUser(u)}
                                        title="Edit User & Scope"
                                        className="p-1.5 rounded-lg hover:bg-indigo-100 dark:hover:bg-indigo-950 text-indigo-700 dark:text-indigo-400"
                                    >
                                        <Pencil className="h-3.5 w-3.5" />
                                    </button>
                                    {!isAdminAccount && !isSelf && (
                                        <button
                                            type="button"
                                            onClick={() => onDeleteUser(u)}
                                            title="Hapus User"
                                            className="p-1.5 rounded-lg hover:bg-rose-100 dark:hover:bg-rose-950 text-rose-600 dark:text-rose-400"
                                        >
                                            <Trash2 className="h-3.5 w-3.5" />
                                        </button>
                                    )}
                                </>
                            )}
                        </div>
                    );
                },
            },
        ],
        [authUserId, callerIsDeveloper, togglingUserId, onToggleStatus, onOpenResetModal, onOpenEditUser, onDeleteUser],
    );

    const grid = useDataGrid({
        rows: filteredUsers,
        columns,
        getRowId: (u) => u.user_id,
        pageSize: 50,
    });

    return (
        <>
            {/* KPI Summary Strip (Clickable Quick Filters) */}
            <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-3">
                <button
                    type="button"
                    onClick={() => onApplyQuickCard('all')}
                    className={`text-left rounded-2xl p-3.5 border transition shadow-sm ${quickFilter === 'all' && statusFilter === 'all' && roleFilter === 0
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
                    onClick={() => onApplyQuickCard('active')}
                    className={`text-left rounded-2xl p-3.5 border transition shadow-sm ${quickFilter === 'active'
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
                    onClick={() => onApplyQuickCard('inactive')}
                    className={`text-left rounded-2xl p-3.5 border transition shadow-sm ${quickFilter === 'inactive'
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
                    onClick={() => onApplyQuickCard('pin')}
                    className={`text-left rounded-2xl p-3.5 border transition shadow-sm ${quickFilter === 'pin'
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
                    onClick={() => onApplyQuickCard('incomplete')}
                    className={`col-span-2 sm:col-span-1 text-left rounded-2xl p-3.5 border transition shadow-sm ${quickFilter === 'incomplete'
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
                            onChange={(e) => onChangeSearch(e.target.value)}
                            placeholder="Cari username, nama, role, wilayah, email..."
                            className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 dark:text-white pl-8 pr-7 py-1.5 text-xs focus:outline-none focus:ring-2 focus:ring-indigo-500"
                        />
                        {userSearch && (
                            <button
                                type="button"
                                onClick={() => onChangeSearch('')}
                                className="absolute right-2 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700 dark:hover:text-slate-200"
                            >
                                <X className="h-3.5 w-3.5" />
                            </button>
                        )}
                    </div>
                    <select
                        value={roleFilter}
                        onChange={(e) => onChangeRoleFilter(Number(e.target.value))}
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
                        value={userTypeFilter}
                        onChange={(e) => onChangeUserTypeFilter(e.target.value as 'ALL' | 'EMPLOYEE' | 'OUTSOURCE' | 'SYSTEM')}
                        className="rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 dark:text-white px-2.5 py-1.5 text-xs"
                    >
                        <option value="ALL">Semua Jenis Akun</option>
                        <option value="EMPLOYEE">Karyawan (HRIS)</option>
                        <option value="OUTSOURCE">Outsource / Pameran</option>
                        <option value="SYSTEM">Sistem (99)</option>
                    </select>
                    <select
                        value={statusFilter}
                        onChange={(e) => onChangeStatusFilter(e.target.value as 'all' | 'active' | 'inactive')}
                        className="rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 dark:text-white px-2.5 py-1.5 text-xs"
                    >
                        <option value="all">Semua Status</option>
                        <option value="active">Aktif</option>
                        <option value="inactive">Non-Aktif</option>
                    </select>
                    {hasActiveFilters && (
                        <button
                            type="button"
                            onClick={onResetFilters}
                            className="px-2.5 py-1.5 rounded-lg bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-600 dark:text-slate-300 font-semibold"
                        >
                            Reset Filter
                        </button>
                    )}
                </div>
                <div className="flex items-center gap-2 text-[11px] font-semibold text-slate-500 dark:text-slate-400">
                    <span>
                        Tampil: <strong className="text-slate-900 dark:text-white">{filteredUsers.length}</strong> / {totalCount}
                    </span>
                </div>
            </div>

            {/* Standardized DataGridTable (Mobile Cards + Desktop Sortable/Filterable Table) */}
            <DataGridTable
                rows={grid.visibleRows}
                exportRows={grid.sortedRows}
                columns={columns}
                getRowId={(u) => u.user_id}
                sortKey={grid.sortKey}
                sortDir={grid.sortDir}
                onSort={grid.toggleSort}
                showInlineFilter
                columnFilters={grid.columnFilters}
                onColumnFilterChange={grid.setColumnFilter}
                activeRowId={selectedUser?.user_id ?? null}
                onRowClick={onSelectUser}
                onRowDoubleClick={(u) => {
                    const isProtectedDev = !callerIsDeveloper && u.role_id === ROLE_ID_DEVELOPER;
                    if (!isProtectedDev) onOpenEditUser(u);
                }}
                hasMore={grid.hasMore}
                onLoadMore={grid.loadMore}
                fullPage
                emptyText="Tidak ada pengguna yang cocok dengan filter pencarian."
                hideFooterExport
            />
        </>
    );
}