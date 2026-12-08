import type { SaleDetail } from '../../types/pos';
import { boFetch } from './client';
import type { GoodsIssueSalesGridRow } from './goodsIssueApi';
import type { StockLocationRow } from './inventoryMasterApi';

export interface DashboardSummary {
    total_revenue: number;
    total_discount: number;
    total_cogs?: number;
    gross_profit?: number;
    profit_margin_pct?: number;
    promo_gift_cost?: number;
    transaction_count: number;
    held_count: number;
    void_count: number;
    active_products: number;
    total_customers: number;
    open_cashier_sessions: number;
    low_stock_count?: number;
    payment_breakdown: Array<{
        payment_method: string;
        tx_count: number;
        total_amount: number;
    }>;
    daily_trend?: Array<{
        tanggal: string;
        tx_count: number;
        total_gross: number;
        total_discount: number;
        grand_total: number;
    }>;
    top_products?: Array<{
        kode_produk: string;
        nama_produk: string;
        image_url?: string | null;
        total_qty: number;
        total_sales: number;
    }>;
    low_stock_items?: StockLocationRow[];
}

export interface PenjualanPameranRow {
    penjualan_id: number;
    kode_penjualan: string;
    tanggal: string;
    kode_pameran: string | null;
    nama_pameran: string;
    sales_type_name: string;
    event_code: string | null;
    nama_event: string;
    promotion_name: string;
    cust_kode: string | null;
    cust_name: string | null;
    cust_phone: string | null;
    status: string;
    total: number;
    diskon: number;
    grand_total: number;
    kode_payment_name: string;
    uang: number;
    kembalian: number;
    user_entry: string;
    waktu: string;
    payment_status: string;
    complimentary_qty?: number;
    complimentary_reasons?: string;
}

export interface PenjualanPameranListResult {
    items: PenjualanPameranRow[];
    total_count: number;
    sum_total: number;
    sum_diskon: number;
    sum_grand_total: number;
}

export interface SalesReportResult {
    start_date: string;
    end_date: string;
    kode_pameran: string;
    transaction_count: number;
    total_gross: number;
    total_discount: number;
    grand_total: number;
    total_cogs?: number;
    gross_profit?: number;
    profit_margin_pct?: number;
    avg_basket_size: number;
    promo_gift_cost?: number;
    complimentary_qty?: number;
    goods_issue_cost?: number;
    goods_issue_qty?: number;
    non_sales_issues?: GoodsIssueSalesGridRow[];
    daily_trend: Array<{
        tanggal: string;
        tx_count: number;
        total_gross: number;
        total_discount: number;
        grand_total: number;
    }>;
    payment_breakdown: Array<{
        payment_method: string;
        tx_count: number;
        total_amount: number;
    }>;
    top_products: Array<{
        kode_produk: string;
        nama_produk: string;
        image_url?: string | null;
        total_qty: number;
        total_sales: number;
    }>;
}

export interface SalesDetailGridRow {
    row_type: 'SALE' | 'RETURN' | string;
    nomor_transaksi: string;
    tanggal: string;
    tanggal_id: string;
    kode_event: string;
    event_code_raw?: string;
    nama_sales: string;
    kategori_customer: string;
    nama_customer: string;
    kode_barang: string;
    nama_barang: string;
    qty: number;
    harga: number;
    diskon_persen: number;
    total: number;
    kode_suplier?: string;
    nama_suplier: string;
    payment_type: string;
    kode_pameran?: string;
    seq: number;
}

export interface SalesDetailGridSummary {
    total_rows: number;
    sale_row_count: number;
    return_row_count: number;
    sale_tx_count: number;
    total_sale_qty: number;
    total_return_qty: number;
    total_gross: number;
    total_discount: number;
    total_net: number;
}

export interface SalesDetailGridResult {
    start_date: string;
    end_date: string;
    summary: SalesDetailGridSummary;
    items: SalesDetailGridRow[];
}

export interface DeduksiReportRow {
    kode_penjualan: string;
    tanggal: string;
    kode_pameran: string;
    cust_kode: string;
    cust_name: string;
    cust_phone: string;
    amount: number;
    grand_total: number;
    keterangan: string;
    user_entry: string;
    reported_batch?: string;
    reported_at?: string;
}

export interface LockDeduksiPayrollResult {
    batch_no: string;
    locked_count: number;
    total_amount: number;
}

export interface EventCommissionRow {
    event_id: number;
    kode_event: string;
    nama_event: string;
    event_start_date?: string;
    event_end_date?: string;
    is_all_day?: boolean;
    event_start_time?: string;
    event_end_time?: string;
    sesi_jam?: string;
    event_status?: string;
    is_active?: boolean;
    sales_id: number;
    nama_pic: string;
    kode_customer: string;
    pic_type?: string;
    origin_supplier_code?: string | null;
    tx_count: number;
    total_omzet: number;
    own_supplier_omzet: number;
    commissionable_omzet: number;
    commission_percentage: number;
    commission_amount: number;
    already_paid_tx_count?: number;
    already_paid_omzet?: number;
    already_paid_commission?: number;
    settlement_no?: string;
    is_paid: boolean;
    paid_date: string;
}

export interface FraudAlertItem {
    id: string;
    category:
    | 'VOID'
    | 'SHIFT_VARIANCE'
    | 'CASH_DRAWER_NO_SALE'
    | 'EXTREME_DISCOUNT'
    | 'PRICE_OVERRIDE'
    | 'MANUAL_DISCOUNT'
    | string;
    severity: 'HIGH' | 'MEDIUM' | 'LOW';
    timestamp: string;
    cashier: string;
    location: string;
    reference_no: string;
    kode_penjualan: string;
    amount: number;
    title: string;
    description: string;
}

export interface CashierRiskSummary {
    cashier: string;
    risk_level: 'HIGH' | 'MEDIUM' | 'LOW';
    risk_score: number;
    void_count: number;
    void_total: number;
    shift_variance_count: number;
    shift_variance_total: number;
    drawer_no_sale_count: number;
    extreme_discount_count: number;
    override_action_count: number;
}

export interface FraudAlertSummary {
    total_alerts: number;
    high_risk_count: number;
    medium_risk_count: number;
    void_count: number;
    void_total_amount: number;
    shift_variance_count: number;
    shift_shortage_total: number;
    drawer_no_sale_count: number;
    extreme_discount_count: number;
    override_action_count: number;
}

export interface FraudAlertsResult {
    start_date: string;
    end_date: string;
    kode_pameran: string;
    summary: FraudAlertSummary;
    cashiers: CashierRiskSummary[];
    items: FraudAlertItem[];
}

export interface SupplierSalesReportRow {
    kode_suplier: string;
    nama_suplier: string;
    kota_suplier: string;
    telepon_suplier: string;
    jumlah_faktur: number;
    jumlah_sku: number;
    total_qty: number;
    omzet_kotor: number;
    total_diskon_item: number;
    omzet_bersih: number;
    total_hpp: number;
}

export interface SupplierSalesDetailRow {
    tanggal: string;
    kode_penjualan: string;
    kode_produk: string;
    nama_produk: string;
    qty: number;
    harga: number;
    diskon_angka: number;
    harga_net: number;
    total: number;
    hpp: number;
}

export const salesReportApi = {
    dashboard: (params: { tgl_awal?: string; tgl_akhir?: string; kode_pameran?: string }) => {
        const qs = new URLSearchParams();
        if (params.tgl_awal) qs.set('tgl_awal', params.tgl_awal);
        if (params.tgl_akhir) qs.set('tgl_akhir', params.tgl_akhir);
        if (params.kode_pameran) qs.set('kode_pameran', params.kode_pameran);
        return boFetch<DashboardSummary>(`/api/v1/backoffice/dashboard?${qs.toString()}`);
    },

    fraudAlerts: (params?: { tgl_awal?: string; tgl_akhir?: string; kode_pameran?: string }) => {
        const qs = new URLSearchParams();
        if (params?.tgl_awal) qs.set('tgl_awal', params.tgl_awal);
        if (params?.tgl_akhir) qs.set('tgl_akhir', params.tgl_akhir);
        if (params?.kode_pameran) qs.set('kode_pameran', params.kode_pameran);
        return boFetch<FraudAlertsResult>(`/api/v1/backoffice/reports/fraud-alerts?${qs.toString()}`);
    },

    listPenjualanPameran: (params: {
        tgl_awal?: string;
        tgl_akhir?: string;
        kode_pameran?: string;
        kode_produk?: string;
        status?: string;
        q?: string;
        limit?: number;
        offset?: number;
    }) => {
        const qs = new URLSearchParams();
        if (params.tgl_awal) qs.set('tgl_awal', params.tgl_awal);
        if (params.tgl_akhir) qs.set('tgl_akhir', params.tgl_akhir);
        if (params.kode_pameran) qs.set('kode_pameran', params.kode_pameran);
        if (params.kode_produk) qs.set('kode_produk', params.kode_produk);
        if (params.status) qs.set('status', params.status);
        if (params.q) qs.set('q', params.q);
        if (params.limit) qs.set('limit', String(params.limit));
        if (params.offset) qs.set('offset', String(params.offset));
        return boFetch<PenjualanPameranListResult>(`/api/v1/backoffice/penjualan-pameran?${qs.toString()}`);
    },

    getPenjualanDetails: (kodePenjualan: string) =>
        boFetch<{ items: SaleDetail[]; count: number }>(
            `/api/v1/backoffice/penjualan-pameran/${encodeURIComponent(kodePenjualan)}/details`,
        ),

    getSupplierSalesReport: (params: {
        tgl_awal?: string;
        tgl_akhir?: string;
        kode_pameran?: string;
        q?: string;
    }) => {
        const qs = new URLSearchParams();
        if (params.tgl_awal) qs.set('tgl_awal', params.tgl_awal);
        if (params.tgl_akhir) qs.set('tgl_akhir', params.tgl_akhir);
        if (params.kode_pameran) qs.set('kode_pameran', params.kode_pameran);
        if (params.q) qs.set('q', params.q);
        return boFetch<{ items: SupplierSalesReportRow[]; count: number }>(
            `/api/v1/backoffice/reports/supplier-sales?${qs.toString()}`,
        );
    },

    getSupplierSalesDetails: (
        kodeSuplier: string,
        params: { tgl_awal?: string; tgl_akhir?: string; kode_pameran?: string },
    ) => {
        const qs = new URLSearchParams();
        if (params.tgl_awal) qs.set('tgl_awal', params.tgl_awal);
        if (params.tgl_akhir) qs.set('tgl_akhir', params.tgl_akhir);
        if (params.kode_pameran) qs.set('kode_pameran', params.kode_pameran);
        return boFetch<{ items: SupplierSalesDetailRow[]; count: number }>(
            `/api/v1/backoffice/reports/supplier-sales/${encodeURIComponent(kodeSuplier)}/details?${qs.toString()}`,
        );
    },

    salesReport: (params: { tgl_awal?: string; tgl_akhir?: string; kode_pameran?: string }) => {
        const qs = new URLSearchParams();
        if (params.tgl_awal) qs.set('tgl_awal', params.tgl_awal);
        if (params.tgl_akhir) qs.set('tgl_akhir', params.tgl_akhir);
        if (params.kode_pameran) qs.set('kode_pameran', params.kode_pameran);
        return boFetch<SalesReportResult>(`/api/v1/backoffice/reports/sales?${qs.toString()}`);
    },

    salesDetailGridReport: (params: {
        tgl_awal?: string;
        tgl_akhir?: string;
        kode_pameran?: string;
        kode_suplier?: string;
        kode_event?: string;
        payment_method?: string;
        q?: string;
        include_returns?: boolean;
    }) => {
        const qs = new URLSearchParams();
        if (params.tgl_awal) qs.set('tgl_awal', params.tgl_awal);
        if (params.tgl_akhir) qs.set('tgl_akhir', params.tgl_akhir);
        if (params.kode_pameran) qs.set('kode_pameran', params.kode_pameran);
        if (params.kode_suplier) qs.set('kode_suplier', params.kode_suplier);
        if (params.kode_event) qs.set('kode_event', params.kode_event);
        if (params.payment_method) qs.set('payment_method', params.payment_method);
        if (params.q) qs.set('q', params.q);
        if (params.include_returns === false) qs.set('include_returns', 'false');
        return boFetch<SalesDetailGridResult>(`/api/v1/backoffice/reports/sales-detail-grid?${qs.toString()}`);
    },

    listDeduksiReport: (params: { tgl_awal?: string; tgl_akhir?: string; only_unreported?: boolean }) => {
        const qs = new URLSearchParams();
        if (params.tgl_awal) qs.set('tgl_awal', params.tgl_awal);
        if (params.tgl_akhir) qs.set('tgl_akhir', params.tgl_akhir);
        if (params.only_unreported) qs.set('only_unreported', 'true');
        return boFetch<{ items: DeduksiReportRow[]; count: number }>(
            `/api/v1/backoffice/reports/deduksi?${qs.toString()}`,
        );
    },

    lockDeduksiPayrollBatch: (payload: { tgl_awal: string; tgl_akhir: string }) =>
        boFetch<LockDeduksiPayrollResult>('/api/v1/backoffice/reports/deduksi/lock', {
            method: 'POST',
            body: JSON.stringify(payload),
        }),

    listEventCommissions: (params: {
        tgl_awal?: string;
        tgl_akhir?: string;
        kode_event?: string;
        sales_id?: number;
        pic_type?: string;
        only_unpaid?: boolean;
    }) => {
        const qs = new URLSearchParams();
        if (params.tgl_awal) qs.set('tgl_awal', params.tgl_awal);
        if (params.tgl_akhir) qs.set('tgl_akhir', params.tgl_akhir);
        if (params.kode_event) qs.set('kode_event', params.kode_event);
        if (params.sales_id && params.sales_id > 0) qs.set('sales_id', String(params.sales_id));
        if (params.pic_type) qs.set('pic_type', params.pic_type);
        if (params.only_unpaid) qs.set('only_unpaid', 'true');
        return boFetch<{ items: EventCommissionRow[]; count: number }>(
            `/api/v1/backoffice/reports/commissions?${qs.toString()}`,
        );
    },

    settleEventCommission: (payload: {
        event_id: number;
        sales_id: number;
        commission_percentage: number;
        commission_amount: number;
        is_paid: boolean;
        tgl_awal?: string;
        tgl_akhir?: string;
        notes?: string;
    }) =>
        boFetch<{ status: string }>('/api/v1/backoffice/reports/commissions/settle', {
            method: 'POST',
            body: JSON.stringify(payload),
        }),
};