import { useEffect, useMemo, useState, type FormEvent } from 'react';
import { useSearchParams } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import {
  CalendarCheck2,
  CheckCircle2,
  Hourglass,
  MessageCircle,
  PlayCircle,
  Search,
  Sparkles,
} from 'lucide-react';
import { APIError } from '../lib/api';
import {
  publicWisataQuranApi,
  type LPCMSConfig,
  type PublicBookingStatusResult,
  type PublicCalendarSlotStatus,
} from '../lib/backoffice/eventCalendarApi';
import { formatCurrency } from '../lib/format';
import {
  PublicWisataQuranCalendar,
  formatIndonesianDate,
} from '../components/events/PublicWisataQuranCalendar';
import { WisataQuranReservationModal } from '../components/events/WisataQuranReservationModal';
import {
  PublicBookingActionsCard,
  PublicFAQLocationSection,
  PublicGalleryTestimonialsSection,
  PublicItinerarySection,
  PublicPackagesShowcase,
  PublicPromoShowcase,
  downloadBookingICS,
} from '../components/events/PublicWisataQuranSections';

const API_BASE = (import.meta.env.VITE_API_BASE_URL as string | undefined)?.replace(/\/+$/, '') ?? '';

function currentMonthWIB(): string {
  try {
    return new Intl.DateTimeFormat('en-CA', {
      timeZone: 'Asia/Jakarta',
      year: 'numeric',
      month: '2-digit',
    }).format(new Date());
  } catch {
    return new Date().toISOString().slice(0, 7);
  }
}

const HERO_GRADIENTS: Record<string, string> = {
  emerald: 'from-emerald-950 via-emerald-900 to-teal-800',
  teal: 'from-teal-950 via-teal-900 to-cyan-800',
  indigo: 'from-indigo-950 via-indigo-900 to-blue-800',
  amber: 'from-amber-950 via-amber-900 to-orange-800',
  blue: 'from-slate-950 via-blue-900 to-sky-800',
};

const FALLBACK_CMS: LPCMSConfig = {
  cms_id: 0,
  slug: 'wisata-quran',
  is_published: true,
  theme_accent: 'emerald',
  hero_badge: "WISATA EDUKASI & PERCETAKAN AL-QUR'AN SYAAMIL",
  hero_title: "Rasakan Pengalaman Langsung Melihat Proses Pencetakan Mushaf Al-Qur'an",
  hero_subtitle:
    'Program kunjungan edukatif untuk sekolah, pesantren, majelis taklim, instansi, dan komunitas. Pilih tanggal & sesi secara real-time, dapatkan panduan interaktif, dan nikmati penawaran khusus rombongan.',
  hero_cta_label: 'Pilih Tanggal & Reservasi',
  stats: [
    { value: '500+', label: 'Lembaga & Sekolah Berkunjung' },
    { value: '30–150', label: 'Peserta per Sesi Kunjungan' },
    { value: '3 Bus', label: 'Kapasitas Parkir Pariwisata' },
    { value: '100%', label: 'Panduan Edukatif & Interaktif' },
  ],
  show_promo_section: true,
  promo_section_title: 'Promo Spesial & Penawaran Aktif',
  promo_section_subtitle:
    'Nikmati promo BOGO, diskon mushaf, dan penawaran khusus yang sedang berlangsung di galeri & toko resmi kami.',
  show_upcoming_promos: true,
  show_packages_section: true,
  itinerary: [],
  gallery: [],
  testimonials: [],
  faqs: [],
  location_address: 'Jl. Babakan Sari I No. 71, Kiaracondong, Kota Bandung, Jawa Barat',
  maps_url: 'https://maps.google.com/?q=Syaamil+Quran+Bandung',
  cs_whatsapp: '081122334455',
  cs_operational_hours: 'Senin – Sabtu, 08:00 – 16:00 WIB',
  min_lead_days: 1,
  max_bus_parking_per_day: 3,
  allow_self_reschedule: true,
  reschedule_min_days_before: 2,
};

export function WisataQuranLandingPage() {
  const [searchParams] = useSearchParams();
  const tenantIdParam = useMemo(() => {
    const raw = Number(searchParams.get('tenant_id'));
    return Number.isFinite(raw) && raw > 0 ? raw : undefined;
  }, [searchParams]);

  const [month, setMonth] = useState(currentMonthWIB);
  const [selectedDate, setSelectedDate] = useState('');
  const [modalSlot, setModalSlot] = useState<{
    date: string;
    bookingTier: 'REGULAR' | 'VIP';
    slot?: PublicCalendarSlotStatus;
  } | null>(null);
  const [bookingReceipt, setBookingReceipt] = useState<PublicBookingStatusResult | null>(null);

  // Check status state
  const [lookupCode, setLookupCode] = useState('');
  const [lookupLoading, setLookupLoading] = useState(false);
  const [lookupError, setLookupError] = useState<string | null>(null);
  const [lookupResult, setLookupResult] = useState<PublicBookingStatusResult | null>(null);

  const brandingQ = useQuery({
    queryKey: ['public-branding-wq'],
    queryFn: async () => {
      const res = await fetch(`${API_BASE}/api/v1/branding`);
      if (!res.ok) return null;
      const json = await res.json();
      return json.data ?? json;
    },
    staleTime: 120_000,
  });

  const cmsQ = useQuery({
    queryKey: ['public-wq-cms', tenantIdParam ?? 0],
    queryFn: () => publicWisataQuranApi.getCMS(tenantIdParam, 'wisata-quran'),
    staleTime: 60_000,
  });

  const calQ = useQuery({
    queryKey: ['public-wq-calendar', month, tenantIdParam ?? 0],
    queryFn: () => publicWisataQuranApi.getCalendar(month, tenantIdParam),
    staleTime: 20_000,
  });

  const cms = cmsQ.data ?? FALLBACK_CMS;
  const heroGradient = HERO_GRADIENTS[cms.theme_accent] ?? HERO_GRADIENTS.emerald;
  const publicPromos = calQ.data?.promotions ?? [];

  useEffect(() => {
    if (calQ.data && !selectedDate) {
      const firstValid =
        calQ.data.days.find((d) => d.date === calQ.data.next_available_date) ??
        calQ.data.days.find((d) => d.date >= calQ.data.today_wib) ??
        calQ.data.days[0];
      if (firstValid) setSelectedDate(firstValid.date);
    }
  }, [calQ.data, selectedDate]);

  const handleLookupStatus = async (e: FormEvent) => {
    e.preventDefault();
    if (!lookupCode.trim()) return;
    setLookupLoading(true);
    setLookupError(null);
    setLookupResult(null);
    try {
      const res = await publicWisataQuranApi.getBookingStatus(lookupCode.trim());
      setLookupResult(res);
    } catch (err) {
      setLookupError(err instanceof APIError ? err.message : 'Kode booking tidak ditemukan.');
    } finally {
      setLookupLoading(false);
    }
  };

  const brandTitle = brandingQ.data?.app_title || brandingQ.data?.tenant_name || 'Syaamil Quran';
  const brandLogo = brandingQ.data?.logo_url || '/syaamil-group-logo.svg';
  const waDigits = (cms.cs_whatsapp || '').replace(/\D/g, '').replace(/^0/, '62');
  const floatingWaHref = waDigits
    ? `https://wa.me/${waDigits}?text=${encodeURIComponent("Assalamu'alaikum, saya ingin berkonsultasi mengenai kunjungan Wisata Qur'an.")}`
    : '';

  return (
    <div className="min-h-screen bg-gradient-to-b from-emerald-50/60 via-white to-slate-50 text-slate-900">
      {/* Top Navbar */}
      <header className="sticky top-0 z-30 bg-white/90 backdrop-blur-md border-b border-emerald-100">
        <div className="max-w-6xl mx-auto px-4 sm:px-6 h-16 flex items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <img
              src={brandLogo}
              alt={brandTitle}
              className="h-9 w-9 rounded-xl object-contain bg-emerald-50 p-1 border border-emerald-100"
            />
            <div>
              <div className="font-extrabold text-sm sm:text-base text-emerald-950 leading-tight">
                Wisata Qur&apos;an • {brandTitle}
              </div>
              <div className="text-[11px] text-emerald-700 font-medium hidden sm:block">
                Portal Reservasi Kunjungan Edukasi &amp; Percetakan Al-Qur&apos;an
              </div>
            </div>
          </div>

          <nav className="hidden md:flex items-center gap-5 text-xs font-bold text-slate-600">
            {cms.show_promo_section && publicPromos.length > 0 && (
              <a href="#promo-aktif" className="hover:text-emerald-700">
                Promo Aktif ({publicPromos.length})
              </a>
            )}
            {cms.show_packages_section && (
              <a href="#paket-mushaf" className="hover:text-emerald-700">
                Paket Mushaf
              </a>
            )}
            <a href="#kalender-wisata" className="hover:text-emerald-700">
              Kalender
            </a>
            <a href="#cek-status" className="hover:text-emerald-700">
              Cek Status &amp; Reschedule
            </a>
          </nav>

          <a
            href="#kalender-wisata"
            className="rounded-xl bg-emerald-700 hover:bg-emerald-800 text-white px-4 py-2 text-xs font-bold shadow-sm transition shrink-0"
          >
            {cms.hero_cta_label || 'Pilih Jadwal'}
          </a>
        </div>
      </header>

      {/* Dynamic CMS Hero Section */}
      <section className={`relative overflow-hidden bg-gradient-to-br ${heroGradient} text-white`}>
        {cms.hero_image_url && (
          <img
            src={cms.hero_image_url}
            alt="Hero Banner Wisata Quran"
            className="absolute inset-0 h-full w-full object-cover opacity-20 mix-blend-luminosity"
          />
        )}
        <div className="relative max-w-6xl mx-auto px-4 sm:px-6 py-12 sm:py-16 grid grid-cols-1 lg:grid-cols-12 gap-8 items-center">
          <div className="lg:col-span-7 space-y-4">
            {cms.hero_badge && (
              <span className="inline-flex items-center gap-1.5 rounded-full bg-white/15 border border-white/25 px-3 py-1 text-[11px] font-extrabold text-amber-200 tracking-wide">
                <Sparkles className="h-3.5 w-3.5" /> {cms.hero_badge}
              </span>
            )}
            <h1 className="text-3xl sm:text-4xl lg:text-[42px] font-black tracking-tight leading-tight">
              {cms.hero_title}
            </h1>
            <p className="text-sm sm:text-base text-white/85 leading-relaxed max-w-2xl">
              {cms.hero_subtitle}
            </p>
            <div className="flex flex-wrap gap-3 pt-2">
              <a
                href="#kalender-wisata"
                className="inline-flex items-center gap-2 rounded-xl bg-amber-400 hover:bg-amber-300 text-slate-950 px-5 py-3 text-sm font-extrabold shadow-lg transition"
              >
                <CalendarCheck2 className="h-4 w-4" /> {cms.hero_cta_label || 'Pilih Tanggal & Reservasi'}
              </a>
              <a
                href="#cek-status"
                className="inline-flex items-center gap-2 rounded-xl bg-white/10 hover:bg-white/20 border border-white/25 text-white px-5 py-3 text-sm font-bold transition"
              >
                <Search className="h-4 w-4" /> Cek Status / Reschedule
              </a>
              {cms.hero_video_url && (
                <a
                  href={cms.hero_video_url}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex items-center gap-2 rounded-xl bg-black/25 hover:bg-black/40 border border-white/20 text-white px-4 py-3 text-sm font-bold transition"
                >
                  <PlayCircle className="h-4 w-4 text-amber-300" /> Tonton Profil
                </a>
              )}
            </div>
          </div>

          <div className="lg:col-span-5 grid grid-cols-2 gap-3 text-xs">
            {(cms.stats?.length ? cms.stats : FALLBACK_CMS.stats).map((st, idx) => (
              <div
                key={idx}
                className="rounded-2xl bg-white/10 backdrop-blur-xs border border-white/15 p-4 flex flex-col justify-center space-y-1"
              >
                <div className="text-2xl sm:text-3xl font-black text-amber-300 tracking-tight">{st.value}</div>
                <div className="text-white/90 font-semibold leading-snug">{st.label}</div>
              </div>
            ))}
          </div>
        </div>
      </section>

      <main className="max-w-6xl mx-auto px-4 sm:px-6 py-10 space-y-12">
        {/* Booking Receipt Banner after submission */}
        {bookingReceipt && (
          <div className="rounded-2xl border-2 border-amber-400 bg-amber-50 p-5 shadow-md space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2.5">
                <Hourglass className="h-6 w-6 text-amber-600 shrink-0" />
                <div>
                  <h2 className="font-extrabold text-base text-amber-950">
                    Reservasi Kunjungan Diterima — Status: Sedang Dikonfirmasi
                  </h2>
                  <p className="text-xs text-amber-800">
                    Data kunjungan Anda telah masuk ke halaman PIC &amp; SPV Event. Setelah dikonfirmasi dan disetujui,
                    slot tanggal &amp; sesi akan dikunci dan konfirmasi resmi akan dikirim ke WhatsApp Anda.
                  </p>
                </div>
              </div>
              <div className="flex items-center gap-2">
                <span className="font-mono text-sm font-black px-3 py-1.5 rounded-xl bg-amber-200 text-amber-950">
                  {bookingReceipt.booking_code}
                </span>
                <button
                  type="button"
                  onClick={() => downloadBookingICS(bookingReceipt, cms.location_address)}
                  className="rounded-xl bg-emerald-700 hover:bg-emerald-800 text-white px-3 py-1.5 text-xs font-bold"
                >
                  Simpan (.ics)
                </button>
              </div>
            </div>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs bg-white/85 rounded-xl p-3.5 border border-amber-200">
              <div>
                <span className="text-slate-500 block">Lembaga &amp; Asal Daerah</span>
                <strong className="text-slate-900">
                  {bookingReceipt.visitor_org_name}
                  {bookingReceipt.visitor_origin_city ? ` (${bookingReceipt.visitor_origin_city})` : ''}
                </strong>
              </div>
              <div>
                <span className="text-slate-500 block">Tanggal &amp; Sesi</span>
                <strong className="text-slate-900">
                  {formatIndonesianDate(bookingReceipt.visit_date)} • {bookingReceipt.slot_code}
                </strong>
              </div>
              <div>
                <span className="text-slate-500 block">Peserta &amp; Kendaraan</span>
                <strong className="text-slate-900">
                  {bookingReceipt.visitor_count} org • {bookingReceipt.vehicle_type} ({bookingReceipt.vehicle_count} unit)
                </strong>
              </div>
              <div>
                <span className="text-slate-500 block">Paket Terpilih</span>
                <strong className="text-emerald-800">
                  {bookingReceipt.package_name || 'Tanpa paket'}
                  {bookingReceipt.estimated_package_total > 0 && (
                    <span className="block text-[11px] font-bold">
                      Est. {formatCurrency(bookingReceipt.estimated_package_total)}
                    </span>
                  )}
                </strong>
              </div>
            </div>
          </div>
        )}

        {/* Live Published Promotions Showcase (t_promotion: BOGO, Diskon, Voucher) */}
        <PublicPromoShowcase cms={cms} promos={publicPromos} />

        {/* Interactive Public Calendar Section */}
        <section id="kalender-wisata" className="space-y-4">
          <div>
            <h2 className="text-2xl font-extrabold text-slate-900">
              Kalender Ketersediaan Wisata Qur&apos;an
            </h2>
            <p className="text-sm text-slate-500">
              Pilih <strong>Hari → Tanggal → Sesi</strong> yang tersedia untuk langsung membuka{' '}
              <strong>Modal Reservasi Kunjungan</strong>. Tanggal bertanda bintang oranye memiliki promo toko aktif!
            </p>
          </div>

          <PublicWisataQuranCalendar
            month={month}
            todayWIB={calQ.data?.today_wib ?? new Date().toISOString().slice(0, 10)}
            minLeadDays={calQ.data?.min_lead_days ?? cms.min_lead_days}
            maxBusParking={calQ.data?.max_bus_parking_per_day ?? cms.max_bus_parking_per_day}
            operationalDays={calQ.data?.operational_days ?? cms.operational_days}
            allowVIPBooking={calQ.data?.allow_vip_booking ?? cms.allow_vip_booking ?? true}
            vipDescription={calQ.data?.vip_description ?? cms.vip_description}
            nextAvailableDate={calQ.data?.next_available_date}
            days={calQ.data?.days ?? []}
            selectedDate={selectedDate}
            selectedSlotCode={modalSlot?.slot?.slot_code ?? ''}
            isLoading={calQ.isLoading}
            onChangeMonth={(next) => {
              setMonth(next);
              setModalSlot(null);
            }}
            onSelectDate={(d) => setSelectedDate(d)}
            onSelectSlot={(d, sl) => {
              setSelectedDate(d);
              setModalSlot({ date: d, bookingTier: 'REGULAR', slot: sl });
            }}
            onSelectVIP={(d) => {
              setSelectedDate(d);
              setModalSlot({ date: d, bookingTier: 'VIP' });
            }}
          />
        </section>

        {/* Mushaf Packages Showcase */}
        <PublicPackagesShowcase show={cms.show_packages_section} packages={calQ.data?.packages ?? []} />

        {/* Self-Service Check Booking Status & Reschedule Section */}
        <section id="cek-status" className="rounded-2xl border border-slate-200 bg-white shadow-sm p-6 space-y-4">
          <div>
            <h2 className="text-lg font-extrabold text-slate-900">
              Cek Status Konfirmasi, Unduh Kalender &amp; Ajukan Reschedule
            </h2>
            <p className="text-xs text-slate-500">
              Masukkan kode booking (contoh: <span className="font-mono font-bold">WQ-20261215-A1B2</span>) untuk melihat
              status terkini, menyimpan ke Google Calendar, atau mengajukan perubahan jadwal (reschedule) mandiri.
            </p>
          </div>

          <form onSubmit={handleLookupStatus} className="flex flex-wrap gap-2">
            <input
              value={lookupCode}
              onChange={(e) => setLookupCode(e.target.value.toUpperCase())}
              placeholder="Masukkan Kode Booking (mis. WQ-20261215-XXXX)"
              className="flex-1 min-w-[240px] rounded-xl border border-slate-300 px-4 py-2.5 text-sm font-mono font-bold focus:border-emerald-500 outline-none"
            />
            <button
              type="submit"
              disabled={lookupLoading || !lookupCode.trim()}
              className="inline-flex items-center gap-1.5 rounded-xl bg-slate-900 hover:bg-slate-800 disabled:opacity-50 text-white px-5 py-2.5 text-sm font-bold"
            >
              <Search className="h-4 w-4" />
              {lookupLoading ? 'Mencari...' : 'Cek Status'}
            </button>
          </form>

          {lookupError && (
            <div className="rounded-xl bg-rose-50 border border-rose-200 px-4 py-2.5 text-xs font-bold text-rose-700">
              {lookupError}
            </div>
          )}

          {lookupResult && (
            <div
              className={`rounded-xl border p-4 text-xs space-y-2.5 ${
                lookupResult.approval_status === 'APPROVED'
                  ? 'bg-emerald-50 border-emerald-300'
                  : lookupResult.approval_status === 'PENDING_CONFIRMATION'
                    ? 'bg-amber-50 border-amber-300'
                    : 'bg-rose-50 border-rose-300'
              }`}
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="font-extrabold text-sm flex items-center gap-1.5">
                  {lookupResult.approval_status === 'APPROVED' ? (
                    <CheckCircle2 className="h-4 w-4 text-emerald-600" />
                  ) : (
                    <Hourglass className="h-4 w-4 text-amber-600" />
                  )}
                  <span>{lookupResult.status_label}</span>
                </div>
                <span className="font-mono font-bold px-2.5 py-0.5 rounded bg-white border border-slate-200">
                  {lookupResult.booking_code}
                </span>
              </div>
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 pt-1">
                <div>
                  <span className="text-slate-500 block">Lembaga &amp; Asal</span>
                  <strong>
                    {lookupResult.visitor_org_name}
                    {lookupResult.visitor_origin_city ? ` (${lookupResult.visitor_origin_city})` : ''}
                  </strong>
                </div>
                <div>
                  <span className="text-slate-500 block">Tanggal &amp; Sesi</span>
                  <strong>
                    {formatIndonesianDate(lookupResult.visit_date)} • {lookupResult.slot_label}
                  </strong>
                </div>
                <div>
                  <span className="text-slate-500 block">Peserta &amp; Paket</span>
                  <strong>
                    {lookupResult.visitor_count} org • {lookupResult.package_name || 'Tanpa paket'}
                  </strong>
                </div>
                <div>
                  <span className="text-slate-500 block">PIC Pendamping</span>
                  <strong>{lookupResult.pic_name || 'Menunggu penugasan PIC'}</strong>
                </div>
              </div>
              {lookupResult.approval_notes && (
                <div className="text-[11px] text-slate-700 pt-1 border-t border-slate-200/70">
                  <strong>Catatan SPV Event:</strong> {lookupResult.approval_notes}
                </div>
              )}

              <PublicBookingActionsCard
                booking={lookupResult}
                slots={calQ.data?.slots ?? []}
                cms={cms}
                onUpdated={(next) => {
                  setLookupResult(next);
                  void calQ.refetch();
                }}
              />
            </div>
          )}
        </section>

        {/* CMS Itinerary, Gallery & Testimonials, FAQ & Location */}
        <PublicItinerarySection cms={cms} />
        <PublicGalleryTestimonialsSection cms={cms} />
        <PublicFAQLocationSection cms={cms} />
      </main>

      <footer className="border-t border-slate-200 bg-white py-6 text-center text-xs text-slate-500">
        © {new Date().getFullYear()} {brandTitle} — Portal Wisata Qur&apos;an &amp; Event Terintegrasi SYSPro POS.
      </footer>

      {/* Floating WhatsApp CS Button */}
      {floatingWaHref && (
        <a
          href={floatingWaHref}
          target="_blank"
          rel="noreferrer"
          title="Tanya CS Wisata Qur'an via WhatsApp"
          className="fixed bottom-5 right-5 z-40 inline-flex items-center gap-2 rounded-full bg-emerald-600 hover:bg-emerald-700 text-white px-4 py-3 text-xs font-extrabold shadow-xl transition hover:scale-105"
        >
          <MessageCircle className="w-4 h-4" />
          <span className="hidden sm:inline">Butuh Bantuan? Chat CS</span>
        </a>
      )}

      {/* Modern Reservation Modal (Regular or VIP Custom-Time) */}
      {modalSlot && (
        <WisataQuranReservationModal
          tenantId={calQ.data?.tenant_id}
          bookingTier={modalSlot.bookingTier}
          visitDate={modalSlot.date}
          slot={modalSlot.slot}
          vipConfig={{
            minParticipants: calQ.data?.vip_min_participants ?? cms.vip_min_participants ?? 10,
            maxParticipants: calQ.data?.vip_max_participants ?? cms.vip_max_participants ?? 150,
            earliestTime: calQ.data?.vip_earliest_time ?? cms.vip_earliest_time ?? '08:00',
            latestTime: calQ.data?.vip_latest_time ?? cms.vip_latest_time ?? '21:00',
          }}
          packages={calQ.data?.packages ?? []}
          onSuccess={(receipt) => {
            setModalSlot(null);
            setBookingReceipt(receipt);
            setLookupCode(receipt.booking_code);
            void calQ.refetch();
            window.scrollTo({ top: 0, behavior: 'smooth' });
          }}
          onClose={() => setModalSlot(null)}
        />
      )}
    </div>
  );
}
