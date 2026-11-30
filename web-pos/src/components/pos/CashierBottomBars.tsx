import { CreditCard, LayoutGrid, ShoppingCart, Users } from 'lucide-react';
import { formatCurrency } from '../../lib/format';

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

export function CashierShortcutFooter({ onResetCart }: { onResetCart: () => void }) {
    return (
        <footer className="hidden lg:flex h-8 bg-slate-200/90 dark:bg-slate-900 border-t border-slate-300 dark:border-slate-800 px-4 items-center justify-between text-[11px] text-slate-600 dark:text-slate-400 shrink-0">
            <div className="flex items-center gap-3 overflow-x-auto">
                <span>
                    <kbd className="font-mono font-bold">F2</kbd> Scan
                </span>
                <span>
                    <kbd className="font-mono font-bold">F3</kbd> Cari Produk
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
                    <kbd className="font-mono font-bold">F11</kbd> Display
                </span>
                <span>
                    <kbd className="font-mono font-bold">F12</kbd> Bayar
                </span>
                <span>
                    <kbd className="font-mono font-bold">↑↓/Q/Del</kbd> Baris
                </span>
                <span>
                    <kbd className="font-mono font-bold">Ctrl+K</kbd> Menu Cepat
                </span>
            </div>
            <button
                type="button"
                onClick={onResetCart}
                className="text-rose-600 dark:text-rose-400 hover:underline font-semibold shrink-0 ml-2"
            >
                Reset Keranjang
            </button>
        </footer>
    );
}