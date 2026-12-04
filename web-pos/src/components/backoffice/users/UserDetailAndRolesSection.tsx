import { useMemo } from 'react';
import { Link } from 'react-router-dom';
import { ArrowUpRight, Check, Layers, Pencil, Shield, X } from 'lucide-react';
import type { BackofficeUserRow, UserScopeDetail } from '../../../lib/backofficeApi';
import { ROLE_ID_DEVELOPER } from '../../../lib/roleAccess';
import type { UserRole } from '../../../types/pos';
import { DataGridTable } from '../../common/DataGridTable';
import { type DataGridColumn, useDataGrid } from '../../../hooks/useDataGrid';

interface UserDetailAndRolesSectionProps {
    selectedUser: BackofficeUserRow | null;
    selectedScopes: UserScopeDetail[];
    callerIsDeveloper: boolean;
    manageableRoles: UserRole[];
    roleCounts: Map<number, number>;
    onEditSelectedUser: (u: BackofficeUserRow) => void;
}

export function UserDetailAndRolesSection({
    selectedUser,
    selectedScopes,
    callerIsDeveloper,
    manageableRoles,
    roleCounts,
    onEditSelectedUser,
}: UserDetailAndRolesSectionProps) {
    const scopeColumns = useMemo<DataGridColumn<UserScopeDetail>[]>(
        () => [
            {
                key: 'tenant_name',
                header: 'Tenant',
                render: (s) => <span className="font-semibold text-slate-900 dark:text-white">{s.tenant_name}</span>,
            },
            { key: 'entity_name', header: 'Entity' },
            { key: 'branch_name', header: 'Branch' },
            { key: 'outlet_name', header: 'Outlet' },
            {
                key: 'role_name',
                header: 'Role / Jabatan',
                render: (s) => <span className="font-semibold text-indigo-700 dark:text-indigo-400">{s.role_name}</span>,
            },
        ],
        [],
    );

    const roleColumns = useMemo<DataGridColumn<UserRole>[]>(
        () => [
            {
                key: 'role_name',
                header: 'Role',
                accessor: (r) => `#${r.role_id} ${r.role_name} ${r.description ?? ''}`,
                render: (r) => (
                    <div>
                        <div className="font-bold text-slate-900 dark:text-white">
                            #{r.role_id} {r.role_name}
                        </div>
                        {r.description && (
                            <div className="text-[10px] text-slate-400 dark:text-slate-500">{r.description}</div>
                        )}
                    </div>
                ),
            },
            {
                key: '_user_count',
                header: 'User',
                align: 'center',
                accessor: (r) => roleCounts.get(r.role_id) ?? 0,
                render: (r) => (
                    <span className="px-2 py-0.5 rounded-full bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 font-bold text-[10px]">
                        {roleCounts.get(r.role_id) ?? 0}
                    </span>
                ),
            },
            ...(
                [
                    ['can_cancel_transaction', 'Void'],
                    ['can_edit_transaction', 'Edit Tx'],
                    ['can_give_discount', 'Diskon'],
                    ['can_issue_refund', 'Refund'],
                    ['can_manage_inventory', 'Inventori'],
                    ['can_manage_users', 'Users'],
                    ['can_view_reports', 'Laporan'],
                    ['can_override_price', 'Override'],
                    ['can_process_membership', 'Member'],
                ] as const
            ).map(([field, label]) => ({
                key: field,
                header: label,
                align: 'center' as const,
                filterable: false,
                accessor: (r: UserRole) => (r[field] ? 'Ya' : 'Tidak'),
                render: (r: UserRole) =>
                    r[field] ? (
                        <Check className="h-4 w-4 text-emerald-600 dark:text-emerald-400 mx-auto" />
                    ) : (
                        <X className="h-4 w-4 text-slate-300 dark:text-slate-600 mx-auto" />
                    ),
            })),
        ],
        [roleCounts],
    );

    const scopeGrid = useDataGrid({
        rows: selectedUser ? selectedScopes : [],
        columns: scopeColumns,
        getRowId: (s) => s.scope_id,
        pageSize: 50,
    });

    const roleGrid = useDataGrid({
        rows: manageableRoles,
        columns: roleColumns,
        getRowId: (r) => r.role_id,
        pageSize: 50,
    });

    return (
        <>
            {/* Detail Grid (t_user_scope — Standardized DataGridTable) */}
            <div className="space-y-2">
                <div className="px-1 text-xs font-bold text-slate-600 dark:text-slate-300 flex flex-wrap items-center justify-between gap-2">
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
                            onClick={() => onEditSelectedUser(selectedUser)}
                            className="px-2.5 py-1 rounded-lg bg-indigo-50 dark:bg-indigo-950/60 hover:bg-indigo-100 dark:hover:bg-indigo-900 text-indigo-700 dark:text-indigo-300 text-[11px] font-bold inline-flex items-center gap-1"
                        >
                            <Pencil className="h-3 w-3" /> Kelola Scope User Ini
                        </button>
                    )}
                </div>
                <DataGridTable
                    rows={scopeGrid.visibleRows}
                    exportRows={scopeGrid.sortedRows}
                    columns={scopeColumns}
                    getRowId={(s) => s.scope_id}
                    sortKey={scopeGrid.sortKey}
                    sortDir={scopeGrid.sortDir}
                    onSort={scopeGrid.toggleSort}
                    showInlineFilter
                    columnFilters={scopeGrid.columnFilters}
                    onColumnFilterChange={scopeGrid.setColumnFilter}
                    hasMore={scopeGrid.hasMore}
                    onLoadMore={scopeGrid.loadMore}
                    emptyText={
                        !selectedUser
                            ? 'Klik salah satu baris user untuk melihat cakupan akses hierarkinya.'
                            : 'User ini belum memiliki baris di t_user_scope (klik "Kelola Scope User Ini" untuk menambahkan).'
                    }
                    hideFooterExport
                />
            </div>

            {/* Role RBAC Matrix (Standardized DataGridTable) */}
            <div className="space-y-2">
                <div className="px-1 text-xs font-bold text-slate-600 dark:text-slate-300 flex flex-wrap items-center justify-between gap-2">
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
                <DataGridTable
                    rows={roleGrid.visibleRows}
                    exportRows={roleGrid.sortedRows}
                    columns={roleColumns}
                    getRowId={(r) => r.role_id}
                    sortKey={roleGrid.sortKey}
                    sortDir={roleGrid.sortDir}
                    onSort={roleGrid.toggleSort}
                    showInlineFilter
                    columnFilters={roleGrid.columnFilters}
                    onColumnFilterChange={roleGrid.setColumnFilter}
                    hasMore={roleGrid.hasMore}
                    onLoadMore={roleGrid.loadMore}
                    emptyText="Belum ada role yang tersedia."
                    hideFooterExport
                />
            </div>
        </>
    );
}