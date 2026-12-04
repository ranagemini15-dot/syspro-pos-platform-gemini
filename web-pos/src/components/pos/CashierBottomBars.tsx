import { useEffect, useState } from 'react';
import { Clock, CreditCard, LayoutGrid, MapPin, Monitor, Printer, ShoppingCart, Users } from 'lucide-react';
import { formatCurrency } from '../../lib/format';
import { PORTAL_SWITCH_SHORTCUT } from '../../lib/portalSwitch';
import { getPrintBridgeCandidates } from '../../lib/printBridge';
import type { Outlet } from '../../types/pos';

export type CashierMobileTab = 'keranjang' | 'katalog' | 'detail';

interface CashierMobileBottomBarProps {
    displayItemsCount: number;
    totalQty: number;
    customerName?: string | null;
    totalSaved: number;
    grandTotal: number;
    canCheckout: boolean;
    onOpenCheckout: () => void;
    isTablet: boolean;
    mobileTab: CashierMobileTab;
    onChangeMobileTab: (tab: CashierMobileTab) => void;
    hasDetailBadge: boolean;
}

export function CashierMobileBottomBar({
    displayItemsCount,
    totalQty,
    customerName,
    totalSaved,
    grandTotal,
    canCheckout,
    onOpenCheckout,
    isTablet,
    mobileTab,
    onChangeMobileTab,
    hasDetailBadge,
}: CashierMobileBottomBarProps) {
    return (
        <div className="lg:hidden bg-white dark:bg-slate-900 border-t border-slate-200 dark:border-slate-800 shrink-0 pb-safe">
            {displayItemsCount > 0 && (
                <div className="px-3 py-2 bg-slate-900 text-white flex items-center justify-between gap-3 border-b border-slate-800">
                    <div className="min-w-0 tabular-nums">
                        <div className="text-[10px] text-slate-400">
                            {totalQty} pcs {customerName ? `• ${customerName}` : ''}
                            {totalSaved > 0 ? ` • Hemat ${formatCurrency(totalSaved)}` : ''}
                        </div>
                        <div className="text-lg font-extrabold leading-tight truncate">{formatCurrency(grandTotal)}</div>
                    </div>
                    <button
                        type="button"
                        disabled={!canCheckout}
                        onClick={onOpenCheckout}
                        className="rounded-xl bg-emerald-500 hover:bg-emerald-400 active:scale-95 disabled:opacity-40 text-slate-950 px-5 py-2.5 text-sm font-extrabold flex items-center gap-1.5 shadow shrink-0"
                    >
                        <CreditCard className="h-4 w-4" />
                        BAYAR
                    </button>
                </div>
            )}

            <div className={`grid ${isTablet ? 'grid-cols-2' : 'grid-cols-3'} text-[11px] font-bold`}>
                {!isTablet && (
                    <button
                        type="button"
                        onClick={() => onChangeMobileTab('katalog')}
                        className={`py-2.5 flex flex-col items-center justify-center gap-0.5 transition ${mobileTab === 'katalog'
                            ? 'text-indigo-600 dark:text-indigo-400 bg-indigo-50/60 dark:bg-indigo-950/30'
                            : 'text-slate-500 dark:text-slate-400'
                            }`}
                    >
                        <LayoutGrid className="h-4 w-4" />
                        <span>Katalog</span>
                    </button>
                )}
                <button
                    type="button"
                    onClick={() => onChangeMobileTab('keranjang')}
                    className={`py-2.5 flex flex-col items-center justify-center gap-0.5 relative transition ${(isTablet ? mobileTab !== 'detail' : mobileTab === 'keranjang')
                        ? 'text-indigo-600 dark:text-indigo-400 bg-indigo-50/60 dark:bg-indigo-950/30'
                        : 'text-slate-500 dark:text-slate-400'
                        }`}
                >
                    <div className="relative">
                        <ShoppingCart className="h-4 w-4" />
                        {totalQty > 0 && (
                            <span className="absolute -top-1.5 -right-3 px-1.5 rounded-full bg-emerald-600 text-white text-[9px] font-extrabold tabular-nums">
                                {totalQty}
                            </span>
                        )}
                    </div>
                    <span>{isTablet ? 'Kasir & Katalog' : 'Keranjang'}</span>
                </button>
                <button
                    type="button"
                    onClick={() => onChangeMobileTab('detail')}
                    className={`py-2.5 flex flex-col items-center justify-center gap-0.5 relative transition ${mobileTab === 'detail'
                        ? 'text-indigo-600 dark:text-indigo-400 bg-indigo-50/60 dark:bg-indigo-950/30'
                        : 'text-slate-500 dark:text-slate-400'
                        }`}
                >
                    <div className="relative">
                        <Users className="h-4 w-4" />
                        {hasDetailBadge && (
                            <span className="absolute -top-0.5 -right-1.5 h-2 w-2 rounded-full bg-amber-500" />
                        )}
                    </div>
                    <span>Member &amp; Promo</span>
                </button>
            </div>
        </div>
    );
}

export function CashierShortcutFooter({
    nowClock,
    activeOutlet,
    onOpenCustomerDisplay,
    onResetCart,
    showBackofficeShortcut = false,
    onNavigateBackoffice,
}: {
    nowClock: Date;
    activeOutlet: Outlet | null;
    onOpenCustomerDisplay: () => void;
    onResetCart: () => void;
    showBackofficeShortcut?: boolean;
    onNavigateBackoffice?: () => void;
}) {
    const [bridgeOnline, setBridgeOnline] = useState<boolean | null>(null);

    const checkBridge = async () => {
        const candidates = getPrintBridgeCandidates();
        for (const baseUrl of candidates) {
            try {
                const controller = new AbortController();
                const timer = window.setTimeout(() => controller.abort(), 1400);
                const res = await fetch(`${baseUrl}/health`, { signal: controller.signal });
                window.clearTimeout(timer);
                if (res.ok) {
                    setBridgeOnline(true);
                    return;
                }
            } catch {
                // coba kandidat berikutnya
            }
        }
        setBridgeOnline(false);
    };

    useEffect(() => {
        void checkBridge();
        const interval = window.setInterval(() => {
            void checkBridge();
        }, 6000);
        return () => window.clearInterval(interval);
    }, []);

    return (
        <footer className="hidden lg:flex h-9 bg-slate-200/90 dark:bg-slate-900 border-t border-slate-300 dark:border-slate-800 px-3 items-center justify-between text-[11px] text-slate-600 dark:text-slate-400 shrink-0 gap-2">
            <div className="flex items-center gap-2.5 overflow-x-auto no-scrollbar min-w-0">
                <span>
                    <kbd className="font-mono font-bold">F2</kbd> Scan
                </span>
                <span>
                    <kbd className="font-mono font-bold">F3</kbd> Cari
                </span>
                <span>
                    <kbd className="font-mono font-bold">F4</kbd> Riwayat
                </span>
                <span>
                    <kbd className="font-mono font-bold">F6</kbd> Member
                </span>
                <span>
                    <kbd className="font-mono font-bold">F7</kbd> Karyawan
                </span>
                <span>
                    <kbd className="font-mono font-bold">F8</kbd> Hold
                </span>
                <span>
                    <kbd className="font-mono font-bold">F9</kbd> Recall
                </span>
                <span>
                    <kbd className="font-mono font-bold">F10</kbd> Shift
                </span>
                <span>
                    <kbd className="font-mono font-bold">F12</kbd> Bayar
                </span>
                <span>
                    <kbd className="font-mono font-bold">↑↓/Q/Del</kbd> Baris
                </span>
                <span>
                    <kbd className="font-mono font-bold">Ctrl+K</kbd> Menu
                </span>
                {showBackofficeShortcut && (
                    <button
                        type="button"
                        onClick={onNavigateBackoffice}
                        title={`Kembali ke halaman Backoffice terakhir (${PORTAL_SWITCH_SHORTCUT})`}
                        className="inline-flex items-center gap-1 text-indigo-700 dark:text-indigo-400 hover:underline font-semibold shrink-0"
                    >
                        <kbd className="font-mono font-bold">{PORTAL_SWITCH_SHORTCUT}</kbd>
                        <span>Backoffice</span>
                    </button>
                )}
                <button
                    type="button"
                    onClick={onOpenCustomerDisplay}
                    title="Buka Customer Display (Alt+D / F11)"
                    className="inline-flex items-center gap-1 text-indigo-700 dark:text-indigo-400 hover:underline font-semibold shrink-0"
                >
                    <Monitor className="h-3 w-3" />
                    <kbd className="font-mono font-bold">Alt+D</kbd>
                    <span>Display</span>
                </button>
            </div>

            <div className="flex items-center gap-2.5 shrink-0">
                {activeOutlet && (
                    <span
                        title={[activeOutlet.entity_name, activeOutlet.branch_name, `${activeOutlet.outlet_code} — ${activeOutlet.outlet_name}`]
                            .filter(Boolean)
                            .join(' › ')}
                        className="inline-flex items-center gap-1.5 rounded-lg bg-white/80 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 px-2 py-0.5 text-[11px] font-semibold text-slate-700 dark:text-slate-200 max-w-[260px] truncate"
                    >
                        <MapPin className="h-3 w-3 text-emerald-600 dark:text-emerald-400 shrink-0" />
                        <span className="uppercase text-[10px] font-extrabold text-indigo-600 dark:text-indigo-400 shrink-0">
                            {(activeOutlet.outlet_type || 'STORE').toUpperCase() === 'EXHIBITION' ? 'PAMERAN' : activeOutlet.outlet_type || 'STORE'}
                        </span>
                        <span className="truncate">
                            {activeOutlet.branch_name ? `${activeOutlet.branch_name} • ` : ''}
                            {activeOutlet.outlet_code}
                        </span>
                    </span>
                )}

                <span
                    title="Jam Sistem Kasir (WIB)"
                    className="inline-flex items-center gap-1 rounded-lg bg-slate-300/60 dark:bg-slate-800 px-2 py-0.5 font-mono text-[11px] font-bold text-slate-800 dark:text-slate-200 tabular-nums shrink-0"
                >
                    <Clock className="h-3 w-3 text-indigo-600 dark:text-indigo-400" />
                    {nowClock.toLocaleTimeString('id-ID')}
                </span>

                <button
                    type="button"
                    onClick={() => void checkBridge()}
                    title={
                        bridgeOnline
                            ? 'Print Bridge Aktif (127.0.0.1:9100) — Klik untuk cek ulang'
                            : 'Print Bridge Tidak Aktif — Pasang installer di Pengaturan Hardware atau klik untuk cek ulang'
                    }
                    className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-[10px] font-extrabold border transition ${bridgeOnline === true
                            ? 'bg-emerald-100/90 dark:bg-emerald-950/70 text-emerald-800 dark:text-emerald-300 border-emerald-300 dark:border-emerald-700'
                            : bridgeOnline === false
                                ? 'bg-rose-100/90 dark:bg-rose-950/70 text-rose-800 dark:text-rose-300 border-rose-300 dark:border-rose-700'
                                : 'bg-slate-100 dark:bg-slate-800 text-slate-500 border-slate-300 dark:border-slate-700'
                        }`}
                >
                    <span
                        className={`h-1.5 w-1.5 rounded-full ${bridgeOnline === true
                                ? 'bg-emerald-500 animate-pulse'
                                : bridgeOnline === false
                                    ? 'bg-rose-500'
                                    : 'bg-slate-400'
                            }`}
                    />
                    <Printer className="h-3 w-3" />
                    <span>
                        Bridge: {bridgeOnline === true ? 'ON' : bridgeOnline === false ? 'OFF' : '...'}
                    </span>
                </button>

                <button
                    type="button"
                    onClick={onResetCart}
                    className="text-rose-600 dark:text-rose-400 hover:underline font-semibold shrink-0"
                >
                    Reset
                </button>
            </div>
        </footer>
    );
}