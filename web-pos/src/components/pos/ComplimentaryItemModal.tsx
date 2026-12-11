import { useDynamicLookup } from '../../hooks/useDynamicLookup';
import { useEffect, useState, type FormEvent } from 'react';
import { Gift, ShieldCheck, X } from 'lucide-react';
import {
  COMPLIMENTARY_REASONS,
  COST_BEARER_OPTIONS,
  goodsIssueApi,
  type ComplimentaryReason,
  type CostBearer,
} from '../../lib/backoffice/goodsIssueApi';
import { APIError } from '../../lib/api';
import { formatCurrency } from '../../lib/format';

export interface ComplimentaryItemPayload {
  is_complimentary: boolean;
  complimentary_reason: ComplimentaryReason;
  cost_bearer: CostBearer;
  complimentary_approved_by: string;
  complimentary_note: string;
}

interface ComplimentaryItemModalProps {
  open: boolean;
  kodeProduk: string;
  namaProduk: string;
  qty: number;
  hargaUnit: number;
  isBulk?: boolean;
  bulkItemCount?: number;
  initialIsComplimentary?: boolean;
  initialReason?: string;
  initialCostBearer?: string;
  initialNote?: string;
  onClose: () => void;
  onApply: (payload: ComplimentaryItemPayload) => void;
  onRemoveComplimentary?: () => void;
}

export function ComplimentaryItemModal({
  open,
  kodeProduk,
  namaProduk,
  qty,
  hargaUnit,
  isBulk = false,
  bulkItemCount = 0,
  initialIsComplimentary,
  initialReason,
  initialCostBearer,
  initialNote,
  onClose,
  onApply,
  onRemoveComplimentary,
}: ComplimentaryItemModalProps) {
  const { options: dynamicReasons } = useDynamicLookup('COMP_REASON', COMPLIMENTARY_REASONS, open);
  const { options: dynamicBearers } = useDynamicLookup('COST_BEARER', COST_BEARER_OPTIONS, open);
  const [reason, setReason] = useState<ComplimentaryReason>('HADIAH_EVENT');
  const [costBearer, setCostBearer] = useState<CostBearer>('INTERNAL');
  const [note, setNote] = useState('');
  const [pin, setPin] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    setReason(
      (dynamicReasons.some((r) => r.value === initialReason)
        ? initialReason
        : 'HADIAH_EVENT') as ComplimentaryReason,
    );
    setCostBearer(initialCostBearer === 'SUPPLIER' ? 'SUPPLIER' : 'INTERNAL');
    setNote(initialNote ?? '');
    setPin('');
    setError(null);
  }, [open, initialReason, initialCostBearer, initialNote]);

  if (!open) return null;

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    const cleanPin = pin.trim();
    if (cleanPin.length !== 6) {
      setError('Masukkan 6 digit PIN Supervisor / Manager untuk otorisasi hadiah.');
      return;
    }

    setSubmitting(true);
    setError(null);
    try {
      const res = await goodsIssueApi.verifySupervisorPin({
        pin_code: cleanPin,
        required_permission: 'can_cancel_transaction',
      });
      if (!res?.authorized) {
        setError('PIN Supervisor tidak memiliki izin otorisasi.');
        return;
      }
      const approver = res.supervisor?.user_name || 'supervisor';
      onApply({
        is_complimentary: true,
        complimentary_reason: reason,
        cost_bearer: costBearer,
        complimentary_approved_by: approver,
        complimentary_note: note.trim(),
      });
      onClose();
    } catch (err) {
      if (err instanceof APIError) {
        setError(err.code === 'INVALID_PIN' ? 'PIN Supervisor tidak valid.' : err.message);
      } else {
        setError(err instanceof Error ? err.message : 'Gagal memverifikasi PIN Supervisor.');
      }
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-slate-950/75 backdrop-blur-xs flex items-center justify-center p-4"
      onClick={() => !submitting && onClose()}
    >
      <div
        className="w-full max-w-lg rounded-2xl border border-purple-300 dark:border-purple-800 bg-white dark:bg-slate-900 shadow-2xl overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="bg-purple-600/10 dark:bg-purple-950/50 px-5 py-4 border-b border-purple-200 dark:border-purple-800 flex items-start justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <div className="h-9 w-9 rounded-xl bg-purple-600 text-white flex items-center justify-center shrink-0">
              <Gift className="h-5 w-5" />
            </div>
            <div>
              <h2 className="text-sm font-extrabold text-slate-900 dark:text-white">
                {isBulk
                  ? 'Tandai Semua Item Sebagai Hadiah (1x PIN SPV)'
                  : 'Tandai Sebagai Hadiah (Complimentary / Free Gift)'}
              </h2>
              <p className="text-[11px] text-slate-600 dark:text-slate-300">
                Harga dicatat Rp 0 terpisah dari diskon reguler, HPP masuk Beban Promosi &amp; terpantau Anti-Fraud.
              </p>
            </div>
          </div>
          <button
            type="button"
            disabled={submitting}
            onClick={onClose}
            className="rounded-lg p-1 text-slate-500 hover:bg-slate-200/70 dark:hover:bg-slate-800"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <form onSubmit={(e) => void handleSubmit(e)} className="p-5 space-y-4 text-xs">
          <div className="rounded-xl bg-slate-50 dark:bg-slate-800/70 border border-slate-200 dark:border-slate-700 p-3 flex items-center justify-between gap-3">
            <div className="min-w-0">
              <div className="font-mono text-[11px] text-slate-500">
                {isBulk ? `MASSAL - ${bulkItemCount} BARIS PRODUK` : kodeProduk}
              </div>
              <div className="font-bold text-slate-900 dark:text-white truncate">
                {isBulk ? 'Seluruh Item di Keranjang Belanja' : namaProduk}
              </div>
            </div>
            <div className="text-right shrink-0 tabular-nums">
              <div className="text-[11px] text-slate-500">
                {isBulk
                  ? `${qty} pcs (Nilai Ref. ${formatCurrency(hargaUnit)})`
                  : `${qty} pcs x ${formatCurrency(hargaUnit)}`}
              </div>
              <div className="font-extrabold text-purple-600 dark:text-purple-400">
                {isBulk ? '[SEMUA HADIAH / FREE GIFT] Rp 0' : '[HADIAH / FREE GIFT] Rp 0'}
              </div>
            </div>
          </div>

          <div>
            <label className="block text-[11px] font-bold uppercase text-slate-500 mb-1.5">
              1. Kode Alasan (Reason Code) *
            </label>
            <select
              value={reason}
              onChange={(e) => setReason(e.target.value as ComplimentaryReason)}
              className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 text-xs font-semibold text-slate-800 dark:text-slate-100"
            >
              {dynamicReasons.map((opt) => (
                <option key={opt.value} value={opt.value}>
                  {opt.value} - {opt.label}
                </option>
              ))}
            </select>
            <p className="mt-1 text-[11px] text-slate-500">
              {dynamicReasons.find((r) => r.value === reason)?.desc}
            </p>
          </div>

          <div>
            <label className="block text-[11px] font-bold uppercase text-slate-500 mb-1.5">
              2. Penanggung Beban HPP (Cost Bearer) *
            </label>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              {dynamicBearers.map((opt) => {
                const selected = costBearer === opt.value;
                return (
                  <button
                    key={opt.value}
                    type="button"
                    onClick={() => setCostBearer(opt.value)}
                    className={`text-left rounded-xl border p-3 transition ${
                      selected
                        ? 'border-purple-600 bg-purple-50 dark:bg-purple-950/40 ring-2 ring-purple-500/30'
                        : 'border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800'
                    }`}
                  >
                    <div className="font-extrabold text-slate-900 dark:text-white">
                      {opt.shortLabel}
                    </div>
                    <div className="mt-1 text-[10px] leading-snug text-slate-500 dark:text-slate-400">
                      {opt.desc}
                    </div>
                  </button>
                );
              })}
            </div>
          </div>

          <div>
            <label className="block text-[11px] font-bold uppercase text-slate-500 mb-1">
              3. Catatan / Keterangan (Opsional)
            </label>
            <input
              type="text"
              value={note}
              onChange={(e) => setNote(e.target.value)}
              placeholder="Misal: Paket hadiah doorprize acara / bonus VIP"
              maxLength={180}
              className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 text-xs text-slate-800 dark:text-slate-100"
            />
          </div>

          <div>
            <label className="block text-[11px] font-bold uppercase text-slate-500 mb-1">
              4. Otorisasi PIN 6-Digit Supervisor / Manager *
            </label>
            <input
              type="password"
              inputMode="numeric"
              maxLength={6}
              value={pin}
              onChange={(e) => setPin(e.target.value.replace(/\D/g, '').slice(0, 6))}
              placeholder="Masukkan 6 digit PIN Supervisor"
              autoFocus
              className="w-full rounded-xl border border-purple-300 dark:border-purple-700 bg-white dark:bg-slate-800 px-3 py-2.5 text-sm font-mono tracking-[0.35em] text-center font-bold text-slate-900 dark:text-white"
            />
          </div>

          {error && (
            <div className="rounded-xl border border-rose-200 dark:border-rose-800 bg-rose-50 dark:bg-rose-950/50 px-3 py-2 text-xs font-semibold text-rose-700 dark:text-rose-300">
              {error}
            </div>
          )}

          <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-slate-200 dark:border-slate-800">
            <div>
              {initialIsComplimentary && onRemoveComplimentary && (
                <button
                  type="button"
                  disabled={submitting}
                  onClick={() => {
                    onRemoveComplimentary();
                    onClose();
                  }}
                  className="rounded-xl border border-rose-300 dark:border-rose-800 px-3 py-2 font-bold text-rose-600 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/40"
                >
                  {isBulk ? 'Batalkan Hadiah Semua' : 'Batalkan Status Hadiah'}
                </button>
              )}
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                disabled={submitting}
                onClick={onClose}
                className="rounded-xl border border-slate-300 dark:border-slate-700 px-4 py-2 font-bold text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800"
              >
                Batal
              </button>
              <button
                type="submit"
                disabled={submitting || pin.length !== 6}
                className="rounded-xl bg-purple-600 hover:bg-purple-700 disabled:opacity-50 text-white px-4 py-2 font-extrabold inline-flex items-center gap-1.5"
              >
                <ShieldCheck className="h-4 w-4" />
                {submitting
                  ? 'Memverifikasi...'
                  : isBulk
                    ? 'Otorisasi & Tandai Semua'
                    : 'Otorisasi & Tandai Hadiah'}
              </button>
            </div>
          </div>
        </form>
      </div>
    </div>
  );
}