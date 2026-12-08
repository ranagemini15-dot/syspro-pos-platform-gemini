import type { ButtonHTMLAttributes, ReactNode } from 'react';
import { AppIcon, type AppIconName, type AppIconSize } from './AppIcon';

export type CrudButtonVariant =
  | 'primary'
  | 'secondary'
  | 'indigoSoft'
  | 'success'
  | 'warning'
  | 'warningSoft'
  | 'danger'
  | 'dangerSoft'
  | 'ghost';

export type CrudButtonSize = 'xs' | 'sm' | 'md';

const VARIANT_CLASS: Record<CrudButtonVariant, string> = {
  primary:
    'bg-indigo-600 hover:bg-indigo-700 text-white border border-transparent shadow-xs',
  secondary:
    'bg-white dark:bg-slate-800 hover:bg-slate-50 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 border border-slate-200 dark:border-slate-700',
  indigoSoft:
    'bg-indigo-50/90 dark:bg-indigo-950/60 hover:bg-indigo-100 dark:hover:bg-indigo-900/60 text-indigo-700 dark:text-indigo-300 border border-indigo-200 dark:border-indigo-800',
  success:
    'bg-emerald-600 hover:bg-emerald-700 text-white border border-transparent shadow-xs',
  warning:
    'bg-amber-500 hover:bg-amber-600 text-white border border-transparent shadow-xs',
  warningSoft:
    'bg-amber-50 dark:bg-amber-950/40 hover:bg-amber-100 dark:hover:bg-amber-900/50 text-amber-800 dark:text-amber-300 border border-amber-200 dark:border-amber-800',
  danger:
    'bg-rose-600 hover:bg-rose-700 text-white border border-transparent shadow-xs',
  dangerSoft:
    'bg-rose-50 dark:bg-rose-950/40 hover:bg-rose-100 dark:hover:bg-rose-900/50 text-rose-700 dark:text-rose-300 border border-rose-200 dark:border-rose-800',
  ghost:
    'bg-transparent hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-600 dark:text-slate-300 border border-transparent',
};

const SIZE_CLASS: Record<CrudButtonSize, string> = {
  xs: 'px-2 py-1 text-[11px] rounded-lg gap-1',
  sm: 'px-3 py-1.5 text-xs rounded-xl gap-1.5',
  md: 'px-4 py-2 text-xs rounded-xl gap-1.5',
};

const ICON_SIZE_BY_BTN: Record<CrudButtonSize, AppIconSize> = {
  xs: 'xs',
  sm: 'sm',
  md: 'sm',
};

export interface CrudButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: CrudButtonVariant;
  size?: CrudButtonSize;
  icon?: AppIconName;
  loading?: boolean;
  loadingText?: string;
  shortcut?: string;
  children?: ReactNode;
}

/**
 * Tombol CRUD standar SYSPro POS (Tambah, Simpan, Edit, Hapus, Batal, Cetak, Refresh, dll.).
 */
export function CrudButton({
  variant = 'secondary',
  size = 'sm',
  icon,
  loading = false,
  loadingText,
  shortcut,
  disabled,
  type = 'button',
  className = '',
  children,
  ...rest
}: CrudButtonProps) {
  const iconSize = ICON_SIZE_BY_BTN[size];
  return (
    <button
      type={type}
      disabled={disabled || loading}
      className={`inline-flex items-center justify-center font-bold transition cursor-pointer disabled:opacity-45 disabled:cursor-not-allowed whitespace-nowrap ${VARIANT_CLASS[variant]} ${SIZE_CLASS[size]} ${className}`.trim()}
      {...rest}
    >
      {loading ? (
        <AppIcon name="loading" size={iconSize} spin />
      ) : icon ? (
        <AppIcon name={icon} size={iconSize} />
      ) : null}
      <span>{loading && loadingText ? loadingText : children}</span>
      {shortcut && !loading && (
        <span className="hidden sm:inline opacity-75 font-semibold text-[10px]">({shortcut})</span>
      )}
    </button>
  );
}

export type ActionIconTone = 'neutral' | 'indigo' | 'amber' | 'emerald' | 'rose' | 'sky';

const ACTION_ICON_TONE: Record<ActionIconTone, string> = {
  neutral: 'text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800',
  indigo: 'text-indigo-700 dark:text-indigo-400 hover:bg-indigo-100 dark:hover:bg-indigo-950/70',
  amber: 'text-amber-700 dark:text-amber-400 hover:bg-amber-100 dark:hover:bg-amber-950/70',
  emerald: 'text-emerald-700 dark:text-emerald-400 hover:bg-emerald-100 dark:hover:bg-emerald-950/70',
  rose: 'text-rose-700 dark:text-rose-400 hover:bg-rose-100 dark:hover:bg-rose-950/70',
  sky: 'text-sky-700 dark:text-sky-400 hover:bg-sky-100 dark:hover:bg-sky-950/70',
};

export interface ActionIconButtonProps {
  icon: AppIconName;
  title: string;
  label?: string;
  tone?: ActionIconTone;
  disabled?: boolean;
  onClick: () => void;
}

/**
 * Tombol aksi ringan untuk kolom Aksi di dalam DataGridTable.
 */
export function ActionIconButton({
  icon,
  title,
  label,
  tone = 'neutral',
  disabled = false,
  onClick,
}: ActionIconButtonProps) {
  return (
    <button
      type="button"
      title={title}
      aria-label={title}
      disabled={disabled}
      onClick={(e) => {
        e.stopPropagation();
        onClick();
      }}
      className={`inline-flex items-center gap-1 rounded-lg transition cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed ${
        label ? 'px-2 py-1 text-[10.5px] font-bold border border-slate-200/80 dark:border-slate-700/80' : 'p-1.5'
      } ${ACTION_ICON_TONE[tone]}`}
    >
      <AppIcon name={icon} size="sm" />
      {label && <span>{label}</span>}
    </button>
  );
}

export interface RowActionGroupProps {
  /** Aksi tambahan khusus domain (mis. Cetak Barcode, Reset PIN) diletakkan paling kiri */
  extra?: ReactNode;
  onView?: () => void;
  viewTitle?: string;
  onPrint?: () => void;
  printTitle?: string;
  onDuplicate?: () => void;
  duplicateTitle?: string;
  onEdit?: () => void;
  editTitle?: string;
  onToggleActive?: () => void;
  isActive?: boolean;
  toggleTitle?: string;
  onDelete?: () => void;
  deleteTitle?: string;
  /** Tampilkan teks pendek di samping ikon (default false = icon-only rapi dengan tooltip) */
  labeled?: boolean;
}

/**
 * Standar kolom Aksi pada seluruh DataGridTable SYSPro POS.
 * Urutan baku: Extra -> Lihat -> Cetak -> Duplikat -> Edit -> Aktif/Nonaktif -> Hapus.
 * Otomatis memanggil e.stopPropagation() agar klik tombol tidak memicu onRowClick.
 */
export function RowActionGroup({
  extra,
  onView,
  viewTitle = 'Lihat Detail',
  onPrint,
  printTitle = 'Cetak Dokumen',
  onDuplicate,
  duplicateTitle = 'Duplikat',
  onEdit,
  editTitle = 'Edit Data',
  onToggleActive,
  isActive = true,
  toggleTitle,
  onDelete,
  deleteTitle = 'Hapus Data',
  labeled = false,
}: RowActionGroupProps) {
  return (
    <div
      className="inline-flex items-center justify-end gap-1"
      onClick={(e) => e.stopPropagation()}
    >
      {extra}
      {onView && (
        <ActionIconButton
          icon="view"
          title={viewTitle}
          label={labeled ? 'Detail' : undefined}
          tone="sky"
          onClick={onView}
        />
      )}
      {onPrint && (
        <ActionIconButton
          icon="print"
          title={printTitle}
          label={labeled ? 'Cetak' : undefined}
          tone="amber"
          onClick={onPrint}
        />
      )}
      {onDuplicate && (
        <ActionIconButton
          icon="duplicate"
          title={duplicateTitle}
          label={labeled ? 'Duplikat' : undefined}
          tone="indigo"
          onClick={onDuplicate}
        />
      )}
      {onEdit && (
        <ActionIconButton
          icon="edit"
          title={editTitle}
          label={labeled ? 'Edit' : undefined}
          tone="indigo"
          onClick={onEdit}
        />
      )}
      {onToggleActive && (
        <ActionIconButton
          icon={isActive ? 'active' : 'inactive'}
          title={toggleTitle ?? (isActive ? 'Nonaktifkan' : 'Aktifkan')}
          label={labeled ? (isActive ? 'Aktif' : 'Nonaktif') : undefined}
          tone={isActive ? 'emerald' : 'neutral'}
          onClick={onToggleActive}
        />
      )}
      {onDelete && (
        <ActionIconButton
          icon="delete"
          title={deleteTitle}
          label={labeled ? 'Hapus' : undefined}
          tone="rose"
          onClick={onDelete}
        />
      )}
    </div>
  );
}
