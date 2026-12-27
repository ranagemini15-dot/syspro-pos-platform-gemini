import { boFetch } from './client';

export interface PrnRatePaper {
  paper_id: number; paper_code: string; paper_name: string; gramasi: number; plano_size: string;
  price_per_kg: number; price_per_rim: number; price_per_sheet: number; is_active: boolean;
}
export interface PrnRatePlate {
  plate_id: number; plate_code: string; plate_name: string; plate_cost: number; print_run_cost: number; is_active: boolean;
}
export interface PrnRateImposition {
  imp_id: number; imp_code: string; imp_name: string; up_count: number; foil_matras_cost: number; emboss_matras_cost: number; is_active: boolean;
}
export interface PrnRateFinishing {
  fin_id: number; fin_code: string; fin_name: string; fin_type: string; unit_cost: number; min_charge: number; is_active: boolean;
}
export interface PrnRateBOPBTKL {
  bop_id: number; rate_code: string; work_stage: string; bop_per_unit: number; btkl_per_unit: number; insheet_pct: number; is_active: boolean;
}
export interface PrnMOQTier {
  tier_id: number; tier_name: string; min_qty: number; max_qty: number; margin_adj_pct: number; is_active: boolean;
}

export interface MfgBOMSubstitute {
  sub_id: number; primary_kode_produk: string; substitute_kode_produk: string; substitute_nama_produk: string;
  conversion_ratio: number; priority: number; is_active: boolean;
}
export interface BOMWhereUsedRow {
  bom_id: number; bom_code: string; parent_kode_produk: string; parent_nama_produk: string;
  qty_per_base: number; base_qty: number; insheet_pct: number; scrap_pct: number;
}
export interface BOMSimulatedPickRow {
  component_kode_produk: string; component_nama_produk: string; qty_required: number;
  qty_on_hand: number; qty_short: number; status: string; substitute_options?: string;
}
export interface MfgTool {
  tool_id: number; tool_code: string; tool_name: string; tool_type: string;
  work_center_id?: number; wc_code?: string; usage_count: number; max_usage_limit: number; status: string;
}
export interface MfgReasonCode {
  reason_id: number; reason_type: string; reason_code: string; category: string; reason_name: string; is_active: boolean;
}
export interface DowntimeParetoRow {
  reason: string; events_count: number; total_minutes: number; share_pct: number; cumulative_pct: number;
}

export interface CMMSPMTemplateTask {
  task_id?: number; seq: number; task_name: string; pm_method: string; pass_standard: string;
  require_photo: boolean; is_mandatory: boolean;
}
export interface CMMSPMTemplate {
  tmpl_id: number; tmpl_no: string; tmpl_name: string; machine_category: string;
  interval_days: number; interval_meter_hours: number; est_duration_min: number; need_machine_stop: boolean;
  is_active: boolean; tasks?: CMMSPMTemplateTask[];
}
export interface CMMSMeterLog {
  meter_id: number; machine_id: number; machine_code?: string; machine_name?: string;
  log_date: string; meter_reading: number; delta_hours: number; recorded_by?: string; notes?: string;
}
export interface CMMSPMTriggerStatus {
  machine_id: number; machine_code: string; machine_name: string; pm_title: string;
  next_due_date: string; current_meter: number; days_until_due: number; is_due: boolean; trigger_reason: string;
}

export interface QMSInspectionItem {
  item_id?: number; seq?: number; parameter_name: string; spec_target: string; actual_value: string; is_pass: boolean;
}
export interface QMSInspection {
  insp_id: number; insp_no: string; insp_type: string; ref_doc_type: string; ref_doc_no: string;
  kode_produk: string; nama_produk: string; batch_no: string;
  qty_sample: number; qty_passed: number; qty_failed: number; result: string;
  inspector_name: string; evidence_media_uuid: string; notes?: string; inspected_at: string;
  items?: QMSInspectionItem[];
}
export interface QMSNCR {
  ncr_id: number; ncr_no: string; insp_id?: number; kode_produk: string; severity: string;
  issue_description: string; root_cause: string; corrective_action: string; preventive_action: string;
  disposition: string; status: string; pic_name: string; closed_by?: string; closed_at?: string; created_at: string;
}

function mqKey(prefix: string): string {
  return `${prefix}-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
}

export const erpMfgQualityApi = {
  // Printing Rates
  listPrnPapers: () => boFetch<{ items: PrnRatePaper[] }>('/api/v1/erp/mfg-quality/prn-rates/papers'),
  upsertPrnPaper: (p: Partial<PrnRatePaper>) => boFetch<PrnRatePaper>('/api/v1/erp/mfg-quality/prn-rates/papers', { method: 'POST', body: JSON.stringify(p) }),
  listPrnPlates: () => boFetch<{ items: PrnRatePlate[] }>('/api/v1/erp/mfg-quality/prn-rates/plates'),
  upsertPrnPlate: (p: Partial<PrnRatePlate>) => boFetch<PrnRatePlate>('/api/v1/erp/mfg-quality/prn-rates/plates', { method: 'POST', body: JSON.stringify(p) }),
  listPrnImpositions: () => boFetch<{ items: PrnRateImposition[] }>('/api/v1/erp/mfg-quality/prn-rates/impositions'),
  upsertPrnImposition: (p: Partial<PrnRateImposition>) => boFetch<PrnRateImposition>('/api/v1/erp/mfg-quality/prn-rates/impositions', { method: 'POST', body: JSON.stringify(p) }),
  listPrnFinishings: () => boFetch<{ items: PrnRateFinishing[] }>('/api/v1/erp/mfg-quality/prn-rates/finishings'),
  upsertPrnFinishing: (p: Partial<PrnRateFinishing>) => boFetch<PrnRateFinishing>('/api/v1/erp/mfg-quality/prn-rates/finishings', { method: 'POST', body: JSON.stringify(p) }),
  listPrnBOPBTKL: () => boFetch<{ items: PrnRateBOPBTKL[] }>('/api/v1/erp/mfg-quality/prn-rates/bop-btkl'),
  upsertPrnBOPBTKL: (p: Partial<PrnRateBOPBTKL>) => boFetch<PrnRateBOPBTKL>('/api/v1/erp/mfg-quality/prn-rates/bop-btkl', { method: 'POST', body: JSON.stringify(p) }),
  listPrnMOQTiers: () => boFetch<{ items: PrnMOQTier[] }>('/api/v1/erp/mfg-quality/prn-rates/moq-tiers'),
  upsertPrnMOQTier: (p: Partial<PrnMOQTier>) => boFetch<PrnMOQTier>('/api/v1/erp/mfg-quality/prn-rates/moq-tiers', { method: 'POST', body: JSON.stringify(p) }),

  // BOM Advanced & Pareto
  listBOMSubstitutes: (primary?: string) => boFetch<{ items: MfgBOMSubstitute[] }>(`/api/v1/erp/mfg-quality/bom-substitutes${primary ? `?primary=${encodeURIComponent(primary)}` : ''}`),
  upsertBOMSubstitute: (p: Partial<MfgBOMSubstitute>) => boFetch<MfgBOMSubstitute>('/api/v1/erp/mfg-quality/bom-substitutes', { method: 'POST', body: JSON.stringify(p) }),
  getBOMWhereUsed: (sku: string) => boFetch<{ items: BOMWhereUsedRow[] }>(`/api/v1/erp/mfg-quality/bom-where-used?kode_produk=${encodeURIComponent(sku)}`),
  simulateBOMPickList: (p: { bom_id: number; qty_plan: number; warehouse_id: number }) =>
    boFetch<{ items: BOMSimulatedPickRow[] }>('/api/v1/erp/mfg-quality/bom-simulate-pick', { method: 'POST', body: JSON.stringify(p) }),
  listMfgTools: () => boFetch<{ items: MfgTool[] }>('/api/v1/erp/mfg-quality/tools'),
  upsertMfgTool: (p: Partial<MfgTool>) => boFetch<MfgTool>('/api/v1/erp/mfg-quality/tools', { method: 'POST', body: JSON.stringify(p) }),
  listMfgReasonCodes: (rtype?: string) => boFetch<{ items: MfgReasonCode[] }>(`/api/v1/erp/mfg-quality/reason-codes${rtype ? `?reason_type=${encodeURIComponent(rtype)}` : ''}`),
  upsertMfgReasonCode: (p: Partial<MfgReasonCode>) => boFetch<MfgReasonCode>('/api/v1/erp/mfg-quality/reason-codes', { method: 'POST', body: JSON.stringify(p) }),
  getDowntimePareto: () => boFetch<{ items: DowntimeParetoRow[] }>('/api/v1/erp/mfg-quality/downtime-pareto'),

  // CMMS Pro
  listCMMSPMTemplates: () => boFetch<{ items: CMMSPMTemplate[] }>('/api/v1/erp/mfg-quality/cmms/pm-templates'),
  createCMMSPMTemplate: (p: {
    tmpl_name: string; machine_category: string; interval_days: number; interval_meter_hours: number;
    est_duration_min: number; need_machine_stop: boolean; tasks: CMMSPMTemplateTask[];
  }) => boFetch<CMMSPMTemplate>('/api/v1/erp/mfg-quality/cmms/pm-templates', { method: 'POST', body: JSON.stringify(p) }),
  listCMMSMeterLogs: (machineId?: number) => boFetch<{ items: CMMSMeterLog[] }>(`/api/v1/erp/mfg-quality/cmms/meter-logs${machineId ? `?machine_id=${machineId}` : ''}`),
  recordCMMSMeterLog: (p: { machine_id: number; meter_reading: number; log_date?: string; notes?: string }) =>
    boFetch<CMMSMeterLog>('/api/v1/erp/mfg-quality/cmms/meter-logs', { method: 'POST', body: JSON.stringify(p) }),
  checkCMMSPMTriggers: () => boFetch<{ items: CMMSPMTriggerStatus[] }>('/api/v1/erp/mfg-quality/cmms/pm-triggers'),

  // QMS
  listQMSInspections: (inspType?: string) => boFetch<{ items: QMSInspection[] }>(`/api/v1/erp/mfg-quality/qms/inspections${inspType ? `?insp_type=${encodeURIComponent(inspType)}` : ''}`),
  getQMSInspection: (id: number) => boFetch<QMSInspection>(`/api/v1/erp/mfg-quality/qms/inspections/${id}`),
  createQMSInspection: (p: {
    insp_type: string; ref_doc_type?: string; ref_doc_no?: string; kode_produk: string; nama_produk?: string;
    batch_no?: string; qty_sample: number; qty_passed: number; qty_failed: number; inspector_name?: string;
    notes?: string; auto_create_ncr?: boolean; items: QMSInspectionItem[];
  }) => boFetch<QMSInspection>('/api/v1/erp/mfg-quality/qms/inspections', { method: 'POST', body: JSON.stringify(p) }),
  listQMSNCRs: (status?: string) => boFetch<{ items: QMSNCR[] }>(`/api/v1/erp/mfg-quality/qms/ncrs${status ? `?status=${encodeURIComponent(status)}` : ''}`),
  createQMSNCR: (p: { kode_produk: string; severity: string; issue_description: string; disposition: string; pic_name?: string }) =>
    boFetch<QMSNCR>('/api/v1/erp/mfg-quality/qms/ncrs', { method: 'POST', body: JSON.stringify(p) }),
  updateQMSNCRCAPA: (id: number, p: { root_cause: string; corrective_action: string; preventive_action: string; disposition?: string; pic_name?: string }) =>
    boFetch<QMSNCR>(`/api/v1/erp/mfg-quality/qms/ncrs/${id}/capa`, { method: 'PATCH', body: JSON.stringify(p) }),
  closeQMSNCR: (id: number) =>
    boFetch<QMSNCR>(`/api/v1/erp/mfg-quality/qms/ncrs/${id}/close`, {
      method: 'POST', headers: { 'X-Idempotency-Key': mqKey(`ncr-cls-${id}`) },
    }),
};
