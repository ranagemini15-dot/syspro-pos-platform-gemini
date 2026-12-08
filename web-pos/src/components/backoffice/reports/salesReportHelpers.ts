import type { backofficeApi } from '../../../lib/backofficeApi';

export type TxRow = Awaited<ReturnType<typeof backofficeApi.listPenjualanPameran>>['items'][number];
export type DetailRow = Awaited<ReturnType<typeof backofficeApi.getPenjualanDetails>>['items'][number];

export type ReportTab = 'sales' | 'detail' | 'deduksi' | 'commissions' | 'fraud';

export type DrilldownState =
    | { kind: 'grand_total'; title: string; subtitle: string }
    | { kind: 'gross_profit'; title: string; subtitle: string }
    | { kind: 'discount'; title: string; subtitle: string }
    | { kind: 'transactions'; title: string; subtitle: string }
    | { kind: 'avg_basket'; title: string; subtitle: string }
    | {
        kind: 'payment';
        title: string;
        subtitle: string;
        paymentMethod: string;
        expectedTotal: number;
        expectedCount: number;
    }
    | { kind: 'daily'; title: string; subtitle: string; tanggal: string }
    | {
        kind: 'event';
        title: string;
        subtitle: string;
        kodeEvent: string;
        namaPic: string;
        expectedOmzet: number;
    }
    | {
        kind: 'product';
        title: string;
        subtitle: string;
        kodeProduk: string;
        namaProduk: string;
        imageUrl?: string | null;
        totalQty: number;
        totalSales: number;
    }
    | { kind: 'invoice_direct'; title: string; subtitle: string; kodePenjualan: string };

export const localDateStr = (d: Date) =>
    `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;

export const todayStr = () => localDateStr(new Date());

export const monthStartStr = () => {
    const d = new Date();
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-01`;
};

export function readStr(obj: unknown, key: string, fallback = ''): string {
    if (!obj || typeof obj !== 'object') return fallback;
    const val = (obj as Record<string, unknown>)[key];
    if (val === null || val === undefined) return fallback;
    return String(val);
}

export function readNum(obj: unknown, key: string, fallback = 0): number {
    if (!obj || typeof obj !== 'object') return fallback;
    const val = (obj as Record<string, unknown>)[key];
    const n = Number(val);
    return Number.isFinite(n) ? n : fallback;
}

export function matchesPaymentMethod(rowPaymentRaw: string, targetMethodRaw: string): boolean {
    const rowVal = rowPaymentRaw.trim().toLowerCase();
    const target = targetMethodRaw.trim().toLowerCase();
    if (!target) return true;
    if (rowVal === target || rowVal.includes(target) || target.includes(rowVal)) return true;

    const aliases: Record<string, string[]> = {
        cash: ['cash', 'tunai', 'kas'],
        qris: ['qris', 'qr'],
        transfer: ['transfer', 'bank', 'tf', 'va'],
        edc: ['edc', 'debit', 'kredit', 'credit', 'kartu', 'card'],
        debit: ['debit', 'edc', 'kartu'],
        deduksi: ['deduksi', 'potong gaji', 'payroll', 'karyawan'],
    };
    for (const group of Object.values(aliases)) {
        if (group.some((a) => target.includes(a)) && group.some((a) => rowVal.includes(a))) {
            return true;
        }
    }
    return false;
}