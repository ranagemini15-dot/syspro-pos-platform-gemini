import { getAppTodayIso } from '../lib/regional';
import { useEffect, useMemo, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import {
  CalendarCheck2,
  Check,
  CheckCircle2,
  Copy,
  ExternalLink,
  Hourglass,
  MessageCircle,
  PlayCircle,
  Sparkles,
} from 'lucide-react';
import {
  isLPSectionVisible,
  publicWisataQuranApi,
  resolveLPSectionOrder,
  resolvePublicMediaUrl,
  type LPCMSConfig,
  type LPReorderableSectionKey,
  type PublicBookingStatusResult,
  type PublicCalendarSlotStatus,
  type VisitorGroupCategory,
} from '../lib/backoffice/eventCalendarApi';
import { mediaFitClassName, parseMediaFitMode } from '../lib/mediaFit';
import { formatCurrency } from '../lib/format';
import {
  PublicWisataQuranCalendar,
  formatIndonesianDate,
} from '../components/events/PublicWisataQuranCalendar';
import { WisataQuranReservationModal } from '../components/events/WisataQuranReservationModal';
import {
  PublicFAQLocationSection,
  PublicGalleryTestimonialsSection,
  PublicItinerarySection,
  PublicPackagesShowcase,
  PublicPromoShowcase,
  downloadBookingICS,
} from '../components/events/PublicWisataQuranSections';
import {
  extractYouTubeEmbedUrl,
  PublicEmbeddedVideoModal,
  PublicHighlightsAndAudienceSection,
  PublicWisataQuranFooter,
  PublicWisataQuranNavbar,
  resolvePrimaryBrandLogo,
} from '../components/events/PublicWisataQuranBrandBlocks';
import { SYAAMIL_OFFICIAL_PRESET } from '../components/events/WisataQuranCMSBrandPanel';
import { PublicVisitorCategoryModal } from '../components/events/PublicVisitorCategoryModal';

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
  syaamil: 'from-[#04281f] via-[#064e3b] to-[#111827]',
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
  theme_accent: 'syaamil',
  brand_name: SYAAMIL_OFFICIAL_PRESET.brand_name,
  brand_tagline: SYAAMIL_OFFICIAL_PRESET.brand_tagline,
  main_website_url: SYAAMIL_OFFICIAL_PRESET.main_website_url,
  main_website_label: SYAAMIL_OFFICIAL_PRESET.main_website_label,
  announcement_text: SYAAMIL_OFFICIAL_PRESET.announcement_text,
  hero_badge: SYAAMIL_OFFICIAL_PRESET.hero_badge || "WISATA EDUKASI & PERCETAKAN AL-QUR'AN SYAAMIL",
  hero_title: SYAAMIL_OFFICIAL_PRESET.hero_title || "Rasakan Pengalaman Langsung Melihat Proses Pencetakan Mushaf Al-Qur'an",
  hero_subtitle:
    SYAAMIL_OFFICIAL_PRESET.hero_subtitle ||
    'Program kunjungan edukatif untuk sekolah, pesantren, majelis taklim, instansi, dan komunitas.',
  hero_cta_label: 'Pilih Tanggal & Reservasi',
  stats: SYAAMIL_OFFICIAL_PRESET.stats ?? [],
  highlights: SYAAMIL_OFFICIAL_PRESET.highlights ?? [],
  target_audiences: SYAAMIL_OFFICIAL_PRESET.target_audiences ?? [],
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
  location_address:
    SYAAMIL_OFFICIAL_PRESET.location_address || 'Jl. Babakansari I No. 71, Kiaracondong, Kota Bandung, Jawa Barat 40283',
  maps_url: 'https://maps.google.com/?q=Syaamil+Quran+Bandung',
  cs_whatsapp: '081122334455',
  cs_phone: SYAAMIL_OFFICIAL_PRESET.cs_phone,
  cs_email: SYAAMIL_OFFICIAL_PRESET.cs_email,
  cs_operational_hours: 'Senin – Sabtu, 08:00 – 16:00 WIB',
  social_links: SYAAMIL_OFFICIAL_PRESET.social_links,
  footer_description: SYAAMIL_OFFICIAL_PRESET.footer_description,
  seo_title: SYAAMIL_OFFICIAL_PRESET.seo_title,
  seo_description: SYAAMIL_OFFICIAL_PRESET.seo_description,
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
  const [copiedReceiptLink, setCopiedReceiptLink] = useState(false);
  const [videoModalOpen, setVideoModalOpen] = useState(false);
  const [activeCategoryModal, setActiveCategoryModal] = useState<VisitorGroupCategory | null>(null);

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

  const cms: LPCMSConfig = useMemo(() => {
    const raw = cmsQ.data ?? FALLBACK_CMS;
    return {
      ...raw,
      brand_name: raw.brand_name?.trim() || FALLBACK_CMS.brand_name,
      brand_tagline: raw.brand_tagline?.trim() || FALLBACK_CMS.brand_tagline,
      main_website_url: raw.main_website_url?.trim() || FALLBACK_CMS.main_website_url,
      main_website_label: raw.main_website_label?.trim() || FALLBACK_CMS.main_website_label,
      highlights: raw.highlights && raw.highlights.length > 0 ? raw.highlights : FALLBACK_CMS.highlights,
      target_audiences:
        raw.target_audiences && raw.target_audiences.length > 0
          ? raw.target_audiences
          : FALLBACK_CMS.target_audiences,
      cs_phone: raw.cs_phone?.trim() || FALLBACK_CMS.cs_phone,
      cs_email: raw.cs_email?.trim() || FALLBACK_CMS.cs_email,
      footer_description: raw.footer_description?.trim() || FALLBACK_CMS.footer_description,
    };
  }, [cmsQ.data]);
  const heroGradient = HERO_GRADIENTS[cms.theme_accent] ?? HERO_GRADIENTS.syaamil;
  const publicPromos = calQ.data?.promotions ?? [];
  const visitorCategories = calQ.data?.visitor_categories ?? [];
  const showHero = isLPSectionVisible(cms, 'hero');
  const showStats = isLPSectionVisible(cms, 'stats');
  const showPromos = isLPSectionVisible(cms, 'promos');
  const showPackages = isLPSectionVisible(cms, 'packages');
  const showItinerary = isLPSectionVisible(cms, 'itinerary');
  const showFooter = isLPSectionVisible(cms, 'footer');
  const orderedSections = useMemo(() => resolveLPSectionOrder(cms.section_order), [cms.section_order]);

  useEffect(() => {
    if (calQ.data && !selectedDate) {
      const firstValid =
        calQ.data.days.find((d) => d.date === calQ.data.next_available_date) ??
        calQ.data.days.find((d) => d.date >= calQ.data.today_wib) ??
        calQ.data.days[0];
      if (firstValid) setSelectedDate(firstValid.date);
    }
  }, [calQ.data, selectedDate]);

  const brandTitle =
    cms.brand_name?.trim() || brandingQ.data?.brand_name || brandingQ.data?.tenant_name || 'Syaamil Quran';
  const brandLogo = resolvePrimaryBrandLogo(cms, brandingQ.data?.logo_url);
  const secondaryLogo = cms.secondary_logo_url?.trim()
    ? resolvePublicMediaUrl(cms.secondary_logo_url)
    : undefined;
  const hasEmbeddableVideo = Boolean(extractYouTubeEmbedUrl(cms.hero_video_url));

  // Dynamically apply CMS SEO Title, Description, OG Image & Favicon on /wisata-quran (restored on unmount)
  useEffect(() => {
    const prevTitle = document.title;
    const iconLink = document.querySelector<HTMLLinkElement>('link[rel="icon"]');
    const appleLink = document.querySelector<HTMLLinkElement>('link[rel="apple-touch-icon"]');
    const prevIconHref = iconLink?.getAttribute('href') ?? '/pwa-icon.svg';
    const prevIconType = iconLink?.getAttribute('type') ?? 'image/svg+xml';
    const prevAppleHref = appleLink?.getAttribute('href') ?? '/pwa-icon.svg';

    document.title = cms.seo_title?.trim() || `Wisata Qur'an • ${brandTitle}`;

    const metaDesc = document.querySelector<HTMLMetaElement>('meta[name="description"]');
    const prevMetaDesc = metaDesc?.getAttribute('content') ?? '';
    if (cms.seo_description?.trim()) {
      if (metaDesc) {
        metaDesc.setAttribute('content', cms.seo_description.trim());
      } else {
        const el = document.createElement('meta');
        el.name = 'description';
        el.content = cms.seo_description.trim();
        document.head.appendChild(el);
      }
    }

    const customFavicon = cms.favicon_url ? resolvePublicMediaUrl(cms.favicon_url) : '';
    if (customFavicon) {
      const lowerPath = customFavicon.split('?')[0].split('#')[0].toLowerCase();
      const mimeType = lowerPath.endsWith('.svg')
        ? 'image/svg+xml'
        : lowerPath.endsWith('.ico')
          ? 'image/x-icon'
          : lowerPath.endsWith('.webp')
            ? 'image/webp'
            : lowerPath.endsWith('.jpg') || lowerPath.endsWith('.jpeg')
              ? 'image/jpeg'
              : 'image/png';

      if (iconLink) {
        iconLink.setAttribute('href', customFavicon);
        iconLink.setAttribute('type', mimeType);
      } else {
        const el = document.createElement('link');
        el.rel = 'icon';
        el.type = mimeType;
        el.href = customFavicon;
        document.head.appendChild(el);
      }
      if (appleLink) {
        appleLink.setAttribute('href', customFavicon);
      }
    }

    return () => {
      document.title = prevTitle;
      if (metaDesc && prevMetaDesc) metaDesc.setAttribute('content', prevMetaDesc);
      if (iconLink) {
        iconLink.setAttribute('href', prevIconHref);
        iconLink.setAttribute('type', prevIconType);
      }
      if (appleLink) {
        appleLink.setAttribute('href', prevAppleHref);
      }
    };
  }, [cms.favicon_url, cms.seo_title, cms.seo_description, brandTitle]);
  const waDigits = (cms.cs_whatsapp || '').replace(/\D/g, '').replace(/^0/, '62');
  const floatingWaHref = waDigits
    ? `https://wa.me/${waDigits}?text=${encodeURIComponent("Assalamu'alaikum, saya ingin berkonsultasi mengenai kunjungan Wisata Qur'an.")}`
    : '';

  const renderOrderedSection = (key: LPReorderableSectionKey) => {
    switch (key) {
      case 'hero':
        if (!showHero) return null;
        return (
          <section key="hero" className={`relative overflow-hidden bg-gradient-to-br ${heroGradient} text-white`}>
            <div
              aria-hidden="true"
              className="pointer-events-none absolute -top-24 -right-24 h-80 w-80 rounded-full bg-amber-400/15 blur-3xl"
            />
            {cms.hero_image_url && (
              <img
                src={resolvePublicMediaUrl(cms.hero_image_url)}
                alt="Hero Banner Wisata Quran"
                className={`absolute inset-0 h-full w-full ${mediaFitClassName(parseMediaFitMode(cms.hero_image_url, 'cover'))} opacity-25 mix-blend-luminosity`}
              />
            )}
            <div className="relative max-w-6xl mx-auto px-4 sm:px-6 py-12 sm:py-16 grid grid-cols-1 lg:grid-cols-12 gap-8 items-center">
              <div className={`${showStats ? 'lg:col-span-7' : 'lg:col-span-12'} space-y-4`}>
                {cms.hero_badge && (
                  <span className="inline-flex items-center gap-1.5 rounded-full bg-white/15 border border-amber-300/35 px-3 py-1 text-[11px] font-extrabold text-amber-200 tracking-wide">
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
                  {cms.hero_video_url &&
                    (hasEmbeddableVideo ? (
                      <button
                        type="button"
                        onClick={() => setVideoModalOpen(true)}
                        className="inline-flex items-center gap-2 rounded-xl bg-black/30 hover:bg-black/45 border border-white/25 text-white px-4 py-3 text-sm font-bold transition"
                      >
                        <PlayCircle className="h-4 w-4 text-amber-300" /> Tonton Video Profil
                      </button>
                    ) : (
                      <a
                        href={cms.hero_video_url}
                        target="_blank"
                        rel="noreferrer"
                        className="inline-flex items-center gap-2 rounded-xl bg-black/30 hover:bg-black/45 border border-white/25 text-white px-4 py-3 text-sm font-bold transition"
                      >
                        <PlayCircle className="h-4 w-4 text-amber-300" /> Tonton Profil
                      </a>
                    ))}
                </div>
              </div>

              {showStats && (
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
              )}
            </div>
          </section>
        );
      case 'highlights':
        return (
          <div key="highlights" className="max-w-6xl mx-auto px-4 sm:px-6">
            <PublicHighlightsAndAudienceSection cms={cms} part="highlights" />
          </div>
        );
      case 'audiences':
        return (
          <div key="audiences" className="max-w-6xl mx-auto px-4 sm:px-6">
            <PublicHighlightsAndAudienceSection
              cms={cms}
              visitorCategories={visitorCategories}
              onSelectCategory={(cat) => setActiveCategoryModal(cat)}
              part="audiences"
            />
          </div>
        );
      case 'promos':
        if (!showPromos || publicPromos.length === 0) return null;
        return (
          <div key="promos" className="max-w-6xl mx-auto px-4 sm:px-6">
            <PublicPromoShowcase cms={cms} promos={publicPromos} />
          </div>
        );
      case 'calendar':
        return (
          <section key="calendar" id="kalender-wisata" className="max-w-6xl mx-auto px-4 sm:px-6 space-y-4">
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
              todayWIB={calQ.data?.today_wib ?? getAppTodayIso()}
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
        );
      case 'packages':
        if (!showPackages || (calQ.data?.packages?.length ?? 0) === 0) return null;
        return (
          <div key="packages" className="max-w-6xl mx-auto px-4 sm:px-6">
            <PublicPackagesShowcase show={showPackages} packages={calQ.data?.packages ?? []} />
          </div>
        );
      case 'itinerary':
        if (!showItinerary || (cms.itinerary?.length ?? 0) === 0) return null;
        return (
          <div key="itinerary" className="max-w-6xl mx-auto px-4 sm:px-6">
            <PublicItinerarySection cms={cms} />
          </div>
        );
      case 'gallery':
        return (
          <div key="gallery" className="max-w-6xl mx-auto px-4 sm:px-6">
            <PublicGalleryTestimonialsSection cms={cms} part="gallery" />
          </div>
        );
      case 'testimonials':
        return (
          <div key="testimonials" className="max-w-6xl mx-auto px-4 sm:px-6">
            <PublicGalleryTestimonialsSection cms={cms} part="testimonials" />
          </div>
        );
      case 'faq_location':
        return (
          <div key="faq_location" className="max-w-6xl mx-auto px-4 sm:px-6">
            <PublicFAQLocationSection cms={cms} />
          </div>
        );
      default:
        return null;
    }
  };

  return (
    <div id="top" className="min-h-screen bg-gradient-to-b from-amber-50/35 via-white to-slate-50 text-slate-900">
      {/* Integrated Syaamil Corporate Announcement & Brand Navbar */}
      <PublicWisataQuranNavbar
        cms={cms}
        brandName={brandTitle}
        primaryLogo={brandLogo}
        secondaryLogo={secondaryLogo}
        publicPromoCount={publicPromos.length}
      />

      {/* Booking Receipt Banner after submission (always prominent at top of page) */}
      {bookingReceipt && (() => {
        const privateStatusPath = `/wisata-quran/reserv-${encodeURIComponent(bookingReceipt.booking_code)}`;
        const privateStatusFullUrl =
          bookingReceipt.status_url ||
          (typeof window !== 'undefined' ? `${window.location.origin}${privateStatusPath}` : privateStatusPath);
        return (
          <div className="max-w-6xl mx-auto px-4 sm:px-6 pt-6">
            <div className="rounded-2xl border-2 border-emerald-400 bg-emerald-50/90 p-5 shadow-md space-y-3.5">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div className="flex items-start gap-2.5">
                  <Hourglass className="h-6 w-6 text-emerald-700 shrink-0 mt-0.5" />
                  <div>
                    <h2 className="font-extrabold text-base text-emerald-950">
                      Terima Kasih! Reservasi Anda Sedang Dikonfirmasi
                    </h2>
                    <p className="text-xs text-emerald-900/90 mt-0.5 leading-relaxed">
                      Slot kunjungan Anda telah <strong>diamankan sementara (maks. 48 jam)</strong> agar tidak terjadi
                      double booking.{' '}
                      {bookingReceipt.wa_status === 'SENT_GATEWAY'
                        ? 'Tautan pribadi pemantau status juga telah dikirim otomatis ke WhatsApp Anda.'
                        : 'Silakan simpan tautan pribadi di bawah ini untuk memantau status konfirmasi reservasi Anda.'}
                    </p>
                  </div>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <span className="font-mono text-sm font-black px-3 py-1.5 rounded-xl bg-white border border-emerald-300 text-emerald-950">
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

              {/* Private Status Link Box */}
              <div className="rounded-xl bg-white border border-emerald-200 p-3 flex flex-wrap items-center justify-between gap-2 text-xs">
                <div className="min-w-0 flex-1">
                  <div className="text-[10px] font-bold uppercase tracking-wider text-emerald-700">
                    Tautan Pribadi Status Konfirmasi Anda
                  </div>
                  <div className="font-mono text-xs font-bold text-slate-800 truncate mt-0.5">
                    {privateStatusFullUrl}
                  </div>
                </div>
                <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                  <button
                    type="button"
                    onClick={async () => {
                      try {
                        await navigator.clipboard.writeText(privateStatusFullUrl);
                        setCopiedReceiptLink(true);
                        window.setTimeout(() => setCopiedReceiptLink(false), 2500);
                      } catch {
                        // ignore
                      }
                    }}
                    className="inline-flex items-center gap-1 rounded-lg border border-slate-300 hover:bg-slate-50 px-2.5 py-1.5 font-bold text-slate-700"
                  >
                    {copiedReceiptLink ? (
                      <Check className="h-3.5 w-3.5 text-emerald-600" />
                    ) : (
                      <Copy className="h-3.5 w-3.5" />
                    )}
                    {copiedReceiptLink ? 'Tersalin' : 'Salin Link'}
                  </button>
                  <Link
                    to={privateStatusPath}
                    className="inline-flex items-center gap-1 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white px-3 py-1.5 font-bold"
                  >
                    <ExternalLink className="h-3.5 w-3.5" /> Buka Status Saya
                  </Link>
                  {bookingReceipt.wa_url && bookingReceipt.wa_status !== 'SENT_GATEWAY' && (
                    <a
                      href={bookingReceipt.wa_url}
                      target="_blank"
                      rel="noreferrer"
                      className="inline-flex items-center gap-1 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white px-3 py-1.5 font-bold"
                    >
                      <MessageCircle className="h-3.5 w-3.5" /> Simpan ke WA
                    </a>
                  )}
                </div>
              </div>

              {bookingReceipt.wa_status === 'SENT_GATEWAY' && (
                <div className="inline-flex items-center gap-1.5 text-[11px] font-bold text-emerald-800">
                  <CheckCircle2 className="h-3.5 w-3.5 text-emerald-600" />
                  Pesan WhatsApp otomatis berisi tautan status telah dikirim ke nomor Anda.
                </div>
              )}

              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs bg-white/85 rounded-xl p-3.5 border border-emerald-200">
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
                    {bookingReceipt.visitor_count} org • {bookingReceipt.vehicle_type} ({bookingReceipt.vehicle_count}{' '}
                    unit)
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
          </div>
        );
      })()}

      {/* Dynamically Ordered & Toggleable Landing Page Blocks */}
      <main className="space-y-10 pb-10">
        {orderedSections.map((secKey, idx) => {
          const rendered = renderOrderedSection(secKey);
          if (!rendered) return null;
          const needsTopPad = idx === 0 && secKey !== 'hero';
          return (
            <div key={secKey} className={needsTopPad ? 'pt-8' : undefined}>
              {rendered}
            </div>
          );
        })}
      </main>

      {showFooter && <PublicWisataQuranFooter cms={cms} brandName={brandTitle} primaryLogo={brandLogo} />}

      {activeCategoryModal && (
        <PublicVisitorCategoryModal
          category={activeCategoryModal}
          tenantId={calQ.data?.tenant_id ?? tenantIdParam}
          todayWIB={calQ.data?.today_wib ?? getAppTodayIso()}
          onClose={() => setActiveCategoryModal(null)}
          onBookNow={() => {
            document.getElementById('kalender-wisata')?.scrollIntoView({ behavior: 'smooth' });
          }}
        />
      )}

      {videoModalOpen && cms.hero_video_url && (
        <PublicEmbeddedVideoModal
          videoUrl={cms.hero_video_url}
          title={`Profil Wisata Qur'an • ${brandTitle}`}
          onClose={() => setVideoModalOpen(false)}
        />
      )}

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
          allowVIPBooking={calQ.data?.allow_vip_booking ?? cms.allow_vip_booking ?? true}
          visitDate={modalSlot.date}
          slot={modalSlot.slot}
          vipConfig={{
            minParticipants: calQ.data?.vip_min_participants ?? cms.vip_min_participants ?? 10,
            maxParticipants: calQ.data?.vip_max_participants ?? cms.vip_max_participants ?? 150,
            earliestTime: calQ.data?.vip_earliest_time ?? cms.vip_earliest_time ?? '08:00',
            latestTime: calQ.data?.vip_latest_time ?? cms.vip_latest_time ?? '21:00',
          }}
          packages={calQ.data?.packages ?? []}
          visitorCategories={visitorCategories}
          onSuccess={(receipt) => {
            setModalSlot(null);
            setBookingReceipt(receipt);
            setCopiedReceiptLink(false);
            void calQ.refetch();
            window.scrollTo({ top: 0, behavior: 'smooth' });
          }}
          onClose={() => setModalSlot(null)}
        />
      )}
    </div>
  );
}
