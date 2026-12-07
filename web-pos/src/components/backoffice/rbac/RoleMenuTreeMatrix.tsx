import { useMemo, useState } from 'react';
import { CheckSquare, Copy, Lock, Search, ShoppingCart, Sparkles } from 'lucide-react';
import type { BackofficeMenuItem } from '../../../lib/backofficeApi';
import type { UserRole } from '../../../types/pos';
import { LoadingSpinner } from '../../common/LoadingSpinner';
import { ROLE_ID_CASHIER, ROLE_ID_SUPPLIER } from '../../../lib/roleAccess';
import { getMenuRoleRestriction, ROLE_MENU_PRESET_FORMS, type PermState } from './roleAccessHelpers';

interface RoleMenuTreeMatrixProps {
    activeRole?: UserRole;
    selectedRoleId: number;
    manageableRoles: UserRole[];
    orderedTree: Array<{ item: BackofficeMenuItem; depth: number }>;
    perms: Record<number, PermState>;
    isLoading: boolean;
    isMatrixLockedByCashierMode: boolean;
    onEnableBothPortalMode: () => void;
    onApplyBulkPreset: (mode: 'view' | 'all' | 'none') => void;
    onApplyRolePreset?: (presetKey: string) => void;
    onCopyFromRole: (sourceRoleId: number) => void;
    onToggleRowAll: (menuId: number, checked: boolean) => void;
    onToggleCell: (menuId: number, field: keyof PermState, val: boolean) => void;
}

export function RoleMenuTreeMatrix({
    activeRole,
    selectedRoleId,
    manageableRoles,
    orderedTree,
    perms,
    isLoading,
    isMatrixLockedByCashierMode,
    onEnableBothPortalMode,
    onApplyBulkPreset,
    onApplyRolePreset,
    onCopyFromRole,
    onToggleRowAll,
    onToggleCell,
}: RoleMenuTreeMatrixProps) {
    const [menuSearch, setMenuSearch] = useState('');
    const [copyFromRoleId, setCopyFromRoleId] = useState<number>(0);
    const [selectedPreset, setSelectedPreset] = useState<string>('');
    const isSupplierIsolated = selectedRoleId === ROLE_ID_SUPPLIER;
    const isMatrixLocked = isMatrixLockedByCashierMode || isSupplierIsolated;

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

    return (
        <>
            {isSupplierIsolated && (
                <div className="rounded-2xl border border-violet-300 dark:border-violet-800 bg-violet-50 dark:bg-violet-950/40 px-4 py-3 text-xs text-violet-900 dark:text-violet-200 space-y-0.5">
                    <div className="font-extrabold flex items-center gap-1.5">
                        <Lock className="h-3.5 w-3.5 text-violet-600" />
                        Isolasi Ketat Portal B2B Supplier (role_id: 10 — SUPPLIER_ONLY)
                    </div>
                    <p className="text-[11px] leading-relaxed">
                        Role <strong>B2B Supplier Portal</strong> terisolasi penuh ke portal eksternal <code>/supplier</code> dan tidak diperbolehkan mengakses menu Backoffice internal maupun Layar Kasir POS. Pengaturan visibilitas data per supplier dikelola di menu <strong>Data Supplier → Akun Portal B2B</strong>.
                    </p>
                </div>
            )}

            {selectedRoleId === ROLE_ID_CASHIER && !isMatrixLockedByCashierMode && (
                <div className="rounded-2xl border border-sky-200 dark:border-sky-800 bg-sky-50/80 dark:bg-sky-950/35 px-4 py-3 text-xs text-sky-900 dark:text-sky-200 flex flex-wrap items-center justify-between gap-2">
                    <div className="space-y-0.5">
                        <div className="font-bold">
                            Isolasi Keamanan Role Kasir (role_id: 2)
                        </div>
                        <p className="text-[11px] leading-relaxed">
                            Sesuai aturan isolasi peran, <strong>Kasir (role 2)</strong> hanya boleh mengakses{' '}
                            <strong>Layar Kasir POS</strong>, <strong>Printer &amp; Perangkat Lokal</strong>, serta{' '}
                            <strong>Ganti Password &amp; PIN</strong>. Menu Master/Laporan/Transaksi Backoffice dikunci agar tidak memicu error <code>403</code>. Jika staf membutuhkan akses Laporan/Stok/Promo di Backoffice, gunakan role <strong>Supervisor (3)</strong> atau klik <strong>Buat Role Baru</strong>.
                        </p>
                    </div>
                </div>
            )}

            {isMatrixLockedByCashierMode && (
                <div className="rounded-2xl border border-amber-300 dark:border-amber-800 bg-amber-50 dark:bg-amber-950/40 px-4 py-3 text-xs text-amber-900 dark:text-amber-200 flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2 font-semibold">
                        <ShoppingCart className="h-4 w-4 text-amber-600 shrink-0" />
                        <span>
                            Role <strong>{activeRole?.role_name}</strong> saat ini disetel <strong>Menu Kasir POS Saja</strong> —
                            user tidak akan melihat tombol atau halaman Backoffice. Ubah ke{' '}
                            <strong>Backoffice &amp; Menu Kasir POS</strong> di atas jika ingin memberi akses menu Backoffice (misal
                            untuk Supervisor Toko).
                        </span>
                    </div>
                    <button
                        type="button"
                        onClick={onEnableBothPortalMode}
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
                    {onApplyRolePreset && !isSupplierIsolated && selectedRoleId !== ROLE_ID_CASHIER && (
                        <>
                            <select
                                value={selectedPreset}
                                disabled={isMatrixLocked}
                                onChange={(e) => setSelectedPreset(e.target.value)}
                                className="rounded-lg border border-indigo-200 dark:border-indigo-800 bg-indigo-50/70 dark:bg-indigo-950/40 text-indigo-800 dark:text-indigo-200 px-2.5 py-1.5 text-xs font-semibold disabled:opacity-40"
                            >
                                <option value="">Preset Cepat Role...</option>
                                {Object.entries(ROLE_MENU_PRESET_FORMS).map(([k, v]) => (
                                    <option key={k} value={k}>
                                        {v.label} ({v.forms.length} menu)
                                    </option>
                                ))}
                            </select>
                            <button
                                type="button"
                                disabled={isMatrixLocked || !selectedPreset}
                                onClick={() => {
                                    if (selectedPreset) {
                                        onApplyRolePreset(selectedPreset);
                                        setSelectedPreset('');
                                    }
                                }}
                                className="inline-flex items-center gap-1 rounded-lg bg-indigo-600 hover:bg-indigo-700 disabled:opacity-40 text-white px-2.5 py-1.5 font-semibold"
                            >
                                <Sparkles className="h-3 w-3" /> Terapkan
                            </button>
                            <div className="hidden sm:block h-4 w-px bg-slate-200 dark:bg-slate-700 mx-1" />
                        </>
                    )}
                    <button
                        type="button"
                        disabled={isMatrixLocked}
                        onClick={() => onApplyBulkPreset('view')}
                        className="rounded-lg border border-slate-200 dark:border-slate-700 px-2.5 py-1.5 font-semibold hover:bg-slate-100 dark:hover:bg-slate-800 disabled:opacity-40"
                    >
                        Semua View
                    </button>
                    <button
                        type="button"
                        disabled={isMatrixLocked}
                        onClick={() => onApplyBulkPreset('all')}
                        className="rounded-lg border border-emerald-200 dark:border-emerald-800 bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-300 px-2.5 py-1.5 font-semibold disabled:opacity-40"
                    >
                        Buka Semua
                    </button>
                    <button
                        type="button"
                        disabled={isMatrixLocked}
                        onClick={() => onApplyBulkPreset('none')}
                        className="rounded-lg border border-rose-200 dark:border-rose-800 bg-rose-50 dark:bg-rose-950/40 text-rose-700 dark:text-rose-300 px-2.5 py-1.5 font-semibold disabled:opacity-40"
                    >
                        Kosongkan
                    </button>
                    <div className="hidden sm:block h-4 w-px bg-slate-200 dark:bg-slate-700 mx-1" />
                    <select
                        value={copyFromRoleId}
                        disabled={isMatrixLocked}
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
                        disabled={isMatrixLocked || !copyFromRoleId || copyFromRoleId === selectedRoleId}
                        onClick={() => onCopyFromRole(copyFromRoleId)}
                        className="inline-flex items-center gap-1 rounded-lg bg-slate-800 dark:bg-slate-700 disabled:opacity-40 text-white px-2.5 py-1.5 font-semibold"
                    >
                        <Copy className="h-3 w-3" /> Salin
                    </button>
                </div>
            </div>

            {/* Tree Matrix Table */}
            <div
                className={`rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 shadow-sm overflow-hidden transition ${isMatrixLocked ? 'opacity-55 pointer-events-none select-none' : ''
                    }`}
            >
                {isLoading ? (
                    <LoadingSpinner label="Memuat matriks hak akses menu..." />
                ) : (
                    <div className="overflow-x-auto max-h-[65vh] overflow-y-auto no-scrollbar">
                        <table className="w-full text-xs">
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
                                    const p = perms[item.menu_id] ?? {
                                        can_view: false,
                                        can_add: false,
                                        can_edit: false,
                                        can_delete: false,
                                    };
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
                                                    onChange={(e) => onToggleRowAll(item.menu_id, e.target.checked)}
                                                    title="Pilih / Hapus semua izin baris & sub-menu"
                                                    className="rounded border-slate-300 dark:border-slate-600 text-indigo-600 disabled:opacity-40"
                                                />
                                            </td>
                                            <td className="py-2" style={{ paddingLeft: `${depth * 20}px` }}>
                                                <div className="flex items-center gap-2 flex-wrap">
                                                    <span
                                                        className={
                                                            isFolder
                                                                ? 'text-indigo-700 dark:text-indigo-300'
                                                                : 'text-slate-800 dark:text-slate-100'
                                                        }
                                                    >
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
                                                    {restriction === 'CASHIER_BLOCKED' && (
                                                        <span className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded bg-amber-100 dark:bg-amber-950/70 text-amber-800 dark:text-amber-300 text-[9px] font-bold">
                                                            <Lock className="h-2.5 w-2.5" /> Diblokir utk Kasir (2)
                                                        </span>
                                                    )}
                                                    {restriction === 'SUPPLIER_ISOLATED' && (
                                                        <span className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded bg-violet-100 dark:bg-violet-950/70 text-violet-800 dark:text-violet-300 text-[9px] font-bold">
                                                            <Lock className="h-2.5 w-2.5" /> Portal Supplier Saja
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
                                                        onChange={(e) => onToggleCell(item.menu_id, col, e.target.checked)}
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
        </>
    );
}