import type { ReactNode } from 'react';
import { AppIcon, type AppIconName } from './AppIcon';
import { CrudButton } from './CrudActions';

export interface FilterToolbarProps {
  searchValue?: string;
  onSearchChange?: (val: string) => void;
  searchPlaceholder?: string;
  /** Dropdown filter atau kontrol tambahan di sisi kiri/tengah */
  children?: ReactNode;
  /** Tombol aksi sisi kanan */
  actions?: ReactNode;
  /** Tampilkan tombol Reset Filter bila aktif */
  hasActiveFilter?: boolean;
  onResetFilter?: () => void;
  className?: string;
}

/**
 * Bilah filter & pencarian seragam untuk tab laporan, daftar dokumen SCM, dan daftar master.
 */
export function FilterToolbar({
  searchValue,
  onSearchChange,
  searchPlaceholder = 'Cari cepat...',
  children,
  actions,
  hasActiveFilter = false,
  onResetFilter,
  className = '',
}: FilterToolbarProps) {
  return (
    <div
      className={`rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-3 shadow-sm flex flex-wrap items-center justify-between gap-2.5 ${className}`.trim()}
    >
      <div className="flex flex-wrap items-center gap-2 flex-1 min-w-0">
        {onSearchChange && (
          <div className="relative min-w-[190px] flex-1 sm:flex-none sm:w-60">
            <AppIcon
              name="search"
              size="sm"
              className="text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none"
            />
            <input
              type="text"
              value={searchValue ?? ''}
              onChange={(e) => onSearchChange(e.target.value)}
              placeholder={searchPlaceholder}
              className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 pl-8 pr-3 py-1.5 text-xs text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-indigo-500"
            />
          </div>
        )}
        {children}
        {hasActiveFilter && onResetFilter && (
          <CrudButton variant="dangerSoft" size="sm" icon="reset" onClick={onResetFilter}>
            Reset Filter
          </CrudButton>
        )}
      </div>
      {actions && <div className="flex flex-wrap items-center gap-2 shrink-0">{actions}</div>}
    </div>
  );
}

export interface EmptyStateProps {
  icon?: AppIconName;
  title?: string;
  description?: string;
  action?: ReactNode;
  compact?: boolean;
}

/**
 * Tampilan data kosong seragam untuk DataGridTable, kartu ringkasan, dan panel detail.
 */
export function EmptyState({
  icon = 'empty',
  title = 'Tidak ada data yang cocok.',
  description,
  action,
  compact = false,
}: EmptyStateProps) {
  return (
    <div
      className={`flex flex-col items-center justify-center text-center ${
        compact ? 'py-6 px-3 gap-1.5' : 'py-10 px-4 gap-2'
      }`}
    >
      <div className="p-2.5 rounded-2xl bg-slate-100 dark:bg-slate-800/80 text-slate-400 dark:text-slate-500">
        <AppIcon name={icon} size={compact ? 'md' : 'lg'} />
      </div>
      <div className="text-xs font-semibold text-slate-500 dark:text-slate-400">{title}</div>
      {description && (
        <p className="text-[11px] text-slate-400 dark:text-slate-500 max-w-sm">{description}</p>
      )}
      {action && <div className="mt-1">{action}</div>}
    </div>
  );
}
