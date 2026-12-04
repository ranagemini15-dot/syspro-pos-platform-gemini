import {
    AlertTriangle,
    Bluetooth,
    Clock,
    LayoutDashboard,
    LogOut,
    Monitor,
    Printer,
    ReceiptText,
    Volume2,
    VolumeX,
    Wallet,
    X,
} from 'lucide-react';
import type { Outlet } from '../../types/pos';

export interface StockWarningState {
    kode_produk: string;
    nama_produk: string;
    requested_qty: number;
    available_qty: number;
    mode: 'set' | 'add';
    add_delta?: number;
}

export function StockWarningModal({
    warning,
    onCancel,
    onAdjustToAvailable,
    onForceContinue,
}: {
    warning: StockWarningState;
    onCancel: () => void;
    onAdjustToAvailable: () => void;
    onForceContinue: () => void;
}) {
    return (
        <div className="fixed inset-0 z-[70] bg-slate-950/75 backdrop-blur-xs flex items-center justify-center p-4">
            <div className="w-full max-w-md rounded-2xl bg-white dark:bg-slate-900 border border-amber-300 dark:border-amber-700 shadow-2xl overflow-hidden">
                <div className="px-5 py-4 bg-amber-500 text-slate-950 flex items-center gap-2.5">
                    <AlertTriangle className="h-5 w-5 shrink-0" />
                    <div>
                        <h3 className="font-extrabold text-sm">Qty Melebihi Stok Tersedia</h3>
                        <p className="text-[11px] font-medium opacity-85">Konfirmasi kasir diperlukan sebelum melanjutkan</p>
                    </div>
                </div>
                <div className="p-5 space-y-3 text-xs">
                    <div className="rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 p-3">
                        <div className="font-bold text-sm text-slate-900 dark:text-white">{warning.nama_produk}</div>
                        <div className="text-[11px] font-mono text-slate-400 mt-0.5">{warning.kode_produk}</div>
                    </div>
                    <div className="grid grid-cols-2 gap-3 tabular-nums">
                        <div className="rounded-xl bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-800 p-3 text-center">
                            <div className="text-[10px] font-semibold text-rose-600 dark:text-rose-400">Qty Diminta</div>
                            <div className="text-xl font-extrabold text-rose-700 dark:text-rose-300">{warning.requested_qty} pcs</div>
                        </div>
                        <div className="rounded-xl bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800 p-3 text-center">
                            <div className="text-[10px] font-semibold text-emerald-600 dark:text-emerald-400">Stok Tersedia</div>
                            <div className="text-xl font-extrabold text-emerald-700 dark:text-emerald-300">
                                {warning.available_qty} pcs
                            </div>
                        </div>
                    </div>
                    <p className="text-[11px] text-slate-500 dark:text-slate-400 leading-relaxed">
                        Jumlah pembelian melebihi stok sistem saat ini. Sesuaikan ke stok tersedia atau tetap lanjutkan bila stok
                        fisik di rak tersedia.
                    </p>
                </div>
                <div className="px-5 py-3.5 bg-slate-50 dark:bg-slate-950 border-t border-slate-200 dark:border-slate-800 flex flex-wrap justify-end gap-2">
                    <button
                        type="button"
                        onClick={onCancel}
                        className="rounded-xl border border-slate-300 dark:border-slate-700 px-3.5 py-2 text-xs font-semibold text-slate-700 dark:text-slate-200"
                    >
                        Batal
                    </button>
                    {warning.available_qty > 0 && (
                        <button
                            type="button"
                            onClick={onAdjustToAvailable}
                            className="rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white px-3.5 py-2 text-xs font-bold"
                        >
                            Sesuaikan ({warning.available_qty} pcs)
                        </button>
                    )}
                    <button
                        type="button"
                        onClick={onForceContinue}
                        className="rounded-xl bg-amber-500 hover:bg-amber-600 text-slate-950 px-3.5 py-2 text-xs font-extrabold"
                    >
                        Tetap Lanjutkan (PIN)
                    </button>
                </div>
            </div>
        </div>
    );
}

export function GlobalDiscountModal({
    discType,
    discValue,
    onChangeType,
    onChangeValue,
    onReset,
    onClose,
    onApply,
}: {
    discType: 'pct' | 'amt';
    discValue: string;
    onChangeType: (t: 'pct' | 'amt') => void;
    onChangeValue: (v: string) => void;
    onReset: () => void;
    onClose: () => void;
    onApply: () => void;
}) {
    return (
        <div className="fixed inset-0 z-[70] bg-slate-950/75 backdrop-blur-xs flex items-center justify-center p-4">
            <div className="w-full max-w-sm rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-2xl overflow-hidden">
                <div className="px-5 py-3.5 bg-slate-900 text-white font-bold text-sm flex items-center justify-between">
                    <span>Diskon Nota Global</span>
                    <button type="button" onClick={onClose} className="text-slate-400 hover:text-white">
                        ✕
                    </button>
                </div>
                <div className="p-5 space-y-3 text-xs">
                    <div className="grid grid-cols-2 gap-1.5 rounded-xl bg-slate-100 dark:bg-slate-800 p-1 font-bold">
                        <button
                            type="button"
                            onClick={() => onChangeType('pct')}
                            className={`py-1.5 rounded-lg ${discType === 'pct' ? 'bg-indigo-600 text-white' : 'text-slate-500'}`}
                        >
                            Persentase (%)
                        </button>
                        <button
                            type="button"
                            onClick={() => onChangeType('amt')}
                            className={`py-1.5 rounded-lg ${discType === 'amt' ? 'bg-indigo-600 text-white' : 'text-slate-500'}`}
                        >
                            Nominal (Rp)
                        </button>
                    </div>
                    <input
                        type="number"
                        min={0}
                        max={discType === 'pct' ? 100 : undefined}
                        autoFocus
                        value={discValue}
                        onChange={(e) => onChangeValue(e.target.value)}
                        placeholder={discType === 'pct' ? 'Contoh: 10 (%)' : 'Contoh: 15000 (Rp)'}
                        className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2.5 text-right text-base font-extrabold tabular-nums"
                    />
                </div>
                <div className="px-5 py-3.5 bg-slate-50 dark:bg-slate-950 border-t border-slate-200 dark:border-slate-800 flex justify-between gap-2">
                    <button
                        type="button"
                        onClick={onReset}
                        className="rounded-xl border border-rose-200 dark:border-rose-800 text-rose-600 px-3 py-2 text-xs font-bold"
                    >
                        Reset 0
                    </button>
                    <div className="flex gap-2">
                        <button
                            type="button"
                            onClick={onClose}
                            className="rounded-xl border border-slate-300 dark:border-slate-700 px-3 py-2 text-xs font-semibold"
                        >
                            Batal
                        </button>
                        <button
                            type="button"
                            onClick={onApply}
                            className="rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white px-4 py-2 text-xs font-bold"
                        >
                            Terapkan
                        </button>
                    </div>
                </div>
            </div>
        </div>
    );
}

export function MobileToolsSheet({
    userName,
    roleName,
    terminalId,
    accessibleOutlets,
    activeOutletId,
    onSelectOutlet,
    hasLastReceipt,
    hasActiveSession,
    heldCount,
    muted,
    showBackofficeShortcut,
    onOpenShiftHistory,
    onReprintLast,
    onOpenPrintConfig,
    onOpenSessionModal,
    onOpenHoldRecall,
    onToggleMute,
    onOpenCustomerDisplay,
    onOpenBackoffice,
    onResetCart,
    onLogout,
    onClose,
}: {
    userName?: string;
    roleName?: string;
    terminalId: string;
    accessibleOutlets: Outlet[];
    activeOutletId: number | null;
    onSelectOutlet: (o: Outlet | null) => void;
    hasLastReceipt: boolean;
    hasActiveSession: boolean;
    heldCount: number;
    muted: boolean;
    showBackofficeShortcut: boolean;
    onOpenShiftHistory: () => void;
    onReprintLast: () => void;
    onOpenPrintConfig: () => void;
    onOpenSessionModal: () => void;
    onOpenHoldRecall: () => void;
    onToggleMute: () => void;
    onOpenCustomerDisplay: () => void;
    onOpenBackoffice: () => void;
    onResetCart: () => void;
    onLogout: () => void;
    onClose: () => void;
}) {
    return (
        <div className="fixed inset-0 z-50 bg-slate-950/75 backdrop-blur-xs flex items-end justify-center lg:hidden">
            <div className="w-full bg-white dark:bg-slate-900 rounded-t-3xl border-t border-slate-200 dark:border-slate-800 p-4 space-y-3 pb-safe max-h-[85dvh] overflow-y-auto">
                <div className="flex items-center justify-between border-b border-slate-100 dark:border-slate-800 pb-2.5">
                    <div>
                        <div className="text-sm font-bold text-slate-900 dark:text-white">{userName}</div>
                        <div className="text-[11px] text-slate-500 dark:text-slate-400">
                            {roleName ?? 'Kasir'} • Terminal {terminalId}
                        </div>
                    </div>
                    <button
                        type="button"
                        onClick={onClose}
                        className="p-2 rounded-xl bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300"
                    >
                        <X className="h-4 w-4" />
                    </button>
                </div>

                {accessibleOutlets.length > 0 && (
                    <div>
                        <label className="block text-[11px] font-bold uppercase text-slate-500 dark:text-slate-400 mb-1">
                            Lokasi Aktif (Outlet / Pameran)
                        </label>
                        <select
                            value={activeOutletId ?? ''}
                            onChange={(e) => {
                                const found = accessibleOutlets.find((o) => String(o.outlet_id) === e.target.value) ?? null;
                                onSelectOutlet(found);
                            }}
                            className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-3 py-2 text-xs font-semibold"
                        >
                            {accessibleOutlets.map((o) => (
                                <option key={o.outlet_id} value={o.outlet_id}>
                                    [{(o.outlet_type || 'STORE').toUpperCase() === 'EXHIBITION' ? 'PAMERAN' : (o.outlet_type || 'STORE').toUpperCase()}] {o.outlet_code} — {o.outlet_name}
                                </option>
                            ))}
                        </select>
                    </div>
                )}

                <div className="grid grid-cols-2 gap-2 text-xs font-semibold">
                    <button
                        type="button"
                        onClick={onOpenShiftHistory}
                        className="rounded-xl border border-slate-200 dark:border-slate-800 p-3 flex items-center gap-2"
                    >
                        <ReceiptText className="h-4 w-4 text-indigo-500" /> Riwayat Shift
                    </button>
                    <button
                        type="button"
                        disabled={!hasLastReceipt}
                        onClick={onReprintLast}
                        className="rounded-xl border border-slate-200 dark:border-slate-800 p-3 flex items-center gap-2 disabled:opacity-40"
                    >
                        <Printer className="h-4 w-4 text-emerald-500" /> Cetak Ulang
                    </button>
                    <button
                        type="button"
                        onClick={onOpenPrintConfig}
                        className="rounded-xl border border-slate-200 dark:border-slate-800 p-3 flex items-center gap-2"
                    >
                        <Bluetooth className="h-4 w-4 text-sky-500" /> Printer BT / LAN
                    </button>
                    <button
                        type="button"
                        onClick={onOpenSessionModal}
                        className="rounded-xl border border-slate-200 dark:border-slate-800 p-3 flex items-center gap-2"
                    >
                        <Wallet className="h-4 w-4 text-amber-500" /> {hasActiveSession ? 'Shift / Kas' : 'Buka Shift'}
                    </button>
                    <button
                        type="button"
                        onClick={onOpenHoldRecall}
                        className="rounded-xl border border-slate-200 dark:border-slate-800 p-3 flex items-center gap-2"
                    >
                        <Clock className="h-4 w-4 text-indigo-500" /> Recall Hold ({heldCount})
                    </button>
                    <button
                        type="button"
                        onClick={onToggleMute}
                        className="rounded-xl border border-slate-200 dark:border-slate-800 p-3 flex items-center gap-2"
                    >
                        {muted ? (
                            <VolumeX className="h-4 w-4 text-rose-500" />
                        ) : (
                            <Volume2 className="h-4 w-4 text-emerald-500" />
                        )}
                        {muted ? 'Suara Mati' : 'Suara Aktif'}
                    </button>
                    <button
                        type="button"
                        onClick={onOpenCustomerDisplay}
                        className="rounded-xl border border-slate-200 dark:border-slate-800 p-3 flex items-center gap-2"
                    >
                        <Monitor className="h-4 w-4 text-indigo-500" /> Buka Display
                    </button>
                    {showBackofficeShortcut && (
                        <button
                            type="button"
                            onClick={onOpenBackoffice}
                            className="rounded-xl bg-indigo-600 text-white p-3 flex items-center gap-2 font-bold"
                        >
                            <LayoutDashboard className="h-4 w-4" /> Backoffice WFA
                        </button>
                    )}
                </div>

                <div className="flex gap-2 pt-2 border-t border-slate-100 dark:border-slate-800">
                    <button
                        type="button"
                        onClick={onResetCart}
                        className="flex-1 rounded-xl border border-rose-200 dark:border-rose-800 text-rose-600 dark:text-rose-400 py-2.5 text-xs font-bold"
                    >
                        Reset Keranjang
                    </button>
                    <button
                        type="button"
                        onClick={onLogout}
                        className="flex-1 rounded-xl bg-rose-600 text-white py-2.5 text-xs font-bold flex items-center justify-center gap-1.5"
                    >
                        <LogOut className="h-3.5 w-3.5" /> Keluar Akun
                    </button>
                </div>
            </div>
        </div>
    );
}