import { boFetch } from './client';

export interface WMSStockLot {
  lot_id: number;
  warehouse_id: number;
  warehouse_name?: string;
  location_id?: number;
  location_code?: string;
  kode_produk: string;
  nama_produk?: string;
  batch_no: string;
  mfg_date?: string;
  expiry_date?: string;
  qc_status: string;
  qty_on_hand: number;
  qty_reserved: number;
  qty_available: number;
  unit_cost: number;
  days_to_expiry?: number;
  is_expiring_soon: boolean;
  notes?: string;
  received_at: string;
}

export interface WMSATPSummary {
  warehouse_id: number;
  warehouse_name?: string;
  kode_produk: string;
  nama_produk: string;
  qty_on_hand: number;
  qty_quarantine: number;
  qty_reserved: number;
  qty_atp: number;
  lot_count: number;
}

export interface WMSStockReservation {
  reservation_id: number;
  warehouse_id: number;
  warehouse_name?: string;
  location_code?: string;
  lot_id?: number;
  batch_no?: string;
  kode_produk: string;
  nama_produk?: string;
  source_doc_type: string;
  source_doc_no?: string;
  qty_reserved: number;
  qty_fulfilled: number;
  status: string;
  notes?: string;
  created_by?: string;
  created_at: string;
}

export interface WMSPutawayTask {
  putaway_id: number;
  putaway_no: string;
  warehouse_id: number;
  warehouse_name?: string;
  grn_no?: string;
  kode_produk: string;
  nama_produk: string;
  batch_no: string;
  expiry_date?: string;
  from_location_code?: string;
  to_location_id?: number;
  to_location_code?: string;
  qty_expected: number;
  qty_putaway: number;
  unit_cost: number;
  qc_status: string;
  status: string;
  assigned_to?: string;
  qc_notes?: string;
  completed_by?: string;
  created_by?: string;
  created_at: string;
}

export interface WMSBinMove {
  move_id: number;
  move_no: string;
  warehouse_id: number;
  warehouse_name?: string;
  kode_produk: string;
  nama_produk: string;
  batch_no: string;
  from_location_id: number;
  from_location_code?: string;
  to_location_id: number;
  to_location_code?: string;
  qty: number;
  reason: string;
  status: string;
  moved_by?: string;
  moved_at: string;
}

export interface WMSPickWaveItem {
  wave_item_id: number;
  seq: number;
  kode_produk: string;
  nama_produk: string;
  location_code?: string;
  batch_no: string;
  expiry_date?: string;
  qty_requested: number;
  qty_picked: number;
  qty_packed: number;
  pick_status: string;
}

export interface WMSPickWave {
  wave_id: number;
  wave_no: string;
  warehouse_id: number;
  warehouse_name?: string;
  strategy: string;
  source_doc_type: string;
  source_doc_no?: string;
  status: string;
  picker_name?: string;
  packer_name?: string;
  packed_packages: number;
  notes?: string;
  created_by?: string;
  created_at: string;
  item_count?: number;
  short_count?: number;
  items?: WMSPickWaveItem[];
}

export interface WMSReplenishmentRule {
  rule_id: number;
  warehouse_id: number;
  warehouse_name?: string;
  kode_produk: string;
  nama_produk?: string;
  min_qty: number;
  max_qty: number;
  reorder_qty: number;
  preferred_supplier?: string;
  is_active: boolean;
}

export interface WMSReplenishmentSuggestion {
  rule_id: number;
  warehouse_id: number;
  warehouse_name?: string;
  kode_produk: string;
  nama_produk: string;
  qty_on_hand: number;
  qty_reserved: number;
  qty_atp: number;
  min_qty: number;
  max_qty: number;
  reorder_qty: number;
  suggested_order_qty: number;
  est_unit_cost: number;
  est_line_total: number;
  preferred_supplier?: string;
  needs_reorder: boolean;
}

export interface WMSReplenishPRResult {
  pr_id: number;
  pr_no: string;
  item_count: number;
  estimated_total: number;
}

function buildWMSQuery(params?: { warehouse_id?: number; status?: string; qc_status?: string; q?: string }) {
  const qs = new URLSearchParams();
  if (params?.warehouse_id && params.warehouse_id > 0) qs.set('warehouse_id', String(params.warehouse_id));
  if (params?.status) qs.set('status', params.status);
  if (params?.qc_status) qs.set('qc_status', params.qc_status);
  if (params?.q) qs.set('q', params.q);
  const s = qs.toString();
  return s ? `?${s}` : '';
}

export const wmsEnterpriseApi = {
  listWMSLots: async (params?: { warehouse_id?: number; qc_status?: string; q?: string }): Promise<WMSStockLot[]> => {
    const res = await boFetch<{ items: WMSStockLot[] }>(`/api/v1/erp/wms/lots${buildWMSQuery(params)}`);
    return res.items ?? [];
  },
  upsertWMSLot: (payload: {
    warehouse_id: number;
    location_id?: number;
    kode_produk: string;
    batch_no: string;
    mfg_date?: string;
    expiry_date?: string;
    qc_status?: string;
    qty_delta: number;
    unit_cost?: number;
    notes?: string;
  }): Promise<WMSStockLot> =>
    boFetch('/api/v1/erp/wms/lots', { method: 'POST', body: JSON.stringify(payload) }),
  updateWMSLotQC: (lotId: number, payload: { qc_status: string; notes?: string }): Promise<WMSStockLot> =>
    boFetch(`/api/v1/erp/wms/lots/${lotId}/qc`, { method: 'PATCH', body: JSON.stringify(payload) }),

  listWMSATP: async (params?: { warehouse_id?: number; q?: string }): Promise<WMSATPSummary[]> => {
    const res = await boFetch<{ items: WMSATPSummary[] }>(`/api/v1/erp/wms/atp${buildWMSQuery(params)}`);
    return res.items ?? [];
  },
  listWMSReservations: async (params?: { warehouse_id?: number; status?: string }): Promise<WMSStockReservation[]> => {
    const res = await boFetch<{ items: WMSStockReservation[] }>(`/api/v1/erp/wms/reservations${buildWMSQuery(params)}`);
    return res.items ?? [];
  },
  createWMSReservation: (payload: {
    warehouse_id: number;
    lot_id?: number;
    kode_produk: string;
    source_doc_type: string;
    source_doc_no?: string;
    qty_reserved: number;
    notes?: string;
  }): Promise<WMSStockReservation> =>
    boFetch('/api/v1/erp/wms/reservations', { method: 'POST', body: JSON.stringify(payload) }),
  releaseWMSReservation: (id: number, status = 'RELEASED'): Promise<WMSStockReservation> =>
    boFetch(`/api/v1/erp/wms/reservations/${id}/release`, { method: 'POST', body: JSON.stringify({ status }) }),

  listWMSPutaway: async (params?: { warehouse_id?: number; status?: string }): Promise<WMSPutawayTask[]> => {
    const res = await boFetch<{ items: WMSPutawayTask[] }>(`/api/v1/erp/wms/putaway${buildWMSQuery(params)}`);
    return res.items ?? [];
  },
  createWMSPutaway: (payload: {
    warehouse_id: number;
    grn_no?: string;
    kode_produk: string;
    batch_no?: string;
    expiry_date?: string;
    to_location_id?: number;
    qty_expected: number;
    unit_cost?: number;
    assigned_to?: string;
    qc_notes?: string;
  }): Promise<WMSPutawayTask> =>
    boFetch('/api/v1/erp/wms/putaway', { method: 'POST', body: JSON.stringify(payload) }),
  completeWMSPutaway: (
    id: number,
    payload: { to_location_id?: number; qty_putaway: number; qc_status: string; qc_notes?: string },
  ): Promise<WMSPutawayTask> =>
    boFetch(`/api/v1/erp/wms/putaway/${id}/complete`, { method: 'POST', body: JSON.stringify(payload) }),

  listWMSBinMoves: async (params?: { warehouse_id?: number }): Promise<WMSBinMove[]> => {
    const res = await boFetch<{ items: WMSBinMove[] }>(`/api/v1/erp/wms/bin-moves${buildWMSQuery(params)}`);
    return res.items ?? [];
  },
  createWMSBinMove: (payload: {
    warehouse_id: number;
    kode_produk: string;
    batch_no?: string;
    from_location_id: number;
    to_location_id: number;
    qty: number;
    reason?: string;
  }): Promise<WMSBinMove> =>
    boFetch('/api/v1/erp/wms/bin-moves', { method: 'POST', body: JSON.stringify(payload) }),

  listWMSPickWaves: async (params?: { warehouse_id?: number; status?: string }): Promise<WMSPickWave[]> => {
    const res = await boFetch<{ items: WMSPickWave[] }>(`/api/v1/erp/wms/waves${buildWMSQuery(params)}`);
    return res.items ?? [];
  },
  getWMSPickWave: (id: number): Promise<WMSPickWave> => boFetch(`/api/v1/erp/wms/waves/${id}`),
  createWMSPickWave: (payload: {
    warehouse_id: number;
    strategy: 'FEFO' | 'FIFO';
    source_doc_type: string;
    source_doc_no?: string;
    notes?: string;
    items: Array<{ kode_produk: string; qty_requested: number }>;
  }): Promise<WMSPickWave> =>
    boFetch('/api/v1/erp/wms/waves', { method: 'POST', body: JSON.stringify(payload) }),
  confirmWMSPickWave: (
    id: number,
    payload: { action: 'PICK' | 'PACK' | 'COMPLETE'; picker_name?: string; packer_name?: string; packed_packages?: number },
  ): Promise<WMSPickWave> =>
    boFetch(`/api/v1/erp/wms/waves/${id}/confirm`, { method: 'POST', body: JSON.stringify(payload) }),

  listWMSReplenishmentRules: async (params?: { warehouse_id?: number; q?: string }): Promise<WMSReplenishmentRule[]> => {
    const res = await boFetch<{ items: WMSReplenishmentRule[] }>(`/api/v1/erp/wms/replenishment/rules${buildWMSQuery(params)}`);
    return res.items ?? [];
  },
  upsertWMSReplenishmentRule: (payload: {
    warehouse_id: number;
    kode_produk: string;
    min_qty: number;
    max_qty: number;
    reorder_qty: number;
    preferred_supplier?: string;
    is_active?: boolean;
  }): Promise<WMSReplenishmentRule> =>
    boFetch('/api/v1/erp/wms/replenishment/rules', { method: 'POST', body: JSON.stringify(payload) }),
  deleteWMSReplenishmentRule: (ruleId: number): Promise<{ deleted: boolean }> =>
    boFetch(`/api/v1/erp/wms/replenishment/rules/${ruleId}`, { method: 'DELETE' }),
  scanWMSReplenishmentSuggestions: async (warehouseId?: number): Promise<WMSReplenishmentSuggestion[]> => {
    const res = await boFetch<{ items: WMSReplenishmentSuggestion[] }>(
      `/api/v1/erp/wms/replenishment/suggestions${buildWMSQuery({ warehouse_id: warehouseId })}`,
    );
    return res.items ?? [];
  },
  generatePRFromReplenishment: (payload: {
    warehouse_id: number;
    kode_produks?: string[];
    notes?: string;
  }): Promise<WMSReplenishPRResult> =>
    boFetch('/api/v1/erp/wms/replenishment/generate-pr', { method: 'POST', body: JSON.stringify(payload) }),
};
