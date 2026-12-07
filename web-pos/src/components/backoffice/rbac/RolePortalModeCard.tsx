import { Lock } from 'lucide-react';
import type { RoleAccessMode, RoleDefaultLanding, UserRole } from '../../../types/pos';
import { ROLE_ID_CASHIER, ROLE_ID_SUPPLIER } from '../../../lib/roleAccess';
import { PORTAL_MODE_OPTIONS, ROLE_PERMISSION_FIELDS } from './roleAccessHelpers';

interface RolePortalModeCardProps {
    activeRole: UserRole;
    portalMode: RoleAccessMode;
    defaultLanding: RoleDefaultLanding;
    isAdminOrDevTarget: boolean;
    onSelectPortalMode: (mode: RoleAccessMode) => void;
    onChangeDefaultLanding: (landing: RoleDefaultLanding) => void;
    onOpenEditRole: () => void;
}

export function RolePortalModeCard({
    activeRole,
    portalMode,
    defaultLanding,
    isAdminOrDevTarget,
    onSelectPortalMode,
    onChangeDefaultLanding,
    onOpenEditRole,
}: RolePortalModeCardProps) {
    return (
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
                    onClick={onOpenEditRole}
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
                    const disabledByAdminLock = isAdminOrDevTarget && opt.mode === 'CASHIER_ONLY';
                    const disabledByCashierLock =
                        activeRole.role_id === ROLE_ID_CASHIER && opt.mode === 'BACKOFFICE_ONLY';
                    const disabledBySupplierLock = activeRole.role_id === ROLE_ID_SUPPLIER;
                    const disabledOpt = disabledByAdminLock || disabledByCashierLock || disabledBySupplierLock;
                    const disabledTitle = disabledBySupplierLock
                        ? 'Role B2B Supplier (10) terkunci ketat ke mode SUPPLIER_ONLY (/supplier)'
                        : disabledByAdminLock
                          ? 'Dikunci untuk Admin (1) & Developer (99) agar tidak terkunci keluar dari halaman Backoffice / Setting Akses'
                          : disabledByCashierLock
                            ? 'Role Kasir (2) wajib memiliki akses Layar Kasir POS (/pos)'
                            : undefined;
                    return (
                        <button
                            key={opt.mode}
                            type="button"
                            disabled={disabledOpt}
                            title={disabledTitle}
                            onClick={() => onSelectPortalMode(opt.mode)}
                            className={`text-left rounded-xl border p-3 transition flex items-start gap-2.5 ${selected
                                    ? 'border-indigo-500 bg-indigo-50/80 dark:bg-indigo-950/50 ring-1 ring-indigo-500'
                                    : disabledOpt
                                        ? 'border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-800/30 opacity-60 cursor-not-allowed'
                                        : 'border-slate-200 dark:border-slate-800 hover:border-indigo-300 dark:hover:border-indigo-700 bg-slate-50/40 dark:bg-slate-800/40'
                                }`}
                        >
                            <div
                                className={`mt-0.5 h-8 w-8 rounded-lg flex items-center justify-center shrink-0 ${selected
                                        ? 'bg-indigo-600 text-white'
                                        : 'bg-slate-200/80 dark:bg-slate-800 text-slate-600 dark:text-slate-300'
                                    }`}
                            >
                                <Icon className="h-4 w-4" />
                            </div>
                            <div className="min-w-0 space-y-0.5">
                                <div className="font-extrabold text-slate-900 dark:text-white flex items-center gap-1.5 flex-wrap">
                                    <span>{opt.title}</span>
                                    {disabledOpt && (
                                        <span className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded bg-slate-200 dark:bg-slate-700 text-slate-700 dark:text-slate-200 text-[9px] font-bold">
                                            <Lock className="h-2.5 w-2.5" /> Terkunci
                                        </span>
                                    )}
                                </div>
                                <p className="text-[11px] text-slate-500 dark:text-slate-400 leading-snug">{opt.subtitle}</p>
                                {disabledByAdminLock ? (
                                    <div className="text-[10px] font-semibold text-amber-700 dark:text-amber-400 pt-0.5">
                                        Nonaktif untuk Admin/Dev agar tidak terkunci keluar dari Backoffice.
                                    </div>
                                ) : disabledByCashierLock ? (
                                    <div className="text-[10px] font-semibold text-amber-700 dark:text-amber-400 pt-0.5">
                                        Nonaktif untuk Kasir (role 2) karena kasir wajib mengakses Layar POS.
                                    </div>
                                ) : (
                                    <div className="text-[10px] font-semibold text-indigo-600 dark:text-indigo-400 pt-0.5">
                                        Contoh: {opt.example}
                                    </div>
                                )}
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
                                className={`px-2 py-0.5 rounded-full text-[10px] font-bold border ${granted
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
                                onClick={() => onChangeDefaultLanding('POS')}
                                className={`px-2.5 py-1 rounded-md font-bold transition ${defaultLanding === 'POS'
                                        ? 'bg-white dark:bg-slate-900 text-indigo-700 dark:text-indigo-300 shadow-2xs'
                                        : 'text-slate-500'
                                    }`}
                            >
                                Layar Kasir POS
                            </button>
                            <button
                                type="button"
                                onClick={() => onChangeDefaultLanding('BACKOFFICE')}
                                className={`px-2.5 py-1 rounded-md font-bold transition ${defaultLanding === 'BACKOFFICE'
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
    );
}