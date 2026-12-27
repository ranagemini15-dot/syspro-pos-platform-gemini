import { useState, type FormEvent } from 'react';
import { useQuery } from '@tanstack/react-query';
import { APIError } from '../../../lib/api';
import { backofficeApi } from '../../../lib/backofficeApi';
import { formatCurrency } from '../../../lib/format';
import { CrudButton, FeedbackAlert, StatCard, StatCardGrid, StatusBadge } from '../../ui';
import { useCurrentMenuAccess } from '../../common/MenuPermissionScope';

const STAGES = ['LEAD', 'EST_SQ', 'SO', 'WON', 'LOST'];

export function SalesPlanFunnelTab() {
  const perms = useCurrentMenuAccess();
  const [feedback, setFeedback] = useState<{ tone: 'success' | 'error'; text: string } | null>(null);
  const [leadForm, setLeadForm] = useState({ lead_title: '', customer_name: '', salesperson_name: '', est_value: 0, probability_pct: 30 });
  const [planForm, setPlanForm] = useState({ plan_year: new Date().getFullYear(), plan_month: new Date().getMonth() + 1, plan_name: '' });
  const [csvText, setCsvText] = useState('salesperson,channel,sku,qty,amount\nBudi,B2B,BK01,100,15000000');

  const funnelQ = useQuery({ queryKey: ['sls-funnel'], queryFn: backofficeApi.listFunnelLeads });
  const plansQ = useQuery({ queryKey: ['sls-plans'], queryFn: backofficeApi.listSalesPlans });
  const funnel = funnelQ.data;
  const leads = funnel?.items ?? [];
  const plans = plansQ.data?.items ?? [];

  const handleAddLead = async (e: FormEvent) => {
    e.preventDefault();
    setFeedback(null);
    try {
      await backofficeApi.createFunnelLead({ ...leadForm, est_value: Number(leadForm.est_value), probability_pct: Number(leadForm.probability_pct) });
      setLeadForm({ lead_title: '', customer_name: '', salesperson_name: '', est_value: 0, probability_pct: 30 });
      setFeedback({ tone: 'success', text: 'Lead funnel berhasil ditambahkan.' });
      void funnelQ.refetch();
    } catch (err) { setFeedback({ tone: 'error', text: err instanceof APIError ? err.message : 'Gagal menambah lead.' }); }
  };

  return (
    <div className="space-y-4 text-xs">
      {feedback && <FeedbackAlert tone={feedback.tone} onDismiss={() => setFeedback(null)}>{feedback.text}</FeedbackAlert>}

      <StatCardGrid cols={3}>
        <StatCard label="Total Pipeline Aktif" value={formatCurrency(funnel?.total_pipeline ?? 0)} icon="finance" tone="sky" />
        <StatCard label="Weighted Pipeline" value={formatCurrency(funnel?.weighted_value ?? 0)} icon="sparkles" tone="indigo" />
        <StatCard label="Win Rate" value={`${funnel?.win_rate_pct ?? 0}%`} icon="success" tone="emerald" />
      </StatCardGrid>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 shadow-sm space-y-3">
          <h3 className="font-bold text-sm">Sales Funnel Pipeline (LEAD → EST/SQ → SO → WON)</h3>
          {perms.canAdd && (
            <form onSubmit={handleAddLead} className="grid grid-cols-2 gap-2">
              <input required placeholder="Judul Peluang" value={leadForm.lead_title} onChange={(e) => setLeadForm({ ...leadForm, lead_title: e.target.value })} className="rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2 py-1.5" />
              <input required placeholder="Customer" value={leadForm.customer_name} onChange={(e) => setLeadForm({ ...leadForm, customer_name: e.target.value })} className="rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2 py-1.5" />
              <input type="number" min={0} placeholder="Est. Nilai" value={leadForm.est_value} onChange={(e) => setLeadForm({ ...leadForm, est_value: Number(e.target.value) })} className="rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2 py-1.5 font-mono" />
              <div className="flex gap-1">
                <input type="number" min={0} max={100} placeholder="Prob%" value={leadForm.probability_pct} onChange={(e) => setLeadForm({ ...leadForm, probability_pct: Number(e.target.value) })} className="w-20 rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2 py-1.5" />
                <CrudButton type="submit" variant="primary" size="xs" icon="add">Lead</CrudButton>
              </div>
            </form>
          )}
          <div className="space-y-1.5 max-h-64 overflow-y-auto">
            {leads.map((l) => (
              <div key={l.lead_id} className="rounded-lg border border-slate-200 dark:border-slate-800 p-2.5 flex items-center justify-between gap-2">
                <div><div className="font-semibold">{l.lead_title}</div><div className="text-[10px] text-slate-500">{l.customer_name} • {formatCurrency(l.est_value)} ({l.probability_pct}%)</div></div>
                <select disabled={!perms.canEdit} value={l.stage} onChange={async (e) => { await backofficeApi.updateFunnelStage(l.lead_id, e.target.value, l.probability_pct); void funnelQ.refetch(); }} className="rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2 py-1 text-[10px] font-bold disabled:opacity-60">
                  {STAGES.map((st) => <option key={st} value={st}>{st}</option>)}
                </select>
              </div>
            ))}
          </div>
        </div>

        <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 shadow-sm space-y-3">
          <h3 className="font-bold text-sm">Sales Plan &amp; Import CSV Target</h3>
          {perms.canAdd && (
            <form onSubmit={async (e: FormEvent) => {
              e.preventDefault();
              const plan = await backofficeApi.createSalesPlan({ ...planForm, plan_year: Number(planForm.plan_year), plan_month: Number(planForm.plan_month) });
              await backofficeApi.importSalesPlanCSV(plan.plan_id, csvText);
              setPlanForm({ ...planForm, plan_name: '' });
              setFeedback({ tone: 'success', text: `Sales plan "${plan.plan_name}" + target CSV tersimpan.` });
              void plansQ.refetch();
            }} className="space-y-2">
              <div className="grid grid-cols-3 gap-2">
                <input required placeholder="Nama Plan" value={planForm.plan_name} onChange={(e) => setPlanForm({ ...planForm, plan_name: e.target.value })} className="col-span-2 rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2 py-1.5" />
                <input type="number" min={1} max={12} value={planForm.plan_month} onChange={(e) => setPlanForm({ ...planForm, plan_month: Number(e.target.value) })} className="rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2 py-1.5" />
              </div>
              <textarea rows={3} value={csvText} onChange={(e) => setCsvText(e.target.value)} className="w-full rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2 py-1.5 font-mono text-[10px]" />
              <CrudButton type="submit" variant="primary" size="xs" icon="upload">Simpan Plan &amp; Impor CSV</CrudButton>
            </form>
          )}
          <div className="space-y-1.5">
            {plans.map((p) => (
              <div key={p.plan_id} className="flex justify-between rounded-lg border border-slate-200 dark:border-slate-800 px-2.5 py-1.5">
                <span className="font-semibold">{p.plan_name} ({p.plan_year}-{String(p.plan_month).padStart(2, '0')})</span>
                <StatusBadge status={p.status} label={formatCurrency(p.total_target)} tone="emerald" />
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}
