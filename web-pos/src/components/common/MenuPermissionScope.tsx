import { createContext, useContext, type ReactNode } from 'react';
import { Lock, ShieldCheck } from 'lucide-react';
import { useMenuAccess, type ResolvedMenuAccess } from '../../hooks/useMenuAccess';

const MenuPermissionContext = createContext<ResolvedMenuAccess | null>(null);

export function MenuPermissionProvider({
  formName,
  children,
}: {
  formName: string;
  children: ReactNode;
}) {
  const access = useMenuAccess(formName);
  return <MenuPermissionContext.Provider value={access}>{children}</MenuPermissionContext.Provider>;
}

/**
 * Returns the live CRUD permissions for the nearest MenuPermissionProvider.
 * Falls back to safe read-only permissions when rendered outside a provider.
 */
export function useCurrentMenuAccess(): ResolvedMenuAccess {
  const ctx = useContext(MenuPermissionContext);
  if (ctx) return ctx;
  return {
    formName: '',
    roleId: 0,
    isDev: false,
    isAdmin: false,
    canView: true,
    canAdd: true,
    canEdit: true,
    canDelete: false,
    isReadOnly: false,
    hasPermission: () => false,
    isLoading: false,
  };
}

/**
 * Displays a compact status banner when the active user holds partial or read-only permissions
 * on the current ERP module, matching Role Access Matrix (`t_role_menu_access`).
 */
export function MenuPermissionBanner({ access }: { access?: ResolvedMenuAccess }) {
  const ctx = useContext(MenuPermissionContext);
  const perms = access ?? ctx;
  if (!perms || perms.isLoading || perms.isDev) return null;
  if (perms.canView && perms.canAdd && perms.canEdit && perms.canDelete) return null;

  const chip = (label: string, ok: boolean) => (
    <span
      className={`inline-flex items-center rounded-md px-1.5 py-0.5 text-[10px] font-semibold ${
        ok
          ? 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300'
          : 'bg-slate-200/80 text-slate-500 line-through dark:bg-slate-800 dark:text-slate-500'
      }`}
    >
      {label}
    </span>
  );

  return (
    <div
      className={`mb-3 flex flex-wrap items-center justify-between gap-2 rounded-xl border px-3 py-2 text-[11px] ${
        perms.isReadOnly
          ? 'border-amber-300/80 bg-amber-50 text-amber-900 dark:border-amber-800/70 dark:bg-amber-950/30 dark:text-amber-200'
          : 'border-slate-200 bg-slate-50 text-slate-700 dark:border-slate-700 dark:bg-slate-900/60 dark:text-slate-300'
      }`}
    >
      <div className="flex items-center gap-2 font-medium">
        {perms.isReadOnly ? (
          <>
            <Lock className="h-3.5 w-3.5 text-amber-600 dark:text-amber-400" />
            <span>Mode Baca Saja (View Only) — aksi tambah, ubah, dan hapus dikunci sesuai Role Access Matrix.</span>
          </>
        ) : (
          <>
            <ShieldCheck className="h-3.5 w-3.5 text-indigo-600 dark:text-indigo-400" />
            <span>Hak akses modul aktif sesuai Role Access Matrix:</span>
          </>
        )}
      </div>
      <div className="flex items-center gap-1">
        {chip('Lihat', perms.canView)}
        {chip('Tambah', perms.canAdd)}
        {chip('Ubah', perms.canEdit)}
        {chip('Hapus', perms.canDelete)}
      </div>
    </div>
  );
}

/**
 * Conditionally renders or hides UI controls based on live menu CRUD permissions,
 * admin requirement, and optional role boolean flag (`can_manage_inventory`, etc.).
 */
export function RBACGuard({
  action,
  requireAdmin = false,
  requirePermission,
  fallback = null,
  children,
}: {
  action?: 'view' | 'add' | 'edit' | 'delete';
  requireAdmin?: boolean;
  requirePermission?: string;
  fallback?: ReactNode;
  children: ReactNode;
}) {
  const perms = useCurrentMenuAccess();
  if (requireAdmin && !perms.isAdmin) return <>{fallback}</>;
  if (requirePermission && !perms.hasPermission(requirePermission)) return <>{fallback}</>;
  if (action === 'view' && !perms.canView) return <>{fallback}</>;
  if (action === 'add' && !perms.canAdd) return <>{fallback}</>;
  if (action === 'edit' && !perms.canEdit) return <>{fallback}</>;
  if (action === 'delete' && !perms.canDelete) return <>{fallback}</>;
  return <>{children}</>;
}
