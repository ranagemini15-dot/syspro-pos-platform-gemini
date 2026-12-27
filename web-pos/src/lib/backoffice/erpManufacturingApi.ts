import { boFetch } from './client';

export interface MfgBOM {
  bom_id: number;
  bom_code: string;
  parent_kode_produk: string;
  parent_nama_produk: string;
  bom_version: string;
  base_qty: number;
  yield_pct: number;
  is_active: boolean;
  item_count: number;
}

export interface MfgWorkCenter {
  work_center_id: number;
  wc_code: string;
  wc_name: string;
  department: string;
  labor_rate_per_hour: number;
  machine_bop_rate_per_hour: number;
  daily_capacity_hours: number;
  efficiency_pct: number;
  is_active: boolean;
}

export interface MfgRouting {
  routing_id: number;
  routing_code: string;
  routing_name: string;
  kode_produk: string;
  is_active: boolean;
}

export interface MfgWOMaterial {
  wo_mat_id: number;
  seq: number;
  component_kode_produk: string;
  component_nama_produk: string;
  qty_required: number;
  qty_issued: number;
  unit_cost: number;
  total_cost: number;
}

export interface MfgWorkOrder {
  wo_id: number;
  wo_no: string;
  warehouse_id: number;
  warehouse_name?: string;
  kode_produk: string;
  nama_produk: string;
  qty_planned: number;
  qty_completed: number;
  qty_scrapped: number;
  start_date: string;
  due_date: string;
  std_material_cost: number;
  actual_material_cost: number;
  actual_labor_bop_cost: number;
  wip_variance_cost: number;
  status: string;
  journal_id?: number;
  created_by?: string;
  materials?: MfgWOMaterial[];
}

export interface MfgShopFloorLog {
  log_id: number;
  wo_id: number;
  wo_no?: string;
  wc_code?: string;
  log_date: string;
  shift_code: string;
  operator_name: string;
  planned_minutes: number;
  run_minutes: number;
  downtime_minutes: number;
  downtime_reason: string;
  qty_good: number;
  qty_defect: number;
  oee_availability_pct: number;
  oee_performance_pct: number;
  oee_quality_pct: number;
  oee_pct: number;
  labor_bop_cost: number;
}

export interface CMMSMachine {
  machine_id: number;
  machine_code: string;
  machine_name: string;
  wc_code?: string;
  serial_no: string;
  meter_hours: number;
  status: string;
  last_service_date?: string;
}

export interface CMMSPMSchedule {
  pm_id: number;
  machine_id: number;
  machine_code?: string;
  machine_name?: string;
  pm_title: string;
  interval_days: number;
  last_done_date?: string;
  next_due_date: string;
}

export interface CMMSMaintWO {
  mwo_id: number;
  mwo_no: string;
  machine_id: number;
  machine_code?: string;
  machine_name?: string;
  maint_type: string;
  priority: string;
  reported_date: string;
  completed_date?: string;
  technician_name: string;
  downtime_hours: number;
  parts_cost: number;
  labor_cost: number;
  status: string;
  issue_summary: string;
  resolution_note?: string;
  created_by?: string;
}

function mfgKey(prefix: string): string {
  return `${prefix}-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
}

export const erpManufacturingApi = {
  listBOMs: () => boFetch<{ items: MfgBOM[] }>('/api/v1/erp/manufacturing/boms'),
  createBOM: (payload: {
    parent_kode_produk: string; base_qty: number; yield_pct: number; notes?: string;
    items: Array<{ component_kode_produk: string; qty_per_base: number; insheet_pct: number; scrap_pct: number; lead_time_offset_days: number; is_phantom?: boolean }>;
  }) => boFetch<MfgBOM>('/api/v1/erp/manufacturing/boms', { method: 'POST', body: JSON.stringify(payload) }),

  listWorkCenters: () => boFetch<{ items: MfgWorkCenter[] }>('/api/v1/erp/manufacturing/work-centers'),
  upsertWorkCenter: (payload: {
    wc_code: string; wc_name: string; department: string;
    labor_rate_per_hour: number; machine_bop_rate_per_hour: number; daily_capacity_hours: number; efficiency_pct: number;
  }) => boFetch<MfgWorkCenter>('/api/v1/erp/manufacturing/work-centers', { method: 'POST', body: JSON.stringify(payload) }),

  listRoutings: () => boFetch<{ items: MfgRouting[] }>('/api/v1/erp/manufacturing/routings'),
  createRouting: (payload: {
    routing_code: string; routing_name: string; kode_produk?: string;
    ops: Array<{ op_seq: number; work_center_id: number; op_name: string; setup_minutes: number; run_minutes_per_unit: number; ideal_rate_per_hour: number }>;
  }) => boFetch<MfgRouting>('/api/v1/erp/manufacturing/routings', { method: 'POST', body: JSON.stringify(payload) }),

  listWorkOrders: () => boFetch<{ items: MfgWorkOrder[] }>('/api/v1/erp/manufacturing/work-orders'),
  getWorkOrder: (id: number) => boFetch<MfgWorkOrder>(`/api/v1/erp/manufacturing/work-orders/${id}`),
  createWorkOrder: (payload: {
    warehouse_id: number; bom_id?: number; routing_id?: number; kode_produk: string;
    qty_planned: number; start_date?: string; due_date?: string; notes?: string;
  }) => boFetch<MfgWorkOrder>('/api/v1/erp/manufacturing/work-orders', { method: 'POST', body: JSON.stringify(payload) }),
  releaseWorkOrder: (id: number) => boFetch<MfgWorkOrder>(`/api/v1/erp/manufacturing/work-orders/${id}/release`, { method: 'POST' }),
  issueWOMaterials: (id: number) =>
    boFetch<MfgWorkOrder>(`/api/v1/erp/manufacturing/work-orders/${id}/issue-materials`, {
      method: 'POST', headers: { 'X-Idempotency-Key': mfgKey(`woci-${id}`) },
    }),
  receiveWOOutput: (id: number, payload: { qty_good: number; qty_scrapped: number; batch_no?: string }) =>
    boFetch<MfgWorkOrder>(`/api/v1/erp/manufacturing/work-orders/${id}/receive-output`, {
      method: 'POST', headers: { 'X-Idempotency-Key': mfgKey(`wor-${id}`) }, body: JSON.stringify(payload),
    }),

  listShopFloorLogs: () => boFetch<{ items: MfgShopFloorLog[] }>('/api/v1/erp/manufacturing/shopfloor-logs'),
  recordShopFloorLog: (payload: {
    wo_id: number; work_center_id?: number; shift_code: string; operator_name: string;
    planned_minutes: number; run_minutes: number; downtime_minutes: number; downtime_reason?: string;
    qty_good: number; qty_defect: number; defect_reason?: string; ideal_rate_per_hour: number;
  }) => boFetch<MfgShopFloorLog>('/api/v1/erp/manufacturing/shopfloor-logs', { method: 'POST', body: JSON.stringify(payload) }),

  listMachines: () => boFetch<{ items: CMMSMachine[] }>('/api/v1/erp/manufacturing/cmms/machines'),
  upsertMachine: (payload: { machine_code: string; machine_name: string; work_center_id?: number; serial_no?: string; meter_hours?: number; status?: string }) =>
    boFetch<CMMSMachine>('/api/v1/erp/manufacturing/cmms/machines', { method: 'POST', body: JSON.stringify(payload) }),
  listPMSchedules: () => boFetch<{ items: CMMSPMSchedule[] }>('/api/v1/erp/manufacturing/cmms/pm-schedules'),
  createPMSchedule: (payload: { machine_id: number; pm_title: string; interval_days: number; next_due_date: string; checklist?: string }) =>
    boFetch<CMMSPMSchedule>('/api/v1/erp/manufacturing/cmms/pm-schedules', { method: 'POST', body: JSON.stringify(payload) }),
  listMaintWOs: () => boFetch<{ items: CMMSMaintWO[] }>('/api/v1/erp/manufacturing/cmms/maint-wos'),
  createMaintWO: (payload: { machine_id: number; pm_id?: number; maint_type: string; priority: string; technician_name: string; issue_summary: string }) =>
    boFetch<CMMSMaintWO>('/api/v1/erp/manufacturing/cmms/maint-wos', { method: 'POST', body: JSON.stringify(payload) }),
  completeMaintWO: (id: number, payload: { downtime_hours: number; parts_cost: number; labor_cost: number; resolution_note: string }) =>
    boFetch<CMMSMaintWO>(`/api/v1/erp/manufacturing/cmms/maint-wos/${id}/complete`, {
      method: 'POST', headers: { 'X-Idempotency-Key': mfgKey(`mwo-done-${id}`) }, body: JSON.stringify(payload),
    }),
};
