import { AppDateInput } from '../ui/AppDateInput';
import { useState, type FormEvent } from 'react';
import {
  CalendarClock,
  CalendarPlus,
  CheckCircle2,
  ChevronDown,
  Clock,
  Gift,
  HelpCircle,
  MapPin,
  MessageCircle,
  Sparkles,
  Star,
  Tag,
} from 'lucide-react';
import { APIError } from '../../lib/api';
import {
  isLPSectionVisible,
  publicWisataQuranApi,
  resolvePublicMediaUrl,
  type EventPackageItem,
  type EventSlotTemplate,
  type LPCMSConfig,
  type PublicBookingStatusResult,
  type PublicPromoHighlight,
} from '../../lib/backoffice/eventCalendarApi';
import { mediaFitClassName, parseMediaFitMode } from '../../lib/mediaFit';
import { formatCurrency } from '../../lib/format';

export function downloadBookingICS(booking: PublicBookingStatusResult, locationAddress?: string) {
  const dateCompact = booking.visit_date.replace(/-/g, '');
  const sTime = (booking.start_time || '08:30').replace(':', '') + '00';
  const eTime = (booking.end_time || '11:00').replace(':', '') + '00';
  const lines = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//SYSPro POS//Wisata Quran//ID',
    'BEGIN:VEVENT',
    `UID:${booking.booking_code}@wisataquran.syspro`,
    `DTSTART;TZID=Asia/Jakarta:${dateCompact}T${sTime}`,
    `DTEND;TZID=Asia/Jakarta:${dateCompact}T${eTime}`,
    `SUMMARY:Wisata Quran - ${booking.visitor_org_name} (${booking.booking_code})`,
    `DESCRIPTION:Kode Booking: ${booking.booking_code}\\nPeserta: ${booking.visitor_count} orang\\nPaket: ${booking.package_name || 'Tanpa paket'}\\nPIC: ${booking.pic_name || 'Tim Wisata Quran'}`,
    `LOCATION:${locationAddress || 'Galeri & Percetakan Syaamil Quran'}`,
    'END:VEVENT',
    'END:VCALENDAR',
  ];
  const blob = new Blob([lines.join('\r\n')], { type: 'text/calendar;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `WisataQuran-${booking.booking_code}.ics`;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}

export function PublicPromoShowcase({
  cms,
  promos,
}: {
  cms: LPCMSConfig;
  promos: PublicPromoHighlight[];
}) {
  if (!cms.show_promo_section || promos.length === 0) return null;

  return (
    <section id="promo-aktif" className="space-y-4">
      <div className="flex flex-wrap items-end justify-between gap-2">
        <div>
          <span className="inline-flex items-center gap-1.5 rounded-full bg-orange-100 text-orange-800 px-3 py-1 text-[11px] font-extrabold uppercase tracking-wider">
            <Tag className="w-3.5 h-3.5" /> Promo Resmi Galeri &amp; Toko
          </span>
          <h2 className="text-2xl font-extrabold text-slate-900 mt-1.5">{cms.promo_section_title}</h2>
          {cms.promo_section_subtitle && (
            <p className="text-sm text-slate-500 mt-0.5">{cms.promo_section_subtitle}</p>
          )}
        </div>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
        {promos.map((pr) => (
          <div
            key={pr.promotion_id}
            className="rounded-2xl border border-orange-200/80 bg-white shadow-sm overflow-hidden flex flex-col justify-between hover:shadow-md transition"
          >
            <div>
              {pr.public_banner_url ? (() => {
                const bannerFit = parseMediaFitMode(pr.public_banner_url, 'cover');
                const bannerSrc = resolvePublicMediaUrl(pr.public_banner_url);
                return (
                  <div className="relative h-44 w-full bg-slate-900 overflow-hidden">
                    {bannerFit === 'contain' && (
                      <img
                        src={bannerSrc}
                        alt=""
                        aria-hidden="true"
                        className="absolute inset-0 h-full w-full object-cover opacity-30 blur-xl scale-110 pointer-events-none"
                      />
                    )}
                    <img
                      src={bannerSrc}
                      alt={pr.promotion_name}
                      className={`relative z-10 h-full w-full ${mediaFitClassName(bannerFit)}`}
                    />
                    <span className="absolute top-3 left-3 z-20 px-2.5 py-1 rounded-full bg-orange-600 text-white text-[10px] font-black shadow">
                      {pr.public_badge || pr.benefit_type.toUpperCase()}
                    </span>
                  </div>
                );
              })() : (
                <div className="px-4 pt-4 flex items-center justify-between gap-2">
                  <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-gradient-to-r from-orange-500 to-amber-500 text-white text-[10px] font-black">
                    <Sparkles className="w-3 h-3" /> {pr.public_badge || pr.benefit_type.toUpperCase()}
                  </span>
                  <span
                    className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${
                      pr.is_upcoming
                        ? 'bg-sky-100 text-sky-700'
                        : 'bg-emerald-100 text-emerald-700'
                    }`}
                  >
                    {pr.is_upcoming ? 'Segera Hadir' : 'Berlangsung'}
                  </span>
                </div>
              )}

              <div className="p-4 space-y-2">
                <div className="text-[11px] font-bold text-orange-600">{pr.benefit_summary}</div>
                <h3 className="font-extrabold text-base text-slate-900 leading-snug">{pr.promotion_name}</h3>
                {pr.public_summary && (
                  <p className="text-xs text-slate-600 leading-relaxed">{pr.public_summary}</p>
                )}
                <div className="pt-1 flex flex-wrap gap-1.5 text-[11px] text-slate-500">
                  <span className="inline-flex items-center gap-1 bg-slate-100 px-2 py-0.5 rounded-md font-semibold">
                    <Clock className="w-3 h-3 text-slate-400" />
                    {pr.start_date} s/d {pr.end_date || 'Berlaku Terus'}
                  </span>
                  {pr.discount_code && (
                    <span className="bg-amber-100 text-amber-900 px-2 py-0.5 rounded-md font-mono font-bold">
                      Kode: {pr.discount_code}
                    </span>
                  )}
                  {pr.min_purchase_amount > 0 && (
                    <span className="bg-slate-100 px-2 py-0.5 rounded-md font-semibold">
                      Min. belanja {formatCurrency(pr.min_purchase_amount)}
                    </span>
                  )}
                </div>
              </div>
            </div>

            <div className="px-4 py-3 bg-orange-50/60 border-t border-orange-100 flex items-center justify-between text-xs">
              <span className="font-bold text-orange-800">{pr.public_cta_label || 'Berlaku Saat Berkunjung'}</span>
              <a href="#kalender-wisata" className="font-extrabold text-emerald-700 hover:underline">
                Jadwalkan →
              </a>
            </div>
          </div>
        ))}
      </div>
    </section>
  );
}

export function PublicPackagesShowcase({
  show,
  packages,
}: {
  show: boolean;
  packages: EventPackageItem[];
}) {
  if (!show || packages.length === 0) return null;

  return (
    <section id="paket-mushaf" className="space-y-4">
      <div>
        <span className="inline-flex items-center gap-1.5 rounded-full bg-emerald-100 text-emerald-800 px-3 py-1 text-[11px] font-extrabold uppercase tracking-wider">
          <Gift className="w-3.5 h-3.5" /> Pilihan Paket Rombongan
        </span>
        <h2 className="text-2xl font-extrabold text-slate-900 mt-1.5">Paket Mushaf Wisata Qur&apos;an</h2>
        <p className="text-sm text-slate-500 mt-0.5">
          Pilih paket mushaf sesuai kebutuhan rombongan saat mengisi formulir reservasi kunjungan.
        </p>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3">
        {packages.map((pkg) => (
          <div
            key={pkg.package_id}
            className={`rounded-2xl border p-4 flex flex-col justify-between gap-3 transition ${
              !pkg.is_available
                ? 'bg-slate-50 border-slate-200 opacity-70'
                : 'bg-white border-emerald-200/80 shadow-sm hover:border-emerald-400 hover:shadow'
            }`}
          >
            <div className="space-y-1.5">
              <div className="flex items-center justify-between gap-1">
                <div className="flex items-center gap-1">
                  <span className="text-[10px] font-mono font-bold text-slate-400">{pkg.package_code}</span>
                  {pkg.package_tier === 'VIP' && (
                    <span className="px-1.5 py-0.5 rounded-full bg-amber-400 text-slate-950 text-[9px] font-black">
                      ⭐ VIP
                    </span>
                  )}
                </div>
                {!pkg.is_available ? (
                  <span className="px-2 py-0.5 rounded-full bg-rose-100 text-rose-700 text-[10px] font-black">
                    HABIS
                  </span>
                ) : (
                  <span className="px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-700 text-[10px] font-bold">
                    Tersedia
                  </span>
                )}
              </div>
              <div className="font-extrabold text-sm text-slate-900 leading-snug">{pkg.package_name}</div>
              {pkg.description && <p className="text-[11px] text-slate-500 leading-relaxed">{pkg.description}</p>}
            </div>
            <div className="pt-2 border-t border-slate-100">
              <div className="text-base font-black text-emerald-700">
                {pkg.price_per_pax > 0 ? `${formatCurrency(pkg.price_per_pax)}/pax` : 'Gratis / Tanpa Paket'}
              </div>
            </div>
          </div>
        ))}
      </div>
    </section>
  );
}

export function PublicItinerarySection({ cms }: { cms: LPCMSConfig }) {
  if (!cms.itinerary || cms.itinerary.length === 0) return null;

  return (
    <section id="alur-kunjungan" className="space-y-4">
      <div>
        <h2 className="text-2xl font-extrabold text-slate-900">Alur Pengalaman Kunjungan</h2>
        <p className="text-sm text-slate-500">Rangkaian aktivitas edukatif rombongan selama berkunjung.</p>
      </div>
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        {cms.itinerary.map((item, idx) => (
          <div
            key={idx}
            className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm space-y-2 relative overflow-hidden"
          >
            <div className="flex items-center justify-between">
              <span className="w-8 h-8 rounded-xl bg-emerald-600 text-white font-black text-sm flex items-center justify-center">
                {item.step || idx + 1}
              </span>
              {item.duration && (
                <span className="text-[11px] font-bold text-emerald-700 bg-emerald-50 px-2.5 py-0.5 rounded-full">
                  {item.duration}
                </span>
              )}
            </div>
            <h3 className="font-extrabold text-sm text-slate-900">{item.title}</h3>
            <p className="text-xs text-slate-600 leading-relaxed">{item.description}</p>
          </div>
        ))}
      </div>
    </section>
  );
}

export function PublicGalleryTestimonialsSection({
  cms,
  part = 'all',
}: {
  cms: LPCMSConfig;
  part?: 'all' | 'gallery' | 'testimonials';
}) {
  const hasGallery =
    (part === 'all' || part === 'gallery') && isLPSectionVisible(cms, 'gallery') && (cms.gallery?.length ?? 0) > 0;
  const hasTesti =
    (part === 'all' || part === 'testimonials') &&
    isLPSectionVisible(cms, 'testimonials') &&
    (cms.testimonials?.length ?? 0) > 0;
  if (!hasGallery && !hasTesti) return null;

  return (
    <section className="space-y-8">
      {hasGallery && (
        <div className="space-y-4">
          <h2 className="text-2xl font-extrabold text-slate-900">Galeri Dokumentasi Rombongan</h2>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
            {cms.gallery
              .filter((g) => g.image_url)
              .map((g, idx) => {
                const galFit = parseMediaFitMode(g.image_url, 'cover');
                const galSrc = resolvePublicMediaUrl(g.image_url);
                return (
                  <div key={idx} className="rounded-2xl overflow-hidden border border-slate-200 bg-white shadow-sm">
                    <div className="relative h-52 w-full bg-slate-900 overflow-hidden">
                      {galFit === 'contain' && (
                        <img
                          src={galSrc}
                          alt=""
                          aria-hidden="true"
                          className="absolute inset-0 h-full w-full object-cover opacity-30 blur-xl scale-110 pointer-events-none"
                        />
                      )}
                      <img
                        src={galSrc}
                        alt={g.caption || 'Galeri Wisata Quran'}
                        className={`relative z-10 h-full w-full ${mediaFitClassName(galFit)}`}
                      />
                    </div>
                    {g.caption && <div className="p-3 text-xs font-semibold text-slate-700">{g.caption}</div>}
                  </div>
                );
              })}
          </div>
        </div>
      )}

      {hasTesti && (
        <div className="space-y-4">
          <h2 className="text-2xl font-extrabold text-slate-900">Kesan &amp; Testimoni Lembaga</h2>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {cms.testimonials.map((t, idx) => (
              <div
                key={idx}
                className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm flex flex-col justify-between gap-3"
              >
                <div className="space-y-2">
                  <div className="flex items-center gap-0.5 text-amber-400">
                    {Array.from({ length: Math.min(5, Math.max(1, t.rating || 5)) }).map((_, i) => (
                      <Star key={i} className="w-4 h-4 fill-amber-400" />
                    ))}
                  </div>
                  <p className="text-sm text-slate-700 italic leading-relaxed">&ldquo;{t.quote}&rdquo;</p>
                </div>
                <div className="pt-2 border-t border-slate-100">
                  <div className="font-extrabold text-xs text-slate-900">{t.name}</div>
                  <div className="text-[11px] text-emerald-700 font-semibold">{t.organization}</div>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}
    </section>
  );
}

export function PublicFAQLocationSection({ cms }: { cms: LPCMSConfig }) {
  const [openFaq, setOpenFaq] = useState<number | null>(0);

  const showFaq = isLPSectionVisible(cms, 'faq') && (cms.faqs?.length ?? 0) > 0;
  const showLoc = isLPSectionVisible(cms, 'location');
  if (!showFaq && !showLoc) return null;

  const waDigits = (cms.cs_whatsapp || '').replace(/\D/g, '').replace(/^0/, '62');
  const waHref = waDigits ? `https://wa.me/${waDigits}?text=${encodeURIComponent('Assalamu\'alaikum, saya ingin bertanya tentang reservasi Wisata Quran.')}` : '';

  return (
    <section id="lokasi-faq" className="grid grid-cols-1 lg:grid-cols-12 gap-6">
      {showFaq && (
        <div className={`${showLoc ? 'lg:col-span-7' : 'lg:col-span-12'} space-y-3`}>
          <h2 className="text-xl font-extrabold text-slate-900 flex items-center gap-2">
            <HelpCircle className="w-5 h-5 text-emerald-600" /> Pertanyaan yang Sering Diajukan (FAQ)
          </h2>
          <div className="space-y-2">
            {cms.faqs.map((faq, idx) => {
              const opened = openFaq === idx;
              return (
                <div key={idx} className="rounded-xl border border-slate-200 bg-white overflow-hidden">
                  <button
                    type="button"
                    onClick={() => setOpenFaq(opened ? null : idx)}
                    className="w-full px-4 py-3 text-left flex items-center justify-between gap-3 text-sm font-bold text-slate-900 hover:bg-slate-50"
                  >
                    <span>{faq.question}</span>
                    <ChevronDown
                      className={`w-4 h-4 text-slate-400 transition-transform shrink-0 ${opened ? 'rotate-180' : ''}`}
                    />
                  </button>
                  {opened && (
                    <div className="px-4 pb-3.5 text-xs text-slate-600 leading-relaxed border-t border-slate-100 pt-2.5">
                      {faq.answer}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </div>
      )}

      {showLoc && (
      <div className={`${showFaq ? 'lg:col-span-5' : 'lg:col-span-12'} space-y-3`}>
        <h2 className="text-xl font-extrabold text-slate-900 flex items-center gap-2">
          <MapPin className="w-5 h-5 text-rose-600" /> Lokasi &amp; Layanan Informasi
        </h2>
        <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm space-y-3 text-xs">
          <div>
            <div className="font-bold text-slate-400 uppercase text-[10px]">Alamat Galeri &amp; Percetakan</div>
            <p className="text-sm font-semibold text-slate-800 mt-0.5 leading-relaxed">{cms.location_address}</p>
          </div>
          {cms.cs_operational_hours && (
            <div>
              <div className="font-bold text-slate-400 uppercase text-[10px]">Jam Operasional</div>
              <p className="text-slate-700 font-semibold mt-0.5">{cms.cs_operational_hours}</p>
            </div>
          )}
          {(cms.cs_phone || cms.cs_email) && (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 pt-0.5">
              {cms.cs_phone && (
                <div>
                  <div className="font-bold text-slate-400 uppercase text-[10px]">Telepon Kantor</div>
                  <p className="text-slate-700 font-semibold mt-0.5">{cms.cs_phone}</p>
                </div>
              )}
              {cms.cs_email && (
                <div>
                  <div className="font-bold text-slate-400 uppercase text-[10px]">Email Resmi</div>
                  <p className="text-slate-700 font-semibold mt-0.5">{cms.cs_email}</p>
                </div>
              )}
            </div>
          )}
          {cms.maps_embed_url && (
            <div className="rounded-xl overflow-hidden border border-slate-200 h-44 w-full bg-slate-100">
              <iframe
                src={cms.maps_embed_url}
                title="Peta Lokasi Wisata Qur'an"
                loading="lazy"
                referrerPolicy="no-referrer-when-downgrade"
                className="w-full h-full border-0"
              />
            </div>
          )}
          <div className="flex flex-wrap gap-2 pt-1">
            {cms.maps_url && (
              <a
                href={cms.maps_url}
                target="_blank"
                rel="noreferrer"
                className="inline-flex items-center gap-1.5 rounded-xl border border-slate-300 hover:bg-slate-50 px-3.5 py-2 font-bold text-slate-800"
              >
                <MapPin className="w-3.5 h-3.5 text-rose-600" /> Buka Google Maps
              </a>
            )}
            {waHref && (
              <a
                href={waHref}
                target="_blank"
                rel="noreferrer"
                className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white px-4 py-2 font-bold shadow-sm"
              >
                <MessageCircle className="w-3.5 h-3.5" /> Hubungi CS WhatsApp
              </a>
            )}
          </div>
        </div>
      </div>
      )}
    </section>
  );
}

export function PublicBookingActionsCard({
  booking,
  slots,
  cms,
  onUpdated,
}: {
  booking: PublicBookingStatusResult;
  slots: EventSlotTemplate[];
  cms?: LPCMSConfig | null;
  onUpdated: (next: PublicBookingStatusResult) => void;
}) {
  const [openResched, setOpenResched] = useState(false);
  const [phoneLast4, setPhoneLast4] = useState('');
  const [reqDate, setReqDate] = useState(booking.visit_date);
  const [reqSlot, setReqSlot] = useState(booking.slot_code || slots[0]?.slot_code || 'SESI_1');
  const [reason, setReason] = useState('');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [ok, setOk] = useState<string | null>(null);

  const canReschedule =
    (cms?.allow_self_reschedule ?? true) &&
    booking.approval_status !== 'CANCELLED' &&
    booking.approval_status !== 'REJECTED';

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setErr(null);
    setOk(null);
    setBusy(true);
    try {
      const updated = await publicWisataQuranApi.requestReschedule(booking.booking_code, {
        phone_last4: phoneLast4.trim(),
        requested_date: reqDate,
        requested_slot_code: reqSlot,
        reason: reason.trim(),
      });
      onUpdated(updated);
      setOk('Permintaan reschedule berhasil dikirim ke SPV Event! Tim kami akan segera mengonfirmasi via WhatsApp.');
      setOpenResched(false);
    } catch (e2) {
      setErr(e2 instanceof APIError ? e2.message : 'Gagal mengajukan reschedule.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="pt-3 border-t border-slate-200 space-y-3">
      <div className="flex flex-wrap items-center gap-2">
        <button
          type="button"
          onClick={() => downloadBookingICS(booking, cms?.location_address)}
          className="inline-flex items-center gap-1.5 rounded-xl border border-emerald-300 bg-emerald-50 hover:bg-emerald-100 text-emerald-800 px-3 py-1.5 text-xs font-bold"
        >
          <CalendarPlus className="w-3.5 h-3.5" /> Simpan ke Google Calendar (.ics)
        </button>

        {canReschedule && (
          <button
            type="button"
            onClick={() => setOpenResched((v) => !v)}
            className="inline-flex items-center gap-1.5 rounded-xl border border-amber-300 bg-amber-50 hover:bg-amber-100 text-amber-800 px-3 py-1.5 text-xs font-bold"
          >
            <CalendarClock className="w-3.5 h-3.5" /> Ajukan Reschedule Jadwal
          </button>
        )}
      </div>

      {booking.reschedule_request_status === 'REQUESTED' && booking.reschedule_requested_date && (
        <div className="rounded-xl bg-amber-50 border border-amber-300 px-3 py-2 text-xs text-amber-900 font-semibold">
          Permintaan reschedule Anda ke <strong>{booking.reschedule_requested_date} ({booking.reschedule_requested_slot})</strong> sedang ditinjau oleh SPV Event.
        </div>
      )}

      {ok && (
        <div className="rounded-xl bg-emerald-50 border border-emerald-300 px-3 py-2 text-xs text-emerald-800 font-semibold flex items-center gap-1.5">
          <CheckCircle2 className="w-4 h-4 shrink-0" /> {ok}
        </div>
      )}

      {openResched && (
        <form onSubmit={handleSubmit} className="rounded-xl border border-amber-200 bg-amber-50/50 p-3.5 space-y-2.5 text-xs">
          <div className="font-extrabold text-amber-950">Form Pengajuan Reschedule Mandiri</div>
          {err && (
            <div className="rounded-lg bg-rose-50 border border-rose-200 px-2.5 py-1.5 text-rose-700 font-semibold">
              {err}
            </div>
          )}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
            <div>
              <label className="font-bold text-slate-700">4 Digit Terakhir WA *</label>
              <input
                required
                maxLength={4}
                value={phoneLast4}
                onChange={(e) => setPhoneLast4(e.target.value.replace(/\D/g, ''))}
                placeholder="Mis. 7890"
                className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 font-mono"
              />
            </div>
            <div>
              <label className="font-bold text-slate-700">Tanggal Baru *</label>
              <AppDateInput
                required
                value={reqDate}
                onChange={(val) => setReqDate(val)}
                className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5"
              />
            </div>
            <div>
              <label className="font-bold text-slate-700">Sesi Baru *</label>
              <select
                required
                value={reqSlot}
                onChange={(e) => setReqSlot(e.target.value)}
                className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5"
              >
                {slots.map((sl) => (
                  <option key={sl.slot_code} value={sl.slot_code}>
                    {sl.slot_code} ({sl.start_time}–{sl.end_time})
                  </option>
                ))}
              </select>
            </div>
          </div>
          <div>
            <label className="font-bold text-slate-700">Alasan Perubahan Jadwal</label>
            <input
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              placeholder="Mis. Penyesuaian jadwal ujian sekolah / armada bus"
              className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5"
            />
          </div>
          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setOpenResched(false)}
              className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 font-semibold"
            >
              Batal
            </button>
            <button
              type="submit"
              disabled={busy}
              className="rounded-lg bg-amber-600 hover:bg-amber-700 text-white px-3.5 py-1.5 font-bold disabled:opacity-50"
            >
              {busy ? 'Mengirim...' : 'Kirim Permintaan Reschedule'}
            </button>
          </div>
        </form>
      )}
    </div>
  );
}
