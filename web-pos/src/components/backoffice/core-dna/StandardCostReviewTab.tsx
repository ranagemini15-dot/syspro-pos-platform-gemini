import { useState, type FormEvent } from 'react';
import { useQuery } from '@tanstack/react-query';
import { APIError } from '../../../lib/api';
import { backofficeApi, type FinStdCostItem, type FinStdCostRun } from '../../../lib/backofficeApi';
import { formatCurrency } from '../../../lib/format';
import { CrudButton, EmptyState, FeedbackAlert, StatCard, StatCardGrid, StatusBadge } from '../../ui';
import { useCurrentMenuAccess } from '../../common/MenuPermissionScope';

interface Props {
  onPrintRun: (run: FinStdCostRun) => void;
}

export function StandardCostReviewTab({ onPrintRun }: Props) {
  const perms = useCurrentMenuAccess();
  const [selectedId, setSelectedId] = useState<number>(0);
  const [genForm, setGenForm] = useState({ run_name: '', lookback_days: 90, deviation_threshold_pct: 15 });
  const [generating, setGenerating] = useState(false);
  const [posting, setPosting] = useState(false);
  const [feedback, setFeedback] = useState<{ tone: 'success' | 'error'; text: string } | null>(null);
  const [overrideDraft, setOverrideDraft] = useState<Record<number, { cost: string; reason: string }>>({});

  const runsQ = useQuery({ queryKey: ['dna-std-cost-runs'], queryFn: () => backofficeApi.listStdCostRuns() });
  const detailQ = useQuery({
    queryKey: ['dna-std-cost-detail', selectedId],
    queryFn: () => backofficeApi.getStdCostRun(selectedId),
    enabled: selectedId > 0,
  });

  const handleGenerate = async (e: FormEvent) => {
    e.preventDefault();
    setGenerating(true);
    setFeedback(null);
    try {
      const created = await backofficeApi.generateStdCostRun({
        run_name: genForm.run_name || `Review HPP ${new Date().toISOString().slice(0, 7)}`,
        lookback_days: Number(genForm.lookback_days) || 90,
        deviation_threshold_pct: Number(genForm.deviation_threshold_pct) || 15,
      });
      setSelectedId(created.run_id);
      setGenForm({ ...genForm, run_name: '' });
      setFeedback({ tone: 'success', text: `Run ${created.run_no} selesai dibuat (${created.total_items} SKU, ${created.high_variance_items} deviasi tinggi).` });
      void runsQ.refetch();
    } catch (err) {
      setFeedback({ tone: 'error', text: err instanceof APIError ? err.message : 'Gagal membuat review biaya standar.' });
    } finally {
      setGenerating(false);
    }
  };

  const applyDecision = async (it: FinStdCostItem, decision: 'APPROVE_CALC' | 'KEEP_CURRENT' | 'MANUAL_OVERRIDE') => {
    if (!selectedId) return;
    setFeedback(null);
    try {
      const ov = overrideDraft[it.item_id];
      await backofficeApi.updateStdCostItemDecision(selectedId, it.item_id, {
        decision,
        final_cost: decision === 'MANUAL_OVERRIDE' ? Number(ov?.cost ?? it.calc_cost) : undefined,
        override_reason: decision === 'MANUAL_OVERRIDE' ? (ov?.reason ?? '') : undefined,
      });
      void detailQ.refetch();
      void runsQ.refetch();
    } catch (err) {
      setFeedback({ tone: 'error', text: err instanceof APIError ? err.message : 'Gagal memperbarui keputusan item.' });
    }
  };

  const handlePostRun = async () => {
    if (!selectedId) return;
    setPosting(true);
    setFeedback(null);
    try {
      const posted = await backofficeApi.postStdCostRun(selectedId);
      setFeedback({
        tone: 'success',
        text: `Standard Cost Run ${posted.run_no} diposting — HPP master diperbarui${posted.journal_id ? ` & Jurnal GL #${posted.journal_id} terbentuk.` : '.'}`,
      });
      void detailQ.refetch();
      void runsQ.refetch();
    } catch (err) {
      setFeedback({ tone: 'error', text: err instanceof APIError ? err.message : 'Gagal memposting run biaya standar.' });
    } finally {
      setPosting(false);
    }
  };

  const run = detailQ.data;
  const runs = runsQ.data?.items ?? [];

  return (
    <div className="space-y-4 text-xs">
      {feedback && <FeedbackAlert tone={feedback.tone} onDismiss={() => setFeedback(null)}>{feedback.text}</FeedbackAlert>}

      {perms.isAdmin && perms.canAdd && (
      <form onSubmit={handleGenerate} className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 flex flex-wrap items-end gap-3 shadow-sm">
        <div className="flex-1 min-w-[200px]">
          <label className="block text-[11px] font-bold text-slate-500 mb-1">Nama Review Biaya Standar</label>
          <input value={genForm.run_name} onChange={(e) => setGenForm({ ...genForm, run_name: e.target.value })} placeholder="mis. Evaluasi HPP Q4 2026" className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2" />
        </div>
        <div>
          <label className="block text-[11px] font-bold text-slate-500 mb-1">Lookback (Hari)</label>
          <input type="number" min={7} max={365} value={genForm.lookback_days} onChange={(e) => setGenForm({ ...genForm, lookback_days: Number(e.target.value) })} className="w-24 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2.5 py-2" />
        </div>
        <div>
          <label className="block text-[11px] font-bold text-slate-500 mb-1">Ambang Deviasi (%)</label>
          <input type="number" min={1} max={100} value={genForm.deviation_threshold_pct} onChange={(e) => setGenForm({ ...genForm, deviation_threshold_pct: Number(e.target.value) })} className="w-24 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2.5 py-2" />
        </div>
        <CrudButton variant="primary" icon="sparkles" loading={generating} loadingText="Menghitung..." type="submit">
          Generate Run Baru
        </CrudButton>
      </form>
      )}

      {run && (
        <StatCardGrid cols={4}>
          <StatCard label="Nomor Run" value={run.run_no} subtitle={run.status} icon="exportPdf" tone="indigo" />
          <StatCard label="Total SKU Direview" value={run.total_items} subtitle={`Lookback ${run.lookback_days} hari`} icon="product" tone="sky" />
          <StatCard label="Deviasi Tinggi" value={run.high_variance_items} subtitle={`≥ ${run.deviation_threshold_pct}%`} icon="warning" tone="amber" />
          <StatCard label="Dampak Revaluasi" value={formatCurrency(run.total_reval_impact)} subtitle={run.journal_id ? `Jurnal #${run.journal_id}` : 'Estimasi GL'} icon="finance" tone={run.total_reval_impact >= 0 ? 'emerald' : 'rose'} />
        </StatCardGrid>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
        <div className="lg:col-span-4 rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 space-y-2 shadow-sm">
          <div className="font-bold text-sm text-slate-900 dark:text-white mb-2">Riwayat Standard Cost Run</div>
          {runs.length === 0 ? (
            <EmptyState icon="report" title="Belum ada run" description="Klik Generate Run Baru untuk menghitung deviasi HPP." />
          ) : (
            runs.map((r) => (
              <button
                key={r.run_id}
                type="button"
                onClick={() => setSelectedId(r.run_id)}
                className={`w-full text-left rounded-xl border p-3 transition ${
                  selectedId === r.run_id ? 'border-indigo-500 bg-indigo-50/60 dark:bg-indigo-950/30' : 'border-slate-200 dark:border-slate-800 hover:border-indigo-300'
                }`}
              >
                <div className="flex items-center justify-between">
                  <span className="font-mono font-bold">{r.run_no}</span>
                  <StatusBadge status={r.status} />
                </div>
                <div className="font-semibold text-slate-700 dark:text-slate-200 mt-0.5">{r.run_name}</div>
                <div className="text-[11px] text-slate-500 mt-1">{r.total_items} item • {r.high_variance_items} high var • {formatCurrency(r.total_reval_impact)}</div>
              </button>
            ))
          )}
        </div>

        <div className="lg:col-span-8 rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 space-y-3 shadow-sm">
          {!run ? (
            <EmptyState icon="report" title="Pilih Run" description="Pilih salah satu Standard Cost Run di panel kiri untuk meninjau & menyetujui perubahan HPP." />
          ) : (
            <>
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="font-bold text-sm">{run.run_no} — {run.run_name}</div>
                <div className="flex gap-2">
                  <CrudButton variant="secondary" icon="print" size="xs" onClick={() => onPrintRun(run)}>Cetak</CrudButton>
                  {run.status !== 'POSTED' && run.status !== 'CANCELLED' && perms.isAdmin && perms.canEdit && (
                    <CrudButton variant="success" icon="check" size="xs" loading={posting} loadingText="Posting..." onClick={handlePostRun}>
                      Posting &amp; Update HPP
                    </CrudButton>
                  )}
                </div>
              </div>
              <div className="overflow-x-auto rounded-xl border border-slate-200 dark:border-slate-800 max-h-[460px]">
                <table className="w-full text-[11px]">
                  <thead className="bg-slate-50 dark:bg-slate-800 sticky top-0 text-left">
                    <tr>
                      <th className="px-2.5 py-2">SKU &amp; Sumber</th>
                      <th className="px-2.5 py-2 text-right">OH</th>
                      <th className="px-2.5 py-2 text-right">HPP Lama / Hitung</th>
                      <th className="px-2.5 py-2 text-right">Deviasi</th>
                      <th className="px-2.5 py-2">Keputusan</th>
                      <th className="px-2.5 py-2 text-right">Reval</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                    {(run.items ?? []).map((it) => (
                      <tr key={it.item_id}>
                        <td className="px-2.5 py-2">
                          <div className="font-mono font-bold">{it.kode_produk}</div>
                          <div className="text-slate-500 truncate max-w-[160px]">{it.nama_produk}</div>
                          <div className="text-[10px] text-slate-400">{it.source_note}</div>
                        </td>
                        <td className="px-2.5 py-2 text-right font-mono">{it.qty_on_hand}</td>
                        <td className="px-2.5 py-2 text-right font-mono">
                          <div>{formatCurrency(it.current_cost)}</div>
                          <div className="text-indigo-600 dark:text-indigo-300 font-bold">{formatCurrency(it.calc_cost)}</div>
                        </td>
                        <td className="px-2.5 py-2 text-right">
                          <div className="font-mono font-bold">{it.deviation_pct.toFixed(1)}%</div>
                          <StatusBadge tone={it.variance_flag === 'HIGH_VARIANCE' ? 'rose' : it.variance_flag === 'ZERO_HISTORY' ? 'neutral' : 'emerald'} label={it.variance_flag} />
                        </td>
                        <td className="px-2.5 py-2">
                          {run.status === 'POSTED' || !perms.isAdmin || !perms.canEdit ? (
                            <StatusBadge tone="indigo" label={it.decision} />
                          ) : (
                            <div className="space-y-1">
                              <select
                                value={it.decision}
                                onChange={(e) => {
                                  const dec = e.target.value as 'APPROVE_CALC' | 'KEEP_CURRENT' | 'MANUAL_OVERRIDE';
                                  if (dec !== 'MANUAL_OVERRIDE') void applyDecision(it, dec);
                                  else setOverrideDraft((p) => ({ ...p, [it.item_id]: { cost: String(it.final_cost), reason: it.override_reason ?? '' } }));
                                }}
                                className="rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-1.5 py-1 text-[10px]"
                              >
                                <option value="APPROVE_CALC">APPROVE_CALC</option>
                                <option value="KEEP_CURRENT">KEEP_CURRENT</option>
                                <option value="MANUAL_OVERRIDE">MANUAL_OVERRIDE</option>
                              </select>
                              {overrideDraft[it.item_id] && (
                                <div className="flex gap-1">
                                  <input type="number" value={overrideDraft[it.item_id].cost} onChange={(e) => setOverrideDraft((p) => ({ ...p, [it.item_id]: { ...p[it.item_id], cost: e.target.value } }))} className="w-20 rounded border px-1 py-0.5 text-[10px]" placeholder="HPP" />
                                  <input value={overrideDraft[it.item_id].reason} onChange={(e) => setOverrideDraft((p) => ({ ...p, [it.item_id]: { ...p[it.item_id], reason: e.target.value } }))} className="w-24 rounded border px-1 py-0.5 text-[10px]" placeholder="Alasan wajib" />
                                  <CrudButton variant="primary" size="xs" onClick={() => applyDecision(it, 'MANUAL_OVERRIDE')}>OK</CrudButton>
                                </div>
                              )}
                            </div>
                          )}
                        </td>
                        <td className={`px-2.5 py-2 text-right font-mono font-bold ${it.reval_impact > 0 ? 'text-emerald-600' : it.reval_impact < 0 ? 'text-rose-600' : 'text-slate-400'}`}>
                          {formatCurrency(it.reval_impact)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
