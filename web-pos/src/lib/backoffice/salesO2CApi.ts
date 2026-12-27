import { boFetch } from './client';

export interface O2CLinePayload {
  kode_produk: string;
  nama_produk?: string;
  uom?: string;
  qty: number;
  unit_price: number;
  discount_pct?: number;
  notes?: string;
}

export interface SalesQuotationItem {
  quotation_item_id: number;
  quotation_id: number;
  seq: number;
  kode_produk: string;
  nama_produk: string;
  uom: string;
  qty: number;
  unit_price: number;
  discount_pct: number;
  line_total: number;
  notes?: string;
}

export interface SalesQuotation {
  quotation_id: number;
  quotation_no: string;
  rev_no: number;
  entity_id: number;
  warehouse_id?: number;
  warehouse_name?: string;
  quotation_date: string;
  valid_until?: string;
  customer_id?: number;
  kode_customer: string;
  customer_name: string;
  payment_term_days: number;
  currency_code: string;
  subtotal: number;
  discount_amount: number;
  tax_pct: number;
  tax_amount: number;
  grand_total: number;
  status: string;
  converted_so_id?: number;
  notes?: string;
  terms_and_conditions?: string;
  created_by?: string;
  created_at: string;
  item_count?: number;
  items?: SalesQuotationItem[];
}

export interface SalesOrderItem {
  so_item_id: number;
  so_id: number;
  seq: number;
  kode_produk: string;
  nama_produk: string;
  uom: string;
  qty_ordered: number;
  qty_reserved: number;
  qty_delivered: number;
  qty_invoiced: number;
  unit_price: number;
  discount_pct: number;
  line_total: number;
  unit_hpp_snapshot: number;
  notes?: string;
}

export interface SalesOrder {
  so_id: number;
  so_no: string;
  quotation_id?: number;
  entity_id: number;
  warehouse_id: number;
  warehouse_name?: string;
  order_date: string;
  expected_delivery_date?: string;
  customer_id?: number;
  kode_customer: string;
  customer_name: string;
  customer_po_no?: string;
  shipping_address?: string;
  payment_term_days: number;
  currency_code: string;
  subtotal: number;
  discount_amount: number;
  tax_pct: number;
  tax_amount: number;
  grand_total: number;
  credit_check_status: string;
  credit_check_note?: string;
  status: string;
  notes?: string;
  confirmed_by?: string;
  confirmed_at?: string;
  created_by?: string;
  created_at: string;
  item_count?: number;
  items?: SalesOrderItem[];
}

export interface DeliveryOrderItem {
  do_item_id: number;
  do_id: number;
  so_item_id?: number;
  kode_produk: string;
  nama_produk: string;
  uom: string;
  batch_no?: string;
  expiry_date?: string;
  qty_shipped: number;
  unit_price: number;
  unit_cost_hpp: number;
  line_total: number;
  notes?: string;
}

export interface DeliveryOrder {
  do_id: number;
  do_no: string;
  so_id?: number;
  so_no?: string;
  entity_id: number;
  warehouse_id: number;
  warehouse_name?: string;
  do_date: string;
  customer_id?: number;
  kode_customer: string;
  customer_name: string;
  shipping_address?: string;
  driver_name?: string;
  vehicle_no?: string;
  courier_name?: string;
  tracking_no?: string;
  pod_received_by?: string;
  pod_received_at?: string;
  pod_attachment_uuid?: string;
  ar_invoice_id?: number;
  ar_invoice_no?: string;
  total_qty: number;
  total_cost_hpp: number;
  status: string;
  shipped_at?: string;
  shipped_by?: string;
  notes?: string;
  created_by?: string;
  created_at: string;
  items?: DeliveryOrderItem[];
}

export interface SalesReturnCNItem {
  return_item_id: number;
  kode_produk: string;
  nama_produk: string;
  uom: string;
  qty_returned: number;
  unit_price: number;
  unit_cost_hpp: number;
  line_total: number;
}

export interface SalesReturnCN {
  return_id: number;
  cn_no: string;
  entity_id: number;
  warehouse_id: number;
  warehouse_name?: string;
  so_id?: number;
  do_id?: number;
  ar_invoice_id?: number;
  return_date: string;
  kode_customer: string;
  customer_name: string;
  reason: string;
  restock_to_warehouse: boolean;
  subtotal: number;
  tax_pct: number;
  tax_amount: number;
  total_credit_amount: number;
  status: string;
  posted_at?: string;
  posted_by?: string;
  created_by?: string;
  created_at: string;
  items?: SalesReturnCNItem[];
}

export const salesO2CApi = {
  listQuotations: async (params?: { status?: string; q?: string }): Promise<SalesQuotation[]> => {
    const qs = new URLSearchParams();
    if (params?.status) qs.set('status', params.status);
    if (params?.q) qs.set('q', params.q);
    const res = await boFetch<{ items: SalesQuotation[] }>(`/api/v1/erp/o2c/quotations${qs.toString() ? `?${qs}` : ''}`);
    return res.items ?? [];
  },
  getQuotation: (id: number): Promise<SalesQuotation> =>
    boFetch<SalesQuotation>(`/api/v1/erp/o2c/quotations/${id}`),
  createQuotation: (payload: {
    warehouse_id?: number;
    quotation_date?: string;
    valid_until?: string;
    customer_id?: number;
    kode_customer: string;
    customer_name: string;
    payment_term_days?: number;
    discount_amount?: number;
    tax_pct?: number;
    notes?: string;
    items: O2CLinePayload[];
  }): Promise<SalesQuotation> =>
    boFetch<SalesQuotation>('/api/v1/erp/o2c/quotations', { method: 'POST', body: JSON.stringify(payload) }),
  updateQuotationStatus: (id: number, status: string): Promise<SalesQuotation> =>
    boFetch<SalesQuotation>(`/api/v1/erp/o2c/quotations/${id}/status`, {
      method: 'PATCH',
      body: JSON.stringify({ status }),
    }),
  convertQuotationToSO: (id: number, warehouseId: number): Promise<SalesOrder> =>
    boFetch<SalesOrder>(`/api/v1/erp/o2c/quotations/${id}/convert-to-so`, {
      method: 'POST',
      body: JSON.stringify({ warehouse_id: warehouseId }),
    }),

  listSalesOrders: async (params?: { status?: string; q?: string }): Promise<SalesOrder[]> => {
    const qs = new URLSearchParams();
    if (params?.status) qs.set('status', params.status);
    if (params?.q) qs.set('q', params.q);
    const res = await boFetch<{ items: SalesOrder[] }>(`/api/v1/erp/o2c/orders${qs.toString() ? `?${qs}` : ''}`);
    return res.items ?? [];
  },
  getSalesOrder: (id: number): Promise<SalesOrder> =>
    boFetch<SalesOrder>(`/api/v1/erp/o2c/orders/${id}`),
  createSalesOrder: (payload: {
    warehouse_id: number;
    order_date?: string;
    expected_delivery_date?: string;
    customer_id?: number;
    kode_customer: string;
    customer_name: string;
    customer_po_no?: string;
    shipping_address?: string;
    payment_term_days?: number;
    discount_amount?: number;
    tax_pct?: number;
    notes?: string;
    items: O2CLinePayload[];
  }): Promise<SalesOrder> =>
    boFetch<SalesOrder>('/api/v1/erp/o2c/orders', { method: 'POST', body: JSON.stringify(payload) }),
  confirmSalesOrder: (id: number): Promise<SalesOrder> =>
    boFetch<SalesOrder>(`/api/v1/erp/o2c/orders/${id}/confirm`, { method: 'POST' }),
  cancelSalesOrder: (id: number): Promise<SalesOrder> =>
    boFetch<SalesOrder>(`/api/v1/erp/o2c/orders/${id}/cancel`, { method: 'POST' }),

  listDeliveryOrders: async (params?: { status?: string; q?: string }): Promise<DeliveryOrder[]> => {
    const qs = new URLSearchParams();
    if (params?.status) qs.set('status', params.status);
    if (params?.q) qs.set('q', params.q);
    const res = await boFetch<{ items: DeliveryOrder[] }>(`/api/v1/erp/o2c/delivery-orders${qs.toString() ? `?${qs}` : ''}`);
    return res.items ?? [];
  },
  getDeliveryOrder: (id: number): Promise<DeliveryOrder> =>
    boFetch<DeliveryOrder>(`/api/v1/erp/o2c/delivery-orders/${id}`),
  createDeliveryOrder: (payload: {
    so_id: number;
    do_date?: string;
    shipping_address?: string;
    driver_name?: string;
    vehicle_no?: string;
    courier_name?: string;
    tracking_no?: string;
    notes?: string;
  }): Promise<DeliveryOrder> =>
    boFetch<DeliveryOrder>('/api/v1/erp/o2c/delivery-orders', { method: 'POST', body: JSON.stringify(payload) }),
  shipDeliveryOrder: (id: number): Promise<DeliveryOrder> =>
    boFetch<DeliveryOrder>(`/api/v1/erp/o2c/delivery-orders/${id}/ship`, { method: 'POST' }),
  markDeliveryOrderDelivered: (
    id: number,
    payload: { pod_received_by: string; pod_attachment_uuid?: string; notes?: string },
  ): Promise<DeliveryOrder> =>
    boFetch<DeliveryOrder>(`/api/v1/erp/o2c/delivery-orders/${id}/deliver`, {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  convertDOToARInvoice: (id: number): Promise<{ invoice_id: number; invoice_no: string }> =>
    boFetch(`/api/v1/erp/o2c/delivery-orders/${id}/create-invoice`, { method: 'POST' }),

  listSalesReturnCNs: async (params?: { status?: string; q?: string }): Promise<SalesReturnCN[]> => {
    const qs = new URLSearchParams();
    if (params?.status) qs.set('status', params.status);
    if (params?.q) qs.set('q', params.q);
    const res = await boFetch<{ items: SalesReturnCN[] }>(`/api/v1/erp/o2c/returns${qs.toString() ? `?${qs}` : ''}`);
    return res.items ?? [];
  },
  getSalesReturnCN: (id: number): Promise<SalesReturnCN> =>
    boFetch<SalesReturnCN>(`/api/v1/erp/o2c/returns/${id}`),
  createSalesReturnCN: (payload: {
    warehouse_id: number;
    so_id?: number;
    do_id?: number;
    ar_invoice_id?: number;
    return_date?: string;
    kode_customer: string;
    customer_name: string;
    reason: string;
    restock_to_warehouse: boolean;
    tax_pct?: number;
    items: Array<{ kode_produk: string; nama_produk?: string; uom?: string; qty_returned: number; unit_price: number }>;
  }): Promise<SalesReturnCN> =>
    boFetch<SalesReturnCN>('/api/v1/erp/o2c/returns', { method: 'POST', body: JSON.stringify(payload) }),
  postSalesReturnCN: (id: number): Promise<SalesReturnCN> =>
    boFetch<SalesReturnCN>(`/api/v1/erp/o2c/returns/${id}/post`, { method: 'POST' }),
};
