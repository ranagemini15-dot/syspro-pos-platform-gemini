import { lazy, Suspense, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { CheckCircle2, Eye, PackageCheck, Plus, Printer, Trash2, X, XCircle } from 'lucide-react';
import { backofficeApi, type PurchaseOrder, type WarehouseItem } from '../../../lib/backofficeApi';
import { formatCurrency } from '../../../lib/format';
import type { PrintableDocument } from '../../common/PrintDocumentViewer';
import { useBrandingStore } from '../../../store/brandingStore';
import { buildPurchaseOrderPrintableDoc } from './scmPrintDocs';

const PrintDocumentViewer = lazy(() =>
  import('../../common/PrintDocumentViewer').then((m) => ({ default: m.PrintDocumentViewer })),
);

interface SCMPurchaseOrderTabProps {
  warehouses: WarehouseItem[];
  onStartGRNFromPO: (poId: number) => void;
}

interface DraftLine {
  kode_produk: string;
  qty_ordered: number;
  unit_cost: number;
}

const STATUS_BADGE: Record<string, string> = {
  DRAFT: 'bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-300',
  APPROVED: 'bg-indigo-100 text-indigo-700 dark:bg-indigo-950/60 dark:text-indigo-300',
  PARTIAL_RECEIVED: 'bg-amber-100 text-amber-700 dark:bg-amber-950/60 dark:text-amber-300',
  RECEIVED: 'bg-emerald-100 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300',
  CANCELLED: 'bg-rose-100 text-rose-700 dark:bg-rose-950/60 dark:text-rose-300',
};

export function SCMPurchaseOrderTab({ warehouses, onStartGRNFromPO }: SCMPurchaseOrderTabProps) {
  const qc = useQueryClient();
  const [statusFilter, setStatusFilter] = useState('ALL');
  const [search, setSearch] = useState('');
  const [creating, setCreating] = useState(false);
  const [selectedPoId, setSelectedPoId] = useState<number | null>(null);
  const [printDocs, setPrintDocs] = useState<PrintableDocument[] | null>(null);
  const [errMsg, setErrMsg] = useState<string | null>(null);
  const branding = useBrandingStore((s) => s.branding);
  const { data: org } = useQuery({
    queryKey: ['bo-org-hierarchy'],
    queryFn: backofficeApi.orgHierarchy,
    staleTime: 60_000,
  });

  const handlePrintPO = async (id: number) => {
    try {
      const full = await backofficeApi.getPurchaseOrder(id);
      setPrintDocs([buildPurchaseOrderPrintableDoc(full, { org, branding, warehouses })]);
    } catch (e) {
      setErrMsg(e instanceof Error ? e.message : 'Gagal memuat dokumen cetak PO');
    }
  };

  const [warehouseId, setWarehouseId] = useState<number>(warehouses[0]?.warehouse_id ?? 0);
  const [kodeSuplier, setKodeSuplier] = useState('');
  const [expectedDate, setExpectedDate] = useState('');
  const [autoApprove, setAutoApprove] = useState(true);
  const [notes, setNotes] = useState('');
  const [lines, setLines] = useState<DraftLine[]>([{ kode_produk: '', qty_ordered: 1, unit_cost: 0 }]);

  const { data: poRes, isLoading } = useQuery({
    queryKey: ['bo-scm-pos', statusFilter, search],
    queryFn: () => backofficeApi.listPurchaseOrders({ status: statusFilter, q: search }),
  });
  const { data: suppliersRes } = useQuery({
    queryKey: ['bo-suppliers-scm'],
    queryFn: () => backofficeApi.listSuppliers(),
    staleTime: 60_000,
  });
  const { data: productsRes } = useQuery({
    queryKey: ['bo-products-scm-pick'],
    queryFn: () => backofficeApi.listProducts({ status_aktif: 'Y', limit: 500 }),
    staleTime: 60_000,
  });
  const { data: poDetail } = useQuery({
    queryKey: ['bo-scm-po-detail', selectedPoId],
    queryFn: () => backofficeApi.getPurchaseOrder(selectedPoId!),
    enabled: Boolean(selectedPoId),
  });

  const createMut = useMutation({
    mutationFn: backofficeApi.createPurchaseOrder,
    onSuccess: (created) => {
      setCreating(false);
      setErrMsg(null);
      setSelectedPoId(created.po_id);
      setLines([{ kode_produk: '', qty_ordered: 1, unit_cost: 0 }]);
      setNotes('');
      void qc.invalidateQueries({ queryKey: ['bo-scm-pos'] });
    },
    onError: (e: Error) => setErrMsg(e.message || 'Gagal membuat Purchase Order'),
  });

  const statusMut = useMutation({
    mutationFn: ({ id, st }: { id: number; st: string }) => backofficeApi.updatePurchaseOrderStatus(id, st),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ['bo-scm-pos'] });
      void qc.invalidateQueries({ queryKey: ['bo-scm-po-detail'] });
    },
  });

  const suppliers = suppliersRes?.items ?? [];
  const products = productsRes?.items ?? [];
  const rows = poRes?.items ?? [];

  const handleSubmit = () => {
    const wh = warehouseId || warehouses[0]?.warehouse_id || 0;
    const validLines = lines.filter((l) => l.kode_produk.trim() && l.qty_ordered > 0);
    if (!wh || !kodeSuplier || validLines.length === 0) {
      setErrMsg('Gudang tujuan, supplier, dan minimal 1 produk wajib diisi.');
      return;
    }
    createMut.mutate({
      warehouse_id: wh,
      kode_suplier: kodeSuplier,
      expected_date: expectedDate || undefined,
      auto_approve: autoApprove,
      notes,
      items: validLines,
    });
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2">
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Cari No. PO / Supplier..."
            className="rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-xs w-56"
          />
          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
            className="rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-xs"
          >
            <option value="ALL">Semua Status</option>
            <option value="DRAFT">Draft</option>
            <option value="APPROVED">Approved (Siap Terima)</option>
            <option value="PARTIAL_RECEIVED">Diterima Sebagian</option>
            <option value="RECEIVED">Selesai Diterima</option>
            <option value="CANCELLED">Dibatalkan</option>
          </select>
        </div>

        <button
          type="button"
          onClick={() => {
            setErrMsg(null);
            setWarehouseId((prev) => prev || warehouses[0]?.warehouse_id || 0);
            setCreating((v) => !v);
          }}
          className="inline-flex items-center gap-1.5 rounded-xl bg-indigo-600 px-4 py-2 text-xs font-bold text-white hover:bg-indigo-700 shadow-sm"
        >
          {creating ? <X className="h-3.5 w-3.5" /> : <Plus className="h-3.5 w-3.5" />}
          {creating ? 'Tutup Form PO' : 'Buat Purchase Order (PO)'}
        </button>
      </div>

      {errMsg && (
        <div className="rounded-xl border border-rose-200 dark:border-rose-800 bg-rose-50 dark:bg-rose-950/40 px-4 py-2.5 text-xs text-rose-700 dark:text-rose-300">
          {errMsg}
        </div>
      )}

      {creating && (
        <div className="rounded-2xl border border-indigo-200 dark:border-indigo-900 bg-white dark:bg-slate-900 p-4 space-y-4 shadow-sm">
          <div className="font-extrabold text-sm text-indigo-900 dark:text-indigo-200">Form Purchase Order Baru ke Supplier</div>
          <div className="grid grid-cols-1 md:grid-cols-4 gap-3">
            <div>
              <label className="block text-[11px] font-bold mb-1">Gudang Tujuan *</label>
              <select
                value={warehouseId || warehouses[0]?.warehouse_id || ''}
                onChange={(e) => setWarehouseId(Number(e.target.value))}
                className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2.5 py-2 text-xs"
              >
                {warehouses.map((w) => (
                  <option key={w.warehouse_id} value={w.warehouse_id}>
                    {w.warehouse_code} — {w.warehouse_name}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-[11px] font-bold mb-1">Supplier *</label>
              <select
                value={kodeSuplier}
                onChange={(e) => setKodeSuplier(e.target.value)}
                className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2.5 py-2 text-xs"
              >
                <option value="">-- Pilih Supplier --</option>
                {suppliers.map((s) => (
                  <option key={s.kode_suplier} value={s.kode_suplier}>
                    {s.kode_suplier} — {s.nama_suplier}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-[11px] font-bold mb-1">Estimasi Tiba</label>
              <input
                type="date"
                value={expectedDate}
                onChange={(e) => setExpectedDate(e.target.value)}
                className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2.5 py-2 text-xs"
              />
            </div>
            <div>
              <label className="block text-[11px] font-bold mb-1">Catatan</label>
              <input
                type="text"
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                placeholder="No. referensi / catatan kirim..."
                className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2.5 py-2 text-xs"
              />
            </div>
          </div>

          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <span className="text-xs font-bold text-slate-700 dark:text-slate-200">Item Barang Dipesan</span>
              <button
                type="button"
                onClick={() => setLines([...lines, { kode_produk: '', qty_ordered: 1, unit_cost: 0 }])}
                className="inline-flex items-center gap-1 rounded-lg border border-indigo-300 dark:border-indigo-700 px-2.5 py-1 text-[11px] font-bold text-indigo-700 dark:text-indigo-300"
              >
                <Plus className="h-3 w-3" /> Tambah Baris
              </button>
            </div>
            {lines.map((ln, idx) => (
              <div key={idx} className="grid grid-cols-12 gap-2 items-center">
                <select
                  value={ln.kode_produk}
                  onChange={(e) => {
                    const code = e.target.value;
                    const p = products.find((x) => x.kode_produk === code);
                    const next = [...lines];
                    next[idx] = { ...ln, kode_produk: code, unit_cost: p?.hpp ?? ln.unit_cost };
                    setLines(next);
                  }}
                  className="col-span-6 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2.5 py-1.5 text-xs"
                >
                  <option value="">-- Pilih Produk --</option>
                  {products.map((p) => (
                    <option key={p.kode_produk} value={p.kode_produk}>
                      {p.kode_produk} — {p.nama_produk}
                    </option>
                  ))}
                </select>
                <input
                  type="number"
                  min={1}
                  value={ln.qty_ordered}
                  onChange={(e) => {
                    const next = [...lines];
                    next[idx] = { ...ln, qty_ordered: Number(e.target.value) || 0 };
                    setLines(next);
                  }}
                  placeholder="Qty"
                  className="col-span-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2.5 py-1.5 text-xs text-right"
                />
                <input
                  type="number"
                  min={0}
                  value={ln.unit_cost}
                  onChange={(e) => {
                    const next = [...lines];
                    next[idx] = { ...ln, unit_cost: Number(e.target.value) || 0 };
                    setLines(next);
                  }}
                  placeholder="Harga Beli (HPP)"
                  className="col-span-3 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2.5 py-1.5 text-xs text-right"
                />
                <button
                  type="button"
                  onClick={() => setLines(lines.filter((_, i) => i !== idx))}
                  disabled={lines.length === 1}
                  className="col-span-1 flex justify-center rounded-lg p-1.5 text-rose-500 hover:bg-rose-50 disabled:opacity-30"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                </button>
              </div>
            ))}
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-slate-100 dark:border-slate-800">
            <label className="inline-flex items-center gap-2 text-xs font-medium cursor-pointer">
              <input
                type="checkbox"
                checked={autoApprove}
                onChange={(e) => setAutoApprove(e.target.checked)}
                className="h-4 w-4 rounded border-slate-300 text-indigo-600"
              />
              Langsung Approve PO (siap terima barang / GRN)
            </label>
            <div className="flex items-center gap-3">
              <span className="text-xs font-extrabold text-slate-800 dark:text-white">
                Estimasi Total: {formatCurrency(lines.reduce((a, b) => a + b.qty_ordered * b.unit_cost, 0))}
              </span>
              <button
                type="button"
                disabled={createMut.isPending}
                onClick={handleSubmit}
                className="rounded-xl bg-indigo-600 px-4 py-2 text-xs font-bold text-white hover:bg-indigo-700 disabled:opacity-50"
              >
                {createMut.isPending ? 'Menyimpan...' : 'Simpan Purchase Order'}
              </button>
            </div>
          </div>
        </div>
      )}

      <div className="overflow-x-auto rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900">
        <table className="min-w-full divide-y divide-slate-200 dark:divide-slate-800 text-xs">
          <thead className="bg-slate-50 dark:bg-slate-800/70">
            <tr>
              <th className="px-3 py-2.5 text-left font-bold">No. PO</th>
              <th className="px-3 py-2.5 text-left font-bold">Tanggal</th>
              <th className="px-3 py-2.5 text-left font-bold">Supplier</th>
              <th className="px-3 py-2.5 text-left font-bold">Entitas / Gudang</th>
              <th className="px-3 py-2.5 text-right font-bold">Progress Terima</th>
              <th className="px-3 py-2.5 text-right font-bold">Grand Total</th>
              <th className="px-3 py-2.5 text-center font-bold">Status</th>
              <th className="px-3 py-2.5 text-right font-bold">Aksi</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
            {isLoading ? (
              <tr>
                <td colSpan={8} className="px-4 py-8 text-center text-slate-400">Memuat Purchase Order...</td>
              </tr>
            ) : rows.length === 0 ? (
              <tr>
                <td colSpan={8} className="px-4 py-8 text-center text-slate-400">
                  Belum ada Purchase Order. Klik &ldquo;Buat Purchase Order (PO)&rdquo; untuk memulai pengadaan ke supplier.
                </td>
              </tr>
            ) : (
              rows.map((po: PurchaseOrder) => (
                <tr key={po.po_id} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40">
                  <td className="px-3 py-2.5 font-mono font-bold text-slate-900 dark:text-white">{po.po_no}</td>
                  <td className="px-3 py-2.5 text-slate-600 dark:text-slate-300">{po.po_date}</td>
                  <td className="px-3 py-2.5">
                    <div className="font-semibold text-slate-800 dark:text-slate-100">{po.supplier_name}</div>
                    <div className="text-[10px] font-mono text-slate-400">{po.kode_suplier}</div>
                  </td>
                  <td className="px-3 py-2.5">
                    <div className="font-medium text-slate-800 dark:text-slate-200">{po.warehouse_name}</div>
                    <div className="text-[10px] text-slate-400">{po.entity_name}</div>
                  </td>
                  <td className="px-3 py-2.5 text-right font-mono">
                    {po.total_received ?? 0} / {po.total_ordered ?? 0}
                  </td>
                  <td className="px-3 py-2.5 text-right font-bold tabular-nums">{formatCurrency(po.grand_total)}</td>
                  <td className="px-3 py-2.5 text-center">
                    <span className={`inline-flex rounded-full px-2 py-0.5 text-[10px] font-bold ${STATUS_BADGE[po.status] ?? 'bg-slate-100'}`}>
                      {po.status}
                    </span>
                    {po.status !== 'DRAFT' && (
                      <div className="mt-1">
                        <span
                          className={`inline-flex rounded-full px-1.5 py-0.5 text-[9px] font-bold ${
                            po.supplier_ack_status === 'ACKNOWLEDGED'
                              ? 'bg-emerald-50 text-emerald-700 dark:bg-emerald-950/50 dark:text-emerald-300'
                              : po.supplier_ack_status === 'PARTIAL_ACK'
                                ? 'bg-sky-50 text-sky-700 dark:bg-sky-950/50 dark:text-sky-300'
                                : po.supplier_ack_status === 'REJECTED'
                                  ? 'bg-rose-50 text-rose-700 dark:bg-rose-950/50 dark:text-rose-300'
                                  : 'bg-amber-50 text-amber-700 dark:bg-amber-950/50 dark:text-amber-300'
                          }`}
                        >
                          {po.supplier_ack_status === 'ACKNOWLEDGED'
                            ? `Supplier OK${po.supplier_eta_date ? ` · ETA ${po.supplier_eta_date}` : ''}`
                            : po.supplier_ack_status === 'PARTIAL_ACK'
                              ? 'Supplier Parsial'
                              : po.supplier_ack_status === 'REJECTED'
                                ? 'Ditolak Supplier'
                                : 'Menunggu Konfirmasi Supplier'}
                        </span>
                      </div>
                    )}
                  </td>
                  <td className="px-3 py-2.5 text-right whitespace-nowrap">
                    <div className="inline-flex items-center gap-1">
                      <button
                        type="button"
                        onClick={() => setSelectedPoId(po.po_id)}
                        title="Lihat Detail"
                        className="rounded-lg p-1.5 text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800"
                      >
                        <Eye className="h-3.5 w-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => void handlePrintPO(po.po_id)}
                        title="Cetak / Export PDF Purchase Order untuk dikirim ke Supplier"
                        className="inline-flex items-center gap-1 rounded-lg bg-indigo-50 dark:bg-indigo-950/60 px-2 py-1 text-[11px] font-bold text-indigo-700 dark:text-indigo-300 hover:bg-indigo-100"
                      >
                        <Printer className="h-3 w-3" /> Cetak PO
                      </button>
                      {po.status === 'DRAFT' && (
                        <button
                          type="button"
                          onClick={() => statusMut.mutate({ id: po.po_id, st: 'APPROVED' })}
                          title="Approve PO"
                          className="rounded-lg p-1.5 text-emerald-600 hover:bg-emerald-50 dark:hover:bg-emerald-950/50"
                        >
                          <CheckCircle2 className="h-3.5 w-3.5" />
                        </button>
                      )}
                      {(po.status === 'APPROVED' || po.status === 'PARTIAL_RECEIVED') && (
                        <button
                          type="button"
                          onClick={() => onStartGRNFromPO(po.po_id)}
                          className="inline-flex items-center gap-1 rounded-lg bg-emerald-600 px-2.5 py-1 text-[11px] font-bold text-white hover:bg-emerald-700"
                        >
                          <PackageCheck className="h-3 w-3" /> Terima GRN
                        </button>
                      )}
                      {po.status === 'DRAFT' && (
                        <button
                          type="button"
                          onClick={() => statusMut.mutate({ id: po.po_id, st: 'CANCELLED' })}
                          title="Batalkan PO"
                          className="rounded-lg p-1.5 text-rose-500 hover:bg-rose-50"
                        >
                          <XCircle className="h-3.5 w-3.5" />
                        </button>
                      )}
                    </div>
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>

      {poDetail && (
        <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 space-y-3">
          <div className="flex items-center justify-between">
            <div className="font-bold text-xs text-slate-900 dark:text-white">
              Detail Item PO: <span className="font-mono text-indigo-600">{poDetail.po_no}</span> — {poDetail.supplier_name}
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setPrintDocs([buildPurchaseOrderPrintableDoc(poDetail, { org, branding, warehouses })])}
                className="inline-flex items-center gap-1 rounded-lg bg-indigo-600 px-3 py-1 text-[11px] font-bold text-white hover:bg-indigo-700"
              >
                <Printer className="h-3 w-3" /> Cetak / PDF Purchase Order
              </button>
              <button type="button" onClick={() => setSelectedPoId(null)} className="text-slate-400 hover:text-slate-700">
                <X className="h-4 w-4" />
              </button>
            </div>
          </div>
          <div className="overflow-x-auto">
            <table className="min-w-full text-xs divide-y divide-slate-100 dark:divide-slate-800">
              <thead>
                <tr className="text-slate-500">
                  <th className="py-1.5 text-left">Produk</th>
                  <th className="py-1.5 text-right">Dipesan</th>
                  <th className="py-1.5 text-right">Sudah Diterima</th>
                  <th className="py-1.5 text-right">Harga Beli</th>
                  <th className="py-1.5 text-right">Subtotal</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {(poDetail.items ?? []).map((it) => (
                  <tr key={it.po_item_id}>
                    <td className="py-1.5 font-medium">{it.kode_produk} — {it.nama_produk}</td>
                    <td className="py-1.5 text-right font-mono">{it.qty_ordered}</td>
                    <td className="py-1.5 text-right font-mono text-emerald-600 font-bold">{it.qty_received}</td>
                    <td className="py-1.5 text-right tabular-nums">{formatCurrency(it.unit_cost)}</td>
                    <td className="py-1.5 text-right font-bold tabular-nums">{formatCurrency(it.line_total)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {printDocs && (
        <Suspense fallback={null}>
          <PrintDocumentViewer
            open={Boolean(printDocs)}
            documents={printDocs}
            defaultPaper="A4_PORTRAIT"
            onClose={() => setPrintDocs(null)}
          />
        </Suspense>
      )}
    </div>
  );
}
