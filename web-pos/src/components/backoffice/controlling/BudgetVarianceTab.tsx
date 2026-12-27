import { useState, type FormEvent } from 'react';
import { useQuery } from '@tanstack/react-query';
import { CheckCircle2, Plus, Printer, Trash2 } from 'lucide-react';
import { APIError } from '../../../lib/api';
import { backofficeApi, type FinBudgetVarianceReport } from '../../../lib/backofficeApi';
import { formatCurrency } from '../../../lib/format';
import { useCurrentMenuAccess } from '../../common/MenuPermissionScope';

interface Props {
  onPrintVariance: (rep: FinBudgetVarianceReport) => void;
}

export function BudgetVarianceTab({ onPrintVariance }: Props) {
  const perms = useCurrentMenuAccess();
  const curYear = new Date().getFullYear();
  const [entityId, setEntityId] = useState(0);
  const [year, setYear] = useState(curYear);
  const [name, setName] = useState('');
  const [costCenter, setCostCenter] = useState('');
  const [lines, setLines] = useState<Array<{ account_id: number; annual_total: number }>>([{ account_id: 0, annual_total: 0 }]);
  const [selectedVariance, setSelectedVariance] = useState<FinBudgetVarianceReport | null>(null);
  const [feedback, setFeedback] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  const orgQ = useQuery({ queryKey: ['org-hier-ctrl'], queryFn: () => backofficeApi.orgHierarchy() });
  const entities = orgQ.data?.entities ?? [];
  const activeEnt = entityId || entities[0]?.entity_id || 0;

  const coaQ = useQuery({
    queryKey: ['coa-ctrl', activeEnt],
    queryFn: () => (activeEnt > 0 ? backofficeApi.listAccCOA({ entity_id: activeEnt }) : Promise.resolve({ items: [], count: 0 })),
    enabled: activeEnt > 0,
  });
  const listQ = useQuery({ queryKey: ['fin-budgets'], queryFn: () => backofficeApi.listFinBudgets({}) });

  const handleCreate = async (e: FormEvent) => {
    e.preventDefault();
    setFeedback(null);
    const valid = lines.filter((l) => l.account_id > 0 && l.annual_total > 0);
    if (valid.length === 0) {
      setFeedback({ type: 'err', text: 'Pilih minimal 1 akun COA dan nilai anggaran > 0.' });
      return;
    }
    try {
      const b = await backofficeApi.createFinBudget({
        entity_id: Number(activeEnt),
        fiscal_year: Number(year),
        budget_name: name.trim(),
        cost_center: costCenter.trim() || undefined,
        lines: valid,
      });
      setFeedback({ type: 'ok', text: `Anggaran ${b.budget_no} berhasil dibuat.` });
      setName('');
      void listQ.refetch();
    } catch (err) {
      setFeedback({ type: 'err', text: err instanceof APIError ? err.message : 'Gagal membuat anggaran.' });
    }
  };

  const handleApprove = async (id: number, status: 'APPROVED' | 'LOCKED') => {
    await backofficeApi.updateFinBudgetStatus(id, status);
    setFeedback({ type: 'ok', text: `Status anggaran diperbarui ke ${status}.` });
    void listQ.refetch();
  };

  const handleOpenVariance = async (id: number) => {
    const rep = await backofficeApi.getFinBudgetVariance(id);
    setSelectedVariance(rep);
  };

  const coaOptions = (coaQ.data?.items ?? []).filter((c) => !c.is_header);

  return (
    <div className="space-y-4">
      {feedback && (
        <div className={`rounded-xl px-4 py-2.5 text-xs font-semibold ${feedback.type === 'ok' ? 'bg-emerald-50 text-emerald-700 border border-emerald-200' : 'bg-rose-50 text-rose-700 border border-rose-200'}`}>
          {feedback.text}
        </div>
      )}

      {perms.canAdd && (
      <form onSubmit={handleCreate} className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 space-y-3 text-xs">
        <div className="font-bold uppercase tracking-wider text-slate-500">Buat Rencana Anggaran Tahunan (Budget)</div>
        <div className="grid grid-cols-1 md:grid-cols-4 gap-2">
          <select value={activeEnt} onChange={(e) => setEntityId(Number(e.target.value))} className="rounded border px-2 py-1.5 bg-white dark:bg-slate-950" required>
            <option value={0}>Pilih Entitas (PT)</option>
            {entities.map((en) => <option key={en.entity_id} value={en.entity_id}>{en.entity_name}</option>)}
          </select>
          <input type="number" value={year} onChange={(e) => setYear(Number(e.target.value))} className="rounded border px-2 py-1.5 bg-white dark:bg-slate-950" required />
          <input value={name} onChange={(e) => setName(e.target.value)} placeholder="Nama Anggaran (mis. OPEX 2026)" className="rounded border px-2 py-1.5 bg-white dark:bg-slate-950" required />
          <input value={costCenter} onChange={(e) => setCostCenter(e.target.value)} placeholder="Cost Center (opsional)" className="rounded border px-2 py-1.5 bg-white dark:bg-slate-950" />
        </div>
        <div className="space-y-2">
          {lines.map((l, idx) => (
            <div key={idx} className="flex gap-2">
              <select
                value={l.account_id}
                onChange={(e) => setLines((prev) => prev.map((x, i) => (i === idx ? { ...x, account_id: Number(e.target.value) } : x)))}
                className="flex-1 rounded border px-2 py-1.5 bg-white dark:bg-slate-950"
                required
              >
                <option value={0}>Pilih Akun COA</option>
                {coaOptions.map((c) => <option key={c.account_id} value={c.account_id}>{c.account_code} — {c.account_name}</option>)}
              </select>
              <input
                type="number"
                min="0"
                step="1000"
                value={l.annual_total}
                onChange={(e) => setLines((prev) => prev.map((x, i) => (i === idx ? { ...x, annual_total: Number(e.target.value) } : x)))}
                placeholder="Total/Tahun"
                className="w-40 rounded border px-2 py-1.5 bg-white dark:bg-slate-950"
                required
              />
              {lines.length > 1 && (
                <button type="button" onClick={() => setLines((prev) => prev.filter((_, i) => i !== idx))} className="rounded border px-2 text-rose-500"><Trash2 className="h-3.5 w-3.5" /></button>
              )}
            </div>
          ))}
        </div>
        <div className="flex justify-between">
          <button type="button" onClick={() => setLines((prev) => [...prev, { account_id: 0, annual_total: 0 }])} className="inline-flex items-center gap-1 rounded border px-2.5 py-1 font-semibold"><Plus className="h-3.5 w-3.5" /> Tambah Akun</button>
          <button type="submit" className="rounded-lg bg-indigo-600 px-4 py-1.5 font-bold text-white">Simpan Budget</button>
        </div>
      </form>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-x-auto">
          <div className="px-4 py-2.5 border-b text-xs font-bold">Daftar Anggaran</div>
          <table className="w-full text-xs">
            <thead className="bg-slate-50 dark:bg-slate-950 text-slate-500">
              <tr>
                <th className="px-3 py-2 text-left">No / Nama</th>
                <th className="px-3 py-2 text-right">Total</th>
                <th className="px-3 py-2 text-center">Status</th>
                <th className="px-3 py-2 text-right">Aksi</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
              {(listQ.data ?? []).map((b) => (
                <tr key={b.budget_id}>
                  <td className="px-3 py-2">
                    <button type="button" onClick={() => handleOpenVariance(b.budget_id)} className="font-mono font-bold text-indigo-600 hover:underline">{b.budget_no}</button>
                    <div className="text-[11px] text-slate-500">{b.budget_name} ({b.fiscal_year}) · {b.entity_name}</div>
                  </td>
                  <td className="px-3 py-2 text-right font-mono">{formatCurrency(b.total_budget)}</td>
                  <td className="px-3 py-2 text-center font-bold">{b.status}</td>
                  <td className="px-3 py-2 text-right space-x-1 whitespace-nowrap">
                    {b.status === 'DRAFT' && perms.canEdit && (
                      <button type="button" onClick={() => handleApprove(b.budget_id, 'APPROVED')} className="inline-flex items-center gap-1 rounded bg-emerald-600 px-2 py-0.5 text-[11px] font-bold text-white"><CheckCircle2 className="h-3 w-3" /> Approve</button>
                    )}
                    <button type="button" onClick={() => handleOpenVariance(b.budget_id)} className="rounded border px-2 py-0.5 text-[11px]">Variance</button>
                  </td>
                </tr>
              ))}
              {(listQ.data ?? []).length === 0 && (
                <tr><td colSpan={4} className="px-4 py-6 text-center text-slate-400">Belum ada anggaran tersimpan.</td></tr>
              )}
            </tbody>
          </table>
        </div>

        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 space-y-3">
          {selectedVariance ? (
            <>
              <div className="flex items-center justify-between gap-2">
                <div>
                  <div className="font-mono text-sm font-bold">{selectedVariance.budget_no} — Variance {selectedVariance.fiscal_year}</div>
                  <div className="text-[11px] text-slate-500">Total Realisasi: {formatCurrency(selectedVariance.total_actual)} / {formatCurrency(selectedVariance.total_budget)}</div>
                </div>
                <button type="button" onClick={() => onPrintVariance(selectedVariance)} className="inline-flex items-center gap-1 rounded border px-2.5 py-1 text-xs font-bold"><Printer className="h-3.5 w-3.5" /> Cetak</button>
              </div>
              <table className="w-full text-xs">
                <thead className="bg-slate-50 dark:bg-slate-950 text-slate-500">
                  <tr>
                    <th className="px-2 py-1.5 text-left">Akun</th>
                    <th className="px-2 py-1.5 text-right">Budget</th>
                    <th className="px-2 py-1.5 text-right">Actual</th>
                    <th className="px-2 py-1.5 text-right">Util</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                  {selectedVariance.rows.map((r) => (
                    <tr key={`${r.account_id}-${r.cost_center || ''}`}>
                      <td className="px-2 py-1.5"><div className="font-semibold">{r.account_code}</div><div className="text-[10px] text-slate-500">{r.account_name}</div></td>
                      <td className="px-2 py-1.5 text-right font-mono">{formatCurrency(r.budget_total)}</td>
                      <td className="px-2 py-1.5 text-right font-mono">{formatCurrency(r.actual_total)}</td>
                      <td className={`px-2 py-1.5 text-right font-bold ${r.over_budget ? 'text-rose-600' : 'text-emerald-600'}`}>{r.util_pct.toFixed(1)}%</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </>
          ) : (
            <div className="py-10 text-center text-xs text-slate-400">Klik tombol Variance pada daftar anggaran untuk melihat realisasi GL vs Budget.</div>
          )}
        </div>
      </div>
    </div>
  );
}
