import { ArrowDown, ArrowUp, ArrowUpDown } from 'lucide-react';
import type { DataGridColumn, SortDirection } from '../../hooks/useDataGrid';

interface DataGridHeaderProps<T> {
  columns: DataGridColumn<T>[];
  columnWidths: Record<string, number>;
  onResizeColumn?: (key: string, width: number) => void;
  sortKey: string;
  sortDir: SortDirection;
  onSort: (key: string) => void;
  selectable?: boolean;
  allSelected?: boolean;
  onToggleSelectAll?: () => void;
  expandable?: boolean;
  showInlineFilter?: boolean;
  columnFilters?: Record<string, string>;
  onColumnFilterChange?: (key: string, val: string) => void;
}

export function DataGridHeader<T>({
  columns,
  columnWidths,
  onResizeColumn,
  sortKey,
  sortDir,
  onSort,
  selectable = false,
  allSelected = false,
  onToggleSelectAll,
  expandable = false,
  showInlineFilter = true,
  columnFilters = {},
  onColumnFilterChange,
}: DataGridHeaderProps<T>) {
  const startResize = (e: React.MouseEvent, key: string, currentWidth: number) => {
    if (!onResizeColumn) return;
    e.preventDefault();
    e.stopPropagation();
    const startX = e.clientX;
    const onMove = (ev: MouseEvent) => {
      const next = Math.max(70, currentWidth + (ev.clientX - startX));
      onResizeColumn(key, next);
    };
    const onUp = () => {
      window.removeEventListener('mousemove', onMove);
      window.removeEventListener('mouseup', onUp);
    };
    window.addEventListener('mousemove', onMove);
    window.addEventListener('mouseup', onUp);
  };

  return (
    <thead className="sticky top-0 z-10 bg-slate-50 dark:bg-slate-800/95 text-slate-600 dark:text-slate-300 border-b border-slate-200 dark:border-slate-700">
      <tr>
        {expandable && <th className="w-9 px-2 py-2.5" />}
        {selectable && (
          <th className="w-10 px-3 py-2.5 text-center">
            <input
              type="checkbox"
              checked={allSelected}
              onChange={onToggleSelectAll}
              className="rounded border-slate-300 dark:border-slate-600 text-indigo-600 focus:ring-indigo-500"
            />
          </th>
        )}
        {columns.map((col) => {
          const w = columnWidths[col.key] ?? col.width;
          const alignCls =
            col.align === 'right' || col.isMoney
              ? 'text-right justify-end'
              : col.align === 'center'
                ? 'text-center justify-center'
                : 'text-left justify-start';
          const isSorted = sortKey === col.key;
          const sortable = col.sortable !== false;

          return (
            <th
              key={col.key}
              style={{ width: w ? `${w}px` : undefined, minWidth: col.minWidth ? `${col.minWidth}px` : '90px' }}
              className="relative select-none px-3 py-2.5 text-[11px] font-bold uppercase tracking-wider whitespace-nowrap"
            >
              <button
                type="button"
                disabled={!sortable}
                onClick={() => sortable && onSort(col.key)}
                className={`w-full inline-flex items-center gap-1 ${alignCls} ${
                  sortable ? 'hover:text-indigo-600 dark:hover:text-indigo-400 cursor-pointer' : 'cursor-default'
                }`}
              >
                <span className="truncate">{col.header}</span>
                {sortable &&
                  (isSorted ? (
                    sortDir === 'asc' ? (
                      <ArrowUp className="h-3 w-3 shrink-0 text-indigo-600 dark:text-indigo-400" />
                    ) : (
                      <ArrowDown className="h-3 w-3 shrink-0 text-indigo-600 dark:text-indigo-400" />
                    )
                  ) : (
                    <ArrowUpDown className="h-3 w-3 shrink-0 opacity-35" />
                  ))}
              </button>
              {onResizeColumn && (
                <span
                  onMouseDown={(e) => startResize(e, col.key, w ?? 140)}
                  className="absolute right-0 top-1 bottom-1 w-1 cursor-col-resize hover:bg-indigo-400/70 rounded"
                />
              )}
            </th>
          );
        })}
      </tr>

      {/* Inline Column Filter Row at top of grid per README §7 */}
      {showInlineFilter && onColumnFilterChange && (
        <tr className="bg-slate-100/90 dark:bg-slate-900/90 border-t border-slate-200 dark:border-slate-700">
          {expandable && <th className="px-2 py-1.5" />}
          {selectable && <th className="px-2 py-1.5" />}
          {columns.map((col) => (
            <th key={`flt-${col.key}`} className="px-2 py-1.5 font-normal">
              {col.filterable === false ? null : (
                <input
                  type="text"
                  value={columnFilters[col.key] ?? ''}
                  onChange={(e) => onColumnFilterChange(col.key, e.target.value)}
                  placeholder={`Filter ${col.header}...`}
                  className="w-full rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 px-2 py-1 text-[11px] text-slate-800 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:ring-1 focus:ring-indigo-500"
                />
              )}
            </th>
          ))}
        </tr>
      )}
    </thead>
  );
}
