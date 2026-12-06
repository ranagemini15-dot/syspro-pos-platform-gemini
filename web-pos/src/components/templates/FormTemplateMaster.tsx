import { useState } from 'react';
import { DataGridTable } from '../common/DataGridTable';
import { editModeFormCardClass } from '../common/EditModeBanner';
import { FormActionBar } from '../common/FormActionBar';
import { GridToolbar } from '../common/GridToolbar';
import { GridTypeDropdown, type GridViewType } from '../common/GridTypeDropdown';
import { ModuleHelpModal, type HelpStep } from '../common/ModuleHelpModal';
import { type DataGridColumn, useDataGrid } from '../../hooks/useDataGrid';
import { useFormShortcuts } from '../../hooks/useFormShortcuts';
import { exportDataGridToExcel, exportDataGridToPDF } from '../../lib/exportUtils';

interface FormTemplateMasterProps<T> {
  title: string;
  subtitle?: string;
  rows: T[];
  columns: DataGridColumn<T>[];
  getRowId: (row: T) => string | number;
  loading?: boolean;
  mode: 'list' | 'form';
  formTitle?: string;
  isEditing?: boolean;
  saving?: boolean;
  activeRow?: T | null;
  onSelectRow?: (row: T) => void;
  onAdd?: () => void;
  onEdit?: (row: T) => void;
  onDelete?: (row: T) => void;
  onSave?: () => void;
  onCancel?: () => void;
  onRefresh?: () => void;
  onExport?: () => void;
  onPrint?: () => void;
  renderForm: () => React.ReactNode;
  renderReport?: () => React.ReactNode;
  helpSummary?: string;
  helpSteps?: HelpStep[];
  toolbarRightSlot?: React.ReactNode;
  feedbackBanner?: React.ReactNode;
  fullPageGrid?: boolean;
}

/**
 * Template 1 per README §7 — FormTemplateMaster:
 * Standard Master Data template with CRUD lifecycle, inline column filtering,
 * virtualized grid, CSV export, print trigger, and keyboard shortcuts (Ctrl+S, F2, F3, F4, Esc).
 */
export function FormTemplateMaster<T>({
  title,
  subtitle,
  rows,
  columns,
  getRowId,
  loading = false,
  mode,
  formTitle,
  isEditing,
  saving = false,
  activeRow = null,
  onSelectRow,
  onAdd,
  onEdit,
  onDelete,
  onSave,
  onCancel,
  onRefresh,
  onExport,
  onPrint,
  renderForm,
  renderReport,
  helpSummary,
  helpSteps,
  toolbarRightSlot,
  feedbackBanner,
  fullPageGrid = true,
}: FormTemplateMasterProps<T>) {
  const [showInlineFilter, setShowInlineFilter] = useState(true);
  const [viewType, setViewType] = useState<GridViewType>('standard');
  const [helpOpen, setHelpOpen] = useState(false);

  const grid = useDataGrid({ rows, columns, getRowId, pageSize: 50 });

  useFormShortcuts({
    onAdd: mode === 'list' ? onAdd : undefined,
    onEdit: mode === 'list' && activeRow && onEdit ? () => onEdit(activeRow) : undefined,
    onDelete: mode === 'list' && activeRow && onDelete ? () => onDelete(activeRow) : undefined,
    onSave: mode === 'form' ? onSave : undefined,
    onCancel: mode === 'form' ? onCancel : undefined,
  });

  const isStickyListMode = mode === 'list' && fullPageGrid && !(viewType === 'report' && renderReport);
  const resolvedIsEditing =
    typeof isEditing === 'boolean'
      ? isEditing
      : Boolean(formTitle && /^\s*(edit|ubah)/i.test(formTitle));

  return (
    <div
      className={
        isStickyListMode
          ? 'flex flex-col gap-3 h-[calc(100dvh-9rem)] md:h-[calc(100dvh-8.25rem)] min-w-0 overflow-hidden'
          : 'space-y-4 min-w-0'
      }
    >
      <div className="shrink-0 flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-extrabold text-slate-900 dark:text-white">{title}</h1>
          {subtitle && <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">{subtitle}</p>}
        </div>
        {mode === 'list' && renderReport && (
          <GridTypeDropdown value={viewType} onChange={setViewType} />
        )}
      </div>

      {feedbackBanner && <div className="shrink-0">{feedbackBanner}</div>}

      {mode === 'form' ? (
        <div className="space-y-4">
          <FormActionBar
            title={formTitle || `Form ${title}`}
            statusLabel={resolvedIsEditing ? 'MODE EDIT' : 'MODE TAMBAH'}
            statusTone={resolvedIsEditing ? 'warning' : 'success'}
            saveLabel={resolvedIsEditing ? 'Simpan Perubahan (Ctrl+S)' : 'Simpan Baru (Ctrl+S)'}
            saving={saving}
            onBack={onCancel}
            onCancel={onCancel}
            onSave={onSave}
            onPrint={onPrint}
          />
          <div className={editModeFormCardClass(resolvedIsEditing)}>
            {renderForm()}
          </div>
        </div>
      ) : viewType === 'report' && renderReport ? (
        renderReport()
      ) : (
        <div className={isStickyListMode ? 'flex-1 min-h-0 flex flex-col gap-3' : 'space-y-3'}>
          <div className="shrink-0">
            <GridToolbar
              searchQuery={grid.globalQuery}
              onSearchChange={grid.setGlobalQuery}
              showInlineFilter={showInlineFilter}
              onToggleFilter={() => setShowInlineFilter((v) => !v)}
              onAdd={onAdd}
              onEdit={onEdit ? () => activeRow && onEdit(activeRow) : undefined}
              onDelete={onDelete ? () => activeRow && onDelete(activeRow) : undefined}
              canEdit={Boolean(activeRow)}
              canDelete={Boolean(activeRow)}
              onRefresh={onRefresh}
              onExportExcel={() => {
                if (onExport) {
                  onExport();
                  return;
                }
                exportDataGridToExcel(grid.sortedRows, columns, { title, subtitle });
              }}
              onExportPdf={() => exportDataGridToPDF(grid.sortedRows, columns, { title, subtitle })}
              exportDisabled={grid.sortedRows.length === 0}
              onPrint={onPrint}
              onHelp={helpSummary ? () => setHelpOpen(true) : undefined}
              loading={loading}
              rightSlot={toolbarRightSlot}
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
            activeRowId={activeRow ? getRowId(activeRow) : null}
            onRowClick={onSelectRow}
            onRowDoubleClick={onEdit}
            hasMore={grid.hasMore}
            onLoadMore={grid.loadMore}
            exportTitle={title}
            exportSubtitle={subtitle}
            fillHeight={isStickyListMode}
            fullPage={!isStickyListMode && fullPageGrid}
            hideFooterExport
          />
        </div>
      )}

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
