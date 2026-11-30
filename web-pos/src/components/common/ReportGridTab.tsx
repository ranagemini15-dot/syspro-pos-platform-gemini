import { BarChart3, Printer } from 'lucide-react';
import { DataGridTable } from './DataGridTable';
import { ExportButtons } from './ExportButtons';
import { type DataGridColumn, useDataGrid } from '../../hooks/useDataGrid';
import { exportDataGridToExcel, exportDataGridToPDF } from '../../lib/exportUtils';

export interface ReportSummaryCard {
  label: string;
  value: string;
  tone?: 'default' | 'emerald' | 'indigo' | 'amber';
}

interface ReportGridTabProps<T> {
  title: string;
  subtitle?: string;
  summaries?: ReportSummaryCard[];
  rows: T[];
  columns: DataGridColumn<T>[];
  getRowId: (row: T) => string | number;
  loading?: boolean;
  onExportCsv?: () => void;
  onPrint?: () => void;
}

export function ReportGridTab<T>({
  title,
  subtitle,
  summaries = [],
  rows,
  columns,
  getRowId,
  loading = false,
  onExportCsv,
  onPrint,
}: ReportGridTabProps<T>) {
  const grid = useDataGrid({ rows, columns, getRowId, pageSize: 100 });

  const handleExcel = () => {
    if (onExportCsv) {
      onExportCsv();
      return;
    }
    exportDataGridToExcel(grid.sortedRows, columns, { title, subtitle, summaries });
  };

  const handlePdf = () => {
    exportDataGridToPDF(grid.sortedRows, columns, { title, subtitle, summaries });
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100 flex items-center gap-2">
            <BarChart3 className="h-4 w-4 text-indigo-600 dark:text-indigo-400" />
            {title}
          </h3>
          {subtitle && <p className="text-xs text-slate-500 dark:text-slate-400">{subtitle}</p>}
        </div>
        <div className="flex items-center gap-2">
          <ExportButtons
            onExportExcel={handleExcel}
            onExportPdf={handlePdf}
            disabled={grid.sortedRows.length === 0}
          />
          {onPrint && (
            <button
              type="button"
              onClick={onPrint}
              className="inline-flex items-center gap-1.5 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white px-3 py-1.5 text-xs font-bold"
            >
              <Printer className="h-3.5 w-3.5" />
              Cetak Rekap
            </button>
          )}
        </div>
      </div>

      {summaries.length > 0 && (
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
          {summaries.map((s) => (
            <div
              key={s.label}
              className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 px-4 py-3 shadow-xs"
            >
              <div className="text-[11px] font-semibold uppercase text-slate-500 dark:text-slate-400">{s.label}</div>
              <div className="mt-1 text-base font-extrabold text-slate-900 dark:text-slate-100 tabular-nums">{s.value}</div>
            </div>
          ))}
        </div>
      )}

      <DataGridTable
        rows={grid.visibleRows}
        exportRows={grid.sortedRows}
        columns={columns}
        getRowId={getRowId}
        loading={loading}
        sortKey={grid.sortKey}
        sortDir={grid.sortDir}
        onSort={grid.toggleSort}
        showInlineFilter
        columnFilters={grid.columnFilters}
        onColumnFilterChange={grid.setColumnFilter}
        hasMore={grid.hasMore}
        onLoadMore={grid.loadMore}
        hideFooterExport
      />
    </div>
  );
}
