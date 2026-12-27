import { useState, type FormEvent } from 'react';
import { useQuery } from '@tanstack/react-query';
import { CheckCircle2, Plus, Printer } from 'lucide-react';
import { APIError } from '../../../lib/api';
import { backofficeApi, type ConsolidationReport, type InterCompanyTx } from '../../../lib/backofficeApi';
import { formatCurrency } from '../../../lib/format';
import { useCurrentMenuAccess } from '../../common/MenuPermissionScope';

interface Props {
  onPrintConsolidation: (rep: ConsolidationReport) => void;
}

export function InterCompanyConsolidationTab({ onPrintConsolidation }: Props) {
  const perms = useCurrentMenuAccess();
  const curYear = new Date().getFullYear();
  const [sellerId, setSellerId] = useState(0);
  const [buyerId, setBuyerId] = useState(0);
  const [subtotal, setSubtotal] = useState(0);
  const [tax, setTax] = useState(0);
  const [notes, setNotes] = useState('');
  const [year, setYear] = useState(curYear);
  const [month, setMonth] = useState(0);
  const [feedback, setFeedback] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  const orgQ = useQuery({ queryKey: ['org-hier-ctrl'], queryFn: () => backofficeApi.orgHierarchy() });
  const entities = orgQ.data?.entities ?? [];
  const icQ = useQuery({ queryKey: ['fin-interco'], queryFn: () => backofficeApi.listInterCompanyTxs() });
  const consQ = useQuery({ queryKey: ['fin-consol', year, month], queryFn: () => backofficeApi.getConsolidationReport(year, month) });

  const handleCreateIC = async (e: FormEvent) => {
    e.preventDefault();
    setFeedback(null);
    try {
      const tx = await backofficeApi.createInterCompanyTx({
        seller_entity_id: Number(sellerId),
        buyer_entity_id: Number(buyerId),
        subtotal_amount: Number(subtotal),
        tax_amount: Number(tax),
        notes: notes.trim() || undefined,
      });
      setFeedback({ type: 'ok', text: `Transaksi Inter-Company ${tx.seller_invoice_no} ↔ ${tx.buyer_bill_no} dibuat (auto-mirror outbox).` });
      setSubtotal(0);
      setTax(0);
      setNotes('');
      void icQ.refetch();
      void consQ.refetch();
    } catch (err) {
      setFeedback({ type: 'err', text: err instanceof APIError ? err.message : 'Gagal membuat transaksi inter-company.' });
    }
  };

  const handleSettle = async (tx: InterCompanyTx) => {
    const remaining = tx.total_amount - tx.paid_amount;
    if (remaining <= 0) return;
    if (!window.confirm(`Lunasi sisa ${formatCurrency(remaining)} untuk ${tx.seller_invoice_no}?`)) return;
    await backofficeApi.settleInterCompanyTx(tx.interco_id, remaining);
    setFeedback({ type: 'ok', text: `Transaksi ${tx.seller_invoice_no} dilunasi.` });
    void icQ.refetch();
    void consQ.refetch();
  };

  const cons = consQ.data;

  return (
    <div className="space-y-4">
      {feedback && (
        <div className={`rounded-xl px-4 py-2.5 text-xs font-semibold ${feedback.type === 'ok' ? 'bg-emerald-50 text-emerald-700 border border-emerald-200' : 'bg-rose-50 text-rose-700 border border-rose-200'}`}>
          {feedback.text}
        </div>
      )}

      {perms.canAdd && (
      <form onSubmit={handleCreateIC} className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 grid grid-cols-1 md:grid-cols-6 gap-2 text-xs">
        <select value={sellerId} onChange={(e) => setSellerId(Number(e.target.value))} className="rounded border px-2 py-1.5 bg-white dark:bg-slate-950" required>
          <option value={0}>PT Penjual (Seller)</option>
          {entities.map((en) => <option key={en.entity_id} value={en.entity_id}>{en.entity_name}</option>)}
        </select>
        <select value={buyerId} onChange={(e) => setBuyerId(Number(e.target.value))} className="rounded border px-2 py-1.5 bg-white dark:bg-slate-950" required>
          <option value={0}>PT Pembeli (Buyer)</option>
          {entities.map((en) => <option key={en.entity_id} value={en.entity_id}>{en.entity_name}</option>)}
        </select>
        <input type="number" min="1" step="100" value={subtotal || ''} onChange={(e) => setSubtotal(Number(e.target.value))} placeholder="DPP / Subtotal" className="rounded border px-2 py-1.5 bg-white dark:bg-slate-950" required />
        <input type="number" min="0" step="100" value={tax || ''} onChange={(e) => setTax(Number(e.target.value))} placeholder="PPN" className="rounded border px-2 py-1.5 bg-white dark:bg-slate-950" />
        <input value={notes} onChange={(e) => setNotes(e.target.value)} placeholder="Keterangan" className="rounded border px-2 py-1.5 bg-white dark:bg-slate-950" />
        <button type="submit" className="inline-flex items-center justify-center gap-1 rounded bg-indigo-600 px-3 font-bold text-white"><Plus className="h-3.5 w-3.5" /> Buat IC Mirror</button>
      </form>
      )}

      <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-x-auto">
        <div className="px-4 py-2.5 border-b text-xs font-bold">Ledger Transaksi Inter-Company</div>
        <table className="w-full text-xs">
          <thead className="bg-slate-50 dark:bg-slate-950 text-slate-500">
            <tr>
              <th className="px-3 py-2 text-left">Ref Mirror</th>
              <th className="px-3 py-2 text-left">Seller → Buyer</th>
              <th className="px-3 py-2 text-right">Total</th>
              <th className="px-3 py-2 text-center">Status</th>
              <th className="px-3 py-2 text-right">Aksi</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
            {(icQ.data ?? []).map((tx) => (
              <tr key={tx.interco_id}>
                <td className="px-3 py-2 font-mono font-bold">{tx.seller_invoice_no} ↔ {tx.buyer_bill_no || '-'}</td>
                <td className="px-3 py-2">{tx.seller_entity_name} → {tx.buyer_entity_name}</td>
                <td className="px-3 py-2 text-right font-mono">{formatCurrency(tx.total_amount)}</td>
                <td className="px-3 py-2 text-center font-bold">{tx.settlement_status}</td>
                <td className="px-3 py-2 text-right">
                  {tx.settlement_status !== 'SETTLED' && tx.settlement_status !== 'CANCELLED' && perms.canEdit && (
                    <button type="button" onClick={() => handleSettle(tx)} className="inline-flex items-center gap-1 rounded bg-emerald-600 px-2 py-0.5 text-[11px] font-bold text-white"><CheckCircle2 className="h-3 w-3" /> Settle</button>
                  )}
                </td>
              </tr>
            ))}
            {(icQ.data ?? []).length === 0 && (
              <tr><td colSpan={5} className="px-4 py-4 text-center text-slate-400">Belum ada transaksi inter-company.</td></tr>
            )}
          </tbody>
        </table>
      </div>

      {/* Consolidation Report */}
      <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-x-auto">
        <div className="flex flex-wrap items-center justify-between gap-2 px-4 py-2.5 border-b">
          <div className="text-xs font-bold">Laporan Konsolidasi Holding (Eliminasi Otomatis IC)</div>
          <div className="flex items-center gap-2 text-xs">
            <input type="number" value={year} onChange={(e) => setYear(Number(e.target.value))} className="w-20 rounded border px-2 py-1 bg-white dark:bg-slate-950" />
            <select value={month} onChange={(e) => setMonth(Number(e.target.value))} className="rounded border px-2 py-1 bg-white dark:bg-slate-950">
              <option value={0}>Setahun Penuh</option>
              {[1,2,3,4,5,6,7,8,9,10,11,12].map((m) => <option key={m} value={m}>YTD Bulan {m}</option>)}
            </select>
            {cons && (
              <button type="button" onClick={() => onPrintConsolidation(cons)} className="inline-flex items-center gap-1 rounded border px-2.5 py-1 font-bold"><Printer className="h-3.5 w-3.5" /> Cetak</button>
            )}
          </div>
        </div>
        <table className="w-full text-xs">
          <thead className="bg-slate-50 dark:bg-slate-950 text-slate-500">
            <tr>
              <th className="px-3 py-2 text-left">Entitas / Eliminasi</th>
              <th className="px-3 py-2 text-right">Pendapatan</th>
              <th className="px-3 py-2 text-right">HPP</th>
              <th className="px-3 py-2 text-right">Beban</th>
              <th className="px-3 py-2 text-right">Laba Bersih</th>
              <th className="px-3 py-2 text-right">Aset</th>
              <th className="px-3 py-2 text-right">Liabilitas</th>
              <th className="px-3 py-2 text-right">Ekuitas</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
            {(cons?.entities ?? []).map((e) => (
              <tr key={e.entity_id}>
                <td className="px-3 py-2 font-semibold">{e.entity_name}</td>
                <td className="px-3 py-2 text-right font-mono">{formatCurrency(e.revenue)}</td>
                <td className="px-3 py-2 text-right font-mono">{formatCurrency(e.cogs)}</td>
                <td className="px-3 py-2 text-right font-mono">{formatCurrency(e.expense)}</td>
                <td className="px-3 py-2 text-right font-mono font-bold">{formatCurrency(e.net_profit)}</td>
                <td className="px-3 py-2 text-right font-mono">{formatCurrency(e.assets)}</td>
                <td className="px-3 py-2 text-right font-mono">{formatCurrency(e.liabilities)}</td>
                <td className="px-3 py-2 text-right font-mono">{formatCurrency(e.equity)}</td>
              </tr>
            ))}
            {cons && (
              <>
                <tr className="bg-amber-50/50 dark:bg-amber-950/20 text-amber-800 dark:text-amber-300">
                  <td className="px-3 py-2 font-semibold">Eliminasi Inter-Company</td>
                  <td className="px-3 py-2 text-right font-mono">-{formatCurrency(cons.ic_revenue_elimination)}</td>
                  <td className="px-3 py-2 text-right font-mono">-{formatCurrency(cons.ic_revenue_elimination)}</td>
                  <td className="px-3 py-2 text-right font-mono">Rp 0</td>
                  <td className="px-3 py-2 text-right font-mono">Rp 0</td>
                  <td className="px-3 py-2 text-right font-mono">-{formatCurrency(cons.ic_open_elimination)}</td>
                  <td className="px-3 py-2 text-right font-mono">-{formatCurrency(cons.ic_open_elimination)}</td>
                  <td className="px-3 py-2 text-right font-mono">Rp 0</td>
                </tr>
                <tr className="bg-indigo-50/60 dark:bg-indigo-950/30 font-bold">
                  <td className="px-3 py-2">NET KONSOLIDASI HOLDING</td>
                  <td className="px-3 py-2 text-right font-mono">{formatCurrency(cons.net_revenue)}</td>
                  <td className="px-3 py-2 text-right font-mono">{formatCurrency(cons.net_cogs)}</td>
                  <td className="px-3 py-2 text-right font-mono">{formatCurrency(cons.net_expense)}</td>
                  <td className="px-3 py-2 text-right font-mono text-indigo-700 dark:text-indigo-300">{formatCurrency(cons.net_profit)}</td>
                  <td className="px-3 py-2 text-right font-mono">{formatCurrency(cons.net_assets)}</td>
                  <td className="px-3 py-2 text-right font-mono">{formatCurrency(cons.net_liabilities)}</td>
                  <td className="px-3 py-2 text-right font-mono">{formatCurrency(cons.net_equity)}</td>
                </tr>
              </>
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}
