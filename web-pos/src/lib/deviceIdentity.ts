import { getPrintBridgeCandidates } from './printBridge';

const DEVICE_ID_STORAGE_KEY = 'syspro-pos-device-id';
const SESSION_NOTICE_KEY = 'syspro-pos-session-notice';

export interface DeviceIdentity {
  device_id: string;
  computer_name: string;
  source: 'print-bridge' | 'browser';
}

let cachedComputerName: { value: string; source: 'print-bridge' | 'browser'; at: number } | null = null;

function generateUUIDv4(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (c) => {
    const r = (Math.random() * 16) | 0;
    const v = c === 'x' ? r : (r & 0x3) | 0x8;
    return v.toString(16);
  });
}

export function getOrCreateDeviceId(): string {
  try {
    const existing = (localStorage.getItem(DEVICE_ID_STORAGE_KEY) ?? '').trim();
    if (existing) return existing;
    const created = `dev-${generateUUIDv4()}`;
    localStorage.setItem(DEVICE_ID_STORAGE_KEY, created);
    return created;
  } catch {
    return `dev-${generateUUIDv4()}`;
  }
}

export function detectBrowserOSLabel(): string {
  if (typeof navigator === 'undefined') return 'Web Browser';
  const ua = navigator.userAgent || '';

  let os = 'Unknown OS';
  if (/Windows NT 10/i.test(ua)) os = 'Windows 10/11';
  else if (/Windows/i.test(ua)) os = 'Windows';
  else if (/Android/i.test(ua)) os = 'Android';
  else if (/iPhone|iPad|iPod/i.test(ua)) os = 'iOS';
  else if (/Macintosh|Mac OS X/i.test(ua)) os = 'macOS';
  else if (/Linux/i.test(ua)) os = 'Linux';

  let browser = 'Browser';
  if (/Edg\//i.test(ua)) browser = 'Edge';
  else if (/OPR\/|Opera/i.test(ua)) browser = 'Opera';
  else if (/Chrome\//i.test(ua) && !/Edg\//i.test(ua)) browser = 'Chrome';
  else if (/Firefox\//i.test(ua)) browser = 'Firefox';
  else if (/Safari\//i.test(ua) && !/Chrome\//i.test(ua)) browser = 'Safari';

  return `${browser} / ${os}`;
}

async function probePrintBridgeHostname(): Promise<string> {
  const candidates = getPrintBridgeCandidates();
  for (const baseUrl of candidates) {
    try {
      const controller = new AbortController();
      const timer = window.setTimeout(() => controller.abort(), 500);
      const res = await fetch(`${baseUrl}/health`, { signal: controller.signal });
      window.clearTimeout(timer);
      if (res.ok) {
        const json = (await res.json().catch(() => null)) as { hostname?: string } | null;
        const host = (json?.hostname ?? '').trim();
        if (host) return host;
      }
    } catch {
      // coba kandidat berikutnya
    }
  }
  return '';
}

export async function resolveDeviceIdentity(forceProbe = false): Promise<DeviceIdentity> {
  const device_id = getOrCreateDeviceId();
  if (!forceProbe && cachedComputerName && Date.now() - cachedComputerName.at < 30_000) {
    return {
      device_id,
      computer_name: cachedComputerName.value,
      source: cachedComputerName.source,
    };
  }

  const host = await probePrintBridgeHostname();
  if (host) {
    cachedComputerName = { value: host, source: 'print-bridge', at: Date.now() };
    return { device_id, computer_name: host, source: 'print-bridge' };
  }

  const fallback = detectBrowserOSLabel();
  cachedComputerName = { value: fallback, source: 'browser', at: Date.now() };
  return { device_id, computer_name: fallback, source: 'browser' };
}

export function setSessionRevokedNotice(message: string): void {
  try {
    const clean = message.trim();
    if (clean) sessionStorage.setItem(SESSION_NOTICE_KEY, clean);
  } catch {
    // ignore
  }
}

export function consumeSessionRevokedNotice(): string | null {
  try {
    const msg = sessionStorage.getItem(SESSION_NOTICE_KEY);
    if (msg) sessionStorage.removeItem(SESSION_NOTICE_KEY);
    return msg;
  } catch {
    return null;
  }
}