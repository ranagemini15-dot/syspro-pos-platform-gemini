import { boFetch } from './client';

export type AccFixedAssetCategory =
  | 'EQUIPMENT'
  | 'IT_HARDWARE'
  | 'VEHICLE'
  | 'FURNITURE'
  | 'LEASEHOLD'
  | 'BUILDING'
  | 'OTHER';

export type AccDepreciationMethod = 'STRAIGHT_LINE' | 'DECLINING_BALANCE';

export interface AccFixedAsset {
  asset_id: number;
  asset_code: string;
  tenant_id: number;
  entity_id: number;
  branch_id?: number | null;
  outlet_id?: number | null;
  asset_name: string;
  category: AccFixedAssetCategory | string;
  acquisition_date: string;
  acquisition_cost: number;
  salvage_value: number;
  useful_life_months: number;
  depreciation_method: AccDepreciationMethod | string;
  accumulated_depreciation: number;
  book_value: number;
  monthly_depr_estimate: number;
  last_depreciation_date?: string | null;
  asset_account_id: number;
  asset_account_code: string;
  asset_account_name: string;
  accum_depr_account_id: number;
  accum_depr_account_code: string;
  depr_expense_account_id: number;
  depr_expense_account_code: string;
  acquisition_journal_id?: number | null;
  acquisition_journal_no?: string | null;
  source_doc_no?: string | null;
  location_note?: string | null;
  notes?: string | null;
  status: 'ACTIVE' | 'FULLY_DEPRECIATED' | 'DISPOSED' | string;
  disposal_date?: string | null;
  disposal_proceeds: number;
  disposal_gain_loss: number;
  disposal_reason?: string | null;
  disposal_journal_id?: number | null;
  disposal_journal_no?: string | null;
  created_by: string;
  created_at: string;
}

export interface AccFixedAssetCreateInput {
  entity_id?: number;
  branch_id?: number | null;
  outlet_id?: number | null;
  asset_code?: string;
  asset_name: string;
  category?: AccFixedAssetCategory | string;
  acquisition_date: string;
  acquisition_cost: number;
  salvage_value?: number;
  useful_life_months: number;
  depreciation_method?: AccDepreciationMethod;
  initial_accum_depr?: number;
  asset_account_id?: number;
  accum_depr_account_id?: number;
  depr_expense_account_id?: number;
  post_acquisition_journal?: boolean;
  offset_account_id?: number;
  source_doc_no?: string;
  location_note?: string;
  notes?: string;
}

export interface AccDepreciationScheduleRow {
  schedule_id: number;
  asset_id: number;
  asset_code: string;
  asset_name: string;
  period_year: number;
  period_month: number;
  depreciation_date: string;
  depreciation_amount: number;
  accum_after: number;
  book_value_after: number;
  journal_id?: number | null;
  journal_no?: string | null;
  status: string;
  created_by: string;
  created_at: string;
}

export interface AccDepreciationPreviewItem {
  asset_id: number;
  asset_code: string;
  asset_name: string;
  category: string;
  branch_id?: number | null;
  outlet_id?: number | null;
  depreciation_method: string;
  acquisition_cost: number;
  salvage_value: number;
  accumulated_before: number;
  book_value_before: number;
  depreciation_amount: number;
  book_value_after: number;
  depr_expense_account_id: number;
  accum_depr_account_id: number;
}

export interface AccDepreciationPreviewResult {
  entity_id: number;
  period_year: number;
  period_month: number;
  depreciation_date: string;
  eligible_count: number;
  total_amount: number;
  items: AccDepreciationPreviewItem[];
}

export interface AccRunDepreciationResult {
  entity_id: number;
  period_year: number;
  period_month: number;
  depreciation_date: string;
  assets_posted: number;
  total_amount: number;
  journal_id: number;
  journal_no: string;
}

export interface AccDisposeAssetInput {
  disposal_date: string;
  disposal_proceeds: number;
  cash_account_id?: number;
  reason: string;
}

export interface FinFXRevalLine {
  line_id?: number;
  source_kind: 'CASH_BANK' | 'OPEN_ITEM' | string;
  open_item_id?: number | null;
  account_id: number;
  account_code: string;
  account_name: string;
  reference_label: string;
  partner_type?: string | null;
  partner_id?: string | null;
  currency_code: string;
  foreign_balance: number;
  carrying_base: number;
  closing_rate: number;
  revalued_base: number;
  diff_base: number;
}

export interface FinFXRevalPreview {
  entity_id: number;
  reval_date: string;
  total_gain_base: number;
  total_loss_base: number;
  net_gain_loss_base: number;
  missing_rates?: string[];
  lines: FinFXRevalLine[];
}

export interface FinFXRevalExecuteInput {
  entity_id?: number;
  reval_date: string;
  auto_reverse_next_day: boolean;
  rates_override?: Record<string, number>;
  description?: string;
}

export interface FinFXRevaluation {
  reval_id: number;
  reval_no: string;
  tenant_id: number;
  entity_id: number;
  reval_date: string;
  auto_reverse_date?: string | null;
  total_gain_base: number;
  total_loss_base: number;
  net_gain_loss_base: number;
  description: string;
  status: 'POSTED' | 'VOIDED' | string;
  journal_id?: number | null;
  journal_no?: string | null;
  auto_rev_journal_id?: number | null;
  auto_rev_journal_no?: string | null;
  void_journal_id?: number | null;
  void_reason?: string | null;
  created_by: string;
  created_at: string;
  lines?: FinFXRevalLine[];
}

function p3QS(params: Record<string, string | number | boolean | undefined | null>): string {
  const qs = new URLSearchParams();
  Object.entries(params).forEach(([k, v]) => {
    if (v !== undefined && v !== null && String(v) !== '') {
      qs.set(k, String(v));
    }
  });
  const s = qs.toString();
  return s ? `?${s}` : '';
}

export const financePhase3Api = {
  listFixedAssets: (params?: {
    entity_id?: number;
    branch_id?: number | null;
    outlet_id?: number | null;
    status?: string;
    category?: string;
    q?: string;
  }) =>
    boFetch<{ items: AccFixedAsset[]; count: number }>(
      `/api/v1/backoffice/accounting/finance/fixed-assets${p3QS(params ?? {})}`,
    ),

  getFixedAsset: (assetId: number) =>
    boFetch<AccFixedAsset>(`/api/v1/backoffice/accounting/finance/fixed-assets/${assetId}`),

  createFixedAsset: (payload: AccFixedAssetCreateInput) =>
    boFetch<AccFixedAsset>('/api/v1/backoffice/accounting/finance/fixed-assets', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  previewMonthlyDepreciation: (params: { entity_id?: number; year: number; month: number }) =>
    boFetch<AccDepreciationPreviewResult>(
      `/api/v1/backoffice/accounting/finance/fixed-assets/depreciation/preview${p3QS(params)}`,
    ),

  runMonthlyDepreciation: (payload: { entity_id?: number; period_year: number; period_month: number }) =>
    boFetch<AccRunDepreciationResult>('/api/v1/backoffice/accounting/finance/fixed-assets/depreciation/run', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  listDepreciationHistory: (params?: { entity_id?: number; asset_id?: number; year?: number }) =>
    boFetch<{ items: AccDepreciationScheduleRow[]; count: number }>(
      `/api/v1/backoffice/accounting/finance/fixed-assets/depreciation/history${p3QS(params ?? {})}`,
    ),

  disposeFixedAsset: (assetId: number, payload: AccDisposeAssetInput) =>
    boFetch<AccFixedAsset>(`/api/v1/backoffice/accounting/finance/fixed-assets/${assetId}/dispose`, {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  previewFXRevaluation: (params: { entity_id?: number; reval_date: string }) =>
    boFetch<FinFXRevalPreview>(
      `/api/v1/backoffice/accounting/finance/fx-revaluation/preview${p3QS(params)}`,
    ),

  executeFXRevaluation: (payload: FinFXRevalExecuteInput) =>
    boFetch<FinFXRevaluation>('/api/v1/backoffice/accounting/finance/fx-revaluation/execute', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  listFXRevaluations: (entityId?: number) =>
    boFetch<{ items: FinFXRevaluation[]; count: number }>(
      `/api/v1/backoffice/accounting/finance/fx-revaluation${p3QS({ entity_id: entityId })}`,
    ),

  voidFXRevaluation: (revalId: number, payload: { reason: string }) =>
    boFetch<FinFXRevaluation>(`/api/v1/backoffice/accounting/finance/fx-revaluation/${revalId}/void`, {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
};