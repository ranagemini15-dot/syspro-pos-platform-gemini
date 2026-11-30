import { useCallback, useEffect, useState } from 'react';

export interface ExternalFilterState {
  q: string;
  startDate: string;
  endDate: string;
  status: string;
  extra: Record<string, string>;
}

/**
 * Utility hook per README §7 for syncing quick search and external filter
 * parameters across toolbar, grid, and report sub-components.
 */
export function useExternalFilter(
  initial: Partial<ExternalFilterState> = {},
  debounceMs = 200,
) {
  const [filter, setFilter] = useState<ExternalFilterState>({
    q: initial.q ?? '',
    startDate: initial.startDate ?? '',
    endDate: initial.endDate ?? '',
    status: initial.status ?? '',
    extra: initial.extra ?? {},
  });

  const [debouncedQuery, setDebouncedQuery] = useState(filter.q);

  useEffect(() => {
    const id = window.setTimeout(() => setDebouncedQuery(filter.q), debounceMs);
    return () => window.clearTimeout(id);
  }, [filter.q, debounceMs]);

  const setField = useCallback(
    <K extends keyof Omit<ExternalFilterState, 'extra'>>(key: K, value: ExternalFilterState[K]) => {
      setFilter((prev) => ({ ...prev, [key]: value }));
    },
    [],
  );

  const setExtra = useCallback((key: string, value: string) => {
    setFilter((prev) => ({ ...prev, extra: { ...prev.extra, [key]: value } }));
  }, []);

  const reset = useCallback(() => {
    setFilter({
      q: initial.q ?? '',
      startDate: initial.startDate ?? '',
      endDate: initial.endDate ?? '',
      status: initial.status ?? '',
      extra: initial.extra ?? {},
    });
  }, [initial.q, initial.startDate, initial.endDate, initial.status, initial.extra]);

  return {
    filter,
    debouncedQuery,
    setField,
    setExtra,
    setFilter,
    reset,
  };
}
