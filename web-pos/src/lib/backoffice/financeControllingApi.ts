import { boFetch } from './client';

export interface FinBudgetLine {
  line_id: number;
  budget_id: number;
  account_id: number;
  account_code: string;
  account_name: string;
  cost_center?: string;
  annual_total: number;
}

export interface FinBudget {
  budget_id: number;
  budget_no: string;
  entity_id: number;
  entity_name?: string;
  fiscal_year: number;
  budget_name: string;
  cost_center?: string;
  status: string;
  enforce_hard_limit: boolean;
  total_budget: number;
  notes?: string;
  line_count?: number;
  lines?: FinBudgetLine[];
}

export interface FinBudgetVarianceRow {
  account_id: number;
  account_code: string;
  account_name: string;
  account_type: string;
  cost_center?: string;
  budget_total: number;
  actual_total: number;
  variance: number;
  util_pct: number;
  over_budget: boolean;
}

export interface FinBudgetVarianceReport {
  budget_id: number;
  budget_no: string;
  budget_name: string;
  entity_id: number;
  entity_name?: string;
  fiscal_year: number;
  total_budget: number;
  total_actual: number;
  total_variance: number;
  rows: FinBudgetVarianceRow[];
}

export interface FinBankStatementLine {
  stmt_line_id: number;
  line_no: number;
  tx_date: string;
  direction: string;
  amount: number;
  reference_no?: string;
  description?: string;
  match_status: string;
  matched_journal_line_id?: number;
  match_score: number;
}

export interface FinBankStatement {
  statement_id: number;
  statement_no: string;
  entity_id: number;
  entity_name?: string;
  cash_account_id: number;
  account_code?: string;
  account_name?: string;
  source_format: string;
  statement_date: string;
  opening_balance: number;
  closing_balance: number;
  total_lines: number;
  matched_lines: number;
  status: string;
  lines?: FinBankStatementLine[];
}

export interface InterCompanyTx {
  interco_id: number;
  seller_entity_id: number;
  seller_entity_name?: string;
  buyer_entity_id: number;
  buyer_entity_name?: string;
  seller_invoice_no: string;
  buyer_bill_no?: string;
  tx_date: string;
  subtotal_amount: number;
  tax_amount: number;
  total_amount: number;
  paid_amount: number;
  settlement_status: string;
  notes?: string;
}

export interface ConsolidationEntitySummary {
  entity_id: number;
  entity_name: string;
  revenue: number;
  cogs: number;
  expense: number;
  net_profit: number;
  assets: number;
  liabilities: number;
  equity: number;
}

export interface ConsolidationReport {
  fiscal_year: number;
  period_month: number;
  entities: ConsolidationEntitySummary[];
  gross_revenue: number;
  gross_cogs: number;
  gross_expense: number;
  gross_net_profit: number;
  gross_assets: number;
  gross_liabilities: number;
  gross_equity: number;
  ic_revenue_elimination: number;
  ic_open_elimination: number;
  net_revenue: number;
  net_cogs: number;
  net_expense: number;
  net_profit: number;
  net_assets: number;
  net_liabilities: number;
  net_equity: number;
}

export interface TaxCenterLine {
  tax_type: string;
  doc_module: string;
  doc_no: string;
  doc_date: string;
  partner: string;
  tax_code: string;
  tax_rate: number;
  dpp_base: number;
  tax_amount: number;
  entity_id: number;
  entity_name?: string;
}

export interface TaxCenterSummary {
  year: number;
  month: number;
  entity_id?: number;
  ppn_out_total: number;
  ppn_in_total: number;
  ppn_net_payable: number;
  pph21_total: number;
  pph23_total: number;
  pph42_total: number;
  total_pph: number;
  pos_sales_count: number;
  pos_sales_gross: number;
  lines: TaxCenterLine[];
}

export function buildTaxCenterCSVUrl(params: { entity_id?: number; year: number; month: number }): string {
  const qs = new URLSearchParams();
  if (params.entity_id) qs.set('entity_id', String(params.entity_id));
  qs.set('year', String(params.year));
  qs.set('month', String(params.month));
  const base = (import.meta.env.VITE_API_BASE_URL as string | undefined)?.replace(/\/$/, '') ?? '';
  return `${base}/api/v1/erp/controlling/tax-center/export-csv?${qs.toString()}`;
}

export const financeControllingApi = {
  listFinBudgets: async (params?: { entity_id?: number; year?: number }): Promise<FinBudget[]> => {
    const qs = new URLSearchParams();
    if (params?.entity_id) qs.set('entity_id', String(params.entity_id));
    if (params?.year) qs.set('year', String(params.year));
    const res = await boFetch<{ items: FinBudget[] }>(`/api/v1/erp/controlling/budgets${qs.toString() ? `?${qs}` : ''}`);
    return res.items ?? [];
  },
  createFinBudget: (payload: {
    entity_id: number;
    fiscal_year: number;
    budget_name: string;
    cost_center?: string;
    enforce_hard_limit?: boolean;
    notes?: string;
    lines: Array<{ account_id: number; cost_center?: string; annual_total: number }>;
  }): Promise<FinBudget> =>
    boFetch('/api/v1/erp/controlling/budgets', { method: 'POST', body: JSON.stringify(payload) }),
  updateFinBudgetStatus: (budgetId: number, status: string): Promise<FinBudget> =>
    boFetch(`/api/v1/erp/controlling/budgets/${budgetId}/status`, { method: 'PATCH', body: JSON.stringify({ status }) }),
  getFinBudgetVariance: (budgetId: number): Promise<FinBudgetVarianceReport> =>
    boFetch(`/api/v1/erp/controlling/budgets/${budgetId}/variance`),

  listBankStatements: async (entityId?: number): Promise<FinBankStatement[]> => {
    const q = entityId ? `?entity_id=${entityId}` : '';
    const res = await boFetch<{ items: FinBankStatement[] }>(`/api/v1/erp/controlling/bank-statements${q}`);
    return res.items ?? [];
  },
  getBankStatement: (id: number): Promise<FinBankStatement> =>
    boFetch(`/api/v1/erp/controlling/bank-statements/${id}`),
  importBankStatement: (payload: {
    entity_id: number;
    cash_account_id: number;
    source_format: 'CSV' | 'MT940';
    statement_date: string;
    opening_balance?: number;
    closing_balance?: number;
    raw_content: string;
    notes?: string;
  }): Promise<FinBankStatement> =>
    boFetch('/api/v1/erp/controlling/bank-statements/import', { method: 'POST', body: JSON.stringify(payload) }),
  autoReconcileBankStatement: (id: number): Promise<{ matched_count: number; total_matched: number; total_lines: number; status: string }> =>
    boFetch(`/api/v1/erp/controlling/bank-statements/${id}/auto-reconcile`, { method: 'POST' }),
  matchBankStatementLine: (lineId: number, matchStatus: 'IGNORED' | 'UNMATCHED' | 'MANUAL_MATCHED'): Promise<FinBankStatementLine> =>
    boFetch(`/api/v1/erp/controlling/bank-statements/lines/${lineId}/match`, {
      method: 'POST',
      body: JSON.stringify({ match_status: matchStatus }),
    }),

  listInterCompanyTxs: async (status?: string): Promise<InterCompanyTx[]> => {
    const q = status ? `?status=${status}` : '';
    const res = await boFetch<{ items: InterCompanyTx[] }>(`/api/v1/erp/controlling/intercompany${q}`);
    return res.items ?? [];
  },
  createInterCompanyTx: (payload: {
    seller_entity_id: number;
    buyer_entity_id: number;
    tx_date?: string;
    subtotal_amount: number;
    tax_amount: number;
    notes?: string;
  }): Promise<InterCompanyTx> =>
    boFetch('/api/v1/erp/controlling/intercompany', { method: 'POST', body: JSON.stringify(payload) }),
  settleInterCompanyTx: (id: number, paidAmount: number): Promise<InterCompanyTx> =>
    boFetch(`/api/v1/erp/controlling/intercompany/${id}/settle`, {
      method: 'POST',
      body: JSON.stringify({ paid_amount: paidAmount }),
    }),

  getConsolidationReport: (year: number, month = 0): Promise<ConsolidationReport> =>
    boFetch(`/api/v1/erp/controlling/consolidation?year=${year}&month=${month}`),

  getTaxCenterSummary: (params: { entity_id?: number; year: number; month: number }): Promise<TaxCenterSummary> => {
    const qs = new URLSearchParams();
    if (params.entity_id) qs.set('entity_id', String(params.entity_id));
    qs.set('year', String(params.year));
    qs.set('month', String(params.month));
    return boFetch(`/api/v1/erp/controlling/tax-center?${qs.toString()}`);
  },
};
