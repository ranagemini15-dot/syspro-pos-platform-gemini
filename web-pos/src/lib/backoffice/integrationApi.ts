import { boFetch } from './client';

export interface IntegrationClientRow {
  client_id: number;
  tenant_id: number;
  client_code: string;
  client_name: string;
  system_type: string;
  api_key_prefix: string;
  scopes: string[];
  webhook_url?: string | null;
  has_webhook: boolean;
  is_active: boolean;
  last_used_at?: string | null;
  created_by?: string | null;
  created_at: string;
  updated_at: string;
}

export interface IntegrationClientCreateInput {
  tenant_id?: number;
  client_code: string;
  client_name: string;
  system_type?: string;
  scopes?: string[];
  webhook_url?: string;
  webhook_secret?: string;
}

export interface IntegrationClientCreateResult {
  client: IntegrationClientRow;
  api_key: string;
}

export interface IntegrationLogRow {
  log_id: number;
  tenant_id: number;
  client_code: string;
  idempotency_key?: string | null;
  direction: 'INBOUND' | 'OUTBOUND' | string;
  endpoint: string;
  http_status: number;
  total_received: number;
  total_inserted: number;
  total_updated: number;
  total_deactivated: number;
  error_message?: string | null;
  created_at: string;
}

export interface HRISConnectorConfigRow {
  tenant_id: number;
  enabled: boolean;
  source_system: string;
  db_host: string;
  db_port: string;
  db_name: string;
  db_user: string;
  has_password: boolean;
  db_sslmode: string;
  entity_ids: string;
  sync_interval_minutes: number;
  last_sync_at?: string | null;
  last_sync_status?: string | null;
  last_sync_message?: string | null;
  updated_by?: string | null;
  updated_at?: string | null;
}

export interface HRISConnectorConfigInput {
  enabled: boolean;
  source_system: string;
  db_host: string;
  db_port: string;
  db_name: string;
  db_user: string;
  db_password?: string;
  db_sslmode: string;
  entity_ids: string;
  sync_interval_minutes: number;
}

export interface HRISTestConnectionResult {
  ok: boolean;
  active_count: number;
  inactive_count: number;
  message: string;
  sample_active?: Array<{
    nik: string;
    full_name: string;
    department: string;
    phone: string;
    status: string;
  }>;
}

export interface HRISSyncSummaryResult {
  status: string;
  sync_mode: string;
  source_system: string;
  tenant_id: number;
  total_received: number;
  total_inserted: number;
  total_updated: number;
  total_migrated_cst: number;
  total_deactivated: number;
  users_deactivated: number;
}

export const integrationApi = {
  listIntegrationClients: (tenantId?: number) => {
    const qs = tenantId ? `?tenant_id=${encodeURIComponent(String(tenantId))}` : '';
    return boFetch<{ items: IntegrationClientRow[]; count: number }>(`/api/v1/backoffice/integrations/clients${qs}`);
  },
  createIntegrationClient: (payload: IntegrationClientCreateInput) =>
    boFetch<IntegrationClientCreateResult>('/api/v1/backoffice/integrations/clients', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  toggleIntegrationClient: (clientId: number, isActive: boolean) =>
    boFetch<IntegrationClientRow>(`/api/v1/backoffice/integrations/clients/${clientId}/toggle`, {
      method: 'PATCH',
      body: JSON.stringify({ is_active: isActive }),
    }),
  listIntegrationLogs: (params?: { tenantId?: number; limit?: number }) => {
    const qs = new URLSearchParams();
    if (params?.tenantId) qs.set('tenant_id', String(params.tenantId));
    if (params?.limit) qs.set('limit', String(params.limit));
    const q = qs.toString();
    return boFetch<{ items: IntegrationLogRow[]; count: number }>(
      `/api/v1/backoffice/integrations/logs${q ? `?${q}` : ''}`,
    );
  },
  getHRISConfig: () => boFetch<HRISConnectorConfigRow>('/api/v1/backoffice/integrations/hris-config'),
  saveHRISConfig: (payload: HRISConnectorConfigInput) =>
    boFetch<HRISConnectorConfigRow>('/api/v1/backoffice/integrations/hris-config', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  testHRISConnection: (payload?: Partial<HRISConnectorConfigInput>) =>
    boFetch<HRISTestConnectionResult>('/api/v1/backoffice/integrations/hris-config/test', {
      method: 'POST',
      body: JSON.stringify(payload ?? {}),
    }),
  runHRISSyncNow: (syncMode: 'full_snapshot' | 'incremental') =>
    boFetch<HRISSyncSummaryResult>('/api/v1/backoffice/integrations/hris-config/sync-now', {
      method: 'POST',
      body: JSON.stringify({ sync_mode: syncMode }),
    }),
};
