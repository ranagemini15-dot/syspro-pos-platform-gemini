import { useState, type FormEvent } from 'react';
import { useQuery } from '@tanstack/react-query';
import { CheckCircle2, GitBranch, Loader2, Plus, Printer } from 'lucide-react';
import { APIError } from '../../../lib/api';
import { backofficeApi, type SalesReturnCN } from '../../../lib/backofficeApi';
import { formatCurrency } from '../../../lib/format';
import { DocumentFlowDrawer } from '../../common/DocumentFlowDrawer';
import { useCurrentMenuAccess } from '../../common/MenuPermissionScope';

interface Props {
  onPrint: (cn: SalesReturnCN) => void;
}

export function SalesReturnCNTab({ onPrint }: Props) {
  const perms = useCurrentMenuAccess();
  const [formOpen, setFormOpen] = useState(false);
  const [warehouseId, setWarehouseId] = useState(0);
  const [custCode, setCustCode] = useState('');
  const [custName, setCustName] = useState('');
  const [reason, setReason] = useState('');
  const [restock, setRestock] = useState(true);
  const [sku, setSku] = useState('');
  const [qty, setQty] = useState(1);
  const [unitPrice, setUnitPrice] = useState(0);
  const [taxPct, setTaxPct] = useState(11);
  const [saving, setSaving] = useState(false);
  const [feedback, setFeedback] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);
  const [flowTarget, setFlowTarget] = useState<{ docId: string; docNo: string } | null>(null);

  const listQ = useQuery({ queryKey: ['o2c-returns'], queryFn: () => backofficeApi.listSalesReturnCNs() });
  const whQ = useQuery({ queryKey: ['bo-warehouses'], queryFn: () => backofficeApi.listWarehouses() });

  const handleCreate = async (e: FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setFeedback(null);
    try {
      const cn = await backofficeApi.createSalesReturnCN({
        warehouse_id: Number(warehouseId),
        kode_customer: custCode.trim(),
        customer_name: custName.trim(),
        reason: reason.trim(),
        restock_to_warehouse: restock,
        tax_pct: Number(taxPct) || 0,
        items: [{ kode_produk: sku.trim(), qty_returned: Number(qty), unit_price: Number(unitPrice) }],
      });
      setFeedback({ type: 'ok', text: `Draft Retur / Credit Note ${cn.cn_no} berhasil dibuat.` });
      setFormOpen(false);
      void listQ.refetch();
    } catch (err) {
      setFeedback({ type: 'err', text: err instanceof APIError ? err.message : 'Gagal membuat retur.' });
    } finally {
      setSaving(false);
    }
  };

  const handlePost = async (cn: SalesReturnCN) => {
    if (!window.confirm(`Posting Nota Kredit ${cn.cn_no}?`)) return;
    try {
      await backofficeApi.postSalesReturnCN(cn.return_id);
      setFeedback({ type: 'ok', text: `Nota Kredit ${cn.cn_no} diposting.` });
      void listQ.refetch();
    } catch (err) {
      setFeedback({ type: 'err', text: err instanceof APIError ? err.message : 'Gagal posting CN.' });
    }
  };

  return (
    <div className="space-y-4 text-xs">
      <div className="flex items-center justify-between">
        <div className="font-bold text-sm text-slate-800 dark:text-slate-100">Retur Penjualan B2B &amp; Nota Kredit (CN)</div>
        {perms.canAdd && (
          <button type="button" onClick={() => setFormOpen((v) => !v)} className="inline-flex items-center gap-1.5 rounded-xl bg-indigo-600 hover:bg-indigo-700 px-3.5 py-2 font-bold text-white">
            <Plus className="h-3.5 w-3.5" /> Buat Retur / CN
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
          <div className="grid grid-cols-1 md:grid-cols-4 gap-3">
            <select required value={warehouseId} onChange={(e) => setWarehouseId(Number(e.target.value))} className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2">
              <option value={0}>— Gudang Penerima Retur * —</option>
              {(whQ.data?.items ?? []).map((w) => (
                <option key={w.warehouse_id} value={w.warehouse_id}>{w.warehouse_code} — {w.warehouse_name}</option>
              ))}
            </select>
            <input required value={custCode} onChange={(e) => setCustCode(e.target.value)} placeholder="Kode Customer" className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 font-mono" />
            <input required value={custName} onChange={(e) => setCustName(e.target.value)} placeholder="Nama Customer" className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2" />
            <input required value={reason} onChange={(e) => setReason(e.target.value)} placeholder="Alasan Retur *" className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2" />
            <input required value={sku} onChange={(e) => setSku(e.target.value)} placeholder="Kode Produk / SKU" className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 font-mono" />
            <input type="number" min={0.01} step="any" value={qty} onChange={(e) => setQty(Number(e.target.value))} placeholder="Qty Retur" className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2" />
            <input type="number" min={0} value={unitPrice} onChange={(e) => setUnitPrice(Number(e.target.value))} placeholder="Harga Satuan" className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 font-mono" />
            <input type="number" min={0} value={taxPct} onChange={(e) => setTaxPct(Number(e.target.value))} placeholder="PPN %" className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2" />
          </div>
          <div className="flex items-center justify-between">
            <label className="inline-flex items-center gap-2 cursor-pointer">
              <input type="checkbox" checked={restock} onChange={(e) => setRestock(e.target.checked)} />
              <span>Kembalikan stok ke gudang (Restock)</span>
            </label>
            <button type="submit" disabled={saving} className="inline-flex items-center gap-1.5 rounded-xl bg-indigo-600 text-white px-4 py-1.5 font-bold">
              {saving && <Loader2 className="h-3.5 w-3.5 animate-spin" />} Simpan Draft CN
            </button>
          </div>
        </form>
      )}

      <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 overflow-x-auto">
        <table className="w-full text-left">
          <thead className="border-b border-slate-200 dark:border-slate-800 text-[11px] uppercase text-slate-500">
            <tr>
              <th className="py-2 pr-3">No. CN / Tgl</th>
              <th className="py-2 pr-3">Pelanggan / Alasan</th>
              <th className="py-2 pr-3 text-right">Nilai Kredit</th>
              <th className="py-2 pr-3">Status</th>
              <th className="py-2 text-right">Aksi</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100 dark:divide-slate-800/70">
            {(listQ.data ?? []).map((cn) => (
              <tr key={cn.return_id}>
                <td className="py-2 pr-3"><div className="font-mono font-bold text-indigo-600">{cn.cn_no}</div><div className="text-[10px] text-slate-400">{cn.return_date}</div></td>
                <td className="py-2 pr-3"><div className="font-semibold">{cn.customer_name}</div><div className="text-[10px] text-slate-500">{cn.reason}</div></td>
                <td className="py-2 pr-3 text-right font-mono font-bold">{formatCurrency(cn.total_credit_amount)}</td>
                <td className="py-2 pr-3"><span className="rounded bg-slate-100 dark:bg-slate-800 px-2 py-0.5 text-[10px] font-bold">{cn.status}</span></td>
                <td className="py-2 text-right">
                  <div className="inline-flex items-center gap-1">
                    {cn.status === 'DRAFT' && perms.canEdit && (
                      <button type="button" onClick={() => void handlePost(cn)} className="inline-flex items-center gap-1 rounded-lg bg-emerald-600 hover:bg-emerald-700 px-2 py-1 text-[10px] font-bold text-white">
                        <CheckCircle2 className="h-3 w-3" /> Posting
                      </button>
                    )}
                    <button type="button" onClick={async () => onPrint(await backofficeApi.getSalesReturnCN(cn.return_id))} className="rounded-lg border border-slate-200 dark:border-slate-700 p-1.5" title="Cetak CN"><Printer className="h-3.5 w-3.5" /></button>
                    <button type="button" onClick={() => setFlowTarget({ docId: String(cn.return_id), docNo: cn.cn_no })} className="rounded-lg border border-slate-200 dark:border-slate-700 p-1.5" title="Alur Dokumen"><GitBranch className="h-3.5 w-3.5" /></button>
                  </div>
                </td>
              </tr>
            ))}
            {!listQ.isLoading && (listQ.data ?? []).length === 0 && (
              <tr><td colSpan={5} className="py-8 text-center text-slate-400">Belum ada retur penjualan / Nota Kredit.</td></tr>
            )}
          </tbody>
        </table>
      </div>

      <DocumentFlowDrawer open={flowTarget !== null} docType="CN" docId={flowTarget?.docId ?? ''} docNo={flowTarget?.docNo} onClose={() => setFlowTarget(null)} />
    </div>
  );
}
