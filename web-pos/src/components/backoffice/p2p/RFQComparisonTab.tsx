import { useState, type FormEvent } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Award, GitBranch, Loader2, Plus, Printer } from 'lucide-react';
import { APIError } from '../../../lib/api';
import { backofficeApi, type PurchaseRFQ } from '../../../lib/backofficeApi';
import { formatCurrency } from '../../../lib/format';
import { DocumentFlowDrawer } from '../../common/DocumentFlowDrawer';
import { useCurrentMenuAccess } from '../../common/MenuPermissionScope';

interface Props {
  onPrint: (rfq: PurchaseRFQ) => void;
}

export function RFQComparisonTab({ onPrint }: Props) {
  const perms = useCurrentMenuAccess();
  const [selectedId, setSelectedId] = useState<number | null>(null);
  const [formOpen, setFormOpen] = useState(false);
  const [warehouseId, setWarehouseId] = useState(0);
  const [title, setTitle] = useState('');
  const [sku, setSku] = useState('');
  const [qty, setQty] = useState(1);

  const [qSupCode, setQSupCode] = useState('');
  const [qSupName, setQSupName] = useState('');
  const [qLead, setQLead] = useState(7);
  const [qTerm, setQTerm] = useState(30);
  const [qTotal, setQTotal] = useState(0);

  const [saving, setSaving] = useState(false);
  const [feedback, setFeedback] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);
  const [flowTarget, setFlowTarget] = useState<{ docId: string; docNo: string } | null>(null);

  const listQ = useQuery({ queryKey: ['p2p-rfqs'], queryFn: () => backofficeApi.listRFQs() });
  const detailQ = useQuery({ queryKey: ['p2p-rfq-detail', selectedId], queryFn: () => backofficeApi.getRFQ(selectedId!), enabled: selectedId !== null });
  const whQ = useQuery({ queryKey: ['bo-warehouses'], queryFn: () => backofficeApi.listWarehouses() });
  const supQ = useQuery({ queryKey: ['bo-suppliers-mini'], queryFn: () => backofficeApi.listSupplierTaxProfiles({ limit: 100 }) });

  const handleCreateRFQ = async (e: FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setFeedback(null);
    try {
      const created = await backofficeApi.createRFQ({
        warehouse_id: Number(warehouseId),
        title: title.trim(),
        items: [{ kode_produk: sku.trim(), qty_requested: Number(qty) }],
      });
      setFeedback({ type: 'ok', text: `RFQ ${created.rfq_no} berhasil dibuat.` });
      setFormOpen(false);
      setSelectedId(created.rfq_id);
      void listQ.refetch();
    } catch (err) {
      setFeedback({ type: 'err', text: err instanceof APIError ? err.message : 'Gagal membuat RFQ.' });
    } finally {
      setSaving(false);
    }
  };

  const handleAddQuote = async (e: FormEvent) => {
    e.preventDefault();
    if (!selectedId) return;
    setFeedback(null);
    try {
      await backofficeApi.addRFQQuote(selectedId, {
        kode_suplier: qSupCode.trim(),
        supplier_name: qSupName.trim(),
        lead_time_days: Number(qLead) || 7,
        payment_term_days: Number(qTerm) || 30,
        total_quoted: Number(qTotal),
      });
      setFeedback({ type: 'ok', text: `Penawaran dari ${qSupName} ditambahkan.` });
      setQSupCode('');
      setQSupName('');
      setQTotal(0);
      void detailQ.refetch();
      void listQ.refetch();
    } catch (err) {
      setFeedback({ type: 'err', text: err instanceof APIError ? err.message : 'Gagal menambah penawaran.' });
    }
  };

  const handleAward = async (rfqId: number, quoteId: number, supName: string) => {
    if (!window.confirm(`Tetapkan "${supName}" sebagai pemenang & terbitkan PO otomatis?`)) return;
    try {
      const res = await backofficeApi.awardRFQ(rfqId, quoteId);
      setFeedback({ type: 'ok', text: `PO ${res.po_no} berhasil diterbitkan untuk pemenang tender ${supName}!` });
      void detailQ.refetch();
      void listQ.refetch();
    } catch (err) {
      setFeedback({ type: 'err', text: err instanceof APIError ? err.message : 'Gagal menetapkan pemenang.' });
    }
  };

  const detail = detailQ.data;

  return (
    <div className="space-y-4 text-xs">
      <div className="flex items-center justify-between">
        <div className="font-bold text-sm text-slate-800 dark:text-slate-100">RFQ &amp; Perbandingan Penawaran Vendor</div>
        {perms.canAdd && (
          <button type="button" onClick={() => setFormOpen((v) => !v)} className="inline-flex items-center gap-1.5 rounded-xl bg-indigo-600 hover:bg-indigo-700 px-3.5 py-2 font-bold text-white">
            <Plus className="h-3.5 w-3.5" /> Buat RFQ Baru
          </button>
        )}
      </div>

      {feedback && (
        <div className={`rounded-xl border px-4 py-2.5 font-medium ${feedback.type === 'ok' ? 'border-emerald-200 bg-emerald-50 text-emerald-800' : 'border-rose-200 bg-rose-50 text-rose-800'}`}>
          {feedback.text}
        </div>
      )}

      {formOpen && (
        <form onSubmit={handleCreateRFQ} className="rounded-2xl border border-indigo-200 dark:border-indigo-800 bg-white dark:bg-slate-900 p-4 grid grid-cols-1 md:grid-cols-5 gap-3">
          <select required value={warehouseId} onChange={(e) => setWarehouseId(Number(e.target.value))} className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2">
            <option value={0}>— Gudang * —</option>
            {(whQ.data?.items ?? []).map((w) => <option key={w.warehouse_id} value={w.warehouse_id}>{w.warehouse_code} — {w.warehouse_name}</option>)}
          </select>
          <input required value={title} onChange={(e) => setTitle(e.target.value)} placeholder="Judul Tender / RFQ *" className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 md:col-span-2" />
          <input required value={sku} onChange={(e) => setSku(e.target.value)} placeholder="Kode Produk" className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 font-mono" />
          <div className="flex gap-2">
            <input type="number" min={1} value={qty} onChange={(e) => setQty(Number(e.target.value))} className="w-20 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2.5 py-2" />
            <button type="submit" disabled={saving} className="flex-1 rounded-xl bg-indigo-600 text-white font-bold px-3">{saving ? <Loader2 className="h-3.5 w-3.5 animate-spin mx-auto" /> : 'Simpan'}</button>
          </div>
        </form>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
        <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-3 space-y-2">
          {(listQ.data ?? []).map((rfq) => (
            <div
              key={rfq.rfq_id}
              onClick={() => setSelectedId(rfq.rfq_id)}
              className={`cursor-pointer rounded-xl border p-3 ${selectedId === rfq.rfq_id ? 'border-indigo-500 bg-indigo-50/50 dark:bg-indigo-950/30' : 'border-slate-200 dark:border-slate-800 hover:bg-slate-50 dark:hover:bg-slate-800/40'}`}
            >
              <div className="flex items-center justify-between">
                <span className="font-mono font-bold text-indigo-600">{rfq.rfq_no}</span>
                <span className="rounded bg-slate-100 dark:bg-slate-800 px-1.5 py-0.5 text-[10px] font-bold">{rfq.status}</span>
              </div>
              <div className="font-semibold mt-0.5 truncate">{rfq.title}</div>
              <div className="text-[10px] text-slate-400">{rfq.quote_count ?? 0} penawaran vendor</div>
            </div>
          ))}
          {!listQ.isLoading && (listQ.data ?? []).length === 0 && (
            <div className="py-8 text-center text-slate-400">Belum ada RFQ.</div>
          )}
        </div>

        <div className="lg:col-span-2 rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 space-y-4">
          {!detail ? (
            <div className="py-12 text-center text-slate-400">Pilih RFQ di sebelah kiri untuk membandingkan penawaran supplier.</div>
          ) : (
            <>
              <div className="flex items-start justify-between border-b border-slate-100 dark:border-slate-800 pb-3">
                <div>
                  <div className="font-mono font-bold text-indigo-600">{detail.rfq_no} • {detail.status}</div>
                  <div className="text-sm font-bold">{detail.title}</div>
                </div>
                <div className="flex gap-1">
                  <button type="button" onClick={() => onPrint(detail)} className="rounded-lg border border-slate-200 dark:border-slate-700 p-1.5"><Printer className="h-3.5 w-3.5" /></button>
                  <button type="button" onClick={() => setFlowTarget({ docId: String(detail.rfq_id), docNo: detail.rfq_no })} className="rounded-lg border border-slate-200 dark:border-slate-700 p-1.5"><GitBranch className="h-3.5 w-3.5" /></button>
                </div>
              </div>

              {detail.status !== 'AWARDED' && perms.canAdd && (
                <form onSubmit={handleAddQuote} className="grid grid-cols-2 md:grid-cols-6 gap-2 rounded-xl bg-slate-50 dark:bg-slate-950 p-3">
                  <select
                    onChange={(e) => {
                      const s = (supQ.data ?? []).find((x) => x.kode_suplier === e.target.value);
                      if (s) {
                        setQSupCode(s.kode_suplier);
                        setQSupName(s.nama_suplier);
                        setQTerm(s.payment_terms_days || 30);
                      }
                    }}
                    className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-2 py-1.5 md:col-span-2"
                  >
                    <option value="">— Pilih Supplier —</option>
                    {(supQ.data ?? []).map((s) => <option key={s.kode_suplier} value={s.kode_suplier}>{s.nama_suplier}</option>)}
                  </select>
                  <input required value={qTotal || ''} onChange={(e) => setQTotal(Number(e.target.value))} type="number" min={1} placeholder="Total Penawaran" className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-2 py-1.5 font-mono" />
                  <input value={qLead} onChange={(e) => setQLead(Number(e.target.value))} type="number" min={0} placeholder="Lead (hr)" className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-2 py-1.5" />
                  <input value={qTerm} onChange={(e) => setQTerm(Number(e.target.value))} type="number" min={0} placeholder="TOP (hr)" className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-2 py-1.5" />
                  <button type="submit" className="rounded-lg bg-indigo-600 text-white font-bold px-2.5">+ Quote</button>
                </form>
              )}

              <table className="w-full text-left">
                <thead className="border-b border-slate-200 dark:border-slate-800 text-[11px] uppercase text-slate-500">
                  <tr>
                    <th className="py-2 pr-3">Supplier</th>
                    <th className="py-2 pr-3">Lead Time</th>
                    <th className="py-2 pr-3">TOP</th>
                    <th className="py-2 pr-3 text-right">Total Penawaran</th>
                    <th className="py-2 text-right">Aksi</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800/70">
                  {(detail.quotes ?? []).map((q) => (
                    <tr key={q.quote_id} className={q.is_winner ? 'bg-emerald-50/70 dark:bg-emerald-950/30' : ''}>
                      <td className="py-2 pr-3"><div className="font-semibold">{q.supplier_name}</div><div className="font-mono text-[10px] text-slate-400">{q.kode_suplier}</div></td>
                      <td className="py-2 pr-3">{q.lead_time_days} hr</td>
                      <td className="py-2 pr-3">{q.payment_term_days} hr</td>
                      <td className="py-2 pr-3 text-right font-mono font-bold">{formatCurrency(q.total_quoted)}</td>
                      <td className="py-2 text-right">
                        {q.is_winner ? (
                          <span className="inline-flex items-center gap-1 rounded bg-emerald-600 px-2 py-0.5 text-[10px] font-bold text-white"><Award className="h-3 w-3" /> PEMENANG</span>
                        ) : detail.status !== 'AWARDED' && perms.canEdit ? (
                          <button type="button" onClick={() => void handleAward(detail.rfq_id, q.quote_id, q.supplier_name)} className="rounded-lg bg-emerald-600 hover:bg-emerald-700 px-2.5 py-1 text-[10px] font-bold text-white">Pilih &amp; Buat PO</button>
                        ) : null}
                      </td>
                    </tr>
                  ))}
                  {(detail.quotes ?? []).length === 0 && (
                    <tr><td colSpan={5} className="py-6 text-center text-slate-400">Belum ada penawaran masuk dari supplier.</td></tr>
                  )}
                </tbody>
              </table>
            </>
          )}
        </div>
      </div>

      <DocumentFlowDrawer open={flowTarget !== null} docType="RFQ" docId={flowTarget?.docId ?? ''} docNo={flowTarget?.docNo} onClose={() => setFlowTarget(null)} />
    </div>
  );
}
