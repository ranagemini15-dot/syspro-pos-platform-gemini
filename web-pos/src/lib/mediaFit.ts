export type MediaFitMode = 'cover' | 'contain' | 'fill';

export type MediaSlotPresetKey = 'hero' | 'promo_banner' | 'gallery' | 'cfd_media';

export interface MediaSlotRecommendation {
  key: MediaSlotPresetKey;
  title: string;
  idealSize: string;
  ratioLabel: string;
  maxSizeLabel: string;
  defaultFit: MediaFitMode;
  tip: string;
}

export const MEDIA_RECOMMENDATIONS: Record<MediaSlotPresetKey, MediaSlotRecommendation> = {
  hero: {
    key: 'hero',
    title: 'Hero Banner CMS (/wisata-quran)',
    idealSize: '1920 × 800 px (atau 1920 × 1080 px)',
    ratioLabel: '16:9 / 21:9 Landscape',
    maxSizeLabel: 'Maks. 8 MB (ideal < 500 KB WebP/JPG)',
    defaultFit: 'cover',
    tip: 'Taruh objek utama di tengah/kanan agar tidak tertutup teks judul di sisi kiri.',
  },
  promo_banner: {
    key: 'promo_banner',
    title: 'Banner Poster Promo / Diskon / Event (LP & CFD)',
    idealSize: '1600 × 900 px (atau 1280 × 720 px)',
    ratioLabel: '16:9 Landscape',
    maxSizeLabel: 'Maks. 8 MB (ideal < 400 KB WebP/JPG/PNG)',
    defaultFit: 'cover',
    tip: 'Jika mengunggah poster kotak (1:1) atau portrait (4:5) bertuliskan teks promo, pilih mode Original agar teks tidak terpotong.',
  },
  gallery: {
    key: 'gallery',
    title: 'Galeri Dokumentasi CMS',
    idealSize: '1200 × 800 px (atau 1200 × 900 px)',
    ratioLabel: '3:2 / 4:3 Landscape',
    maxSizeLabel: 'Maks. 8 MB (ideal < 400 KB WebP/JPG)',
    defaultFit: 'cover',
    tip: 'Gunakan foto horizontal agar seragam di grid galeri 3 kolom.',
  },
  cfd_media: {
    key: 'cfd_media',
    title: 'Media Slideshow Customer Display (CFD)',
    idealSize: '1920 × 1080 px (Standby) • 800 × 1000 px (Panel Samping)',
    ratioLabel: '16:9 Full HD',
    maxSizeLabel: 'Maks. 30 MB (PNG/JPG/WEBP/MP4/WEBM)',
    defaultFit: 'contain',
    tip: 'Pilih Full untuk banner 16:9 penuh tanpa tepi, Original untuk poster agar anti potong, atau Stretch untuk memenuhi bingkai 100%.',
  },
};

export const MEDIA_FIT_OPTIONS: Array<{
  value: MediaFitMode;
  label: string;
  shortDesc: string;
}> = [
  {
    value: 'cover',
    label: 'Full',
    shortDesc: 'Isi penuh bingkai secara proporsional (crop tepi rapi)',
  },
  {
    value: 'contain',
    label: 'Original',
    shortDesc: 'Tampil 100% utuh sesuai rasio asli (anti potong teks)',
  },
  {
    value: 'fill',
    label: 'Stretch',
    shortDesc: 'Tarik lebar & tinggi agar pas 100% mengisi bingkai',
  },
];

const FIT_HASH_RE = /(?:^|&)fit=(cover|contain|fill)(?:&|$)/i;

/**
 * Extracts image fit mode from URL hash metadata (e.g. "/uploads/landing-page/lp-1.jpg#fit=contain").
 * Browsers strip "#..." before HTTP requests, so static file serving and query strings stay intact.
 */
export function parseMediaFitMode(url?: string | null, fallback: MediaFitMode = 'cover'): MediaFitMode {
  const raw = (url ?? '').trim();
  const hashIdx = raw.indexOf('#');
  if (hashIdx < 0) return fallback;
  const hash = raw.slice(hashIdx + 1);
  const m = hash.match(FIT_HASH_RE);
  if (m?.[1]) {
    const v = m[1].toLowerCase();
    if (v === 'cover' || v === 'contain' || v === 'fill') return v;
  }
  return fallback;
}

/**
 * Removes "#fit=..." metadata from a URL while preserving any query string or other hash tokens (like "#video").
 */
export function stripMediaFitHash(url?: string | null): string {
  const raw = (url ?? '').trim();
  const hashIdx = raw.indexOf('#');
  if (hashIdx < 0) return raw;
  const base = raw.slice(0, hashIdx);
  const parts = raw
    .slice(hashIdx + 1)
    .split('&')
    .filter((p) => p && !/^fit=(cover|contain|fill)$/i.test(p));
  return parts.length > 0 ? `${base}#${parts.join('&')}` : base;
}

/**
 * Writes "#fit=<mode>" onto a media URL without breaking query parameters or "#video".
 */
export function applyMediaFitMode(url: string, fit: MediaFitMode): string {
  const clean = stripMediaFitHash(url);
  if (!clean) return '';
  const hashIdx = clean.indexOf('#');
  if (hashIdx >= 0) {
    return `${clean}&fit=${fit}`;
  }
  return `${clean}#fit=${fit}`;
}

/**
 * Returns the Tailwind object-fit utility class for the given MediaFitMode.
 */
export function mediaFitClassName(fit: MediaFitMode): 'object-cover' | 'object-contain' | 'object-fill' {
  switch (fit) {
    case 'contain':
      return 'object-contain';
    case 'fill':
      return 'object-fill';
    default:
      return 'object-cover';
  }
}

export function formatAspectRatioLabel(width: number, height: number): string {
  if (!width || !height) return '';
  const r = width / height;
  if (Math.abs(r - 16 / 9) < 0.08) return '16:9';
  if (Math.abs(r - 21 / 9) < 0.15) return '21:9';
  if (Math.abs(r - 3 / 2) < 0.08) return '3:2';
  if (Math.abs(r - 4 / 3) < 0.08) return '4:3';
  if (Math.abs(r - 1) < 0.06) return '1:1';
  if (Math.abs(r - 4 / 5) < 0.06) return '4:5 Portrait';
  if (Math.abs(r - 9 / 16) < 0.06) return '9:16 Portrait';
  return r > 1 ? `Landscape (${r.toFixed(2)}:1)` : `Portrait (1:${(1 / r).toFixed(2)})`;
}
