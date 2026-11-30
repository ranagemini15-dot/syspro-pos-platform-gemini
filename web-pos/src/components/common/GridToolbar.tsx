import { Download, Edit3, Filter, HelpCircle, Plus, Printer, RefreshCw, Search, Trash2 } from 'lucide-react';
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
          <button
            type="button"
            onClick={onAdd}
            className="inline-flex items-center gap-1.5 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white px-3 py-1.5 text-xs font-bold shadow-xs"
          >
            <Plus className="h-3.5 w-3.5" />
            Tambah (F2)
          </button>
        )}
        {onEdit && (
          <button
            type="button"
            disabled={!canEdit}
            onClick={onEdit}
            className="inline-flex items-center gap-1.5 rounded-xl border border-amber-200 dark:border-amber-800 bg-amber-50 dark:bg-amber-950/40 hover:bg-amber-100 dark:hover:bg-amber-900/50 text-amber-800 dark:text-amber-300 px-3 py-1.5 text-xs font-semibold disabled:opacity-40"
          >
            <Edit3 className="h-3.5 w-3.5" />
            Edit (F3)
          </button>
        )}
        {onDelete && (
          <button
            type="button"
            disabled={!canDelete}
            onClick={onDelete}
            className="inline-flex items-center gap-1.5 rounded-xl border border-rose-200 dark:border-rose-800 bg-rose-50 dark:bg-rose-950/40 hover:bg-rose-100 dark:hover:bg-rose-900/50 text-rose-700 dark:text-rose-300 px-3 py-1.5 text-xs font-semibold disabled:opacity-40"
          >
            <Trash2 className="h-3.5 w-3.5" />
            Hapus (F4)
          </button>
        )}
        {onRefresh && (
          <button
            type="button"
            onClick={onRefresh}
            className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 hover:bg-slate-50 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 px-2.5 py-1.5 text-xs font-semibold"
            title="Refresh"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
            <span className="hidden md:inline">Refresh</span>
          </button>
        )}
        {onToggleFilter && (
          <button
            type="button"
            onClick={onToggleFilter}
            className={`inline-flex items-center gap-1.5 rounded-xl border px-2.5 py-1.5 text-xs font-semibold ${
              showInlineFilter
                ? 'border-indigo-300 bg-indigo-50 text-indigo-700 dark:border-indigo-700 dark:bg-indigo-950/60 dark:text-indigo-300'
                : 'border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-200'
            }`}
          >
            <Filter className="h-3.5 w-3.5" />
            <span className="hidden md:inline">Filter</span>
          </button>
        )}
        {(onExportExcel || onExportPdf) ? (
          <ExportButtons
            onExportExcel={onExportExcel}
            onExportPdf={onExportPdf}
            disabled={exportDisabled}
          />
        ) : onExport ? (
          <button
            type="button"
            onClick={onExport}
            className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 hover:bg-slate-50 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 px-2.5 py-1.5 text-xs font-semibold"
          >
            <Download className="h-3.5 w-3.5" />
            <span className="hidden md:inline">Export</span>
          </button>
        ) : null}
        {onPrint && (
          <button
            type="button"
            onClick={onPrint}
            className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 hover:bg-slate-50 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 px-2.5 py-1.5 text-xs font-semibold"
          >
            <Printer className="h-3.5 w-3.5" />
            <span className="hidden md:inline">Cetak</span>
          </button>
        )}
        {onHelp && (
          <button
            type="button"
            onClick={onHelp}
            title="Panduan Modul"
            className="inline-flex items-center gap-1 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 hover:bg-slate-50 dark:hover:bg-slate-700 text-slate-600 dark:text-slate-300 px-2.5 py-1.5 text-xs font-semibold"
          >
            <HelpCircle className="h-3.5 w-3.5" />
          </button>
        )}
      </div>

      <div className="flex flex-wrap items-center gap-2 w-full sm:w-auto">
        {onSearchChange && (
          <div className="relative flex-1 sm:flex-none">
            <Search className="h-3.5 w-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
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
