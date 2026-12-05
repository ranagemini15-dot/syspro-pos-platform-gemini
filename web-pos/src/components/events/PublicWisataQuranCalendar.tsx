import { useMemo } from 'react';
import {
  Bus,
  Calendar,
  CalendarOff,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Clock,
  Crown,
  Hourglass,
  Lock,
  Sparkles,
  Tag,
} from 'lucide-react';
import type { PublicCalendarDay, PublicCalendarSlotStatus } from '../../lib/backoffice/eventCalendarApi';

const DAY_NAMES_ID: Record<string, string> = {
  MON: 'Senin',
  TUE: 'Selasa',
  WED: 'Rabu',
  THU: 'Kamis',
  FRI: 'Jumat',
  SAT: 'Sabtu',
  SUN: 'Minggu',
};

function formatOpDaysID(days?: string[]): string {
  const order = ['MON', 'TUE', 'WED', 'THU', 'FRI', 'SAT', 'SUN'];
  const list = days && days.length > 0 ? days : ['WED', 'THU'];
  return order.filter((c) => list.includes(c)).map((c) => DAY_NAMES_ID[c]).join(', ');
}

const WEEKDAYS = ['Sen', 'Sel', 'Rab', 'Kam', 'Jum', 'Sab', 'Min'];
const MONTH_NAMES = [
  'Januari',
  'Februari',
  'Maret',
  'April',
  'Mei',
  'Juni',
  'Juli',
  'Agustus',
  'September',
  'Oktober',
  'November',
  'Desember',
];

export function formatMonthLabel(monthYYYYMM: string): string {
  const [yStr, mStr] = monthYYYYMM.split('-');
  const y = Number(yStr);
  const m = Number(mStr);
  if (!y || !m || m < 1 || m > 12) return monthYYYYMM;
  return `${MONTH_NAMES[m - 1]} ${y}`;
}

export function formatIndonesianDate(dateStr: string): string {
  const d = new Date(`${dateStr}T00:00:00+07:00`);
  if (Number.isNaN(d.getTime())) return dateStr;
  return new Intl.DateTimeFormat('id-ID', {
    timeZone: 'Asia/Jakarta',
    weekday: 'long',
    day: 'numeric',
    month: 'long',
    year: 'numeric',
  }).format(d);
}

interface PublicWisataQuranCalendarProps {
  month: string;
  todayWIB: string;
  minLeadDays?: number;
  maxBusParking?: number;
  operationalDays?: string[];
  allowVIPBooking?: boolean;
  vipDescription?: string;
  nextAvailableDate?: string;
  days: PublicCalendarDay[];
  selectedDate: string;
  selectedSlotCode: string;
  isLoading: boolean;
  onChangeMonth: (nextMonth: string) => void;
  onSelectDate: (date: string) => void;
  onSelectSlot: (date: string, slot: PublicCalendarSlotStatus) => void;
  onSelectVIP?: (date: string) => void;
}

function shiftMonth(monthYYYYMM: string, delta: number): string {
  const [y, m] = monthYYYYMM.split('-').map(Number);
  const d = new Date(Date.UTC(y, m - 1 + delta, 1));
  return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, '0')}`;
}

export function PublicWisataQuranCalendar({
  month,
  todayWIB,
  minLeadDays = 0,
  maxBusParking = 3,
  operationalDays,
  allowVIPBooking = true,
  vipDescription,
  nextAvailableDate,
  days,
  selectedDate,
  selectedSlotCode,
  isLoading,
  onChangeMonth,
  onSelectDate,
  onSelectSlot,
  onSelectVIP,
}: PublicWisataQuranCalendarProps) {
  const leadingBlanks = useMemo(() => {
    if (days.length === 0) return 0;
    const first = new Date(`${days[0].date}T00:00:00+07:00`);
    const jsDay = first.getDay(); // 0=Sun..6=Sat
    return jsDay === 0 ? 6 : jsDay - 1; // Monday=0..Sunday=6
  }, [days]);

  const activeDay = useMemo(
    () => days.find((d) => d.date === selectedDate) ?? days.find((d) => d.date >= todayWIB) ?? days[0],
    [days, selectedDate, todayWIB],
  );

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
      {/* Monthly Grid */}
      <div className="lg:col-span-7 rounded-2xl border border-emerald-200/80 bg-white shadow-sm overflow-hidden">
        <div className="px-4 py-3.5 bg-gradient-to-r from-emerald-800 to-teal-700 text-white flex items-center justify-between">
          <button
            type="button"
            onClick={() => onChangeMonth(shiftMonth(month, -1))}
            className="p-1.5 rounded-lg hover:bg-white/15 transition"
            aria-label="Bulan sebelumnya"
          >
            <ChevronLeft className="h-4 w-4" />
          </button>
          <div className="text-center">
            <div className="text-sm font-extrabold tracking-wide flex items-center justify-center gap-1.5">
              <Calendar className="h-4 w-4 text-emerald-200" />
              {formatMonthLabel(month)}
            </div>
            <div className="text-[11px] text-emerald-100/90">
              Reguler buka: <strong>{formatOpDaysID(operationalDays)}</strong>
              {allowVIPBooking ? ' • Hari lain tersedia via Reservasi VIP' : ''}
            </div>
          </div>
          <button
            type="button"
            onClick={() => onChangeMonth(shiftMonth(month, 1))}
            className="p-1.5 rounded-lg hover:bg-white/15 transition"
            aria-label="Bulan berikutnya"
          >
            <ChevronRight className="h-4 w-4" />
          </button>
        </div>

        {/* Legend */}
        <div className="px-4 py-2.5 bg-emerald-50/70 border-b border-emerald-100 flex flex-wrap items-center justify-between gap-2 text-[11px] font-semibold text-slate-700">
          <div className="flex flex-wrap items-center gap-3">
            <span className="inline-flex items-center gap-1.5">
              <span className="h-2.5 w-2.5 rounded-full bg-emerald-500" /> Tersedia
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="h-2.5 w-2.5 rounded-full bg-amber-400" /> Sedang Dikonfirmasi
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="h-2.5 w-2.5 rounded-full bg-rose-500" /> Terkunci
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="h-2.5 w-2.5 rounded-full bg-slate-400" /> Tutup
            </span>
            <span className="inline-flex items-center gap-1 text-orange-700">
              <Sparkles className="h-3 w-3 text-orange-500" /> Ada Promo
            </span>
          </div>
          {nextAvailableDate && (
            <button
              type="button"
              onClick={() => onSelectDate(nextAvailableDate)}
              className="rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white px-2.5 py-1 text-[10px] font-extrabold shadow-xs"
            >
              Slot Tersedia Terdekat →
            </button>
          )}
        </div>

        <div className="p-3 sm:p-4">
          <div className="grid grid-cols-7 gap-1 mb-1.5 text-center text-[11px] font-bold uppercase text-slate-400">
            {WEEKDAYS.map((w) => (
              <div key={w} className="py-1">
                {w}
              </div>
            ))}
          </div>

          {isLoading ? (
            <div className="py-16 text-center text-xs text-slate-400">Memuat kalender Wisata Quran...</div>
          ) : (
            <div className="grid grid-cols-7 gap-1.5">
              {Array.from({ length: leadingBlanks }).map((_, idx) => (
                <div key={`blank-${idx}`} className="h-16 sm:h-20 rounded-xl bg-slate-50/50" />
              ))}
              {days.map((day) => {
                const isPast = day.date < todayWIB;
                const isToday = day.date === todayWIB;
                const isSelected = activeDay?.date === day.date;
                const dayNum = Number(day.date.slice(8, 10));
                const isBlackoutDay = Boolean(day.is_blackout_day) || (day.slots.length > 0 && day.slots.every((s) => s.status === 'BLACKOUT'));
                const isNonOpDay = !isBlackoutDay && day.is_operational_day === false;
                const allLocked = !isBlackoutDay && !isNonOpDay && day.slots.length > 0 && day.slots.every((s) => s.status === 'LOCKED');
                const hasPromo = (day.promo_badges?.length ?? 0) > 0;

                return (
                  <button
                    key={day.date}
                    type="button"
                    disabled={isPast}
                    onClick={() => onSelectDate(day.date)}
                    className={`h-16 sm:h-20 rounded-xl border p-1.5 text-left flex flex-col justify-between transition ${
                      isPast
                        ? 'bg-slate-50 border-slate-100 text-slate-300 cursor-not-allowed'
                        : isSelected
                          ? 'bg-emerald-50 border-emerald-600 ring-2 ring-emerald-500/30 shadow-sm'
                          : isBlackoutDay
                            ? 'bg-slate-100/80 border-slate-200 text-slate-400'
                            : isNonOpDay
                              ? 'bg-slate-50/90 border-slate-200/80 hover:border-amber-400 hover:bg-amber-50/30'
                              : allLocked
                                ? 'bg-rose-50/40 border-rose-200/80 hover:border-rose-300'
                                : 'bg-white border-slate-200 hover:border-emerald-400 hover:bg-emerald-50/30'
                    }`}
                  >
                    <div className="flex items-center justify-between w-full">
                      <span
                        className={`text-xs font-extrabold ${
                          isToday
                            ? 'px-1.5 py-0.5 rounded-md bg-emerald-600 text-white'
                            : isPast || isBlackoutDay
                              ? 'text-slate-400'
                              : isNonOpDay
                                ? 'text-slate-500'
                                : 'text-slate-800'
                        }`}
                      >
                        {dayNum}
                      </span>
                      <div className="flex items-center gap-0.5">
                        {!isPast && hasPromo && !isNonOpDay && (
                          <span title={`Promo aktif: ${day.promo_badges?.join(', ')}`}>
                            <Sparkles className="h-3 w-3 text-orange-500" />
                          </span>
                        )}
                        {isBlackoutDay && !isPast && <CalendarOff className="h-3 w-3 text-slate-400" />}
                        {allLocked && !isPast && <Lock className="h-3 w-3 text-rose-500" />}
                      </div>
                    </div>

                    {/* Slot status pills or VIP-only tag */}
                    {!isPast && (
                      day.slots.length > 0 ? (
                        <div className="flex items-center gap-1 flex-wrap">
                          {day.slots.map((sl) => (
                            <span
                              key={sl.slot_code}
                              title={`${sl.slot_label}: ${
                                sl.status === 'BLACKOUT'
                                  ? `Tutup (${sl.blackout_reason || 'Hari Libur'})`
                                  : sl.status === 'LOCKED'
                                    ? 'Terkunci'
                                    : sl.status === 'PENDING_CONFIRMATION'
                                      ? 'Sedang Dikonfirmasi'
                                      : 'Tersedia'
                              }`}
                              className={`h-2 flex-1 min-w-[10px] rounded-full ${
                                sl.status === 'BLACKOUT'
                                  ? 'bg-slate-300'
                                  : sl.status === 'LOCKED'
                                    ? 'bg-rose-500'
                                    : sl.status === 'PENDING_CONFIRMATION'
                                      ? 'bg-amber-400'
                                      : 'bg-emerald-500'
                              }`}
                            />
                          ))}
                        </div>
                      ) : !isBlackoutDay && day.allow_vip_day ? (
                        <span className="inline-flex items-center gap-0.5 text-[9px] font-extrabold text-amber-700 bg-amber-100/80 px-1.5 py-0.5 rounded w-fit">
                          <Crown className="h-2.5 w-2.5" /> VIP
                        </span>
                      ) : null
                    )}
                  </button>
                );
              })}
            </div>
          )}
        </div>
      </div>

      {/* Selected Day Sessions Picker */}
      <div className="lg:col-span-5 rounded-2xl border border-emerald-200/80 bg-white shadow-sm p-5 flex flex-col justify-between gap-4">
        <div className="space-y-3.5">
          <div className="border-b border-slate-100 pb-3 space-y-1.5">
            <div className="flex items-center justify-between gap-2">
              <div className="text-[11px] font-bold uppercase tracking-wider text-emerald-700">
                Hari &amp; Tanggal Dipilih
              </div>
              {activeDay && (activeDay.booked_buses ?? 0) > 0 && (
                <span className="inline-flex items-center gap-1 rounded-full bg-slate-100 px-2 py-0.5 text-[10px] font-bold text-slate-600">
                  <Bus className="w-3 h-3 text-emerald-600" /> Parkir: {activeDay.booked_buses}/{maxBusParking} Bus
                </span>
              )}
            </div>
            <div className="text-base font-extrabold text-slate-900">
              {activeDay ? formatIndonesianDate(activeDay.date) : 'Pilih Tanggal'}
            </div>
            {minLeadDays > 0 && (
              <div className="text-[11px] text-slate-500">
                Pemesanan minimal H-{minLeadDays} sebelum tanggal kunjungan.
              </div>
            )}
            {activeDay && (activeDay.promo_badges?.length ?? 0) > 0 && (
              <div className="flex flex-wrap gap-1 pt-1">
                {activeDay.promo_badges?.map((b, i) => (
                  <span
                    key={i}
                    className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-orange-100 text-orange-800 text-[10px] font-extrabold"
                  >
                    <Tag className="w-2.5 h-2.5" /> {b}
                  </span>
                ))}
              </div>
            )}
          </div>

          <div className="space-y-2.5">
            {activeDay && activeDay.is_blackout_day && (
              <div className="rounded-xl border border-slate-200 bg-slate-100 p-4 text-xs text-slate-600 space-y-1">
                <div className="font-extrabold text-slate-800 flex items-center gap-1.5">
                  <CalendarOff className="h-4 w-4 text-rose-600" /> Tanggal Ini Ditutup
                </div>
                <p>{activeDay.blackout_reason || 'Hari libur / tidak menerima kunjungan.'}</p>
              </div>
            )}

            {activeDay && !activeDay.is_blackout_day && activeDay.slots.length === 0 && (
              <div className="rounded-xl border border-slate-200 bg-slate-50 p-4 text-xs text-slate-600 space-y-1.5">
                <div className="font-extrabold text-slate-800">Tidak Ada Sesi Reguler di Hari Ini</div>
                <p>
                  Kunjungan reguler dibuka pada hari <strong>{formatOpDaysID(operationalDays)}</strong>.
                  {allowVIPBooking && activeDay.allow_vip_day
                    ? ' Namun Anda tetap dapat berkunjung di tanggal ini melalui layanan Reservasi VIP dengan jadwal jam yang dapat Anda atur sendiri!'
                    : ' Silakan pilih tanggal operasional reguler lainnya.'}
                </p>
              </div>
            )}

            {(activeDay?.slots ?? []).map((slot) => {
              const isBlackout = slot.status === 'BLACKOUT';
              const isLocked = slot.status === 'LOCKED';
              const isPending = slot.status === 'PENDING_CONFIRMATION';
              const isPicked = activeDay?.date === selectedDate && selectedSlotCode === slot.slot_code;

              return (
                <button
                  key={slot.slot_code}
                  type="button"
                  disabled={isLocked || isBlackout}
                  onClick={() => activeDay && onSelectSlot(activeDay.date, slot)}
                  className={`w-full text-left rounded-xl border-2 p-3.5 transition ${
                    isBlackout
                      ? 'bg-slate-100 border-slate-200 opacity-75 cursor-not-allowed'
                      : isLocked
                        ? 'bg-rose-50/60 border-rose-200 opacity-75 cursor-not-allowed'
                        : isPicked
                          ? 'bg-emerald-50 border-emerald-600 shadow-sm'
                          : isPending
                            ? 'bg-amber-50/70 border-amber-300 hover:border-amber-500'
                            : 'bg-white border-slate-200 hover:border-emerald-400'
                  }`}
                >
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <div className="font-extrabold text-sm text-slate-900">{slot.slot_label}</div>
                      <div className="text-xs text-slate-500 mt-0.5 flex items-center gap-2">
                        <span className="inline-flex items-center gap-1">
                          <Clock className="h-3.5 w-3.5 text-emerald-600" />
                          {slot.start_time} – {slot.end_time} WIB
                        </span>
                        <span>• {slot.min_participants}–{slot.max_participants} peserta</span>
                      </div>
                    </div>

                    {isBlackout ? (
                      <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-slate-200 text-slate-700 text-[10px] font-extrabold shrink-0">
                        <CalendarOff className="h-3 w-3" /> Tutup
                      </span>
                    ) : isLocked ? (
                      <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-rose-100 text-rose-700 text-[10px] font-extrabold shrink-0">
                        <Lock className="h-3 w-3" /> Terkunci
                      </span>
                    ) : isPending ? (
                      <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-amber-100 text-amber-800 text-[10px] font-extrabold shrink-0">
                        <Hourglass className="h-3 w-3" /> Sedang Dikonfirmasi
                      </span>
                    ) : (
                      <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-emerald-100 text-emerald-800 text-[10px] font-extrabold shrink-0">
                        <CheckCircle2 className="h-3 w-3" /> Tersedia
                      </span>
                    )}
                  </div>

                  {isBlackout && (
                    <div className="mt-2 text-[11px] text-slate-600">
                      Sesi ditutup: <strong>{slot.blackout_reason || 'Hari libur / tidak menerima kunjungan'}</strong>.
                    </div>
                  )}

                  {isPending && (
                    <div className="mt-2 text-[11px] text-amber-800 bg-amber-100/70 rounded-lg px-2.5 py-1.5">
                      Sudah ada {slot.pending_count} pengajuan menunggu konfirmasi PIC/SPV. Anda tetap dapat mengajukan sebagai cadangan, atau pilih sesi lain yang kosong.
                    </div>
                  )}
                  {isLocked && (
                    <div className="mt-2 text-[11px] text-rose-700">
                      Jadwal ini telah dikonfirmasi &amp; dikunci oleh SPV Event. Silakan pilih sesi/tanggal lain.
                    </div>
                  )}
                </button>
              );
            })}

            {/* VIP Custom Day & Time Option */}
            {allowVIPBooking && activeDay && activeDay.allow_vip_day && onSelectVIP && (
              <div className="rounded-xl border-2 border-amber-300 bg-gradient-to-br from-amber-50 to-orange-50/60 p-4 space-y-2.5">
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <div className="font-extrabold text-sm text-amber-950 flex items-center gap-1.5">
                      <Crown className="h-4 w-4 text-amber-600" /> Reservasi VIP (Bebas Atur Jam)
                    </div>
                    <p className="text-[11px] text-amber-900/85 mt-0.5 leading-relaxed">
                      {vipDescription ||
                        'Atur jam kunjungan fleksibel (pagi, siang, atau malam) dengan pendamping khusus & pilihan paket VIP eksklusif.'}
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => onSelectVIP(activeDay.date)}
                  className="w-full inline-flex items-center justify-center gap-2 rounded-xl bg-amber-500 hover:bg-amber-600 text-slate-950 py-2.5 px-4 text-xs font-black shadow-sm transition"
                >
                  <Crown className="h-4 w-4" /> Ajukan Reservasi VIP di Tanggal Ini →
                </button>
              </div>
            )}
          </div>
        </div>

        <div className="rounded-xl bg-slate-50 border border-slate-200 p-3 text-[11px] text-slate-600 leading-relaxed">
          <strong>Alur Pendaftaran:</strong> Pilih tanggal &amp; sesi → Isi data rombongan → Pengajuan ditandai{' '}
          <span className="font-bold text-amber-700">Sedang Dikonfirmasi</span> → Tim PIC &amp; SPV Event menyetujui &amp; mengunci jadwal → Konfirmasi dikirim via{' '}
          <span className="font-bold text-emerald-700">WhatsApp</span>.
        </div>
      </div>
    </div>
  );
}
