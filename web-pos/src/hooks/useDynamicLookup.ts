import { useMemo } from 'react';
import { useQuery } from '@tanstack/react-query';
import { backofficeApi, type LookupItem } from '../lib/backofficeApi';

export interface DynamicLookupFallback {
  value: string;
  label: string;
  shortLabel?: string;
  desc?: string;
}

export interface DynamicLookupOption {
  value: string;
  lookupCode: string;
  label: string;
  shortLabel: string;
  desc: string;
  meta: Record<string, unknown>;
  isSystem: boolean;
}

function toNormalizedOptions(
  rows: LookupItem[] | undefined,
  fallback: DynamicLookupFallback[],
): DynamicLookupOption[] {
  const fbMap = new Map<string, DynamicLookupFallback>();
  for (const f of fallback) {
    fbMap.set(f.value.toUpperCase(), f);
  }

  if (rows && rows.length > 0) {
    const seen = new Set<string>();
    const out: DynamicLookupOption[] = [];
    for (const r of rows) {
      const canonical = (r.extra_value?.trim() || r.lookup_code || '').toUpperCase();
      if (!canonical || seen.has(canonical)) continue;
      seen.add(canonical);
      const fb = fbMap.get(canonical);
      const meta = (r.meta_json && typeof r.meta_json === 'object' ? r.meta_json : {}) as Record<string, unknown>;
      const metaDesc =
        (typeof meta.desc === 'string' && meta.desc.trim()) ||
        (typeof meta.description === 'string' && meta.description.trim()) ||
        '';
      const metaShort =
        (typeof meta.short_label === 'string' && meta.short_label.trim()) ||
        fb?.shortLabel ||
        r.lookup_value;

      out.push({
        value: canonical,
        lookupCode: r.lookup_code,
        label: r.lookup_value || fb?.label || canonical,
        shortLabel: metaShort,
        desc: metaDesc || fb?.desc || '',
        meta,
        isSystem: Boolean(r.is_system),
      });
    }
    if (out.length > 0) return out;
  }

  return fallback.map((f) => ({
    value: f.value,
    lookupCode: f.value,
    label: f.label,
    shortLabel: f.shortLabel || f.label,
    desc: f.desc || '',
    meta: {},
    isSystem: true,
  }));
}

export function useDynamicLookup(
  category: string,
  fallback: DynamicLookupFallback[],
  enabled = true,
) {
  const query = useQuery({
    queryKey: ['dynamic-lookup', category],
    queryFn: () => backofficeApi.listActiveLookups({ category }),
    enabled,
    staleTime: 60_000,
  });

  const options = useMemo(
    () => toNormalizedOptions(query.data?.items, fallback),
    [query.data?.items, fallback],
  );

  return {
    options,
    isLoading: query.isLoading,
    isFromServer: Boolean(query.data?.items && query.data.items.length > 0),
  };
}