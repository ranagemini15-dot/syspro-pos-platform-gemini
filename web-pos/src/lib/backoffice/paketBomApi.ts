import { boFetch } from './client';

export interface PaketSubstituteItem {
  substitute_id?: number;
  kode_paket?: string;
  primary_kode_produk: string;
  substitute_kode_produk: string;
  substitute_nama_produk?: string;
  priority: number;
  qty_ratio: number;
  max_hpp_diff?: number | null;
  hpp_unit?: number;
  is_active?: boolean;
}

export interface PaketBomItem {
  kode_produk: string;
  nama_produk?: string;
  jumlah: number;
  harga: number;
  seq?: number;
  hpp_unit?: number;
  allow_substitute?: boolean;
  is_optional?: boolean;
  allocated_pct?: number;
  substitutes?: PaketSubstituteItem[];
}

export interface PaketBomRow {
  kode_paket: string;
  nama_paket: string;
  satuan_paket: string;
  harga_paket: number;
  diskon_paket: number;
  pajak_paket: number;
  kode_event: string;
  remark: string;
  sku_produk?: string;
  kode_barcode?: string;
  bundle_mode: 'PRE_ASSEMBLED' | 'VIRTUAL' | string;
  hpp_paket: number;
  allow_additional_discount: boolean;
  allow_substitute: boolean;
  is_active: boolean;
  stock_paket: number;
  items: PaketBomItem[];
}

export interface PaketBomUpsertPayload {
  kode_paket: string;
  nama_paket: string;
  satuan_paket?: string;
  harga_paket: number;
  diskon_paket: number;
  kode_event?: string;
  remark?: string;
  bundle_mode?: 'PRE_ASSEMBLED' | 'VIRTUAL';
  allow_additional_discount?: boolean;
  allow_substitute?: boolean;
  is_active?: boolean;
  items: PaketBomItem[];
  substitutes?: PaketSubstituteItem[];
}

export interface PaketAssemblyAllocationInput {
  primary_kode_produk: string;
  actual_kode_produk: string;
  total_qty: number;
}

export interface PaketAssemblyRequestPayload {
  assembly_type: 'GENERATE' | 'DISASSEMBLE';
  kode_cabang: string;
  qty_paket: number;
  allow_auto_substitute?: boolean;
  notes?: string;
  allocations?: PaketAssemblyAllocationInput[];
}

export interface PaketAssemblyAllocationPreview {
  seq: number;
  primary_kode_produk: string;
  primary_nama_produk: string;
  actual_kode_produk: string;
  actual_nama_produk: string;
  is_substituted: boolean;
  qty_per_paket: number;
  required_total_qty: number;
  available_stock: number;
  allocated_qty: number;
  shortage_qty: number;
  hpp_unit: number;
  hpp_total: number;
}

export interface PaketAssemblySubstituteOption {
  primary_kode_produk: string;
  substitute_kode_produk: string;
  substitute_nama_produk: string;
  priority: number;
  qty_ratio: number;
  available_stock: number;
  hpp_unit: number;
}

export interface PaketAssemblyPreviewResult {
  assembly_type: 'GENERATE' | 'DISASSEMBLE' | string;
  kode_cabang: string;
  kode_paket: string;
  nama_paket: string;
  sku_paket: string;
  qty_paket: number;
  current_paket_stock: number;
  projected_paket_qty: number;
  can_execute: boolean;
  has_substitution: boolean;
  estimated_hpp_per_paket: number;
  estimated_total_hpp: number;
  warnings?: string[];
  allocations: PaketAssemblyAllocationPreview[];
  substitute_options?: PaketAssemblySubstituteOption[];
}

export interface PaketAssemblyItemRow {
  item_id: number;
  seq: number;
  primary_kode_produk: string;
  primary_nama_produk?: string;
  actual_kode_produk: string;
  actual_nama_produk?: string;
  is_substituted: boolean;
  qty_per_paket: number;
  total_qty: number;
  hpp_unit: number;
  hpp_total: number;
}

export interface PaketAssemblyRow {
  assembly_id: number;
  assembly_no: string;
  assembly_type: 'GENERATE' | 'DISASSEMBLE' | string;
  kode_cabang: string;
  kode_paket: string;
  nama_paket?: string;
  sku_paket: string;
  qty_paket: number;
  hpp_per_paket: number;
  total_hpp: number;
  has_substitution: boolean;
  status: string;
  notes?: string;
  created_by: string;
  created_at: string;
  items: PaketAssemblyItemRow[];
}

export const paketBomApi = {
  listPaketBom: (kodeCabang = '') => {
    const qs = kodeCabang.trim() ? `?kode_cabang=${encodeURIComponent(kodeCabang.trim())}` : '';
    return boFetch<{ items: PaketBomRow[]; count: number }>(`/api/v1/backoffice/paket${qs}`);
  },
  upsertPaketBom: (payload: PaketBomUpsertPayload) =>
    boFetch<PaketBomRow>('/api/v1/backoffice/paket', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  previewPaketAssembly: (kodePaket: string, payload: PaketAssemblyRequestPayload) =>
    boFetch<PaketAssemblyPreviewResult>(
      `/api/v1/backoffice/paket/${encodeURIComponent(kodePaket)}/assembly-preview`,
      {
        method: 'POST',
        body: JSON.stringify(payload),
      },
    ),
  executePaketAssembly: (kodePaket: string, payload: PaketAssemblyRequestPayload) =>
    boFetch<PaketAssemblyRow>(
      `/api/v1/backoffice/paket/${encodeURIComponent(kodePaket)}/assembly`,
      {
        method: 'POST',
        body: JSON.stringify(payload),
      },
    ),
  listPaketAssemblies: (params?: { kode_paket?: string; kode_cabang?: string; limit?: number }) => {
    const qs = new URLSearchParams();
    if (params?.kode_paket) qs.set('kode_paket', params.kode_paket);
    if (params?.kode_cabang) qs.set('kode_cabang', params.kode_cabang);
    if (params?.limit) qs.set('limit', String(params.limit));
    const q = qs.toString();
    return boFetch<{ items: PaketAssemblyRow[]; count: number }>(
      `/api/v1/backoffice/paket/assemblies${q ? `?${q}` : ''}`,
    );
  },
};