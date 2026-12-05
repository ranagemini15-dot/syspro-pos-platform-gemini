import type {
  CloseSessionResult,
  NonCashReconciliationItem,
  ShiftDenomination,
  ShiftPaymentSummary,
} from '../../types/pos';
import { boFetch } from './client';

export interface ShiftMonitorRow {
  id_sesi: number;
  kode_cabang: string;
  user_id: string;
  cashier_name: string;
  waktu_buka: string;
  waktu_tutup: string | null;
  status_sesi: string;
  modal_awal: number;
  total_penjualan_sistem: number;
  cash_sales_total: number;
  non_cash_total: number;
  cash_in_total: number;
  cash_out_total: number;
  safe_drop_total: number;
  expected_cash: number;
  total_uang_fisik: number;
  selisih: number;
  non_cash_variance_total: number;
  retained_float: number;
  cash_to_deposit: number;
  blind_closing_used: boolean;
  variance_reason?: string;
  verified_by?: string;
  is_force_closed: boolean;
  force_closed_by?: string;
  force_close_reason?: string;
  opening_denominations?: ShiftDenomination[];
  closing_denominations?: ShiftDenomination[];
  non_cash_reconciliation?: NonCashReconciliationItem[];
  payment_breakdown?: ShiftPaymentSummary[];
}

export interface ShiftMonitorListResult {
  items: ShiftMonitorRow[];
  open_count: number;
  closed_count: number;
  total_cash_to_deposit: number;
  total_safe_drop: number;
  total_cash_variance: number;
  total_non_cash_variance: number;
}

export interface StoreEODClosingRow {
  eod_id: number;
  kode_cabang: string;
  business_date: string;
  total_shifts: number;
  total_gross_sales: number;
  total_cash_sales: number;
  total_non_cash_sales: number;
  total_safe_drop: number;
  total_cash_to_deposit: number;
  total_retained_float: number;
  total_cash_variance: number;
  total_non_cash_variance: number;
  payment_summary?: ShiftPaymentSummary[];
  notes?: string;
  closed_by: string;
  closed_at: string;
  status: string;
}

export interface StoreEODPreview {
  kode_cabang: string;
  business_date: string;
  is_locked: boolean;
  existing_eod?: StoreEODClosingRow | null;
  open_shift_count: number;
  closed_shift_count: number;
  shifts: ShiftMonitorRow[];
  total_gross_sales: number;
  total_cash_sales: number;
  total_non_cash_sales: number;
  total_safe_drop: number;
  total_cash_to_deposit: number;
  total_retained_float: number;
  total_cash_variance: number;
  total_non_cash_variance: number;
  payment_summary: ShiftPaymentSummary[];
}

export const shiftEodApi = {
  listShiftMonitor: (params?: {
    tgl_awal?: string;
    tgl_akhir?: string;
    kode_cabang?: string;
    status?: string;
  }) => {
    const qs = new URLSearchParams();
    if (params?.tgl_awal) qs.set('tgl_awal', params.tgl_awal);
    if (params?.tgl_akhir) qs.set('tgl_akhir', params.tgl_akhir);
    if (params?.kode_cabang) qs.set('kode_cabang', params.kode_cabang);
    if (params?.status && params.status !== 'ALL') qs.set('status', params.status);
    return boFetch<ShiftMonitorListResult>(`/api/v1/backoffice/shifts?${qs.toString()}`);
  },

  forceCloseShift: (
    idSesi: number,
    payload: { total_uang_fisik: number; retained_float: number; reason: string },
  ) =>
    boFetch<CloseSessionResult>(`/api/v1/backoffice/shifts/${idSesi}/force-close`, {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  getStoreEODPreview: (kodeCabang: string, businessDate: string) => {
    const qs = new URLSearchParams({
      kode_cabang: kodeCabang,
      business_date: businessDate,
    });
    return boFetch<StoreEODPreview>(`/api/v1/backoffice/shifts/eod/preview?${qs.toString()}`);
  },

  finalizeStoreEOD: (payload: { kode_cabang: string; business_date: string; notes?: string }) =>
    boFetch<StoreEODClosingRow>('/api/v1/backoffice/shifts/eod/finalize', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  listStoreEODHistory: (params?: { tgl_awal?: string; tgl_akhir?: string; kode_cabang?: string }) => {
    const qs = new URLSearchParams();
    if (params?.tgl_awal) qs.set('tgl_awal', params.tgl_awal);
    if (params?.tgl_akhir) qs.set('tgl_akhir', params.tgl_akhir);
    if (params?.kode_cabang) qs.set('kode_cabang', params.kode_cabang);
    return boFetch<{ items: StoreEODClosingRow[]; count: number }>(
      `/api/v1/backoffice/shifts/eod/history?${qs.toString()}`,
    );
  },
};