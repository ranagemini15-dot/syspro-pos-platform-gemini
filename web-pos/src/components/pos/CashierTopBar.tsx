import { HeaderHelpButton } from '../common/HelpQuickLauncher';
import { useNavigate } from 'react-router-dom';
import { useEffect , useRef, useState} from 'react';
import {
    ArrowLeftRight,
    Bluetooth,
    Camera,
    Headphones,
    LayoutDashboard,
    LayoutGrid,
    LogOut,
    Maximize2,
    Menu,
    MessageCircle,
    Minimize2,
    Monitor,
    Printer,
    ReceiptText,
    Volume2,
    VolumeX,
    Wallet,
  ChevronDown,
  KeyRound,
  User,
} from 'lucide-react';
import { ThemeMenuDropdown } from '../layout/ThemeMenuDropdown';
import { PWAInstallBanner } from '../PWAInstallBanner';
import { TenantBrandLogo } from '../common/TenantBrandLogo';
import { useBrandingStore } from '../../store/brandingStore';
import { PORTAL_SWITCH_SHORTCUT } from '../../lib/portalSwitch';
import { detectBrowserOSLabel } from '../../lib/deviceIdentity';
import {
    buildGeneralSupportMessage,
    fetchPublicSupportContacts,
    openWhatsAppChat,
    type PublicSupportContacts,
} from '../../lib/whatsappSupport';
import type { Outlet } from '../../types/pos';

interface CashierTopBarProps {
    terminalId: string;
    accessibleOutlets: Outlet[];
    activeOutlet: Outlet | null;
    onSelectOutlet: (outlet: Outlet | null) => void;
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
    isCustomerDisplayOpen: boolean;
  onToggleCustomerDisplay: () => void;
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
    accessibleOutlets,
    activeOutlet,
    onSelectOutlet,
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
    isCustomerDisplayOpen,
  onToggleCustomerDisplay,
    isFullscreen,
    onToggleFullscreen,
    muted,
    onToggleMuted,
    userName,
    roleName,
    onLogout,
    onOpenMobileMenuSheet,
}: CashierTopBarProps) {
    const branding = useBrandingStore((s) => s.branding);
    const loaded = useBrandingStore((s) => s.loaded);
    const loadSessionBranding = useBrandingStore((s) => s.loadSessionBranding);

    useEffect(() => {
        if (!loaded) void loadSessionBranding();
    }, [loaded, loadSessionBranding]);

  const topBarNavigate = useNavigate();
  const [userMenuOpen, setUserMenuOpen] = useState(false);
  const [supportContacts, setSupportContacts] = useState<PublicSupportContacts | null>(null);
  const userMenuRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!userMenuOpen) return;
    let alive = true;
    void fetchPublicSupportContacts(activeOutlet?.outlet_id).then((res) => {
      if (alive) setSupportContacts(res);
    });
    return () => {
      alive = false;
    };
  }, [userMenuOpen, activeOutlet?.outlet_id]);

  const handleOpenPosSupportWA = (target: 'supervisor' | 'helpdesk') => {
    if (!supportContacts?.enabled) return;
    const phone =
      target === 'supervisor'
        ? supportContacts.supervisor_number || supportContacts.helpdesk_number
        : supportContacts.helpdesk_number || supportContacts.supervisor_number;
    if (!phone) return;
    const outletLabel = activeOutlet
      ? `${activeOutlet.outlet_code} — ${activeOutlet.outlet_name}`
      : supportContacts.outlet_name || '';
    const msg = buildGeneralSupportMessage({
      targetLabel: target === 'supervisor' ? 'Supervisor Outlet' : 'Helpdesk IT',
      userName,
      roleName,
      outletLabel,
      terminalId,
      computerName: detectBrowserOSLabel(),
      pagePath: '/pos',
    });
    setUserMenuOpen(false);
    openWhatsAppChat(phone, msg);
  };

  useEffect(() => {
    if (!userMenuOpen) return;
    const onDown = (e: MouseEvent) => {
      if (userMenuRef.current && !userMenuRef.current.contains(e.target as Node)) {
        setUserMenuOpen(false);
      }
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setUserMenuOpen(false);
    };
    document.addEventListener('mousedown', onDown);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('mousedown', onDown);
      document.removeEventListener('keydown', onKey);
    };
  }, [userMenuOpen]);
    return (
        <header className="h-14 syspro-sidebar bg-slate-900 text-white px-2.5 sm:px-4 flex items-center justify-between gap-2 shrink-0 border-b border-slate-800 pt-safe">
            <div className="flex items-center gap-2 sm:gap-3 min-w-0">
                <TenantBrandLogo size="sm" />
                <div className="leading-tight hidden md:block">
                    <div className="font-bold text-sm tracking-tight">{branding.app_title || 'Syaamil Group'}</div>
                    <div className="text-[10px] text-slate-400 font-mono">{terminalId}</div>
                </div>

                {accessibleOutlets.length > 0 && (
                    <select
                        value={activeOutlet?.outlet_id ?? ''}
                        onChange={(e) => {
                            const found = accessibleOutlets.find((o) => String(o.outlet_id) === e.target.value) ?? null;
                            onSelectOutlet(found);
                        }}
                        title={
                            activeOutlet
                                ? [activeOutlet.entity_name, activeOutlet.branch_name, `${activeOutlet.outlet_code} — ${activeOutlet.outlet_name}`]
                                      .filter(Boolean)
                                      .join(' › ')
                                : 'Pilih Lokasi Outlet / Pameran'
                        }
                        className="rounded-lg bg-slate-800 border border-slate-700 px-2 py-1.5 text-xs text-slate-100 outline-none focus:border-indigo-400 max-w-[155px] sm:max-w-[240px] truncate"
                    >
                        {accessibleOutlets.map((o) => {
                            const tag = (o.outlet_type || 'STORE').toUpperCase() === 'EXHIBITION' ? 'PAMERAN' : (o.outlet_type || 'STORE').toUpperCase();
                            return (
                                <option key={o.outlet_id} value={o.outlet_id}>
                                    [{tag}] {o.outlet_code} — {o.outlet_name}
                                </option>
                            );
                        })}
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
          onClick={onToggleCustomerDisplay}
          title={
            isCustomerDisplayOpen
              ? 'Customer Display AKTIF (ON) — klik untuk menutup (F11)'
              : 'Customer Display NONAKTIF (OFF) — klik untuk membuka di layar kedua (F11)'
          }
          aria-pressed={isCustomerDisplayOpen}
          className={`hidden lg:inline-flex relative p-2 rounded-lg border transition ${
            isCustomerDisplayOpen
              ? 'bg-emerald-600 hover:bg-emerald-500 text-white border-emerald-400/60 shadow-sm shadow-emerald-500/30'
              : 'bg-slate-800 hover:bg-slate-700 text-slate-400 hover:text-slate-200 border-transparent'
          }`}
        >
          <Monitor className="h-3.5 w-3.5" />
          {isCustomerDisplayOpen && (
            <span className="absolute -top-0.5 -right-0.5 h-2 w-2 rounded-full bg-emerald-300 ring-2 ring-slate-900" />
          )}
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

                <div ref={userMenuRef} className="hidden lg:block relative pl-2 border-l border-slate-700/80">
          <button
            type="button"
            onClick={() => setUserMenuOpen((v) => !v)}
            className="flex items-center gap-2.5 rounded-full bg-slate-800/90 hover:bg-slate-700/90 border border-slate-700/80 pl-1.5 pr-3 py-1 transition"
          >
            <div className="h-7 w-7 rounded-full bg-indigo-950/90 border border-indigo-800/70 flex items-center justify-center shrink-0">
              <User className="h-3.5 w-3.5 text-emerald-400" />
            </div>
            <div className="text-left leading-tight min-w-0">
              <div className="text-xs font-bold text-white max-w-[110px] truncate">{userName || 'Kasir'}</div>
              <div className="text-[10px] text-slate-400 max-w-[130px] truncate">{roleName ?? 'Kasir'}</div>
            </div>
            <ChevronDown
              className={`h-3.5 w-3.5 text-slate-400 shrink-0 transition-transform ${
                userMenuOpen ? 'rotate-180' : ''
              }`}
            />
          </button>

          {userMenuOpen && (
            <div className="absolute right-0 mt-2 w-56 rounded-2xl border border-slate-700 bg-slate-900 text-slate-100 shadow-2xl py-1.5 z-50 text-xs">
              <div className="px-3.5 py-2 border-b border-slate-800">
                <div className="font-bold text-white truncate">{userName || 'Kasir'}</div>
                <div className="text-[10px] text-slate-400 truncate">{roleName ?? 'Kasir'} · {terminalId}</div>
              </div>

              {showBackofficeShortcut && (
                <>
                  <button
                    type="button"
                    onClick={() => {
                      setUserMenuOpen(false);
                      onNavigateBackoffice();
                    }}
                    className="w-full px-3.5 py-2 text-left hover:bg-slate-800 flex items-center gap-2 text-slate-200 font-medium"
                  >
                    <LayoutDashboard className="h-3.5 w-3.5 text-indigo-400" />
                    Buka Backoffice
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setUserMenuOpen(false);
                      topBarNavigate('/backoffice/settings/password');
                    }}
                    className="w-full px-3.5 py-2 text-left hover:bg-slate-800 flex items-center gap-2 text-slate-200 font-medium"
                  >
                    <KeyRound className="h-3.5 w-3.5 text-amber-400" />
                    Ganti Password &amp; PIN
                  </button>
                </>
              )}

              <button
                type="button"
                onClick={() => {
                  setUserMenuOpen(false);
                  onOpenSessionModal();
                }}
                className="w-full px-3.5 py-2 text-left hover:bg-slate-800 flex items-center gap-2 text-slate-200 font-medium"
              >
                <Wallet className="h-3.5 w-3.5 text-emerald-400" />
                {hasActiveSession ? `Tutup / Info Shift #${activeSessionId ?? ''}` : 'Buka Shift Kasir (F10)'}
              </button>

              {supportContacts?.enabled &&
                (supportContacts.supervisor_number || supportContacts.helpdesk_number) && (
                  <>
                    <div className="my-1 border-t border-slate-800" />
                    <div className="px-3.5 py-1 text-[10px] font-extrabold uppercase tracking-wider text-emerald-400">
                      Hubungi Support (WhatsApp)
                    </div>
                    {supportContacts.supervisor_number && (
                      <button
                        type="button"
                        onClick={() => handleOpenPosSupportWA('supervisor')}
                        className="w-full px-3.5 py-2 text-left hover:bg-emerald-950/60 flex items-center gap-2 text-emerald-300 font-semibold"
                      >
                        <MessageCircle className="h-3.5 w-3.5 text-emerald-400" />
                        Chat Supervisor Outlet
                      </button>
                    )}
                    {supportContacts.helpdesk_number && (
                      <button
                        type="button"
                        onClick={() => handleOpenPosSupportWA('helpdesk')}
                        className="w-full px-3.5 py-2 text-left hover:bg-emerald-950/60 flex items-center gap-2 text-teal-300 font-semibold"
                      >
                        <Headphones className="h-3.5 w-3.5 text-teal-400" />
                        Chat Helpdesk IT
                      </button>
                    )}
                  </>
                )}

              <div className="my-1 border-t border-slate-800" />
              <button
                type="button"
                onClick={() => {
                  setUserMenuOpen(false);
                  onLogout();
                }}
                className="w-full px-3.5 py-2 text-left hover:bg-rose-500/20 flex items-center gap-2 text-rose-400 font-bold"
              >
                <LogOut className="h-3.5 w-3.5" />
                Keluar (Logout)
              </button>
            </div>
          )}
        </div>

        <HeaderHelpButton dark isPos />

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