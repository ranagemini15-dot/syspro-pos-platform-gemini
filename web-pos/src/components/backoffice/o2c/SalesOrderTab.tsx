import { useState, type FormEvent } from 'react';
import { useQuery } from '@tanstack/react-query';
import { CheckCircle2, GitBranch, Loader2, Plus, Printer, Trash2, Truck, XCircle } from 'lucide-react';
import { APIError } from '../../../lib/api';
import { backofficeApi, type O2CLinePayload, type SalesOrder } from '../../../lib/backofficeApi';
import { formatCurrency } from '../../../lib/format';
import { DocumentFlowDrawer } from '../../common/DocumentFlowDrawer';
import { useCurrentMenuAccess } from '../../common/MenuPermissionScope';

interface Props {
  onPrint: (so: SalesOrder) => void;
  onCreatedDO: () => void;
}

export function SalesOrderTab({ onPrint, onCreatedDO }: Props) {
  const perms = useCurrentMenuAccess();
  const [formOpen, setFormOpen] = useState(false);
  const [warehouseId, setWarehouseId] = useState(0);
  const [custId, setCustId] = useState<number | undefined>();
  const [custCode, setCustCode] = useState('');
  const [custName, setCustName] = useState('');
  const [custPONo, setCustPONo] = useState('');
  const [shipAddr, setShipAddr] = useState('');
  const [termDays, setTermDays] = useState(30);
  const [taxPct, setTaxPct] = useState(11);
  const [lines, setLines] = useState<O2CLinePayload[]>([{ kode_produk: '', qty: 1, unit_price: 0, discount_pct: 0 }]);
  const [saving, setSaving] = useState(false);
  const [feedback, setFeedback] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);
  const [flowTarget, setFlowTarget] = useState<{ docId: string; docNo: string } | null>(null);

  const listQ = useQuery({ queryKey: ['o2c-orders'], queryFn: () => backofficeApi.listSalesOrders() });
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
      const so = await backofficeApi.createSalesOrder({
        warehouse_id: Number(warehouseId),
        customer_id: custId,
        kode_customer: custCode.trim(),
        customer_name: custName.trim(),
        customer_po_no: custPONo.trim() || undefined,
        shipping_address: shipAddr.trim() || undefined,
        payment_term_days: Number(termDays) || 0,
        tax_pct: Number(taxPct) || 0,
        items: lines.filter((l) => l.kode_produk.trim() && l.qty > 0),
      });
      setFeedback({ type: 'ok', text: `Sales Order ${so.so_no} dibuat (Cek Kredit: ${so.credit_check_status}).` });
      setFormOpen(false);
      void listQ.refetch();
    } catch (err) {
      setFeedback({ type: 'err', text: err instanceof APIError ? err.message : 'Gagal membuat SO.' });
    } finally {
      setSaving(false);
    }
  };

  const handleConfirm = async (so: SalesOrder) => {
    try {
      const upd = await backofficeApi.confirmSalesOrder(so.so_id);
      setFeedback({ type: 'ok', text: `SO ${upd.so_no} dikonfirmasi & stok di-reserve.` });
      void listQ.refetch();
    } catch (err) {
      setFeedback({ type: 'err', text: err instanceof APIError ? err.message : 'Gagal konfirmasi SO.' });
    }
  };

  const handleCancel = async (so: SalesOrder) => {
    if (!window.confirm(`Batalkan SO ${so.so_no}?`)) return;
    try {
      await backofficeApi.cancelSalesOrder(so.so_id);
      void listQ.refetch();
    } catch (err) {
      setFeedback({ type: 'err', text: err instanceof APIError ? err.message : 'Gagal membatalkan SO.' });
    }
  };

  const handleCreateDO = async (so: SalesOrder) => {
    try {
      const doDoc = await backofficeApi.createDeliveryOrder({ so_id: so.so_id });
      setFeedback({ type: 'ok', text: `Surat Jalan (DO) ${doDoc.do_no} berhasil dibuat dari SO ${so.so_no}.` });
      void listQ.refetch();
      onCreatedDO();
    } catch (err) {
      setFeedback({ type: 'err', text: err instanceof APIError ? err.message : 'Gagal membuat DO.' });
    }
  };

  return (
    <div className="space-y-4 text-xs">
      <div className="flex items-center justify-between">
        <div className="font-bold text-sm text-slate-800 dark:text-slate-100">Pesanan Penjualan (Sales Order)</div>
        {perms.canAdd && (
          <button type="button" onClick={() => setFormOpen((v) => !v)} className="inline-flex items-center gap-1.5 rounded-xl bg-indigo-600 hover:bg-indigo-700 px-3.5 py-2 font-bold text-white">
            <Plus className="h-3.5 w-3.5" /> Buat SO Baru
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
              <option value={0}>— Pilih Gudang Kirim * —</option>
              {(whQ.data?.items ?? []).map((w) => (
                <option key={w.warehouse_id} value={w.warehouse_id}>{w.warehouse_code} — {w.warehouse_name}</option>
              ))}
            </select>
            <select onChange={(e) => pickCustomer(Number(e.target.value))} className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2">
              <option value={0}>— Pilih Customer B2B —</option>
              {(custQ.data ?? []).map((c) => (
                <option key={c.customer_id} value={c.customer_id}>{c.nama_customer} ({c.kode_customer})</option>
              ))}
            </select>
            <input required value={custCode} onChange={(e) => setCustCode(e.target.value)} placeholder="Kode Customer" className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 font-mono" />
            <input required value={custName} onChange={(e) => setCustName(e.target.value)} placeholder="Nama Customer" className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2" />
            <input value={custPONo} onChange={(e) => setCustPONo(e.target.value)} placeholder="No. PO Pelanggan" className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 font-mono" />
            <input type="number" min={0} value={termDays} onChange={(e) => setTermDays(Number(e.target.value))} placeholder="TOP (Hari)" className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2" />
            <input type="number" min={0} value={taxPct} onChange={(e) => setTaxPct(Number(e.target.value))} placeholder="PPN (%)" className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2" />
            <input value={shipAddr} onChange={(e) => setShipAddr(e.target.value)} placeholder="Alamat Pengiriman" className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2" />
          </div>
          <div className="space-y-2">
            {lines.map((l, i) => (
              <div key={i} className="grid grid-cols-12 gap-2">
                <input required placeholder="Kode Produk / SKU" value={l.kode_produk} onChange={(e) => setLines(lines.map((x, j) => (j === i ? { ...x, kode_produk: e.target.value } : x)))} className="col-span-4 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2.5 py-1.5 font-mono" />
                <input type="number" min={0.01} step="any" value={l.qty} onChange={(e) => setLines(lines.map((x, j) => (j === i ? { ...x, qty: Number(e.target.value) } : x)))} className="col-span-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2.5 py-1.5" />
                <input type="number" min={0} value={l.unit_price} onChange={(e) => setLines(lines.map((x, j) => (j === i ? { ...x, unit_price: Number(e.target.value) } : x)))} className="col-span-3 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2.5 py-1.5 font-mono" />
                <input type="number" min={0} max={100} value={l.discount_pct ?? 0} onChange={(e) => setLines(lines.map((x, j) => (j === i ? { ...x, discount_pct: Number(e.target.value) } : x)))} className="col-span-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2.5 py-1.5" />
                <button type="button" onClick={() => setLines(lines.filter((_, j) => j !== i))} className="col-span-1 rounded-lg border border-rose-200 text-rose-600 flex items-center justify-center"><Trash2 className="h-3.5 w-3.5" /></button>
              </div>
            ))}
            <button type="button" onClick={() => setLines([...lines, { kode_produk: '', qty: 1, unit_price: 0, discount_pct: 0 }])} className="text-indigo-600 font-bold">+ Tambah Baris</button>
          </div>
          <div className="flex justify-end gap-2">
            <button type="button" onClick={() => setFormOpen(false)} className="rounded-xl border border-slate-300 px-3 py-1.5">Batal</button>
            <button type="submit" disabled={saving} className="inline-flex items-center gap-1.5 rounded-xl bg-indigo-600 text-white px-4 py-1.5 font-bold">
              {saving && <Loader2 className="h-3.5 w-3.5 animate-spin" />} Simpan SO
            </button>
          </div>
        </form>
      )}

      <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 overflow-x-auto">
        <table className="w-full text-left">
          <thead className="border-b border-slate-200 dark:border-slate-800 text-[11px] uppercase text-slate-500">
            <tr>
              <th className="py-2 pr-3">No. SO / Tgl</th>
              <th className="py-2 pr-3">Pelanggan</th>
              <th className="py-2 pr-3">Kredit</th>
              <th className="py-2 pr-3 text-right">Total</th>
              <th className="py-2 pr-3">Status</th>
              <th className="py-2 text-right">Aksi</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100 dark:divide-slate-800/70">
            {(listQ.data ?? []).map((so) => (
              <tr key={so.so_id}>
                <td className="py-2 pr-3"><div className="font-mono font-bold text-indigo-600">{so.so_no}</div><div className="text-[10px] text-slate-400">{so.order_date}</div></td>
                <td className="py-2 pr-3"><div className="font-semibold">{so.customer_name}</div><div className="text-[10px] text-slate-400">{so.warehouse_name}</div></td>
                <td className="py-2 pr-3">
                  <span className={`rounded px-1.5 py-0.5 text-[10px] font-bold ${so.credit_check_status === 'HOLD_BLOCKED' ? 'bg-rose-100 text-rose-700' : so.credit_check_status === 'OVER_LIMIT' ? 'bg-amber-100 text-amber-800' : 'bg-emerald-100 text-emerald-700'}`}>
                    {so.credit_check_status}
                  </span>
                </td>
                <td className="py-2 pr-3 text-right font-mono font-bold">{formatCurrency(so.grand_total)}</td>
                <td className="py-2 pr-3"><span className="rounded bg-slate-100 dark:bg-slate-800 px-2 py-0.5 text-[10px] font-bold">{so.status}</span></td>
                <td className="py-2 text-right">
                  <div className="inline-flex items-center gap-1">
                    {so.status === 'DRAFT' && perms.canEdit && (
                      <button type="button" onClick={() => void handleConfirm(so)} className="inline-flex items-center gap-1 rounded-lg bg-emerald-600 hover:bg-emerald-700 px-2 py-1 text-[10px] font-bold text-white">
                        <CheckCircle2 className="h-3 w-3" /> Konfirmasi
                      </button>
                    )}
                    {(so.status === 'CONFIRMED' || so.status === 'PARTIAL_DELIVERED') && perms.canAdd && (
                      <button type="button" onClick={() => void handleCreateDO(so)} className="inline-flex items-center gap-1 rounded-lg bg-indigo-600 hover:bg-indigo-700 px-2 py-1 text-[10px] font-bold text-white">
                        <Truck className="h-3 w-3" /> Buat DO
                      </button>
                    )}
                    {(so.status === 'DRAFT' || so.status === 'CONFIRMED') && perms.canDelete && (
                      <button type="button" onClick={() => void handleCancel(so)} className="rounded-lg border border-rose-200 p-1.5 text-rose-600" title="Batalkan"><XCircle className="h-3.5 w-3.5" /></button>
                    )}
                    <button type="button" onClick={async () => onPrint(await backofficeApi.getSalesOrder(so.so_id))} className="rounded-lg border border-slate-200 dark:border-slate-700 p-1.5" title="Cetak SO"><Printer className="h-3.5 w-3.5" /></button>
                    <button type="button" onClick={() => setFlowTarget({ docId: String(so.so_id), docNo: so.so_no })} className="rounded-lg border border-slate-200 dark:border-slate-700 p-1.5" title="Alur Dokumen"><GitBranch className="h-3.5 w-3.5" /></button>
                  </div>
                </td>
              </tr>
            ))}
            {!listQ.isLoading && (listQ.data ?? []).length === 0 && (
              <tr><td colSpan={6} className="py-8 text-center text-slate-400">Belum ada Sales Order (SO).</td></tr>
            )}
          </tbody>
        </table>
      </div>

      <DocumentFlowDrawer open={flowTarget !== null} docType="SO" docId={flowTarget?.docId ?? ''} docNo={flowTarget?.docNo} onClose={() => setFlowTarget(null)} />
    </div>
  );
}
