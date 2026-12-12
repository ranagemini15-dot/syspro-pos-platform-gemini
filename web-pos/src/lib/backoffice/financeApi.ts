import { boFetch } from './client';

export type FinRateType = 'TRANSACTION' | 'BI_MIDDLE' | 'TAX_KMK' | string;
export type FinVoucherType =
  | 'CASH_IN'
  | 'CASH_OUT'
  | 'BANK_TRANSFER'
  | 'CASH_ADVANCE'
  | 'ADVANCE_SETTLEMENT';

export interface FinCurrency {
  currency_code: string;
  currency_name: string;
  symbol: string;
  decimal_places: number;
  is_base_currency: boolean;
  is_active: boolean;
  updated_at: string;
}

export interface FinCurrencyUpsertInput {
  currency_code: string;
  currency_name: string;
  symbol: string;
  decimal_places: number;
  is_base_currency?: boolean;
  is_active: boolean;
}

export interface FinExchangeRate {
  rate_id: number;
  tenant_id: number;
  entity_id: number;
  from_currency: string;
  to_currency: string;
  rate_type: FinRateType;
  effective_date: string;
  rate: number;
  source_note?: string | null;
  created_by?: string | null;
  updated_at: string;
}

export interface FinExchangeRateUpsertInput {
  entity_id?: number;
  from_currency: string;
  to_currency?: string;
  rate_type?: FinRateType;
  effective_date: string;
  rate: number;
  source_note?: string;
}

export interface FinResolvedRate {
  from_currency: string;
  to_currency: string;
  rate_type: string;
  effective_date: string;
  rate: number;
}

export interface FinCashPosition {
  account_id: number;
  account_code: string;
  account_name: string;
  report_group: string;
  total_in: number;
  total_out: number;
  balance: number;
}

export interface FinCashVoucherLine {
  line_id: number;
  voucher_id: number;
  line_no: number;
  account_id: number;
  account_code: string;
  account_name: string;
  foreign_amount: number;
  base_amount: number;
  outlet_id?: number | null;
  event_code?: string | null;
  cost_center?: string | null;
  partner_type?: string | null;
  partner_id?: string | null;
  memo?: string | null;
}

export interface FinCashVoucherLineInput {
  account_id: number;
  foreign_amount: number;
  outlet_id?: number | null;
  event_code?: string;
  cost_center?: string;
  partner_type?: string;
  partner_id?: string;
  memo?: string;
}

export interface FinCashVoucher {
  voucher_id: number;
  voucher_no: string;
  tenant_id: number;
  entity_id: number;
  outlet_id?: number | null;
  voucher_type: FinVoucherType | string;
  voucher_date: string;
  cash_account_id: number;
  cash_account_code: string;
  cash_account_name: string;
  target_cash_account_id?: number | null;
  target_cash_account_code?: string | null;
  target_cash_account_name?: string | null;
  advance_voucher_id?: number | null;
  advance_voucher_no?: string | null;
  currency_code: string;
  exchange_rate: number;
  foreign_total_amount: number;
  base_total_amount: number;
  admin_fee_amount: number;
  partner_type?: string | null;
  partner_id?: string | null;
  partner_name?: string | null;
  reference_no?: string | null;
  attachment_url?: string | null;
  description: string;
  status: 'DRAFT' | 'POSTED' | 'VOIDED' | string;
  journal_id?: number | null;
  journal_no?: string | null;
  reversal_journal_id?: number | null;
  void_reason?: string | null;
  created_by: string;
  posted_by?: string | null;
  posted_at?: string | null;
  voided_by?: string | null;
  voided_at?: string | null;
  created_at: string;
  lines?: FinCashVoucherLine[];
}

export interface FinCashVoucherCreateInput {
  entity_id?: number;
  outlet_id?: number | null;
  voucher_type: FinVoucherType;
  voucher_date: string;
  cash_account_id: number;
  target_cash_account_id?: number | null;
  advance_voucher_id?: number | null;
  currency_code?: string;
  exchange_rate?: number;
  foreign_total_amount?: number;
  admin_fee_amount?: number;
  partner_type?: string;
  partner_id?: string;
  partner_name?: string;
  reference_no?: string;
  attachment_url?: string;
  description: string;
  post_immediate: boolean;
  lines?: FinCashVoucherLineInput[];
}

function buildQS(params: Record<string, string | number | boolean | undefined | null>): string {
  const qs = new URLSearchParams();
  Object.entries(params).forEach(([k, v]) => {
    if (v !== undefined && v !== null && String(v) !== '') {
      qs.set(k, String(v));
    }
  });
  const s = qs.toString();
  return s ? `?${s}` : '';
}

export const financeApi = {
  listFinCurrencies: (includeInactive = false) =>
    boFetch<{ items: FinCurrency[]; count: number }>(
      `/api/v1/backoffice/accounting/finance/currencies${buildQS({ include_inactive: includeInactive || undefined })}`,
    ),

  upsertFinCurrency: (payload: FinCurrencyUpsertInput) =>
    boFetch<FinCurrency>('/api/v1/backoffice/accounting/finance/currencies', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  listFinExchangeRates: (params?: {
    entity_id?: number;
    from_currency?: string;
    rate_type?: string;
    limit?: number;
  }) =>
    boFetch<{ items: FinExchangeRate[]; count: number }>(
      `/api/v1/backoffice/accounting/finance/exchange-rates${buildQS(params ?? {})}`,
    ),

  upsertFinExchangeRate: (payload: FinExchangeRateUpsertInput) =>
    boFetch<FinExchangeRate>('/api/v1/backoffice/accounting/finance/exchange-rates', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  resolveFinExchangeRate: (params: {
    entity_id?: number;
    from_currency: string;
    rate_type?: string;
    date?: string;
  }) =>
    boFetch<FinResolvedRate>(
      `/api/v1/backoffice/accounting/finance/exchange-rates/resolve${buildQS(params)}`,
    ),

  getFinCashPositions: (params?: { entity_id?: number; as_of_date?: string }) =>
    boFetch<{ items: FinCashPosition[]; count: number; total_balance: number }>(
      `/api/v1/backoffice/accounting/finance/cash-positions${buildQS(params ?? {})}`,
    ),

  listFinCashVouchers: (params?: {
    entity_id?: number;
    voucher_type?: string;
    status?: string;
    tgl_awal?: string;
    tgl_akhir?: string;
    q?: string;
    limit?: number;
  }) =>
    boFetch<{ items: FinCashVoucher[]; count: number }>(
      `/api/v1/backoffice/accounting/finance/vouchers${buildQS(params ?? {})}`,
    ),

  getFinCashVoucher: (voucherId: number) =>
    boFetch<FinCashVoucher>(`/api/v1/backoffice/accounting/finance/vouchers/${voucherId}`),

  createFinCashVoucher: (payload: FinCashVoucherCreateInput) =>
    boFetch<FinCashVoucher>('/api/v1/backoffice/accounting/finance/vouchers', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  postFinCashVoucher: (voucherId: number) =>
    boFetch<FinCashVoucher>(`/api/v1/backoffice/accounting/finance/vouchers/${voucherId}/post`, {
      method: 'POST',
    }),

  voidFinCashVoucher: (voucherId: number, payload: { reason: string }) =>
    boFetch<FinCashVoucher>(`/api/v1/backoffice/accounting/finance/vouchers/${voucherId}/void`, {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
};