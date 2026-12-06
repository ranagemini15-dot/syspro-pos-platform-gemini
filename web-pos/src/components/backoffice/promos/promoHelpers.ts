import type { DiscountRuleItem, EventItem } from '../../../lib/backofficeApi';

export type TabKey = 'promos' | 'programs' | 'events' | 'pics' | 'vouchers' | 'simulator' | 'analytics';

export interface ExtendedPICOption {
    sales_id: number;
    customer_id: number;
    kode_customer: string;
    nama_pic: string;
    pic_type?: string;
    default_commission_pct?: number;
    assigned_area?: string | null;
    organization_name?: string | null;
    payout_method?: string;
    phone?: string | null;
}

export const ALL_DAYS = [
    { code: 'MON', label: 'Sen' },
    { code: 'TUE', label: 'Sel' },
    { code: 'WED', label: 'Rab' },
    { code: 'THU', label: 'Kam' },
    { code: 'FRI', label: 'Jum' },
    { code: 'SAT', label: 'Sab' },
    { code: 'SUN', label: 'Min' },
] as const;

export const ALL_DAY_CODES = ALL_DAYS.map((d) => d.code);

export const EVENT_TIME_PRESETS = [
    { label: 'Sesi 1 (10:00–13:00)', start: '10:00', end: '13:00' },
    { label: 'Sesi 2 (13:00–15:00)', start: '13:00', end: '15:00' },
    { label: 'Sesi 3 (15:00–17:00)', start: '15:00', end: '17:00' },
] as const;

export function todayStr(): string {
    const d = new Date();
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

export function dateOnly(val?: string | null): string {
    if (!val) return '';
    return val.slice(0, 10);
}

export function timeHHMM(val?: string | null): string {
    if (!val) return '';
    return val.slice(0, 5);
}

const CLOSED_EVENT_STATUSES = new Set(['closed', 'selesai', 'batal', 'cancelled', 'nonaktif']);

export function isEventOngoing(ev: EventItem): boolean {
    if (ev.is_active === false) return false;
    if (typeof ev.is_ongoing === 'boolean') return ev.is_ongoing;
    if (ev.event_closed_at) return false;
    const st = (ev.event_status || 'aktif').trim().toLowerCase();
    if (CLOSED_EVENT_STATUSES.has(st)) return false;
    const endDate = dateOnly(ev.event_end_date) || dateOnly(ev.event_start_date);
    if (!endDate) return Boolean(ev.is_current_event);
    return endDate >= todayStr();
}

export function formatRuleValue(r: DiscountRuleItem): string {
    switch ((r.discount_type || '').toLowerCase()) {
        case 'percentage':
        case 'bulk_discount':
            return `${r.discount_value}%`;
        case 'fixed':
            return `Rp ${Number(r.discount_value || 0).toLocaleString('id-ID')}`;
        case 'buy_x_get_y':
            return `Beli ${r.min_quantity || r.discount_value || 1} Gratis ${r.secondary_discount_value || 1}`;
        default:
            return String(r.discount_value);
    }
}