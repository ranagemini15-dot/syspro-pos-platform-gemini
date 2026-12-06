import { useState } from 'react';
import {
  ArrowDown,
  ArrowUp,
  Eye,
  EyeOff,
  GripVertical,
  Layers,
  Lock,
  RotateCcw,
} from 'lucide-react';
import {
  DEFAULT_LP_SECTION_ORDER,
  isLPSectionVisible,
  resolveLPSectionOrder,
  type LPCMSConfig,
  type LPReorderableSectionKey,
  type LPSectionKey,
} from '../../lib/backoffice/eventCalendarApi';

interface BlockMeta {
  key: LPReorderableSectionKey;
  label: string;
  hint: string;
  toggleKey?: LPSectionKey;
  alwaysOn?: boolean;
  subToggles?: { key: LPSectionKey; label: string }[];
}

const BLOCK_META_MAP: Record<LPReorderableSectionKey, BlockMeta> = {
  hero: {
    key: 'hero',
    label: 'Hero Section & Banner',
    hint: 'Judul utama, deskripsi, tombol CTA & video profil',
    toggleKey: 'hero',
    subToggles: [{ key: 'stats', label: 'Statistik Hero' }],
  },
  highlights: {
    key: 'highlights',
    label: 'Blok Standar Mutu & Keunggulan',
    hint: 'Halal MUI, Tashih 3 Negara, Pabrik Adab (bisa OFF bila sudah ada di syaamilquran.com)',
    toggleKey: 'highlights',
  },
  audiences: {
    key: 'audiences',
    label: 'Blok Kalangan / Kategori Rombongan',
    hint: 'Chips Master Kategori (PAUD/TK, SD, MTs, dll.) — bisa diklik lihat daftar & tanggal kunjungan!',
    toggleKey: 'audiences',
  },
  promos: {
    key: 'promos',
    label: 'Seksi Promo Aktif (BOGO / Diskon)',
    hint: 'Kartu promo otomatis dari t_promotion',
    toggleKey: 'promos',
  },
  calendar: {
    key: 'calendar',
    label: "Kalender Ketersediaan Wisata Qur'an",
    hint: 'Kalender interaktif & formulir reservasi (geser ke posisi mana saja sesuai prioritas)',
    alwaysOn: true,
  },
  packages: {
    key: 'packages',
    label: 'Seksi Paket Mushaf',
    hint: 'Showcase kartu pilihan paket rombongan',
    toggleKey: 'packages',
  },
  itinerary: {
    key: 'itinerary',
    label: 'Alur Pengalaman Kunjungan (Rundown)',
    hint: "Tahapan tur Wisata Qur'an di percetakan",
    toggleKey: 'itinerary',
  },
  gallery: {
    key: 'gallery',
    label: 'Galeri Dokumentasi Foto',
    hint: 'Foto dokumentasi kunjungan rombongan',
    toggleKey: 'gallery',
  },
  testimonials: {
    key: 'testimonials',
    label: 'Kesan & Testimoni Lembaga',
    hint: 'Ulasan sekolah / lembaga yang pernah berkunjung',
    toggleKey: 'testimonials',
  },
  faq_location: {
    key: 'faq_location',
    label: 'FAQ & Lokasi / Peta / Kontak CS',
    hint: 'Accordion tanya jawab berdampingan dengan alamat Bandung, Google Maps & WhatsApp CS',
    subToggles: [
      { key: 'faq', label: 'FAQ' },
      { key: 'location', label: 'Lokasi & Peta' },
    ],
  },
};

interface Props {
  cms: LPCMSConfig;
  onChange: (next: LPCMSConfig) => void;
}

export function WisataQuranLPBlockBuilder({ cms, onChange }: Props) {
  const [draggingKey, setDraggingKey] = useState<LPReorderableSectionKey | null>(null);
  const [dragOverKey, setDragOverKey] = useState<LPReorderableSectionKey | null>(null);

  const orderedKeys = resolveLPSectionOrder(cms.section_order);

  const toggleVisibility = (key: LPSectionKey) => {
    const nextVal = !isLPSectionVisible(cms, key);
    const nextMap = { ...(cms.section_visibility ?? {}), [key]: nextVal };
    const patch: Partial<LPCMSConfig> = { section_visibility: nextMap };
    if (key === 'promos') patch.show_promo_section = nextVal;
    if (key === 'packages') patch.show_packages_section = nextVal;
    onChange({ ...cms, ...patch });
  };

  const commitOrder = (nextOrder: LPReorderableSectionKey[]) => {
    onChange({ ...cms, section_order: nextOrder });
  };

  const moveByIndex = (fromIdx: number, toIdx: number) => {
    if (fromIdx === toIdx || toIdx < 0 || toIdx >= orderedKeys.length) return;
    const next = [...orderedKeys];
    const [moved] = next.splice(fromIdx, 1);
    next.splice(toIdx, 0, moved);
    commitOrder(next);
  };

  const handleDropOn = (targetKey: LPReorderableSectionKey) => {
    if (!draggingKey || draggingKey === targetKey) {
      setDraggingKey(null);
      setDragOverKey(null);
      return;
    }
    const fromIdx = orderedKeys.indexOf(draggingKey);
    const toIdx = orderedKeys.indexOf(targetKey);
    if (fromIdx >= 0 && toIdx >= 0) {
      moveByIndex(fromIdx, toIdx);
    }
    setDraggingKey(null);
    setDragOverKey(null);
  };

  const applyCompactIntegratedMode = () => {
    onChange({
      ...cms,
      show_promo_section: true,
      show_packages_section: true,
      section_order: [
        'hero',
        'calendar',
        'audiences',
        'packages',
        'promos',
        'faq_location',
        'highlights',
        'itinerary',
        'gallery',
        'testimonials',
      ],
      section_visibility: {
        announcement: true,
        hero: true,
        stats: false,
        highlights: false,
        audiences: true,
        promos: true,
        packages: true,
        itinerary: false,
        gallery: false,
        testimonials: false,
        faq: true,
        location: true,
        footer: true,
      },
    });
  };

  const showAllSections = () => {
    onChange({
      ...cms,
      show_promo_section: true,
      show_packages_section: true,
      section_visibility: {
        announcement: true,
        hero: true,
        stats: true,
        highlights: true,
        audiences: true,
        promos: true,
        packages: true,
        itinerary: true,
        gallery: true,
        testimonials: true,
        faq: true,
        location: true,
        footer: true,
      },
    });
  };

  const announcementOn = isLPSectionVisible(cms, 'announcement');
  const footerOn = isLPSectionVisible(cms, 'footer');

  return (
    <div className="rounded-2xl bg-white dark:bg-slate-900 border border-indigo-200 dark:border-indigo-900/60 p-5 space-y-3.5 shadow-sm">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div>
          <h3 className="font-bold text-sm text-slate-900 dark:text-white flex items-center gap-2">
            <Layers className="w-4 h-4 text-indigo-600" /> Kontrol Tayang &amp; Urutan Blok LP (Drag &amp; Drop + ON/OFF)
          </h3>
          <p className="text-[11px] text-slate-500 mt-0.5">
            <strong>Tarik (drag)</strong> kartu ke atas/bawah atau klik panah <strong>↑ / ↓</strong> untuk mengatur
            urutan tampilan (mis. geser <em>Kalangan Rombongan</em> ke bawah <em>Kalender</em>), lalu klik sakelar{' '}
            <strong>TAYANG / OFF</strong>.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-1.5">
          <button
            type="button"
            onClick={applyCompactIntegratedMode}
            className="rounded-lg bg-indigo-100 hover:bg-indigo-200 dark:bg-indigo-950/60 text-indigo-800 dark:text-indigo-200 px-2.5 py-1.5 text-[11px] font-bold"
          >
            Mode Ringkas (Kalender di Atas)
          </button>
          <button
            type="button"
            onClick={showAllSections}
            className="rounded-lg border border-slate-300 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 px-2.5 py-1.5 text-[11px] font-bold"
          >
            Tayangkan Semua
          </button>
          <button
            type="button"
            onClick={() => commitOrder([...DEFAULT_LP_SECTION_ORDER])}
            className="inline-flex items-center gap-1 rounded-lg border border-slate-300 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 px-2.5 py-1.5 text-[11px] font-bold"
          >
            <RotateCcw className="w-3 h-3" /> Reset Urutan
          </button>
        </div>
      </div>

      {/* Top Anchored Chrome: Pita Pengumuman Atas */}
      <div
        className={`rounded-xl border border-dashed px-3.5 py-2.5 flex items-center justify-between gap-3 ${
          announcementOn
            ? 'border-emerald-300/80 dark:border-emerald-800 bg-emerald-50/40 dark:bg-emerald-950/20'
            : 'border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950/40 opacity-70'
        }`}
      >
        <div className="flex items-center gap-2.5 min-w-0">
          <span className="rounded-md bg-slate-200 dark:bg-slate-800 px-2 py-0.5 text-[10px] font-mono font-bold text-slate-600 dark:text-slate-300 shrink-0">
            ATAS
          </span>
          <div className="min-w-0">
            <div className="font-bold text-slate-900 dark:text-white">Pita Pengumuman Atas &amp; Link Website Utama</div>
            <div className="text-[10px] text-slate-500 truncate">
              Tampil paling atas di atas Navbar (termasuk tautan Kembali ke syaamilquran.com)
            </div>
          </div>
        </div>
        <button
          type="button"
          onClick={() => toggleVisibility('announcement')}
          className={`shrink-0 inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-[10px] font-extrabold transition ${
            announcementOn
              ? 'bg-emerald-600 text-white hover:bg-emerald-700'
              : 'bg-slate-300 dark:bg-slate-700 text-slate-700 dark:text-slate-300'
          }`}
        >
          {announcementOn ? <Eye className="w-3 h-3" /> : <EyeOff className="w-3 h-3" />}
          {announcementOn ? 'TAYANG' : 'OFF'}
        </button>
      </div>

      {/* Draggable Reorderable Sections List */}
      <div className="space-y-2">
        {orderedKeys.map((secKey, idx) => {
          const meta = BLOCK_META_MAP[secKey];
          const isMainOn = meta.alwaysOn
            ? true
            : meta.toggleKey
              ? isLPSectionVisible(cms, meta.toggleKey)
              : (meta.subToggles ?? []).some((st) => isLPSectionVisible(cms, st.key));
          const isDragging = draggingKey === secKey;
          const isOver = dragOverKey === secKey && draggingKey !== secKey;

          return (
            <div
              key={secKey}
              draggable
              onDragStart={(e) => {
                setDraggingKey(secKey);
                e.dataTransfer.effectAllowed = 'move';
                e.dataTransfer.setData('text/plain', secKey);
              }}
              onDragOver={(e) => {
                e.preventDefault();
                e.dataTransfer.dropEffect = 'move';
                if (dragOverKey !== secKey) setDragOverKey(secKey);
              }}
              onDragLeave={() => {
                if (dragOverKey === secKey) setDragOverKey(null);
              }}
              onDrop={(e) => {
                e.preventDefault();
                handleDropOn(secKey);
              }}
              onDragEnd={() => {
                setDraggingKey(null);
                setDragOverKey(null);
              }}
              className={`rounded-xl border px-3 py-2.5 transition select-none flex flex-wrap items-center justify-between gap-2.5 cursor-grab active:cursor-grabbing ${
                isDragging
                  ? 'opacity-45 scale-[0.99] border-indigo-400 bg-indigo-50/40 dark:bg-indigo-950/30'
                  : isOver
                    ? 'ring-2 ring-indigo-500 border-indigo-500 bg-indigo-50/60 dark:bg-indigo-950/40'
                    : isMainOn
                      ? 'border-emerald-300/80 dark:border-emerald-800/80 bg-emerald-50/50 dark:bg-emerald-950/25 hover:border-indigo-400'
                      : 'border-slate-200 dark:border-slate-800 bg-slate-50/80 dark:bg-slate-950/50 opacity-75 hover:opacity-100'
              }`}
            >
              {/* Drag Handle + Order Pill + Title */}
              <div className="flex items-center gap-2.5 min-w-0 flex-1">
                <div className="flex items-center gap-1.5 text-slate-400 shrink-0" title="Tarik untuk mengubah urutan">
                  <GripVertical className="w-4 h-4 text-slate-400" />
                  <span className="w-6 h-6 rounded-lg bg-slate-900 dark:bg-indigo-600 text-white text-[10px] font-black flex items-center justify-center tabular-nums">
                    {idx + 1}
                  </span>
                </div>
                <div className="min-w-0">
                  <div className="font-bold text-slate-900 dark:text-white leading-snug flex flex-wrap items-center gap-1.5">
                    <span>{meta.label}</span>
                    {meta.alwaysOn && (
                      <span className="inline-flex items-center gap-0.5 rounded-full bg-amber-100 dark:bg-amber-950/70 text-amber-800 dark:text-amber-300 px-2 py-0.5 text-[9.5px] font-extrabold">
                        <Lock className="w-2.5 h-2.5" /> BLOK INTI
                      </span>
                    )}
                  </div>
                  <div className="text-[10.5px] text-slate-500 leading-snug">{meta.hint}</div>
                </div>
              </div>

              {/* Controls: Sub-toggles + Up/Down arrows + Main ON/OFF */}
              <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                {meta.subToggles?.map((st) => {
                  const subOn = isLPSectionVisible(cms, st.key);
                  return (
                    <button
                      key={st.key}
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        toggleVisibility(st.key);
                      }}
                      className={`inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-[10px] font-bold border transition ${
                        subOn
                          ? 'bg-white dark:bg-slate-900 border-emerald-400 text-emerald-700 dark:text-emerald-300'
                          : 'bg-slate-200/70 dark:bg-slate-800 border-slate-300 dark:border-slate-700 text-slate-500'
                      }`}
                    >
                      {subOn ? <Eye className="w-3 h-3" /> : <EyeOff className="w-3 h-3" />}
                      {st.label}
                    </button>
                  );
                })}

                <div className="inline-flex items-center rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 overflow-hidden">
                  <button
                    type="button"
                    disabled={idx === 0}
                    onClick={(e) => {
                      e.stopPropagation();
                      moveByIndex(idx, idx - 1);
                    }}
                    title="Geser ke atas"
                    className="p-1.5 hover:bg-slate-100 dark:hover:bg-slate-800 disabled:opacity-30"
                  >
                    <ArrowUp className="w-3.5 h-3.5" />
                  </button>
                  <button
                    type="button"
                    disabled={idx === orderedKeys.length - 1}
                    onClick={(e) => {
                      e.stopPropagation();
                      moveByIndex(idx, idx + 1);
                    }}
                    title="Geser ke bawah"
                    className="p-1.5 border-l border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 disabled:opacity-30"
                  >
                    <ArrowDown className="w-3.5 h-3.5" />
                  </button>
                </div>

                {meta.toggleKey && (
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      toggleVisibility(meta.toggleKey!);
                    }}
                    className={`inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-[10px] font-extrabold transition ${
                      isMainOn
                        ? 'bg-emerald-600 text-white hover:bg-emerald-700'
                        : 'bg-slate-300 dark:bg-slate-700 text-slate-700 dark:text-slate-300 hover:bg-slate-400'
                    }`}
                  >
                    {isMainOn ? <Eye className="w-3 h-3" /> : <EyeOff className="w-3 h-3" />}
                    {isMainOn ? 'TAYANG' : 'OFF'}
                  </button>
                )}
              </div>
            </div>
          );
        })}
      </div>

      {/* Bottom Anchored Chrome: Corporate Footer */}
      <div
        className={`rounded-xl border border-dashed px-3.5 py-2.5 flex items-center justify-between gap-3 ${
          footerOn
            ? 'border-emerald-300/80 dark:border-emerald-800 bg-emerald-50/40 dark:bg-emerald-950/20'
            : 'border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950/40 opacity-70'
        }`}
      >
        <div className="flex items-center gap-2.5 min-w-0">
          <span className="rounded-md bg-slate-200 dark:bg-slate-800 px-2 py-0.5 text-[10px] font-mono font-bold text-slate-600 dark:text-slate-300 shrink-0">
            BAWAH
          </span>
          <div className="min-w-0">
            <div className="font-bold text-slate-900 dark:text-white">Corporate Footer Bawah</div>
            <div className="text-[10px] text-slate-500 truncate">
              Footer gelap 3 kolom ala syaamilquran.com (logo, navigasi, sosial media &amp; kontak)
            </div>
          </div>
        </div>
        <button
          type="button"
          onClick={() => toggleVisibility('footer')}
          className={`shrink-0 inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-[10px] font-extrabold transition ${
            footerOn
              ? 'bg-emerald-600 text-white hover:bg-emerald-700'
              : 'bg-slate-300 dark:bg-slate-700 text-slate-700 dark:text-slate-300'
          }`}
        >
          {footerOn ? <Eye className="w-3 h-3" /> : <EyeOff className="w-3 h-3" />}
          {footerOn ? 'TAYANG' : 'OFF'}
        </button>
      </div>
    </div>
  );
}
