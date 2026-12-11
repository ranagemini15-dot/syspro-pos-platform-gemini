import { boFetch } from './client';

export type CostBearer = 'INTERNAL' | 'SUPPLIER' | (string & {});

export type ComplimentaryReason =
  | 'HADIAH_EVENT'
  | 'BONUS_VIP'
  | 'PROMO_GWP'
  | 'KOMPENSASI_KOMPLAIN'
  | 'SPONSORSHIP' | (string & {});

export type GoodsIssueType =
  | 'SPONSORSHIP'
  | 'HADIAH_EVENT'
  | 'SAMPLE_DISPLAY'
  | 'WAKAF_CSR'
  | 'KONSUMSI_INTERNAL' | (string & {});

export type GoodsIssueStatus = 'DRAFT' | 'APPROVED' | 'VOIDED';

export const COMPLIMENTARY_REASONS: Array<{
  value: ComplimentaryReason;
  label: string;
  desc: string;
}> = [
  { value: 'HADIAH_EVENT', label: 'Hadiah Event / Pameran', desc: 'Doorprize, hadiah lomba, atau apresiasi pengunjung event' },
  { value: 'BONUS_VIP', label: 'Bonus Pelanggan VIP / Lembaga', desc: 'Apresiasi khusus pelanggan prioritas / pembelian besar' },
  { value: 'PROMO_GWP', label: 'Promo Gift With Purchase (GWP)', desc: 'Hadiah langsung program bundling / syarat belanja' },
  { value: 'KOMPENSASI_KOMPLAIN', label: 'Kompensasi Komplain', desc: 'Penggantian / itikad baik atas kendala layanan atau produk' },
  { value: 'SPONSORSHIP', label: 'Dukungan Sponsorship', desc: 'Barang sponsor yang diserahkan langsung di meja kasir' },
];

export const GOODS_ISSUE_TYPES: Array<{
  value: GoodsIssueType;
  label: string;
  desc: string;
}> = [
  { value: 'SPONSORSHIP', label: 'Sponsorship / Mitra', desc: 'Dukungan produk untuk acara, komunitas, atau mitra strategis' },
  { value: 'HADIAH_EVENT', label: 'Hadiah Event / Doorprize', desc: 'Pengeluaran barang hadiah acara tanpa faktur POS' },
  { value: 'SAMPLE_DISPLAY', label: 'Sample / Display Toko', desc: 'Barang contoh untuk display rak, tester, atau presentasi' },
  { value: 'WAKAF_CSR', label: 'Wakaf / CSR / Sosial', desc: 'Penyaluran wakaf Al-Quran, donasi lembaga, atau kegiatan CSR' },
  { value: 'KONSUMSI_INTERNAL', label: 'Konsumsi / Operasional Internal', desc: 'Pemakaian internal kantor, tim pemasaran, atau pelatihan' },
];

export const COST_BEARER_OPTIONS: Array<{
  value: CostBearer;
  label: string;
  shortLabel: string;
  desc: string;
}> = [
  {
    value: 'INTERNAL',
    label: 'INTERNAL (Ditanggung Toko / Marketing)',
    shortLabel: 'INTERNAL (Toko)',
    desc: 'HPP dicatat sebagai Beban Promosi/Marketing; jika barang supplier, toko tetap membayar HPP ke supplier saat Closing.',
  },
  {
    value: 'SUPPLIER',
    label: 'SUPPLIER (Dukungan Promo Supplier)',
    shortLabel: 'SUPPLIER',
    desc: 'Barang dianggap dukungan promosi dari supplier sehingga HPP tidak ditagihkan ke toko saat Closing Supplier.',
  },
];

export interface GoodsIssueItem {
  detail_id: number;
  issue_id: number;
  seq: number;
  kode_produk: string;
  nama_produk: string;
  satuan?: string | null;
  qty: number;
  harga_retail_ref: number;
  hpp_unit: number;
  total_hpp: number;
  kode_suplier?: string | null;
  supplier_settlement_id?: number | null;
  item_note?: string | null;
}

export interface GoodsIssue {
  issue_id: number;
  tenant_id: number;
  no_issue: string;
  tanggal: string;
  kode_pameran: string;
  kode_cabang: string;
  warehouse_id?: number | null;
  issue_type: GoodsIssueType | string;
  recipient_name: string;
  recipient_org?: string | null;
  cost_center: string;
  event_code?: string | null;
  cost_bearer: CostBearer | string;
  status: GoodsIssueStatus | string;
  total_qty: number;
  total_hpp: number;
  total_retail_ref: number;
  notes?: string | null;
  created_by: string;
  created_at: string;
  approved_by?: string | null;
  approved_at?: string | null;
  voided_by?: string | null;
  voided_at?: string | null;
  void_reason?: string | null;
  items?: GoodsIssueItem[];
}

export interface GoodsIssueCreateInput {
  kode_pameran: string;
  kode_cabang?: string;
  warehouse_id?: number | null;
  tanggal?: string;
  issue_type: GoodsIssueType;
  recipient_name: string;
  recipient_org?: string;
  cost_center: string;
  event_code?: string;
  cost_bearer: CostBearer;
  notes?: string;
  items: Array<{
    kode_produk: string;
    qty: number;
    item_note?: string;
  }>;
}

export interface GoodsIssueSalesGridRow {
  source?: 'POS_COMPLIMENTARY' | 'SCM_GOODS_ISSUE' | string;
  issue_id: number;
  no_issue: string;
  tanggal: string;
  kode_pameran: string;
  issue_type: string;
  payment_type: string;
  cost_bearer: string;
  recipient_name: string;
  cost_center: string;
  kode_produk: string;
  nama_produk: string;
  qty: number;
  omzet: number;
  hpp_unit: number;
  total_hpp: number;
  harga_retail_ref: number;
  approved_by: string;
}

export interface VerifySupervisorPinResult {
  authorized: boolean;
  permission?: string;
  supervisor: {
    user_id: number;
    user_name: string;
    role_id: number;
    role_name: string;
  };
  verified_at: string;
}

export const goodsIssueApi = {
  listGoodsIssues: (params?: {
    tgl_awal?: string;
    tgl_akhir?: string;
    kode_pameran?: string;
    status?: string;
    issue_type?: string;
    cost_bearer?: string;
    q?: string;
    limit?: number;
  }) => {
    const qs = new URLSearchParams();
    if (params?.tgl_awal) qs.set('tgl_awal', params.tgl_awal);
    if (params?.tgl_akhir) qs.set('tgl_akhir', params.tgl_akhir);
    if (params?.kode_pameran) qs.set('kode_pameran', params.kode_pameran);
    if (params?.status) qs.set('status', params.status);
    if (params?.issue_type) qs.set('issue_type', params.issue_type);
    if (params?.cost_bearer) qs.set('cost_bearer', params.cost_bearer);
    if (params?.q) qs.set('q', params.q);
    if (params?.limit) qs.set('limit', String(params.limit));
    return boFetch<{ items: GoodsIssue[]; count: number }>(
      `/api/v1/backoffice/goods-issues?${qs.toString()}`,
    );
  },

  createGoodsIssueDraft: (payload: GoodsIssueCreateInput) =>
    boFetch<GoodsIssue>('/api/v1/backoffice/goods-issues', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  getGoodsIssue: (issueId: number) =>
    boFetch<GoodsIssue>(`/api/v1/backoffice/goods-issues/${issueId}`),

  approveGoodsIssue: (
    issueId: number,
    payload?: { supervisor_pin?: string; supervisor_username?: string },
  ) =>
    boFetch<GoodsIssue>(`/api/v1/backoffice/goods-issues/${issueId}/approve`, {
      method: 'POST',
      body: JSON.stringify(payload ?? {}),
    }),

  voidGoodsIssue: (
    issueId: number,
    payload: { void_reason: string; supervisor_pin?: string; supervisor_username?: string },
  ) =>
    boFetch<GoodsIssue>(`/api/v1/backoffice/goods-issues/${issueId}/void`, {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  listGoodsIssueSalesGrid: (params?: {
    tgl_awal?: string;
    tgl_akhir?: string;
    kode_pameran?: string;
  }) => {
    const qs = new URLSearchParams();
    if (params?.tgl_awal) qs.set('tgl_awal', params.tgl_awal);
    if (params?.tgl_akhir) qs.set('tgl_akhir', params.tgl_akhir);
    if (params?.kode_pameran) qs.set('kode_pameran', params.kode_pameran);
    return boFetch<{
      items: GoodsIssueSalesGridRow[];
      count: number;
      total_internal_promo_hpp: number;
    }>(`/api/v1/backoffice/goods-issues/sales-grid?${qs.toString()}`);
  },

  verifySupervisorPin: (payload: {
    pin_code: string;
    required_permission?: string;
    supervisor_user_name?: string;
  }) =>
    boFetch<VerifySupervisorPinResult>('/api/v1/auth/verify-pin', {
      method: 'POST',
      body: JSON.stringify({
        pin_code: payload.pin_code,
        required_permission: payload.required_permission ?? 'can_cancel_transaction',
        supervisor_user_name: payload.supervisor_user_name ?? '',
      }),
    }),
};