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
  const startResize = (e: React.MouseEvent, key: string, fallbackWidth: number) => {
    if (!onResizeColumn) return;
    e.preventDefault();
    e.stopPropagation();
    const measuredWidth = (e.currentTarget.parentElement as HTMLElement | null)?.offsetWidth ?? fallbackWidth;
    const startX = e.clientX;
    document.body.style.cursor = 'col-resize';
    document.body.style.userSelect = 'none';
    const onMove = (ev: MouseEvent) => {
      const next = Math.max(56, Math.round(measuredWidth + (ev.clientX - startX)));
      onResizeColumn(key, next);
    };
    const onUp = () => {
      window.removeEventListener('mousemove', onMove);
      window.removeEventListener('mouseup', onUp);
      document.body.style.cursor = '';
      document.body.style.userSelect = '';
    };
    window.addEventListener('mousemove', onMove);
    window.addEventListener('mouseup', onUp);
  };

  return (
    <thead className="sticky top-0 z-10 bg-slate-50 dark:bg-slate-800/95 text-slate-600 dark:text-slate-300 border-b border-slate-200 dark:border-slate-700">
      <tr>
        {expandable && <th className="w-8 px-1.5 py-2" />}
        {selectable && (
          <th className="w-9 px-2 py-2 text-center">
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
              style={{
                width: w ? `${w}px` : undefined,
                minWidth: col.minWidth ? `${col.minWidth}px` : undefined,
              }}
              className="relative select-none px-2.5 py-2 text-[11px] font-bold uppercase tracking-wider whitespace-nowrap"
            >
              <button
                type="button"
                disabled={!sortable}
                onClick={() => sortable && onSort(col.key)}
                className={`w-full min-w-0 inline-flex items-center gap-1 ${alignCls} ${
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
                  onMouseDown={(e) => startResize(e, col.key, w ?? 120)}
                  onDoubleClick={(e) => {
                    e.stopPropagation();
                    onResizeColumn(col.key, 0);
                  }}
                  title="Geser untuk ubah lebar kolom • Klik 2x untuk auto-fit"
                  className="absolute right-0 top-1 bottom-1 w-1.5 cursor-col-resize hover:bg-indigo-500/60 rounded transition-colors"
                />
              )}
            </th>
          );
        })}
      </tr>

      {/* Inline Column Filter Row at top of grid per README §7 */}
      {showInlineFilter && onColumnFilterChange && (
        <tr className="bg-slate-100/90 dark:bg-slate-900/90 border-t border-slate-200 dark:border-slate-700">
          {expandable && <th className="px-1.5 py-1.5" />}
          {selectable && <th className="px-1.5 py-1.5" />}
          {columns.map((col) => (
            <th key={`flt-${col.key}`} className="px-1.5 py-1.5 font-normal">
              {col.filterable === false ? null : (
                <input
                  type="text"
                  size={1}
                  value={columnFilters[col.key] ?? ''}
                  onChange={(e) => onColumnFilterChange(col.key, e.target.value)}
                  placeholder={`Filter ${col.header}...`}
                  className="w-full min-w-0 rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 px-1.5 py-1 text-[11px] text-slate-800 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:ring-1 focus:ring-indigo-500"
                />
              )}
            </th>
          ))}
        </tr>
      )}
    </thead>
  );
}
