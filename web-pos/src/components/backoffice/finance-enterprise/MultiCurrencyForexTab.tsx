import { useState, type FormEvent } from 'react';
import { useQuery } from '@tanstack/react-query';
import { APIError } from '../../../lib/api';
import { backofficeApi } from '../../../lib/backofficeApi';
import { formatCurrency } from '../../../lib/format';
import { CrudButton, FeedbackAlert, StatusBadge } from '../../ui';
import { useCurrentMenuAccess } from '../../common/MenuPermissionScope';

export function MultiCurrencyForexTab() {
  const perms = useCurrentMenuAccess();
  const [feedback, setFeedback] = useState<{ tone: 'success' | 'error'; text: string } | null>(null);
  const [rateForm, setRateForm] = useState({ currency_code: 'USD', effective_date: new Date().toISOString().slice(0, 10), rate_to_base: 16000 });
  const [revalForm, setRevalForm] = useState({ period_ym: new Date().toISOString().slice(0, 7), currency_code: 'USD', foreign_balance: 1000, book_rate: 15800, closing_rate: 16000, notes: '' });

  const curQ = useQuery({ queryKey: ['fin-currencies'], queryFn: backofficeApi.listCurrencies });
  const ratesQ = useQuery({ queryKey: ['fin-rates'], queryFn: () => backofficeApi.listExchangeRates() });
  const revalsQ = useQuery({ queryKey: ['fin-revals'], queryFn: backofficeApi.listForexRevals });

  const currencies = curQ.data?.items ?? [];
  const rates = ratesQ.data?.items ?? [];
  const revals = revalsQ.data?.items ?? [];

  const handleSaveRate = async (e: FormEvent) => {
    e.preventDefault();
    setFeedback(null);
    try {
      await backofficeApi.upsertExchangeRate({ ...rateForm, rate_to_base: Number(rateForm.rate_to_base) });
      setFeedback({ tone: 'success', text: `Kurs ${rateForm.currency_code} per ${rateForm.effective_date} disimpan.` });
      void ratesQ.refetch();
    } catch (err) {
      setFeedback({ tone: 'error', text: err instanceof APIError ? err.message : 'Gagal menyimpan kurs.' });
    }
  };

  const handleReval = async (e: FormEvent) => {
    e.preventDefault();
    setFeedback(null);
    try {
      const res = await backofficeApi.runForexRevaluation({
        ...revalForm,
        foreign_balance: Number(revalForm.foreign_balance),
        book_rate: Number(revalForm.book_rate),
        closing_rate: Number(revalForm.closing_rate),
      });
      setFeedback({ tone: 'success', text: `Revaluasi ${res.reval_no} diposting (Gain/Loss: ${formatCurrency(res.gain_loss_amount)}).` });
      void revalsQ.refetch();
    } catch (err) {
      setFeedback({ tone: 'error', text: err instanceof APIError ? err.message : 'Gagal memproses revaluasi kurs.' });
    }
  };

  const previewGL = (Number(revalForm.foreign_balance) || 0) * ((Number(revalForm.closing_rate) || 0) - (Number(revalForm.book_rate) || 0));

  return (
    <div className="space-y-4 text-xs">
      {feedback && <FeedbackAlert tone={feedback.tone} onDismiss={() => setFeedback(null)}>{feedback.text}</FeedbackAlert>}

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 shadow-sm space-y-3">
          <h2 className="font-bold text-sm">Master Mata Uang &amp; Kurs Efektif</h2>
          <div className="flex flex-wrap gap-2">
            {currencies.map((c) => (
              <div key={c.currency_id} className="rounded-xl border border-slate-200 dark:border-slate-800 px-3 py-1.5 flex items-center gap-2">
                <span className="font-mono font-bold">{c.currency_code}</span>
                <span className="text-slate-500">{c.symbol}</span>
                {c.is_base && <StatusBadge status="BASE" label="BASE" tone="indigo" />}
              </div>
            ))}
          </div>
          {perms.isAdmin && perms.canAdd && (
          <form onSubmit={handleSaveRate} className="grid grid-cols-4 gap-2 pt-2 border-t border-slate-100 dark:border-slate-800">
            <select value={rateForm.currency_code} onChange={(e) => setRateForm({ ...rateForm, currency_code: e.target.value })} className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2 py-1.5">
              {currencies.filter((c) => !c.is_base).map((c) => <option key={c.currency_code} value={c.currency_code}>{c.currency_code}</option>)}
            </select>
            <input type="date" value={rateForm.effective_date} onChange={(e) => setRateForm({ ...rateForm, effective_date: e.target.value })} className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2 py-1.5" />
            <input type="number" step="0.01" min={0.01} value={rateForm.rate_to_base} onChange={(e) => setRateForm({ ...rateForm, rate_to_base: Number(e.target.value) })} className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2 py-1.5 font-mono" />
            <CrudButton type="submit" variant="primary" size="xs" icon="save">Simpan Kurs</CrudButton>
          </form>
          )}
          <div className="max-h-52 overflow-y-auto rounded-lg border border-slate-200 dark:border-slate-800">
            <table className="w-full text-[11px]">
              <thead className="bg-slate-50 dark:bg-slate-800 text-left"><tr><th className="px-2.5 py-1.5">Valas</th><th className="px-2.5 py-1.5">Efektif</th><th className="px-2.5 py-1.5 text-right">Kurs ke IDR</th></tr></thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {rates.map((r) => <tr key={r.rate_id}><td className="px-2.5 py-1.5 font-mono font-bold">{r.currency_code}</td><td className="px-2.5 py-1.5 font-mono">{r.effective_date}</td><td className="px-2.5 py-1.5 text-right font-mono">{formatCurrency(r.rate_to_base)}</td></tr>)}
              </tbody>
            </table>
          </div>
        </div>

        <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 shadow-sm space-y-3">
          <h2 className="font-bold text-sm">Forex Revaluation Akhir Periode (FXR)</h2>
          <form onSubmit={handleReval} className="space-y-2.5">
            <div className="grid grid-cols-3 gap-2">
              <div><label className="text-[10px] font-semibold">Periode</label><input type="month" value={revalForm.period_ym} onChange={(e) => setRevalForm({ ...revalForm, period_ym: e.target.value })} className="mt-1 w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2 py-1.5" /></div>
              <div><label className="text-[10px] font-semibold">Valas</label><select value={revalForm.currency_code} onChange={(e) => setRevalForm({ ...revalForm, currency_code: e.target.value })} className="mt-1 w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2 py-1.5">{currencies.filter((c) => !c.is_base).map((c) => <option key={c.currency_code} value={c.currency_code}>{c.currency_code}</option>)}</select></div>
              <div><label className="text-[10px] font-semibold">Saldo Valas</label><input type="number" step="0.01" value={revalForm.foreign_balance} onChange={(e) => setRevalForm({ ...revalForm, foreign_balance: Number(e.target.value) })} className="mt-1 w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2 py-1.5 font-mono" /></div>
            </div>
            <div className="grid grid-cols-2 gap-2">
              <div><label className="text-[10px] font-semibold">Book Rate</label><input type="number" step="0.01" value={revalForm.book_rate} onChange={(e) => setRevalForm({ ...revalForm, book_rate: Number(e.target.value) })} className="mt-1 w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2 py-1.5 font-mono" /></div>
              <div><label className="text-[10px] font-semibold">Closing Rate</label><input type="number" step="0.01" value={revalForm.closing_rate} onChange={(e) => setRevalForm({ ...revalForm, closing_rate: Number(e.target.value) })} className="mt-1 w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2 py-1.5 font-mono" /></div>
            </div>
            <div className="rounded-lg bg-slate-50 dark:bg-slate-950 px-3 py-2 flex items-center justify-between">
              <span className="text-slate-500">Estimasi Unrealized Gain / Loss:</span>
              <span className={`font-mono font-bold ${previewGL >= 0 ? 'text-emerald-600' : 'text-rose-600'}`}>{formatCurrency(previewGL)}</span>
            </div>
            {perms.isAdmin && perms.canEdit && <CrudButton type="submit" variant="primary" icon="refresh">Post Revaluasi Kurs</CrudButton>}
          </form>
          <div className="max-h-40 overflow-y-auto rounded-lg border border-slate-200 dark:border-slate-800">
            <table className="w-full text-[11px]">
              <thead className="bg-slate-50 dark:bg-slate-800 text-left"><tr><th className="px-2.5 py-1.5">No.</th><th className="px-2.5 py-1.5">Valas/Periode</th><th className="px-2.5 py-1.5 text-right">Gain/Loss</th></tr></thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {revals.map((fv) => <tr key={fv.reval_id}><td className="px-2.5 py-1.5 font-mono font-bold">{fv.reval_no}</td><td className="px-2.5 py-1.5 font-mono">{fv.currency_code} • {fv.period_ym}</td><td className={`px-2.5 py-1.5 text-right font-mono font-bold ${fv.gain_loss_amount >= 0 ? 'text-emerald-600' : 'text-rose-600'}`}>{formatCurrency(fv.gain_loss_amount)}</td></tr>)}
              </tbody>
            </table>
          </div>
        </div>
      </div>
    </div>
  );
}
