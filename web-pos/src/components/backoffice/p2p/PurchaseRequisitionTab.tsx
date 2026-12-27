import { useState, type FormEvent } from 'react';
import { useQuery } from '@tanstack/react-query';
import { ArrowRight, CheckCircle2, GitBranch, Loader2, Plus, Printer, Trash2 } from 'lucide-react';
import { APIError } from '../../../lib/api';
import { backofficeApi, type PurchaseRequisition } from '../../../lib/backofficeApi';
import { formatCurrency } from '../../../lib/format';
import { DocumentFlowDrawer } from '../../common/DocumentFlowDrawer';
import { useCurrentMenuAccess } from '../../common/MenuPermissionScope';

interface Props {
  onPrint: (pr: PurchaseRequisition) => void;
  onConvertedToRFQ: () => void;
}

export function PurchaseRequisitionTab({ onPrint, onConvertedToRFQ }: Props) {
  const perms = useCurrentMenuAccess();
  const [formOpen, setFormOpen] = useState(false);
  const [warehouseId, setWarehouseId] = useState(0);
  const [prType, setPRType] = useState('STOCK');
  const [requester, setRequester] = useState('');
  const [department, setDepartment] = useState('');
  const [neededDate, setNeededDate] = useState('');
  const [notes, setNotes] = useState('');
  const [lines, setLines] = useState([{ kode_produk: '', qty_requested: 1, est_unit_cost: 0 }]);
  const [saving, setSaving] = useState(false);
  const [feedback, setFeedback] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);
  const [flowTarget, setFlowTarget] = useState<{ docId: string; docNo: string } | null>(null);

  const listQ = useQuery({ queryKey: ['p2p-prs'], queryFn: () => backofficeApi.listPRs() });
  const whQ = useQuery({ queryKey: ['bo-warehouses'], queryFn: () => backofficeApi.listWarehouses() });
  const supQ = useQuery({ queryKey: ['bo-suppliers-mini'], queryFn: () => backofficeApi.listSupplierTaxProfiles({ limit: 100 }) });

  const handleCreate = async (e: FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setFeedback(null);
    try {
      const pr = await backofficeApi.createPR({
        warehouse_id: Number(warehouseId),
        pr_type: prType,
        needed_date: neededDate || undefined,
        requester_name: requester.trim() || undefined,
        department: department.trim() || undefined,
        notes: notes.trim() || undefined,
        items: lines.filter((l) => l.kode_produk.trim() && l.qty_requested > 0),
      });
      setFeedback({ type: 'ok', text: `PR ${pr.pr_no} berhasil dibuat.` });
      setFormOpen(false);
      setLines([{ kode_produk: '', qty_requested: 1, est_unit_cost: 0 }]);
      void listQ.refetch();
    } catch (err) {
      setFeedback({ type: 'err', text: err instanceof APIError ? err.message : 'Gagal membuat PR.' });
    } finally {
      setSaving(false);
    }
  };

  const handleApprove = async (pr: PurchaseRequisition) => {
    try {
      await backofficeApi.approvePR(pr.pr_id);
      setFeedback({ type: 'ok', text: `PR ${pr.pr_no} disetujui.` });
      void listQ.refetch();
    } catch (err) {
      setFeedback({ type: 'err', text: err instanceof APIError ? err.message : 'Gagal menyetujui PR.' });
    }
  };

  const handleToRFQ = async (pr: PurchaseRequisition) => {
    try {
      const rfq = await backofficeApi.convertPRToRFQ(pr.pr_id);
      setFeedback({ type: 'ok', text: `RFQ ${rfq.rfq_no} dibuat dari PR ${pr.pr_no}.` });
      void listQ.refetch();
      onConvertedToRFQ();
    } catch (err) {
      setFeedback({ type: 'err', text: err instanceof APIError ? err.message : 'Gagal membuat RFQ.' });
    }
  };

  const handleToPO = async (pr: PurchaseRequisition) => {
    const firstSup = supQ.data?.[0];
    const kode = window.prompt('Masukkan Kode Supplier untuk PO:', firstSup?.kode_suplier ?? '');
    if (!kode) return;
    const supName = (supQ.data ?? []).find((s) => s.kode_suplier === kode)?.nama_suplier ?? '';
    try {
      const res = await backofficeApi.convertPRToPO(pr.pr_id, kode.trim(), supName);
      setFeedback({ type: 'ok', text: `PO ${res.po_no} berhasil diterbitkan dari PR ${pr.pr_no}.` });
      void listQ.refetch();
    } catch (err) {
      setFeedback({ type: 'err', text: err instanceof APIError ? err.message : 'Gagal konversi PR ke PO.' });
    }
  };

  return (
    <div className="space-y-4 text-xs">
      <div className="flex items-center justify-between">
        <div className="font-bold text-sm text-slate-800 dark:text-slate-100">Permintaan Pembelian Formal (Purchase Requisition)</div>
        {perms.canAdd && (
          <button type="button" onClick={() => setFormOpen((v) => !v)} className="inline-flex items-center gap-1.5 rounded-xl bg-indigo-600 hover:bg-indigo-700 px-3.5 py-2 font-bold text-white">
            <Plus className="h-3.5 w-3.5" /> Buat PR Baru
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
            <select required value={warehouseId} onChange={(e) => setWarehouseId(Number(e.target.value))} className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2">
              <option value={0}>— Gudang Tujuan * —</option>
              {(whQ.data?.items ?? []).map((w) => (
                <option key={w.warehouse_id} value={w.warehouse_id}>{w.warehouse_code} — {w.warehouse_name}</option>
              ))}
            </select>
            <select value={prType} onChange={(e) => setPRType(e.target.value)} className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2">
              <option value="STOCK">STOCK</option>
              <option value="OPEX">OPEX</option>
              <option value="CAPEX_ASSET">CAPEX_ASSET</option>
              <option value="EVENT">EVENT</option>
            </select>
            <input value={requester} onChange={(e) => setRequester(e.target.value)} placeholder="Nama Pemohon" className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2" />
            <input value={department} onChange={(e) => setDepartment(e.target.value)} placeholder="Departemen / Divisi" className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2" />
            <input type="date" value={neededDate} onChange={(e) => setNeededDate(e.target.value)} className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2" />
          </div>
          <div className="space-y-2">
            {lines.map((l, i) => (
              <div key={i} className="grid grid-cols-12 gap-2">
                <input required placeholder="Kode Produk / Jasa" value={l.kode_produk} onChange={(e) => setLines(lines.map((x, j) => (j === i ? { ...x, kode_produk: e.target.value } : x)))} className="col-span-5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2.5 py-1.5 font-mono" />
                <input type="number" min={0.01} step="any" placeholder="Qty" value={l.qty_requested} onChange={(e) => setLines(lines.map((x, j) => (j === i ? { ...x, qty_requested: Number(e.target.value) } : x)))} className="col-span-3 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2.5 py-1.5" />
                <input type="number" min={0} placeholder="Est. Harga" value={l.est_unit_cost} onChange={(e) => setLines(lines.map((x, j) => (j === i ? { ...x, est_unit_cost: Number(e.target.value) } : x)))} className="col-span-3 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2.5 py-1.5 font-mono" />
                <button type="button" onClick={() => setLines(lines.filter((_, j) => j !== i))} className="col-span-1 rounded-lg border border-rose-200 text-rose-600 flex items-center justify-center"><Trash2 className="h-3.5 w-3.5" /></button>
              </div>
            ))}
            <button type="button" onClick={() => setLines([...lines, { kode_produk: '', qty_requested: 1, est_unit_cost: 0 }])} className="text-indigo-600 font-bold">+ Tambah Baris</button>
          </div>
          <input value={notes} onChange={(e) => setNotes(e.target.value)} placeholder="Catatan kebutuhan..." className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-1.5" />
          <div className="flex justify-end gap-2">
            <button type="button" onClick={() => setFormOpen(false)} className="rounded-xl border border-slate-300 px-3 py-1.5">Batal</button>
            <button type="submit" disabled={saving} className="inline-flex items-center gap-1.5 rounded-xl bg-indigo-600 text-white px-4 py-1.5 font-bold">
              {saving && <Loader2 className="h-3.5 w-3.5 animate-spin" />} Simpan PR
            </button>
          </div>
        </form>
      )}

      <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 overflow-x-auto">
        <table className="w-full text-left">
          <thead className="border-b border-slate-200 dark:border-slate-800 text-[11px] uppercase text-slate-500">
            <tr>
              <th className="py-2 pr-3">No. PR / Jenis</th>
              <th className="py-2 pr-3">Pemohon / Gudang</th>
              <th className="py-2 pr-3 text-right">Est. Total</th>
              <th className="py-2 pr-3">Status</th>
              <th className="py-2 text-right">Aksi</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100 dark:divide-slate-800/70">
            {(listQ.data ?? []).map((pr) => (
              <tr key={pr.pr_id}>
                <td className="py-2 pr-3"><div className="font-mono font-bold text-indigo-600">{pr.pr_no}</div><div className="text-[10px] text-slate-400">{pr.pr_type} • {pr.pr_date}</div></td>
                <td className="py-2 pr-3"><div className="font-semibold">{pr.requester_name || '-'} ({pr.department || '-'})</div><div className="text-[10px] text-slate-400">{pr.warehouse_name}</div></td>
                <td className="py-2 pr-3 text-right font-mono font-bold">{formatCurrency(pr.estimated_total)}</td>
                <td className="py-2 pr-3"><span className="rounded bg-slate-100 dark:bg-slate-800 px-2 py-0.5 text-[10px] font-bold">{pr.status}</span></td>
                <td className="py-2 text-right">
                  <div className="inline-flex items-center gap-1">
                    {pr.status === 'DRAFT' && perms.canEdit && (
                      <button type="button" onClick={() => void handleApprove(pr)} className="inline-flex items-center gap-1 rounded-lg bg-emerald-600 hover:bg-emerald-700 px-2 py-1 text-[10px] font-bold text-white"><CheckCircle2 className="h-3 w-3" /> Setujui</button>
                    )}
                    {pr.status === 'APPROVED' && perms.canEdit && (
                      <>
                        <button type="button" onClick={() => void handleToRFQ(pr)} className="inline-flex items-center gap-1 rounded-lg bg-amber-600 hover:bg-amber-700 px-2 py-1 text-[10px] font-bold text-white"><ArrowRight className="h-3 w-3" /> RFQ</button>
                        <button type="button" onClick={() => void handleToPO(pr)} className="inline-flex items-center gap-1 rounded-lg bg-indigo-600 hover:bg-indigo-700 px-2 py-1 text-[10px] font-bold text-white"><ArrowRight className="h-3 w-3" /> PO</button>
                      </>
                    )}
                    <button type="button" onClick={async () => onPrint(await backofficeApi.getPR(pr.pr_id))} className="rounded-lg border border-slate-200 dark:border-slate-700 p-1.5" title="Cetak PR"><Printer className="h-3.5 w-3.5" /></button>
                    <button type="button" onClick={() => setFlowTarget({ docId: String(pr.pr_id), docNo: pr.pr_no })} className="rounded-lg border border-slate-200 dark:border-slate-700 p-1.5" title="Alur Dokumen"><GitBranch className="h-3.5 w-3.5" /></button>
                  </div>
                </td>
              </tr>
            ))}
            {!listQ.isLoading && (listQ.data ?? []).length === 0 && (
              <tr><td colSpan={5} className="py-8 text-center text-slate-400">Belum ada Purchase Requisition (PR).</td></tr>
            )}
          </tbody>
        </table>
      </div>

      <DocumentFlowDrawer open={flowTarget !== null} docType="PR" docId={flowTarget?.docId ?? ''} docNo={flowTarget?.docNo} onClose={() => setFlowTarget(null)} />
    </div>
  );
}
