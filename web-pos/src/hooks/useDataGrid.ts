import { useCallback, useMemo, useState } from 'react';

export type SortDirection = 'asc' | 'desc';

export interface DataGridColumn<T> {
  key: string;
  header: string;
  accessor?: (row: T) => unknown;
  exportAccessor?: (row: T) => unknown;
  excludeFromExport?: boolean;
  align?: 'left' | 'center' | 'right';
  width?: number;
  minWidth?: number;
  sortable?: boolean;
  filterable?: boolean;
  isMoney?: boolean;
  render?: (row: T, index: number) => React.ReactNode;
}

export interface UseDataGridOptions<T> {
  rows: T[];
  columns: DataGridColumn<T>[];
  getRowId: (row: T) => string | number;
  initialSortKey?: string;
  initialSortDir?: SortDirection;
  pageSize?: number;
}

/**
 * Standardized data grid state hook per README §7:
 * manages sorting, inline per-column filtering, multi-row selection,
 * and lazy-loading incremental pagination.
 */
export function useDataGrid<T>({
  rows,
  columns,
  getRowId,
  initialSortKey = '',
  initialSortDir = 'asc',
  pageSize = 50,
}: UseDataGridOptions<T>) {
  const [sortKey, setSortKey] = useState(initialSortKey);
  const [sortDir, setSortDir] = useState<SortDirection>(initialSortDir);
  const [columnFilters, setColumnFilters] = useState<Record<string, string>>({});
  const [globalQuery, setGlobalQuery] = useState('');
  const [selectedIds, setSelectedIds] = useState<Set<string | number>>(new Set());
  const [expandedIds, setExpandedIds] = useState<Set<string | number>>(new Set());
  const [visibleLimit, setVisibleLimit] = useState(pageSize);

  const getCellValue = useCallback(
    (row: T, key: string): unknown => {
      const col = columns.find((c) => c.key === key);
      if (col?.accessor) return col.accessor(row);
      return (row as Record<string, unknown>)[key];
    },
    [columns],
  );

  const filteredRows = useMemo(() => {
    const activeFilters = Object.entries(columnFilters).filter(([, v]) => v.trim() !== '');
    const gq = globalQuery.trim().toLowerCase();

    return rows.filter((row) => {
      if (gq) {
        const hit = columns.some((col) => {
          const val = getCellValue(row, col.key);
          return val != null && String(val).toLowerCase().includes(gq);
        });
        if (!hit) return false;
      }
      for (const [key, filterVal] of activeFilters) {
        const raw = getCellValue(row, key);
        const text = raw == null ? '' : String(raw).toLowerCase();
        if (!text.includes(filterVal.trim().toLowerCase())) {
          return false;
        }
      }
      return true;
    });
  }, [rows, columns, columnFilters, globalQuery, getCellValue]);

  const sortedRows = useMemo(() => {
    if (!sortKey) return filteredRows;
    const copy = [...filteredRows];
    copy.sort((a, b) => {
      const av = getCellValue(a, sortKey);
      const bv = getCellValue(b, sortKey);
      if (av == null && bv == null) return 0;
      if (av == null) return sortDir === 'asc' ? 1 : -1;
      if (bv == null) return sortDir === 'asc' ? -1 : 1;

      if (typeof av === 'number' && typeof bv === 'number') {
        return sortDir === 'asc' ? av - bv : bv - av;
      }
      const cmp = String(av).localeCompare(String(bv), 'id', { numeric: true, sensitivity: 'base' });
      return sortDir === 'asc' ? cmp : -cmp;
    });
    return copy;
  }, [filteredRows, sortKey, sortDir, getCellValue]);

  const visibleRows = useMemo(() => sortedRows.slice(0, visibleLimit), [sortedRows, visibleLimit]);

  const toggleSort = useCallback((key: string) => {
    setSortKey((prev) => {
      if (prev === key) {
        setSortDir((d) => (d === 'asc' ? 'desc' : 'asc'));
        return prev;
      }
      setSortDir('asc');
      return key;
    });
  }, []);

  const setColumnFilter = useCallback((key: string, value: string) => {
    setColumnFilters((prev) => ({ ...prev, [key]: value }));
    setVisibleLimit(pageSize);
  }, [pageSize]);

  const clearFilters = useCallback(() => {
    setColumnFilters({});
    setGlobalQuery('');
    setVisibleLimit(pageSize);
  }, [pageSize]);

  const toggleSelectRow = useCallback((id: string | number) => {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }, []);

  const toggleSelectAll = useCallback(() => {
    setSelectedIds((prev) => {
      if (prev.size === sortedRows.length && sortedRows.length > 0) {
        return new Set();
      }
      return new Set(sortedRows.map(getRowId));
    });
  }, [sortedRows, getRowId]);

  const clearSelection = useCallback(() => setSelectedIds(new Set()), []);

  const toggleExpandRow = useCallback((id: string | number) => {
    setExpandedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }, []);

  const loadMore = useCallback(() => {
    setVisibleLimit((prev) => Math.min(sortedRows.length, prev + pageSize));
  }, [sortedRows.length, pageSize]);

  return {
    sortKey,
    sortDir,
    toggleSort,
    columnFilters,
    setColumnFilter,
    globalQuery,
    setGlobalQuery,
    clearFilters,
    selectedIds,
    toggleSelectRow,
    toggleSelectAll,
    clearSelection,
    expandedIds,
    toggleExpandRow,
    filteredRows,
    sortedRows,
    visibleRows,
    hasMore: visibleLimit < sortedRows.length,
    loadMore,
  };
}
