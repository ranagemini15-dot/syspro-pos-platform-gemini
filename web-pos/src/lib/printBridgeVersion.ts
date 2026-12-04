import { getPrintBridgeCandidates } from './printBridge';

export const FALLBACK_LATEST_BRIDGE_VERSION = '2.8-1to1';

export interface BridgeManifest {
  version: string;
  windows_zip: string;
  mac_zip: string;
}

export interface BridgeHealthStatus {
  state: 'checking' | 'on' | 'off';
  activeUrl: string;
  service: string;
  installedVersion: string;
  latestVersion: string;
  isLegacyNode: boolean;
  hasUpdate: boolean;
  isMac: boolean;
  downloadUrl: string;
  downloadFileName: string;
}

export function isMacOSClient(): boolean {
  if (typeof navigator === 'undefined') return false;
  const ua = `${navigator.platform ?? ''} ${navigator.userAgent ?? ''}`;
  return /Mac|Macintosh/i.test(ua) && !/iPhone|iPad|iPod/i.test(ua);
}

/** Mengubah "2.7-1to1" -> "v2.7" agar ringkas di badge */
export function formatShortBridgeVersion(rawVersion?: string | null): string {
  const clean = (rawVersion ?? '').trim();
  if (!clean) return '';
  const m = clean.match(/(\d+(?:\.\d+){1,2})/);
  return m ? `v${m[1]}` : `v${clean}`;
}

function parseVersionNums(raw?: string | null): number[] {
  const m = (raw ?? '').trim().match(/(\d+)(?:\.(\d+))?(?:\.(\d+))?/);
  if (!m) return [0, 0, 0];
  return [Number(m[1] || 0), Number(m[2] || 0), Number(m[3] || 0)];
}

/** Mengembalikan -1 jika installed < latest, 0 jika sama, 1 jika lebih baru */
export function compareBridgeVersions(installed?: string | null, latest?: string | null): number {
  const a = parseVersionNums(installed);
  const b = parseVersionNums(latest);
  for (let i = 0; i < 3; i++) {
    if (a[i] < b[i]) return -1;
    if (a[i] > b[i]) return 1;
  }
  return 0;
}

export function isBridgeUpdateAvailable(
  installedVersion: string,
  latestVersion: string,
  isLegacyNode: boolean,
): boolean {
  if (isLegacyNode) return true;
  if (!installedVersion.trim()) return true;
  return compareBridgeVersions(installedVersion, latestVersion) < 0;
}

let cachedManifest: { data: BridgeManifest; fetchedAt: number } | null = null;

export async function fetchLatestBridgeManifest(force = false): Promise<BridgeManifest> {
  if (!force && cachedManifest && Date.now() - cachedManifest.fetchedAt < 60_000) {
    return cachedManifest.data;
  }
  const fallback: BridgeManifest = {
    version: FALLBACK_LATEST_BRIDGE_VERSION,
    windows_zip: '/downloads/SYSPro-PrintBridge-Setup.zip',
    mac_zip: '/downloads/SYSPro-PrintBridge-Mac.zip',
  };
  try {
    const res = await fetch(`/downloads/print-bridge-version.json?t=${Date.now()}`, {
      cache: 'no-store',
    });
    if (res.ok) {
      const json = (await res.json().catch(() => null)) as Partial<BridgeManifest> | null;
      if (json?.version) {
        const merged: BridgeManifest = {
          version: json.version.trim(),
          windows_zip: json.windows_zip || fallback.windows_zip,
          mac_zip: json.mac_zip || fallback.mac_zip,
        };
        cachedManifest = { data: merged, fetchedAt: Date.now() };
        return merged;
      }
    }
  } catch {
    // pakai fallback
  }
  cachedManifest = { data: fallback, fetchedAt: Date.now() };
  return fallback;
}

export function resolveDownloadTarget(manifest: BridgeManifest, customWinUrl?: string): {
  isMac: boolean;
  downloadUrl: string;
  downloadFileName: string;
} {
  const isMac = isMacOSClient();
  const origin = typeof window !== 'undefined' && window.location?.origin ? window.location.origin : '';
  const winUrl = (customWinUrl ?? '').trim() || `${origin}${manifest.windows_zip}`;
  const macUrl =
    (customWinUrl ?? '').trim() && /SYSPro-PrintBridge-Setup\.(zip|exe)$/i.test((customWinUrl ?? '').trim())
      ? (customWinUrl ?? '').trim().replace(/SYSPro-PrintBridge-Setup\.(zip|exe)$/i, 'SYSPro-PrintBridge-Mac.zip')
      : `${origin}${manifest.mac_zip}`;

  return isMac
    ? { isMac: true, downloadUrl: macUrl, downloadFileName: 'SYSPro-PrintBridge-Mac.zip' }
    : { isMac: false, downloadUrl: winUrl, downloadFileName: 'SYSPro-PrintBridge-Setup.zip' };
}

export async function probePrintBridgeStatus(
  customWinUrl?: string,
  forceManifest = false,
): Promise<BridgeHealthStatus> {
  const manifest = await fetchLatestBridgeManifest(forceManifest);
  const target = resolveDownloadTarget(manifest, customWinUrl);

  for (const baseUrl of getPrintBridgeCandidates()) {
    try {
      const controller = new AbortController();
      const timer = window.setTimeout(() => controller.abort(), 1400);
      const res = await fetch(`${baseUrl}/health`, { signal: controller.signal });
      window.clearTimeout(timer);
      if (res.ok) {
        const json = (await res.json().catch(() => ({}))) as {
          service?: string;
          version?: string;
          printer_host?: string;
        };
        const service = (json?.service ?? '').trim();
        const installedVersion = (json?.version ?? '').trim();
        const isLegacyNode = Boolean(json?.printer_host) || (service !== '' && service !== 'syspro-print-bridge');
        const hasUpdate = isBridgeUpdateAvailable(installedVersion, manifest.version, isLegacyNode);

        return {
          state: 'on',
          activeUrl: baseUrl,
          service: service || json?.printer_host || 'unknown',
          installedVersion,
          latestVersion: manifest.version,
          isLegacyNode,
          hasUpdate,
          ...target,
        };
      }
    } catch {
      // coba kandidat berikutnya
    }
  }

  return {
    state: 'off',
    activeUrl: 'http://127.0.0.1:9100',
    service: '',
    installedVersion: '',
    latestVersion: manifest.version,
    isLegacyNode: false,
    hasUpdate: false,
    ...target,
  };
}

export function triggerInstallerZipDownload(url: string, fileName: string): void {
  const a = document.createElement('a');
  a.href = url;
  a.download = fileName;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
}