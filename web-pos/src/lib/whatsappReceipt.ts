import type { ReceiptPayload } from '../types/pos';
import { useAuthStore } from '../store/authStore';
import { getCachedHardwareConfig, resolveReceiptBranding } from './printBridge';
import { buildReceiptTextLines, formatIDRPlain, normalizePaperSize } from './receiptLayout';
import {
  generateReceiptPdfFile,
  uploadReceiptPdfToServer,
  type ReceiptPdfOptions,
} from './receiptPdf';

export function normalizeWhatsAppNumber(rawPhone?: string | null): string {
  const digits = (rawPhone ?? '').replace(/\D+/g, '');
  if (!digits) return '';
  if (digits.startsWith('0')) return `62${digits.slice(1)}`;
  if (digits.startsWith('8')) return `62${digits}`;
  return digits;
}

export const normalizeWhatsAppPhone = normalizeWhatsAppNumber;

function isLocalPrivateUrl(url: string): boolean {
  return /^http:\/\/(localhost|127\.0\.0\.1|10\.|192\.168\.|172\.(1[6-9]|2\d|3[0-1])\.)/i.test(url);
}

function resolveStoreName(receipt: ReceiptPayload): string {
  const cached = getCachedHardwareConfig();
  const resolved = resolveReceiptBranding(cached, receipt.logo_url);
  const currentHeaders = Array.isArray(receipt.header_lines) ? receipt.header_lines.filter(Boolean) : [];
  if (
    currentHeaders.length === 0 ||
    (currentHeaders.length === 1 && currentHeaders[0] === 'SYSPro Point of Sales')
  ) {
    return resolved.headerLines[0] || 'SYAAMIL STORE';
  }
  return currentHeaders[0] || resolved.headerLines[0] || 'SYAAMIL STORE';
}

export interface SendWhatsAppReceiptOptions extends ReceiptPdfOptions {
  /** True saat dipicu otomatis setelah checkout (tanpa fallback popup wa.me / unduh lokal). */
  autoSend?: boolean;
  /** Link E-Receipt publik (hanya ditampilkan jika bukan URL localhost/LAN). */
  eReceiptUrl?: string | null;
}

/**
 * Caption ringkas profesional standar POS Enterprise saat dokumen PDF sudah terlampir via WA Gateway.
 */
export function buildWhatsAppGatewayCaption(
  receipt: ReceiptPayload,
  options: SendWhatsAppReceiptOptions = {},
): string {
  const storeName = resolveStoreName(receipt);
  const lines: string[] = [
    `Terima kasih telah berbelanja di *${storeName}*`,
    '',
    `No. Faktur : ${receipt.kode_penjualan}`,
    `Total      : Rp ${formatIDRPlain(receipt.grand_total)}`,
  ];

  if (options.deduksiSlipRole === 'employee') {
    const infoParts = [
      options.payrollPeriod ? `Periode ${options.payrollPeriod}` : '',
      options.payrollTenor && options.payrollTenor > 0 ? `${options.payrollTenor}x` : '',
    ].filter(Boolean);
    lines.push(
      `Metode     : Deduksi Potong Gaji${infoParts.length ? ` (${infoParts.join(', ')})` : ''} - Salinan Karyawan`,
    );
  }

  lines.push('');
  lines.push(
    options.deduksiSlipRole === 'employee'
      ? 'Bukti transaksi potong gaji (Salinan Karyawan) terlampir dalam dokumen PDF.'
      : 'Dokumen struk digital resmi terlampir dalam format PDF.',
  );

  if (options.eReceiptUrl && !isLocalPrivateUrl(options.eReceiptUrl)) {
    lines.push(`E-Receipt & Rating: ${options.eReceiptUrl}`);
  }

  return lines.join('\n');
}

/**
 * Teks struk monospace lengkap khusus mode Click-to-Chat (wa.me) yang tidak mendukung lampiran file otomatis.
 */
export function buildWhatsAppReceiptText(
  receipt: ReceiptPayload,
  options: ReceiptPdfOptions & { pdfUrl?: string | null } = {},
): string {
  const cached = getCachedHardwareConfig();
  const paperType = normalizePaperSize(options.paperSize ?? cached?.paper_size ?? '58mm');
  const resolved = resolveReceiptBranding(cached, receipt.logo_url);

  const currentHeaders = Array.isArray(receipt.header_lines) ? receipt.header_lines.filter(Boolean) : [];
  const currentFooters = Array.isArray(receipt.footer_lines) ? receipt.footer_lines.filter(Boolean) : [];
  const effectiveReceipt: ReceiptPayload = {
    ...receipt,
    header_lines:
      currentHeaders.length === 0 || (currentHeaders.length === 1 && currentHeaders[0] === 'SYSPro Point of Sales')
        ? resolved.headerLines
        : currentHeaders,
    footer_lines: currentFooters.length === 0 ? resolved.footerLines : currentFooters,
  };

  const lines = buildReceiptTextLines(effectiveReceipt, {
    paperSize: paperType,
    deduksiSlipRole: options.deduksiSlipRole ?? '',
    payrollPeriod: options.payrollPeriod ?? '',
    payrollTenor: options.payrollTenor ?? 0,
  });

  const storeName = effectiveReceipt.header_lines[0] || 'SYAAMIL STORE';
  const monoBlock = lines.map((l) => l.text).join('\n');

  const sections: string[] = [
    `*STRUK DIGITAL - ${storeName}*`,
    `Faktur: ${receipt.kode_penjualan} | Total: Rp ${formatIDRPlain(receipt.grand_total)}`,
  ];

  if (options.pdfUrl && !isLocalPrivateUrl(options.pdfUrl)) {
    sections.push(`*Unduh Struk PDF (1:1 Thermal):*\n${options.pdfUrl}`);
  }

  sections.push(`\`\`\`\n${monoBlock}\n\`\`\``);
  return sections.join('\n\n');
}

export interface WhatsAppPdfResult {
  mode:
    | 'gateway-api'
    | 'gateway-error'
    | 'skipped-empty-phone'
    | 'skipped-wa-me-mode'
    | 'skipped-auto-disabled'
    | 'server-link'
    | 'native-share'
    | 'clipboard-and-wa'
    | 'download-and-wa';
  fileName: string;
  pdfUrl?: string;
  message: string;
}

export interface POSWhatsAppConfig {
  wa_send_mode: 'gateway' | 'wa_me';
  wa_fallback_to_wame: boolean;
  wa_auto_send_receipt: boolean;
  gateway_configured: boolean;
}

const POS_WA_CFG_SYNC_KEY = 'syspro_pos_wa_cfg_updated_at';
let posWaConfigCache: { data: POSWhatsAppConfig; fetchedAt: number; syncMarker: string } | null = null;

function readPosWaSyncMarker(): string {
  try {
    return typeof window !== 'undefined' ? window.localStorage.getItem(POS_WA_CFG_SYNC_KEY) ?? '' : '';
  } catch {
    return '';
  }
}

export function clearPOSWhatsAppConfigCache(): void {
  posWaConfigCache = null;
  try {
    if (typeof window !== 'undefined') {
      window.localStorage.setItem(POS_WA_CFG_SYNC_KEY, String(Date.now()));
    }
  } catch {
    // Abaikan jika localStorage tidak tersedia
  }
}

export async function getPOSWhatsAppConfig(forceRefresh = false): Promise<POSWhatsAppConfig | null> {
  const marker = readPosWaSyncMarker();
  if (
    !forceRefresh &&
    posWaConfigCache &&
    posWaConfigCache.syncMarker === marker &&
    Date.now() - posWaConfigCache.fetchedAt < 15_000
  ) {
    return posWaConfigCache.data;
  }
  try {
    const apiBase = ((import.meta.env.VITE_API_BASE_URL as string | undefined) ?? '').replace(/\/$/, '');
    const token = useAuthStore.getState().accessToken;
    const headers: Record<string, string> = {};
    if (token) headers.Authorization = `Bearer ${token}`;
    const res = await fetch(`${apiBase}/api/v1/pos/whatsapp/config`, {
      method: 'GET',
      headers,
      cache: 'no-store',
    });
    if (!res.ok) return null;
    const json = (await res.json().catch(() => null)) as
      | { data?: Partial<POSWhatsAppConfig> }
      | Partial<POSWhatsAppConfig>
      | null;
    if (!json) return null;
    const raw = 'data' in json && json.data ? json.data : (json as Partial<POSWhatsAppConfig>);
    const normalized: POSWhatsAppConfig = {
      wa_send_mode: raw.wa_send_mode === 'gateway' ? 'gateway' : 'wa_me',
      wa_fallback_to_wame: raw.wa_fallback_to_wame !== false,
      wa_auto_send_receipt: raw.wa_auto_send_receipt !== false,
      gateway_configured: Boolean(raw.gateway_configured),
    };
    posWaConfigCache = { data: normalized, fetchedAt: Date.now(), syncMarker: marker };
    return normalized;
  } catch {
    return null;
  }
}
interface BackendWAGatewayResponse {
  sent?: boolean;
  sent_via?: 'gateway' | 'wa_me' | 'auto_send_disabled' | 'gateway_error' | 'gateway_unconfigured';
  fallback_to_wame?: boolean;
  to?: string;
  http_status?: number;
  reason?: string;
}

async function trySendWhatsAppReceiptViaGateway(payload: {
  phone: string;
  message: string;
  pdf_url: string;
  kode_penjualan: string;
  auto_send?: boolean;
}): Promise<BackendWAGatewayResponse | null> {
  try {
    const apiBase = ((import.meta.env.VITE_API_BASE_URL as string | undefined) ?? '').replace(/\/$/, '');
    const token = useAuthStore.getState().accessToken;
    const headers: Record<string, string> = { 'Content-Type': 'application/json' };
    if (token) headers.Authorization = `Bearer ${token}`;

    const res = await fetch(`${apiBase}/api/v1/pos/whatsapp/send-receipt`, {
      method: 'POST',
      headers,
      body: JSON.stringify(payload),
    });
    if (!res.ok) return null;
    const json = (await res.json().catch(() => null)) as
      | { data?: BackendWAGatewayResponse }
      | BackendWAGatewayResponse
      | null;
    if (!json) return null;
    return 'data' in json && json.data ? json.data : (json as BackendWAGatewayResponse);
  } catch {
    return null;
  }
}

export async function sendWhatsAppReceiptPdf(
  phone: string | null | undefined,
  receipt: ReceiptPayload,
  options: SendWhatsAppReceiptOptions = {},
): Promise<WhatsAppPdfResult> {
  const waNumber = normalizeWhatsAppNumber(phone);

  // Jika nomor kosong saat auto-send, lewati diam-diam tanpa membuat PDF atau membuka wa.me
  if (!waNumber && options.autoSend) {
    return {
      mode: 'skipped-empty-phone',
      fileName: '',
      message: '',
    };
  }

  // Cek konfigurasi Backoffice sebelum generate/upload PDF saat auto-send
  if (options.autoSend) {
    const waCfg = await getPOSWhatsAppConfig();
    if (!waCfg || waCfg.wa_send_mode !== 'gateway' || !waCfg.gateway_configured) {
      return {
        mode: 'skipped-wa-me-mode',
        fileName: '',
        message: '',
      };
    }
    if (waCfg.wa_auto_send_receipt === false) {
      return {
        mode: 'skipped-auto-disabled',
        fileName: '',
        message: '',
      };
    }
  }

  const pdfRes = await generateReceiptPdfFile(receipt, options);
  const { file, blob, fileName } = pdfRes;
  const pngBlob = 'pngBlob' in pdfRes ? ((pdfRes as { pngBlob?: Blob | null }).pngBlob ?? null) : null;

  // 1. Mobile manual share sheet (tidak dijalankan saat autoSend)
  const isMobile =
    typeof navigator !== 'undefined' && /Android|iPhone|iPad|iPod/i.test(navigator.userAgent || '');
  if (
    !options.autoSend &&
    !waNumber &&
    isMobile &&
    typeof navigator !== 'undefined' &&
    typeof navigator.canShare === 'function' &&
    navigator.canShare({ files: [file] })
  ) {
    try {
      await navigator.share({
        title: `Struk ${receipt.kode_penjualan}`,
        text: buildWhatsAppGatewayCaption(receipt, options),
        files: [file],
      });
      return {
        mode: 'native-share',
        fileName,
        message: `File PDF "${fileName}" dibagikan ke WhatsApp.`,
      };
    } catch {
      // Lanjut ke upload/gateway
    }
  }

  // 2. Upload PDF ke backend Go (/uploads/receipts/Struk-PJL-xxxx.pdf)
  const uploadedPdfUrl = await uploadReceiptPdfToServer(receipt.kode_penjualan, file);

  // 2a. Kirim otomatis via WA Gateway API dengan PDF terlampir + caption ringkas profesional
  if (waNumber) {
    const gatewayCaption = buildWhatsAppGatewayCaption(receipt, options);
    const gw = await trySendWhatsAppReceiptViaGateway({
      phone: waNumber,
      message: gatewayCaption,
      pdf_url: uploadedPdfUrl ?? '',
      kode_penjualan: receipt.kode_penjualan,
      auto_send: Boolean(options.autoSend),
    });

    if (gw?.sent) {
      const slipLabel = options.deduksiSlipRole === 'employee' ? ' (Slip Karyawan)' : '';
      return {
        mode: 'gateway-api',
        fileName,
        pdfUrl: uploadedPdfUrl ?? undefined,
        message: `Struk PDF${slipLabel} terkirim otomatis via WA ke ${gw.to || waNumber}.`,
      };
    }

    // Saat autoSend pasca-checkout, jangan pernah memaksa fallback popup wa.me atau unduh file lokal
    if (options.autoSend) {
      if (!gw || gw.sent_via === 'wa_me' || gw.sent_via === 'auto_send_disabled') {
        return {
          mode: 'skipped-wa-me-mode',
          fileName,
          pdfUrl: uploadedPdfUrl ?? undefined,
          message: '',
        };
      }
      return {
        mode: 'gateway-error',
        fileName,
        pdfUrl: uploadedPdfUrl ?? undefined,
        message: `Auto-kirim WA gagal: ${gw.reason || 'koneksi gagal'}. Klik Kirim WA untuk mencoba ulang.`,
      };
    }

    if (
      gw &&
      (gw.sent_via === 'gateway_error' || gw.sent_via === 'gateway_unconfigured') &&
      !gw.fallback_to_wame
    ) {
      return {
        mode: 'gateway-error',
        fileName,
        pdfUrl: uploadedPdfUrl ?? undefined,
        message: `Gagal kirim via WA Gateway: ${gw.reason || 'koneksi gagal'} (fallback wa.me dinonaktifkan).`,
      };
    }
  }

  // 3. Fallback Manual Click-to-Chat (wa.me): tetap pakai teks monospace lengkap karena wa.me tidak melampirkan PDF
  let copiedImage = false;
  if (pngBlob && typeof navigator !== 'undefined' && navigator.clipboard && 'ClipboardItem' in window) {
    try {
      await navigator.clipboard.write([new ClipboardItem({ 'image/png': pngBlob })]);
      copiedImage = true;
    } catch {
      // Clipboard gambar butuh HTTPS / localhost
    }
  }

  const isPublicPdf = Boolean(uploadedPdfUrl && !isLocalPrivateUrl(uploadedPdfUrl));
  if (!isPublicPdf) {
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = fileName;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    window.setTimeout(() => URL.revokeObjectURL(url), 5000);
  }

  const text = buildWhatsAppReceiptText(receipt, {
    ...options,
    pdfUrl: isPublicPdf ? uploadedPdfUrl : null,
  });
  const encodedText = encodeURIComponent(text);
  const waUrl = waNumber
    ? `https://wa.me/${waNumber}?text=${encodedText}`
    : `https://wa.me/?text=${encodedText}`;
  window.open(waUrl, '_blank', 'noopener,noreferrer');

  if (isPublicPdf) {
    return {
      mode: 'server-link',
      fileName,
      pdfUrl: uploadedPdfUrl ?? undefined,
      message: copiedImage
        ? 'WhatsApp dibuka dengan link PDF 1-klik (tekan Ctrl+V jika ingin sekaligus kirim gambar struk).'
        : `WhatsApp dibuka dengan link unduh PDF 1-klik: ${uploadedPdfUrl}`,
    };
  }

  return {
    mode: copiedImage ? 'clipboard-and-wa' : 'download-and-wa',
    fileName,
    pdfUrl: uploadedPdfUrl ?? undefined,
    message: copiedImage
      ? `Gambar struk disalin ke Clipboard & PDF "${fileName}" terunduh - tekan Ctrl+V di chat WA.`
      : `PDF "${fileName}" terunduh & WhatsApp dibuka.`,
  };
}

export function openWhatsAppReceipt(
  phone: string | null | undefined,
  receipt: ReceiptPayload,
  options: SendWhatsAppReceiptOptions = {},
): Promise<WhatsAppPdfResult> {
  return sendWhatsAppReceiptPdf(phone, receipt, options);
}
