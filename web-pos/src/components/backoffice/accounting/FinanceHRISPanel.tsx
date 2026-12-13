import { useMemo, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { CheckCircle2, Printer, RefreshCw, Users, X } from 'lucide-react';
import {
  backofficeApi,
  type AccCOA,
  type FinHRISDeductionBatchRow,
  type FinPaymentAllocation,
} from '../../../lib/backofficeApi';
import { formatCurrency } from '../../../lib/format';
import { formatAppDate, getAppTodayIso } from '../../../lib/regional';
import { AppDateInput } from '../../ui/AppDateInput';

export function FinanceHRISPanel({
  entityId,
  branchId,
  outletId,
  coaList,
  onPrintAllocation,
}: {
  entityId: number;
  branchId: number | null;
  outletId: number | null;
  coaList: AccCOA[];
  onPrintAllocation: (doc: FinPaymentAllocation) => void;
}) {
  const qc = useQueryClient();
  const cashCOAs = useMemo(
    () => coaList.filter((a) => !a.is_header && a.is_active && a.is_cash_bank),
    [coaList],
  );

  const [settleTarget, setSettleTarget] = useState<FinHRISDeductionBatchRow | null>(null);
  const [payDate, setPayDate] = useState(() => getAppTodayIso());
  const [cashAccId, setCashAccId] = useState<number>(cashCOAs[0]?.account_id ?? 0);
  const [adminFee, setAdminFee] = useState(0);
  const [refNo, setRefNo] = useState('');
  const [desc, setDesc] = useState('');
  const [lastSettled, setLastSettled] = useState<FinPaymentAllocation | null>(null);
  const [errMsg, setErrMsg] = useState('');

  const batchesQ = useQuery({
    queryKey: ['fin-hris-batches', entityId],
    queryFn: () => backofficeApi.listFinHRISDeductionBatches(entityId || undefined),
  });

  const settleMut = useMutation({
    mutationFn: () =>
      backofficeApi.settleFinHRISDeductionBatch({
        entity_id: entityId || undefined,
        branch_id: branchId,
        outlet_id: outletId,
        batch_no: settleTarget?.batch_no,
        payment_date: payDate,
        cash_account_id: cashAccId,
        bank_admin_fee_base: Number(adminFee) || 0,
        reference_no: refNo.trim(),
        description: desc.trim(),
      }),
    onSuccess: (doc) => {
      setSettleTarget(null);
      setLastSettled(doc);
      setErrMsg('');
      void qc.invalidateQueries({ queryKey: ['fin-hris-batches'] });
      void qc.invalidateQueries({ queryKey: ['fin-allocations'] });
      void qc.invalidateQueries({ queryKey: ['acc-pending-cutoff'] });
      void qc.invalidateQueries({ queryKey: ['acc-journals'] });
    },
    onError: (e: Error) => setErrMsg(e.message),
  });

  const rows = batchesQ.data?.items ?? [];
  const totals = useMemo(
    () =>
      rows.reduce(
        (acc, r) => ({
          orig: acc.orig + r.original_amount,
          settled: acc.settled + r.settled_amount,
          rem: acc.rem + r.remaining_amount,
        }),
        { orig: 0, settled: 0, rem: 0 },
      ),
    [rows],
  );

  return (
    <div className="space-y-4">
      {lastSettled && (
        <div className="rounded-xl border border-emerald-200 bg-emerald-50 dark:border-emerald-900/60 dark:bg-emerald-950/30 px-4 py-3 text-xs text-emerald-800 dark:text-emerald-200 flex flex-wrap items-center justify-between gap-2">
          <span className="font-bold">
            Pelunasan HRIS {lastSettled.allocation_no} ({lastSettled.journal_no || 'POSTED'}) berhasil dicatat sebesar{' '}
            {formatCurrency(lastSettled.net_cash_base)}.
          </span>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => onPrintAllocation(lastSettled)}
              className="inline-flex items-center gap-1 rounded-lg bg-emerald-600 text-white px-2.5 py-1 text-[11px] font-bold"
            >
              <Printer className="h-3 w-3" /> Cetak Bukti
            </button>
            <button type="button" onClick={() => setLastSettled(null)}>
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
        </div>
      )}

      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
        <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-3.5">
          <div className="text-[10px] font-extrabold uppercase text-slate-500">Total Deduksi Gaji (1202.01)</div>
          <div className="mt-1 text-base font-black font-mono tabular-nums text-slate-900 dark:text-white">
            {formatCurrency(totals.orig)}
          </div>
        </div>
        <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-3.5">
          <div className="text-[10px] font-extrabold uppercase text-slate-500">Sudah Dilunasi HRD</div>
          <div className="mt-1 text-base font-black font-mono tabular-nums text-emerald-700 dark:text-emerald-400">
            {formatCurrency(totals.settled)}
          </div>
        </div>
        <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-3.5">
          <div className="text-[10px] font-extrabold uppercase text-slate-500">Saldo Piutang Terbuka (1202.01)</div>
          <div className="mt-1 text-base font-black font-mono tabular-nums text-rose-600 dark:text-rose-400">
            {formatCurrency(totals.rem)}
          </div>
        </div>
      </div>

      <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-hidden">
        <div className="px-4 py-3 border-b border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/50 flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Users className="h-4 w-4 text-indigo-600" />
            <div>
              <h3 className="text-xs font-extrabold text-slate-900 dark:text-white">
                Rekonsiliasi &amp; Pelunasan Batch Potong Gaji HRIS (Akun 1202.01)
              </h3>
              <p className="text-[11px] text-slate-500">
                Tersinkronisasi dengan batch deduksi payroll (DED-...). Klik Lunasi Batch saat dana masuk dari HRD.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => void batchesQ.refetch()}
            className="inline-flex items-center gap-1 rounded-xl border border-slate-300 dark:border-slate-700 px-2.5 py-1.5 text-xs font-bold"
          >
            <RefreshCw className="h-3.5 w-3.5" /> Refresh
          </button>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs border-collapse">
            <thead className="bg-slate-50 dark:bg-slate-950 text-[10px] uppercase text-slate-500 border-b border-slate-200 dark:border-slate-800">
              <tr>
                <th className="py-2.5 px-4">Batch HRIS</th>
                <th className="py-2.5 px-3">Rentang Faktur</th>
                <th className="py-2.5 px-3 text-center">Faktur / Karyawan</th>
                <th className="py-2.5 px-3 text-right">Total Awal</th>
                <th className="py-2.5 px-3 text-right">Sudah Lunas</th>
                <th className="py-2.5 px-3 text-right">Sisa Terbuka</th>
                <th className="py-2.5 px-3 text-center">Status</th>
                <th className="py-2.5 px-4 text-right">Aksi</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
              {rows.length === 0 ? (
                <tr>
                  <td colSpan={8} className="py-8 text-center text-slate-400">
                    Belum ada Open Item Piutang Deduksi Gaji Karyawan (1202.01) pada entitas ini.
                  </td>
                </tr>
              ) : (
                rows.map((r) => (
                  <tr key={r.batch_no} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40">
                    <td className="py-2 px-4 font-mono font-extrabold text-indigo-700 dark:text-indigo-400">
                      {r.batch_no}
                    </td>
                    <td className="py-2 px-3 font-mono text-[11px]">
                      {formatAppDate(r.first_doc_date)} s/d {formatAppDate(r.last_doc_date)}
                    </td>
                    <td className="py-2 px-3 text-center font-mono">
                      {r.item_count} dok ({r.open_count} open) · {r.employee_count} org
                    </td>
                    <td className="py-2 px-3 text-right font-mono tabular-nums">{formatCurrency(r.original_amount)}</td>
                    <td className="py-2 px-3 text-right font-mono tabular-nums text-emerald-700 dark:text-emerald-400">
                      {formatCurrency(r.settled_amount)}
                    </td>
                    <td className="py-2 px-3 text-right font-mono font-extrabold tabular-nums text-rose-600 dark:text-rose-400">
                      {formatCurrency(r.remaining_amount)}
                    </td>
                    <td className="py-2 px-3 text-center">
                      <span
                        className={`px-2 py-0.5 rounded text-[10px] font-bold ${
                          r.batch_status === 'SETTLED'
                            ? 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300'
                            : r.batch_status === 'PARTIAL'
                              ? 'bg-amber-100 text-amber-800 dark:bg-amber-950/60 dark:text-amber-300'
                              : 'bg-rose-100 text-rose-800 dark:bg-rose-950/60 dark:text-rose-300'
                        }`}
                      >
                        {r.batch_status}
                      </span>
                    </td>
                    <td className="py-2 px-4 text-right">
                      {r.remaining_amount > 0.01 ? (
                        <button
                          type="button"
                          onClick={() => {
                            setSettleTarget(r);
                            setCashAccId(cashCOAs[0]?.account_id ?? 0);
                            setPayDate(getAppTodayIso());
                            setAdminFee(0);
                            setRefNo('');
                            setDesc(`Pelunasan Potong Gaji HRIS ${r.batch_no}`);
                            setErrMsg('');
                          }}
                          className="inline-flex items-center gap-1 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white px-2.5 py-1 text-[11px] font-bold"
                        >
                          <CheckCircle2 className="h-3 w-3" /> Lunasi Batch
                        </button>
                      ) : (
                        <span className="text-[10px] text-slate-400">Lunas</span>
                      )}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      {settleTarget && (
        <div className="fixed inset-0 z-50 bg-slate-950/75 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="w-full max-w-md rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-2xl overflow-hidden">
            <div className="flex items-center justify-between px-5 py-3.5 bg-slate-900 text-white">
              <h3 className="text-sm font-extrabold">Lunasi Batch HRIS {settleTarget.batch_no}</h3>
              <button type="button" onClick={() => setSettleTarget(null)}>
                <X className="h-4 w-4" />
              </button>
            </div>
            <div className="p-5 space-y-3 text-xs">
              {errMsg && (
                <div className="rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-rose-700 font-semibold">
                  {errMsg}
                </div>
              )}
              <div className="rounded-xl bg-indigo-50 dark:bg-indigo-950/40 p-3 font-bold text-indigo-900 dark:text-indigo-200">
                Sisa Piutang 1202.01: {formatCurrency(settleTarget.remaining_amount)} ({settleTarget.open_count} faktur)
              </div>
              <label className="block space-y-1">
                <span className="font-bold">Tanggal Dana Masuk</span>
                <AppDateInput
                  value={payDate}
                  onChange={setPayDate}
                  className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 text-xs"
                />
              </label>
              <label className="block space-y-1">
                <span className="font-bold">Rekening Bank Penerima *</span>
                <select
                  value={cashAccId}
                  onChange={(e) => setCashAccId(Number(e.target.value))}
                  className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 font-semibold"
                >
                  <option value={0}>-- Pilih Akun Bank --</option>
                  {cashCOAs.map((a) => (
                    <option key={a.account_id} value={a.account_id}>
                      {a.account_code} — {a.account_name}
                    </option>
                  ))}
                </select>
              </label>
              <div className="grid grid-cols-2 gap-3">
                <label className="space-y-1">
                  <span className="font-bold">Admin Bank (IDR)</span>
                  <input
                    type="number"
                    min={0}
                    value={adminFee || ''}
                    onChange={(e) => setAdminFee(Number(e.target.value) || 0)}
                    className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 font-mono text-right"
                  />
                </label>
                <label className="space-y-1">
                  <span className="font-bold">No. Ref Transfer HRD</span>
                  <input
                    value={refNo}
                    onChange={(e) => setRefNo(e.target.value)}
                    placeholder="Opsional"
                    className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 font-mono"
                  />
                </label>
              </div>
              <label className="block space-y-1">
                <span className="font-bold">Keterangan</span>
                <input
                  value={desc}
                  onChange={(e) => setDesc(e.target.value)}
                  className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2"
                />
              </label>
              <div className="flex justify-end gap-2 pt-2 border-t border-slate-200 dark:border-slate-800">
                <button type="button" onClick={() => setSettleTarget(null)} className="rounded-xl border border-slate-300 dark:border-slate-700 px-4 py-2 font-bold">
                  Batal
                </button>
                <button
                  type="button"
                  disabled={settleMut.isPending || cashAccId <= 0}
                  onClick={() => settleMut.mutate()}
                  className="rounded-xl bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 text-white px-4 py-2 font-bold"
                >
                  {settleMut.isPending ? 'Memproses...' : 'Konfirmasi Pelunasan 1202.01'}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}