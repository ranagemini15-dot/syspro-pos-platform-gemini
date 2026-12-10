import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { QRCodeSVG } from 'qrcode.react';
import {
  getCachedReceiptTemplate,
  normalizeReceiptTemplate,
  type ReceiptTemplateConfig,
} from './receiptTemplate';
import type { ReceiptPayload } from '../types/pos';
import { useAuthStore } from '../store/authStore';
import {
    getCachedHardwareConfig,
    getReceiptShowLogo,
    resolveReceiptBranding,
} from './printBridge';
import {
    buildReceiptTextLines,
    getPaperCharWidth,
    normalizePaperSize,
    type DeduksiSlipRole,
} from './receiptLayout';

const API_BASE = (import.meta.env.VITE_API_BASE_URL as string | undefined)?.replace(/\/$/, '') ?? '';

export interface ReceiptPdfOptions {
    paperSize?: string;
    deduksiSlipRole?: DeduksiSlipRole;
    payrollPeriod?: string;
    payrollTenor?: number;
    logoUrl?: string;
  qrUrl?: string;
  template?: Partial<ReceiptTemplateConfig> | null;
}

function toAbsoluteAssetUrl(url: string): string {
    const clean = (url ?? '').trim();
    if (!clean) return '';
    if (clean.startsWith('data:') || clean.startsWith('blob:') || /^https?:\/\//i.test(clean)) {
        return clean;
    }
    const origin = API_BASE || (typeof window !== 'undefined' ? window.location.origin : '');
    return `${origin}${clean.startsWith('/') ? clean : `/${clean}`}`;
}

async function loadImageForCanvas(url: string): Promise<HTMLImageElement | null> {
    const abs = toAbsoluteAssetUrl(url);
    if (!abs) return null;

    try {
        let srcToLoad = abs;
        let revokeUrl = '';
        if (!abs.startsWith('data:') && !abs.startsWith('blob:')) {
            const controller = new AbortController();
            const timer = window.setTimeout(() => controller.abort(), 4000);
            const res = await fetch(abs, { signal: controller.signal });
            window.clearTimeout(timer);
            if (!res.ok) return null;
            const blob = await res.blob();
            revokeUrl = URL.createObjectURL(blob);
            srcToLoad = revokeUrl;
        }

        const img = await new Promise<HTMLImageElement | null>((resolve) => {
            const el = new Image();
            el.onload = () => resolve(el);
            el.onerror = () => resolve(null);
            el.src = srcToLoad;
        });
        if (revokeUrl) URL.revokeObjectURL(revokeUrl);
        return img;
    } catch {
        return null;
    }
}

function cropImageWhitespace(img: HTMLImageElement): HTMLCanvasElement {
    const w = img.naturalWidth || img.width;
    const h = img.naturalHeight || img.height;
    const srcCanvas = document.createElement('canvas');
    srcCanvas.width = w;
    srcCanvas.height = h;
    const sctx = srcCanvas.getContext('2d');
    if (!sctx || w <= 0 || h <= 0) return srcCanvas;

    sctx.fillStyle = '#ffffff';
    sctx.fillRect(0, 0, w, h);
    sctx.drawImage(img, 0, 0, w, h);

    const data = sctx.getImageData(0, 0, w, h).data;
    let minX = w;
    let minY = h;
    let maxX = -1;
    let maxY = -1;

    for (let y = 0; y < h; y++) {
        for (let x = 0; x < w; x++) {
            const idx = (y * w + x) * 4;
            const lum = 0.299 * data[idx] + 0.587 * data[idx + 1] + 0.114 * data[idx + 2];
            if (lum < 235) {
                if (x < minX) minX = x;
                if (x > maxX) maxX = x;
                if (y < minY) minY = y;
                if (y > maxY) maxY = y;
            }
        }
    }

    if (maxX <= minX || maxY <= minY) return srcCanvas;
    const cw = maxX - minX + 1;
    const ch = maxY - minY + 1;
    const out = document.createElement('canvas');
    out.width = cw;
    out.height = ch;
    const octx = out.getContext('2d');
    octx?.drawImage(srcCanvas, minX, minY, cw, ch, 0, 0, cw, ch);
    return out;
}

function dataUrlToUint8Array(dataUrl: string): Uint8Array<ArrayBuffer> {
    const b64 = dataUrl.split(',')[1] ?? '';
    const bin = atob(b64);
    const buf = new ArrayBuffer(bin.length);
    const bytes = new Uint8Array(buf);
    for (let i = 0; i < bin.length; i++) {
        bytes[i] = bin.charCodeAt(i);
    }
    return bytes;
}

/**
 * Membungkus 1 gambar JPEG resolusi tinggi ke dalam PDF 1.4 valid berukuran kertas thermal eksak (58mm/80mm).
 */
function buildSingleImagePdf(
    jpegBytes: Uint8Array,
    imgPxW: number,
    imgPxH: number,
    pageWidthMM: number,
): Uint8Array<ArrayBuffer> {
    const PT_PER_MM = 72 / 25.4;
    const pageW = +(pageWidthMM * PT_PER_MM).toFixed(2);
    const pageH = +((imgPxH / imgPxW) * pageW).toFixed(2);

    const enc = (s: string): Uint8Array => {
        const out = new Uint8Array(s.length);
        for (let i = 0; i < s.length; i++) out[i] = s.charCodeAt(i) & 0xff;
        return out;
    };

    const parts: Uint8Array[] = [];
    let offset = 0;
    const offsets: number[] = [0];

    const push = (chunk: Uint8Array) => {
        parts.push(chunk);
        offset += chunk.length;
    };
    const pushStr = (s: string) => push(enc(s));

    pushStr('%PDF-1.4\n%\xFF\xFF\xFF\xFF\n');

    offsets.push(offset);
    pushStr('1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj\n');

    offsets.push(offset);
    pushStr('2 0 obj\n<< /Type /Pages /Kids [3 0 R] /Count 1 >>\nendobj\n');

    offsets.push(offset);
    pushStr(
        `3 0 obj\n<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${pageW} ${pageH}] /Resources << /XObject << /Im0 4 0 R >> >> /Contents 5 0 R >>\nendobj\n`,
    );

    offsets.push(offset);
    pushStr(
        `4 0 obj\n<< /Type /XObject /Subtype /Image /Width ${imgPxW} /Height ${imgPxH} /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ${jpegBytes.length} >>\nstream\n`,
    );
    push(jpegBytes);
    pushStr('\nendstream\nendobj\n');

    const contentStream = `q\n${pageW} 0 0 ${pageH} 0 0 cm\n/Im0 Do\nQ\n`;
    offsets.push(offset);
    pushStr(
        `5 0 obj\n<< /Length ${contentStream.length} >>\nstream\n${contentStream}endstream\nendobj\n`,
    );

    const xrefStart = offset;
    pushStr(`xref\n0 ${offsets.length}\n`);
    pushStr('0000000000 65535 f \n');
    for (let i = 1; i < offsets.length; i++) {
        pushStr(`${String(offsets[i]).padStart(10, '0')} 00000 n \n`);
    }

    pushStr(`trailer\n<< /Size ${offsets.length} /Root 1 0 R >>\nstartxref\n${xrefStart}\n%%EOF`);

    const totalLen = parts.reduce((acc, p) => acc + p.length, 0);
    const outBuf = new ArrayBuffer(totalLen);
    const merged = new Uint8Array(outBuf);
    let pos = 0;
    for (const p of parts) {
        merged.set(p, pos);
        pos += p.length;
    }
    return merged;
}

/**
 * Meng-generate File PDF struk thermal 1:1 (logo full-width + teks persis seperti hasil printout printer).
 */
async function renderQrImageForCanvas(
  qrText: string,
  sizePx: number,
): Promise<HTMLImageElement | null> {
  const payload = (qrText ?? '').trim();
  if (!payload) return null;
  try {
    let svg = renderToStaticMarkup(
      createElement(QRCodeSVG, {
        value: payload,
        size: sizePx,
        level: 'M',
        bgColor: '#ffffff',
        fgColor: '#000000',
      }),
    );
    if (!svg.includes('xmlns=')) {
      svg = svg.replace('<svg', '<svg xmlns="http://www.w3.org/2000/svg"');
    }
    const blob = new Blob([svg], { type: 'image/svg+xml;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    try {
      return await new Promise<HTMLImageElement | null>((resolve) => {
        const img = new Image();
        img.onload = () => resolve(img);
        img.onerror = () => resolve(null);
        img.src = url;
      });
    } finally {
      URL.revokeObjectURL(url);
    }
  } catch {
    return null;
  }
}
export async function generateReceiptPdfFile(
    receipt: ReceiptPayload,
    options: ReceiptPdfOptions = {},
): Promise<{ file: File; blob: Blob; fileName: string }> {
    const cached = getCachedHardwareConfig();
    const paperType = normalizePaperSize(options.paperSize ?? cached?.paper_size ?? '58mm');
    const cols = getPaperCharWidth(paperType);
    const paperMM = paperType === '58mm' ? 58 : paperType === '78mm' ? 78 : 80;

    const resolved = resolveReceiptBranding(cached, receipt.logo_url);
    const rawLogoUrl = (options.logoUrl ?? '').trim() || resolved.logoUrl;
    const logoUrl = getReceiptShowLogo() && paperType !== '78mm' ? rawLogoUrl : '';

    const currentHeaders = Array.isArray(receipt.header_lines) ? receipt.header_lines.filter(Boolean) : [];
    const currentFooters = Array.isArray(receipt.footer_lines) ? receipt.footer_lines.filter(Boolean) : [];
    const hasHeaderOverride = Boolean((cached?.shop_name_header ?? '').trim() || (cached?.shop_address_header ?? '').trim());
    const hasFooterOverride = Boolean((cached?.footer_message ?? '').trim());

    const effectiveReceipt: ReceiptPayload = {
        ...receipt,
        logo_url: logoUrl || receipt.logo_url,
        header_lines:
            hasHeaderOverride ||
                currentHeaders.length === 0 ||
                (currentHeaders.length === 1 && currentHeaders[0] === 'SYSPro Point of Sales')
                ? resolved.headerLines
                : currentHeaders,
        footer_lines:
            hasFooterOverride || currentFooters.length === 0 ? resolved.footerLines : currentFooters,
    };

    const lines = buildReceiptTextLines(effectiveReceipt, {
        paperSize: paperType,
        deduksiSlipRole: options.deduksiSlipRole ?? '',
        payrollPeriod: options.payrollPeriod ?? '',
        payrollTenor: options.payrollTenor ?? 0,
    });

    // Render resolusi tinggi (setara ~300 DPI)
    const canvasW = paperType === '58mm' ? 684 : paperType === '78mm' ? 860 : 944;
    const padX = Math.round(canvasW * 0.055);
    const padTop = 36;
    const padBottom = 44;
    const contentW = canvasW - padX * 2;

    const probeCanvas = document.createElement('canvas');
    const probeCtx = probeCanvas.getContext('2d')!;
    const fontFamily = '"Consolas", "Courier New", "Liberation Mono", monospace';
    const baseFontPx = 28;
    probeCtx.font = `${baseFontPx}px ${fontFamily}`;
    const sampleW = probeCtx.measureText('0'.repeat(cols)).width || contentW;
    const fontPx = Math.max(16, Math.floor((baseFontPx * contentW) / sampleW));
    const lineH = Math.round(fontPx * 1.38);

    const rawLogoImg = logoUrl ? await loadImageForCanvas(logoUrl) : null;
    const croppedLogo = rawLogoImg ? cropImageWhitespace(rawLogoImg) : null;
    let logoDrawW = 0;
    let logoDrawH = 0;
    const logoGap = croppedLogo ? 22 : 0;
    if (croppedLogo && croppedLogo.width > 0 && croppedLogo.height > 0) {
        const maxLogoW = contentW;
        const maxLogoH = paperType === '58mm' ? 170 : 210;
        const ratio = Math.min(maxLogoW / croppedLogo.width, maxLogoH / croppedLogo.height);
        logoDrawW = Math.round(croppedLogo.width * ratio);
        logoDrawH = Math.round(croppedLogo.height * ratio);
    }

    const hasCopyTop = lines.length > 0 && lines[0].text.trim().startsWith('*** COPY ');
    const copyTopExtra = hasCopyTop ? 10 : 0;
  const activeTpl = options.template
    ? normalizeReceiptTemplate(options.template)
    : getCachedReceiptTemplate();
  const appOrigin = (
    (typeof window !== 'undefined' && window.location?.origin ? window.location.origin : API_BASE) || ''
  ).replace(/\/$/, '');
  const resolvedQrUrl =
    (options.qrUrl ?? '').trim() ||
    (activeTpl.show_ereceipt_qr && effectiveReceipt.kode_penjualan
      ? `${appOrigin}/wisata-quran/struk/${encodeURIComponent(effectiveReceipt.kode_penjualan)}`
      : '');
  const qrDrawSize = Math.min(380, Math.round(contentW * 0.52));
  const qrImg = resolvedQrUrl ? await renderQrImageForCanvas(resolvedQrUrl, qrDrawSize) : null;
  const qrGapTop = qrImg ? 18 : 0;
  const qrGapBottom = qrImg ? 12 : 0;
  const qrBlockH = qrImg ? qrGapTop + qrDrawSize + qrGapBottom : 0;

  const canvasH =
    padTop + logoDrawH + logoGap + copyTopExtra + lines.length * lineH + qrBlockH + padBottom;

    const canvas = document.createElement('canvas');
    canvas.width = canvasW;
    canvas.height = canvasH;
    const ctx = canvas.getContext('2d')!;

    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, canvasW, canvasH);

    ctx.fillStyle = '#0f172a';
    ctx.textBaseline = 'top';

    let y = padTop;
    let startIdx = 0;

    if (hasCopyTop) {
        ctx.font = `bold ${fontPx}px ${fontFamily}`;
        ctx.textAlign = 'center';
        ctx.fillText(lines[0].text, canvasW / 2, y);
        y += lineH + copyTopExtra;
        startIdx = 1;
    }

    if (croppedLogo && logoDrawW > 0 && logoDrawH > 0) {
        const lx = Math.round((canvasW - logoDrawW) / 2);
        ctx.drawImage(croppedLogo, lx, y, logoDrawW, logoDrawH);
        y += logoDrawH + logoGap;
    }

    for (let i = startIdx; i < lines.length; i++) {
        const ln = lines[i];
        ctx.font = `${ln.bold ? 'bold ' : ''}${fontPx}px ${fontFamily}`;
        if (ln.align === 'center') {
            ctx.textAlign = 'center';
            ctx.fillText(ln.text, canvasW / 2, y);
        } else {
            ctx.textAlign = 'left';
            ctx.fillText(ln.text, padX, y);
        }
        y += lineH;
    }

  if (qrImg && qrDrawSize > 0) {
    y += qrGapTop;
    const qrPad = Math.max(10, Math.round(qrDrawSize * 0.06));
    const innerSize = qrDrawSize - qrPad * 2;
    const qx = Math.round((canvasW - qrDrawSize) / 2);
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(qx, y, qrDrawSize, qrDrawSize);
    const prevSmooth = ctx.imageSmoothingEnabled;
    ctx.imageSmoothingEnabled = false;
    ctx.drawImage(qrImg, qx + qrPad, y + qrPad, innerSize, innerSize);
    ctx.imageSmoothingEnabled = prevSmooth;
    y += qrDrawSize + qrGapBottom;
  }
    const jpegDataUrl = canvas.toDataURL('image/jpeg', 0.93);
    const jpegBytes = dataUrlToUint8Array(jpegDataUrl);
    const pdfBytes = buildSingleImagePdf(jpegBytes, canvasW, canvasH, paperMM);

    const safeCode = (receipt.kode_penjualan || 'STRUK').replace(/[^A-Za-z0-9_-]/g, '');
    const fileName = `Struk-${safeCode}.pdf`;
    const blob = new Blob([pdfBytes], { type: 'application/pdf' });
    const file = new File([blob], fileName, { type: 'application/pdf' });

    return { file, blob, fileName };
}

/**
 * Mengunggah PDF struk ke backend Go (`POST /api/v1/pos/transactions/:id/receipt-pdf`)
 * dan mengembalikan URL publik penuh (mis. https://syspropos.sygmacorp.com/uploads/receipts/Struk-PJL-xxxx.pdf).
 */
export async function uploadReceiptPdfToServer(
    kodePenjualan: string,
    file: File,
): Promise<string | null> {
    const safeId = (kodePenjualan || '').trim();
    if (!safeId) return null;

    const token = useAuthStore.getState().accessToken;
    const fd = new FormData();
    fd.append('file', file, file.name);

    try {
        const controller = new AbortController();
        const timer = window.setTimeout(() => controller.abort(), 12000);
        const res = await fetch(
            `${API_BASE}/api/v1/pos/transactions/${encodeURIComponent(safeId)}/receipt-pdf`,
            {
                method: 'POST',
                headers: token ? { Authorization: `Bearer ${token}` } : undefined,
                body: fd,
                signal: controller.signal,
            },
        );
        window.clearTimeout(timer);
        if (!res.ok) return null;

        const json = (await res.json().catch(() => null)) as {
            data?: { pdf_url?: string };
            pdf_url?: string;
        } | null;
        const relUrl = (json?.data?.pdf_url ?? json?.pdf_url ?? '').trim();
        if (!relUrl) return null;

        if (/^https?:\/\//i.test(relUrl)) return relUrl;
        const origin =
            API_BASE || (typeof window !== 'undefined' ? window.location.origin : 'https://syspropos.sygmacorp.com');
        return `${origin}${relUrl.startsWith('/') ? relUrl : `/${relUrl}`}`;
    } catch {
        return null;
    }
}

export async function downloadReceiptPdf(
    receipt: ReceiptPayload,
    options: ReceiptPdfOptions = {},
): Promise<string> {
    const { blob, fileName } = await generateReceiptPdfFile(receipt, options);
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = fileName;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    window.setTimeout(() => URL.revokeObjectURL(url), 5000);
    return fileName;
}
