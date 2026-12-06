import { useState } from 'react';
import { DataGridTable } from '../common/DataGridTable';
import { editModeFormCardClass } from '../common/EditModeBanner';
import { FormActionBar } from '../common/FormActionBar';
import { FormActionSidebar, type SidebarActionItem, type SidebarAuditItem } from '../common/FormActionSidebar';
import { FormSubTabs, type FormSubTabItem } from '../common/FormSubTabs';
import { GridToolbar } from '../common/GridToolbar';
import { ModuleHelpModal, type HelpStep } from '../common/ModuleHelpModal';
import { type DataGridColumn, useDataGrid } from '../../hooks/useDataGrid';
import { useFormShortcuts } from '../../hooks/useFormShortcuts';
import { exportDataGridToExcel, exportDataGridToPDF } from '../../lib/exportUtils';

interface FormTemplateMasterDetailProps<M> {
  title: string;
  subtitle?: string;
  masterRows: M[];
  masterColumns: DataGridColumn<M>[];
  getMasterRowId: (row: M) => string | number;
  loading?: boolean;
  selectedMaster: M | null;
  onSelectMaster: (row: M) => void;
  subTabs: FormSubTabItem[];
  activeSubTab: string;
  onChangeSubTab: (tabId: string) => void;
  renderSubTabContent: (tabId: string) => React.ReactNode;
  headerFilterSlot?: React.ReactNode;
  summarySlot?: React.ReactNode;
  sidebarStatus?: string;
  sidebarActions?: SidebarActionItem[];
  sidebarHistory?: SidebarAuditItem[];
  onAdd?: () => void;
  onEdit?: (row: M) => void;
  onDelete?: (row: M) => void;
  onRefresh?: () => void;
  onPrint?: () => void;
  onExport?: () => void;
  helpSummary?: string;
  helpSteps?: HelpStep[];
  mode?: 'browse' | 'edit';
  renderEditor?: () => React.ReactNode;
  onSave?: () => void;
  onCancel?: () => void;
  saving?: boolean;
}

/**
 * Template 2 per README §7 — FormTemplateMasterDetail:
 * Hierarchical Master-Detail transaction template with sub-tabs, right-side
 * FormActionSidebar, inline column filtering, virtual grid, and keyboard shortcuts.
 */
export function FormTemplateMasterDetail<M>({
  title,
  subtitle,
  masterRows,
  masterColumns,
  getMasterRowId,
  loading = false,
  selectedMaster,
  onSelectMaster,
  subTabs,
  activeSubTab,
  onChangeSubTab,
  renderSubTabContent,
  headerFilterSlot,
  summarySlot,
  sidebarStatus,
  sidebarActions,
  sidebarHistory,
  onAdd,
  onEdit,
  onDelete,
  onRefresh,
  onPrint,
  onExport,
  helpSummary,
  helpSteps,
  mode = 'browse',
  renderEditor,
  onSave,
  onCancel,
  saving = false,
}: FormTemplateMasterDetailProps<M>) {
  const [showInlineFilter, setShowInlineFilter] = useState(true);
  const [helpOpen, setHelpOpen] = useState(false);

  const grid = useDataGrid({
    rows: masterRows,
    columns: masterColumns,
    getRowId: getMasterRowId,
    pageSize: 50,
  });

  useFormShortcuts({
    onAdd: mode === 'browse' ? onAdd : undefined,
    onEdit: mode === 'browse' && selectedMaster && onEdit ? () => onEdit(selectedMaster) : undefined,
    onDelete: mode === 'browse' && selectedMaster && onDelete ? () => onDelete(selectedMaster) : undefined,
    onSave: mode === 'edit' ? onSave : undefined,
    onCancel: mode === 'edit' ? onCancel : undefined,
  });

  return (
    <div className="space-y-4">
      <div>
        <h1 className="text-xl font-extrabold text-slate-900 dark:text-white">{title}</h1>
        {subtitle && <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">{subtitle}</p>}
      </div>

      {mode === 'edit' && renderEditor ? (
        <div className="space-y-4">
          <FormActionBar
            title={`Editor ${title}`}
            statusLabel={sidebarStatus || 'MODE EDIT'}
            statusTone="warning"
            saveLabel="Simpan Perubahan (Ctrl+S)"
            saving={saving}
            onBack={onCancel}
            onCancel={onCancel}
            onSave={onSave}
            onPrint={onPrint}
          />
          <div className="flex flex-col lg:flex-row gap-4 items-start">
            <div className={editModeFormCardClass(true, 'flex-1 min-w-0 w-full')}>
              {renderEditor()}
            </div>
            {(sidebarActions?.length || sidebarHistory?.length) && (
              <FormActionSidebar status={sidebarStatus} actions={sidebarActions} history={sidebarHistory} />
            )}
          </div>
        </div>
      ) : (
        <div className="space-y-4">
          {headerFilterSlot}
          {summarySlot}

          <GridToolbar
            searchQuery={grid.globalQuery}
            onSearchChange={grid.setGlobalQuery}
            showInlineFilter={showInlineFilter}
            onToggleFilter={() => setShowInlineFilter((v) => !v)}
            onAdd={onAdd}
            onEdit={onEdit ? () => selectedMaster && onEdit(selectedMaster) : undefined}
            onDelete={onDelete ? () => selectedMaster && onDelete(selectedMaster) : undefined}
            canEdit={Boolean(selectedMaster)}
            canDelete={Boolean(selectedMaster)}
            onRefresh={onRefresh}
            onExportExcel={() => {
              if (onExport) {
                onExport();
                return;
              }
              exportDataGridToExcel(grid.sortedRows, masterColumns, { title, subtitle });
            }}
            onExportPdf={() => exportDataGridToPDF(grid.sortedRows, masterColumns, { title, subtitle })}
            exportDisabled={grid.sortedRows.length === 0}
            onPrint={onPrint}
            onHelp={helpSummary ? () => setHelpOpen(true) : undefined}
            loading={loading}
          />

          <div className="flex flex-col lg:flex-row gap-4 items-start">
            <div className="flex-1 min-w-0 w-full space-y-4">
              <DataGridTable
                rows={grid.visibleRows}
                exportRows={grid.sortedRows}
                columns={masterColumns}
                getRowId={getMasterRowId}
                loading={loading}
                sortKey={grid.sortKey}
                sortDir={grid.sortDir}
                onSort={grid.toggleSort}
                showInlineFilter={showInlineFilter}
                columnFilters={grid.columnFilters}
                onColumnFilterChange={grid.setColumnFilter}
                activeRowId={selectedMaster ? getMasterRowId(selectedMaster) : null}
                onRowClick={onSelectMaster}
                maxHeight={380}
                hasMore={grid.hasMore}
                onLoadMore={grid.loadMore}
                exportTitle={title}
                exportSubtitle={subtitle}
                hideFooterExport
              />

              {/* Multi Sub-Tab Detail Section */}
              <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 shadow-sm space-y-3">
                <FormSubTabs tabs={subTabs} activeId={activeSubTab} onChange={onChangeSubTab} />
                <div>{renderSubTabContent(activeSubTab)}</div>
              </div>
            </div>

            {(sidebarActions?.length || sidebarHistory?.length) && (
              <FormActionSidebar status={sidebarStatus} actions={sidebarActions} history={sidebarHistory} />
            )}
          </div>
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
