import { boFetch } from './client';

export interface MRPItemPolicy {
  policy_id: number;
  kode_produk: string;
  nama_produk?: string;
  plan_method: string;
  lot_rule: string;
  moq_qty: number;
  foq_qty: number;
  safety_stock: number;
  lead_time_days: number;
  make_or_buy: string;
  preferred_supplier_code: string;
  default_warehouse_id?: number;
  updated_at: string;
}

export interface MRPPlannedOrder {
  planned_id: number;
  run_id: number;
  kode_produk: string;
  nama_produk: string;
  bom_level: number;
  order_type: string;
  gross_req: number;
  on_hand_nettable: number;
  open_supply: number;
  safety_stock: number;
  net_req: number;
  planned_qty: number;
  due_date: string;
  release_date: string;
  status: string;
  released_doc_type?: string;
  released_doc_id?: number;
  released_doc_no?: string;
}

export interface MRPRun {
  run_id: number;
  run_no: string;
  entity_id: number;
  horizon_days: number;
  run_date: string;
  total_skus_analyzed: number;
  planned_buy_count: number;
  planned_make_count: number;
  status: string;
  notes?: string;
  created_by?: string;
  created_at: string;
  planned_orders?: MRPPlannedOrder[];
}

export interface CRPCapacityRow {
  work_center_id: number;
  wc_code: string;
  wc_name: string;
  department: string;
  available_hours: number;
  load_hours: number;
  load_pct: number;
  open_ops_count: number;
  status: string;
}

export interface FinCashRequest {
  crq_id: number;
  crq_no: string;
  entity_id: number;
  request_date: string;
  requester_name: string;
  department: string;
  cost_center: string;
  account_id?: number;
  account_code: string;
  purpose: string;
  amount: number;
  budget_id?: number;
  budget_remaining_snapshot: number;
  budget_check_status: string;
  status: string;
  approved_by?: string;
  disbursed_by?: string;
  disbursed_at?: string;
  notes?: string;
  created_by?: string;
  created_at: string;
}

export interface DMSDocumentRev {
  rev_id: number;
  doc_id: number;
  rev_no: number;
  change_summary: string;
  media_uuid: string;
  file_name: string;
  mime_type: string;
  approved_by?: string;
  effective_date: string;
  created_by?: string;
  created_at: string;
}

export interface DMSDocument {
  doc_id: number;
  doc_no: string;
  entity_id: number;
  doc_category: string;
  title: string;
  linked_doc_type: string;
  linked_doc_no: string;
  current_rev_no: number;
  status: string;
  owner_name: string;
  created_by?: string;
  created_at: string;
  revisions?: DMSDocumentRev[];
}

export interface ERPDocComment {
  comment_id: number;
  doc_type: string;
  doc_id: string;
  doc_no: string;
  author_name: string;
  body: string;
  is_internal: boolean;
  created_at: string;
}

function plnKey(prefix: string): string {
  return `${prefix}-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
}

export const erpPlanningDmsApi = {
  // MRP & CRP
  listMRPPolicies: () => boFetch<{ items: MRPItemPolicy[] }>('/api/v1/erp/planning-dms/mrp/policies'),
  upsertMRPPolicy: (payload: {
    kode_produk: string;
    plan_method: string;
    lot_rule: string;
    moq_qty: number;
    foq_qty: number;
    safety_stock: number;
    lead_time_days: number;
    make_or_buy: string;
    preferred_supplier_code?: string;
    default_warehouse_id?: number;
  }) => boFetch<MRPItemPolicy>('/api/v1/erp/planning-dms/mrp/policies', { method: 'POST', body: JSON.stringify(payload) }),

  listMRPRuns: () => boFetch<{ items: MRPRun[] }>('/api/v1/erp/planning-dms/mrp/runs'),
  getMRPRun: (id: number) => boFetch<MRPRun>(`/api/v1/erp/planning-dms/mrp/runs/${id}`),
  executeMRPRun: (payload: { horizon_days: number; notes?: string }) =>
    boFetch<MRPRun>('/api/v1/erp/planning-dms/mrp/runs/execute', { method: 'POST', body: JSON.stringify(payload) }),
  releaseMRPPlannedOrder: (id: number) =>
    boFetch<MRPPlannedOrder>(`/api/v1/erp/planning-dms/mrp/planned-orders/${id}/release`, {
      method: 'POST',
      headers: { 'X-Idempotency-Key': plnKey(`mrp-rel-${id}`) },
    }),
  getCRPCapacityHeatmap: (horizonDays = 30) =>
    boFetch<{ items: CRPCapacityRow[] }>(`/api/v1/erp/planning-dms/crp/heatmap?horizon_days=${horizonDays}`),

  // Cash Request
  listCashRequests: (status?: string) => {
    const q = status ? `?status=${encodeURIComponent(status)}` : '';
    return boFetch<{ items: FinCashRequest[] }>(`/api/v1/erp/planning-dms/cash-requests${q}`);
  },
  createCashRequest: (payload: {
    entity_id?: number;
    requester_name: string;
    department: string;
    cost_center?: string;
    account_id?: number;
    purpose: string;
    amount: number;
    budget_id?: number;
    notes?: string;
  }) => boFetch<FinCashRequest>('/api/v1/erp/planning-dms/cash-requests', { method: 'POST', body: JSON.stringify(payload) }),
  approveCashRequest: (id: number) =>
    boFetch<FinCashRequest>(`/api/v1/erp/planning-dms/cash-requests/${id}/approve`, { method: 'POST' }),
  disburseCashRequest: (id: number) =>
    boFetch<FinCashRequest>(`/api/v1/erp/planning-dms/cash-requests/${id}/disburse`, {
      method: 'POST',
      headers: { 'X-Idempotency-Key': plnKey(`crq-disb-${id}`) },
    }),
  rejectCashRequest: (id: number, notes: string) =>
    boFetch<FinCashRequest>(`/api/v1/erp/planning-dms/cash-requests/${id}/reject`, {
      method: 'POST',
      body: JSON.stringify({ notes }),
    }),

  // DMS Document Revision Control
  listDMSDocuments: (category?: string) => {
    const q = category ? `?category=${encodeURIComponent(category)}` : '';
    return boFetch<{ items: DMSDocument[] }>(`/api/v1/erp/planning-dms/dms/documents${q}`);
  },
  getDMSDocument: (id: number) => boFetch<DMSDocument>(`/api/v1/erp/planning-dms/dms/documents/${id}`),
  createDMSDocument: (payload: {
    entity_id?: number;
    doc_category: string;
    title: string;
    linked_doc_type?: string;
    linked_doc_no?: string;
    owner_name?: string;
    change_summary?: string;
    media_uuid?: string;
    file_name?: string;
    mime_type?: string;
  }) => boFetch<DMSDocument>('/api/v1/erp/planning-dms/dms/documents', { method: 'POST', body: JSON.stringify(payload) }),
  addDMSRevision: (
    id: number,
    payload: { change_summary: string; media_uuid?: string; file_name?: string; mime_type?: string },
  ) => boFetch<DMSDocument>(`/api/v1/erp/planning-dms/dms/documents/${id}/revisions`, { method: 'POST', body: JSON.stringify(payload) }),

  // Universal Comment Thread (cmt_mstr)
  listDocComments: (docType: string, docId: string) =>
    boFetch<{ items: ERPDocComment[] }>(
      `/api/v1/erp/planning-dms/comments?doc_type=${encodeURIComponent(docType)}&doc_id=${encodeURIComponent(docId)}`,
    ),
  addDocComment: (payload: { doc_type: string; doc_id: string; doc_no?: string; body: string; is_internal?: boolean }) =>
    boFetch<ERPDocComment>('/api/v1/erp/planning-dms/comments', { method: 'POST', body: JSON.stringify(payload) }),
};
