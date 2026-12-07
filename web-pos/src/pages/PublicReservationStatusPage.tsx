import { useEffect, useMemo, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import {
  ArrowLeft,
  CalendarCheck2,
  Check,
  CheckCircle2,
  Clock,
  Copy,
  Hourglass,
  MessageCircle,
  RefreshCw,
  ShieldCheck,
  XCircle,
} from 'lucide-react';
import { APIError } from '../lib/api';
import {
  publicWisataQuranApi,
  resolvePublicMediaUrl,
  type LPCMSConfig,
  type PublicBookingStatusResult,
} from '../lib/backoffice/eventCalendarApi';
import { formatCurrency } from '../lib/format';
import { formatIndonesianDate } from '../components/events/PublicWisataQuranCalendar';
import { PublicBookingActionsCard, downloadBookingICS } from '../components/events/PublicWisataQuranSections';
import { PublicPaymentConfirmationCard } from '../components/events/PublicPaymentConfirmationCard';

const API_BASE = (import.meta.env.VITE_API_BASE_URL as string | undefined)?.replace(/\/+$/, '') ?? '';

const FALLBACK_CMS_PARTIAL: LPCMSConfig = {
  cms_id: 0,
  slug: 'wisata-quran',
  is_published: true,
  theme_accent: 'emerald',
  hero_badge: '',
  hero_title: "Wisata Qur'an",
  hero_subtitle: '',
  hero_cta_label: 'Pilih Jadwal',
  stats: [],
  show_promo_section: false,
  promo_section_title: '',
  promo_section_subtitle: '',
  show_upcoming_promos: false,
  show_packages_section: false,
  itinerary: [],
  gallery: [],
  testimonials: [],
  faqs: [],
  location_address: "Galeri & Percetakan Syaamil Qur'an",
  maps_url: '',
  cs_whatsapp: '',
  cs_operational_hours: 'Senin – Sabtu, 08:00 – 16:00 WIB',
  min_lead_days: 1,
  max_bus_parking_per_day: 3,
  allow_self_reschedule: true,
  reschedule_min_days_before: 2,
};

function formatDateTimeWIB(iso?: string | null): string {
  if (!iso) return '';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  return new Intl.DateTimeFormat('id-ID', {
    timeZone: 'Asia/Jakarta',
    day: 'numeric',
    month: 'long',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  }).format(d) + ' WIB';
}

export function PublicReservationStatusPage() {
  const { reservSlug } = useParams<{ reservSlug: string }>();
  const [copied, setCopied] = useState(false);

  const normalizedCode = useMemo(() => {
    const raw = decodeURIComponent(reservSlug ?? '').trim();
    return raw.replace(/^reserv-/i, '').toUpperCase();
  }, [reservSlug]);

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
    queryKey: ['public-wq-cms', 0],
    queryFn: () => publicWisataQuranApi.getCMS(undefined, 'wisata-quran'),
    staleTime: 60_000,
  });

  const bookingQ = useQuery<PublicBookingStatusResult, APIError>({
    queryKey: ['public-wq-booking-private', normalizedCode],
    queryFn: () => publicWisataQuranApi.getBookingStatus(normalizedCode),
    enabled: Boolean(normalizedCode),
    retry: false,
    refetchInterval: 30_000,
  });

  const slotsQ = useQuery({
    queryKey: ['public-wq-slots-resched', bookingQ.data?.visit_date?.slice(0, 7) ?? ''],
    queryFn: () => publicWisataQuranApi.getCalendar(bookingQ.data?.visit_date?.slice(0, 7)),
    enabled: Boolean(bookingQ.data?.booking_code),
    staleTime: 60_000,
  });

  const cms = cmsQ.data ?? FALLBACK_CMS_PARTIAL;
  const booking = bookingQ.data;
  const brandTitle =
    cms.brand_name?.trim() || brandingQ.data?.brand_name || brandingQ.data?.tenant_name || 'Syaamil Quran';
  const brandLogo = cms.brand_logo_url?.trim()
    ? resolvePublicMediaUrl(cms.brand_logo_url)
    : brandingQ.data?.logo_url
      ? resolvePublicMediaUrl(brandingQ.data.logo_url)
      : '/syaamil-group-logo.svg';

  // Apply CMS favicon & dynamic page title
  useEffect(() => {
    const prevTitle = document.title;
    const iconLink = document.querySelector<HTMLLinkElement>('link[rel="icon"]');
    const appleLink = document.querySelector<HTMLLinkElement>('link[rel="apple-touch-icon"]');
    const prevIconHref = iconLink?.getAttribute('href') ?? '/pwa-icon.svg';
    const prevIconType = iconLink?.getAttribute('type') ?? 'image/svg+xml';
    const prevAppleHref = appleLink?.getAttribute('href') ?? '/pwa-icon.svg';

    document.title = booking
      ? `Status Reservasi ${booking.booking_code} • Wisata Qur'an`
      : `Status Reservasi • Wisata Qur'an`;

    const customFavicon = cms.favicon_url ? resolvePublicMediaUrl(cms.favicon_url) : '';
    if (customFavicon) {
      const lowerPath = customFavicon.split('?')[0].split('#')[0].toLowerCase();
      const mimeType = lowerPath.endsWith('.svg')
        ? 'image/svg+xml'
        : lowerPath.endsWith('.ico')
          ? 'image/x-icon'
          : lowerPath.endsWith('.webp')
            ? 'image/webp'
            : 'image/png';
      if (iconLink) {
        iconLink.setAttribute('href', customFavicon);
        iconLink.setAttribute('type', mimeType);
      }
      if (appleLink) {
        appleLink.setAttribute('href', customFavicon);
      }
    }

    return () => {
      document.title = prevTitle;
      if (iconLink) {
        iconLink.setAttribute('href', prevIconHref);
        iconLink.setAttribute('type', prevIconType);
      }
      if (appleLink) {
        appleLink.setAttribute('href', prevAppleHref);
      }
    };
  }, [cms.favicon_url, booking]);

  const shareUrl = typeof window !== 'undefined' ? window.location.href : booking?.status_url ?? '';
  const waDigits = (cms.cs_whatsapp || '').replace(/\D/g, '').replace(/^0/, '62');
  const csWaHref = waDigits
    ? `https://wa.me/${waDigits}?text=${encodeURIComponent(
        `Assalamu'alaikum, saya ingin menanyakan status reservasi Wisata Qur'an kode ${booking?.booking_code || normalizedCode}.`,
      )}`
    : '';

  const handleCopyLink = async () => {
    if (!shareUrl) return;
    try {
      await navigator.clipboard.writeText(shareUrl);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2500);
    } catch {
      // ignore
    }
  };

  const isApproved = booking?.approval_status === 'APPROVED';
  const isWaitingPayment = booking?.approval_status === 'WAITING_PAYMENT';
  const isPaymentSubmitted = booking?.approval_status === 'PAYMENT_SUBMITTED';
  const isPending = booking?.approval_status === 'PENDING_CONFIRMATION';
  const isRejectedOrCancelled =
    booking?.approval_status === 'REJECTED' || booking?.approval_status === 'CANCELLED';
  const scheduleConfirmed = isApproved || isWaitingPayment || isPaymentSubmitted;

  return (
    <div className="min-h-screen bg-gradient-to-b from-emerald-50/70 via-white to-slate-50 text-slate-900">
      {/* Compact Brand Header */}
      <header className="sticky top-0 z-30 bg-white/90 backdrop-blur-md border-b border-emerald-100">
        <div className="max-w-3xl mx-auto px-4 sm:px-6 h-16 flex items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <img
              src={brandLogo}
              alt={brandTitle}
              className="h-9 w-9 rounded-xl object-contain bg-emerald-50 p-1 border border-emerald-100 shrink-0"
            />
            <div className="min-w-0">
              <div className="font-extrabold text-sm sm:text-base text-emerald-950 truncate">
                Status Reservasi Wisata Qur&apos;an
              </div>
              <div className="text-[11px] text-emerald-700 font-medium truncate">
                Tautan Pribadi Pemesan • {brandTitle}
              </div>
            </div>
          </div>

          <Link
            to="/wisata-quran"
            className="inline-flex items-center gap-1.5 rounded-xl border border-emerald-200 bg-emerald-50/70 hover:bg-emerald-100 text-emerald-800 px-3 py-1.5 text-xs font-bold transition shrink-0"
          >
            <ArrowLeft className="h-3.5 w-3.5" /> Beranda
          </Link>
        </div>
      </header>

      <main className="max-w-3xl mx-auto px-4 sm:px-6 py-8 space-y-5">
        {bookingQ.isLoading ? (
          <div className="rounded-2xl border border-slate-200 bg-white p-10 text-center space-y-3 shadow-sm">
            <RefreshCw className="h-7 w-7 text-emerald-600 animate-spin mx-auto" />
            <div className="text-sm font-bold text-slate-700">Memuat status reservasi Anda...</div>
            <div className="text-xs text-slate-400 font-mono">{normalizedCode}</div>
          </div>
        ) : bookingQ.isError || !booking ? (
          <div className="rounded-2xl border border-rose-200 bg-white p-8 text-center space-y-4 shadow-sm">
            <XCircle className="h-10 w-10 text-rose-500 mx-auto" />
            <div className="space-y-1">
              <h1 className="text-lg font-extrabold text-slate-900">
                {bookingQ.error?.status && bookingQ.error.status >= 500
                  ? 'Gangguan Sementara Memuat Status Reservasi'
                  : 'Tautan Reservasi Tidak Ditemukan'}
              </h1>
              <p className="text-xs text-slate-600 max-w-md mx-auto">
                {bookingQ.error?.status && bookingQ.error.status >= 500
                  ? 'Server sedang memproses pembaruan atau mengalami gangguan sementara. Silakan klik tombol Muat Ulang di bawah beberapa saat lagi.'
                  : "Pastikan Anda membuka tautan lengkap yang dikirimkan melalui WhatsApp resmi tim Wisata Qur'an. Demi privasi pemesan, data reservasi hanya dapat diakses melalui tautan pribadi tersebut."}
              </p>
            </div>
            <div className="flex flex-wrap items-center justify-center gap-2 pt-2">
              <button
                type="button"
                onClick={() => void bookingQ.refetch()}
                className="inline-flex items-center gap-1.5 rounded-xl border border-slate-300 bg-white hover:bg-slate-50 text-slate-800 px-4 py-2 text-xs font-bold"
              >
                <RefreshCw className="h-4 w-4" /> Muat Ulang
              </button>
              <Link
                to="/wisata-quran"
                className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-700 hover:bg-emerald-800 text-white px-4 py-2 text-xs font-bold"
              >
                <CalendarCheck2 className="h-4 w-4" /> Buka Halaman Wisata Qur&apos;an
              </Link>
              {csWaHref && (
                <a
                  href={csWaHref}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex items-center gap-1.5 rounded-xl border border-emerald-300 bg-emerald-50 hover:bg-emerald-100 text-emerald-800 px-4 py-2 text-xs font-bold"
                >
                  <MessageCircle className="h-4 w-4" /> Hubungi CS via WhatsApp
                </a>
              )}
            </div>
          </div>
        ) : (
          <>
            {/* Status Hero Card */}
            <div
              className={`rounded-2xl border-2 p-5 sm:p-6 shadow-sm space-y-4 ${
                isApproved
                  ? 'bg-emerald-50/90 border-emerald-400'
                  : isPaymentSubmitted
                    ? 'bg-indigo-50/90 border-indigo-400'
                    : isWaitingPayment || isPending
                      ? 'bg-amber-50/90 border-amber-400'
                      : 'bg-rose-50/90 border-rose-300'
              }`}
            >
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div className="flex items-start gap-3">
                  <div
                    className={`p-2.5 rounded-xl shrink-0 ${
                      isApproved
                        ? 'bg-emerald-600 text-white'
                        : isPaymentSubmitted
                          ? 'bg-indigo-600 text-white'
                          : isWaitingPayment || isPending
                            ? 'bg-amber-500 text-white'
                            : 'bg-rose-600 text-white'
                    }`}
                  >
                    {isApproved ? (
                      <CheckCircle2 className="h-6 w-6" />
                    ) : isWaitingPayment || isPaymentSubmitted || isPending ? (
                      <Hourglass className="h-6 w-6" />
                    ) : (
                      <XCircle className="h-6 w-6" />
                    )}
                  </div>
                  <div>
                    <div className="text-[11px] font-extrabold uppercase tracking-wider text-slate-600">
                      Status Konfirmasi Reservasi Anda
                    </div>
                    <h1 className="text-lg sm:text-xl font-black text-slate-900 mt-0.5">{booking.status_label}</h1>
                    <p className="text-xs text-slate-700 mt-1 leading-relaxed">
                      {isApproved
                        ? 'Jadwal kunjungan & alokasi stok paket rombongan Anda sudah resmi dikunci. Mohon hadir 15 menit sebelum sesi dimulai.'
                        : isPaymentSubmitted
                          ? 'Konfirmasi pembayaran Anda sudah kami terima dan timer 24 jam dijeda sementara hingga Tim Keuangan selesai memverifikasi mutasi.'
                          : isWaitingPayment
                            ? 'Jadwal Anda telah dikonfirmasi & stok paket telah di-booking sementara (24 jam). Silakan lakukan transfer (Bayar Penuh atau DP) lalu klik tombol Konfirmasi Pembayaran di bawah.'
                            : isPending
                              ? 'Tim PIC & SPV Event kami sedang memverifikasi jadwal dan menyiapkan pendamping. Slot Anda telah diamankan sementara agar tidak terjadi double booking.'
                              : 'Pengajuan jadwal ini tidak aktif / dibatalkan. Anda dapat mengajukan jadwal baru di halaman kalender.'}
                    </p>
                  </div>
                </div>

                <div className="flex flex-col items-end gap-1.5 shrink-0">
                  <span className="font-mono text-xs sm:text-sm font-black px-3 py-1 rounded-xl bg-white border border-slate-300 shadow-2xs">
                    {booking.booking_code}
                  </span>
                  <button
                    type="button"
                    onClick={() => void bookingQ.refetch()}
                    className="inline-flex items-center gap-1 text-[11px] font-bold text-slate-600 hover:text-slate-900"
                  >
                    <RefreshCw className={`h-3 w-3 ${bookingQ.isFetching ? 'animate-spin' : ''}`} />
                    Segarkan Status
                  </button>
                </div>
              </div>

              {/* 4-Step Visual Progress Tracker */}
              {!isRejectedOrCancelled && (
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 pt-2 border-t border-black/10 text-[11px]">
                  <div className="rounded-xl bg-white/80 p-2.5 border border-emerald-200 flex items-center gap-2">
                    <span className="h-5 w-5 rounded-full bg-emerald-600 text-white text-[10px] font-black flex items-center justify-center shrink-0">
                      ✓
                    </span>
                    <div className="min-w-0">
                      <div className="font-extrabold text-emerald-900 truncate">1. Diterima</div>
                      <div className="text-[10px] text-slate-500 truncate">Slot Diamankan</div>
                    </div>
                  </div>
                  <div
                    className={`rounded-xl p-2.5 border flex items-center gap-2 ${
                      scheduleConfirmed
                        ? 'bg-white/80 border-emerald-200'
                        : 'bg-amber-100/90 border-amber-400 ring-1 ring-amber-400'
                    }`}
                  >
                    <span
                      className={`h-5 w-5 rounded-full text-[10px] font-black flex items-center justify-center shrink-0 ${
                        scheduleConfirmed ? 'bg-emerald-600 text-white' : 'bg-amber-500 text-white'
                      }`}
                    >
                      {scheduleConfirmed ? '✓' : '2'}
                    </span>
                    <div className="min-w-0">
                      <div className="font-extrabold text-slate-900 truncate">2. Jadwal</div>
                      <div className="text-[10px] text-slate-600 truncate">
                        {scheduleConfirmed ? 'Dikonfirmasi WA' : 'Cek SPV'}
                      </div>
                    </div>
                  </div>
                  <div
                    className={`rounded-xl p-2.5 border flex items-center gap-2 ${
                      isApproved
                        ? 'bg-white/80 border-emerald-200'
                        : isPaymentSubmitted
                          ? 'bg-indigo-100 border-indigo-400 ring-1 ring-indigo-400'
                          : isWaitingPayment
                            ? 'bg-amber-100/90 border-amber-400 ring-1 ring-amber-400'
                            : 'bg-white/50 border-slate-200 text-slate-400'
                    }`}
                  >
                    <span
                      className={`h-5 w-5 rounded-full text-[10px] font-black flex items-center justify-center shrink-0 ${
                        isApproved
                          ? 'bg-emerald-600 text-white'
                          : isPaymentSubmitted
                            ? 'bg-indigo-600 text-white'
                            : isWaitingPayment
                              ? 'bg-amber-500 text-white'
                              : 'bg-slate-200 text-slate-500'
                      }`}
                    >
                      {isApproved ? '✓' : '3'}
                    </span>
                    <div className="min-w-0">
                      <div className="font-extrabold text-slate-900 truncate">3. Pembayaran</div>
                      <div className="text-[10px] text-slate-600 truncate">
                        {isApproved
                          ? booking.payment_status === 'DP_PAID'
                            ? 'DP Terverifikasi'
                            : 'Terverifikasi'
                          : isPaymentSubmitted
                            ? 'Cek Keuangan'
                            : isWaitingPayment
                              ? 'Booking 24 Jam'
                              : 'Menunggu'}
                      </div>
                    </div>
                  </div>
                  <div
                    className={`rounded-xl p-2.5 border flex items-center gap-2 ${
                      isApproved
                        ? 'bg-emerald-600 text-white border-emerald-700 shadow-xs'
                        : 'bg-white/50 border-slate-200 text-slate-400'
                    }`}
                  >
                    <span
                      className={`h-5 w-5 rounded-full text-[10px] font-black flex items-center justify-center shrink-0 ${
                        isApproved ? 'bg-white text-emerald-700' : 'bg-slate-200 text-slate-500'
                      }`}
                    >
                      {isApproved ? '✓' : '4'}
                    </span>
                    <div className="min-w-0">
                      <div className="font-extrabold truncate">4. Terkunci</div>
                      <div className={`text-[10px] truncate ${isApproved ? 'text-emerald-100' : 'text-slate-400'}`}>
                        {isApproved ? 'Siap Berkunjung' : 'Menunggu'}
                      </div>
                    </div>
                  </div>
                </div>
              )}

              {isPending && booking.hold_expires_at && (
                <div className="rounded-xl bg-white/80 border border-amber-200 px-3.5 py-2 text-[11px] text-amber-900 flex items-center gap-2">
                  <Clock className="h-4 w-4 text-amber-600 shrink-0" />
                  <span>
                    Slot Anda diamankan sementara hingga <strong>{formatDateTimeWIB(booking.hold_expires_at)}</strong>{' '}
                    sambil menunggu konfirmasi tim PIC &amp; SPV Event.
                  </span>
                </div>
              )}
            </div>

            {/* Pembayaran Paket & Tombol Konfirmasi Pembayaran */}
            <PublicPaymentConfirmationCard
              booking={booking}
              onUpdated={() => {
                void bookingQ.refetch();
              }}
            />

            {/* Detail Reservasi Card */}
            <div className="rounded-2xl border border-slate-200 bg-white p-5 sm:p-6 shadow-sm space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-3">
                <h2 className="font-extrabold text-sm text-slate-900">Rincian Kunjungan Rombongan</h2>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => void handleCopyLink()}
                    className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 hover:bg-slate-50 px-3 py-1.5 text-xs font-bold text-slate-700"
                  >
                    {copied ? <Check className="h-3.5 w-3.5 text-emerald-600" /> : <Copy className="h-3.5 w-3.5" />}
                    {copied ? 'Tautan Tersalin' : 'Salin Tautan'}
                  </button>
                  <button
                    type="button"
                    onClick={() => downloadBookingICS(booking, cms.location_address)}
                    className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-700 hover:bg-emerald-800 text-white px-3 py-1.5 text-xs font-bold"
                  >
                    Simpan (.ics)
                  </button>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
                <div className="rounded-xl bg-slate-50 p-3 border border-slate-100">
                  <span className="text-slate-500 block">Lembaga / Rombongan</span>
                  <strong className="text-slate-900 text-sm">
                    {booking.visitor_org_name}
                    {booking.visitor_origin_city ? ` (${booking.visitor_origin_city})` : ''}
                  </strong>
                  <div className="text-[11px] text-slate-500 mt-0.5">PIC Rombongan: {booking.visitor_contact_name}</div>
                </div>
                <div className="rounded-xl bg-slate-50 p-3 border border-slate-100">
                  <span className="text-slate-500 block">Tanggal &amp; Sesi Kunjungan</span>
                  <strong className="text-slate-900 text-sm">{formatIndonesianDate(booking.visit_date)}</strong>
                  <div className="text-[11px] text-emerald-700 font-bold mt-0.5">
                    {booking.slot_label} ({booking.start_time} – {booking.end_time} WIB)
                  </div>
                </div>
                <div className="rounded-xl bg-slate-50 p-3 border border-slate-100">
                  <span className="text-slate-500 block">Peserta &amp; Kendaraan</span>
                  <strong className="text-slate-900">
                    {booking.visitor_count} orang • {booking.vehicle_type || 'Kendaraan'} ({booking.vehicle_count} unit)
                  </strong>
                  {booking.package_name && (
                    <div className="text-[11px] text-emerald-800 font-semibold mt-0.5">
                      Paket: {booking.package_name}
                      {booking.estimated_package_total > 0
                        ? ` (Est. ${formatCurrency(booking.estimated_package_total)})`
                        : ''}
                    </div>
                  )}
                </div>
                <div className="rounded-xl bg-slate-50 p-3 border border-slate-100">
                  <span className="text-slate-500 block">PIC Pendamping &amp; Lokasi</span>
                  <strong className="text-slate-900">{booking.pic_name || 'Menunggu penugasan PIC'}</strong>
                  <div className="text-[11px] text-slate-500 mt-0.5">{cms.location_address}</div>
                </div>
              </div>

              {booking.approval_notes && (
                <div className="rounded-xl bg-indigo-50/70 border border-indigo-200 px-3.5 py-2.5 text-xs text-indigo-950">
                  <strong>Catatan SPV Event:</strong> {booking.approval_notes}
                </div>
              )}

              {booking.cancel_reason && (
                <div className="rounded-xl bg-rose-50 border border-rose-200 px-3.5 py-2.5 text-xs text-rose-900">
                  <strong>Alasan Penolakan / Pembatalan:</strong> {booking.cancel_reason}
                </div>
              )}

              <PublicBookingActionsCard
                booking={booking}
                slots={slotsQ.data?.slots ?? []}
                cms={cms}
                onUpdated={() => {
                  void bookingQ.refetch();
                }}
              />
            </div>

            {/* Privacy Footer & CS WA */}
            <div className="rounded-2xl border border-emerald-200/80 bg-white p-4 flex flex-wrap items-center justify-between gap-3 text-xs">
              <div className="flex items-center gap-2 text-slate-600">
                <ShieldCheck className="h-4 w-4 text-emerald-600 shrink-0" />
                <span>Halaman ini bersifat pribadi khusus untuk kode reservasi Anda.</span>
              </div>
              {csWaHref && (
                <a
                  href={csWaHref}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white px-3.5 py-2 font-bold shadow-xs transition"
                >
                  <MessageCircle className="h-4 w-4" /> Hubungi CS via WhatsApp
                </a>
              )}
            </div>
          </>
        )}
      </main>
    </div>
  );
}
