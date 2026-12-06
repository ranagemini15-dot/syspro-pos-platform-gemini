import { useMemo, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Calendar, Clock, Crown, MapPin, Search, Users, X } from 'lucide-react';
import {
  publicWisataQuranApi,
  type VisitorGroupCategory,
} from '../../lib/backoffice/eventCalendarApi';
import { formatIndonesianDate } from './PublicWisataQuranCalendar';

const GROUP_LABEL: Record<string, string> = {
  PENDIDIKAN: 'Pendidikan Formal',
  KEAGAMAAN: 'Pendidikan Islam & Keagamaan',
  KOMUNITAS_INSTANSI: 'Komunitas, Instansi & Umum',
};

interface Props {
  category: VisitorGroupCategory;
  tenantId?: number;
  todayWIB: string;
  onClose: () => void;
  onBookNow: () => void;
}

export function PublicVisitorCategoryModal({ category, tenantId, todayWIB, onClose, onBookNow }: Props) {
  const [search, setSearch] = useState('');
  const [timeFilter, setTimeFilter] = useState<'ALL' | 'UPCOMING' | 'PAST'>('ALL');
  const [tierFilter, setTierFilter] = useState<'ALL' | 'REGULAR' | 'VIP'>('ALL');

  const visitsQ = useQuery({
    queryKey: ['public-wq-cat-visits', category.category_id, tenantId ?? 0],
    queryFn: () => publicWisataQuranApi.getVisitsByCategory(category.category_id, tenantId),
    staleTime: 30_000,
  });

  const allVisits = visitsQ.data?.items ?? [];

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return allVisits.filter((v) => {
      const tier = (v.booking_tier || 'REGULAR').toUpperCase();
      if (tierFilter === 'VIP' && tier !== 'VIP') return false;
      if (tierFilter === 'REGULAR' && tier === 'VIP') return false;
      if (timeFilter === 'UPCOMING' && v.visit_date < todayWIB) return false;
      if (timeFilter === 'PAST' && v.visit_date >= todayWIB) return false;
      if (!q) return true;
      return (
        v.visitor_org_name.toLowerCase().includes(q) ||
        (v.visitor_origin_city || '').toLowerCase().includes(q) ||
        v.visit_date.includes(q)
      );
    });
  }, [allVisits, search, timeFilter, tierFilter, todayWIB]);

  const upcomingCount = useMemo(() => allVisits.filter((v) => v.visit_date >= todayWIB).length, [allVisits, todayWIB]);
  const pastCount = allVisits.length - upcomingCount;
  const vipCount = useMemo(
    () => allVisits.filter((v) => (v.booking_tier || 'REGULAR').toUpperCase() === 'VIP').length,
    [allVisits],
  );
  const regularCount = allVisits.length - vipCount;

  return (
    <div
      className="fixed inset-0 z-50 bg-slate-950/70 backdrop-blur-xs flex items-end sm:items-center justify-center p-0 sm:p-4"
      onClick={onClose}
    >
      <div
        className="w-full max-w-2xl bg-white rounded-t-3xl sm:rounded-2xl shadow-2xl border border-emerald-200 overflow-hidden flex flex-col max-h-[90vh]"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="bg-gradient-to-r from-[#04281f] via-[#064e3b] to-teal-800 text-white px-5 py-4 flex items-start justify-between gap-3">
          <div>
            <span className="inline-flex items-center gap-1 rounded-full bg-amber-400/20 border border-amber-300/40 px-2.5 py-0.5 text-[10px] font-extrabold text-amber-200 uppercase tracking-wider">
              {GROUP_LABEL[category.category_group] || category.category_group}
            </span>
            <h3 className="text-lg font-black mt-1 leading-tight">{category.category_name}</h3>
            {category.description && <p className="text-[11px] text-emerald-100/90 mt-0.5">{category.description}</p>}
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-xl bg-white/10 hover:bg-white/20 p-1.5 text-white shrink-0"
            aria-label="Tutup daftar kunjungan"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Tier Tabs (Semua / Reguler / VIP) */}
        <div className="px-5 pt-2.5 bg-white border-b border-slate-200 flex items-center gap-1.5 text-xs">
          {(
            [
              { id: 'ALL', label: `Semua (${allVisits.length})`, vip: false },
              { id: 'REGULAR', label: `Reguler (${regularCount})`, vip: false },
              { id: 'VIP', label: `VIP (${vipCount})`, vip: true },
            ] as const
          ).map((tabItem) => (
            <button
              key={tabItem.id}
              type="button"
              onClick={() => setTierFilter(tabItem.id)}
              className={`inline-flex items-center gap-1 px-3.5 py-2 font-extrabold border-b-2 transition -mb-px ${
                tierFilter === tabItem.id
                  ? tabItem.vip
                    ? 'border-amber-500 text-amber-700 bg-amber-50/70 rounded-t-lg'
                    : 'border-emerald-700 text-emerald-800 bg-emerald-50/60 rounded-t-lg'
                  : 'border-transparent text-slate-500 hover:text-slate-800'
              }`}
            >
              {tabItem.vip && <Crown className="w-3.5 h-3.5 text-amber-500" />}
              {tabItem.label}
            </button>
          ))}
        </div>

        {/* Filter & Search Bar */}
        <div className="px-5 py-3 bg-slate-50 border-b border-slate-200 flex flex-wrap items-center justify-between gap-2.5 text-xs">
          <div className="flex items-center gap-1.5">
            {(
              [
                { id: 'ALL', label: `Semua (${allVisits.length})` },
                { id: 'UPCOMING', label: `Akan Datang (${upcomingCount})` },
                { id: 'PAST', label: `Riwayat (${pastCount})` },
              ] as const
            ).map((t) => (
              <button
                key={t.id}
                type="button"
                onClick={() => setTimeFilter(t.id)}
                className={`rounded-full px-3 py-1 font-bold transition ${
                  timeFilter === t.id
                    ? 'bg-emerald-700 text-white shadow-2xs'
                    : 'bg-white border border-slate-200 text-slate-600 hover:bg-slate-100'
                }`}
              >
                {t.label}
              </button>
            ))}
          </div>

          <div className="relative flex-1 min-w-[180px] max-w-xs">
            <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
            <input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Cari nama lembaga / kota..."
              className="w-full rounded-xl border border-slate-300 bg-white pl-8 pr-3 py-1.5 text-xs"
            />
          </div>
        </div>

        {/* List Body */}
        <div className="flex-1 overflow-y-auto p-5 space-y-2.5">
          {visitsQ.isLoading ? (
            <div className="py-10 text-center text-xs text-slate-500">
              Memuat daftar kunjungan {category.category_name}...
            </div>
          ) : filtered.length === 0 ? (
            <div className="rounded-2xl border border-dashed border-slate-300 bg-slate-50/70 p-8 text-center space-y-2">
              <div className="text-sm font-extrabold text-slate-700">
                Belum ada kunjungan tercatat untuk kategori {category.category_name}
              </div>
              <p className="text-xs text-slate-500 max-w-md mx-auto">
                Jadilah lembaga pertama dari kategori ini yang menjadwalkan kunjungan edukasi Wisata Qur&apos;an melalui
                kalender real-time kami!
              </p>
            </div>
          ) : (
            filtered.map((item) => {
              const isUpcoming = item.visit_date >= todayWIB;
              return (
                <div
                  key={item.event_id}
                  className="rounded-xl border border-slate-200 hover:border-emerald-300 bg-white p-3.5 shadow-2xs transition flex flex-wrap items-center justify-between gap-3"
                >
                  <div className="min-w-0 space-y-1">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span
                        className={`rounded-full px-2 py-0.5 text-[10px] font-extrabold ${
                          isUpcoming ? 'bg-emerald-100 text-emerald-800' : 'bg-slate-100 text-slate-600'
                        }`}
                      >
                        {isUpcoming ? 'Terjadwal' : 'Telah Berkunjung'}
                      </span>
                      {item.booking_tier === 'VIP' ? (
                        <span className="inline-flex items-center gap-0.5 rounded-full bg-amber-100 text-amber-800 px-2 py-0.5 text-[10px] font-extrabold">
                          <Crown className="w-2.5 h-2.5" /> VIP
                        </span>
                      ) : (
                        <span className="rounded-full bg-emerald-50 border border-emerald-200 text-emerald-700 px-2 py-0.5 text-[10px] font-bold">
                          Reguler
                        </span>
                      )}
                      {item.visitor_origin_city && (
                        <span className="inline-flex items-center gap-0.5 text-[11px] text-slate-500 font-semibold">
                          <MapPin className="w-3 h-3 text-slate-400" /> {item.visitor_origin_city}
                        </span>
                      )}
                    </div>

                    <div className="font-extrabold text-sm text-slate-900">{item.visitor_org_name}</div>

                    <div className="flex flex-wrap items-center gap-3 text-[11px] text-slate-600 font-semibold">
                      <span className="inline-flex items-center gap-1 text-emerald-800">
                        <Calendar className="w-3.5 h-3.5 text-emerald-600" />
                        {formatIndonesianDate(item.visit_date)}
                      </span>
                      {(item.start_time || item.slot_code) && (
                        <span className="inline-flex items-center gap-1">
                          <Clock className="w-3 h-3 text-slate-400" />
                          {item.start_time && item.end_time
                            ? `${item.start_time}–${item.end_time} WIB`
                            : item.slot_code}
                        </span>
                      )}
                      {item.visitor_count > 0 && (
                        <span className="inline-flex items-center gap-1">
                          <Users className="w-3 h-3 text-slate-400" />
                          {item.visitor_count} peserta
                        </span>
                      )}
                    </div>
                  </div>
                </div>
              );
            })
          )}
        </div>

        {/* Footer CTA */}
        <div className="px-5 py-3.5 bg-emerald-50/70 border-t border-emerald-100 flex flex-wrap items-center justify-between gap-2">
          <span className="text-[11px] text-emerald-900 font-semibold">
            Ingin menjadwalkan rombongan {category.category_name} Anda?
          </span>
          <button
            type="button"
            onClick={() => {
              onClose();
              onBookNow();
            }}
            className="rounded-xl bg-emerald-700 hover:bg-emerald-800 text-white px-4 py-2 text-xs font-extrabold shadow-xs transition"
          >
            Pilih Tanggal &amp; Reservasi →
          </button>
        </div>
      </div>
    </div>
  );
}
