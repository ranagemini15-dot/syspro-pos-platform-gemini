import { boFetch } from './client';

export interface ERPApprovalRule {
  rule_id: number;
  tenant_id: number;
  entity_id?: number;
  entity_name?: string;
  branch_id?: number;
  branch_name?: string;
  doc_type: string;
  rule_name: string;
  step_order: number;
  min_amount: number;
  max_amount?: number | null;
  approver_role_id: number;
  approver_role_name?: string;
  approver_user_id?: number | null;
  approver_user_name?: string;
  require_comment_on_reject: boolean;
  notify_whatsapp: boolean;
  is_active: boolean;
  created_by?: string;
  updated_by?: string;
  created_at: string;
  updated_at: string;
}

export interface ERPApprovalRuleInput {
  rule_id?: number;
  entity_id?: number | null;
  branch_id?: number | null;
  doc_type: string;
  rule_name: string;
  step_order: number;
  min_amount: number;
  max_amount?: number | null;
  approver_role_id: number;
  approver_user_id?: number | null;
  require_comment_on_reject: boolean;
  notify_whatsapp: boolean;
  is_active: boolean;
}

export interface ERPApprovalLog {
  log_id: number;
  request_id: number;
  step_order: number;
  rule_id?: number;
  approver_role_id?: number;
  actor_user_id?: number;
  actor_username: string;
  action: string;
  comment?: string;
  acted_at: string;
}

export interface ERPApprovalRequest {
  request_id: number;
  request_no: string;
  tenant_id: number;
  entity_id?: number;
  branch_id?: number;
  outlet_id?: number;
  doc_type: string;
  doc_id: string;
  doc_no: string;
  doc_title: string;
  doc_amount: number;
  currency_code: string;
  current_step: number;
  total_steps: number;
  status: 'PENDING' | 'APPROVED' | 'REJECTED' | 'REVISION' | 'CANCELLED';
  requested_by: string;
  requested_at: string;
  completed_at?: string;
  notes?: string;
  updated_at: string;
  matched_rules?: ERPApprovalRule[];
  logs?: ERPApprovalLog[];
}

export interface ERPDocLink {
  link_id: number;
  tenant_id: number;
  entity_id?: number;
  source_doc_type: string;
  source_doc_id: string;
  source_doc_no: string;
  target_doc_type: string;
  target_doc_id: string;
  target_doc_no: string;
  link_type: string;
  amount: number;
  notes?: string;
  created_by?: string;
  created_at: string;
}

export interface ERPDocFlowNode {
  doc_type: string;
  doc_id: string;
  doc_no: string;
  depth: number;
}

export interface ERPDocFlowGraph {
  root: ERPDocFlowNode;
  upstream: ERPDocFlowNode[];
  downstream: ERPDocFlowNode[];
  edges: ERPDocLink[];
}

export interface CustomerCreditProfile {
  customer_id: number;
  kode_customer: string;
  nama_customer: string;
  telepon_customer?: string;
  customer_segment: string;
  credit_limit: number;
  payment_term_days: number;
  is_credit_hold: boolean;
  credit_hold_reason?: string;
  npwp?: string;
  is_pkp: boolean;
  default_price_list_id?: number;
  open_ar_balance: number;
  available_credit: number;
}

export interface CustomerCreditCheckResult {
  customer_id: number;
  kode_customer?: string;
  nama_customer?: string;
  allowed: boolean;
  requires_approval_override: boolean;
  is_credit_hold: boolean;
  credit_limit: number;
  payment_term_days: number;
  current_exposure: number;
  order_amount: number;
  projected_exposure: number;
  excess_amount: number;
  reason: string;
}

export interface SupplierTaxBankProfile {
  kode_suplier: string;
  nama_suplier: string;
  kota_suplier?: string;
  telepon_suplier?: string;
  payment_terms_days: number;
  npwp?: string;
  is_pkp: boolean;
  default_wht_code: string;
  default_wht_rate: number;
  bank_name?: string;
  bank_account_no?: string;
  bank_account_name?: string;
  credit_limit: number;
  open_ap_balance: number;
}

export const erpWorkflowApi = {
  listERPApprovalRules: async (params?: { doc_type?: string; entity_id?: number; only_active?: boolean }): Promise<ERPApprovalRule[]> => {
    const qs = new URLSearchParams();
    if (params?.doc_type) qs.set('doc_type', params.doc_type);
    if (params?.entity_id) qs.set('entity_id', String(params.entity_id));
    if (params?.only_active) qs.set('only_active', '1');
    const res = await boFetch<{ items: ERPApprovalRule[] }>(`/api/v1/erp/workflow/matrix${qs.toString() ? `?${qs}` : ''}`);
    return res.items ?? [];
  },

  saveERPApprovalRule: (payload: ERPApprovalRuleInput): Promise<ERPApprovalRule> =>
    boFetch<ERPApprovalRule>('/api/v1/erp/workflow/matrix', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  deleteERPApprovalRule: (ruleId: number): Promise<{ deleted: boolean }> =>
    boFetch<{ deleted: boolean }>(`/api/v1/erp/workflow/matrix/${ruleId}`, { method: 'DELETE' }),

  simulateERPApprovalMatrix: (payload: {
    doc_type: string;
    entity_id?: number;
    branch_id?: number;
    amount: number;
  }): Promise<{ steps: ERPApprovalRule[]; auto_approved: boolean }> =>
    boFetch('/api/v1/erp/workflow/matrix/simulate', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  listERPApprovals: async (params?: { doc_type?: string; status?: string; q?: string; limit?: number }): Promise<ERPApprovalRequest[]> => {
    const qs = new URLSearchParams();
    if (params?.doc_type) qs.set('doc_type', params.doc_type);
    if (params?.status) qs.set('status', params.status);
    if (params?.q) qs.set('q', params.q);
    if (params?.limit) qs.set('limit', String(params.limit));
    const res = await boFetch<{ items: ERPApprovalRequest[] }>(`/api/v1/erp/workflow/approvals${qs.toString() ? `?${qs}` : ''}`);
    return res.items ?? [];
  },

  getERPApprovalDetail: (requestId: number): Promise<ERPApprovalRequest> =>
    boFetch<ERPApprovalRequest>(`/api/v1/erp/workflow/approvals/${requestId}`),

  submitERPApproval: (payload: {
    doc_type: string;
    doc_id: string;
    doc_no: string;
    doc_title: string;
    doc_amount: number;
    currency_code?: string;
    entity_id?: number;
    notes?: string;
  }): Promise<ERPApprovalRequest> =>
    boFetch<ERPApprovalRequest>('/api/v1/erp/workflow/approvals', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  actOnERPApproval: (
    requestId: number,
    payload: { action: 'APPROVE' | 'REJECT' | 'REQUEST_REVISION' | 'CANCEL'; comment?: string },
  ): Promise<ERPApprovalRequest> =>
    boFetch<ERPApprovalRequest>(`/api/v1/erp/workflow/approvals/${requestId}/action`, {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  listERPDocLinks: async (params?: { doc_type?: string; doc_id?: string; limit?: number }): Promise<ERPDocLink[]> => {
    const qs = new URLSearchParams();
    if (params?.doc_type) qs.set('doc_type', params.doc_type);
    if (params?.doc_id) qs.set('doc_id', params.doc_id);
    if (params?.limit) qs.set('limit', String(params.limit));
    const res = await boFetch<{ items: ERPDocLink[] }>(`/api/v1/erp/workflow/doc-links${qs.toString() ? `?${qs}` : ''}`);
    return res.items ?? [];
  },

  createERPDocLink: (payload: {
    source_doc_type: string;
    source_doc_id: string;
    source_doc_no: string;
    target_doc_type: string;
    target_doc_id: string;
    target_doc_no: string;
    link_type: string;
    amount?: number;
    notes?: string;
  }): Promise<ERPDocLink> =>
    boFetch<ERPDocLink>('/api/v1/erp/workflow/doc-links', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  deleteERPDocLink: (linkId: number): Promise<{ deleted: boolean }> =>
    boFetch<{ deleted: boolean }>(`/api/v1/erp/workflow/doc-links/${linkId}`, { method: 'DELETE' }),

  getERPDocFlowGraph: (docType: string, docId: string): Promise<ERPDocFlowGraph> =>
    boFetch<ERPDocFlowGraph>(
      `/api/v1/erp/workflow/doc-flow?doc_type=${encodeURIComponent(docType)}&doc_id=${encodeURIComponent(docId)}`,
    ),

  listCustomerCreditProfiles: async (params?: {
    q?: string;
    segment?: string;
    only_hold?: boolean;
    limit?: number;
  }): Promise<CustomerCreditProfile[]> => {
    const qs = new URLSearchParams();
    if (params?.q) qs.set('q', params.q);
    if (params?.segment) qs.set('segment', params.segment);
    if (params?.only_hold) qs.set('only_hold', '1');
    if (params?.limit) qs.set('limit', String(params.limit));
    const res = await boFetch<{ items: CustomerCreditProfile[] }>(
      `/api/v1/erp/workflow/partners/customers${qs.toString() ? `?${qs}` : ''}`,
    );
    return res.items ?? [];
  },

  updateCustomerCreditProfile: (
    customerId: number,
    payload: {
      credit_limit: number;
      payment_term_days: number;
      is_credit_hold: boolean;
      credit_hold_reason?: string;
      npwp?: string;
      is_pkp: boolean;
      customer_segment: string;
    },
  ): Promise<CustomerCreditProfile> =>
    boFetch<CustomerCreditProfile>(`/api/v1/erp/workflow/partners/customers/${customerId}/credit`, {
      method: 'PUT',
      body: JSON.stringify(payload),
    }),

  checkCustomerCredit: (customerId: number, orderAmount: number): Promise<CustomerCreditCheckResult> =>
    boFetch<CustomerCreditCheckResult>('/api/v1/erp/workflow/partners/customers/credit-check', {
      method: 'POST',
      body: JSON.stringify({ customer_id: customerId, order_amount: orderAmount }),
    }),

  listSupplierTaxProfiles: async (params?: { q?: string; limit?: number }): Promise<SupplierTaxBankProfile[]> => {
    const qs = new URLSearchParams();
    if (params?.q) qs.set('q', params.q);
    if (params?.limit) qs.set('limit', String(params.limit));
    const res = await boFetch<{ items: SupplierTaxBankProfile[] }>(
      `/api/v1/erp/workflow/partners/suppliers${qs.toString() ? `?${qs}` : ''}`,
    );
    return res.items ?? [];
  },

  updateSupplierTaxProfile: (
    kodeSuplier: string,
    payload: {
      npwp?: string;
      is_pkp: boolean;
      default_wht_code: string;
      default_wht_rate: number;
      bank_name?: string;
      bank_account_no?: string;
      bank_account_name?: string;
      credit_limit: number;
    },
  ): Promise<SupplierTaxBankProfile> =>
    boFetch<SupplierTaxBankProfile>(
      `/api/v1/erp/workflow/partners/suppliers/${encodeURIComponent(kodeSuplier)}/tax-bank`,
      {
        method: 'PUT',
        body: JSON.stringify(payload),
      },
    ),
};
