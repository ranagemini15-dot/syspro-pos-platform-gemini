import { boFetch } from './client';
import type { ASNShipment, GoodsReceipt, PurchaseOrder } from './scmApi';

export type SupplierSubRole = 'OWNER' | 'SALES_OPS' | 'FINANCE' | 'WAREHOUSE';

export interface SupplierPortalAccount {
  user_id: number;
  tenant_id: number;
  supplier_code: string;
  supplier_name?: string;
  user_name: string;
  full_name: string;
  email?: string;
  phone?: string;
  supplier_sub_role: SupplierSubRole | string;
  is_active: boolean;
  created_at?: string | null;
}

export interface SupplierPortalProfile {
  kode_suplier: string;
  nama_suplier: string;
  kota_suplier?: string;
  telepon_suplier?: string;
  email_suplier?: string;
  kontak_suplier?: string;
  business_model: 'OUTRIGHT' | 'CONSIGNMENT' | 'HYBRID' | string;
  portal_enabled: boolean;
  portal_show_retail_price: boolean;
  lead_time_days: number;
  payment_terms_days: number;
  min_order_qty: number;
  supplier_sub_role: SupplierSubRole | string;
}

export interface SupplierPortalOverview {
  profile: SupplierPortalProfile;
  start_date: string;
  end_date: string;
  total_sku: number;
  total_stock_qty: number;
  total_stock_value_hpp: number;
  qty_sold_period: number;
  total_hpp_period: number;
  omzet_bersih_period?: number;
  qty_grn_period: number;
  val_grn_period: number;
  sell_through_pct: number;
  out_of_stock_count: number;
  low_stock_count: number;
  dead_stock_count: number;
  open_po_count: number;
  posted_grn_count: number;
}

export interface SupplierPortalStockRow {
  kode_produk: string;
  kode_barcode?: string;
  nama_produk: string;
  category?: string;
  hpp: number;
  retail_price?: number;
  qty_stock: number;
  stock_value_hpp: number;
  qty_sold_30d: number;
  avg_daily_sales: number;
  doi_days: number | null;
  sell_through_30d_pct: number;
  stock_status: 'OUT_OF_STOCK' | 'LOW_STOCK' | 'DEAD_STOCK' | 'HEALTHY' | string;
  suggested_restock_qty: number;
  warehouses?: Array<{ warehouse_name: string; qty: number }>;
}

export type SettlementFilterMode = 'UNSETTLED' | 'SETTLED' | 'ALL';
export type SettlementCalcBasis = 'HPP' | 'OMZET_MARGIN';

export interface SupplierPortalSalesRow {
  kode_produk: string;
  nama_produk: string;
  tanggal?: string;
  invoice_no?: string;
  outlet_name?: string;
  settlement_no?: string;
  settlement_status?: string;
  qty_sold: number;
  unit_hpp: number;
  total_hpp: number;
  retail_price?: number;
  diskon_item?: number;
  omzet_bersih?: number;
}

export interface SupplierPortalSalesResult {
  mode: 'sku' | 'detail';
  settlement_filter: SettlementFilterMode | string;
  start_date: string;
  end_date: string;
  show_retail_price: boolean;
  total_qty: number;
  total_hpp: number;
  total_omzet_bersih?: number;
  already_settled_qty: number;
  already_settled_hpp: number;
  items: SupplierPortalSalesRow[];
}

export interface SupplierSettlementSKU {
  kode_produk: string;
  nama_produk: string;
  qty_sold: number;
  unit_hpp: number;
  total_hpp: number;
  retail_net?: number;
  line_payable?: number;
}

export interface SupplierSettlementLine {
  line_id: number;
  settlement_id: number;
  kode_penjualan: string;
  sale_date: string;
  outlet_name?: string;
  kode_produk: string;
  nama_produk: string;
  qty_sold: number;
  unit_hpp: number;
  total_hpp: number;
  retail_net?: number;
  line_payable?: number;
}

export interface SupplierSettlement {
  settlement_id: number;
  tenant_id: number;
  settlement_no: string;
  kode_suplier: string;
  supplier_name: string;
  business_model: string;
  period_start: string;
  period_end: string;
  total_transactions: number;
  total_sku: number;
  total_qty_sold: number;
  total_hpp_payable: number;
  total_retail_net?: number;
  calc_basis?: SettlementCalcBasis | string;
  margin_pct?: number;
  store_margin_amount?: number;
  gross_payable_amount?: number;
  deduction_amount: number;
  deduction_note?: string;
  net_payable_amount: number;
  status: 'CLOSED' | 'SUPPLIER_CONFIRMED' | 'PAID' | 'VOIDED' | string;
  notes?: string;
  closed_by?: string;
  closed_at: string;
  supplier_confirmed_by?: string;
  supplier_confirmed_at?: string | null;
  supplier_note?: string;
  paid_at?: string | null;
  paid_by?: string;
  payment_method?: string;
  payment_ref?: string;
  payment_proof_url?: string;
  voided_at?: string | null;
  voided_by?: string;
  void_reason?: string;
  show_retail_price?: boolean;
  sku_summary?: SupplierSettlementSKU[];
  lines?: SupplierSettlementLine[];
}

export interface SupplierSettlementPreview {
  kode_suplier: string;
  supplier_name: string;
  business_model: string;
  default_calc_basis: SettlementCalcBasis | string;
  default_margin_pct: number;
  calc_basis: SettlementCalcBasis | string;
  margin_pct: number;
  period_start: string;
  period_end: string;
  last_settlement_no?: string;
  last_settlement_period_end?: string;
  last_settlement_status?: string;
  next_suggested_start_date?: string;
  unsettled_tx_count: number;
  unsettled_sku_count: number;
  unsettled_qty: number;
  unsettled_hpp: number;
  unsettled_retail_net: number;
  store_margin_amount: number;
  gross_payable_amount: number;
  already_settled_qty: number;
  already_settled_hpp: number;
  skus: SupplierSettlementSKU[];
}

export interface SupplierPortalPORow {
  po_id: number;
  po_number: string;
  po_date: string;
  expected_date?: string;
  warehouse_name?: string;
  status: string;
  supplier_ack_status?: 'PENDING' | 'ACKNOWLEDGED' | 'PARTIAL_ACK' | 'REJECTED' | string;
  supplier_eta_date?: string;
  supplier_ack_by?: string;
  supplier_ack_note?: string;
  asn_count?: number;
  total_items: number;
  total_qty_order: number;
  total_qty_recv: number;
  grand_total: number;
  notes?: string;
}

export interface SupplierPortalGRNRow {
  grn_id: number;
  grn_number: string;
  grn_date: string;
  po_number?: string;
  asn_number?: string;
  reference_doc_no?: string;
  warehouse_name?: string;
  status: string;
  has_discrepancy?: boolean;
  discrepancy_summary?: string;
  total_items: number;
  total_qty_recv: number;
  grand_total: number;
  notes?: string;
}

export interface SupplierPortalOrdersResult {
  purchase_orders: SupplierPortalPORow[];
  goods_receipts: SupplierPortalGRNRow[];
}

export const supplierPortalApi = {
  // Admin management (/api/v1/backoffice/suppliers/*)
  listSupplierPortalAccounts: (kodeSuplier: string) =>
    boFetch<{ items: SupplierPortalAccount[]; count: number }>(
      `/api/v1/backoffice/suppliers/${encodeURIComponent(kodeSuplier)}/accounts`,
    ),

  upsertSupplierPortalAccount: (
    kodeSuplier: string,
    payload: {
      user_id?: number;
      user_name: string;
      full_name: string;
      email?: string;
      phone?: string;
      password?: string;
      supplier_sub_role?: SupplierSubRole | string;
      is_active?: boolean;
    },
  ) =>
    boFetch<SupplierPortalAccount>(
      `/api/v1/backoffice/suppliers/${encodeURIComponent(kodeSuplier)}/accounts`,
      { method: 'POST', body: JSON.stringify({ ...payload, supplier_code: kodeSuplier }) },
    ),

  setSupplierPortalAccountStatus: (userId: number, isActive: boolean) =>
    boFetch<{ user_id: number; is_active: boolean }>(
      `/api/v1/backoffice/suppliers/accounts/${userId}/status`,
      { method: 'PATCH', body: JSON.stringify({ is_active: isActive }) },
    ),

  resetSupplierPortalPassword: (userId: number, password: string) =>
    boFetch<{ user_id: number; reset: boolean }>(
      `/api/v1/backoffice/suppliers/accounts/${userId}/reset-password`,
      { method: 'POST', body: JSON.stringify({ password }) },
    ),

  // B2B Supplier Portal endpoints (/api/v1/supplier/*)
  getSupplierPortalOverview: (params?: { start_date?: string; end_date?: string }) => {
    const qs = new URLSearchParams();
    if (params?.start_date) qs.set('start_date', params.start_date);
    if (params?.end_date) qs.set('end_date', params.end_date);
    const q = qs.toString();
    return boFetch<SupplierPortalOverview>(`/api/v1/supplier/overview${q ? `?${q}` : ''}`);
  },

  listSupplierPortalStock: (params?: { search?: string; status?: string }) => {
    const qs = new URLSearchParams();
    if (params?.search) qs.set('search', params.search);
    if (params?.status && params.status !== 'ALL') qs.set('status', params.status);
    const q = qs.toString();
    return boFetch<{ items: SupplierPortalStockRow[]; count: number }>(
      `/api/v1/supplier/stock${q ? `?${q}` : ''}`,
    );
  },

  listSupplierPortalSales: (params?: {
    start_date?: string;
    end_date?: string;
    mode?: 'sku' | 'detail';
    settlement_filter?: SettlementFilterMode;
  }) => {
    const qs = new URLSearchParams();
    if (params?.start_date) qs.set('start_date', params.start_date);
    if (params?.end_date) qs.set('end_date', params.end_date);
    if (params?.mode) qs.set('mode', params.mode);
    if (params?.settlement_filter) qs.set('settlement_filter', params.settlement_filter);
    const q = qs.toString();
    return boFetch<SupplierPortalSalesResult>(`/api/v1/supplier/sales${q ? `?${q}` : ''}`);
  },

  listSupplierPortalOrders: () => boFetch<SupplierPortalOrdersResult>('/api/v1/supplier/orders'),

  getSupplierPortalPODetail: (poId: number) =>
    boFetch<PurchaseOrder>(`/api/v1/supplier/orders/po/${poId}`),

  acknowledgeSupplierPortalPO: (
    poId: number,
    payload: { ack_status: 'ACKNOWLEDGED' | 'PARTIAL_ACK' | 'REJECTED'; eta_date?: string; note?: string },
  ) =>
    boFetch<PurchaseOrder>(`/api/v1/supplier/orders/po/${poId}/acknowledge`, {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  getSupplierPortalGRNDetail: (grnId: number) =>
    boFetch<GoodsReceipt>(`/api/v1/supplier/orders/grn/${grnId}`),

  listSupplierPortalASNs: (q?: string) =>
    boFetch<{ items: ASNShipment[]; count: number }>(
      `/api/v1/supplier/asns${q ? `?q=${encodeURIComponent(q)}` : ''}`,
    ),

  getSupplierPortalASN: (asnId: number) =>
    boFetch<ASNShipment>(`/api/v1/supplier/asns/${asnId}`),

  createSupplierPortalASN: (payload: {
    po_id: number;
    supplier_sj_no?: string;
    ship_date?: string;
    eta_date?: string;
    carrier_name?: string;
    tracking_no?: string;
    driver_name?: string;
    driver_phone?: string;
    total_colli?: number;
    notes?: string;
    items: Array<{
      po_item_id?: number | null;
      kode_produk: string;
      qty_shipped: number;
      batch_no?: string;
      expiry_date?: string;
      notes?: string;
    }>;
  }) =>
    boFetch<ASNShipment>('/api/v1/supplier/asns', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  cancelSupplierPortalASN: (asnId: number) =>
    boFetch<ASNShipment>(`/api/v1/supplier/asns/${asnId}/cancel`, { method: 'POST' }),

  // Supplier Portal Settlements (/api/v1/supplier/settlements/*)
  listSupplierPortalSettlements: (params?: { status?: string; q?: string }) => {
    const qs = new URLSearchParams();
    if (params?.status && params.status !== 'ALL') qs.set('status', params.status);
    if (params?.q) qs.set('q', params.q);
    const s = qs.toString() ? `?${qs.toString()}` : '';
    return boFetch<{ items: SupplierSettlement[]; count: number }>(`/api/v1/supplier/settlements${s}`);
  },
  getSupplierPortalSettlement: (settlementId: number) =>
    boFetch<SupplierSettlement>(`/api/v1/supplier/settlements/${settlementId}`),
  confirmSupplierPortalSettlement: (settlementId: number, note?: string) =>
    boFetch<SupplierSettlement>(`/api/v1/supplier/settlements/${settlementId}/confirm`, {
      method: 'POST',
      body: JSON.stringify({ note: note || '' }),
    }),

  // Backoffice Admin Supplier Sales Closing & Settlement (/api/v1/backoffice/scm/settlements/*)
  previewSupplierSettlement: (params: {
    kode_suplier: string;
    period_start: string;
    period_end: string;
    calc_basis?: SettlementCalcBasis | string;
    margin_pct?: number;
  }) => {
    const qs = new URLSearchParams({
      kode_suplier: params.kode_suplier,
      period_start: params.period_start,
      period_end: params.period_end,
    });
    if (params.calc_basis) qs.set('calc_basis', params.calc_basis);
    if (params.margin_pct !== undefined) qs.set('margin_pct', String(params.margin_pct));
    return boFetch<SupplierSettlementPreview>(`/api/v1/backoffice/scm/settlements/preview?${qs.toString()}`);
  },
  listBackofficeSupplierSettlements: (params?: { kode_suplier?: string; status?: string; q?: string }) => {
    const qs = new URLSearchParams();
    if (params?.kode_suplier) qs.set('kode_suplier', params.kode_suplier);
    if (params?.status && params.status !== 'ALL') qs.set('status', params.status);
    if (params?.q) qs.set('q', params.q);
    const s = qs.toString() ? `?${qs.toString()}` : '';
    return boFetch<{ items: SupplierSettlement[]; count: number }>(`/api/v1/backoffice/scm/settlements${s}`);
  },
  getBackofficeSupplierSettlement: (settlementId: number) =>
    boFetch<SupplierSettlement>(`/api/v1/backoffice/scm/settlements/${settlementId}`),
  createSupplierSettlement: (payload: {
    kode_suplier: string;
    period_start: string;
    period_end: string;
    calc_basis?: SettlementCalcBasis | string;
    margin_pct?: number;
    deduction_amount?: number;
    deduction_note?: string;
    notes?: string;
  }) =>
    boFetch<SupplierSettlement>('/api/v1/backoffice/scm/settlements', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  markSupplierSettlementPaid: (
    settlementId: number,
    payload: { payment_method: string; payment_ref: string; payment_proof_url?: string; notes?: string },
  ) =>
    boFetch<SupplierSettlement>(`/api/v1/backoffice/scm/settlements/${settlementId}/pay`, {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  voidSupplierSettlement: (settlementId: number, void_reason: string) =>
    boFetch<SupplierSettlement>(`/api/v1/backoffice/scm/settlements/${settlementId}/void`, {
      method: 'POST',
      body: JSON.stringify({ void_reason }),
    }),
  uploadSettlementPaymentProof: (file: File) => {
    const fd = new FormData();
    fd.append('proof', file);
    return boFetch<{ proof_url: string }>('/api/v1/backoffice/scm/settlements/payment-proof', {
      method: 'POST',
      body: fd,
    });
  },
};
