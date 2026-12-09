import { useEffect, useMemo, useRef, useState, type FormEvent } from 'react';
import { BadgeDollarSign, RotateCcw, ShieldCheck, Tag, X } from 'lucide-react';
import { formatCurrency } from '../../lib/format';

export interface PriceOverrideTarget {
  kodeProduk: string;
  namaProduk: string;
  qty: number;
  currentPrice: number;
  hasExistingOverride: boolean;
  pinAuthorized: boolean;
}

export interface PriceOverrideModalProps {
  target: PriceOverrideTarget | null;
  onApply: (kodeProduk: string, nextPrice: number) => void;
  onReset: (kodeProduk: string) => void;
  onClose: () => void;
}

const QUICK_DELTAS = [-5000, -1000, 1000, 5000];

export function PriceOverrideModal({
  target,
  onApply,
  onReset,
  onClose,
}: PriceOverrideModalProps) {
  const inputRef = useRef<HTMLInputElement | null>(null);
  const [priceInput, setPriceInput] = useState('');
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!target) return;
    setPriceInput(target.currentPrice > 0 ? String(Math.round(target.currentPrice)) : '');
    setError(null);
    window.setTimeout(() => {
      inputRef.current?.focus();
      inputRef.current?.select();
    }, 30);
  }, [target]);

  useEffect(() => {
    if (!target) return;
    const onEsc = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        onClose();
      }
    };
    window.addEventListener('keydown', onEsc);
    return () => window.removeEventListener('keydown', onEsc);
  }, [target, onClose]);

  const parsedPrice = useMemo(() => {
    const clean = priceInput.replace(/[^0-9.,]/g, '').replace(',', '.').trim();
    if (clean === '') return NaN;
    const n = Number(clean);
    return Number.isFinite(n) ? Math.round(n) : NaN;
  }, [priceInput]);

  const preview = useMemo(() => {
    if (!target) {
      return { currentSub: 0, nextSub: 0, diffUnit: 0, diffSub: 0 };
    }
    const currentSub = Math.round(target.qty * target.currentPrice);
    const effNext = Number.isFinite(parsedPrice) && parsedPrice > 0 ? parsedPrice : target.currentPrice;
    const nextSub = Math.round(target.qty * effNext);
    return {
      currentSub,
      nextSub,
      diffUnit: effNext - target.currentPrice,
      diffSub: nextSub - currentSub,
    };
  }, [target, parsedPrice]);

  if (!target) return null;

  const handleAdjustDelta = (delta: number) => {
    const base = Number.isFinite(parsedPrice) && parsedPrice >= 0 ? parsedPrice : Math.round(target.currentPrice);
    const next = Math.max(100, base + delta);
    setPriceInput(String(next));
    setError(null);
  };

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    setError(null);

    if (!Number.isFinite(parsedPrice) || parsedPrice < 0) {
      setError('Masukkan nominal harga satuan baru yang valid.');
      return;
    }

    if (parsedPrice === 0) {
      setError(
        'Override harga menjadi Rp 0 tidak diizinkan. Gunakan tombol Hadiah (Complimentary) pada baris item agar HPP & margin tercatat akurat.',
      );
      return;
    }

    onApply(target.kodeProduk, parsedPrice);
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-slate-950/75 backdrop-blur-xs flex items-center justify-center p-4"
      onClick={onClose}
    >
      <div
        className="w-full max-w-md rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 shadow-2xl overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header Modal — Seragam dengan ItemDiscountModal & GlobalDiscountModal */}
        <div className="px-5 py-4 bg-gradient-to-r from-indigo-600 to-violet-600 text-white flex items-start justify-between gap-3">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="h-9 w-9 rounded-xl bg-white/15 flex items-center justify-center shrink-0">
              <BadgeDollarSign className="h-5 w-5" />
            </div>
            <div className="min-w-0">
              <h2 className="text-sm font-extrabold leading-tight">
                Ubah Harga Satuan (Override Harga)
              </h2>
              <p className="text-[11px] text-white/85 truncate">
                {target.namaProduk}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1 hover:bg-white/15 transition shrink-0"
            aria-label="Tutup modal ubah harga"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-5 space-y-4 text-xs">
          {/* Ringkasan Item */}
          <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950/60 p-3 flex items-center justify-between gap-3">
            <div className="min-w-0">
              <div className="font-mono text-[10px] text-slate-500">{target.kodeProduk}</div>
              <div className="font-bold text-slate-800 dark:text-slate-100 truncate">
                {target.namaProduk}
              </div>
              <div className="text-[11px] text-slate-500 tabular-nums">
                {target.qty} pcs × {formatCurrency(target.currentPrice)}
              </div>
            </div>
            <div className="text-right shrink-0 tabular-nums">
              <div className="text-[10px] text-slate-400">Subtotal Saat Ini</div>
              <div className="text-sm font-extrabold text-slate-900 dark:text-white">
                {formatCurrency(preview.currentSub)}
              </div>
            </div>
          </div>

          {/* Status Otorisasi */}
          <div className="flex flex-wrap items-center justify-between gap-2 text-[11px]">
            {target.pinAuthorized ? (
              <span className="inline-flex items-center gap-1 rounded-full bg-emerald-100 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300 px-2.5 py-0.5 font-bold">
                <ShieldCheck className="h-3.5 w-3.5" /> Terotorisasi PIN Atasan
              </span>
            ) : (
              <span className="inline-flex items-center gap-1 rounded-full bg-indigo-100 dark:bg-indigo-950/60 text-indigo-700 dark:text-indigo-300 px-2.5 py-0.5 font-bold">
                <Tag className="h-3 w-3" /> Izin Override Harga Aktif
              </span>
            )}
            {target.hasExistingOverride && (
              <span className="text-amber-600 dark:text-amber-400 font-semibold">
                Harga sudah di-override
              </span>
            )}
          </div>

          {/* Input Harga Baru */}
          <div className="space-y-2">
            <label className="block text-[11px] font-bold uppercase tracking-wider text-slate-500">
              Harga Satuan Baru (Rp)
            </label>
            <div className="relative">
              <span className="absolute left-3.5 top-1/2 -translate-y-1/2 font-bold text-slate-400">
                Rp
              </span>
              <input
                ref={inputRef}
                type="number"
                inputMode="numeric"
                min={1}
                step={100}
                value={priceInput}
                onChange={(e) => {
                  setPriceInput(e.target.value);
                  setError(null);
                }}
                placeholder="Masukkan harga satuan baru..."
                className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 pl-10 pr-4 py-2.5 text-base font-extrabold tabular-nums text-slate-900 dark:text-white focus:border-indigo-500 focus:ring-2 focus:ring-indigo-500/30 outline-none"
              />
            </div>

            <div className="flex flex-wrap gap-1.5 pt-0.5">
              {QUICK_DELTAS.map((delta) => (
                <button
                  key={delta}
                  type="button"
                  onClick={() => handleAdjustDelta(delta)}
                  className="rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 hover:border-indigo-400 px-2.5 py-1 text-[11px] font-bold text-slate-700 dark:text-slate-200 tabular-nums transition"
                >
                  {delta > 0 ? `+${delta.toLocaleString('id-ID')}` : delta.toLocaleString('id-ID')}
                </button>
              ))}
            </div>
          </div>

          {/* Pratinjau Perubahan */}
          <div className="rounded-xl border border-indigo-200 dark:border-indigo-900/70 bg-indigo-50/70 dark:bg-indigo-950/30 p-3 space-y-1 tabular-nums">
            <div className="flex items-center justify-between text-[11px] text-indigo-800 dark:text-indigo-300">
              <span>Selisih per Unit</span>
              <span className="font-bold">
                {preview.diffUnit > 0
                  ? `+${formatCurrency(preview.diffUnit)}`
                  : preview.diffUnit < 0
                    ? `-${formatCurrency(Math.abs(preview.diffUnit))}`
                    : 'Rp 0'}
              </span>
            </div>
            <div className="flex items-center justify-between text-xs font-extrabold text-slate-900 dark:text-white pt-1 border-t border-indigo-200/70 dark:border-indigo-900/60">
              <span>Estimasi Subtotal Baru ({target.qty} pcs)</span>
              <span>{formatCurrency(preview.nextSub)}</span>
            </div>
          </div>

          {error && (
            <div className="rounded-xl border border-rose-200 dark:border-rose-800 bg-rose-50 dark:bg-rose-950/50 px-3 py-2 text-[11px] font-semibold text-rose-700 dark:text-rose-300">
              {error}
            </div>
          )}

          {/* Tombol Aksi */}
          <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-slate-200 dark:border-slate-800">
            <button
              type="button"
              onClick={() => onReset(target.kodeProduk)}
              className="inline-flex items-center gap-1.5 rounded-xl border border-slate-300 dark:border-slate-700 px-3 py-2 text-[11px] font-bold text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800"
            >
              <RotateCcw className="h-3.5 w-3.5" /> Harga Katalog
            </button>

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={onClose}
                className="rounded-xl border border-slate-300 dark:border-slate-700 px-4 py-2 font-bold text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800"
              >
                Batal
              </button>
              <button
                type="submit"
                className="rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white px-4 py-2 font-extrabold shadow-xs transition"
              >
                Terapkan Harga
              </button>
            </div>
          </div>
        </form>
      </div>
    </div>
  );
}