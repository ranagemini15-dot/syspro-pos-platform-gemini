import { useEffect, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Ban, MessageCircle, Printer, ReceiptText, X } from 'lucide-react';
import { APIError, posApi } from '../lib/api';
import type { PenjualanPameranRow } from '../lib/backofficeApi';
import { formatCurrency, formatDateTime } from '../lib/format';
import { printReceipt } from '../lib/printBridge';
import { openWhatsAppReceipt } from '../lib/whatsappReceipt';
import { SupervisorPinModal } from './SupervisorPinModal';

interface ShiftHistoryModalProps {
  kodeCabang: string;
  kodePameran: string;
  onRequestVoidAuth: (onAuthorized: () => void) => void;
  onToast: (type: 'info' | 'error' | 'success', text: string) => void;
  onClose: () => void;
}

export function ShiftHistoryModal({
  kodeCabang,
  kodePameran,
  onRequestVoidAuth,
  onToast,
  onClose,
}: ShiftHistoryModalProps) {
  const [busyCode, setBusyCode] = useState<string | null>(null);
  const [pinReprintTarget, setPinReprintTarget] = useState<{ row: PenjualanPameranRow; copyNum: number } | null>(null);

  const { data, isFetching, refetch } = useQuery({
    queryKey: ['pos-shift-history', kodePameran],
    queryFn: () => posApi.listShiftHistory(kodePameran),
    staleTime: 10_000,
  });

  useEffect(() => {
    const onEsc = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !pinReprintTarget) onClose();
    };
    window.addEventListener('keydown', onEsc);
    return () => window.removeEventListener('keydown', onEsc);
  }, [onClose, pinReprintTarget]);

  const executeReprint = async (row: PenjualanPameranRow, supervisorPin?: string) => {
    setBusyCode(row.kode_penjualan);
    try {
      const rep = await posApi.reprintReceipt(row.kode_penjualan, {
        kodeCabang,
        source: 'Riwayat Shift (F4)',
        supervisorPin,
      });
      const res = await printReceipt(rep.receipt, { openDrawer: false });
      onToast('info', `Copy #${rep.reprint_count} ${row.kode_penjualan}: ${res.message}`);
    } catch (err) {
      if (err instanceof APIError && err.status === 403 && !supervisorPin) {
        setPinReprintTarget({ row, copyNum: 2 });
        return;
      }
      onToast('error', err instanceof APIError ? err.message : 'Gagal mencetak ulang struk.');
    } finally {
      setBusyCode(null);
    }
  };

  const handleReprint = async (row: PenjualanPameranRow) => {
    await executeReprint(row);
  };

  const handleSendWA = async (row: PenjualanPameranRow) => {
    setBusyCode(row.kode_penjualan);
    try {
      const receipt = await posApi.getReceipt(row.kode_penjualan, kodeCabang);
      openWhatsAppReceipt(row.cust_phone, receipt);
    } catch (err) {
      onToast('error', err instanceof APIError ? err.message : 'Gagal membuka WhatsApp struk.');
    } finally {
      setBusyCode(null);
    }
  };

  const handleVoid = (row: PenjualanPameranRow) => {
    onRequestVoidAuth(async () => {
      const reason = window.prompt(`Alasan Void faktur ${row.kode_penjualan}:`, 'Kesalahan input kasir');
      if (!reason) return;
      setBusyCode(row.kode_penjualan);
      try {
        await posApi.voidTransaction(row.kode_penjualan, {
          kode_cabang: kodeCabang,
          cancel_reason: reason,
        });
        onToast('success', `Faktur ${row.kode_penjualan} berhasil di-Void & stok dikembalikan.`);
        void refetch();
      } catch (err) {
        onToast('error', err instanceof APIError ? err.message : 'Gagal membatalkan faktur.');
      } finally {
        setBusyCode(null);
      }
    });
  };

  const rows = data?.items ?? [];

  return (
    <>
      <div className="fixed inset-0 z-50 bg-slate-950/70 backdrop-blur-xs flex items-end sm:items-center justify-center p-0 sm:p-4">
        <div className="w-full max-w-4xl rounded-t-3xl sm:rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-2xl overflow-hidden flex flex-col max-h-[94dvh] sm:max-h-[86vh]">
          <div className="px-5 py-3.5 bg-slate-900 text-white flex items-center justify-between">
            <div className="flex items-center gap-2.5">
              <ReceiptText className="h-5 w-5 text-indigo-400" />
              <div>
                <h2 className="font-bold text-sm">Riwayat Transaksi Shift Hari Ini (F4)</h2>
                <p className="text-[11px] text-slate-400">Cetak ulang struk, kirim WhatsApp, atau Void transaksi dengan otorisasi PIN</p>
              </div>
            </div>
            <button type="button" onClick={onClose} className="p-1.5 rounded-lg hover:bg-slate-800">
              <X className="h-4 w-4" />
            </button>
          </div>

          <div className="flex-1 overflow-auto">
            {isFetching && rows.length === 0 ? (
              <div className="py-12 text-center text-xs text-slate-400">Memuat riwayat transaksi...</div>
            ) : rows.length === 0 ? (
              <div className="py-12 text-center text-xs text-slate-400">Belum ada transaksi tercatat hari ini.</div>
            ) : (
              <table className="w-full min-w-[640px] text-xs tabular-nums">
                <thead className="bg-slate-50 dark:bg-slate-800/80 text-[11px] uppercase text-slate-500 border-b border-slate-200 dark:border-slate-800 sticky top-0">
                  <tr>
                    <th className="py-2.5 pl-4 text-left">Faktur &amp; Waktu</th>
                    <th className="py-2.5 text-left">Pelanggan</th>
                    <th className="py-2.5 text-center">Metode</th>
                    <th className="py-2.5 text-right">Grand Total</th>
                    <th className="py-2.5 text-center">Status</th>
                    <th className="py-2.5 pr-4 text-right">Aksi</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                  {rows.map((r) => {
                    const isVoid = r.status === 'C';
                    return (
                      <tr key={r.kode_penjualan} className={isVoid ? 'opacity-55 bg-rose-50/40 dark:bg-rose-950/20' : ''}>
                        <td className="py-2.5 pl-4">
                          <div className="font-mono font-bold text-slate-900 dark:text-white">{r.kode_penjualan}</div>
                          <div className="text-[10px] text-slate-400">{formatDateTime(r.waktu)}</div>
                        </td>
                        <td className="py-2.5">
                          <div className="font-semibold">{r.cust_name || 'Umum'}</div>
                          <div className="text-[10px] font-mono text-slate-400">{r.cust_kode || '0.00.0000'}</div>
                        </td>
                        <td className="py-2.5 text-center uppercase font-semibold text-slate-600 dark:text-slate-300">
                          {r.kode_payment_name}
                        </td>
                        <td className="py-2.5 text-right font-extrabold">{formatCurrency(r.grand_total)}</td>
                        <td className="py-2.5 text-center">
                          <span
                            className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${isVoid
                                ? 'bg-rose-100 text-rose-700 dark:bg-rose-950 dark:text-rose-300'
                                : 'bg-emerald-100 text-emerald-700 dark:bg-emerald-950 dark:text-emerald-300'
                              }`}
                          >
                            {isVoid ? 'VOID' : 'SELESAI'}
                          </span>
                        </td>
                        <td className="py-2.5 pr-4 text-right">
                          <div className="inline-flex items-center gap-1">
                            <button
                              type="button"
                              disabled={busyCode === r.kode_penjualan}
                              onClick={() => void handleReprint(r)}
                              title="Cetak Ulang Struk"
                              className="p-1.5 rounded-lg bg-slate-100 dark:bg-slate-800 hover:bg-indigo-100 text-indigo-700 dark:text-indigo-300"
                            >
                              <Printer className="h-3.5 w-3.5" />
                            </button>
                            <button
                              type="button"
                              disabled={busyCode === r.kode_penjualan}
                              onClick={() => void handleSendWA(r)}
                              title="Kirim Struk WhatsApp"
                              className="p-1.5 rounded-lg bg-emerald-50 dark:bg-emerald-950 hover:bg-emerald-100 text-emerald-700 dark:text-emerald-300"
                            >
                              <MessageCircle className="h-3.5 w-3.5" />
                            </button>
                            {!isVoid && (
                              <button
                                type="button"
                                disabled={busyCode === r.kode_penjualan}
                                onClick={() => handleVoid(r)}
                                title="Void Transaksi (Butuh PIN Supervisor)"
                                className="p-1.5 rounded-lg bg-rose-50 dark:bg-rose-950 hover:bg-rose-100 text-rose-700 dark:text-rose-300"
                              >
                                <Ban className="h-3.5 w-3.5" />
                              </button>
                            )}
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            )}
          </div>
        </div>
      </div>

      {pinReprintTarget && (
        <SupervisorPinModal
          title={`Otorisasi Copy #${pinReprintTarget.copyNum} - ${pinReprintTarget.row.kode_penjualan}`}
          requiredPermission="can_cancel_transaction"
          onClose={() => setPinReprintTarget(null)}
          onAuthorized={(_spvName, pinCode) => {
            const target = pinReprintTarget.row;
            setPinReprintTarget(null);
            void executeReprint(target, pinCode);
          }}
        />
      )}
    </>
  );
}