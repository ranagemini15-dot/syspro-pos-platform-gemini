import { formatAppTime } from '../../lib/regional';
import { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { useLocation, useNavigate } from 'react-router-dom';
import { CheckCircle2, HelpCircle, RefreshCw, Sparkles, X } from 'lucide-react';
import { useAppVersionStatus } from '../../hooks/useAppVersionStatus';

export function resolveContextHelpPath(pathname: string): string {
  if (pathname.startsWith('/pos')) return '/help/kasir-pos';
  if (pathname.startsWith('/supplier')) return '/help/supplier-b2b-portal';
  if (
    pathname.startsWith('/backoffice/settings/media-storage') ||
    pathname.startsWith('/backoffice/approvals') ||
    pathname.startsWith('/backoffice/sales-o2c') ||
    pathname.startsWith('/backoffice/procurement-p2p') ||
    pathname.startsWith('/backoffice/wms-enterprise') ||
    pathname.startsWith('/backoffice/finance-controlling') ||
    pathname.startsWith('/backoffice/executive-bi')
  ) {
    return '/help/erp-o2c-p2p-media';
  }
  if (
    pathname.startsWith('/backoffice/settings/device-allowlist') ||
    pathname.startsWith('/backoffice/settings/terminal') ||
    pathname.startsWith('/backoffice/reports/shifts')
  ) {
    return '/help/supervisor-keamanan';
  }
  if (
    pathname.startsWith('/backoffice/document-designer') ||
    pathname.startsWith('/backoffice/settings/toko') ||
    pathname.startsWith('/backoffice/settings/kasir') ||
    pathname.startsWith('/backoffice/settings/global') ||
    pathname.startsWith('/backoffice/settings/payment-gateway') ||
    pathname.startsWith('/backoffice/settings/integrations') ||
    pathname.startsWith('/backoffice/settings/communication') ||
    pathname.startsWith('/backoffice/company') ||
    pathname.startsWith('/backoffice/outlets') ||
    pathname.startsWith('/backoffice/users') ||
    pathname.startsWith('/backoffice/role-access') ||
    pathname.startsWith('/backoffice/menus')
  ) {
    return '/help/admin-gateway-rbac';
  }
  if (
    pathname.startsWith('/backoffice/settings/hardware') ||
    pathname.startsWith('/backoffice/settings/cfd')
  ) {
    return '/help/hardware-cfd-troubleshooting';
  }
  if (
    pathname.startsWith('/backoffice/scm') ||
    pathname.startsWith('/backoffice/warehouses') ||
    pathname.startsWith('/backoffice/transaksi') ||
    pathname.startsWith('/backoffice/reports')
  ) {
    return '/help/gudang-scm-laporan';
  }
  if (
    pathname.startsWith('/backoffice/produk') ||
    pathname.startsWith('/backoffice/print-tag-price') ||
    pathname.startsWith('/backoffice/promos') ||
    pathname.startsWith('/backoffice/event-calendar') ||
    pathname.startsWith('/backoffice/release-control') ||
    pathname.startsWith('/backoffice/master')
  ) {
    return '/help/master-promo-wisata';
  }
  return '/help';
}

interface VersionPillProps {
  dark?: boolean;
}

function formatClockID(date: Date): string {
  return formatAppTime(date, true);
}

function CompactVersionBadge({ dark = false }: VersionPillProps) {
  const { clientVersion, latestVersion, hasUpdate, checking, refreshing, checkNow, refreshApp } =
    useAppVersionStatus();

  const [modalOpen, setModalOpen] = useState(false);
  const [lastCheckedAt, setLastCheckedAt] = useState<Date | null>(null);

  useEffect(() => {
    if (!modalOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !refreshing) {
        setModalOpen(false);
      }
    };
    document.addEventListener('keydown', onKeyDown);
    return () => document.removeEventListener('keydown', onKeyDown);
  }, [modalOpen, refreshing]);

  const hasNewerNumber = Boolean(latestVersion && latestVersion !== clientVersion);
  const label = hasUpdate
    ? hasNewerNumber
      ? `v${latestVersion}`
      : `v${clientVersion}`
    : `v${clientVersion}`;

  const tooltip = hasUpdate
    ? hasNewerNumber
      ? `Update versi tersedia (v${clientVersion} -> v${latestVersion}). Klik untuk refresh aplikasi sekarang.`
      : `Pembaruan aplikasi terbaru tersedia (v${clientVersion}). Klik untuk refresh sekarang.`
    : `Versi aplikasi v${clientVersion}${latestVersion ? ` · Server v${latestVersion}` : ''} (Klik untuk cek status versi)`;

  const triggerCheck = () => {
    void checkNow().finally(() => {
      setLastCheckedAt(new Date());
    });
  };

  const handleBadgeClick = () => {
    if (hasUpdate) {
      void refreshApp();
      return;
    }
    setModalOpen(true);
    triggerCheck();
  };

  const versionModal =
    modalOpen && typeof document !== 'undefined'
      ? createPortal(
          <div
            className="fixed inset-0 z-50 bg-slate-950/65 backdrop-blur-xs flex items-center justify-center p-4"
            onClick={() => !refreshing && setModalOpen(false)}
          >
            <div
              role="dialog"
              aria-modal="true"
              aria-labelledby="syspro-version-modal-title"
              className="w-full max-w-sm rounded-2xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-2xl overflow-hidden"
              onClick={(e) => e.stopPropagation()}
            >
              <div className="px-4 py-3 border-b border-slate-100 dark:border-slate-800 flex items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  {checking ? (
                    <RefreshCw className="h-4 w-4 text-indigo-500 animate-spin shrink-0" />
                  ) : hasUpdate ? (
                    <Sparkles className="h-4 w-4 text-amber-500 shrink-0" />
                  ) : (
                    <CheckCircle2 className="h-4 w-4 text-emerald-500 shrink-0" />
                  )}
                  <h3 id="syspro-version-modal-title" className="text-xs font-extrabold tracking-tight">
                    Informasi Versi Aplikasi
                  </h3>
                </div>
                <button
                  type="button"
                  disabled={refreshing}
                  onClick={() => setModalOpen(false)}
                  aria-label="Tutup dialog versi"
                  className="rounded-lg p-1 text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 transition"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>

              <div className="p-4 space-y-3.5 text-xs">
                {checking ? (
                  <div className="rounded-xl border border-indigo-200/80 dark:border-indigo-800/70 bg-indigo-50/60 dark:bg-indigo-950/40 p-3.5 flex items-center gap-3">
                    <RefreshCw className="h-5 w-5 text-indigo-600 dark:text-indigo-400 animate-spin shrink-0" />
                    <div>
                      <div className="font-bold text-slate-900 dark:text-white">
                        Memeriksa pembaruan versi...
                      </div>
                      <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
                        Mengecek sinkronisasi versi Web dan Server API.
                      </div>
                    </div>
                  </div>
                ) : hasUpdate ? (
                  <div className="rounded-xl border border-amber-300 dark:border-amber-700 bg-amber-50 dark:bg-amber-950/50 p-3.5 flex items-start gap-3">
                    <Sparkles className="h-5 w-5 text-amber-600 dark:text-amber-400 shrink-0 mt-0.5" />
                    <div>
                      <div className="font-extrabold text-amber-950 dark:text-amber-200">
                        Pembaruan Versi Tersedia!
                      </div>
                      <p className="text-[11px] text-amber-900/80 dark:text-amber-300 mt-0.5 leading-relaxed">
                        {hasNewerNumber
                          ? `Versi terbaru v${latestVersion} telah tersedia (saat ini v${clientVersion}). Klik tombol di bawah untuk memuat ulang aplikasi.`
                          : 'Rilis terbaru aplikasi telah tersedia di server. Klik tombol di bawah untuk memuat ulang aplikasi.'}
                      </p>
                    </div>
                  </div>
                ) : (
                  <div className="rounded-xl border border-emerald-200 dark:border-emerald-800 bg-emerald-50/70 dark:bg-emerald-950/40 p-3.5 flex items-start gap-3">
                    <CheckCircle2 className="h-5 w-5 text-emerald-600 dark:text-emerald-400 shrink-0 mt-0.5" />
                    <div>
                      <div className="font-extrabold text-emerald-900 dark:text-emerald-200">
                        Anda menggunakan versi terbaru
                      </div>
                      <p className="text-[11px] text-emerald-800/80 dark:text-emerald-300/90 mt-0.5 leading-relaxed">
                        Aplikasi SYSPro POS pada browser ini sudah sinkron dengan rilis terbaru di server.
                      </p>
                    </div>
                  </div>
                )}

                <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/80 dark:bg-slate-950/60 px-3.5 py-2.5 space-y-1.5 text-[11px]">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-slate-500 dark:text-slate-400">Versi Web Aktif</span>
                    <span className="font-mono font-bold text-slate-900 dark:text-white">v{clientVersion}</span>
                  </div>
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-slate-500 dark:text-slate-400">Versi Server API</span>
                    <span className="font-mono font-bold text-indigo-600 dark:text-indigo-400">
                      v{latestVersion || clientVersion}
                    </span>
                  </div>
                  {lastCheckedAt && (
                    <div className="flex items-center justify-between gap-2 pt-1 border-t border-slate-200/70 dark:border-slate-800">
                      <span className="text-slate-400">Terakhir diperiksa</span>
                      <span className="font-mono text-[10px] text-slate-500 dark:text-slate-400">
                        {formatClockID(lastCheckedAt)} WIB
                      </span>
                    </div>
                  )}
                </div>

                <div className="flex items-center justify-end gap-2 pt-1">
                  {hasUpdate ? (
                    <>
                      <button
                        type="button"
                        disabled={refreshing}
                        onClick={() => setModalOpen(false)}
                        className="rounded-xl border border-slate-300 dark:border-slate-700 px-3 py-1.5 font-bold text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 transition"
                      >
                        Nanti
                      </button>
                      <button
                        type="button"
                        disabled={refreshing}
                        onClick={() => void refreshApp()}
                        className="inline-flex items-center gap-1.5 rounded-xl bg-amber-400 hover:bg-amber-300 disabled:opacity-50 text-slate-950 px-3.5 py-1.5 font-extrabold shadow-xs transition"
                      >
                        <RefreshCw className={`h-3.5 w-3.5 ${refreshing ? 'animate-spin' : ''}`} />
                        {refreshing ? 'Memuat Ulang...' : 'Refresh Sekarang'}
                      </button>
                    </>
                  ) : (
                    <>
                      <button
                        type="button"
                        disabled={checking}
                        onClick={triggerCheck}
                        className="inline-flex items-center gap-1.5 rounded-xl border border-slate-300 dark:border-slate-700 px-3 py-1.5 font-bold text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 disabled:opacity-50 transition"
                      >
                        <RefreshCw className={`h-3 w-3 ${checking ? 'animate-spin' : ''}`} />
                        Cek Ulang
                      </button>
                      <button
                        type="button"
                        onClick={() => setModalOpen(false)}
                        className="rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white px-4 py-1.5 font-extrabold transition"
                      >
                        Tutup
                      </button>
                    </>
                  )}
                </div>
              </div>
            </div>
          </div>,
          document.body,
        )
      : null;

  return (
    <>
      <button
        type="button"
        onClick={handleBadgeClick}
        disabled={refreshing}
        title={tooltip}
        aria-label={tooltip}
        className={
          hasUpdate
            ? 'inline-flex items-center justify-center gap-1 rounded-full bg-amber-400 hover:bg-amber-300 text-slate-950 border border-amber-300 px-1.5 py-[1px] text-[9px] font-mono font-extrabold leading-tight shadow-xs animate-pulse cursor-pointer transition'
            : dark
              ? 'inline-flex items-center justify-center gap-0.5 rounded-full bg-slate-800/80 hover:bg-slate-700 text-slate-400 hover:text-slate-200 border border-slate-700/70 px-1.5 py-[1px] text-[9px] font-mono font-semibold leading-tight cursor-pointer transition'
              : 'inline-flex items-center justify-center gap-0.5 rounded-full bg-slate-100 dark:bg-slate-800/80 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-500 dark:text-slate-400 border border-slate-200 dark:border-slate-700/70 px-1.5 py-[1px] text-[9px] font-mono font-semibold leading-tight cursor-pointer transition'
        }
      >
        {(hasUpdate || checking || refreshing) && (
          <RefreshCw className={`h-2.5 w-2.5 shrink-0 ${checking || refreshing ? 'animate-spin' : ''}`} />
        )}
        <span>{refreshing ? 'Reload...' : label}</span>
      </button>
      {versionModal}
    </>
  );
}

interface HeaderHelpButtonProps {
  dark?: boolean;
  isPos?: boolean;
}

export function HeaderHelpButton({ dark = false, isPos = false }: HeaderHelpButtonProps) {
  const { pathname } = useLocation();
  const navigate = useNavigate();
  const targetPath = resolveContextHelpPath(pathname);

  const handleOpen = () => {
    if (isPos || pathname.startsWith('/pos')) {
      window.open(targetPath, '_blank', 'noopener,noreferrer');
      return;
    }
    navigate(targetPath);
  };

  return (
    <div className="inline-flex flex-col items-center justify-center gap-0.5 shrink-0">
      <button
        type="button"
        onClick={handleOpen}
        title="Pusat Bantuan & Panduan (F1)"
        aria-label="Pusat Bantuan (F1)"
        className={
          dark
            ? 'inline-flex items-center justify-center gap-1 rounded-full border border-slate-700/80 bg-slate-800/90 hover:bg-indigo-600 hover:border-indigo-500 text-slate-200 hover:text-white px-2 py-0.5 text-xs font-bold leading-none transition w-full'
            : 'inline-flex items-center justify-center gap-1 rounded-full border border-slate-200 dark:border-slate-700/80 bg-slate-100 dark:bg-slate-800/90 hover:bg-indigo-600 hover:border-indigo-500 text-slate-700 dark:text-slate-200 hover:text-white px-2 py-0.5 text-xs font-bold leading-none transition w-full'
        }
      >
        <HelpCircle className="h-3.5 w-3.5 shrink-0" />
        <kbd className="font-mono text-[10px] font-extrabold leading-none opacity-85">F1</kbd>
      </button>
      <CompactVersionBadge dark={dark} />
    </div>
  );
}

export function HelpQuickLauncher() {
  const { pathname } = useLocation();
  const navigate = useNavigate();

  const hiddenShortcut =
    pathname.startsWith('/help') ||
    pathname.startsWith('/display') ||
    pathname.startsWith('/rate') ||
    pathname.startsWith('/wisata-quran') ||
    pathname.startsWith('/supplier');

  const isPos = pathname.startsWith('/pos');
  const isLoginOnlyFloating = pathname.startsWith('/login') || pathname.startsWith('/supplier/login');
  const targetPath = resolveContextHelpPath(pathname);

  useEffect(() => {
    if (hiddenShortcut) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'F1') {
        e.preventDefault();
        if (isPos) {
          window.open(targetPath, '_blank', 'noopener,noreferrer');
        } else {
          navigate(targetPath);
        }
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [hiddenShortcut, isPos, navigate, targetPath]);

  // Di /pos dan /backoffice tombol ? F1 + badge versi sudah menyatu di header setelah tab user;
  // di /login tampil ringkas di pojok kanan bawah.
  if (!isLoginOnlyFloating) return null;

  return (
    <div className="fixed bottom-4 right-4 z-30 print:hidden inline-flex flex-col items-center gap-1">
      <button
        type="button"
        onClick={() => navigate('/help')}
        title="Pusat Bantuan & Panduan (F1)"
        aria-label="Pusat Bantuan (F1)"
        className="inline-flex items-center justify-center gap-1 rounded-full border border-indigo-300/80 dark:border-indigo-700 bg-white/95 dark:bg-slate-900/95 hover:bg-indigo-600 hover:text-white dark:hover:bg-indigo-600 text-indigo-700 dark:text-indigo-300 px-2.5 py-1 text-xs font-extrabold shadow-md backdrop-blur transition"
      >
        <HelpCircle className="h-3.5 w-3.5 shrink-0" />
        <kbd className="font-mono text-[10px] font-extrabold leading-none">F1</kbd>
      </button>
      <CompactVersionBadge />
    </div>
  );
}