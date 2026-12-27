import { boFetch } from './client';

export interface AccSubAccount {
  sub_account_id: number;
  tenant_id: number;
  entity_id?: number;
  sub_code: string;
  sub_name: string;
  category: 'GENERAL' | 'DEPARTMENT' | 'PROJECT' | 'CHANNEL' | 'PARTNER' | 'PRODUCT';
  is_active: boolean;
  notes?: string;
  updated_at: string;
}

export interface AccPostingKeyCatalog {
  posting_key: string;
  posting_group: string;
  posting_label: string;
  description: string;
  sort_order: number;
}

export interface AccProductLinePosting {
  posting_key: string;
  posting_group: string;
  posting_label: string;
  description: string;
  sort_order: number;
  posting_id?: number;
  account_id?: number | null;
  account_code?: string | null;
  account_name?: string | null;
  sub_account_id?: number | null;
  sub_account_code?: string | null;
  cost_center: string;
  notes?: string;
  updated_by?: string | null;
  updated_at?: string | null;
}

export interface ERPPriceListItem {
  price_list_item_id: number;
  price_list_id: number;
  kode_produk: string;
  nama_produk: string;
  uom_code: string;
  payment_type: string;
  min_qty: number;
  price: number;
  discount_pct: number;
  next_discount_pct: number;
  dp_pct: number;
  installment_interval: number;
  installment_amount: number;
  commission_pct: number;
  area_code: string;
  customer_group: string;
  is_active: boolean;
}

export interface ERPPriceList {
  price_list_id: number;
  tenant_id: number;
  entity_id?: number;
  price_list_code: string;
  price_list_name: string;
  currency_code: string;
  priority: number;
  so_type: string;
  sales_channel: string;
  sales_program: string;
  customer_group: string;
  area_code: string;
  valid_from?: string;
  valid_to?: string;
  is_project: boolean;
  is_internal: boolean;
  is_active: boolean;
  description?: string;
  item_count: number;
  items?: ERPPriceListItem[];
  updated_at: string;
}

export interface PricelistEvalRequest {
  kode_produk: string;
  qty: number;
  as_of_date?: string;
  so_type?: string;
  sales_channel?: string;
  sales_program?: string;
  customer_group?: string;
  area_code?: string;
  payment_type?: string;
}

export interface PricelistEvalResult {
  source: 'PRICELIST' | 'PRODUCT_BASE';
  kode_produk: string;
  nama_produk?: string;
  qty: number;
  as_of_date: string;
  matched: boolean;
  price_list_id?: number;
  price_list_code?: string;
  price_list_name?: string;
  currency_code: string;
  base_price: number;
  discount_pct: number;
  next_discount_pct: number;
  effective_disc_pct: number;
  net_unit_price: number;
  line_total: number;
  dp_pct: number;
  dp_amount: number;
  installment_interval: number;
  installment_amount: number;
  commission_pct: number;
  commission_amount: number;
  explanation: string;
  matched_candidates: Array<{
    price_list_id: number;
    price_list_code: string;
    price_list_name: string;
    priority: number;
    specificity: number;
    min_qty: number;
    price: number;
    discount_pct: number;
    next_discount_pct: number;
    net_unit_price: number;
  }>;
}

export interface WarehouseGovernanceItem {
  warehouse_id: number;
  entity_id?: number;
  entity_name?: string;
  branch_name?: string;
  warehouse_code: string;
  warehouse_name: string;
  warehouse_type: string;
  is_active: boolean;
  is_mrp_nettable: boolean;
  is_production_floor: boolean;
  is_goods_in_transit: boolean;
  is_consignment: boolean;
  partner_code: string;
  project_code: string;
  active_sku_count: number;
  total_stock_qty: number;
}

export interface WMSAssemblyItem {
  item_id: number;
  assembly_id: number;
  seq: number;
  component_kode_produk: string;
  component_nama_produk: string;
  qty_per_parent: number;
  scrap_pct: number;
  total_qty: number;
  unit_cost: number;
  total_cost: number;
  source_location_id?: number;
  batch_no: string;
}

export interface WMSAssembly {
  assembly_id: number;
  assembly_no: string;
  warehouse_id: number;
  warehouse_name?: string;
  assembly_type: 'ASSEMBLY' | 'DISASSEMBLY';
  assembly_date: string;
  parent_kode_produk: string;
  parent_nama_produk: string;
  qty_parent: number;
  unit_cost: number;
  total_cost: number;
  status: 'DRAFT' | 'POSTED' | 'VOID';
  notes?: string;
  posted_by?: string;
  posted_at?: string;
  created_by?: string;
  created_at: string;
  items?: WMSAssemblyItem[];
}

export interface FinStdCostItem {
  item_id: number;
  run_id: number;
  kode_produk: string;
  nama_produk: string;
  product_line_code: string;
  qty_on_hand: number;
  qty_hist: number;
  amt_hist: number;
  current_cost: number;
  calc_cost: number;
  deviation_pct: number;
  variance_flag: 'NORMAL' | 'HIGH_VARIANCE' | 'ZERO_HISTORY';
  decision: 'APPROVE_CALC' | 'KEEP_CURRENT' | 'MANUAL_OVERRIDE';
  final_cost: number;
  reval_impact: number;
  override_reason?: string;
  source_note: string;
}

export interface FinStdCostRun {
  run_id: number;
  run_no: string;
  entity_id: number;
  run_name: string;
  lookback_days: number;
  deviation_threshold_pct: number;
  status: 'DRAFT' | 'REVIEWING' | 'POSTED' | 'CANCELLED';
  total_items: number;
  high_variance_items: number;
  total_reval_impact: number;
  journal_id?: number;
  notes?: string;
  posted_by?: string;
  posted_at?: string;
  created_by?: string;
  created_at: string;
  items?: FinStdCostItem[];
}

function makeIdempotencyKey(prefix: string): string {
  return `${prefix}-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
}

export const erpCoreDnaApi = {
  listSubAccounts: (params?: { entity_id?: number; include_inactive?: boolean }) => {
    const qs = new URLSearchParams();
    if (params?.entity_id) qs.set('entity_id', String(params.entity_id));
    if (params?.include_inactive) qs.set('include_inactive', 'true');
    const q = qs.toString();
    return boFetch<{ items: AccSubAccount[] }>(`/api/v1/erp/core-dna/sub-accounts${q ? `?${q}` : ''}`);
  },
  upsertSubAccount: (payload: Partial<AccSubAccount> & { sub_code: string; sub_name: string; category: string }) =>
    boFetch<AccSubAccount>('/api/v1/erp/core-dna/sub-accounts', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  listPostingKeys: () =>
    boFetch<{ items: AccPostingKeyCatalog[] }>('/api/v1/erp/core-dna/posting-keys'),
  listProductLinePostings: (entityId: number, productLineId: number) =>
    boFetch<{ items: AccProductLinePosting[] }>(
      `/api/v1/erp/core-dna/product-line-postings?entity_id=${entityId}&product_line_id=${productLineId}`,
    ),
  saveProductLinePostings: (payload: {
    entity_id: number;
    product_line_id: number;
    items: Array<{ posting_key: string; account_id: number | null; sub_account_id: number | null; cost_center: string; notes?: string }>;
  }) =>
    boFetch<{ items: AccProductLinePosting[] }>('/api/v1/erp/core-dna/product-line-postings', {
      method: 'PUT',
      body: JSON.stringify(payload),
    }),

  listPriceLists: (includeInactive = true) =>
    boFetch<{ items: ERPPriceList[] }>(`/api/v1/erp/core-dna/pricelists?include_inactive=${includeInactive}`),
  getPriceList: (id: number) =>
    boFetch<ERPPriceList>(`/api/v1/erp/core-dna/pricelists/${id}`),
  upsertPriceList: (payload: Partial<ERPPriceList> & { price_list_code: string; price_list_name: string }) =>
    boFetch<ERPPriceList>('/api/v1/erp/core-dna/pricelists', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  upsertPriceListItem: (priceListId: number, payload: Partial<ERPPriceListItem> & { kode_produk: string; price: number }) =>
    boFetch<ERPPriceListItem>(`/api/v1/erp/core-dna/pricelists/${priceListId}/items`, {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  deletePriceListItem: (priceListId: number, itemId: number) =>
    boFetch<{ deleted: boolean }>(`/api/v1/erp/core-dna/pricelists/${priceListId}/items/${itemId}`, {
      method: 'DELETE',
    }),
  evaluatePricelist: (req: PricelistEvalRequest) =>
    boFetch<PricelistEvalResult>('/api/v1/erp/core-dna/pricelists/evaluate', {
      method: 'POST',
      body: JSON.stringify(req),
    }),

  listWarehouseGovernance: () =>
    boFetch<{ items: WarehouseGovernanceItem[] }>('/api/v1/erp/core-dna/warehouse-governance'),
  updateWarehouseGovernance: (warehouseId: number, payload: {
    is_mrp_nettable: boolean;
    is_production_floor: boolean;
    is_goods_in_transit: boolean;
    is_consignment: boolean;
    partner_code: string;
    project_code: string;
  }) =>
    boFetch<WarehouseGovernanceItem>(`/api/v1/erp/core-dna/warehouse-governance/${warehouseId}`, {
      method: 'PATCH',
      body: JSON.stringify(payload),
    }),

  listWMSAssemblies: (warehouseId?: number) =>
    boFetch<{ items: WMSAssembly[] }>(`/api/v1/erp/core-dna/assemblies${warehouseId ? `?warehouse_id=${warehouseId}` : ''}`),
  getWMSAssembly: (id: number) =>
    boFetch<WMSAssembly>(`/api/v1/erp/core-dna/assemblies/${id}`),
  createWMSAssembly: (payload: {
    warehouse_id: number;
    assembly_type: 'ASSEMBLY' | 'DISASSEMBLY';
    assembly_date?: string;
    parent_kode_produk: string;
    qty_parent: number;
    notes?: string;
    items: Array<{ component_kode_produk: string; qty_per_parent: number; scrap_pct?: number; batch_no?: string }>;
  }) =>
    boFetch<WMSAssembly>('/api/v1/erp/core-dna/assemblies', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  postWMSAssembly: (id: number) =>
    boFetch<WMSAssembly>(`/api/v1/erp/core-dna/assemblies/${id}/post`, {
      method: 'POST',
      headers: { 'X-Idempotency-Key': makeIdempotencyKey(`asm-post-${id}`) },
    }),

  listStdCostRuns: (entityId?: number) =>
    boFetch<{ items: FinStdCostRun[] }>(`/api/v1/erp/core-dna/std-cost-runs${entityId ? `?entity_id=${entityId}` : ''}`),
  getStdCostRun: (id: number) =>
    boFetch<FinStdCostRun>(`/api/v1/erp/core-dna/std-cost-runs/${id}`),
  generateStdCostRun: (payload: {
    entity_id?: number;
    run_name: string;
    lookback_days: number;
    deviation_threshold_pct: number;
    notes?: string;
  }) =>
    boFetch<FinStdCostRun>('/api/v1/erp/core-dna/std-cost-runs/generate', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  updateStdCostItemDecision: (
    runId: number,
    itemId: number,
    payload: { decision: 'APPROVE_CALC' | 'KEEP_CURRENT' | 'MANUAL_OVERRIDE'; final_cost?: number; override_reason?: string },
  ) =>
    boFetch<FinStdCostItem>(`/api/v1/erp/core-dna/std-cost-runs/${runId}/items/${itemId}`, {
      method: 'PATCH',
      body: JSON.stringify(payload),
    }),
  postStdCostRun: (runId: number) =>
    boFetch<FinStdCostRun>(`/api/v1/erp/core-dna/std-cost-runs/${runId}/post`, {
      method: 'POST',
      headers: { 'X-Idempotency-Key': makeIdempotencyKey(`sct-post-${runId}`) },
    }),
};
