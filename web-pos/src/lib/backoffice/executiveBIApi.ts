import { boFetch } from './client';

export interface POSATPDriftItem {
  warehouse_id: number;
  warehouse_name: string;
  kode_cabang: string;
  kode_produk: string;
  nama_produk: string;
  pos_qty_fisik: number;
  pos_qty_booked: number;
  pos_qty_available: number;
  wms_qty_on_hand: number;
  wms_qty_reserved: number;
  wms_qty_atp: number;
  drift_qty: number;
}

export interface POSATPSyncLog {
  sync_id: number;
  warehouse_id: number;
  warehouse_name?: string;
  kode_cabang: string;
  sync_mode: string;
  skus_checked: number;
  skus_updated: number;
  total_variance: number;
  status: string;
  notes?: string;
  triggered_by?: string;
  synced_at: string;
}

export interface ExecutiveBIEntityRow {
  entity_id: number;
  entity_name: string;
  pos_revenue: number;
  b2b_revenue: number;
  total_revenue: number;
  ar_open: number;
  ap_open: number;
  inventory_value: number;
}

export interface ExecutiveBIDailyTrend {
  date: string;
  pos_revenue: number;
  b2b_revenue: number;
  total_revenue: number;
}

export interface ExecutiveBIAlert {
  code: string;
  severity: 'CRITICAL' | 'WARNING' | 'INFO';
  title: string;
  detail: string;
  route: string;
}

export interface ExecutiveBIOverview {
  start_date: string;
  end_date: string;
  entity_id?: number;
  pos_revenue: number;
  pos_tx_count: number;
  b2b_revenue: number;
  b2b_invoice_count: number;
  total_revenue: number;
  b2b_share_pct: number;
  total_ar_open: number;
  overdue_ar_amount: number;
  total_ap_open: number;
  overdue_ap_amount: number;
  ic_open_amount: number;
  inventory_value: number;
  total_lot_count: number;
  expiring_lots_30d: number;
  shortage_skus: number;
  open_putaway_tasks: number;
  open_pick_waves: number;
  open_pr_count: number;
  open_rfq_count: number;
  pending_approvals: number;
  unreconciled_bank_lines: number;
  pos_wms_drift_count: number;
  entities: ExecutiveBIEntityRow[];
  daily_trends: ExecutiveBIDailyTrend[];
  alerts: ExecutiveBIAlert[];
}

export interface ExecutiveBIKPISnapshot {
  snapshot_id: number;
  entity_id?: number;
  entity_name?: string;
  snapshot_date: string;
  pos_revenue: number;
  b2b_revenue: number;
  total_ar_open: number;
  total_ap_open: number;
  inventory_value: number;
  atp_shortage_skus: number;
  expiring_lots_30d: number;
  pending_approvals: number;
  created_by?: string;
  created_at: string;
}

export const executiveBIApi = {
  getExecutiveOverview: (params?: { entity_id?: number; start_date?: string; end_date?: string }): Promise<ExecutiveBIOverview> => {
    const qs = new URLSearchParams();
    if (params?.entity_id) qs.set('entity_id', String(params.entity_id));
    if (params?.start_date) qs.set('start_date', params.start_date);
    if (params?.end_date) qs.set('end_date', params.end_date);
    return boFetch(`/api/v1/erp/bi/overview${qs.toString() ? `?${qs}` : ''}`);
  },
  listKPISnapshots: async (params?: { entity_id?: number; limit?: number }): Promise<ExecutiveBIKPISnapshot[]> => {
    const qs = new URLSearchParams();
    if (params?.entity_id) qs.set('entity_id', String(params.entity_id));
    if (params?.limit) qs.set('limit', String(params.limit));
    const res = await boFetch<{ items: ExecutiveBIKPISnapshot[] }>(`/api/v1/erp/bi/snapshots${qs.toString() ? `?${qs}` : ''}`);
    return res.items ?? [];
  },
  captureKPISnapshot: (entityId?: number): Promise<ExecutiveBIKPISnapshot> =>
    boFetch('/api/v1/erp/bi/snapshots', {
      method: 'POST',
      body: JSON.stringify({ entity_id: entityId ?? null }),
    }),
  listPOSATPDrift: async (params?: { warehouse_id?: number; q?: string }): Promise<POSATPDriftItem[]> => {
    const qs = new URLSearchParams();
    if (params?.warehouse_id) qs.set('warehouse_id', String(params.warehouse_id));
    if (params?.q) qs.set('q', params.q);
    const res = await boFetch<{ items: POSATPDriftItem[] }>(`/api/v1/erp/bi/atp-sync/drift${qs.toString() ? `?${qs}` : ''}`);
    return res.items ?? [];
  },
  runPOSATPSync: (payload: { warehouse_id: number; sync_mode?: 'WMS_TO_POS' | 'FULL_RECONCILE'; notes?: string }): Promise<POSATPSyncLog> =>
    boFetch('/api/v1/erp/bi/atp-sync/run', { method: 'POST', body: JSON.stringify(payload) }),
  listPOSATPSyncLogs: async (warehouseId?: number): Promise<POSATPSyncLog[]> => {
    const q = warehouseId ? `?warehouse_id=${warehouseId}` : '';
    const res = await boFetch<{ items: POSATPSyncLog[] }>(`/api/v1/erp/bi/atp-sync/logs${q}`);
    return res.items ?? [];
  },
};
