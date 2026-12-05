import { useEffect } from 'react';
import { posApi } from '../../lib/api';
import { useAuthStore } from '../../store/authStore';

const HEARTBEAT_INTERVAL_MS = 45_000;

/**
 * Mengirim heartbeat ringan setiap 45 detik (dan saat tab kembali aktif)
 * agar status Online/Idle di Backoffice akurat dan sesi yang di-revoke segera terdeteksi.
 */
export function SessionHeartbeatGuard() {
  const accessToken = useAuthStore((s) => s.accessToken);

  useEffect(() => {
    if (!accessToken) return;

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
  }, [accessToken]);

  return null;
}