import { useAuthStore } from '../store/authStore';
import { APIError } from './api';
import type { Customer, Outlet, Pameran, Product, SaleDetail, UserRole } from '../types/pos';

const API_BASE = (import.meta.env.VITE_API_BASE_URL as string | undefined)?.replace(/\/$/, '') ?? '';

async function boFetch<T>(path: string, options: RequestInit = {}): Promise<T> {
  const token = useAuthStore.getState().accessToken;
  const headers = new Headers(options.headers);
  if (!headers.has('Content-Type') && options.body && !(options.body instanceof FormData)) {
    headers.set('Content-Type', 'application/json');
  }
  if (token) {
    // Auto-clear legacy oversized JWT (> 6 KB) that triggers Vite/Node HTTP 431
    if (token.length > 6144) {
      useAuthStore.getState().logout();
      if (typeof window !== 'undefined' && window.location.pathname !== '/login') {
        window.location.href = '/login';
      }
      throw new APIError(431, 'TOKEN_TOO_LARGE', 'Sesi lama terlalu besar. Silakan login ulang.');
    }
    headers.set('Authorization', `Bearer ${token}`);
  }
  const res = await fetch(`${API_BASE}${path}`, { ...options, headers });
  if (res.status === 431) {
    useAuthStore.getState().logout();
    if (typeof window !== 'undefined' && window.location.pathname !== '/login') {
      window.location.href = '/login';
    }
    throw new APIError(431, 'HEADER_TOO_LARGE', 'Header sesi terlalu besar (431). Silakan login ulang.');
  }
  const json = await res.json().catch(() => ({}));
  if (!res.ok) {
    const base = json.message ?? `Permintaan gagal (${res.status})`;
    const msg = json.detail ? `${base}: ${json.detail}` : base;
    throw new APIError(res.status, json.error ?? 'API_ERROR', msg);
  }
  return (json.data !== undefined ? json.data : json) as T;
}

export interface DashboardSummary {
  total_revenue: number;
  total_discount: number;
  total_cogs?: number;
  gross_profit?: number;
  profit_margin_pct?: number;
  transaction_count: number;
  held_count: number;
  void_count: number;
  active_products: number;
  total_customers: number;
  open_cashier_sessions: number;
  low_stock_count?: number;
  payment_breakdown: Array<{
    payment_method: string;
    tx_count: number;
    total_amount: number;
  }>;
  daily_trend?: Array<{
    tanggal: string;
    tx_count: number;
    total_gross: number;
    total_discount: number;
    grand_total: number;
  }>;
  top_products?: Array<{
    kode_produk: string;
    nama_produk: string;
    image_url?: string | null;
    total_qty: number;
    total_sales: number;
  }>;
  low_stock_items?: StockLocationRow[];
}

export interface PenjualanPameranRow {
  penjualan_id: number;
  kode_penjualan: string;
  tanggal: string;
  kode_pameran: string | null;
  nama_pameran: string;
  sales_type_name: string;
  event_code: string | null;
  nama_event: string;
  promotion_name: string;
  cust_kode: string | null;
  cust_name: string | null;
  cust_phone: string | null;
  status: string;
  total: number;
  diskon: number;
  grand_total: number;
  kode_payment_name: string;
  uang: number;
  kembalian: number;
  user_entry: string;
  waktu: string;
  payment_status: string;
}

export interface PenjualanPameranListResult {
  items: PenjualanPameranRow[];
  total_count: number;
  sum_total: number;
  sum_diskon: number;
  sum_grand_total: number;
}

export type Tier2TriggerType =
  | 'none'
  | 'qty_exceeds'
  | 'qty_history_quota'
  | 'amount_lte'
  | 'amount_gt';

export type Tier2ApplyMode = 'slab' | 'override';

export interface DiscountRuleItem {
  discount_id: number;
  discount_name: string;
  discount_type: string; // percentage, fixed, buy_x_get_y, bulk_discount
  promotion_id?: number | null;
  event_id?: number | null;
  discount_value: number;
  secondary_discount_value: number;
  max_discount_amount: number;
  min_purchase_amount: number;
  min_quantity: number;
  max_quantity?: number | null;
  applies_to: string; // all, product, category, invoice
  target_id: string | null;
  is_employee_only: boolean;
  is_first_purchase?: boolean;
  discount_code: string | null;
  usage_limit?: number | null;
  used_count?: number;
  customer_group: string; // all, member, silver, gold, platinum, employee, institution
  discount_day?: string;
  is_stackable?: boolean;
  priority?: number;
  is_active?: boolean;
  discount_start_date?: string | null;
  discount_end_date?: string | null;
  discount_start_time?: string | null;
  discount_end_time?: string | null;
  excluded_targets?: string[];
  tier2_trigger_type?: Tier2TriggerType | string;
  tier2_trigger_value?: number;
  tier2_apply_mode?: Tier2ApplyMode | string;
}

export interface EventItem {
  event_id: number;
  kode_event: string;
  nama_event: string;
  event_desc?: string | null;
  event_start_date?: string | null;
  event_end_date?: string | null;
  is_all_day?: boolean;
  event_start_time?: string | null;
  event_end_time?: string | null;
  event_closed_at?: string | null;
  is_active?: boolean;
  is_current_event: boolean;
  is_ongoing?: boolean;
  is_live_now?: boolean;
  event_status: string;
  cancel_reason?: string | null;
  event_sls_id?: number | null;
  pic_name?: string | null;
  pic_type?: string | null;
  event_sls_comm_prctg: number;
  promotion_ids?: number[];
}

export interface PromotionProgramRow {
  promotion_id: number;
  promotion_name: string;
  description?: string | null;
  promotion_type_id: number;
  promotion_type_name: string;
  start_date: string;
  end_date?: string | null; // kosong / null = evergreen
  active_days?: string[];
  start_time?: string | null;
  end_time?: string | null;
  is_active: boolean;
  print_di_nota: boolean;
  benefit_type: string;
  discount_id?: number | null;
  discount_name?: string | null;
  discount_percentage: number;
  discount_fixed_amount: number;
  cashback_amount: number;
  bogo_product_id?: string | null;
  bogo_product_name?: string | null;
  min_purchase_amount: number;
  max_discount_amount: number;
  remarks?: string | null;
  product_ids: string[];
  customer_targets: string[];
  location_codes: string[];
  event_codes: string[];
}

export interface OrgTenantOption {
  tenant_id: number;
  tenant_code: string;
  tenant_name: string;
}

export interface OrgEntityOption {
  entity_id: number;
  tenant_id: number;
  entity_code: string;
  entity_name: string;
}

export interface OrgBranchOption {
  branch_id: number;
  entity_id: number;
  branch_code: string;
  branch_name: string;
}

export interface OrgOutletOption {
  outlet_id: number;
  branch_id: number;
  outlet_code: string;
  outlet_name: string;
}

export interface OrgHierarchyResult {
  tenants: OrgTenantOption[];
  entities: OrgEntityOption[];
  branches: OrgBranchOption[];
  outlets: OrgOutletOption[];
}

export interface UserScopeDetail {
  scope_id: number;
  user_id: number;
  tenant_id: number | null;
  tenant_name: string;
  entity_id: number | null;
  entity_name: string;
  branch_id: number | null;
  branch_name: string;
  outlet_id: number | null;
  outlet_name: string;
  role_id: number | null;
  role_name: string;
}

export interface UserScopeInput {
  tenant_id: number;
  entity_id: number | null;
  branch_id: number | null;
  outlet_id: number | null;
  role_id: number;
}

export interface BackofficeUserRow {
  user_id: number;
  user_name: string;
  full_name: string | null;
  email: string | null;
  phone: string | null;
  active: boolean;
  role_id: number | null;
  role_name: string;
  user_scope_level: string | null;
  pin_code?: string | null;
  has_pin: boolean;
  scope_count: number;
  scope_summary?: string;
  branch_id: number | null;
  outlet_id: number | null;
  is_login?: boolean;
  last_login?: string | null;
  last_login_terminal: string | null;
}

export interface SalesReportResult {
  start_date: string;
  end_date: string;
  kode_pameran: string;
  transaction_count: number;
  total_gross: number;
  total_discount: number;
  grand_total: number;
  total_cogs?: number;
  gross_profit?: number;
  profit_margin_pct?: number;
  avg_basket_size: number;
  daily_trend: Array<{
    tanggal: string;
    tx_count: number;
    total_gross: number;
    total_discount: number;
    grand_total: number;
  }>;
  payment_breakdown: Array<{
    payment_method: string;
    tx_count: number;
    total_amount: number;
  }>;
  top_products: Array<{
    kode_produk: string;
    nama_produk: string;
    image_url?: string | null;
    total_qty: number;
    total_sales: number;
  }>;
}

export interface BackofficeMenuItem {
  menu_id: number;
  parent_id: number | null;
  parent_name?: string | null;
  menu_name: string;
  menu_caption?: string | null;
  menu_icon?: string | null;
  menu_url?: string | null;
  form_name?: string | null;
  web_route?: string;
  is_web_enabled?: boolean;
  menu_order: number;
  is_active: boolean;
  can_view: boolean;
  can_add: boolean;
  can_edit: boolean;
  can_delete: boolean;
}

export interface KategoriRow {
  id_kategori: number;
  nama_kategori: string;
}

export interface SuplierRow {
  kode_suplier: string;
  nama_suplier: string;
  alamat_suplier?: string | null;
  telepon_suplier?: string | null;
  kontak_suplier?: string | null;
  kota_suplier?: string | null;
  email_suplier?: string | null;
  is_active: boolean;
}

export interface PromotionTypeOption {
  promotion_type_id: number;
  promotion_type_name: string;
}

// export interface PromotionProgramRow {
//   promotion_id: number;
//   promotion_name: string;
//   description?: string | null;
//   promotion_type_id: number;
//   promotion_type_name: string;
//   start_date: string;
//   end_date: string;
//   is_active: boolean;
//   print_di_nota: boolean;
//   benefit_type: string;
//   discount_percentage: number;
//   discount_fixed_amount: number;
//   cashback_amount: number;
//   bogo_product_id?: string | null;
//   bogo_product_name?: string | null;
//   min_purchase_amount: number;
//   max_discount_amount: number;
//   remarks?: string | null;
//   product_ids: string[];
//   customer_targets: string[];
//   location_codes: string[];
//   event_codes: string[];
// }

export interface BankRow {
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
  bank_pameran_id?: number | null;
  is_active: boolean;
}

export interface BankCodeRow {
  bank_code: string;
  bank_name: string;
  category?: string | null;
  is_active: boolean;
}

export interface PaymentMethodRow {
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
}

export interface TerminalRow {
  terminal_id: number;
  terminal_code: string;
  terminal_name: string;
  outlet_id?: number | null;
  machine_name?: string | null;
  ip_address?: string | null;
  is_active: boolean;
}

export interface StockLocationRow {
  kode_cabang: string;
  kode_produk: string;
  kode_barcode?: string | null;
  nama_produk: string;
  qty_fisik: number;
  qty_booked: number;
  qty_available: number;
  rak_display?: string | null;
  harga: number;
}

export interface StockHistoryRow {
  tanggal: string;
  no_transaksi: string;
  kode_pameran: string;
  kode_produk: string;
  nama_produk: string;
  jumlah: number;
  keterangan: string;
}

export interface PembelianRow {
  no_faktur_beli: string;
  tanggal: string;
  kode_cabang: string;
  total_item: number;
  total_harga: number;
  status: string;
  keterangan: string;
  user_entry: string;
}

export interface ReturRow {
  nomor_retur: string;
  tanggal: string;
  kode_pameran: string;
  remark: string;
  user_entry: string;
}

export interface ReturnDetailRow {
  nomor_retur: string;
  kode_produk: string;
  nama_produk: string;
  jumlah: number;
  seq: number;
}

export interface StockOpnameResult {
  no_transaksi: string;
  kode_cabang: string;
  kode_produk: string;
  qty_sistem: number;
  qty_fisik_baru: number;
  selisih: number;
  keterangan: string;
}

export interface PaketDetailItem {
  kode_produk: string;
  nama_produk?: string;
  jumlah: number;
  harga: number;
  seq: number;
}

export interface PaketBundlingRow {
  kode_paket: string;
  nama_paket: string;
  satuan_paket: string;
  harga_paket: number;
  diskon_paket: number;
  pajak_paket: number;
  kode_event: string;
  remark: string;
  items: PaketDetailItem[];
}

export interface DeduksiReportRow {
  kode_penjualan: string;
  tanggal: string;
  kode_pameran: string;
  cust_kode: string;
  cust_name: string;
  cust_phone: string;
  amount: number;
  grand_total: number;
  keterangan: string;
  user_entry: string;
}

export interface EventCommissionRow {
  event_id: number;
  kode_event: string;
  nama_event: string;
  event_start_date?: string;
  event_end_date?: string;
  is_all_day?: boolean;
  event_start_time?: string;
  event_end_time?: string;
  sesi_jam?: string;
  event_status?: string;
  is_active?: boolean;
  sales_id: number;
  nama_pic: string;
  kode_customer: string;
  pic_type?: string;
  tx_count: number;
  total_omzet: number;
  commission_percentage: number;
  commission_amount: number;
  is_paid: boolean;
  paid_date: string;
}

export interface CFDAdRow {
  id: number;
  slot_name: string;
  target_level: string;
  target_id: string;
  media_url: string;
  is_active: boolean;
  show_idle: boolean;
  show_side: boolean;
  file_name: string;
  sort_order?: number;
  start_date?: string;
  end_date?: string;
  start_time?: string;
  end_time?: string;
}

export interface CFDUpsellItem {
  kode_produk: string;
  nama_produk: string;
  harga: number;
  image_url: string;
  promo_badge: string;
}

export interface CFDFeedbackRow {
  id: number;
  kode_penjualan: string;
  terminal_id: string;
  rating: number;
  comment: string;
  created_at: string;
}

export interface CFDFeedbackSummary {
  average_rating: number;
  total_count: number;
  items: CFDFeedbackRow[];
}

export interface CFDTickerRow {
  id: number;
  message: string;
  target_level: string;
  target_id: string;
  is_active: boolean;
}

export interface BroadcastMsgRow {
  id: number;
  target_level: string;
  target_id: string;
  message_text: string;
  start_time: string;
  end_time: string;
  is_active: boolean;
}

export type CFDLayoutMode = 'split_right' | 'split_left' | 'cinema_full' | 'spotlight_center';
export type CFDOrnamentType = 'none' | 'crescent' | 'ketupat' | 'flag' | 'stars';

export interface CFDTemplateRow {
  id: number;
  template_code: string;
  template_name: string;
  category: string;
  layout_mode: CFDLayoutMode;
  bg_from: string;
  bg_via: string;
  bg_to: string;
  accent_color: string;
  ornament: CFDOrnamentType;
  greeting_badge: string;
  headline: string;
  subheadline: string;
  ticker_override: string;
  show_clock: boolean;
  show_promos: boolean;
  show_broadcast: boolean;
  show_payment_badges: boolean;
  show_ticker: boolean;
  is_default: boolean;
  is_active: boolean;
}

export interface CFDTemplateScheduleRow {
  id: number;
  template_id: number;
  template_name?: string;
  template_code?: string;
  layout_mode?: CFDLayoutMode;
  accent_color?: string;
  schedule_name: string;
  start_date: string;
  end_date: string;
  start_time?: string;
  end_time?: string;
  repeat_yearly: boolean;
  priority: number;
  is_active: boolean;
}

export interface CFDSignagePayload {
  ads: CFDAdRow[];
  tickers: CFDTickerRow[];
  broadcasts: BroadcastMsgRow[];
  store_name?: string;
  store_address?: string;
  logo_url?: string;
  idle_interval_sec?: number;
  active_promos?: string[];
  show_thankyou_qr?: boolean;
  feedback_base_url?: string;
  upsell_products?: CFDUpsellItem[];
  active_template?: CFDTemplateRow | null;
  active_schedule_name?: string;
  templates?: CFDTemplateRow[];
  schedules?: CFDTemplateScheduleRow[];
}

export interface AuditLogRow {
  log_id: number;
  user_id: string;
  action_type: string;
  table_name: string;
  record_id: string;
  action_timestamp: string;
  old_value: string;
  new_value: string;
  ip_address: string;
  device_info: string;
  notes: string;
}

export interface SystemLogRow {
  log_id: number;
  log_time: string;
  username: string;
  machine_name?: string;
  module_name: string;
  event_category: string;
  description: string;
  error_message?: string;
  stack_trace?: string;
  app_version?: string;
  reference_id?: number | null;
}

export interface SystemLogSummary {
  total_in_range: number;
  total_all_rows: number;
  error_count: number;
  warning_count: number;
  transaction_count: number;
  auth_security_count: number;
  table_size_pretty: string;
  db_active_connections: number;
  indexes_count: number;
  categories: Array<{ category: string; count: number }>;
}

export interface SystemLogListResult {
  items: SystemLogRow[];
  count: number;
  summary?: SystemLogSummary;
}

export const backofficeApi = {
  dashboard: (params: { tgl_awal?: string; tgl_akhir?: string; kode_pameran?: string }) => {
    const qs = new URLSearchParams();
    if (params.tgl_awal) qs.set('tgl_awal', params.tgl_awal);
    if (params.tgl_akhir) qs.set('tgl_akhir', params.tgl_akhir);
    if (params.kode_pameran) qs.set('kode_pameran', params.kode_pameran);
    return boFetch<DashboardSummary>(`/api/v1/backoffice/dashboard?${qs.toString()}`);
  },

  stockIntelligence: (params?: { kode_cabang?: string; lookback_days?: number; target_cover_days?: number }) => {
    const qs = new URLSearchParams();
    if (params?.kode_cabang) qs.set('kode_cabang', params.kode_cabang);
    if (params?.lookback_days) qs.set('lookback_days', String(params.lookback_days));
    if (params?.target_cover_days) qs.set('target_cover_days', String(params.target_cover_days));
    return boFetch<StockIntelligenceResult>(`/api/v1/backoffice/reports/stock-intelligence?${qs.toString()}`);
  },

  fraudAlerts: (params?: { tgl_awal?: string; tgl_akhir?: string; kode_pameran?: string }) => {
    const qs = new URLSearchParams();
    if (params?.tgl_awal) qs.set('tgl_awal', params.tgl_awal);
    if (params?.tgl_akhir) qs.set('tgl_akhir', params.tgl_akhir);
    if (params?.kode_pameran) qs.set('kode_pameran', params.kode_pameran);
    return boFetch<FraudAlertsResult>(`/api/v1/backoffice/reports/fraud-alerts?${qs.toString()}`);
  },

  listPenjualanPameran: (params: {
    tgl_awal?: string;
    tgl_akhir?: string;
    kode_pameran?: string;
    kode_produk?: string;
    status?: string;
    q?: string;
    limit?: number;
    offset?: number;
  }) => {
    const qs = new URLSearchParams();
    if (params.tgl_awal) qs.set('tgl_awal', params.tgl_awal);
    if (params.tgl_akhir) qs.set('tgl_akhir', params.tgl_akhir);
    if (params.kode_pameran) qs.set('kode_pameran', params.kode_pameran);
    if (params.kode_produk) qs.set('kode_produk', params.kode_produk);
    if (params.status) qs.set('status', params.status);
    if (params.q) qs.set('q', params.q);
    if (params.limit) qs.set('limit', String(params.limit));
    if (params.offset) qs.set('offset', String(params.offset));
    return boFetch<PenjualanPameranListResult>(`/api/v1/backoffice/penjualan-pameran?${qs.toString()}`);
  },

  getPenjualanDetails: (kodePenjualan: string) =>
    boFetch<{ items: SaleDetail[]; count: number }>(
      `/api/v1/backoffice/penjualan-pameran/${encodeURIComponent(kodePenjualan)}/details`,
    ),

  listProducts: (params: { q?: string; status_aktif?: string; kode_cabang?: string; limit?: number }) => {
    const qs = new URLSearchParams();
    if (params.q) qs.set('q', params.q);
    if (params.status_aktif) qs.set('status_aktif', params.status_aktif);
    if (params.kode_cabang) qs.set('kode_cabang', params.kode_cabang);
    qs.set('limit', String(params.limit ?? 100));
    return boFetch<{ items: Product[]; count: number }>(`/api/v1/backoffice/products?${qs.toString()}`);
  },

  // Tambahkan di dalam object backofficeApi:
  getSupplierSalesReport: (params: {
    tgl_awal?: string;
    tgl_akhir?: string;
    kode_pameran?: string;
    q?: string;
  }) => {
    const qs = new URLSearchParams();
    if (params.tgl_awal) qs.set('tgl_awal', params.tgl_awal);
    if (params.tgl_akhir) qs.set('tgl_akhir', params.tgl_akhir);
    if (params.kode_pameran) qs.set('kode_pameran', params.kode_pameran);
    if (params.q) qs.set('q', params.q);
    return boFetch<{ items: SupplierSalesReportRow[]; count: number }>(
      `/api/v1/backoffice/reports/supplier-sales?${qs.toString()}`,
    );
  },
  getSupplierSalesDetails: (
    kodeSuplier: string,
    params: { tgl_awal?: string; tgl_akhir?: string; kode_pameran?: string },
  ) => {
    const qs = new URLSearchParams();
    if (params.tgl_awal) qs.set('tgl_awal', params.tgl_awal);
    if (params.tgl_akhir) qs.set('tgl_akhir', params.tgl_akhir);
    if (params.kode_pameran) qs.set('kode_pameran', params.kode_pameran);
    return boFetch<{ items: SupplierSalesDetailRow[]; count: number }>(
      `/api/v1/backoffice/reports/supplier-sales/${encodeURIComponent(kodeSuplier)}/details?${qs.toString()}`,
    );
  },

  getNextBarcode: () =>
    boFetch<{ kode_barcode: string; format: string }>('/api/v1/backoffice/products/next-barcode'),

  upsertProduct: (payload: {
    kode_produk: string;
    kode_barcode?: string;
    kode_isbn?: string;
    nama_produk: string;
    satuan?: string;
    harga: number;
    diskon: number;
    hpp: number;
    category?: string;
    kode_suplier?: string;
    nama_suplier?: string;
    status_aktif?: string;
    image_url?: string;
    kode_cabang?: string;
    initial_qty?: number;
  }) =>
    boFetch<Product>('/api/v1/backoffice/products', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  uploadProductImage: (kodeProduk: string, file: File) => {
    const fd = new FormData();
    fd.append('image', file);
    return boFetch<{ kode_produk: string; image_url: string }>(
      `/api/v1/backoffice/products/${encodeURIComponent(kodeProduk)}/image`,
      { method: 'POST', body: fd },
    );
  },

  setProductStatus: (kodeProduk: string, active: boolean) =>
    boFetch<{ kode_produk: string; active: boolean }>(
      `/api/v1/backoffice/products/${encodeURIComponent(kodeProduk)}/status`,
      { method: 'PATCH', body: JSON.stringify({ active }) },
    ),

  listPameran: () => boFetch<{ items: Pameran[]; count: number }>('/api/v1/backoffice/pameran'),
  upsertPameran: (payload: {
    kode_pameran: string;
    nama_pameran: string;
    is_current_event: boolean;
    tax_rate: number;
    service_charge_rate: number;
    rounding_mode?: string;
    rounding_value?: number;
    currency_symbol?: string;
    is_tax_included?: boolean;
    header_struk_1?: string;
    footer_struk_1?: string;
  }) =>
    boFetch<Pameran>('/api/v1/backoffice/pameran', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  listOutlets: () => boFetch<{ items: Outlet[]; count: number }>('/api/v1/backoffice/outlets'),
  upsertOutlet: (payload: {
    outlet_id?: number;
    outlet_code: string;
    outlet_name: string;
    outlet_type?: string;
    is_active: boolean;
    is_pkp: boolean;
    tax_rate: number;
    service_charge_rate: number;
    receipt_header?: string;
    receipt_footer?: string;
    use_sesi_kasir: boolean;
  }) =>
    boFetch<Outlet>('/api/v1/backoffice/outlets', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  listPromos: () => boFetch<{ items: DiscountRuleItem[]; count: number }>('/api/v1/backoffice/promos'),
  createPromo: (payload: {
    discount_id?: number;
    discount_name: string;
    discount_type: string;
    discount_value: number;
    secondary_discount_value?: number;
    max_discount_amount?: number;
    min_purchase_amount?: number;
    min_quantity?: number;
    max_quantity?: number | null;
    applies_to?: string;
    target_id?: string;
    is_employee_only?: boolean;
    is_first_purchase?: boolean;
    discount_code?: string;
    usage_limit?: number | null;
    customer_group?: string;
    discount_day?: string;
    is_stackable?: boolean;
    priority?: number;
    discount_start_date?: string;
    discount_end_date?: string;
    discount_start_time?: string;
    discount_end_time?: string;
    excluded_targets?: string[];
    tier2_trigger_type?: Tier2TriggerType;
    tier2_trigger_value?: number;
    tier2_apply_mode?: Tier2ApplyMode;
    is_active: boolean;
  }) =>
    boFetch<DiscountRuleItem>('/api/v1/backoffice/promos', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  togglePromo: (discountId: number, active: boolean) =>
    boFetch<{ discount_id: number; active: boolean }>(
      `/api/v1/backoffice/promos/${discountId}/status`,
      {
        method: 'PATCH',
        body: JSON.stringify({ active }),
      },
    ),

  listPromotionPrograms: () =>
    boFetch<{ items: PromotionProgramRow[]; count: number; types: PromotionTypeOption[] }>(
      '/api/v1/backoffice/promotion-programs',
    ),
  upsertPromotionProgram: (payload: {
    promotion_id?: number;
    promotion_name: string;
    description?: string;
    promotion_type_id: number;
    start_date: string;
    end_date?: string;
    active_days?: string[];
    start_time?: string;
    end_time?: string;
    is_active: boolean;
    print_di_nota: boolean;
    benefit_type: string;
    discount_id?: number | null;
    discount_percentage: number;
    discount_fixed_amount: number;
    cashback_amount: number;
    bogo_product_id?: string;
    min_purchase_amount: number;
    max_discount_amount: number;
    remarks?: string;
    product_ids: string[];
    customer_targets: string[];
    location_codes: string[];
    event_codes: string[];
  }) =>
    boFetch<PromotionProgramRow>('/api/v1/backoffice/promotion-programs', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  setPromotionProgramStatus: (promotionId: number, isActive: boolean) =>
    boFetch<{ promotion_id: number; is_active: boolean }>(
      `/api/v1/backoffice/promotion-programs/${promotionId}/status`,
      { method: 'PATCH', body: JSON.stringify({ is_active: isActive }) },
    ),

  listEvents: (params?: { ongoing?: boolean }) => {
    const qs = params?.ongoing ? '?ongoing=true' : '';
    return boFetch<{ items: EventItem[]; count: number }>(`/api/v1/backoffice/events${qs}`);
  },
  createEvent: (payload: {
    event_id?: number;
    kode_event: string;
    nama_event: string;
    event_desc?: string;
    event_start_date?: string;
    event_end_date?: string;
    is_all_day?: boolean;
    event_start_time?: string;
    event_end_time?: string;
    event_sls_id?: number | null;
    is_active?: boolean;
    is_current_event: boolean;
    event_status?: string;
    cancel_reason?: string;
    event_sls_comm_prctg?: number;
    promotion_ids?: number[];
  }) =>
    boFetch<EventItem>('/api/v1/backoffice/events', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  setEventStatus: (eventId: number, payload: { is_active: boolean; cancel_reason?: string }) =>
    boFetch<{ event_id: number; is_active: boolean }>(`/api/v1/backoffice/events/${eventId}/status`, {
      method: 'PATCH',
      body: JSON.stringify(payload),
    }),

  orgHierarchy: () => boFetch<OrgHierarchyResult>('/api/v1/backoffice/org-hierarchy'),
  listUsers: () => boFetch<{ items: BackofficeUserRow[]; count: number }>('/api/v1/backoffice/users'),
  listUserScopes: (userId: number) =>
    boFetch<{ items: UserScopeDetail[]; count: number }>(`/api/v1/backoffice/users/${userId}/scopes`),
  upsertUser: (payload: {
    user_id?: number;
    user_name: string;
    full_name: string;
    email?: string;
    phone?: string;
    password?: string;
    pin_code?: string;
    clear_pin?: boolean;
    role_id?: number | null;
    active: boolean;
    replace_scopes?: boolean;
    scopes?: UserScopeInput[];
  }) =>
    boFetch<BackofficeUserRow>('/api/v1/backoffice/users', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  setUserStatus: (userId: number, active: boolean) =>
    boFetch<{ user_id: number; active: boolean }>(`/api/v1/backoffice/users/${userId}/status`, {
      method: 'PATCH',
      body: JSON.stringify({ active }),
    }),
  resetUserCredentials: (
    userId: number,
    payload: { password?: string; pin_code?: string; clear_pin?: boolean },
  ) =>
    boFetch<{ user_id: number; has_pin: boolean }>(
      `/api/v1/backoffice/users/${userId}/reset-credentials`,
      {
        method: 'POST',
        body: JSON.stringify(payload),
      },
    ),
  deleteUser: (userId: number) =>
    boFetch<{ deleted_user_id: number }>(`/api/v1/backoffice/users/${userId}`, { method: 'DELETE' }),

  // Dynamic t_menu navigation, frmMasterMenu, & frmSettingAkses
  navigationMenus: () => boFetch<{ items: BackofficeMenuItem[]; count: number }>('/api/v1/backoffice/menus/navigation'),
  listAllMenus: () => boFetch<{ items: BackofficeMenuItem[]; count: number }>('/api/v1/backoffice/menus'),
  upsertMenu: (payload: {
    menu_id?: number;
    parent_id: number | null;
    menu_name: string;
    form_name: string;
    menu_url?: string;
    web_route?: string;
    is_web_enabled?: boolean;
    menu_order: number;
    menu_icon?: string;
    is_active: boolean;
  }) => boFetch<BackofficeMenuItem>('/api/v1/backoffice/menus', { method: 'POST', body: JSON.stringify(payload) }),
  deleteMenu: (menuId: number) =>
    boFetch<{ deleted_menu_id: number }>(`/api/v1/backoffice/menus/${menuId}`, { method: 'DELETE' }),
  standardizeMenus: () =>
    boFetch<{ updated_count: number; message: string }>('/api/v1/backoffice/menus/standardize', {
      method: 'POST',
    }),

  getRoleMenuAccess: (roleId: number) =>
    boFetch<{ items: BackofficeMenuItem[]; count: number; role_id: number }>(`/api/v1/backoffice/roles/${roleId}/menus`),
  saveRoleMenuAccess: (
    roleId: number,
    items: Array<{ menu_id: number; can_view: boolean; can_add: boolean; can_edit: boolean; can_delete: boolean }>,
    portal?: { access_mode?: 'BOTH' | 'BACKOFFICE_ONLY' | 'CASHIER_ONLY'; default_landing?: 'POS' | 'BACKOFFICE' },
  ) =>
    boFetch<{ role_id: number; saved_count: number }>(`/api/v1/backoffice/roles/${roleId}/menus`, {
      method: 'PUT',
      body: JSON.stringify({
        items,
        access_mode: portal?.access_mode,
        default_landing: portal?.default_landing,
      }),
    }),

  // setEventStatus: (eventId: number, payload: { is_active: boolean; cancel_reason?: string }) =>
  //   boFetch<{ event_id: number; is_active: boolean }>(`/api/v1/backoffice/events/${eventId}/status`, {
  //     method: 'PATCH',
  //     body: JSON.stringify(payload),
  //   }),
  // Company Setup (Tenant / Entity / Branch)
  upsertTenant: (payload: {
    tenant_id?: number;
    tenant_code: string;
    tenant_name: string;
    tenant_type?: string;
    base_currency_code?: string;
    brand_name?: string;
    legal_name?: string;
    is_active: boolean;
  }) => boFetch<OrgTenantOption>('/api/v1/backoffice/org/tenants', { method: 'POST', body: JSON.stringify(payload) }),
  upsertEntity: (payload: {
    entity_id?: number;
    tenant_id: number;
    entity_code: string;
    entity_name: string;
    legal_name?: string;
    npwp?: string;
    base_currency_code?: string;
    is_active: boolean;
  }) => boFetch<OrgEntityOption>('/api/v1/backoffice/org/entities', { method: 'POST', body: JSON.stringify(payload) }),
  upsertBranch: (payload: {
    branch_id?: number;
    entity_id: number;
    branch_code: string;
    branch_name: string;
    branch_type?: string;
    cost_center_code?: string;
    is_active: boolean;
  }) => boFetch<OrgBranchOption>('/api/v1/backoffice/org/branches', { method: 'POST', body: JSON.stringify(payload) }),

  // Migrated Master Data & Ops
  listCustomers: (q = '') =>
    boFetch<{ items: Customer[]; count: number }>(`/api/v1/backoffice/customers?q=${encodeURIComponent(q)}&limit=500`),
  upsertCustomer: (payload: {
    customer_id?: number;
    kode_customer: string;
    nama_customer: string;
    alamat_customer?: string;
    telepon_customer?: string;
    is_employee: boolean;
    is_institution: boolean;
    is_member: boolean;
    remark?: string;
  }) => boFetch<Customer>('/api/v1/backoffice/customers', { method: 'POST', body: JSON.stringify(payload) }),
  listCategories: () => boFetch<{ items: KategoriRow[]; count: number }>('/api/v1/backoffice/categories'),
  upsertCategory: (payload: { id_kategori?: number; nama_kategori: string }) =>
    boFetch<KategoriRow>('/api/v1/backoffice/categories', { method: 'POST', body: JSON.stringify(payload) }),
  listSuppliers: () => boFetch<{ items: SuplierRow[]; count: number }>('/api/v1/backoffice/suppliers'),
  upsertSupplier: (payload: SuplierRow) =>
    boFetch<SuplierRow>('/api/v1/backoffice/suppliers', { method: 'POST', body: JSON.stringify(payload) }),
  listBanks: (activeOnly = false) =>
    boFetch<{ items: BankRow[]; count: number }>(
      `/api/v1/backoffice/banks${activeOnly ? '?active_only=true' : ''}`,
    ),
  listBankCodes: (activeOnly = true) =>
    boFetch<{ items: BankCodeRow[]; count: number }>(
      `/api/v1/backoffice/bank-codes${activeOnly ? '?active_only=true' : ''}`,
    ),
  upsertBank: (payload: {
    bank_id?: number;
    bank_code: string;
    bank_name: string;
    bank_branch?: string;
    bank_account_name?: string;
    bank_account_number?: string;
    bank_type?: string;
    bank_qris_nmid?: string;
    bank_qris_mid?: string;
    bank_qris_mcc?: string;
    bank_qris_raw?: string;
    bank_city?: string;
    bank_postal_code?: string;
    is_active: boolean;
  }) => boFetch<BankRow>('/api/v1/backoffice/banks', { method: 'POST', body: JSON.stringify(payload) }),
  setBankStatus: (bankId: number, isActive: boolean) =>
    boFetch<{ bank_id: number; is_active: boolean }>(`/api/v1/backoffice/banks/${bankId}/status`, {
      method: 'PATCH',
      body: JSON.stringify({ is_active: isActive }),
    }),
  listPaymentMethods: (activeOnly = false) =>
    boFetch<{ items: PaymentMethodRow[]; count: number }>(
      `/api/v1/backoffice/payment-methods${activeOnly ? '?active_only=true' : ''}`,
    ),
  upsertPaymentMethod: (payload: {
    pay_id?: number;
    pay_code: string;
    pay_name: string;
    pay_category?: string;
    cash_payment: boolean;
    tax_status?: string;
    tax_type?: string;
    is_need_bank: boolean;
    is_need_refno: boolean;
    service_fee: number;
    is_active: boolean;
  }) =>
    boFetch<PaymentMethodRow>('/api/v1/backoffice/payment-methods', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  setPaymentMethodStatus: (payId: number, isActive: boolean) =>
    boFetch<{ pay_id: number; is_active: boolean }>(`/api/v1/backoffice/payment-methods/${payId}/status`, {
      method: 'PATCH',
      body: JSON.stringify({ is_active: isActive }),
    }),
  listTerminals: () => boFetch<{ items: TerminalRow[]; count: number }>('/api/v1/backoffice/terminals'),
  listStockReport: (kodeCabang = '') =>
    boFetch<{ items: StockLocationRow[]; count: number }>(
      `/api/v1/backoffice/stock-report?kode_cabang=${encodeURIComponent(kodeCabang)}`,
    ),
  recordStockOpname: (payload: {
    kode_cabang: string;
    kode_produk: string;
    qty_fisik_baru: number;
    keterangan?: string;
  }) =>
    boFetch<StockOpnameResult>('/api/v1/backoffice/stock-opname', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  listStockHistory: (kodePameran = '') =>
    boFetch<{ items: StockHistoryRow[]; count: number }>(
      `/api/v1/backoffice/stock-history?kode_pameran=${encodeURIComponent(kodePameran)}`,
    ),
  listPurchases: () => boFetch<{ items: PembelianRow[]; count: number }>('/api/v1/backoffice/purchases'),
  createPurchase: (payload: {
    no_faktur_beli?: string;
    kode_cabang: string;
    status?: string;
    keterangan?: string;
    items: Array<{
      kode_produk: string;
      qty: number;
      harga_beli: number;
      nama_produk?: string;
      satuan?: string;
      kode_isbn?: string;
      kode_barcode?: string;
      harga_jual?: number;
    }>;
  }) =>
    boFetch<PembelianRow>('/api/v1/backoffice/purchases', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  listReturns: () => boFetch<{ items: ReturRow[]; count: number }>('/api/v1/backoffice/returns'),
  createReturn: (payload: {
    kode_pameran?: string;
    kode_penjualan?: string;
    remark?: string;
    items: Array<{ kode_produk: string; jumlah: number }>;
  }) =>
    boFetch<ReturRow>('/api/v1/backoffice/returns', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  getReturnDetails: (nomorRetur: string) =>
    boFetch<{ items: ReturnDetailRow[]; count: number }>(
      `/api/v1/backoffice/returns/${encodeURIComponent(nomorRetur)}/details`,
    ),
  listSystemLogs: (params?: {
    start_date?: string;
    end_date?: string;
    category?: string;
    module?: string;
    search?: string;
    limit?: number;
  }) => {
    const qs = new URLSearchParams();
    if (params?.start_date) qs.set('start_date', params.start_date);
    if (params?.end_date) qs.set('end_date', params.end_date);
    if (params?.category && params.category !== 'ALL') qs.set('category', params.category);
    if (params?.module) qs.set('module', params.module);
    if (params?.search) qs.set('search', params.search);
    if (params?.limit) qs.set('limit', String(params.limit));
    const q = qs.toString();
    return boFetch<SystemLogListResult>(`/api/v1/backoffice/system-logs${q ? `?${q}` : ''}`);
  },
  purgeSystemLogs: (opts: { all?: boolean; older_than_days?: number }) => {
    const qs = new URLSearchParams();
    if (opts.all) qs.set('all', 'true');
    if (opts.older_than_days) qs.set('older_than_days', String(opts.older_than_days));
    return boFetch<{ deleted_rows: number; purge_all: boolean; older_than_days: number }>(
      `/api/v1/backoffice/system-logs?${qs.toString()}`,
      { method: 'DELETE' },
    );
  },
  emitTestSystemLog: (kind: 'info' | 'error' = 'info') =>
    boFetch<{ ok: boolean; message: string }>('/api/v1/backoffice/system-logs/test', {
      method: 'POST',
      body: JSON.stringify({ kind }),
    }),
  changePassword: (payload: { old_password: string; new_password: string }) =>
    boFetch<{ status: string; message?: string }>('/api/v1/backoffice/change-password', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  changePin: (payload: { current_password: string; new_pin_code: string }) =>
    boFetch<{ status: string; message?: string }>('/api/v1/backoffice/change-pin', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  listRoles: () => boFetch<{ items: UserRole[]; count: number }>('/api/v1/backoffice/roles'),
  upsertRole: (payload: {
    role_id?: number;
    role_name: string;
    description?: string;
    access_mode?: 'BOTH' | 'BACKOFFICE_ONLY' | 'CASHIER_ONLY';
    default_landing?: 'POS' | 'BACKOFFICE';
    can_cancel_transaction: boolean;
    can_edit_transaction: boolean;
    can_give_discount: boolean;
    can_issue_refund: boolean;
    can_manage_inventory: boolean;
    can_manage_users: boolean;
    can_view_reports: boolean;
    can_override_price: boolean;
    can_process_membership: boolean;
    clone_menu_from_role_id?: number;
    menu_preset?: string;
  }) =>
    boFetch<UserRole>('/api/v1/backoffice/roles', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  deleteRole: (roleId: number) =>
    boFetch<{ deleted_role_id: number }>(`/api/v1/backoffice/roles/${roleId}`, { method: 'DELETE' }),

  salesReport: (params: { tgl_awal?: string; tgl_akhir?: string; kode_pameran?: string }) => {
    const qs = new URLSearchParams();
    if (params.tgl_awal) qs.set('tgl_awal', params.tgl_awal);
    if (params.tgl_akhir) qs.set('tgl_akhir', params.tgl_akhir);
    if (params.kode_pameran) qs.set('kode_pameran', params.kode_pameran);
    return boFetch<SalesReportResult>(`/api/v1/backoffice/reports/sales?${qs.toString()}`);
  },

  // Paket B: Bundling, HRD Deduksi, PIC Event Commissions
  listPaket: () => boFetch<{ items: PaketBundlingRow[]; count: number }>('/api/v1/backoffice/paket'),
  upsertPaket: (payload: {
    kode_paket: string;
    nama_paket: string;
    satuan_paket?: string;
    harga_paket: number;
    diskon_paket: number;
    kode_event?: string;
    remark?: string;
    items: Array<{ kode_produk: string; jumlah: number; harga: number; seq?: number }>;
  }) => boFetch<PaketBundlingRow>('/api/v1/backoffice/paket', { method: 'POST', body: JSON.stringify(payload) }),
  deletePaket: (code: string) =>
    boFetch<{ deleted: string }>(`/api/v1/backoffice/paket/${encodeURIComponent(code)}`, { method: 'DELETE' }),

  listDeduksiReport: (params: { tgl_awal?: string; tgl_akhir?: string }) => {
    const qs = new URLSearchParams();
    if (params.tgl_awal) qs.set('tgl_awal', params.tgl_awal);
    if (params.tgl_akhir) qs.set('tgl_akhir', params.tgl_akhir);
    return boFetch<{ items: DeduksiReportRow[]; count: number }>(`/api/v1/backoffice/reports/deduksi?${qs.toString()}`);
  },

  listEventCommissions: (params: {
    tgl_awal?: string;
    tgl_akhir?: string;
    kode_event?: string;
    sales_id?: number;
  }) => {
    const qs = new URLSearchParams();
    if (params.tgl_awal) qs.set('tgl_awal', params.tgl_awal);
    if (params.tgl_akhir) qs.set('tgl_akhir', params.tgl_akhir);
    if (params.kode_event) qs.set('kode_event', params.kode_event);
    if (params.sales_id && params.sales_id > 0) qs.set('sales_id', String(params.sales_id));
    return boFetch<{ items: EventCommissionRow[]; count: number }>(
      `/api/v1/backoffice/reports/event-commissions?${qs.toString()}`,
    );
  },

  settleEventCommission: (payload: {
    event_id: number;
    sales_id: number;
    commission_percentage: number;
    commission_amount: number;
    is_paid: boolean;
  }) => boFetch<{ status: string }>('/api/v1/backoffice/reports/commissions/settle', { method: 'POST', body: JSON.stringify(payload) }),

  // Paket C: Smart CFD Signage, Broadcasts, & Enterprise Audit Trail
  manageCFDSignage: () => boFetch<CFDSignagePayload>('/api/v1/backoffice/cfd'),
  uploadCFDMedia: (file: File) => {
    const fd = new FormData();
    fd.append('media', file);
    return boFetch<{ media_url: string; file_name: string; media_type: 'image' | 'video' }>(
      '/api/v1/backoffice/cfd/media',
      { method: 'POST', body: fd },
    );
  },
  upsertCFDAd: (payload: Partial<CFDAdRow> & { slot_name: string; media_url: string }) =>
    boFetch<CFDAdRow>('/api/v1/backoffice/cfd/ads', { method: 'POST', body: JSON.stringify(payload) }),
  reorderCFDAds: (orderedIds: number[]) =>
    boFetch<{ reordered: number }>('/api/v1/backoffice/cfd/ads/reorder', {
      method: 'PUT',
      body: JSON.stringify({ ordered_ids: orderedIds }),
    }),
  deleteCFDAd: (id: number) =>
    boFetch<{ deleted_id: number }>(`/api/v1/backoffice/cfd/ads/${id}`, { method: 'DELETE' }),
  saveCFDPrefs: (payload: { idle_interval_sec: number; show_thankyou_qr: boolean; feedback_base_url: string }) =>
    boFetch<{ idle_interval_sec: number; show_thankyou_qr: boolean; feedback_base_url: string }>(
      '/api/v1/backoffice/cfd/prefs',
      { method: 'PUT', body: JSON.stringify(payload) },
    ),
  listCFDFeedback: (limit = 50) => boFetch<CFDFeedbackSummary>(`/api/v1/backoffice/cfd/feedback?limit=${limit}`),
  listCFDTemplates: () => boFetch<{ items: CFDTemplateRow[]; count: number }>('/api/v1/backoffice/cfd/templates'),
  upsertCFDTemplate: (payload: Partial<CFDTemplateRow> & { template_name: string }) =>
    boFetch<CFDTemplateRow>('/api/v1/backoffice/cfd/templates', { method: 'POST', body: JSON.stringify(payload) }),
  setDefaultCFDTemplate: (id: number) =>
    boFetch<{ default_template_id: number }>(`/api/v1/backoffice/cfd/templates/${id}/default`, { method: 'PUT' }),
  deleteCFDTemplate: (id: number) =>
    boFetch<{ deleted_id: number }>(`/api/v1/backoffice/cfd/templates/${id}`, { method: 'DELETE' }),
  listCFDTemplateSchedules: () =>
    boFetch<{ items: CFDTemplateScheduleRow[]; count: number }>('/api/v1/backoffice/cfd/schedules'),
  upsertCFDTemplateSchedule: (
    payload: Partial<CFDTemplateScheduleRow> & {
      template_id: number;
      schedule_name: string;
      start_date: string;
      end_date: string;
    },
  ) =>
    boFetch<CFDTemplateScheduleRow>('/api/v1/backoffice/cfd/schedules', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  deleteCFDTemplateSchedule: (id: number) =>
    boFetch<{ deleted_id: number }>(`/api/v1/backoffice/cfd/schedules/${id}`, { method: 'DELETE' }),
  sendDisplayCommand: (terminalId: string, command: 'CLOSE_DISPLAY' | 'REFRESH_SIGNAGE') =>
    boFetch<{ terminal_id: string; command: string; clients: number }>(
      `/api/v1/pos/display/${encodeURIComponent(terminalId)}/command`,
      { method: 'POST', body: JSON.stringify({ command }) },
    ),
  upsertCFDTicker: (payload: { id?: number; message: string; target_level?: string; target_id?: string; is_active: boolean }) =>
    boFetch<CFDTickerRow>('/api/v1/backoffice/cfd/tickers', { method: 'POST', body: JSON.stringify(payload) }),
  deleteCFDTicker: (id: number) =>
    boFetch<{ deleted_id: number }>(`/api/v1/backoffice/cfd/tickers/${id}`, { method: 'DELETE' }),
  upsertBroadcastMsg: (payload: { id?: number; message_text: string; target_level?: string; target_id?: string; is_active: boolean }) =>
    boFetch<BroadcastMsgRow>('/api/v1/backoffice/broadcasts', { method: 'POST', body: JSON.stringify(payload) }),
  deleteBroadcastMsg: (id: number) =>
    boFetch<{ deleted_id: number }>(`/api/v1/backoffice/broadcasts/${id}`, { method: 'DELETE' }),
  listAuditLogs: (params?: { table_name?: string; action_type?: string; limit?: number }) => {
    const qs = new URLSearchParams();
    if (params?.table_name) qs.set('table_name', params.table_name);
    if (params?.action_type) qs.set('action_type', params.action_type);
    if (params?.limit) qs.set('limit', String(params.limit));
    return boFetch<{ items: AuditLogRow[]; count: number }>(`/api/v1/backoffice/audit-logs?${qs.toString()}`);
  },

  getPOSSettings: () => boFetch<import('./api').POSSettingsConfig>('/api/v1/backoffice/pos-settings'),
  savePOSSettings: (payload: import('./api').POSSettingsConfig) =>
    boFetch<import('./api').POSSettingsConfig>('/api/v1/backoffice/pos-settings', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  upsertTerminal: (payload: {
    terminal_id?: number;
    terminal_code: string;
    terminal_name: string;
    outlet_id: number;
    machine_name?: string;
    ip_address?: string;
    mac_address?: string;
    is_active: boolean;
  }) =>
    boFetch<TerminalRow>('/api/v1/backoffice/terminals', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  setTerminalStatus: (terminalId: number, isActive: boolean) =>
    boFetch<{ terminal_id: number; is_active: boolean }>(`/api/v1/backoffice/terminals/${terminalId}/status`, {
      method: 'PATCH',
      body: JSON.stringify({ is_active: isActive }),
    }),
  listHardwareSettings: () =>
    boFetch<{ items: import('./api').HardwareSettingConfig[]; count: number }>('/api/v1/backoffice/hardware-settings'),
  saveHardwareSetting: (payload: Omit<import('./api').HardwareSettingConfig, 'setting_id' | 'updated_at' | 'updated_by'> & { setting_id?: number }) =>
    boFetch<import('./api').HardwareSettingConfig>('/api/v1/backoffice/hardware-settings', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  uploadReceiptLogo: (file: File) => {
    const fd = new FormData();
    fd.append('logo', file);
    return boFetch<{ logo_url: string }>('/api/v1/backoffice/hardware-settings/logo', {
      method: 'POST',
      body: fd,
    });
  },
  listSystemPrinters: () =>
    boFetch<{ printers: string[]; count: number; os: string }>('/api/v1/backoffice/hardware-settings/printers'),
  getCommunicationSettings: () =>
    boFetch<import('./api').CommunicationSettingsConfig>('/api/v1/backoffice/communication-settings'),
  saveCommunicationSettings: (payload: import('./api').CommunicationSettingsConfig) =>
    boFetch<import('./api').CommunicationSettingsConfig>('/api/v1/backoffice/communication-settings', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  testCommunicationEmail: (payload: {
    smtp_host: string;
    smtp_port: number;
    smtp_user: string;
    smtp_pass: string;
    sender_name: string;
    to_email?: string;
  }) =>
    boFetch<{ status: string; to: string }>('/api/v1/backoffice/communication-settings/test-email', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  // Super Admin Console (strictly role_id = 99, porting frmMDI.vb #Region "9. Developer Tools")
  listAppVersions: () =>
    boFetch<{ items: AppVersionRow[]; count: number }>('/api/v1/backoffice/dev/app-versions'),
  createAppVersion: (payload: {
    version_number: string;
    version_code?: number | null;
    download_url: string;
    release_note?: string;
    is_mandatory: boolean;
    is_active?: boolean;
  }) =>
    boFetch<AppVersionRow>('/api/v1/backoffice/dev/app-versions', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  updateAppVersionFlags: (id: number, payload: { is_active?: boolean; is_mandatory?: boolean }) =>
    boFetch<{ id: number; updated: boolean }>(`/api/v1/backoffice/dev/app-versions/${id}`, {
      method: 'PATCH',
      body: JSON.stringify(payload),
    }),
  executeQueryConsole: (payload: { sql: string; allow_write?: boolean; max_rows?: number }) =>
    boFetch<QueryConsoleResult>('/api/v1/backoffice/dev/query-console', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  previewResetTransactions: () =>
    boFetch<ResetTransactionsPreview>('/api/v1/backoffice/dev/reset-transactions/preview'),
  resetTransactions: (payload: { password: string; confirm_phrase: string }) =>
    boFetch<{ truncated_tables: string[]; message: string }>('/api/v1/backoffice/dev/reset-transactions', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
};

export interface AppVersionRow {
  id: number;
  version_number: string;
  version_code?: number | null;
  download_url: string;
  release_note: string;
  is_mandatory: boolean;
  is_active: boolean;
  release_date: string;
  created_by: string;
}

export interface QueryConsoleResult {
  mode: 'READ' | 'WRITE';
  columns: string[];
  rows: unknown[][];
  row_count: number;
  truncated: boolean;
  affected_rows: number;
  duration_ms: number;
  command_tag: string;
}

export interface TableRowCount {
  table_name: string;
  exists: boolean;
  row_count: number;
}

export interface ResetTransactionsPreview {
  transaction_tables: TableRowCount[];
  protected_tables: TableRowCount[];
}

export interface StockIntelligenceItem {
  kode_cabang: string;
  kode_produk: string;
  kode_barcode?: string | null;
  nama_produk: string;
  category?: string | null;
  image_url?: string | null;
  qty_available: number;
  harga: number;
  hpp: number;
  stock_value_hpp: number;
  sold_qty_period: number;
  avg_daily_sales: number;
  days_of_inventory: number;
  suggested_restock: number;
  last_sold_date?: string | null;
  days_since_last_sale?: number | null;
  status: 'OUT_OF_STOCK' | 'CRITICAL' | 'RESTOCK' | 'HEALTHY' | 'SLOW_MOVING' | 'DEAD_STOCK';
}

export interface StockIntelligenceResult {
  lookback_days: number;
  target_cover_days: number;
  kode_cabang: string;
  summary: {
    total_skus: number;
    out_of_stock_count: number;
    critical_restock_count: number;
    restock_soon_count: number;
    slow_moving_count: number;
    dead_stock_count: number;
    dead_stock_value_hpp: number;
    total_restock_units: number;
    total_restock_cost_hpp: number;
  };
  items: StockIntelligenceItem[];
}

export interface FraudAlertItem {
  id: string;
  category: 'VOID' | 'SHIFT_VARIANCE' | 'CASH_DRAWER_NO_SALE' | 'EXTREME_DISCOUNT' | 'PRICE_OVERRIDE' | 'MANUAL_DISCOUNT' | string;
  severity: 'HIGH' | 'MEDIUM' | 'LOW';
  timestamp: string;
  cashier: string;
  location: string;
  reference_no: string;
  kode_penjualan: string;
  amount: number;
  title: string;
  description: string;
}

export interface CashierRiskSummary {
  cashier: string;
  risk_level: 'HIGH' | 'MEDIUM' | 'LOW';
  risk_score: number;
  void_count: number;
  void_total: number;
  shift_variance_count: number;
  shift_variance_total: number;
  drawer_no_sale_count: number;
  extreme_discount_count: number;
  override_action_count: number;
}

export interface FraudAlertSummary {
  total_alerts: number;
  high_risk_count: number;
  medium_risk_count: number;
  void_count: number;
  void_total_amount: number;
  shift_variance_count: number;
  shift_shortage_total: number;
  drawer_no_sale_count: number;
  extreme_discount_count: number;
  override_action_count: number;
}

export interface FraudAlertsResult {
  start_date: string;
  end_date: string;
  kode_pameran: string;
  summary: FraudAlertSummary;
  cashiers: CashierRiskSummary[];
  items: FraudAlertItem[];
}

export interface SupplierSalesReportRow {
  kode_suplier: string;
  nama_suplier: string;
  kota_suplier: string;
  telepon_suplier: string;
  jumlah_faktur: number;
  jumlah_sku: number;
  total_qty: number;
  omzet_kotor: number;
  total_diskon_item: number;
  omzet_bersih: number;
  total_hpp: number;
}

export interface SupplierSalesDetailRow {
  tanggal: string;
  kode_penjualan: string;
  kode_produk: string;
  nama_produk: string;
  qty: number;
  harga: number;
  diskon_angka: number;
  harga_net: number;
  total: number;
  hpp: number;
}
