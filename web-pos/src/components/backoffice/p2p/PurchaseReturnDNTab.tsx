import { useState, type FormEvent } from 'react';
import { useQuery } from '@tanstack/react-query';
import { CheckCircle2, GitBranch, Loader2, Plus, Printer } from 'lucide-react';
import { APIError } from '../../../lib/api';
import { backofficeApi, type PurchaseReturnDN } from '../../../lib/backofficeApi';
import { formatCurrency } from '../../../lib/format';
import { DocumentFlowDrawer } from '../../common/DocumentFlowDrawer';
import { useCurrentMenuAccess } from '../../common/MenuPermissionScope';

interface Props {
  onPrint: (dn: PurchaseReturnDN) => void;
}

export function PurchaseReturnDNTab({ onPrint }: Props) {
  const perms = useCurrentMenuAccess();
  const [formOpen, setFormOpen] = useState(false);
  const [warehouseId, setWarehouseId] = useState(0);
  const [supCode, setSupCode] = useState('');
  const [supName, setSupName] = useState('');
  const [reason, setReason] = useState('');
  const [deductStock, setDeductStock] = useState(true);
  const [sku, setSku] = useState('');
  const [qty, setQty] = useState(1);
  const [unitCost, setUnitCost] = useState(0);
  const [taxPct, setTaxPct] = useState(11);
  const [saving, setSaving] = useState(false);
  const [feedback, setFeedback] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);
  const [flowTarget, setFlowTarget] = useState<{ docId: string; docNo: string } | null>(null);

  const listQ = useQuery({ queryKey: ['p2p-returns'], queryFn: () => backofficeApi.listP2PReturns() });
  const whQ = useQuery({ queryKey: ['bo-warehouses'], queryFn: () => backofficeApi.listWarehouses() });
  const supQ = useQuery({ queryKey: ['bo-suppliers-mini'], queryFn: () => backofficeApi.listSupplierTaxProfiles({ limit: 100 }) });

  const handleCreate = async (e: FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setFeedback(null);
    try {
      const dn = await backofficeApi.createP2PReturn({
        warehouse_id: Number(warehouseId),
        kode_suplier: supCode.trim(),
        supplier_name: supName.trim(),
        reason: reason.trim(),
        deduct_stock: deductStock,
        tax_pct: Number(taxPct) || 0,
        items: [{ kode_produk: sku.trim(), qty_returned: Number(qty), unit_cost: Number(unitCost) }],
      });
      setFeedback({ type: 'ok', text: `Draft RTV / Nota Debit ${dn.dn_no} dibuat.` });
      setFormOpen(false);
      void listQ.refetch();
    } catch (err) {
      setFeedback({ type: 'err', text: err instanceof APIError ? err.message : 'Gagal membuat RTV.' });
    } finally {
      setSaving(false);
    }
  };

  const handlePost = async (dn: PurchaseReturnDN) => {
    if (!window.confirm(`Posting Nota Debit ${dn.dn_no}? Stok gudang akan dipotong jika opsi aktif.`)) return;
    try {
      await backofficeApi.postP2PReturn(dn.rtv_id);
      setFeedback({ type: 'ok', text: `Nota Debit ${dn.dn_no} berhasil diposting.` });
      void listQ.refetch();
    } catch (err) {
      setFeedback({ type: 'err', text: err instanceof APIError ? err.message : 'Gagal posting RTV.' });
    }
  };

  return (
    <div className="space-y-4 text-xs">
      <div className="flex items-center justify-between">
        <div className="font-bold text-sm text-slate-800 dark:text-slate-100">Retur Pembelian &amp; Nota Debit (RTV / DN)</div>
        {perms.canAdd && (
          <button type="button" onClick={() => setFormOpen((v) => !v)} className="inline-flex items-center gap-1.5 rounded-xl bg-indigo-600 hover:bg-indigo-700 px-3.5 py-2 font-bold text-white">
            <Plus className="h-3.5 w-3.5" /> Buat RTV / DN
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
              <option value={0}>— Gudang Asal Retur * —</option>
              {(whQ.data?.items ?? []).map((w) => <option key={w.warehouse_id} value={w.warehouse_id}>{w.warehouse_code} — {w.warehouse_name}</option>)}
            </select>
            <select
              onChange={(e) => {
                const s = (supQ.data ?? []).find((x) => x.kode_suplier === e.target.value);
                if (s) {
                  setSupCode(s.kode_suplier);
                  setSupName(s.nama_suplier);
                }
              }}
              className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2"
            >
              <option value="">— Pilih Supplier —</option>
              {(supQ.data ?? []).map((s) => <option key={s.kode_suplier} value={s.kode_suplier}>{s.nama_suplier}</option>)}
            </select>
            <input required value={reason} onChange={(e) => setReason(e.target.value)} placeholder="Alasan retur *" className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 md:col-span-2" />
            <input required value={sku} onChange={(e) => setSku(e.target.value)} placeholder="Kode Produk / SKU" className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 font-mono" />
            <input type="number" min={0.01} step="any" value={qty} onChange={(e) => setQty(Number(e.target.value))} placeholder="Qty" className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2" />
            <input type="number" min={0} value={unitCost} onChange={(e) => setUnitCost(Number(e.target.value))} placeholder="Harga Beli" className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 font-mono" />
            <input type="number" min={0} value={taxPct} onChange={(e) => setTaxPct(Number(e.target.value))} placeholder="PPN %" className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2" />
          </div>
          <div className="flex items-center justify-between">
            <label className="inline-flex items-center gap-2 cursor-pointer">
              <input type="checkbox" checked={deductStock} onChange={(e) => setDeductStock(e.target.checked)} />
              <span>Potong stok gudang saat posting</span>
            </label>
            <button type="submit" disabled={saving} className="inline-flex items-center gap-1.5 rounded-xl bg-indigo-600 text-white px-4 py-1.5 font-bold">
              {saving && <Loader2 className="h-3.5 w-3.5 animate-spin" />} Simpan Draft DN
            </button>
          </div>
        </form>
      )}

      <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 overflow-x-auto">
        <table className="w-full text-left">
          <thead className="border-b border-slate-200 dark:border-slate-800 text-[11px] uppercase text-slate-500">
            <tr>
              <th className="py-2 pr-3">No. DN / Tgl</th>
              <th className="py-2 pr-3">Supplier / Alasan</th>
              <th className="py-2 pr-3 text-right">Nilai Debit</th>
              <th className="py-2 pr-3">Status</th>
              <th className="py-2 text-right">Aksi</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100 dark:divide-slate-800/70">
            {(listQ.data ?? []).map((dn) => (
              <tr key={dn.rtv_id}>
                <td className="py-2 pr-3"><div className="font-mono font-bold text-indigo-600">{dn.dn_no}</div><div className="text-[10px] text-slate-400">{dn.return_date}</div></td>
                <td className="py-2 pr-3"><div className="font-semibold">{dn.supplier_name}</div><div className="text-[10px] text-slate-500">{dn.reason}</div></td>
                <td className="py-2 pr-3 text-right font-mono font-bold">{formatCurrency(dn.total_debit_amount)}</td>
                <td className="py-2 pr-3"><span className="rounded bg-slate-100 dark:bg-slate-800 px-2 py-0.5 text-[10px] font-bold">{dn.status}</span></td>
                <td className="py-2 text-right">
                  <div className="inline-flex items-center gap-1">
                    {dn.status === 'DRAFT' && perms.canEdit && (
                      <button type="button" onClick={() => void handlePost(dn)} className="inline-flex items-center gap-1 rounded-lg bg-emerald-600 hover:bg-emerald-700 px-2 py-1 text-[10px] font-bold text-white"><CheckCircle2 className="h-3 w-3" /> Posting</button>
                    )}
                    <button type="button" onClick={async () => onPrint(await backofficeApi.getP2PReturn(dn.rtv_id))} className="rounded-lg border border-slate-200 dark:border-slate-700 p-1.5"><Printer className="h-3.5 w-3.5" /></button>
                    <button type="button" onClick={() => setFlowTarget({ docId: String(dn.rtv_id), docNo: dn.dn_no })} className="rounded-lg border border-slate-200 dark:border-slate-700 p-1.5"><GitBranch className="h-3.5 w-3.5" /></button>
                  </div>
                </td>
              </tr>
            ))}
            {!listQ.isLoading && (listQ.data ?? []).length === 0 && (
              <tr><td colSpan={5} className="py-8 text-center text-slate-400">Belum ada Retur Pembelian / Nota Debit.</td></tr>
            )}
          </tbody>
        </table>
      </div>

      <DocumentFlowDrawer open={flowTarget !== null} docType="DN" docId={flowTarget?.docId ?? ''} docNo={flowTarget?.docNo} onClose={() => setFlowTarget(null)} />
    </div>
  );
}
