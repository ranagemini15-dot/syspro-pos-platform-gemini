import { boFetch } from './client';

export interface PrjProject {
  project_id: number; project_no: string; project_name: string; project_type: string;
  customer_name: string; salesperson_name: string; start_date: string; end_date: string;
  contract_value: number; status: string;
}
export interface PrjBOQItem {
  boq_item_id?: number; seq?: number; kode_produk: string; item_desc: string; uom: string;
  qty_plan: number; qty_pr_generated?: number; est_unit_cost: number; est_line_total?: number;
}
export interface PrjBOQ {
  boq_id: number; boq_no: string; project_id: number; project_no?: string; warehouse_id: number;
  boq_date: string; total_est_cost: number; status: string; generated_pr_id?: number; generated_pr_no?: string;
  approved_by?: string; items?: PrjBOQItem[];
}
export interface PrjMarketingOrder {
  mko_id: number; mko_no: string; project_id?: number; customer_name: string;
  kode_produk: string; nama_produk: string; qty_order: number; target_delivery_date: string; status: string;
}

export interface SlsPlanTarget {
  target_id: number; salesperson_name: string; channel: string; kode_produk: string;
  target_qty: number; target_amount: number; actual_amount: number;
}
export interface SlsPlan {
  plan_id: number; plan_year: number; plan_month: number; plan_name: string;
  total_target: number; status: string; targets?: SlsPlanTarget[];
}
export interface SlsFunnelLead {
  lead_id: number; lead_title: string; customer_name: string; salesperson_name: string;
  stage: string; est_value: number; probability_pct: number; expected_close_date: string; linked_doc_no: string;
}

export interface SlsRoyaltyRule {
  rule_id: number; author_name: string; kode_produk: string; calc_basis: string; rate_value: number; is_active: boolean;
}
export interface SlsRoyaltyLine {
  line_id: number; author_name: string; kode_produk: string; qty_sold: number; sales_amount: number;
  calc_basis: string; rate_value: number; royalty_amount: number;
}
export interface SlsRoyaltyRun {
  run_id: number; run_no: string; period_ym: string; total_sales_basis: number; total_royalty: number;
  status: string; approved_by?: string; lines?: SlsRoyaltyLine[];
}
export interface SlsIncentiveRule {
  inc_rule_id: number; rule_name: string; min_achievement_pct: number; max_achievement_pct: number;
  bonus_pct: number; flat_bonus: number; is_active: boolean;
}
export interface SlsIncentiveRun {
  inc_run_id: number; run_no: string; period_ym: string; salesperson_name: string;
  target_amount: number; actual_amount: number; achievement_pct: number; bonus_amount: number; status: string;
}

export interface WMSSubLocation {
  sub_loc_id: number; warehouse_id: number; zone_code: string; aisle_code: string;
  rack_code: string; bin_code: string; full_code: string; capacity_qty: number; is_active: boolean;
}
export interface WMSQRLabel {
  qr_id: number; qr_code: string; label_type: string; ref_code: string;
  label_title: string; print_count: number; last_printed_at?: string;
}
export interface WMSScanAuditLog {
  scan_id: number; qr_code: string; scan_mode: string; location_code: string;
  scanned_qty: number; scanned_by?: string; scanned_at: string;
}

function cgKey(prefix: string): string {
  return `${prefix}-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
}

export const erpCommercialGrowthApi = {
  // Project / BOQ / MKO
  listProjects: () => boFetch<{ items: PrjProject[] }>('/api/v1/erp/commercial-growth/projects'),
  createProject: (p: Partial<PrjProject>) => boFetch<PrjProject>('/api/v1/erp/commercial-growth/projects', { method: 'POST', body: JSON.stringify(p) }),
  listBOQs: () => boFetch<{ items: PrjBOQ[] }>('/api/v1/erp/commercial-growth/boqs'),
  getBOQ: (id: number) => boFetch<PrjBOQ>(`/api/v1/erp/commercial-growth/boqs/${id}`),
  createBOQ: (p: { project_id: number; warehouse_id?: number; notes?: string; items: PrjBOQItem[] }) =>
    boFetch<PrjBOQ>('/api/v1/erp/commercial-growth/boqs', { method: 'POST', body: JSON.stringify(p) }),
  approveBOQ: (id: number) => boFetch<PrjBOQ>(`/api/v1/erp/commercial-growth/boqs/${id}/approve`, { method: 'POST' }),
  generatePRFromBOQ: (id: number) =>
    boFetch<PrjBOQ>(`/api/v1/erp/commercial-growth/boqs/${id}/generate-pr`, {
      method: 'POST', headers: { 'X-Idempotency-Key': cgKey(`boq-pr-${id}`) },
    }),
  listMarketingOrders: () => boFetch<{ items: PrjMarketingOrder[] }>('/api/v1/erp/commercial-growth/marketing-orders'),
  createMarketingOrder: (p: Partial<PrjMarketingOrder>) => boFetch<PrjMarketingOrder>('/api/v1/erp/commercial-growth/marketing-orders', { method: 'POST', body: JSON.stringify(p) }),

  // Sales Plan & Funnel
  listSalesPlans: () => boFetch<{ items: SlsPlan[] }>('/api/v1/erp/commercial-growth/sales-plans'),
  getSalesPlan: (id: number) => boFetch<SlsPlan>(`/api/v1/erp/commercial-growth/sales-plans/${id}`),
  createSalesPlan: (p: { plan_year: number; plan_month: number; plan_name: string }) =>
    boFetch<SlsPlan>('/api/v1/erp/commercial-growth/sales-plans', { method: 'POST', body: JSON.stringify(p) }),
  importSalesPlanCSV: (id: number, csv: string) =>
    boFetch<SlsPlan>(`/api/v1/erp/commercial-growth/sales-plans/${id}/import-csv`, { method: 'POST', body: JSON.stringify({ csv }) }),
  listFunnelLeads: () =>
    boFetch<{ items: SlsFunnelLead[]; total_pipeline: number; weighted_value: number; win_rate_pct: number }>('/api/v1/erp/commercial-growth/funnel-leads'),
  createFunnelLead: (p: Partial<SlsFunnelLead>) => boFetch<SlsFunnelLead>('/api/v1/erp/commercial-growth/funnel-leads', { method: 'POST', body: JSON.stringify(p) }),
  updateFunnelStage: (id: number, stage: string, probability_pct: number) =>
    boFetch<SlsFunnelLead>(`/api/v1/erp/commercial-growth/funnel-leads/${id}/stage`, { method: 'PATCH', body: JSON.stringify({ stage, probability_pct }) }),

  // Royalti & Insentif
  listRoyaltyRules: () => boFetch<{ items: SlsRoyaltyRule[] }>('/api/v1/erp/commercial-growth/royalty-rules'),
  upsertRoyaltyRule: (p: Partial<SlsRoyaltyRule>) => boFetch<SlsRoyaltyRule>('/api/v1/erp/commercial-growth/royalty-rules', { method: 'POST', body: JSON.stringify(p) }),
  listRoyaltyRuns: () => boFetch<{ items: SlsRoyaltyRun[] }>('/api/v1/erp/commercial-growth/royalty-runs'),
  getRoyaltyRun: (id: number) => boFetch<SlsRoyaltyRun>(`/api/v1/erp/commercial-growth/royalty-runs/${id}`),
  generateRoyaltyRun: (period_ym: string) =>
    boFetch<SlsRoyaltyRun>('/api/v1/erp/commercial-growth/royalty-runs/generate', {
      method: 'POST', headers: { 'X-Idempotency-Key': cgKey(`ryl-${period_ym}`) }, body: JSON.stringify({ period_ym }),
    }),
  approveRoyaltyRun: (id: number) => boFetch<SlsRoyaltyRun>(`/api/v1/erp/commercial-growth/royalty-runs/${id}/approve`, { method: 'POST' }),
  listIncentiveRules: () => boFetch<{ items: SlsIncentiveRule[] }>('/api/v1/erp/commercial-growth/incentive-rules'),
  listIncentiveRuns: () => boFetch<{ items: SlsIncentiveRun[] }>('/api/v1/erp/commercial-growth/incentive-runs'),
  generateIncentiveRun: (p: { period_ym: string; salesperson_name: string; target_amount: number; actual_amount: number }) =>
    boFetch<SlsIncentiveRun>('/api/v1/erp/commercial-growth/incentive-runs/generate', {
      method: 'POST', headers: { 'X-Idempotency-Key': cgKey(`inc-${p.period_ym}`) }, body: JSON.stringify(p),
    }),

  // Smart Logistics
  listSubLocations: (whId?: number) => boFetch<{ items: WMSSubLocation[] }>(`/api/v1/erp/commercial-growth/sub-locations${whId ? `?warehouse_id=${whId}` : ''}`),
  upsertSubLocation: (p: Partial<WMSSubLocation>) => boFetch<WMSSubLocation>('/api/v1/erp/commercial-growth/sub-locations', { method: 'POST', body: JSON.stringify(p) }),
  listQRLabels: (labelType?: string) => boFetch<{ items: WMSQRLabel[] }>(`/api/v1/erp/commercial-growth/qr-labels/batch${labelType ? `?label_type=${encodeURIComponent(labelType)}` : ''}`),
  generateQRLabelsBatch: (p: { label_type: string; ref_codes: string[] }) =>
    boFetch<{ items: WMSQRLabel[] }>('/api/v1/erp/commercial-growth/qr-labels/batch', { method: 'POST', body: JSON.stringify(p) }),
  markQRLabelsPrinted: (qr_ids: number[]) =>
    boFetch<{ updated: number }>('/api/v1/erp/commercial-growth/qr-labels/mark-printed', { method: 'POST', body: JSON.stringify({ qr_ids }) }),
  listScanAuditLogs: () => boFetch<{ items: WMSScanAuditLog[] }>('/api/v1/erp/commercial-growth/scan-audits'),
  recordScanAuditLog: (p: { qr_code: string; scan_mode: string; location_code?: string; scanned_qty: number }) =>
    boFetch<WMSScanAuditLog>('/api/v1/erp/commercial-growth/scan-audits', { method: 'POST', body: JSON.stringify(p) }),
};
