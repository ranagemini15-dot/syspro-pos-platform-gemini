import { useEffect } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { HelpCircle } from 'lucide-react';

export function resolveContextHelpPath(pathname: string): string {
  if (pathname.startsWith('/pos')) return '/help/kasir-pos';
  if (
    pathname.startsWith('/backoffice/settings/device-allowlist') ||
    pathname.startsWith('/backoffice/settings/terminal') ||
    pathname.startsWith('/backoffice/reports/shifts')
  ) {
    return '/help/supervisor-keamanan';
  }
  if (
    pathname.startsWith('/backoffice/settings/payment-gateway') ||
    pathname.startsWith('/backoffice/settings/integrations') ||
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
    <button
      type="button"
      onClick={handleOpen}
      title="Pusat Bantuan & Panduan (F1)"
      aria-label="Pusat Bantuan (F1)"
      className={
        dark
          ? 'inline-flex items-center gap-1 rounded-full border border-slate-700/80 bg-slate-800/90 hover:bg-indigo-600 hover:border-indigo-500 text-slate-200 hover:text-white px-2.5 py-1.5 text-xs font-bold transition shrink-0'
          : 'inline-flex items-center gap-1 rounded-full border border-slate-200 dark:border-slate-700/80 bg-slate-100 dark:bg-slate-800/90 hover:bg-indigo-600 hover:border-indigo-500 text-slate-700 dark:text-slate-200 hover:text-white px-2.5 py-1.5 text-xs font-bold transition shrink-0'
      }
    >
      <HelpCircle className="h-3.5 w-3.5 shrink-0" />
      <kbd className="font-mono text-[10px] font-extrabold leading-none opacity-85">F1</kbd>
    </button>
  );
}

export function HelpQuickLauncher() {
  const { pathname } = useLocation();
  const navigate = useNavigate();

  const hiddenShortcut =
    pathname.startsWith('/help') ||
    pathname.startsWith('/display') ||
    pathname.startsWith('/rate') ||
    pathname.startsWith('/wisata-quran');

  const isPos = pathname.startsWith('/pos');
  const isLoginOnlyFloating = pathname.startsWith('/login');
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

  // Di /pos dan /backoffice tombol sudah menyatu di header setelah tab user;
  // tombol melayang ringkas (? F1) hanya tampil di /login.
  if (!isLoginOnlyFloating) return null;

  return (
    <button
      type="button"
      onClick={() => navigate('/help')}
      title="Pusat Bantuan & Panduan (F1)"
      aria-label="Pusat Bantuan (F1)"
      className="fixed bottom-4 right-4 z-30 print:hidden inline-flex items-center gap-1 rounded-full border border-indigo-300/80 dark:border-indigo-700 bg-white/95 dark:bg-slate-900/95 hover:bg-indigo-600 hover:text-white dark:hover:bg-indigo-600 text-indigo-700 dark:text-indigo-300 px-2.5 py-1.5 text-xs font-extrabold shadow-md backdrop-blur transition"
    >
      <HelpCircle className="h-3.5 w-3.5 shrink-0" />
      <kbd className="font-mono text-[10px] font-extrabold leading-none">F1</kbd>
    </button>
  );
}