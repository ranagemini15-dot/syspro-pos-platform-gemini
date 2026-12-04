import { boFetch } from './client';

export type ReleaseResourceType =
  | 'DISCOUNT_RULE'
  | 'PROMOTION'
  | 'EVENT'
  | 'PAKET'
  | 'BANK'
  | 'PAYMENT_METHOD';

export type ReleaseScopeMode = 'ALL_TENANT' | 'BY_OUTLET_TYPE' | 'SPECIFIC_TARGETS';

export interface ScopeTargetRule {
  target_id: number;
  tenant_id: number;
  resource_type: ReleaseResourceType | string;
  resource_id: string;
  rule_effect: 'INCLUDE' | 'EXCLUDE';
  entity_id?: number | null;
  entity_name?: string | null;
  branch_id?: number | null;
  branch_name?: string | null;
  outlet_id?: number | null;
  outlet_code?: string | null;
  outlet_name?: string | null;
  outlet_type?: string | null;
  is_active: boolean;
}

export interface ReleaseScopeConfig {
  resource_type: string;
  resource_id: string;
  resource_label?: string;
  release_scope: ReleaseScopeMode;
  target_outlet_types: string[];
  targets: ScopeTargetRule[];
}

export interface ReleaseCatalogRow {
  resource_type: string;
  resource_id: string;
  resource_code: string;
  resource_name: string;
  is_active: boolean;
  release_scope: ReleaseScopeMode;
  target_outlet_types: string[];
  include_count: number;
  exclude_count: number;
}

export interface PaymentChannelConfig {
  config_id: number;
  tenant_id: number;
  entity_id?: number | null;
  entity_name?: string | null;
  branch_id?: number | null;
  branch_name?: string | null;
  outlet_id?: number | null;
  outlet_code?: string | null;
  outlet_name?: string | null;
  id_payment: number;
  kode_payment?: string;
  nama_payment?: string;
  kategory_payment?: string;
  bank_id?: number | null;
  bank_code?: string | null;
  bank_name?: string | null;
  is_enabled: boolean;
  is_default: boolean;
  mdr_percent: number;
  fixed_fee: number;
  qris_nmid_override?: string | null;
  qris_mid_override?: string | null;
  qris_raw_override?: string | null;
  notes?: string | null;
  updated_at: string;
}

export interface PaymentChannelConfigPayload {
  config_id?: number;
  entity_id?: number | null;
  branch_id?: number | null;
  outlet_id?: number | null;
  id_payment: number;
  bank_id?: number | null;
  is_enabled: boolean;
  is_default: boolean;
  mdr_percent: number;
  fixed_fee: number;
  qris_nmid_override?: string | null;
  qris_mid_override?: string | null;
  qris_raw_override?: string | null;
  notes?: string | null;
}

export const releaseControlApi = {
  listReleaseCatalog(resourceType: ReleaseResourceType) {
    return boFetch<{ items: ReleaseCatalogRow[]; count: number }>(
      `/api/v1/backoffice/release-scope/catalog?resource_type=${encodeURIComponent(resourceType)}`,
    );
  },

  getReleaseScope(resourceType: string, resourceId: string) {
    return boFetch<ReleaseScopeConfig>(
      `/api/v1/backoffice/release-scope?resource_type=${encodeURIComponent(resourceType)}&resource_id=${encodeURIComponent(resourceId)}`,
    );
  },

  saveReleaseScope(payload: {
    resource_type: string;
    resource_id: string;
    release_scope: ReleaseScopeMode;
    target_outlet_types: string[];
    targets: Array<{
      rule_effect: 'INCLUDE' | 'EXCLUDE';
      entity_id?: number | null;
      branch_id?: number | null;
      outlet_id?: number | null;
      outlet_type?: string | null;
    }>;
  }) {
    return boFetch<ReleaseScopeConfig>('/api/v1/backoffice/release-scope', {
      method: 'PUT',
      body: JSON.stringify(payload),
    });
  },

  listPaymentChannels(params?: { entity_id?: number; branch_id?: number; outlet_id?: number }) {
    const qs = new URLSearchParams();
    if (params?.entity_id) qs.set('entity_id', String(params.entity_id));
    if (params?.branch_id) qs.set('branch_id', String(params.branch_id));
    if (params?.outlet_id) qs.set('outlet_id', String(params.outlet_id));
    const s = qs.toString() ? `?${qs.toString()}` : '';
    return boFetch<{ items: PaymentChannelConfig[]; count: number }>(`/api/v1/backoffice/payment-channels${s}`);
  },

  upsertPaymentChannel(payload: PaymentChannelConfigPayload) {
    return boFetch<PaymentChannelConfig>('/api/v1/backoffice/payment-channels', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  },

  deletePaymentChannel(configId: number) {
    return boFetch<{ deleted: boolean; config_id: number }>(`/api/v1/backoffice/payment-channels/${configId}`, {
      method: 'DELETE',
    });
  },
};
