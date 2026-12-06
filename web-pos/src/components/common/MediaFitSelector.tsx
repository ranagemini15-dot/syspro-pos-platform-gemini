import { useState } from 'react';
import { Expand, Image as ImageIcon, Maximize2, MoveHorizontal } from 'lucide-react';
import {
  MEDIA_FIT_OPTIONS,
  MEDIA_RECOMMENDATIONS,
  formatAspectRatioLabel,
  mediaFitClassName,
  type MediaFitMode,
  type MediaSlotPresetKey,
} from '../../lib/mediaFit';

interface MediaFitSelectorProps {
  preset: MediaSlotPresetKey;
  fitMode: MediaFitMode;
  onChangeFit: (next: MediaFitMode) => void;
  previewUrl?: string;
  previewHeightClass?: string;
  compact?: boolean;
  hideGuide?: boolean;
}

export function MediaFitSelector({
  preset,
  fitMode,
  onChangeFit,
  previewUrl,
  previewHeightClass = 'h-32',
  compact = false,
  hideGuide = false,
}: MediaFitSelectorProps) {
  const rec = MEDIA_RECOMMENDATIONS[preset];
  const [dims, setDims] = useState<{ w: number; h: number } | null>(null);

  const ratioLabel = dims ? formatAspectRatioLabel(dims.w, dims.h) : '';
  const isPortrait = dims ? dims.h > dims.w : false;
  const isLowRes = dims ? dims.w < 720 : false;

  const iconFor = (mode: MediaFitMode) => {
    if (mode === 'cover') return <Maximize2 className="w-3 h-3" />;
    if (mode === 'contain') return <ImageIcon className="w-3 h-3" />;
    return <MoveHorizontal className="w-3 h-3" />;
  };

  return (
    <div className="space-y-2">
      {!hideGuide && (
        <div className="rounded-lg border border-sky-200/80 dark:border-sky-900/70 bg-sky-50/70 dark:bg-sky-950/30 px-2.5 py-1.5 text-[10px] text-sky-900 dark:text-sky-200 leading-relaxed">
          <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 font-semibold">
            <span className="inline-flex items-center gap-1 text-sky-700 dark:text-sky-300 font-bold">
              <Expand className="w-3 h-3 shrink-0" />
              Ukuran Ideal:
            </span>
            <span>{rec.idealSize}</span>
            <span className="text-sky-600/80 dark:text-sky-400">• {rec.ratioLabel}</span>
            <span className="text-slate-500 dark:text-slate-400">({rec.maxSizeLabel})</span>
          </div>
          {!compact && <div className="text-[10px] text-slate-600 dark:text-slate-400 mt-0.5">{rec.tip}</div>}
        </div>
      )}

      {/* Mode Tampilan: Full / Original / Stretch */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="text-[10px] font-bold text-slate-600 dark:text-slate-300">Mode Tampilan Gambar:</span>
        <div className="inline-flex rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-100/90 dark:bg-slate-800/80 p-0.5 gap-0.5">
          {MEDIA_FIT_OPTIONS.map((opt) => {
            const active = fitMode === opt.value;
            return (
              <button
                key={opt.value}
                type="button"
                title={opt.shortDesc}
                onClick={() => onChangeFit(opt.value)}
                className={`inline-flex items-center gap-1 rounded-md px-2 py-1 text-[10px] font-bold transition ${
                  active
                    ? 'bg-indigo-600 text-white shadow-xs'
                    : 'text-slate-600 dark:text-slate-300 hover:bg-white dark:hover:bg-slate-700'
                }`}
              >
                {iconFor(opt.value)}
                {opt.label}
              </button>
            );
          })}
        </div>
      </div>

      {!compact && (
        <div className="text-[10px] text-slate-500 dark:text-slate-400">
          {MEDIA_FIT_OPTIONS.find((o) => o.value === fitMode)?.shortDesc}
        </div>
      )}

      {previewUrl && (
        <div className="space-y-1">
          <div
            className={`relative rounded-xl overflow-hidden border border-slate-200 dark:border-slate-700 ${previewHeightClass} bg-slate-950/90 flex items-center justify-center`}
          >
            {fitMode === 'contain' && (
              <img
                src={previewUrl}
                alt=""
                aria-hidden="true"
                className="absolute inset-0 w-full h-full object-cover opacity-25 blur-xl scale-110 pointer-events-none"
              />
            )}
            <img
              src={previewUrl}
              alt="Preview gambar"
              onLoad={(e) => {
                const w = e.currentTarget.naturalWidth;
                const h = e.currentTarget.naturalHeight;
                if (w > 0 && h > 0) setDims({ w, h });
              }}
              onError={() => setDims(null)}
              className={`relative z-10 w-full h-full ${mediaFitClassName(fitMode)}`}
            />
            {dims && (
              <span className="absolute bottom-1.5 right-1.5 z-20 rounded-md bg-slate-950/80 text-white px-2 py-0.5 text-[10px] font-mono font-semibold backdrop-blur-xs">
                {dims.w} × {dims.h} px{ratioLabel ? ` (${ratioLabel})` : ''}
              </span>
            )}
          </div>

          {dims && (isPortrait || isLowRes) && (
            <div className="text-[10px] text-amber-700 dark:text-amber-400 font-medium">
              {isPortrait && fitMode === 'cover'
                ? 'Tips: Gambar ini portrait (vertikal). Klik mode "Original" di atas agar teks/isi poster tidak terpotong di LP maupun CFD.'
                : isLowRes
                  ? `Tips: Resolusi ${dims.w}×${dims.h} px tergolong kecil; disarankan minimal lebar 1200 px agar tajam di layar lebar.`
                  : null}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
