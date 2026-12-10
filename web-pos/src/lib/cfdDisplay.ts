export interface DisplayBounds {
  left: number;
  top: number;
  width: number;
  height: number;
}

export interface SecondDisplayStatus {
  hasSecondDisplay: boolean;
  screenCount: number;
  targetBounds?: DisplayBounds;
  source: 'print-bridge' | 'window-management' | 'screen-extended' | 'unknown';
  bridgeAvailable: boolean;
  permissionState?: 'granted' | 'prompt' | 'denied' | 'unsupported';
  reason: string;
  warning?: string;
}

export interface OpenCFDOptions {
  autoFullscreen?: boolean;
  fullscreenOnSingle?: boolean;
  forceReopen?: boolean;
  bridgeBaseUrl?: string;
}

export interface OpenCFDResult {
  win: Window | null;
  status: SecondDisplayStatus;
  launchedViaBridge: boolean;
  fullscreenEntered: boolean;
  error?: string;
}

interface ScreenDetailedLike {
  left: number;
  top: number;
  width: number;
  height: number;
  availLeft?: number;
  availTop?: number;
  availWidth?: number;
  availHeight?: number;
  isPrimary?: boolean;
}

interface ScreenDetailsLike {
  screens: ScreenDetailedLike[];
}

interface BridgeDisplayResponse {
  ok?: boolean;
  screen_count?: number;
  has_second_display?: boolean;
  secondary?: DisplayBounds | null;
}

interface BridgeOpenResponse {
  ok?: boolean;
  launched?: boolean;
  has_second_display?: boolean;
  screen_count?: number;
  fullscreen?: boolean;
  bounds?: DisplayBounds;
  warning?: string;
  error?: string;
}

declare global {
  interface Window {
    getScreenDetails?: () => Promise<ScreenDetailsLike>;
  }
}

const DEFAULT_PRINT_BRIDGE_URL = 'http://127.0.0.1:9100';
const NO_SECOND_DISPLAY_WARNING =
  'Peringatan: Layar kedua / HDMI tidak terdeteksi. CFD tetap dibuka sebagai jendela terpisah.';

let cachedSecondScreenBounds: DisplayBounds | undefined;

function getBridgeBaseUrl(override?: string): string {
  if (override && override.trim()) return override.trim().replace(/\/+$/, '');
  try {
    const saved = window.localStorage.getItem('syspro_print_bridge_url');
    if (saved && /^https?:\/\//i.test(saved.trim())) {
      return saved.trim().replace(/\/+$/, '');
    }
  } catch {
    // Abaikan error storage
  }
  return DEFAULT_PRINT_BRIDGE_URL;
}

async function fetchBridgeDisplays(baseUrl: string): Promise<BridgeDisplayResponse | null> {
  const controller = new AbortController();
  const timer = window.setTimeout(() => controller.abort(), 800);
  try {
    const res = await fetch(`${baseUrl}/cfd/displays`, {
      method: 'GET',
      signal: controller.signal,
    });
    if (!res.ok) return null;
    const data = (await res.json()) as BridgeDisplayResponse;
    if (data && typeof data.screen_count === 'number') {
      return data;
    }
    return null;
  } catch {
    return null;
  } finally {
    window.clearTimeout(timer);
  }
}

export async function detectSecondDisplay(
  requestPermission = false,
  bridgeBaseUrl?: string,
): Promise<SecondDisplayStatus> {
  if (typeof window === 'undefined') {
    return {
      hasSecondDisplay: false,
      screenCount: 1,
      source: 'unknown',
      bridgeAvailable: false,
      reason: 'Lingkungan non-browser',
      warning: NO_SECOND_DISPLAY_WARNING,
    };
  }

  const baseUrl = getBridgeBaseUrl(bridgeBaseUrl);

  const bridgeInfo = await fetchBridgeDisplays(baseUrl);
  if (bridgeInfo) {
    const hasSecond = Boolean(bridgeInfo.has_second_display && bridgeInfo.secondary);
    if (hasSecond && bridgeInfo.secondary) {
      cachedSecondScreenBounds = bridgeInfo.secondary;
      return {
        hasSecondDisplay: true,
        screenCount: Math.max(2, bridgeInfo.screen_count ?? 2),
        targetBounds: bridgeInfo.secondary,
        source: 'print-bridge',
        bridgeAvailable: true,
        reason: `Print Bridge mendeteksi ${bridgeInfo.screen_count ?? 2} layar aktif (Full Screen F11 siap)`,
      };
    }
    cachedSecondScreenBounds = undefined;
    return {
      hasSecondDisplay: false,
      screenCount: Math.max(1, bridgeInfo.screen_count ?? 1),
      source: 'print-bridge',
      bridgeAvailable: true,
      reason: 'Print Bridge hanya mendeteksi 1 layar aktif',
      warning: NO_SECOND_DISPLAY_WARNING,
    };
  }

  let permissionState: SecondDisplayStatus['permissionState'] = 'unsupported';
  if ('permissions' in navigator && typeof navigator.permissions.query === 'function') {
    try {
      const perm = await navigator.permissions.query({
        name: 'window-management' as PermissionName,
      });
      permissionState = perm.state;
    } catch {
      permissionState = 'unsupported';
    }
  }

  if (
    typeof window.getScreenDetails === 'function' &&
    (permissionState === 'granted' || requestPermission)
  ) {
    try {
      const details = await window.getScreenDetails();
      const screens = details?.screens ?? [];
      if (screens.length > 1) {
        const external = screens.find((s) => !s.isPrimary) ?? screens[1];
        const bounds: DisplayBounds = {
          left: external.availLeft ?? external.left,
          top: external.availTop ?? external.top,
          width: external.availWidth ?? external.width,
          height: external.availHeight ?? external.height,
        };
        cachedSecondScreenBounds = bounds;
        return {
          hasSecondDisplay: true,
          screenCount: screens.length,
          targetBounds: bounds,
          source: 'window-management',
          bridgeAvailable: false,
          permissionState: 'granted',
          reason: `Terdeteksi ${screens.length} layar aktif (Browser API)`,
        };
      }
      cachedSecondScreenBounds = undefined;
      return {
        hasSecondDisplay: false,
        screenCount: Math.max(1, screens.length),
        source: 'window-management',
        bridgeAvailable: false,
        permissionState: 'granted',
        reason: 'Hanya 1 layar terdeteksi',
        warning: NO_SECOND_DISPLAY_WARNING,
      };
    } catch {
      // Lanjut ke screen.isExtended
    }
  }

  const screenWithExt = window.screen as Screen & { isExtended?: boolean };
  if (typeof screenWithExt?.isExtended === 'boolean') {
    return {
      hasSecondDisplay: screenWithExt.isExtended,
      screenCount: screenWithExt.isExtended ? 2 : 1,
      targetBounds: screenWithExt.isExtended ? cachedSecondScreenBounds : undefined,
      source: 'screen-extended',
      bridgeAvailable: false,
      permissionState,
      reason: screenWithExt.isExtended
        ? 'Layar kedua aktif (screen.isExtended)'
        : 'Layar tunggal',
      warning: screenWithExt.isExtended ? undefined : NO_SECOND_DISPLAY_WARNING,
    };
  }

  return {
    hasSecondDisplay: false,
    screenCount: 1,
    source: 'unknown',
    bridgeAvailable: false,
    permissionState,
    reason: 'Status layar ganda tidak terdeteksi oleh browser',
    warning: NO_SECOND_DISPLAY_WARNING,
  };
}

function buildPopupFeatures(bounds?: DisplayBounds, hasSecondDisplay = false): string {
  const left = bounds
    ? Math.round(bounds.left)
    : hasSecondDisplay
      ? Math.round(window.screen.availWidth || window.screen.width || 1280)
      : 80;
  const top = bounds ? Math.round(bounds.top) : 40;
  const width = bounds
    ? Math.round(bounds.width)
    : hasSecondDisplay
      ? Math.round(window.screen.availWidth || 1280)
      : 1024;
  const height = bounds
    ? Math.round(bounds.height)
    : hasSecondDisplay
      ? Math.round(window.screen.availHeight || 720)
      : 640;

  return [
    'popup=yes',
    `left=${left}`,
    `top=${top}`,
    `width=${width}`,
    `height=${height}`,
    'menubar=no',
    'toolbar=no',
    'location=no',
    'status=no',
    'resizable=yes',
    'scrollbars=no',
  ].join(',');
}

export async function requestTargetFullscreen(win: Window | null): Promise<boolean> {
  if (!win || win.closed) return false;
  try {
    const docEl = win.document?.documentElement;
    if (docEl && !win.document.fullscreenElement && typeof docEl.requestFullscreen === 'function') {
      await docEl.requestFullscreen();
      return true;
    }
    return Boolean(win.document?.fullscreenElement);
  } catch {
    return false;
  }
}

async function tryLaunchViaPrintBridge(
  baseUrl: string,
  fullUrl: string,
  options: OpenCFDOptions,
): Promise<BridgeOpenResponse | null> {
  const controller = new AbortController();
  const timer = window.setTimeout(() => controller.abort(), 2500);
  try {
    const res = await fetch(`${baseUrl}/cfd/open`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        url: fullUrl,
        fullscreen: options.autoFullscreen ?? true,
        fullscreen_on_single: options.fullscreenOnSingle ?? false,
        force_reopen: options.forceReopen ?? false,
      }),
      signal: controller.signal,
    });
    if (!res.ok) return null;
    const data = (await res.json()) as BridgeOpenResponse;
    return data?.ok ? data : null;
  } catch {
    return null;
  } finally {
    window.clearTimeout(timer);
  }
}

export async function openCustomerDisplayWindow(
  terminalId: string,
  existingWin?: Window | null,
  options: OpenCFDOptions = {},
): Promise<OpenCFDResult> {
  const autoFullscreen = options.autoFullscreen ?? true;
  const baseUrl = getBridgeBaseUrl(options.bridgeBaseUrl);
  const query = autoFullscreen ? '?autofs=1' : '';
  const path = `/display/${encodeURIComponent(terminalId)}${query}`;
  const fullUrl = `${window.location.origin}${path}`;
  const winName = `syspro-cfd-${terminalId}`;

  const bridgeRes = await tryLaunchViaPrintBridge(baseUrl, fullUrl, options);
  if (bridgeRes?.launched) {
    if (existingWin && !existingWin.closed) {
      try {
        existingWin.close();
      } catch {
        // Abaikan
      }
    }

    const hasSecond = Boolean(bridgeRes.has_second_display);
    if (hasSecond && bridgeRes.bounds) {
      cachedSecondScreenBounds = bridgeRes.bounds;
    }
    const status: SecondDisplayStatus = {
      hasSecondDisplay: hasSecond,
      screenCount: Math.max(1, bridgeRes.screen_count ?? (hasSecond ? 2 : 1)),
      targetBounds: bridgeRes.bounds,
      source: 'print-bridge',
      bridgeAvailable: true,
      reason: hasSecond
        ? 'CFD aktif Full Screen (F11) di layar kedua via Print Bridge'
        : 'Hanya 1 layar terdeteksi (Print Bridge)',
      warning: hasSecond ? undefined : bridgeRes.warning || NO_SECOND_DISPLAY_WARNING,
    };

    return {
      win: null,
      status,
      launchedViaBridge: true,
      fullscreenEntered: Boolean(bridgeRes.fullscreen),
    };
  }

  const status = await detectSecondDisplay(true, baseUrl);
  const bounds = status.targetBounds ?? cachedSecondScreenBounds;

  if (existingWin && !existingWin.closed) {
    if (bounds) {
      try {
        existingWin.moveTo(bounds.left, bounds.top);
        existingWin.resizeTo(bounds.width, bounds.height);
      } catch {
        // Abaikan
      }
    }
    existingWin.focus();
    const fullscreenEntered =
      autoFullscreen && status.hasSecondDisplay ? await requestTargetFullscreen(existingWin) : false;
    return {
      win: existingWin,
      status,
      launchedViaBridge: false,
      fullscreenEntered,
    };
  }

  const features = buildPopupFeatures(bounds, status.hasSecondDisplay);
  const win = window.open(path, winName, features);

  if (!win) {
    return {
      win: null,
      status,
      launchedViaBridge: false,
      fullscreenEntered: false,
      error: 'Pop-up diblokir browser. Izinkan Pop-ups & Window management pada pengaturan situs.',
    };
  }

  if (bounds) {
    try {
      win.moveTo(bounds.left, bounds.top);
      win.resizeTo(bounds.width, bounds.height);
    } catch {
      // Abaikan
    }
  }
  win.focus();

  const fullscreenEntered =
    autoFullscreen && status.hasSecondDisplay ? await requestTargetFullscreen(win) : false;

  return {
    win,
    status,
    launchedViaBridge: false,
    fullscreenEntered,
  };
}

export async function closeCustomerDisplayWindow(
  existingWin?: Window | null,
  bridgeBaseUrl?: string,
): Promise<void> {
  if (existingWin && !existingWin.closed) {
    try {
      existingWin.close();
    } catch {
      // Abaikan
    }
  }
  const baseUrl = getBridgeBaseUrl(bridgeBaseUrl);
  const controller = new AbortController();
  const timer = window.setTimeout(() => controller.abort(), 1200);
  try {
    await fetch(`${baseUrl}/cfd/close`, {
      method: 'POST',
      signal: controller.signal,
    });
  } catch {
    // Print Bridge tidak aktif
  } finally {
    window.clearTimeout(timer);
  }
}