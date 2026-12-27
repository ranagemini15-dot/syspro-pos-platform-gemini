import { useState, type FormEvent } from 'react';
import { useQuery } from '@tanstack/react-query';
import { APIError } from '../../../lib/api';
import { backofficeApi } from '../../../lib/backofficeApi';
import { formatCurrency } from '../../../lib/format';
import { CrudButton, EmptyState, FeedbackAlert, StatCard, StatCardGrid, StatusBadge } from '../../ui';
import { useCurrentMenuAccess } from '../../common/MenuPermissionScope';

export function ShopFloorOEETab() {
  const perms = useCurrentMenuAccess();
  const canInv = perms.hasPermission('can_manage_inventory');
  const [form, setForm] = useState({
    wo_id: 0, work_center_id: 0, shift_code: 'SHIFT-1', operator_name: '',
    planned_minutes: 480, run_minutes: 420, downtime_minutes: 60, downtime_reason: '',
    qty_good: 500, qty_defect: 10, defect_reason: '', ideal_rate_per_hour: 100,
  });
  const [feedback, setFeedback] = useState<{ tone: 'success' | 'error'; text: string } | null>(null);

  const woQ = useQuery({ queryKey: ['mfg-wos'], queryFn: backofficeApi.listWorkOrders });
  const wcQ = useQuery({ queryKey: ['mfg-wcs'], queryFn: backofficeApi.listWorkCenters });
  const logsQ = useQuery({ queryKey: ['mfg-oee-logs'], queryFn: backofficeApi.listShopFloorLogs });

  const logs = logsQ.data?.items ?? [];
  const avg = (k: 'oee_availability_pct' | 'oee_performance_pct' | 'oee_quality_pct' | 'oee_pct') =>
    logs.length ? (logs.reduce((s, l) => s + l[k], 0) / logs.length).toFixed(1) + '%' : '0.0%';

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setFeedback(null);
    try {
      const targetWO = form.wo_id || woQ.data?.items?.[0]?.wo_id || 0;
      const saved = await backofficeApi.recordShopFloorLog({
        ...form,
        wo_id: targetWO,
        work_center_id: form.work_center_id || undefined,
      });
      setFeedback({ tone: 'success', text: `LBRF tercatat — OEE ${saved.oee_pct}% (Biaya BTKL+BOP ${formatCurrency(saved.labor_bop_cost)}).` });
      void logsQ.refetch();
      void woQ.refetch();
    } catch (err) {
      setFeedback({ tone: 'error', text: err instanceof APIError ? err.message : 'Gagal mencatat laporan shop-floor.' });
    }
  };

  return (
    <div className="space-y-4 text-xs">
      <StatCardGrid cols={4}>
        <StatCard label="Avg Availability" value={avg('oee_availability_pct')} icon="clock" tone="sky" />
        <StatCard label="Avg Performance" value={avg('oee_performance_pct')} icon="fsn" tone="indigo" />
        <StatCard label="Avg Quality" value={avg('oee_quality_pct')} icon="success" tone="emerald" />
        <StatCard label="Overall OEE" value={avg('oee_pct')} icon="report" tone="violet" />
      </StatCardGrid>

      {feedback && <FeedbackAlert tone={feedback.tone} onDismiss={() => setFeedback(null)}>{feedback.text}</FeedbackAlert>}

      {canInv && perms.canAdd && (
      <form onSubmit={handleSubmit} className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 space-y-3 shadow-sm">
        <div className="font-bold text-sm">Input Laporan Operator Shop-Floor (`LBRF`) &amp; OEE</div>
        <div className="grid grid-cols-2 md:grid-cols-6 gap-2">
          <select value={form.wo_id} onChange={(e) => setForm({ ...form, wo_id: Number(e.target.value) })} className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2 py-2">
            {(woQ.data?.items ?? []).map((w) => <option key={w.wo_id} value={w.wo_id}>{w.wo_no}</option>)}
          </select>
          <select value={form.work_center_id} onChange={(e) => setForm({ ...form, work_center_id: Number(e.target.value) })} className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2 py-2">
            <option value={0}>Work Center</option>
            {(wcQ.data?.items ?? []).map((w) => <option key={w.work_center_id} value={w.work_center_id}>{w.wc_code}</option>)}
          </select>
          <input value={form.operator_name} onChange={(e) => setForm({ ...form, operator_name: e.target.value })} placeholder="Operator" className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2 py-2" />
          <input type="number" value={form.planned_minutes} onChange={(e) => setForm({ ...form, planned_minutes: Number(e.target.value) })} placeholder="Plan Min" className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2 py-2" />
          <input type="number" value={form.downtime_minutes} onChange={(e) => setForm({ ...form, downtime_minutes: Number(e.target.value), run_minutes: Math.max(form.planned_minutes - Number(e.target.value), 0) })} placeholder="Downtime Min" className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2 py-2" />
          <input value={form.downtime_reason} onChange={(e) => setForm({ ...form, downtime_reason: e.target.value })} placeholder="Alasan Downtime" className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2 py-2" />
          <input type="number" value={form.qty_good} onChange={(e) => setForm({ ...form, qty_good: Number(e.target.value) })} placeholder="Qty Good" className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2 py-2" />
          <input type="number" value={form.qty_defect} onChange={(e) => setForm({ ...form, qty_defect: Number(e.target.value) })} placeholder="Qty Reject" className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2 py-2" />
          <input type="number" value={form.ideal_rate_per_hour} onChange={(e) => setForm({ ...form, ideal_rate_per_hour: Number(e.target.value) })} placeholder="Target/Jam" className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2 py-2" />
          <CrudButton variant="primary" icon="save" type="submit" className="md:col-span-3">Simpan LBRF &amp; Hitung OEE</CrudButton>
        </div>
      </form>
      )}

      <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 shadow-sm">
        {logs.length === 0 ? (
          <EmptyState icon="fsn" title="Belum ada log produksi" description="Input hasil shift pertama di formulir atas." />
        ) : (
          <div className="overflow-x-auto rounded-xl border border-slate-200 dark:border-slate-800">
            <table className="w-full text-[11px]">
              <thead className="bg-slate-50 dark:bg-slate-800 text-left">
                <tr><th className="px-3 py-2">Tanggal / WO</th><th className="px-3 py-2">Operator / WC</th><th className="px-3 py-2 text-right">Good / Reject</th><th className="px-3 py-2 text-center">A / P / Q / OEE</th><th className="px-3 py-2 text-right">BTKL+BOP</th></tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {logs.map((l) => (
                  <tr key={l.log_id}>
                    <td className="px-3 py-2 font-mono font-bold">{l.wo_no}<div className="font-normal text-slate-500">{l.log_date} • {l.shift_code}</div></td>
                    <td className="px-3 py-2">{l.operator_name || '-'} ({l.wc_code || '-'})</td>
                    <td className="px-3 py-2 text-right font-mono">{l.qty_good} / {l.qty_defect}</td>
                    <td className="px-3 py-2 text-center"><StatusBadge tone={l.oee_pct >= 75 ? 'emerald' : l.oee_pct >= 55 ? 'amber' : 'rose'} label={`${l.oee_availability_pct}/${l.oee_performance_pct}/${l.oee_quality_pct} → ${l.oee_pct}%`} /></td>
                    <td className="px-3 py-2 text-right font-mono">{formatCurrency(l.labor_bop_cost)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}
