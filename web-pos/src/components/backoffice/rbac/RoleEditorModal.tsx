import type { Dispatch, FormEvent, SetStateAction } from 'react';
import { Save, ShieldCheck, Sparkles, X } from 'lucide-react';
import { ROLE_ID_ADMIN, ROLE_ID_DEVELOPER } from '../../../lib/roleAccess';
import type { RoleAccessMode, RoleDefaultLanding, UserRole } from '../../../types/pos';
import {
    ROLE_PERMISSION_FIELDS,
    ROLE_TEMPLATES,
    emptyRoleForm,
    type RoleFormState,
} from './roleAccessHelpers';

interface RoleEditorModalProps {
    roleForm: RoleFormState;
    roleSaving: boolean;
    manageableRoles: UserRole[];
    setRoleForm: Dispatch<SetStateAction<RoleFormState>>;
    onSubmit: (e: FormEvent) => void;
    onClose: () => void;
}

export function RoleEditorModal({
    roleForm,
    roleSaving,
    manageableRoles,
    setRoleForm,
    onSubmit,
    onClose,
}: RoleEditorModalProps) {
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

    return (
        <div className="fixed inset-0 z-50 bg-slate-950/75 backdrop-blur-xs flex items-end sm:items-center justify-center p-0 sm:p-4">
            <div className="w-full max-w-2xl rounded-t-3xl sm:rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-2xl overflow-hidden flex flex-col max-h-[94dvh]">
                <div className="px-5 py-4 bg-slate-900 dark:bg-slate-950 text-white flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2.5">
                        <ShieldCheck className="h-5 w-5 text-emerald-400" />
                        <div>
                            <h2 className="text-sm font-bold">
                                {roleForm.role_id > 0
                                    ? `Edit Role #${roleForm.role_id} (${roleForm.role_name})`
                                    : 'Buat Role Baru (t_user_role)'}
                            </h2>
                            <p className="text-[11px] text-slate-400">
                                Pilih mode akses (Backoffice &amp; Kasir POS / Backoffice Saja / Kasir Saja) dan izin operasional
                            </p>
                        </div>
                    </div>
                    <button
                        type="button"
                        onClick={onClose}
                        className="p-1.5 rounded-lg hover:bg-slate-800 text-slate-300"
                    >
                        <X className="h-4 w-4" />
                    </button>
                </div>

                <form onSubmit={onSubmit} className="p-5 overflow-y-auto space-y-4 text-xs flex-1 pb-safe">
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
                                            className={`px-3 py-1.5 rounded-xl border text-[11px] font-bold transition ${active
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
                            <label className="font-semibold text-slate-700 dark:text-slate-200">
                                Nama Role (maks. 30 karakter) *
                            </label>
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
                            onClick={onClose}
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
    );
}