import { lazy, Suspense, useMemo, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { ArrowRightLeft, Building2, CheckCircle2, Eye, Plus, Printer, Send, Trash2, X } from 'lucide-react';
import { backofficeApi, type StockTransfer, type WarehouseItem } from '../../../lib/backofficeApi';
import { formatCurrency } from '../../../lib/format';
import type { PrintableDocument } from '../../common/PrintDocumentViewer';
import { useBrandingStore } from '../../../store/brandingStore';
import { buildStockTransferPrintableDoc } from './scmPrintDocs';

const PrintDocumentViewer = lazy(() =>
  import('../../common/PrintDocumentViewer').then((m) => ({ default: m.PrintDocumentViewer })),
);

interface SCMTransferTabProps {
  warehouses: WarehouseItem[];
}

interface TransferDraftLine {
  kode_produk: string;
  qty_requested: number;
  transfer_price: number;
}

const STATUS_BADGE: Record<string, string> = {
  DRAFT: 'bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-300',
  IN_TRANSIT: 'bg-amber-100 text-amber-700 dark:bg-amber-950/60 dark:text-amber-300',
  PARTIAL_RECEIVED: 'bg-sky-100 text-sky-700 dark:bg-sky-950/60 dark:text-sky-300',
  RECEIVED: 'bg-emerald-100 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300',
  CANCELLED: 'bg-rose-100 text-rose-700 dark:bg-rose-950/60 dark:text-rose-300',
};

export function SCMTransferTab({ warehouses }: SCMTransferTabProps) {
  const qc = useQueryClient();
  const [modeFilter, setModeFilter] = useState('ALL');
  const [statusFilter, setStatusFilter] = useState('ALL');
  const [creating, setCreating] = useState(false);
  const [selectedId, setSelectedId] = useState<number | null>(null);
  const [printDocs, setPrintDocs] = useState<PrintableDocument[] | null>(null);
  const [errMsg, setErrMsg] = useState<string | null>(null);
  const branding = useBrandingStore((s) => s.branding);
  const { data: org } = useQuery({
    queryKey: ['bo-org-hierarchy'],
    queryFn: backofficeApi.orgHierarchy,
    staleTime: 60_000,
  });

  const handlePrintTransfer = async (id: number) => {
    try {
      const full = await backofficeApi.getStockTransfer(id);
      setPrintDocs([buildStockTransferPrintableDoc(full, { org, branding, warehouses })]);
    } catch (e) {
      setErrMsg(e instanceof Error ? e.message : 'Gagal memuat surat jalan transfer');
    }
  };

  const [fromWhId, setFromWhId] = useState<number>(warehouses[0]?.warehouse_id ?? 0);
  const [toWhId, setToWhId] = useState<number>(warehouses[1]?.warehouse_id ?? 0);
  const [autoShip, setAutoShip] = useState(true);
  const [notes, setNotes] = useState('');
  const [lines, setLines] = useState<TransferDraftLine[]>([{ kode_produk: '', qty_requested: 1, transfer_price: 0 }]);

  const { data: trRes, isLoading } = useQuery({
    queryKey: ['bo-scm-transfers', modeFilter, statusFilter],
    queryFn: () => backofficeApi.listStockTransfers({ transfer_mode: modeFilter, status: statusFilter }),
  });
  const { data: productsRes } = useQuery({
    queryKey: ['bo-products-scm-pick'],
    queryFn: () => backofficeApi.listProducts({ status_aktif: 'Y', limit: 500 }),
    staleTime: 60_000,
  });
  const { data: trDetail } = useQuery({
    queryKey: ['bo-scm-transfer-detail', selectedId],
    queryFn: () => backofficeApi.getStockTransfer(selectedId!),
    enabled: Boolean(selectedId),
  });

  const fromWh = useMemo(() => warehouses.find((w) => w.warehouse_id === fromWhId), [warehouses, fromWhId]);
  const toWh = useMemo(() => warehouses.find((w) => w.warehouse_id === toWhId), [warehouses, toWhId]);
  const isInterCompany = Boolean(fromWh && toWh && fromWh.entity_id !== toWh.entity_id);

  const createMut = useMutation({
    mutationFn: backofficeApi.createStockTransfer,
    onSuccess: (created) => {
      setCreating(false);
      setErrMsg(null);
      setNotes('');
      setSelectedId(created.transfer_id);
      setLines([{ kode_produk: '', qty_requested: 1, transfer_price: 0 }]);
      void qc.invalidateQueries({ queryKey: ['bo-scm-transfers'] });
    },
    onError: (e: Error) => setErrMsg(e.message || 'Gagal membuat transfer stok'),
  });

  const shipMut = useMutation({
    mutationFn: (id: number) => backofficeApi.shipStockTransfer(id),
    onSuccess: () => {
      setErrMsg(null);
      void qc.invalidateQueries({ queryKey: ['bo-scm-transfers'] });
      void qc.invalidateQueries({ queryKey: ['bo-scm-transfer-detail'] });
    },
    onError: (e: Error) => setErrMsg(e.message || 'Gagal mengirim transfer'),
  });

  const receiveMut = useMutation({
    mutationFn: (id: number) => backofficeApi.receiveStockTransfer(id, {}),
    onSuccess: () => {
      setErrMsg(null);
      void qc.invalidateQueries({ queryKey: ['bo-scm-transfers'] });
      void qc.invalidateQueries({ queryKey: ['bo-scm-transfer-detail'] });
      void qc.invalidateQueries({ queryKey: ['bo-scm-supplier-stock-sales'] });
    },
    onError: (e: Error) => setErrMsg(e.message || 'Gagal menerima transfer'),
  });

  const products = productsRes?.items ?? [];
  const rows = trRes?.items ?? [];

  const handleSubmit = () => {
    const valid = lines.filter((l) => l.kode_produk.trim() && l.qty_requested > 0);
    if (!fromWhId || !toWhId || fromWhId === toWhId) {
      setErrMsg('Gudang asal dan gudang tujuan wajib dipilih dan harus berbeda.');
      return;
    }
    if (valid.length === 0) {
      setErrMsg('Minimal 1 produk harus dimasukkan ke daftar transfer.');
      return;
    }
    createMut.mutate({
      from_warehouse_id: fromWhId,
      to_warehouse_id: toWhId,
      auto_ship: autoShip,
      notes,
      items: valid,
    });
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2">
          <select
            value={modeFilter}
            onChange={(e) => setModeFilter(e.target.value)}
            className="rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-xs"
          >
            <option value="ALL">Semua Mode Transfer</option>
            <option value="INTERNAL">Internal (1 Entitas / PT)</option>
            <option value="INTER_COMPANY">Inter-Company (Antar PT)</option>
          </select>
          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
            className="rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-xs"
          >
            <option value="ALL">Semua Status</option>
            <option value="DRAFT">Draft</option>
            <option value="IN_TRANSIT">Dalam Pengiriman (In-Transit)</option>
            <option value="RECEIVED">Diterima Penuh</option>
          </select>
        </div>

        <button
          type="button"
          onClick={() => {
            setErrMsg(null);
            if (!fromWhId && warehouses[0]) setFromWhId(warehouses[0].warehouse_id);
            if (!toWhId && warehouses[1]) setToWhId(warehouses[1].warehouse_id);
            setCreating((v) => !v);
          }}
          className="inline-flex items-center gap-1.5 rounded-xl bg-sky-600 px-4 py-2 text-xs font-bold text-white hover:bg-sky-700 shadow-sm"
        >
          {creating ? <X className="h-3.5 w-3.5" /> : <ArrowRightLeft className="h-3.5 w-3.5" />}
          {creating ? 'Tutup Form Transfer' : 'Buat Transfer Antar Gudang / PT'}
        </button>
      </div>

      {errMsg && (
        <div className="rounded-xl border border-rose-200 dark:border-rose-800 bg-rose-50 dark:bg-rose-950/40 px-4 py-2.5 text-xs text-rose-700 dark:text-rose-300">
          {errMsg}
        </div>
      )}

      {creating && (
        <div className="rounded-2xl border border-sky-200 dark:border-sky-900 bg-white dark:bg-slate-900 p-4 space-y-4 shadow-sm">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="font-extrabold text-sm text-sky-900 dark:text-sky-200">
              Transfer Stok Antar Gudang / Cabang / Antar Entitas (PT)
            </div>
            {isInterCompany && (
              <span className="inline-flex items-center gap-1 rounded-full bg-purple-100 dark:bg-purple-950/70 px-3 py-1 text-[11px] font-bold text-purple-700 dark:text-purple-300">
                <Building2 className="h-3.5 w-3.5" /> Terdeteksi Transfer ANTAR-PT (Auto Inter-Company Settlement)
              </span>
            )}
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
            <div>
              <label className="block text-[11px] font-bold mb-1">Gudang Asal (Pengirim) *</label>
              <select
                value={fromWhId}
                onChange={(e) => setFromWhId(Number(e.target.value))}
                className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2.5 py-2 text-xs"
              >
                {warehouses.map((w) => (
                  <option key={w.warehouse_id} value={w.warehouse_id}>
                    [{w.entity_code || 'PT'}] {w.warehouse_code} — {w.warehouse_name}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-[11px] font-bold mb-1">Gudang Tujuan (Penerima) *</label>
              <select
                value={toWhId}
                onChange={(e) => setToWhId(Number(e.target.value))}
                className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2.5 py-2 text-xs"
              >
                {warehouses.map((w) => (
                  <option key={w.warehouse_id} value={w.warehouse_id}>
                    [{w.entity_code || 'PT'}] {w.warehouse_code} — {w.warehouse_name}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-[11px] font-bold mb-1">Catatan Pengiriman</label>
              <input
                type="text"
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                placeholder="No. resi / ekspedisi / keperluan..."
                className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2.5 py-2 text-xs"
              />
            </div>
          </div>

          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <span className="text-xs font-bold">Item Barang yang Ditransfer</span>
              <button
                type="button"
                onClick={() => setLines([...lines, { kode_produk: '', qty_requested: 1, transfer_price: 0 }])}
                className="inline-flex items-center gap-1 rounded-lg border border-sky-300 dark:border-sky-700 px-2.5 py-1 text-[11px] font-bold text-sky-700 dark:text-sky-300"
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
                    next[idx] = { ...ln, kode_produk: code, transfer_price: p?.hpp ?? ln.transfer_price };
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
                  value={ln.qty_requested}
                  onChange={(e) => {
                    const next = [...lines];
                    next[idx] = { ...ln, qty_requested: Number(e.target.value) || 0 };
                    setLines(next);
                  }}
                  placeholder="Qty"
                  className="col-span-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2.5 py-1.5 text-xs text-right"
                />
                <input
                  type="number"
                  min={0}
                  value={ln.transfer_price}
                  onChange={(e) => {
                    const next = [...lines];
                    next[idx] = { ...ln, transfer_price: Number(e.target.value) || 0 };
                    setLines(next);
                  }}
                  placeholder={isInterCompany ? 'Harga Transfer Antar PT' : 'HPP / Nilai'}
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
                checked={autoShip}
                onChange={(e) => setAutoShip(e.target.checked)}
                className="h-4 w-4 rounded border-slate-300 text-sky-600"
              />
              Langsung Kirim Sekarang (potong stok gudang asal → status IN_TRANSIT)
            </label>
            <button
              type="button"
              disabled={createMut.isPending}
              onClick={handleSubmit}
              className="rounded-xl bg-sky-600 px-4 py-2 text-xs font-bold text-white hover:bg-sky-700 disabled:opacity-50"
            >
              {createMut.isPending ? 'Memproses...' : 'Simpan Transfer Stok'}
            </button>
          </div>
        </div>
      )}

      <div className="overflow-x-auto rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900">
        <table className="min-w-full divide-y divide-slate-200 dark:divide-slate-800 text-xs">
          <thead className="bg-slate-50 dark:bg-slate-800/70">
            <tr>
              <th className="px-3 py-2.5 text-left font-bold">No. Transfer</th>
              <th className="px-3 py-2.5 text-left font-bold">Mode</th>
              <th className="px-3 py-2.5 text-left font-bold">Dari Gudang (PT Asal)</th>
              <th className="px-3 py-2.5 text-left font-bold">Ke Gudang (PT Tujuan)</th>
              <th className="px-3 py-2.5 text-right font-bold">Qty Kirim / Terima</th>
              <th className="px-3 py-2.5 text-right font-bold">Nilai</th>
              <th className="px-3 py-2.5 text-center font-bold">Status</th>
              <th className="px-3 py-2.5 text-right font-bold">Aksi</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
            {isLoading ? (
              <tr>
                <td colSpan={8} className="px-4 py-8 text-center text-slate-400">Memuat transfer stok...</td>
              </tr>
            ) : rows.length === 0 ? (
              <tr>
                <td colSpan={8} className="px-4 py-8 text-center text-slate-400">
                  Belum ada dokumen transfer antar gudang / antar PT.
                </td>
              </tr>
            ) : (
              rows.map((tr: StockTransfer) => (
                <tr key={tr.transfer_id} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40">
                  <td className="px-3 py-2.5">
                    <div className="font-mono font-bold text-slate-900 dark:text-white">{tr.transfer_no}</div>
                    <div className="text-[10px] text-slate-400">{tr.transfer_date}</div>
                  </td>
                  <td className="px-3 py-2.5">
                    <span
                      className={`inline-flex rounded-full px-2 py-0.5 text-[10px] font-bold ${
                        tr.transfer_mode === 'INTER_COMPANY'
                          ? 'bg-purple-100 text-purple-700 dark:bg-purple-950/60 dark:text-purple-300'
                          : 'bg-sky-100 text-sky-700 dark:bg-sky-950/60 dark:text-sky-300'
                      }`}
                    >
                      {tr.transfer_mode === 'INTER_COMPANY' ? 'ANTAR PT' : 'INTERNAL'}
                    </span>
                    {tr.interco_invoice_no && (
                      <div className="text-[10px] font-mono text-purple-600 dark:text-purple-400 mt-0.5">
                        IC: {tr.interco_invoice_no}
                      </div>
                    )}
                  </td>
                  <td className="px-3 py-2.5">
                    <div className="font-semibold">{tr.from_warehouse_name}</div>
                    <div className="text-[10px] text-slate-400">{tr.from_entity_name}</div>
                  </td>
                  <td className="px-3 py-2.5">
                    <div className="font-semibold">{tr.to_warehouse_name}</div>
                    <div className="text-[10px] text-slate-400">{tr.to_entity_name}</div>
                  </td>
                  <td className="px-3 py-2.5 text-right font-mono">
                    {tr.total_qty_shipped} / {tr.total_qty_received}
                  </td>
                  <td className="px-3 py-2.5 text-right font-bold tabular-nums">{formatCurrency(tr.total_value)}</td>
                  <td className="px-3 py-2.5 text-center">
                    <span className={`inline-flex rounded-full px-2 py-0.5 text-[10px] font-bold ${STATUS_BADGE[tr.status] ?? 'bg-slate-100'}`}>
                      {tr.status}
                    </span>
                  </td>
                  <td className="px-3 py-2.5 text-right whitespace-nowrap">
                    <div className="inline-flex items-center gap-1">
                      <button
                        type="button"
                        onClick={() => setSelectedId(tr.transfer_id)}
                        title="Lihat Detail"
                        className="rounded-lg p-1.5 text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800"
                      >
                        <Eye className="h-3.5 w-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => void handlePrintTransfer(tr.transfer_id)}
                        title="Cetak Surat Jalan Transfer Stok"
                        className="inline-flex items-center gap-1 rounded-lg bg-indigo-50 dark:bg-indigo-950/60 px-2 py-1 text-[11px] font-bold text-indigo-700 dark:text-indigo-300 hover:bg-indigo-100"
                      >
                        <Printer className="h-3 w-3" /> Surat Jalan
                      </button>
                      {tr.status === 'DRAFT' && (
                        <button
                          type="button"
                          disabled={shipMut.isPending}
                          onClick={() => shipMut.mutate(tr.transfer_id)}
                          className="inline-flex items-center gap-1 rounded-lg bg-amber-500 px-2.5 py-1 text-[11px] font-bold text-white hover:bg-amber-600"
                        >
                          <Send className="h-3 w-3" /> Kirim
                        </button>
                      )}
                      {tr.status === 'IN_TRANSIT' && (
                        <button
                          type="button"
                          disabled={receiveMut.isPending}
                          onClick={() => receiveMut.mutate(tr.transfer_id)}
                          className="inline-flex items-center gap-1 rounded-lg bg-emerald-600 px-2.5 py-1 text-[11px] font-bold text-white hover:bg-emerald-700"
                        >
                          <CheckCircle2 className="h-3 w-3" /> Terima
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

      {trDetail && (
        <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 space-y-3">
          <div className="flex items-center justify-between">
            <div className="font-bold text-xs">
              Detail Transfer: <span className="font-mono text-sky-600">{trDetail.transfer_no}</span> ({trDetail.from_warehouse_name} → {trDetail.to_warehouse_name})
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setPrintDocs([buildStockTransferPrintableDoc(trDetail, { org, branding, warehouses })])}
                className="inline-flex items-center gap-1 rounded-lg bg-indigo-600 px-3 py-1 text-[11px] font-bold text-white hover:bg-indigo-700"
              >
                <Printer className="h-3 w-3" /> Cetak Surat Jalan
              </button>
              <button type="button" onClick={() => setSelectedId(null)} className="text-slate-400 hover:text-slate-700">
                <X className="h-4 w-4" />
              </button>
            </div>
          </div>
          <div className="overflow-x-auto">
            <table className="min-w-full text-xs divide-y divide-slate-100 dark:divide-slate-800">
              <thead>
                <tr className="text-slate-500">
                  <th className="py-1.5 text-left">Produk</th>
                  <th className="py-1.5 text-right">Diminta</th>
                  <th className="py-1.5 text-right">Dikirim</th>
                  <th className="py-1.5 text-right">Diterima</th>
                  <th className="py-1.5 text-right">Harga Transfer</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {(trDetail.items ?? []).map((it) => (
                  <tr key={it.transfer_item_id}>
                    <td className="py-1.5 font-medium">{it.kode_produk} — {it.nama_produk}</td>
                    <td className="py-1.5 text-right font-mono">{it.qty_requested}</td>
                    <td className="py-1.5 text-right font-mono text-amber-600">{it.qty_shipped}</td>
                    <td className="py-1.5 text-right font-mono text-emerald-600 font-bold">{it.qty_received}</td>
                    <td className="py-1.5 text-right tabular-nums">{formatCurrency(it.transfer_price)}</td>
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
