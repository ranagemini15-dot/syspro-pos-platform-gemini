import { applyReceiptTemplatePostProcess, getCachedReceiptTemplate, normalizeReceiptTemplate, type ReceiptTemplateConfig } from './receiptTemplate';
import { buildReceiptPaymentRows, formatThermalPaymentPairLines } from './receiptPaymentLabel';
import type { ReceiptPayload } from '../types/pos';

export type PaperWidthType = '58mm' | '78mm' | '80mm';
export type DeduksiSlipRole = 'admin' | 'employee' | '';

export interface ReceiptRenderLine {
  text: string;
  align?: 'left' | 'center';
  bold?: boolean;
}

export function normalizePaperSize(paperSize?: string | null): PaperWidthType {
  const s = (paperSize ?? '').toLowerCase().trim();
  if (s.includes('58')) return '58mm';
  if (s.includes('78') || s.includes('76') || s.includes('dot')) return '78mm';
  return '80mm';
}

export function getPaperCharWidth(paperSize?: string | null): number {
  const norm = normalizePaperSize(paperSize);
  if (norm === '58mm') return 32;
  if (norm === '78mm') return 40;
  return 48;
}

export function formatIDRPlain(val: number): string {
  const n = Math.round(Number(val) || 0);
  const neg = n < 0;
  const abs = Math.abs(n).toString().replace(/\B(?=(\d{3})+(?!\d))/g, '.');
  return neg ? `-${abs}` : abs;
}

export function formatReceiptShortDateTime(waktu?: string | null, tanggal?: string | null): string {
  const pad2 = (n: number) => String(n).padStart(2, '0');
  const formatDateObj = (d: Date) =>
    `${pad2(d.getDate())}/${pad2(d.getMonth() + 1)}/${String(d.getFullYear()).slice(-2)} - ${pad2(d.getHours())}:${pad2(d.getMinutes())}`;

  const rawWkt = (waktu ?? '').trim();
  if (rawWkt) {
    const parsed = new Date(rawWkt);
    if (!Number.isNaN(parsed.getTime()) && rawWkt.length >= 10) {
      return formatDateObj(parsed);
    }
  }
  const rawTgl = (tanggal ?? '').trim();
  if (rawTgl) {
    const parsedTgl = new Date(rawTgl);
    if (!Number.isNaN(parsedTgl.getTime())) {
      const hhmm = rawWkt.replace(/\./g, ':').slice(0, 5);
      if (/^\d{2}:\d{2}$/.test(hhmm)) {
        return `${pad2(parsedTgl.getDate())}/${pad2(parsedTgl.getMonth() + 1)}/${String(parsedTgl.getFullYear()).slice(-2)} - ${hhmm}`;
      }
      return formatDateObj(parsedTgl);
    }
  }
  return formatDateObj(new Date());
}

export function extractCleanCustomerName(name?: string | null, code?: string | null): string {
  let cn = (name ?? '').trim();
  const cc = (code ?? '').trim();
  if (!cn) return '';
  if (cc) {
    const p1 = `${cc} - `;
    const p2 = `${cc}-`;
    if (cn.toLowerCase().startsWith(p1.toLowerCase())) {
      cn = cn.slice(p1.length).trim();
    } else if (cn.toLowerCase().startsWith(p2.toLowerCase())) {
      cn = cn.slice(p2.length).trim();
    }
  }
  return cn;
}

export function isDeduksiMethod(raw?: string | null): boolean {
  const s = (raw ?? '').toLowerCase().trim();
  return s === 'deduksi' || s.includes('deduksi') || s.includes('potong') || s.includes('gaji') || s.includes('payroll');
}

export function isReceiptDeduksi(receipt: ReceiptPayload): boolean {
  return Boolean(receipt.payments?.some((p) => isDeduksiMethod(p.payment_method)));
}

function truncateLine(text: string, width: number): string {
  const clean = text.replace(/[\r\n]+/g, ' ').trimEnd();
  return clean.length <= width ? clean : clean.slice(0, width);
}

function padLR(left: string, right: string, width: number): string {
  if (right.length >= width) return right.slice(0, width);
  const maxLeft = Math.max(0, width - right.length - 1);
  const safeLeft = left.length > maxLeft ? left.slice(0, maxLeft) : left;
  const spaces = Math.max(1, width - safeLeft.length - right.length);
  return `${safeLeft}${' '.repeat(spaces)}${right}`;
}

function wrapLines(text: string, width: number): string[] {
  const cleaned = text.trim();
  if (!cleaned) return [];
  const words = cleaned.split(/\s+/);
  const out: string[] = [];
  let cur = '';
  for (let w of words) {
    while (w.length > width) {
      if (cur) {
        out.push(cur);
        cur = '';
      }
      out.push(w.slice(0, width));
      w = w.slice(width);
    }
    if (!cur) cur = w;
    else if (cur.length + 1 + w.length <= width) cur = `${cur} ${w}`;
    else {
      out.push(cur);
      cur = w;
    }
  }
  if (cur) out.push(cur);
  return out;
}

function buildReceiptTextLinesBase(
  receipt: ReceiptPayload,
  opts?: {
    paperSize?: string | null;
    deduksiSlipRole?: DeduksiSlipRole;
    payrollPeriod?: string;
    payrollTenor?: number;
  },
): ReceiptRenderLine[] {
  const width = getPaperCharWidth(opts?.paperSize);
  const sep = '-'.repeat(width);
  const lines: ReceiptRenderLine[] = [];

  const copyNum = receipt.reprint_count && receipt.reprint_count > 0 ? receipt.reprint_count : receipt.is_copy ? 1 : 0;
  if (copyNum > 0) {
    lines.push({ text: `*** COPY #${copyNum} ***`, align: 'center', bold: true });
  }

  const headers = receipt.header_lines?.filter((h) => h?.trim()) ?? [];
  const finalHeaders = headers.length > 0 ? headers : ['SYSPro Point of Sales'];
  for (const ln of wrapLines(finalHeaders[0], width)) {
    lines.push({ text: ln, align: 'center', bold: true });
  }
  for (let i = 1; i < finalHeaders.length; i++) {
    for (const ln of wrapLines(finalHeaders[i], width)) {
      lines.push({ text: ln, align: 'center' });
    }
  }

  lines.push({ text: sep });
  if (receipt.kode_penjualan) {
    lines.push({ text: truncateLine(`Faktur : ${receipt.kode_penjualan}`, width) });
  }
  lines.push({ text: truncateLine(`Waktu  : ${formatReceiptShortDateTime(receipt.waktu, receipt.tanggal)}`, width) });
  if (receipt.cashier_name) {
    lines.push({ text: truncateLine(`Kasir  : ${receipt.cashier_name}`, width) });
  }
  const cleanCust = extractCleanCustomerName(receipt.customer_name, receipt.customer_code);
  if (cleanCust) {
    lines.push({ text: truncateLine(`Cust   : ${cleanCust}`, width) });
  }
  lines.push({ text: sep });

  let totalQty = 0;
  const rawOptTpl = (opts as { template?: unknown; receiptTemplate?: unknown } | undefined)?.template ?? (opts as { receiptTemplate?: unknown } | undefined)?.receiptTemplate;
  const activeBundleTpl = normalizeReceiptTemplate((rawOptTpl as Parameters<typeof normalizeReceiptTemplate>[0]) ?? getCachedReceiptTemplate());
  for (const it of receipt.items ?? []) {
    if (it.is_bundle_child) {
      if (activeBundleTpl.show_bundle_items !== false) {
        const cQty = Number('jumlah' in it ? it.jumlah : 0) || 0;
        const cNm = (it.nama_produk || it.kode_produk || '').trim();
        lines.push({ text: truncateLine(`  - ${cQty}x ${cNm}`, width) });
      }
      continue;
    }
    const nm = (it.nama_produk || it.kode_produk || '').trim();
    const qty = Number('jumlah' in it ? it.jumlah : 0) || 0;
    const harga = Number(it.harga) || 0;
    const total = Number(it.total) || 0;
    totalQty += qty;

    let discPct = Number(it.diskon_persen) || 0;
    if (discPct === 0 && qty > 0 && harga > 0 && total > 0 && total < qty * harga) {
      const calc = Math.round(((qty * harga - total) / (qty * harga)) * 1000) / 10;
      if (calc >= 0.5 && calc <= 100) discPct = calc;
    }
    const discTag =
      discPct > 0
        ? ` (${Number(discPct.toFixed(1))}%)`
        : Number(it.diskon_angka) > 0
          ? ` (-${formatIDRPlain(it.diskon_angka)})`
          : '';

    for (const ln of wrapLines(nm, width)) {
      lines.push({ text: ln });
    }
    lines.push({ text: padLR(`${qty} x ${formatIDRPlain(harga)}${discTag}`, formatIDRPlain(total), width) });
  }
  lines.push({ text: sep });

  if (totalQty > 0) {
    lines.push({ text: padLR('Total Item', `${totalQty} pcs`, width) });
  }
  lines.push({ text: padLR('Subtotal', formatIDRPlain(receipt.subtotal), width) });
  if ((receipt.total_discount ?? 0) > 0) {
    lines.push({ text: padLR('Total Diskon', `-${formatIDRPlain(receipt.total_discount)}`, width) });
  }
  const rounding = Number(receipt.rounding_amount ?? 0);
  if (rounding < 0) {
    lines.push({ text: padLR('Pembulatan', `-${formatIDRPlain(Math.abs(rounding))}`, width) });
  } else if (rounding > 0) {
    lines.push({ text: padLR('Pembulatan', `+${formatIDRPlain(rounding)}`, width) });
  }
  lines.push({ text: padLR('GRAND TOTAL', formatIDRPlain(receipt.grand_total), width), bold: true });

  const payments = receipt.payments ?? [];
  const hasDeduksi = Boolean(opts?.deduksiSlipRole) || isReceiptDeduksi(receipt);
  const nonDeduksiCount = payments.filter((p) => !isDeduksiMethod(p.payment_method)).length;
  const isPureDeduksi = hasDeduksi && nonDeduksiCount === 0;

  const payRows = buildReceiptPaymentRows(receipt, { includeBankName: normalizeReceiptTemplate((opts as { template?: Partial<ReceiptTemplateConfig> } | undefined)?.template ?? getCachedReceiptTemplate()).show_payment_bank_name });
  const hasCashPay = payRows.some((r) => r.isCash);
  for (const row of payRows) {
    for (const ln of formatThermalPaymentPairLines(row.label, formatIDRPlain(row.amount), width)) {
      lines.push({ text: ln });
    }
  }
  if (!isPureDeduksi) {
    if (payRows.length > 1) {
      lines.push({ text: padLR('Total Bayar', formatIDRPlain(receipt.uang_diterima), width) });
    }
    if (hasCashPay || (receipt.kembalian || 0) > 0) {
      lines.push({ text: padLR('Kembali', formatIDRPlain(receipt.kembalian), width) });
    }
  }

  if (hasDeduksi) {
    lines.push({ text: sep });
    lines.push({ text: 'BUKTI POTONG GAJI KARYAWAN', align: 'center', bold: true });
    lines.push({
      text: opts?.deduksiSlipRole === 'employee' ? '[ UNTUK KARYAWAN ]' : '[ ARSIP ADMIN / HRD ]',
      align: 'center',
      bold: true,
    });
    if (cleanCust) {
      lines.push({ text: truncateLine(`Nama : ${cleanCust}`, width) });
    }
    if (receipt.customer_code?.trim()) {
      lines.push({ text: truncateLine(`NIK  : ${receipt.customer_code.trim()}`, width) });
    }
    if (opts?.payrollPeriod || (opts?.payrollTenor && opts.payrollTenor > 0)) {
      const lP = opts?.payrollPeriod ? `Periode: ${opts.payrollPeriod}` : '';
      const rP = opts?.payrollTenor && opts.payrollTenor > 0 ? `Skema: ${opts.payrollTenor}x` : '';
      lines.push({ text: padLR(lP, rP, width) });
    }
    if (opts?.deduksiSlipRole !== 'employee') {
      lines.push({ text: '' });
      lines.push({ text: 'TTD Karyawan:' });
      lines.push({ text: '' });
      lines.push({ text: '' });
      lines.push({ text: `(${'.'.repeat(Math.max(16, width - 4))})`, align: 'center' });
    }
  }

  if (copyNum > 0) {
    lines.push({ text: sep });
    const repTime = formatReceiptShortDateTime(receipt.reprinted_at, null);
    lines.push({ text: padLR(`Copy #${copyNum}`, repTime, width) });
    if (receipt.reprinted_by?.trim()) {
      const who = receipt.reprint_source?.trim()
        ? `${receipt.reprinted_by.trim()} (${receipt.reprint_source.trim()})`
        : receipt.reprinted_by.trim();
      lines.push({ text: truncateLine(`Oleh   : ${who}`, width) });
    }
  }

  lines.push({ text: sep });
  const footers = receipt.footer_lines?.filter((f) => f?.trim()) ?? [];
  const finalFooters = footers.length > 0 ? footers : ['Terima kasih telah berbelanja!'];
  for (const f of finalFooters) {
    for (const ln of wrapLines(f, width)) {
      lines.push({ text: ln, align: 'center' });
    }
  }

  return lines;
}

export function buildReceiptTextLines(
  receipt: ReceiptPayload,
  opts?: NonNullable<Parameters<typeof buildReceiptTextLinesBase>[1]> & {
    template?: Partial<ReceiptTemplateConfig>;
  },
): ReturnType<typeof buildReceiptTextLinesBase> {
  const activeTemplate = normalizeReceiptTemplate(opts?.template ?? getCachedReceiptTemplate());
  const paperType = normalizePaperSize((opts as { paperSize?: string } | undefined)?.paperSize ?? '58mm');
  const width = getPaperCharWidth(paperType);
  const rawLines = buildReceiptTextLinesBase(receipt, opts);
  return applyReceiptTemplatePostProcess(
    rawLines,
    receipt,
    width,
    activeTemplate,
    Boolean((opts as { deduksiSlipRole?: string } | undefined)?.deduksiSlipRole),
  );
}