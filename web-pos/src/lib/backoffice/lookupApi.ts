import { boFetch } from './client';

export interface LookupItem {
  lookup_id: number;
  tenant_id?: number | null;
  entity_id?: number | null;
  category: string;
  lookup_code: string;
  lookup_value: string;
  extra_value?: string | null;
  meta_json: Record<string, unknown>;
  sort_order: number;
  is_system: boolean;
  is_active: boolean;
  created_at: string;
  created_by?: string | null;
  updated_at: string;
  updated_by?: string | null;
}

export interface LookupCategorySummary {
  category: string;
  total_count: number;
  active_count: number;
}

export interface LookupUpsertPayload {
  lookup_id?: number;
  tenant_id?: number | null;
  entity_id?: number | null;
  category: string;
  lookup_code: string;
  lookup_value: string;
  extra_value?: string;
  meta_json?: Record<string, unknown>;
  sort_order: number;
  is_active: boolean;
}

function lookupQS(params: Record<string, string | number | boolean | undefined | null>): string {
  const qs = new URLSearchParams();
  Object.entries(params).forEach(([k, v]) => {
    if (v !== undefined && v !== null && String(v) !== '') {
      qs.set(k, String(v));
    }
  });
  const s = qs.toString();
  return s ? '?' + s : '';
}

export const lookupApi = {
  listActiveLookups: (params?: { category?: string; q?: string; entity_id?: number }) =>
    boFetch<{ items: LookupItem[]; count: number }>('/api/v1/lookups' + lookupQS(params ?? {})),

  listLookupCategories: () =>
    boFetch<{ items: LookupCategorySummary[]; count: number }>('/api/v1/backoffice/lookups/categories'),

  listBackofficeLookups: (params?: { category?: string; q?: string; include_inactive?: boolean; entity_id?: number }) =>
    boFetch<{ items: LookupItem[]; count: number }>('/api/v1/backoffice/lookups' + lookupQS(params ?? {})),

  upsertBackofficeLookup: (payload: LookupUpsertPayload) =>
    boFetch<LookupItem>('/api/v1/backoffice/lookups', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  toggleBackofficeLookup: (lookupId: number, isActive: boolean) =>
    boFetch<LookupItem>('/api/v1/backoffice/lookups/' + lookupId + '/toggle', {
      method: 'PATCH',
      body: JSON.stringify({ is_active: isActive }),
    }),

  deleteBackofficeLookup: (lookupId: number) =>
    boFetch<{ deleted_id: number }>('/api/v1/backoffice/lookups/' + lookupId, {
      method: 'DELETE',
    }),
};