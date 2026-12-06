import { useEffect, useState } from 'react';
import { Database, Server, Tag } from 'lucide-react';
import { formatAppVersion, WEB_APP_VERSION, WEB_BUILD_TIME } from '../../lib/appVersion';
import { useAuthStore } from '../../store/authStore';

interface RuntimeBadgeInfo {
  appEnv: string;
  apiServer: string;
  dbHost: string;
  dbName: string;
  backendVersion: string;
  isProdBackend: boolean;
}

function buildApiUrl(subPath: string): string {
  const rawBase = ((import.meta.env.VITE_API_BASE_URL as string | undefined) ?? '')
    .trim()
    .replace(/\/+$/, '');
  const cleanPath = subPath.startsWith('/') ? subPath : `/${subPath}`;
  if (!rawBase) return `/api/v1${cleanPath}`;
  if (rawBase.endsWith('/api/v1')) return `${rawBase}${cleanPath}`;
  return `${rawBase}/api/v1${cleanPath}`;
}

export function HeaderRuntimeBadges() {
  const accessToken = useAuthStore((s) => s.accessToken);
  const isSuperAdmin = useAuthStore((s) => s.isSuperAdmin);
  const userRoleId = useAuthStore((s) => s.user?.role_id);
  const roleId = useAuthStore((s) => s.role?.role_id);

  const isDeveloper = Boolean(isSuperAdmin || userRoleId === 99 || roleId === 99);
  const [info, setInfo] = useState<RuntimeBadgeInfo | null>(null);

  useEffect(() => {
    let cancelled = false;
    const fallbackHost = typeof window !== 'undefined' ? window.location.host : 'localhost:8080';

    const loadRuntime = async () => {
      // 1. Jika Developer (role_id = 99), ambil info read-only resmi (bekerja di DEV maupun Produksi)
      if (isDeveloper && accessToken) {
        try {
          const res = await fetch(buildApiUrl('/backoffice/dev/runtime-info'), {
            headers: { Authorization: `Bearer ${accessToken}` },
          });
          if (res.ok) {
            const json = await res.json();
            const d = json?.data ?? json;
            if (!cancelled && d) {
              const env = String(d.app_env ?? 'development').trim().toLowerCase();
              const isProd = env === 'production' || env === 'prod';
              setInfo({
                appEnv: env,
                apiServer: String(d.server ?? '').trim() || fallbackHost,
                dbHost: String(d.db_host ?? '').trim(),
                dbName: String(d.db_name ?? '').trim(),
                backendVersion: String(d.version ?? '').trim(),
                isProdBackend: isProd,
              });
              return;
            }
          }
        } catch {
          // fallback ke /health
        }
      }

      // 2. Fallback / non-developer: baca /api/v1/health (hanya mengirim DB saat DEV, aman di Produksi)
      try {
        const res = await fetch(buildApiUrl('/health'));
        if (!res.ok) return;
        const data = await res.json();
        if (cancelled || !data) return;
        const appEnv = String(data.app_env ?? '').trim().toLowerCase();
        const dbName = String(data.database?.name ?? '').trim();
        const dbHost = String(data.database?.host ?? '').trim();
        const apiServer = String(data.server ?? '').trim() || fallbackHost;
        const backendVersion = String(data.version ?? '').trim();
        const isDevBackend = Boolean(appEnv && appEnv !== 'production' && appEnv !== 'prod' && dbName);

        setInfo({
          appEnv: isDevBackend ? appEnv : 'production',
          apiServer,
          dbHost,
          dbName: isDevBackend ? dbName : '',
          backendVersion,
          isProdBackend: !isDevBackend,
        });
      } catch {
        if (!cancelled) setInfo(null);
      }
    };

    void loadRuntime();
    return () => {
      cancelled = true;
    };
  }, [isDeveloper, accessToken]);

  const showDbBadge = Boolean((import.meta.env.DEV || isDeveloper) && info);
  const displayVersion = formatAppVersion(info?.backendVersion || WEB_APP_VERSION);
  const buildSuffix = WEB_BUILD_TIME ? ` (${WEB_BUILD_TIME} WIB)` : '';
  const versionTooltip = info?.backendVersion
    ? `Versi Aplikasi — Web: ${formatAppVersion(WEB_APP_VERSION)}${buildSuffix} | API: ${formatAppVersion(info.backendVersion)}`
    : `Versi Aplikasi Web: ${formatAppVersion(WEB_APP_VERSION)}${buildSuffix}`;

  return (
    <>
      {showDbBadge && info && (
        <span
          title={
            info.isProdBackend
              ? `MODE PRODUKSI | Server API: ${info.apiServer} | DB Host: ${info.dbHost || '-'} | Database: ${info.dbName || 'PRODUCTION'}`
              : `MODE ${info.appEnv.toUpperCase()} | Server API: ${info.apiServer} | DB Host: ${info.dbHost || '-'} | Database: ${info.dbName}`
          }
          className={`hidden md:inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-[10px] font-mono font-bold border max-w-[340px] ${
            info.isProdBackend
              ? 'bg-rose-100 dark:bg-rose-950/70 text-rose-800 dark:text-rose-200 border-rose-300 dark:border-rose-700'
              : 'bg-amber-50 dark:bg-amber-950/60 text-amber-800 dark:text-amber-300 border-amber-300 dark:border-amber-700'
          }`}
        >
          {info.isProdBackend ? (
            <>
              <Database className="h-3 w-3 shrink-0" />
              <span className="truncate">
                PROD • {info.dbHost ? `${info.dbHost} / ` : ''}{info.dbName || 'PRODUCTION'}
              </span>
            </>
          ) : (
            <>
              <Server className="h-3 w-3 shrink-0" />
              <span className="truncate">
                DEV • {info.dbHost || info.apiServer} / {info.dbName}
              </span>
            </>
          )}
        </span>
      )}

      <span
        title={versionTooltip}
        className="hidden sm:inline-flex items-center gap-1 rounded-full px-2 py-1 text-[10px] font-mono font-bold border bg-slate-100 dark:bg-slate-800/80 text-slate-600 dark:text-slate-300 border-slate-200 dark:border-slate-700"
      >
        <Tag className="h-2.5 w-2.5 shrink-0 text-indigo-500 dark:text-indigo-400" />
        <span>{displayVersion}</span>
      </span>
    </>
  );
}