import { formatAppDate } from '../../../lib/regional';
import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  AlertTriangle,
  BookCheck,
  CalendarRange,
  CheckCircle2,
  Lock,
  Plus,
  Unlock,
  X,
} from 'lucide-react';
import { backofficeApi, type AccPeriod } from '../../../lib/backofficeApi';
import { formatCurrency } from '../../../lib/format';

export function AccountingPeriodsTab({ entityId }: { entityId: number }) {
  const qc = useQueryClient();
  const [fiscalYear, setFiscalYear] = useState(new Date().getFullYear());
  const [banner, setBanner] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);
  const [closingTarget, setClosingTarget] = useState<AccPeriod | null>(null);
  const [genClosingJournal, setGenClosingJournal] = useState(true);
  const [carryForward, setCarryForward] = useState(true);

  const periodsQ = useQuery({
    queryKey: ['acc-periods', entityId, fiscalYear],
    queryFn: () =>
      backofficeApi.listAccPeriods({
        entity_id: entityId || undefined,
        fiscal_year: fiscalYear,
      }),
  });

  const readinessQ = useQuery({
    queryKey: ['acc-period-readiness', closingTarget?.period_id],
    queryFn: () => backofficeApi.getAccPeriodReadiness(closingTarget!.period_id),
    enabled: Boolean(closingTarget),
  });

  const invalidateAll = () => {
    void qc.invalidateQueries({ queryKey: ['acc-periods'] });
    void qc.invalidateQueries({ queryKey: ['acc-journals'] });
    void qc.invalidateQueries({ queryKey: ['acc-pending-cutoff'] });
    void qc.invalidateQueries({ queryKey: ['acc-unposted-queue'] });
  };

  const ensureMut = useMutation({
    mutationFn: () =>
      backofficeApi.ensureAccYearPeriods({
        entity_id: entityId || undefined,
        fiscal_year: fiscalYear,
      }),
    onSuccess: () => {
      setBanner({ type: 'ok', text: `12 periode fiskal tahun ${fiscalYear} siap digunakan.` });
      invalidateAll();
    },
    onError: (e: Error) => setBanner({ type: 'err', text: e.message }),
  });

  const statusMut = useMutation({
    mutationFn: (p: { periodId: number; status: 'OPEN' | 'SOFT_LOCKED' | 'CLOSED'; reason?: string }) =>
      backofficeApi.updateAccPeriodStatus(p.periodId, { status: p.status, reason: p.reason }),
    onSuccess: (updated) => {
      setBanner({
        type: 'ok',
        text:
          updated.status === 'OPEN'
            ? `Periode ${updated.period_code} dibuka kembali (jurnal penutup lama otomatis dibalik bila ada).`
            : `Status periode ${updated.period_code} diperbarui menjadi ${updated.status}.`,
      });
      invalidateAll();
    },
    onError: (e: Error) => setBanner({ type: 'err', text: e.message }),
  });

  const endbookMut = useMutation({
    mutationFn: (periodId: number) =>
      backofficeApi.executeAccPeriodClose(periodId, {
        generate_closing_journal: genClosingJournal,
        carry_forward_balances: carryForward,
      }),
    onSuccess: (res) => {
      const jPart = res.closing_journal_no ? ` Jurnal Penutup: ${res.closing_journal_no}.` : '';
      const cfPart = res.next_period_code
        ? ` Carry-Forward ${res.carried_accounts_count} akun Neraca ke ${res.next_period_code}.`
        : '';
      setBanner({
        type: 'ok',
        text: `Endbook periode ${res.period.period_code} selesai (CLOSED). Laba/Rugi Bersih: ${formatCurrency(res.net_income)}.${jPart}${cfPart}`,
      });
      setClosingTarget(null);
      invalidateAll();
    },
    onError: (e: Error) => setBanner({ type: 'err', text: e.message }),
  });

  const handleStatusChange = (p: AccPeriod, nextStatus: 'OPEN' | 'SOFT_LOCKED') => {
    setBanner(null);
    let reason = '';
    if (nextStatus === 'OPEN') {
      const input = window.prompt(
        `Masukkan alasan audit untuk membuka kembali periode ${p.period_code} (jurnal penutup sebelumnya akan otomatis dibalik):`,
      );
      if (input === null || !input.trim()) return;
      reason = input.trim();
    } else if (!window.confirm(`Ubah status periode ${p.period_code} menjadi SOFT_LOCKED?`)) {
      return;
    }
    statusMut.mutate({ periodId: p.period_id, status: nextStatus, reason });
  };

  const openEndbookModal = (p: AccPeriod) => {
    setBanner(null);
    setGenClosingJournal(true);
    setCarryForward(true);
    setClosingTarget(p);
  };

  const items = periodsQ.data?.items ?? [];
  const rd = readinessQ.data;

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2">
          <CalendarRange className="h-4 w-4 text-indigo-600" />
          <span className="text-xs font-bold">Tahun Fiskal:</span>
          <input
            type="number"
            min={2020}
            max={2100}
            value={fiscalYear}
            onChange={(e) => setFiscalYear(Number(e.target.value) || new Date().getFullYear())}
            className="w-24 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-1.5 text-xs font-mono font-bold"
          />
        </div>
        <button
          type="button"
          onClick={() => ensureMut.mutate()}
          disabled={ensureMut.isPending}
          className="inline-flex items-center gap-1.5 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white px-4 py-2 text-xs font-bold disabled:opacity-50"
        >
          <Plus className="h-4 w-4" /> Buat 12 Periode Tahun {fiscalYear}
        </button>
      </div>

      {banner && (
        <div
          className={`rounded-xl border px-3.5 py-2.5 text-xs font-semibold flex items-center justify-between gap-2 ${
            banner.type === 'ok'
              ? 'border-emerald-200 bg-emerald-50 text-emerald-800 dark:border-emerald-900/60 dark:bg-emerald-950/40 dark:text-emerald-200'
              : 'border-rose-200 bg-rose-50 text-rose-800 dark:border-rose-900/60 dark:bg-rose-950/40 dark:text-rose-200'
          }`}
        >
          <span>{banner.text}</span>
          <button type="button" onClick={() => setBanner(null)} className="opacity-70 hover:opacity-100">
            <X className="h-4 w-4" />
          </button>
        </div>
      )}

      <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-x-auto">
        <table className="w-full text-left border-collapse text-xs">
          <thead className="bg-slate-50 dark:bg-slate-950 text-[10px] uppercase text-slate-500 border-b border-slate-200 dark:border-slate-800">
            <tr>
              <th className="py-2.5 px-3">Kode Periode</th>
              <th className="py-2.5 px-3">Rentang Tanggal</th>
              <th className="py-2.5 px-3 text-center">Status</th>
              <th className="py-2.5 px-3">Jurnal Penutup</th>
              <th className="py-2.5 px-3">Audit Tutup / Buka Kembali</th>
              <th className="py-2.5 px-3 text-right">Aksi Kontrol &amp; Endbook</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
            {items.length === 0 ? (
              <tr>
                <td colSpan={6} className="py-8 text-center text-slate-500">
                  Belum ada periode untuk tahun {fiscalYear}. Klik tombol &quot;Buat 12 Periode&quot; di atas.
                </td>
              </tr>
            ) : (
              items.map((p) => (
                <tr key={p.period_id} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40">
                  <td className="py-2.5 px-3 font-mono font-extrabold text-slate-900 dark:text-white">
                    {p.period_code}
                  </td>
                  <td className="py-2.5 px-3 font-mono text-[11px] text-slate-600 dark:text-slate-300">
                    {formatAppDate(p.start_date)} s/d {formatAppDate(p.end_date)}
                  </td>
                  <td className="py-2.5 px-3 text-center">
                    <span
                      className={`px-2.5 py-0.5 rounded-full text-[10px] font-extrabold ${
                        p.status === 'OPEN'
                          ? 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300'
                          : p.status === 'SOFT_LOCKED'
                            ? 'bg-amber-100 text-amber-800 dark:bg-amber-950/60 dark:text-amber-300'
                            : 'bg-rose-100 text-rose-800 dark:bg-rose-950/60 dark:text-rose-300'
                      }`}
                    >
                      {p.status}
                    </span>
                  </td>
                  <td className="py-2.5 px-3 font-mono text-[11px]">
                    {p.closing_journal_id ? (
                      <span className="px-2 py-0.5 rounded bg-indigo-100 dark:bg-indigo-950/60 text-indigo-700 dark:text-indigo-300 font-bold">
                        JRN #{p.closing_journal_id}
                      </span>
                    ) : (
                      <span className="text-slate-400">-</span>
                    )}
                  </td>
                  <td className="py-2.5 px-3 text-[11px] text-slate-600 dark:text-slate-400">
                    {p.closed_by ? `Ditutup oleh ${p.closed_by}` : '-'}
                    {p.reopen_reason ? ` · Reopen (${p.reopened_by ?? '-'}): ${p.reopen_reason}` : ''}
                  </td>
                  <td className="py-2.5 px-3 text-right">
                    <div className="inline-flex items-center gap-1.5">
                      {p.status === 'OPEN' && (
                        <button
                          type="button"
                          onClick={() => handleStatusChange(p, 'SOFT_LOCKED')}
                          className="inline-flex items-center gap-1 rounded-lg border border-amber-300 dark:border-amber-800 px-2.5 py-1 text-[11px] font-bold text-amber-700 dark:text-amber-300 hover:bg-amber-50 dark:hover:bg-amber-950/40"
                        >
                          <Lock className="h-3 w-3" /> Soft Lock
                        </button>
                      )}
                      {p.status !== 'CLOSED' && (
                        <button
                          type="button"
                          onClick={() => openEndbookModal(p)}
                          className="inline-flex items-center gap-1 rounded-lg bg-rose-600 hover:bg-rose-700 text-white px-2.5 py-1 text-[11px] font-bold"
                        >
                          <BookCheck className="h-3 w-3" /> Tutup Buku (Endbook)
                        </button>
                      )}
                      {p.status !== 'OPEN' && (
                        <button
                          type="button"
                          onClick={() => handleStatusChange(p, 'OPEN')}
                          className="inline-flex items-center gap-1 rounded-lg border border-emerald-300 dark:border-emerald-800 px-2.5 py-1 text-[11px] font-bold text-emerald-700 dark:text-emerald-300 hover:bg-emerald-50 dark:hover:bg-emerald-950/40"
                        >
                          <Unlock className="h-3 w-3" /> Buka Kembali
                        </button>
                      )}
                    </div>
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>

      {closingTarget && (
        <div className="fixed inset-0 z-50 bg-slate-950/70 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="w-full max-w-lg rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-2xl overflow-hidden">
            <div className="flex items-center justify-between px-5 py-3.5 bg-slate-900 text-white">
              <div className="flex items-center gap-2">
                <BookCheck className="h-4 w-4 text-emerald-400" />
                <div>
                  <h3 className="text-sm font-extrabold">Endbook / Tutup Buku Periode {closingTarget.period_code}</h3>
                  <p className="text-[11px] text-slate-400">
                    {formatAppDate(closingTarget.start_date)} s/d {formatAppDate(closingTarget.end_date)}
                  </p>
                </div>
              </div>
              <button type="button" onClick={() => setClosingTarget(null)} className="text-slate-300 hover:text-white">
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="p-5 space-y-4 text-xs">
              {readinessQ.isLoading ? (
                <div className="py-6 text-center text-slate-500">Memeriksa kesiapan transaksi periode...</div>
              ) : rd ? (
                <>
                  <div
                    className={`rounded-xl border p-3.5 flex items-start gap-2.5 ${
                      rd.is_ready
                        ? 'border-emerald-200 bg-emerald-50 dark:border-emerald-900/60 dark:bg-emerald-950/30'
                        : 'border-rose-200 bg-rose-50 dark:border-rose-900/60 dark:bg-rose-950/30'
                    }`}
                  >
                    {rd.is_ready ? (
                      <CheckCircle2 className="h-4 w-4 text-emerald-600 shrink-0 mt-0.5" />
                    ) : (
                      <AlertTriangle className="h-4 w-4 text-rose-600 shrink-0 mt-0.5" />
                    )}
                    <div className="space-y-1">
                      <p className="font-extrabold">
                        {rd.is_ready
                          ? 'Siap Tutup Buku (0 Blocker Unposted)'
                          : `Diblokir: Masih ada ${rd.total_blockers} transaksi unposted pada periode ini`}
                      </p>
                      {!rd.is_ready && rd.blocking_details && rd.blocking_details.length > 0 && (
                        <p className="text-[11px] text-rose-700 dark:text-rose-300">
                          Rincian: {rd.blocking_details.join(', ')}. Jalankan Auto-Post / Post Draft di Tab Jurnal terlebih dahulu.
                        </p>
                      )}
                    </div>
                  </div>

                  <div className="rounded-xl border border-slate-200 dark:border-slate-800 p-3 flex items-center justify-between">
                    <span className="text-slate-600 dark:text-slate-400 font-semibold">
                      Estimasi Laba / (Rugi) Bersih Periode
                    </span>
                    <span
                      className={`font-mono font-extrabold text-sm tabular-nums ${
                        rd.estimated_net_income >= 0 ? 'text-emerald-700 dark:text-emerald-400' : 'text-rose-700 dark:text-rose-400'
                      }`}
                    >
                      {formatCurrency(rd.estimated_net_income)}
                    </span>
                  </div>

                  <div className="space-y-2.5 pt-1">
                    <label className="flex items-start gap-2.5 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={genClosingJournal}
                        onChange={(e) => setGenClosingJournal(e.target.checked)}
                        className="mt-0.5 rounded border-slate-300"
                      />
                      <span>
                        <strong className="block text-slate-900 dark:text-white">
                          Buat Jurnal Penutup (CLOSING) ke Laba Ditahan
                        </strong>
                        <span className="text-[11px] text-slate-500">
                          Menolkan saldo akun Pendapatan, HPP, &amp; Beban ke akun RETAINED_EARNINGS (3201.01).
                        </span>
                      </span>
                    </label>

                    <label className="flex items-start gap-2.5 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={carryForward}
                        onChange={(e) => setCarryForward(e.target.checked)}
                        className="mt-0.5 rounded border-slate-300"
                      />
                      <span>
                        <strong className="block text-slate-900 dark:text-white">
                          Carry-Forward Saldo Neraca ke Periode Berikutnya
                        </strong>
                        <span className="text-[11px] text-slate-500">
                          Menyalin saldo akhir Aset, Kewajiban, &amp; Ekuitas ke saldo awal bulan berikutnya pada t_acc_period_balance.
                        </span>
                      </span>
                    </label>
                  </div>
                </>
              ) : null}

              <div className="flex items-center justify-end gap-2 pt-3 border-t border-slate-200 dark:border-slate-800">
                <button
                  type="button"
                  onClick={() => setClosingTarget(null)}
                  className="rounded-xl border border-slate-300 dark:border-slate-700 px-4 py-2 text-xs font-bold"
                >
                  Batal
                </button>
                <button
                  type="button"
                  disabled={!rd?.is_ready || endbookMut.isPending}
                  onClick={() => endbookMut.mutate(closingTarget.period_id)}
                  className="inline-flex items-center gap-1.5 rounded-xl bg-rose-600 hover:bg-rose-700 disabled:opacity-50 text-white px-4 py-2 text-xs font-bold"
                >
                  <BookCheck className="h-4 w-4" />
                  {endbookMut.isPending ? 'Menutup Buku...' : 'Eksekusi Endbook & Kunci Periode'}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}