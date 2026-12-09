import { Banknote, Briefcase, CreditCard, Landmark, QrCode, Smartphone } from 'lucide-react';
import type { PaymentMethodRow } from '../../../lib/backofficeApi';
import { formatCurrency } from '../../../lib/format';

export const POINT_VALUE_RP = 100;

export const FALLBACK_QRIS_RAW =
    (import.meta.env.VITE_DEFAULT_QRIS_RAW as string | undefined) ??
    '00020101021153033605802ID5910SYSPRO POS6007JAKARTA63040000';

export const FALLBACK_METHODS: PaymentMethodRow[] = [
    { pay_id: 1, pay_code: '01', pay_name: 'Cash', method_key: 'cash', lookup_id: 1, cash_payment: true, tax_status: 'Y', tax_type: 'E', is_need_bank: false, is_need_refno: false, requires_employee: false, service_fee: 0, is_active: true },
    { pay_id: 6, pay_code: '06', pay_name: 'QRIS', method_key: 'qris', lookup_id: 27, cash_payment: false, tax_status: 'Y', tax_type: 'E', is_need_bank: true, is_need_refno: false, requires_employee: false, service_fee: 0, is_active: true },
    { pay_id: 3, pay_code: '03', pay_name: 'Debit', method_key: 'debit_card', lookup_id: 3, cash_payment: false, tax_status: 'Y', tax_type: 'E', is_need_bank: true, is_need_refno: true, requires_employee: false, service_fee: 0, is_active: true },
    { pay_id: 2, pay_code: '02', pay_name: 'Credit', method_key: 'credit_card', lookup_id: 2, cash_payment: false, tax_status: 'Y', tax_type: 'E', is_need_bank: true, is_need_refno: true, requires_employee: false, service_fee: 0, is_active: true },
    { pay_id: 5, pay_code: '05', pay_name: 'Transfer', method_key: 'transfer', lookup_id: 5, cash_payment: false, tax_status: 'Y', tax_type: 'E', is_need_bank: true, is_need_refno: true, requires_employee: false, service_fee: 0, is_active: true },
    { pay_id: 4, pay_code: '04', pay_name: 'Deduksi', method_key: 'deduksi', lookup_id: 28, cash_payment: false, tax_status: 'Y', tax_type: 'E', is_need_bank: false, is_need_refno: false, requires_employee: true, service_fee: 0, is_active: true },
];

export interface SplitLeg {
    method: string;
    label: string;
    amount: number;
  bank_code?: string;
  nama_bank?: string;
}

export function getMethodIcon(methodKey: string) {
    switch (methodKey) {
        case 'cash':
            return Banknote;
        case 'qris':
            return QrCode;
        case 'debit_card':
        case 'credit_card':
            return CreditCard;
        case 'transfer':
            return Landmark;
        case 'deduksi':
            return Briefcase;
        case 'ewallet':
            return Smartphone;
        default:
            return Banknote;
    }
}

export function getMethodDisplayLabel(methodKey: string, fallbackName?: string): string {
    switch (methodKey) {
        case 'cash':
            return fallbackName || 'Tunai';
        case 'qris':
            return fallbackName || 'QRIS';
        case 'debit_card':
            return fallbackName || 'Debit';
        case 'credit_card':
            return fallbackName || 'Kredit';
        case 'transfer':
            return fallbackName || 'Transfer';
        case 'deduksi':
            return 'Deduksi (Potong Gaji)';
        case 'ewallet':
            return fallbackName || 'E-Wallet';
        default:
            return fallbackName || methodKey.toUpperCase();
    }
}

export function currentMonthStr(offsetMonths = 0): string {
    const d = new Date();
    d.setMonth(d.getMonth() + offsetMonths);
    const y = d.getFullYear();
    const m = String(d.getMonth() + 1).padStart(2, '0');
    return `${y}-${m}`;
}

// Pembulatan otomatis khusus porsi Tunai (sinkron 100% dengan backend applyCashRounding)
export function applyCashRoundingClient(
    rawCashDue: number,
    mode = 'DOWN',
    unit = 100,
): { rounded: number; diff: number } {
    const exact = Math.round(rawCashDue);
    const normalizedMode = (mode || 'DOWN').toUpperCase();
    if (exact <= 0 || normalizedMode === 'NONE' || normalizedMode === 'OFF' || unit <= 1 || exact < unit) {
        return { rounded: exact, diff: 0 };
    }
    let rounded = exact;
    switch (normalizedMode) {
        case 'UP':
        case 'CEIL':
            rounded = Math.ceil(exact / unit) * unit;
            break;
        case 'NEAREST':
        case 'ROUND':
            rounded = Math.round(exact / unit) * unit;
            break;
        default: // DOWN / FLOOR
            rounded = Math.floor(exact / unit) * unit;
            break;
    }
    if (rounded <= 0) {
        return { rounded: exact, diff: 0 };
    }
    return { rounded, diff: rounded - exact };
}

export function formatSignedCurrency(amount: number): string {
    if (amount > 0) return `+${formatCurrency(amount)}`;
    if (amount < 0) return `-${formatCurrency(Math.abs(amount))}`;
    return formatCurrency(0);
}