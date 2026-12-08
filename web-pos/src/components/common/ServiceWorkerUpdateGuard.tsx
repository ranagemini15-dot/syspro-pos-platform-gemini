import { useEffect, useState } from 'react';
import { RefreshCw, X } from 'lucide-react';

export const SW_UPDATE_EVENT = 'syspro:sw-update-available';

const SW_RELOAD_GUARD_KEY = 'syspro-pos-sw-reloaded-at';
const SW_RELOAD_COOLDOWN_MS = 15_000;
const SW_UPDATE_POLL_MS = 5 * 60_000;

declare global {
  interface Window {
    __SYSPRO_SW_WAITING__?: boolean;
  }
}

let activeWaitingWorker: ServiceWorker | null = null;

function setGlobalSwWaiting(worker: ServiceWorker | null): void {
  activeWaitingWorker = worker;
  if (typeof window !== 'undefined') {
    window.__SYSPRO_SW_WAITING__ = Boolean(worker);
  }
}

function hasActivePosCart(): boolean {
  try {
    if (typeof window === 'undefined') return false;
    if (!window.location.pathname.startsWith('/pos')) return false;
    const raw = sessionStorage.getItem('syspro-pos-cart-draft');
    if (!raw) return false;
    const parsed = JSON.parse(raw) as { state?: { lines?: unknown[] } };
    return Array.isArray(parsed?.state?.lines) && parsed.state.lines.length > 0;
  } catch {
    return false;
  }
}

/**
 * Mengaktifkan Service Worker versi baru yang sedang menunggu dan me-reload aplikasi.
 * Digunakan oleh banner update maupun hook useAppVersionStatus.
 */
export async function applyAppUpdateAndReload(): Promise<void> {
  if (typeof window === 'undefined') return;
  try {
    sessionStorage.removeItem(SW_RELOAD_GUARD_KEY);
  } catch {
    // Abaikan jika sessionStorage dibatasi
  }

  let worker = activeWaitingWorker;
  if (!worker && 'serviceWorker' in navigator) {
    try {
      const reg = await navigator.serviceWorker.getRegistration('/sw.js');
      worker = reg?.waiting ?? null;
    } catch {
      // Abaikan kegagalan pembacaan registrasi
    }
  }

  if (worker) {
    worker.postMessage({ type: 'SKIP_WAITING' });
    window.setTimeout(() => {
      window.location.reload();
    }, 1500);
    return;
  }

  window.location.reload();
}

/**
 * Memantau pembaruan Service Worker (/sw.js) di produksi.
 * - Jika halaman idle / keranjang kosong: otomatis aktifkan SW baru dan reload 1x (anti-loop 15 dtk).
 * - Jika kasir memiliki item aktif di /pos: tunda reload, beri tahu useAppVersionStatus, dan tampilkan banner.
 */
export function ServiceWorkerUpdateGuard() {
  const [updateBannerOpen, setUpdateBannerOpen] = useState(false);
  const [applying, setApplying] = useState(false);

  useEffect(() => {
    if (!import.meta.env.PROD || typeof window === 'undefined' || !('serviceWorker' in navigator)) {
      return;
    }

    const sw = navigator.serviceWorker;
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
        // Lanjut reload jika sessionStorage dibatasi
      }
      hasReloaded = true;
      window.location.reload();
    };

    const onControllerChange = () => {
      setGlobalSwWaiting(null);
      triggerSafeReload();
    };
    sw.addEventListener('controllerchange', onControllerChange);

    const handleWaitingWorker = (worker: ServiceWorker | null) => {
      if (!worker || !sw.controller) return;
      setGlobalSwWaiting(worker);
      window.dispatchEvent(new CustomEvent(SW_UPDATE_EVENT));
      if (hasActivePosCart()) {
        setUpdateBannerOpen(true);
      } else {
        worker.postMessage({ type: 'SKIP_WAITING' });
      }
    };

    const onUpdateFound = () => {
      const installing = registration?.installing;
      if (!installing) return;
      installing.addEventListener('statechange', () => {
        if (installing.state === 'installed' && sw.controller) {
          handleWaitingWorker(installing);
        }
      });
    };

    const checkForUpdate = () => {
      if (cancelled || !registration) return;
      if (registration.waiting) {
        handleWaitingWorker(registration.waiting);
        return;
      }
      void registration.update().catch(() => {});
    };

    void sw
      .register('/sw.js', { updateViaCache: 'none' })
      .then((reg) => {
        if (cancelled) return;
        registration = reg;
        if (reg.waiting) {
          handleWaitingWorker(reg.waiting);
        }
        reg.addEventListener('updatefound', onUpdateFound);
        void reg.update().catch(() => {});
      })
      .catch(() => {
        // Abaikan jika browser membatasi Service Worker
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

  if (!updateBannerOpen) return null;

  const handleApplyUpdate = () => {
    setApplying(true);
    void applyAppUpdateAndReload();
  };

  return (
    <div className="fixed top-3 left-1/2 -translate-x-1/2 z-[70] w-[calc(100%-1.5rem)] max-w-lg">
      <div className="rounded-2xl border border-indigo-400/60 bg-slate-900/95 text-white shadow-2xl px-4 py-3 flex items-center justify-between gap-3 backdrop-blur-sm">
        <div className="min-w-0">
          <div className="text-xs font-extrabold text-indigo-300">
            Pembaruan SYSPro POS Tersedia
          </div>
          <p className="text-[11px] text-slate-300 leading-snug">
            Selesaikan transaksi kasir yang sedang berjalan, lalu klik Perbarui agar versi terbaru aktif.
          </p>
        </div>
        <div className="flex items-center gap-1.5 shrink-0">
          <button
            type="button"
            disabled={applying}
            onClick={handleApplyUpdate}
            className="rounded-xl bg-indigo-500 hover:bg-indigo-400 disabled:opacity-60 text-white px-3 py-1.5 text-xs font-extrabold inline-flex items-center gap-1.5"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${applying ? 'animate-spin' : ''}`} />
            {applying ? 'Memuat...' : 'Perbarui'}
          </button>
          <button
            type="button"
            disabled={applying}
            onClick={() => setUpdateBannerOpen(false)}
            title="Tutup sementara"
            className="rounded-lg p-1.5 text-slate-400 hover:text-white hover:bg-slate-800"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
      </div>
    </div>
  );
}