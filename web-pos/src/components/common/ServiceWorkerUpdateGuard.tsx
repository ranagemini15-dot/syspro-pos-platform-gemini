import { useEffect } from 'react';

export const SW_UPDATE_EVENT = 'syspro:sw-update-available';
const SW_UPDATE_POLL_MS = 3 * 60_000;

declare global {
  interface Window {
    __SYSPRO_SW_WAITING__?: boolean;
  }
}

export function notifySwUpdateAvailable(version?: string) {
  if (typeof window === 'undefined') return;
  window.__SYSPRO_SW_WAITING__ = true;
  window.dispatchEvent(
    new CustomEvent<{ version?: string }>(SW_UPDATE_EVENT, {
      detail: version ? { version } : {},
    }),
  );
}

/**
 * Mengaktifkan Service Worker yang menunggu (SKIP_WAITING), membersihkan cache versi lama
 * (tetap menjaga cache media offline CFD), lalu me-reload halaman ke versi terbaru.
 */
export async function applyAppUpdateAndReload(): Promise<void> {
  if (typeof window === 'undefined') return;

  try {
    if ('caches' in window) {
      const keys = await window.caches.keys();
      await Promise.all(
        keys
          .filter((k) => !/cfd|media|playlist/i.test(k))
          .map((k) => window.caches.delete(k).catch(() => false)),
      );
    }
  } catch {
    // abaikan jika Cache Storage dibatasi browser
  }

  try {
    if ('serviceWorker' in navigator) {
      const reg = await navigator.serviceWorker.getRegistration();
      if (reg?.waiting) {
        let reloaded = false;
        const doReload = () => {
          if (reloaded) return;
          reloaded = true;
          window.location.reload();
        };
        navigator.serviceWorker.addEventListener('controllerchange', doReload, { once: true });
        reg.waiting.postMessage({ type: 'SKIP_WAITING' });
        window.setTimeout(doReload, 700);
        return;
      }
    }
  } catch {
    // lanjut fallback reload biasa
  }

  window.location.reload();
}

/**
 * Memantau pembaruan Service Worker (/sw.js) di produksi.
 * Alih-alih memaksa reload mendadak saat kasir bertransaksi, komponen ini memberi sinyal
 * ke badge versi di bawah tombol F1 agar berubah warna dan siap diklik untuk refresh.
 */
export function ServiceWorkerUpdateGuard() {
  useEffect(() => {
    if (!import.meta.env.PROD || typeof window === 'undefined' || !('serviceWorker' in navigator)) {
      return;
    }

    const sw = navigator.serviceWorker;
    let cancelled = false;
    let registration: ServiceWorkerRegistration | undefined;

    const inspectWaiting = (reg: ServiceWorkerRegistration) => {
      if (reg.waiting && sw.controller) {
        notifySwUpdateAvailable();
      }
    };

    const onUpdateFound = () => {
      const installing = registration?.installing;
      if (!installing) return;
      installing.addEventListener('statechange', () => {
        if (installing.state === 'installed' && sw.controller) {
          notifySwUpdateAvailable();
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
        inspectWaiting(reg);
        reg.addEventListener('updatefound', onUpdateFound);
        void reg.update().catch(() => {});
      })
      .catch(() => {
        // abaikan jika registrasi SW ditolak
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
      document.removeEventListener('visibilitychange', onVisibilityChange);
      registration?.removeEventListener('updatefound', onUpdateFound);
    };
  }, []);

  return null;
}