import type { ReceiptPayload } from '../types/pos';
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

/**
 * Menyusun pesan WhatsApp berisi link unduh PDF 1-klik (jika tersedia) + struk monospace 1:1.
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
    `*STRUK DIGITAL — ${storeName}*`,
    `Faktur: ${receipt.kode_penjualan} | Total: Rp ${formatIDRPlain(receipt.grand_total)}`,
  ];

  if (options.pdfUrl) {
    sections.push(`📄 *Unduh Struk PDF (1:1 Thermal):*\n${options.pdfUrl}`);
  }

  sections.push(`\`\`\`\n${monoBlock}\n\`\`\``);
  return sections.join('\n\n');
}

export interface WhatsAppPdfResult {
  mode: 'server-link' | 'native-share' | 'download-and-wa';
  fileName: string;
  pdfUrl?: string;
  message: string;
}

/**
 * 1-Klik Kirim Struk PDF via WhatsApp:
 * 1. Generate PDF thermal 1:1 (logo full-width + teks persis printout).
 * 2. Upload ke backend Go -> dapat URL publik `/uploads/receipts/Struk-PJL-xxxx.pdf`.
 * 3. Buka wa.me/62... langsung berisi link unduh PDF 1-klik (tanpa perlu seret file di PC).
 */
export async function sendWhatsAppReceiptPdf(
  phone: string | null | undefined,
  receipt: ReceiptPayload,
  options: ReceiptPdfOptions = {},
): Promise<WhatsAppPdfResult> {
  const { file, blob, fileName } = await generateReceiptPdfFile(receipt, options);
  const waNumber = normalizeWhatsAppNumber(phone);

  // 1. Upload PDF ke server agar dapat link publik 1-klik
  const uploadedPdfUrl = await uploadReceiptPdfToServer(receipt.kode_penjualan, file);
  if (uploadedPdfUrl) {
    const text = buildWhatsAppReceiptText(receipt, { ...options, pdfUrl: uploadedPdfUrl });
    const encodedText = encodeURIComponent(text);
    const waUrl = waNumber
      ? `https://wa.me/${waNumber}?text=${encodedText}`
      : `https://wa.me/?text=${encodedText}`;
    window.open(waUrl, '_blank', 'noopener,noreferrer');

    return {
      mode: 'server-link',
      fileName,
      pdfUrl: uploadedPdfUrl,
      message: `PDF terunggah & WhatsApp dibuka dengan link 1-klik: ${uploadedPdfUrl}`,
    };
  }

  // 2. Fallback Mobile (bila server upload tidak terjangkau): Share Sheet dengan file PDF terlampir
  const fallbackText = buildWhatsAppReceiptText(receipt, options);
  const isMobile =
    typeof navigator !== 'undefined' && /Android|iPhone|iPad|iPod/i.test(navigator.userAgent || '');
  if (
    isMobile &&
    typeof navigator !== 'undefined' &&
    typeof navigator.canShare === 'function' &&
    navigator.canShare({ files: [file] })
  ) {
    try {
      await navigator.share({
        title: `Struk ${receipt.kode_penjualan}`,
        text: fallbackText,
        files: [file],
      });
      return {
        mode: 'native-share',
        fileName,
        message: `PDF ${fileName} berhasil dibagikan ke WhatsApp.`,
      };
    } catch {
      // Lanjut ke fallback unduh lokal + wa.me
    }
  }

  // 3. Fallback Desktop (bila upload offline): unduh lokal + buka wa.me
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = fileName;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  window.setTimeout(() => URL.revokeObjectURL(url), 5000);

  const encodedText = encodeURIComponent(fallbackText);
  const waUrl = waNumber
    ? `https://wa.me/${waNumber}?text=${encodedText}`
    : `https://wa.me/?text=${encodedText}`;
  window.open(waUrl, '_blank', 'noopener,noreferrer');

  return {
    mode: 'download-and-wa',
    fileName,
    message: `Upload server belum terjangkau — PDF "${fileName}" diunduh lokal & WhatsApp dibuka.`,
  };
}

/**
 * Wrapper kompatibel untuk pemanggil lain (ShiftHistoryModal, POSCashierPage, dll).
 */
export function openWhatsAppReceipt(
  phone: string | null | undefined,
  receipt: ReceiptPayload,
  options: ReceiptPdfOptions = {},
): Promise<WhatsAppPdfResult> {
  return sendWhatsAppReceiptPdf(phone, receipt, options);
}