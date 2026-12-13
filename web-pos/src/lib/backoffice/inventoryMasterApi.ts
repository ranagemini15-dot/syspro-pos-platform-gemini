import type { Customer, Outlet, Pameran, Product } from '../../types/pos';
import { boFetch } from './client';

export interface KategoriRow {
    id_kategori: number;
    entity_id?: number | null;
    entity_name?: string;
    nama_kategori: string;
}

export interface SuplierRow {
    kode_suplier: string;
    entity_id?: number | null;
    entity_name?: string;
    nama_suplier: string;
    alamat_suplier?: string | null;
    telepon_suplier?: string | null;
    kontak_suplier?: string | null;
    kota_suplier?: string | null;
    email_suplier?: string | null;
    is_active: boolean;
    business_model?: 'OUTRIGHT' | 'CONSIGNMENT' | 'HYBRID' | string;
    portal_enabled?: boolean;
    portal_show_retail_price?: boolean;
    lead_time_days?: number;
    payment_terms_days?: number;
    min_order_qty?: number;
    settlement_calc_basis?: 'HPP' | 'OMZET_MARGIN' | string;
    consignment_margin_pct?: number;
    portal_account_count?: number;
}

export interface BankRow {
    bank_id: number;
    tenant_id?: number | null;
    entity_id?: number | null;
    entity_name?: string;
    bank_code: string;
    bank_name: string;
    bank_branch?: string | null;
    bank_account_name?: string | null;
    bank_account_number?: string | null;
    bank_type?: string | null;
    bank_qris_nmid?: string | null;
    bank_qris_mid?: string | null;
    bank_qris_mcc?: string | null;
    bank_qris_raw?: string | null;
    bank_city?: string | null;
    bank_postal_code?: string | null;
    bank_pameran_id?: number | null;
    is_active: boolean;
}

export interface BankCodeRow {
    bank_code: string;
    bank_name: string;
    category?: string | null;
    is_active: boolean;
}

export interface PaymentMethodRow {
    pay_id: number;
    pay_code: string;
    pay_name: string;
    method_key: string;
    lookup_id?: number | null;
    pay_category?: string | null;
    cash_payment: boolean;
    tax_status: string;
    tax_type: string;
    is_need_bank: boolean;
    is_need_refno: boolean;
    requires_employee: boolean;
    service_fee: number;
    is_active: boolean;
}

export interface StockLocationRow {
    kode_cabang: string;
    kode_produk: string;
    kode_barcode?: string | null;
    nama_produk: string;
    qty_fisik: number;
    qty_booked: number;
    qty_available: number;
    rak_display?: string | null;
    harga: number;
}

export interface StockHistoryRow {
    tanggal: string;
    no_transaksi: string;
    kode_pameran: string;
    kode_produk: string;
    nama_produk: string;
    jumlah: number;
    keterangan: string;
}

export interface PembelianRow {
    no_faktur_beli: string;
    tanggal: string;
    kode_cabang: string;
    total_item: number;
    total_harga: number;
    status: string;
    keterangan: string;
    user_entry: string;
}

export interface ReturRow {
    nomor_retur: string;
    tanggal: string;
    kode_pameran: string;
    remark: string;
    user_entry: string;
}

export interface ReturnDetailRow {
    nomor_retur: string;
    kode_produk: string;
    nama_produk: string;
    jumlah: number;
    seq: number;
}

export interface StockOpnameResult {
    no_transaksi: string;
    kode_cabang: string;
    kode_produk: string;
    qty_sistem: number;
    qty_fisik_baru: number;
    selisih: number;
    keterangan: string;
}

export interface PaketDetailItem {
    kode_produk: string;
    nama_produk?: string;
    jumlah: number;
    harga: number;
    hpp?: number;
    qty_fisik?: number;
    qty_booked?: number;
    qty_available?: number;
    seq: number;
}

export interface PaketBundlingRow {
    kode_paket: string;
    nama_paket: string;
    satuan_paket: string;
    harga_paket: number;
    diskon_paket: number;
    pajak_paket: number;
    kode_event: string;
    remark: string;
    kode_barcode?: string;
    synced_to_produk?: boolean;
    total_harga_normal?: number;
    total_hpp?: number;
    available_pack_stock?: number | null;
    items: PaketDetailItem[];
}

export interface StockIntelligenceItem {
    kode_cabang: string;
    kode_produk: string;
    kode_barcode?: string | null;
    nama_produk: string;
    category?: string | null;
    image_url?: string | null;
    qty_available: number;
    harga: number;
    hpp: number;
    stock_value_hpp: number;
    sold_qty_period: number;
    avg_daily_sales: number;
    days_of_inventory: number;
    suggested_restock: number;
    last_sold_date?: string | null;
    days_since_last_sale?: number | null;
    status: 'OUT_OF_STOCK' | 'CRITICAL' | 'RESTOCK' | 'HEALTHY' | 'SLOW_MOVING' | 'DEAD_STOCK';
}

export interface StockIntelligenceResult {
    lookback_days: number;
    target_cover_days: number;
    kode_cabang: string;
    summary: {
        total_skus: number;
        out_of_stock_count: number;
        critical_restock_count: number;
        restock_soon_count: number;
        slow_moving_count: number;
        dead_stock_count: number;
        dead_stock_value_hpp: number;
        total_restock_units: number;
        total_restock_cost_hpp: number;
    };
    items: StockIntelligenceItem[];
}

export interface FSNConfig {
    config_id?: number;
    tenant_id?: number;
    short_window_days: number;
    long_window_days: number;
    new_arrival_days: number;
    fast_min_qty_short: number;
    fast_min_qty_freq: number;
    fast_min_tx_short: number;
    fast_min_qty_long: number;
    fast_min_active_months: number;
    fast_min_qty_recent: number;
    regular_min_qty_short: number;
    regular_min_tx_short: number;
    regular_min_qty_long: number;
    regular_min_active_months: number;
    limited_keywords: string;
    new_arrival_code_prefixes: string;
    respect_manual_lock: boolean;
    last_recalibrated_at?: string | null;
    last_recalibrated_by?: string | null;
    updated_at?: string | null;
    updated_by?: string | null;
}

export interface FSNClassBucket {
    classification: string;
    sku_count: number;
    locked_count: number;
    qty_all_time: number;
    qty_short_window: number;
    revenue_all_time: number;
    stock_total: number;
}

export interface FSNConfigResponse {
    config: FSNConfig;
    current_summary: FSNClassBucket[];
    total_skus: number;
    total_locked_skus: number;
    reference_date: string;
}

export interface FSNChangeSample {
    kode_produk: string;
    nama_produk: string;
    category: string;
    old_class: string;
    new_class: string;
    qty_short_window: number;
    qty_long_window: number;
    qty_all_time: number;
    tx_short_window: number;
    active_months: number;
    was_locked: boolean;
}

export interface FSNRecalculateResult {
    dry_run: boolean;
    reference_date: string;
    total_skus: number;
    changed_count: number;
    skipped_locked: number;
    config_used: FSNConfig;
    before_summary: FSNClassBucket[];
    after_summary: FSNClassBucket[];
    changes: FSNChangeSample[];
}

export const inventoryMasterApi = {
    stockIntelligence: (params?: { kode_cabang?: string; lookback_days?: number; target_cover_days?: number }) => {
        const qs = new URLSearchParams();
        if (params?.kode_cabang) qs.set('kode_cabang', params.kode_cabang);
        if (params?.lookback_days) qs.set('lookback_days', String(params.lookback_days));
        if (params?.target_cover_days) qs.set('target_cover_days', String(params.target_cover_days));
        return boFetch<StockIntelligenceResult>(`/api/v1/backoffice/reports/stock-intelligence?${qs.toString()}`);
    },

    listProducts: (params: { q?: string; status_aktif?: string; kode_cabang?: string; limit?: number }) => {
        const qs = new URLSearchParams();
        if (params.q) qs.set('q', params.q);
        if (params.status_aktif) qs.set('status_aktif', params.status_aktif);
        if (params.kode_cabang) qs.set('kode_cabang', params.kode_cabang);
        qs.set('limit', String(params.limit ?? 100));
        return boFetch<{ items: Product[]; count: number }>(`/api/v1/backoffice/products?${qs.toString()}`);
    },

    getNextBarcode: () =>
        boFetch<{ kode_barcode: string; format: string }>('/api/v1/backoffice/products/next-barcode'),

    getFSNConfig: () =>
        boFetch<FSNConfigResponse>('/api/v1/backoffice/products/fsn/config'),

    saveFSNConfig: (payload: FSNConfig) =>
        boFetch<FSNConfig>('/api/v1/backoffice/products/fsn/config', {
            method: 'PUT',
            body: JSON.stringify(payload),
        }),

    recalculateFSN: (payload: {
        dry_run: boolean;
        override_locked?: boolean;
        save_config?: boolean;
        config?: FSNConfig;
    }) =>
        boFetch<FSNRecalculateResult>('/api/v1/backoffice/products/fsn/recalculate', {
            method: 'POST',
            body: JSON.stringify(payload),
        }),

    upsertProduct: (payload: {
        entity_id?: number | null;
        kode_produk: string;
        kode_barcode?: string;
        kode_isbn?: string;
        nama_produk: string;
        satuan?: string;
        harga: number;
        diskon: number;
        hpp: number;
        category?: string;
        product_line_code?: string;
        stock_classification?: string;
        classification_locked?: boolean;
        kode_suplier?: string;
        nama_suplier?: string;
        status_aktif?: string;
        image_url?: string;
        kode_cabang?: string;
        initial_qty?: number;
    }) =>
        boFetch<Product>('/api/v1/backoffice/products', {
            method: 'POST',
            body: JSON.stringify(payload),
        }),

    uploadProductImage: (kodeProduk: string, file: File) => {
        const fd = new FormData();
        fd.append('image', file);
        return boFetch<{ kode_produk: string; image_url: string }>(
            `/api/v1/backoffice/products/${encodeURIComponent(kodeProduk)}/image`,
            { method: 'POST', body: fd },
        );
    },

    setProductStatus: (kodeProduk: string, active: boolean) =>
        boFetch<{ kode_produk: string; active: boolean }>(
            `/api/v1/backoffice/products/${encodeURIComponent(kodeProduk)}/status`,
            { method: 'PATCH', body: JSON.stringify({ active }) },
        ),

    listPameran: () => boFetch<{ items: Pameran[]; count: number }>('/api/v1/backoffice/pameran'),
    upsertPameran: (payload: {
        kode_pameran: string;
        nama_pameran: string;
        is_current_event: boolean;
        tax_rate: number;
        service_charge_rate: number;
        rounding_mode?: string;
        rounding_value?: number;
        currency_symbol?: string;
        is_tax_included?: boolean;
        header_struk_1?: string;
        footer_struk_1?: string;
    }) =>
        boFetch<Pameran>('/api/v1/backoffice/pameran', {
            method: 'POST',
            body: JSON.stringify(payload),
        }),

    listOutlets: () => boFetch<{ items: Outlet[]; count: number }>('/api/v1/backoffice/outlets'),
    upsertOutlet: (payload: {
        outlet_id?: number;
        branch_id?: number;
        outlet_code: string;
        outlet_name: string;
        outlet_type?: string;
        alamat?: string;
        kota?: string;
        provinsi?: string;
        kode_pos?: string;
        phone?: string;
        email?: string;
        manager_name?: string;
        manager_phone?: string;
        operating_hours?: string;
        maps_url?: string;
        logo_url?: string;
        is_active: boolean;
        is_pkp: boolean;
        tax_rate: number;
        service_charge_rate: number;
        rounding_mode?: string;
        rounding_value?: number;
        is_tax_included?: boolean;
        is_current_event?: boolean;
        receipt_header?: string;
        receipt_header_2?: string;
        receipt_footer?: string;
        receipt_footer_2?: string;
        use_sesi_kasir: boolean;
    }) =>
        boFetch<Outlet>('/api/v1/backoffice/outlets', {
            method: 'POST',
            body: JSON.stringify(payload),
        }),

    listCustomers: (q = '') =>
        boFetch<{ items: Customer[]; count: number }>(`/api/v1/backoffice/customers?q=${encodeURIComponent(q)}&limit=1500`),
    listActiveEmployees: (q = '') =>
        boFetch<{ items: Customer[]; count: number }>(`/api/v1/backoffice/customers?q=${encodeURIComponent(q)}&is_employee=true&limit=5000`),
    upsertCustomer: (payload: {
        customer_id?: number;
        kode_customer: string;
        nama_customer: string;
        alamat_customer?: string;
        telepon_customer?: string;
        is_employee: boolean;
        is_institution: boolean;
        is_member: boolean;
        membership_id?: number | null;
        remark?: string;
    }) => boFetch<Customer>('/api/v1/backoffice/customers', { method: 'POST', body: JSON.stringify(payload) }),

    listCategories: () => boFetch<{ items: KategoriRow[]; count: number }>('/api/v1/backoffice/categories'),
    upsertCategory: (payload: { id_kategori?: number; entity_id?: number | null; nama_kategori: string }) =>
        boFetch<KategoriRow>('/api/v1/backoffice/categories', { method: 'POST', body: JSON.stringify(payload) }),

    listSuppliers: () => boFetch<{ items: SuplierRow[]; count: number }>('/api/v1/backoffice/suppliers'),
    upsertSupplier: (payload: SuplierRow) =>
        boFetch<SuplierRow>('/api/v1/backoffice/suppliers', { method: 'POST', body: JSON.stringify(payload) }),

    listBanks: (activeOnly = false) =>
        boFetch<{ items: BankRow[]; count: number }>(
            `/api/v1/backoffice/banks${activeOnly ? '?active_only=true' : ''}`,
        ),
    listBankCodes: (activeOnly = true) =>
        boFetch<{ items: BankCodeRow[]; count: number }>(
            `/api/v1/backoffice/bank-codes${activeOnly ? '?active_only=true' : ''}`,
        ),
    upsertBank: (payload: {
        bank_id?: number;
        entity_id?: number | null;
        bank_code: string;
        bank_name: string;
        bank_branch?: string;
        bank_account_name?: string;
        bank_account_number?: string;
        bank_type?: string;
        bank_qris_nmid?: string;
        bank_qris_mid?: string;
        bank_qris_mcc?: string;
        bank_qris_raw?: string;
        bank_city?: string;
        bank_postal_code?: string;
        is_active: boolean;
    }) => boFetch<BankRow>('/api/v1/backoffice/banks', { method: 'POST', body: JSON.stringify(payload) }),
    setBankStatus: (bankId: number, isActive: boolean) =>
        boFetch<{ bank_id: number; is_active: boolean }>(`/api/v1/backoffice/banks/${bankId}/status`, {
            method: 'PATCH',
            body: JSON.stringify({ is_active: isActive }),
        }),

    listPaymentMethods: (activeOnly = false) =>
        boFetch<{ items: PaymentMethodRow[]; count: number }>(
            `/api/v1/backoffice/payment-methods${activeOnly ? '?active_only=true' : ''}`,
        ),
    upsertPaymentMethod: (payload: {
        pay_id?: number;
        pay_code: string;
        pay_name: string;
        pay_category?: string;
        cash_payment: boolean;
        tax_status?: string;
        tax_type?: string;
        is_need_bank: boolean;
        is_need_refno: boolean;
        service_fee: number;
        is_active: boolean;
    }) =>
        boFetch<PaymentMethodRow>('/api/v1/backoffice/payment-methods', {
            method: 'POST',
            body: JSON.stringify(payload),
        }),
    setPaymentMethodStatus: (payId: number, isActive: boolean) =>
        boFetch<{ pay_id: number; is_active: boolean }>(`/api/v1/backoffice/payment-methods/${payId}/status`, {
            method: 'PATCH',
            body: JSON.stringify({ is_active: isActive }),
        }),

    listStockReport: (kodeCabang = '') =>
        boFetch<{ items: StockLocationRow[]; count: number }>(
            `/api/v1/backoffice/stock-report?kode_cabang=${encodeURIComponent(kodeCabang)}`,
        ),
    recordStockOpname: (payload: {
        kode_cabang: string;
        kode_produk: string;
        qty_fisik_baru: number;
        keterangan?: string;
    }) =>
        boFetch<StockOpnameResult>('/api/v1/backoffice/stock-opname', {
            method: 'POST',
            body: JSON.stringify(payload),
        }),
    listStockHistory: (kodePameran = '') =>
        boFetch<{ items: StockHistoryRow[]; count: number }>(
            `/api/v1/backoffice/stock-history?kode_pameran=${encodeURIComponent(kodePameran)}`,
        ),

    listPurchases: () => boFetch<{ items: PembelianRow[]; count: number }>('/api/v1/backoffice/purchases'),
    createPurchase: (payload: {
        no_faktur_beli?: string;
        kode_cabang: string;
        status?: string;
        keterangan?: string;
        items: Array<{
            kode_produk: string;
            qty: number;
            harga_beli: number;
            nama_produk?: string;
            satuan?: string;
            kode_isbn?: string;
            kode_barcode?: string;
            harga_jual?: number;
        }>;
    }) =>
        boFetch<PembelianRow>('/api/v1/backoffice/purchases', {
            method: 'POST',
            body: JSON.stringify(payload),
        }),

    listReturns: () => boFetch<{ items: ReturRow[]; count: number }>('/api/v1/backoffice/returns'),
    createReturn: (payload: {
        kode_pameran?: string;
        kode_penjualan?: string;
        remark?: string;
        items: Array<{ kode_produk: string; jumlah: number }>;
    }) =>
        boFetch<ReturRow>('/api/v1/backoffice/returns', {
            method: 'POST',
            body: JSON.stringify(payload),
        }),
    getReturnDetails: (nomorRetur: string) =>
        boFetch<{ items: ReturnDetailRow[]; count: number }>(
            `/api/v1/backoffice/returns/${encodeURIComponent(nomorRetur)}/details`,
        ),

    listPaket: () => boFetch<{ items: PaketBundlingRow[]; count: number }>('/api/v1/backoffice/paket'),
    upsertPaket: (payload: {
        kode_paket?: string;
        nama_paket: string;
        satuan_paket?: string;
        harga_paket: number;
        diskon_paket: number;
        kode_event?: string;
        remark?: string;
        kode_barcode?: string;
        sync_to_produk?: boolean;
        items: Array<{ kode_produk: string; jumlah: number; harga: number; seq?: number }>;
    }) => boFetch<PaketBundlingRow>('/api/v1/backoffice/paket', { method: 'POST', body: JSON.stringify(payload) }),
    deletePaket: (code: string) =>
        boFetch<{ deleted: string }>(`/api/v1/backoffice/paket/${encodeURIComponent(code)}`, { method: 'DELETE' }),
};