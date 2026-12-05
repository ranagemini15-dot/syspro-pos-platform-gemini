import { APIError } from './api';
import { useAuthStore } from '../store/authStore';

export type PaymentGatewayMode = 'LOCAL' | 'GATEWAY';
export type PaymentGatewayProvider = 'SIMULATOR' | 'MIDTRANS' | 'XENDIT';
export type PaymentGatewayEnvironment = 'SANDBOX' | 'PRODUCTION';
export type GatewayCapableMethod = 'qris' | 'credit_card' | 'debit_card' | 'ewallet';

export interface PaymentGatewayRouting {
  enabled: boolean;
  provider: PaymentGatewayProvider;
  environment: PaymentGatewayEnvironment;
  expiry_minutes: number;
  auto_finalize: boolean;
  allow_supervisor_local_fallback: boolean;
  channel_modes: Record<GatewayCapableMethod, PaymentGatewayMode>;
}

export interface PaymentGatewayConfig {
  config_id: number;
  tenant_id: number;
  outlet_id?: number | null;
  is_enabled: boolean;
  provider: PaymentGatewayProvider;
  environment: PaymentGatewayEnvironment;
  merchant_id: string;
  client_key: string;
  has_server_key: boolean;
  has_webhook_secret: boolean;
  channel_modes: Record<GatewayCapableMethod, PaymentGatewayMode>;
  expiry_minutes: number;
  auto_finalize: boolean;
  allow_supervisor_local_fallback: boolean;
  webhook_url_hint?: string;
  updated_by?: string;
  updated_at?: string | null;
}

export interface PaymentGatewayConfigInput {
  outlet_id?: number | null;
  is_enabled: boolean;
  provider: PaymentGatewayProvider;
  environment: PaymentGatewayEnvironment;
  merchant_id: string;
  client_key: string;
  server_key?: string;
  webhook_secret?: string;
  clear_server_key?: boolean;
  clear_webhook_secret?: boolean;
  channel_modes: Record<GatewayCapableMethod, PaymentGatewayMode>;
  expiry_minutes: number;
  auto_finalize: boolean;
  allow_supervisor_local_fallback: boolean;
}

export interface PaymentGatewayIntent {
  intent_id: number;
  reference_id: string;
  tenant_id: number;
  outlet_id?: number | null;
  kode_cabang: string;
  terminal_id: string;
  kode_penjualan?: string | null;
  provider: PaymentGatewayProvider;
  environment: PaymentGatewayEnvironment;
  payment_method: string;
  channel?: string;
  amount: number;
  currency: string;
  status: 'PENDING' | 'PAID' | 'EXPIRED' | 'CANCELLED' | 'FAILED' | 'REFUNDED';
  provider_tx_id?: string;
  qr_string?: string;
  payment_url?: string;
  va_number?: string;
  customer_name?: string;
  customer_phone?: string;
  expires_at?: string | null;
  paid_at?: string | null;
  created_by?: string;
  created_at: string;
  updated_at: string;
}

export interface CreatePaymentIntentPayload {
  outlet_id?: number | null;
  kode_cabang: string;
  terminal_id: string;
  payment_method: GatewayCapableMethod;
  channel?: string;
  amount: number;
  customer_name?: string;
  customer_phone?: string;
}

export interface OutletOptionBrief {
  outlet_id: number;
  outlet_code: string;
  outlet_name: string;
}

const API_BASE = ((import.meta.env.VITE_API_BASE_URL as string | undefined) ?? '').replace(/\/$/, '');

async function pgFetch<T>(path: string, options: RequestInit = {}): Promise<T> {
  const token = useAuthStore.getState().accessToken;
  const headers = new Headers(options.headers);
  if (!headers.has('Content-Type') && options.body) {
    headers.set('Content-Type', 'application/json');
  }
  if (token) {
    headers.set('Authorization', `Bearer ${token}`);
  }

  const res = await fetch(`${API_BASE}${path}`, { ...options, headers });
  const json = await res.json().catch(() => null);
  if (!res.ok) {
    const code = json?.error?.code ?? json?.error ?? 'REQUEST_ERROR';
    const message = json?.error?.message ?? json?.message ?? `HTTP ${res.status}`;
    throw new APIError(res.status, String(code), String(message));
  }
  return (json?.data ?? json) as T;
}

export function isMethodGatewayMode(
  routing: PaymentGatewayRouting | null | undefined,
  methodKey: string,
): boolean {
  if (!routing || !routing.enabled) return false;
  const key = methodKey.trim().toLowerCase() as GatewayCapableMethod;
  if (key !== 'qris' && key !== 'credit_card' && key !== 'debit_card' && key !== 'ewallet') {
    return false;
  }
  return routing.channel_modes?.[key] === 'GATEWAY';
}

export const paymentGatewayApi = {
  getPOSRouting: (outletId?: number | null) => {
    const qs = outletId && outletId > 0 ? `?outlet_id=${outletId}` : '';
    return pgFetch<PaymentGatewayRouting>(`/api/v1/pos/payment-gateway/routing${qs}`);
  },

  createIntent: (payload: CreatePaymentIntentPayload) =>
    pgFetch<PaymentGatewayIntent>('/api/v1/pos/payment-gateway/intents', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  checkIntentStatus: (referenceId: string) =>
    pgFetch<PaymentGatewayIntent>(
      `/api/v1/pos/payment-gateway/intents/${encodeURIComponent(referenceId)}/status`,
    ),

  cancelIntent: (referenceId: string) =>
    pgFetch<PaymentGatewayIntent>(
      `/api/v1/pos/payment-gateway/intents/${encodeURIComponent(referenceId)}/cancel`,
      { method: 'POST' },
    ),

  simulatePaid: (referenceId: string) =>
    pgFetch<PaymentGatewayIntent>(
      `/api/v1/pos/payment-gateway/intents/${encodeURIComponent(referenceId)}/simulate-paid`,
      { method: 'POST' },
    ),

  linkIntentToSale: (referenceId: string, kodePenjualan: string) =>
    pgFetch<PaymentGatewayIntent>(
      `/api/v1/pos/payment-gateway/intents/${encodeURIComponent(referenceId)}/link-sale`,
      {
        method: 'POST',
        body: JSON.stringify({ kode_penjualan: kodePenjualan }),
      },
    ),

  verifySupervisorPin: (pinCode: string, supervisorUserName?: string) =>
    pgFetch<{ authorized: boolean; supervisor?: { user_name: string } }>('/api/v1/auth/verify-pin', {
      method: 'POST',
      body: JSON.stringify({
        pin_code: pinCode.trim(),
        supervisor_user_name: supervisorUserName?.trim() || '',
      }),
    }),

  getAdminConfig: (outletId?: number | null) => {
    const qs = outletId && outletId > 0 ? `?outlet_id=${outletId}` : '';
    return pgFetch<PaymentGatewayConfig>(`/api/v1/backoffice/payment-gateway/config${qs}`);
  },

  saveAdminConfig: (payload: PaymentGatewayConfigInput) =>
    pgFetch<PaymentGatewayConfig>('/api/v1/backoffice/payment-gateway/config', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  testConnection: (payload: PaymentGatewayConfigInput) =>
    pgFetch<{ ok: boolean; message: string }>('/api/v1/backoffice/payment-gateway/test', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  listTransactions: (params?: {
    tgl_awal?: string;
    tgl_akhir?: string;
    kode_cabang?: string;
    status?: string;
    provider?: string;
    limit?: number;
  }) => {
    const qs = new URLSearchParams();
    if (params?.tgl_awal) qs.set('tgl_awal', params.tgl_awal);
    if (params?.tgl_akhir) qs.set('tgl_akhir', params.tgl_akhir);
    if (params?.kode_cabang) qs.set('kode_cabang', params.kode_cabang);
    if (params?.status) qs.set('status', params.status);
    if (params?.provider) qs.set('provider', params.provider);
    if (params?.limit) qs.set('limit', String(params.limit));
    const suffix = qs.toString() ? `?${qs.toString()}` : '';
    return pgFetch<{ items: PaymentGatewayIntent[]; count: number }>(
      `/api/v1/backoffice/payment-gateway/transactions${suffix}`,
    );
  },

  listOutlets: () =>
    pgFetch<{ items: OutletOptionBrief[]; count: number }>('/api/v1/backoffice/outlets'),
};