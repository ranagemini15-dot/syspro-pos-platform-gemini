import { useState } from 'react';
import {
  Award,
  Globe,
  Image as ImageIcon,
  Plus,
  RotateCcw,
  Share2,
  Sparkles,
  Trash2,
  Upload,
  Users,
} from 'lucide-react';
import {
  resolvePublicMediaUrl,
  type LPCMSConfig,
  type LPCMSHighlightItem,
} from '../../lib/backoffice/eventCalendarApi';
import { WisataQuranLPBlockBuilder } from './WisataQuranLPBlockBuilder';

export const SYAAMIL_OFFICIAL_PRESET: Partial<LPCMSConfig> = {
  theme_accent: 'syaamil',
  brand_name: 'Syaamil Quran',
  brand_tagline: "Membumikan Al-Qur'an, Menghidupkan Sirah",
  main_website_url: 'https://www.syaamilquran.com/wisata-quran/',
  main_website_label: 'syaamilquran.com',
  announcement_text:
    "Destinasi Wisata Religi & Edukasi Percetakan Al-Qur'an Resmi di Kota Bandung • Tersedia Sesi Reguler & VIP",
  hero_badge: "WISATA QUR'AN RESMI • SYAAMIL QURAN BANDUNG",
  hero_title: "Wisata Qur'an — Saksikan Langsung Proses Pembuatan Mushaf Al-Qur'an",
  hero_subtitle:
    "Program wisata religi dan edukasi dari Syaamil Quran (PT Sygma Examedia Arkanleema) untuk sekolah, pesantren, majelis taklim, instansi, dan komunitas. Cek kalender real-time & reservasi kunjungan rombongan Anda secara online.",
  hero_cta_label: 'Pilih Tanggal & Reservasi',
  stats: [
    { value: '500+', label: 'Lembaga & Sekolah Berkunjung' },
    { value: '30–150', label: 'Peserta per Sesi Kunjungan' },
    { value: '3 Negara', label: 'Jaminan Tashih Resmi' },
    { value: '100%', label: 'Bahan Baku Halal MUI' },
  ],
  highlights: [
    {
      icon: 'shield',
      badge: 'SERTIFIKASI HALAL MUI',
      title: 'Bahan Baku Kertas Halal & Suci',
      description:
        "Menggunakan kertas khusus Al-Qur'an (QPP) bersertifikasi Halal MUI sehingga nyaman dibaca, tahan lama, dan terjaga kesuciannya.",
    },
    {
      icon: 'award',
      badge: 'TASHIH 3 NEGARA',
      title: 'Jaminan Tashih Resmi Internasional',
      description:
        'Lulus pemeriksaan ketat Kementerian Agama RI, KDN Malaysia, dan Pusat Dakwah Islam Brunei Darussalam.',
    },
    {
      icon: 'building',
      badge: 'ADAB MEMULIAKAN MUSHAF',
      title: 'Pabrik Percetakan Berstandar Masjid',
      description:
        "Saksikan langsung proses cetak terintegrasi oleh karyawan yang senantiasa menjaga wudhu dan adab memuliakan Al-Qur'an.",
    },
    {
      icon: 'book',
      badge: 'EDUKASI & PELATIHAN',
      title: 'Program Pelatihan Kequranan',
      description:
        "Dapat dipadukan dengan sesi pelatihan menghafal metode Tikrar, menulis Al-Qur'an, langgam, hingga wawasan sejarah mushaf.",
    },
  ],
  target_audiences: [
    'TK / PAUD',
    'SD / MI',
    'SMP / MTs',
    'SMA / MA',
    'Pondok Pesantren',
    'Mahasiswa',
    'Majelis Taklim',
    'Instansi & Komunitas',
  ],
  location_address:
    'Jl. Babakansari I No. 71, Kel. Babakansari, Kec. Kiaracondong, Kota Bandung, Jawa Barat 40283',
  maps_url: 'https://maps.google.com/?q=Syaamil+Quran+Bandung',
  cs_phone: '(022) 720-8298',
  cs_email: 'info@syaamilquran.com',
  cs_operational_hours: 'Senin – Sabtu, 08:00 – 16:00 WIB',
  social_links: {
    website: 'https://www.syaamilquran.com',
    instagram: 'https://www.instagram.com/syaamil_quran',
    youtube: 'https://www.youtube.com/@SyaamilQuranOfficial',
    facebook: 'https://www.facebook.com/syaamilquran',
  },
  footer_description:
    "Wisata Qur'an Syaamil Quran adalah program wisata religi & edukasi di bawah naungan PT Sygma Examedia Arkanleema untuk menumbuhkan kecintaan umat terhadap Al-Qur'an.",
  seo_title: "Wisata Qur'an Syaamil Quran — Kalender & Reservasi Kunjungan Resmi",
  seo_description:
    "Jadwalkan kunjungan edukasi Wisata Qur'an ke pabrik percetakan Al-Qur'an Syaamil Quran Bandung. Cek kalender real-time, pilih sesi reguler atau VIP, dan reservasi online.",
};

interface Props {
  cms: LPCMSConfig;
  uploadingKey: string | null;
  onChange: (next: LPCMSConfig) => void;
  onUploadMedia: (file: File | null, target: 'brand_logo' | 'secondary_logo' | 'seo_og') => void;
  onApplyPreset: () => void;
}

const HIGHLIGHT_ICONS: { id: LPCMSHighlightItem['icon']; label: string }[] = [
  { id: 'shield', label: 'Perisai (Halal / Mutu)' },
  { id: 'award', label: 'Penghargaan (Tashih)' },
  { id: 'building', label: 'Pabrik / Galeri' },
  { id: 'book', label: 'Mushaf / Pelatihan' },
  { id: 'users', label: 'Rombongan / Komunitas' },
  { id: 'sparkles', label: 'Keunggulan Spesial' },
];

export function WisataQuranCMSBrandPanel({
  cms,
  uploadingKey,
  onChange,
  onUploadMedia,
  onApplyPreset,
}: Props) {
  const [audienceDraft, setAudienceDraft] = useState('');
  const highlights = cms.highlights ?? [];
  const audiences = cms.target_audiences ?? [];
  const social = cms.social_links ?? {};

  const addAudience = () => {
    const clean = audienceDraft.trim();
    if (!clean || audiences.includes(clean)) return;
    onChange({ ...cms, target_audiences: [...audiences, clean] });
    setAudienceDraft('');
  };

  return (
    <div className="space-y-5">
      {/* Kontrol Tayang & Urutan Blok Landing Page (Drag-and-Drop + ON/OFF) */}
      <WisataQuranLPBlockBuilder cms={cms} onChange={onChange} />

      {/* 0. Branding, Logo & Integrasi Website Utama (syaamilquran.com) */}
      <div className="rounded-2xl bg-white dark:bg-slate-900 border border-amber-200 dark:border-amber-900/60 p-5 space-y-4 shadow-sm">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className="font-bold text-sm text-slate-900 dark:text-white flex items-center gap-2">
              <ImageIcon className="w-4 h-4 text-amber-600" /> 0. Logo Brand, Header &amp; Integrasi Website Utama
            </h3>
            <p className="text-[11px] text-slate-500 mt-0.5">
              Unggah logo resmi Wisata Qur&apos;an / Syaamil Qur&apos;an dan tautkan ke website utama agar tampilan
              terlihat satu kesatuan yang profesional.
            </p>
          </div>
          <button
            type="button"
            onClick={onApplyPreset}
            className="inline-flex items-center gap-1.5 rounded-xl bg-amber-100 hover:bg-amber-200 dark:bg-amber-950/60 dark:hover:bg-amber-900 text-amber-900 dark:text-amber-200 px-3 py-1.5 font-bold transition"
          >
            <Sparkles className="w-3.5 h-3.5" /> Isi Preset Resmi Syaamil Qur&apos;an
          </button>
        </div>

        {/* Logo Uploaders (Primary Logo + Secondary/Co-Brand Logo) */}
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {/* Primary Brand Logo */}
          <div className="rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50/70 dark:bg-slate-800/40 p-3.5 space-y-2.5">
            <div className="flex items-center justify-between gap-2">
              <label className="font-bold text-slate-800 dark:text-slate-100">Logo Utama Landing Page (Navbar &amp; Footer)</label>
              <button
                type="button"
                disabled={!cms.brand_logo_url}
                onClick={() => onChange({ ...cms, brand_logo_url: '' })}
                className="inline-flex items-center gap-1 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-2 py-1 text-[10px] font-semibold disabled:opacity-40"
              >
                <RotateCcw className="w-3 h-3" /> Default
              </button>
            </div>
            <div className="flex items-center gap-3">
              <div className="h-14 w-28 rounded-xl border border-slate-200 dark:border-slate-700 bg-white flex items-center justify-center p-1.5 shrink-0">
                <img
                  src={cms.brand_logo_url ? resolvePublicMediaUrl(cms.brand_logo_url) : '/syaamil-group-logo.svg'}
                  alt="Logo Utama"
                  className="max-h-full max-w-full object-contain"
                />
              </div>
              <div className="flex-1 min-w-0 space-y-1.5">
                <div className="flex items-center gap-1.5">
                  <input
                    value={cms.brand_logo_url || ''}
                    onChange={(e) => onChange({ ...cms, brand_logo_url: e.target.value })}
                    placeholder="URL logo PNG/SVG transparan (kosong = logo tenant)"
                    className="flex-1 min-w-0 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-2.5 py-1.5 text-[11px]"
                  />
                  <label className="inline-flex items-center gap-1 rounded-lg bg-amber-600 hover:bg-amber-700 text-white px-2.5 py-1.5 font-bold cursor-pointer shrink-0">
                    <Upload className="w-3 h-3" />
                    {uploadingKey === 'brand_logo' ? '...' : 'Upload'}
                    <input
                      type="file"
                      accept="image/*,.svg"
                      className="hidden"
                      onChange={(e) => {
                        onUploadMedia(e.target.files?.[0] ?? null, 'brand_logo');
                        e.target.value = '';
                      }}
                    />
                  </label>
                </div>
                <p className="text-[10px] text-slate-500">
                  Ideal: PNG/SVG transparan rasio horizontal (mis. 320×96 px) atau kotak (256×256 px).
                </p>
              </div>
            </div>
          </div>

          {/* Secondary / Program Logo */}
          <div className="rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50/70 dark:bg-slate-800/40 p-3.5 space-y-2.5">
            <div className="flex items-center justify-between gap-2">
              <label className="font-bold text-slate-800 dark:text-slate-100">
                Logo Kedua / Program Wisata Qur&apos;an (Opsional)
              </label>
              <button
                type="button"
                disabled={!cms.secondary_logo_url}
                onClick={() => onChange({ ...cms, secondary_logo_url: '' })}
                className="inline-flex items-center gap-1 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-2 py-1 text-[10px] font-semibold disabled:opacity-40"
              >
                <RotateCcw className="w-3 h-3" /> Hapus
              </button>
            </div>
            <div className="flex items-center gap-3">
              <div className="h-14 w-28 rounded-xl border border-dashed border-slate-300 dark:border-slate-700 bg-white flex items-center justify-center p-1.5 shrink-0">
                {cms.secondary_logo_url ? (
                  <img
                    src={resolvePublicMediaUrl(cms.secondary_logo_url)}
                    alt="Logo Program"
                    className="max-h-full max-w-full object-contain"
                  />
                ) : (
                  <span className="text-[10px] text-slate-400">Opsional</span>
                )}
              </div>
              <div className="flex-1 min-w-0 space-y-1.5">
                <div className="flex items-center gap-1.5">
                  <input
                    value={cms.secondary_logo_url || ''}
                    onChange={(e) => onChange({ ...cms, secondary_logo_url: e.target.value })}
                    placeholder="Logo Wisata Qur'an / Co-branding (opsional)"
                    className="flex-1 min-w-0 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-2.5 py-1.5 text-[11px]"
                  />
                  <label className="inline-flex items-center gap-1 rounded-lg bg-slate-800 hover:bg-slate-700 text-white px-2.5 py-1.5 font-bold cursor-pointer shrink-0">
                    <Upload className="w-3 h-3" />
                    {uploadingKey === 'secondary_logo' ? '...' : 'Upload'}
                    <input
                      type="file"
                      accept="image/*,.svg"
                      className="hidden"
                      onChange={(e) => {
                        onUploadMedia(e.target.files?.[0] ?? null, 'secondary_logo');
                        e.target.value = '';
                      }}
                    />
                  </label>
                </div>
                <p className="text-[10px] text-slate-500">
                  Ditampilkan berdampingan di Navbar / Hero sebagai co-branding (mis. Logo Wisata Qur&apos;an).
                </p>
              </div>
            </div>
          </div>
        </div>

        {/* Brand Name, Tagline, Parent Website Link, Announcement */}
        <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
          <div>
            <label className="font-semibold text-slate-600 dark:text-slate-300">Nama Brand di Header &amp; Footer</label>
            <input
              value={cms.brand_name || ''}
              onChange={(e) => onChange({ ...cms, brand_name: e.target.value })}
              placeholder="Syaamil Quran"
              className="mt-1 w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 font-semibold"
            />
          </div>
          <div>
            <label className="font-semibold text-slate-600 dark:text-slate-300">Tagline Brand</label>
            <input
              value={cms.brand_tagline || ''}
              onChange={(e) => onChange({ ...cms, brand_tagline: e.target.value })}
              placeholder="Membumikan Al-Qur'an, Menghidupkan Sirah"
              className="mt-1 w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2"
            />
          </div>
          <div>
            <label className="font-semibold text-slate-600 dark:text-slate-300">
              URL Website Utama (Integrasi Navigasi Kembali)
            </label>
            <input
              value={cms.main_website_url || ''}
              onChange={(e) => onChange({ ...cms, main_website_url: e.target.value })}
              placeholder="https://www.syaamilquran.com/wisata-quran/"
              className="mt-1 w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2"
            />
          </div>
          <div>
            <label className="font-semibold text-slate-600 dark:text-slate-300">Label Link Website Utama</label>
            <input
              value={cms.main_website_label || ''}
              onChange={(e) => onChange({ ...cms, main_website_label: e.target.value })}
              placeholder="syaamilquran.com"
              className="mt-1 w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2"
            />
          </div>
        </div>

        <div>
          <label className="font-semibold text-slate-600 dark:text-slate-300">
            Pita Pengumuman Atas (Top Announcement Bar — Opsional)
          </label>
          <input
            value={cms.announcement_text || ''}
            onChange={(e) => onChange({ ...cms, announcement_text: e.target.value })}
            placeholder="Destinasi Wisata Religi & Edukasi Percetakan Al-Qur'an Resmi di Kota Bandung..."
            className="mt-1 w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2"
          />
        </div>
      </div>

      {/* Keunggulan / Standar Mutu & Target Pengunjung */}
      <div className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-5 space-y-4 shadow-sm">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 className="font-bold text-sm text-slate-900 dark:text-white flex items-center gap-2">
            <Award className="w-4 h-4 text-emerald-600" /> Keunggulan &amp; Standar Mutu (Halal MUI, Tashih, Pabrik Adab)
          </h3>
          <button
            type="button"
            onClick={() =>
              onChange({
                ...cms,
                highlights: [
                  ...highlights,
                  { icon: 'shield', badge: 'KEUNGGULAN', title: '', description: '' },
                ],
              })
            }
            className="inline-flex items-center gap-1 rounded-lg bg-emerald-50 dark:bg-emerald-950 text-emerald-700 dark:text-emerald-300 px-2.5 py-1 font-bold"
          >
            <Plus className="w-3.5 h-3.5" /> Tambah Keunggulan
          </button>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
          {highlights.map((hl, idx) => (
            <div key={idx} className="rounded-xl border border-slate-200 dark:border-slate-700 p-3 space-y-2">
              <div className="flex items-center gap-2">
                <select
                  value={hl.icon || 'shield'}
                  onChange={(e) => {
                    const next = [...highlights];
                    next[idx] = { ...next[idx], icon: e.target.value };
                    onChange({ ...cms, highlights: next });
                  }}
                  className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-2 py-1 text-[11px] font-semibold"
                >
                  {HIGHLIGHT_ICONS.map((ic) => (
                    <option key={ic.id} value={ic.id}>
                      {ic.label}
                    </option>
                  ))}
                </select>
                <input
                  value={hl.badge}
                  onChange={(e) => {
                    const next = [...highlights];
                    next[idx] = { ...next[idx], badge: e.target.value };
                    onChange({ ...cms, highlights: next });
                  }}
                  placeholder="Badge (mis. HALAL MUI)"
                  className="flex-1 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-2 py-1 text-[11px] font-bold uppercase"
                />
                <button
                  type="button"
                  onClick={() => onChange({ ...cms, highlights: highlights.filter((_, i) => i !== idx) })}
                  className="text-rose-500 p-1 hover:bg-rose-50 rounded"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                </button>
              </div>
              <input
                value={hl.title}
                onChange={(e) => {
                  const next = [...highlights];
                  next[idx] = { ...next[idx], title: e.target.value };
                  onChange({ ...cms, highlights: next });
                }}
                placeholder="Judul Keunggulan"
                className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-2.5 py-1.5 font-bold"
              />
              <textarea
                rows={2}
                value={hl.description}
                onChange={(e) => {
                  const next = [...highlights];
                  next[idx] = { ...next[idx], description: e.target.value };
                  onChange({ ...cms, highlights: next });
                }}
                placeholder="Penjelasan singkat keunggulan..."
                className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-2.5 py-1.5"
              />
            </div>
          ))}
        </div>

        {/* Target Audiences */}
        <div className="pt-3 border-t border-slate-100 dark:border-slate-800 space-y-2">
          <div className="font-bold text-slate-700 dark:text-slate-200 flex items-center gap-1.5">
            <Users className="w-3.5 h-3.5 text-indigo-600" /> Segmen Pengunjung (Chips)
          </div>
          <div className="flex flex-wrap gap-1.5">
            {audiences.map((aud, idx) => (
              <span
                key={idx}
                className="inline-flex items-center gap-1.5 rounded-full bg-emerald-50 dark:bg-emerald-950/50 border border-emerald-200 dark:border-emerald-800 px-3 py-1 text-[11px] font-bold text-emerald-800 dark:text-emerald-200"
              >
                {aud}
                <button
                  type="button"
                  onClick={() => onChange({ ...cms, target_audiences: audiences.filter((_, i) => i !== idx) })}
                  className="text-emerald-600 hover:text-rose-600 font-black"
                >
                  ×
                </button>
              </span>
            ))}
          </div>
          <div className="flex items-center gap-2 max-w-md">
            <input
              value={audienceDraft}
              onChange={(e) => setAudienceDraft(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') {
                  e.preventDefault();
                  addAudience();
                }
              }}
              placeholder="Tambah segmen (mis. Korporasi, Alumni, Keluarga)..."
              className="flex-1 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-2.5 py-1.5"
            />
            <button
              type="button"
              onClick={addAudience}
              className="rounded-lg bg-slate-800 hover:bg-slate-700 text-white px-3 py-1.5 font-bold"
            >
              Tambah
            </button>
          </div>
        </div>
      </div>

      {/* Kontak Resmi, Sosial Media, Footer & SEO */}
      <div className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-5 space-y-4 shadow-sm">
        <h3 className="font-bold text-sm text-slate-900 dark:text-white flex items-center gap-2">
          <Share2 className="w-4 h-4 text-sky-600" /> Kontak Resmi, Sosial Media, Footer &amp; Optimasi SEO
        </h3>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
          <div>
            <label className="font-semibold text-slate-600 dark:text-slate-300">Telepon Kantor</label>
            <input
              value={cms.cs_phone || ''}
              onChange={(e) => onChange({ ...cms, cs_phone: e.target.value })}
              placeholder="(022) 720-8298"
              className="mt-1 w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2"
            />
          </div>
          <div>
            <label className="font-semibold text-slate-600 dark:text-slate-300">Email Resmi</label>
            <input
              value={cms.cs_email || ''}
              onChange={(e) => onChange({ ...cms, cs_email: e.target.value })}
              placeholder="info@syaamilquran.com"
              className="mt-1 w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2"
            />
          </div>
          <div>
            <label className="font-semibold text-slate-600 dark:text-slate-300">Website Utama (Footer)</label>
            <input
              value={social.website || ''}
              onChange={(e) => onChange({ ...cms, social_links: { ...social, website: e.target.value } })}
              placeholder="https://www.syaamilquran.com"
              className="mt-1 w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2"
            />
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
          <div>
            <label className="font-semibold text-slate-600 dark:text-slate-300">Instagram URL</label>
            <input
              value={social.instagram || ''}
              onChange={(e) => onChange({ ...cms, social_links: { ...social, instagram: e.target.value } })}
              placeholder="https://instagram.com/syaamil_quran"
              className="mt-1 w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2"
            />
          </div>
          <div>
            <label className="font-semibold text-slate-600 dark:text-slate-300">YouTube URL</label>
            <input
              value={social.youtube || ''}
              onChange={(e) => onChange({ ...cms, social_links: { ...social, youtube: e.target.value } })}
              placeholder="https://youtube.com/@SyaamilQuranOfficial"
              className="mt-1 w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2"
            />
          </div>
          <div>
            <label className="font-semibold text-slate-600 dark:text-slate-300">Facebook URL</label>
            <input
              value={social.facebook || ''}
              onChange={(e) => onChange({ ...cms, social_links: { ...social, facebook: e.target.value } })}
              placeholder="https://facebook.com/syaamilquran"
              className="mt-1 w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2"
            />
          </div>
          <div>
            <label className="font-semibold text-slate-600 dark:text-slate-300">TikTok URL (Opsional)</label>
            <input
              value={social.tiktok || ''}
              onChange={(e) => onChange({ ...cms, social_links: { ...social, tiktok: e.target.value } })}
              placeholder="https://tiktok.com/@syaamilquran"
              className="mt-1 w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2"
            />
          </div>
        </div>

        <div>
          <label className="font-semibold text-slate-600 dark:text-slate-300">Deskripsi Profil Singkat di Footer</label>
          <textarea
            rows={2}
            value={cms.footer_description || ''}
            onChange={(e) => onChange({ ...cms, footer_description: e.target.value })}
            placeholder="Wisata Qur'an Syaamil Quran adalah program wisata religi & edukasi di bawah naungan PT Sygma Examedia Arkanleema..."
            className="mt-1 w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2"
          />
        </div>

        {/* SEO Meta & OpenGraph Share Image */}
        <div className="pt-3 border-t border-slate-100 dark:border-slate-800 grid grid-cols-1 md:grid-cols-3 gap-3">
          <div>
            <label className="font-semibold text-slate-600 dark:text-slate-300 flex items-center gap-1">
              <Globe className="w-3.5 h-3.5 text-emerald-600" /> Judul SEO (Browser Tab &amp; Google)
            </label>
            <input
              value={cms.seo_title || ''}
              onChange={(e) => onChange({ ...cms, seo_title: e.target.value })}
              placeholder="Wisata Qur'an Syaamil Quran — Kalender & Reservasi"
              className="mt-1 w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2"
            />
          </div>
          <div>
            <label className="font-semibold text-slate-600 dark:text-slate-300">Meta Description (SEO &amp; Preview WA)</label>
            <input
              value={cms.seo_description || ''}
              onChange={(e) => onChange({ ...cms, seo_description: e.target.value })}
              placeholder="Jadwalkan kunjungan edukasi Wisata Qur'an Syaamil Bandung..."
              className="mt-1 w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2"
            />
          </div>
          <div>
            <label className="font-semibold text-slate-600 dark:text-slate-300">Gambar Preview Share (OG Image)</label>
            <div className="mt-1 flex items-center gap-1.5">
              <input
                value={cms.seo_og_image_url || ''}
                onChange={(e) => onChange({ ...cms, seo_og_image_url: e.target.value })}
                placeholder="1200×630 px (opsional)"
                className="flex-1 min-w-0 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-2.5 py-2"
              />
              <label className="inline-flex items-center gap-1 rounded-xl bg-slate-800 hover:bg-slate-700 text-white px-2.5 py-2 font-bold cursor-pointer shrink-0">
                <Upload className="w-3 h-3" />
                {uploadingKey === 'seo_og' ? '...' : 'Upload'}
                <input
                  type="file"
                  accept="image/*"
                  className="hidden"
                  onChange={(e) => {
                    onUploadMedia(e.target.files?.[0] ?? null, 'seo_og');
                    e.target.value = '';
                  }}
                />
              </label>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
