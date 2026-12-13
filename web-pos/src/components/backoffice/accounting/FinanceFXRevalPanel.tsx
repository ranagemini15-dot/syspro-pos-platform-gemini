import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { AlertTriangle, Ban, Play, Printer, RefreshCw, Scale, X } from 'lucide-react';
import { backofficeApi, type FinFXRevaluation } from '../../../lib/backofficeApi';
import type { PrintableDocument } from '../../../lib/documentPrintStandard';
import { formatCurrency } from '../../../lib/format';
import { formatAppDate, getAppTodayIso } from '../../../lib/regional';
import { PrintDocumentViewer } from '../../common/PrintDocumentViewer';
import { AppDateInput } from '../../ui/AppDateInput';
import { buildFXRevaluationPrintableDoc } from './financePhase3PrintDocs';

export function FinanceFXRevalPanel({
  entityId,
  entityName,
}: {
  entityId: number;
  entityName?: string;
}) {
  const qc = useQueryClient();
  const [revalDate, setRevalDate] = useState(() => getAppTodayIso());
  const [autoReverse, setAutoReverse] = useState(true);
  const [description, setDescription] = useState('');
  const [banner, setBanner] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);
  const [voidTarget, setVoidTarget] = useState<FinFXRevaluation | null>(null);
  const [voidReason, setVoidReason] = useState('');
  const [printDoc, setPrintDoc] = useState<PrintableDocument | null>(null);

  const previewQ = useQuery({
    queryKey: ['fin-fx-reval-preview', entityId, revalDate],
    queryFn: () => backofficeApi.previewFXRevaluation({ entity_id: entityId || undefined, reval_date: revalDate }),
  });

  const historyQ = useQuery({
    queryKey: ['fin-fx-reval-history', entityId],
    queryFn: () => backofficeApi.listFXRevaluations(entityId || undefined),
  });

  const invalidateAll = () => {
    void qc.invalidateQueries({ queryKey: ['fin-fx-reval-preview'] });
    void qc.invalidateQueries({ queryKey: ['fin-fx-reval-history'] });
    void qc.invalidateQueries({ queryKey: ['acc-journals'] });
    void qc.invalidateQueries({ queryKey: ['acc-pending-cutoff'] });
  };

  const execMut = useMutation({
    mutationFn: () =>
      backofficeApi.executeFXRevaluation({
        entity_id: entityId || undefined,
        reval_date: revalDate,
        auto_reverse_next_day: autoReverse,
        description: description.trim() || undefined,
      }),
    onSuccess: (doc) => {
      setDescription('');
      setBanner({
        type: 'ok',
        text: `Revaluasi Kurs ${doc.reval_no} (${doc.journal_no || 'POSTED'}) berhasil diposting sebesar neto ${formatCurrency(doc.net_gain_loss_base)}.`,
      });
      invalidateAll();
    },
    onError: (e: Error) => setBanner({ type: 'err', text: e.message }),
  });

  const voidMut = useMutation({
    mutationFn: (p: { id: number; reason: string }) =>
      backofficeApi.voidFXRevaluation(p.id, { reason: p.reason }),
    onSuccess: (doc) => {
      setVoidTarget(null);
      setVoidReason('');
      setBanner({ type: 'ok', text: `Revaluasi Kurs ${doc.reval_no} berhasil di-VOID beserta jurnal pembaliknya.` });
      invalidateAll();
    },
    onError: (e: Error) => setBanner({ type: 'err', text: e.message }),
  });

  const prev = previewQ.data;
  const lines = prev?.lines ?? [];
  const missingRates = prev?.missing_rates ?? [];
  const history = historyQ.data?.items ?? [];

  return (
    <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-hidden">
      <div className="px-4 py-3.5 border-b border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/50 flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <Scale className="h-4 w-4 text-indigo-600" />
          <div>
            <h2 className="text-xs font-extrabold text-slate-900 dark:text-white">
              Revaluasi Kurs Akhir Bulan (Unrealized FX Revaluation — PSAK 221)
            </h2>
            <p className="text-[11px] text-slate-500">
              Menilai ulang saldo moneter Kas/Bank Valas dan Open Items AR/AP Valas terhadap kurs tutup (BI_MIDDLE) ke akun 7202.02 / 7103.02.
            </p>
          </div>
        </div>
        <button
          type="button"
          onClick={() => invalidateAll()}
          className="inline-flex items-center gap-1 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-2.5 py-1.5 text-xs font-bold"
        >
          <RefreshCw className="h-3.5 w-3.5" /> Refresh Preview
        </button>
      </div>

      <div className="p-4 space-y-4 text-xs">
        {banner && (
          <div
            className={`rounded-xl border px-3.5 py-2 font-semibold flex items-center justify-between gap-2 ${
              banner.type === 'ok'
                ? 'border-emerald-200 bg-emerald-50 text-emerald-800 dark:border-emerald-900/60 dark:bg-emerald-950/40 dark:text-emerald-200'
                : 'border-rose-200 bg-rose-50 text-rose-800 dark:border-rose-900/60 dark:bg-rose-950/40 dark:text-rose-200'
            }`}
          >
            <span>{banner.text}</span>
            <button type="button" onClick={() => setBanner(null)}>
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
        )}

        <div className="grid grid-cols-1 md:grid-cols-12 gap-3 items-end">
          <label className="md:col-span-3 space-y-1">
            <span className="font-bold">Tanggal Revaluasi (Tutup Bulan)</span>
            <AppDateInput
              value={revalDate}
              onChange={setRevalDate}
              className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 text-xs"
            />
          </label>
          <label className="md:col-span-4 space-y-1">
            <span className="font-bold">Keterangan Jurnal (Opsional)</span>
            <input
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder={`Revaluasi Kurs Akhir Periode ${formatAppDate(revalDate)}`}
              className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2"
            />
          </label>
          <label className="md:col-span-3 inline-flex items-center gap-2 py-2 font-bold text-slate-700 dark:text-slate-300 cursor-pointer">
            <input
              type="checkbox"
              checked={autoReverse}
              onChange={(e) => setAutoReverse(e.target.checked)}
              className="rounded border-slate-300"
            />
            Auto-Reversing H+1 (Tgl 1 Bulan Berikutnya)
          </label>
          <div className="md:col-span-2 flex justify-end">
            <button
              type="button"
              disabled={execMut.isPending || lines.length === 0 || missingRates.length > 0}
              onClick={() => execMut.mutate()}
              className="w-full inline-flex items-center justify-center gap-1.5 rounded-xl bg-indigo-600 hover:bg-indigo-700 disabled:opacity-45 text-white px-3 py-2 font-bold"
            >
              <Play className="h-3.5 w-3.5" />
              {execMut.isPending ? 'Posting...' : 'Posting Revaluasi'}
            </button>
          </div>
        </div>

        {missingRates.length > 0 && (
          <div className="rounded-xl border border-amber-300 bg-amber-50 dark:border-amber-900/60 dark:bg-amber-950/30 px-3.5 py-2.5 text-amber-900 dark:text-amber-200 font-semibold flex items-center gap-2">
            <AlertTriangle className="h-4 w-4 shrink-0 text-amber-600" />
            <span>
              Kurs tutup (BI_MIDDLE) pada/sebelum {formatAppDate(revalDate)} belum tersedia untuk mata uang:{' '}
              <strong>{missingRates.join(', ')}</strong>. Input kurs di panel Kurs Harian di atas terlebih dahulu.
            </span>
          </div>
        )}

        {/* Tabel Preview Selisih Kurs */}
        <div className="rounded-xl border border-slate-200 dark:border-slate-800 overflow-x-auto">
          <table className="w-full text-left text-xs border-collapse">
            <thead className="bg-slate-50 dark:bg-slate-950 text-[10px] uppercase text-slate-500 border-b border-slate-200 dark:border-slate-800">
              <tr>
                <th className="py-2 px-3">Sumber / Akun</th>
                <th className="py-2 px-3 text-right">Saldo Valas</th>
                <th className="py-2 px-3 text-right">Nilai Buku (IDR)</th>
                <th className="py-2 px-3 text-right">Kurs Tutup</th>
                <th className="py-2 px-3 text-right">Nilai Revaluasi</th>
                <th className="py-2 px-3 text-right">Laba / (Rugi) Kurs</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
              {previewQ.isLoading ? (
                <tr>
                  <td colSpan={6} className="py-5 text-center text-slate-400">
                    Menghitung posisi saldo moneter valas...
                  </td>
                </tr>
              ) : lines.length === 0 ? (
                <tr>
                  <td colSpan={6} className="py-5 text-center text-slate-400">
                    Tidak ada selisih revaluasi kurs valas pada tanggal {formatAppDate(revalDate)}.
                  </td>
                </tr>
              ) : (
                lines.map((l, idx) => (
                  <tr key={`${l.source_kind}-${l.account_id}-${idx}`}>
                    <td className="py-2 px-3">
                      <div className="font-mono font-bold text-slate-900 dark:text-white">
                        {l.account_code} · {l.reference_label}
                      </div>
                      <div className="text-[10px] text-slate-500">{l.source_kind}</div>
                    </td>
                    <td className="py-2 px-3 text-right font-mono tabular-nums">
                      {l.currency_code} {l.foreign_balance.toLocaleString('id-ID', { minimumFractionDigits: 2 })}
                    </td>
                    <td className="py-2 px-3 text-right font-mono tabular-nums">{formatCurrency(l.carrying_base)}</td>
                    <td className="py-2 px-3 text-right font-mono tabular-nums">
                      Rp {l.closing_rate.toLocaleString('id-ID')}
                    </td>
                    <td className="py-2 px-3 text-right font-mono tabular-nums">{formatCurrency(l.revalued_base)}</td>
                    <td
                      className={`py-2 px-3 text-right font-mono font-extrabold tabular-nums ${
                        l.diff_base >= 0
                          ? 'text-emerald-700 dark:text-emerald-400'
                          : 'text-rose-600 dark:text-rose-400'
                      }`}
                    >
                      {formatCurrency(l.diff_base)}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
            {prev && lines.length > 0 && (
              <tfoot className="bg-slate-50 dark:bg-slate-950 border-t border-slate-200 dark:border-slate-800 font-extrabold">
                <tr>
                  <td colSpan={5} className="py-2 px-3 text-right">
                    NETO LABA / (RUGI) REVALUASI (7202.02 / 7103.02):
                  </td>
                  <td className="py-2 px-3 text-right font-mono tabular-nums text-indigo-700 dark:text-indigo-400">
                    {formatCurrency(prev.net_gain_loss_base)}
                  </td>
                </tr>
              </tfoot>
            )}
          </table>
        </div>

        {/* Riwayat Revaluasi Kurs */}
        {history.length > 0 && (
          <div className="space-y-2 pt-2">
            <h3 className="text-[11px] font-extrabold uppercase tracking-wider text-slate-500">
              Riwayat Revaluasi Kurs ({history.length})
            </h3>
            <div className="rounded-xl border border-slate-200 dark:border-slate-800 overflow-x-auto">
              <table className="w-full text-left text-xs border-collapse">
                <thead className="bg-slate-50 dark:bg-slate-950 text-[10px] uppercase text-slate-500 border-b border-slate-200 dark:border-slate-800">
                  <tr>
                    <th className="py-2 px-3">No. Revaluasi / Jurnal</th>
                    <th className="py-2 px-3">Tgl Revaluasi</th>
                    <th className="py-2 px-3">Auto-Reverse</th>
                    <th className="py-2 px-3 text-right">Selisih Neto (IDR)</th>
                    <th className="py-2 px-3 text-center">Status</th>
                    <th className="py-2 px-3 text-right">Aksi</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                  {history.map((h) => (
                    <tr key={h.reval_id}>
                      <td className="py-2 px-3">
                        <div className="font-mono font-bold text-slate-900 dark:text-white">{h.reval_no}</div>
                        <div className="font-mono text-[10px] text-indigo-600">{h.journal_no || '-'}</div>
                      </td>
                      <td className="py-2 px-3 font-mono">{formatAppDate(h.reval_date)}</td>
                      <td className="py-2 px-3 font-mono text-[11px]">
                        {h.auto_reverse_date
                          ? `${formatAppDate(h.auto_reverse_date)}${h.auto_rev_journal_no ? ` · ${h.auto_rev_journal_no}` : ''}`
                          : '-'}
                      </td>
                      <td className="py-2 px-3 text-right font-mono font-bold tabular-nums">
                        {formatCurrency(h.net_gain_loss_base)}
                      </td>
                      <td className="py-2 px-3 text-center">
                        <span className="px-2 py-0.5 rounded bg-slate-100 dark:bg-slate-800 text-[10px] font-bold">
                          {h.status}
                        </span>
                      </td>
                      <td className="py-2 px-3 text-right">
                        <div className="inline-flex items-center gap-1">
                          <button
                            type="button"
                            onClick={() => setPrintDoc(buildFXRevaluationPrintableDoc(h, { entityName }))}
                            className="p-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-indigo-600"
                            title="Cetak Berita Acara PDF"
                          >
                            <Printer className="h-3.5 w-3.5" />
                          </button>
                          {h.status !== 'VOIDED' && (
                            <button
                              type="button"
                              onClick={() => {
                                setVoidTarget(h);
                                setVoidReason('');
                              }}
                              className="p-1.5 rounded-lg border border-rose-200 text-rose-600"
                              title="Void Revaluasi"
                            >
                              <Ban className="h-3.5 w-3.5" />
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}
      </div>

      {voidTarget && (
        <div className="fixed inset-0 z-50 bg-slate-950/75 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="w-full max-w-md rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-2xl overflow-hidden">
            <div className="flex items-center justify-between px-5 py-3.5 bg-rose-700 text-white">
              <h3 className="text-sm font-extrabold">Batalkan Revaluasi {voidTarget.reval_no}</h3>
              <button type="button" onClick={() => setVoidTarget(null)}>
                <X className="h-4 w-4" />
              </button>
            </div>
            <div className="p-5 space-y-3 text-xs">
              <label className="block space-y-1">
                <span className="font-bold">Alasan Pembatalan *</span>
                <input
                  value={voidReason}
                  onChange={(e) => setVoidReason(e.target.value)}
                  placeholder="Contoh: Koreksi kurs BI_MIDDLE tutup bulan"
                  className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2"
                />
              </label>
              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setVoidTarget(null)}
                  className="rounded-xl border border-slate-300 dark:border-slate-700 px-4 py-2 font-bold"
                >
                  Batal
                </button>
                <button
                  type="button"
                  disabled={voidMut.isPending || !voidReason.trim()}
                  onClick={() => voidMut.mutate({ id: voidTarget.reval_id, reason: voidReason.trim() })}
                  className="rounded-xl bg-rose-600 hover:bg-rose-700 disabled:opacity-50 text-white px-4 py-2 font-bold"
                >
                  {voidMut.isPending ? 'Memproses...' : 'Konfirmasi Void'}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {printDoc && <PrintDocumentViewer open={Boolean(printDoc)} documents={[printDoc]} onClose={() => setPrintDoc(null)} />}
    </div>
  );
}