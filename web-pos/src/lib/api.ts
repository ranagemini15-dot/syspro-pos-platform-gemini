import { saveCachedCashierPolicy } from './cashierPolicyCache';
import { saveCachedReceiptTemplate, saveCachedStoreBranding, type ReceiptTemplateConfig } from './receiptTemplate';
import { getOrCreateDeviceId, setSessionRevokedNotice } from './deviceIdentity';
import { isPublicNoAuthPath } from './publicRoutes';
import { useAuthStore } from '../store/authStore';
import type {
  ActiveSessionInfo,
  CashierSession,
  CloseSessionResult,
  Customer,
  LoginResponse,
  Product,
  ProductScanResult,
  QRISGenerateResult,
  ReceiptPayload,
  RepriceCartResult,
  SalePaymentInput,
  SaleTransaction,
  VerifyPINResponse,
} from '../types/pos';

const API_BASE = (import.meta.env.VITE_API_BASE_URL as string | undefined)?.replace(/\/$/, '') ?? '';

export interface ActiveDeviceSession {
  session_id: string;
  tenant_id?: number | null;
  user_id: number;
  user_name: string;
  role_id: number;
  role_name: string;
  device_id: string;
  terminal_id: string;
  computer_name: string;
  ip_address: string;
  user_agent: string;
  status: string;
  login_at: string;
  last_seen_at: string;
  logout_at?: string | null;
  revoked_by?: string | null;
  revoke_reason?: string | null;
  is_online: boolean;
}

export interface LoginDeviceOptions {
  device_id?: string;
  computer_name?: string;
  force_takeover?: boolean;
  supervisor_pin?: string;
  supervisor_user_name?: string;
}

export class APIError extends Error {
  status: number;
  code: string;
  activeSession?: ActiveDeviceSession;

  constructor(status: number, code: string, message: string, activeSession?: ActiveDeviceSession) {
    super(message);
    this.status = status;
    this.code = code;
    this.activeSession = activeSession;
  }
}

function redirectToPortalLogin() {
  if (typeof window === 'undefined') return;
  if (isPublicNoAuthPath(window.location.pathname)) return;
  const target = window.location.pathname.startsWith('/supplier') ? '/supplier/login' : '/login';
  if (window.location.pathname !== target) {
    window.location.href = target;
  }
}

async function rawFetch<T>(
  path: string,
  options: RequestInit & { skipAuth?: boolean; isRetry?: boolean } = {},
): Promise<T> {
  const { skipAuth, isRetry, headers, ...rest } = options;
  const auth = useAuthStore.getState();

  const mergedHeaders = new Headers(headers);
  if (!mergedHeaders.has('Content-Type') && rest.body) {
    mergedHeaders.set('Content-Type', 'application/json');
  }
  if (!mergedHeaders.has('X-Device-ID') && typeof window !== 'undefined') {
    const localDevId = getOrCreateDeviceId();
    if (localDevId) {
      mergedHeaders.set('X-Device-ID', localDevId);
    }
  }
  if (!skipAuth && auth.accessToken) {
    if (auth.accessToken.length > 6144) {
      auth.logout();
      redirectToPortalLogin();
      throw new APIError(431, 'TOKEN_TOO_LARGE', 'Sesi lama terlalu besar. Silakan login ulang.');
    }
    mergedHeaders.set('Authorization', `Bearer ${auth.accessToken}`);
  }

  const res = await fetch(`${API_BASE}${path}`, {
    ...rest,
    headers: mergedHeaders,
  });
  if (res.status === 431) {
    auth.logout();
    redirectToPortalLogin();
    throw new APIError(431, 'HEADER_TOO_LARGE', 'Header sesi terlalu besar (431). Silakan login ulang.');
  }

    // Tangani 401 SESSION_REVOKED seketika (tanpa retry refresh), atau coba refresh token 1x.
  if (res.status === 401 && !skipAuth) {
    const err401 = await res.clone().json().catch(() => ({}));
    if (err401?.error === 'SESSION_REVOKED') {
      const revokedMsg =
        err401.message ?? 'Sesi Anda telah dihentikan atau dipindahkan ke perangkat lain. Silakan login kembali.';
      setSessionRevokedNotice(revokedMsg);
      auth.logout({ skipRemote: true });
      redirectToPortalLogin();
      throw new APIError(401, 'SESSION_REVOKED', revokedMsg);
    }

    if (!isRetry && auth.refreshToken) {
      try {
        const refreshed = await rawFetch<LoginResponse>('/api/v1/auth/refresh', {
          method: 'POST',
          body: JSON.stringify({ refresh_token: auth.refreshToken }),
          skipAuth: true,
          isRetry: true,
        });
        auth.setSession(refreshed, auth.terminalId);
        return rawFetch<T>(path, { ...options, isRetry: true });
      } catch (refreshErr) {
        if (refreshErr instanceof APIError && refreshErr.code === 'SESSION_REVOKED') {
          setSessionRevokedNotice(refreshErr.message);
        }
        auth.logout({ skipRemote: true });
        redirectToPortalLogin();
      }
    }
  }

  const json = await res.json().catch(() => ({}));
  if (!res.ok) {
    const errObj = json && typeof json.error === 'object' && json.error !== null ? json.error : null;
    const errCode =
      typeof json?.error === 'string'
        ? json.error
        : typeof errObj?.code === 'string'
          ? errObj.code
          : 'API_ERROR';
    const baseMsg =
      (typeof json?.message === 'string' && json.message) ||
      (typeof errObj?.message === 'string' && errObj.message) ||
      `Permintaan gagal (${res.status})`;
    const fullMsg = json?.detail ? `${baseMsg}: ${json.detail}` : baseMsg;
    throw new APIError(res.status, errCode, fullMsg, json?.active_session);
  }

  return (json.data !== undefined ? json.data : json) as T;
}

export const posApi = {
  // Auth
  login: (userName: string, password: string, terminal: string, deviceOpts?: LoginDeviceOptions) =>
    rawFetch<LoginResponse>('/api/v1/auth/login', {
      method: 'POST',
      skipAuth: true,
      body: JSON.stringify({
        user_name: userName,
        password,
        terminal,
        ...(deviceOpts ?? {}),
      }),
    }),

  loginWithPin: (pinCode: string, terminal: string, deviceOpts?: LoginDeviceOptions) =>
    rawFetch<LoginResponse>('/api/v1/auth/login-pin', {
      method: 'POST',
      skipAuth: true,
      body: JSON.stringify({
        pin_code: pinCode,
        terminal,
        ...(deviceOpts ?? {}),
      }),
    }),

  logout: () =>
    rawFetch<{ logged_out: boolean }>('/api/v1/auth/logout', {
      method: 'POST',
    }),

  heartbeat: () =>
    rawFetch<{ ok: boolean }>('/api/v1/auth/heartbeat', {
      method: 'POST',
    }),

  listDeviceSessions: (activeOnly = false, limit = 100) => {
    const qs = new URLSearchParams({
      active_only: String(activeOnly),
      limit: String(limit),
    });
    return rawFetch<ActiveDeviceSession[]>(`/api/v1/backoffice/device-sessions?${qs.toString()}`);
  },

  revokeDeviceSession: (sessionId: string, reason?: string) =>
    rawFetch<{ revoked: boolean; session_id: string }>(
      `/api/v1/backoffice/device-sessions/${encodeURIComponent(sessionId)}/revoke`,
      {
        method: 'POST',
        body: JSON.stringify({ reason: reason ?? '' }),
      },
    ),

  verifyPin: (pinCode: string, requiredPermission: string, supervisorUserName?: string) =>
    rawFetch<VerifyPINResponse>('/api/v1/auth/verify-pin', {
      method: 'POST',
      body: JSON.stringify({
        pin_code: pinCode,
        required_permission: requiredPermission,
        supervisor_user_name: supervisorUserName ?? '',
      }),
    }),

  // Sessions
  getCurrentSession: (kodeCabang: string, outletId?: number) => {
    const qs = new URLSearchParams({ kode_cabang: kodeCabang });
    if (outletId) qs.set('outlet_id', String(outletId));
    return rawFetch<ActiveSessionInfo>(`/api/v1/pos/session/current?${qs.toString()}`);
  },

  openSession: (
    kodeCabang: string,
    modalAwal: number,
    openingDenominations?: import('../types/pos').ShiftDenomination[],
  ) =>
    rawFetch<CashierSession>('/api/v1/pos/session/open', {
      method: 'POST',
      body: JSON.stringify({
        kode_cabang: kodeCabang,
        modal_awal: modalAwal,
        opening_denominations: openingDenominations,
      }),
    }),

  closeSession: (
    idSesi: number | undefined,
    kodeCabang: string,
    totalUangFisik: number,
    extra?: {
      closing_denominations?: import('../types/pos').ShiftDenomination[];
      variance_reason?: string;
      supervisor_pin?: string;
      retained_float?: number;
      force_ignore_held?: boolean;
      non_cash_reconciliation?: import('../types/pos').NonCashReconciliationItem[];
    },
  ) =>
    rawFetch<CloseSessionResult>('/api/v1/pos/session/close', {
      method: 'POST',
      body: JSON.stringify({
        id_sesi: idSesi ?? 0,
        kode_cabang: kodeCabang,
        total_uang_fisik: totalUangFisik,
        ...(extra ?? {}),
      }),
    }),

  getShiftSummary: (kodeCabang: string) => {
    const qs = new URLSearchParams({ kode_cabang: kodeCabang });
    return rawFetch<import('../types/pos').ShiftSummaryResult>(`/api/v1/pos/session/summary?${qs.toString()}`);
  },

  recordShiftCashFlow: (payload: {
    id_sesi?: number;
    kode_cabang: string;
    jenis_transaksi: 'MASUK' | 'KELUAR';
    is_safe_drop?: boolean;
    supervisor_pin?: string;
    kategori: string;
    jumlah: number;
    keterangan?: string;
  }) =>
    rawFetch<import('../types/pos').ShiftCashFlowRow>('/api/v1/pos/session/cash-flow', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  // Products & Customers
  scanProduct: (code: string, kodeCabang: string) => {
    const qs = new URLSearchParams({ code, kode_cabang: kodeCabang });
    return rawFetch<ProductScanResult>(`/api/v1/pos/products/scan?${qs.toString()}`);
  },

  searchProducts: (q: string, kodeCabang: string, limit = 30) => {
    const qs = new URLSearchParams({ q, kode_cabang: kodeCabang, limit: String(limit) });
    return rawFetch<{ items: Product[]; count: number }>(`/api/v1/pos/products/search?${qs.toString()}`);
  },

  searchCustomers: (q: string, limit = 25) => {
    const qs = new URLSearchParams({ q, limit: String(limit) });
    return rawFetch<{ items: Customer[]; count: number }>(`/api/v1/pos/customers/search?${qs.toString()}`);
  },

  listPaketBundling: () =>
    rawFetch<{ items: import('./backofficeApi').PaketBundlingRow[]; count: number }>('/api/v1/pos/paket'),

  listShiftHistory: (kodePameran?: string) => {
    const qs = new URLSearchParams();
    if (kodePameran) qs.set('kode_pameran', kodePameran);
    return rawFetch<{ items: import('./backofficeApi').PenjualanPameranRow[]; count: number }>(
      `/api/v1/pos/transactions/shift-history?${qs.toString()}`,
    );
  },

  // Reactive Cart Repricing
  repriceCart: (payload: {
    kode_pameran: string;
    kode_cabang: string;
    terminal_id: string;
    cust_kode: string;
    is_employee: boolean;
    employee_discount_percent: number;
    global_discount_percent?: number;
    global_discount_amount?: number;
    event_code: string;
    promo_code: string;
    payment_method?: string;
    bank_code?: string;
    nama_bank?: string;
    payments?: Array<{ payment_method: string; bank_code?: string; nama_bank?: string; amount?: number }>;
    items: Array<{
      kode_produk: string;
      qty: number;
      override_price?: number;
      manual_discount_percent?: number;
      is_promo_bonus?: boolean;
    }>;
  }, signal?: AbortSignal) =>
    rawFetch<RepriceCartResult>('/api/v1/pos/cart/reprice', {
      method: 'POST',
      body: JSON.stringify(payload),
      signal,
    }),

  // Dynamic QRIS
  generateQRIS: (bankQrisRaw: string, amount: number, terminalId: string) =>
    rawFetch<QRISGenerateResult>('/api/v1/pos/qris/generate', {
      method: 'POST',
      body: JSON.stringify({
        bank_qris_raw: bankQrisRaw,
        amount,
        terminal_id: terminalId,
      }),
    }),

  // Dynamic Payment Config (t_pay_methode active + t_bank + t_bank_kode)
  getPaymentConfig: () =>
    rawFetch<{
      payment_methods: Array<{
        pay_id: number;
        pay_code: string;
        pay_name: string;
        method_key: string;
        lookup_id?: number | null;
        pay_category?: string | null;
        cash_payment: boolean;
        tax_status: string;
        tax_type: string;
        is_need_bank: boolean;
        is_need_refno: boolean;
        requires_employee: boolean;
        service_fee: number;
        is_active: boolean;
      }>;
      banks: Array<{
        bank_id: number;
        bank_code: string;
        bank_name: string;
        bank_branch?: string | null;
        bank_account_name?: string | null;
        bank_account_number?: string | null;
        bank_type?: string | null;
        bank_qris_nmid?: string | null;
        bank_qris_mid?: string | null;
        bank_qris_mcc?: string | null;
        bank_qris_raw?: string | null;
        bank_city?: string | null;
        bank_postal_code?: string | null;
        is_active: boolean;
      }>;
      bank_codes: Array<{
        bank_code: string;
        bank_name: string;
        category?: string | null;
        is_active: boolean;
      }>;
    }>('/api/v1/pos/payment-config'),

  // Sales Context (Store vs Event, PIC Event, Promo Event) & CRM Quick-Add Member
  getSalesContext: () =>
    rawFetch<import('../types/pos').POSSalesContext>('/api/v1/pos/sales-context'),

  checkEventSessions: () =>
    rawFetch<{ activated_count: number }>('/api/v1/pos/events/check-session', {
      method: 'POST',
    }),

  quickAddMember: (payload: {
    nama_customer: string;
    telepon_customer: string;
    alamat_customer?: string;
    is_member?: boolean;
    is_institution?: boolean;
  }) =>
    rawFetch<Customer>('/api/v1/pos/customers/quick-add', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  // Transactions
  createTransaction: (
    idempotencyKey: string,
    payload: {
      kode_pameran: string;
      kode_cabang: string;
      terminal_id: string;
      device_id: string;
      kode_sales_type?: number;
      pic_event_id?: number;
      event_code: string;
      promo_code: string;
      cust_kode: string;
      cust_name: string;
      cust_phone: string;
      is_employee: boolean;
      employee_discount_percent: number;
      global_discount_percent?: number;
      global_discount_amount?: number;
      kode_payment?: number;
      payment_method: string;
      uang: number;
      nama_bank?: string;
      nomor_rekening?: string;
      qris_payload?: string;
      keterangan?: string;
      redeem_points?: number;
      redeem_cashback?: number;
      items: Array<{
        kode_produk: string;
        qty: number;
        override_price?: number;
        manual_discount_percent?: number;
      }>;
      payments?: SalePaymentInput[];
    },
  ) =>
    rawFetch<SaleTransaction>('/api/v1/pos/transactions', {
      method: 'POST',
      headers: { 'X-Idempotency-Key': idempotencyKey },
      body: JSON.stringify(payload),
    }),

  holdTransaction: (payload: {
    kode_pameran: string;
    kode_cabang: string;
    cust_kode: string;
    cust_name: string;
    keterangan?: string;
    items: Array<{ kode_produk: string; qty: number }>;
  }) =>
    rawFetch<SaleTransaction>('/api/v1/pos/transactions/hold', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  listHeldTransactions: (kodePameran?: string) => {
    const qs = new URLSearchParams();
    if (kodePameran) qs.set('kode_pameran', kodePameran);
    return rawFetch<{ items: SaleTransaction[]; count: number }>(
      `/api/v1/pos/transactions/hold?${qs.toString()}`,
    );
  },

  voidTransaction: (kodePenjualan: string, payload: { kode_cabang: string; cancel_reason: string; approved_by?: string }) =>
    rawFetch<{ transaction: SaleTransaction }>(`/api/v1/pos/transactions/${encodeURIComponent(kodePenjualan)}/void`, {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  reprintReceipt: (
    kodePenjualan: string,
    opts?: { kodeCabang?: string; source?: string; supervisorPin?: string },
  ) =>
    rawFetch<{
      receipt: ReceiptPayload;
      reprint_count: number;
      reprinted_at: string;
      reprinted_by: string;
      source: string;
    }>(`/api/v1/pos/transactions/${encodeURIComponent(kodePenjualan)}/reprint`, {
      method: 'POST',
      body: JSON.stringify({
        kode_cabang: opts?.kodeCabang ?? '',
        source: opts?.source ?? 'POS',
        supervisor_pin: opts?.supervisorPin ?? '',
      }),
    }),
  getReceipt: (kodePenjualan: string, kodeCabang?: string) => {
    const qs = new URLSearchParams();
    if (kodeCabang) qs.set('kode_cabang', kodeCabang);
    return rawFetch<ReceiptPayload>(
      `/api/v1/pos/transactions/${encodeURIComponent(kodePenjualan)}/receipt?${qs.toString()}`,
    );
  },

  getPOSSettings: async () => {
    const res = await rawFetch<POSSettingsConfig>('/api/v1/pos/settings');
    if (res?.receipt_template) {
      saveCachedReceiptTemplate(res.receipt_template);
      saveCachedStoreBranding(res);
      saveCachedCashierPolicy(res);
    }
    return res;
  },
  getHardwareSetting: (terminalName: string) =>
    rawFetch<HardwareSettingConfig>(`/api/v1/pos/hardware-setting?terminal_name=${encodeURIComponent(terminalName)}`),
};

export interface HardwareSettingConfig {
  setting_id: number;
  terminal_name: string;

  // Tab 1: Customer Display (CFD)
  display_mode: string;
  customer_display_port: string;
  display_pairing_code: string;
  is_show_display: boolean;
  is_show_ads: boolean;

  // Tab 2: Printer Kasir (Printer Nota) + Identitas Toko & Logo Nota
  printer_name: string;
  report_printer_name: string;
  paper_size: string;
  print_mode: number;
  printer_connection_type: number;
  is_auto_cut: boolean;
  is_auto_print: boolean;
  raw_print_line_count: number;
  footer_message: string;
  shop_name_header: string;
  shop_address_header: string;
  logo_url: string;

  // Tab 3: Printer Label / Barcode
  label_printer_name: string;
  label_protocol: string;
  label_media_sensor: string;
  label_preset_name: string;
  label_cols: number;
  label_width_mm: number;
  label_height_mm: number;
  label_gap_col_mm: number;
  label_gap_row_mm: number;
  label_bm_offset_mm: number;
  label_offset_x_mm: number;
  label_offset_y_mm: number;
  label_dpi: number;
  label_darkness: number;
  label_speed: number;
  label_barcode_height: number;
  label_show_name: boolean;
  label_show_price: boolean;

  // Tab 4: Cash Drawer
  cash_drawer_port: string;
  is_auto_open_drawer: boolean;

  updated_at?: string;
  updated_by?: string;
}

export interface CommunicationSettingsConfig {
  smtp_host: string;
  smtp_port: number;
  smtp_user: string;
  smtp_pass: string;
  sender_name: string;
  is_ssl: boolean;
  wa_api_url: string;
  wa_api_token: string;
  wa_default_number: string;
  wa_send_mode?: 'gateway' | 'wa_me';
  wa_fallback_to_wame?: boolean;
  wa_auto_send_receipt?: boolean;
  wa_auth_mode?: 'crm_gateway' | 'evolution' | 'waha' | 'raw' | 'bearer' | 'x-api-key' | 'body';
  wa_session_name?: string;
  telegram_bot_token: string;
  telegram_chat_id: string;
  support_whatsapp_enabled?: boolean;
  support_whatsapp_supervisor_default?: string;
  support_whatsapp_helpdesk_number?: string;
}

export interface POSSettingsConfig {
  allow_negative_stock: boolean;
  require_shift_open: boolean;
  auto_print_receipt: boolean;
  auto_kick_drawer: boolean;
  allow_manual_discount: boolean;
  max_cashier_discount_pct: number;
  blind_closing?: boolean;
  shift_variance_tolerance?: number;
  block_close_if_held?: boolean;
  cash_drawer_limit?: number;
  cash_out_pin_threshold?: number;
  store_display_name: string;
  store_address: string;
  store_phone: string;
  receipt_header: string;
  receipt_footer: string;
  store_logo_url?: string;
  default_tax_ppn_pct: number;
  tax_inclusive: boolean;
  enable_loyalty_points: boolean;
  cfd_idle_interval_sec: number;
  receipt_template?: ReceiptTemplateConfig;
  idle_timeout_cashier_min?: number;
  idle_timeout_backoffice_min?: number;
  idle_warning_sec?: number;
  regional_locale?: string;
  regional_timezone?: string;
  regional_date_format?: string;
  regional_time_format?: string;
  regional_currency_code?: string;
}

export function getDisplayWSUrl(terminalId: string): string {
  const configured = (import.meta.env.VITE_WS_BASE_URL as string | undefined)?.replace(/\/$/, '');
  if (configured) {
    return `${configured}/ws/display/${encodeURIComponent(terminalId)}`;
  }
  const proto = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
  return `${proto}//${window.location.host}/ws/display/${encodeURIComponent(terminalId)}`;
}
