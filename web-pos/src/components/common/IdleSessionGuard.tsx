import { useCallback, useEffect, useRef, useState } from 'react';
import { useLocation } from 'react-router-dom';
import { Clock, LogOut, ShieldAlert } from 'lucide-react';
import { setSessionRevokedNotice } from '../../lib/deviceIdentity';
import { isCashierAuthState, useAuthStore } from '../../store/authStore';

// Durasi batas diam (idle) dalam menit — mudah disesuaikan per kategori role jika diperlukan
const CASHIER_IDLE_MINUTES = 15;
const NON_CASHIER_IDLE_MINUTES = 15;
const WARNING_WINDOW_MS = 60 * 1000;
const ACTIVITY_STORAGE_KEY = 'syspro-pos-last-activity-at';

/**
 * Penjaga Idle Auto-Logout menyeluruh (Kasir, Admin, Developer, Backoffice)
 * layaknya screen saver Windows. Memakai perbandingan waktu jam nyata (wall-clock)
 * sehingga tetap akurat walau layar tablet padam atau laptop masuk mode sleep.
 * Otomatis nonaktif pada halaman publik /display, /rate, dan /login.
 */
export function IdleSessionGuard() {
  const { pathname } = useLocation();
  const accessToken = useAuthStore((s) => s.accessToken);
  const isSuperAdmin = useAuthStore((s) => s.isSuperAdmin);
  const user = useAuthStore((s) => s.user);
  const role = useAuthStore((s) => s.role);
  const scopes = useAuthStore((s) => s.scopes);
  const logout = useAuthStore((s) => s.logout);

  const isPublicOrLoginRoute =
    pathname === '/login' || pathname.startsWith('/display') || pathname.startsWith('/rate');
  const isGuardActive = Boolean(accessToken) && !isPublicOrLoginRoute;

  const isCashier = isCashierAuthState({ isSuperAdmin, user, role, scopes });
  const idleMinutes = isCashier ? CASHIER_IDLE_MINUTES : NON_CASHIER_IDLE_MINUTES;
  const idleTimeoutMs = idleMinutes * 60 * 1000;

  const [countdownSec, setCountdownSec] = useState<number | null>(null);
  const lastActivityRef = useRef<number>(Date.now());
  const lastPersistedRef = useRef<number>(0);
  const warningOpenRef = useRef<boolean>(false);

  const recordActivity = useCallback((force = false) => {
    const now = Date.now();
    lastActivityRef.current = now;
    if (force || now - lastPersistedRef.current >= 3_000) {
      lastPersistedRef.current = now;
      try {
        window.sessionStorage.setItem(ACTIVITY_STORAGE_KEY, String(now));
      } catch {
        // Abaikan jika sessionStorage dibatasi
      }
    }
  }, []);

  const performIdleLogout = useCallback(() => {
    warningOpenRef.current = false;
    setCountdownSec(null);
    try {
      window.sessionStorage.removeItem(ACTIVITY_STORAGE_KEY);
    } catch {
      // Abaikan
    }
    setSessionRevokedNotice(
      `Sesi berakhir otomatis karena tidak ada aktivitas selama ${idleMinutes} menit. Silakan login kembali.`,
    );
    logout();
  }, [idleMinutes, logout]);

  const handleContinueSession = useCallback(() => {
    warningOpenRef.current = false;
    setCountdownSec(null);
    recordActivity(true);
  }, [recordActivity]);

  const handleLogoutNow = useCallback(() => {
    warningOpenRef.current = false;
    setCountdownSec(null);
    try {
      window.sessionStorage.removeItem(ACTIVITY_STORAGE_KEY);
    } catch {
      // Abaikan
    }
    logout();
  }, [logout]);

  useEffect(() => {
    if (!isGuardActive) {
      warningOpenRef.current = false;
      setCountdownSec(null);
      return;
    }

    try {
      const saved = Number(window.sessionStorage.getItem(ACTIVITY_STORAGE_KEY) ?? '0');
      if (saved > 0 && Date.now() - saved < idleTimeoutMs) {
        lastActivityRef.current = saved;
      } else if (saved > 0 && Date.now() - saved >= idleTimeoutMs) {
        performIdleLogout();
        return;
      } else {
        recordActivity(true);
      }
    } catch {
      recordActivity(true);
    }

    const evaluateIdle = () => {
      const elapsed = Date.now() - lastActivityRef.current;
      if (elapsed >= idleTimeoutMs) {
        performIdleLogout();
        return;
      }
      if (elapsed >= idleTimeoutMs - WARNING_WINDOW_MS) {
        const remaining = Math.max(1, Math.ceil((idleTimeoutMs - elapsed) / 1000));
        warningOpenRef.current = true;
        setCountdownSec(remaining);
      } else if (warningOpenRef.current) {
        warningOpenRef.current = false;
        setCountdownSec(null);
      }
    };

    const onUserActivity = () => {
      if (warningOpenRef.current) return;
      recordActivity(false);
    };

    const onVisibilityOrFocus = () => {
      if (document.visibilityState === 'visible') {
        evaluateIdle();
      }
    };

    const activityEvents: Array<keyof WindowEventMap> = [
      'pointerdown',
      'keydown',
      'mousemove',
      'wheel',
      'touchstart',
      'scroll',
    ];
    for (const ev of activityEvents) {
      window.addEventListener(ev, onUserActivity, { passive: true });
    }
    document.addEventListener('visibilitychange', onVisibilityOrFocus);
    window.addEventListener('focus', onVisibilityOrFocus);

    const ticker = window.setInterval(evaluateIdle, 1000);

    return () => {
      window.clearInterval(ticker);
      for (const ev of activityEvents) {
        window.removeEventListener(ev, onUserActivity);
      }
      document.removeEventListener('visibilitychange', onVisibilityOrFocus);
      window.removeEventListener('focus', onVisibilityOrFocus);
    };
  }, [isGuardActive, idleTimeoutMs, performIdleLogout, recordActivity]);

  if (!isGuardActive || countdownSec === null) return null;

  return (
    <div className="fixed inset-0 z-[100] bg-slate-950/75 backdrop-blur-xs flex items-center justify-center p-4">
      <div className="w-full max-w-md rounded-2xl border border-amber-300 dark:border-amber-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-2xl overflow-hidden">
        <div className="bg-amber-500/15 dark:bg-amber-950/60 px-5 py-4 border-b border-amber-200 dark:border-amber-800 flex items-center gap-3">
          <ShieldAlert className="h-5 w-5 text-amber-600 dark:text-amber-400 shrink-0" />
          <div>
            <h2 className="text-sm font-extrabold text-slate-900 dark:text-white">
              Kunci Otomatis — Tidak Ada Aktivitas
            </h2>
            <p className="text-[11px] text-slate-600 dark:text-slate-300">
              Keamanan akun {user?.user_name ?? 'Pengguna'} ({role?.role_name ?? 'POS'})
            </p>
          </div>
        </div>

        <div className="p-5 space-y-4 text-xs">
          <div className="rounded-xl bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-800 p-4 text-center">
            <div className="inline-flex items-center gap-1.5 text-amber-700 dark:text-amber-300 font-semibold">
              <Clock className="h-4 w-4" />
              Sesi akan keluar otomatis dalam
            </div>
            <div className="mt-1 text-3xl font-black font-mono text-amber-600 dark:text-amber-400">
              {countdownSec} detik
            </div>
          </div>

          <p className="text-slate-600 dark:text-slate-400 leading-relaxed">
            Layar tidak aktif mendekati batas <strong>{idleMinutes} menit</strong>. Klik{' '}
            <strong>Lanjutkan Sesi</strong> jika perangkat masih digunakan, atau sistem akan melakukan
            logout otomatis ke halaman login demi keamanan transaksi dan data.
          </p>

          <div className="flex items-center justify-end gap-2 pt-2 border-t border-slate-100 dark:border-slate-800">
            <button
              type="button"
              onClick={handleLogoutNow}
              className="rounded-xl border border-slate-300 dark:border-slate-700 px-3.5 py-2 font-bold text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 inline-flex items-center gap-1.5"
            >
              <LogOut className="h-3.5 w-3.5" />
              Logout Sekarang
            </button>
            <button
              type="button"
              autoFocus
              onClick={handleContinueSession}
              className="rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white px-4 py-2 font-extrabold shadow-xs"
            >
              Lanjutkan Sesi
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}