import { CFD_SYNC_CHANNEL } from './cfdMedia';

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
  cfdActive?: boolean;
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
  cfd_active?: boolean;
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
const CFD_STATE_STORAGE_PREFIX = 'syspro_cfd_open_state:';
const CFD_STATE_EVENT = 'syspro:cfd-open-state';

let cachedSecondScreenBounds: DisplayBounds | undefined;
let sharedPopupWin: Window | null = null;
let sharedActiveTerminalId: string | null = null;

function stateStorageKey(terminalId: string): string {
  return `${CFD_STATE_STORAGE_PREFIX}${(terminalId || 'DEFAULT').trim()}`;
}

export function getSharedCFDPopupWindow(): Window | null {
  if (sharedPopupWin && sharedPopupWin.closed) {
    sharedPopupWin = null;
  }
  return sharedPopupWin;
}

export function getCFDOpenState(terminalId: string): boolean {
  if (typeof window === 'undefined') return false;
  if (sharedPopupWin && !sharedPopupWin.closed && (!sharedActiveTerminalId || sharedActiveTerminalId === terminalId)) {
    return true;
  }
  try {
    return window.localStorage.getItem(stateStorageKey(terminalId)) === '1';
  } catch {
    return false;
  }
}

export function publishCFDOpenState(terminalId: string, open: boolean, broadcast = true): void {
  if (typeof window === 'undefined') return;
  const term = (terminalId || sharedActiveTerminalId || 'WEB-POS-01').trim();
  if (open) {
    sharedActiveTerminalId = term;
  } else if (sharedActiveTerminalId === term) {
    sharedActiveTerminalId = null;
  }

  try {
    if (open) {
      window.localStorage.setItem(stateStorageKey(term), '1');
    } else {
      window.localStorage.removeItem(stateStorageKey(term));
    }
  } catch {
    // Abaikan jika storage dibatasi
  }

  try {
    window.dispatchEvent(new CustomEvent(CFD_STATE_EVENT, { detail: { terminalId: term, open } }));
  } catch {
    // Abaikan
  }

  if (broadcast && 'BroadcastChannel' in window) {
    try {
      const ch = new BroadcastChannel(CFD_SYNC_CHANNEL);
      ch.postMessage({ type: 'CFD_STATE', terminalId: term, open });
      ch.close();
    } catch {
      // Abaikan
    }
  }
}

export function subscribeCFDOpenState(
  terminalId: string,
  onChange: (open: boolean) => void,
): () => void {
  if (typeof window === 'undefined') return () => {};
  const term = (terminalId || 'WEB-POS-01').trim();
  const key = stateStorageKey(term);

  const onCustom = (ev: Event) => {
    const detail = (ev as CustomEvent<{ terminalId?: string; open?: boolean }>).detail;
    if (!detail) return;
    if (!detail.terminalId || detail.terminalId === term) {
      onChange(Boolean(detail.open));
    }
  };

  const onStorage = (ev: StorageEvent) => {
    if (ev.key === key) {
      onChange(ev.newValue === '1');
    }
  };

  window.addEventListener(CFD_STATE_EVENT, onCustom);
  window.addEventListener('storage', onStorage);

  let ch: BroadcastChannel | null = null;
  if ('BroadcastChannel' in window) {
    try {
      ch = new BroadcastChannel(CFD_SYNC_CHANNEL);
      ch.onmessage = (ev) => {
        const msg = ev.data as { type?: string; terminalId?: string; open?: boolean } | null;
        if (!msg) return;
        if (msg.type === 'CFD_STATE' && (!msg.terminalId || msg.terminalId === term)) {
          onChange(Boolean(msg.open));
        } else if (msg.type === 'CLOSE_DISPLAY' && (!msg.terminalId || msg.terminalId === term)) {
          onChange(false);
        }
      };
    } catch {
      // Abaikan
    }
  }

  return () => {
    window.removeEventListener(CFD_STATE_EVENT, onCustom);
    window.removeEventListener('storage', onStorage);
    ch?.close();
  };
}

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
        cfdActive: Boolean(bridgeInfo.cfd_active),
        reason: `Print Bridge mendeteksi ${bridgeInfo.screen_count ?? 2} layar aktif (Full Screen F11 siap)`,
      };
    }
    cachedSecondScreenBounds = undefined;
    return {
      hasSecondDisplay: false,
      screenCount: Math.max(1, bridgeInfo.screen_count ?? 1),
      source: 'print-bridge',
      bridgeAvailable: true,
      cfdActive: Boolean(bridgeInfo.cfd_active),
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
  const targetExisting = existingWin && !existingWin.closed ? existingWin : getSharedCFDPopupWindow();

  const bridgeRes = await tryLaunchViaPrintBridge(baseUrl, fullUrl, options);
  if (bridgeRes?.launched) {
    if (targetExisting && !targetExisting.closed) {
      try {
        targetExisting.close();
      } catch {
        // Abaikan
      }
    }
    sharedPopupWin = null;
    publishCFDOpenState(terminalId, true);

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
      cfdActive: true,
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

  if (targetExisting && !targetExisting.closed) {
    if (bounds) {
      try {
        targetExisting.moveTo(bounds.left, bounds.top);
        targetExisting.resizeTo(bounds.width, bounds.height);
      } catch {
        // Abaikan
      }
    }
    targetExisting.focus();
    sharedPopupWin = targetExisting;
    publishCFDOpenState(terminalId, true);
    const fullscreenEntered =
      autoFullscreen && status.hasSecondDisplay ? await requestTargetFullscreen(targetExisting) : false;
    return {
      win: targetExisting,
      status,
      launchedViaBridge: false,
      fullscreenEntered,
    };
  }

  const features = buildPopupFeatures(bounds, status.hasSecondDisplay);
  const win = window.open(path, winName, features);

  if (!win) {
    publishCFDOpenState(terminalId, false);
    return {
      win: null,
      status,
      launchedViaBridge: false,
      fullscreenEntered: false,
      error: 'Pop-up diblokir browser. Izinkan Pop-ups & Window management pada pengaturan situs.',
    };
  }

  sharedPopupWin = win;
  publishCFDOpenState(terminalId, true);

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
  terminalId?: string,
): Promise<void> {
  const toClose = new Set<Window>();
  if (existingWin && !existingWin.closed) toClose.add(existingWin);
  if (sharedPopupWin && !sharedPopupWin.closed) toClose.add(sharedPopupWin);

  for (const w of toClose) {
    try {
      w.close();
    } catch {
      // Abaikan
    }
  }
  sharedPopupWin = null;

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

  const resolvedTerm = (terminalId || sharedActiveTerminalId || '').trim();
  if (resolvedTerm) {
    publishCFDOpenState(resolvedTerm, false);
  }
}