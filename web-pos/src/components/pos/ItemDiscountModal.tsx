import { useEffect, useMemo, useRef, useState, type FormEvent } from 'react';
import { Percent, RotateCcw, ShieldCheck, Tag, X } from 'lucide-react';
import { formatCurrency } from '../../lib/format';

export interface ItemDiscountTarget {
  kodeProduk: string;
  namaProduk: string;
  qty: number;
  hargaUnit: number;
  currentPct: number;
  pinAuthorized: boolean;
}

export interface ItemDiscountModalProps {
  target: ItemDiscountTarget | null;
  allowManualDiscount: boolean;
  maxCashierDiscountPct: number;
  onApply: (kodeProduk: string, nextPct: number, pinAuthorized: boolean) => void;
  onClose: () => void;
}

const QUICK_PCT_PRESETS = [5, 10, 15, 20, 25, 50];

export function ItemDiscountModal({
  target,
  allowManualDiscount,
  maxCashierDiscountPct,
  onApply,
  onClose,
}: ItemDiscountModalProps) {
  const inputRef = useRef<HTMLInputElement | null>(null);
  const [discType, setDiscType] = useState<'pct' | 'amt'>('pct');
  const [discValue, setDiscValue] = useState('');
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!target) return;
    setDiscType('pct');
    setDiscValue(target.currentPct > 0 ? String(target.currentPct) : '');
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

  const lineGross = useMemo(() => {
    if (!target) return 0;
    return Math.max(0, Math.round(target.qty * target.hargaUnit));
  }, [target]);

  const parsedNum = useMemo(() => {
    const clean = discValue.replace(',', '.').trim();
    if (clean === '') return 0;
    const n = Number(clean);
    return Number.isFinite(n) ? n : NaN;
  }, [discValue]);

  const computed = useMemo(() => {
    if (!Number.isFinite(parsedNum) || parsedNum <= 0 || lineGross <= 0) {
      return { pct: 0, amount: 0, netTotal: lineGross };
    }
    if (discType === 'pct') {
      const clampedPct = Math.min(100, Math.max(0, parsedNum));
      const amount = Math.round(lineGross * (clampedPct / 100));
      return {
        pct: Math.round(clampedPct * 100) / 100,
        amount,
        netTotal: Math.max(0, lineGross - amount),
      };
    }
    const clampedAmt = Math.min(lineGross, Math.max(0, Math.round(parsedNum)));
    const pct = Math.round(((clampedAmt / lineGross) * 100) * 100) / 100;
    return {
      pct,
      amount: clampedAmt,
      netTotal: Math.max(0, lineGross - clampedAmt),
    };
  }, [parsedNum, discType, lineGross]);

  if (!target) return null;

  const needsExtraSupervisorPin =
    allowManualDiscount && !target.pinAuthorized && computed.pct > maxCashierDiscountPct;

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    setError(null);

    if (!Number.isFinite(parsedNum) || parsedNum < 0) {
      setError('Masukkan angka diskon yang valid (>= 0).');
      return;
    }

    if (discType === 'pct' && parsedNum > 100) {
      setError('Persentase diskon tidak boleh lebih dari 100%.');
      return;
    }

    if (discType === 'amt' && parsedNum > lineGross) {
      setError(`Nominal diskon melebihi subtotal baris (${formatCurrency(lineGross)}).`);
      return;
    }

    if (computed.pct >= 100) {
      setError(
        'Diskon manual 100% tidak diizinkan. Gunakan tombol Hadiah (Complimentary) pada baris item agar HPP & margin tercatat benar.',
      );
      return;
    }

    onApply(target.kodeProduk, computed.pct, target.pinAuthorized);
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
        {/* Header Modal — Selaras dengan GlobalDiscountModal */}
        <div className="px-5 py-4 bg-gradient-to-r from-emerald-600 to-teal-600 text-white flex items-start justify-between gap-3">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="h-9 w-9 rounded-xl bg-white/15 flex items-center justify-center shrink-0">
              <Percent className="h-5 w-5" />
            </div>
            <div className="min-w-0">
              <h2 className="text-sm font-extrabold leading-tight">
                Diskon Manual Item Baris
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
            aria-label="Tutup modal diskon item"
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
                {target.qty} pcs × {formatCurrency(target.hargaUnit)}
              </div>
            </div>
            <div className="text-right shrink-0 tabular-nums">
              <div className="text-[10px] text-slate-400">Subtotal Baris</div>
              <div className="text-sm font-extrabold text-slate-900 dark:text-white">
                {formatCurrency(lineGross)}
              </div>
            </div>
          </div>

          {/* Status Otorisasi / Kebijakan Kasir */}
          <div className="flex flex-wrap items-center justify-between gap-2 text-[11px]">
            {target.pinAuthorized ? (
              <span className="inline-flex items-center gap-1 rounded-full bg-emerald-100 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300 px-2.5 py-0.5 font-bold">
                <ShieldCheck className="h-3.5 w-3.5" /> Terotorisasi PIN Atasan
              </span>
            ) : (
              <span className="inline-flex items-center gap-1 rounded-full bg-indigo-100 dark:bg-indigo-950/60 text-indigo-700 dark:text-indigo-300 px-2.5 py-0.5 font-bold">
                <Tag className="h-3 w-3" /> Batas kasir: maks {maxCashierDiscountPct}%
              </span>
            )}
            {target.currentPct > 0 && (
              <span className="text-slate-500">
                Saat ini: <b className="text-emerald-700 dark:text-emerald-400">{target.currentPct}%</b>
              </span>
            )}
          </div>

          {/* Switch Mode Persen (%) vs Nominal (Rp) */}
          <div className="grid grid-cols-2 gap-1.5 rounded-xl bg-slate-100 dark:bg-slate-800 p-1">
            <button
              type="button"
              onClick={() => {
                setDiscType('pct');
                setDiscValue(computed.pct > 0 ? String(computed.pct) : '');
                setError(null);
              }}
              className={`rounded-lg py-2 text-xs font-bold transition ${
                discType === 'pct'
                  ? 'bg-white dark:bg-slate-900 text-emerald-700 dark:text-emerald-400 shadow-xs'
                  : 'text-slate-600 dark:text-slate-300 hover:text-slate-900'
              }`}
            >
              Persentase (%)
            </button>
            <button
              type="button"
              onClick={() => {
                setDiscType('amt');
                setDiscValue(computed.amount > 0 ? String(computed.amount) : '');
                setError(null);
              }}
              className={`rounded-lg py-2 text-xs font-bold transition ${
                discType === 'amt'
                  ? 'bg-white dark:bg-slate-900 text-emerald-700 dark:text-emerald-400 shadow-xs'
                  : 'text-slate-600 dark:text-slate-300 hover:text-slate-900'
              }`}
            >
              Nominal (Rp)
            </button>
          </div>

          {/* Input Angka */}
          <div className="space-y-2">
            <label className="block text-[11px] font-bold uppercase tracking-wider text-slate-500">
              {discType === 'pct' ? 'Nilai Diskon Item (%)' : 'Potongan Nominal Baris (Rp)'}
            </label>
            <div className="relative">
              {discType === 'amt' && (
                <span className="absolute left-3.5 top-1/2 -translate-y-1/2 font-bold text-slate-400">
                  Rp
                </span>
              )}
              <input
                ref={inputRef}
                type="number"
                inputMode="decimal"
                step={discType === 'pct' ? '0.5' : '100'}
                min={0}
                max={discType === 'pct' ? 99.99 : Math.max(0, lineGross - 1)}
                value={discValue}
                onChange={(e) => {
                  setDiscValue(e.target.value);
                  setError(null);
                }}
                placeholder={discType === 'pct' ? 'Contoh: 10' : 'Contoh: 5000'}
                className={`w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 py-2.5 text-base font-extrabold tabular-nums text-slate-900 dark:text-white focus:border-emerald-500 focus:ring-2 focus:ring-emerald-500/30 outline-none ${
                  discType === 'amt' ? 'pl-10 pr-4' : 'pl-4 pr-10'
                }`}
              />
              {discType === 'pct' && (
                <span className="absolute right-3.5 top-1/2 -translate-y-1/2 font-bold text-slate-400">
                  %
                </span>
              )}
            </div>

            {discType === 'pct' && (
              <div className="flex flex-wrap gap-1.5 pt-0.5">
                {QUICK_PCT_PRESETS.map((pct) => (
                  <button
                    key={pct}
                    type="button"
                    onClick={() => {
                      setDiscValue(String(pct));
                      setError(null);
                    }}
                    className={`rounded-lg border px-2.5 py-1 text-[11px] font-bold transition ${
                      Number(discValue) === pct
                        ? 'bg-emerald-600 text-white border-emerald-600'
                        : 'bg-slate-50 dark:bg-slate-800 text-slate-700 dark:text-slate-200 border-slate-200 dark:border-slate-700 hover:border-emerald-400'
                    }`}
                  >
                    {pct}%
                  </button>
                ))}
              </div>
            )}
          </div>

          {/* Pratinjau Hasil Potongan */}
          <div className="rounded-xl border border-emerald-200 dark:border-emerald-900/70 bg-emerald-50/70 dark:bg-emerald-950/30 p-3 space-y-1 tabular-nums">
            <div className="flex items-center justify-between text-[11px] text-emerald-800 dark:text-emerald-300">
              <span>Potongan ({computed.pct}%)</span>
              <span className="font-bold">-{formatCurrency(computed.amount)}</span>
            </div>
            <div className="flex items-center justify-between text-xs font-extrabold text-slate-900 dark:text-white pt-1 border-t border-emerald-200/70 dark:border-emerald-900/60">
              <span>Estimasi Subtotal Baris</span>
              <span>{formatCurrency(computed.netTotal)}</span>
            </div>
          </div>

          {needsExtraSupervisorPin && (
            <div className="rounded-xl border border-amber-300 dark:border-amber-800 bg-amber-50 dark:bg-amber-950/40 px-3 py-2 text-[11px] font-semibold text-amber-800 dark:text-amber-200">
              Diskon {computed.pct}% melebihi batas kasir ({maxCashierDiscountPct}%). Saat diterapkan akan diminta PIN
              Atasan (SPV / Kepala Toko / Admin).
            </div>
          )}

          {error && (
            <div className="rounded-xl border border-rose-200 dark:border-rose-800 bg-rose-50 dark:bg-rose-950/50 px-3 py-2 text-[11px] font-semibold text-rose-700 dark:text-rose-300">
              {error}
            </div>
          )}

          {/* Tombol Aksi */}
          <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-slate-200 dark:border-slate-800">
            <button
              type="button"
              onClick={() => onApply(target.kodeProduk, 0, target.pinAuthorized)}
              className="inline-flex items-center gap-1.5 rounded-xl border border-slate-300 dark:border-slate-700 px-3 py-2 text-[11px] font-bold text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800"
            >
              <RotateCcw className="h-3.5 w-3.5" /> Reset (0%)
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
                className="rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white px-4 py-2 font-extrabold shadow-xs transition"
              >
                Terapkan Diskon
              </button>
            </div>
          </div>
        </form>
      </div>
    </div>
  );
}