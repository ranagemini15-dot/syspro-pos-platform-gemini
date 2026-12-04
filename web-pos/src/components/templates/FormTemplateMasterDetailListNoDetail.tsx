import { useState } from 'react';
import { DataGridTable } from '../common/DataGridTable';
import { GridToolbar } from '../common/GridToolbar';
import { ModuleHelpModal, type HelpStep } from '../common/ModuleHelpModal';
import { type DataGridColumn, useDataGrid } from '../../hooks/useDataGrid';
import { useFormShortcuts } from '../../hooks/useFormShortcuts';
import { exportDataGridToExcel, exportDataGridToPDF } from '../../lib/exportUtils';

interface FormTemplateMasterDetailListNoDetailProps<T> {
  title: string;
  subtitle?: string;
  rows: T[];
  columns: DataGridColumn<T>[];
  getRowId: (row: T) => string | number;
  loading?: boolean;
  filterSlot?: React.ReactNode;
  summarySlot?: React.ReactNode;
  onRefresh?: () => void;
  onExport?: () => void;
  onPrint?: (selectedRows: T[]) => void;
  onRowClick?: (row: T) => void;
  helpSummary?: string;
  helpSteps?: HelpStep[];
}

/**
 * Template 3 per README §7 — FormTemplateMasterDetailListNoDetail:
 * Unified single-list monitoring / recap template combining master + relational attributes
 * in one compact grid with multi-select, inline column filter, and instant print summary.
 */
export function FormTemplateMasterDetailListNoDetail<T>({
  title,
  subtitle,
  rows,
  columns,
  getRowId,
  loading = false,
  filterSlot,
  summarySlot,
  onRefresh,
  onExport,
  onPrint,
  onRowClick,
  helpSummary,
  helpSteps,
}: FormTemplateMasterDetailListNoDetailProps<T>) {
  const [showInlineFilter, setShowInlineFilter] = useState(true);
  const [helpOpen, setHelpOpen] = useState(false);

  const grid = useDataGrid({ rows, columns, getRowId, pageSize: 100 });

  useFormShortcuts({
    onCancel: grid.clearSelection,
  });

  const handlePrint = () => {
    if (!onPrint) return;
    const picked =
      grid.selectedIds.size > 0
        ? grid.sortedRows.filter((r) => grid.selectedIds.has(getRowId(r)))
        : grid.sortedRows;
    onPrint(picked);
  };

  return (
    <div className="flex flex-col gap-3 h-[calc(100dvh-9rem)] md:h-[calc(100dvh-8.25rem)] min-w-0 overflow-hidden">
      <div className="shrink-0">
        <h1 className="text-xl font-extrabold text-slate-900 dark:text-white">{title}</h1>
        {subtitle && <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">{subtitle}</p>}
      </div>

      {filterSlot && <div className="shrink-0">{filterSlot}</div>}
      {summarySlot && <div className="shrink-0">{summarySlot}</div>}

      <div className="shrink-0">
        <GridToolbar
        searchQuery={grid.globalQuery}
        onSearchChange={grid.setGlobalQuery}
        showInlineFilter={showInlineFilter}
        onToggleFilter={() => setShowInlineFilter((v) => !v)}
        onRefresh={onRefresh}
        onExportExcel={() => {
          if (onExport) {
            onExport();
            return;
          }
          const picked =
            grid.selectedIds.size > 0
              ? grid.sortedRows.filter((r) => grid.selectedIds.has(getRowId(r)))
              : grid.sortedRows;
          exportDataGridToExcel(picked, columns, { title, subtitle });
        }}
        onExportPdf={() => {
          const picked =
            grid.selectedIds.size > 0
              ? grid.sortedRows.filter((r) => grid.selectedIds.has(getRowId(r)))
              : grid.sortedRows;
          exportDataGridToPDF(picked, columns, { title, subtitle });
        }}
        exportDisabled={grid.sortedRows.length === 0}
        onPrint={onPrint ? handlePrint : undefined}
        onHelp={helpSummary ? () => setHelpOpen(true) : undefined}
        loading={loading}
      />
      </div>

      <DataGridTable
        rows={grid.visibleRows}
        exportRows={grid.sortedRows}
        columns={columns}
        getRowId={getRowId}
        loading={loading}
        sortKey={grid.sortKey}
        sortDir={grid.sortDir}
        onSort={grid.toggleSort}
        showInlineFilter={showInlineFilter}
        columnFilters={grid.columnFilters}
        onColumnFilterChange={grid.setColumnFilter}
        selectable
        selectedIds={grid.selectedIds}
        onToggleSelectRow={grid.toggleSelectRow}
        onToggleSelectAll={grid.toggleSelectAll}
        onRowClick={onRowClick}
        hasMore={grid.hasMore}
        onLoadMore={grid.loadMore}
        fillHeight
        exportTitle={title}
        exportSubtitle={subtitle}
        hideFooterExport
      />

      {helpSummary && (
        <ModuleHelpModal
          open={helpOpen}
          moduleTitle={title}
          summary={helpSummary}
          steps={helpSteps}
          onClose={() => setHelpOpen(false)}
        />
      )}
    </div>
  );
}
