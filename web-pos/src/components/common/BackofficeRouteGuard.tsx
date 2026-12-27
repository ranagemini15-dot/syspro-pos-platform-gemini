import type { ReactNode } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { ArrowLeft, ShieldAlert } from 'lucide-react';
import type { BackofficeMenuItem } from '../../lib/backofficeApi';
import {
  ROLE_ID_ADMIN,
  ROLE_ID_CASHIER,
  ROLE_ID_DEVELOPER,
  ROLE_ID_SUPPLIER,
} from '../../lib/roleAccess';

const DEV_ONLY_SETTINGS_SECTIONS = new Set([
  'super-console',
  'system-log',
  'query-console',
  'reset-transactions',
  'backup',
  'restore',
  'updater',
]);

const ADMIN_ONLY_SETTINGS_SECTIONS = new Set([
  'toko',
  'global',
  'kasir',
  'terminal',
  'cfd',
  'communication',
  'integrations',
  'payment-gateway',
  'media-storage',
  'device-allowlist',
  'audit',
]);

const ADMIN_ONLY_PATH_PREFIXES = [
  '/backoffice/users',
  '/backoffice/role-access',
  '/backoffice/menus',
  '/backoffice/company',
  '/backoffice/outlets',
  '/backoffice/release-control',
  '/backoffice/document-designer',
];

function normalizePath(p: string): string {
  const clean = p.split('?')[0].replace(/\/+$/, '');
  return clean || '/backoffice';
}

interface BackofficeRouteGuardProps {
  roleId: number;
  roleName?: string;
  allowedMenus: BackofficeMenuItem[];
  children: ReactNode;
}

/**
 * Enforces menu-matrix & role-isolation access on every /backoffice/* route
 * so direct URL typing cannot bypass sidebar permissions (GEMINI.md §3).
 */
export function BackofficeRouteGuard({
  roleId,
  roleName,
  allowedMenus,
  children,
}: BackofficeRouteGuardProps) {
  const location = useLocation();
  const navigate = useNavigate();

  const currentPath = normalizePath(location.pathname);
  const searchParams = new URLSearchParams(location.search);

  let deniedReason: string | null = null;

  if (roleId === ROLE_ID_DEVELOPER) {
    return <>{children}</>;
  }

  if (roleId === ROLE_ID_SUPPLIER) {
    deniedReason = 'Akun Portal B2B Supplier terisolasi ke /supplier dan tidak dapat membuka Backoffice.';
  } else if (currentPath.startsWith('/backoffice/settings/')) {
    const section = currentPath.slice('/backoffice/settings/'.length).split('/')[0];
    if (DEV_ONLY_SETTINGS_SECTIONS.has(section)) {
      deniedReason = 'Halaman ini khusus Developer / Super Admin (role_id: 99).';
    } else if (ADMIN_ONLY_SETTINGS_SECTIONS.has(section) && roleId !== ROLE_ID_ADMIN) {
      deniedReason = 'Pengaturan sistem ini khusus Administrator (role_id: 1) atau Developer (role_id: 99).';
    } else if (roleId === ROLE_ID_CASHIER && section !== 'hardware' && section !== 'password') {
      deniedReason = 'Kasir (role_id: 2) hanya dapat mengakses Printer/Perangkat Lokal dan Ganti Password/PIN.';
    }
  } else if (roleId === ROLE_ID_CASHIER) {
    deniedReason = 'Kasir (role_id: 2) tidak diizinkan mengakses modul Backoffice selain Printer & Ganti Password.';
  } else if (roleId !== ROLE_ID_ADMIN) {
    if (
      ADMIN_ONLY_PATH_PREFIXES.some((pfx) => currentPath === pfx || currentPath.startsWith(`${pfx}/`)) ||
      (currentPath === '/backoffice/reports' && searchParams.get('tab') === 'fraud')
    ) {
      deniedReason = 'Modul administrasi ini khusus Administrator (role_id: 1) atau Developer (role_id: 99).';
    } else {
      // Check against live t_role_menu_access routes for custom roles (3, 4, 5, 6, 7, ...)
      const allowedPaths = new Set<string>();
      for (const m of allowedMenus) {
        if (m.can_view === false) continue;
        const wr = (m.web_route ?? '').trim();
        if (wr) {
          allowedPaths.add(normalizePath(wr));
        }
      }
      if (allowedPaths.size > 0 && !allowedPaths.has(currentPath)) {
        deniedReason = `Role "${roleName || `role_id ${roleId}`}" belum memiliki hak akses View untuk modul ini.`;
      }
    }
  }

  if (!deniedReason) {
    return <>{children}</>;
  }

  const firstAllowedRoute =
    roleId === ROLE_ID_SUPPLIER
      ? '/supplier'
      : roleId === ROLE_ID_CASHIER
        ? '/backoffice/settings/hardware'
        : allowedMenus.find((m) => m.can_view !== false && Boolean(m.web_route?.trim()))?.web_route || '/pos';

  return (
    <div className="max-w-lg mx-auto my-12 rounded-2xl border border-rose-200 dark:border-rose-900/60 bg-white dark:bg-slate-900 p-6 shadow-sm text-center space-y-4">
      <div className="mx-auto h-12 w-12 rounded-2xl bg-rose-50 dark:bg-rose-950/60 text-rose-600 dark:text-rose-400 flex items-center justify-center">
        <ShieldAlert className="h-6 w-6" />
      </div>
      <div className="space-y-1">
        <h2 className="text-base font-extrabold text-slate-900 dark:text-white">Akses Modul Terbatas (403)</h2>
        <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">{deniedReason}</p>
        <p className="text-[11px] font-mono text-slate-400 pt-1">
          Route: {location.pathname}
          {location.search}
        </p>
      </div>
      <div className="flex items-center justify-center gap-2 pt-1">
        <button
          type="button"
          onClick={() => navigate(firstAllowedRoute, { replace: true })}
          className="inline-flex items-center gap-1.5 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white px-4 py-2 text-xs font-bold shadow-xs"
        >
          <ArrowLeft className="h-3.5 w-3.5" />
          Kembali ke Halaman yang Diizinkan
        </button>
      </div>
    </div>
  );
}
