import {
    ArrowLeftRight,
    Bluetooth,
    Camera,
    LayoutDashboard,
    LayoutGrid,
    LogOut,
    Maximize2,
    Menu,
    MessageCircle,
    Minimize2,
    Monitor,
    MonitorOff,
    Printer,
    ReceiptText,
    Store,
    Volume2,
    VolumeX,
    Wallet,
} from 'lucide-react';
import { ThemeMenuDropdown } from '../layout/ThemeMenuDropdown';
import { PWAInstallBanner } from '../PWAInstallBanner';
import { PORTAL_SWITCH_SHORTCUT } from '../../lib/portalSwitch';
import type { Outlet, Pameran } from '../../types/pos';

interface CashierTopBarProps {
    terminalId: string;
    nowClock: Date;
    accessibleOutlets: Outlet[];
    activeOutlet: Outlet | null;
    onSelectOutlet: (outlet: Outlet | null) => void;
    accessiblePameran: Pameran[];
    activePameran: Pameran | null;
    onSelectPameran: (pameran: Pameran | null) => void;
    showQuickCatalog: boolean;
    onToggleQuickCatalog: () => void;
    onOpenCameraScanner: () => void;
    onOpenMobilePrintModal: () => void;
    hasLastReceipt: boolean;
    lastReceiptCode: string | null;
    onReprintLast: () => void;
    onOpenShiftHistory: () => void;
    onSendWhatsAppReceipt: () => void;
    hasActiveSession: boolean;
    activeSessionId?: number | null;
    onOpenCashflowModal: () => void;
    onOpenSessionModal: () => void;
    isOnline: boolean;
    offlineTotal: number;
    offlineConflict: number;
    onManualOfflineSync: () => void;
    showBackofficeShortcut: boolean;
    onNavigateBackoffice: () => void;
    onOpenCustomerDisplay: () => void;
    onCloseCustomerDisplay: () => void;
    isFullscreen: boolean;
    onToggleFullscreen: () => void;
    muted: boolean;
    onToggleMuted: () => void;
    userName?: string;
    roleName?: string;
    onLogout: () => void;
    onOpenMobileMenuSheet: () => void;
}

export function CashierTopBar({
    terminalId,
    nowClock,
    accessibleOutlets,
    activeOutlet,
    onSelectOutlet,
    accessiblePameran,
    activePameran,
    onSelectPameran,
    showQuickCatalog,
    onToggleQuickCatalog,
    onOpenCameraScanner,
    onOpenMobilePrintModal,
    hasLastReceipt,
    lastReceiptCode,
    onReprintLast,
    onOpenShiftHistory,
    onSendWhatsAppReceipt,
    hasActiveSession,
    activeSessionId,
    onOpenCashflowModal,
    onOpenSessionModal,
    isOnline,
    offlineTotal,
    offlineConflict,
    onManualOfflineSync,
    showBackofficeShortcut,
    onNavigateBackoffice,
    onOpenCustomerDisplay,
    onCloseCustomerDisplay,
    isFullscreen,
    onToggleFullscreen,
    muted,
    onToggleMuted,
    userName,
    roleName,
    onLogout,
    onOpenMobileMenuSheet,
}: CashierTopBarProps) {
    return (
        <header className="h-14 bg-slate-900 text-white px-2.5 sm:px-4 flex items-center justify-between gap-2 shrink-0 border-b border-slate-800 pt-safe">
            <div className="flex items-center gap-2 sm:gap-3 min-w-0">
                <div className="h-8 w-8 rounded-xl bg-gradient-to-br from-indigo-500 to-violet-600 flex items-center justify-center shrink-0 shadow">
                    <Store className="h-4 w-4 text-white" />
                </div>
                <div className="leading-tight hidden md:block">
                    <div className="font-bold text-sm tracking-tight">SYSPro POS</div>
                    <div className="text-[10px] text-slate-400 font-mono">
                        {terminalId} • {nowClock.toLocaleTimeString('id-ID')}
                    </div>
                </div>

                {accessibleOutlets.length > 0 && (
                    <select
                        value={activeOutlet?.outlet_id ?? ''}
                        onChange={(e) => {
                            const found = accessibleOutlets.find((o) => String(o.outlet_id) === e.target.value) ?? null;
                            onSelectOutlet(found);
                        }}
                        className="rounded-lg bg-slate-800 border border-slate-700 px-2 py-1.5 text-xs text-slate-100 outline-none focus:border-indigo-400 max-w-[135px] sm:max-w-[200px] truncate"
                    >
                        {accessibleOutlets.map((o) => (
                            <option key={o.outlet_id} value={o.outlet_id}>
                                {o.outlet_code} — {o.outlet_name}
                            </option>
                        ))}
                    </select>
                )}

                {accessiblePameran.length > 0 && (
                    <select
                        value={activePameran?.kode_pameran ?? ''}
                        onChange={(e) => {
                            const found = accessiblePameran.find((p) => p.kode_pameran === e.target.value) ?? null;
                            onSelectPameran(found);
                        }}
                        className="rounded-lg bg-slate-800 border border-slate-700 px-2.5 py-1.5 text-xs text-slate-100 outline-none focus:border-indigo-400 hidden xl:block"
                    >
                        <option value="">Tanpa Pameran</option>
                        {accessiblePameran.map((p) => (
                            <option key={p.kode_pameran} value={p.kode_pameran}>
                                Pameran: {p.kode_pameran} — {p.nama_pameran}
                            </option>
                        ))}
                    </select>
                )}
            </div>

            <div className="flex items-center gap-1 sm:gap-1.5 shrink-0">
                <PWAInstallBanner compact />

                <button
                    type="button"
                    onClick={onToggleQuickCatalog}
                    title="Toggle Panel Katalog Cepat"
                    className={`hidden lg:flex px-2.5 py-1.5 rounded-lg text-xs font-semibold items-center gap-1.5 transition ${showQuickCatalog ? 'bg-indigo-600 text-white' : 'bg-slate-800 hover:bg-slate-700 text-slate-200'
                        }`}
                >
                    <LayoutGrid className="h-3.5 w-3.5" />
                    <span>Katalog</span>
                </button>

                <button
                    type="button"
                    onClick={onOpenCameraScanner}
                    title="Scan Barcode via Kamera HP / Tablet"
                    className="px-2.5 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold flex items-center gap-1.5 shadow-xs"
                >
                    <Camera className="h-3.5 w-3.5" />
                    <span className="hidden sm:inline">Scan</span>
                </button>

                <button
                    type="button"
                    onClick={onOpenMobilePrintModal}
                    title="Pengaturan Printer Bluetooth, Print Bridge LAN & E-Receipt"
                    className="p-2 rounded-lg bg-slate-800 hover:bg-slate-700 text-sky-400"
                >
                    <Bluetooth className="h-3.5 w-3.5" />
                </button>

                <button
                    type="button"
                    onClick={onReprintLast}
                    disabled={!hasLastReceipt}
                    title={lastReceiptCode ? `Cetak ulang ${lastReceiptCode}` : 'Belum ada struk terakhir'}
                    className="hidden md:flex px-2.5 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 disabled:opacity-40 text-xs font-medium text-slate-200 items-center gap-1.5"
                >
                    <Printer className="h-3.5 w-3.5 text-emerald-400" />
                    <span className="hidden xl:inline">Struk Terakhir</span>
                </button>

                <button
                    type="button"
                    onClick={onOpenShiftHistory}
                    title="Riwayat Transaksi Shift Hari Ini (F4)"
                    className="hidden md:flex px-2.5 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-xs font-medium text-indigo-300 items-center gap-1.5"
                >
                    <ReceiptText className="h-3.5 w-3.5" />
                    <span className="hidden xl:inline">Riwayat (F4)</span>
                </button>

                {hasLastReceipt && (
                    <button
                        type="button"
                        onClick={onSendWhatsAppReceipt}
                        title={`Kirim struk ${lastReceiptCode ?? ''} via WhatsApp`}
                        className="hidden sm:flex px-2.5 py-1.5 rounded-lg bg-emerald-600/20 hover:bg-emerald-600/35 border border-emerald-500/30 text-xs font-semibold text-emerald-300 items-center gap-1"
                    >
                        <MessageCircle className="h-3.5 w-3.5" />
                        <span className="hidden xl:inline">WA</span>
                    </button>
                )}

                {hasActiveSession && (
                    <button
                        type="button"
                        onClick={onOpenCashflowModal}
                        title="Catat Kas Masuk / Kas Keluar / Setor Brankas (t_arus_kas)"
                        className="hidden lg:flex px-2.5 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-xs font-semibold text-sky-300 items-center gap-1.5"
                    >
                        <ArrowLeftRight className="h-3.5 w-3.5" />
                        <span>Kas Shift</span>
                    </button>
                )}

                <button
                    type="button"
                    onClick={onManualOfflineSync}
                    title="Status Koneksi PWA & Antrean Offline IndexedDB"
                    className={`px-2 py-1.5 rounded-lg text-[11px] font-bold flex items-center gap-1 border ${isOnline
                            ? offlineConflict > 0
                                ? 'bg-rose-500/20 text-rose-300 border-rose-500/40'
                                : offlineTotal > 0
                                    ? 'bg-amber-500/20 text-amber-300 border-amber-500/30'
                                    : 'bg-emerald-500/15 text-emerald-300 border-emerald-500/30'
                            : 'bg-rose-500/20 text-rose-300 border-rose-500/30'
                        }`}
                >
                    <span className={`h-2 w-2 rounded-full ${isOnline ? 'bg-emerald-400' : 'bg-rose-400 animate-pulse'}`} />
                    <span className="hidden xl:inline">{isOnline ? 'Online' : 'Offline'}</span>
                    {offlineTotal > 0 && (
                        <span
                            className={`px-1 rounded ${offlineConflict > 0 ? 'bg-rose-500 text-white' : 'bg-amber-500 text-slate-950'
                                }`}
                        >
                            {offlineTotal}
                        </span>
                    )}
                </button>

                <button
                    type="button"
                    onClick={onOpenSessionModal}
                    className={`px-2 sm:px-2.5 py-1.5 rounded-lg text-xs font-semibold flex items-center gap-1 transition ${hasActiveSession
                            ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/30 hover:bg-emerald-500/30'
                            : 'bg-amber-500/20 text-amber-300 border border-amber-500/30 hover:bg-amber-500/30'
                        }`}
                >
                    <Wallet className="h-3.5 w-3.5" />
                    <span className="hidden sm:inline">
                        {hasActiveSession ? `Shift #${activeSessionId ?? ''}` : 'Buka Shift'}
                    </span>
                </button>

                {showBackofficeShortcut && (
                    <button
                        type="button"
                        onClick={onNavigateBackoffice}
                        title={`Kembali ke Backoffice terakhir (${PORTAL_SWITCH_SHORTCUT})`}
                        className="hidden md:flex px-2.5 py-1.5 rounded-lg bg-indigo-600/90 hover:bg-indigo-600 text-xs font-semibold text-white items-center gap-1.5 transition"
                    >
                        <LayoutDashboard className="h-3.5 w-3.5 shrink-0" />
                        <span>Backoffice</span>
                        <kbd className="hidden xl:inline-block rounded bg-indigo-800/80 border border-indigo-400/30 px-1 py-0.5 font-mono text-[10px] font-bold text-indigo-100 leading-none">
                            {PORTAL_SWITCH_SHORTCUT}
                        </kbd>
                    </button>
                )}

                <button
                    type="button"
                    onClick={onOpenCustomerDisplay}
                    title="Buka Customer Display (F11)"
                    className="hidden lg:inline-flex p-2 rounded-lg bg-slate-800 hover:bg-slate-700 text-indigo-400"
                >
                    <Monitor className="h-3.5 w-3.5" />
                </button>
                <button
                    type="button"
                    onClick={onCloseCustomerDisplay}
                    title="Tutup Customer Display"
                    className="hidden lg:inline-flex p-2 rounded-lg bg-slate-800 hover:bg-rose-600 text-rose-400 hover:text-white transition"
                >
                    <MonitorOff className="h-3.5 w-3.5" />
                </button>

                <button
                    type="button"
                    onClick={onToggleFullscreen}
                    title={isFullscreen ? 'Keluar Layar Penuh' : 'Mode Layar Penuh (Kiosk)'}
                    className="hidden md:inline-flex p-2 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-300"
                >
                    {isFullscreen ? (
                        <Minimize2 className="h-3.5 w-3.5 text-amber-400" />
                    ) : (
                        <Maximize2 className="h-3.5 w-3.5" />
                    )}
                </button>

                <button
                    type="button"
                    onClick={onToggleMuted}
                    title={muted ? 'Nyalakan suara scan' : 'Matikan suara scan'}
                    className="hidden lg:inline-flex p-2 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-300"
                >
                    {muted ? (
                        <VolumeX className="h-3.5 w-3.5 text-rose-400" />
                    ) : (
                        <Volume2 className="h-3.5 w-3.5 text-emerald-400" />
                    )}
                </button>

                <ThemeMenuDropdown />

                <div className="hidden lg:flex items-center gap-2 pl-2 border-l border-slate-700">
                    <div className="text-right leading-tight">
                        <div className="text-xs font-semibold">{userName}</div>
                        <div className="text-[10px] text-slate-400">{roleName ?? 'Kasir'}</div>
                    </div>
                    <button
                        type="button"
                        onClick={onLogout}
                        title="Keluar"
                        className="p-2 rounded-lg hover:bg-rose-500/20 text-slate-300 hover:text-rose-300"
                    >
                        <LogOut className="h-4 w-4" />
                    </button>
                </div>

                <button
                    type="button"
                    onClick={onOpenMobileMenuSheet}
                    className="lg:hidden p-2 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200"
                    aria-label="Menu Kasir Lainnya"
                >
                    <Menu className="h-4 w-4" />
                </button>
            </div>
        </header>
    );
}