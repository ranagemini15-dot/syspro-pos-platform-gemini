import { useState, type FormEvent } from 'react';
import { useQuery } from '@tanstack/react-query';
import { CheckCircle2, GitBranch, Loader2, Plus, Printer } from 'lucide-react';
import { APIError } from '../../../lib/api';
import { backofficeApi, type LandedCostVoucher } from '../../../lib/backofficeApi';
import { formatCurrency } from '../../../lib/format';
import { DocumentFlowDrawer } from '../../common/DocumentFlowDrawer';
import { useCurrentMenuAccess } from '../../common/MenuPermissionScope';

interface Props {
  onPrint: (lc: LandedCostVoucher) => void;
}

export function LandedCostTab({ onPrint }: Props) {
  const perms = useCurrentMenuAccess();
  const [formOpen, setFormOpen] = useState(false);
  const [grnId, setGrnId] = useState(0);
  const [category, setCategory] = useState('FREIGHT');
  const [method, setMethod] = useState<'BY_VALUE' | 'BY_QTY'>('BY_VALUE');
  const [totalCost, setTotalCost] = useState(0);
  const [vendorName, setVendorName] = useState('');
  const [notes, setNotes] = useState('');
  const [saving, setSaving] = useState(false);
  const [feedback, setFeedback] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);
  const [flowTarget, setFlowTarget] = useState<{ docId: string; docNo: string } | null>(null);

  const listQ = useQuery({ queryKey: ['p2p-landed-costs'], queryFn: () => backofficeApi.listLandedCosts() });
  const grnQ = useQuery({ queryKey: ['bo-grns-for-lc'], queryFn: () => backofficeApi.listGoodsReceipts({}) });

  const handleCreate = async (e: FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setFeedback(null);
    try {
      const lc = await backofficeApi.createLandedCost({
        grn_id: Number(grnId),
        cost_category: category,
        allocation_method: method,
        total_cost: Number(totalCost),
        vendor_name: vendorName.trim() || undefined,
        notes: notes.trim() || undefined,
      });
      setFeedback({ type: 'ok', text: `Voucher Landed Cost ${lc.lc_no} dibuat & dialokasikan.` });
      setFormOpen(false);
      void listQ.refetch();
    } catch (err) {
      setFeedback({ type: 'err', text: err instanceof APIError ? err.message : 'Gagal membuat Landed Cost.' });
    } finally {
      setSaving(false);
    }
  };

  const handlePost = async (lc: LandedCostVoucher) => {
    if (!window.confirm(`Posting alokasi ${lc.lc_no}? HPP rata-rata stok gudang akan diperbarui.`)) return;
    try {
      await backofficeApi.postLandedCost(lc.landed_cost_id);
      setFeedback({ type: 'ok', text: `Landed Cost ${lc.lc_no} diposting & HPP diperbarui.` });
      void listQ.refetch();
    } catch (err) {
      setFeedback({ type: 'err', text: err instanceof APIError ? err.message : 'Gagal posting Landed Cost.' });
    }
  };

  return (
    <div className="space-y-4 text-xs">
      <div className="flex items-center justify-between">
        <div className="font-bold text-sm text-slate-800 dark:text-slate-100">Alokasi Biaya Perolehan (Landed Cost)</div>
        {perms.canAdd && (
          <button type="button" onClick={() => setFormOpen((v) => !v)} className="inline-flex items-center gap-1.5 rounded-xl bg-indigo-600 hover:bg-indigo-700 px-3.5 py-2 font-bold text-white">
            <Plus className="h-3.5 w-3.5" /> Buat Alokasi Biaya
          </button>
        )}
      </div>

      {feedback && (
        <div className={`rounded-xl border px-4 py-2.5 font-medium ${feedback.type === 'ok' ? 'border-emerald-200 bg-emerald-50 text-emerald-800' : 'border-rose-200 bg-rose-50 text-rose-800'}`}>
          {feedback.text}
        </div>
      )}

      {formOpen && (
        <form onSubmit={handleCreate} className="rounded-2xl border border-indigo-200 dark:border-indigo-800 bg-white dark:bg-slate-900 p-4 space-y-3">
          <div className="grid grid-cols-1 md:grid-cols-5 gap-3">
            <select required value={grnId} onChange={(e) => setGrnId(Number(e.target.value))} className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 md:col-span-2">
              <option value={0}>— Pilih Dokumen GRN * —</option>
              {(grnQ.data?.items ?? []).map((g) => (
                <option key={g.grn_id} value={g.grn_id}>{g.grn_no} ({g.grn_date}) — {g.supplier_name || 'Direct'}</option>
              ))}
            </select>
            <select value={category} onChange={(e) => setCategory(e.target.value)} className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2">
              <option value="FREIGHT">Ongkos Kirim (Freight)</option>
              <option value="CUSTOMS">Bea Masuk / Pajak Impor</option>
              <option value="INSURANCE">Asuransi Pengiriman</option>
              <option value="HANDLING">Bongkar Muat / Handling</option>
            </select>
            <select value={method} onChange={(e) => setMethod(e.target.value as 'BY_VALUE' | 'BY_QTY')} className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2">
              <option value="BY_VALUE">Proporsional Nilai (BY_VALUE)</option>
              <option value="BY_QTY">Proporsional Qty (BY_QTY)</option>
            </select>
            <input required type="number" min={1} value={totalCost || ''} onChange={(e) => setTotalCost(Number(e.target.value))} placeholder="Total Biaya (Rp)" className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 font-mono" />
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <input value={vendorName} onChange={(e) => setVendorName(e.target.value)} placeholder="Nama Vendor Ekspedisi / PPJK" className="w-64 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-1.5" />
            <input value={notes} onChange={(e) => setNotes(e.target.value)} placeholder="Catatan..." className="flex-1 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-1.5" />
            <button type="submit" disabled={saving} className="inline-flex items-center gap-1.5 rounded-xl bg-indigo-600 text-white px-4 py-1.5 font-bold">
              {saving && <Loader2 className="h-3.5 w-3.5 animate-spin" />} Hitung &amp; Simpan
            </button>
          </div>
        </form>
      )}

      <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 overflow-x-auto">
        <table className="w-full text-left">
          <thead className="border-b border-slate-200 dark:border-slate-800 text-[11px] uppercase text-slate-500">
            <tr>
              <th className="py-2 pr-3">No. LC / GRN</th>
              <th className="py-2 pr-3">Kategori / Metode</th>
              <th className="py-2 pr-3 text-right">Total Biaya</th>
              <th className="py-2 pr-3">Status</th>
              <th className="py-2 text-right">Aksi</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100 dark:divide-slate-800/70">
            {(listQ.data ?? []).map((lc) => (
              <tr key={lc.landed_cost_id}>
                <td className="py-2 pr-3"><div className="font-mono font-bold text-indigo-600">{lc.lc_no}</div><div className="font-mono text-[10px] text-slate-400">GRN: {lc.grn_no}</div></td>
                <td className="py-2 pr-3"><div className="font-semibold">{lc.cost_category}</div><div className="text-[10px] text-slate-400">{lc.allocation_method}</div></td>
                <td className="py-2 pr-3 text-right font-mono font-bold">{formatCurrency(lc.total_cost)}</td>
                <td className="py-2 pr-3"><span className="rounded bg-slate-100 dark:bg-slate-800 px-2 py-0.5 text-[10px] font-bold">{lc.status}</span></td>
                <td className="py-2 text-right">
                  <div className="inline-flex items-center gap-1">
                    {lc.status === 'DRAFT' && perms.canEdit && (
                      <button type="button" onClick={() => void handlePost(lc)} className="inline-flex items-center gap-1 rounded-lg bg-emerald-600 hover:bg-emerald-700 px-2 py-1 text-[10px] font-bold text-white"><CheckCircle2 className="h-3 w-3" /> Posting HPP</button>
                    )}
                    <button type="button" onClick={async () => onPrint(await backofficeApi.getLandedCost(lc.landed_cost_id))} className="rounded-lg border border-slate-200 dark:border-slate-700 p-1.5"><Printer className="h-3.5 w-3.5" /></button>
                    <button type="button" onClick={() => setFlowTarget({ docId: String(lc.landed_cost_id), docNo: lc.lc_no })} className="rounded-lg border border-slate-200 dark:border-slate-700 p-1.5"><GitBranch className="h-3.5 w-3.5" /></button>
                  </div>
                </td>
              </tr>
            ))}
            {!listQ.isLoading && (listQ.data ?? []).length === 0 && (
              <tr><td colSpan={5} className="py-8 text-center text-slate-400">Belum ada voucher Landed Cost.</td></tr>
            )}
          </tbody>
        </table>
      </div>

      <DocumentFlowDrawer open={flowTarget !== null} docType="LC" docId={flowTarget?.docId ?? ''} docNo={flowTarget?.docNo} onClose={() => setFlowTarget(null)} />
    </div>
  );
}
