import type { DataGridColumn } from '../hooks/useDataGrid';

import { formatPrintTimestampWIB } from './documentPrintStandard';
import { useBrandingStore } from '../store/brandingStore';

export interface ExportColumn<T> {
  key: string;
  header: string;
  accessor?: (row: T) => unknown;
  isMoney?: boolean;
  isNumber?: boolean;
  align?: 'left' | 'center' | 'right';
  width?: number;
  excludeFromExport?: boolean;
}

export interface ExportSummaryItem {
  label: string;
  value: string | number;
}

export interface ExportTableOptions<T> {
  title: string;
  subtitle?: string;
  fileName?: string;
  sheetName?: string;
  columns: ExportColumn<T>[];
  rows: T[];
  summaries?: ExportSummaryItem[];
  orientation?: 'portrait' | 'landscape' | 'auto';
  storeName?: string;
  includeTotalsRow?: boolean;
}

const idNumberFmt = new Intl.NumberFormat('id-ID', { maximumFractionDigits: 2 });
const idMoneyFmt = new Intl.NumberFormat('id-ID', { maximumFractionDigits: 0 });

function slugifyFileName(raw: string): string {
  const clean = raw
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 64);
  const stamp = new Date().toISOString().slice(0, 10);
  return `${clean || 'export-data'}_${stamp}`;
}

function sanitizeSheetName(raw: string): string {
  const cleaned = raw.replace(/[\\/*?:[\]]/g, ' ').trim();
  return (cleaned || 'Data').slice(0, 31);
}

function escapeXml(val: string): string {
  return val
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

function escapeHtml(val: string): string {
  return val
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function extractRawValue<T>(row: T, col: ExportColumn<T>): unknown {
  if (col.accessor) return col.accessor(row);
  return (row as Record<string, unknown>)[col.key];
}

function normalizeDisplayValue(raw: unknown, col: ExportColumn<unknown>): string {
  if (raw == null || raw === '') return '-';
  if (typeof raw === 'boolean') return raw ? 'Ya' : 'Tidak';
  if (typeof raw === 'number' && Number.isFinite(raw)) {
    if (col.isMoney) return `Rp ${idMoneyFmt.format(raw)}`;
    return idNumberFmt.format(raw);
  }
  return String(raw);
}

/**
 * Converts DataGridColumn<T>[] into clean exportable columns, automatically
 * omitting UI-only columns (e.g. _actions, foto/thumbnail columns).
 */
export function mapDataGridColumnsForExport<T>(columns: DataGridColumn<T>[]): ExportColumn<T>[] {
  return columns
    .filter((c) => {
      if (c.excludeFromExport) return false;
      if (c.key.startsWith('_')) return false;
      const lowerKey = c.key.toLowerCase();
      const lowerHeader = c.header.trim().toLowerCase();
      if (lowerKey === 'image_url' || lowerHeader === 'foto' || lowerHeader === 'aksi') return false;
      return true;
    })
    .map((c) => ({
      key: c.key,
      header: c.header,
      accessor: c.exportAccessor ?? c.accessor,
      isMoney: c.isMoney,
      align: c.align,
      width: c.width,
    }));
}

// --- Lightweight Zero-Dependency ZIP (STORE method 0) + OOXML (.xlsx) Writer ---

const CRC32_TABLE = (() => {
  const table = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) {
      c = (c & 1) !== 0 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    }
    table[n] = c >>> 0;
  }
  return table;
})();

function crc32(bytes: Uint8Array): number {
  let c = 0xffffffff;
  for (let i = 0; i < bytes.length; i++) {
    c = CRC32_TABLE[(c ^ bytes[i]) & 0xff] ^ (c >>> 8);
  }
  return (c ^ 0xffffffff) >>> 0;
}

function buildZipArchive(files: Array<{ name: string; content: string }>): Uint8Array {
  const encoder = new TextEncoder();
  const localParts: Uint8Array[] = [];
  const centralParts: Uint8Array[] = [];
  let offset = 0;

  for (const file of files) {
    const nameBytes = encoder.encode(file.name);
    const dataBytes = encoder.encode(file.content);
    const checksum = crc32(dataBytes);

    // Local File Header (30 bytes + filename)
    const localHeader = new Uint8Array(30 + nameBytes.length);
    const lv = new DataView(localHeader.buffer);
    lv.setUint32(0, 0x04034b50, true);
    lv.setUint16(4, 20, true); // version needed
    lv.setUint16(6, 0x0800, true); // UTF-8 flag
    lv.setUint16(8, 0, true); // compression: STORE
    lv.setUint16(10, 0, true); // mod time
    lv.setUint16(12, 0, true); // mod date
    lv.setUint32(14, checksum, true);
    lv.setUint32(18, dataBytes.length, true);
    lv.setUint32(22, dataBytes.length, true);
    lv.setUint16(26, nameBytes.length, true);
    lv.setUint16(28, 0, true);
    localHeader.set(nameBytes, 30);

    localParts.push(localHeader, dataBytes);

    // Central Directory Header (46 bytes + filename)
    const centralHeader = new Uint8Array(46 + nameBytes.length);
    const cv = new DataView(centralHeader.buffer);
    cv.setUint32(0, 0x02014b50, true);
    cv.setUint16(4, 20, true); // version made by
    cv.setUint16(6, 20, true); // version needed
    cv.setUint16(8, 0x0800, true); // UTF-8 flag
    cv.setUint16(10, 0, true); // STORE
    cv.setUint16(12, 0, true);
    cv.setUint16(14, 0, true);
    cv.setUint32(16, checksum, true);
    cv.setUint32(20, dataBytes.length, true);
    cv.setUint32(24, dataBytes.length, true);
    cv.setUint16(28, nameBytes.length, true);
    cv.setUint16(30, 0, true);
    cv.setUint16(32, 0, true);
    cv.setUint16(34, 0, true);
    cv.setUint16(36, 0, true);
    cv.setUint32(38, 0, true);
    cv.setUint32(42, offset, true);
    centralHeader.set(nameBytes, 46);

    centralParts.push(centralHeader);
    offset += localHeader.length + dataBytes.length;
  }

  const centralSize = centralParts.reduce((sum, p) => sum + p.length, 0);
  const eocd = new Uint8Array(22);
  const ev = new DataView(eocd.buffer);
  ev.setUint32(0, 0x06054b50, true);
  ev.setUint16(4, 0, true);
  ev.setUint16(6, 0, true);
  ev.setUint16(8, files.length, true);
  ev.setUint16(10, files.length, true);
  ev.setUint32(12, centralSize, true);
  ev.setUint32(16, offset, true);
  ev.setUint16(20, 0, true);

  const totalLen = offset + centralSize + eocd.length;
  const out = new Uint8Array(totalLen);
  let pos = 0;
  for (const part of localParts) {
    out.set(part, pos);
    pos += part.length;
  }
  for (const part of centralParts) {
    out.set(part, pos);
    pos += part.length;
  }
  out.set(eocd, pos);
  return out;
}

function colIndexToLetter(idx: number): string {
  let n = idx + 1;
  let letters = '';
  while (n > 0) {
    const rem = (n - 1) % 26;
    letters = String.fromCharCode(65 + rem) + letters;
    n = Math.floor((n - 1) / 26);
  }
  return letters;
}

function triggerDownload(blob: Blob, fileName: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = fileName;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

/**
 * Reusable Export to genuine Excel (.xlsx) OOXML workbook:
 * - Styled Indigo header row, auto-fitted column widths, native numeric cells (#,##0),
 * - Optional KPI summaries & automatic Totals row for monetary columns.
 * - Opens natively in Microsoft Excel, Google Sheets, and LibreOffice without warnings.
 */
export function exportToExcel<T>(opts: ExportTableOptions<T>): boolean {
  const cols = opts.columns.filter((c) => !c.excludeFromExport);
  if (cols.length === 0) return false;

  const sheetName = sanitizeSheetName(opts.sheetName || opts.title);
  const printedAt = new Date().toLocaleString('id-ID', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });

  // Track max character length per column for auto-fit width
  const colWidths = cols.map((c) => Math.max(12, c.header.length + 4));

  const xmlRows: string[] = [];
  let rowNum = 1;

  const makeStringCell = (colIdx: number, rNum: number, val: string, styleIdx: number) =>
    `<c r="${colIndexToLetter(colIdx)}${rNum}" t="inlineStr" s="${styleIdx}"><is><t xml:space="preserve">${escapeXml(val)}</t></is></c>`;

  const makeNumberCell = (colIdx: number, rNum: number, val: number, styleIdx: number) =>
    `<c r="${colIndexToLetter(colIdx)}${rNum}" t="n" s="${styleIdx}"><v>${val}</v></c>`;

  // Row 1: Title
  xmlRows.push(`<row r="${rowNum}" ht="24" customHeight="1">${makeStringCell(0, rowNum, opts.title, 1)}</row>`);
  rowNum++;

  // Row 2: Subtitle / Print metadata
  const metaLine = [opts.subtitle, `Dicetak: ${printedAt}`, `Total Baris: ${opts.rows.length}`].filter(Boolean).join('  |  ');
  xmlRows.push(`<row r="${rowNum}" ht="18" customHeight="1">${makeStringCell(0, rowNum, metaLine, 2)}</row>`);
  rowNum++;

  // Optional Summary KPI rows
  if (opts.summaries && opts.summaries.length > 0) {
    const summaryText = opts.summaries.map((s) => `${s.label}: ${s.value}`).join('   •   ');
    xmlRows.push(`<row r="${rowNum}" ht="19" customHeight="1">${makeStringCell(0, rowNum, summaryText, 6)}</row>`);
    rowNum++;
  }

  // Blank spacer row
  rowNum++;

  // Header row (style 3 = bold white on indigo fill)
  const headerCells = cols.map((c, ci) => makeStringCell(ci, rowNum, c.header, 3)).join('');
  xmlRows.push(`<row r="${rowNum}" ht="22" customHeight="1">${headerCells}</row>`);
  const headerRowNum = rowNum;
  rowNum++;

  // Data rows
  const moneyTotals = new Map<number, number>();
  for (const row of opts.rows) {
    const cells: string[] = [];
    cols.forEach((col, ci) => {
      const raw = extractRawValue(row, col);
      if (typeof raw === 'number' && Number.isFinite(raw)) {
        const styleIdx = col.isMoney ? 5 : 4;
        cells.push(makeNumberCell(ci, rowNum, raw, styleIdx));
        if (col.isMoney) {
          moneyTotals.set(ci, (moneyTotals.get(ci) ?? 0) + raw);
        }
        colWidths[ci] = Math.max(colWidths[ci], String(Math.round(raw)).length + 6);
      } else {
        const text =
          raw == null || raw === ''
            ? ''
            : typeof raw === 'boolean'
              ? raw
                ? 'Ya'
                : 'Tidak'
              : String(raw);
        cells.push(makeStringCell(ci, rowNum, text, 4));
        colWidths[ci] = Math.max(colWidths[ci], Math.min(44, text.length + 3));
      }
    });
    xmlRows.push(`<row r="${rowNum}">${cells.join('')}</row>`);
    rowNum++;
  }

  // Optional Totals footer row for money columns
  const showTotals = opts.includeTotalsRow !== false && moneyTotals.size > 0 && opts.rows.length > 0;
  if (showTotals) {
    const totalCells: string[] = [];
    cols.forEach((_col, ci) => {
      if (ci === 0 && !moneyTotals.has(0)) {
        totalCells.push(makeStringCell(ci, rowNum, 'TOTAL', 7));
      } else if (moneyTotals.has(ci)) {
        totalCells.push(makeNumberCell(ci, rowNum, moneyTotals.get(ci)!, 8));
      } else {
        totalCells.push(makeStringCell(ci, rowNum, '', 7));
      }
    });
    xmlRows.push(`<row r="${rowNum}" ht="21" customHeight="1">${totalCells.join('')}</row>`);
  }

  const colsXml = colWidths
    .map((w, idx) => `<col min="${idx + 1}" max="${idx + 1}" width="${Math.min(46, Math.max(10, w))}" customWidth="1"/>`)
    .join('');

  const lastCol = colIndexToLetter(cols.length - 1);
  const sheetXml =
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>` +
    `<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">` +
    `<sheetViews><sheetView workbookViewId="0"><pane ySplit="${headerRowNum}" topLeftCell="A${headerRowNum + 1}" activePane="bottomLeft" state="frozen"/></sheetView></sheetViews>` +
    `<cols>${colsXml}</cols>` +
    `<sheetData>${xmlRows.join('')}</sheetData>` +
    `<autoFilter ref="A${headerRowNum}:${lastCol}${headerRowNum + Math.max(1, opts.rows.length)}"/>` +
    `</worksheet>`;

  const stylesXml =
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>` +
    `<styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">` +
    `<numFmts count="1"><numFmt numFmtId="164" formatCode="#,##0"/></numFmts>` +
    `<fonts count="5">` +
    `<font><sz val="10"/><name val="Calibri"/></font>` +
    `<font><b/><sz val="14"/><color rgb="FF1E1B4B"/><name val="Calibri"/></font>` +
    `<font><i/><sz val="9"/><color rgb="FF475569"/><name val="Calibri"/></font>` +
    `<font><b/><sz val="10"/><color rgb="FFFFFFFF"/><name val="Calibri"/></font>` +
    `<font><b/><sz val="10"/><color rgb="FF0F172A"/><name val="Calibri"/></font>` +
    `</fonts>` +
    `<fills count="4">` +
    `<fill><patternFill patternType="none"/></fill>` +
    `<fill><patternFill patternType="gray125"/></fill>` +
    `<fill><patternFill patternType="solid"><fgColor rgb="FF4338CA"/></patternFill></fill>` +
    `<fill><patternFill patternType="solid"><fgColor rgb="FFEEF2FF"/></patternFill></fill>` +
    `</fills>` +
    `<borders count="2">` +
    `<border><left/><right/><top/><bottom/><diagonal/></border>` +
    `<border><left style="thin"><color rgb="FFCBD5E1"/></left><right style="thin"><color rgb="FFCBD5E1"/></right><top style="thin"><color rgb="FFCBD5E1"/></top><bottom style="thin"><color rgb="FFCBD5E1"/></bottom></border>` +
    `</borders>` +
    `<cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs>` +
    `<cellXfs count="9">` +
    `<xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/>` + // 0 default
    `<xf numFmtId="0" fontId="1" fillId="0" borderId="0" xfId="0" applyFont="1"/>` + // 1 title
    `<xf numFmtId="0" fontId="2" fillId="0" borderId="0" xfId="0" applyFont="1"/>` + // 2 subtitle
    `<xf numFmtId="0" fontId="3" fillId="2" borderId="1" xfId="0" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment vertical="center"/></xf>` + // 3 header
    `<xf numFmtId="0" fontId="0" fillId="0" borderId="1" xfId="0" applyBorder="1"/>` + // 4 text/int cell
    `<xf numFmtId="164" fontId="0" fillId="0" borderId="1" xfId="0" applyNumberFormat="1" applyBorder="1" applyAlignment="1"><alignment horizontal="right"/></xf>` + // 5 money cell
    `<xf numFmtId="0" fontId="4" fillId="3" borderId="1" xfId="0" applyFont="1" applyFill="1" applyBorder="1"/>` + // 6 summary banner
    `<xf numFmtId="0" fontId="4" fillId="3" borderId="1" xfId="0" applyFont="1" applyFill="1" applyBorder="1"/>` + // 7 total label
    `<xf numFmtId="164" fontId="4" fillId="3" borderId="1" xfId="0" applyFont="1" applyFill="1" applyNumberFormat="1" applyBorder="1" applyAlignment="1"><alignment horizontal="right"/></xf>` + // 8 total money
    `</cellXfs>` +
    `</styleSheet>`;

  const contentTypesXml =
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>` +
    `<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">` +
    `<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>` +
    `<Default Extension="xml" ContentType="application/xml"/>` +
    `<Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>` +
    `<Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>` +
    `<Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/>` +
    `</Types>`;

  const rootRelsXml =
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>` +
    `<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">` +
    `<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/>` +
    `</Relationships>`;

  const workbookXml =
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>` +
    `<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">` +
    `<sheets><sheet name="${escapeXml(sheetName)}" sheetId="1" r:id="rId1"/></sheets>` +
    `</workbook>`;

  const workbookRelsXml =
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>` +
    `<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">` +
    `<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet1.xml"/>` +
    `<Relationship Id="rId2" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/>` +
    `</Relationships>`;

  const zipBytes = buildZipArchive([
    { name: '[Content_Types].xml', content: contentTypesXml },
    { name: '_rels/.rels', content: rootRelsXml },
    { name: 'xl/workbook.xml', content: workbookXml },
    { name: 'xl/_rels/workbook.xml.rels', content: workbookRelsXml },
    { name: 'xl/styles.xml', content: stylesXml },
    { name: 'xl/worksheets/sheet1.xml', content: sheetXml },
  ]);

  const baseName = opts.fileName ? opts.fileName.replace(/\.(xlsx|xls|csv)$/i, '') : slugifyFileName(opts.title);
  const blob = new Blob([zipBytes as unknown as BlobPart], {
    type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  });
  triggerDownload(blob, `${baseName}.xlsx`);
  return true;
}

/**
 * Reusable Export to PDF (Vector A4 Portrait/Landscape via isolated print iframe):
 * - Auto-selects Landscape when column count >= 7
 * - Crisp repeating table headers, zebra rows, Indonesian Rupiah alignment, KPI summaries & Totals row.
 */
export function exportToPDF<T>(opts: ExportTableOptions<T>): boolean {
  const cols = opts.columns.filter((c) => !c.excludeFromExport);
  if (cols.length === 0) return false;

  const orientation =
    opts.orientation && opts.orientation !== 'auto'
      ? opts.orientation
      : cols.length >= 7
        ? 'landscape'
        : 'portrait';

  const printedAt = formatPrintTimestampWIB();
  const brand = useBrandingStore.getState().branding;
  const brandTitle = opts.storeName || brand?.brand_name || brand?.tenant_name || 'Syaamil Group';
  const logoUrl = (brand?.logo_url || '/syaamil-group-logo.svg').trim();

  const moneyTotals = new Map<number, number>();
  const bodyRowsHtml = opts.rows
    .map((row, rIdx) => {
      const tds = cols
        .map((col, ci) => {
          const raw = extractRawValue(row, col);
          if (col.isMoney && typeof raw === 'number' && Number.isFinite(raw)) {
            moneyTotals.set(ci, (moneyTotals.get(ci) ?? 0) + raw);
          }
          const align = col.align ?? (col.isMoney || col.isNumber || typeof raw === 'number' ? 'right' : 'left');
          const text = normalizeDisplayValue(raw, col as ExportColumn<unknown>);
          return `<td style="text-align:${align}">${escapeHtml(text)}</td>`;
        })
        .join('');
      return `<tr class="${rIdx % 2 === 1 ? 'zebra' : ''}">${tds}</tr>`;
    })
    .join('');

  const showTotals = opts.includeTotalsRow !== false && moneyTotals.size > 0 && opts.rows.length > 0;
  const totalsRowHtml = showTotals
    ? `<tfoot><tr class="total-row">${cols
        .map((_col, ci) => {
          if (ci === 0 && !moneyTotals.has(0)) return `<td style="text-align:left">TOTAL</td>`;
          if (moneyTotals.has(ci)) {
            return `<td style="text-align:right">Rp ${escapeHtml(idMoneyFmt.format(moneyTotals.get(ci)!))}</td>`;
          }
          return `<td></td>`;
        })
        .join('')}</tr></tfoot>`
    : '';

  const summariesHtml =
    opts.summaries && opts.summaries.length > 0
      ? `<div class="summary-grid">${opts.summaries
          .map(
            (s) =>
              `<div class="summary-card"><div class="summary-label">${escapeHtml(s.label)}</div><div class="summary-val">${escapeHtml(String(s.value))}</div></div>`,
          )
          .join('')}</div>`
      : '';

  const docHtml = `<!DOCTYPE html>
<html lang="id">
<head>
  <meta charset="UTF-8" />
  <title>${escapeHtml(opts.title)}</title>
  <style>
    @page { size: A4 ${orientation}; margin: 10mm; }
    * { box-sizing: border-box; }
    body {
      font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Arial, sans-serif;
      color: #0f172a;
      margin: 0;
      padding: 0;
      font-size: 10px;
      line-height: 1.4;
      -webkit-print-color-adjust: exact;
      print-color-adjust: exact;
    }
    .header {
      display: flex;
      justify-content: space-between;
      align-items: flex-start;
      gap: 14px;
      border-bottom: 3px double #0f172a;
      padding-bottom: 10px;
      margin-bottom: 12px;
    }
    .brand-row { display: flex; align-items: flex-start; gap: 10px; }
    .brand-logo { height: 42px; width: 42px; object-fit: contain; border: 1px solid #e2e8f0; border-radius: 6px; padding: 3px; background: #fff; }
    .brand { font-size: 13px; font-weight: 900; color: #020617; text-transform: uppercase; letter-spacing: -0.01em; }
    .title { font-size: 12.5px; font-weight: 800; color: #0f172a; text-transform: uppercase; letter-spacing: 0.04em; margin: 10px 0 2px; }
    .subtitle { font-size: 10px; color: #475569; margin-bottom: 10px; }
    .meta {
      text-align: right;
      font-size: 9px;
      color: #475569;
      background: #f8fafc;
      border: 1px solid #cbd5e1;
      border-radius: 6px;
      padding: 6px 10px;
      min-width: 170px;
    }
    .meta-kicker { font-size: 8px; font-weight: 700; text-transform: uppercase; letter-spacing: 0.08em; color: #64748b; }
    .summary-grid {
      display: grid;
      grid-template-columns: repeat(auto-fit, minmax(120px, 1fr));
      gap: 8px;
      margin-bottom: 12px;
    }
    .summary-card {
      border: 1px solid #cbd5e1;
      border-radius: 6px;
      padding: 6px 8px;
      background: #f8fafc;
    }
    .summary-label { font-size: 8px; font-weight: 700; text-transform: uppercase; color: #64748b; }
    .summary-val { font-size: 12px; font-weight: 800; color: #0f172a; margin-top: 2px; font-variant-numeric: tabular-nums; }
    table { width: 100%; border-collapse: collapse; font-size: 9.5px; border: 1px solid #cbd5e1; }
    thead { display: table-header-group; }
    tfoot { display: table-row-group; }
    th {
      background: #0f172a;
      color: #ffffff;
      font-weight: 700;
      padding: 6px 7px;
      border: 1px solid #334155;
      text-align: left;
      white-space: nowrap;
    }
    td {
      padding: 5px 7px;
      border: 1px solid #cbd5e1;
      vertical-align: top;
      font-variant-numeric: tabular-nums;
      word-break: break-word;
    }
    tr.zebra td { background: #f8fafc; }
    tr.total-row td {
      background: #f1f5f9;
      font-weight: 800;
      color: #020617;
      border-top: 2px solid #0f172a;
    }
    .footer {
      margin-top: 14px;
      padding-top: 6px;
      border-top: 1px solid #e2e8f0;
      font-size: 8.5px;
      color: #64748b;
      display: flex;
      justify-content: space-between;
    }
  </style>
</head>
<body>
  <div class="header">
    <div class="brand-row">
      <img src="${escapeHtml(logoUrl)}" class="brand-logo" onerror="this.style.display='none'" />
      <div>
        <div class="brand">${escapeHtml(brandTitle)}</div>
        <div style="font-size:9.5px;color:#3730a3;font-weight:600;margin-top:2px">SYSPro Enterprise Document Print Standard</div>
      </div>
    </div>
    <div class="meta">
      <div class="meta-kicker">Dokumen Resmi Sistem</div>
      <div><strong>Dicetak:</strong> ${escapeHtml(printedAt)}</div>
      <div><strong>Baris:</strong> ${opts.rows.length} · A4 ${orientation === 'landscape' ? 'Landscape' : 'Portrait'}</div>
    </div>
  </div>
  <div class="title">${escapeHtml(opts.title)}</div>
  ${opts.subtitle ? `<div class="subtitle">${escapeHtml(opts.subtitle)}</div>` : ''}
  ${summariesHtml}
  <table>
    <thead>
      <tr>${cols
        .map((c) => {
          const align = c.align ?? (c.isMoney || c.isNumber ? 'right' : 'left');
          return `<th style="text-align:${align}">${escapeHtml(c.header)}</th>`;
        })
        .join('')}</tr>
    </thead>
    <tbody>
      ${bodyRowsHtml || `<tr><td colspan="${cols.length}" style="text-align:center;padding:18px;color:#64748b">Tidak ada data.</td></tr>`}
    </tbody>
    ${totalsRowHtml}
  </table>
  <div class="footer">
    <span>Dokumen dihasilkan otomatis oleh SYSPro POS Backoffice</span>
    <span>Halaman PDF • Format A4 ${orientation === 'landscape' ? 'Landscape' : 'Portrait'}</span>
  </div>
</body>
</html>`;

  // Print via hidden same-origin iframe so popup blockers never interrupt PDF export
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
    return false;
  }

  doc.open();
  doc.write(docHtml);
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

  return true;
}

/**
 * Reusable Export to UTF-8 BOM CSV (optional lightweight fallback).
 */
export function exportToCSV<T>(opts: ExportTableOptions<T>): boolean {
  const cols = opts.columns.filter((c) => !c.excludeFromExport);
  if (cols.length === 0) return false;
  const escapeCell = (val: unknown) => {
    if (val == null) return '';
    const str = String(val);
    return /[",\n\r]/.test(str) ? `"${str.replace(/"/g, '""')}"` : str;
  };
  const lines = [
    cols.map((c) => escapeCell(c.header)).join(','),
    ...opts.rows.map((r) => cols.map((c) => escapeCell(extractRawValue(r, c))).join(',')),
  ];
  const baseName = opts.fileName ? opts.fileName.replace(/\.(xlsx|xls|csv)$/i, '') : slugifyFileName(opts.title);
  const blob = new Blob(['\uFEFF' + lines.join('\r\n')], { type: 'text/csv;charset=utf-8;' });
  triggerDownload(blob, `${baseName}.csv`);
  return true;
}

/**
 * One-line bridge to export any DataGridTable directly to Excel (.xlsx).
 */
export function exportDataGridToExcel<T>(
  rows: T[],
  columns: DataGridColumn<T>[],
  meta: Omit<ExportTableOptions<T>, 'rows' | 'columns'>,
): boolean {
  return exportToExcel({
    ...meta,
    rows,
    columns: mapDataGridColumnsForExport(columns),
  });
}

/**
 * One-line bridge to export any DataGridTable directly to PDF.
 */
export function exportDataGridToPDF<T>(
  rows: T[],
  columns: DataGridColumn<T>[],
  meta: Omit<ExportTableOptions<T>, 'rows' | 'columns'>,
): boolean {
  return exportToPDF({
    ...meta,
    rows,
    columns: mapDataGridColumnsForExport(columns),
  });
}
