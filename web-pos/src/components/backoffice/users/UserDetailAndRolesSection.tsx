import { Link } from 'react-router-dom';
import { ArrowUpRight, Check, Layers, Pencil, Shield, X } from 'lucide-react';
import type { BackofficeUserRow, UserScopeDetail } from '../../../lib/backofficeApi';
import { ROLE_ID_DEVELOPER } from '../../../lib/roleAccess';
import type { UserRole } from '../../../types/pos';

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
    return (
        <>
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
                            onClick={() => onEditSelectedUser(selectedUser)}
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
                            ) : selectedScopes.length === 0 ? (
                                <tr>
                                    <td colSpan={5} className="py-5 text-center text-slate-400 dark:text-slate-500">
                                        User ini belum memiliki baris di `t_user_scope` (klik &quot;Kelola Scope User Ini&quot; untuk menambahkan).
                                    </td>
                                </tr>
                            ) : (
                                selectedScopes.map((s) => (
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
                                            {roleCounts.get(r.role_id) ?? 0}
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
    );
}