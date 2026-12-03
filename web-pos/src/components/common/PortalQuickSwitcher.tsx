import { useEffect, useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { ArrowLeftRight, LayoutDashboard, ShoppingCart } from 'lucide-react';
import { useAuthStore } from '../../store/authStore';
import {
  canRoleAccessBackoffice,
  canRoleAccessCashier,
  resolveSessionRoleId,
} from '../../lib/roleAccess';
import {
  getLastBackofficeRoute,
  isPortalSwitchShortcut,
  PORTAL_SWITCH_SHORTCUT,
  saveLastBackofficeRoute,
} from '../../lib/portalSwitch';

interface SwitchToast {
  target: 'pos' | 'backoffice';
  label: string;
}

/**
 * Global keyboard shortcut handler (Alt+P) that lets Supervisors/Admins with BOTH
 * portal access switch instantaneously between Backoffice (e.g. Reports) and POS Cashier
 * while preserving the exact last visited Backoffice route.
 */
export function PortalQuickSwitcher() {
  const navigate = useNavigate();
  const location = useLocation();
  const { accessToken, user, role, scopes, menus } = useAuthStore();
  const [toast, setToast] = useState<SwitchToast | null>(null);

  const roleId = resolveSessionRoleId(user?.role_id, role?.role_id, scopes);
  const menusCount = menus?.length ?? 0;
  const canSwitchPortal =
    Boolean(accessToken) &&
    canRoleAccessBackoffice(roleId, role, menusCount) &&
    canRoleAccessCashier(roleId, role, menusCount);

  // Continuously remember the active Backoffice route + query parameters
  useEffect(() => {
    if (location.pathname.startsWith('/backoffice')) {
      saveLastBackofficeRoute(location.pathname, location.search);
    }
  }, [location.pathname, location.search]);

  useEffect(() => {
    if (!toast) return;
    const timer = window.setTimeout(() => setToast(null), 2000);
    return () => window.clearTimeout(timer);
  }, [toast]);

  useEffect(() => {
    if (!canSwitchPortal) return;

    const onKeyDown = (e: KeyboardEvent) => {
      if (e.repeat || !isPortalSwitchShortcut(e)) return;

      const inBackoffice = location.pathname.startsWith('/backoffice');
      const inCashier = location.pathname === '/pos';
      if (!inBackoffice && !inCashier) return;

      e.preventDefault();
      e.stopPropagation();

      if (inBackoffice) {
        saveLastBackofficeRoute(location.pathname, location.search);
        navigate('/pos');
        setToast({
          target: 'pos',
          label: `Mode Kasir POS aktif • Tekan ${PORTAL_SWITCH_SHORTCUT} untuk kembali ke Backoffice`,
        });
      } else {
        const targetRoute = getLastBackofficeRoute();
        navigate(targetRoute);
        setToast({
          target: 'backoffice',
          label: `Kembali ke Backoffice • Tekan ${PORTAL_SWITCH_SHORTCUT} untuk ke Kasir POS`,
        });
      }
    };

    window.addEventListener('keydown', onKeyDown, true);
    return () => window.removeEventListener('keydown', onKeyDown, true);
  }, [canSwitchPortal, location.pathname, location.search, navigate]);

  if (!toast) return null;

  return (
    <div className="fixed bottom-12 left-1/2 -translate-x-1/2 z-[90] pointer-events-none px-4">
      <div
        className={`inline-flex items-center gap-2 rounded-full px-4 py-2 text-xs font-bold shadow-2xl border backdrop-blur-md transition-all ${
          toast.target === 'pos'
            ? 'bg-emerald-600/95 text-white border-emerald-400/50'
            : 'bg-indigo-600/95 text-white border-indigo-400/50'
        }`}
      >
        {toast.target === 'pos' ? (
          <ShoppingCart className="h-3.5 w-3.5 shrink-0" />
        ) : (
          <LayoutDashboard className="h-3.5 w-3.5 shrink-0" />
        )}
        <span>{toast.label}</span>
        <ArrowLeftRight className="h-3 w-3 opacity-80 shrink-0" />
      </div>
    </div>
  );
}
