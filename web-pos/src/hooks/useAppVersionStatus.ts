import { useCallback, useEffect, useRef, useState } from 'react';
import { WEB_APP_VERSION as BUNDLED_APP_VERSION } from '../lib/appVersion';
import {
  applyAppUpdateAndReload,
  SW_UPDATE_EVENT,
} from '../components/common/ServiceWorkerUpdateGuard';

const API_BASE = ((import.meta.env.VITE_API_BASE_URL as string | undefined) ?? '').replace(/\/$/, '');
const POLL_INTERVAL_MS = 60_000;

function normalizeVersion(raw?: string | null): string {
  return String(raw ?? '')
    .trim()
    .replace(/^v/i, '');
}

function getCurrentBundleScriptPath(): string | null {
  if (typeof document === 'undefined') return null;
  const el = document.querySelector<HTMLScriptElement>('script[type="module"][src*="/assets/"]');
  const src = el?.getAttribute('src')?.trim() ?? '';
  if (!src) return null;
  try {
    return new URL(src, window.location.origin).pathname;
  } catch {
    return src;
  }
}

function extractBundlePathFromHtml(html: string): string | null {
  const m = html.match(/src=["']([^"']*\/assets\/index-[^"']+\.js)["']/i);
  if (!m?.[1]) return null;
  try {
    return new URL(m[1], window.location.origin).pathname;
  } catch {
    return m[1];
  }
}

export interface AppVersionStatus {
  clientVersion: string;
  latestVersion: string | null;
  hasUpdate: boolean;
  checking: boolean;
  refreshing: boolean;
  checkNow: () => Promise<void>;
  refreshApp: () => Promise<void>;
}

export function useAppVersionStatus(): AppVersionStatus {
  const clientVersion = normalizeVersion(String(BUNDLED_APP_VERSION || '2.9.1').trim()) || '2.9.1';
  const [latestVersion, setLatestVersion] = useState<string | null>(null);
  const [hasUpdate, setHasUpdate] = useState<boolean>(() =>
    typeof window !== 'undefined' ? Boolean(window.__SYSPRO_SW_WAITING__) : false,
  );
  const [checking, setChecking] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const initialBundleRef = useRef<string | null>(getCurrentBundleScriptPath());
  const inFlightRef = useRef(false);

  const checkNow = useCallback(async () => {
    if (inFlightRef.current || typeof window === 'undefined') return;
    inFlightRef.current = true;
    setChecking(true);
    try {
      let detectedUpdate = Boolean(window.__SYSPRO_SW_WAITING__);
      let detectedVersion: string | null = null;

      // 1. Cek versi terbaru dari Backend /api/v1/health
      try {
        const healthUrl = API_BASE.endsWith('/api/v1')
          ? `${API_BASE}/health`
          : `${API_BASE}/api/v1/health`;
        const res = await fetch(healthUrl, { cache: 'no-store' });
        if (res.ok) {
          const json = await res.json().catch(() => null);
          const srvVer = normalizeVersion(json?.version ?? json?.data?.version ?? json?.app_version);
          if (srvVer) {
            detectedVersion = srvVer;
            if (srvVer !== clientVersion) {
              detectedUpdate = true;
            }
          }
        }
      } catch {
        // abaikan gangguan jaringan sementara
      }

      // 2. Cek perubahan hash bundle JS pada /index.html di produksi
      if (import.meta.env.PROD && initialBundleRef.current) {
        try {
          const htmlRes = await fetch(`/index.html?_v=${Date.now()}`, { cache: 'no-store' });
          if (htmlRes.ok) {
            const html = await htmlRes.text();
            const remoteBundle = extractBundlePathFromHtml(html);
            if (remoteBundle && remoteBundle !== initialBundleRef.current) {
              detectedUpdate = true;
            }
          }
        } catch {
          // abaikan gangguan jaringan sementara
        }
      }

      // 3. Cek Service Worker yang sudah selesai install (waiting)
      if ('serviceWorker' in navigator) {
        try {
          const reg = await navigator.serviceWorker.getRegistration();
          if (reg?.waiting && navigator.serviceWorker.controller) {
            detectedUpdate = true;
          }
        } catch {
          // abaikan
        }
      }

      if (detectedVersion) {
        setLatestVersion(detectedVersion);
      }
      if (detectedUpdate) {
        setHasUpdate(true);
      }
    } finally {
      inFlightRef.current = false;
      setChecking(false);
    }
  }, [clientVersion]);

  useEffect(() => {
    void checkNow();
    const timer = window.setInterval(() => void checkNow(), POLL_INTERVAL_MS);

    const onVisibility = () => {
      if (document.visibilityState === 'visible') {
        void checkNow();
      }
    };
    const onSwAvailable = (ev: Event) => {
      const detail = (ev as CustomEvent<{ version?: string }>).detail;
      if (detail?.version) {
        setLatestVersion(normalizeVersion(detail.version));
      }
      setHasUpdate(true);
    };

    document.addEventListener('visibilitychange', onVisibility);
    window.addEventListener(SW_UPDATE_EVENT, onSwAvailable);
    return () => {
      window.clearInterval(timer);
      document.removeEventListener('visibilitychange', onVisibility);
      window.removeEventListener(SW_UPDATE_EVENT, onSwAvailable);
    };
  }, [checkNow]);

  const refreshApp = useCallback(async () => {
    setRefreshing(true);
    await applyAppUpdateAndReload();
  }, []);

  return {
    clientVersion,
    latestVersion,
    hasUpdate,
    checking,
    refreshing,
    checkNow,
    refreshApp,
  };
}