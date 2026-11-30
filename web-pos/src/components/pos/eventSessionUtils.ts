import type { POSEventOption } from '../../types/pos';

const CLOSED_EVENT_STATUSES = new Set(['closed', 'selesai', 'batal', 'cancelled', 'nonaktif']);

export type EventTimeStatus = 'LIVE' | 'UPCOMING' | 'ENDED_TODAY' | 'EXPIRED';

export function localTodayStr(): string {
    const d = new Date();
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

export function dateSlice(val?: string | null): string {
    return val ? val.slice(0, 10) : '';
}

export function isPosEventOngoing(ev: POSEventOption): boolean {
    const st = (ev.event_status || 'aktif').trim().toLowerCase();
    if (CLOSED_EVENT_STATUSES.has(st)) return false;
    const today = localTodayStr();
    const start = dateSlice(ev.event_start_date);
    const end = dateSlice(ev.event_end_date) || start;
    if (start && today < start) return false;
    if (end && today > end) return false;
    return true;
}

export function localNowHHMM(d: Date): string {
    return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
}

export function timeSlice(val?: string | null): string {
    return val ? val.slice(0, 5) : '';
}

export function formatEventTimeSlot(ev: POSEventOption): string {
    if (ev.is_all_day === false) {
        const start = timeSlice(ev.event_start_time);
        const end = timeSlice(ev.event_end_time);
        if (start && end) return `${start}–${end}`;
        if (start) return `Mulai ${start}`;
        if (end) return `s/d ${end}`;
    }
    return 'All Day';
}

export function getEventTimeStatus(ev: POSEventOption, nowHHMM: string): EventTimeStatus {
    if (!isPosEventOngoing(ev)) return 'EXPIRED';
    if (ev.is_all_day !== false) return 'LIVE';
    const start = timeSlice(ev.event_start_time);
    const end = timeSlice(ev.event_end_time);
    if (start && nowHHMM < start) return 'UPCOMING';
    if (end && nowHHMM > end) return 'ENDED_TODAY';
    return 'LIVE';
}

export function getPromoBadgeClass(badge: string): string {
    const upper = badge.trim().toUpperCase();
    if (upper.startsWith('EVENT')) {
        return 'bg-gradient-to-r from-amber-500 to-orange-600 text-slate-950';
    }
    if (upper.startsWith('MEMBER')) {
        return 'bg-gradient-to-r from-emerald-500 to-teal-600 text-white';
    }
    if (upper.startsWith('BUNDLE')) {
        return 'bg-gradient-to-r from-indigo-500 to-violet-600 text-white';
    }
    if (upper.startsWith('BOGO')) {
        return 'bg-gradient-to-r from-rose-500 to-pink-600 text-white';
    }
    return 'bg-gradient-to-r from-amber-500 to-orange-500 text-slate-950';
}