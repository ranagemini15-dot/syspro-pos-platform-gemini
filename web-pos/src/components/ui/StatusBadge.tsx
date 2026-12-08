import type { ReactNode } from 'react';
import { AppIcon, type AppIconName } from './AppIcon';

export type BadgeTone =
  | 'neutral'
  | 'emerald'
  | 'indigo'
  | 'sky'
  | 'amber'
  | 'rose'
  | 'violet';

const TONE_CLASS: Record<BadgeTone, string> = {
  neutral:
    'bg-slate-100 text-slate-700 border-slate-200 dark:bg-slate-800 dark:text-slate-300 dark:border-slate-700',
  emerald:
    'bg-emerald-100/90 text-emerald-800 border-emerald-200 dark:bg-emerald-950/70 dark:text-emerald-300 dark:border-emerald-800',
  indigo:
    'bg-indigo-100/90 text-indigo-800 border-indigo-200 dark:bg-indigo-950/70 dark:text-indigo-300 dark:border-indigo-800',
  sky: 'bg-sky-100/90 text-sky-800 border-sky-200 dark:bg-sky-950/70 dark:text-sky-300 dark:border-sky-800',
  amber:
    'bg-amber-100/90 text-amber-800 border-amber-200 dark:bg-amber-950/70 dark:text-amber-300 dark:border-amber-800',
  rose: 'bg-rose-100/90 text-rose-800 border-rose-200 dark:bg-rose-950/70 dark:text-rose-300 dark:border-rose-800',
  violet:
    'bg-purple-100/90 text-purple-800 border-purple-200 dark:bg-purple-950/70 dark:text-purple-300 dark:border-purple-800',
};

const DOT_CLASS: Record<BadgeTone, string> = {
  neutral: 'bg-slate-400',
  emerald: 'bg-emerald-500',
  indigo: 'bg-indigo-500',
  sky: 'bg-sky-500',
  amber: 'bg-amber-500',
  rose: 'bg-rose-500',
  violet: 'bg-purple-500',
};

const AUTO_STATUS_MAP: Record<string, { label: string; tone: BadgeTone }> = {
  // Active / Inactive
  Y: { label: 'Aktif', tone: 'emerald' },
  N: { label: 'Non-Aktif', tone: 'neutral' },
  ACTIVE: { label: 'Aktif', tone: 'emerald' },
  AKTIF: { label: 'Aktif', tone: 'emerald' },
  INACTIVE: { label: 'Non-Aktif', tone: 'neutral' },
  NONAKTIF: { label: 'Non-Aktif', tone: 'neutral' },
  'NON-AKTIF': { label: 'Non-Aktif', tone: 'neutral' },

  // POS / Event / SCM Document Lifecycle
  DRAFT: { label: 'Draft', tone: 'neutral' },
  OPEN: { label: 'Terbuka', tone: 'sky' },
  COUNTING: { label: 'Sedang Dihitung', tone: 'sky' },
  SUBMITTED: { label: 'Diajukan / Review', tone: 'amber' },
  PENDING: { label: 'Menunggu', tone: 'amber' },
  WAITING_VERIFICATION: { label: 'Menunggu Verifikasi', tone: 'amber' },
  APPROVED: { label: 'Disetujui', tone: 'sky' },
  CONFIRMED: { label: 'Dikonfirmasi', tone: 'sky' },
  SUPPLIER_CONFIRMED: { label: 'Disetujui Supplier', tone: 'sky' },
  IN_TRANSIT: { label: 'Dalam Pengiriman', tone: 'sky' },
  SHIPPED: { label: 'Dikirim', tone: 'sky' },
  PARTIAL: { label: 'Parsial', tone: 'indigo' },
  PARTIAL_FULFILLED: { label: 'Terpenuhi Sebagian', tone: 'amber' },
  PARTIAL_RECEIVED: { label: 'Diterima Sebagian', tone: 'amber' },
  FULFILLED: { label: 'Terpenuhi', tone: 'emerald' },
  DP_PAID: { label: 'DP Lunas', tone: 'indigo' },
  RECEIVED: { label: 'Diterima', tone: 'emerald' },
  POSTED: { label: 'Posted', tone: 'emerald' },
  COMPLETED: { label: 'Selesai', tone: 'emerald' },
  CLOSED: { label: 'Closed', tone: 'amber' },
  PAID: { label: 'Lunas', tone: 'emerald' },
  LUNAS: { label: 'Lunas', tone: 'emerald' },
  UNPAID: { label: 'Belum Bayar', tone: 'amber' },
  HOLD: { label: 'Hold', tone: 'amber' },
  VOID: { label: 'Void', tone: 'rose' },
  VOIDED: { label: 'Void', tone: 'rose' },
  CANCELLED: { label: 'Dibatalkan', tone: 'rose' },
  CANCELED: { label: 'Dibatalkan', tone: 'rose' },
  BATAL: { label: 'Batal', tone: 'rose' },
  REJECTED: { label: 'Ditolak', tone: 'rose' },

  // FSN Stock Classification
  FAST_MOVING: { label: 'Fast Moving', tone: 'emerald' },
  REGULAR: { label: 'Regular', tone: 'indigo' },
  SLOW_MOVING: { label: 'Slow Moving', tone: 'amber' },
  DEAD_STOCK: { label: 'Dead Stock', tone: 'rose' },
  NEW_ARRIVAL: { label: 'New Arrival', tone: 'sky' },
  LIMITED_EDITION: { label: 'Limited', tone: 'violet' },

  // PIC Types
  KARYAWAN: { label: 'Karyawan (HRIS)', tone: 'emerald' },
  MITRA_EKSTERNAL: { label: 'Mitra Eksternal', tone: 'amber' },
  TOUR_LEADER: { label: 'Tour Leader', tone: 'sky' },
  OUTSOURCE_EO: { label: 'Outsource / EO', tone: 'violet' },
};

export interface StatusBadgeProps {
  /** Kode status otomatis (mis. 'Y', 'PAID', 'FAST_MOVING', 'DRAFT') */
  status?: string | boolean | null;
  /** Override teks tampilan */
  label?: ReactNode;
  /** Override palet warna */
  tone?: BadgeTone;
  /** Tampilkan titik indikator warna */
  dot?: boolean;
  /** Ikon semantik opsional di sisi kiri atau kanan */
  icon?: AppIconName;
  trailingIcon?: AppIconName;
  title?: string;
  onClick?: () => void;
  className?: string;
}

/**
 * Pill badge status seragam untuk seluruh tabel, header form, dan kartu ringkasan SYSPro POS.
 */
export function StatusBadge({
  status,
  label,
  tone,
  dot = false,
  icon,
  trailingIcon,
  title,
  onClick,
  className = '',
}: StatusBadgeProps) {
  const key =
    typeof status === 'boolean'
      ? status
        ? 'ACTIVE'
        : 'INACTIVE'
      : String(status ?? '')
          .trim()
          .toUpperCase();

  const resolved = AUTO_STATUS_MAP[key];
  const finalTone: BadgeTone = tone ?? resolved?.tone ?? 'neutral';
  const finalLabel = label ?? resolved?.label ?? (key || '-');

  const classes = `inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[10.5px] font-bold leading-tight whitespace-nowrap ${TONE_CLASS[finalTone]} ${
    onClick ? 'cursor-pointer hover:brightness-95 transition' : ''
  } ${className}`.trim();

  const content = (
    <>
      {dot && <span className={`h-1.5 w-1.5 rounded-full shrink-0 ${DOT_CLASS[finalTone]}`} />}
      {icon && <AppIcon name={icon} size="xs" />}
      <span>{finalLabel}</span>
      {trailingIcon && <AppIcon name={trailingIcon} size="xs" className="opacity-80" />}
    </>
  );

  if (onClick) {
    return (
      <button
        type="button"
        title={title}
        onClick={(e) => {
          e.stopPropagation();
          onClick();
        }}
        className={classes}
      >
        {content}
      </button>
    );
  }

  return (
    <span title={title} className={classes}>
      {content}
    </span>
  );
}
