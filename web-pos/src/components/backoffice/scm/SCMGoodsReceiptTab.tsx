import { useEffect, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Eye, PackageCheck, Plus, Trash2, X } from 'lucide-react';
import { backofficeApi, type GoodsReceipt, type WarehouseItem } from '../../../lib/backofficeApi';
import { formatCurrency } from '../../../lib/format';

interface SCMGoodsReceiptTabProps {
  warehouses: WarehouseItem[];
  preselectedPoId?: number | null;
  onClearPreselectedPo?: () => void;
}

interface GRNDraftLine {
  po_item_id?: number | null;
  kode_produk: string;
  nama_produk?: string;
  location_id?: number | null;
  qty_received: number;
  unit_cost: number;
  batch_no: string;
  expiry_date: string;
}

export function SCMGoodsReceiptTab({
  warehouses,
  preselectedPoId,
  onClearPreselectedPo,
}: SCMGoodsReceiptTabProps) {
  const qc = useQueryClient();
  const [search, setSearch] = useState('');
  const [creating, setCreating] = useState(false);
  const [selectedGrnId, setSelectedGrnId] = useState<number | null>(null);
  const [errMsg, setErrMsg] = useState<string | null>(null);

  const [poId, setPoId] = useState<number | null>(null);
  const [warehouseId, setWarehouseId] = useState<number>(warehouses[0]?.warehouse_id ?? 0);
  const [kodeSuplier, setKodeSuplier] = useState('');
  const [supplierDocNo, setSupplierDocNo] = useState('');
  const [landedCostAdd, setLandedCostAdd] = useState(0);
  const [updateHPP, setUpdateHPP] = useState(true);
  const [notes, setNotes] = useState('');
  const [lines, setLines] = useState<GRNDraftLine[]>([
    { kode_produk: '', qty_received: 1, unit_cost: 0, batch_no: '', expiry_date: '' },
  ]);

  const { data: grnRes, isLoading } = useQuery({
    queryKey: ['bo-scm-grns', search],
    queryFn: () => backofficeApi.listGoodsReceipts({ q: search }),
  });
  const { data: openPosRes } = useQuery({
    queryKey: ['bo-scm-pos-open'],
    queryFn: () => backofficeApi.listPurchaseOrders({ status: 'ALL' }),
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
  const { data: locationsRes } = useQuery({
    queryKey: ['bo-warehouse-locations', warehouseId],
    queryFn: () => backofficeApi.listWarehouseLocations(warehouseId, false),
    enabled: warehouseId > 0,
  });
  const { data: grnDetail } = useQuery({
    queryKey: ['bo-scm-grn-detail', selectedGrnId],
    queryFn: () => backofficeApi.getGoodsReceipt(selectedGrnId!),
    enabled: Boolean(selectedGrnId),
  });

  const loadFromPO = async (targetPoId: number) => {
    try {
      const po = await backofficeApi.getPurchaseOrder(targetPoId);
      setPoId(po.po_id);
      setWarehouseId(po.warehouse_id);
      setKodeSuplier(po.kode_suplier);
      const remaining = (po.items ?? [])
        .filter((it) => it.qty_ordered > it.qty_received)
        .map((it) => ({
          po_item_id: it.po_item_id,
          kode_produk: it.kode_produk,
          nama_produk: it.nama_produk,
          qty_received: Math.max(0, it.qty_ordered - it.qty_received),
          unit_cost: it.unit_cost,
          batch_no: '',
          expiry_date: '',
        }));
      setLines(
        remaining.length > 0
          ? remaining
          : [{ kode_produk: '', qty_received: 1, unit_cost: 0, batch_no: '', expiry_date: '' }],
      );
      setCreating(true);
      setErrMsg(null);
    } catch (e) {
      setErrMsg(e instanceof Error ? e.message : 'Gagal memuat item PO');
    }
  };

  useEffect(() => {
    if (preselectedPoId) {
      void loadFromPO(preselectedPoId);
      onClearPreselectedPo?.();
    }
  }, [preselectedPoId]);

  const createMut = useMutation({
    mutationFn: backofficeApi.createGoodsReceipt,
    onSuccess: (created) => {
      setCreating(false);
      setPoId(null);
      setSupplierDocNo('');
      setLandedCostAdd(0);
      setNotes('');
      setErrMsg(null);
      setSelectedGrnId(created.grn_id);
      setLines([{ kode_produk: '', qty_received: 1, unit_cost: 0, batch_no: '', expiry_date: '' }]);
      void qc.invalidateQueries({ queryKey: ['bo-scm-grns'] });
      void qc.invalidateQueries({ queryKey: ['bo-scm-pos'] });
      void qc.invalidateQueries({ queryKey: ['bo-scm-supplier-stock-sales'] });
    },
    onError: (e: Error) => setErrMsg(e.message || 'Gagal mencatat penerimaan barang'),
  });

  const openPos = (openPosRes?.items ?? []).filter(
    (p) => p.status === 'APPROVED' || p.status === 'PARTIAL_RECEIVED',
  );
  const suppliers = suppliersRes?.items ?? [];
  const products = productsRes?.items ?? [];
  const locations = locationsRes?.items ?? [];
  const rows = grnRes?.items ?? [];

  const handleSubmit = () => {
    const wh = warehouseId || warehouses[0]?.warehouse_id || 0;
    const valid = lines.filter((l) => l.kode_produk.trim() && l.qty_received > 0);
    if (!wh || valid.length === 0) {
      setErrMsg('Gudang penerima dan minimal 1 item penerimaan wajib diisi.');
      return;
    }
    createMut.mutate({
      po_id: poId,
      warehouse_id: wh,
      kode_suplier: kodeSuplier || undefined,
      supplier_doc_no: supplierDocNo || undefined,
      landed_cost_add: landedCostAdd,
      update_hpp: updateHPP,
      notes,
      items: valid.map((l) => ({
        po_item_id: l.po_item_id ?? null,
        location_id: l.location_id ?? null,
        kode_produk: l.kode_produk,
        qty_received: l.qty_received,
        unit_cost: l.unit_cost,
        batch_no: l.batch_no || undefined,
        expiry_date: l.expiry_date || undefined,
      })),
    });
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <input
          type="text"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="Cari No. GRN / Surat Jalan / Supplier..."
          className="rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-xs w-72"
        />
        <button
          type="button"
          onClick={() => {
            setErrMsg(null);
            setPoId(null);
            setWarehouseId((prev) => prev || warehouses[0]?.warehouse_id || 0);
            setCreating((v) => !v);
          }}
          className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-600 px-4 py-2 text-xs font-bold text-white hover:bg-emerald-700 shadow-sm"
        >
          {creating ? <X className="h-3.5 w-3.5" /> : <PackageCheck className="h-3.5 w-3.5" />}
          {creating ? 'Tutup Form GRN' : 'Terima Barang dari Supplier (GRN)'}
        </button>
      </div>

      {errMsg && (
        <div className="rounded-xl border border-rose-200 dark:border-rose-800 bg-rose-50 dark:bg-rose-950/40 px-4 py-2.5 text-xs text-rose-700 dark:text-rose-300">
          {errMsg}
        </div>
      )}

      {creating && (
        <div className="rounded-2xl border border-emerald-200 dark:border-emerald-900 bg-white dark:bg-slate-900 p-4 space-y-4 shadow-sm">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="font-extrabold text-sm text-emerald-900 dark:text-emerald-200">
              Penerimaan Barang dari Supplier (GRN — Otomatis Tambah Stok Gudang &amp; POS)
            </div>
            {openPos.length > 0 && (
              <div className="flex items-center gap-2">
                <span className="text-[11px] font-bold text-slate-500">Tarik dari PO:</span>
                <select
                  value={poId ?? ''}
                  onChange={(e) => {
                    const id = Number(e.target.value);
                    if (id > 0) void loadFromPO(id);
                    else setPoId(null);
                  }}
                  className="rounded-lg border border-emerald-300 dark:border-emerald-700 bg-emerald-50/50 dark:bg-slate-950 px-2.5 py-1 text-xs"
                >
                  <option value="">Penerimaan Langsung (Tanpa PO)</option>
                  {openPos.map((p) => (
                    <option key={p.po_id} value={p.po_id}>
                      {p.po_no} — {p.supplier_name}
                    </option>
                  ))}
                </select>
              </div>
            )}
          </div>

          <div className="grid grid-cols-1 md:grid-cols-4 gap-3">
            <div>
              <label className="block text-[11px] font-bold mb-1">Gudang Penerima *</label>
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
              <label className="block text-[11px] font-bold mb-1">Supplier</label>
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
              <label className="block text-[11px] font-bold mb-1">No. Surat Jalan / Faktur Supplier</label>
              <input
                type="text"
                value={supplierDocNo}
                onChange={(e) => setSupplierDocNo(e.target.value)}
                placeholder="SJ-2026-001"
                className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2.5 py-2 text-xs"
              />
            </div>
            <div>
              <label className="block text-[11px] font-bold mb-1">Biaya Ongkir / Landed Cost (Rp)</label>
              <input
                type="number"
                min={0}
                value={landedCostAdd}
                onChange={(e) => setLandedCostAdd(Number(e.target.value) || 0)}
                className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2.5 py-2 text-xs text-right"
              />
            </div>
          </div>

          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <span className="text-xs font-bold">Barang Diterima (Rak, Batch &amp; Expired Opsional)</span>
              <button
                type="button"
                onClick={() =>
                  setLines([
                    ...lines,
                    { kode_produk: '', qty_received: 1, unit_cost: 0, batch_no: '', expiry_date: '' },
                  ])
                }
                className="inline-flex items-center gap-1 rounded-lg border border-emerald-300 dark:border-emerald-700 px-2.5 py-1 text-[11px] font-bold text-emerald-700 dark:text-emerald-300"
              >
                <Plus className="h-3 w-3" /> Tambah Item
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
                  className="col-span-4 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2 py-1.5 text-xs"
                >
                  <option value="">-- Produk --</option>
                  {products.map((p) => (
                    <option key={p.kode_produk} value={p.kode_produk}>
                      {p.kode_produk} — {p.nama_produk}
                    </option>
                  ))}
                </select>
                <select
                  value={ln.location_id ?? ''}
                  onChange={(e) => {
                    const next = [...lines];
                    next[idx] = { ...ln, location_id: e.target.value ? Number(e.target.value) : null };
                    setLines(next);
                  }}
                  className="col-span-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2 py-1.5 text-xs"
                >
                  <option value="">Rak Default</option>
                  {locations.map((loc) => (
                    <option key={loc.location_id} value={loc.location_id}>
                      {loc.location_code}
                    </option>
                  ))}
                </select>
                <input
                  type="number"
                  min={1}
                  value={ln.qty_received}
                  onChange={(e) => {
                    const next = [...lines];
                    next[idx] = { ...ln, qty_received: Number(e.target.value) || 0 };
                    setLines(next);
                  }}
                  placeholder="Qty"
                  className="col-span-1 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2 py-1.5 text-xs text-right"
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
                  placeholder="Harga Beli"
                  className="col-span-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2 py-1.5 text-xs text-right"
                />
                <input
                  type="text"
                  value={ln.batch_no}
                  onChange={(e) => {
                    const next = [...lines];
                    next[idx] = { ...ln, batch_no: e.target.value };
                    setLines(next);
                  }}
                  placeholder="Batch"
                  className="col-span-1 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2 py-1.5 text-xs"
                />
                <input
                  type="date"
                  value={ln.expiry_date}
                  onChange={(e) => {
                    const next = [...lines];
                    next[idx] = { ...ln, expiry_date: e.target.value };
                    setLines(next);
                  }}
                  className="col-span-1 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-1 py-1.5 text-[11px]"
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
                checked={updateHPP}
                onChange={(e) => setUpdateHPP(e.target.checked)}
                className="h-4 w-4 rounded border-slate-300 text-emerald-600"
              />
              Perbarui HPP Master Produk sesuai harga beli landed cost
            </label>
            <button
              type="button"
              disabled={createMut.isPending}
              onClick={handleSubmit}
              className="rounded-xl bg-emerald-600 px-4 py-2 text-xs font-bold text-white hover:bg-emerald-700 disabled:opacity-50"
            >
              {createMut.isPending ? 'Memproses Stok...' : 'Posting Penerimaan Barang (GRN)'}
            </button>
          </div>
        </div>
      )}

      <div className="overflow-x-auto rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900">
        <table className="min-w-full divide-y divide-slate-200 dark:divide-slate-800 text-xs">
          <thead className="bg-slate-50 dark:bg-slate-800/70">
            <tr>
              <th className="px-3 py-2.5 text-left font-bold">No. GRN</th>
              <th className="px-3 py-2.5 text-left font-bold">Tanggal</th>
              <th className="px-3 py-2.5 text-left font-bold">Ref. PO / Surat Jalan</th>
              <th className="px-3 py-2.5 text-left font-bold">Supplier</th>
              <th className="px-3 py-2.5 text-left font-bold">Gudang Penerima</th>
              <th className="px-3 py-2.5 text-right font-bold">Total Qty</th>
              <th className="px-3 py-2.5 text-right font-bold">Nilai Pembelian</th>
              <th className="px-3 py-2.5 text-right font-bold">Detail</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
            {isLoading ? (
              <tr>
                <td colSpan={8} className="px-4 py-8 text-center text-slate-400">Memuat riwayat GRN...</td>
              </tr>
            ) : rows.length === 0 ? (
              <tr>
                <td colSpan={8} className="px-4 py-8 text-center text-slate-400">
                  Belum ada penerimaan barang (GRN).
                </td>
              </tr>
            ) : (
              rows.map((g: GoodsReceipt) => (
                <tr key={g.grn_id} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40">
                  <td className="px-3 py-2.5 font-mono font-bold text-slate-900 dark:text-white">{g.grn_no}</td>
                  <td className="px-3 py-2.5">{g.grn_date}</td>
                  <td className="px-3 py-2.5">
                    <div className="font-mono text-[11px] font-semibold text-indigo-600 dark:text-indigo-400">
                      {g.po_no || 'Langsung'}
                    </div>
                    {g.supplier_doc_no && <div className="text-[10px] text-slate-400">SJ: {g.supplier_doc_no}</div>}
                  </td>
                  <td className="px-3 py-2.5 font-medium">{g.supplier_name || '—'}</td>
                  <td className="px-3 py-2.5">
                    <div className="font-medium">{g.warehouse_name}</div>
                    <div className="text-[10px] text-slate-400">{g.entity_name}</div>
                  </td>
                  <td className="px-3 py-2.5 text-right font-mono font-bold">{g.total_qty}</td>
                  <td className="px-3 py-2.5 text-right font-bold tabular-nums">{formatCurrency(g.total_cost)}</td>
                  <td className="px-3 py-2.5 text-right">
                    <button
                      type="button"
                      onClick={() => setSelectedGrnId(g.grn_id)}
                      className="rounded-lg p-1.5 text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800"
                    >
                      <Eye className="h-3.5 w-3.5" />
                    </button>
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>

      {grnDetail && (
        <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 space-y-3">
          <div className="flex items-center justify-between">
            <div className="font-bold text-xs">
              Detail GRN: <span className="font-mono text-emerald-600">{grnDetail.grn_no}</span> ({grnDetail.warehouse_name})
            </div>
            <button type="button" onClick={() => setSelectedGrnId(null)} className="text-slate-400 hover:text-slate-700">
              <X className="h-4 w-4" />
            </button>
          </div>
          <div className="overflow-x-auto">
            <table className="min-w-full text-xs divide-y divide-slate-100 dark:divide-slate-800">
              <thead>
                <tr className="text-slate-500">
                  <th className="py-1.5 text-left">Produk</th>
                  <th className="py-1.5 text-left">Rak</th>
                  <th className="py-1.5 text-left">Batch / Exp</th>
                  <th className="py-1.5 text-right">Qty</th>
                  <th className="py-1.5 text-right">Landed Cost</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {(grnDetail.items ?? []).map((it) => (
                  <tr key={it.grn_item_id}>
                    <td className="py-1.5 font-medium">{it.kode_produk} — {it.nama_produk}</td>
                    <td className="py-1.5 font-mono">{it.location_code || 'MAIN'}</td>
                    <td className="py-1.5 font-mono text-[11px]">{[it.batch_no, it.expiry_date].filter(Boolean).join(' · ') || '—'}</td>
                    <td className="py-1.5 text-right font-mono font-bold text-emerald-600">+{it.qty_received}</td>
                    <td className="py-1.5 text-right tabular-nums">{formatCurrency(it.landed_unit_cost)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
}
