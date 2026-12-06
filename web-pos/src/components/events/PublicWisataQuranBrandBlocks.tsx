import {
  ArrowLeft,
  Award,
  BookOpen,
  Building2,
  Clock,
  ExternalLink,
  Globe,
  Mail,
  MapPin,
  MessageCircle,
  Phone,
  ShieldCheck,
  Sparkles,
  Users,
  X,
} from 'lucide-react';
import {
  isLPSectionVisible,
  resolvePublicMediaUrl,
  type LPCMSConfig,
  type LPCMSHighlightItem,
  type VisitorGroupCategory,
} from '../../lib/backoffice/eventCalendarApi';

export function extractYouTubeEmbedUrl(rawUrl?: string): string | null {
  const s = (rawUrl || '').trim();
  if (!s) return null;
  const m =
    s.match(/(?:youtube\.com\/watch\?v=|youtu\.be\/|youtube\.com\/embed\/|youtube\.com\/shorts\/)([A-Za-z0-9_-]{11})/) ??
    null;
  return m ? `https://www.youtube.com/embed/${m[1]}?autoplay=1&rel=0` : null;
}

const HIGHLIGHT_ICON_MAP: Record<string, typeof ShieldCheck> = {
  shield: ShieldCheck,
  award: Award,
  building: Building2,
  book: BookOpen,
  users: Users,
  sparkles: Sparkles,
};

export function PublicWisataQuranNavbar({
  cms,
  brandName,
  primaryLogo,
  secondaryLogo,
  publicPromoCount,
}: {
  cms: LPCMSConfig;
  brandName: string;
  primaryLogo: string;
  secondaryLogo?: string;
  publicPromoCount: number;
}) {
  const mainUrl = (cms.main_website_url || '').trim();
  const mainLabel = (cms.main_website_label || 'syaamilquran.com').trim();
  const isSyaamil = cms.theme_accent === 'syaamil' || !cms.theme_accent;
  const showAnnouncement = isLPSectionVisible(cms, 'announcement');
  const showHighlights = isLPSectionVisible(cms, 'highlights');
  const showPromos = isLPSectionVisible(cms, 'promos');
  const showPackages = isLPSectionVisible(cms, 'packages');
  const showItinerary = isLPSectionVisible(cms, 'itinerary');
  const showFaqOrLoc = isLPSectionVisible(cms, 'faq') || isLPSectionVisible(cms, 'location');

  return (
    <>
      {/* Top Integrated Announcement & Back-to-Main-Website Bar */}
      {showAnnouncement && (cms.announcement_text || mainUrl) && (
        <div
          className={`${
            isSyaamil ? 'bg-[#04281f] text-emerald-50 border-b border-amber-500/30' : 'bg-slate-900 text-slate-100'
          } text-[11px]`}
        >
          <div className="max-w-6xl mx-auto px-4 sm:px-6 py-2 flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2 font-medium text-amber-100/95">
              <Sparkles className="w-3.5 h-3.5 text-amber-400 shrink-0" />
              <span>
                {cms.announcement_text ||
                  "Portal Resmi Kalender & Reservasi Kunjungan Wisata Qur'an Syaamil Bandung"}
              </span>
            </div>
            {mainUrl && (
              <a
                href={mainUrl}
                target="_blank"
                rel="noreferrer"
                className="inline-flex items-center gap-1 font-bold text-amber-300 hover:text-amber-200 transition shrink-0"
              >
                <ArrowLeft className="w-3 h-3" />
                Kembali ke {mainLabel}
                <ExternalLink className="w-3 h-3" />
              </a>
            )}
          </div>
        </div>
      )}

      {/* Sticky Corporate Brand Navbar */}
      <header className="sticky top-0 z-30 bg-white/95 backdrop-blur-md border-b border-slate-200/90 shadow-2xs">
        <div className="max-w-6xl mx-auto px-4 sm:px-6 h-16 sm:h-[72px] flex items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <a
              href={mainUrl || '#top'}
              target={mainUrl ? '_blank' : undefined}
              rel={mainUrl ? 'noreferrer' : undefined}
              className="flex items-center gap-2.5 shrink-0"
              title={mainUrl ? `Buka website utama ${mainLabel}` : brandName}
            >
              <img
                src={primaryLogo}
                alt={brandName}
                className="h-9 sm:h-11 max-w-[150px] object-contain"
              />
              {secondaryLogo && (
                <>
                  <span className="h-7 w-px bg-slate-200 hidden sm:inline-block" />
                  <img
                    src={secondaryLogo}
                    alt="Wisata Qur'an"
                    className="h-8 sm:h-10 max-w-[120px] object-contain hidden sm:inline-block"
                  />
                </>
              )}
            </a>

            <div className="min-w-0 border-l border-slate-200 pl-3 hidden sm:block">
              <div className="font-black text-sm text-slate-900 leading-tight truncate">
                Wisata Qur&apos;an · {brandName}
              </div>
              <div className="text-[11px] text-amber-700 font-semibold truncate">
                {cms.brand_tagline || "Membumikan Al-Qur'an, Menghidupkan Sirah"}
              </div>
            </div>
          </div>

          <nav className="hidden lg:flex items-center gap-5 text-xs font-bold text-slate-600">
            {showHighlights && (cms.highlights?.length ?? 0) > 0 && (
              <a href="#keunggulan-wisata" className="hover:text-emerald-700 transition">
                Keunggulan
              </a>
            )}
            <a href="#kalender-wisata" className="hover:text-emerald-700 transition">
              Kalender
            </a>
            {showPromos && publicPromoCount > 0 && (
              <a href="#promo-aktif" className="hover:text-amber-600 transition">
                Promo ({publicPromoCount})
              </a>
            )}
            {showPackages && (
              <a href="#paket-mushaf" className="hover:text-emerald-700 transition">
                Paket
              </a>
            )}
            {showItinerary && (cms.itinerary?.length ?? 0) > 0 && (
              <a href="#alur-kunjungan" className="hover:text-emerald-700 transition">
                Alur Tur
              </a>
            )}
            {showFaqOrLoc && (
              <a href="#lokasi-faq" className="hover:text-emerald-700 transition">
                Lokasi &amp; FAQ
              </a>
            )}
          </nav>

          <div className="flex items-center gap-2 shrink-0">
            <a
              href="#kalender-wisata"
              className="rounded-xl bg-gradient-to-r from-emerald-700 to-teal-700 hover:from-emerald-800 hover:to-teal-800 text-white px-4 py-2.5 text-xs font-extrabold shadow-sm transition"
            >
              {cms.hero_cta_label || 'Pilih Jadwal'}
            </a>
          </div>
        </div>
      </header>
    </>
  );
}

export function PublicHighlightsAndAudienceSection({
  cms,
  visitorCategories = [],
  onSelectCategory,
  part = 'all',
}: {
  cms: LPCMSConfig;
  visitorCategories?: VisitorGroupCategory[];
  onSelectCategory?: (cat: VisitorGroupCategory) => void;
  part?: 'all' | 'highlights' | 'audiences';
}) {
  const showHighlights = (part === 'all' || part === 'highlights') && isLPSectionVisible(cms, 'highlights');
  const showAudiences = (part === 'all' || part === 'audiences') && isLPSectionVisible(cms, 'audiences');
  const highlights: LPCMSHighlightItem[] = showHighlights ? (cms.highlights ?? []) : [];
  const fallbackAudiences: string[] = cms.target_audiences ?? [];
  const hasMasterCategories = visitorCategories.length > 0;

  if (highlights.length === 0 && (!showAudiences || (!hasMasterCategories && fallbackAudiences.length === 0))) {
    return null;
  }

  return (
    <section id={part === 'audiences' ? undefined : 'keunggulan-wisata'} className="space-y-6">
      {highlights.length > 0 && (
        <div className="space-y-4">
          <div className="flex flex-wrap items-end justify-between gap-3">
            <div>
              <span className="inline-flex items-center gap-1.5 rounded-full bg-amber-100 text-amber-900 px-3 py-1 text-[11px] font-extrabold uppercase tracking-wider">
                <Award className="w-3.5 h-3.5 text-amber-700" /> Standar Mutu &amp; Keunggulan Wisata Qur&apos;an
              </span>
              <h2 className="text-2xl font-extrabold text-slate-900 mt-1.5">
                Mengapa Berkunjung ke Percetakan {cms.brand_name || 'Syaamil Quran'}?
              </h2>
              <p className="text-sm text-slate-500 mt-0.5 max-w-2xl">
                Pengalaman edukasi langsung menyaksikan proses pembuatan mushaf Al-Qur&apos;an terintegrasi dengan
                standar mutu, kehalalan, dan adab terbaik.
              </p>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            {highlights.map((item, idx) => {
              const Icon = HIGHLIGHT_ICON_MAP[item.icon] ?? ShieldCheck;
              return (
                <div
                  key={idx}
                  className="group rounded-2xl border border-slate-200/90 bg-white p-5 shadow-xs hover:border-amber-300 hover:shadow-md transition flex flex-col justify-between gap-3"
                >
                  <div className="space-y-3">
                    <div className="flex items-center justify-between gap-2">
                      <div className="h-10 w-10 rounded-xl bg-gradient-to-br from-emerald-50 to-amber-50 border border-emerald-100 flex items-center justify-center text-emerald-700 group-hover:scale-105 transition">
                        <Icon className="w-5 h-5" />
                      </div>
                      {item.badge && (
                        <span className="rounded-full bg-amber-50 border border-amber-200/80 px-2.5 py-0.5 text-[9.5px] font-extrabold uppercase tracking-wider text-amber-800">
                          {item.badge}
                        </span>
                      )}
                    </div>
                    <h3 className="font-extrabold text-sm text-slate-900 leading-snug">{item.title}</h3>
                    <p className="text-xs text-slate-600 leading-relaxed">{item.description}</p>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {showAudiences && (hasMasterCategories || fallbackAudiences.length > 0) && (
        <div
          id="kategori-rombongan"
          className="rounded-2xl border border-emerald-200/80 bg-gradient-to-r from-emerald-50/80 via-white to-amber-50/70 p-4 sm:p-5 space-y-3.5"
        >
          <div className="flex flex-wrap items-center justify-between gap-2.5">
            <div className="flex items-center gap-2.5">
              <div className="h-9 w-9 rounded-xl bg-emerald-700 text-white flex items-center justify-center shrink-0">
                <Users className="w-4 h-4" />
              </div>
              <div>
                <div className="text-xs sm:text-sm font-extrabold text-slate-900">
                  Terbuka untuk Berbagai Kalangan Rombongan
                </div>
                <div className="text-[11px] text-slate-500">
                  {hasMasterCategories
                    ? 'Klik kategori di bawah untuk melihat daftar lembaga & tanggal kunjungan yang telah terjadwal.'
                    : 'Cocok untuk field trip sekolah, studi banding, wisata religi, hingga kunjungan instansi'}
                </div>
              </div>
            </div>
          </div>

          <div className="flex flex-wrap gap-2">
            {hasMasterCategories
              ? visitorCategories.map((cat) => (
                  <button
                    key={cat.category_id}
                    type="button"
                    onClick={() => onSelectCategory?.(cat)}
                    title={`Klik untuk melihat daftar & tanggal kunjungan kategori ${cat.category_name}`}
                    className="group inline-flex items-center gap-1.5 rounded-full bg-white hover:bg-emerald-700 hover:text-white border border-emerald-200 hover:border-emerald-700 px-3.5 py-1.5 text-[11px] font-bold text-emerald-900 shadow-2xs transition cursor-pointer"
                  >
                    <span>{cat.category_name}</span>
                    {cat.visit_count > 0 && (
                      <span className="rounded-full bg-emerald-100 group-hover:bg-white/20 text-emerald-800 group-hover:text-white px-1.5 py-0.5 text-[9.5px] font-black tabular-nums">
                        {cat.visit_count}
                      </span>
                    )}
                  </button>
                ))
              : fallbackAudiences.map((aud, idx) => (
                  <span
                    key={idx}
                    className="rounded-full bg-white border border-emerald-200 px-3 py-1 text-[11px] font-bold text-emerald-900 shadow-2xs"
                  >
                    {aud}
                  </span>
                ))}
          </div>
        </div>
      )}
    </section>
  );
}

export function PublicEmbeddedVideoModal({
  videoUrl,
  title,
  onClose,
}: {
  videoUrl: string;
  title: string;
  onClose: () => void;
}) {
  const embedUrl = extractYouTubeEmbedUrl(videoUrl);
  if (!embedUrl) return null;

  return (
    <div
      className="fixed inset-0 z-50 bg-slate-950/85 backdrop-blur-xs flex items-center justify-center p-4"
      onClick={onClose}
    >
      <div
        className="w-full max-w-4xl rounded-2xl overflow-hidden bg-black border border-slate-700 shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between px-4 py-3 bg-slate-900 text-white">
          <span className="text-xs font-bold truncate">{title}</span>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1 hover:bg-slate-800 text-slate-300"
            aria-label="Tutup video"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
        <div className="relative aspect-video w-full bg-black">
          <iframe
            src={embedUrl}
            title={title}
            allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
            allowFullScreen
            className="absolute inset-0 h-full w-full"
          />
        </div>
      </div>
    </div>
  );
}

export function PublicWisataQuranFooter({
  cms,
  brandName,
  primaryLogo,
}: {
  cms: LPCMSConfig;
  brandName: string;
  primaryLogo: string;
}) {
  const social = cms.social_links ?? {};
  const waDigits = (cms.cs_whatsapp || '').replace(/\D/g, '').replace(/^0/, '62');
  const waHref = waDigits
    ? `https://wa.me/${waDigits}?text=${encodeURIComponent("Assalamu'alaikum, saya ingin informasi reservasi Wisata Qur'an.")}`
    : '';

  const socialItems = [
    { label: 'Website', href: social.website || cms.main_website_url },
    { label: 'Instagram', href: social.instagram },
    { label: 'YouTube', href: social.youtube },
    { label: 'Facebook', href: social.facebook },
    { label: 'TikTok', href: social.tiktok },
  ].filter((x) => Boolean(x.href?.trim()));

  return (
    <footer className="bg-slate-950 text-slate-300 border-t-4 border-amber-500 mt-12">
      <div className="max-w-6xl mx-auto px-4 sm:px-6 py-12 grid grid-cols-1 md:grid-cols-12 gap-8 text-xs">
        {/* Column 1: Brand Identity */}
        <div className="md:col-span-5 space-y-3.5">
          <div className="flex items-center gap-3">
            <div className="rounded-xl bg-white px-2.5 py-1.5 inline-flex items-center justify-center">
              <img
                src={primaryLogo}
                alt={brandName}
                className="h-9 max-w-[140px] object-contain"
              />
            </div>
            <div>
              <div className="text-sm font-black text-white">{brandName}</div>
              <div className="text-[11px] text-amber-400 font-semibold">
                {cms.brand_tagline || "Membumikan Al-Qur'an, Menghidupkan Sirah"}
              </div>
            </div>
          </div>

          <p className="text-slate-400 leading-relaxed">
            {cms.footer_description ||
              "Wisata Qur'an Syaamil Quran adalah program wisata religi & edukasi di bawah naungan PT Sygma Examedia Arkanleema untuk menumbuhkan kecintaan umat terhadap Al-Qur'an."}
          </p>

          {socialItems.length > 0 && (
            <div className="flex flex-wrap gap-2 pt-1">
              {socialItems.map((sc) => (
                <a
                  key={sc.label}
                  href={sc.href}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex items-center gap-1 rounded-lg bg-slate-900 hover:bg-amber-500 hover:text-slate-950 border border-slate-800 px-3 py-1.5 text-[11px] font-bold text-slate-200 transition"
                >
                  <Globe className="w-3 h-3" />
                  {sc.label}
                </a>
              ))}
            </div>
          )}
        </div>

        {/* Column 2: Quick Links & Website Integration */}
        <div className="md:col-span-3 space-y-2.5">
          <div className="text-[11px] font-extrabold uppercase tracking-wider text-amber-400">
            Navigasi &amp; Portal
          </div>
          <ul className="space-y-2 text-slate-300">
            {cms.main_website_url && (
              <li>
                <a
                  href={cms.main_website_url}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex items-center gap-1.5 hover:text-amber-300 font-semibold"
                >
                  <ExternalLink className="w-3.5 h-3.5 text-amber-400" />
                  Website Utama ({cms.main_website_label || 'syaamilquran.com'})
                </a>
              </li>
            )}
            <li>
              <a href="#keunggulan-wisata" className="hover:text-white">
                Keunggulan &amp; Standar Mutu
              </a>
            </li>
            <li>
              <a href="#kalender-wisata" className="hover:text-white">
                Kalender Ketersediaan Real-Time
              </a>
            </li>
            {cms.show_packages_section && (
              <li>
                <a href="#paket-mushaf" className="hover:text-white">
                  Pilihan Paket Mushaf
                </a>
              </li>
            )}
            <li>
              <a href="#alur-kunjungan" className="hover:text-white">
                Alur Pengalaman Kunjungan
              </a>
            </li>
            <li>
              <a href="#lokasi-faq" className="hover:text-white">
                Lokasi &amp; FAQ
              </a>
            </li>
          </ul>
        </div>

        {/* Column 3: Official Contact */}
        <div className="md:col-span-4 space-y-2.5">
          <div className="text-[11px] font-extrabold uppercase tracking-wider text-amber-400">
            Kantor Pusat &amp; Pabrik Percetakan
          </div>
          <div className="space-y-2 text-slate-300">
            <div className="flex items-start gap-2">
              <MapPin className="w-4 h-4 text-amber-400 shrink-0 mt-0.5" />
              <span className="leading-relaxed">{cms.location_address}</span>
            </div>
            {cms.cs_phone && (
              <div className="flex items-center gap-2">
                <Phone className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
                <span>Telp: {cms.cs_phone}</span>
              </div>
            )}
            {cms.cs_email && (
              <div className="flex items-center gap-2">
                <Mail className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
                <a href={`mailto:${cms.cs_email}`} className="hover:text-white">
                  {cms.cs_email}
                </a>
              </div>
            )}
            {cms.cs_operational_hours && (
              <div className="flex items-center gap-2">
                <Clock className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                <span>{cms.cs_operational_hours}</span>
              </div>
            )}
            {waHref && (
              <div className="pt-1.5">
                <a
                  href={waHref}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white px-3.5 py-2 font-bold transition"
                >
                  <MessageCircle className="w-3.5 h-3.5" /> Konsultasi CS WhatsApp
                </a>
              </div>
            )}
          </div>
        </div>
      </div>

      <div className="border-t border-slate-800/80 py-4 text-center text-[11px] text-slate-500 px-4">
        © {new Date().getFullYear()} {brandName} · Portal Reservasi Wisata Qur&apos;an Terintegrasi SYSPro POS.
      </div>
    </footer>
  );
}

export function resolvePrimaryBrandLogo(cms: LPCMSConfig, fallbackBrandingLogo?: string): string {
  if (cms.brand_logo_url?.trim()) {
    return resolvePublicMediaUrl(cms.brand_logo_url);
  }
  if (fallbackBrandingLogo?.trim()) {
    return resolvePublicMediaUrl(fallbackBrandingLogo);
  }
  return '/syaamil-group-logo.svg';
}
