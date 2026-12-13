import { boFetch } from './client';

export interface AccCOA {
  account_id: number;
  tenant_id: number;
  entity_id: number;
  parent_account_id?: number | null;
  parent_code?: string | null;
  account_code: string;
  account_name: string;
  account_type: string;
  normal_balance: string;
  report_group: string;
  cashflow_category?: string | null;
  level_depth: number;
  is_header: boolean;
  is_cash_bank: boolean;
  is_reconcilable: boolean;
  is_system_locked: boolean;
  is_active: boolean;
  created_at: string;
  updated_at: string;
}

export interface AccMapping {
  mapping_id: number;
  tenant_id: number;
  entity_id: number;
  outlet_id?: number | null;
  outlet_name?: string | null;
  mapping_key: string;
  ref_code: string;
  account_id: number;
  account_code: string;
  account_name: string;
  description?: string | null;
  is_active: boolean;
  updated_at: string;
  updated_by?: string | null;
}

export interface AccPeriod {
  period_id: number;
  tenant_id: number;
  entity_id: number;
  fiscal_year: number;
  period_month: number;
  period_code: string;
  start_date: string;
  end_date: string;
  status: 'OPEN' | 'SOFT_LOCKED' | 'CLOSED' | string;
  closed_at?: string | null;
  closed_by?: string | null;
  reopened_at?: string | null;
  reopened_by?: string | null;
  reopen_reason?: string | null;
  closing_journal_id?: number | null;
}

export interface AccPeriodCloseReadiness {
  period_id: number;
  entity_id: number;
  period_code: string;
  start_date: string;
  end_date: string;
  status: string;
  draft_journals_count: number;
  unbalanced_journals_count: number;
  pending_sales_count: number;
  pending_goods_issue_count: number;
  pending_eod_count: number;
  pending_grn_count: number;
  pending_settlement_count: number;
  pending_event_dp_count: number;
  pending_commission_count: number;
  total_blockers: number;
  is_ready: boolean;
  blocking_details?: string[];
  estimated_net_income: number;
  has_existing_closing_journal: boolean;
}

export interface AccPeriodCloseInput {
  generate_closing_journal: boolean;
  carry_forward_balances: boolean;
  force_ignore_pending?: boolean;
}

export interface AccPeriodCloseResult {
  period: AccPeriod;
  closing_journal_id?: number | null;
  closing_journal_no?: string;
  net_income: number;
  carried_accounts_count: number;
  next_period_code?: string;
  readiness: AccPeriodCloseReadiness;
}

export interface AccJournalLine {
  line_id: number;
  journal_id: number;
  line_no: number;
  account_id: number;
  account_code: string;
  account_name: string;
  debit: number;
  credit: number;
  branch_id?: number | null;
  outlet_id?: number | null;
  event_code?: string | null;
  cost_center?: string | null;
  partner_type?: string | null;
  partner_id?: string | null;
  tax_code?: string | null;
  tax_rate: number;
  tax_base_amount: number;
  cashflow_category?: string | null;
  is_reconciled: boolean;
  memo?: string | null;
}

export interface AccJournalEntry {
  journal_id: number;
  journal_no: string;
  tenant_id: number;
  entity_id: number;
  branch_id?: number | null;
  outlet_id?: number | null;
  period_id: number;
  period_code?: string;
  journal_date: string;
  posting_date: string;
  journal_type: string;
  source_module: string;
  source_doc_id?: string | null;
  source_doc_no?: string | null;
  status: 'DRAFT' | 'POSTED' | 'REVERSED' | string;
  reversal_of_journal_id?: number | null;
  reversed_by_journal_id?: number | null;
  reversal_reason?: string | null;
  total_debit: number;
  total_credit: number;
  description: string;
  created_by: string;
  posted_by?: string | null;
  posted_at?: string | null;
  created_at: string;
  lines?: AccJournalLine[];
}

export interface AccJournalLineInput {
  account_id: number;
  debit: number;
  credit: number;
  outlet_id?: number | null;
  event_code?: string;
  cost_center?: string;
  partner_type?: string;
  partner_id?: string;
  memo?: string;
}

export interface AccAutoPostBatchResult {
  sales_posted: number;
  sales_skipped_void: number;
  goods_issues_posted: number;
  goods_issues_exempt: number;
  eod_posted?: number;
  eod_zero?: number;
  grn_posted?: number;
  grn_exempt?: number;
  supplier_settlements_posted?: number;
  supplier_payments_posted?: number;
  event_dp_posted?: number;
  pic_commissions_posted?: number;
  pic_commission_payments_posted?: number;
  failed_count: number;
  errors?: string[];
}

export interface AccUnpostedItem {
  module: string;
  doc_id: string;
  doc_no: string;
  doc_date: string;
  description: string;
  amount: number;
  status: string;
  journal_id?: number | null;
}

export interface AccUnpostedTarget {
  module: string;
  doc_id: string;
}

export interface AccUnpostedPreviewLine {
  line_no: number;
  account_id: number;
  account_code: string;
  account_name: string;
  debit: number;
  credit: number;
  memo?: string;
  event_code?: string;
  partner_id?: string;
}

export interface AccUnpostedPreviewResult {
  module: string;
  doc_id: string;
  doc_no: string;
  journal_date: string;
  journal_type: string;
  description: string;
  will_skip: boolean;
  skip_reason?: string;
  total_debit: number;
  total_credit: number;
  is_balanced: boolean;
  lines: AccUnpostedPreviewLine[];
}

export interface AccPostSelectedItemResult {
  module: string;
  doc_id: string;
  doc_no?: string;
  status: 'POSTED' | 'SKIPPED' | 'FAILED' | string;
  journal_id?: number | null;
  journal_no?: string;
  error?: string;
}

export interface AccPostSelectedResult {
  posted_count: number;
  skipped_count: number;
  failed_count: number;
  results: AccPostSelectedItemResult[];
}

export interface AccReconciliation {
  reconciliation_id: number;
  reconcile_no: string;
  entity_id: number;
  outlet_id?: number | null;
  reconcile_type: 'SAFE_DROP_DEPOSIT' | 'EDC_QRIS_SETTLEMENT' | 'BANK_STATEMENT' | string;
  clearing_account_id: number;
  clearing_account_code: string;
  clearing_account_name: string;
  bank_account_id: number;
  bank_account_code: string;
  bank_account_name: string;
  reconcile_date: string;
  bank_ref_no?: string | null;
  expected_amount: number;
  actual_bank_amount: number;
  mdr_fee_amount: number;
  variance_amount: number;
  variance_reason?: string | null;
  journal_id?: number | null;
  status: string;
  created_by: string;
  created_at: string;
}

export interface AccOpenItem {
  open_item_id: number;
  entity_id: number;
  outlet_id?: number | null;
  item_category: string;
  account_id: number;
  account_code: string;
  account_name: string;
  partner_type: string;
  partner_id: string;
  partner_name?: string | null;
  source_module: string;
  source_doc_no: string;
  journal_id?: number | null;
  doc_date: string;
  due_date: string;
  original_amount: number;
  settled_amount: number;
  remaining_amount: number;
  status: string;
  days_overdue: number;
  aging_bucket: string;
}

export interface AccTrialBalanceRow {
  account_id: number;
  account_code: string;
  account_name: string;
  account_type: string;
  normal_balance: string;
  opening_balance: number;
  period_debit: number;
  period_credit: number;
  ending_debit: number;
  ending_credit: number;
}

export interface AccGeneralLedgerRow {
  journal_id: number;
  journal_no: string;
  journal_date: string;
  journal_type: string;
  source_module: string;
  source_doc_no: string;
  description: string;
  memo: string;
  event_code: string;
  partner_id: string;
  debit: number;
  credit: number;
  running_balance: number;
}

export interface AccReportLineItem {
  account_id: number;
  account_code: string;
  account_name: string;
  account_type: string;
  report_group: string;
  amount: number;
}

export interface AccProfitLossReport {
  entity_id: number;
  start_date: string;
  end_date: string;
  revenues: AccReportLineItem[];
  cogs: AccReportLineItem[];
  expenses: AccReportLineItem[];
  others: AccReportLineItem[];
  total_revenue: number;
  total_cogs: number;
  gross_profit: number;
  total_expense: number;
  total_other_net: number;
  net_profit: number;
}

export interface AccBalanceSheetReport {
  entity_id: number;
  as_of_date: string;
  assets: AccReportLineItem[];
  liabilities: AccReportLineItem[];
  equities: AccReportLineItem[];
  total_assets: number;
  total_liabilities: number;
  total_equity: number;
  current_period_profit: number;
  total_liab_and_equity: number;
  is_balanced: boolean;
}

export interface AccCashFlowRow {
  category: string;
  account_code: string;
  account_name: string;
  cash_in: number;
  cash_out: number;
  net_cash: number;
}

export interface AccTaxSummaryRow {
  tax_code: string;
  tax_rate: number;
  tx_count: number;
  tax_base_amount: number;
  tax_amount: number;
}

export interface AccPendingCutOffSummary {
  draft_journals_count?: number;
  draft_journals_amount?: number;
  pending_sales_count: number;
  pending_sales_amount: number;
  pending_goods_issue_count: number;
  pending_goods_issue_hpp: number;
  pending_eod_count?: number;
  pending_eod_amount?: number;
  pending_grn_count?: number;
  pending_grn_amount?: number;
  pending_settlement_count?: number;
  pending_settlement_amount?: number;
  pending_event_dp_count?: number;
  pending_event_dp_amount?: number;
  pending_commission_count?: number;
  pending_commission_amount?: number;
  open_items_count: number;
  open_items_remaining: number;
  unreconciled_lines_count: number;
  unreconciled_lines_amount: number;
}

function accQS(params: Record<string, string | number | boolean | undefined | null>): string {
  const qs = new URLSearchParams();
  Object.entries(params).forEach(([k, v]) => {
    if (v !== undefined && v !== null && String(v) !== '') {
      qs.set(k, String(v));
    }
  });
  const s = qs.toString();
  return s ? '?' + s : '';
}

export interface OrgScopeGrant {
  tenant_id?: number | null;
  entity_id?: number | null;
  branch_id?: number | null;
  outlet_id?: number | null;
}

export interface EffectiveOrgScope {
  ceiling_level: 'HOLDING' | 'ENTITY' | 'BRANCH' | 'OUTLET' | string;
  can_consolidate: boolean;
  tenant_id?: number | null;
  locked_entity_id?: number | null;
  locked_branch_id?: number | null;
  locked_outlet_id?: number | null;
  allowed_entity_ids: number[];
  allowed_branch_ids: number[];
  allowed_outlet_ids: number[];
  grants?: OrgScopeGrant[];
}

export interface ScopedOrgHierarchyResponse {
  effective_scope: EffectiveOrgScope;
  tenants: Array<{ tenant_id: number; tenant_code: string; tenant_name: string }>;
  entities: Array<{ entity_id: number; tenant_id: number; entity_code: string; entity_name: string }>;
  branches: Array<{ branch_id: number; entity_id: number; branch_code: string; branch_name: string }>;
  outlets: Array<{ outlet_id: number; branch_id: number; entity_id?: number; outlet_code: string; outlet_name: string }>;
}

export interface AccScopeDrilldownNode {
  node_level: 'ENTITY' | 'BRANCH' | 'OUTLET' | string;
  node_id: number;
  node_code: string;
  node_name: string;
  entity_id?: number | null;
  branch_id?: number | null;
  outlet_id?: number | null;
  has_children: boolean;
  is_unallocated?: boolean;
  IsUnallocated?: boolean;
  revenue: number;
  cogs: number;
  gross_profit: number;
  expense: number;
  other_net: number;
  net_profit: number;
  cash_balance: number;
}

export interface AccScopeDrilldownSummary {
  revenue: number;
  cogs: number;
  gross_profit: number;
  expense: number;
  other_net: number;
  net_profit: number;
  cash_balance: number;
}

export interface AccScopeDrilldownResponse {
  current_level: string;
  child_level: string;
  scope_label: string;
  start_date: string;
  end_date: string;
  as_of_date: string;
  is_consolidated: boolean;
  consolidation_note?: string;
  effective_scope: EffectiveOrgScope;
  summary: AccScopeDrilldownSummary;
  nodes: AccScopeDrilldownNode[];
}
function accScopeQS(params: Record<string, string | number | boolean | undefined | null>): string {
  const qs = new URLSearchParams();
  Object.entries(params).forEach(([k, v]) => {
    if (v !== undefined && v !== null && String(v) !== '') {
      qs.set(k, String(v));
    }
  });
  const s = qs.toString();
  return s ? `?${s}` : '';
}
export interface AccProductLine {
  product_line_id: number;
  tenant_id: number;
  entity_id: number;
  product_line_code: string;
  product_line_name: string;
  inventory_ownership: 'CONSIGNMENT' | 'OWNED' | 'NON_INVENTORY' | string;
  recognize_ap_on_grn: boolean;
  cogs_recognition: 'ON_SALE' | 'ON_SETTLEMENT' | 'NONE' | string;
  is_default: boolean;
  is_active: boolean;
  description?: string | null;
  product_count: number;
  inventory_account_id?: number | null;
  inventory_account_code?: string | null;
  sales_account_id?: number | null;
  sales_account_code?: string | null;
  discount_account_id?: number | null;
  discount_account_code?: string | null;
  return_account_id?: number | null;
  return_account_code?: string | null;
  cogs_account_id?: number | null;
  cogs_account_code?: string | null;
  ap_account_id?: number | null;
  ap_account_code?: string | null;
  opname_variance_account_id?: number | null;
  opname_variance_account_code?: string | null;
  promo_expense_account_id?: number | null;
  promo_expense_account_code?: string | null;
  updated_at: string;
}

export interface AccProductLineUpsertInput {
  entity_id?: number;
  product_line_id?: number;
  product_line_code: string;
  product_line_name: string;
  inventory_ownership: 'CONSIGNMENT' | 'OWNED' | 'NON_INVENTORY' | string;
  recognize_ap_on_grn: boolean;
  cogs_recognition: 'ON_SALE' | 'ON_SETTLEMENT' | 'NONE' | string;
  is_default: boolean;
  is_active: boolean;
  description?: string;
  inventory_account_id?: number | null;
  sales_account_id?: number | null;
  discount_account_id?: number | null;
  return_account_id?: number | null;
  cogs_account_id?: number | null;
  ap_account_id?: number | null;
  opname_variance_account_id?: number | null;
  promo_expense_account_id?: number | null;
}

export interface AccProductLineBulkAssignInput {
  product_line_code: string;
  product_codes?: string[];
  kode_suplier?: string;
  category?: string;
}

export interface AccProductLineBulkAssignResult {
  product_line_code: string;
  updated_count: number;
}
export const accountingApi = {
  listAccCOA: (params?: { entity_id?: number; account_type?: string; q?: string; include_inactive?: boolean }) =>
    boFetch<{ items: AccCOA[]; count: number }>('/api/v1/backoffice/accounting/coa' + accQS(params ?? {})),

  upsertAccCOA: (payload: {
    account_id?: number;
    entity_id?: number;
    parent_account_id?: number | null;
    account_code: string;
    account_name: string;
    account_type: string;
    normal_balance: string;
    report_group?: string;
    cashflow_category?: string | null;
    level_depth?: number;
    is_header: boolean;
    is_cash_bank: boolean;
    is_reconcilable: boolean;
    is_active: boolean;
  }) => boFetch<AccCOA>('/api/v1/backoffice/accounting/coa', { method: 'POST', body: JSON.stringify(payload) }),

  deactivateAccCOA: (accountId: number) =>
    boFetch<{ account_id: number; is_active: boolean }>('/api/v1/backoffice/accounting/coa/' + accountId + '/deactivate', {
      method: 'PATCH',
    }),

  listAccProductLines: (params?: { entity_id?: number; include_inactive?: boolean }) => {
    const qs = new URLSearchParams();
    if (params?.entity_id) qs.set('entity_id', String(params.entity_id));
    if (params?.include_inactive) qs.set('include_inactive', 'true');
    const q = qs.toString();
    return boFetch<{ items: AccProductLine[]; count: number }>(
      `/api/v1/backoffice/accounting/product-lines${q ? `?${q}` : ''}`,
    );
  },
  upsertAccProductLine: (payload: AccProductLineUpsertInput) =>
    boFetch<AccProductLine>('/api/v1/backoffice/accounting/product-lines', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  bulkAssignAccProductLine: (payload: AccProductLineBulkAssignInput) =>
    boFetch<AccProductLineBulkAssignResult>('/api/v1/backoffice/accounting/product-lines/bulk-assign', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  listAccMappings: (entityId?: number) =>
    boFetch<{ items: AccMapping[]; count: number }>('/api/v1/backoffice/accounting/mappings' + accQS({ entity_id: entityId })),

  upsertAccMapping: (payload: {
    entity_id?: number;
    outlet_id?: number | null;
    mapping_key: string;
    ref_code?: string;
    account_id: number;
    description?: string;
    is_active: boolean;
  }) => boFetch<AccMapping>('/api/v1/backoffice/accounting/mappings', { method: 'POST', body: JSON.stringify(payload) }),

  listAccPeriods: (params?: { entity_id?: number; fiscal_year?: number }) =>
    boFetch<{ items: AccPeriod[]; count: number }>('/api/v1/backoffice/accounting/periods' + accQS(params ?? {})),

  ensureAccYearPeriods: (payload: { entity_id?: number; fiscal_year: number }) =>
    boFetch<{ items: AccPeriod[]; count: number }>('/api/v1/backoffice/accounting/periods/ensure-year', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  updateAccPeriodStatus: (periodId: number, payload: { status: 'OPEN' | 'SOFT_LOCKED' | 'CLOSED'; reason?: string }) =>
    boFetch<AccPeriod>('/api/v1/backoffice/accounting/periods/' + periodId + '/status', {
      method: 'PATCH',
      body: JSON.stringify(payload),
    }),

  getAccPeriodReadiness: (periodId: number) =>
    boFetch<AccPeriodCloseReadiness>(`/api/v1/backoffice/accounting/periods/${periodId}/readiness`),

  executeAccPeriodClose: (periodId: number, payload: AccPeriodCloseInput) =>
    boFetch<AccPeriodCloseResult>(`/api/v1/backoffice/accounting/periods/${periodId}/close`, {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  listAccJournals: (params?: {
    entity_id?: number;
    tgl_awal?: string;
    tgl_akhir?: string;
    status?: string;
    journal_type?: string;
    source_module?: string;
    q?: string;
    limit?: number;
  }) => boFetch<{ items: AccJournalEntry[]; count: number }>('/api/v1/backoffice/accounting/journals' + accQS(params ?? {})),

  getAccJournal: (journalId: number) =>
    boFetch<AccJournalEntry>('/api/v1/backoffice/accounting/journals/' + journalId),

  createAccJournal: (payload: {
    entity_id?: number;
    outlet_id?: number | null;
    journal_date: string;
    journal_type?: 'MANUAL' | 'ADJUSTMENT' | 'CLOSING';
    source_doc_no?: string;
    description: string;
    post_immediate: boolean;
    lines: AccJournalLineInput[];
  }) => boFetch<AccJournalEntry>('/api/v1/backoffice/accounting/journals', { method: 'POST', body: JSON.stringify(payload) }),

  postAccJournal: (journalId: number) =>
    boFetch<AccJournalEntry>('/api/v1/backoffice/accounting/journals/' + journalId + '/post', { method: 'POST' }),

  reverseAccJournal: (journalId: number, payload: { reversal_date?: string; reason: string }) =>
    boFetch<AccJournalEntry>('/api/v1/backoffice/accounting/journals/' + journalId + '/reverse', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  autoPostAccBatch: (payload?: { entity_id?: number; start_date?: string; end_date?: string; limit?: number }) =>
    boFetch<AccAutoPostBatchResult>('/api/v1/backoffice/accounting/auto-post/batch', {
      method: 'POST',
      body: JSON.stringify(payload ?? {}),
    }),

  listAccReconciliations: (entityId?: number) =>
    boFetch<{ items: AccReconciliation[]; count: number }>(
      '/api/v1/backoffice/accounting/reconciliations' + accQS({ entity_id: entityId }),
    ),

  createAccReconciliation: (payload: {
    entity_id?: number;
    outlet_id?: number | null;
    reconcile_type: 'SAFE_DROP_DEPOSIT' | 'EDC_QRIS_SETTLEMENT' | 'BANK_STATEMENT';
    clearing_account_id: number;
    bank_account_id: number;
    reconcile_date: string;
    bank_ref_no?: string;
    expected_amount: number;
    actual_bank_amount: number;
    mdr_fee_amount: number;
    variance_reason?: string;
    post_immediate: boolean;
  }) => boFetch<AccReconciliation>('/api/v1/backoffice/accounting/reconciliations', { method: 'POST', body: JSON.stringify(payload) }),

  listAccOpenItems: (params?: { entity_id?: number; category?: string; status?: string }) =>
    boFetch<{ items: AccOpenItem[]; count: number }>('/api/v1/backoffice/accounting/open-items' + accQS(params ?? {})),

  getAccTrialBalance: (params?: { entity_id?: number; tgl_awal?: string; tgl_akhir?: string; outlet_id?: number }) =>
    boFetch<{ items: AccTrialBalanceRow[]; count: number }>('/api/v1/backoffice/accounting/reports/trial-balance' + accQS(params ?? {})),

  getAccGeneralLedger: (params: { entity_id?: number; account_id: number; tgl_awal?: string; tgl_akhir?: string }) =>
    boFetch<{ opening_balance: number; items: AccGeneralLedgerRow[]; count: number }>(
      '/api/v1/backoffice/accounting/reports/general-ledger' + accQS(params),
    ),

  getAccProfitLoss: (params?: { entity_id?: number; tgl_awal?: string; tgl_akhir?: string; outlet_id?: number; event_code?: string }) =>
    boFetch<AccProfitLossReport>('/api/v1/backoffice/accounting/reports/profit-loss' + accQS(params ?? {})),

  getAccBalanceSheet: (params?: { entity_id?: number; as_of_date?: string }) =>
    boFetch<AccBalanceSheetReport>('/api/v1/backoffice/accounting/reports/balance-sheet' + accQS(params ?? {})),

  getAccCashFlow: (params?: { entity_id?: number; tgl_awal?: string; tgl_akhir?: string }) =>
    boFetch<{ items: AccCashFlowRow[]; count: number }>('/api/v1/backoffice/accounting/reports/cash-flow' + accQS(params ?? {})),

  getAccTaxSummary: (params?: { entity_id?: number; tgl_awal?: string; tgl_akhir?: string }) =>
    boFetch<{ items: AccTaxSummaryRow[]; count: number }>('/api/v1/backoffice/accounting/reports/tax-summary' + accQS(params ?? {})),

  listAccUnposted: (params?: { entity_id?: number; module?: string; limit?: number }) => {
    const sp = new URLSearchParams();
    if (params?.entity_id) sp.set('entity_id', String(params.entity_id));
    if (params?.module) sp.set('module', params.module);
    if (params?.limit) sp.set('limit', String(params.limit));
    const qs = sp.toString();
    return boFetch<{ items: AccUnpostedItem[]; count: number }>(
      `/api/v1/backoffice/accounting/unposted${qs ? `?${qs}` : ''}`,
    );
  },

  previewAccUnposted: (payload: { entity_id?: number; module: string; doc_id: string }) =>
    boFetch<AccUnpostedPreviewResult>('/api/v1/backoffice/accounting/unposted/preview', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  postSelectedAccUnposted: (payload: { entity_id?: number; items: AccUnpostedTarget[] }) =>
    boFetch<AccPostSelectedResult>('/api/v1/backoffice/accounting/unposted/post-selected', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  getAccScopedOrgHierarchy: () =>
    boFetch<ScopedOrgHierarchyResponse>('/api/v1/backoffice/accounting/org-scope'),

  getAccScopeDrilldown: (params?: {
    level?: 'HOLDING' | 'ENTITY' | 'BRANCH' | 'OUTLET' | string;
    entity_id?: number | null;
    branch_id?: number | null;
    outlet_id?: number | null;
    tgl_awal?: string;
    tgl_akhir?: string;
    as_of_date?: string;
  }) =>
    boFetch<AccScopeDrilldownResponse>(
      `/api/v1/backoffice/accounting/reports/scope-drilldown${accScopeQS(params ?? {})}`,
    ),

  getAccPendingCutOff: (entityId?: number) =>
    boFetch<AccPendingCutOffSummary>('/api/v1/backoffice/accounting/reports/pending-cutoff' + accQS({ entity_id: entityId })),
};