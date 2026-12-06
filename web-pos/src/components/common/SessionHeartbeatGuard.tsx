import { useEffect } from 'react';
import { useLocation } from 'react-router-dom';
import { posApi } from '../../lib/api';
import { isPublicNoAuthPath } from '../../lib/publicRoutes';
import { useAuthStore } from '../../store/authStore';

const HEARTBEAT_INTERVAL_MS = 45_000;

/**
 * Mengirim heartbeat ringan setiap 45 detik (dan saat tab kembali aktif)
 * agar status Online/Idle di Backoffice akurat dan sesi yang di-revoke segera terdeteksi.
 * Tidak aktif di halaman publik (mis. /wisata-quran/*, /rate/*, /display/*, /help/*)
 * agar pengunjung publik tidak pernah terkena redirect ke /login.
 */
export function SessionHeartbeatGuard() {
  const { pathname } = useLocation();
  const accessToken = useAuthStore((s) => s.accessToken);
  const isPublicRoute = isPublicNoAuthPath(pathname);

  useEffect(() => {
    if (!accessToken || isPublicRoute) return;

    let cancelled = false;
    const sendBeat = () => {
      if (cancelled || !useAuthStore.getState().accessToken) return;
      void posApi.heartbeat().catch(() => {
        // Error SESSION_REVOKED sudah ditangani otomatis oleh rawFetch
      });
    };

    sendBeat();
    const timer = window.setInterval(sendBeat, HEARTBEAT_INTERVAL_MS);

    const onVisibilityChange = () => {
      if (document.visibilityState === 'visible') {
        sendBeat();
      }
    };
    document.addEventListener('visibilitychange', onVisibilityChange);

    return () => {
      cancelled = true;
      window.clearInterval(timer);
      document.removeEventListener('visibilitychange', onVisibilityChange);
    };
  }, [accessToken, isPublicRoute]);

  return null;
}