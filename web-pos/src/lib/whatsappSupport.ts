import { formatAppVersion, WEB_APP_VERSION } from './appVersion';

const API_BASE = ((import.meta.env.VITE_API_BASE_URL as string | undefined) ?? '').replace(/\/+$/, '');

export interface PublicSupportContacts {
  enabled: boolean;
  supervisor_number: string;
  supervisor_source: 'OUTLET' | 'DEFAULT' | 'FALLBACK' | 'NONE' | string;
  helpdesk_number: string;
  outlet_name?: string;
}

const EMPTY_CONTACTS: PublicSupportContacts = {
  enabled: true,
  supervisor_number: '',
  supervisor_source: 'NONE',
  helpdesk_number: '',
};

const contactsCache = new Map<string, { data: PublicSupportContacts; at: number }>();
const CACHE_TTL_MS = 60_000;

/**
 * Menormalkan nomor telepon Indonesia ke format internasional tanpa '+' (628xxxx)
 * sesuai SOP keamanan & validitas tautan wa.me.
 */
export function normalizeWhatsAppNumber(raw?: string | null): string {
  const digits = (raw ?? '').replace(/\D/g, '');
  if (!digits) return '';
  let norm = digits;
  if (norm.startsWith('0')) {
    norm = `62${norm.slice(1)}`;
  } else if (norm.startsWith('8')) {
    norm = `62${norm}`;
  }
  if (norm.length < 9 || norm.length > 16) return '';
  return norm;
}

export function clearSupportContactsCache(): void {
  contactsCache.clear();
}

export async function fetchPublicSupportContacts(
  outletId?: number | null,
  forceRefresh = false,
): Promise<PublicSupportContacts> {
  const cleanId = outletId && outletId > 0 ? Math.floor(outletId) : 0;
  const key = String(cleanId);
  const cached = contactsCache.get(key);
  if (!forceRefresh && cached && Date.now() - cached.at < CACHE_TTL_MS) {
    return cached.data;
  }

  try {
    const qs = cleanId > 0 ? `?outlet_id=${cleanId}` : '';
    const res = await fetch(`${API_BASE}/api/v1/public/support-contacts${qs}`);
    if (!res.ok) return cached?.data ?? EMPTY_CONTACTS;
    const json = (await res.json().catch(() => null)) as { data?: PublicSupportContacts } | PublicSupportContacts | null;
    const raw = (json && 'data' in json && json.data ? json.data : json) as PublicSupportContacts | null;
    const data: PublicSupportContacts = raw
      ? {
          enabled: raw.enabled !== false,
          supervisor_number: normalizeWhatsAppNumber(raw.supervisor_number),
          supervisor_source: raw.supervisor_source || 'NONE',
          helpdesk_number: normalizeWhatsAppNumber(raw.helpdesk_number),
          outlet_name: raw.outlet_name,
        }
      : EMPTY_CONTACTS;
    contactsCache.set(key, { data, at: Date.now() });
    return data;
  } catch {
    return cached?.data ?? EMPTY_CONTACTS;
  }
}

export function formatWIBTimestamp(date = new Date()): string {
  try {
    const parts = new Intl.DateTimeFormat('en-GB', {
      timeZone: 'Asia/Jakarta',
      day: '2-digit',
      month: '2-digit',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
      hour12: false,
    }).formatToParts(date);
    const get = (t: string) => parts.find((p) => p.type === t)?.value ?? '';
    return `${get('day')}/${get('month')}/${get('year')} ${get('hour')}:${get('minute')} WIB`;
  } catch {
    return `${date.toISOString().slice(0, 16).replace('T', ' ')} WIB`;
  }
}

export function buildWhatsAppChatUrl(phone: string, message: string): string {
  const norm = normalizeWhatsAppNumber(phone);
  if (!norm) return '';
  return `https://wa.me/${norm}?text=${encodeURIComponent(message)}`;
}

export function openWhatsAppChat(phone: string, message: string): boolean {
  const url = buildWhatsAppChatUrl(phone, message);
  if (!url || typeof window === 'undefined') return false;
  window.open(url, '_blank', 'noopener,noreferrer');
  return true;
}

export interface GeneralSupportMessageContext {
  targetLabel?: 'Supervisor Outlet' | 'Helpdesk IT' | string;
  userName?: string | null;
  roleName?: string | null;
  outletLabel?: string | null;
  terminalId?: string | null;
  computerName?: string | null;
  pagePath?: string | null;
  issueHint?: string | null;
}

/**
 * Contoh A — Template pesan bantuan umum dari /help atau Header dropdown.
 * Tidak pernah menyertakan token, password, PIN, atau data sensitif pelanggan.
 */
export function buildGeneralSupportMessage(ctx: GeneralSupportMessageContext): string {
  const target = ctx.targetLabel === 'Supervisor Outlet' ? 'Supervisor Outlet' : 'Tim Support SYSPro POS';
  const userLine = ctx.userName
    ? `${ctx.userName}${ctx.roleName ? ` (${ctx.roleName})` : ''}`
    : 'Belum login';
  const outletLine = ctx.outletLabel?.trim() || '-';
  const termParts = [ctx.terminalId?.trim(), ctx.computerName?.trim() ? `(${ctx.computerName.trim()})` : ''].filter(
    Boolean,
  );
  const terminalLine = termParts.length > 0 ? termParts.join(' ') : '-';
  const pageLine =
    ctx.pagePath?.trim() ||
    (typeof window !== 'undefined' ? window.location.pathname : '/');
  const issueText = ctx.issueHint?.trim() || '[Tuliskan kendala singkat di sini...]';

  return [
    `Halo ${target}, saya butuh bantuan operasional:`,
    '',
    `• Pengguna : ${userLine}`,
    `• Outlet   : ${outletLine}`,
    `• Terminal : ${terminalLine}`,
    `• Halaman  : ${pageLine}`,
    `• Versi App: ${formatAppVersion(WEB_APP_VERSION)}`,
    `• Waktu    : ${formatWIBTimestamp()}`,
    '',
    'Kendala yang dialami:',
    issueText,
  ].join('\n');
}

export interface DeviceActivationMessageContext {
  userName?: string | null;
  roleName?: string | null;
  computerName?: string | null;
  deviceId?: string | null;
  outletLabel?: string | null;
  isRevoked?: boolean;
}

/**
 * Contoh B — Template pesan permintaan Kode Aktivasi 6-Karakter (403 DEVICE_NOT_REGISTERED).
 */
export function buildDeviceActivationRequestMessage(ctx: DeviceActivationMessageContext): string {
  const userLine = ctx.userName
    ? `${ctx.userName}${ctx.roleName ? ` (${ctx.roleName})` : ''}`
    : 'Kasir / Operasional';
  const compLine = ctx.computerName?.trim() || '-';
  const devLine = ctx.deviceId?.trim() || '-';
  const errCode = ctx.isRevoked ? '403 DEVICE_NOT_REGISTERED (REVOKED)' : '403 DEVICE_NOT_REGISTERED';
  const closing = ctx.isRevoked
    ? 'Perangkat ini berstatus REVOKED. Mohon bantuan untuk mengaktifkan kembali atau menghapus entri lama di Backoffice (Device Allowlist). Terima kasih.'
    : 'Mohon dikirimkan Kode Aktivasi 6-Karakter (berlaku 15 menit) dari Backoffice. Terima kasih.';

  const lines = [
    ctx.isRevoked
      ? 'Halo Supervisor/Admin, mohon bantuannya terkait perangkat kasir berstatus REVOKED:'
      : 'Halo Supervisor, mohon bantuannya untuk aktivasi perangkat kasir baru:',
    '',
    `• Pengguna  : ${userLine}`,
  ];
  if (ctx.outletLabel?.trim()) {
    lines.push(`• Outlet    : ${ctx.outletLabel.trim()}`);
  }
  lines.push(
    `• Komputer  : ${compLine}`,
    `• Device ID : ${devLine}`,
    `• Error     : ${errCode}`,
    `• Versi App : ${formatAppVersion(WEB_APP_VERSION)}`,
    `• Waktu     : ${formatWIBTimestamp()}`,
    '',
    closing,
  );
  return lines.join('\n');
}

export interface SessionTakeoverMessageContext {
  userName?: string | null;
  activeTerminal?: string | null;
  activeComputer?: string | null;
  newTerminal?: string | null;
  newComputer?: string | null;
}

/**
 * Template pesan eskalasi konflik sesi kasir (409 CASHIER_ALREADY_ONLINE).
 */
export function buildSessionTakeoverRequestMessage(ctx: SessionTakeoverMessageContext): string {
  return [
    'Halo Supervisor, mohon bantuannya untuk Takeover / Force Logout sesi kasir:',
    '',
    `• Pengguna       : ${ctx.userName?.trim() || 'Kasir'}`,
    `• Terminal Lama  : ${ctx.activeTerminal?.trim() || '-'} (${ctx.activeComputer?.trim() || '-'})`,
    `• Terminal Baru  : ${ctx.newTerminal?.trim() || '-'} (${ctx.newComputer?.trim() || '-'})`,
    '• Error          : 409 CASHIER_ALREADY_ONLINE',
    `• Versi App      : ${formatAppVersion(WEB_APP_VERSION)}`,
    `• Waktu          : ${formatWIBTimestamp()}`,
    '',
    'Mohon bantuannya untuk Force Logout sesi lama dari Backoffice (Sesi Online & Terminal) agar saya dapat login di terminal ini. Terima kasih.',
  ].join('\n');
}
