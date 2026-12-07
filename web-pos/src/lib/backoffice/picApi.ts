import { boFetch } from './client';

export type PICType = 'KARYAWAN' | 'MITRA_EKSTERNAL' | 'TOUR_LEADER' | 'OUTSOURCE_EO';
export type PICPayoutMethod = 'TUNAI' | 'TRANSFER' | 'PAYROLL';

export interface PICRow {
    sales_id: number;
    customer_id: number;
    tenant_id?: number | null;
    kode_customer: string;
    nama_pic: string;
    is_employee: boolean;
    pic_type: PICType | string;
    default_commission_pct: number;
    payout_method: PICPayoutMethod | string;
    bank_account_info?: string | null;
    assigned_area?: string | null;
    organization_name?: string | null;
    origin_supplier_code?: string | null;
    phone?: string | null;
    notes?: string | null;
    is_active: boolean;
}

export interface PICUpsertInput {
    sales_id?: number;
    customer_id?: number;
    pic_type: PICType;
    nama_pic?: string;
    phone?: string;
    organization_name?: string;
    origin_supplier_code?: string;
    assigned_area?: string;
    default_commission_pct: number;
    payout_method?: PICPayoutMethod;
    bank_account_info?: string;
    notes?: string;
    is_active?: boolean;
}

export const picApi = {
    listPICs: (params?: { q?: string; pic_type?: string; only_active?: boolean }) => {
        const qs = new URLSearchParams();
        if (params?.q) qs.set('q', params.q);
        if (params?.pic_type) qs.set('pic_type', params.pic_type);
        if (params?.only_active) qs.set('only_active', 'true');
        const suffix = qs.toString() ? `?${qs.toString()}` : '';
        return boFetch<{ items: PICRow[]; count: number }>(`/api/v1/backoffice/pics${suffix}`);
    },
    upsertPIC: (payload: PICUpsertInput) =>
        boFetch<PICRow>('/api/v1/backoffice/pics', {
            method: 'POST',
            body: JSON.stringify(payload),
        }),
    setPICStatus: (salesId: number, isActive: boolean) =>
        boFetch<{ sales_id: number; is_active: boolean }>(`/api/v1/backoffice/pics/${salesId}/status`, {
            method: 'PATCH',
            body: JSON.stringify({ is_active: isActive }),
        }),
};
