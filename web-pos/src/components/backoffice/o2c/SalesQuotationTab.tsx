import { useState, type FormEvent } from 'react';
import { useQuery } from '@tanstack/react-query';
import { ArrowRight, GitBranch, Loader2, Plus, Printer, Trash2 } from 'lucide-react';
import { APIError } from '../../../lib/api';
import { backofficeApi, type O2CLinePayload, type SalesQuotation } from '../../../lib/backofficeApi';
import { formatCurrency } from '../../../lib/format';
import { DocumentFlowDrawer } from '../../common/DocumentFlowDrawer';
import { useCurrentMenuAccess } from '../../common/MenuPermissionScope';

interface Props {
  onPrint: (sq: SalesQuotation) => void;
  onConvertedToSO: () => void;
}

export function SalesQuotationTab({ onPrint, onConvertedToSO }: Props) {
  const perms = useCurrentMenuAccess();
  const [formOpen, setFormOpen] = useState(false);
  const [warehouseId, setWarehouseId] = useState(0);
  const [custCode, setCustCode] = useState('');
  const [custName, setCustName] = useState('');
  const [custId, setCustId] = useState<number | undefined>();
  const [termDays, setTermDays] = useState(30);
  const [validUntil, setValidUntil] = useState('');
  const [taxPct, setTaxPct] = useState(11);
  const [notes, setNotes] = useState('');
  const [lines, setLines] = useState<O2CLinePayload[]>([{ kode_produk: '', qty: 1, unit_price: 0, discount_pct: 0 }]);
  const [saving, setSaving] = useState(false);
  const [feedback, setFeedback] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);
  const [flowTarget, setFlowTarget] = useState<{ docId: string; docNo: string } | null>(null);

  const listQ = useQuery({ queryKey: ['o2c-quotations'], queryFn: () => backofficeApi.listQuotations() });
  const whQ = useQuery({ queryKey: ['bo-warehouses'], queryFn: () => backofficeApi.listWarehouses() });
  const custQ = useQuery({ queryKey: ['erp-partner-customers-mini'], queryFn: () => backofficeApi.listCustomerCreditProfiles({ limit: 150 }) });

  const pickCustomer = (id: number) => {
    const found = (custQ.data ?? []).find((c) => c.customer_id === id);
    if (found) {
      setCustId(found.customer_id);
      setCustCode(found.kode_customer);
      setCustName(found.nama_customer);
      setTermDays(found.payment_term_days || 0);
    }
  };

  const handleCreate = async (e: FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setFeedback(null);
    try {
      const sq = await backofficeApi.createQuotation({
        warehouse_id: warehouseId || undefined,
        customer_id: custId,
        kode_customer: custCode.trim(),
        customer_name: custName.trim(),
        payment_term_days: Number(termDays) || 0,
        valid_until: validUntil || undefined,
        tax_pct: Number(taxPct) || 0,
        notes: notes.trim() || undefined,
        items: lines.filter((l) => l.kode_produk.trim() && l.qty > 0),
      });
      setFeedback({ type: 'ok', text: `Penawaran ${sq.quotation_no} berhasil dibuat.` });
      setFormOpen(false);
      setLines([{ kode_produk: '', qty: 1, unit_price: 0, discount_pct: 0 }]);
      void listQ.refetch();
    } catch (err) {
      setFeedback({ type: 'err', text: err instanceof APIError ? err.message : 'Gagal membuat penawaran.' });
    } finally {
      setSaving(false);
    }
  };

  const handleConvert = async (sq: SalesQuotation) => {
    const targetWh = sq.warehouse_id || (whQ.data?.items?.[0]?.warehouse_id ?? 0);
    if (!targetWh) {
      setFeedback({ type: 'err', text: 'Pilih gudang pengiriman pada form atau buat master gudang terlebih dahulu.' });
      return;
    }
    try {
      const so = await backofficeApi.convertQuotationToSO(sq.quotation_id, targetWh);
      setFeedback({ type: 'ok', text: `Penawaran ${sq.quotation_no} dikonversi menjadi Sales Order ${so.so_no}.` });
      void listQ.refetch();
      onConvertedToSO();
    } catch (err) {
      setFeedback({ type: 'err', text: err instanceof APIError ? err.message : 'Gagal konversi ke SO.' });
    }
  };

  const handlePrint = async (sq: SalesQuotation) => {
    const full = await backofficeApi.getQuotation(sq.quotation_id);
    onPrint(full);
  };

  return (
    <div className="space-y-4 text-xs">
      <div className="flex items-center justify-between">
        <div className="font-bold text-sm text-slate-800 dark:text-slate-100">Penawaran Harga (Sales Quotation)</div>
        {perms.canAdd && (
          <button
            type="button"
            onClick={() => setFormOpen((v) => !v)}
            className="inline-flex items-center gap-1.5 rounded-xl bg-indigo-600 hover:bg-indigo-700 px-3.5 py-2 font-bold text-white"
          >
            <Plus className="h-3.5 w-3.5" /> Buat SQ Baru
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
            <select onChange={(e) => pickCustomer(Number(e.target.value))} className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2">
              <option value={0}>— Pilih Customer B2B —</option>
              {(custQ.data ?? []).map((c) => (
                <option key={c.customer_id} value={c.customer_id}>{c.nama_customer} ({c.kode_customer})</option>
              ))}
            </select>
            <input required value={custCode} onChange={(e) => setCustCode(e.target.value)} placeholder="Kode Customer" className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 font-mono" />
            <input required value={custName} onChange={(e) => setCustName(e.target.value)} placeholder="Nama Customer" className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2" />
            <select value={warehouseId} onChange={(e) => setWarehouseId(Number(e.target.value))} className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2">
              <option value={0}>Gudang Pengiriman (Opsional)</option>
              {(whQ.data?.items ?? []).map((w) => (
                <option key={w.warehouse_id} value={w.warehouse_id}>{w.warehouse_code} — {w.warehouse_name}</option>
              ))}
            </select>
            <input type="date" value={validUntil} onChange={(e) => setValidUntil(e.target.value)} className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2" />
            <input type="number" min={0} value={termDays} onChange={(e) => setTermDays(Number(e.target.value))} placeholder="TOP (Hari)" className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2" />
            <input type="number" min={0} value={taxPct} onChange={(e) => setTaxPct(Number(e.target.value))} placeholder="PPN (%)" className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2" />
            <input value={notes} onChange={(e) => setNotes(e.target.value)} placeholder="Catatan..." className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2" />
          </div>
          <div className="space-y-2">
            {lines.map((l, i) => (
              <div key={i} className="grid grid-cols-12 gap-2">
                <input required placeholder="Kode Produk / SKU" value={l.kode_produk} onChange={(e) => setLines(lines.map((x, j) => (j === i ? { ...x, kode_produk: e.target.value } : x)))} className="col-span-3 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2.5 py-1.5 font-mono" />
                <input type="number" min={0.01} step="any" placeholder="Qty" value={l.qty} onChange={(e) => setLines(lines.map((x, j) => (j === i ? { ...x, qty: Number(e.target.value) } : x)))} className="col-span-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2.5 py-1.5" />
                <input type="number" min={0} placeholder="Harga" value={l.unit_price} onChange={(e) => setLines(lines.map((x, j) => (j === i ? { ...x, unit_price: Number(e.target.value) } : x)))} className="col-span-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2.5 py-1.5 font-mono" />
                <input type="number" min={0} max={100} placeholder="Disc%" value={l.discount_pct ?? 0} onChange={(e) => setLines(lines.map((x, j) => (j === i ? { ...x, discount_pct: Number(e.target.value) } : x)))} className="col-span-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2.5 py-1.5" />
                <button
                  type="button"
                  title="Evaluasi Pricelist Multi-Tier"
                  onClick={async () => {
                    if (!l.kode_produk.trim()) return;
                    try {
                      const res = await backofficeApi.evaluatePricelist({
                        kode_produk: l.kode_produk.trim(),
                        qty: Number(l.qty) || 1,
                        sales_channel: 'B2B',
                      });
                      setLines(lines.map((x, j) => (j === i ? { ...x, unit_price: res.base_price, discount_pct: res.effective_disc_pct } : x)));
                      setFeedback({ type: 'ok', text: `${res.kode_produk}: ${res.explanation} (Net: ${formatCurrency(res.net_unit_price)})` });
                    } catch (err) {
                      setFeedback({ type: 'err', text: err instanceof APIError ? err.message : 'Gagal cek pricelist.' });
                    }
                  }}
                  className="col-span-2 rounded-lg border border-indigo-200 bg-indigo-50 text-indigo-700 hover:bg-indigo-100 px-2 py-1 text-[10px] font-bold"
                >
                  Cek Pricelist
                </button>
                <button type="button" onClick={() => setLines(lines.filter((_, j) => j !== i))} className="col-span-1 rounded-lg border border-rose-200 text-rose-600 flex items-center justify-center"><Trash2 className="h-3.5 w-3.5" /></button>
              </div>
            ))}
            <button type="button" onClick={() => setLines([...lines, { kode_produk: '', qty: 1, unit_price: 0, discount_pct: 0 }])} className="text-indigo-600 font-bold">+ Tambah Baris</button>
          </div>
          <div className="flex justify-end gap-2">
            <button type="button" onClick={() => setFormOpen(false)} className="rounded-xl border border-slate-300 px-3 py-1.5">Batal</button>
            <button type="submit" disabled={saving} className="inline-flex items-center gap-1.5 rounded-xl bg-indigo-600 text-white px-4 py-1.5 font-bold">
              {saving && <Loader2 className="h-3.5 w-3.5 animate-spin" />} Simpan SQ
            </button>
          </div>
        </form>
      )}

      <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 overflow-x-auto">
        <table className="w-full text-left">
          <thead className="border-b border-slate-200 dark:border-slate-800 text-[11px] uppercase text-slate-500">
            <tr>
              <th className="py-2 pr-3">No. SQ / Tgl</th>
              <th className="py-2 pr-3">Pelanggan</th>
              <th className="py-2 pr-3 text-right">Total</th>
              <th className="py-2 pr-3">Status</th>
              <th className="py-2 text-right">Aksi</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100 dark:divide-slate-800/70">
            {(listQ.data ?? []).map((sq) => (
              <tr key={sq.quotation_id}>
                <td className="py-2 pr-3"><div className="font-mono font-bold text-indigo-600">{sq.quotation_no}</div><div className="text-[10px] text-slate-400">{sq.quotation_date}</div></td>
                <td className="py-2 pr-3"><div className="font-semibold">{sq.customer_name}</div><div className="font-mono text-[10px] text-slate-400">{sq.kode_customer}</div></td>
                <td className="py-2 pr-3 text-right font-mono font-bold">{formatCurrency(sq.grand_total)}</td>
                <td className="py-2 pr-3"><span className="rounded bg-slate-100 dark:bg-slate-800 px-2 py-0.5 text-[10px] font-bold">{sq.status}</span></td>
                <td className="py-2 text-right">
                  <div className="inline-flex items-center gap-1">
                    {sq.status !== 'CONVERTED' && sq.status !== 'CANCELLED' && perms.canEdit && (
                      <button type="button" onClick={() => void handleConvert(sq)} className="inline-flex items-center gap-1 rounded-lg bg-emerald-600 hover:bg-emerald-700 px-2.5 py-1 text-[10px] font-bold text-white">
                        <ArrowRight className="h-3 w-3" /> Ke SO
                      </button>
                    )}
                    <button type="button" onClick={() => void handlePrint(sq)} className="rounded-lg border border-slate-200 dark:border-slate-700 p-1.5" title="Cetak SQ"><Printer className="h-3.5 w-3.5" /></button>
                    <button type="button" onClick={() => setFlowTarget({ docId: String(sq.quotation_id), docNo: sq.quotation_no })} className="rounded-lg border border-slate-200 dark:border-slate-700 p-1.5" title="Alur Dokumen"><GitBranch className="h-3.5 w-3.5" /></button>
                  </div>
                </td>
              </tr>
            ))}
            {!listQ.isLoading && (listQ.data ?? []).length === 0 && (
              <tr><td colSpan={5} className="py-8 text-center text-slate-400">Belum ada penawaran harga (SQ).</td></tr>
            )}
          </tbody>
        </table>
      </div>

      <DocumentFlowDrawer open={flowTarget !== null} docType="SQ" docId={flowTarget?.docId ?? ''} docNo={flowTarget?.docNo} onClose={() => setFlowTarget(null)} />
    </div>
  );
}
