import type { ClosingReceipt, ReceiptPayload } from '../types/pos';
import type { HardwareSettingConfig } from './api';
import { useAuthStore } from '../store/authStore';
import {
  getBluetoothConnectionStatus,
  printBluetoothClosing,
  printBluetoothReceipt,
} from './bluetoothPrinter';
import { buildWhatsAppReceiptText } from './whatsappReceipt';
import { isReceiptDeduksi, type DeduksiSlipRole } from './receiptLayout';

const API_BASE = (import.meta.env.VITE_API_BASE_URL as string | undefined)?.replace(/\/$/, '') ?? '';
const DEFAULT_BRIDGE_URL = (
  (import.meta.env.VITE_PRINT_BRIDGE_URL as string | undefined) ?? 'http://127.0.0.1:9100'
).replace(/\/$/, '');

const HW_CACHE_KEY = 'syspro_hardware_config';
const CUSTOM_BRIDGE_KEY = 'syspro_print_bridge_url';
const MOBILE_PRINT_MODE_KEY = 'syspro_mobile_print_mode';
const RECEIPT_SHOW_LOGO_KEY = 'syspro_receipt_show_logo';

export type MobilePrintMode = 'auto' | 'bluetooth' | 'bridge' | 'ereceipt';

function authHeaders(): Record<string, string> {
  const token = useAuthStore.getState().accessToken;
  return token
    ? { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` }
    : { 'Content-Type': 'application/json' };
}

export function getCustomPrintBridgeUrl(): string {
  try {
    return (localStorage.getItem(CUSTOM_BRIDGE_KEY) ?? '').trim().replace(/\/$/, '');
  } catch {
    return '';
  }
}

export function setCustomPrintBridgeUrl(url: string): void {
  try {
    const clean = url.trim().replace(/\/$/, '');
    if (clean) localStorage.setItem(CUSTOM_BRIDGE_KEY, clean);
    else localStorage.removeItem(CUSTOM_BRIDGE_KEY);
  } catch {
    // ignore
  }
}

export function getMobilePrintMode(): MobilePrintMode {
  try {
    const v = localStorage.getItem(MOBILE_PRINT_MODE_KEY);
    if (v === 'bluetooth' || v === 'bridge' || v === 'ereceipt' || v === 'auto') return v;
  } catch {
    // ignore
  }
  return 'auto';
}

export function setMobilePrintMode(mode: MobilePrintMode): void {
  try {
    localStorage.setItem(MOBILE_PRINT_MODE_KEY, mode);
  } catch {
    // ignore
  }
}

/**
 * Returns ordered candidate URLs for Print Bridge:
 * 1) Custom LAN Print Bridge URL configured on mobile/tablet (e.g. http://192.168.1.8:9100)
 * 2) Localhost Print Bridge (http://127.0.0.1:9100)
 * 3) Auto-discovered LAN host Print Bridge when opened via LAN IP (http://<host>:9100)
 */
export function getPrintBridgeCandidates(): string[] {
  const list: string[] = [];
  const custom = getCustomPrintBridgeUrl();
  if (custom) list.push(custom);

  if (!list.includes(DEFAULT_BRIDGE_URL)) {
    list.push(DEFAULT_BRIDGE_URL);
  }

  if (typeof window !== 'undefined') {
    const host = window.location.hostname;
    const isLocal = host === 'localhost' || host === '127.0.0.1' || host === '::1';
    if (!isLocal && window.location.protocol === 'http:') {
      const lanUrl = `http://${host}:9100`;
      if (!list.includes(lanUrl)) list.push(lanUrl);
    }
  }
  return list;
}

export function cacheHardwareConfig(cfg: Partial<HardwareSettingConfig>): void {
  try {
    localStorage.setItem(HW_CACHE_KEY, JSON.stringify(cfg));
  } catch {
    // ignore storage quota errors
  }
}

export function getCachedHardwareConfig(): Partial<HardwareSettingConfig> | null {
  try {
    const raw = localStorage.getItem(HW_CACHE_KEY);
    if (!raw) return null;
    return JSON.parse(raw) as Partial<HardwareSettingConfig>;
  } catch {
    return null;
  }
}

export interface PrintResult {
  via: 'bridge' | 'bluetooth' | 'browser' | 'ereceipt';
  message: string;
}

/**
 * Fetches installed Windows/OS printers from the active Local/LAN Print Bridge.
 */
export async function listLocalBridgePrinters(): Promise<string[] | null> {
  for (const baseUrl of getPrintBridgeCandidates()) {
    try {
      const controller = new AbortController();
      const timeout = window.setTimeout(() => controller.abort(), 1600);
      const res = await fetch(`${baseUrl}/printers`, { signal: controller.signal });
      window.clearTimeout(timeout);
      if (!res.ok) continue;
      const json = await res.json();
      if (Array.isArray(json?.printers)) return json.printers;
    } catch {
      // try next candidate
    }
  }
  return null;
}

export async function probePrintBridgeHealth(urlOverride?: string): Promise<{ ok: boolean; url: string; message: string }> {
  const targets = urlOverride ? [urlOverride.trim().replace(/\/$/, '')] : getPrintBridgeCandidates();
  for (const url of targets) {
    if (!url) continue;
    try {
      const controller = new AbortController();
      const timeout = window.setTimeout(() => controller.abort(), 2000);
      const res = await fetch(`${url}/health`, { signal: controller.signal });
      window.clearTimeout(timeout);
      if (res.ok) {
        return { ok: true, url, message: `Terhubung ke Print Bridge (${url})` };
      }
    } catch {
      // continue
    }
  }
  return {
    ok: false,
    url: targets[0] || DEFAULT_BRIDGE_URL,
    message: 'Print Bridge tidak terjangkau. Pastikan Print Bridge berjalan dan port 9100 diizinkan di LAN.',
  };
}

export interface PrintReceiptOptions {
  deduksiSlipRole?: DeduksiSlipRole;
  payrollPeriod?: string;
  payrollTenor?: number;
  printDualDeduksi?: boolean;
  openDrawer?: boolean;
  printerName?: string;
  paperSize?: string;
  printMode?: number;
  isAutoCut?: boolean;
  rawPrintLineCount?: number;
  logoUrl?: string;
  allowBrowserFallback?: boolean;
  forceChannel?: 'bluetooth' | 'bridge' | 'browser';
}

/**
 * Unified Receipt Printer for Desktop, Tablet & Smartphone:
 * Supports Bluetooth ESC/POS, Local/LAN Print Bridge (:9100), Backend Direct Spooler, and E-Receipt mode.
 */
export async function printReceipt(
  receipt: ReceiptPayload,
  options: PrintReceiptOptions = {},
): Promise<PrintResult> {
  // Khusus transaksi Deduksi asli: cetak otomatis 2 kali (1. Arsip Admin + TTD, 2. Untuk Karyawan)
  const shouldDualDeduksi =
    options.printDualDeduksi === true ||
    (options.printDualDeduksi !== false &&
      options.deduksiSlipRole === undefined &&
      !receipt.is_copy &&
      isReceiptDeduksi(receipt));
  if (shouldDualDeduksi) {
    const first = await printReceipt(receipt, {
      ...options,
      openDrawer: false,
      deduksiSlipRole: 'admin',
      printDualDeduksi: false,
    });
    const firstRec = first as unknown as Record<string, unknown>;
    if (firstRec.printed === false || firstRec.success === false || firstRec.ok === false) {
      return first;
    }
    await new Promise((r) => setTimeout(r, 700));
    const second = await printReceipt(receipt, {
      ...options,
      openDrawer: false,
      deduksiSlipRole: 'employee',
      printDualDeduksi: false,
    });
    const secondRec = second as unknown as Record<string, unknown>;
    const secondFailed =
      secondRec.printed === false || secondRec.success === false || secondRec.ok === false;
    return {
      ...second,
      message: secondFailed
        ? `Slip Admin tercetak, namun Slip Karyawan gagal: ${second.message}`
        : 'Cetak 2x Deduksi berhasil (1. Arsip Admin + TTD, 2. Untuk Karyawan).',
    };
  }

  const mode = options.forceChannel ?? getMobilePrintMode();

  // E-Receipt-only preference when auto-triggered after checkout
  if (mode === 'ereceipt' && !options.forceChannel) {
    return {
      via: 'ereceipt',
      message: 'Mode E-Receipt aktif — pelanggan dapat scan QR E-Receipt atau terima struk via WhatsApp/Share.',
    };
  }

  // 1. Web Bluetooth ESC/POS (when explicitly chosen OR already paired & connected in 'auto' mode)
  const btStatus = getBluetoothConnectionStatus();
  if (mode === 'bluetooth' || (mode === 'auto' && btStatus.connected)) {
    try {
      const btRes = await printBluetoothReceipt(receipt, mode === 'bluetooth');
      return { via: 'bluetooth', message: btRes.message };
    } catch (err) {
      if (mode === 'bluetooth') {
        return {
          via: 'bluetooth',
          message: err instanceof Error ? `Gagal cetak Bluetooth: ${err.message}` : 'Gagal mencetak ke printer Bluetooth.',
        };
      }
      // In 'auto' mode, fall through to Print Bridge / Backend Spooler
    }
  }

  if (options.forceChannel === 'browser') {
    window.print();
    return { via: 'browser', message: 'Membuka dialog cetak browser.' };
  }

  const cached = getCachedHardwareConfig();
  const printerName = (options.printerName ?? cached?.printer_name ?? '').trim();
  const paperSize = options.paperSize ?? cached?.paper_size ?? '80mm';
  const printMode = options.printMode ?? cached?.print_mode ?? 1;
  const isAutoCut = options.isAutoCut ?? cached?.is_auto_cut ?? true;
  const rawPrintLineCount = options.rawPrintLineCount ?? cached?.raw_print_line_count ?? 4;
  const rawLogoUrl = options.logoUrl ?? cached?.logo_url ?? '';
  const logoUrl = getReceiptShowLogo() ? rawLogoUrl : '';

  const resolvedHeaders = resolveReceiptHeaderLines(cached);
  const currentHeaders = Array.isArray(receipt.header_lines) ? receipt.header_lines.filter(Boolean) : [];
  const effectiveReceipt: ReceiptPayload = {
    ...receipt,
    header_lines:
      currentHeaders.length === 0 ||
        (currentHeaders.length === 1 && currentHeaders[0] === 'SYSPro Point of Sales') ||
        !(cached?.shop_name_header ?? '').trim() ||
        !(cached?.shop_address_header ?? '').trim()
        ? resolvedHeaders
        : currentHeaders,
  };

  const bodyObj = {
    receipt: effectiveReceipt,
    open_drawer: Boolean(options.openDrawer),
    printer_name: printerName,
    paper_size: paperSize,
    print_mode: printMode,
    is_auto_cut: isAutoCut,
    raw_print_line_count: rawPrintLineCount,
    logo_url:
      logoUrl && logoUrl.startsWith('/')
        ? `${API_BASE || (typeof window !== 'undefined' ? window.location.origin : '')}${logoUrl}`
        : logoUrl,
    deduksi_slip_role: options.deduksiSlipRole ?? '',
    payroll_period: options.payrollPeriod ?? '',
    payroll_tenor: options.payrollTenor ?? 0,
  };

  // 2. Local or LAN Print Bridge (:9100)
  for (const bridgeUrl of getPrintBridgeCandidates()) {
    try {
      const controller = new AbortController();
      const timeout = window.setTimeout(() => controller.abort(), 2800);
      const res = await fetch(`${bridgeUrl}/print/receipt`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(bodyObj),
        signal: controller.signal,
      });
      window.clearTimeout(timeout);

      const json = await res.json().catch(() => null);
      if (res.ok && (json?.ok || json?.status === 'ok')) {
        const target = json?.result?.printer_name || json?.printer_name || printerName || 'Print Bridge';
        const viaHost = bridgeUrl.includes('127.0.0.1') ? 'Local Print Bridge' : `Print Bridge LAN (${bridgeUrl})`;
        return {
          via: 'bridge',
          message: `Struk terkirim ke "${target}" via ${viaHost}.`,
        };
      }
      if (json?.error) {
        return {
          via: 'bridge',
          message: `Gagal cetak ke "${printerName || 'printer'}": ${json.error}`,
        };
      }
    } catch {
      // Try next Print Bridge candidate
    }
  }

  // 3. Fallback to Backend Go Direct Windows Spooler (/api/v1/backoffice/hardware-settings/direct-print)
  // Works seamlessly over port 5173 / HTTPS tunnel without opening port 9100!
  if (printerName) {
    try {
      const controller = new AbortController();
      const timeout = window.setTimeout(() => controller.abort(), 12000);
      const res = await fetch(`${API_BASE}/api/v1/backoffice/hardware-settings/direct-print`, {
        method: 'POST',
        headers: authHeaders(),
        body: JSON.stringify(bodyObj),
        signal: controller.signal,
      });
      window.clearTimeout(timeout);
      const json = await res.json().catch(() => null);
      if (res.ok && json?.success) {
        return {
          via: 'bridge',
          message: `Struk terkirim ke "${json?.data?.printer_name || printerName}" via Server Spooler.`,
        };
      }
      if (json?.error?.message) {
        return {
          via: 'bridge',
          message: `Gagal direct print ke "${printerName}": ${json.error.message}`,
        };
      }
    } catch {
      // Backend direct print unreachable
    }
  }

  if (options.allowBrowserFallback) {
    window.print();
    return {
      via: 'browser',
      message: 'Direct print tidak tersedia — menggunakan dialog cetak browser.',
    };
  }
  return {
    via: 'bridge',
    message: printerName
      ? `Printer "${printerName}" belum terjangkau. Gunakan tombol Bluetooth, E-Receipt/WA, atau pastikan Print Bridge aktif.`
      : 'Gunakan Cetak Bluetooth, E-Receipt (QR/WA), atau pilih printer di Pengaturan Hardware.',
  };
}

export async function printClosingReceipt(
  closing: ClosingReceipt,
  forceChannel?: 'bluetooth' | 'bridge',
): Promise<PrintResult> {
  const mode = forceChannel ?? getMobilePrintMode();
  const btStatus = getBluetoothConnectionStatus();

  if (mode === 'bluetooth' || (mode === 'auto' && btStatus.connected)) {
    try {
      const btRes = await printBluetoothClosing(closing, mode === 'bluetooth');
      return { via: 'bluetooth', message: btRes.message };
    } catch (err) {
      if (mode === 'bluetooth') {
        return {
          via: 'bluetooth',
          message: err instanceof Error ? err.message : 'Gagal cetak Bluetooth.',
        };
      }
    }
  }

  const cached = getCachedHardwareConfig();
  const printerName = (cached?.printer_name ?? '').trim();
  for (const bridgeUrl of getPrintBridgeCandidates()) {
    try {
      const controller = new AbortController();
      const timeout = window.setTimeout(() => controller.abort(), 6000);
      const res = await fetch(`${bridgeUrl}/print/closing`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ closing_receipt: closing, printer_name: printerName }),
        signal: controller.signal,
      });
      window.clearTimeout(timeout);

      if (res.ok) {
        return { via: 'bridge', message: `Z-Report closing tercetak ke "${printerName || 'Print Bridge'}".` };
      }
    } catch {
      // try next
    }
  }

  return {
    via: 'bridge',
    message: 'Print Bridge belum terjangkau — hubungkan Printer Bluetooth atau gunakan cetak browser.',
  };
}

export function getEReceiptUrl(kodePenjualan: string): string {
  const origin = typeof window !== 'undefined' ? window.location.origin : '';
  return `${origin}/rate/${encodeURIComponent(kodePenjualan)}`;
}

export async function shareDigitalReceipt(receipt: ReceiptPayload): Promise<string> {
  const url = getEReceiptUrl(receipt.kode_penjualan);
  const text = `${buildWhatsAppReceiptText(receipt)}\n\nE-Receipt & Rating Layanan:\n${url}`;

  if (typeof navigator !== 'undefined' && navigator.share) {
    try {
      await navigator.share({
        title: `Struk ${receipt.kode_penjualan}`,
        text,
        url,
      });
      return 'E-Receipt berhasil dibagikan.';
    } catch {
      // User cancelled share sheet -> fall back to clipboard
    }
  }

  if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
    await navigator.clipboard.writeText(text);
    return 'Teks E-Receipt & tautan berhasil disalin ke clipboard!';
  }
  return url;
}

export interface BarcodeLabelItem {
  kode_produk: string;
  kode_barcode?: string | null;
  nama_produk: string;
  harga: number;
  qty?: number;
}

export function wrapTsplTitle(title: string, maxCharsPerLine = 20): string[] {
  const clean = title.replace(/["\r\n]+/g, ' ').replace(/\s+/g, ' ').trim();
  if (!clean) return [''];
  if (clean.length <= maxCharsPerLine) return [clean];
  const words = clean.split(' ');
  const lines: string[] = [];
  let cur = '';
  for (const w of words) {
    if (!cur) {
      cur = w.length > maxCharsPerLine ? w.slice(0, maxCharsPerLine) : w;
    } else if (`${cur} ${w}`.length <= maxCharsPerLine) {
      cur = `${cur} ${w}`;
    } else {
      lines.push(cur);
      if (lines.length === 2) {
        cur = '';
        break;
      }
      cur = w.length > maxCharsPerLine ? w.slice(0, maxCharsPerLine) : w;
    }
  }
  if (cur && lines.length < 2) lines.push(cur);
  return lines.slice(0, 2);
}

/**
 * Generates TSPL 2-column 33x15mm (203 DPI) label commands per README §6.
 */
export function buildTsplLabelCommands(labels: BarcodeLabelItem[]): string {
  const expanded: BarcodeLabelItem[] = [];
  for (const item of labels) {
    const qty = Math.max(1, Math.min(500, Math.round(item.qty ?? 1)));
    for (let i = 0; i < qty; i++) expanded.push(item);
  }
  if (expanded.length === 0) return '';

  const COL_X = [8, 280];
  const cmds = ['SIZE 68 mm, 15 mm', 'GAP 2 mm, 0 mm', 'DIRECTION 1', 'DENSITY 8'];
  const fmt = new Intl.NumberFormat('id-ID', { maximumFractionDigits: 0 });

  for (let i = 0; i < expanded.length; i += 2) {
    cmds.push('CLS');
    for (let col = 0; col < 2; col++) {
      const lbl = expanded[i + col];
      if (!lbl) continue;
      const x = COL_X[col];
      const titleLines = wrapTsplTitle(lbl.nama_produk || lbl.kode_produk, 20);
      const barcode = (lbl.kode_barcode || lbl.kode_produk || '').replace(/"/g, '').trim();
      const codeText = barcode.slice(0, 22);
      const priceText = `Rp ${fmt.format(Math.round(lbl.harga || 0))}`;

      if (titleLines.length === 1) {
        cmds.push(`TEXT ${x},6,"1",0,1,1,"${titleLines[0]}"`);
        if (barcode) cmds.push(`BARCODE ${x},21,"128",50,0,0,1,2,"${barcode}"`);
        cmds.push(`TEXT ${x},74,"1",0,1,1,"${codeText}"`);
        cmds.push(`TEXT ${x},89,"1",0,1,1,"${priceText}"`);
      } else {
        cmds.push(`TEXT ${x},6,"1",0,1,1,"${titleLines[0]}"`);
        cmds.push(`TEXT ${x},19,"1",0,1,1,"${titleLines[1]}"`);
        if (barcode) cmds.push(`BARCODE ${x},34,"128",42,0,0,1,2,"${barcode}"`);
        cmds.push(`TEXT ${x},79,"1",0,1,1,"${codeText}"`);
        cmds.push(`TEXT ${x},94,"1",0,1,1,"${priceText}"`);
      }
    }
    cmds.push('PRINT 1,1');
  }
  return cmds.join('\r\n') + '\r\n';
}

export async function printBarcodeLabels(
  labels: BarcodeLabelItem[],
  printerNameOverride?: string,
): Promise<PrintResult & { tspl?: string }> {
  const tspl = buildTsplLabelCommands(labels);
  const cached = getCachedHardwareConfig();
  const printerName = (printerNameOverride ?? cached?.label_printer_name ?? '').trim();

  for (const bridgeUrl of getPrintBridgeCandidates()) {
    try {
      const controller = new AbortController();
      const timeout = window.setTimeout(() => controller.abort(), 3000);
      const res = await fetch(`${bridgeUrl}/print/label`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ labels, printer_name: printerName }),
        signal: controller.signal,
      });
      window.clearTimeout(timeout);
      if (res.ok) {
        return {
          via: 'bridge',
          message: `Label barcode TSPL langsung tercetak ke "${printerName || 'Print Bridge'}".`,
          tspl,
        };
      }
    } catch {
      // try next candidate
    }
  }

  if (printerName && tspl) {
    try {
      const res = await fetch(`${API_BASE}/api/v1/backoffice/hardware-settings/direct-raw`, {
        method: 'POST',
        headers: authHeaders(),
        body: JSON.stringify({ printer_name: printerName, raw_text: tspl, action: 'raw' }),
      });
      if (res.ok) {
        return {
          via: 'bridge',
          message: `Label barcode TSPL langsung tercetak ke "${printerName}" (Windows Spooler).`,
          tspl,
        };
      }
    } catch {
      // ignore
    }
  }

  return {
    via: 'browser',
    message: 'Print Bridge & direct spooler tidak aktif — perintah TSPL disiapkan untuk preview/unduh.',
    tspl,
  };
}

export async function kickCashDrawer(printerNameOverride?: string): Promise<boolean> {
  const cached = getCachedHardwareConfig();
  const printerName = (printerNameOverride ?? cached?.printer_name ?? '').trim();
  for (const bridgeUrl of getPrintBridgeCandidates()) {
    try {
      const controller = new AbortController();
      const timeout = window.setTimeout(() => controller.abort(), 2000);
      const res = await fetch(`${bridgeUrl}/drawer/open`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ printer_name: printerName }),
        signal: controller.signal,
      });
      window.clearTimeout(timeout);
      if (res.ok) return true;
    } catch {
      // try next
    }
  }

  if (printerName) {
    try {
      const res = await fetch(`${API_BASE}/api/v1/backoffice/hardware-settings/direct-raw`, {
        method: 'POST',
        headers: authHeaders(),
        body: JSON.stringify({ printer_name: printerName, action: 'drawer' }),
      });
      return res.ok;
    } catch {
      return false;
    }
  }
  return false;
}

export function getReceiptShowLogo(): boolean {
  try {
    const v = localStorage.getItem(RECEIPT_SHOW_LOGO_KEY);
    if (v === 'false' || v === '0') return false;
  } catch {
    // ignore
  }
  return true;
}

export function setReceiptShowLogo(show: boolean): void {
  try {
    localStorage.setItem(RECEIPT_SHOW_LOGO_KEY, show ? 'true' : 'false');
  } catch {
    // ignore
  }
}

export function resolveReceiptHeaderLines(hw?: Partial<HardwareSettingConfig> | null): string[] {
  const state = useAuthStore.getState();
  const pam = (state.activePameran ?? state.accessiblePameran?.[0] ?? null) as unknown as Record<string, unknown> | null;
  const out = (state.activeOutlet ?? state.accessibleOutlets?.[0] ?? null) as unknown as Record<string, unknown> | null;

  const pickStr = (obj: Record<string, unknown> | null, keys: string[]): string => {
    if (!obj) return '';
    for (const k of keys) {
      const val = obj[k];
      if (typeof val === 'string' && val.trim()) return val.trim();
    }
    return '';
  };

  // 1. Nama Toko Header (kosong -> ambil dari Pameran/Toko atau Outlet aktif)
  const shopName =
    (hw?.shop_name_header ?? '').trim() ||
    pickStr(pam, ['header_struk', 'nama_pameran', 'pameran_name', 'store_name']) ||
    pickStr(out, ['receipt_header', 'outlet_name', 'nama_outlet']) ||
    'SYAAMIL STORE';

  // 2. Alamat & Telepon (kosong -> ambil dari Pameran/Toko atau Outlet aktif)
  const rawAddr = (hw?.shop_address_header ?? '').trim();
  const addrLines: string[] = [];

  if (rawAddr) {
    for (const ln of rawAddr.split('\n')) {
      const t = ln.trim();
      if (t) addrLines.push(t);
    }
  } else {
    const h2 =
      pickStr(pam, ['header_struk_2']) ||
      pickStr(out, ['receipt_header_2']);
    const street =
      pickStr(pam, ['alamat', 'address', 'address_line1']) ||
      pickStr(out, ['address_line1', 'alamat', 'address']);
    const city =
      pickStr(pam, ['kota', 'city']) ||
      pickStr(out, ['city', 'kota']);
    const phone =
      pickStr(pam, ['telepon', 'phone', 'no_telp']) ||
      pickStr(out, ['phone', 'telepon', 'no_telp']);

    if (h2) addrLines.push(h2);
    if (street) addrLines.push(street);
    if (city) addrLines.push(city);
    if (phone) {
      addrLines.push(phone.toLowerCase().startsWith('telp') ? phone : `Telp: ${phone}`);
    }
  }

  const result: string[] = [shopName];
  for (const line of addrLines) {
    if (!result.includes(line)) result.push(line);
  }
  return result;
}