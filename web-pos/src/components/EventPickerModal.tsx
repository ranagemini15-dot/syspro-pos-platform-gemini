import { useEffect, useMemo, useState } from 'react';
import { CalendarDays, CheckCircle2, Clock, RefreshCw, Search, Sparkles, Tag, UserCheck, X } from 'lucide-react';
import { APIError, posApi } from '../lib/api';
import type { EventPICOption, POSEventOption } from '../types/pos';

interface EventPickerModalProps {
  events: POSEventOption[];
  pics: EventPICOption[];
  selectedEventCode: string;
  onSelectEvent: (ev: POSEventOption) => void;
  onRefreshEvents: () => void;
  onClose: () => void;
}

type EventTimeStatus = 'LIVE' | 'UPCOMING' | 'ENDED_TODAY';

function localNowHHMM(d: Date): string {
  return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
}

function timeSlice(val?: string | null): string {
  return val ? val.slice(0, 5) : '';
}

function formatEventTimeSlot(ev: POSEventOption): string {
  if (ev.is_all_day === false) {
    const start = timeSlice(ev.event_start_time);
    const end = timeSlice(ev.event_end_time);
    if (start && end) return `${start}–${end}`;
    if (start) return `Mulai ${start}`;
    if (end) return `s/d ${end}`;
  }
  return 'All Day';
}

function getEventTimeStatus(ev: POSEventOption, nowHHMM: string): EventTimeStatus {
  if (ev.is_all_day !== false) return 'LIVE';
  const start = timeSlice(ev.event_start_time);
  const end = timeSlice(ev.event_end_time);
  if (start && nowHHMM < start) return 'UPCOMING';
  if (end && nowHHMM > end) return 'ENDED_TODAY';
  return 'LIVE';
}

/**
 * Modern Event Picker Modal porting legacy frmEventBrowse.vb + "Cek Sesi Event":
 * - Displays active & ongoing events from public.t_event (with All Day / Time-Slot support)
 * - Highlights LIVE sessions at the top for multi-session daily events (e.g. Wisata Quran)
 * - Shows PIC Event (t_sales -> t_customer), Promo Event (t_event_promotion -> t_promotion), and Event Mitra
 * - One-click "Cek Sesi Event" triggers POST /api/v1/pos/events/check-session
 */
export function EventPickerModal({
  events,
  selectedEventCode,
  onSelectEvent,
  onRefreshEvents,
  onClose,
}: EventPickerModalProps) {
  const [query, setQuery] = useState('');
  const [onlyCurrent, setOnlyCurrent] = useState(false);
  const [onlyLive, setOnlyLive] = useState(false);
  const [nowClock, setNowClock] = useState(() => new Date());
  const [checkingSession, setCheckingSession] = useState(false);
  const [sessionMsg, setSessionMsg] = useState<string | null>(null);

  useEffect(() => {
    const onEsc = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onEsc);
    return () => window.removeEventListener('keydown', onEsc);
  }, [onClose]);

  useEffect(() => {
    const id = window.setInterval(() => setNowClock(new Date()), 30_000);
    return () => window.clearInterval(id);
  }, []);

  const todayISO = useMemo(() => {
    const d = nowClock;
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  }, [nowClock]);

  const currentHHMM = useMemo(() => localNowHHMM(nowClock), [nowClock]);

  const liveCount = useMemo(
    () =>
      events.filter((ev) => {
        const endDate = (ev.event_end_date || ev.event_start_date || '').slice(0, 10);
        if (endDate && endDate < todayISO) return false;
        return getEventTimeStatus(ev, currentHHMM) === 'LIVE';
      }).length,
    [events, todayISO, currentHHMM],
  );

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    const rank = (ev: POSEventOption) => {
      const st = getEventTimeStatus(ev, currentHHMM);
      if (st === 'LIVE') return ev.is_all_day === false ? 0 : 1;
      if (st === 'UPCOMING') return 2;
      return 3;
    };

    return events
      .filter((ev) => {
        const endDate = (ev.event_end_date || ev.event_start_date || '').slice(0, 10);
        if (endDate && endDate < todayISO) return false;
        if (onlyCurrent && !ev.is_current_event) return false;
        if (onlyLive && getEventTimeStatus(ev, currentHHMM) !== 'LIVE') return false;
        if (!q) return true;
        const slot = formatEventTimeSlot(ev).toLowerCase();
        return (
          ev.kode_event.toLowerCase().includes(q) ||
          ev.nama_event.toLowerCase().includes(q) ||
          (ev.pic_name ?? '').toLowerCase().includes(q) ||
          (ev.promotion_name ?? '').toLowerCase().includes(q) ||
          slot.includes(q)
        );
      })
      .sort((a, b) => {
        const diff = rank(a) - rank(b);
        if (diff !== 0) return diff;
        const tA = timeSlice(a.event_start_time) || '99:99';
        const tB = timeSlice(b.event_start_time) || '99:99';
        if (tA !== tB) return tA.localeCompare(tB);
        return b.event_id - a.event_id;
      });
  }, [events, query, onlyCurrent, onlyLive, todayISO, currentHHMM]);

  const handleCheckEventSession = async () => {
    setCheckingSession(true);
    setSessionMsg(null);
    try {
      const res = await posApi.checkEventSessions();
      setSessionMsg(
        res.activated_count > 0
          ? `${res.activated_count} sesi event baru berhasil diaktifkan.`
          : 'Semua sesi event yang terjadwal sudah aktif.',
      );
      onRefreshEvents();
    } catch (err) {
      setSessionMsg(err instanceof APIError ? err.message : 'Gagal memeriksa sesi event.');
    } finally {
      setCheckingSession(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-slate-950/70 backdrop-blur-sm flex items-center justify-center p-4">
      <div className="w-full max-w-3xl bg-white dark:bg-slate-900 rounded-2xl shadow-2xl border border-slate-200 dark:border-slate-800 overflow-hidden flex flex-col max-h-[85vh]">
        {/* Header */}
        <div className="px-5 py-4 bg-slate-900 dark:bg-slate-950 text-white flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <CalendarDays className="h-5 w-5 text-amber-400" />
            <div>
              <h2 className="font-bold text-base">Pilih Event Penjualan &amp; Sesi Jam</h2>
              <p className="text-[11px] text-slate-400">
                Event aktif <span className="font-mono text-amber-300">≥ {todayISO}</span> • Jam sekarang:{' '}
                <span className="font-mono text-emerald-300 font-bold">{currentHHMM} WIB</span>
              </p>
            </div>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={handleCheckEventSession}
              disabled={checkingSession}
              className="inline-flex items-center gap-1.5 rounded-xl bg-amber-500 hover:bg-amber-600 disabled:opacity-60 text-slate-950 font-bold text-xs px-3 py-1.5 transition"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${checkingSession ? 'animate-spin' : ''}`} />
              Cek Sesi Event
            </button>
            <button
              type="button"
              onClick={onClose}
              className="p-1.5 rounded-lg hover:bg-slate-800 text-slate-300"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>

        {/* Search & Filter Bar */}
        <div className="p-4 border-b border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950/60 space-y-2.5">
          <div className="flex flex-wrap items-center gap-2.5">
            <div className="relative flex-1 min-w-[220px]">
              <Search className="h-4 w-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                autoFocus
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Cari kode event, nama event, jam sesi (mis. 13:00), PIC, atau promo..."
                className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 pl-10 pr-4 py-2 text-sm text-slate-900 dark:text-white focus:border-amber-500 focus:ring-2 focus:ring-amber-200 dark:focus:ring-amber-900 outline-none"
              />
            </div>
            <label className="inline-flex items-center gap-1.5 text-xs font-semibold text-emerald-700 dark:text-emerald-300 cursor-pointer select-none px-2">
              <input
                type="checkbox"
                checked={onlyLive}
                onChange={(e) => setOnlyLive(e.target.checked)}
                className="rounded border-slate-300 text-emerald-600"
              />
              LIVE Sekarang ({liveCount})
            </label>
            <label className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-700 dark:text-slate-300 cursor-pointer select-none px-2">
              <input
                type="checkbox"
                checked={onlyCurrent}
                onChange={(e) => setOnlyCurrent(e.target.checked)}
                className="rounded border-slate-300 text-amber-600"
              />
              Quick Bar ({events.filter((e) => e.is_current_event).length})
            </label>
          </div>
          {sessionMsg && (
            <div className="rounded-lg bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800 px-3 py-1.5 text-xs text-emerald-700 dark:text-emerald-300 font-medium">
              {sessionMsg}
            </div>
          )}
        </div>

        {/* Event List */}
        <div className="overflow-y-auto flex-1 divide-y divide-slate-100 dark:divide-slate-800">
          {filtered.length === 0 ? (
            <div className="p-10 text-center text-sm text-slate-400">
              Tidak ada event ditemukan. Coba matikan filter atau klik &quot;Cek Sesi Event&quot;.
            </div>
          ) : (
            filtered.map((ev) => {
              const isSelected = ev.kode_event.toLowerCase() === selectedEventCode.toLowerCase();
              const timeStatus = getEventTimeStatus(ev, currentHHMM);
              const slot = formatEventTimeSlot(ev);
              const isTimed = ev.is_all_day === false;

              return (
                <button
                  key={`${ev.event_id}-${ev.promotion_id ?? 0}`}
                  type="button"
                  onClick={() => {
                    onSelectEvent(ev);
                    onClose();
                  }}
                  className={`w-full px-5 py-3.5 text-left transition flex items-start justify-between gap-4 ${isSelected
                      ? 'bg-amber-50/80 dark:bg-amber-950/30'
                      : 'hover:bg-slate-50 dark:hover:bg-slate-800/60'
                    }`}
                >
                  <div className="min-w-0 space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-mono text-xs font-bold text-amber-700 dark:text-amber-400">
                        {ev.kode_event}
                      </span>
                      <span className="font-bold text-sm text-slate-900 dark:text-white">
                        {ev.nama_event}
                      </span>

                      {timeStatus === 'LIVE' ? (
                        <span className="inline-flex items-center gap-1 text-[10px] font-extrabold px-2 py-0.5 rounded-full bg-emerald-100 dark:bg-emerald-950 text-emerald-700 dark:text-emerald-300">
                          <span className="h-1.5 w-1.5 rounded-full bg-emerald-500 animate-pulse" />
                          LIVE
                        </span>
                      ) : timeStatus === 'UPCOMING' ? (
                        <span className="inline-flex items-center gap-1 text-[10px] font-bold px-2 py-0.5 rounded-full bg-sky-100 dark:bg-sky-950 text-sky-700 dark:text-sky-300">
                          Akan Mulai
                        </span>
                      ) : (
                        <span className="inline-flex items-center gap-1 text-[10px] font-bold px-2 py-0.5 rounded-full bg-slate-200 dark:bg-slate-800 text-slate-600 dark:text-slate-400">
                          Sesi Lewat
                        </span>
                      )}

                      {isSelected && (
                        <span className="inline-flex items-center gap-1 text-[10px] font-bold px-2 py-0.5 rounded-full bg-amber-500 text-slate-950">
                          <CheckCircle2 className="w-3 h-3" /> Terpilih
                        </span>
                      )}
                    </div>

                    <div className="flex flex-wrap items-center gap-3 text-xs text-slate-500 dark:text-slate-400">
                      <span className="inline-flex items-center gap-1">
                        <UserCheck className="w-3.5 h-3.5 text-indigo-500" />
                        PIC:{' '}
                        <strong className="text-slate-700 dark:text-slate-200">
                          {ev.pic_name || 'Belum diatur'}
                        </strong>
                        {ev.event_sls_comm_prctg != null && ev.event_sls_comm_prctg > 0 && (
                          <span className="text-[10px] font-mono text-indigo-600 dark:text-indigo-400">
                            ({ev.event_sls_comm_prctg}%)
                          </span>
                        )}
                      </span>
                      {ev.promotion_name && (
                        <span className="inline-flex items-center gap-1 text-emerald-700 dark:text-emerald-400 font-semibold">
                          <Sparkles className="w-3.5 h-3.5" />
                          Promo: {ev.promotion_name}
                        </span>
                      )}
                      {ev.cust_name && (
                        <span className="inline-flex items-center gap-1 text-slate-600 dark:text-slate-300">
                          <Tag className="w-3.5 h-3.5 text-slate-400" />
                          Mitra: {ev.cust_name}
                        </span>
                      )}
                    </div>
                  </div>

                  <div className="text-right shrink-0 text-[11px] font-mono text-slate-500 dark:text-slate-400 space-y-1">
                    <div>
                      {ev.event_start_date || '-'}
                      {ev.event_end_date && ev.event_end_date !== ev.event_start_date ? ` s/d ${ev.event_end_date}` : ''}
                    </div>
                    <div>
                      <span
                        className={`inline-flex items-center gap-1 px-2 py-0.5 rounded font-sans text-[10px] font-bold ${isTimed
                            ? timeStatus === 'LIVE'
                              ? 'bg-emerald-100 dark:bg-emerald-950 text-emerald-700 dark:text-emerald-300'
                              : timeStatus === 'UPCOMING'
                                ? 'bg-sky-100 dark:bg-sky-950 text-sky-700 dark:text-sky-300'
                                : 'bg-slate-200 dark:bg-slate-800 text-slate-500'
                            : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300'
                          }`}
                      >
                        <Clock className="h-2.5 w-2.5" />
                        {slot}
                      </span>
                    </div>
                  </div>
                </button>
              );
            })
          )}
        </div>
      </div>
    </div>
  );
}