import { useEffect } from 'react';

const SW_RELOAD_GUARD_KEY = 'syspro-pos-sw-reloaded-at';
const SW_RELOAD_COOLDOWN_MS = 15_000;
const SW_UPDATE_POLL_MS = 5 * 60_000;

/**
 * Memantau pembaruan Service Worker (/sw.js) di produksi dan me-reload halaman
 * tepat satu kali begitu Service Worker versi baru mengambil alih kontrol (controllerchange).
 */
export function ServiceWorkerUpdateGuard() {
  useEffect(() => {
    if (!import.meta.env.PROD || typeof window === 'undefined' || !('serviceWorker' in navigator)) {
      return;
    }

    const sw = navigator.serviceWorker;
    // Hanya auto-reload jika sebelumnya sudah ada SW aktif (bukan instalasi perdana)
    const hadController = Boolean(sw.controller);
    let hasReloaded = false;
    let cancelled = false;
    let registration: ServiceWorkerRegistration | undefined;

    const triggerSafeReload = () => {
      if (!hadController || hasReloaded) return;
      try {
        const lastAt = Number(sessionStorage.getItem(SW_RELOAD_GUARD_KEY) ?? '0');
        if (lastAt > 0 && Date.now() - lastAt < SW_RELOAD_COOLDOWN_MS) {
          return;
        }
        sessionStorage.setItem(SW_RELOAD_GUARD_KEY, String(Date.now()));
      } catch {
        // Lanjut reload jika sessionStorage dibatasi browser
      }
      hasReloaded = true;
      window.location.reload();
    };

    const onControllerChange = () => {
      triggerSafeReload();
    };
    sw.addEventListener('controllerchange', onControllerChange);

    const activateWaiting = (reg: ServiceWorkerRegistration) => {
      if (reg.waiting && sw.controller) {
        reg.waiting.postMessage({ type: 'SKIP_WAITING' });
      }
    };

    const onUpdateFound = () => {
      const installing = registration?.installing;
      if (!installing) return;
      installing.addEventListener('statechange', () => {
        if (installing.state === 'installed' && sw.controller) {
          installing.postMessage({ type: 'SKIP_WAITING' });
        }
      });
    };

    const checkForUpdate = () => {
      if (cancelled || !registration) return;
      void registration.update().catch(() => {});
    };

    void sw
      .register('/sw.js', { updateViaCache: 'none' })
      .then((reg) => {
        if (cancelled) return;
        registration = reg;
        activateWaiting(reg);
        reg.addEventListener('updatefound', onUpdateFound);
        void reg.update().catch(() => {});
      })
      .catch(() => {
        // Abaikan jika registrasi SW ditolak (misal mode private/sandbox)
      });

    const pollTimer = window.setInterval(checkForUpdate, SW_UPDATE_POLL_MS);

    const onVisibilityChange = () => {
      if (document.visibilityState === 'visible') {
        checkForUpdate();
      }
    };
    document.addEventListener('visibilitychange', onVisibilityChange);

    return () => {
      cancelled = true;
      window.clearInterval(pollTimer);
      sw.removeEventListener('controllerchange', onControllerChange);
      document.removeEventListener('visibilitychange', onVisibilityChange);
      registration?.removeEventListener('updatefound', onUpdateFound);
    };
  }, []);

  return null;
}