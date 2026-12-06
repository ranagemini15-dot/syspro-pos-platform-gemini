import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { CheckCircle2, Eye, FileCheck2, Lock, Printer, Wallet, X } from 'lucide-react';
import {
  backofficeApi,
  resolvePublicMediaUrl,
  type SupplierSettlement,
} from '../../lib/backofficeApi';
import { formatCurrency } from '../../lib/format';
import { useDocumentPrintStudio } from '../../hooks/useDocumentPrintStudio';
import { buildSupplierSettlementPrintableDoc } from '../backoffice/scm/scmPrintDocs';

const SUP_STATUS: Record<string, { label: string; cls: string }> = {
  CLOSED: { label: 'Menunggu Konfirmasi Anda', cls: 'bg-amber-100 text-amber-800 dark:bg-amber-950/60 dark:text-amber-300' },
  SUPPLIER_CONFIRMED: { label: 'Disetujui — Menunggu Transfer', cls: 'bg-sky-100 text-sky-700 dark:bg-sky-950/60 dark:text-sky-300' },
  PAID: { label: 'LUNAS (Sudah Dibayar)', cls: 'bg-emerald-100 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300' },
  VOIDED: { label: 'Dibatalkan (Void)', cls: 'bg-rose-100 text-rose-700 dark:bg-rose-950/60 dark:text-rose-300' },
};

export function SupplierSettlementTab() {
  const qc = useQueryClient();
  const [feedback, setFeedback] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);
  const [detailSt, setDetailSt] = useState<SupplierSettlement | null>(null);
  const [confirmNote, setConfirmNote] = useState('');
  const { openPrintStudio, PrintStudioPortal } = useDocumentPrintStudio();

  const listQ = useQuery({
    queryKey: ['supplier-portal-settlements'],
    queryFn: () => backofficeApi.listSupplierPortalSettlements(),
  });

  const confirmMut = useMutation({
    mutationFn: ({ id, note }: { id: number; note: string }) =>
      backofficeApi.confirmSupplierPortalSettlement(id, note),
    onSuccess: (updated) => {
      setDetailSt(updated);
      setConfirmNote('');
      setFeedback({
        type: 'ok',
        text: `Berita Acara ${updated.settlement_no} telah Anda konfirmasi. Tim Finance akan segera memproses pembayaran.`,
      });
      void qc.invalidateQueries({ queryKey: ['supplier-portal-settlements'] });
    },
    onError: (e: Error) => setFeedback({ type: 'err', text: e.message || 'Gagal mengkonfirmasi berita acara' }),
  });

  const handleOpen = async (id: number, autoPrint: boolean) => {
    try {
      const full = await backofficeApi.getSupplierPortalSettlement(id);
      if (autoPrint) {
        openPrintStudio(buildSupplierSettlementPrintableDoc(full));
      } else {
        setDetailSt(full);
      }
    } catch (e) {
      setFeedback({ type: 'err', text: e instanceof Error ? e.message : 'Gagal memuat detail Berita Acara' });
    }
  };

  const rows = listQ.data?.items ?? [];

  return (
    <div className="space-y-4 text-xs">
      {feedback && (
        <div
          className={`flex items-center justify-between rounded-xl border px-4 py-2.5 font-semibold ${
            feedback.type === 'ok'
              ? 'bg-emerald-50 dark:bg-emerald-950/40 border-emerald-200 dark:border-emerald-800 text-emerald-800 dark:text-emerald-300'
              : 'bg-rose-50 dark:bg-rose-950/40 border-rose-200 dark:border-rose-800 text-rose-700 dark:text-rose-300'
          }`}
        >
          <span>{feedback.text}</span>
          <button type="button" onClick={() => setFeedback(null)}>
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      )}

      <div className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-5 space-y-3 shadow-2xs">
        <div>
          <h2 className="font-extrabold text-sm flex items-center gap-2">
            <FileCheck2 className="h-4 w-4 text-emerald-600" />
            Berita Acara Closing Penjualan &amp; Status Pembayaran ({rows.length})
          </h2>
          <p className="text-[11px] text-slate-500 mt-0.5">
            Setiap periode penjualan yang sudah di-closing dikunci dengan nomor Berita Acara unik agar tidak terjadi pelaporan ganda.
          </p>
        </div>

        {rows.length === 0 ? (
          <div className="py-10 text-center text-slate-400">
            Belum ada Berita Acara Closing penjualan yang diterbitkan.
          </div>
        ) : (
          <div className="divide-y divide-slate-100 dark:divide-slate-800">
            {rows.map((st) => {
              const badge = SUP_STATUS[st.status] ?? { label: st.status, cls: 'bg-slate-100 text-slate-700' };
              return (
                <div key={st.settlement_id} className="py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <div className="space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-mono font-extrabold text-slate-900 dark:text-white inline-flex items-center gap-1">
                        <Lock className="h-3.5 w-3.5 text-indigo-500" />
                        {st.settlement_no}
                      </span>
                      <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${badge.cls}`}>
                        {badge.label}
                      </span>
                    </div>
                    <div className="text-[11px] text-slate-500">
                      Periode: <b>{st.period_start}</b> s/d <b>{st.period_end}</b> • {st.total_transactions} transaksi •{' '}
                      <b>{st.total_qty_sold.toLocaleString('id-ID')} pcs</b> ({st.total_sku} SKU)
                    </div>
                    <div className="text-[11px] text-slate-700 dark:text-slate-300">
                      Total Dibayarkan:{' '}
                      <b className="text-indigo-700 dark:text-indigo-400">{formatCurrency(st.net_payable_amount)}</b>
                      {st.deduction_amount > 0 && (
                        <span className="text-rose-600 ml-1">(Potongan: -{formatCurrency(st.deduction_amount)})</span>
                      )}
                      {st.payment_ref && (
                        <span className="text-emerald-600 ml-2 font-mono">
                          • Ref Transfer: {st.payment_ref}
                        </span>
                      )}
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                    {st.payment_proof_url && (
                      <a
                        href={resolvePublicMediaUrl(st.payment_proof_url)}
                        target="_blank"
                        rel="noreferrer"
                        className="inline-flex items-center gap-1 rounded-xl bg-emerald-50 dark:bg-emerald-950/50 border border-emerald-200 dark:border-emerald-800 px-3 py-1.5 font-bold text-emerald-700 dark:text-emerald-300"
                      >
                        <Wallet className="h-3.5 w-3.5" /> Bukti Transfer
                      </a>
                    )}
                    <button
                      type="button"
                      onClick={() => void handleOpen(st.settlement_id, false)}
                      className="inline-flex items-center gap-1 rounded-xl border border-slate-200 dark:border-slate-700 px-3 py-1.5 font-bold hover:bg-slate-50 dark:hover:bg-slate-800"
                    >
                      <Eye className="h-3.5 w-3.5" />
                      {st.status === 'CLOSED' ? 'Tinjau & Setujui' : 'Detail'}
                    </button>
                    <button
                      type="button"
                      onClick={() => void handleOpen(st.settlement_id, true)}
                      className="inline-flex items-center gap-1 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white px-3 py-1.5 font-bold"
                    >
                      <Printer className="h-3.5 w-3.5" /> PDF
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {detailSt && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 backdrop-blur-xs p-4">
          <div className="w-full max-w-3xl max-h-[90vh] overflow-y-auto rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-2xl p-5 space-y-4">
            <div className="flex items-center justify-between border-b border-slate-200 dark:border-slate-800 pb-3">
              <div>
                <h3 className="text-sm font-extrabold">Berita Acara Closing — {detailSt.settlement_no}</h3>
                <p className="text-[11px] text-slate-500">
                  Periode {detailSt.period_start} s/d {detailSt.period_end} • {detailSt.total_qty_sold} pcs • Net:{' '}
                  <b>{formatCurrency(detailSt.net_payable_amount)}</b>
                </p>
              </div>
              <button type="button" onClick={() => setDetailSt(null)} className="p-1 text-slate-400">
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="overflow-x-auto rounded-xl border border-slate-200 dark:border-slate-800">
              <table className="w-full text-left border-collapse">
                <thead>
                    <tr className="bg-slate-50 dark:bg-slate-800/70 text-[10px] uppercase text-slate-500">
                      <th className="py-2 px-3">SKU / Produk</th>
                      <th className="py-2 px-3 text-right">Qty Terjual</th>
                      <th className="py-2 px-3 text-right">
                        {detailSt.calc_basis === 'OMZET_MARGIN' ? 'Omzet Bersih' : 'HPP / Unit'}
                      </th>
                      <th className="py-2 px-3 text-right">Total Hak Supplier</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                    {(detailSt.sku_summary ?? []).map((s) => (
                      <tr key={s.kode_produk}>
                        <td className="py-2 px-3">
                          <div className="font-bold">{s.nama_produk}</div>
                          <div className="font-mono text-[10px] text-slate-400">{s.kode_produk}</div>
                        </td>
                        <td className="py-2 px-3 text-right font-bold tabular-nums">{s.qty_sold}</td>
                        <td className="py-2 px-3 text-right tabular-nums">
                          {detailSt.calc_basis === 'OMZET_MARGIN'
                            ? formatCurrency(s.retail_net ?? 0)
                            : formatCurrency(s.unit_hpp)}
                        </td>
                        <td className="py-2 px-3 text-right font-bold text-indigo-600 tabular-nums">
                          {formatCurrency(s.line_payable ?? s.total_hpp)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
              </table>
            </div>

            {detailSt.status === 'CLOSED' && (
              <div className="rounded-xl bg-amber-50 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-800 p-3.5 space-y-2.5">
                <div className="font-bold text-amber-900 dark:text-amber-200">
                  Konfirmasi Persetujuan Berita Acara oleh Supplier
                </div>
                <input
                  type="text"
                  value={confirmNote}
                  onChange={(e) => setConfirmNote(e.target.value)}
                  placeholder="Catatan opsional (mis. Sesuai, silakan transfer ke rekening BCA ...)"
                  className="w-full rounded-xl border border-amber-300 dark:border-amber-700 bg-white dark:bg-slate-950 px-3 py-2"
                />
                <div className="flex justify-end">
                  <button
                    type="button"
                    disabled={confirmMut.isPending}
                    onClick={() => confirmMut.mutate({ id: detailSt.settlement_id, note: confirmNote })}
                    className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white px-4 py-2 font-bold"
                  >
                    <CheckCircle2 className="h-4 w-4" />
                    {confirmMut.isPending ? 'Menyimpan...' : 'Setujui Berita Acara Closing'}
                  </button>
                </div>
              </div>
            )}

            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setDetailSt(null)}
                className="rounded-xl border border-slate-300 dark:border-slate-700 px-4 py-2 font-bold"
              >
                Tutup
              </button>
              <button
                type="button"
                onClick={() => openPrintStudio(buildSupplierSettlementPrintableDoc(detailSt))}
                className="inline-flex items-center gap-1.5 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white px-4 py-2 font-bold"
              >
                <Printer className="h-3.5 w-3.5" /> Cetak PDF Berita Acara
              </button>
            </div>
          </div>
        </div>
      )}

      {PrintStudioPortal}
    </div>
  );
}
