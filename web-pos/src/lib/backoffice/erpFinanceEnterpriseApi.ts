import { boFetch } from './client';
import type { FinBudget } from './financeControllingApi';

export interface FAMovement {
  move_id: number;
  asset_id: number;
  move_type: string;
  move_date: string;
  from_assignee: string;
  to_assignee: string;
  from_location: string;
  to_location: string;
  notes?: string;
  created_by?: string;
  created_at: string;
}

export interface FAAsset {
  asset_id: number;
  asset_no: string;
  entity_id: number;
  asset_name: string;
  asset_category: string;
  serial_no: string;
  barcode: string;
  acquisition_date: string;
  service_date: string;
  acquisition_cost: number;
  salvage_value: number;
  useful_life_months: number;
  depr_method: string;
  accum_depr: number;
  net_book_value: number;
  last_depr_period: string;
  assigned_to: string;
  department: string;
  location_name: string;
  ref_po_no: string;
  status: string;
  disposal_date?: string;
  disposal_amount: number;
  disposal_gain_loss: number;
  disposal_journal_id?: number;
  notes?: string;
  created_by?: string;
  created_at: string;
  movements?: FAMovement[];
}

export interface FADepreciationLine {
  line_id: number;
  run_id: number;
  asset_id: number;
  asset_no: string;
  asset_name: string;
  depr_method: string;
  depr_amount: number;
  accum_before: number;
  accum_after: number;
  nbv_after: number;
}

export interface FADepreciationRun {
  run_id: number;
  run_no: string;
  entity_id: number;
  period_ym: string;
  asset_count: number;
  total_depr_amount: number;
  journal_id?: number;
  status: string;
  created_by?: string;
  created_at: string;
  lines?: FADepreciationLine[];
}

export interface ERPCurrency {
  currency_id: number;
  currency_code: string;
  currency_name: string;
  symbol: string;
  is_base: boolean;
  is_active: boolean;
  updated_at: string;
}

export interface ERPExchangeRate {
  rate_id: number;
  currency_code: string;
  effective_date: string;
  rate_to_base: number;
  source: string;
  created_by?: string;
  created_at: string;
}

export interface FinForexReval {
  reval_id: number;
  reval_no: string;
  entity_id: number;
  period_ym: string;
  currency_code: string;
  foreign_balance: number;
  book_rate: number;
  closing_rate: number;
  gain_loss_amount: number;
  journal_id?: number;
  status: string;
  notes?: string;
  created_by?: string;
  created_at: string;
}

export interface FinCashAdvance {
  adv_id: number;
  adv_no: string;
  entity_id: number;
  adv_type: string;
  request_date: string;
  holder_name: string;
  department: string;
  purpose: string;
  amount_requested: number;
  amount_disbursed: number;
  amount_realized: number;
  amount_refunded: number;
  disbursed_at?: string;
  settled_at?: string;
  disburse_journal_id?: number;
  settle_journal_id?: number;
  status: string;
  approved_by?: string;
  notes?: string;
  created_by?: string;
  created_at: string;
}

export interface FinCrossBudget {
  cbg_id: number;
  cbg_no: string;
  entity_id: number;
  budget_id: number;
  budget_no?: string;
  from_line_id: number;
  to_line_id: number;
  from_account_code: string;
  to_account_code: string;
  transfer_amount: number;
  reason: string;
  status: string;
  approved_by?: string;
  approved_at?: string;
  created_by?: string;
  created_at: string;
}

export interface FinCFRule {
  rule_id: number;
  method: string;
  section: string;
  line_label: string;
  account_prefix: string;
  sign_factor: number;
  seq: number;
  is_active: boolean;
}

export interface FinCashFlowReport {
  entity_id: number;
  year: number;
  month: number;
  method: string;
  lines: Array<{ section: string; line_label: string; account_prefix: string; amount: number }>;
  operating_total: number;
  investing_total: number;
  financing_total: number;
  net_cash_change: number;
}

export interface FinRosettaRule {
  rule_id: number;
  group_id: number;
  account_prefix: string;
  label: string;
  sign_factor: number;
  seq: number;
}

export interface FinRosettaGroup {
  group_id: number;
  group_code: string;
  group_name: string;
  statement_type: string;
  seq: number;
  default_sign: number;
  rules?: FinRosettaRule[];
}

export interface FinRosettaReport {
  entity_id: number;
  year: number;
  month: number;
  rows: Array<{ group_code: string; group_name: string; statement_type: string; amount: number }>;
  grand_total: number;
}

function feKey(prefix: string): string {
  return `${prefix}-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
}

export const erpFinanceEnterpriseApi = {
  // Fixed Assets
  listFAAssets: (status?: string) =>
    boFetch<{ items: FAAsset[] }>(`/api/v1/erp/finance-enterprise/assets${status ? `?status=${encodeURIComponent(status)}` : ''}`),
  getFAAsset: (id: number) => boFetch<FAAsset>(`/api/v1/erp/finance-enterprise/assets/${id}`),
  createFAAsset: (payload: {
    asset_name: string;
    asset_category: string;
    serial_no?: string;
    barcode?: string;
    acquisition_date?: string;
    acquisition_cost: number;
    salvage_value: number;
    useful_life_months: number;
    depr_method: string;
    assigned_to?: string;
    department?: string;
    location_name?: string;
    ref_po_no?: string;
    notes?: string;
  }) => boFetch<FAAsset>('/api/v1/erp/finance-enterprise/assets', { method: 'POST', body: JSON.stringify(payload) }),
  moveFAAsset: (id: number, payload: { move_type: string; to_assignee?: string; to_location?: string; notes?: string }) =>
    boFetch<FAAsset>(`/api/v1/erp/finance-enterprise/assets/${id}/move`, { method: 'POST', body: JSON.stringify(payload) }),
  disposeFAAsset: (id: number, payload: { disposal_date?: string; disposal_amount: number; notes?: string }) =>
    boFetch<FAAsset>(`/api/v1/erp/finance-enterprise/assets/${id}/dispose`, {
      method: 'POST',
      headers: { 'X-Idempotency-Key': feKey(`fa-dsp-${id}`) },
      body: JSON.stringify(payload),
    }),
  listFADepreciationRuns: () => boFetch<{ items: FADepreciationRun[] }>('/api/v1/erp/finance-enterprise/depreciation-runs'),
  executeFADepreciationRun: (payload: { period_ym: string; entity_id?: number }) =>
    boFetch<FADepreciationRun>('/api/v1/erp/finance-enterprise/depreciation-runs/execute', {
      method: 'POST',
      headers: { 'X-Idempotency-Key': feKey(`fa-dep-${payload.period_ym}`) },
      body: JSON.stringify(payload),
    }),

  // Multi-Currency & Forex
  listCurrencies: () => boFetch<{ items: ERPCurrency[] }>('/api/v1/erp/finance-enterprise/currencies'),
  upsertCurrency: (payload: { currency_code: string; currency_name: string; symbol: string; is_base?: boolean; is_active?: boolean }) =>
    boFetch<ERPCurrency>('/api/v1/erp/finance-enterprise/currencies', { method: 'POST', body: JSON.stringify(payload) }),
  listExchangeRates: (code?: string) =>
    boFetch<{ items: ERPExchangeRate[] }>(`/api/v1/erp/finance-enterprise/exchange-rates${code ? `?currency_code=${encodeURIComponent(code)}` : ''}`),
  upsertExchangeRate: (payload: { currency_code: string; effective_date: string; rate_to_base: number; source?: string }) =>
    boFetch<ERPExchangeRate>('/api/v1/erp/finance-enterprise/exchange-rates', { method: 'POST', body: JSON.stringify(payload) }),
  resolveExchangeRate: (code: string, asOfDate?: string) =>
    boFetch<ERPExchangeRate>(
      `/api/v1/erp/finance-enterprise/exchange-rates/resolve?currency_code=${encodeURIComponent(code)}${asOfDate ? `&as_of_date=${encodeURIComponent(asOfDate)}` : ''}`,
    ),
  listForexRevals: () => boFetch<{ items: FinForexReval[] }>('/api/v1/erp/finance-enterprise/forex-revals'),
  runForexRevaluation: (payload: { period_ym: string; currency_code: string; foreign_balance: number; book_rate: number; closing_rate: number; notes?: string }) =>
    boFetch<FinForexReval>('/api/v1/erp/finance-enterprise/forex-revals/execute', {
      method: 'POST',
      headers: { 'X-Idempotency-Key': feKey(`fxr-${payload.currency_code}`) },
      body: JSON.stringify(payload),
    }),

  // Treasury Cash Advance & Cross-Budget
  listCashAdvances: (status?: string) =>
    boFetch<{ items: FinCashAdvance[] }>(`/api/v1/erp/finance-enterprise/cash-advances${status ? `?status=${encodeURIComponent(status)}` : ''}`),
  createCashAdvance: (payload: { adv_type: string; holder_name: string; department?: string; purpose: string; amount_requested: number; notes?: string }) =>
    boFetch<FinCashAdvance>('/api/v1/erp/finance-enterprise/cash-advances', { method: 'POST', body: JSON.stringify(payload) }),
  approveCashAdvance: (id: number) =>
    boFetch<FinCashAdvance>(`/api/v1/erp/finance-enterprise/cash-advances/${id}/approve`, { method: 'POST' }),
  disburseCashAdvance: (id: number) =>
    boFetch<FinCashAdvance>(`/api/v1/erp/finance-enterprise/cash-advances/${id}/disburse`, {
      method: 'POST',
      headers: { 'X-Idempotency-Key': feKey(`adv-disb-${id}`) },
    }),
  settleCashAdvance: (id: number, payload: { amount_realized: number; notes?: string }) =>
    boFetch<FinCashAdvance>(`/api/v1/erp/finance-enterprise/cash-advances/${id}/settle`, {
      method: 'POST',
      headers: { 'X-Idempotency-Key': feKey(`adv-stl-${id}`) },
      body: JSON.stringify(payload),
    }),
  rejectCashAdvance: (id: number, notes: string) =>
    boFetch<FinCashAdvance>(`/api/v1/erp/finance-enterprise/cash-advances/${id}/reject`, {
      method: 'POST',
      body: JSON.stringify({ notes }),
    }),

  getFinBudgetDetail: (budgetId: number) =>
    boFetch<FinBudget>(`/api/v1/erp/controlling/budgets/${budgetId}`),
  listCrossBudgets: (status?: string) =>
    boFetch<{ items: FinCrossBudget[] }>(`/api/v1/erp/finance-enterprise/cross-budgets${status ? `?status=${encodeURIComponent(status)}` : ''}`),
  createCrossBudget: (payload: { budget_id: number; from_line_id: number; to_line_id: number; transfer_amount: number; reason: string }) =>
    boFetch<FinCrossBudget>('/api/v1/erp/finance-enterprise/cross-budgets', { method: 'POST', body: JSON.stringify(payload) }),
  approveCrossBudget: (id: number) =>
    boFetch<FinCrossBudget>(`/api/v1/erp/finance-enterprise/cross-budgets/${id}/approve`, {
      method: 'POST',
      headers: { 'X-Idempotency-Key': feKey(`cbg-app-${id}`) },
    }),
  rejectCrossBudget: (id: number, reason: string) =>
    boFetch<FinCrossBudget>(`/api/v1/erp/finance-enterprise/cross-budgets/${id}/reject`, {
      method: 'POST',
      body: JSON.stringify({ reason }),
    }),

  // Cash Flow & Rosetta
  listCFRules: (method?: string) =>
    boFetch<{ items: FinCFRule[] }>(`/api/v1/erp/finance-enterprise/cf-rules${method ? `?method=${encodeURIComponent(method)}` : ''}`),
  upsertCFRule: (payload: { rule_id?: number; method: string; section: string; line_label: string; account_prefix: string; sign_factor: number; seq: number }) =>
    boFetch<FinCFRule>('/api/v1/erp/finance-enterprise/cf-rules', { method: 'POST', body: JSON.stringify(payload) }),
  deleteCFRule: (id: number) => boFetch<{ deleted: boolean }>(`/api/v1/erp/finance-enterprise/cf-rules/${id}`, { method: 'DELETE' }),
  getCashFlowReport: (params: { entity_id?: number; year: number; month: number; method: string }) =>
    boFetch<FinCashFlowReport>(
      `/api/v1/erp/finance-enterprise/cashflow-report?entity_id=${params.entity_id ?? 0}&year=${params.year}&month=${params.month}&method=${encodeURIComponent(params.method)}`,
    ),

  listRosettaGroups: () => boFetch<{ items: FinRosettaGroup[] }>('/api/v1/erp/finance-enterprise/rosetta/groups'),
  upsertRosettaGroup: (payload: { group_code: string; group_name: string; statement_type: string; seq: number; default_sign: number }) =>
    boFetch<FinRosettaGroup>('/api/v1/erp/finance-enterprise/rosetta/groups', { method: 'POST', body: JSON.stringify(payload) }),
  addRosettaRule: (payload: { group_id: number; account_prefix: string; label: string; sign_factor: number; seq: number }) =>
    boFetch<FinRosettaRule>('/api/v1/erp/finance-enterprise/rosetta/rules', { method: 'POST', body: JSON.stringify(payload) }),
  getRosettaReport: (params: { entity_id?: number; year: number; month: number }) =>
    boFetch<FinRosettaReport>(
      `/api/v1/erp/finance-enterprise/rosetta/report?entity_id=${params.entity_id ?? 0}&year=${params.year}&month=${params.month}`,
    ),
};
