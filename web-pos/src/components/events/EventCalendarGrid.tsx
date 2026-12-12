import { getAppTodayIso } from '../../lib/regional';
import { useMemo } from 'react';
import { CalendarClock, CalendarOff, ChevronLeft, ChevronRight, Globe2, Hourglass, Lock, Plus, Tag } from 'lucide-react';
import type {
  EventBlackoutDate,
  EventCalendarItem,
  PromoCalendarItem,
} from '../../lib/backoffice/eventCalendarApi';
import { formatMonthLabel } from './PublicWisataQuranCalendar';

const WEEKDAYS = ['Sen', 'Sel', 'Rab', 'Kam', 'Jum', 'Sab', 'Min'];
const JS_DAY_CODES = ['SUN', 'MON', 'TUE', 'WED', 'THU', 'FRI', 'SAT'];

export const EVENT_CATEGORY_OPTIONS: Array<{
  value: 'WISATA_QURAN' | 'KUNJUNGAN' | 'PAMERAN' | 'BAZAAR' | 'LAINNYA';
  label: string;
  shortLabel: string;
  codePrefix: string;
  defaultAllDay: boolean;
  isVisit: boolean;
  hint: string;
}> = [
  {
    value: 'PAMERAN',
    label: 'Pameran / Expo',
    shortLabel: 'Pameran',
    codePrefix: 'PMR',
    defaultAllDay: true,
    isVisit: false,
    hint: 'Multi-hari / expo luar atau dalam kota, fokus promo & komisi PIC.',
  },
  {
    value: 'BAZAAR',
    label: 'Bazaar / Pop-Up Booth',
    shortLabel: 'Bazaar',
    codePrefix: 'BZR',
    defaultAllDay: true,
    isVisit: false,
    hint: 'Stand bazaar sekolah, masjid, atau komunitas.',
  },
  {
    value: 'WISATA_QURAN',
    label: 'Kunjungan Wisata Quran',
    shortLabel: 'Wisata Quran',
    codePrefix: 'WQ',
    defaultAllDay: false,
    isVisit: true,
    hint: 'Reservasi rombongan dari LP Publik (/wisata-quran) atau input SPV.',
  },
  {
    value: 'KUNJUNGAN',
    label: 'Kunjungan Umum / Dinas / VIP',
    shortLabel: 'Kunjungan',
    codePrefix: 'KNJ',
    defaultAllDay: false,
    isVisit: true,
    hint: 'Tamu dinas, mitra, studi banding, atau rombongan khusus.',
  },
  {
    value: 'LAINNYA',
    label: 'Event Internal / Lainnya',
    shortLabel: 'Lainnya',
    codePrefix: 'EVT',
    defaultAllDay: true,
    isVisit: false,
    hint: 'Acara tematik, kajian, atau kampanye khusus lainnya.',
  },
];

export function isVisitEventCategory(cat?: string | null): boolean {
  const c = (cat ?? '').toUpperCase();
  return c === 'WISATA_QURAN' || c === 'KUNJUNGAN';
}

export function categoryBadgeStyle(cat?: string | null): { label: string; cls: string } {
  switch ((cat ?? '').toUpperCase()) {
    case 'WISATA_QURAN':
      return {
        label: 'Wisata Quran',
        cls: 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300 border-emerald-200 dark:border-emerald-800',
      };
    case 'PAMERAN':
      return {
        label: 'Pameran',
        cls: 'bg-amber-100 text-amber-800 dark:bg-amber-950 dark:text-amber-300 border-amber-200 dark:border-amber-800',
      };
    case 'BAZAAR':
      return {
        label: 'Bazaar',
        cls: 'bg-purple-100 text-purple-800 dark:bg-purple-950 dark:text-purple-300 border-purple-200 dark:border-purple-800',
      };
    case 'KUNJUNGAN':
      return {
        label: 'Kunjungan',
        cls: 'bg-sky-100 text-sky-800 dark:bg-sky-950 dark:text-sky-300 border-sky-200 dark:border-sky-800',
      };
    default:
      return {
        label: 'Event Lainnya',
        cls: 'bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-300 border-slate-200 dark:border-slate-700',
      };
  }
}

function shiftMonth(monthYYYYMM: string, delta: number): string {
  const [y, m] = monthYYYYMM.split('-').map(Number);
  const d = new Date(Date.UTC(y, m - 1 + delta, 1));
  return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, '0')}`;
}

interface EventCalendarGridProps {
  month: string;
  events: EventCalendarItem[];
  promos?: PromoCalendarItem[];
  showPromos?: boolean;
  blackouts?: EventBlackoutDate[];
  showBlackouts?: boolean;
  onChangeMonth: (nextMonth: string) => void;
  onSelectEvent: (ev: EventCalendarItem) => void;
  onCreateOnDate: (dateStr: string) => void;
}

export function EventCalendarGrid({
  month,
  events,
  promos = [],
  showPromos = true,
  blackouts = [],
  showBlackouts = true,
  onChangeMonth,
  onSelectEvent,
  onCreateOnDate,
}: EventCalendarGridProps) {
  const { daysInMonth, leadingBlanks, todayStr } = useMemo(() => {
    const [y, m] = month.split('-').map(Number);
    const totalDays = new Date(Date.UTC(y, m, 0)).getUTCDate();
    const first = new Date(Date.UTC(y, m - 1, 1));
    const jsDay = first.getUTCDay();
    const blanks = jsDay === 0 ? 6 : jsDay - 1;
    const list: string[] = [];
    for (let d = 1; d <= totalDays; d++) {
      list.push(`${y}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`);
    }
    let today = '';
    try {
      today = new Intl.DateTimeFormat('en-CA', {
        timeZone: 'Asia/Jakarta',
        year: 'numeric',
        month: '2-digit',
        day: '2-digit',
      }).format(new Date());
    } catch {
      today = getAppTodayIso();
    }
    return { daysInMonth: list, leadingBlanks: blanks, todayStr: today };
  }, [month]);

  const eventsByDate = useMemo(() => {
    const map = new Map<string, EventCalendarItem[]>();
    for (const ev of events) {
      if (!ev.event_start_date) continue;
      const start = ev.event_start_date;
      const end = ev.event_end_date && ev.event_end_date >= start ? ev.event_end_date : start;
      for (const dateStr of daysInMonth) {
        if (dateStr >= start && dateStr <= end) {
          const arr = map.get(dateStr) ?? [];
          arr.push(ev);
          map.set(dateStr, arr);
        }
      }
    }
    return map;
  }, [events, daysInMonth]);

  const promosByDate = useMemo(() => {
    const map = new Map<string, PromoCalendarItem[]>();
    if (!showPromos || promos.length === 0) return map;
    for (const dateStr of daysInMonth) {
      const d = new Date(`${dateStr}T00:00:00Z`);
      const dayCode = JS_DAY_CODES[d.getUTCDay()];
      const list: PromoCalendarItem[] = [];
      for (const p of promos) {
        if (!p.is_active) continue;
        if (p.start_date && p.start_date > dateStr) continue;
        if (p.end_date && p.end_date < dateStr) continue;
        if (p.active_days && p.active_days.length > 0 && !p.active_days.includes(dayCode)) continue;
        list.push(p);
      }
      if (list.length > 0) map.set(dateStr, list);
    }
    return map;
  }, [promos, showPromos, daysInMonth]);

  const blackoutsByDate = useMemo(() => {
    const map = new Map<string, EventBlackoutDate[]>();
    if (!showBlackouts || blackouts.length === 0) return map;
    for (const b of blackouts) {
      const arr = map.get(b.blackout_date) ?? [];
      arr.push(b);
      map.set(b.blackout_date, arr);
    }
    return map;
  }, [blackouts, showBlackouts]);

  return (
    <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 shadow-sm overflow-hidden">
      <div className="px-4 py-3 bg-slate-50 dark:bg-slate-950 border-b border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => onChangeMonth(shiftMonth(month, -1))}
            className="p-1.5 rounded-lg border border-slate-300 dark:border-slate-700 hover:bg-white dark:hover:bg-slate-800"
          >
            <ChevronLeft className="h-4 w-4" />
          </button>
          <span className="font-extrabold text-sm text-slate-900 dark:text-white min-w-[140px] text-center">
            {formatMonthLabel(month)}
          </span>
          <button
            type="button"
            onClick={() => onChangeMonth(shiftMonth(month, 1))}
            className="p-1.5 rounded-lg border border-slate-300 dark:border-slate-700 hover:bg-white dark:hover:bg-slate-800"
          >
            <ChevronRight className="h-4 w-4" />
          </button>
        </div>

        <div className="flex flex-wrap items-center gap-2.5 text-[11px] font-semibold">
          <span className="inline-flex items-center gap-1">
            <span className="h-2.5 w-2.5 rounded-full bg-emerald-500" /> Wisata Quran
          </span>
          <span className="inline-flex items-center gap-1">
            <span className="h-2.5 w-2.5 rounded-full bg-sky-500" /> Kunjungan
          </span>
          <span className="inline-flex items-center gap-1">
            <span className="h-2.5 w-2.5 rounded-full bg-purple-500" /> Bazaar
          </span>
          <span className="inline-flex items-center gap-1 text-amber-700 dark:text-amber-400">
            <Hourglass className="h-3 w-3" /> Sedang Dikonfirmasi
          </span>
          <span className="inline-flex items-center gap-1 text-emerald-700 dark:text-emerald-400">
            <Lock className="h-3 w-3" /> Terkunci (SPV)
          </span>
          {showPromos && (
            <span className="inline-flex items-center gap-1 text-orange-600 dark:text-orange-400">
              <Tag className="h-3 w-3" /> Promo Aktif
            </span>
          )}
          {showBlackouts && (
            <span className="inline-flex items-center gap-1 text-rose-600 dark:text-rose-400">
              <CalendarOff className="h-3 w-3" /> Tutup/Blackout
            </span>
          )}
        </div>
      </div>

      <div className="overflow-x-auto">
        <div className="min-w-[780px]">
          <div className="grid grid-cols-7 border-b border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-900/80 text-[11px] font-bold uppercase text-slate-500 text-center">
            {WEEKDAYS.map((w) => (
              <div key={w} className="py-2 border-r last:border-r-0 border-slate-200 dark:border-slate-800">
                {w}
              </div>
            ))}
          </div>

          <div className="grid grid-cols-7">
            {Array.from({ length: leadingBlanks }).map((_, i) => (
              <div
                key={`pad-${i}`}
                className="min-h-[112px] bg-slate-50/40 dark:bg-slate-950/30 border-r border-b border-slate-100 dark:border-slate-800/70"
              />
            ))}

            {daysInMonth.map((dateStr) => {
              const dayEvents = eventsByDate.get(dateStr) ?? [];
              const dayPromos = promosByDate.get(dateStr) ?? [];
              const dayBlackouts = blackoutsByDate.get(dateStr) ?? [];
              const dayNum = Number(dateStr.slice(8, 10));
              const isToday = dateStr === todayStr;

              return (
                <div
                  key={dateStr}
                  className={`min-h-[118px] p-1.5 border-r border-b border-slate-100 dark:border-slate-800/80 flex flex-col gap-1 group ${
                    dayBlackouts.some((b) => !b.slot_code)
                      ? 'bg-rose-50/50 dark:bg-rose-950/15'
                      : isToday
                        ? 'bg-indigo-50/40 dark:bg-indigo-950/20'
                        : ''
                  }`}
                >
                  <div className="flex items-center justify-between">
                    <span
                      className={`text-xs font-extrabold px-1.5 py-0.5 rounded-md ${
                        isToday
                          ? 'bg-indigo-600 text-white'
                          : 'text-slate-700 dark:text-slate-300'
                      }`}
                    >
                      {dayNum}
                    </span>
                    <button
                      type="button"
                      onClick={() => onCreateOnDate(dateStr)}
                      title={`Tambah event tanggal ${dateStr}`}
                      className="opacity-0 group-hover:opacity-100 p-0.5 rounded hover:bg-indigo-100 dark:hover:bg-indigo-900 text-indigo-600 dark:text-indigo-400 transition"
                    >
                      <Plus className="h-3.5 w-3.5" />
                    </button>
                  </div>

                  <div className="space-y-1 overflow-y-auto max-h-[135px]">
                    {dayBlackouts.map((b) => (
                      <div
                        key={`blk-${b.blackout_id}`}
                        title={`Tutup: ${b.reason}`}
                        className="rounded-md bg-rose-100 dark:bg-rose-950/70 border border-rose-300 dark:border-rose-800 px-1.5 py-0.5 text-[9px] font-bold text-rose-800 dark:text-rose-200 flex items-center gap-1 truncate"
                      >
                        <CalendarOff className="h-2.5 w-2.5 shrink-0" />
                        <span className="truncate">
                          {b.slot_code ? `${b.slot_code}: ` : 'TUTUP: '}
                          {b.reason}
                        </span>
                      </div>
                    ))}
                    {dayPromos.slice(0, 2).map((pr) => (
                      <div
                        key={`prm-${pr.promotion_id}`}
                        title={`${pr.promotion_name} (${pr.benefit_summary})${pr.is_public_published ? ' · LP Publik' : ' · Internal'}`}
                        className={`rounded-md border px-1.5 py-0.5 text-[9px] font-bold flex items-center justify-between gap-1 truncate ${
                          pr.is_public_published
                            ? 'bg-orange-50 dark:bg-orange-950/40 border-orange-300 dark:border-orange-800 text-orange-800 dark:text-orange-200'
                            : 'bg-slate-100 dark:bg-slate-800 border-slate-300 dark:border-slate-700 text-slate-600 dark:text-slate-300'
                        }`}
                      >
                        <span className="truncate inline-flex items-center gap-1">
                          <Tag className="h-2.5 w-2.5 shrink-0" />
                          {pr.public_badge || pr.promotion_name}
                        </span>
                        {pr.is_public_published && <Globe2 className="h-2.5 w-2.5 shrink-0 text-teal-600" />}
                      </div>
                    ))}
                    {dayPromos.length > 2 && (
                      <div className="text-[9px] font-bold text-orange-600 dark:text-orange-400 px-1">
                        +{dayPromos.length - 2} promo lagi
                      </div>
                    )}
                    {dayEvents.map((ev) => {
                      const isPending = ev.approval_status === 'PENDING_CONFIRMATION';
                      const isRejected = ev.approval_status === 'REJECTED' || ev.approval_status === 'CANCELLED';
                      const catStyle = categoryBadgeStyle(ev.event_category);

                      return (
                        <button
                          key={ev.event_id}
                          type="button"
                          onClick={() => onSelectEvent(ev)}
                          className={`w-full text-left rounded-lg border px-1.5 py-1 text-[10px] leading-tight transition hover:brightness-95 ${
                            isPending
                              ? 'bg-amber-50 dark:bg-amber-950/50 border-amber-300 dark:border-amber-700 text-amber-950 dark:text-amber-200'
                              : isRejected
                                ? 'bg-rose-50/70 dark:bg-rose-950/30 border-rose-200 dark:border-rose-800 text-rose-700 dark:text-rose-300 line-through opacity-65'
                                : catStyle.cls
                          }`}
                        >
                          <div className="flex items-center justify-between gap-1 font-bold">
                            <span className="truncate">
                              {ev.event_start_time ? `${ev.event_start_time} ` : ''}
                              {ev.visitor_org_name || ev.nama_event}
                            </span>
                            {isPending ? (
                              <Hourglass className="h-2.5 w-2.5 shrink-0 text-amber-600" />
                            ) : !isRejected && ev.event_category === 'WISATA_QURAN' ? (
                              <Lock className="h-2.5 w-2.5 shrink-0 text-emerald-700 dark:text-emerald-300" />
                            ) : null}
                          </div>
                          <div className="text-[9px] opacity-80 truncate flex items-center gap-1">
                            {ev.booking_tier === 'VIP' && (
                              <span className="px-1 rounded bg-amber-400 text-slate-950 text-[8px] font-black">
                                VIP
                              </span>
                            )}
                            <span>
                              {ev.slot_code || catStyle.label}
                              {ev.visitor_count > 0 ? ` • ${ev.visitor_count} org` : ''}
                            </span>
                            {ev.reschedule_request_status === 'REQUESTED' && (
                              <span className="inline-flex items-center gap-0.5 px-1 rounded bg-amber-500 text-white text-[8px] font-black">
                                <CalendarClock className="h-2 w-2" /> Resch
                              </span>
                            )}
                          </div>
                        </button>
                      );
                    })}
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      </div>
    </div>
  );
}
