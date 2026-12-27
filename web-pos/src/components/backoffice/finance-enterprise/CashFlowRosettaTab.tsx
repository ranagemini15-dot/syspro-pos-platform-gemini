import { useState, type FormEvent } from 'react';
import { useQuery } from '@tanstack/react-query';
import { APIError } from '../../../lib/api';
import {
  backofficeApi,
  type FinCashFlowReport,
  type FinRosettaReport,
} from '../../../lib/backofficeApi';
import { formatCurrency } from '../../../lib/format';
import { CrudButton, FeedbackAlert, StatusBadge } from '../../ui';
import { useCurrentMenuAccess } from '../../common/MenuPermissionScope';

interface Props {
  onPrintCashFlow: (rep: FinCashFlowReport) => void;
  onPrintRosetta: (rep: FinRosettaReport) => void;
}

export function CashFlowRosettaTab({ onPrintCashFlow, onPrintRosetta }: Props) {
  const perms = useCurrentMenuAccess();
  const now = new Date();
  const [year, setYear] = useState(now.getFullYear());
  const [month, setMonth] = useState(0);
  const [method, setMethod] = useState('DIRECT');
  const [feedback, setFeedback] = useState<{ tone: 'success' | 'error'; text: string } | null>(null);
  const [ruleForm, setRuleForm] = useState({ section: 'OPERATING', line_label: '', account_prefix: '', sign_factor: 1 });

  const cfQ = useQuery({
    queryKey: ['fin-cf-report', year, month, method],
    queryFn: () => backofficeApi.getCashFlowReport({ year, month, method }),
  });
  const rulesQ = useQuery({
    queryKey: ['fin-cf-rules', method],
    queryFn: () => backofficeApi.listCFRules(method),
  });
  const rosQ = useQuery({
    queryKey: ['fin-rosetta-report', year, month],
    queryFn: () => backofficeApi.getRosettaReport({ year, month }),
  });
  const rosGroupsQ = useQuery({ queryKey: ['fin-rosetta-groups'], queryFn: backofficeApi.listRosettaGroups });

  const cf = cfQ.data;
  const ros = rosQ.data;

  const handleAddRule = async (e: FormEvent) => {
    e.preventDefault();
    setFeedback(null);
    try {
      await backofficeApi.upsertCFRule({
        method,
        section: ruleForm.section,
        line_label: ruleForm.line_label,
        account_prefix: ruleForm.account_prefix,
        sign_factor: Number(ruleForm.sign_factor),
        seq: ((rulesQ.data?.items?.length ?? 0) + 1) * 10,
      });
      setRuleForm({ section: 'OPERATING', line_label: '', account_prefix: '', sign_factor: 1 });
      setFeedback({ tone: 'success', text: 'Rule Arus Kas berhasil ditambahkan.' });
      void rulesQ.refetch();
      void cfQ.refetch();
    } catch (err) {
      setFeedback({ tone: 'error', text: err instanceof APIError ? err.message : 'Gagal menambah rule arus kas.' });
    }
  };

  return (
    <div className="space-y-4 text-xs">
      {feedback && <FeedbackAlert tone={feedback.tone} onDismiss={() => setFeedback(null)}>{feedback.text}</FeedbackAlert>}

      <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 shadow-sm flex flex-wrap items-center justify-between gap-2">
        <div className="font-bold text-sm">Laporan Arus Kas &amp; Rosetta Custom Financial Statement</div>
        <div className="flex flex-wrap items-center gap-2">
          <input type="number" value={year} onChange={(e) => setYear(Number(e.target.value))} className="w-20 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2 py-1 text-xs font-mono" />
          <select value={month} onChange={(e) => setMonth(Number(e.target.value))} className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2 py-1 text-xs">
            <option value={0}>Setahun Penuh</option>
            {Array.from({ length: 12 }, (_, i) => i + 1).map((m) => <option key={m} value={m}>Bulan {m}</option>)}
          </select>
          <select value={method} onChange={(e) => setMethod(e.target.value)} className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2 py-1 text-xs">
            <option value="DIRECT">Direct</option>
            <option value="INDIRECT">Indirect</option>
          </select>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 shadow-sm space-y-3">
          <div className="flex items-center justify-between">
            <h3 className="font-bold text-xs">Arus Kas ({method})</h3>
            {cf && <CrudButton variant="secondary" size="xs" icon="print" onClick={() => onPrintCashFlow(cf)}>Cetak A4</CrudButton>}
          </div>
          {cf && (
            <div className="overflow-x-auto rounded-lg border border-slate-200 dark:border-slate-800">
              <table className="w-full text-[11px]">
                <thead className="bg-slate-50 dark:bg-slate-800 text-left"><tr><th className="px-2.5 py-1.5">Pos</th><th className="px-2.5 py-1.5">Aktivitas</th><th className="px-2.5 py-1.5 text-right">Nominal</th></tr></thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                  {cf.lines.map((l, idx) => (
                    <tr key={idx}>
                      <td className="px-2.5 py-1.5">{l.line_label} <span className="font-mono text-[10px] text-slate-400">({l.account_prefix}*)</span></td>
                      <td className="px-2.5 py-1.5"><StatusBadge status={l.section} label={l.section} tone="sky" /></td>
                      <td className="px-2.5 py-1.5 text-right font-mono">{formatCurrency(l.amount)}</td>
                    </tr>
                  ))}
                  <tr className="bg-slate-50 dark:bg-slate-800 font-bold">
                    <td colSpan={2} className="px-2.5 py-2">Kenaikan / (Penurunan) Kas Bersih</td>
                    <td className="px-2.5 py-2 text-right font-mono">{formatCurrency(cf.net_cash_change)}</td>
                  </tr>
                </tbody>
              </table>
            </div>
          )}
          {perms.isAdmin && perms.canAdd && (
          <form onSubmit={handleAddRule} className="grid grid-cols-5 gap-1.5 pt-2 border-t border-slate-100 dark:border-slate-800">
            <select value={ruleForm.section} onChange={(e) => setRuleForm({ ...ruleForm, section: e.target.value })} className="rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-1.5 py-1 text-[10px]">
              <option value="OPERATING">OP</option><option value="INVESTING">INV</option><option value="FINANCING">FIN</option>
            </select>
            <input required value={ruleForm.line_label} onChange={(e) => setRuleForm({ ...ruleForm, line_label: e.target.value })} placeholder="Label Pos" className="col-span-2 rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2 py-1 text-[10px]" />
            <input required value={ruleForm.account_prefix} onChange={(e) => setRuleForm({ ...ruleForm, account_prefix: e.target.value })} placeholder="Prefix" className="rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2 py-1 text-[10px] font-mono" />
            <CrudButton type="submit" variant="primary" size="xs" icon="add">Rule</CrudButton>
          </form>
          )}
        </div>

        <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 shadow-sm space-y-3">
          <div className="flex items-center justify-between">
            <h3 className="font-bold text-xs">Rosetta Statement Mapper ({rosGroupsQ.data?.items?.length ?? 0} Grup)</h3>
            {ros && <CrudButton variant="secondary" size="xs" icon="print" onClick={() => onPrintRosetta(ros)}>Cetak A4</CrudButton>}
          </div>
          {ros && (
            <div className="overflow-x-auto rounded-lg border border-slate-200 dark:border-slate-800">
              <table className="w-full text-[11px]">
                <thead className="bg-slate-50 dark:bg-slate-800 text-left"><tr><th className="px-2.5 py-1.5">Grup</th><th className="px-2.5 py-1.5">Tipe</th><th className="px-2.5 py-1.5 text-right">Nilai</th></tr></thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                  {ros.rows.map((r) => (
                    <tr key={r.group_code}>
                      <td className="px-2.5 py-1.5"><span className="font-mono font-bold mr-1.5">{r.group_code}</span>{r.group_name}</td>
                      <td className="px-2.5 py-1.5"><StatusBadge status={r.statement_type} label={r.statement_type} tone="indigo" /></td>
                      <td className="px-2.5 py-1.5 text-right font-mono">{formatCurrency(r.amount)}</td>
                    </tr>
                  ))}
                  <tr className="bg-slate-50 dark:bg-slate-800 font-bold">
                    <td colSpan={2} className="px-2.5 py-2">Total Bersih Rosetta</td>
                    <td className="px-2.5 py-2 text-right font-mono">{formatCurrency(ros.grand_total)}</td>
                  </tr>
                </tbody>
              </table>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
