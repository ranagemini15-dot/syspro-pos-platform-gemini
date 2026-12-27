import { boFetch } from './client';
import { useAuthStore } from '../../store/authStore';

export interface SalesOrderSchedule {
  schedule_id: number;
  so_id: number;
  so_no?: string;
  term_seq: number;
  term_type: 'DP' | 'INSTALLMENT' | 'FINAL' | 'RETENTION';
  due_date: string;
  amount: number;
  paid_amount: number;
  status: string;
  notes?: string;
}

export interface PurchaseOrderSchedule {
  schedule_id: number;
  po_id: number;
  po_no?: string;
  schedule_kind: 'PAYMENT' | 'DELIVERY';
  term_seq: number;
  due_date: string;
  amount: number;
  qty_expected: number;
  status: string;
  notes?: string;
}

export interface UnbilledDOCandidate {
  do_id: number;
  do_no: string;
  so_id?: number;
  so_no?: string;
  do_date: string;
  kode_customer: string;
  customer_name: string;
  total_qty: number;
  est_amount: number;
  status: string;
}

export interface UnbilledGRNCandidate {
  grn_id: number;
  grn_no: string;
  po_id?: number;
  grn_date: string;
  kode_suplier: string;
  supplier_name: string;
  total_qty: number;
  total_cost: number;
  status: string;
}

export interface MktSettlementOrder {
  order_line_id: number;
  batch_id: number;
  marketplace_order_no: string;
  order_date: string;
  buyer_name: string;
  gross_amount: number;
  voucher_seller: number;
  shipping_subsidy: number;
  admin_fee: number;
  service_fee: number;
  pph22_amount: number;
  net_amount: number;
  status: string;
}

export interface MktSettlementBatch {
  batch_id: number;
  batch_no: string;
  platform: 'SHOPEE' | 'TOKOPEDIA' | 'TIKTOK' | 'LAZADA' | 'BLIBLI' | 'OTHER';
  store_name: string;
  period_start: string;
  period_end: string;
  total_orders: number;
  gross_sales: number;
  total_platform_fees: number;
  total_pph22: number;
  net_payout: number;
  status: string;
  journal_id?: number;
  notes?: string;
  posted_by?: string;
  created_by?: string;
  created_at: string;
  orders?: MktSettlementOrder[];
}

export interface FinGiroCheque {
  giro_id: number;
  giro_no: string;
  instrument_no: string;
  direction: 'INCOMING_AR' | 'OUTGOING_AP';
  instrument_type: 'GIRO' | 'CHEQUE';
  partner_code: string;
  partner_name: string;
  bank_name: string;
  issue_date: string;
  maturity_date: string;
  amount: number;
  discount_amount: number;
  bank_admin_fee: number;
  net_clearing_amount: number;
  ref_doc_type: string;
  ref_doc_no: string;
  status: string;
  clearing_date?: string;
  bounce_reason?: string;
  journal_id?: number;
  notes?: string;
  cleared_by?: string;
  created_by?: string;
}

export interface FinTaxInvoiceSeries {
  series_id: number;
  fiscal_year: number;
  prefix_code: string;
  start_no: number;
  end_no: number;
  current_no: number;
  remaining: number;
  is_active: boolean;
  notes?: string;
}

export interface FinTaxInvoice {
  tax_invoice_id: number;
  series_id?: number;
  tax_invoice_no: string;
  tx_code: string;
  replacement_seq: number;
  invoice_date: string;
  ar_invoice_id?: number;
  ar_invoice_no: string;
  buyer_npwp: string;
  buyer_nik: string;
  buyer_name: string;
  buyer_address: string;
  dpp_amount: number;
  ppn_rate: number;
  ppn_amount: number;
  ppnbm_amount: number;
  status: string;
  coretax_exported_at?: string;
  notes?: string;
  created_by?: string;
}

function comIdempKey(prefix: string): string {
  return `${prefix}-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
}

export const erpCommercialApi = {
  listSOSchedules: (soId?: number) =>
    boFetch<{ items: SalesOrderSchedule[] }>(`/api/v1/erp/commercial/so-schedules${soId ? `?so_id=${soId}` : ''}`),
  createSOSchedule: (payload: { so_id: number; term_seq?: number; term_type: string; due_date: string; amount: number; notes?: string }) =>
    boFetch<SalesOrderSchedule>('/api/v1/erp/commercial/so-schedules', { method: 'POST', body: JSON.stringify(payload) }),
  listPOSchedules: (poId?: number) =>
    boFetch<{ items: PurchaseOrderSchedule[] }>(`/api/v1/erp/commercial/po-schedules${poId ? `?po_id=${poId}` : ''}`),
  createPOSchedule: (payload: { po_id: number; schedule_kind: string; term_seq?: number; due_date: string; amount: number; qty_expected?: number; notes?: string }) =>
    boFetch<PurchaseOrderSchedule>('/api/v1/erp/commercial/po-schedules', { method: 'POST', body: JSON.stringify(payload) }),

  listUnbilledDOs: () => boFetch<{ items: UnbilledDOCandidate[] }>('/api/v1/erp/commercial/unbilled-dos'),
  consolidateDOsToAR: (payload: { do_ids: number[]; payment_term_days?: number; tax_rate?: number; description?: string }) =>
    boFetch<{ invoice_id: number; invoice_no: string; total_amount: number; linked_do_nos: string[] }>('/api/v1/erp/commercial/consolidate-ar', {
      method: 'POST',
      headers: { 'X-Idempotency-Key': comIdempKey('cons-ar') },
      body: JSON.stringify(payload),
    }),
  listUnbilledGRNs: () => boFetch<{ items: UnbilledGRNCandidate[] }>('/api/v1/erp/commercial/unbilled-grns'),
  consolidateGRNsToAP: (payload: { grn_ids: number[]; vendor_invoice_no?: string; billed_total?: number; tolerance_pct?: number; tax_rate?: number; description?: string }) =>
    boFetch<{ bill_id: number; bill_no: string; grn_total: number; billed_total: number; ppv_amount: number; match_status: string; linked_grn_nos: string[] }>('/api/v1/erp/commercial/consolidate-ap', {
      method: 'POST',
      headers: { 'X-Idempotency-Key': comIdempKey('cons-ap') },
      body: JSON.stringify(payload),
    }),

  listMktBatches: (platform?: string) =>
    boFetch<{ items: MktSettlementBatch[] }>(`/api/v1/erp/commercial/marketplace/batches${platform ? `?platform=${platform}` : ''}`),
  getMktBatch: (id: number) => boFetch<MktSettlementBatch>(`/api/v1/erp/commercial/marketplace/batches/${id}`),
  importMktBatchCSV: (payload: { platform: string; store_name: string; period_start: string; period_end: string; notes?: string; csv_content: string }) =>
    boFetch<MktSettlementBatch>('/api/v1/erp/commercial/marketplace/batches/import-csv', { method: 'POST', body: JSON.stringify(payload) }),
  postMktBatch: (id: number) =>
    boFetch<MktSettlementBatch>(`/api/v1/erp/commercial/marketplace/batches/${id}/post`, {
      method: 'POST',
      headers: { 'X-Idempotency-Key': comIdempKey(`mks-post-${id}`) },
    }),

  listGiros: (status?: string) =>
    boFetch<{ items: FinGiroCheque[] }>(`/api/v1/erp/commercial/giros${status ? `?status=${status}` : ''}`),
  getGiro: (id: number) => boFetch<FinGiroCheque>(`/api/v1/erp/commercial/giros/${id}`),
  createGiro: (payload: {
    instrument_no: string; direction: 'INCOMING_AR' | 'OUTGOING_AP'; instrument_type: 'GIRO' | 'CHEQUE';
    partner_code: string; partner_name: string; bank_name: string; issue_date?: string; maturity_date: string;
    amount: number; ref_doc_type?: string; ref_doc_no?: string; notes?: string;
  }) => boFetch<FinGiroCheque>('/api/v1/erp/commercial/giros', { method: 'POST', body: JSON.stringify(payload) }),
  depositGiro: (id: number) => boFetch<FinGiroCheque>(`/api/v1/erp/commercial/giros/${id}/deposit`, { method: 'POST' }),
  clearGiro: (id: number, payload: { clearing_date?: string; discount_amount?: number; bank_admin_fee?: number }) =>
    boFetch<FinGiroCheque>(`/api/v1/erp/commercial/giros/${id}/clear`, {
      method: 'POST',
      headers: { 'X-Idempotency-Key': comIdempKey(`gir-clr-${id}`) },
      body: JSON.stringify(payload),
    }),
  bounceGiro: (id: number, bounce_reason: string) =>
    boFetch<FinGiroCheque>(`/api/v1/erp/commercial/giros/${id}/bounce`, { method: 'POST', body: JSON.stringify({ bounce_reason }) }),

  listTaxSeries: () => boFetch<{ items: FinTaxInvoiceSeries[] }>('/api/v1/erp/commercial/tax-series'),
  createTaxSeries: (payload: { fiscal_year: number; prefix_code: string; start_no: number; end_no: number; notes?: string }) =>
    boFetch<FinTaxInvoiceSeries>('/api/v1/erp/commercial/tax-series', { method: 'POST', body: JSON.stringify(payload) }),
  listTaxInvoices: (status?: string) =>
    boFetch<{ items: FinTaxInvoice[] }>(`/api/v1/erp/commercial/tax-invoices${status ? `?status=${status}` : ''}`),
  issueTaxInvoice: (payload: {
    series_id: number; tx_code: string; invoice_date?: string; ar_invoice_id?: number;
    buyer_npwp?: string; buyer_nik?: string; buyer_name: string; buyer_address?: string;
    dpp_amount: number; ppn_rate: number; notes?: string;
  }) =>
    boFetch<FinTaxInvoice>('/api/v1/erp/commercial/tax-invoices/issue', {
      method: 'POST',
      headers: { 'X-Idempotency-Key': comIdempKey('ti-issue') },
      body: JSON.stringify(payload),
    }),
  replaceTaxInvoice: (id: number, payload: { invoice_date?: string; dpp_amount?: number; ppn_rate?: number; notes?: string }) =>
    boFetch<FinTaxInvoice>(`/api/v1/erp/commercial/tax-invoices/${id}/replace`, { method: 'POST', body: JSON.stringify(payload) }),
  cancelTaxInvoice: (id: number, notes: string) =>
    boFetch<FinTaxInvoice>(`/api/v1/erp/commercial/tax-invoices/${id}/cancel`, { method: 'POST', body: JSON.stringify({ notes }) }),
  downloadCoreTaxXML: async (tin = '0000000000000000') => {
    const token = useAuthStore.getState().accessToken;
    const res = await fetch(`/api/v1/erp/commercial/tax-invoices/export-coretax-xml?tin=${encodeURIComponent(tin)}`, {
      headers: token ? { Authorization: `Bearer ${token}` } : {},
    });
    if (!res.ok) throw new Error('Gagal mengunduh XML CoreTax');
    const blob = await res.blob();
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `coretax-efaktur-${new Date().toISOString().slice(0, 10)}.xml`;
    a.click();
    URL.revokeObjectURL(url);
  },
};
