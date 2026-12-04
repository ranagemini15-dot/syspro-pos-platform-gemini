import { boFetch } from './client';

export type WarehouseType =
  | 'CENTRAL_DC'
  | 'BRANCH_WH'
  | 'STORE_STOCK'
  | 'EXHIBITION_BOX'
  | 'TRANSIT'
  | 'QUARANTINE';

export type WarehouseLocationType =
  | 'STORAGE'
  | 'PICKING'
  | 'RECEIVING'
  | 'STAGING'
  | 'QUARANTINE'
  | 'DAMAGED';

export interface WarehouseItem {
  warehouse_id: number;
  tenant_id: number;
  entity_id?: number | null;
  entity_code?: string | null;
  entity_name?: string | null;
  branch_id?: number | null;
  branch_code?: string | null;
  branch_name?: string | null;
  outlet_id?: number | null;
  outlet_code?: string | null;
  outlet_name?: string | null;
  warehouse_code: string;
  warehouse_name: string;
  warehouse_type: WarehouseType | string;
  address?: string | null;
  phone?: string | null;
  allow_negative_stock: boolean;
  is_active: boolean;
  is_default_for_outlet: boolean;
  location_count: number;
  active_location_count: number;
  created_by?: string | null;
  updated_by?: string | null;
  created_at?: string | null;
  updated_at?: string | null;
}

export interface WarehouseUpsertPayload {
  warehouse_id?: number;
  entity_id: number;
  branch_id?: number | null;
  outlet_id?: number | null;
  warehouse_code: string;
  warehouse_name: string;
  warehouse_type: WarehouseType | string;
  address?: string | null;
  phone?: string | null;
  allow_negative_stock: boolean;
  is_active: boolean;
  set_as_outlet_default?: boolean;
}

export interface WarehouseLocationItem {
  location_id: number;
  tenant_id: number;
  entity_id?: number | null;
  warehouse_id: number;
  warehouse_code?: string;
  warehouse_name?: string;
  location_code: string;
  location_name: string;
  location_type: WarehouseLocationType | string;
  aisle?: string | null;
  rack?: string | null;
  bin?: string | null;
  description?: string | null;
  is_default: boolean;
  is_active: boolean;
  created_by?: string | null;
  updated_by?: string | null;
  created_at?: string | null;
  updated_at?: string | null;
}

export interface WarehouseLocationUpsertPayload {
  location_id?: number;
  warehouse_id: number;
  location_code: string;
  location_name: string;
  location_type: WarehouseLocationType | string;
  aisle?: string | null;
  rack?: string | null;
  bin?: string | null;
  description?: string | null;
  is_default: boolean;
  is_active: boolean;
}

export const WAREHOUSE_TYPE_META: Record<string, { label: string; badgeClass: string }> = {
  CENTRAL_DC: {
    label: 'Gudang Pusat (DC)',
    badgeClass: 'bg-indigo-100 text-indigo-700 dark:bg-indigo-950/60 dark:text-indigo-300',
  },
  BRANCH_WH: {
    label: 'Gudang Cabang',
    badgeClass: 'bg-sky-100 text-sky-700 dark:bg-sky-950/60 dark:text-sky-300',
  },
  STORE_STOCK: {
    label: 'Stok Toko / Store',
    badgeClass: 'bg-emerald-100 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300',
  },
  EXHIBITION_BOX: {
    label: 'Box / Stok Pameran',
    badgeClass: 'bg-amber-100 text-amber-700 dark:bg-amber-950/60 dark:text-amber-300',
  },
  TRANSIT: {
    label: 'Gudang Transit',
    badgeClass: 'bg-purple-100 text-purple-700 dark:bg-purple-950/60 dark:text-purple-300',
  },
  QUARANTINE: {
    label: 'Karantina / Retur',
    badgeClass: 'bg-rose-100 text-rose-700 dark:bg-rose-950/60 dark:text-rose-300',
  },
};

export const LOCATION_TYPE_META: Record<string, { label: string; badgeClass: string }> = {
  STORAGE: {
    label: 'Penyimpanan (Storage)',
    badgeClass: 'bg-emerald-100 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300',
  },
  PICKING: {
    label: 'Area Picking',
    badgeClass: 'bg-sky-100 text-sky-700 dark:bg-sky-950/60 dark:text-sky-300',
  },
  RECEIVING: {
    label: 'Penerimaan (Receiving)',
    badgeClass: 'bg-indigo-100 text-indigo-700 dark:bg-indigo-950/60 dark:text-indigo-300',
  },
  STAGING: {
    label: 'Staging / Pengiriman',
    badgeClass: 'bg-amber-100 text-amber-700 dark:bg-amber-950/60 dark:text-amber-300',
  },
  QUARANTINE: {
    label: 'Karantina QC',
    badgeClass: 'bg-orange-100 text-orange-700 dark:bg-orange-950/60 dark:text-orange-300',
  },
  DAMAGED: {
    label: 'Barang Rusak / Bad Stock',
    badgeClass: 'bg-rose-100 text-rose-700 dark:bg-rose-950/60 dark:text-rose-300',
  },
};

export const warehouseApi = {
  listWarehouses(params?: {
    entity_id?: number;
    branch_id?: number;
    outlet_id?: number;
    warehouse_type?: string;
    q?: string;
    include_inactive?: boolean;
  }) {
    const qs = new URLSearchParams();
    if (params?.entity_id) qs.set('entity_id', String(params.entity_id));
    if (params?.branch_id) qs.set('branch_id', String(params.branch_id));
    if (params?.outlet_id) qs.set('outlet_id', String(params.outlet_id));
    if (params?.warehouse_type && params.warehouse_type !== 'ALL') {
      qs.set('warehouse_type', params.warehouse_type);
    }
    if (params?.q) qs.set('q', params.q);
    if (params?.include_inactive) qs.set('include_inactive', 'true');
    const suffix = qs.toString() ? `?${qs.toString()}` : '';
    return boFetch<{ items: WarehouseItem[]; count: number }>(`/api/v1/backoffice/warehouses${suffix}`);
  },

  upsertWarehouse(payload: WarehouseUpsertPayload) {
    return boFetch<WarehouseItem>('/api/v1/backoffice/warehouses', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  },

  setWarehouseStatus(warehouseId: number, isActive: boolean) {
    return boFetch<{ warehouse_id: number; is_active: boolean }>(
      `/api/v1/backoffice/warehouses/${warehouseId}/status`,
      {
        method: 'PATCH',
        body: JSON.stringify({ is_active: isActive }),
      },
    );
  },

  listWarehouseLocations(warehouseId: number, includeInactive = true) {
    const suffix = includeInactive ? '?include_inactive=true' : '';
    return boFetch<{ items: WarehouseLocationItem[]; count: number }>(
      `/api/v1/backoffice/warehouses/${warehouseId}/locations${suffix}`,
    );
  },

  upsertWarehouseLocation(warehouseId: number, payload: WarehouseLocationUpsertPayload) {
    return boFetch<WarehouseLocationItem>(`/api/v1/backoffice/warehouses/${warehouseId}/locations`, {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  },

  setWarehouseLocationStatus(locationId: number, isActive: boolean) {
    return boFetch<{ location_id: number; is_active: boolean }>(
      `/api/v1/backoffice/warehouse-locations/${locationId}/status`,
      {
        method: 'PATCH',
        body: JSON.stringify({ is_active: isActive }),
      },
    );
  },

  deleteWarehouseLocation(locationId: number) {
    return boFetch<{ deleted: boolean; location_id: number }>(
      `/api/v1/backoffice/warehouse-locations/${locationId}`,
      {
        method: 'DELETE',
      },
    );
  },
};
