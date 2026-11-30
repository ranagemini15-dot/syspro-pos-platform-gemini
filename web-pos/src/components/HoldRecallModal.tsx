import { useEffect, useState } from 'react';
import { Clock, RotateCcw, Trash2, X } from 'lucide-react';
import { APIError, posApi } from '../lib/api';
import { formatCurrency, formatDateTime } from '../lib/format';
import type { SaleTransaction } from '../types/pos';

interface HoldRecallModalProps {
  kodeCabang: string;
  kodePameran?: string;
  onRecall: (tx: SaleTransaction) => void;
  onChanged?: () => void;
  onClose: () => void;
}

export function HoldRecallModal({ kodeCabang, kodePameran, onRecall, onChanged, onClose }: HoldRecallModalProps) {
  const [items, setItems] = useState<SaleTransaction[]>([]);
  const [loading, setLoading] = useState(true);
  const [busyCode, setBusyCode] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const loadHeld = async () => {
    setLoading(true);
    try {
      const res = await posApi.listHeldTransactions(kodePameran);
      setItems(res.items ?? []);
    } catch {
      setItems([]);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void loadHeld();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [kodePameran]);

  useEffect(() => {
    const onEsc = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onEsc);
    return () => window.removeEventListener('keydown', onEsc);
  }, [onClose]);

  const handleCancelHold = async (tx: SaleTransaction) => {
    const reason = window.prompt(
      `Batalkan antrean Hold ${tx.master.kode_penjualan}${tx.master.cust_name ? ` (${tx.master.cust_name})` : ''}?`,
      'Pelanggan membatalkan pesanan hold',
    );
    if (reason === null) return;
    setError(null);
    setBusyCode(tx.master.kode_penjualan);
    try {
      await posApi.voidTransaction(tx.master.kode_penjualan, {
        kode_cabang: kodeCabang,
        cancel_reason: reason.trim() || 'Dibatalkan dari daftar Hold',
        approved_by: tx.master.user_entry || 'kasir',
      });
      setItems((prev) => prev.filter((x) => x.master.kode_penjualan !== tx.master.kode_penjualan));
      onChanged?.();
    } catch (err) {
      setError(err instanceof APIError ? err.message : 'Gagal membatalkan transaksi Hold.');
    } finally {
      setBusyCode(null);
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-slate-950/70 backdrop-blur-sm flex items-end sm:items-center justify-center p-0 sm:p-4">
      <div className="w-full max-w-2xl bg-white dark:bg-slate-900 rounded-t-3xl sm:rounded-2xl shadow-2xl border border-slate-200 dark:border-slate-800 overflow-hidden flex flex-col max-h-[92dvh] sm:max-h-[82vh]">
        <div className="px-5 py-4 bg-slate-900 text-white flex items-center justify-between">
          <div className="flex items-center gap-2">
            <Clock className="h-5 w-5 text-amber-400" />
            <div>
              <h2 className="font-semibold text-sm">Recall / Batalkan Transaksi Hold (F9)</h2>
              <p className="text-[11px] text-slate-400">Muat kembali ke keranjang atau batalkan antrean hold (stok belum terpotong)</p>
            </div>
          </div>
          <button type="button" onClick={onClose} className="p-1.5 rounded-lg hover:bg-slate-800 text-slate-300">
            <X className="h-4 w-4" />
          </button>
        </div>

        {error && (
          <div className="mx-5 mt-3 rounded-xl bg-rose-50 dark:bg-rose-950/50 border border-rose-200 dark:border-rose-800 px-3.5 py-2 text-xs text-rose-700 dark:text-rose-300 font-semibold">
            {error}
          </div>
        )}

        <div className="overflow-y-auto flex-1 divide-y divide-slate-100 dark:divide-slate-800">
          {loading ? (
            <div className="p-8 text-center text-sm text-slate-400">Memuat daftar transaksi hold...</div>
          ) : items.length === 0 ? (
            <div className="p-8 text-center text-sm text-slate-400">Belum ada transaksi yang ditahan (Hold).</div>
          ) : (
            items.map((tx) => (
              <div
                key={tx.master.kode_penjualan}
                className="px-5 py-3.5 flex items-center justify-between gap-4 hover:bg-slate-50 dark:hover:bg-slate-800/50"
              >
                <div className="min-w-0">
                  <div className="font-mono font-bold text-slate-900 dark:text-white text-sm">
                    {tx.master.kode_penjualan}
                  </div>
                  <div className="text-xs text-slate-500 dark:text-slate-400 mt-0.5 truncate">
                    {formatDateTime(tx.master.waktu)} • Kasir: {tx.master.user_entry}
                    {tx.master.cust_name ? ` • ${tx.master.cust_name}` : ''}
                  </div>
                  <div className="text-xs text-slate-600 dark:text-slate-300 mt-1 tabular-nums">
                    {tx.items.length} item — Total:{' '}
                    <span className="font-semibold text-indigo-700 dark:text-indigo-400">
                      {formatCurrency(tx.master.grand_total)}
                    </span>
                  </div>
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  <button
                    type="button"
                    disabled={busyCode === tx.master.kode_penjualan}
                    onClick={() => void handleCancelHold(tx)}
                    title="Batalkan Hold ini (ubah status ke Cancelled / Void)"
                    className="px-3 py-2 rounded-xl border border-rose-200 dark:border-rose-800 bg-rose-50 dark:bg-rose-950/50 hover:bg-rose-100 text-rose-700 dark:text-rose-300 text-xs font-semibold flex items-center gap-1 disabled:opacity-50"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                    Batalkan
                  </button>
                  <button
                    type="button"
                    disabled={busyCode === tx.master.kode_penjualan}
                    onClick={() => {
                      onRecall(tx);
                      onClose();
                    }}
                    className="px-3.5 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-semibold flex items-center gap-1.5"
                  >
                    <RotateCcw className="h-3.5 w-3.5" />
                    Muat ke Keranjang
                  </button>
                </div>
              </div>
            ))
          )}
        </div>
      </div>
    </div>
  );
}
