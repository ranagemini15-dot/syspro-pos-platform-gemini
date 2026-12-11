import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { CalendarRange, Lock, Plus, Unlock } from 'lucide-react';
import { backofficeApi, type AccPeriod } from '../../../lib/backofficeApi';

export function AccountingPeriodsTab({ entityId }: { entityId: number }) {
  const qc = useQueryClient();
  const [fiscalYear, setFiscalYear] = useState(new Date().getFullYear());

  const periodsQ = useQuery({
    queryKey: ['acc-periods', entityId, fiscalYear],
    queryFn: () => backofficeApi.listAccPeriods({ entity_id: entityId || undefined, fiscal_year: fiscalYear }),
  });

  const ensureMut = useMutation({
    mutationFn: () => backofficeApi.ensureAccYearPeriods({ entity_id: entityId || undefined, fiscal_year: fiscalYear }),
    onSuccess: () => void qc.invalidateQueries({ queryKey: ['acc-periods'] }),
  });

  const statusMut = useMutation({
    mutationFn: (p: { periodId: number; status: 'OPEN' | 'SOFT_LOCKED' | 'CLOSED'; reason?: string }) =>
      backofficeApi.updateAccPeriodStatus(p.periodId, { status: p.status, reason: p.reason }),
    onSuccess: () => void qc.invalidateQueries({ queryKey: ['acc-periods'] }),
  });

  const handleToggle = (p: AccPeriod, nextStatus: 'OPEN' | 'SOFT_LOCKED' | 'CLOSED') => {
    let reason = '';
    if (nextStatus === 'OPEN') {
      const input = window.prompt('Masukkan alasan audit untuk membuka kembali periode ' + p.period_code + ':');
      if (input === null || !input.trim()) return;
      reason = input.trim();
    } else if (!window.confirm('Ubah status periode ' + p.period_code + ' menjadi ' + nextStatus + '?')) {
      return;
    }
    statusMut.mutate({ periodId: p.period_id, status: nextStatus, reason });
  };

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

      <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-x-auto">
        <table className="w-full text-xs">
          <thead className="bg-slate-50 dark:bg-slate-800/70 border-b border-slate-200 dark:border-slate-800">
            <tr>
              <th className="text-left px-4 py-3 font-bold">Periode</th>
              <th className="text-left px-3 py-3 font-bold">Rentang Tanggal</th>
              <th className="text-center px-3 py-3 font-bold">Status Lock</th>
              <th className="text-left px-3 py-3 font-bold">Ditutup / Dibuka Oleh</th>
              <th className="text-right px-4 py-3 font-bold">Kontrol</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
            {(periodsQ.data?.items ?? []).map((p) => (
              <tr key={p.period_id} className="hover:bg-slate-50/60 dark:hover:bg-slate-800/30">
                <td className="px-4 py-2.5 font-mono font-extrabold text-slate-900 dark:text-white">{p.period_code}</td>
                <td className="px-3 py-2.5 font-mono text-slate-600 dark:text-slate-300">{p.start_date} s/d {p.end_date}</td>
                <td className="px-3 py-2.5 text-center">
                  <span
                    className={
                      p.status === 'OPEN'
                        ? 'px-2.5 py-0.5 rounded-full text-[10px] font-extrabold bg-emerald-100 text-emerald-700 dark:bg-emerald-950 dark:text-emerald-300'
                        : p.status === 'SOFT_LOCKED'
                        ? 'px-2.5 py-0.5 rounded-full text-[10px] font-extrabold bg-amber-100 text-amber-700 dark:bg-amber-950 dark:text-amber-300'
                        : 'px-2.5 py-0.5 rounded-full text-[10px] font-extrabold bg-rose-100 text-rose-700 dark:bg-rose-950 dark:text-rose-300'
                    }
                  >
                    {p.status}
                  </span>
                </td>
                <td className="px-3 py-2.5 text-slate-500">
                  {p.closed_by ? 'Lock: ' + p.closed_by : '-'}
                  {p.reopened_by ? ' / Reopen: ' + p.reopened_by + ' (' + (p.reopen_reason || '-') + ')' : ''}
                </td>
                <td className="px-4 py-2.5 text-right space-x-1.5">
                  {p.status === 'OPEN' ? (
                    <>
                      <button
                        type="button"
                        onClick={() => handleToggle(p, 'SOFT_LOCKED')}
                        className="inline-flex items-center gap-1 rounded-lg bg-amber-100 hover:bg-amber-200 text-amber-800 px-2.5 py-1 text-[11px] font-bold"
                      >
                        <Lock className="h-3 w-3" /> Soft Lock
                      </button>
                      <button
                        type="button"
                        onClick={() => handleToggle(p, 'CLOSED')}
                        className="inline-flex items-center gap-1 rounded-lg bg-rose-100 hover:bg-rose-200 text-rose-800 px-2.5 py-1 text-[11px] font-bold"
                      >
                        <Lock className="h-3 w-3" /> Close
                      </button>
                    </>
                  ) : (
                    <button
                      type="button"
                      onClick={() => handleToggle(p, 'OPEN')}
                      className="inline-flex items-center gap-1 rounded-lg bg-emerald-100 hover:bg-emerald-200 text-emerald-800 px-2.5 py-1 text-[11px] font-bold"
                    >
                      <Unlock className="h-3 w-3" /> Reopen
                    </button>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}