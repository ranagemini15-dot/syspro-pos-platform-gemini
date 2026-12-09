export type FsnProductSource =
  | string
  | null
  | undefined
  | {
      stock_classification?: string | null;
      product_tag?: string | null;
      product_classification?: string | null;
      classification?: string | null;
      fsn_class?: string | null;
      fsn_status?: string | null;
      fsn?: string | null;
    };

export interface FsnBadgeMeta {
  code: string;
  letter: string;
  label: string;
  shortLabel: string;
  dotClass: string;
  dotPlainClass: string;
  pillClass: string;
  tooltip: string;
}

const FSN_META_MAP: Record<string, FsnBadgeMeta> = {
  FAST_MOVING: {
    code: 'FAST_MOVING',
    letter: 'F',
    label: 'Fast Moving',
    shortLabel: 'Fast',
    dotClass: 'bg-emerald-500 text-white ring-2 ring-white dark:ring-slate-900',
    dotPlainClass: 'bg-emerald-500 text-white',
    pillClass:
      'bg-emerald-100 text-emerald-800 border-emerald-300 dark:bg-emerald-950/70 dark:text-emerald-300 dark:border-emerald-800',
    tooltip: 'Klasifikasi FSN: Fast Moving (F) — Produk perputaran cepat',
  },
  REGULAR: {
    code: 'REGULAR',
    letter: 'R',
    label: 'Regular',
    shortLabel: 'Regular',
    dotClass: 'bg-indigo-500 text-white ring-2 ring-white dark:ring-slate-900',
    dotPlainClass: 'bg-indigo-500 text-white',
    pillClass:
      'bg-indigo-100 text-indigo-800 border-indigo-300 dark:bg-indigo-950/70 dark:text-indigo-300 dark:border-indigo-800',
    tooltip: 'Klasifikasi FSN: Regular (R) — Produk reguler standar',
  },
  SLOW_MOVING: {
    code: 'SLOW_MOVING',
    letter: 'S',
    label: 'Slow Moving',
    shortLabel: 'Slow',
    dotClass: 'bg-amber-400 text-slate-950 ring-2 ring-white dark:ring-slate-900',
    dotPlainClass: 'bg-amber-400 text-slate-950',
    pillClass:
      'bg-amber-100 text-amber-900 border-amber-300 dark:bg-amber-950/70 dark:text-amber-300 dark:border-amber-800',
    tooltip: 'Klasifikasi FSN: Slow Moving (S) — Produk perputaran lambat',
  },
  DEAD_STOCK: {
    code: 'DEAD_STOCK',
    letter: 'D',
    label: 'Dead Stock',
    shortLabel: 'Dead',
    dotClass: 'bg-rose-600 text-white ring-2 ring-white dark:ring-slate-900',
    dotPlainClass: 'bg-rose-600 text-white',
    pillClass:
      'bg-rose-100 text-rose-800 border-rose-300 dark:bg-rose-950/70 dark:text-rose-300 dark:border-rose-800',
    tooltip: 'Klasifikasi FSN: Dead Stock (D) — Di luar diskon karyawan reguler',
  },
  NEW_ARRIVAL: {
    code: 'NEW_ARRIVAL',
    letter: 'N',
    label: 'New Arrival',
    shortLabel: 'New',
    dotClass: 'bg-sky-500 text-white ring-2 ring-white dark:ring-slate-900',
    dotPlainClass: 'bg-sky-500 text-white',
    pillClass:
      'bg-sky-100 text-sky-800 border-sky-300 dark:bg-sky-950/70 dark:text-sky-300 dark:border-sky-800',
    tooltip: 'Klasifikasi Produk: New Arrival (N) — Produk baru rilis',
  },
  LIMITED_EDITION: {
    code: 'LIMITED_EDITION',
    letter: 'L',
    label: 'Limited / Seasonal',
    shortLabel: 'Limited',
    dotClass: 'bg-violet-600 text-white ring-2 ring-white dark:ring-slate-900',
    dotPlainClass: 'bg-violet-600 text-white',
    pillClass:
      'bg-violet-100 text-violet-800 border-violet-300 dark:bg-violet-950/70 dark:text-violet-300 dark:border-violet-800',
    tooltip: 'Klasifikasi Produk: Limited / Seasonal (L) — Edisi terbatas / musiman',
  },
};

export function resolveFsnMeta(source: FsnProductSource): FsnBadgeMeta | null {
  const raw =
    typeof source === 'string'
      ? source
      : source?.stock_classification ||
        source?.product_tag ||
        source?.product_classification ||
        source?.classification ||
        source?.fsn_class ||
        source?.fsn_status ||
        source?.fsn ||
        '';

  const norm = raw.trim().toUpperCase().replace(/[\s/-]+/g, '_');
  if (!norm) return null;

  if (norm === 'F' || norm === 'FAST' || norm === 'FAST_MOVING' || norm.includes('FAST')) {
    return FSN_META_MAP.FAST_MOVING;
  }
  if (norm === 'R' || norm === 'REG' || norm === 'REGULAR' || norm === 'NORMAL') {
    return FSN_META_MAP.REGULAR;
  }
  if (norm === 'S' || norm === 'SLOW' || norm === 'SLOW_MOVING' || norm.includes('SLOW')) {
    return FSN_META_MAP.SLOW_MOVING;
  }
  if (
    norm === 'D' ||
    norm === 'DEAD' ||
    norm === 'DEAD_STOCK' ||
    norm === 'CLEARANCE' ||
    norm === 'NON_MOVING' ||
    norm.includes('DEAD') ||
    norm.includes('CLEAR')
  ) {
    return FSN_META_MAP.DEAD_STOCK;
  }
  if (norm === 'N' || norm === 'NEW' || norm === 'NEW_ARRIVAL' || norm.includes('NEW')) {
    return FSN_META_MAP.NEW_ARRIVAL;
  }
  if (
    norm === 'L' ||
    norm === 'LIMITED' ||
    norm === 'SEASONAL' ||
    norm === 'LIMITED_EDITION' ||
    norm.includes('LIMITED') ||
    norm.includes('SEASON')
  ) {
    return FSN_META_MAP.LIMITED_EDITION;
  }

  return {
    code: norm,
    letter: norm.slice(0, 1),
    label: raw.trim(),
    shortLabel: raw.trim(),
    dotClass: 'bg-slate-600 text-white ring-2 ring-white dark:ring-slate-900',
    dotPlainClass: 'bg-slate-600 text-white',
    pillClass:
      'bg-slate-100 text-slate-700 border-slate-300 dark:bg-slate-800 dark:text-slate-300 dark:border-slate-700',
    tooltip: `Klasifikasi Produk: ${raw.trim()}`,
  };
}

/**
 * Badge bulat warna FSN untuk pojok kiri atas thumbnail/kartu produk.
 */
export function FsnCornerBadge({
  source,
  size = 'md',
  className = '',
}: {
  source: FsnProductSource;
  size?: 'sm' | 'md';
  className?: string;
}) {
  const meta = resolveFsnMeta(source);
  if (!meta) return null;

  const sizeCls = size === 'sm' ? 'h-4 w-4 text-[9px]' : 'h-5 w-5 text-[10px]';

  return (
    <span
      title={meta.tooltip}
      aria-label={meta.tooltip}
      className={`pointer-events-auto inline-flex items-center justify-center rounded-full font-black leading-none shadow-sm select-none ${sizeCls} ${meta.dotClass} ${className}`}
    >
      {meta.letter}
    </span>
  );
}

/**
 * Badge inline untuk baris Keranjang Belanja:
 * Default showLabel=false -> hanya bulatan warna + 1 huruf (F/R/S/D/N/L) tanpa teks agar aman jika terlihat customer.
 */
export function FsnInlineBadge({
  source,
  showLabel = false,
  short = true,
  className = '',
}: {
  source: FsnProductSource;
  showLabel?: boolean;
  short?: boolean;
  className?: string;
}) {
  const meta = resolveFsnMeta(source);
  if (!meta) return null;

  if (!showLabel) {
    return (
      <span
        title={meta.tooltip}
        aria-label={meta.tooltip}
        className={`inline-flex h-4 w-4 items-center justify-center rounded-full text-[9px] font-black leading-none shadow-xs shrink-0 select-none ${meta.dotPlainClass} ${className}`}
      >
        {meta.letter}
      </span>
    );
  }

  return (
    <span
      title={meta.tooltip}
      className={`inline-flex items-center gap-1 rounded-full border px-1.5 py-0.5 text-[9px] font-extrabold leading-none shrink-0 ${meta.pillClass} ${className}`}
    >
      <span
        className={`inline-flex h-3 w-3 items-center justify-center rounded-full text-[8px] font-black leading-none ${meta.dotPlainClass}`}
      >
        {meta.letter}
      </span>
      <span>{short ? meta.shortLabel : meta.label}</span>
    </span>
  );
}

/**
 * Legenda ringkas warna FSN 1 baris di katalog & pencarian produk.
 */
export function FsnLegendStrip({ compact = false }: { compact?: boolean }) {
  const keys = ['FAST_MOVING', 'REGULAR', 'SLOW_MOVING', 'DEAD_STOCK', 'NEW_ARRIVAL', 'LIMITED_EDITION'] as const;
  return (
    <div
      className={`flex flex-wrap items-center gap-x-2.5 gap-y-1 text-[10px] text-slate-500 dark:text-slate-400 ${
        compact ? '' : 'px-1'
      }`}
    >
      <span className="font-bold uppercase tracking-wider text-slate-400">FSN:</span>
      {keys.map((k) => {
        const m = FSN_META_MAP[k];
        return (
          <span key={k} title={m.tooltip} className="inline-flex items-center gap-1 font-medium">
            <span
              className={`inline-flex h-3.5 w-3.5 items-center justify-center rounded-full text-[8px] font-black leading-none ${m.dotPlainClass}`}
            >
              {m.letter}
            </span>
            <span>{compact ? m.shortLabel : m.label}</span>
          </span>
        );
      })}
    </div>
  );
}