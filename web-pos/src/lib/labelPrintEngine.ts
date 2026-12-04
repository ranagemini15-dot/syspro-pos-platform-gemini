import type { HardwareSettingConfig } from './api';
import { getCachedHardwareConfig, getPrintBridgeCandidates, wrapTsplTitle, type PrintResult } from './printBridge';
import { useAuthStore } from '../store/authStore';

const API_BASE = (import.meta.env.VITE_API_BASE_URL as string | undefined)?.replace(/\/$/, '') ?? '';

export type LabelOutputMode = 'direct_thermal' | 'report_108' | 'report_108_ean';
export type LabelProtocol = 'TSPL' | 'ZPL';
export type LabelMediaSensor = 'GAP' | 'BLACKMARK' | 'CONTINUOUS';

export interface LabelPrintJobConfig {
  printerName: string;
  protocol: LabelProtocol;
  mediaSensor: LabelMediaSensor;
  cols: number;
  widthMm: number;
  heightMm: number;
  gapColMm: number;
  gapRowMm: number;
  bmOffsetMm: number;
  offsetXMm: number;
  offsetYMm: number;
  dpi: number;
  darkness: number;
  speed: number;
  showProductName: boolean;
  showPrice: boolean;
  showBarcodeText: boolean;
  showPrintDate: boolean;
  showSeqNumber: boolean;
  backfeedOneRow: boolean;
}

export interface TagPriceQueueItem {
  kode_produk: string;
  kode_barcode: string;
  kode_isbn?: string | null;
  nama_produk: string;
  harga: number;
  qty: number;
}

export interface ExpandedLabelSlot {
  isBlank: boolean;
  kode_produk: string;
  kode_barcode: string;
  nama_produk: string;
  harga: number;
  nomor_urut: number;
}

const idMoneyFmt = new Intl.NumberFormat('id-ID', { maximumFractionDigits: 0 });

export function defaultLabelConfigFromHardware(hw?: Partial<HardwareSettingConfig> | null): LabelPrintJobConfig {
  const src = hw ?? getCachedHardwareConfig() ?? {};
  const protoRaw = String(src.label_protocol || 'TSPL').trim().toUpperCase();
  const sensorRaw = String(src.label_media_sensor || 'GAP').trim().toUpperCase();
  return {
    printerName: String(src.label_printer_name || '').trim(),
    protocol: protoRaw.startsWith('ZPL') ? 'ZPL' : 'TSPL',
    mediaSensor:
      sensorRaw === 'BLACKMARK' || sensorRaw === 'BLINE'
        ? 'BLACKMARK'
        : sensorRaw === 'CONTINUOUS'
          ? 'CONTINUOUS'
          : 'GAP',
    cols: Math.max(1, Number(src.label_cols) || 2),
    widthMm: Math.max(10, Number(src.label_width_mm) || 33),
    heightMm: Math.max(8, Number(src.label_height_mm) || 15),
    gapColMm: Math.max(0, Number(src.label_gap_col_mm ?? 2)),
    gapRowMm: Math.max(0, Number(src.label_gap_row_mm ?? 2)),
    bmOffsetMm: Number(src.label_bm_offset_mm ?? 0) || 0,
    offsetXMm: Number(src.label_offset_x_mm ?? 0) || 0,
    offsetYMm: Number(src.label_offset_y_mm ?? 0) || 0,
    dpi: Number(src.label_dpi) >= 300 ? 300 : 203,
    darkness: Math.max(1, Math.min(15, Number(src.label_darkness) || 10)),
    speed: Math.max(1, Math.min(5, Number(src.label_speed) || 3)),
    showProductName: src.label_show_name !== false,
    showPrice: src.label_show_price !== false,
    showBarcodeText: true,
    showPrintDate: false,
    showSeqNumber: false,
    backfeedOneRow: false,
  };
}

/**
 * Resolves barcode value strictly following legacy frmPrintTagPrice.ResolveBarcodeValue:
 * kode_barcode -> kode_isbn -> kode_produk.
 */
export function resolveTagBarcodeValue(item: {
  kode_barcode?: string | null;
  kode_isbn?: string | null;
  kode_produk: string;
}): string {
  const bc = (item.kode_barcode ?? '').replace(/\*/g, '').trim();
  if (bc) return bc;
  const isbn = (item.kode_isbn ?? '').replace(/\*/g, '').trim();
  if (isbn) return isbn;
  return (item.kode_produk ?? '').replace(/\*/g, '').trim();
}

export function getSlotPositionLabel(slot: number, cols: number): string {
  if (cols <= 1) return `Slot ${slot}`;
  if (cols === 2) {
    if (slot === 1) return 'Kolom 1 (Kiri)';
    if (slot === 2) return 'Kolom 2 (Kanan)';
  } else if (cols === 3) {
    if (slot === 1) return 'Kolom 1 (Kiri)';
    if (slot === 2) return 'Kolom 2 (Tengah)';
    if (slot === 3) return 'Kolom 3 (Kanan)';
  }
  return `Slot ${slot}`;
}

/**
 * Expands queue items into individual label slots, prepending (startSlot - 1) blank SKIP slots.
 */
export function expandLabelSlots(
  items: TagPriceQueueItem[],
  startSlot = 1,
  multiplier = 1,
): ExpandedLabelSlot[] {
  const slots: ExpandedLabelSlot[] = [];
  const skipCount = Math.max(0, Math.floor(startSlot) - 1);
  for (let s = 0; s < skipCount; s++) {
    slots.push({
      isBlank: true,
      kode_produk: '',
      kode_barcode: '',
      nama_produk: '',
      harga: 0,
      nomor_urut: 0,
    });
  }

  const mult = Math.max(1, Math.floor(multiplier));
  for (const item of items) {
    const qty = Math.max(1, Math.min(2000, Math.floor(item.qty || 1))) * mult;
    const code = resolveTagBarcodeValue(item);
    for (let i = 1; i <= qty; i++) {
      slots.push({
        isBlank: false,
        kode_produk: item.kode_produk,
        kode_barcode: code,
        nama_produk: item.nama_produk,
        harga: item.harga || 0,
        nomor_urut: i,
      });
    }
  }
  return slots;
}

function sanitizeRaw(text: string): string {
  return (text || '').replace(/"/g, "'").replace(/[\r\n]+/g, ' ').trim();
}

function formatShortDate(): string {
  const d = new Date();
  const dd = String(d.getDate()).padStart(2, '0');
  const mm = String(d.getMonth() + 1).padStart(2, '0');
  const yy = String(d.getFullYear()).slice(-2);
  return `${dd}/${mm}/${yy}`;
}

function estimateTsplTextWidthDots(text: string, fontId: '1' | '2'): number {
  if (!text) return 0;
  const pitch = fontId === '2' ? 14 : 10;
  return Math.max(0, text.length * pitch - 2);
}

function estimateCode128Modules(code: string): number {
  if (!code) return 67;
  const isNumeric = /^\d+$/.test(code);
  const dataSymbols = isNumeric ? Math.ceil(code.length / 2) + (code.length % 2 === 1 ? 1 : 0) : code.length;
  return dataSymbols * 11 + 35;
}

/**
 * Faithful TypeScript port of legacy ModBarcodePrinter.PrintLabelsTSPL (Xprinter XP-420B / TSC / Blueprint):
 * - Exact Font "1" (10 dot/char) & Font "2" (14 dot/char) horizontal centering
 * - Max 2-line wrapped product title (README §6)
 * - 2x narrow Code 128 barcode auto-scaled & centered
 * - Supports Start Slot SKIP, BACKFEED 1 row, GAP/BLACKMARK/CONTINUOUS sensor, & consecutive row deduplication
 */
export function buildAdvancedTsplCommands(slots: ExpandedLabelSlot[], cfg: LabelPrintJobConfig): string {
  if (slots.length === 0) return '';

  const cols = Math.max(1, cfg.cols);
  const labelW = cfg.widthMm > 0 ? cfg.widthMm : 33;
  const labelH = cfg.heightMm > 0 ? cfg.heightMm : 15;
  const gapColMm = Math.max(0, cfg.gapColMm);
  const gapRowMm = Math.max(0, cfg.gapRowMm);
  const rollW = labelW * cols + gapColMm * (cols - 1);

  const dpm = cfg.dpi >= 300 ? 12 : 8;
  const labelWDots = Math.round(labelW * dpm);
  const labelHDots = Math.round(labelH * dpm);
  const gapColDots = Math.round(gapColMm * dpm);
  const shiftX = Math.round(cfg.offsetXMm * dpm);
  const shiftY = Math.round(cfg.offsetYMm * dpm);
  const extraH = Math.max(0, labelHDots - 120);

  const speedVal = Math.max(1, Math.min(5, cfg.speed || 3));
  const densityVal = Math.max(1, Math.min(15, cfg.darkness || 10));

  const lines: string[] = [];
  lines.push(`SIZE ${Number(rollW.toFixed(2))} mm,${Number(labelH.toFixed(2))} mm`);

  if (cfg.mediaSensor === 'BLACKMARK') {
    lines.push(`BLINE ${Number(Math.max(1, gapRowMm).toFixed(2))} mm,${Number(cfg.bmOffsetMm.toFixed(2))} mm`);
  } else if (cfg.mediaSensor === 'CONTINUOUS') {
    lines.push('GAP 0 mm,0 mm');
  } else {
    lines.push(`GAP ${Number(gapRowMm.toFixed(2))} mm,0 mm`);
  }

  lines.push('OFFSET 0 mm');
  lines.push(`SPEED ${speedVal}`);
  lines.push(`DENSITY ${densityVal}`);
  lines.push('DIRECTION 1,0');
  lines.push('SET TEAR ON');
  lines.push('REFERENCE 0,0');

  if (cfg.backfeedOneRow) {
    const backfeedDots = Math.max(40, Math.min(320, Math.round((labelH + gapRowMm) * dpm)));
    lines.push(`BACKFEED ${backfeedDots}`);
  }

  const maxCharsPerLine = Math.max(10, Math.floor((labelWDots - 30) / 10));
  const todayShort = formatShortDate();

  const buildRowBody = (rowStart: number): string => {
    const rowLines: string[] = [];
    for (let c = 0; c < cols; c++) {
      const idx = rowStart + c;
      if (idx >= slots.length) break;
      const item = slots[idx];
      if (!item || item.isBlank || !item.kode_barcode.trim()) continue;

      const xBase = Math.max(0, shiftX + c * (labelWDots + gapColDots));
      const namaLines = cfg.showProductName ? wrapTsplTitle(sanitizeRaw(item.nama_produk), maxCharsPerLine) : [];
      let bcVal = sanitizeRaw(item.kode_barcode).replace(/\*/g, '').trim();
      if (bcVal.length > 20) bcVal = bcVal.slice(0, 20);
      if (!bcVal) bcVal = '0000';

      const bottomParts: string[] = [];
      if (cfg.showPrice) bottomParts.push(`Rp ${idMoneyFmt.format(Math.round(item.harga || 0))}`);
      if (cfg.showPrintDate) bottomParts.push(todayShort);
      if (cfg.showSeqNumber && item.nomor_urut > 0) bottomParts.push(`#${item.nomor_urut}`);
      const hargaStr = bottomParts.join(' ');

      const bcModules = estimateCode128Modules(bcVal);
      const narrow = bcModules * 2 <= labelWDots - 20 ? 2 : 1;
      const wide = narrow * 2;
      const bcW = bcModules * narrow;
      const bcX = xBase + Math.max(8, Math.floor((labelWDots - bcW) / 2));

      const codeW = estimateTsplTextWidthDots(bcVal, '1');
      const codeX = xBase + Math.max(8, Math.floor((labelWDots - codeW) / 2));

      let hargaFont: '1' | '2' = '2';
      let hargaCharH = 20;
      if (estimateTsplTextWidthDots(hargaStr, '2') > labelWDots - 16) {
        hargaFont = '1';
        hargaCharH = 12;
      }
      const hargaW = estimateTsplTextWidthDots(hargaStr, hargaFont);
      const hargaX = xBase + Math.max(8, Math.floor((labelWDots - hargaW) / 2));

      const namaStartY = Math.max(0, (namaLines.length >= 2 ? 6 : 8) + shiftY);
      const namaLineStep = 14;
      const namaTotalH = namaLines.length > 0 ? (namaLines.length - 1) * namaLineStep + 12 : 0;

      const bcY = namaLines.length > 0 ? namaStartY + namaTotalH + 4 : Math.max(0, 10 + shiftY);
      const baseDesiredBcH = namaLines.length >= 2 ? 42 : namaLines.length === 1 ? 52 : 62;
      const desiredBcH = baseDesiredBcH + extraH;

      const codeGap = cfg.showBarcodeText ? 3 : 0;
      const codeH = cfg.showBarcodeText ? 12 : 0;
      const priceGap = hargaStr ? 3 : 0;
      const priceH = hargaStr ? hargaCharH : 0;
      const maxSafeBcH = labelHDots - bcY - codeGap - codeH - priceGap - priceH - 4;
      const bcH = Math.max(26, Math.min(desiredBcH, Math.max(26, maxSafeBcH)));

      const codeY = bcY + bcH + codeGap;
      const hargaY = codeY + codeH + priceGap;

      namaLines.forEach((lineText, lineIdx) => {
        const lineW = estimateTsplTextWidthDots(lineText, '1');
        const lineX = xBase + Math.max(10, Math.floor((labelWDots - lineW) / 2));
        const lineY = namaStartY + lineIdx * namaLineStep;
        rowLines.push(`TEXT ${lineX},${lineY},"1",0,1,1,"${lineText}"`);
      });

      rowLines.push(`BARCODE ${bcX},${bcY},"128",${bcH},0,0,${narrow},${wide},"${bcVal}"`);

      if (cfg.showBarcodeText) {
        rowLines.push(`TEXT ${codeX},${codeY},"1",0,1,1,"${bcVal}"`);
      }
      if (hargaStr) {
        rowLines.push(`TEXT ${hargaX},${hargaY},"${hargaFont}",0,1,1,"${hargaStr}"`);
      }
    }
    return rowLines.join('\r\n');
  };

  // Deduplicate identical consecutive rows (legacy PRINT repeatCount,1 optimization)
  let lastBody: string | null = null;
  let repeatCount = 0;

  for (let rowStart = 0; rowStart < slots.length; rowStart += cols) {
    const curBody = buildRowBody(rowStart);
    if (lastBody !== null && curBody === lastBody) {
      repeatCount++;
    } else {
      if (lastBody !== null) {
        lines.push('CLS');
        if (lastBody) lines.push(lastBody);
        lines.push(`PRINT ${repeatCount},1`);
      }
      lastBody = curBody;
      repeatCount = 1;
    }
  }
  if (lastBody !== null && repeatCount > 0) {
    lines.push('CLS');
    if (lastBody) lines.push(lastBody);
    lines.push(`PRINT ${repeatCount},1`);
  }

  return lines.join('\r\n') + '\r\n';
}

/**
 * Faithful TypeScript port of legacy ModBarcodePrinter.PrintLabelsZPL (Zebra / Honeywell ZPL).
 */
export function buildAdvancedZplCommands(slots: ExpandedLabelSlot[], cfg: LabelPrintJobConfig): string {
  if (slots.length === 0) return '';

  const cols = Math.max(1, cfg.cols);
  const dpm = cfg.dpi >= 300 ? 12 : 8;
  const rollW = cfg.widthMm * cols + cfg.gapColMm * (cols - 1);
  const pwDots = Math.round(rollW * dpm);
  const labelWDots = Math.round(cfg.widthMm * dpm);
  const labelHDots = Math.round(cfg.heightMm * dpm);
  const gapColDots = Math.round(cfg.gapColMm * dpm);
  const shiftX = Math.round(cfg.offsetXMm * dpm);
  const shiftY = Math.round(cfg.offsetYMm * dpm);
  const extraH = Math.max(0, labelHDots - 120);
  const maxCharsPerLine = Math.max(10, Math.floor((labelWDots - 30) / 10));
  const todayShort = formatShortDate();

  const mediaTrack =
    cfg.mediaSensor === 'BLACKMARK' ? '^MNM' : cfg.mediaSensor === 'CONTINUOUS' ? '^MNN' : '^MNY';

  const out: string[] = [];
  for (let rowStart = 0; rowStart < slots.length; rowStart += cols) {
    out.push('^XA');
    out.push(mediaTrack);
    out.push(`^PW${pwDots}`);
    out.push(`^LL${labelHDots}`);
    out.push(`^MD${Math.max(0, Math.min(30, cfg.darkness))}`);
    out.push(`^PR${Math.max(2, Math.min(6, cfg.speed))}`);

    for (let c = 0; c < cols; c++) {
      const idx = rowStart + c;
      if (idx >= slots.length) break;
      const item = slots[idx];
      if (!item || item.isBlank || !item.kode_barcode.trim()) continue;

      const xBase = Math.max(0, shiftX + c * (labelWDots + gapColDots));
      const cleanName = sanitizeRaw(item.nama_produk).replace(/[\^~]/g, '');
      const namaLines = cfg.showProductName ? wrapTsplTitle(cleanName, maxCharsPerLine) : [];
      const bcVal = sanitizeRaw(item.kode_barcode).replace(/[*^~]/g, '').trim() || '0000';

      const bottomParts: string[] = [];
      if (cfg.showPrice) bottomParts.push(`Rp ${idMoneyFmt.format(Math.round(item.harga || 0))}`);
      if (cfg.showPrintDate) bottomParts.push(todayShort);
      if (cfg.showSeqNumber && item.nomor_urut > 0) bottomParts.push(`#${item.nomor_urut}`);
      const hargaStr = bottomParts.join(' ');

      const bcModules = estimateCode128Modules(bcVal);
      const narrow = bcModules * 2 <= labelWDots - 20 ? 2 : 1;
      const bcW = bcModules * narrow;
      const bcX = xBase + Math.max(8, Math.floor((labelWDots - bcW) / 2));

      const namaStartY = Math.max(0, (namaLines.length >= 2 ? 6 : 8) + shiftY);
      const namaLineStep = 14;
      const namaTotalH = namaLines.length > 0 ? (namaLines.length - 1) * namaLineStep + 12 : 0;

      const bcY = namaLines.length > 0 ? namaStartY + namaTotalH + 4 : Math.max(0, 10 + shiftY);
      const baseDesiredBcH = namaLines.length >= 2 ? 42 : namaLines.length === 1 ? 52 : 62;
      const codeGap = cfg.showBarcodeText ? 3 : 0;
      const codeH = cfg.showBarcodeText ? 12 : 0;
      const priceGap = hargaStr ? 3 : 0;
      const priceH = hargaStr ? 18 : 0;
      const maxSafeBcH = labelHDots - bcY - codeGap - codeH - priceGap - priceH - 4;
      const bcH = Math.max(26, Math.min(baseDesiredBcH + extraH, Math.max(26, maxSafeBcH)));

      const codeY = bcY + bcH + codeGap;
      const hargaY = codeY + codeH + priceGap;

      namaLines.forEach((ln, li) => {
        out.push(`^FO${xBase},${namaStartY + li * namaLineStep}^A0N,13,12^FB${labelWDots},1,0,C^FD${ln}^FS`);
      });
      out.push(`^FO${bcX},${bcY}^BY${narrow},2,${bcH}^BCN,${bcH},N,N,N^FD${bcVal}^FS`);
      if (cfg.showBarcodeText) {
        out.push(`^FO${xBase},${codeY}^A0N,13,12^FB${labelWDots},1,0,C^FD${bcVal}^FS`);
      }
      if (hargaStr) {
        out.push(`^FO${xBase},${hargaY}^A0N,18,16^FB${labelWDots},1,0,C^FD${hargaStr}^FS`);
      }
    }

    out.push('^PQ1');
    out.push('^XZ');
  }
  return out.join('\r\n') + '\r\n';
}

export function buildRawLabelCommands(slots: ExpandedLabelSlot[], cfg: LabelPrintJobConfig): string {
  return cfg.protocol === 'ZPL' ? buildAdvancedZplCommands(slots, cfg) : buildAdvancedTsplCommands(slots, cfg);
}

export function buildSensorCalibrationCommands(cfg: LabelPrintJobConfig): string {
  if (cfg.protocol === 'ZPL') return '~JC\r\n';
  const rollW = cfg.widthMm * Math.max(1, cfg.cols) + cfg.gapColMm * (Math.max(1, cfg.cols) - 1);
  return (
    `SIZE ${Number(rollW.toFixed(2))} mm,${Number(cfg.heightMm.toFixed(2))} mm\r\n` +
    `GAP ${Number(cfg.gapRowMm.toFixed(2))} mm,0 mm\r\n` +
    `GAPDETECT\r\n`
  );
}

/**
 * Sends raw TSPL/ZPL commands silently via Local Print Bridge -> fallback Backend Direct Windows Spooler.
 */
export async function sendRawLabelCommands(
  rawCommands: string,
  printerName: string,
  docLabel = 'Label Barcode TSPL/ZPL',
): Promise<PrintResult> {
  const targetPrinter = printerName.trim();
  if (!rawCommands) {
    return { via: 'bridge', message: 'Perintah cetak kosong.' };
  }

  // 1. Local / LAN Print Bridge (:9100/print/label)
  for (const bridgeUrl of getPrintBridgeCandidates()) {
    try {
      const controller = new AbortController();
      const timeout = window.setTimeout(() => controller.abort(), 12000);
      const res = await fetch(`${bridgeUrl}/print/label`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          printer_name: targetPrinter,
          raw_commands: rawCommands,
          doc_name: docLabel,
        }),
        signal: controller.signal,
      });
      window.clearTimeout(timeout);
      const json = await res.json().catch(() => null);
      if (res.ok && (json?.ok === true || json?.status === 'ok' || !json?.error)) {
        return {
          via: 'bridge',
          message: `${docLabel} berhasil dikirim langsung ke "${targetPrinter || 'Print Bridge'}".`,
        };
      }
      if (json?.error) {
        return { via: 'bridge', message: `Print Bridge error: ${json.error}` };
      }
    } catch {
      // Try next Print Bridge candidate
    }
  }

  // 2. Fallback Backend Go Direct Windows Spooler (/api/v1/backoffice/hardware-settings/direct-raw)
  if (targetPrinter) {
    try {
      const token = useAuthStore.getState().accessToken;
      const res = await fetch(`${API_BASE}/api/v1/backoffice/hardware-settings/direct-raw`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...(token ? { Authorization: `Bearer ${token}` } : {}),
        },
        body: JSON.stringify({
          printer_name: targetPrinter,
          raw_text: rawCommands,
          action: 'raw',
        }),
      });
      const json = await res.json().catch(() => null);
      if (res.ok && json?.success) {
        return {
          via: 'bridge',
          message: `${docLabel} berhasil dicetak langsung ke "${targetPrinter}" (Windows Spooler).`,
        };
      }
      if (json?.error?.message) {
        return { via: 'bridge', message: `Gagal cetak ke "${targetPrinter}": ${json.error.message}` };
      }
    } catch {
      // Backend unreachable
    }
  }

  return {
    via: 'browser',
    message: targetPrinter
      ? `Gagal mengirim RAW ke "${targetPrinter}". Pastikan Print Bridge (port 9100) atau Backend aktif.`
      : 'Printer Label belum dipilih. Pilih driver printer Windows terlebih dahulu.',
  };
}

// --- Real Scannable SVG Barcode Renderers (GS1 EAN-8 + Code 39) for Visual Preview & Report 108 ---

const EAN_L: Record<string, string> = {
  '0': '0001101', '1': '0011001', '2': '0010011', '3': '0111101', '4': '0100011',
  '5': '0110001', '6': '0101111', '7': '0111011', '8': '0110111', '9': '0001011',
};
const EAN_R: Record<string, string> = {
  '0': '1110010', '1': '1100110', '2': '1101100', '3': '1000010', '4': '1011100',
  '5': '1001110', '6': '1010000', '7': '1000100', '8': '1001000', '9': '1110100',
};
const CODE39_MAP: Record<string, string> = {
  '0': 'nnnwwnwnn', '1': 'wnnwnnnnw', '2': 'nnwwnnnnw', '3': 'wnwwnnnnn',
  '4': 'nnnwwnnnw', '5': 'wnnwwnnnn', '6': 'nnwwwnnnn', '7': 'nnnwnnwnw',
  '8': 'wnnwnnwnn', '9': 'nnwwnnwnn', A: 'wnnnnwnnw', B: 'nnwnnwnnw',
  C: 'wnwnnwnnn', D: 'nnnnwwnnw', E: 'wnnnwwnnn', F: 'nnwnwwnnn',
  G: 'nnnnnwwnw', H: 'wnnnnwwnn', I: 'nnwnnwwnn', J: 'nnnnwwwnn',
  K: 'wnnnnnnww', L: 'nnwnnnnww', M: 'wnwnnnnwn', N: 'nnnnwnnww',
  O: 'wnnnwnnwn', P: 'nnwnwnnwn', Q: 'nnnnnnwww', R: 'wnnnnnwwn',
  S: 'nnwnnnwwn', T: 'nnnnwnwwn', U: 'wwnnnnnnw', V: 'nwwnnnnnw',
  W: 'wwwnnnnnn', X: 'nwnnwnnnw', Y: 'wwnnwnnnn', Z: 'nwwnwnnnn',
  '-': 'nwnnnnwnw', '.': 'wwnnnnwnn', ' ': 'nwwnnnwnn', '*': 'nwnnwnwnn',
};

export function renderBarcodeSvgMarkup(rawCode: string, preferEan8 = false, heightPx = 38): string {
  const clean = (rawCode || '').trim().toUpperCase();
  if (!clean) return '';

  // True GS1 EAN-8 bitstring when 8 digits
  if (preferEan8 && /^\d{8}$/.test(clean)) {
    let bits = '101';
    for (let i = 0; i < 4; i++) bits += EAN_L[clean[i]] ?? '0001101';
    bits += '01010';
    for (let i = 4; i < 8; i++) bits += EAN_R[clean[i]] ?? '1110010';
    bits += '101';

    const rects: string[] = [];
    for (let i = 0; i < bits.length; i++) {
      if (bits[i] === '1') {
        const isGuard = i < 3 || (i >= 31 && i < 36) || i >= 64;
        rects.push(`<rect x="${i * 2}" y="0" width="2" height="${isGuard ? heightPx + 3 : heightPx}" fill="#000"/>`);
      }
    }
    return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${bits.length * 2} ${heightPx + 3}" preserveAspectRatio="none" style="width:100%;height:${heightPx}px;display:block">${rects.join('')}</svg>`;
  }

  // Standard Code 39 vector bars (universal scanner compatible)
  const encoded = `*${clean}*`;
  const rects: string[] = [];
  let x = 0;
  for (const ch of encoded) {
    const pat = CODE39_MAP[ch];
    if (!pat) continue;
    for (let i = 0; i < pat.length; i++) {
      const w = pat[i] === 'w' ? 3 : 1;
      if (i % 2 === 0) {
        rects.push(`<rect x="${x}" y="0" width="${w}" height="${heightPx}" fill="#000"/>`);
      }
      x += w;
    }
    x += 1;
  }
  if (x <= 0) return '';
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${x} ${heightPx}" preserveAspectRatio="none" style="width:100%;height:${heightPx}px;display:block">${rects.join('')}</svg>`;
}

function escapeHtml(s: string): string {
  return s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}

/**
 * Legacy Report rptLabelHarga108 (5-column sticker sheet) & rptLabelHarga108EAN (EAN-8 5-column sheet):
 * Prints crisp vector labels directly via isolated print iframe (compatible with Tom & Jerry 108 / A4 / PDF).
 */
export function printReport108Sheet(
  slots: ExpandedLabelSlot[],
  useEan8: boolean,
  cfg: LabelPrintJobConfig,
): PrintResult {
  if (slots.length === 0) {
    return { via: 'browser', message: 'Tidak ada label untuk dicetak.' };
  }
  const todayShort = formatShortDate();
  const cellsHtml = slots
    .map((slot) => {
      if (slot.isBlank || !slot.kode_barcode) {
        return `<div class="cell blank"></div>`;
      }
      const titleLines = cfg.showProductName ? wrapTsplTitle(slot.nama_produk, 22) : [];
      const svg = renderBarcodeSvgMarkup(slot.kode_barcode, useEan8, 30);
      const bottomParts: string[] = [];
      if (cfg.showPrice) bottomParts.push(`Rp ${idMoneyFmt.format(Math.round(slot.harga || 0))}`);
      if (cfg.showPrintDate) bottomParts.push(todayShort);
      if (cfg.showSeqNumber && slot.nomor_urut > 0) bottomParts.push(`#${slot.nomor_urut}`);

      return `<div class="cell">
        ${titleLines.length > 0 ? `<div class="title">${titleLines.map((l) => `<div>${escapeHtml(l)}</div>`).join('')}</div>` : ''}
        <div class="bc-wrap">${svg}</div>
        ${cfg.showBarcodeText ? `<div class="bc-code">${escapeHtml(slot.kode_barcode)}</div>` : ''}
        ${bottomParts.length > 0 ? `<div class="price">${escapeHtml(bottomParts.join('  '))}</div>` : ''}
      </div>`;
    })
    .join('');

  const html = `<!DOCTYPE html>
<html lang="id">
<head>
  <meta charset="UTF-8" />
  <title>${useEan8 ? 'rptLabelHarga108EAN' : 'rptLabelHarga108'} — Cetak Stiker 5 Kolom</title>
  <style>
    @page { size: A4 portrait; margin: 8mm 6mm; }
    * { box-sizing: border-box; }
    body { margin: 0; font-family: Arial, sans-serif; color: #000; -webkit-print-color-adjust: exact; print-color-adjust: exact; }
    .sheet {
      display: grid;
      grid-template-columns: repeat(5, 1fr);
      gap: 2.5mm;
    }
    .cell {
      border: 0.25mm dashed #cbd5e1;
      border-radius: 1.5mm;
      padding: 1.5mm 2mm;
      height: 22mm;
      display: flex;
      flex-direction: column;
      justify-content: space-between;
      align-items: center;
      text-align: center;
      overflow: hidden;
      page-break-inside: avoid;
    }
    .cell.blank { border-color: transparent; }
    .title { font-size: 6.5pt; font-weight: 700; line-height: 1.1; width: 100%; overflow: hidden; }
    .title div { white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
    .bc-wrap { width: 92%; margin: 0.5mm 0; }
    .bc-code { font-family: Consolas, monospace; font-size: 6.5pt; line-height: 1; }
    .price { font-size: 8pt; font-weight: 800; line-height: 1.1; }
  </style>
</head>
<body>
  <div class="sheet">${cellsHtml}</div>
</body>
</html>`;

  const iframe = document.createElement('iframe');
  iframe.style.position = 'fixed';
  iframe.style.right = '0';
  iframe.style.bottom = '0';
  iframe.style.width = '0';
  iframe.style.height = '0';
  iframe.style.border = '0';
  document.body.appendChild(iframe);

  const doc = iframe.contentWindow?.document;
  if (!doc || !iframe.contentWindow) {
    document.body.removeChild(iframe);
    return { via: 'browser', message: 'Gagal membuka dokumen cetak stiker 108.' };
  }

  doc.open();
  doc.write(html);
  doc.close();

  const cleanup = () => {
    window.setTimeout(() => {
      if (iframe.parentNode) iframe.parentNode.removeChild(iframe);
    }, 800);
  };
  iframe.contentWindow.onafterprint = cleanup;
  window.setTimeout(() => {
    try {
      iframe.contentWindow?.focus();
      iframe.contentWindow?.print();
    } finally {
      window.setTimeout(cleanup, 2500);
    }
  }, 180);

  return {
    via: 'browser',
    message: `Membuka lembar cetak ${useEan8 ? 'rptLabelHarga108EAN' : 'rptLabelHarga108'} (5 kolom, ${slots.filter((s) => !s.isBlank).length} label).`,
  };
}
