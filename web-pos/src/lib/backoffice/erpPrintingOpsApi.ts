import { boFetch } from './client';

export interface PrintEstimateCompInput {
  comp_type: 'ISI' | 'COVER' | 'SISIPAN' | 'KARTON' | 'FINISHING' | 'OUTSOURCE';
  comp_name: string;
  paper_sku?: string;
  pages: number;
  imposition_up: number;
  colors_front: number;
  colors_back: number;
  insheet_pct: number;
  paper_unit_price: number;
  plate_qty?: number;
  plate_unit_cost: number;
  machine_bop_btkl: number;
  finishing_cost: number;
  notes?: string;
}

export interface PrintEstimateComp extends PrintEstimateCompInput {
  comp_id?: number;
  seq: number;
  plano_sheets: number;
  material_cost: number;
  plate_qty: number;
  plate_cost: number;
  subtotal_cost: number;
}

export interface PrintEstimatePreview {
  oplah: number;
  margin_pct: number;
  total_material_cost: number;
  total_plate_cost: number;
  total_print_labor_bop: number;
  total_finishing_outsource: number;
  total_hpp: number;
  hpp_per_copy: number;
  suggested_price_per_copy: number;
  components: PrintEstimateComp[];
}

export interface PrintEstimate extends PrintEstimatePreview {
  estimate_id: number;
  estimate_no: string;
  estimate_date: string;
  customer_code: string;
  customer_name: string;
  book_title: string;
  kode_produk: string;
  trim_width_cm: number;
  trim_height_cm: number;
  binding_type: string;
  converted_sq_id?: number;
  converted_sq_no?: string;
  status: string;
  notes?: string;
  created_by?: string;
}

export interface InternalRequestPBItem {
  pb_item_id: number;
  seq: number;
  kode_produk: string;
  nama_produk: string;
  qty_requested: number;
  qty_issued: number;
  unit_cost: number;
  batch_no: string;
}

export interface InternalRequestPB {
  pb_id: number;
  pb_no: string;
  pb_date: string;
  from_warehouse_id: number;
  from_warehouse_name?: string;
  to_warehouse_id?: number;
  to_warehouse_name?: string;
  department: string;
  requester_name: string;
  purpose_type: string;
  packed_colli: number;
  packing_note?: string;
  status: string;
  approved_by?: string;
  issued_by?: string;
  notes?: string;
  created_by?: string;
  items?: InternalRequestPBItem[];
}

export interface UnplannedRIUItem {
  riu_item_id: number;
  seq: number;
  kode_produk: string;
  nama_produk: string;
  qty: number;
  unit_cost: number;
  line_value: number;
  batch_no: string;
}

export interface UnplannedRIU {
  riu_id: number;
  riu_no: string;
  warehouse_id: number;
  warehouse_name?: string;
  tx_date: string;
  tx_direction: 'RECEIPT' | 'ISSUE';
  reason_code: string;
  cost_center: string;
  recipient_name: string;
  total_qty: number;
  total_value: number;
  status: string;
  journal_id?: number;
  notes?: string;
  posted_by?: string;
  created_by?: string;
  items?: UnplannedRIUItem[];
}

function prnKey(prefix: string): string {
  return `${prefix}-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
}

export const erpPrintingOpsApi = {
  previewPrintEstimate: (payload: { oplah: number; margin_pct: number; components: PrintEstimateCompInput[] }) =>
    boFetch<PrintEstimatePreview>('/api/v1/erp/printing-ops/estimates/preview', { method: 'POST', body: JSON.stringify(payload) }),
  listPrintEstimates: () => boFetch<{ items: PrintEstimate[] }>('/api/v1/erp/printing-ops/estimates'),
  getPrintEstimate: (id: number) => boFetch<PrintEstimate>(`/api/v1/erp/printing-ops/estimates/${id}`),
  createPrintEstimate: (payload: {
    book_title: string; kode_produk?: string; customer_code?: string; customer_name?: string;
    oplah: number; trim_width_cm?: number; trim_height_cm?: number; binding_type?: string;
    margin_pct: number; notes?: string; components: PrintEstimateCompInput[];
  }) => boFetch<PrintEstimate>('/api/v1/erp/printing-ops/estimates', { method: 'POST', body: JSON.stringify(payload) }),
  approvePrintEstimate: (id: number) =>
    boFetch<PrintEstimate>(`/api/v1/erp/printing-ops/estimates/${id}/approve`, { method: 'POST' }),
  convertPrintEstimateToSQ: (id: number) =>
    boFetch<PrintEstimate>(`/api/v1/erp/printing-ops/estimates/${id}/convert-sq`, {
      method: 'POST',
      headers: { 'X-Idempotency-Key': prnKey(`est-sq-${id}`) },
    }),

  listPBs: () => boFetch<{ items: InternalRequestPB[] }>('/api/v1/erp/printing-ops/pb'),
  getPB: (id: number) => boFetch<InternalRequestPB>(`/api/v1/erp/printing-ops/pb/${id}`),
  createPB: (payload: {
    from_warehouse_id: number; to_warehouse_id?: number; department: string; requester_name: string;
    purpose_type: string; notes?: string; items: Array<{ kode_produk: string; qty_requested: number; batch_no?: string }>;
  }) => boFetch<InternalRequestPB>('/api/v1/erp/printing-ops/pb', { method: 'POST', body: JSON.stringify(payload) }),
  approvePB: (id: number) => boFetch<InternalRequestPB>(`/api/v1/erp/printing-ops/pb/${id}/approve`, { method: 'POST' }),
  packPB: (id: number, payload: { packed_colli: number; packing_note?: string }) =>
    boFetch<InternalRequestPB>(`/api/v1/erp/printing-ops/pb/${id}/pack`, { method: 'POST', body: JSON.stringify(payload) }),
  issuePB: (id: number) =>
    boFetch<InternalRequestPB>(`/api/v1/erp/printing-ops/pb/${id}/issue`, {
      method: 'POST',
      headers: { 'X-Idempotency-Key': prnKey(`pb-iss-${id}`) },
    }),

  listRIUs: () => boFetch<{ items: UnplannedRIU[] }>('/api/v1/erp/printing-ops/riu'),
  getRIU: (id: number) => boFetch<UnplannedRIU>(`/api/v1/erp/printing-ops/riu/${id}`),
  createRIU: (payload: {
    warehouse_id: number; tx_direction: 'RECEIPT' | 'ISSUE'; reason_code: string;
    cost_center?: string; recipient_name?: string; notes?: string;
    items: Array<{ kode_produk: string; qty: number; unit_cost?: number; batch_no?: string }>;
  }) => boFetch<UnplannedRIU>('/api/v1/erp/printing-ops/riu', { method: 'POST', body: JSON.stringify(payload) }),
  postRIU: (id: number) =>
    boFetch<UnplannedRIU>(`/api/v1/erp/printing-ops/riu/${id}/post`, {
      method: 'POST',
      headers: { 'X-Idempotency-Key': prnKey(`riu-post-${id}`) },
    }),
};
