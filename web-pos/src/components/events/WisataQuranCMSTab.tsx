import { useEffect, useState, type FormEvent } from 'react';
import {
  ExternalLink,
  Gift,
  Globe2,
  HelpCircle,
  Image as ImageIcon,
  ListOrdered,
  MapPin,
  Plus,
  RotateCcw,
  Save,
  Sparkles,
  Star,
  Trash2,
  Upload,
} from 'lucide-react';
import { Link } from 'react-router-dom';
import { APIError } from '../../lib/api';
import {
  eventCalendarApi,
  resolvePublicMediaUrl,
  type LPCMSConfig,
  type PromoCalendarItem,
} from '../../lib/backoffice/eventCalendarApi';
import { applyMediaFitMode, parseMediaFitMode, type MediaFitMode } from '../../lib/mediaFit';
import { MediaFitSelector } from '../common/MediaFitSelector';
import { SYAAMIL_OFFICIAL_PRESET, WisataQuranCMSBrandPanel } from './WisataQuranCMSBrandPanel';

interface WisataQuranCMSTabProps {
  promos: PromoCalendarItem[];
  onFeedback: (err: string | null, ok: string | null) => void;
}

const THEME_ACCENTS = [
  { id: 'syaamil', label: 'Syaamil Signature (Gold & Emerald)', swatch: 'bg-gradient-to-r from-emerald-800 to-amber-500' },
  { id: 'emerald', label: 'Emerald Islami', swatch: 'bg-emerald-600' },
  { id: 'teal', label: 'Teal Modern', swatch: 'bg-teal-600' },
  { id: 'indigo', label: 'Indigo Korporat', swatch: 'bg-indigo-600' },
  { id: 'amber', label: 'Amber Gold', swatch: 'bg-amber-600' },
  { id: 'blue', label: 'Biru Syaamil', swatch: 'bg-blue-600' },
];

export function WisataQuranCMSTab({ promos, onFeedback }: WisataQuranCMSTabProps) {
  const [cms, setCms] = useState<LPCMSConfig | null>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [uploadingKey, setUploadingKey] = useState<string | null>(null);
  const [heroPreferredFit, setHeroPreferredFit] = useState<MediaFitMode>('cover');

  useEffect(() => {
    let active = true;
    setLoading(true);
    eventCalendarApi
      .getLPCMS('wisata-quran')
      .then((res) => {
        if (active) setCms(res);
      })
      .catch((err) => {
        if (active) onFeedback(err instanceof APIError ? err.message : 'Gagal memuat konfigurasi CMS LP.', null);
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [onFeedback]);

  const handleUploadImage = async (
    file: File | null,
    target: 'hero' | 'favicon' | 'brand_logo' | 'secondary_logo' | 'seo_og' | { galleryIdx: number },
  ) => {
    if (!file || !cms) return;
    const key = typeof target === 'string' ? target : `gal-${target.galleryIdx}`;
    setUploadingKey(key);
    onFeedback(null, null);
    try {
      const res = await eventCalendarApi.uploadLPCMSMedia(file);
      if (target === 'hero') {
        const curFit = cms.hero_image_url ? parseMediaFitMode(cms.hero_image_url, heroPreferredFit) : heroPreferredFit;
        setCms({ ...cms, hero_image_url: applyMediaFitMode(res.media_url, curFit) });
      } else if (target === 'favicon') {
        setCms({ ...cms, favicon_url: res.media_url });
      } else if (target === 'brand_logo') {
        setCms({ ...cms, brand_logo_url: res.media_url });
      } else if (target === 'secondary_logo') {
        setCms({ ...cms, secondary_logo_url: res.media_url });
      } else if (target === 'seo_og') {
        setCms({ ...cms, seo_og_image_url: res.media_url });
      } else {
        const next = [...cms.gallery];
        const curFit = parseMediaFitMode(next[target.galleryIdx]?.image_url, 'cover');
        next[target.galleryIdx] = { ...next[target.galleryIdx], image_url: applyMediaFitMode(res.media_url, curFit) };
        setCms({ ...cms, gallery: next });
      }
      onFeedback(null, 'Gambar berhasil diunggah. Klik "Simpan & Publikasikan CMS" untuk menerapkan.');
    } catch (err) {
      onFeedback(err instanceof APIError ? err.message : 'Gagal mengunggah gambar.', null);
    } finally {
      setUploadingKey(null);
    }
  };

  const handleSave = async (e: FormEvent) => {
    e.preventDefault();
    if (!cms) return;
    setSaving(true);
    onFeedback(null, null);
    try {
      const saved = await eventCalendarApi.upsertLPCMS({ ...cms, slug: 'wisata-quran' });
      setCms(saved);
      onFeedback(null, 'Konten CMS Landing Page Wisata Quran berhasil disimpan & langsung aktif di /wisata-quran!');
    } catch (err) {
      onFeedback(err instanceof APIError ? err.message : 'Gagal menyimpan CMS Landing Page.', null);
    } finally {
      setSaving(false);
    }
  };

  if (loading || !cms) {
    return (
      <div className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-8 text-center text-xs text-slate-500">
        Memuat editor CMS Landing Page Wisata Quran...
      </div>
    );
  }

  const publicPromoCount = promos.filter((p) => p.is_public_published && p.is_active && !p.is_employee_only).length;

  return (
    <form onSubmit={handleSave} className="space-y-5 text-xs">
      {/* Top Action Bar */}
      <div className="rounded-2xl bg-gradient-to-r from-emerald-700 to-teal-700 text-white p-4 flex flex-wrap items-center justify-between gap-3 shadow-sm">
        <div className="flex items-center gap-3">
          <div className="p-2.5 rounded-xl bg-white/15">
            <Globe2 className="w-5 h-5" />
          </div>
          <div>
            <h2 className="font-bold text-sm">CMS Konten Landing Page Publik (/wisata-quran)</h2>
            <p className="text-[11px] text-emerald-100">
              Ubah Hero Section, Banner, Rundown, Galeri, Testimoni, FAQ, & Blok Promosi BOGO/Diskon tanpa perlu ubah kode.
            </p>
          </div>
        </div>
        <div className="flex items-center gap-2">
          <a
            href="/wisata-quran"
            target="_blank"
            rel="noreferrer"
            className="inline-flex items-center gap-1.5 rounded-xl bg-white/15 hover:bg-white/25 px-3.5 py-2 font-bold transition"
          >
            <ExternalLink className="w-3.5 h-3.5" /> Pratinjau LP
          </a>
          <button
            type="submit"
            disabled={saving}
            className="inline-flex items-center gap-1.5 rounded-xl bg-white text-emerald-800 hover:bg-emerald-50 px-4 py-2 font-bold shadow-sm disabled:opacity-60"
          >
            <Save className="w-3.5 h-3.5" /> {saving ? 'Menyimpan...' : 'Simpan & Publikasikan CMS'}
          </button>
        </div>
      </div>

      {/* Section 0: Brand Logo, Website Utama Integration, Keunggulan, Social & SEO */}
      <WisataQuranCMSBrandPanel
        cms={cms}
        uploadingKey={uploadingKey}
        onChange={setCms}
        onUploadMedia={(file, target) => void handleUploadImage(file, target)}
        onApplyPreset={() => {
          setCms({
            ...cms,
            ...SYAAMIL_OFFICIAL_PRESET,
            social_links: { ...(cms.social_links ?? {}), ...(SYAAMIL_OFFICIAL_PRESET.social_links ?? {}) },
          });
          onFeedback(null, 'Preset resmi Syaamil Qur\'an diterapkan ke draft. Silakan tinjau lalu klik "Simpan & Publikasikan CMS".');
        }}
      />

      {/* Section 1: Hero Section & Theme */}
      <div className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-5 space-y-4 shadow-sm">
        <div className="flex items-center justify-between">
          <h3 className="font-bold text-sm text-slate-900 dark:text-white flex items-center gap-2">
            <Sparkles className="w-4 h-4 text-emerald-600" /> 1. Hero Section & Identitas Visual
          </h3>
          <label className="inline-flex items-center gap-2 font-semibold text-emerald-700 dark:text-emerald-400">
            <input
              type="checkbox"
              checked={cms.is_published}
              onChange={(e) => setCms({ ...cms, is_published: e.target.checked })}
            />
            Landing Page Publik Aktif
          </label>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
          <div>
            <label className="font-semibold text-slate-600 dark:text-slate-300">Badge Eyebrow (Atas Judul)</label>
            <input
              value={cms.hero_badge}
              onChange={(e) => setCms({ ...cms, hero_badge: e.target.value })}
              className="mt-1 w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2"
            />
          </div>
          <div>
            <label className="font-semibold text-slate-600 dark:text-slate-300">Tema Warna Aksen</label>
            <div className="mt-1 flex flex-wrap gap-1.5">
              {THEME_ACCENTS.map((th) => (
                <button
                  key={th.id}
                  type="button"
                  onClick={() => setCms({ ...cms, theme_accent: th.id })}
                  className={`inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 font-semibold border transition ${
                    cms.theme_accent === th.id
                      ? 'border-slate-900 dark:border-white bg-slate-100 dark:bg-slate-800'
                      : 'border-slate-200 dark:border-slate-700'
                  }`}
                >
                  <span className={`w-3 h-3 rounded-full ${th.swatch}`} />
                  {th.label}
                </button>
              ))}
            </div>
          </div>
        </div>

        <div>
          <label className="font-semibold text-slate-600 dark:text-slate-300">Judul Utama (Hero Headline) *</label>
          <input
            required
            value={cms.hero_title}
            onChange={(e) => setCms({ ...cms, hero_title: e.target.value })}
            className="mt-1 w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 font-semibold"
          />
        </div>

        <div>
          <label className="font-semibold text-slate-600 dark:text-slate-300">Subjudul / Deskripsi Hero</label>
          <textarea
            rows={2}
            value={cms.hero_subtitle}
            onChange={(e) => setCms({ ...cms, hero_subtitle: e.target.value })}
            className="mt-1 w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2"
          />
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
          <div className="md:col-span-2">
            <div className="flex items-center justify-between gap-2">
              <label className="font-semibold text-slate-600 dark:text-slate-300">Gambar Banner / Background Hero</label>
              <button
                type="button"
                disabled={!cms.hero_image_url}
                onClick={() => {
                  setHeroPreferredFit('cover');
                  setCms({ ...cms, hero_image_url: '' });
                }}
                title="Hapus banner hero dan kembalikan ke gradien default"
                className="inline-flex items-center gap-1 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 hover:bg-slate-100 dark:hover:bg-slate-700 disabled:opacity-40 disabled:cursor-not-allowed px-2 py-1 text-[10px] font-semibold text-slate-600 dark:text-slate-300 transition"
              >
                <RotateCcw className="w-3 h-3" /> Reset Default
              </button>
            </div>
            <div className="mt-1 flex items-center gap-2">
              <input
                value={cms.hero_image_url || ''}
                onChange={(e) => setCms({ ...cms, hero_image_url: e.target.value })}
                placeholder="/uploads/landing-page/... atau URL gambar HTTPS"
                className="flex-1 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2"
              />
              <label className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white px-3 py-2 font-bold cursor-pointer shrink-0">
                <Upload className="w-3.5 h-3.5" />
                {uploadingKey === 'hero' ? 'Mengunggah...' : 'Upload Foto'}
                <input
                  type="file"
                  accept="image/*"
                  className="hidden"
                  onChange={(e) => {
                    void handleUploadImage(e.target.files?.[0] ?? null, 'hero');
                    e.target.value = '';
                  }}
                />
              </label>
            </div>
            <div className="mt-2">
              <MediaFitSelector
                preset="hero"
                fitMode={cms.hero_image_url ? parseMediaFitMode(cms.hero_image_url, heroPreferredFit) : heroPreferredFit}
                onChangeFit={(nextFit) => {
                  setHeroPreferredFit(nextFit);
                  if (cms.hero_image_url?.trim()) {
                    setCms({ ...cms, hero_image_url: applyMediaFitMode(cms.hero_image_url, nextFit) });
                  }
                }}
                previewUrl={cms.hero_image_url ? resolvePublicMediaUrl(cms.hero_image_url) : undefined}
                previewHeightClass="h-32"
              />
            </div>
          </div>
          <div className="space-y-3">
            <div>
              <label className="font-semibold text-slate-600 dark:text-slate-300">Teks Tombol CTA Utama</label>
              <input
                value={cms.hero_cta_label}
                onChange={(e) => setCms({ ...cms, hero_cta_label: e.target.value })}
                className="mt-1 w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2"
              />
            </div>
            <div>
              <label className="font-semibold text-slate-600 dark:text-slate-300">Link Video Profil (YouTube, opsional)</label>
              <input
                value={cms.hero_video_url || ''}
                onChange={(e) => setCms({ ...cms, hero_video_url: e.target.value })}
                placeholder="https://youtube.com/watch?v=..."
                className="mt-1 w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2"
              />
            </div>

            {/* Custom Favicon / Tab Browser Icon */}
            <div className="rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50/70 dark:bg-slate-800/40 p-3 space-y-2">
              <div className="flex items-center justify-between gap-2">
                <label className="font-bold text-slate-700 dark:text-slate-200">Favicon / Ikon Tab Browser</label>
                <button
                  type="button"
                  disabled={!cms.favicon_url}
                  onClick={() => setCms({ ...cms, favicon_url: '' })}
                  title="Kembalikan favicon ke ikon default aplikasi"
                  className="inline-flex items-center gap-1 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 hover:bg-slate-100 dark:hover:bg-slate-700 disabled:opacity-40 disabled:cursor-not-allowed px-2 py-1 text-[10px] font-semibold text-slate-600 dark:text-slate-300 transition"
                >
                  <RotateCcw className="w-3 h-3" /> Reset Default
                </button>
              </div>
              <div className="flex items-center gap-1.5">
                <input
                  value={cms.favicon_url || ''}
                  onChange={(e) => setCms({ ...cms, favicon_url: e.target.value })}
                  placeholder="/uploads/landing-page/... (kosong = default)"
                  className="flex-1 min-w-0 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-2.5 py-1.5 text-[11px]"
                />
                <label className="inline-flex items-center gap-1 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white px-2.5 py-1.5 font-bold cursor-pointer shrink-0">
                  <Upload className="w-3 h-3" />
                  {uploadingKey === 'favicon' ? '...' : 'Upload'}
                  <input
                    type="file"
                    accept=".ico,.svg,.png,.webp,.jpg,.jpeg,image/x-icon,image/svg+xml,image/png,image/webp,image/jpeg"
                    className="hidden"
                    onChange={(e) => {
                      void handleUploadImage(e.target.files?.[0] ?? null, 'favicon');
                      e.target.value = '';
                    }}
                  />
                </label>
              </div>
              <div className="flex items-center gap-2.5">
                <div className="inline-flex items-center gap-2 rounded-t-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-2.5 py-1.5 shadow-xs">
                  <img
                    src={cms.favicon_url ? resolvePublicMediaUrl(cms.favicon_url) : '/pwa-icon.svg'}
                    alt="Preview Favicon"
                    className="h-4 w-4 rounded-xs object-contain shrink-0"
                  />
                  <span className="text-[10px] font-semibold text-slate-700 dark:text-slate-200 max-w-[130px] truncate">
                    Wisata Qur&apos;an
                  </span>
                </div>
                <span className="text-[10px] text-slate-500 dark:text-slate-400 leading-tight">
                  Ideal: <b>64×64</b> atau <b>512×512 px</b> (1:1 • PNG / SVG / ICO)
                </span>
              </div>
            </div>
          </div>
        </div>

        {/* Trust Stats */}
        <div className="pt-2 border-t border-slate-100 dark:border-slate-800 space-y-2">
          <div className="flex items-center justify-between">
            <span className="font-bold text-slate-700 dark:text-slate-200">Angka Highlight / Social Proof (Hero Stats)</span>
            <button
              type="button"
              onClick={() => setCms({ ...cms, stats: [...cms.stats, { value: '100%', label: 'Highlight Baru' }] })}
              className="inline-flex items-center gap-1 text-emerald-600 font-bold hover:underline"
            >
              <Plus className="w-3.5 h-3.5" /> Tambah Stat
            </button>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2">
            {cms.stats.map((st, idx) => (
              <div key={idx} className="rounded-xl border border-slate-200 dark:border-slate-700 p-2.5 space-y-1.5">
                <div className="flex items-center gap-1.5">
                  <input
                    value={st.value}
                    onChange={(e) => {
                      const next = [...cms.stats];
                      next[idx] = { ...next[idx], value: e.target.value };
                      setCms({ ...cms, stats: next });
                    }}
                    placeholder="500+"
                    className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-2 py-1 font-bold"
                  />
                  <button
                    type="button"
                    onClick={() => setCms({ ...cms, stats: cms.stats.filter((_, i) => i !== idx) })}
                    className="text-rose-500 p-1 hover:bg-rose-50 rounded"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
                <input
                  value={st.label}
                  onChange={(e) => {
                    const next = [...cms.stats];
                    next[idx] = { ...next[idx], label: e.target.value };
                    setCms({ ...cms, stats: next });
                  }}
                  placeholder="Lembaga Berkunjung"
                  className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-2 py-1"
                />
              </div>
            ))}
          </div>
        </div>
      </div>

      {/* Section 2: Integrasi Blok Promosi (t_promotion) & Paket */}
      <div className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-5 space-y-3 shadow-sm">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 className="font-bold text-sm text-slate-900 dark:text-white flex items-center gap-2">
            <Gift className="w-4 h-4 text-amber-500" /> 2. Seksi Promosi Publik (Otomatis dari t_promotion) & Paket Mushaf
          </h3>
          <Link
            to="/backoffice/promos"
            className="inline-flex items-center gap-1 rounded-lg bg-amber-100 dark:bg-amber-950/50 text-amber-800 dark:text-amber-300 px-2.5 py-1 font-bold hover:underline"
          >
            Kelola Promo Publik ({publicPromoCount} aktif) →
          </Link>
        </div>

        <div className="flex flex-wrap gap-4">
          <label className="inline-flex items-center gap-2 font-semibold">
            <input
              type="checkbox"
              checked={cms.show_promo_section}
              onChange={(e) => setCms({ ...cms, show_promo_section: e.target.checked })}
            />
            Tampilkan Seksi Promo BOGO / Diskon di LP
          </label>
          <label className="inline-flex items-center gap-2 font-semibold">
            <input
              type="checkbox"
              checked={cms.show_upcoming_promos}
              onChange={(e) => setCms({ ...cms, show_upcoming_promos: e.target.checked })}
            />
            Sertakan Promo "Segera Hadir" (Upcoming)
          </label>
          <label className="inline-flex items-center gap-2 font-semibold">
            <input
              type="checkbox"
              checked={cms.show_packages_section}
              onChange={(e) => setCms({ ...cms, show_packages_section: e.target.checked })}
            />
            Tampilkan Showcase Kartu Paket Mushaf di Halaman Utama
          </label>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
          <div>
            <label className="font-semibold text-slate-600 dark:text-slate-300">Judul Seksi Promosi</label>
            <input
              value={cms.promo_section_title}
              onChange={(e) => setCms({ ...cms, promo_section_title: e.target.value })}
              className="mt-1 w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2"
            />
          </div>
          <div>
            <label className="font-semibold text-slate-600 dark:text-slate-300">Subjudul Seksi Promosi</label>
            <input
              value={cms.promo_section_subtitle}
              onChange={(e) => setCms({ ...cms, promo_section_subtitle: e.target.value })}
              className="mt-1 w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2"
            />
          </div>
        </div>
      </div>

      {/* Section 3: Itinerary / Rundown */}
      <div className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-5 space-y-3 shadow-sm">
        <div className="flex items-center justify-between">
          <h3 className="font-bold text-sm text-slate-900 dark:text-white flex items-center gap-2">
            <ListOrdered className="w-4 h-4 text-indigo-600" /> 3. Alur Pengalaman Kunjungan (Itinerary / Rundown)
          </h3>
          <button
            type="button"
            onClick={() =>
              setCms({
                ...cms,
                itinerary: [
                  ...cms.itinerary,
                  { step: cms.itinerary.length + 1, title: '', duration: '30 Menit', description: '' },
                ],
              })
            }
            className="inline-flex items-center gap-1 rounded-lg bg-indigo-50 dark:bg-indigo-950 text-indigo-700 dark:text-indigo-300 px-2.5 py-1 font-bold"
          >
            <Plus className="w-3.5 h-3.5" /> Tambah Tahap
          </button>
        </div>

        <div className="space-y-2.5">
          {cms.itinerary.map((it, idx) => (
            <div key={idx} className="grid grid-cols-1 md:grid-cols-12 gap-2 rounded-xl border border-slate-200 dark:border-slate-800 p-3">
              <div className="md:col-span-4">
                <input
                  value={it.title}
                  onChange={(e) => {
                    const next = [...cms.itinerary];
                    next[idx] = { ...next[idx], step: idx + 1, title: e.target.value };
                    setCms({ ...cms, itinerary: next });
                  }}
                  placeholder={`Judul Tahap ${idx + 1}`}
                  className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-2.5 py-1.5 font-semibold"
                />
              </div>
              <div className="md:col-span-2">
                <input
                  value={it.duration}
                  onChange={(e) => {
                    const next = [...cms.itinerary];
                    next[idx] = { ...next[idx], duration: e.target.value };
                    setCms({ ...cms, itinerary: next });
                  }}
                  placeholder="30 Menit"
                  className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-2.5 py-1.5"
                />
              </div>
              <div className="md:col-span-5">
                <input
                  value={it.description}
                  onChange={(e) => {
                    const next = [...cms.itinerary];
                    next[idx] = { ...next[idx], description: e.target.value };
                    setCms({ ...cms, itinerary: next });
                  }}
                  placeholder="Deskripsi singkat kegiatan..."
                  className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-2.5 py-1.5"
                />
              </div>
              <div className="md:col-span-1 flex justify-end items-center">
                <button
                  type="button"
                  onClick={() =>
                    setCms({
                      ...cms,
                      itinerary: cms.itinerary.filter((_, i) => i !== idx).map((x, i) => ({ ...x, step: i + 1 })),
                    })
                  }
                  className="text-rose-500 p-1.5 hover:bg-rose-50 rounded-lg"
                >
                  <Trash2 className="w-4 h-4" />
                </button>
              </div>
            </div>
          ))}
        </div>
      </div>

      {/* Section 4: Galeri & Testimoni */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        <div className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-5 space-y-3 shadow-sm">
          <div className="flex items-center justify-between">
            <h3 className="font-bold text-sm text-slate-900 dark:text-white flex items-center gap-2">
              <ImageIcon className="w-4 h-4 text-teal-600" /> 4. Galeri Dokumentasi Kunjungan
            </h3>
            <button
              type="button"
              onClick={() => setCms({ ...cms, gallery: [...cms.gallery, { image_url: '', caption: '' }] })}
              className="inline-flex items-center gap-1 text-teal-600 font-bold hover:underline"
            >
              <Plus className="w-3.5 h-3.5" /> Tambah Foto
            </button>
          </div>
          {cms.gallery.length === 0 ? (
            <p className="text-slate-400">Belum ada foto galeri. Klik "Tambah Foto" untuk mengunggah dokumentasi.</p>
          ) : (
            <div className="space-y-2.5">
              {cms.gallery.map((g, idx) => (
                <div key={idx} className="rounded-xl border border-slate-200 dark:border-slate-800 p-2.5 space-y-2">
                  <div className="flex items-center gap-2">
                    <input
                      value={g.image_url}
                      onChange={(e) => {
                        const next = [...cms.gallery];
                        next[idx] = { ...next[idx], image_url: e.target.value };
                        setCms({ ...cms, gallery: next });
                      }}
                      placeholder="URL gambar..."
                      className="flex-1 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-2.5 py-1.5"
                    />
                    <label className="inline-flex items-center gap-1 rounded-lg bg-teal-600 hover:bg-teal-700 text-white px-2.5 py-1.5 font-bold cursor-pointer">
                      <Upload className="w-3.5 h-3.5" />
                      {uploadingKey === `gal-${idx}` ? '...' : 'Upload'}
                      <input
                        type="file"
                        accept="image/*"
                        className="hidden"
                        onChange={(e) => {
                          void handleUploadImage(e.target.files?.[0] ?? null, { galleryIdx: idx });
                          e.target.value = '';
                        }}
                      />
                    </label>
                    <button
                      type="button"
                      disabled={!g.image_url}
                      onClick={() => {
                        const next = [...cms.gallery];
                        next[idx] = { ...next[idx], image_url: '' };
                        setCms({ ...cms, gallery: next });
                      }}
                      title="Reset URL gambar galeri ini ke kosong/default"
                      className="inline-flex items-center gap-1 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 hover:bg-slate-100 dark:hover:bg-slate-700 disabled:opacity-40 disabled:cursor-not-allowed px-2 py-1.5 text-[10px] font-semibold text-slate-600 dark:text-slate-300 shrink-0"
                    >
                      <RotateCcw className="w-3 h-3" /> Reset
                    </button>
                    <button
                      type="button"
                      onClick={() => setCms({ ...cms, gallery: cms.gallery.filter((_, i) => i !== idx) })}
                      className="text-rose-500 p-1"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                  <MediaFitSelector
                    preset="gallery"
                    compact
                    hideGuide={idx > 0}
                    fitMode={parseMediaFitMode(g.image_url, 'cover')}
                    onChangeFit={(nextFit) => {
                      if (!g.image_url.trim()) return;
                      const next = [...cms.gallery];
                      next[idx] = { ...next[idx], image_url: applyMediaFitMode(g.image_url, nextFit) };
                      setCms({ ...cms, gallery: next });
                    }}
                    previewUrl={g.image_url ? resolvePublicMediaUrl(g.image_url) : undefined}
                    previewHeightClass="h-24"
                  />
                  <input
                    value={g.caption}
                    onChange={(e) => {
                      const next = [...cms.gallery];
                      next[idx] = { ...next[idx], caption: e.target.value };
                      setCms({ ...cms, gallery: next });
                    }}
                    placeholder="Keterangan foto (mis. Kunjungan SDIT Al-Hikmah)"
                    className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-2.5 py-1.5"
                  />
                </div>
              ))}
            </div>
          )}
        </div>

        <div className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-5 space-y-3 shadow-sm">
          <div className="flex items-center justify-between">
            <h3 className="font-bold text-sm text-slate-900 dark:text-white flex items-center gap-2">
              <Star className="w-4 h-4 text-amber-500" /> 5. Testimoni Lembaga / Pengunjung
            </h3>
            <button
              type="button"
              onClick={() =>
                setCms({
                  ...cms,
                  testimonials: [...cms.testimonials, { name: '', organization: '', quote: '', rating: 5 }],
                })
              }
              className="inline-flex items-center gap-1 text-amber-600 font-bold hover:underline"
            >
              <Plus className="w-3.5 h-3.5" /> Tambah Testimoni
            </button>
          </div>
          <div className="space-y-2.5">
            {cms.testimonials.map((t, idx) => (
              <div key={idx} className="rounded-xl border border-slate-200 dark:border-slate-800 p-2.5 space-y-2">
                <div className="grid grid-cols-2 gap-2">
                  <input
                    value={t.name}
                    onChange={(e) => {
                      const next = [...cms.testimonials];
                      next[idx] = { ...next[idx], name: e.target.value };
                      setCms({ ...cms, testimonials: next });
                    }}
                    placeholder="Nama Narasumber"
                    className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-2.5 py-1.5 font-semibold"
                  />
                  <div className="flex items-center gap-1">
                    <input
                      value={t.organization}
                      onChange={(e) => {
                        const next = [...cms.testimonials];
                        next[idx] = { ...next[idx], organization: e.target.value };
                        setCms({ ...cms, testimonials: next });
                      }}
                      placeholder="Asal Lembaga"
                      className="flex-1 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-2.5 py-1.5"
                    />
                    <button
                      type="button"
                      onClick={() => setCms({ ...cms, testimonials: cms.testimonials.filter((_, i) => i !== idx) })}
                      className="text-rose-500 p-1"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                </div>
                <textarea
                  rows={2}
                  value={t.quote}
                  onChange={(e) => {
                    const next = [...cms.testimonials];
                    next[idx] = { ...next[idx], quote: e.target.value };
                    setCms({ ...cms, testimonials: next });
                  }}
                  placeholder="Kutipan kesan kunjungan..."
                  className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-2.5 py-1.5"
                />
              </div>
            ))}
          </div>
        </div>
      </div>

      {/* Section 5: FAQ & Lokasi / Aturan Operasional */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        <div className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-5 space-y-3 shadow-sm">
          <div className="flex items-center justify-between">
            <h3 className="font-bold text-sm text-slate-900 dark:text-white flex items-center gap-2">
              <HelpCircle className="w-4 h-4 text-sky-600" /> 6. FAQ (Pertanyaan Umum)
            </h3>
            <button
              type="button"
              onClick={() => setCms({ ...cms, faqs: [...cms.faqs, { question: '', answer: '' }] })}
              className="inline-flex items-center gap-1 text-sky-600 font-bold hover:underline"
            >
              <Plus className="w-3.5 h-3.5" /> Tambah FAQ
            </button>
          </div>
          <div className="space-y-2.5">
            {cms.faqs.map((f, idx) => (
              <div key={idx} className="rounded-xl border border-slate-200 dark:border-slate-800 p-2.5 space-y-1.5">
                <div className="flex items-center gap-1.5">
                  <input
                    value={f.question}
                    onChange={(e) => {
                      const next = [...cms.faqs];
                      next[idx] = { ...next[idx], question: e.target.value };
                      setCms({ ...cms, faqs: next });
                    }}
                    placeholder="Pertanyaan..."
                    className="flex-1 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-2.5 py-1.5 font-semibold"
                  />
                  <button
                    type="button"
                    onClick={() => setCms({ ...cms, faqs: cms.faqs.filter((_, i) => i !== idx) })}
                    className="text-rose-500 p-1"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
                <textarea
                  rows={2}
                  value={f.answer}
                  onChange={(e) => {
                    const next = [...cms.faqs];
                    next[idx] = { ...next[idx], answer: e.target.value };
                    setCms({ ...cms, faqs: next });
                  }}
                  placeholder="Jawaban..."
                  className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-2.5 py-1.5"
                />
              </div>
            ))}
          </div>
        </div>

        <div className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-5 space-y-3 shadow-sm">
          <h3 className="font-bold text-sm text-slate-900 dark:text-white flex items-center gap-2">
            <MapPin className="w-4 h-4 text-rose-600" /> 7. Lokasi, Kontak CS & Aturan Reservasi / Reschedule
          </h3>
          <div>
            <label className="font-semibold text-slate-600 dark:text-slate-300">Alamat Lengkap Galeri / Percetakan</label>
            <textarea
              rows={2}
              value={cms.location_address}
              onChange={(e) => setCms({ ...cms, location_address: e.target.value })}
              className="mt-1 w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2"
            />
          </div>
          <div className="grid grid-cols-2 gap-2.5">
            <div>
              <label className="font-semibold text-slate-600 dark:text-slate-300">Link Google Maps</label>
              <input
                value={cms.maps_url}
                onChange={(e) => setCms({ ...cms, maps_url: e.target.value })}
                className="mt-1 w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2"
              />
            </div>
            <div>
              <label className="font-semibold text-slate-600 dark:text-slate-300">WhatsApp CS (Floating WA)</label>
              <input
                value={cms.cs_whatsapp}
                onChange={(e) => setCms({ ...cms, cs_whatsapp: e.target.value })}
                placeholder="081122334455"
                className="mt-1 w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2"
              />
            </div>
          </div>
          <div>
            <label className="font-semibold text-slate-600 dark:text-slate-300">Jam Operasional CS</label>
            <input
              value={cms.cs_operational_hours}
              onChange={(e) => setCms({ ...cms, cs_operational_hours: e.target.value })}
              className="mt-1 w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2"
            />
          </div>
          <div className="grid grid-cols-3 gap-2.5 pt-2 border-t border-slate-100 dark:border-slate-800">
            <div>
              <label className="font-semibold text-slate-600 dark:text-slate-300">Min. Lead Time (H-?)</label>
              <input
                type="number"
                min={0}
                max={30}
                value={cms.min_lead_days}
                onChange={(e) => setCms({ ...cms, min_lead_days: Number(e.target.value) || 0 })}
                className="mt-1 w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-2.5 py-2"
              />
            </div>
            <div>
              <label className="font-semibold text-slate-600 dark:text-slate-300">Maks. Bus / Hari</label>
              <input
                type="number"
                min={1}
                max={20}
                value={cms.max_bus_parking_per_day}
                onChange={(e) => setCms({ ...cms, max_bus_parking_per_day: Number(e.target.value) || 3 })}
                className="mt-1 w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-2.5 py-2"
              />
            </div>
            <div>
              <label className="font-semibold text-slate-600 dark:text-slate-300">Batas Reschedule (H-?)</label>
              <input
                type="number"
                min={0}
                max={30}
                value={cms.reschedule_min_days_before}
                onChange={(e) => setCms({ ...cms, reschedule_min_days_before: Number(e.target.value) || 0 })}
                className="mt-1 w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-2.5 py-2"
              />
            </div>
          </div>
          <label className="inline-flex items-center gap-2 font-semibold text-slate-700 dark:text-slate-300">
            <input
              type="checkbox"
              checked={cms.allow_self_reschedule}
              onChange={(e) => setCms({ ...cms, allow_self_reschedule: e.target.checked })}
            />
            Izinkan pengunjung mengajukan Reschedule mandiri dari LP Publik
          </label>
        </div>
      </div>

      <div className="flex justify-end">
        <button
          type="submit"
          disabled={saving}
          className="inline-flex items-center gap-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white px-6 py-2.5 font-bold shadow-md disabled:opacity-60"
        >
          <Save className="w-4 h-4" /> {saving ? 'Menyimpan...' : 'Simpan & Publikasikan CMS'}
        </button>
      </div>
    </form>
  );
}
