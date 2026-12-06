import { APIError } from './api';
import { useAuthStore } from '../store/authStore';

export type DeviceAllowlistMode = 'OFF' | 'AUDIT_ONLY' | 'STRICT';

export interface PublicOutletBrief {
  outlet_id: number;
  outlet_code: string;
  outlet_name: string;
}

export interface RegisteredTerminalDevice {
  terminal_id: number;
  terminal_code: string;
  terminal_name: string;
  outlet_id: number;
  outlet_code: string;
  outlet_name: string;
  tenant_id?: number | null;
  device_id?: string | null;
  machine_name?: string | null;
  ip_address?: string | null;
  mac_address?: string | null;
  is_active: boolean;
  device_status: string;
  enrollment_method: string;
  approved_by?: string | null;
  approved_at?: string | null;
  revoked_by?: string | null;
  revoked_at?: string | null;
  revoke_reason?: string | null;
  last_access_at?: string | null;
  created_at?: string | null;
}

export interface DeviceCheckResult {
  mode: DeviceAllowlistMode;
  registered: boolean;
  allowed: boolean;
  device_status: string;
  terminal?: RegisteredTerminalDevice | null;
  outlets?: PublicOutletBrief[];
}

export interface DeviceAllowlistPolicy {
  mode: DeviceAllowlistMode;
  enforce_cashier: boolean;
  exempt_admin_dev: boolean;
  registered_count: number;
  revoked_count: number;
  active_code_count: number;
}

export interface TerminalPairingCode {
  code_id: number;
  tenant_id: number;
  outlet_id: number;
  outlet_code: string;
  outlet_name: string;
  pairing_code: string;
  terminal_prefix: string;
  note: string;
  created_by: string;
  expires_at: string;
  used_at?: string | null;
  used_by_device_id?: string | null;
  used_terminal_id?: number | null;
  is_expired: boolean;
  created_at: string;
}

export interface ImportDevicesResult {
  imported_count: number;
  skipped_count: number;
  items: RegisteredTerminalDevice[];
}

export interface DeleteDeviceResult {
  terminal_id: number;
  terminal_code: string;
  action: 'DELETED' | 'DETACHED' | string;
}

export interface PurgeRevokedDevicesResult {
  deleted_count: number;
  detached_count: number;
  total_cleaned: number;
}

const API_BASE = ((import.meta.env.VITE_API_BASE_URL as string | undefined) ?? '').replace(/\/$/, '');

async function taFetch<T>(path: string, options: RequestInit & { skipAuth?: boolean } = {}): Promise<T> {
  const { skipAuth, headers: rawHeaders, ...rest } = options;
  const headers = new Headers(rawHeaders);
  if (!headers.has('Content-Type') && rest.body) {
    headers.set('Content-Type', 'application/json');
  }
  if (!skipAuth) {
    const token = useAuthStore.getState().accessToken;
    if (token) {
      headers.set('Authorization', `Bearer ${token}`);
    }
  }

  const res = await fetch(`${API_BASE}${path}`, { ...rest, headers });
  const json = await res.json().catch(() => null);
  if (!res.ok) {
    const code = json?.error?.code ?? json?.error ?? 'REQUEST_ERROR';
    const message = json?.error?.message ?? json?.message ?? `HTTP ${res.status}`;
    throw new APIError(res.status, String(code), String(message));
  }
  return (json?.data ?? json) as T;
}

export const terminalAllowlistApi = {
  // Public pre-login endpoints
  checkDevice: (deviceId: string) =>
    taFetch<DeviceCheckResult>(
      `/api/v1/auth/device/status?device_id=${encodeURIComponent(deviceId)}`,
      { skipAuth: true },
    ),

  enrollBySupervisorPIN: (payload: {
    device_id: string;
    terminal_code?: string;
    terminal_name: string;
    outlet_id: number;
    computer_name?: string;
    supervisor_pin: string;
    supervisor_user_name?: string;
  }) =>
    taFetch<RegisteredTerminalDevice>('/api/v1/auth/device/enroll-pin', {
      method: 'POST',
      skipAuth: true,
      body: JSON.stringify(payload),
    }),

  enrollByPairingCode: (payload: {
    device_id: string;
    pairing_code: string;
    terminal_name?: string;
    computer_name?: string;
  }) =>
    taFetch<RegisteredTerminalDevice>('/api/v1/auth/device/enroll-code', {
      method: 'POST',
      skipAuth: true,
      body: JSON.stringify(payload),
    }),

  // Backoffice Admin/Developer endpoints
  getPolicy: () => taFetch<DeviceAllowlistPolicy>('/api/v1/backoffice/device-allowlist/policy'),

  updatePolicyMode: (mode: DeviceAllowlistMode) =>
    taFetch<DeviceAllowlistPolicy>('/api/v1/backoffice/device-allowlist/policy', {
      method: 'PUT',
      body: JSON.stringify({ mode }),
    }),

  listDevices: () =>
    taFetch<{ items: RegisteredTerminalDevice[]; count: number }>(
      '/api/v1/backoffice/device-allowlist/devices',
    ),

  revokeDevice: (terminalId: number, reason?: string) =>
    taFetch<RegisteredTerminalDevice>(
      `/api/v1/backoffice/device-allowlist/devices/${terminalId}/revoke`,
      {
        method: 'POST',
        body: JSON.stringify({ reason: reason?.trim() || '' }),
      },
    ),

  reactivateDevice: (terminalId: number) =>
    taFetch<RegisteredTerminalDevice>(
      `/api/v1/backoffice/device-allowlist/devices/${terminalId}/reactivate`,
      { method: 'POST' },
    ),

  deleteDevice: (terminalId: number) =>
    taFetch<DeleteDeviceResult>(
      `/api/v1/backoffice/device-allowlist/devices/${terminalId}`,
      { method: 'DELETE' },
    ),

  purgeRevokedDevices: () =>
    taFetch<PurgeRevokedDevicesResult>(
      '/api/v1/backoffice/device-allowlist/devices/revoked',
      { method: 'DELETE' },
    ),

  listPairingCodes: (includeUsed = false) =>
    taFetch<{ items: TerminalPairingCode[]; count: number }>(
      `/api/v1/backoffice/device-allowlist/pairing-codes?include_used=${includeUsed ? 'true' : 'false'}`,
    ),

  createPairingCode: (payload: {
    outlet_id: number;
    terminal_prefix?: string;
    expires_minutes?: number;
    note?: string;
  }) =>
    taFetch<TerminalPairingCode>('/api/v1/backoffice/device-allowlist/pairing-codes', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  importFromSessions: (outletId?: number) =>
    taFetch<ImportDevicesResult>('/api/v1/backoffice/device-allowlist/import-sessions', {
      method: 'POST',
      body: JSON.stringify({ outlet_id: outletId || 0 }),
    }),

  listOutlets: () =>
    taFetch<{ items: PublicOutletBrief[]; count: number }>('/api/v1/backoffice/outlets'),
};