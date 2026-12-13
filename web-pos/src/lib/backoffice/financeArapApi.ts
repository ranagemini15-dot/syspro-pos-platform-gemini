import { boFetch } from './client';

export interface FinBillingLineInput {
  account_id: number;
  item_desc: string;
  qty?: number;
  unit_price: number;
  event_code?: string;
  cost_center?: string;
}

export interface FinBillingLine {
  line_id: number;
  line_no: number;
  account_id: number;
  account_code: string;
  account_name: string;
  item_desc: string;
  qty: number;
  unit_price: number;
  foreign_amount: number;
  base_amount: number;
  event_code?: string | null;
  cost_center?: string | null;
}

export interface FinARInvoice {
  invoice_id: number;
  invoice_no: string;
  tenant_id: number;
  entity_id: number;
  branch_id?: number | null;
  outlet_id?: number | null;
  customer_code: string;
  customer_name: string;
  invoice_date: string;
  due_date: string;
  payment_term_days: number;
  currency_code: string;
  exchange_rate: number;
  subtotal_foreign: number;
  tax_foreign: number;
  total_foreign: number;
  subtotal_base: number;
  tax_base: number;
  total_base: number;
  paid_foreign_amount: number;
  paid_base_amount: number;
  remaining_base: number;
  tax_code: string;
  tax_rate: number;
  event_id?: number | null;
  booking_code?: string | null;
  dp_applied_foreign: number;
  dp_applied_base: number;
  net_ar_foreign: number;
  net_ar_base: number;
  event_code?: string | null;
  reference_no?: string | null;
  description: string;
  status: 'DRAFT' | 'POSTED' | 'PARTIAL' | 'PAID' | 'VOIDED' | string;
  journal_id?: number | null;
  journal_no?: string | null;
  reversal_journal_id?: number | null;
  void_reason?: string | null;
  created_by: string;
  posted_by?: string | null;
  posted_at?: string | null;
  created_at: string;
  lines?: FinBillingLine[];
}

export interface FinARInvoiceCreateInput {
  entity_id?: number;
  branch_id?: number | null;
  outlet_id?: number | null;
  customer_code: string;
  customer_name: string;
  invoice_date: string;
  payment_term_days?: number;
  currency_code?: string;
  exchange_rate?: number;
  tax_code?: string;
  tax_rate?: number;
  event_id?: number | null;
  booking_code?: string;
  dp_applied_foreign?: number;
  event_code?: string;
  reference_no?: string;
  description: string;
  post_immediate: boolean;
  lines: FinBillingLineInput[];
}

export type FinAPBillCategory = 'OPEX' | 'SUPPLIER_PO' | 'CONSIGNMENT';
export type FinWHTCode = 'NONE' | 'PPH21' | 'PPH23' | 'PPH4_2';

export interface FinAPBill {
  bill_id: number;
  bill_no: string;
  tenant_id: number;
  entity_id: number;
  branch_id?: number | null;
  outlet_id?: number | null;
  bill_category: FinAPBillCategory | string;
  vendor_code: string;
  vendor_name: string;
  vendor_invoice_no?: string | null;
  po_id?: number | null;
  po_no?: string | null;
  grn_id?: number | null;
  grn_no?: string | null;
  match_status: 'NON_PO' | 'MATCHED' | 'VARIANCE_PRICE' | 'VARIANCE_QTY' | 'OVER_BILLED' | string;
  po_total_amount: number;
  grn_total_amount: number;
  match_variance_amount: number;
  grn_already_accrued: boolean;
  bill_date: string;
  due_date: string;
  payment_term_days: number;
  currency_code: string;
  exchange_rate: number;
  subtotal_foreign: number;
  tax_foreign: number;
  wht_code: FinWHTCode | string;
  wht_rate: number;
  wht_foreign: number;
  total_foreign: number;
  subtotal_base: number;
  tax_base: number;
  wht_base: number;
  total_base: number;
  paid_foreign_amount: number;
  paid_base_amount: number;
  remaining_base: number;
  tax_code: string;
  tax_rate: number;
  event_code?: string | null;
  description: string;
  status: 'DRAFT' | 'POSTED' | 'PARTIAL' | 'PAID' | 'VOIDED' | string;
  journal_id?: number | null;
  journal_no?: string | null;
  reversal_journal_id?: number | null;
  void_reason?: string | null;
  created_by: string;
  posted_by?: string | null;
  posted_at?: string | null;
  created_at: string;
  lines?: FinBillingLine[];
}

export interface FinAPBillCreateInput {
  entity_id?: number;
  branch_id?: number | null;
  outlet_id?: number | null;
  bill_category?: FinAPBillCategory;
  vendor_code: string;
  vendor_name: string;
  vendor_invoice_no?: string;
  po_id?: number | null;
  grn_id?: number | null;
  bill_date: string;
  payment_term_days?: number;
  currency_code?: string;
  exchange_rate?: number;
  tax_code?: string;
  tax_rate?: number;
  wht_code?: FinWHTCode;
  wht_rate?: number;
  event_code?: string;
  description: string;
  post_immediate: boolean;
  lines: FinBillingLineInput[];
}

export interface FinThreeWayMatchPreview {
  po_id?: number | null;
  po_no?: string;
  grn_id?: number | null;
  grn_no?: string;
  vendor_code: string;
  vendor_name: string;
  currency_code: string;
  po_qty_total: number;
  po_amount_total: number;
  grn_qty_total: number;
  grn_amount_total: number;
  already_billed_amount: number;
  remaining_to_bill: number;
  grn_posting_status: string;
  grn_already_accrued: boolean;
  match_status: string;
  variance_amount: number;
  notes: string;
}

export interface FinPaymentAllocationLineInput {
  open_item_id: number;
  allocated_foreign_amount: number;
  wht_code?: FinWHTCode | string;
  wht_foreign_amount?: number;
  memo?: string;
}

export interface FinPaymentAllocationLine {
  alloc_line_id: number;
  allocation_id: number;
  open_item_id: number;
  source_module: string;
  source_doc_no: string;
  open_item_currency: string;
  original_exchange_rate: number;
  allocated_foreign_amount: number;
  allocated_orig_base: number;
  allocated_settled_base: number;
  fx_gain_loss_base: number;
  wht_code: string;
  wht_foreign_amount: number;
  wht_base_amount: number;
  memo?: string | null;
}

export interface FinPaymentAllocation {
  allocation_id: number;
  allocation_no: string;
  tenant_id: number;
  entity_id: number;
  branch_id?: number | null;
  outlet_id?: number | null;
  allocation_type: 'AR_RECEIPT' | 'AP_PAYMENT' | 'HRIS_SETTLEMENT' | string;
  payment_date: string;
  cash_account_id: number;
  cash_account_code: string;
  cash_account_name: string;
  currency_code: string;
  exchange_rate: number;
  total_allocated_foreign: number;
  total_allocated_base: number;
  total_wht_base: number;
  total_fx_gain_loss: number;
  bank_admin_fee_base: number;
  net_cash_base: number;
  partner_type?: string | null;
  partner_id?: string | null;
  partner_name?: string | null;
  hris_batch_no?: string | null;
  reference_no?: string | null;
  description: string;
  status: 'POSTED' | 'VOIDED' | string;
  journal_id?: number | null;
  journal_no?: string | null;
  reversal_journal_id?: number | null;
  void_reason?: string | null;
  created_by: string;
  created_at: string;
  lines?: FinPaymentAllocationLine[];
}

export interface FinPaymentAllocationCreateInput {
  entity_id?: number;
  branch_id?: number | null;
  outlet_id?: number | null;
  allocation_type: 'AR_RECEIPT' | 'AP_PAYMENT' | 'HRIS_SETTLEMENT';
  payment_date: string;
  cash_account_id: number;
  currency_code?: string;
  exchange_rate?: number;
  bank_admin_fee_base?: number;
  partner_type?: string;
  partner_id?: string;
  partner_name?: string;
  hris_batch_no?: string;
  reference_no?: string;
  description: string;
  lines: FinPaymentAllocationLineInput[];
}

export interface FinHRISDeductionBatchRow {
  batch_no: string;
  item_count: number;
  open_count: number;
  employee_count: number;
  first_doc_date: string;
  last_doc_date: string;
  original_amount: number;
  settled_amount: number;
  remaining_amount: number;
  batch_status: 'OPEN' | 'PARTIAL' | 'SETTLED' | string;
}

export interface FinHRISBatchSettleInput {
  entity_id?: number;
  branch_id?: number | null;
  outlet_id?: number | null;
  batch_no?: string;
  open_item_ids?: number[];
  payment_date: string;
  cash_account_id: number;
  bank_admin_fee_base?: number;
  reference_no?: string;
  description?: string;
}

function arapQS(params: Record<string, string | number | boolean | undefined | null>): string {
  const qs = new URLSearchParams();
  Object.entries(params).forEach(([k, v]) => {
    if (v !== undefined && v !== null && String(v) !== '') {
      qs.set(k, String(v));
    }
  });
  const s = qs.toString();
  return s ? `?${s}` : '';
}

export interface FinDocListQueryParams {
  entity_id?: number;
  branch_id?: number | null;
  outlet_id?: number | null;
  status?: string;
  tgl_awal?: string;
  tgl_akhir?: string;
  q?: string;
  limit?: number;
}

export interface FinEventBillingLinePreview {
  source: 'EVENT_BOOKING' | 'T_PAKET' | string;
  package_code?: string;
  item_desc: string;
  qty: number;
  unit_price: number;
  line_total: number;
}

export interface FinEventBillingCandidate {
  event_id: number;
  kode_event: string;
  booking_code?: string;
  nama_event: string;
  event_category: string;
  event_start_date: string;
  event_end_date: string;
  customer_code: string;
  customer_name: string;
  visitor_count: number;
  package_code?: string;
  package_name?: string;
  package_price_per_pax: number;
  estimated_package_total: number;
  payment_status: string;
  dp_amount: number;
  paid_amount: number;
  verified_dp_amount: number;
  gl_open_dp_amount: number;
  pending_gl_dp_amount: number;
  already_billed_base: number;
  suggested_lines: FinEventBillingLinePreview[];
}
export interface FinAPGRNCandidate {
  grn_id: number;
  grn_no: string;
  grn_date: string;
  po_id?: number | null;
  po_no?: string;
  kode_suplier: string;
  supplier_name: string;
  supplier_doc_no?: string;
  receipt_source: string;
  currency_code: string;
  payment_term_day: number;
  total_qty: number;
  total_cost: number;
  landed_cost_add: number;
  grn_total_amount: number;
  po_total_amount: number;
  status: string;
  gl_posting_status: string;
  grn_already_accrued: boolean;
  already_billed_amount: number;
  remaining_to_bill: number;
}

export interface FinAPPOCandidate {
  po_id: number;
  po_no: string;
  po_date: string;
  kode_suplier: string;
  supplier_name: string;
  currency_code: string;
  payment_term_day: number;
  grand_total: number;
  status: string;
  grn_total_amount: number;
  grn_count: number;
  already_billed_amount: number;
  remaining_to_bill: number;
}

export interface FinAPReceiptCandidatesResponse {
  grns: FinAPGRNCandidate[];
  pos: FinAPPOCandidate[];
}
export const financeArapApi = {
  listFinEventBillingCandidates: (params?: { entity_id?: number; q?: string; limit?: number }) =>
    boFetch<{ items: FinEventBillingCandidate[]; count: number }>(
      `/api/v1/backoffice/accounting/finance/ar-invoices/event-candidates${arapQS(params ?? {})}`,
    ),

  listFinARInvoices: (params?: FinDocListQueryParams) =>
    boFetch<{ items: FinARInvoice[]; count: number }>(
      `/api/v1/backoffice/accounting/finance/ar-invoices${arapQS({ ...(params ?? {}) })}`,
    ),

  getFinARInvoice: (invoiceId: number) =>
    boFetch<FinARInvoice>(`/api/v1/backoffice/accounting/finance/ar-invoices/${invoiceId}`),

  createFinARInvoice: (payload: FinARInvoiceCreateInput) =>
    boFetch<FinARInvoice>('/api/v1/backoffice/accounting/finance/ar-invoices', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  postFinARInvoice: (invoiceId: number) =>
    boFetch<FinARInvoice>(`/api/v1/backoffice/accounting/finance/ar-invoices/${invoiceId}/post`, {
      method: 'POST',
    }),

  voidFinARInvoice: (invoiceId: number, payload: { reason: string }) =>
    boFetch<FinARInvoice>(`/api/v1/backoffice/accounting/finance/ar-invoices/${invoiceId}/void`, {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  listFinAPReceiptCandidates: (params?: { entity_id?: number; kode_suplier?: string; q?: string; limit?: number }) =>
    boFetch<FinAPReceiptCandidatesResponse>(
      `/api/v1/backoffice/accounting/finance/ap-bills/receipt-candidates${arapQS(params ?? {})}`,
    ),

  previewFinAPThreeWayMatch: (params: {
    entity_id?: number;
    po_id?: number | null;
    grn_id?: number | null;
    bill_amount?: number;
  }) =>
    boFetch<FinThreeWayMatchPreview>(
      `/api/v1/backoffice/accounting/finance/ap-bills/3way-preview${arapQS(params)}`,
    ),

  listFinAPBills: (params?: FinDocListQueryParams) =>
    boFetch<{ items: FinAPBill[]; count: number }>(
      `/api/v1/backoffice/accounting/finance/ap-bills${arapQS({ ...(params ?? {}) })}`,
    ),

  getFinAPBill: (billId: number) =>
    boFetch<FinAPBill>(`/api/v1/backoffice/accounting/finance/ap-bills/${billId}`),

  createFinAPBill: (payload: FinAPBillCreateInput) =>
    boFetch<FinAPBill>('/api/v1/backoffice/accounting/finance/ap-bills', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  postFinAPBill: (billId: number) =>
    boFetch<FinAPBill>(`/api/v1/backoffice/accounting/finance/ap-bills/${billId}/post`, {
      method: 'POST',
    }),

  voidFinAPBill: (billId: number, payload: { reason: string }) =>
    boFetch<FinAPBill>(`/api/v1/backoffice/accounting/finance/ap-bills/${billId}/void`, {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  listFinPaymentAllocations: (params?: FinDocListQueryParams & { allocation_type?: string }) =>
    boFetch<{ items: FinPaymentAllocation[]; count: number }>(
      `/api/v1/backoffice/accounting/finance/allocations${arapQS({ ...(params ?? {}) })}`,
    ),

  getFinPaymentAllocation: (allocationId: number) =>
    boFetch<FinPaymentAllocation>(`/api/v1/backoffice/accounting/finance/allocations/${allocationId}`),

  createFinPaymentAllocation: (payload: FinPaymentAllocationCreateInput) =>
    boFetch<FinPaymentAllocation>('/api/v1/backoffice/accounting/finance/allocations', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  voidFinPaymentAllocation: (allocationId: number, payload: { reason: string }) =>
    boFetch<FinPaymentAllocation>(`/api/v1/backoffice/accounting/finance/allocations/${allocationId}/void`, {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  listFinHRISDeductionBatches: (entityId?: number) =>
    boFetch<{ items: FinHRISDeductionBatchRow[]; count: number }>(
      `/api/v1/backoffice/accounting/finance/hris-deductions/batches${arapQS({ entity_id: entityId })}`,
    ),

  settleFinHRISDeductionBatch: (payload: FinHRISBatchSettleInput) =>
    boFetch<FinPaymentAllocation>('/api/v1/backoffice/accounting/finance/hris-deductions/settle', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
};