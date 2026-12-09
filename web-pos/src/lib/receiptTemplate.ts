import type { ReceiptPayload } from '../types/pos';

export type CustomerDisplayMode = 'hidden' | 'name_only' | 'code_and_name';
export type SeparatorStyle = 'dash' | 'equals' | 'dot';
export type ReceiptPresetKey = 'audit_standard' | 'compact' | 'detailed';

export interface ReceiptTemplateConfig {
  show_logo: boolean;
  show_store_address: boolean;
  show_cashier_name: boolean;
  customer_display_mode: CustomerDisplayMode;
  show_product_code: boolean;
  show_item_discount_pct: boolean;
  show_total_item_qty: boolean;
  show_discount_breakdown: boolean;
  show_payment_bank_name: boolean;
  show_footer_message: boolean;
  show_ereceipt_qr: boolean;
  separator_style: SeparatorStyle;
  show_bundle_items: boolean;
}

export interface ReceiptTextLineLike {
  text: string;
  align?: 'left' | 'center' | 'right';
  bold?: boolean;
}

export const RECEIPT_TEMPLATE_CACHE_KEY = 'syspro_global_receipt_template_v1';

export const DEFAULT_RECEIPT_TEMPLATE: ReceiptTemplateConfig = {
  show_logo: true,
  show_store_address: true,
  show_cashier_name: true,
  customer_display_mode: 'name_only',
  show_product_code: false,
  show_item_discount_pct: true,
  show_bundle_items: true,
  show_total_item_qty: true,
  show_discount_breakdown: true,
  show_payment_bank_name: true,
  show_footer_message: true,
  show_ereceipt_qr: false,
  separator_style: 'dash',
};

export const RECEIPT_TEMPLATE_PRESETS: Record<
  ReceiptPresetKey,
  { label: string; desc: string; config: ReceiptTemplateConfig }
> = {
  audit_standard: {
    label: 'Standar Audit',
    desc: 'Seimbang untuk operasional & rekonsiliasi EDC (default SYSPro).',
    config: { ...DEFAULT_RECEIPT_TEMPLATE },
  },
  compact: {
    label: 'Hemat Kertas',
    desc: 'Ringkas untuk event/antrean padat, tetap patuh elemen wajib audit.',
    config: {
      show_logo: false,
      show_store_address: false,
      show_cashier_name: false,
      customer_display_mode: 'hidden',
      show_product_code: false,
      show_item_discount_pct: false,
      show_bundle_items: false,
      show_total_item_qty: false,
      show_discount_breakdown: false,
      show_payment_bank_name: true,
      show_footer_message: false,
      show_ereceipt_qr: false,
      separator_style: 'dash',
    },
  },
  detailed: {
    label: 'Audit Lengkap',
    desc: 'Menampilkan kode SKU, kode member, rincian promo, bank & E-Receipt.',
    config: {
      show_logo: true,
      show_store_address: true,
      show_cashier_name: true,
      customer_display_mode: 'code_and_name',
      show_product_code: true,
      show_item_discount_pct: true,
      show_bundle_items: true,
      show_total_item_qty: true,
      show_discount_breakdown: true,
      show_payment_bank_name: true,
      show_footer_message: true,
      show_ereceipt_qr: true,
      separator_style: 'equals',
    },
  },
};

export const AUDIT_LOCKED_RECEIPT_ITEMS: Array<{ label: string; reason: string }> = [
  { label: 'Nama Toko / Entitas', reason: 'Identitas hukum penerbit nota' },
  { label: 'No. Faktur & Tanggal/Waktu', reason: 'Jejak kronologis & referensi retur' },
  { label: 'Daftar Item, Qty, Harga & Subtotal', reason: 'Dasar perhitungan omzet & stok' },
  { label: 'Diskon & Pembulatan Tunai (jika != 0)', reason: 'Keseimbangan akuntansi Subtotal -> Grand Total' },
  { label: 'GRAND TOTAL', reason: 'Nilai transaksi final yang ditagihkan' },
  { label: 'Metode Pembayaran & Nominal', reason: 'Rekonsiliasi kas, QRIS, EDC, dan Deduksi' },
  { label: 'Watermark COPY #N & Blok TTD Deduksi', reason: 'Kontrol cetak ulang & bukti potong gaji HRD' },
];

export function normalizeReceiptTemplate(
  raw?: Partial<ReceiptTemplateConfig> | null,
): ReceiptTemplateConfig {
  const src = raw ?? {};
  const modeRaw = String(src.customer_display_mode ?? DEFAULT_RECEIPT_TEMPLATE.customer_display_mode)
    .trim()
    .toLowerCase();
  const customer_display_mode: CustomerDisplayMode =
    modeRaw === 'hidden' || modeRaw === 'name_only' || modeRaw === 'code_and_name'
      ? modeRaw
      : DEFAULT_RECEIPT_TEMPLATE.customer_display_mode;

  const sepRaw = String(src.separator_style ?? DEFAULT_RECEIPT_TEMPLATE.separator_style)
    .trim()
    .toLowerCase();
  const separator_style: SeparatorStyle =
    sepRaw === 'dash' || sepRaw === 'equals' || sepRaw === 'dot'
      ? sepRaw
      : DEFAULT_RECEIPT_TEMPLATE.separator_style;

  return {
    show_logo: typeof src.show_logo === 'boolean' ? src.show_logo : DEFAULT_RECEIPT_TEMPLATE.show_logo,
    show_store_address:
      typeof src.show_store_address === 'boolean'
        ? src.show_store_address
        : DEFAULT_RECEIPT_TEMPLATE.show_store_address,
    show_cashier_name:
      typeof src.show_cashier_name === 'boolean'
        ? src.show_cashier_name
        : DEFAULT_RECEIPT_TEMPLATE.show_cashier_name,
    customer_display_mode,
    show_product_code:
      typeof src.show_product_code === 'boolean'
        ? src.show_product_code
        : DEFAULT_RECEIPT_TEMPLATE.show_product_code,
    show_item_discount_pct:
      typeof src.show_item_discount_pct === 'boolean'
        ? src.show_item_discount_pct
        : DEFAULT_RECEIPT_TEMPLATE.show_item_discount_pct,
    show_bundle_items:
      typeof src.show_bundle_items === 'boolean'
        ? src.show_bundle_items
        : DEFAULT_RECEIPT_TEMPLATE.show_bundle_items,
    show_total_item_qty:
      typeof src.show_total_item_qty === 'boolean'
        ? src.show_total_item_qty
        : DEFAULT_RECEIPT_TEMPLATE.show_total_item_qty,
    show_discount_breakdown:
      typeof src.show_discount_breakdown === 'boolean'
        ? src.show_discount_breakdown
        : DEFAULT_RECEIPT_TEMPLATE.show_discount_breakdown,
    show_payment_bank_name:
      typeof src.show_payment_bank_name === 'boolean'
        ? src.show_payment_bank_name
        : DEFAULT_RECEIPT_TEMPLATE.show_payment_bank_name,
    show_footer_message:
      typeof src.show_footer_message === 'boolean'
        ? src.show_footer_message
        : DEFAULT_RECEIPT_TEMPLATE.show_footer_message,
    show_ereceipt_qr:
      typeof src.show_ereceipt_qr === 'boolean'
        ? src.show_ereceipt_qr
        : DEFAULT_RECEIPT_TEMPLATE.show_ereceipt_qr,
    separator_style,
  };
}

export function getSeparatorChar(style: SeparatorStyle): string {
  if (style === 'equals') return '=';
  if (style === 'dot') return '.';
  return '-';
}

export function getCachedReceiptTemplate(): ReceiptTemplateConfig {
  try {
    const raw = localStorage.getItem(RECEIPT_TEMPLATE_CACHE_KEY);
    if (!raw) return { ...DEFAULT_RECEIPT_TEMPLATE };
    return normalizeReceiptTemplate(JSON.parse(raw) as Partial<ReceiptTemplateConfig>);
  } catch {
    return { ...DEFAULT_RECEIPT_TEMPLATE };
  }
}

export function saveCachedReceiptTemplate(
  raw?: Partial<ReceiptTemplateConfig> | null,
): ReceiptTemplateConfig {
  const norm = normalizeReceiptTemplate(raw);
  try {
    localStorage.setItem(RECEIPT_TEMPLATE_CACHE_KEY, JSON.stringify(norm));
  } catch {
    // ignore storage errors
  }
  return norm;
}

function isPureSeparatorLine(text: string): boolean {
  const t = text.trim();
  return t.length >= 16 && /^[-=.]+$/.test(t);
}

function padPair(left: string, right: string, width: number): string {
  const r = right.trim();
  const maxLeft = Math.max(1, width - r.length - 1);
  const l = left.length > maxLeft ? left.slice(0, maxLeft) : left;
  return l + ' '.repeat(Math.max(1, width - l.length - r.length)) + r;
}

function formatPlainIDR(v: number): string {
  return Math.round(v || 0).toLocaleString('id-ID');
}

function stripItemDiscPctFromQtyLine(text: string, width: number): string {
  const m = text.match(/^(.*?)(\s{2,})([^\s]+)$/);
  if (!m) return text;
  const rawLeft = m[1];
  const right = m[3];
  const cleanedLeft = rawLeft
    .replace(/\s*\(-?\d+(?:[.,]\d+)?%\)/g, '')
    .replace(/\s+-\d+(?:[.,]\d+)?%/g, '')
    .replace(/\s{2,}/g, ' ')
    .trimEnd();
  if (cleanedLeft === rawLeft) return text;
  return padPair(cleanedLeft, right, width);
}

export function applyReceiptTemplatePostProcess<T extends ReceiptTextLineLike>(
  sourceLines: T[],
  receipt: ReceiptPayload,
  width: number,
  rawTpl?: Partial<ReceiptTemplateConfig> | null,
  hasDeduksiFlag = false,
): T[] {
  const tpl = normalizeReceiptTemplate(rawTpl);
  const sepStr = getSeparatorChar(tpl.separator_style).repeat(width);
  const isDeduksi =
    hasDeduksiFlag ||
    Boolean(
      receipt.payments?.some((p) => {
        const m = (p.payment_method ?? '').toLowerCase();
        return m === 'deduksi' || m.includes('deduksi') || m.includes('potong') || m.includes('gaji');
      }),
    );

  const sepIndices: number[] = [];
  sourceLines.forEach((ln, idx) => {
    if (isPureSeparatorLine(ln.text)) sepIndices.push(idx);
  });

  const firstSep = sepIndices[0] ?? -1;
  const secondSep = sepIndices[1] ?? -1;
  const thirdSep = sepIndices[2] ?? -1;
  const deduksiTitleIdx = sourceLines.findIndex((ln) =>
    ln.text.toUpperCase().includes('BUKTI POTONG GAJI'),
  );
  const footerSepIdx = (() => {
    for (let i = sepIndices.length - 1; i >= 0; i--) {
      const idx = sepIndices[i];
      if (idx > thirdSep && (deduksiTitleIdx < 0 || idx > deduksiTitleIdx)) {
        return idx;
      }
    }
    return -1;
  })();

  const out: T[] = [];
  let seenStoreTitle = false;
  let itemCursor = 0;
  let insertedCollapsedDiscount = false;

  const custCode = (receipt.customer_code ?? '').trim();
  const custName = (receipt.customer_name ?? '').trim();
  const formattedCustValue = (() => {
    if (tpl.customer_display_mode === 'code_and_name') {
      return [custCode, custName].filter(Boolean).join(' - ');
    }
    return custName || custCode;
  })();

  const invoiceDiscountNames = new Set(
    (receipt.applied_discounts ?? [])
      .filter((d) => (d.apply_stage || '').toUpperCase() === 'INVOICE' && d.discount_amount > 0)
      .map((d) => (d.discount_name || '').trim().toLowerCase())
      .filter(Boolean),
  );

  for (let i = 0; i < sourceLines.length; i++) {
    const ln = sourceLines[i];
    const trimmed = ln.text.trim();

    if (isPureSeparatorLine(ln.text)) {
      if (i === footerSepIdx && !tpl.show_footer_message && !tpl.show_ereceipt_qr) {
        continue;
      }
      out.push({ ...ln, text: sepStr });
      continue;
    }

    if (firstSep >= 0 && i < firstSep) {
      if (trimmed.startsWith('*** COPY')) {
        out.push(ln);
        continue;
      }
      if (!seenStoreTitle) {
        seenStoreTitle = true;
        out.push(ln);
        continue;
      }
      if (!tpl.show_store_address) {
        continue;
      }
      out.push(ln);
      continue;
    }

    if (firstSep >= 0 && secondSep > firstSep && i > firstSep && i < secondSep) {
      if (/^Kasir\s*:/i.test(trimmed)) {
        if (!tpl.show_cashier_name) continue;
        out.push(ln);
        continue;
      }
      if (/^(Cust|Plg|Pelanggan|Member|Karyawan)\s*:/i.test(trimmed)) {
        if (!isDeduksi && tpl.customer_display_mode === 'hidden') {
          continue;
        }
        if (formattedCustValue) {
          const prefixMatch = ln.text.match(/^([^:]+:\s*)/);
          const prefix = prefixMatch ? prefixMatch[1] : 'Cust   : ';
          const maxVal = Math.max(1, width - prefix.length);
          const val =
            formattedCustValue.length > maxVal
              ? formattedCustValue.slice(0, maxVal)
              : formattedCustValue;
          out.push({ ...ln, text: prefix + val });
          continue;
        }
      }
      out.push(ln);
      continue;
    }

    if (secondSep >= 0 && thirdSep > secondSep && i > secondSep && i < thirdSep) {
      const isQtyLine = /^\s*\d+(?:[.,]\d+)?\s*x\s+/i.test(ln.text);
      if (isQtyLine) {
        const currentItem = (receipt.items ?? []).filter((x) => !x.is_bundle_child)[itemCursor];
        if (tpl.show_product_code && currentItem?.kode_produk) {
          const skuLine = `SKU: ${currentItem.kode_produk}`.slice(0, width);
          out.push({ text: skuLine } as T);
        }
        itemCursor++;
        if (!tpl.show_item_discount_pct) {
          out.push({ ...ln, text: stripItemDiscPctFromQtyLine(ln.text, width) });
          continue;
        }
      }
      out.push(ln);
      continue;
    }

    if (footerSepIdx >= 0 && i > footerSepIdx) {
      if (!tpl.show_footer_message) {
        continue;
      }
      out.push(ln);
      continue;
    }

    if (thirdSep >= 0 && i > thirdSep && (deduksiTitleIdx < 0 || i < deduksiTitleIdx - 1)) {
      if (!tpl.show_total_item_qty && /^Total\s+Item\b/i.test(trimmed)) {
        continue;
      }

      if (!tpl.show_discount_breakdown && (receipt.total_discount || 0) > 0) {
        const lowerLeft = trimmed.split(/\s{2,}/)[0]?.trim().toLowerCase() ?? '';
        const isBreakdownDiscountLine =
          /^diskon\s+produk$/i.test(lowerLeft) ||
          /^diskon\s+invoice$/i.test(lowerLeft) ||
          /^diskon\s+member$/i.test(lowerLeft) ||
          invoiceDiscountNames.has(lowerLeft) ||
          (trimmed.includes(' -') &&
            !/^pembulatan/i.test(lowerLeft) &&
            !/^total\s+diskon/i.test(lowerLeft) &&
            !/^subtotal/i.test(lowerLeft) &&
            lowerLeft.includes('diskon'));

        if (isBreakdownDiscountLine) {
          if (!insertedCollapsedDiscount) {
            insertedCollapsedDiscount = true;
            out.push({
              text: padPair('Total Diskon', `-${formatPlainIDR(receipt.total_discount)}`, width),
            } as T);
          }
          continue;
        }
      }
    }

    out.push(ln);
  }

  if (tpl.show_ereceipt_qr && receipt.kode_penjualan) {
    if (!tpl.show_footer_message && footerSepIdx >= 0) {
      out.push({ text: sepStr } as T);
    }
    out.push({ text: 'Struk Digital / Rating:', align: 'center' } as T);
    out.push({
      text: `/e-receipt/${receipt.kode_penjualan}`.slice(0, width),
      align: 'center',
    } as T);
  }

  return out;
}

export interface StoreBrandingConfig {
  store_display_name: string;
  store_address: string;
  store_phone: string;
  receipt_header: string;
  receipt_footer: string;
  store_logo_url: string;
}

export const STORE_BRANDING_CACHE_KEY = 'syspro_global_store_branding_v1';

export const DEFAULT_STORE_BRANDING: StoreBrandingConfig = {
  store_display_name: 'SYAAMIL STORE',
  store_address: '',
  store_phone: '',
  receipt_header: '',
  receipt_footer: 'Terima kasih telah berbelanja!',
  store_logo_url: '',
};

export function getCachedStoreBranding(): StoreBrandingConfig {
  try {
    const raw = localStorage.getItem(STORE_BRANDING_CACHE_KEY);
    if (!raw) return { ...DEFAULT_STORE_BRANDING };
    const parsed = JSON.parse(raw) as Partial<StoreBrandingConfig>;
    return {
      store_display_name: (parsed.store_display_name ?? '').trim() || DEFAULT_STORE_BRANDING.store_display_name,
      store_address: parsed.store_address ?? '',
      store_phone: parsed.store_phone ?? '',
      receipt_header: parsed.receipt_header ?? '',
      receipt_footer: parsed.receipt_footer ?? DEFAULT_STORE_BRANDING.receipt_footer,
      store_logo_url: parsed.store_logo_url ?? '',
    };
  } catch {
    return { ...DEFAULT_STORE_BRANDING };
  }
}

export function saveCachedStoreBranding(
  raw?: Partial<StoreBrandingConfig> | null,
): StoreBrandingConfig {
  const next: StoreBrandingConfig = {
    store_display_name: (raw?.store_display_name ?? '').trim() || DEFAULT_STORE_BRANDING.store_display_name,
    store_address: raw?.store_address ?? '',
    store_phone: raw?.store_phone ?? '',
    receipt_header: raw?.receipt_header ?? '',
    receipt_footer: raw?.receipt_footer ?? DEFAULT_STORE_BRANDING.receipt_footer,
    store_logo_url: raw?.store_logo_url ?? '',
  };
  try {
    localStorage.setItem(STORE_BRANDING_CACHE_KEY, JSON.stringify(next));
  } catch {
    // ignore storage errors
  }
  return next;
}