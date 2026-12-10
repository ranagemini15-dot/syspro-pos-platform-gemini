import { getCachedReceiptTemplate, getCachedStoreBranding, RECEIPT_TEMPLATE_CACHE_KEY } from './receiptTemplate';
import { buildClosingReceiptLines, buildSampleClosingReceipt } from './closingReceiptLayout';
import type { ClosingReceipt, ReceiptPayload } from '../types/pos';
import type { HardwareSettingConfig } from './api';
import { useAuthStore } from '../store/authStore';
import { useBrandingStore } from '../store/brandingStore';
import {
  getBluetoothConnectionStatus,
  printBluetoothClosing,
  printBluetoothReceipt,
} from './bluetoothPrinter';
import { buildWhatsAppReceiptText } from './whatsappReceipt';
import { buildReceiptTextLines, isReceiptDeduksi, type DeduksiSlipRole } from './receiptLayout';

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

function readDeviceLocalPrinterOverlay(terminalId?: string): Partial<HardwareSettingConfig> | null {
  try {
    const raw = localStorage.getItem('syspro_local_printer_cache');
    if (!raw) return null;
    const map = JSON.parse(raw) as Record<string, Partial<HardwareSettingConfig>>;
    if (!map || typeof map !== 'object') return null;

    const key = (terminalId || '').trim();
    const direct = key ? map[key] : undefined;
    if (direct && (direct.printer_name || direct.label_printer_name)) return direct;

    const defTerm = map['TERM-01'];
    if (defTerm && (defTerm.printer_name || defTerm.label_printer_name)) return defTerm;

    const firstWithPrinter = Object.values(map).find(
      (v) => v && typeof v === 'object' && Boolean(v.printer_name || v.label_printer_name),
    );
    return firstWithPrinter ?? direct ?? defTerm ?? null;
  } catch {
    return null;
  }
}
export function cacheHardwareConfig(cfg: HardwareSettingConfig): void {
  try {
    const localPrn = readDeviceLocalPrinterOverlay(cfg?.terminal_name);
    const merged: HardwareSettingConfig = localPrn
      ? {
          ...cfg,
          ...localPrn,
          printer_name: localPrn.printer_name || cfg.printer_name || '',
          report_printer_name: localPrn.report_printer_name || cfg.report_printer_name || '',
          label_printer_name: localPrn.label_printer_name || cfg.label_printer_name || '',
        }
      : cfg;
    localStorage.setItem(HW_CACHE_KEY, JSON.stringify(merged));
  } catch {
    // ignore
  }
}

export function getCachedHardwareConfig(): HardwareSettingConfig | null {
  try {
    const raw = localStorage.getItem(HW_CACHE_KEY);
    const parsed = raw ? (JSON.parse(raw) as HardwareSettingConfig) : null;
    const localPrn = readDeviceLocalPrinterOverlay(parsed?.terminal_name);
    if (!parsed && !localPrn) return null;
    if (!parsed && localPrn) {
      return {
        terminal_name: 'TERM-01',
        ...localPrn,
      } as HardwareSettingConfig;
    }
    if (parsed && localPrn) {
      return {
        ...parsed,
        ...localPrn,
        printer_name: localPrn.printer_name || parsed.printer_name || '',
        report_printer_name: localPrn.report_printer_name || parsed.report_printer_name || '',
        label_printer_name: localPrn.label_printer_name || parsed.label_printer_name || '',
      };
    }
    return parsed;
  } catch {
    return null;
  }
}

export interface PrintResult {
  via: 'bridge' | 'bluetooth' | 'browser' | 'ereceipt';
  message: string;
}

export async function listLocalBridgePrinters(): Promise<string[] | null> {
  for (const baseUrl of getPrintBridgeCandidates()) {
    try {
      const controller = new AbortController();
      // Timeout 7000ms agar kompatibel dengan Print Bridge versi lama (PowerShell ~2.5-4s)
      // maupun versi baru Win32 EnumPrintersW (< 5ms)
      const timeout = window.setTimeout(() => controller.abort(), 7000);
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
      const timeout = window.setTimeout(() => controller.abort(), 3000);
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

export async function printReceipt(
  receipt: ReceiptPayload,
  options: PrintReceiptOptions = {},
): Promise<PrintResult> {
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

  if (mode === 'ereceipt' && !options.forceChannel) {
    return {
      via: 'ereceipt',
      message: 'Mode E-Receipt aktif — pelanggan dapat scan QR E-Receipt atau terima struk via WhatsApp/Share.',
    };
  }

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

  const resolved = resolveReceiptBranding(cached, receipt.logo_url);
  const rawLogoUrl = (options.logoUrl ?? '').trim() || resolved.logoUrl;
  const logoUrl = getReceiptShowLogo() ? rawLogoUrl : '';

  const currentHeaders = Array.isArray(receipt.header_lines) ? receipt.header_lines.filter(Boolean) : [];
  const currentFooters = Array.isArray(receipt.footer_lines) ? receipt.footer_lines.filter(Boolean) : [];
  const hasTerminalHeaderOverride = Boolean((cached?.shop_name_header ?? '').trim() || (cached?.shop_address_header ?? '').trim());
  const hasTerminalFooterOverride = Boolean((cached?.footer_message ?? '').trim());

  const effectiveReceipt: ReceiptPayload = {
    ...receipt,
    logo_url: logoUrl || receipt.logo_url,
    header_lines:
      hasTerminalHeaderOverride ||
        currentHeaders.length === 0 ||
        (currentHeaders.length === 1 && currentHeaders[0] === 'SYSPro Point of Sales')
        ? resolved.headerLines
        : currentHeaders,
    footer_lines:
      hasTerminalFooterOverride || currentFooters.length === 0
        ? resolved.footerLines
        : currentFooters,
  };

  // Single Source of Truth 1:1 dengan Preview (receiptLayout.ts)
  const renderedLines = buildReceiptTextLines(effectiveReceipt, {
    paperSize,
    deduksiSlipRole: options.deduksiSlipRole ?? '',
    payrollPeriod: options.payrollPeriod ?? '',
    payrollTenor: options.payrollTenor ?? 0,
  });

  const activeTpl = getCachedReceiptTemplate();
  const appOrigin =
    typeof window !== 'undefined' && window.location?.origin
      ? window.location.origin.replace(/\/$/, '')
      : API_BASE;
  const qrUrl =
    activeTpl.show_ereceipt_qr && effectiveReceipt.kode_penjualan
      ? `${appOrigin}/wisata-quran/struk/${encodeURIComponent(effectiveReceipt.kode_penjualan)}`
      : '';

  const bodyObj = {
    qr_url: qrUrl,
    origin_url: appOrigin,
    receipt: effectiveReceipt,
    rendered_lines: renderedLines,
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
        body: JSON.stringify({
          rendered_lines: buildClosingReceiptLines(closing, getCachedHardwareConfig()?.paper_size ?? '58mm'), closing_receipt: closing, printer_name: printerName }),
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
  return `${origin}/wisata-quran/struk/${encodeURIComponent(kodePenjualan)}`;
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
    if (localStorage.getItem(RECEIPT_TEMPLATE_CACHE_KEY)) {
      return getCachedReceiptTemplate().show_logo;
    }
  } catch { /* fallback */ }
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

export interface ResolvedReceiptBranding {
  logoUrl: string;
  logoSource: string;
  shopName: string;
  shopNameSource: string;
  addressLines: string[];
  addressSource: string;
  legalLine: string;
  headerLines: string[];
  footerLines: string[];
  footerSource: string;
}

function resolveReceiptBrandingBase(
  hw?: Partial<HardwareSettingConfig> | null,
  receiptLogoUrl?: string,
): ResolvedReceiptBranding {
  const auth = useAuthStore.getState();
  const tenantBranding = useBrandingStore.getState().branding;
  const out = auth.activeOutlet ?? auth.accessibleOutlets?.[0] ?? null;
  const pam = auth.activePameran ?? auth.accessiblePameran?.[0] ?? null;

  let logoUrl = '';
  let logoSource = 'Belum diatur';
  if ((hw?.logo_url ?? '').trim()) {
    logoUrl = (hw?.logo_url ?? '').trim();
    logoSource = 'Override Printer Nota';
  } else if ((receiptLogoUrl ?? '').trim()) {
    logoUrl = (receiptLogoUrl ?? '').trim();
    logoSource = 'Master Organisasi';
  } else if ((out?.logo_url ?? '').trim()) {
    logoUrl = (out?.logo_url ?? '').trim();
    logoSource = `Logo Store (${out?.outlet_code})`;
  } else if ((out?.entity_logo_url ?? '').trim()) {
    logoUrl = (out?.entity_logo_url ?? '').trim();
    logoSource = `Logo PT (${out?.entity_name || 'Entity'})`;
  } else if ((out?.tenant_logo_url ?? '').trim()) {
    logoUrl = (out?.tenant_logo_url ?? '').trim();
    logoSource = `Logo Holding (${out?.tenant_brand_name || 'Tenant'})`;
  } else if ((tenantBranding?.logo_url ?? '').trim()) {
    logoUrl = tenantBranding.logo_url.trim();
    logoSource = `Logo Holding (${tenantBranding.app_title || tenantBranding.brand_name || 'Tenant'})`;
  }

  let shopName = '';
  let shopNameSource = 'Default';
  if ((hw?.shop_name_header ?? '').trim()) {
    shopName = (hw?.shop_name_header ?? '').trim();
    shopNameSource = 'Override Printer Nota';
  } else if ((out?.receipt_header ?? '').trim()) {
    shopName = (out?.receipt_header ?? '').trim();
    shopNameSource = `Outlet (${out?.outlet_code})`;
  } else if ((out?.outlet_name ?? '').trim()) {
    shopName = out!.outlet_name.trim();
    shopNameSource = `Outlet (${out?.outlet_code})`;
  } else if ((pam?.header_struk_1 ?? '').trim()) {
    shopName = (pam?.header_struk_1 ?? '').trim();
    shopNameSource = `Lokasi (${pam?.kode_pameran})`;
  } else if ((pam?.nama_pameran ?? '').trim()) {
    shopName = pam!.nama_pameran.trim();
    shopNameSource = `Lokasi (${pam?.kode_pameran})`;
  } else if ((out?.entity_name ?? '').trim()) {
    shopName = out!.entity_name!.trim();
    shopNameSource = 'Entitas / PT';
  } else {
    shopName = (out?.tenant_brand_name || tenantBranding?.brand_name || 'SYAAMIL STORE').trim();
    shopNameSource = 'Tenant / Holding';
  }

  const addressLines: string[] = [];
  let addressSource = 'Belum diatur';
  const pushUnique = (dst: string[], ln: string) => {
    const clean = ln.trim();
    if (clean && !dst.some((x) => x.toLowerCase() === clean.toLowerCase())) {
      dst.push(clean);
    }
  };

  const rawHwAddr = (hw?.shop_address_header ?? '').trim();
  if (rawHwAddr) {
    addressSource = 'Override Printer Nota';
    for (const ln of rawHwAddr.split('\n')) pushUnique(addressLines, ln);
  } else {
    const h2 = (out?.receipt_header_2 ?? '').trim() || (pam?.header_struk_2 ?? '').trim();
    const street = (out?.alamat ?? '').trim();
    const city = (out?.kota ?? '').trim();
    const phone = (out?.phone ?? '').trim();

    if (h2 || street || city || phone) {
      addressSource = out ? `Outlet (${out.outlet_code})` : 'Lokasi Pameran';
      if (h2) pushUnique(addressLines, h2);
      if (street) pushUnique(addressLines, street);
      if (city) pushUnique(addressLines, city);
      if (phone) pushUnique(addressLines, phone.toLowerCase().startsWith('telp') ? phone : `Telp: ${phone}`);
    } else if ((out?.entity_alamat ?? '').trim() || (out?.entity_phone ?? '').trim()) {
      addressSource = `Entitas / PT (${out?.entity_name || 'Entity'})`;
      if (out?.entity_alamat) pushUnique(addressLines, out.entity_alamat);
      if (out?.entity_phone) {
        const ep = out.entity_phone.trim();
        pushUnique(addressLines, ep.toLowerCase().startsWith('telp') ? ep : `Telp: ${ep}`);
      }
    }
  }

  let legalLine = '';
  if (out?.is_pkp) {
    const legal = (out.entity_legal_name || out.entity_name || '').trim();
    const npwp = (out.entity_npwp || '').trim();
    if (legal && npwp) legalLine = `${legal} • NPWP: ${npwp}`;
    else if (legal) legalLine = legal;
    else if (npwp) legalLine = `NPWP: ${npwp}`;
  }

  const headerLines: string[] = [shopName];
  for (const ln of addressLines) pushUnique(headerLines, ln);
  if (legalLine) pushUnique(headerLines, legalLine);

  const footerLines: string[] = [];
  let footerSource = 'Default Sistem';
  const rawHwFooter = (hw?.footer_message ?? '').trim();
  if (rawHwFooter) {
    footerSource = 'Override Printer Nota';
    for (const ln of rawHwFooter.split('\n')) pushUnique(footerLines, ln);
  } else {
    const f1 = (out?.receipt_footer ?? '').trim() || (pam?.footer_struk_1 ?? '').trim();
    const f2 = (out?.receipt_footer_2 ?? '').trim() || (pam?.footer_struk_2 ?? '').trim();
    if (f1 || f2) {
      footerSource = out ? `Outlet (${out.outlet_code})` : 'Lokasi Pameran';
      if (f1) pushUnique(footerLines, f1);
      if (f2) pushUnique(footerLines, f2);
    } else {
      footerLines.push('Terima kasih telah berbelanja!');
    }
  }

  return {
    logoUrl,
    logoSource,
    shopName,
    shopNameSource,
    addressLines,
    addressSource,
    legalLine,
    headerLines,
    footerLines,
    footerSource,
  };
}

export function resolveReceiptHeaderLines(hw?: Partial<HardwareSettingConfig> | null): string[] {
  return resolveReceiptBranding(hw).headerLines;
}

// import type { ClosingReceipt, ReceiptPayload } from '../types/pos';
// import type { HardwareSettingConfig } from './api';
// import { useAuthStore } from '../store/authStore';
// import { useBrandingStore } from '../store/brandingStore';
// import {
//   getBluetoothConnectionStatus,
//   printBluetoothClosing,
//   printBluetoothReceipt,
// } from './bluetoothPrinter';
// import { buildWhatsAppReceiptText } from './whatsappReceipt';
// import { isReceiptDeduksi, type DeduksiSlipRole } from './receiptLayout';

// const API_BASE = (import.meta.env.VITE_API_BASE_URL as string | undefined)?.replace(/\/$/, '') ?? '';
// const DEFAULT_BRIDGE_URL = (
//   (import.meta.env.VITE_PRINT_BRIDGE_URL as string | undefined) ?? 'http://127.0.0.1:9100'
// ).replace(/\/$/, '');

// const HW_CACHE_KEY = 'syspro_hardware_config';
// const CUSTOM_BRIDGE_KEY = 'syspro_print_bridge_url';
// const MOBILE_PRINT_MODE_KEY = 'syspro_mobile_print_mode';
// const RECEIPT_SHOW_LOGO_KEY = 'syspro_receipt_show_logo';

// export type MobilePrintMode = 'auto' | 'bluetooth' | 'bridge' | 'ereceipt';

// function authHeaders(): Record<string, string> {
//   const token = useAuthStore.getState().accessToken;
//   return token
//     ? { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` }
//     : { 'Content-Type': 'application/json' };
// }

// export function getCustomPrintBridgeUrl(): string {
//   try {
//     return (localStorage.getItem(CUSTOM_BRIDGE_KEY) ?? '').trim().replace(/\/$/, '');
//   } catch {
//     return '';
//   }
// }

// export function setCustomPrintBridgeUrl(url: string): void {
//   try {
//     const clean = url.trim().replace(/\/$/, '');
//     if (clean) localStorage.setItem(CUSTOM_BRIDGE_KEY, clean);
//     else localStorage.removeItem(CUSTOM_BRIDGE_KEY);
//   } catch {
//     // ignore
//   }
// }

// export function getMobilePrintMode(): MobilePrintMode {
//   try {
//     const v = localStorage.getItem(MOBILE_PRINT_MODE_KEY);
//     if (v === 'bluetooth' || v === 'bridge' || v === 'ereceipt' || v === 'auto') return v;
//   } catch {
//     // ignore
//   }
//   return 'auto';
// }

// export function setMobilePrintMode(mode: MobilePrintMode): void {
//   try {
//     localStorage.setItem(MOBILE_PRINT_MODE_KEY, mode);
//   } catch {
//     // ignore
//   }
// }

// /**
//  * Returns ordered candidate URLs for Print Bridge:
//  * 1) Custom LAN Print Bridge URL configured on mobile/tablet (e.g. http://192.168.1.8:9100)
//  * 2) Localhost Print Bridge (http://127.0.0.1:9100)
//  * 3) Auto-discovered LAN host Print Bridge when opened via LAN IP (http://<host>:9100)
//  */
// export function getPrintBridgeCandidates(): string[] {
//   const list: string[] = [];
//   const custom = getCustomPrintBridgeUrl();
//   if (custom) list.push(custom);

//   if (!list.includes(DEFAULT_BRIDGE_URL)) {
//     list.push(DEFAULT_BRIDGE_URL);
//   }

//   if (typeof window !== 'undefined') {
//     const host = window.location.hostname;
//     const isLocal = host === 'localhost' || host === '127.0.0.1' || host === '::1';
//     if (!isLocal && window.location.protocol === 'http:') {
//       const lanUrl = `http://${host}:9100`;
//       if (!list.includes(lanUrl)) list.push(lanUrl);
//     }
//   }
//   return list;
// }

// export function cacheHardwareConfig(cfg: Partial<HardwareSettingConfig>): void {
//   try {
//     localStorage.setItem(HW_CACHE_KEY, JSON.stringify(cfg));
//   } catch {
//     // ignore storage quota errors
//   }
// }

// export function getCachedHardwareConfig(): Partial<HardwareSettingConfig> | null {
//   try {
//     const raw = localStorage.getItem(HW_CACHE_KEY);
//     if (!raw) return null;
//     return JSON.parse(raw) as Partial<HardwareSettingConfig>;
//   } catch {
//     return null;
//   }
// }

// export interface PrintResult {
//   via: 'bridge' | 'bluetooth' | 'browser' | 'ereceipt';
//   message: string;
// }

// /**
//  * Fetches installed Windows/OS printers from the active Local/LAN Print Bridge.
//  */
// export async function listLocalBridgePrinters(): Promise<string[] | null> {
//   for (const baseUrl of getPrintBridgeCandidates()) {
//     try {
//       const controller = new AbortController();
//       const timeout = window.setTimeout(() => controller.abort(), 1600);
//       const res = await fetch(`${baseUrl}/printers`, { signal: controller.signal });
//       window.clearTimeout(timeout);
//       if (!res.ok) continue;
//       const json = await res.json();
//       if (Array.isArray(json?.printers)) return json.printers;
//     } catch {
//       // try next candidate
//     }
//   }
//   return null;
// }

// export async function probePrintBridgeHealth(urlOverride?: string): Promise<{ ok: boolean; url: string; message: string }> {
//   const targets = urlOverride ? [urlOverride.trim().replace(/\/$/, '')] : getPrintBridgeCandidates();
//   for (const url of targets) {
//     if (!url) continue;
//     try {
//       const controller = new AbortController();
//       const timeout = window.setTimeout(() => controller.abort(), 2000);
//       const res = await fetch(`${url}/health`, { signal: controller.signal });
//       window.clearTimeout(timeout);
//       if (res.ok) {
//         return { ok: true, url, message: `Terhubung ke Print Bridge (${url})` };
//       }
//     } catch {
//       // continue
//     }
//   }
//   return {
//     ok: false,
//     url: targets[0] || DEFAULT_BRIDGE_URL,
//     message: 'Print Bridge tidak terjangkau. Pastikan Print Bridge berjalan dan port 9100 diizinkan di LAN.',
//   };
// }

// export interface PrintReceiptOptions {
//   deduksiSlipRole?: DeduksiSlipRole;
//   payrollPeriod?: string;
//   payrollTenor?: number;
//   printDualDeduksi?: boolean;
//   openDrawer?: boolean;
//   printerName?: string;
//   paperSize?: string;
//   printMode?: number;
//   isAutoCut?: boolean;
//   rawPrintLineCount?: number;
//   logoUrl?: string;
//   allowBrowserFallback?: boolean;
//   forceChannel?: 'bluetooth' | 'bridge' | 'browser';
// }

// /**
//  * Unified Receipt Printer for Desktop, Tablet & Smartphone:
//  * Supports Bluetooth ESC/POS, Local/LAN Print Bridge (:9100), Backend Direct Spooler, and E-Receipt mode.
//  */
// export async function printReceipt(
//   receipt: ReceiptPayload,
//   options: PrintReceiptOptions = {},
// ): Promise<PrintResult> {
//   // Khusus transaksi Deduksi asli: cetak otomatis 2 kali (1. Arsip Admin + TTD, 2. Untuk Karyawan)
//   const shouldDualDeduksi =
//     options.printDualDeduksi === true ||
//     (options.printDualDeduksi !== false &&
//       options.deduksiSlipRole === undefined &&
//       !receipt.is_copy &&
//       isReceiptDeduksi(receipt));
//   if (shouldDualDeduksi) {
//     const first = await printReceipt(receipt, {
//       ...options,
//       openDrawer: false,
//       deduksiSlipRole: 'admin',
//       printDualDeduksi: false,
//     });
//     const firstRec = first as unknown as Record<string, unknown>;
//     if (firstRec.printed === false || firstRec.success === false || firstRec.ok === false) {
//       return first;
//     }
//     await new Promise((r) => setTimeout(r, 700));
//     const second = await printReceipt(receipt, {
//       ...options,
//       openDrawer: false,
//       deduksiSlipRole: 'employee',
//       printDualDeduksi: false,
//     });
//     const secondRec = second as unknown as Record<string, unknown>;
//     const secondFailed =
//       secondRec.printed === false || secondRec.success === false || secondRec.ok === false;
//     return {
//       ...second,
//       message: secondFailed
//         ? `Slip Admin tercetak, namun Slip Karyawan gagal: ${second.message}`
//         : 'Cetak 2x Deduksi berhasil (1. Arsip Admin + TTD, 2. Untuk Karyawan).',
//     };
//   }

//   const mode = options.forceChannel ?? getMobilePrintMode();

//   // E-Receipt-only preference when auto-triggered after checkout
//   if (mode === 'ereceipt' && !options.forceChannel) {
//     return {
//       via: 'ereceipt',
//       message: 'Mode E-Receipt aktif — pelanggan dapat scan QR E-Receipt atau terima struk via WhatsApp/Share.',
//     };
//   }

//   // 1. Web Bluetooth ESC/POS (when explicitly chosen OR already paired & connected in 'auto' mode)
//   const btStatus = getBluetoothConnectionStatus();
//   if (mode === 'bluetooth' || (mode === 'auto' && btStatus.connected)) {
//     try {
//       const btRes = await printBluetoothReceipt(receipt, mode === 'bluetooth');
//       return { via: 'bluetooth', message: btRes.message };
//     } catch (err) {
//       if (mode === 'bluetooth') {
//         return {
//           via: 'bluetooth',
//           message: err instanceof Error ? `Gagal cetak Bluetooth: ${err.message}` : 'Gagal mencetak ke printer Bluetooth.',
//         };
//       }
//       // In 'auto' mode, fall through to Print Bridge / Backend Spooler
//     }
//   }

//   if (options.forceChannel === 'browser') {
//     window.print();
//     return { via: 'browser', message: 'Membuka dialog cetak browser.' };
//   }

//   const cached = getCachedHardwareConfig();
//   const printerName = (options.printerName ?? cached?.printer_name ?? '').trim();
//   const paperSize = options.paperSize ?? cached?.paper_size ?? '80mm';
//   const printMode = options.printMode ?? cached?.print_mode ?? 1;
//   const isAutoCut = options.isAutoCut ?? cached?.is_auto_cut ?? true;
//   const rawPrintLineCount = options.rawPrintLineCount ?? cached?.raw_print_line_count ?? 4;

//   const resolved = resolveReceiptBranding(cached, receipt.logo_url);
//   const rawLogoUrl = (options.logoUrl ?? '').trim() || resolved.logoUrl;
//   const logoUrl = getReceiptShowLogo() ? rawLogoUrl : '';

//   const currentHeaders = Array.isArray(receipt.header_lines) ? receipt.header_lines.filter(Boolean) : [];
//   const currentFooters = Array.isArray(receipt.footer_lines) ? receipt.footer_lines.filter(Boolean) : [];
//   const hasTerminalHeaderOverride = Boolean((cached?.shop_name_header ?? '').trim() || (cached?.shop_address_header ?? '').trim());
//   const hasTerminalFooterOverride = Boolean((cached?.footer_message ?? '').trim());

//   const effectiveReceipt: ReceiptPayload = {
//     ...receipt,
//     logo_url: logoUrl || receipt.logo_url,
//     header_lines:
//       hasTerminalHeaderOverride ||
//       currentHeaders.length === 0 ||
//       (currentHeaders.length === 1 && currentHeaders[0] === 'SYSPro Point of Sales')
//         ? resolved.headerLines
//         : currentHeaders,
//     footer_lines:
//       hasTerminalFooterOverride || currentFooters.length === 0
//         ? resolved.footerLines
//         : currentFooters,
//   };

//   const bodyObj = {
//     receipt: effectiveReceipt,
//     open_drawer: Boolean(options.openDrawer),
//     printer_name: printerName,
//     paper_size: paperSize,
//     print_mode: printMode,
//     is_auto_cut: isAutoCut,
//     raw_print_line_count: rawPrintLineCount,
//     logo_url:
//       logoUrl && logoUrl.startsWith('/')
//         ? `${API_BASE || (typeof window !== 'undefined' ? window.location.origin : '')}${logoUrl}`
//         : logoUrl,
//     deduksi_slip_role: options.deduksiSlipRole ?? '',
//     payroll_period: options.payrollPeriod ?? '',
//     payroll_tenor: options.payrollTenor ?? 0,
//   };

//   // 2. Local or LAN Print Bridge (:9100)
//   for (const bridgeUrl of getPrintBridgeCandidates()) {
//     try {
//       const controller = new AbortController();
//       const timeout = window.setTimeout(() => controller.abort(), 2800);
//       const res = await fetch(`${bridgeUrl}/print/receipt`, {
//         method: 'POST',
//         headers: { 'Content-Type': 'application/json' },
//         body: JSON.stringify(bodyObj),
//         signal: controller.signal,
//       });
//       window.clearTimeout(timeout);

//       const json = await res.json().catch(() => null);
//       if (res.ok && (json?.ok || json?.status === 'ok')) {
//         const target = json?.result?.printer_name || json?.printer_name || printerName || 'Print Bridge';
//         const viaHost = bridgeUrl.includes('127.0.0.1') ? 'Local Print Bridge' : `Print Bridge LAN (${bridgeUrl})`;
//         return {
//           via: 'bridge',
//           message: `Struk terkirim ke "${target}" via ${viaHost}.`,
//         };
//       }
//       if (json?.error) {
//         return {
//           via: 'bridge',
//           message: `Gagal cetak ke "${printerName || 'printer'}": ${json.error}`,
//         };
//       }
//     } catch {
//       // Try next Print Bridge candidate
//     }
//   }

//   // 3. Fallback to Backend Go Direct Windows Spooler (/api/v1/backoffice/hardware-settings/direct-print)
//   // Works seamlessly over port 5173 / HTTPS tunnel without opening port 9100!
//   if (printerName) {
//     try {
//       const controller = new AbortController();
//       const timeout = window.setTimeout(() => controller.abort(), 12000);
//       const res = await fetch(`${API_BASE}/api/v1/backoffice/hardware-settings/direct-print`, {
//         method: 'POST',
//         headers: authHeaders(),
//         body: JSON.stringify(bodyObj),
//         signal: controller.signal,
//       });
//       window.clearTimeout(timeout);
//       const json = await res.json().catch(() => null);
//       if (res.ok && json?.success) {
//         return {
//           via: 'bridge',
//           message: `Struk terkirim ke "${json?.data?.printer_name || printerName}" via Server Spooler.`,
//         };
//       }
//       if (json?.error?.message) {
//         return {
//           via: 'bridge',
//           message: `Gagal direct print ke "${printerName}": ${json.error.message}`,
//         };
//       }
//     } catch {
//       // Backend direct print unreachable
//     }
//   }

//   if (options.allowBrowserFallback) {
//     window.print();
//     return {
//       via: 'browser',
//       message: 'Direct print tidak tersedia — menggunakan dialog cetak browser.',
//     };
//   }
//   return {
//     via: 'bridge',
//     message: printerName
//       ? `Printer "${printerName}" belum terjangkau. Gunakan tombol Bluetooth, E-Receipt/WA, atau pastikan Print Bridge aktif.`
//       : 'Gunakan Cetak Bluetooth, E-Receipt (QR/WA), atau pilih printer di Pengaturan Hardware.',
//   };
// }

// export async function printClosingReceipt(
//   closing: ClosingReceipt,
//   forceChannel?: 'bluetooth' | 'bridge',
// ): Promise<PrintResult> {
//   const mode = forceChannel ?? getMobilePrintMode();
//   const btStatus = getBluetoothConnectionStatus();

//   if (mode === 'bluetooth' || (mode === 'auto' && btStatus.connected)) {
//     try {
//       const btRes = await printBluetoothClosing(closing, mode === 'bluetooth');
//       return { via: 'bluetooth', message: btRes.message };
//     } catch (err) {
//       if (mode === 'bluetooth') {
//         return {
//           via: 'bluetooth',
//           message: err instanceof Error ? err.message : 'Gagal cetak Bluetooth.',
//         };
//       }
//     }
//   }

//   const cached = getCachedHardwareConfig();
//   const printerName = (cached?.printer_name ?? '').trim();
//   for (const bridgeUrl of getPrintBridgeCandidates()) {
//     try {
//       const controller = new AbortController();
//       const timeout = window.setTimeout(() => controller.abort(), 6000);
//       const res = await fetch(`${bridgeUrl}/print/closing`, {
//         method: 'POST',
//         headers: { 'Content-Type': 'application/json' },
//         body: JSON.stringify({ closing_receipt: closing, printer_name: printerName }),
//         signal: controller.signal,
//       });
//       window.clearTimeout(timeout);

//       if (res.ok) {
//         return { via: 'bridge', message: `Z-Report closing tercetak ke "${printerName || 'Print Bridge'}".` };
//       }
//     } catch {
//       // try next
//     }
//   }

//   return {
//     via: 'bridge',
//     message: 'Print Bridge belum terjangkau — hubungkan Printer Bluetooth atau gunakan cetak browser.',
//   };
// }

// export function getEReceiptUrl(kodePenjualan: string): string {
//   const origin = typeof window !== 'undefined' ? window.location.origin : '';
//   return `${origin}/wisata-quran/struk/${encodeURIComponent(kodePenjualan)}`;
// }

// export async function shareDigitalReceipt(receipt: ReceiptPayload): Promise<string> {
//   const url = getEReceiptUrl(receipt.kode_penjualan);
//   const text = `${buildWhatsAppReceiptText(receipt)}\n\nE-Receipt & Rating Layanan:\n${url}`;

//   if (typeof navigator !== 'undefined' && navigator.share) {
//     try {
//       await navigator.share({
//         title: `Struk ${receipt.kode_penjualan}`,
//         text,
//         url,
//       });
//       return 'E-Receipt berhasil dibagikan.';
//     } catch {
//       // User cancelled share sheet -> fall back to clipboard
//     }
//   }

//   if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
//     await navigator.clipboard.writeText(text);
//     return 'Teks E-Receipt & tautan berhasil disalin ke clipboard!';
//   }
//   return url;
// }

// export interface BarcodeLabelItem {
//   kode_produk: string;
//   kode_barcode?: string | null;
//   nama_produk: string;
//   harga: number;
//   qty?: number;
// }

// export function wrapTsplTitle(title: string, maxCharsPerLine = 20): string[] {
//   const clean = title.replace(/["\r\n]+/g, ' ').replace(/\s+/g, ' ').trim();
//   if (!clean) return [''];
//   if (clean.length <= maxCharsPerLine) return [clean];
//   const words = clean.split(' ');
//   const lines: string[] = [];
//   let cur = '';
//   for (const w of words) {
//     if (!cur) {
//       cur = w.length > maxCharsPerLine ? w.slice(0, maxCharsPerLine) : w;
//     } else if (`${cur} ${w}`.length <= maxCharsPerLine) {
//       cur = `${cur} ${w}`;
//     } else {
//       lines.push(cur);
//       if (lines.length === 2) {
//         cur = '';
//         break;
//       }
//       cur = w.length > maxCharsPerLine ? w.slice(0, maxCharsPerLine) : w;
//     }
//   }
//   if (cur && lines.length < 2) lines.push(cur);
//   return lines.slice(0, 2);
// }

// /**
//  * Generates TSPL 2-column 33x15mm (203 DPI) label commands per README §6.
//  */
// export function buildTsplLabelCommands(labels: BarcodeLabelItem[]): string {
//   const expanded: BarcodeLabelItem[] = [];
//   for (const item of labels) {
//     const qty = Math.max(1, Math.min(500, Math.round(item.qty ?? 1)));
//     for (let i = 0; i < qty; i++) expanded.push(item);
//   }
//   if (expanded.length === 0) return '';

//   const COL_X = [8, 280];
//   const cmds = ['SIZE 68 mm, 15 mm', 'GAP 2 mm, 0 mm', 'DIRECTION 1', 'DENSITY 8'];
//   const fmt = new Intl.NumberFormat('id-ID', { maximumFractionDigits: 0 });

//   for (let i = 0; i < expanded.length; i += 2) {
//     cmds.push('CLS');
//     for (let col = 0; col < 2; col++) {
//       const lbl = expanded[i + col];
//       if (!lbl) continue;
//       const x = COL_X[col];
//       const titleLines = wrapTsplTitle(lbl.nama_produk || lbl.kode_produk, 20);
//       const barcode = (lbl.kode_barcode || lbl.kode_produk || '').replace(/"/g, '').trim();
//       const codeText = barcode.slice(0, 22);
//       const priceText = `Rp ${fmt.format(Math.round(lbl.harga || 0))}`;

//       if (titleLines.length === 1) {
//         cmds.push(`TEXT ${x},6,"1",0,1,1,"${titleLines[0]}"`);
//         if (barcode) cmds.push(`BARCODE ${x},21,"128",50,0,0,1,2,"${barcode}"`);
//         cmds.push(`TEXT ${x},74,"1",0,1,1,"${codeText}"`);
//         cmds.push(`TEXT ${x},89,"1",0,1,1,"${priceText}"`);
//       } else {
//         cmds.push(`TEXT ${x},6,"1",0,1,1,"${titleLines[0]}"`);
//         cmds.push(`TEXT ${x},19,"1",0,1,1,"${titleLines[1]}"`);
//         if (barcode) cmds.push(`BARCODE ${x},34,"128",42,0,0,1,2,"${barcode}"`);
//         cmds.push(`TEXT ${x},79,"1",0,1,1,"${codeText}"`);
//         cmds.push(`TEXT ${x},94,"1",0,1,1,"${priceText}"`);
//       }
//     }
//     cmds.push('PRINT 1,1');
//   }
//   return cmds.join('\r\n') + '\r\n';
// }

// export async function printBarcodeLabels(
//   labels: BarcodeLabelItem[],
//   printerNameOverride?: string,
// ): Promise<PrintResult & { tspl?: string }> {
//   const tspl = buildTsplLabelCommands(labels);
//   const cached = getCachedHardwareConfig();
//   const printerName = (printerNameOverride ?? cached?.label_printer_name ?? '').trim();

//   for (const bridgeUrl of getPrintBridgeCandidates()) {
//     try {
//       const controller = new AbortController();
//       const timeout = window.setTimeout(() => controller.abort(), 3000);
//       const res = await fetch(`${bridgeUrl}/print/label`, {
//         method: 'POST',
//         headers: { 'Content-Type': 'application/json' },
//         body: JSON.stringify({ labels, printer_name: printerName }),
//         signal: controller.signal,
//       });
//       window.clearTimeout(timeout);
//       if (res.ok) {
//         return {
//           via: 'bridge',
//           message: `Label barcode TSPL langsung tercetak ke "${printerName || 'Print Bridge'}".`,
//           tspl,
//         };
//       }
//     } catch {
//       // try next candidate
//     }
//   }

//   if (printerName && tspl) {
//     try {
//       const res = await fetch(`${API_BASE}/api/v1/backoffice/hardware-settings/direct-raw`, {
//         method: 'POST',
//         headers: authHeaders(),
//         body: JSON.stringify({ printer_name: printerName, raw_text: tspl, action: 'raw' }),
//       });
//       if (res.ok) {
//         return {
//           via: 'bridge',
//           message: `Label barcode TSPL langsung tercetak ke "${printerName}" (Windows Spooler).`,
//           tspl,
//         };
//       }
//     } catch {
//       // ignore
//     }
//   }

//   return {
//     via: 'browser',
//     message: 'Print Bridge & direct spooler tidak aktif — perintah TSPL disiapkan untuk preview/unduh.',
//     tspl,
//   };
// }

// export async function kickCashDrawer(printerNameOverride?: string): Promise<boolean> {
//   const cached = getCachedHardwareConfig();
//   const printerName = (printerNameOverride ?? cached?.printer_name ?? '').trim();
//   for (const bridgeUrl of getPrintBridgeCandidates()) {
//     try {
//       const controller = new AbortController();
//       const timeout = window.setTimeout(() => controller.abort(), 2000);
//       const res = await fetch(`${bridgeUrl}/drawer/open`, {
//         method: 'POST',
//         headers: { 'Content-Type': 'application/json' },
//         body: JSON.stringify({ printer_name: printerName }),
//         signal: controller.signal,
//       });
//       window.clearTimeout(timeout);
//       if (res.ok) return true;
//     } catch {
//       // try next
//     }
//   }

//   if (printerName) {
//     try {
//       const res = await fetch(`${API_BASE}/api/v1/backoffice/hardware-settings/direct-raw`, {
//         method: 'POST',
//         headers: authHeaders(),
//         body: JSON.stringify({ printer_name: printerName, action: 'drawer' }),
//       });
//       return res.ok;
//     } catch {
//       return false;
//     }
//   }
//   return false;
// }

// export function getReceiptShowLogo(): boolean {
//   try {
//     const v = localStorage.getItem(RECEIPT_SHOW_LOGO_KEY);
//     if (v === 'false' || v === '0') return false;
//   } catch {
//     // ignore
//   }
//   return true;
// }

// export function setReceiptShowLogo(show: boolean): void {
//   try {
//     localStorage.setItem(RECEIPT_SHOW_LOGO_KEY, show ? 'true' : 'false');
//   } catch {
//     // ignore
//   }
// }

// export interface ResolvedReceiptBranding {
//   logoUrl: string;
//   logoSource: string;
//   shopName: string;
//   shopNameSource: string;
//   addressLines: string[];
//   addressSource: string;
//   legalLine: string;
//   headerLines: string[];
//   footerLines: string[];
//   footerSource: string;
// }

// /**
//  * Canonical Cascading Receipt Branding Resolver:
//  *   1. Printer Nota Override (terminal hardware config, optional)
//  *   2. Store / Outlet SSOT (`t_org_outlet`, auto-synced with `t_pameran`)
//  *   3. Entity / PT (`t_org_entity` — logo PT, alamat PT, & automatic PKP/NPWP legal line)
//  *   4. Tenant / Holding (`t_org_tenant` — fallback terakhir)
//  */
// export function resolveReceiptBranding(
//   hw?: Partial<HardwareSettingConfig> | null,
//   receiptLogoUrl?: string,
// ): ResolvedReceiptBranding {
//   const auth = useAuthStore.getState();
//   const tenantBranding = useBrandingStore.getState().branding;
//   const out = auth.activeOutlet ?? auth.accessibleOutlets?.[0] ?? null;
//   const pam = auth.activePameran ?? auth.accessiblePameran?.[0] ?? null;

//   let logoUrl = '';
//   let logoSource = 'Belum diatur';
//   if ((hw?.logo_url ?? '').trim()) {
//     logoUrl = (hw?.logo_url ?? '').trim();
//     logoSource = 'Override Printer Nota';
//   } else if ((receiptLogoUrl ?? '').trim()) {
//     logoUrl = (receiptLogoUrl ?? '').trim();
//     logoSource = 'Master Organisasi';
//   } else if ((out?.logo_url ?? '').trim()) {
//     logoUrl = (out?.logo_url ?? '').trim();
//     logoSource = `Logo Store (${out?.outlet_code})`;
//   } else if ((out?.entity_logo_url ?? '').trim()) {
//     logoUrl = (out?.entity_logo_url ?? '').trim();
//     logoSource = `Logo PT (${out?.entity_name || 'Entity'})`;
//   } else if ((out?.tenant_logo_url ?? '').trim()) {
//     logoUrl = (out?.tenant_logo_url ?? '').trim();
//     logoSource = `Logo Holding (${out?.tenant_brand_name || 'Tenant'})`;
//   } else if ((tenantBranding?.logo_url ?? '').trim()) {
//     logoUrl = tenantBranding.logo_url.trim();
//     logoSource = `Logo Holding (${tenantBranding.app_title || tenantBranding.brand_name || 'Tenant'})`;
//   }

//   let shopName = '';
//   let shopNameSource = 'Default';
//   if ((hw?.shop_name_header ?? '').trim()) {
//     shopName = (hw?.shop_name_header ?? '').trim();
//     shopNameSource = 'Override Printer Nota';
//   } else if ((out?.receipt_header ?? '').trim()) {
//     shopName = (out?.receipt_header ?? '').trim();
//     shopNameSource = `Outlet (${out?.outlet_code})`;
//   } else if ((out?.outlet_name ?? '').trim()) {
//     shopName = out!.outlet_name.trim();
//     shopNameSource = `Outlet (${out?.outlet_code})`;
//   } else if ((pam?.header_struk_1 ?? '').trim()) {
//     shopName = (pam?.header_struk_1 ?? '').trim();
//     shopNameSource = `Lokasi (${pam?.kode_pameran})`;
//   } else if ((pam?.nama_pameran ?? '').trim()) {
//     shopName = pam!.nama_pameran.trim();
//     shopNameSource = `Lokasi (${pam?.kode_pameran})`;
//   } else if ((out?.entity_name ?? '').trim()) {
//     shopName = out!.entity_name!.trim();
//     shopNameSource = 'Entitas / PT';
//   } else {
//     shopName = (out?.tenant_brand_name || tenantBranding?.brand_name || 'SYAAMIL STORE').trim();
//     shopNameSource = 'Tenant / Holding';
//   }

//   const addressLines: string[] = [];
//   let addressSource = 'Belum diatur';
//   const pushUnique = (dst: string[], ln: string) => {
//     const clean = ln.trim();
//     if (clean && !dst.some((x) => x.toLowerCase() === clean.toLowerCase())) {
//       dst.push(clean);
//     }
//   };

//   const rawHwAddr = (hw?.shop_address_header ?? '').trim();
//   if (rawHwAddr) {
//     addressSource = 'Override Printer Nota';
//     for (const ln of rawHwAddr.split('\n')) pushUnique(addressLines, ln);
//   } else {
//     const h2 = (out?.receipt_header_2 ?? '').trim() || (pam?.header_struk_2 ?? '').trim();
//     const street = (out?.alamat ?? '').trim();
//     const city = (out?.kota ?? '').trim();
//     const phone = (out?.phone ?? '').trim();

//     if (h2 || street || city || phone) {
//       addressSource = out ? `Outlet (${out.outlet_code})` : 'Lokasi Pameran';
//       if (h2) pushUnique(addressLines, h2);
//       if (street) pushUnique(addressLines, street);
//       if (city) pushUnique(addressLines, city);
//       if (phone) pushUnique(addressLines, phone.toLowerCase().startsWith('telp') ? phone : `Telp: ${phone}`);
//     } else if ((out?.entity_alamat ?? '').trim() || (out?.entity_phone ?? '').trim()) {
//       addressSource = `Entitas / PT (${out?.entity_name || 'Entity'})`;
//       if (out?.entity_alamat) pushUnique(addressLines, out.entity_alamat);
//       if (out?.entity_phone) {
//         const ep = out.entity_phone.trim();
//         pushUnique(addressLines, ep.toLowerCase().startsWith('telp') ? ep : `Telp: ${ep}`);
//       }
//     }
//   }

//   let legalLine = '';
//   if (out?.is_pkp) {
//     const legal = (out.entity_legal_name || out.entity_name || '').trim();
//     const npwp = (out.entity_npwp || '').trim();
//     if (legal && npwp) legalLine = `${legal} • NPWP: ${npwp}`;
//     else if (legal) legalLine = legal;
//     else if (npwp) legalLine = `NPWP: ${npwp}`;
//   }

//   const headerLines: string[] = [shopName];
//   for (const ln of addressLines) pushUnique(headerLines, ln);
//   if (legalLine) pushUnique(headerLines, legalLine);

//   const footerLines: string[] = [];
//   let footerSource = 'Default Sistem';
//   const rawHwFooter = (hw?.footer_message ?? '').trim();
//   if (rawHwFooter) {
//     footerSource = 'Override Printer Nota';
//     for (const ln of rawHwFooter.split('\n')) pushUnique(footerLines, ln);
//   } else {
//     const f1 = (out?.receipt_footer ?? '').trim() || (pam?.footer_struk_1 ?? '').trim();
//     const f2 = (out?.receipt_footer_2 ?? '').trim() || (pam?.footer_struk_2 ?? '').trim();
//     if (f1 || f2) {
//       footerSource = out ? `Outlet (${out.outlet_code})` : 'Lokasi Pameran';
//       if (f1) pushUnique(footerLines, f1);
//       if (f2) pushUnique(footerLines, f2);
//     } else {
//       footerLines.push('Terima kasih telah berbelanja!');
//     }
//   }

//   return {
//     logoUrl,
//     logoSource,
//     shopName,
//     shopNameSource,
//     addressLines,
//     addressSource,
//     legalLine,
//     headerLines,
//     footerLines,
//     footerSource,
//   };
// }

// export function resolveReceiptHeaderLines(hw?: Partial<HardwareSettingConfig> | null): string[] {
//   return resolveReceiptBranding(hw).headerLines;
// }
/**
 * Mengirim contoh Z-Report Closing Shift ERP (58mm / 80mm) langsung ke Print Bridge (:9100/print/closing)
 * menggunakan konfigurasi printer pada draft HardwareSettingsPanel.
 */
export async function testPrintClosingZReport(options: {
  paperSize: '58mm' | '80mm';
  printerName?: string;
  isAutoCut?: boolean;
  rawPrintLineCount?: number;
  kodeCabang?: string;
  cashierName?: string;
}): Promise<{ ok: boolean; via: string; message: string }> {
  const cached = getCachedHardwareConfig() as
    | (HardwareSettingConfig & { receipt_printer_name?: string; printer_name?: string })
    | null;
  const printerName = (
    options.printerName ??
    cached?.receipt_printer_name ??
    cached?.printer_name ??
    ''
  ).trim();
  const paperSize = options.paperSize;
  const isAutoCut = options.isAutoCut ?? cached?.is_auto_cut ?? true;
  const rawPrintLineCount = options.rawPrintLineCount ?? cached?.raw_print_line_count ?? 4;
  const sample = buildSampleClosingReceipt(
    options.kodeCabang || 'PMR-007',
    options.cashierName || 'Kasir Uji',
  );
  const renderedLines = buildClosingReceiptLines(sample, paperSize);

  let lastErr = 'Local Print Bridge (127.0.0.1:9100) belum aktif atau tidak terjangkau.';
  for (const bridgeUrl of getPrintBridgeCandidates()) {
    try {
      const controller = new AbortController();
      const timer = window.setTimeout(() => controller.abort(), 5000);
      const res = await fetch(`${bridgeUrl}/print/closing`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          printer_name: printerName,
          paper_size: paperSize,
          is_auto_cut: isAutoCut,
          raw_print_line_count: rawPrintLineCount,
          closing_receipt: sample,
          rendered_lines: renderedLines,
        }),
        signal: controller.signal,
      });
      window.clearTimeout(timer);
      const json = await res.json().catch(() => null);
      if (res.ok && json?.ok) {
        const hostLabel = bridgeUrl.includes('127.0.0.1')
          ? 'Local Print Bridge'
          : `Print Bridge LAN (${bridgeUrl})`;
        return {
          ok: true,
          via: 'bridge',
          message: `Test Z-Report (${paperSize}) berhasil dikirim ke "${printerName || 'Printer Default'}" via ${hostLabel}.`,
        };
      }
      if (json?.error) {
        lastErr = String(json.error);
      }
    } catch (err) {
      lastErr = err instanceof Error ? err.message : lastErr;
    }
  }

  return {
    ok: false,
    via: 'bridge',
    message: `Gagal Test Print Z-Report (${paperSize}): ${lastErr}`,
  };
}

// ============================================================================
// Local-Only Printer Cache (strictly per-device localStorage, never DB)
// ============================================================================
const LOCAL_PRINTER_CACHE_KEY = 'syspro_local_printer_cache';

export interface LocalPrinterCacheConfig {
  printer_name: string;
  report_printer_name: string;
  paper_size: string;
  print_mode: number;
  printer_connection_type: number;
  is_auto_cut: boolean;
  is_auto_print: boolean;
  raw_print_line_count: number;
  label_printer_name: string;
  label_protocol: string;
  label_media_sensor: string;
  label_preset_name: string;
  label_cols: number;
  label_width_mm: number;
  label_height_mm: number;
  label_gap_col_mm: number;
  label_gap_row_mm: number;
  label_bm_offset_mm: number;
  label_offset_x_mm: number;
  label_offset_y_mm: number;
  label_dpi: number;
  label_darkness: number;
  label_speed: number;
  label_barcode_height: number;
  label_show_name: boolean;
  label_show_price: boolean;
}

type LocalPrinterCacheMap = Record<string, LocalPrinterCacheConfig>;

function readLocalPrinterCacheMap(): LocalPrinterCacheMap {
  try {
    const raw = localStorage.getItem(LOCAL_PRINTER_CACHE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw) as unknown;
    return parsed && typeof parsed === 'object' ? (parsed as LocalPrinterCacheMap) : {};
  } catch {
    return {};
  }
}

export function extractLocalPrinterCache(
  cfg: Partial<HardwareSettingConfig>,
): LocalPrinterCacheConfig {
  return {
    printer_name: cfg.printer_name ?? '',
    report_printer_name: cfg.report_printer_name ?? '',
    paper_size: cfg.paper_size ?? '80mm',
    print_mode: cfg.print_mode ?? 1,
    printer_connection_type: cfg.printer_connection_type ?? 0,
    is_auto_cut: cfg.is_auto_cut ?? true,
    is_auto_print: cfg.is_auto_print ?? true,
    raw_print_line_count: cfg.raw_print_line_count ?? 4,
    label_printer_name: cfg.label_printer_name ?? '',
    label_protocol: cfg.label_protocol ?? 'TSPL',
    label_media_sensor: cfg.label_media_sensor ?? 'GAP',
    label_preset_name: cfg.label_preset_name ?? '33 x 15 mm (2 Kolom - Xprinter)',
    label_cols: cfg.label_cols ?? 2,
    label_width_mm: cfg.label_width_mm ?? 33,
    label_height_mm: cfg.label_height_mm ?? 15,
    label_gap_col_mm: cfg.label_gap_col_mm ?? 2,
    label_gap_row_mm: cfg.label_gap_row_mm ?? 2,
    label_bm_offset_mm: cfg.label_bm_offset_mm ?? 0,
    label_offset_x_mm: cfg.label_offset_x_mm ?? 1.5,
    label_offset_y_mm: cfg.label_offset_y_mm ?? 1.0,
    label_dpi: cfg.label_dpi ?? 203,
    label_darkness: cfg.label_darkness ?? 8,
    label_speed: cfg.label_speed ?? 4,
    label_barcode_height: cfg.label_barcode_height ?? 44,
    label_show_name: cfg.label_show_name ?? true,
    label_show_price: cfg.label_show_price ?? true,
  };
}

export function getLocalPrinterConfig(terminalId: string): LocalPrinterCacheConfig | null {
  const key = (terminalId || 'TERM-01').trim() || 'TERM-01';
  const map = readLocalPrinterCacheMap();
  return map[key] ?? map['TERM-01'] ?? null;
}

export function saveLocalPrinterConfig(
  terminalId: string,
  cfg: Partial<HardwareSettingConfig>,
): LocalPrinterCacheConfig {
  const key = (terminalId || 'TERM-01').trim() || 'TERM-01';
  const next = extractLocalPrinterCache(cfg);
  try {
    const map = readLocalPrinterCacheMap();
    map[key] = next;
    localStorage.setItem(LOCAL_PRINTER_CACHE_KEY, JSON.stringify(map));

    // Sinkronkan juga ke syspro_hardware_config agar printReceipt & labelPrintEngine langsung membacanya
    const hwRaw = localStorage.getItem('syspro_hardware_config');
    if (hwRaw) {
      const parsed = JSON.parse(hwRaw) as Record<string, unknown>;
      if (parsed && typeof parsed === 'object') {
        localStorage.setItem('syspro_hardware_config', JSON.stringify({ ...parsed, ...next }));
      }
    }
  } catch {
    // ignore storage quota errors
  }
  return next;
}

export function mergeWithLocalPrinterConfig(
  serverCfg: HardwareSettingConfig,
  terminalId?: string,
): HardwareSettingConfig {
  const key = (terminalId || serverCfg.terminal_name || 'TERM-01').trim() || 'TERM-01';
  const localCfg = getLocalPrinterConfig(key);
  if (!localCfg) {
    saveLocalPrinterConfig(key, serverCfg);
    return serverCfg;
  }
  return {
    ...serverCfg,
    ...localCfg,
  };
}

export function resolveReceiptBranding(
  ...args: Parameters<typeof resolveReceiptBrandingBase>
): ReturnType<typeof resolveReceiptBrandingBase> {
  const base = resolveReceiptBrandingBase(...args);
  const cached = args[0] as {
    logo_url?: string | null;
    shop_name_header?: string | null;
    shop_address_header?: string | null;
    footer_message?: string | null;
  } | null | undefined;
  const globalBrand = getCachedStoreBranding();

  const termName = (cached?.shop_name_header ?? '').trim();
  const termAddr = (cached?.shop_address_header ?? '').trim();
  const termFooter = (cached?.footer_message ?? '').trim();
  const termLogo = (cached?.logo_url ?? '').trim();

  const effectiveLogo = termLogo || (globalBrand.store_logo_url ?? '').trim() || base.logoUrl;

  const globalHeaders: string[] = [];
  if (globalBrand.store_display_name.trim()) globalHeaders.push(globalBrand.store_display_name.trim());
  if (globalBrand.store_address.trim()) {
    globalHeaders.push(...globalBrand.store_address.split('\n').map((s) => s.trim()).filter(Boolean));
  }
  if (globalBrand.store_phone.trim()) globalHeaders.push(`Telp: ${globalBrand.store_phone.trim()}`);
  if (globalBrand.receipt_header.trim()) {
    globalHeaders.push(...globalBrand.receipt_header.split('\n').map((s) => s.trim()).filter(Boolean));
  }

  let effectiveHeaders = base.headerLines;
  if (!termName && !termAddr && globalHeaders.length > 0) {
    effectiveHeaders = globalHeaders;
  } else if (termName && !termAddr && globalHeaders.length > 1) {
    effectiveHeaders = [termName, ...globalHeaders.slice(1)];
  }

  const globalFooters = globalBrand.receipt_footer
    .split('\n')
    .map((s) => s.trim())
    .filter(Boolean);
  const effectiveFooters = !termFooter && globalFooters.length > 0 ? globalFooters : base.footerLines;

  return {
    ...base,
    logoUrl: effectiveLogo,
    headerLines: effectiveHeaders,
    footerLines: effectiveFooters,
  };
}
