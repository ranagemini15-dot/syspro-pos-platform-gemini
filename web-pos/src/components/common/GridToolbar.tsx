import { AppIcon } from '../ui/AppIcon';
import { CrudButton } from '../ui/CrudActions';
import { ExportButtons } from './ExportButtons';

interface GridToolbarProps {
  searchQuery?: string;
  onSearchChange?: (q: string) => void;
  searchPlaceholder?: string;
  showInlineFilter?: boolean;
  onToggleFilter?: () => void;
  onAdd?: () => void;
  onEdit?: () => void;
  onDelete?: () => void;
  onRefresh?: () => void;
  onExport?: () => void;
  onExportExcel?: () => void;
  onExportPdf?: () => void;
  exportDisabled?: boolean;
  onPrint?: () => void;
  onHelp?: () => void;
  canEdit?: boolean;
  canDelete?: boolean;
  loading?: boolean;
  rightSlot?: React.ReactNode;
}

export function GridToolbar({
  searchQuery,
  onSearchChange,
  searchPlaceholder = 'Cari cepat...',
  showInlineFilter,
  onToggleFilter,
  onAdd,
  onEdit,
  onDelete,
  onRefresh,
  onExport,
  onExportExcel,
  onExportPdf,
  exportDisabled = false,
  onPrint,
  onHelp,
  canEdit = true,
  canDelete = true,
  loading = false,
  rightSlot,
}: GridToolbarProps) {
  return (
    <div className="flex flex-wrap items-center justify-between gap-2.5 rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-3 shadow-sm">
      <div className="flex flex-wrap items-center gap-1.5">
        {onAdd && (
          <CrudButton variant="primary" icon="add" shortcut="F2" onClick={onAdd}>
            Tambah
          </CrudButton>
        )}
        {onEdit && (
          <CrudButton
            variant="warningSoft"
            icon="edit"
            shortcut="F3"
            disabled={!canEdit}
            onClick={onEdit}
          >
            Edit
          </CrudButton>
        )}
        {onDelete && (
          <CrudButton
            variant="dangerSoft"
            icon="delete"
            shortcut="F4"
            disabled={!canDelete}
            onClick={onDelete}
          >
            Hapus
          </CrudButton>
        )}
        {onRefresh && (
          <button
            type="button"
            onClick={onRefresh}
            className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 hover:bg-slate-50 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 px-2.5 py-1.5 text-xs font-semibold transition"
            title="Refresh"
          >
            <AppIcon name="refresh" size="sm" spin={loading} />
            <span className="hidden md:inline">Refresh</span>
          </button>
        )}
        {onToggleFilter && (
          <button
            type="button"
            onClick={onToggleFilter}
            className={`inline-flex items-center gap-1.5 rounded-xl border px-2.5 py-1.5 text-xs font-semibold transition ${
              showInlineFilter
                ? 'border-indigo-300 bg-indigo-50 text-indigo-700 dark:border-indigo-700 dark:bg-indigo-950/60 dark:text-indigo-300'
                : 'border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-200'
            }`}
          >
            <AppIcon name="filter" size="sm" />
            <span className="hidden md:inline">Filter</span>
          </button>
        )}
        {onExportExcel || onExportPdf ? (
          <ExportButtons
            onExportExcel={onExportExcel}
            onExportPdf={onExportPdf}
            disabled={exportDisabled}
          />
        ) : onExport ? (
          <CrudButton variant="secondary" icon="export" onClick={onExport}>
            <span className="hidden md:inline">Export</span>
          </CrudButton>
        ) : null}
        {onPrint && (
          <CrudButton variant="secondary" icon="print" onClick={onPrint}>
            <span className="hidden md:inline">Cetak</span>
          </CrudButton>
        )}
        {onHelp && (
          <button
            type="button"
            onClick={onHelp}
            title="Panduan Modul"
            aria-label="Panduan Modul"
            className="inline-flex items-center gap-1 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 hover:bg-slate-50 dark:hover:bg-slate-700 text-slate-600 dark:text-slate-300 px-2.5 py-1.5 text-xs font-semibold transition"
          >
            <AppIcon name="help" size="sm" />
          </button>
        )}
      </div>

      <div className="flex flex-wrap items-center gap-2 w-full sm:w-auto">
        {onSearchChange && (
          <div className="relative flex-1 sm:flex-none">
            <AppIcon
              name="search"
              size="sm"
              className="text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none"
            />
            <input
              type="text"
              value={searchQuery ?? ''}
              onChange={(e) => onSearchChange(e.target.value)}
              placeholder={searchPlaceholder}
              className="w-full sm:w-56 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 pl-8 pr-3 py-1.5 text-xs text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-indigo-500"
            />
          </div>
        )}
        {rightSlot}
      </div>
    </div>
  );
}
