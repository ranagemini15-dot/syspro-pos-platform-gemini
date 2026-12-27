import { useState, type FormEvent } from 'react';
import { useQuery } from '@tanstack/react-query';
import { APIError } from '../../../lib/api';
import { backofficeApi, type SlsRoyaltyRun } from '../../../lib/backofficeApi';
import { formatCurrency } from '../../../lib/format';
import { CrudButton, FeedbackAlert, StatusBadge } from '../../ui';
import { useCurrentMenuAccess } from '../../common/MenuPermissionScope';

interface Props {
  onPrintRoyaltyRun: (run: SlsRoyaltyRun) => void;
}

export function RoyaltyIncentiveTab({ onPrintRoyaltyRun }: Props) {
  const perms = useCurrentMenuAccess();
  const [periodYM, setPeriodYM] = useState(new Date().toISOString().slice(0, 7));
  const [ruleForm, setRuleForm] = useState({ author_name: '', kode_produk: '', calc_basis: 'PCT_NET_SALES', rate_value: 10 });
  const [incForm, setIncForm] = useState({ salesperson_name: '', target_amount: 10000000, actual_amount: 12000000 });
  const [feedback, setFeedback] = useState<{ tone: 'success' | 'error'; text: string } | null>(null);

  const rulesQ = useQuery({ queryKey: ['ryl-rules'], queryFn: backofficeApi.listRoyaltyRules });
  const runsQ = useQuery({ queryKey: ['ryl-runs'], queryFn: backofficeApi.listRoyaltyRuns });
  const incRulesQ = useQuery({ queryKey: ['inc-rules'], queryFn: backofficeApi.listIncentiveRules });
  const incRunsQ = useQuery({ queryKey: ['inc-runs'], queryFn: backofficeApi.listIncentiveRuns });

  return (
    <div className="space-y-4 text-xs">
      {feedback && <FeedbackAlert tone={feedback.tone} onDismiss={() => setFeedback(null)}>{feedback.text}</FeedbackAlert>}

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 shadow-sm space-y-3">
          <div className="flex items-center justify-between gap-2">
            <h3 className="font-bold text-sm">Royalti Penulis / Mitra (RYL)</h3>
            <div className="flex gap-1.5">
              <input type="month" value={periodYM} onChange={(e) => setPeriodYM(e.target.value)} className="rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2 py-1 text-[11px]" />
              {perms.isAdmin && perms.canEdit && (
                <CrudButton variant="warningSoft" size="xs" icon="refresh" onClick={async () => {
                  const r = await backofficeApi.generateRoyaltyRun(periodYM);
                  setFeedback({ tone: 'success', text: `Run Royalti ${r.run_no}: total ${formatCurrency(r.total_royalty)}.` });
                  void runsQ.refetch();
                }}>Hitung</CrudButton>
              )}
            </div>
          </div>
          {perms.isAdmin && perms.canAdd && (
            <form onSubmit={async (e: FormEvent) => {
              e.preventDefault();
              try { await backofficeApi.upsertRoyaltyRule({ ...ruleForm, rate_value: Number(ruleForm.rate_value) }); setFeedback({ tone: 'success', text: 'Aturan royalti disimpan.' }); void rulesQ.refetch(); }
              catch (err) { setFeedback({ tone: 'error', text: err instanceof APIError ? err.message : 'Gagal.' }); }
            }} className="grid grid-cols-4 gap-1.5">
              <input required placeholder="Penulis" value={ruleForm.author_name} onChange={(e) => setRuleForm({ ...ruleForm, author_name: e.target.value })} className="rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2 py-1" />
              <input required placeholder="SKU" value={ruleForm.kode_produk} onChange={(e) => setRuleForm({ ...ruleForm, kode_produk: e.target.value })} className="rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2 py-1 font-mono" />
              <input type="number" step="0.1" value={ruleForm.rate_value} onChange={(e) => setRuleForm({ ...ruleForm, rate_value: Number(e.target.value) })} className="rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2 py-1" />
              <CrudButton type="submit" variant="primary" size="xs" icon="save">Rule</CrudButton>
            </form>
          )}
          <div className="flex flex-wrap gap-1">{(rulesQ.data?.items ?? []).map((r) => <StatusBadge key={r.rule_id} status={r.kode_produk} label={`${r.author_name} • ${r.kode_produk} (${r.rate_value}${r.calc_basis === 'PCT_NET_SALES' ? '%' : ''})`} tone="sky" />)}</div>
          <div className="space-y-1.5">
            {(runsQ.data?.items ?? []).map((run) => (
              <div key={run.run_id} className="flex items-center justify-between rounded-lg border border-slate-200 dark:border-slate-800 px-2.5 py-1.5">
                <div><span className="font-mono font-bold">{run.run_no}</span> • {run.period_ym} • {formatCurrency(run.total_royalty)}</div>
                <div className="flex gap-1">
                  {run.status === 'DRAFT' && perms.isAdmin && perms.canEdit && <CrudButton variant="success" size="xs" onClick={async () => { await backofficeApi.approveRoyaltyRun(run.run_id); void runsQ.refetch(); }}>Approve</CrudButton>}
                  <CrudButton variant="secondary" size="xs" icon="print" onClick={async () => onPrintRoyaltyRun(await backofficeApi.getRoyaltyRun(run.run_id))}>Slip</CrudButton>
                </div>
              </div>
            ))}
          </div>
        </div>

        <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 shadow-sm space-y-3">
          <h3 className="font-bold text-sm">Insentif Penjualan Bertingkat (INC)</h3>
          <div className="flex flex-wrap gap-1">{(incRulesQ.data?.items ?? []).map((r) => <StatusBadge key={r.inc_rule_id} status={r.rule_name} label={`${r.rule_name}: ${r.bonus_pct}%`} tone="indigo" />)}</div>
          {perms.isAdmin && perms.canEdit && (
            <form onSubmit={async (e: FormEvent) => {
              e.preventDefault();
              const res = await backofficeApi.generateIncentiveRun({ period_ym: periodYM, salesperson_name: incForm.salesperson_name, target_amount: Number(incForm.target_amount), actual_amount: Number(incForm.actual_amount) });
              setFeedback({ tone: 'success', text: `Insentif ${res.run_no}: capai ${res.achievement_pct}% → bonus ${formatCurrency(res.bonus_amount)}.` });
              void incRunsQ.refetch();
            }} className="grid grid-cols-4 gap-1.5">
              <input required placeholder="Salesperson" value={incForm.salesperson_name} onChange={(e) => setIncForm({ ...incForm, salesperson_name: e.target.value })} className="rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2 py-1" />
              <input type="number" placeholder="Target" value={incForm.target_amount} onChange={(e) => setIncForm({ ...incForm, target_amount: Number(e.target.value) })} className="rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2 py-1 font-mono" />
              <input type="number" placeholder="Aktual" value={incForm.actual_amount} onChange={(e) => setIncForm({ ...incForm, actual_amount: Number(e.target.value) })} className="rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2 py-1 font-mono" />
              <CrudButton type="submit" variant="primary" size="xs">Hitung</CrudButton>
            </form>
          )}
          <div className="space-y-1.5">
            {(incRunsQ.data?.items ?? []).map((ir) => (
              <div key={ir.inc_run_id} className="flex justify-between rounded-lg border border-slate-200 dark:border-slate-800 px-2.5 py-1.5">
                <span><span className="font-mono font-bold">{ir.run_no}</span> • {ir.salesperson_name} ({ir.achievement_pct}%)</span>
                <span className="font-mono font-bold text-emerald-600">{formatCurrency(ir.bonus_amount)}</span>
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}
