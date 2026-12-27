import { boFetch } from './client';

export interface PurchaseRequisitionItem {
  pr_item_id: number;
  seq: number;
  kode_produk: string;
  item_desc: string;
  uom: string;
  qty_requested: number;
  qty_ordered_po: number;
  est_unit_cost: number;
  est_line_total: number;
  preferred_supplier?: string;
}

export interface PurchaseRequisition {
  pr_id: number;
  pr_no: string;
  entity_id: number;
  warehouse_id: number;
  warehouse_name?: string;
  pr_type: string;
  pr_date: string;
  needed_date?: string;
  requester_name?: string;
  department?: string;
  cost_center?: string;
  estimated_total: number;
  status: string;
  converted_po_id?: number;
  notes?: string;
  approved_by?: string;
  created_by?: string;
  created_at: string;
  item_count?: number;
  items?: PurchaseRequisitionItem[];
}

export interface PurchaseRFQItem {
  rfq_item_id: number;
  seq: number;
  kode_produk: string;
  item_desc: string;
  uom: string;
  qty_requested: number;
}

export interface PurchaseRFQQuote {
  quote_id: number;
  rfq_id: number;
  kode_suplier: string;
  supplier_name: string;
  lead_time_days: number;
  payment_term_days: number;
  total_quoted: number;
  notes?: string;
  is_winner: boolean;
  quoted_at: string;
}

export interface PurchaseRFQ {
  rfq_id: number;
  rfq_no: string;
  pr_id?: number;
  warehouse_id: number;
  warehouse_name?: string;
  rfq_date: string;
  closing_date?: string;
  title: string;
  status: string;
  awarded_supplier_code?: string;
  awarded_po_id?: number;
  notes?: string;
  created_by?: string;
  quote_count?: number;
  items?: PurchaseRFQItem[];
  quotes?: PurchaseRFQQuote[];
}

export interface PurchaseReturnDNItem {
  rtv_item_id: number;
  kode_produk: string;
  nama_produk: string;
  uom: string;
  qty_returned: number;
  unit_cost: number;
  line_total: number;
}

export interface PurchaseReturnDN {
  rtv_id: number;
  dn_no: string;
  warehouse_id: number;
  warehouse_name?: string;
  po_id?: number;
  grn_id?: number;
  ap_bill_id?: number;
  return_date: string;
  kode_suplier: string;
  supplier_name: string;
  reason: string;
  deduct_stock: boolean;
  subtotal: number;
  tax_pct: number;
  tax_amount: number;
  total_debit_amount: number;
  status: string;
  posted_by?: string;
  created_by?: string;
  items?: PurchaseReturnDNItem[];
}

export interface LandedCostItem {
  lc_item_id: number;
  kode_produk: string;
  nama_produk: string;
  qty_received: number;
  base_value: number;
  allocated_cost: number;
  added_unit_cost: number;
}

export interface LandedCostVoucher {
  landed_cost_id: number;
  lc_no: string;
  warehouse_id: number;
  warehouse_name?: string;
  grn_id: number;
  grn_no?: string;
  cost_date: string;
  vendor_code?: string;
  vendor_name?: string;
  cost_category: string;
  allocation_method: string;
  total_cost: number;
  status: string;
  notes?: string;
  posted_by?: string;
  created_by?: string;
  items?: LandedCostItem[];
}

export const procurementP2PApi = {
  listPRs: async (params?: { status?: string; q?: string }): Promise<PurchaseRequisition[]> => {
    const qs = new URLSearchParams();
    if (params?.status) qs.set('status', params.status);
    if (params?.q) qs.set('q', params.q);
    const res = await boFetch<{ items: PurchaseRequisition[] }>(`/api/v1/erp/p2p/prs${qs.toString() ? `?${qs}` : ''}`);
    return res.items ?? [];
  },
  getPR: (id: number): Promise<PurchaseRequisition> => boFetch(`/api/v1/erp/p2p/prs/${id}`),
  createPR: (payload: {
    warehouse_id: number;
    pr_type: string;
    needed_date?: string;
    requester_name?: string;
    department?: string;
    cost_center?: string;
    notes?: string;
    items: Array<{ kode_produk: string; item_desc?: string; qty_requested: number; est_unit_cost: number }>;
  }): Promise<PurchaseRequisition> =>
    boFetch('/api/v1/erp/p2p/prs', { method: 'POST', body: JSON.stringify(payload) }),
  approvePR: (id: number): Promise<PurchaseRequisition> =>
    boFetch(`/api/v1/erp/p2p/prs/${id}/approve`, { method: 'POST' }),
  cancelPR: (id: number): Promise<PurchaseRequisition> =>
    boFetch(`/api/v1/erp/p2p/prs/${id}/cancel`, { method: 'POST' }),
  convertPRToPO: (id: number, kodeSuplier: string, supplierName?: string): Promise<{ po_id: number; po_no: string }> =>
    boFetch(`/api/v1/erp/p2p/prs/${id}/convert-to-po`, {
      method: 'POST',
      body: JSON.stringify({ kode_suplier: kodeSuplier, supplier_name: supplierName ?? '' }),
    }),
  convertPRToRFQ: (id: number): Promise<PurchaseRFQ> =>
    boFetch(`/api/v1/erp/p2p/prs/${id}/convert-to-rfq`, { method: 'POST' }),

  listRFQs: async (params?: { status?: string; q?: string }): Promise<PurchaseRFQ[]> => {
    const qs = new URLSearchParams();
    if (params?.status) qs.set('status', params.status);
    if (params?.q) qs.set('q', params.q);
    const res = await boFetch<{ items: PurchaseRFQ[] }>(`/api/v1/erp/p2p/rfqs${qs.toString() ? `?${qs}` : ''}`);
    return res.items ?? [];
  },
  getRFQ: (id: number): Promise<PurchaseRFQ> => boFetch(`/api/v1/erp/p2p/rfqs/${id}`),
  createRFQ: (payload: {
    warehouse_id: number;
    title: string;
    closing_date?: string;
    notes?: string;
    items: Array<{ kode_produk: string; item_desc?: string; qty_requested: number }>;
  }): Promise<PurchaseRFQ> =>
    boFetch('/api/v1/erp/p2p/rfqs', { method: 'POST', body: JSON.stringify(payload) }),
  addRFQQuote: (
    rfqId: number,
    payload: {
      kode_suplier: string;
      supplier_name: string;
      lead_time_days: number;
      payment_term_days: number;
      total_quoted: number;
      notes?: string;
    },
  ): Promise<PurchaseRFQ> =>
    boFetch(`/api/v1/erp/p2p/rfqs/${rfqId}/quotes`, { method: 'POST', body: JSON.stringify(payload) }),
  awardRFQ: (rfqId: number, quoteId: number): Promise<{ po_id: number; po_no: string }> =>
    boFetch(`/api/v1/erp/p2p/rfqs/${rfqId}/award`, {
      method: 'POST',
      body: JSON.stringify({ quote_id: quoteId }),
    }),

  listP2PReturns: async (): Promise<PurchaseReturnDN[]> => {
    const res = await boFetch<{ items: PurchaseReturnDN[] }>('/api/v1/erp/p2p/returns');
    return res.items ?? [];
  },
  getP2PReturn: (id: number): Promise<PurchaseReturnDN> => boFetch(`/api/v1/erp/p2p/returns/${id}`),
  createP2PReturn: (payload: {
    warehouse_id: number;
    kode_suplier: string;
    supplier_name: string;
    reason: string;
    deduct_stock: boolean;
    tax_pct: number;
    items: Array<{ kode_produk: string; qty_returned: number; unit_cost: number }>;
  }): Promise<PurchaseReturnDN> =>
    boFetch('/api/v1/erp/p2p/returns', { method: 'POST', body: JSON.stringify(payload) }),
  postP2PReturn: (id: number): Promise<PurchaseReturnDN> =>
    boFetch(`/api/v1/erp/p2p/returns/${id}/post`, { method: 'POST' }),

  listLandedCosts: async (): Promise<LandedCostVoucher[]> => {
    const res = await boFetch<{ items: LandedCostVoucher[] }>('/api/v1/erp/p2p/landed-costs');
    return res.items ?? [];
  },
  getLandedCost: (id: number): Promise<LandedCostVoucher> => boFetch(`/api/v1/erp/p2p/landed-costs/${id}`),
  createLandedCost: (payload: {
    grn_id: number;
    vendor_code?: string;
    vendor_name?: string;
    cost_category: string;
    allocation_method: 'BY_VALUE' | 'BY_QTY';
    total_cost: number;
    notes?: string;
  }): Promise<LandedCostVoucher> =>
    boFetch('/api/v1/erp/p2p/landed-costs', { method: 'POST', body: JSON.stringify(payload) }),
  postLandedCost: (id: number): Promise<LandedCostVoucher> =>
    boFetch(`/api/v1/erp/p2p/landed-costs/${id}/post`, { method: 'POST' }),
};
