import { boFetch } from './client';

export interface PurchaseOrderItem {
  po_item_id: number;
  po_id: number;
  seq: number;
  kode_produk: string;
  nama_produk: string;
  uom: string;
  qty_ordered: number;
  qty_received: number;
  unit_cost: number;
  discount_pct: number;
  tax_pct: number;
  line_total: number;
  notes?: string | null;
}

export interface PurchaseOrder {
  po_id: number;
  tenant_id: number;
  entity_id: number;
  entity_name?: string;
  warehouse_id: number;
  warehouse_code?: string;
  warehouse_name?: string;
  po_no: string;
  po_date: string;
  expected_date?: string | null;
  kode_suplier: string;
  supplier_name: string;
  currency_code: string;
  payment_term_day: number;
  subtotal: number;
  discount_amount: number;
  tax_amount: number;
  grand_total: number;
  status: string;
  supplier_ack_status?: 'PENDING' | 'ACKNOWLEDGED' | 'PARTIAL_ACK' | 'REJECTED' | string;
  supplier_ack_at?: string | null;
  supplier_ack_by?: string | null;
  supplier_eta_date?: string | null;
  supplier_ack_note?: string | null;
  notes?: string | null;
  approved_by?: string | null;
  created_by?: string | null;
  created_at: string;
  item_count?: number;
  total_ordered?: number;
  total_received?: number;
  items?: PurchaseOrderItem[];
}

export type GRNReceiptSource =
  | 'INVENTORY_REQUEST'
  | 'INTERNAL_PUSH'
  | 'EVENT_SUPPORT'
  | 'FROM_PO'
  | 'DIRECT_SUPPLIER';

export const GRN_SOURCE_META: Record<GRNReceiptSource, { label: string; shortLabel: string; badgeClass: string }> = {
  INVENTORY_REQUEST: {
    label: 'Dari Inventory Request (Permintaan Stok)',
    shortLabel: 'Inventory Request',
    badgeClass: 'bg-indigo-100 text-indigo-700 dark:bg-indigo-950/60 dark:text-indigo-300',
  },
  INTERNAL_PUSH: {
    label: 'Drop Langsung Internal Group (Tanpa Diminta)',
    shortLabel: 'Drop Group Internal',
    badgeClass: 'bg-purple-100 text-purple-700 dark:bg-purple-950/60 dark:text-purple-300',
  },
  EVENT_SUPPORT: {
    label: 'Support Pameran / Event dari Group',
    shortLabel: 'Support Pameran',
    badgeClass: 'bg-amber-100 text-amber-700 dark:bg-amber-950/60 dark:text-amber-300',
  },
  FROM_PO: {
    label: 'Dari Purchase Order (PO Supplier)',
    shortLabel: 'Purchase Order',
    badgeClass: 'bg-sky-100 text-sky-700 dark:bg-sky-950/60 dark:text-sky-300',
  },
  DIRECT_SUPPLIER: {
    label: 'Penerimaan Langsung Supplier Eksternal',
    shortLabel: 'Langsung Supplier',
    badgeClass: 'bg-emerald-100 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300',
  },
};

export interface InventoryRequestItem {
  request_item_id: number;
  request_id: number;
  seq: number;
  kode_produk: string;
  nama_produk: string;
  uom: string;
  qty_requested: number;
  qty_fulfilled: number;
  est_unit_cost: number;
  notes?: string | null;
}

export interface InventoryRequest {
  request_id: number;
  tenant_id: number;
  request_no: string;
  request_date: string;
  needed_date?: string | null;
  request_type: 'STORE_REPLENISHMENT' | 'EVENT_SUPPORT' | 'INTERNAL_PROCUREMENT' | string;
  request_entity_id: number;
  request_entity_name?: string;
  request_warehouse_id: number;
  request_warehouse_code?: string;
  request_warehouse_name?: string;
  source_entity_id?: number | null;
  source_entity_name?: string | null;
  source_warehouse_id?: number | null;
  source_warehouse_name?: string | null;
  event_id?: number | null;
  event_name?: string | null;
  status: string;
  notes?: string | null;
  approved_by?: string | null;
  created_by?: string | null;
  created_at: string;
  item_count?: number;
  total_requested?: number;
  total_fulfilled?: number;
  items?: InventoryRequestItem[];
}

export interface ASNShipmentItem {
  asn_item_id: number;
  asn_id: number;
  po_item_id?: number | null;
  kode_produk: string;
  nama_produk: string;
  kode_barcode?: string;
  uom: string;
  qty_shipped: number;
  qty_received: number;
  unit_cost: number;
  batch_no?: string;
  expiry_date?: string;
  notes?: string;
}

export interface ASNShipment {
  asn_id: number;
  tenant_id: number;
  entity_id: number;
  entity_name?: string;
  warehouse_id: number;
  warehouse_code?: string;
  warehouse_name?: string;
  po_id?: number | null;
  po_no?: string;
  kode_suplier: string;
  supplier_name?: string;
  asn_no: string;
  qr_token: string;
  supplier_sj_no?: string;
  ship_date: string;
  eta_date?: string;
  carrier_name?: string;
  tracking_no?: string;
  driver_name?: string;
  driver_phone?: string;
  total_qty: number;
  total_received: number;
  total_colli: number;
  item_count: number;
  status: 'SHIPPED' | 'PARTIAL_RECEIVED' | 'RECEIVED' | 'CANCELLED' | string;
  notes?: string;
  grn_id?: number | null;
  grn_no?: string;
  created_by?: string;
  created_at: string;
  items?: ASNShipmentItem[];
}

export interface GoodsReceiptItem {
  grn_item_id: number;
  grn_id: number;
  po_item_id?: number | null;
  asn_item_id?: number | null;
  request_item_id?: number | null;
  location_id?: number | null;
  location_code?: string | null;
  kode_produk: string;
  nama_produk?: string;
  qty_expected?: number;
  qty_received: number;
  qty_damaged?: number;
  unit_cost: number;
  landed_unit_cost: number;
  batch_no?: string | null;
  expiry_date?: string | null;
  discrepancy_reason?: string | null;
  discrepancy_note?: string | null;
  discrepancy_photo_url?: string | null;
  notes?: string | null;
}

export interface GoodsReceipt {
  grn_id: number;
  tenant_id: number;
  entity_id: number;
  entity_name?: string;
  warehouse_id: number;
  warehouse_code?: string;
  warehouse_name?: string;
  receipt_source: GRNReceiptSource | string;
  po_id?: number | null;
  po_no?: string | null;
  asn_id?: number | null;
  asn_no?: string | null;
  has_discrepancy?: boolean;
  discrepancy_summary?: string | null;
  request_id?: number | null;
  request_no?: string | null;
  source_entity_id?: number | null;
  source_entity_name?: string | null;
  event_id?: number | null;
  event_name?: string | null;
  grn_no: string;
  grn_date: string;
  supplier_doc_no?: string | null;
  kode_suplier?: string | null;
  supplier_name?: string | null;
  total_qty: number;
  total_cost: number;
  landed_cost_add: number;
  status: string;
  notes?: string | null;
  received_by?: string | null;
  created_at: string;
  items?: GoodsReceiptItem[];
}

export interface StockTransferItem {
  transfer_item_id: number;
  transfer_id: number;
  kode_produk: string;
  nama_produk?: string;
  from_location_id?: number | null;
  to_location_id?: number | null;
  batch_no?: string | null;
  expiry_date?: string | null;
  qty_requested: number;
  qty_shipped: number;
  qty_received: number;
  unit_cost: number;
  transfer_price: number;
  notes?: string | null;
}

export interface StockTransfer {
  transfer_id: number;
  tenant_id: number;
  transfer_no: string;
  transfer_date: string;
  transfer_mode: 'INTERNAL' | 'INTER_COMPANY' | 'CONSIGNMENT_EVENT' | string;
  from_entity_id: number;
  from_entity_name?: string;
  from_warehouse_id: number;
  from_warehouse_code?: string;
  from_warehouse_name?: string;
  to_entity_id: number;
  to_entity_name?: string;
  to_warehouse_id: number;
  to_warehouse_code?: string;
  to_warehouse_name?: string;
  status: string;
  shipped_at?: string | null;
  shipped_by?: string | null;
  received_at?: string | null;
  received_by?: string | null;
  total_qty_shipped: number;
  total_qty_received: number;
  total_value: number;
  notes?: string | null;
  created_by?: string | null;
  created_at: string;
  interco_invoice_no?: string | null;
  items?: StockTransferItem[];
}

export interface SupplierStockSalesRow {
  kode_suplier: string;
  nama_suplier: string;
  kota_suplier?: string;
  telepon_suplier?: string;
  total_sku: number;
  qty_diterima_grn: number;
  nilai_diterima_grn: number;
  qty_terjual: number;
  qty_already_settled?: number;
  omzet_kotor: number;
  diskon_item: number;
  omzet_bersih: number;
  total_hpp: number;
  estimasi_margin: number;
  stok_saat_ini: number;
  nilai_stok_saat_ini: number;
  sell_through_pct: number;
}

export interface SupplierStockSalesProductRow {
  kode_suplier?: string;
  nama_suplier?: string;
  status_pajak: string;
  kode_produk: string;
  nama_produk: string;
  kode_barcode?: string;
  harga_jual: number;
  hpp: number;
  qty_diterima_grn: number;
  nilai_diterima_grn: number;
  qty_terjual: number;
  qty_already_settled?: number;
  omzet_kotor: number;
  diskon_item: number;
  omzet_bersih: number;
  disc_avg: number;
  total_hpp: number;
  stok_saat_ini: number;
  nilai_stok_saat_ini: number;
}

// --- DAILY STOCK POSITION (AS-OF DATE / TIME-TRAVEL) ---

export interface DailyStockRow {
  warehouse_id: number;
  warehouse_code: string;
  warehouse_name: string;
  kode_cabang: string;
  entity_name: string;
  kode_produk: string;
  kode_barcode: string;
  nama_produk: string;
  category: string;
  stock_classification: string;
  kode_suplier: string;
  nama_suplier: string;
  satuan: string;
  opening_qty: number;
  qty_in: number;
  qty_out: number;
  closing_qty: number;
  current_qty: number;
  delta_since_date: number;
  unit_hpp: number;
  unit_price: number;
  valuation_hpp: number;
  valuation_retail: number;
  from_snapshot: boolean;
}

export interface DailyStockSummary {
  total_skus: number;
  positive_stock_skus: number;
  zero_or_negative_skus: number;
  total_opening_qty: number;
  total_qty_in: number;
  total_qty_out: number;
  total_closing_qty: number;
  total_current_qty: number;
  total_valuation_hpp: number;
  total_valuation_retail: number;
}

export interface DailyStockResult {
  as_of_date: string;
  has_locked_snapshot: boolean;
  snapshot_locked_at?: string | null;
  snapshot_locked_by?: string | null;
  summary: DailyStockSummary;
  items: DailyStockRow[];
}

export interface DailyStockLedgerRow {
  tanggal: string;
  no_transaksi: string;
  kode_pameran: string;
  jumlah: number;
  keterangan: string;
}

export interface DailyStockSnapshotResult {
  as_of_date: string;
  saved_rows: number;
  total_qty: number;
  total_valuation_hpp: number;
}

// --- ENTERPRISE SCM STOCK OPNAME ---

export type SCMOpnameScope = 'FULL' | 'CYCLE_FSN' | 'CYCLE_CATEGORY' | 'CYCLE_SUPPLIER' | 'CUSTOM';
export type SCMOpnameStatus = 'COUNTING' | 'SUBMITTED' | 'POSTED' | 'CANCELLED';

export interface SCMOpnameItem {
  opname_item_id: number;
  opname_id: number;
  location_id?: number | null;
  kode_produk: string;
  nama_produk: string;
  kode_barcode: string;
  category: string;
  stock_classification: string;
  kode_suplier: string;
  satuan: string;
  batch_no?: string | null;
  qty_system: number;
  qty_counted: number;
  qty_variance: number;
  unit_cost_hpp: number;
  variance_value: number;
  is_counted: boolean;
  reason?: string | null;
  counted_by?: string | null;
  counted_at?: string | null;
}

export interface SCMOpname {
  opname_id: number;
  tenant_id: number;
  entity_id: number;
  entity_name: string;
  branch_id?: number | null;
  outlet_id?: number | null;
  warehouse_id: number;
  warehouse_code: string;
  warehouse_name: string;
  kode_cabang: string;
  opname_no: string;
  opname_date: string;
  opname_scope: SCMOpnameScope | string;
  status: SCMOpnameStatus | string;
  blind_count: boolean;
  filter_category?: string | null;
  filter_classification?: string | null;
  filter_supplier?: string | null;
  total_items: number;
  total_counted: number;
  total_matched: number;
  total_surplus_qty: number;
  total_shortage_qty: number;
  surplus_value: number;
  shortage_value: number;
  variance_value: number;
  notes?: string | null;
  created_by?: string | null;
  counted_by?: string | null;
  submitted_by?: string | null;
  submitted_at?: string | null;
  approved_by?: string | null;
  posted_at?: string | null;
  cancelled_by?: string | null;
  cancelled_at?: string | null;
  cancel_reason?: string | null;
  created_at: string;
  items?: SCMOpnameItem[];
}

export interface SCMOpnameCreatePayload {
  warehouse_id: number;
  opname_date?: string;
  opname_scope?: SCMOpnameScope | string;
  blind_count?: boolean;
  filter_category?: string;
  filter_classification?: string;
  filter_supplier?: string;
  include_zero_stock?: boolean;
  custom_product_codes?: string[];
  notes?: string;
}

export interface SCMOpnameCountLineInput {
  kode_produk: string;
  qty_counted?: number;
  delta?: number;
  mode?: 'set' | 'increment';
  is_counted?: boolean;
  reason?: string;
}

export const scmApi = {
  listPurchaseOrders(params?: { status?: string; entity_id?: number; warehouse_id?: number; q?: string }) {
    const qs = new URLSearchParams();
    if (params?.status && params.status !== 'ALL') qs.set('status', params.status);
    if (params?.entity_id) qs.set('entity_id', String(params.entity_id));
    if (params?.warehouse_id) qs.set('warehouse_id', String(params.warehouse_id));
    if (params?.q) qs.set('q', params.q);
    const s = qs.toString() ? `?${qs.toString()}` : '';
    return boFetch<{ items: PurchaseOrder[]; count: number }>(`/api/v1/backoffice/scm/purchase-orders${s}`);
  },

  getPurchaseOrder(poId: number) {
    return boFetch<PurchaseOrder>(`/api/v1/backoffice/scm/purchase-orders/${poId}`);
  },

  createPurchaseOrder(payload: {
    warehouse_id: number;
    kode_suplier: string;
    po_date?: string;
    expected_date?: string;
    payment_term_day?: number;
    discount_amount?: number;
    tax_amount?: number;
    auto_approve?: boolean;
    notes?: string;
    items: Array<{
      kode_produk: string;
      uom?: string;
      qty_ordered: number;
      unit_cost: number;
      discount_pct?: number;
      tax_pct?: number;
      notes?: string;
    }>;
  }) {
    return boFetch<PurchaseOrder>('/api/v1/backoffice/scm/purchase-orders', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  },

  updatePurchaseOrderStatus(poId: number, status: string) {
    return boFetch<PurchaseOrder>(`/api/v1/backoffice/scm/purchase-orders/${poId}/status`, {
      method: 'PATCH',
      body: JSON.stringify({ status }),
    });
  },

  listInventoryRequests(params?: { status?: string; request_type?: string; warehouse_id?: number; q?: string }) {
    const qs = new URLSearchParams();
    if (params?.status && params.status !== 'ALL') qs.set('status', params.status);
    if (params?.request_type && params.request_type !== 'ALL') qs.set('request_type', params.request_type);
    if (params?.warehouse_id) qs.set('warehouse_id', String(params.warehouse_id));
    if (params?.q) qs.set('q', params.q);
    const s = qs.toString() ? `?${qs.toString()}` : '';
    return boFetch<{ items: InventoryRequest[]; count: number }>(`/api/v1/backoffice/scm/inventory-requests${s}`);
  },

  getInventoryRequest(requestId: number) {
    return boFetch<InventoryRequest>(`/api/v1/backoffice/scm/inventory-requests/${requestId}`);
  },

  createInventoryRequest(payload: {
    request_type: string;
    request_warehouse_id: number;
    source_entity_id?: number | null;
    source_warehouse_id?: number | null;
    event_id?: number | null;
    needed_date?: string;
    auto_approve?: boolean;
    notes?: string;
    items: Array<{ kode_produk: string; qty_requested: number; est_unit_cost?: number; notes?: string }>;
  }) {
    return boFetch<InventoryRequest>('/api/v1/backoffice/scm/inventory-requests', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  },

  updateInventoryRequestStatus(requestId: number, status: string) {
    return boFetch<InventoryRequest>(`/api/v1/backoffice/scm/inventory-requests/${requestId}/status`, {
      method: 'PATCH',
      body: JSON.stringify({ status }),
    });
  },

  listGoodsReceipts(params?: { entity_id?: number; warehouse_id?: number; kode_suplier?: string; q?: string }) {
    const qs = new URLSearchParams();
    if (params?.entity_id) qs.set('entity_id', String(params.entity_id));
    if (params?.warehouse_id) qs.set('warehouse_id', String(params.warehouse_id));
    if (params?.kode_suplier) qs.set('kode_suplier', params.kode_suplier);
    if (params?.q) qs.set('q', params.q);
    const s = qs.toString() ? `?${qs.toString()}` : '';
    return boFetch<{ items: GoodsReceipt[]; count: number }>(`/api/v1/backoffice/scm/goods-receipts${s}`);
  },

  getGoodsReceipt(grnId: number) {
    return boFetch<GoodsReceipt>(`/api/v1/backoffice/scm/goods-receipts/${grnId}`);
  },

  createGoodsReceipt(payload: {
    receipt_source?: GRNReceiptSource | string;
    po_id?: number | null;
    asn_id?: number | null;
    request_id?: number | null;
    source_entity_id?: number | null;
    event_id?: number | null;
    warehouse_id: number;
    kode_suplier?: string;
    grn_date?: string;
    supplier_doc_no?: string;
    landed_cost_add?: number;
    update_hpp?: boolean;
    discrepancy_summary?: string;
    notes?: string;
    items: Array<{
      po_item_id?: number | null;
      asn_item_id?: number | null;
      request_item_id?: number | null;
      location_id?: number | null;
      kode_produk: string;
      nama_produk?: string;
      kode_barcode?: string;
      kode_isbn?: string;
      satuan?: string;
      harga_jual?: number;
      qty_expected?: number;
      qty_received: number;
      qty_damaged?: number;
      unit_cost: number;
      batch_no?: string;
      expiry_date?: string;
      discrepancy_reason?: string;
      discrepancy_note?: string;
      discrepancy_photo_url?: string;
      notes?: string;
    }>;
  }) {
    return boFetch<GoodsReceipt>('/api/v1/backoffice/scm/goods-receipts', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  },

  listASNs(params?: { status?: string; kode_suplier?: string; q?: string }) {
    const qs = new URLSearchParams();
    if (params?.status && params.status !== 'ALL') qs.set('status', params.status);
    if (params?.kode_suplier) qs.set('kode_suplier', params.kode_suplier);
    if (params?.q) qs.set('q', params.q);
    const s = qs.toString() ? `?${qs.toString()}` : '';
    return boFetch<{ items: ASNShipment[]; count: number }>(`/api/v1/backoffice/scm/asns${s}`);
  },

  lookupASNByCode(code: string) {
    return boFetch<ASNShipment>(`/api/v1/backoffice/scm/asns/lookup?code=${encodeURIComponent(code)}`);
  },

  uploadGRNDiscrepancyPhoto(file: File) {
    const fd = new FormData();
    fd.append('photo', file);
    return boFetch<{ photo_url: string }>('/api/v1/backoffice/scm/grn/discrepancy-photo', {
      method: 'POST',
      body: fd,
    });
  },

  listStockTransfers(params?: {
    status?: string;
    transfer_mode?: string;
    entity_id?: number;
    warehouse_id?: number;
    q?: string;
  }) {
    const qs = new URLSearchParams();
    if (params?.status && params.status !== 'ALL') qs.set('status', params.status);
    if (params?.transfer_mode && params.transfer_mode !== 'ALL') qs.set('transfer_mode', params.transfer_mode);
    if (params?.entity_id) qs.set('entity_id', String(params.entity_id));
    if (params?.warehouse_id) qs.set('warehouse_id', String(params.warehouse_id));
    if (params?.q) qs.set('q', params.q);
    const s = qs.toString() ? `?${qs.toString()}` : '';
    return boFetch<{ items: StockTransfer[]; count: number }>(`/api/v1/backoffice/scm/transfers${s}`);
  },

  getStockTransfer(transferId: number) {
    return boFetch<StockTransfer>(`/api/v1/backoffice/scm/transfers/${transferId}`);
  },

  createStockTransfer(payload: {
    from_warehouse_id: number;
    to_warehouse_id: number;
    transfer_date?: string;
    transfer_mode?: string;
    auto_ship?: boolean;
    notes?: string;
    items: Array<{
      kode_produk: string;
      from_location_id?: number | null;
      to_location_id?: number | null;
      batch_no?: string;
      expiry_date?: string;
      qty_requested: number;
      unit_cost?: number;
      transfer_price?: number;
      notes?: string;
    }>;
  }) {
    return boFetch<StockTransfer>('/api/v1/backoffice/scm/transfers', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  },

  shipStockTransfer(transferId: number) {
    return boFetch<StockTransfer>(`/api/v1/backoffice/scm/transfers/${transferId}/ship`, {
      method: 'POST',
    });
  },

  receiveStockTransfer(
    transferId: number,
    payload?: {
      notes?: string;
      items?: Array<{ transfer_item_id: number; qty_received: number; to_location_id?: number | null }>;
    },
  ) {
    return boFetch<StockTransfer>(`/api/v1/backoffice/scm/transfers/${transferId}/receive`, {
      method: 'POST',
      body: JSON.stringify(payload ?? {}),
    });
  },

  listSupplierStockSales(params?: {
    tgl_awal?: string;
    tgl_akhir?: string;
    entity_id?: number;
    warehouse_id?: number;
    q?: string;
    only_unsettled?: boolean;
  }) {
    const qs = new URLSearchParams();
    if (params?.tgl_awal) qs.set('tgl_awal', params.tgl_awal);
    if (params?.tgl_akhir) qs.set('tgl_akhir', params.tgl_akhir);
    if (params?.entity_id) qs.set('entity_id', String(params.entity_id));
    if (params?.warehouse_id) qs.set('warehouse_id', String(params.warehouse_id));
    if (params?.q) qs.set('q', params.q);
    if (params?.only_unsettled) qs.set('only_unsettled', 'true');
    const s = qs.toString() ? `?${qs.toString()}` : '';
    return boFetch<{ items: SupplierStockSalesRow[]; count: number }>(
      `/api/v1/backoffice/scm/supplier-stock-sales${s}`,
    );
  },

  getSupplierStockSalesDetails(
    kodeSuplier: string,
    params?: {
      tgl_awal?: string;
      tgl_akhir?: string;
      entity_id?: number;
      warehouse_id?: number;
      kode_pameran?: string;
      only_sold?: boolean;
      only_unsettled?: boolean;
    },
  ) {
    const qs = new URLSearchParams();
    if (params?.tgl_awal) qs.set('tgl_awal', params.tgl_awal);
    if (params?.tgl_akhir) qs.set('tgl_akhir', params.tgl_akhir);
    if (params?.entity_id) qs.set('entity_id', String(params.entity_id));
    if (params?.warehouse_id) qs.set('warehouse_id', String(params.warehouse_id));
    if (params?.kode_pameran) qs.set('kode_pameran', params.kode_pameran);
    if (params?.only_sold) qs.set('only_sold', 'true');
    if (params?.only_unsettled) qs.set('only_unsettled', 'true');
    const s = qs.toString() ? `?${qs.toString()}` : '';
    return boFetch<{ items: SupplierStockSalesProductRow[]; count: number }>(
      `/api/v1/backoffice/scm/supplier-stock-sales/${encodeURIComponent(kodeSuplier)}/details${s}`,
    );
  },

  exportSupplierStockSalesItems(params?: {
    tgl_awal?: string;
    tgl_akhir?: string;
    entity_id?: number;
    warehouse_id?: number;
    kode_pameran?: string;
    kode_suplier?: string;
    kode_supliers?: string[];
    only_sold?: boolean;
    only_unsettled?: boolean;
  }) {
    const qs = new URLSearchParams();
    if (params?.tgl_awal) qs.set('tgl_awal', params.tgl_awal);
    if (params?.tgl_akhir) qs.set('tgl_akhir', params.tgl_akhir);
    if (params?.entity_id) qs.set('entity_id', String(params.entity_id));
    if (params?.warehouse_id) qs.set('warehouse_id', String(params.warehouse_id));
    if (params?.kode_pameran) qs.set('kode_pameran', params.kode_pameran);
    if (params?.kode_suplier) qs.set('kode_suplier', params.kode_suplier);
    if (params?.kode_supliers && params.kode_supliers.length > 0) {
      qs.set('kode_supliers', params.kode_supliers.join(','));
    }
    if (params?.only_sold === false) qs.set('only_sold', 'false');
    if (params?.only_unsettled) qs.set('only_unsettled', 'true');
    const s = qs.toString() ? `?${qs.toString()}` : '';
    return boFetch<{ items: SupplierStockSalesProductRow[]; count: number }>(
      `/api/v1/backoffice/scm/supplier-stock-sales/export-items${s}`,
    );
  },

  // --- DAILY STOCK POSITION (AS-OF DATE / TIME-TRAVEL) ---

  getSCMDailyStock(params?: {
    as_of_date?: string;
    entity_id?: number;
    warehouse_id?: number;
    kode_suplier?: string;
    category?: string;
    classification?: string;
    q?: string;
    only_non_zero?: boolean;
  }) {
    const qs = new URLSearchParams();
    if (params?.as_of_date) qs.set('as_of_date', params.as_of_date);
    if (params?.entity_id) qs.set('entity_id', String(params.entity_id));
    if (params?.warehouse_id) qs.set('warehouse_id', String(params.warehouse_id));
    if (params?.kode_suplier) qs.set('kode_suplier', params.kode_suplier);
    if (params?.category) qs.set('category', params.category);
    if (params?.classification && params.classification !== 'ALL') qs.set('classification', params.classification);
    if (params?.q) qs.set('q', params.q);
    if (params?.only_non_zero) qs.set('only_non_zero', 'true');
    const s = qs.toString() ? `?${qs.toString()}` : '';
    return boFetch<DailyStockResult>(`/api/v1/backoffice/scm/daily-stock${s}`);
  },

  getSCMDailyStockLedger(params: {
    kode_cabang?: string;
    kode_produk: string;
    as_of_date?: string;
    limit?: number;
  }) {
    const qs = new URLSearchParams();
    if (params.kode_cabang) qs.set('kode_cabang', params.kode_cabang);
    qs.set('kode_produk', params.kode_produk);
    if (params.as_of_date) qs.set('as_of_date', params.as_of_date);
    if (params.limit) qs.set('limit', String(params.limit));
    return boFetch<{ items: DailyStockLedgerRow[]; count: number }>(
      `/api/v1/backoffice/scm/daily-stock/ledger?${qs.toString()}`,
    );
  },

  freezeSCMDailyStockSnapshot(payload: { as_of_date: string; warehouse_id?: number | null }) {
    return boFetch<DailyStockSnapshotResult>('/api/v1/backoffice/scm/daily-stock/snapshot', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  },

  // --- ENTERPRISE SCM STOCK OPNAME ---

  listSCMOpnames(params?: { status?: string; warehouse_id?: number; q?: string }) {
    const qs = new URLSearchParams();
    if (params?.status && params.status !== 'ALL') qs.set('status', params.status);
    if (params?.warehouse_id) qs.set('warehouse_id', String(params.warehouse_id));
    if (params?.q) qs.set('q', params.q);
    const s = qs.toString() ? `?${qs.toString()}` : '';
    return boFetch<{ items: SCMOpname[]; count: number }>(`/api/v1/backoffice/scm/opnames${s}`);
  },

  getSCMOpname(opnameId: number) {
    return boFetch<SCMOpname>(`/api/v1/backoffice/scm/opnames/${opnameId}`);
  },

  createSCMOpname(payload: SCMOpnameCreatePayload) {
    return boFetch<SCMOpname>('/api/v1/backoffice/scm/opnames', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  },

  saveSCMOpnameCounts(opnameId: number, items: SCMOpnameCountLineInput[]) {
    return boFetch<SCMOpname>(`/api/v1/backoffice/scm/opnames/${opnameId}/counts`, {
      method: 'PUT',
      body: JSON.stringify({ items }),
    });
  },

  submitSCMOpname(opnameId: number) {
    return boFetch<SCMOpname>(`/api/v1/backoffice/scm/opnames/${opnameId}/submit`, {
      method: 'POST',
    });
  },

  postSCMOpname(opnameId: number) {
    return boFetch<SCMOpname>(`/api/v1/backoffice/scm/opnames/${opnameId}/post`, {
      method: 'POST',
    });
  },

  cancelSCMOpname(opnameId: number, reason: string) {
    return boFetch<SCMOpname>(`/api/v1/backoffice/scm/opnames/${opnameId}/cancel`, {
      method: 'POST',
      body: JSON.stringify({ reason }),
    });
  },
};
