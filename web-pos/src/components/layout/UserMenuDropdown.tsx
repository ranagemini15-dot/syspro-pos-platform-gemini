import { useEffect, useRef, useState } from 'react';
import { ChevronDown, KeyRound, LogOut, Shield, Terminal, User } from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import { useAuthStore } from '../../store/authStore';
import { isDeveloperRole, resolveSessionRoleId } from '../../lib/roleAccess';

export function UserMenuDropdown() {
  const navigate = useNavigate();
  const { user, role, scopes, logout } = useAuthStore();
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    const onDocClick = (e: MouseEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener('mousedown', onDocClick);
    return () => document.removeEventListener('mousedown', onDocClick);
  }, []);

  const roleId = resolveSessionRoleId(user?.role_id, role?.role_id, scopes);
  const isDev = isDeveloperRole(roleId);

  const handleLogout = () => {
    logout();
    navigate('/login', { replace: true });
  };

  return (
    <div ref={ref} className="relative">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        className="inline-flex items-center gap-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-1.5 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-700"
      >
        <span className="h-6 w-6 rounded-full bg-indigo-100 dark:bg-indigo-950 text-indigo-700 dark:text-indigo-300 flex items-center justify-center">
          <User className="h-3.5 w-3.5" />
        </span>
        <div className="text-left hidden sm:block leading-tight">
          <div className="font-bold text-slate-900 dark:text-slate-100">{user?.user_name ?? 'User'}</div>
          <div className="text-[10px] text-slate-500 dark:text-slate-400">
            {role?.role_name ?? `Role #${user?.role_id ?? '-'}`}
          </div>
        </div>
        <ChevronDown className="h-3.5 w-3.5 text-slate-400" />
      </button>

      {open && (
        <div className="absolute right-0 mt-2 w-64 rounded-2xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 shadow-xl z-40 p-3 space-y-3 text-xs">
          <div className="border-b border-slate-100 dark:border-slate-800 pb-2.5">
            <div className="font-bold text-slate-900 dark:text-slate-100">{user?.user_name}</div>
            <div className="text-slate-500 dark:text-slate-400 mt-0.5 flex items-center gap-1.5">
              <Shield className="h-3.5 w-3.5 text-indigo-500" />
              <span>
                {role?.role_name ?? 'Operasional'} (role_id: {user?.role_id ?? '-'})
              </span>
            </div>
            {isDev && (
              <span className="mt-1.5 inline-block rounded-full bg-purple-100 dark:bg-purple-950/70 text-purple-700 dark:text-purple-300 px-2 py-0.5 text-[10px] font-bold">
                Super Developer Maintenance (99)
              </span>
            )}
          </div>

          <div className="text-[11px] text-slate-500 dark:text-slate-400 space-y-1">
            <div>
              Scope Level:{' '}
              <strong className="text-slate-800 dark:text-slate-200">{user?.user_scope_level || 'OUTLET'}</strong>
            </div>
            <div>
              Jumlah Scope Wilayah: <strong className="text-slate-800 dark:text-slate-200">{scopes.length}</strong>
            </div>
          </div>

          <div className="space-y-1.5 pt-1">
            {isDev && (
              <button
                type="button"
                onClick={() => {
                  setOpen(false);
                  navigate('/backoffice/settings/super-console');
                }}
                className="w-full flex items-center justify-center gap-1.5 rounded-xl bg-rose-600 hover:bg-rose-700 text-white py-2 font-bold shadow-xs"
              >
                <Terminal className="h-3.5 w-3.5" />
                Super Admin Console
              </button>
            )}
            <button
              type="button"
              onClick={() => {
                setOpen(false);
                navigate('/backoffice/settings/password');
              }}
              className="w-full flex items-center justify-center gap-1.5 rounded-xl bg-indigo-50 dark:bg-indigo-950/50 hover:bg-indigo-100 dark:hover:bg-indigo-950 text-indigo-700 dark:text-indigo-300 py-2 font-bold"
            >
              <KeyRound className="h-3.5 w-3.5" />
              Ganti Password &amp; PIN
            </button>
            <button
              type="button"
              onClick={handleLogout}
              className="w-full flex items-center justify-center gap-1.5 rounded-xl bg-rose-50 dark:bg-rose-950/50 hover:bg-rose-100 dark:hover:bg-rose-950 text-rose-700 dark:text-rose-300 py-2 font-bold"
            >
              <LogOut className="h-3.5 w-3.5" />
              Logout Aman
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
