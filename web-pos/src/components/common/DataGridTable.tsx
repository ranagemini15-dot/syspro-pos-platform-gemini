import { Fragment, useEffect, useMemo, useRef, useState } from 'react';
import { AppIcon } from '../ui/AppIcon';
import { EmptyState } from '../ui/FilterToolbar';
import { DataGridHeader } from './DataGridHeader';
import { ExportButtons } from './ExportButtons';
import { LoadingSpinner } from './LoadingSpinner';
import { type DataGridColumn, type SortDirection } from '../../hooks/useDataGrid';
import { useIsPhone } from '../../hooks/useMediaQuery';
import {
  exportDataGridToExcel,
  exportDataGridToPDF,
  type ExportSummaryItem,
} from '../../lib/exportUtils';

interface DataGridTableProps<T> {
  rows: T[];
  columns: DataGridColumn<T>[];
  getRowId: (row: T) => string | number;
  loading?: boolean;
  emptyText?: string;
  sortKey?: string;
  sortDir?: SortDirection;
  onSort?: (key: string) => void;
  showInlineFilter?: boolean;
  columnFilters?: Record<string, string>;
  onColumnFilterChange?: (key: string, val: string) => void;
  selectable?: boolean;
  selectedIds?: Set<string | number>;
  onToggleSelectRow?: (id: string | number) => void;
  onToggleSelectAll?: () => void;
  activeRowId?: string | number | null;
  onRowClick?: (row: T) => void;
  onRowDoubleClick?: (row: T) => void;
  renderSubRow?: (row: T) => React.ReactNode;
  expandedIds?: Set<string | number>;
  onToggleExpandRow?: (id: string | number) => void;
  maxHeight?: number;
  fullPage?: boolean;
  fillHeight?: boolean;
  rowHeight?: number;
  hasMore?: boolean;
  onLoadMore?: () => void;
  exportTitle?: string;
  exportSubtitle?: string;
  exportFileName?: string;
  exportRows?: T[];
  exportSummaries?: ExportSummaryItem[];
  hideFooterExport?: boolean;
  /** Kerapatan padding sel: 'comfortable' (default) atau 'compact' (cocok untuk modal/sub-tabel) */
  density?: 'comfortable' | 'compact';
}

const moneyFmt = new Intl.NumberFormat('id-ID', { maximumFractionDigits: 0 });

/**
 * High-performance enterprise DataGridTable per README §7 + Mobile Card View:
 * - Phone (< 768px): responsive touch card list (readable without horizontal squinting)
 * - Tablet & Desktop (>= 768px): virtualized table with inline column filter, sort & resize
 */
export function DataGridTable<T>({
  rows,
  columns,
  getRowId,
  loading = false,
  emptyText = 'Tidak ada data yang cocok.',
  sortKey = '',
  sortDir = 'asc',
  onSort = () => {},
  showInlineFilter = true,
  columnFilters = {},
  onColumnFilterChange,
  selectable = false,
  selectedIds,
  onToggleSelectRow,
  onToggleSelectAll,
  activeRowId = null,
  onRowClick,
  onRowDoubleClick,
  renderSubRow,
  expandedIds,
  onToggleExpandRow,
  maxHeight = 520,
  fullPage = false,
  fillHeight = false,
  rowHeight = 42,
  hasMore = false,
  onLoadMore,
  exportTitle = 'Export Data',
  exportSubtitle,
  exportFileName,
  exportRows,
  exportSummaries,
  hideFooterExport = false,
  density = 'comfortable',
}: DataGridTableProps<T>) {
  const cellPad = density === 'compact' ? 'px-2 py-1.5' : 'px-2.5 py-2';
  const isPhone = useIsPhone();
  const [columnWidths, setColumnWidths] = useState<Record<string, number>>({});
  const [scrollTop, setScrollTop] = useState(0);
  const [mobileQuickSearch, setMobileQuickSearch] = useState('');
  const containerRef = useRef<HTMLDivElement | null>(null);
  const loadMoreSentinelRef = useRef<HTMLDivElement | null>(null);

  // Automatic infinite lazy-load via IntersectionObserver (works in both fullPage and fillHeight modes)
  useEffect(() => {
    if ((!fullPage && !fillHeight) || !hasMore || !onLoadMore) return;
    const sentinel = loadMoreSentinelRef.current;
    if (!sentinel || typeof IntersectionObserver === 'undefined') return;
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((entry) => entry.isIntersecting)) {
          onLoadMore();
        }
      },
      {
        root: fillHeight ? containerRef.current : null,
        rootMargin: '280px 0px',
      },
    );
    observer.observe(sentinel);
    return () => observer.disconnect();
  }, [fullPage, fillHeight, hasMore, onLoadMore, rows.length]);

  const expandable = Boolean(renderSubRow && onToggleExpandRow);

  const effectiveRows = useMemo(() => {
    if (!isPhone || !mobileQuickSearch.trim() || onColumnFilterChange) return rows;
    const q = mobileQuickSearch.trim().toLowerCase();
    return rows.filter((row) =>
      columns.some((col) => {
        const raw = col.accessor ? col.accessor(row) : (row as Record<string, unknown>)[col.key];
        return raw != null && String(raw).toLowerCase().includes(q);
      }),
    );
  }, [isPhone, mobileQuickSearch, onColumnFilterChange, rows, columns]);

  const useVirtual = !fullPage && !fillHeight && !isPhone && !expandable && effectiveRows.length > 80;

  const { startIdx, endIdx, topSpacer, bottomSpacer } = useMemo(() => {
    if (!useVirtual) {
      return { startIdx: 0, endIdx: effectiveRows.length, topSpacer: 0, bottomSpacer: 0 };
    }
    const overscan = 10;
    const visibleCount = Math.ceil(maxHeight / rowHeight);
    const start = Math.max(0, Math.floor(scrollTop / rowHeight) - overscan);
    const end = Math.min(effectiveRows.length, start + visibleCount + overscan * 2);
    return {
      startIdx: start,
      endIdx: end,
      topSpacer: start * rowHeight,
      bottomSpacer: Math.max(0, (effectiveRows.length - end) * rowHeight),
    };
  }, [useVirtual, effectiveRows.length, scrollTop, maxHeight, rowHeight]);

  const renderedRows = useVirtual ? effectiveRows.slice(startIdx, endIdx) : effectiveRows;
  const colSpan = columns.length + (selectable ? 1 : 0) + (expandable ? 1 : 0);

  const handleScroll = (e: React.UIEvent<HTMLDivElement>) => {
    const el = e.currentTarget;
    setScrollTop(el.scrollTop);
    if (hasMore && onLoadMore && el.scrollHeight - el.scrollTop - el.clientHeight < 240) {
      onLoadMore();
    }
  };

  const renderCellValue = (col: DataGridColumn<T>, row: T, realIdx: number) => {
    const raw = col.accessor ? col.accessor(row) : (row as Record<string, unknown>)[col.key];
    if (col.render) return col.render(row, realIdx);
    if (col.isMoney && typeof raw === 'number') return `Rp ${moneyFmt.format(raw)}`;
    if (raw == null || raw === '') return '-';
    return String(raw);
  };

  return (
    <div
      className={`w-full min-w-0 rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 shadow-sm overflow-hidden ${
        fillHeight ? 'flex-1 min-h-0 flex flex-col' : ''
      }`}
    >
      {/* Standalone Mobile Quick Filter when no external GridToolbar filter is attached */}
      {isPhone && showInlineFilter && !onColumnFilterChange && rows.length > 3 && (
        <div className="p-2.5 border-b border-slate-100 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/40">
          <div className="relative">
            <AppIcon name="search" size="sm" className="text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={mobileQuickSearch}
              onChange={(e) => setMobileQuickSearch(e.target.value)}
              placeholder="Saring cepat baris..."
              className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 pl-8 pr-3 py-1.5 text-xs focus:outline-none focus:ring-2 focus:ring-indigo-500"
            />
          </div>
        </div>
      )}

      {isPhone ? (
        /* PHONE CARD VIEW (< 768px) */
        <div
          ref={containerRef}
          onScroll={fullPage && !fillHeight ? undefined : handleScroll}
          style={fullPage || fillHeight ? undefined : { maxHeight: `${maxHeight}px` }}
          className={
            fillHeight
              ? 'flex-1 min-h-0 overflow-y-auto no-scrollbar divide-y divide-slate-100 dark:divide-slate-800'
              : fullPage
                ? 'divide-y divide-slate-100 dark:divide-slate-800'
                : 'overflow-y-auto no-scrollbar divide-y divide-slate-100 dark:divide-slate-800'
          }
        >
          {loading && effectiveRows.length === 0 ? (
            <LoadingSpinner label="Memuat baris data..." />
          ) : effectiveRows.length === 0 ? (
            <EmptyState title={emptyText} compact={density === 'compact'} />
          ) : (
            effectiveRows.map((row, idx) => {
              const id = getRowId(row);
              const isActive = activeRowId !== null && activeRowId === id;
              const isSelected = Boolean(selectedIds?.has(id));
              const isExpanded = Boolean(expandedIds?.has(id));
              const dataCols = columns.filter((c) => !c.key.startsWith('_'));
              const actionCols = columns.filter((c) => c.key.startsWith('_'));
              const hasLeadingThumb =
                dataCols.length > 1 &&
                (dataCols[0].key === 'image_url' || dataCols[0].key === 'foto' || dataCols[0].key === 'avatar');
              const thumbCol = hasLeadingThumb ? dataCols[0] : null;
              const nameIdx = dataCols.findIndex((c) => c.key.includes('nama') || c.key.includes('name'));
              const primaryCol = hasLeadingThumb
                ? (nameIdx > 0 ? dataCols[nameIdx] : dataCols[1])
                : dataCols[0];
              const detailCols = dataCols.filter((c) => c !== thumbCol && c !== primaryCol);

              return (
                <div
                  key={String(id)}
                  onClick={() => onRowClick?.(row)}
                  onDoubleClick={() => onRowDoubleClick?.(row)}
                  className={`p-3.5 text-xs space-y-2 transition ${onRowClick ? 'cursor-pointer' : ''} ${
                    isActive
                      ? 'bg-indigo-50/90 dark:bg-indigo-950/60'
                      : isSelected
                        ? 'bg-indigo-50/40 dark:bg-indigo-950/30'
                        : 'hover:bg-slate-50/70 dark:hover:bg-slate-800/50'
                  }`}
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="flex items-center gap-2.5 min-w-0">
                      {selectable && (
                        <input
                          type="checkbox"
                          checked={isSelected}
                          onClick={(e) => e.stopPropagation()}
                          onChange={() => onToggleSelectRow?.(id)}
                          className="h-4 w-4 rounded border-slate-300 dark:border-slate-600 text-indigo-600 shrink-0"
                        />
                      )}
                      {expandable && (
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            onToggleExpandRow?.(id);
                          }}
                          className="p-1 rounded bg-slate-100 dark:bg-slate-800 shrink-0"
                        >
                          <AppIcon name={isExpanded ? 'chevronDown' : 'chevronRight'} size="sm" />
                        </button>
                      )}
                      {thumbCol && <div className="shrink-0">{renderCellValue(thumbCol, row, idx)}</div>}
                      <div className="font-bold text-slate-900 dark:text-white min-w-0">
                        {primaryCol ? renderCellValue(primaryCol, row, idx) : `#${idx + 1}`}
                      </div>
                    </div>
                  </div>

                  {detailCols.length > 0 && (
                    <div className="grid grid-cols-2 gap-x-3 gap-y-1.5 pt-1 text-[11px]">
                      {detailCols.map((col) => (
                        <div key={`${String(id)}-${col.key}`} className="min-w-0">
                          <div className="text-[10px] uppercase tracking-wider text-slate-400 dark:text-slate-500 truncate">
                            {col.header}
                          </div>
                          <div className="font-medium text-slate-700 dark:text-slate-200 break-words tabular-nums">
                            {renderCellValue(col, row, idx)}
                          </div>
                        </div>
                      ))}
                    </div>
                  )}

                  {actionCols.length > 0 && (
                    <div
                      className="flex flex-wrap items-center justify-end gap-1.5 pt-2 border-t border-slate-100 dark:border-slate-800"
                      onClick={(e) => e.stopPropagation()}
                    >
                      {actionCols.map((col) => (
                        <Fragment key={`${String(id)}-${col.key}`}>{renderCellValue(col, row, idx)}</Fragment>
                      ))}
                    </div>
                  )}

                  {expandable && isExpanded && renderSubRow && (
                    <div className="pt-2 border-t border-slate-200 dark:border-slate-800">{renderSubRow(row)}</div>
                  )}
                </div>
              );
            })
          )}
        </div>
      ) : (
        /* TABLET & DESKTOP TABLE VIEW (>= 768px) */
        <div
          ref={containerRef}
          onScroll={fullPage && !fillHeight ? undefined : handleScroll}
          style={fullPage || fillHeight ? undefined : { maxHeight: `${maxHeight}px` }}
          className={
            fillHeight
              ? 'flex-1 min-h-0 w-full overflow-auto no-scrollbar'
              : fullPage
                ? 'w-full overflow-x-auto no-scrollbar'
                : 'w-full overflow-auto no-scrollbar'
          }
        >
          <table className="w-full text-xs border-collapse">
            <DataGridHeader
              columns={columns}
              columnWidths={columnWidths}
              onResizeColumn={(k, w) =>
                setColumnWidths((prev) => {
                  if (w <= 0) {
                    const next = { ...prev };
                    delete next[k];
                    return next;
                  }
                  return { ...prev, [k]: w };
                })
              }
              sortKey={sortKey}
              sortDir={sortDir}
              onSort={onSort}
              selectable={selectable}
              allSelected={Boolean(
                selectable && effectiveRows.length > 0 && selectedIds && selectedIds.size === effectiveRows.length,
              )}
              onToggleSelectAll={onToggleSelectAll}
              expandable={expandable}
              showInlineFilter={showInlineFilter}
              columnFilters={columnFilters}
              onColumnFilterChange={onColumnFilterChange}
            />

            <tbody className="divide-y divide-slate-100 dark:divide-slate-800 text-slate-700 dark:text-slate-200">
              {loading && effectiveRows.length === 0 ? (
                <tr>
                  <td colSpan={colSpan}>
                    <LoadingSpinner label="Memuat baris data..." />
                  </td>
                </tr>
              ) : effectiveRows.length === 0 ? (
                <tr>
                  <td colSpan={colSpan}>
                    <EmptyState title={emptyText} compact={density === 'compact'} />
                  </td>
                </tr>
              ) : (
                <>
                  {topSpacer > 0 && (
                    <tr aria-hidden="true">
                      <td colSpan={colSpan} style={{ height: `${topSpacer}px`, padding: 0 }} />
                    </tr>
                  )}
                  {renderedRows.map((row, idx) => {
                    const id = getRowId(row);
                    const isActive = activeRowId !== null && activeRowId === id;
                    const isSelected = Boolean(selectedIds?.has(id));
                    const isExpanded = Boolean(expandedIds?.has(id));
                    const realIdx = startIdx + idx;

                    return (
                      <Fragment key={String(id)}>
                        <tr
                          onClick={() => onRowClick?.(row)}
                          onDoubleClick={() => onRowDoubleClick?.(row)}
                          className={`transition ${onRowClick ? 'cursor-pointer' : ''} ${
                            isActive
                              ? 'bg-indigo-50/90 dark:bg-indigo-950/60'
                              : isSelected
                                ? 'bg-indigo-50/40 dark:bg-indigo-950/30'
                                : 'hover:bg-slate-50 dark:hover:bg-slate-800/70'
                          }`}
                        >
                          {expandable && (
                            <td className="px-1.5 py-2 text-center whitespace-nowrap">
                              <button
                                type="button"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  onToggleExpandRow?.(id);
                                }}
                                className="p-1 rounded hover:bg-slate-200 dark:hover:bg-slate-700"
                              >
                                <AppIcon name={isExpanded ? 'chevronDown' : 'chevronRight'} size="sm" />
                              </button>
                            </td>
                          )}
                          {selectable && (
                            <td className="px-2 py-2 text-center whitespace-nowrap" onClick={(e) => e.stopPropagation()}>
                              <input
                                type="checkbox"
                                checked={isSelected}
                                onChange={() => onToggleSelectRow?.(id)}
                                className="rounded border-slate-300 dark:border-slate-600 text-indigo-600 focus:ring-indigo-500"
                              />
                            </td>
                          )}
                          {columns.map((col) => {
                            const alignCls =
                              col.align === 'right' || col.isMoney
                                ? 'text-right tabular-nums whitespace-nowrap'
                                : col.align === 'center'
                                  ? 'text-center'
                                  : 'text-left break-words';
                            return (
                              <td key={`${String(id)}-${col.key}`} className={`${cellPad} ${alignCls}`}>
                                {renderCellValue(col, row, realIdx)}
                              </td>
                            );
                          })}
                        </tr>
                        {expandable && isExpanded && renderSubRow && (
                          <tr className="bg-slate-50/80 dark:bg-slate-950/50">
                            <td colSpan={colSpan} className="p-3">
                              {renderSubRow(row)}
                            </td>
                          </tr>
                        )}
                      </Fragment>
                    );
                  })}
                  {bottomSpacer > 0 && (
                    <tr aria-hidden="true">
                      <td colSpan={colSpan} style={{ height: `${bottomSpacer}px`, padding: 0 }} />
                    </tr>
                  )}
                </>
              )}
            </tbody>
          </table>
          {/* Sentinel otomatis di dalam scroll container saat fillHeight */}
          {fillHeight && hasMore && onLoadMore && (
            <div ref={loadMoreSentinelRef} className="h-2 w-full" aria-hidden="true" />
          )}
        </div>
      )}

      {/* Sentinel otomatis untuk infinite lazy-load saat full-page window scroll */}
      {fullPage && !fillHeight && hasMore && onLoadMore && (
        <div ref={loadMoreSentinelRef} className="h-1 w-full" aria-hidden="true" />
      )}

      {/* Footer status, built-in reusable Excel/PDF export & lazy-load trigger */}
      <div className="shrink-0 flex flex-wrap items-center justify-between gap-2 px-4 py-2 border-t border-slate-100 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/40 text-[11px] text-slate-500 dark:text-slate-400">
        <span>
          Menampilkan <strong className="text-slate-700 dark:text-slate-200">{effectiveRows.length}</strong>
          {exportRows && exportRows.length > effectiveRows.length ? (
            <>
              {' '}
              dari <strong className="text-slate-700 dark:text-slate-200">{exportRows.length}</strong>
            </>
          ) : null}{' '}
          baris
          {selectedIds && selectedIds.size > 0 ? ` · ${selectedIds.size} dipilih` : ''}
        </span>
        <div className="flex items-center gap-3">
          {!hideFooterExport && (
            <ExportButtons
              size="xs"
              disabled={(exportRows ?? effectiveRows).length === 0}
              onExportExcel={() => {
                const source = exportRows ?? effectiveRows;
                const target =
                  selectedIds && selectedIds.size > 0
                    ? source.filter((r) => selectedIds.has(getRowId(r)))
                    : source;
                exportDataGridToExcel(target, columns, {
                  title: exportTitle,
                  subtitle: exportSubtitle,
                  fileName: exportFileName,
                  summaries: exportSummaries,
                });
              }}
              onExportPdf={() => {
                const source = exportRows ?? effectiveRows;
                const target =
                  selectedIds && selectedIds.size > 0
                    ? source.filter((r) => selectedIds.has(getRowId(r)))
                    : source;
                exportDataGridToPDF(target, columns, {
                  title: exportTitle,
                  subtitle: exportSubtitle,
                  fileName: exportFileName,
                  summaries: exportSummaries,
                });
              }}
            />
          )}
          {hasMore && onLoadMore && (
            <button
              type="button"
              onClick={onLoadMore}
              className="font-semibold text-indigo-600 dark:text-indigo-400 hover:underline"
            >
              Muat lebih banyak...
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
