export type StockClassificationCode =
  | 'FAST_MOVING'
  | 'REGULAR'
  | 'SLOW_MOVING'
  | 'DEAD_STOCK'
  | 'NEW_ARRIVAL'
  | 'LIMITED_EDITION';

export interface StockClassificationMeta {
  code: StockClassificationCode;
  label: string;
  shortLabel: string;
  description: string;
  badgeClass: string;
}

export const STOCK_CLASSIFICATION_OPTIONS: StockClassificationMeta[] = [
  {
    code: 'FAST_MOVING',
    label: 'Fast Moving (Perputaran Cepat)',
    shortLabel: 'Fast Moving',
    description: 'Produk terlaris / perputaran cepat (non-diskon karyawan).',
    badgeClass: 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950/70 dark:text-emerald-300 border-emerald-200 dark:border-emerald-800',
  },
  {
    code: 'REGULAR',
    label: 'Regular (Perputaran Normal)',
    shortLabel: 'Regular',
    description: 'Produk reguler standar (berlaku Diskon Karyawan 40%/30%).',
    badgeClass: 'bg-indigo-100 text-indigo-800 dark:bg-indigo-950/70 dark:text-indigo-300 border-indigo-200 dark:border-indigo-800',
  },
  {
    code: 'SLOW_MOVING',
    label: 'Slow Moving (Perputaran Lambat)',
    shortLabel: 'Slow Moving',
    description: 'Produk dengan perputaran lambat / kandidat promo clearance.',
    badgeClass: 'bg-amber-100 text-amber-800 dark:bg-amber-950/70 dark:text-amber-300 border-amber-200 dark:border-amber-800',
  },
  {
    code: 'DEAD_STOCK',
    label: 'Dead Stock (Stok Mati)',
    shortLabel: 'Dead Stock',
    description: 'Stok tidak bergerak dalam periode panjang / cuci gudang.',
    badgeClass: 'bg-rose-100 text-rose-800 dark:bg-rose-950/70 dark:text-rose-300 border-rose-200 dark:border-rose-800',
  },
  {
    code: 'NEW_ARRIVAL',
    label: 'New Arrival (Produk Baru)',
    shortLabel: 'New Arrival',
    description: 'Produk rilis baru / periode launching.',
    badgeClass: 'bg-sky-100 text-sky-800 dark:bg-sky-950/70 dark:text-sky-300 border-sky-200 dark:border-sky-800',
  },
  {
    code: 'LIMITED_EDITION',
    label: 'Limited / Seasonal (Edisi Terbatas)',
    shortLabel: 'Limited',
    description: 'Produk edisi terbatas, eksklusif, atau musiman.',
    badgeClass: 'bg-purple-100 text-purple-800 dark:bg-purple-950/70 dark:text-purple-300 border-purple-200 dark:border-purple-800',
  },
];

export function normalizeStockClassification(raw?: string | null): StockClassificationCode {
  const s = (raw ?? '').trim().toUpperCase().replace(/[\s-]+/g, '_');
  switch (s) {
    case 'FAST_MOVING':
    case 'FAST':
      return 'FAST_MOVING';
    case 'SLOW_MOVING':
    case 'SLOW':
      return 'SLOW_MOVING';
    case 'DEAD_STOCK':
    case 'DEAD':
      return 'DEAD_STOCK';
    case 'NEW_ARRIVAL':
    case 'NEW':
      return 'NEW_ARRIVAL';
    case 'LIMITED_EDITION':
    case 'LIMITED':
    case 'SEASONAL':
      return 'LIMITED_EDITION';
    default:
      return 'REGULAR';
  }
}

export function getStockClassificationMeta(raw?: string | null): StockClassificationMeta {
  const code = normalizeStockClassification(raw);
  return STOCK_CLASSIFICATION_OPTIONS.find((o) => o.code === code) ?? STOCK_CLASSIFICATION_OPTIONS[1];
}
