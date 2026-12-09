import { useMemo, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import {
  ArrowRightLeft,
  Barcode,
  Boxes,
  History,
  Layers,
  PackageMinus,
  PackagePlus,
  Plus,
  RefreshCw,
  Search,
  Trash2,
  X,
} from 'lucide-react';
import { APIError } from '../../../lib/api';
import {
  backofficeApi,
  type PaketAssemblyRow,
  type PaketBomRow,
  type PaketSubstituteItem,
} from '../../../lib/backofficeApi';
import { formatCurrency } from '../../../lib/format';
import type { DataGridColumn } from '../../../hooks/useDataGrid';
import { FormTemplateMasterDetailListNoDetail } from '../../../components/templates/FormTemplateMasterDetailListNoDetail';
import { PaketAssemblyModal } from './PaketAssemblyModal';

interface BomDraftItem {
  kode_produk: string;
  nama_produk: string;
  jumlah: number;
  harga: number;
  hpp_unit: number;
  allow_substitute: boolean;
  substitutes: PaketSubstituteItem[];
}

export function PaketBundlingView() {
  const queryClient = useQueryClient();
  const [activeTab, setActiveTab] = useState<'master' | 'history'>('master');
  const [selectedBranch, setSelectedBranch] = useState<string>('');
  const [feedback, setFeedback] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  const [showPaketModal, setShowPaketModal] = useState(false);
  const [pktCode, setPktCode] = useState('');
  const [pktName, setPktName] = useState('');
  const [pktHarga, setPktHarga] = useState(0);
  const [pktDiskon, setPktDiskon] = useState(0);
  const [pktBundleMode, setPktBundleMode] = useState<'PRE_ASSEMBLED' | 'VIRTUAL'>('PRE_ASSEMBLED');
  const [pktAllowAddDisc, setPktAllowAddDisc] = useState(false);
  const [pktAllowSub, setPktAllowSub] = useState(true);
  const [pktRemark, setPktRemark] = useState('');
  const [pktItems, setPktItems] = useState<BomDraftItem[]>([]);
  const [prodSearch, setProdSearch] = useState('');
  const [pktPickCode, setPktPickCode] = useState('');
  const [pktPickQty, setPktPickQty] = useState(1);
  const [subPickerByPrimary, setSubPickerByPrimary] = useState<Record<string, string>>({});
  const [pktSubmitting, setPktSubmitting] = useState(false);

  const [assemblyTarget, setAssemblyTarget] = useState<{
    paket: PaketBomRow;
    mode: 'GENERATE' | 'DISASSEMBLE';
  } | null>(null);

  const outletsQ = useQuery({
    queryKey: ['bo-outlets-paket'],
    queryFn: backofficeApi.listOutlets,
    staleTime: 120_000,
  });

  const pameranQ = useQuery({
    queryKey: ['bo-pameran-paket'],
    queryFn: backofficeApi.listPameran,
    staleTime: 120_000,
  });

  const branchOptions = useMemo(() => {
    const map = new Map<string, string>();
    for (const o of outletsQ.data?.items ?? []) {
      if (o.outlet_code) map.set(o.outlet_code, `${o.outlet_code} — ${o.outlet_name}`);
    }
    for (const p of pameranQ.data?.items ?? []) {
      if (p.kode_pameran && !map.has(p.kode_pameran)) {
        map.set(p.kode_pameran, `${p.kode_pameran} — ${p.nama_pameran}`);
      }
    }
    if (map.size === 0) map.set('PMR-007', 'PMR-007 — Default');
    return Array.from(map.entries()).map(([code, label]) => ({ code, label }));
  }, [outletsQ.data, pameranQ.data]);

  const effectiveBranch = selectedBranch || branchOptions[0]?.code || 'PMR-007';

  const paketQ = useQuery({
    queryKey: ['bo-paket-bom', effectiveBranch],
    queryFn: () => backofficeApi.listPaketBom(effectiveBranch),
  });

  const assembliesQ = useQuery({
    queryKey: ['bo-paket-assemblies', effectiveBranch],
    queryFn: () => backofficeApi.listPaketAssemblies({ kode_cabang: selectedBranch || undefined, limit: 80 }),
    enabled: activeTab === 'history',
  });

  const productsQ = useQuery({
    queryKey: ['bo-products-bom-picker', prodSearch],
    queryFn: () => backofficeApi.listProducts({ q: prodSearch.trim() || undefined, status_aktif: 'Y', limit: 80 }),
    enabled: showPaketModal,
    staleTime: 30_000,
  });

  const productOptions = productsQ.data?.items ?? [];
  const pktRows = paketQ.data?.items ?? [];
  const asmRows = assembliesQ.data?.items ?? [];

  const bomSummary = useMemo(() => {
    const totalRetail = pktItems.reduce((s, it) => s + it.jumlah * it.harga, 0);
    const totalHpp = pktItems.reduce((s, it) => s + it.jumlah * it.hpp_unit, 0);
    const netPrice = pktHarga * (1 - Math.max(0, Math.min(100, pktDiskon)) / 100);
    const marginRp = netPrice - totalHpp;
    const marginPct = netPrice > 0 ? (marginRp / netPrice) * 100 : 0;
    return { totalRetail, totalHpp, netPrice, marginRp, marginPct };
  }, [pktItems, pktHarga, pktDiskon]);

  const refreshAllPaketData = () => {
    void paketQ.refetch();
    void assembliesQ.refetch();
    void queryClient.invalidateQueries({ queryKey: ['bo-products'] });
    void queryClient.invalidateQueries({ queryKey: ['bo-stock-report'] });
  };

  const openEditModal = (r: PaketBomRow) => {
    setFeedback(null);
    setPktCode(r.kode_paket);
    setPktName(r.nama_paket);
    setPktHarga(r.harga_paket);
    setPktDiskon(r.diskon_paket);
    setPktBundleMode(r.bundle_mode === 'VIRTUAL' ? 'VIRTUAL' : 'PRE_ASSEMBLED');
    setPktAllowAddDisc(Boolean(r.allow_additional_discount));
    setPktAllowSub(r.allow_substitute !== false);
    setPktRemark(r.remark || '');
    setPktItems(
      (r.items ?? []).map((i) => ({
        kode_produk: i.kode_produk,
        nama_produk: i.nama_produk || i.kode_produk,
        jumlah: i.jumlah,
        harga: i.harga,
        hpp_unit: i.hpp_unit ?? 0,
        allow_substitute: i.allow_substitute !== false,
        substitutes: (i.substitutes ?? []).map((s, idx) => ({
          ...s,
          priority: s.priority || idx + 1,
          qty_ratio: s.qty_ratio || 1,
        })),
      })),
    );
    setProdSearch('');
    setPktPickCode('');
    setPktPickQty(1);
    setSubPickerByPrimary({});
    setShowPaketModal(true);
  };

  const pktCols: DataGridColumn<PaketBomRow>[] = [
    {
      key: 'kode_paket',
      header: 'Kode Paket & Barcode',
      render: (r) => (
        <div className="space-y-0.5">
          <div className="font-mono font-bold text-indigo-700 dark:text-indigo-400 flex items-center gap-1.5">
            <span>{r.kode_paket}</span>
            <span
              className={`rounded px-1.5 py-0.5 text-[9px] font-extrabold ${
                r.bundle_mode === 'VIRTUAL'
                  ? 'bg-sky-100 text-sky-800 dark:bg-sky-950 dark:text-sky-300'
                  : 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300'
              }`}
            >
              {r.bundle_mode === 'VIRTUAL' ? 'VIRTUAL' : 'PRE-ASSEMBLED'}
            </span>
          </div>
          {r.kode_barcode && (
            <div className="text-[10px] font-mono text-slate-400 flex items-center gap-1">
              <Barcode className="h-3 w-3" /> {r.kode_barcode}
            </div>
          )}
        </div>
      ),
    },
    {
      key: 'nama_paket',
      header: 'Nama Paket Bundling',
      render: (r) => (
        <div>
          <div className="font-bold text-slate-900 dark:text-white">{r.nama_paket}</div>
          <div className="text-[10px] text-slate-500">
            {r.allow_additional_discount ? 'Boleh diskon tambahan' : 'Harga nett (anti double-discount)'}
          </div>
        </div>
      ),
    },
    {
      key: 'stock_paket',
      header: `Stok (${effectiveBranch})`,
      align: 'right',
      render: (r) => (
        <span
          className={`inline-flex items-center rounded-full px-2.5 py-0.5 text-xs font-extrabold tabular-nums ${
            r.stock_paket > 0
              ? 'bg-emerald-100 dark:bg-emerald-950 text-emerald-700 dark:text-emerald-300'
              : 'bg-slate-100 dark:bg-slate-800 text-slate-500'
          }`}
        >
          {r.stock_paket} pkt
        </span>
      ),
    },
    {
      key: 'harga_paket',
      header: 'Harga & HPP Paket',
      align: 'right',
      render: (r) => {
        const marginPct = r.harga_paket > 0 ? ((r.harga_paket - r.hpp_paket) / r.harga_paket) * 100 : 0;
        return (
          <div className="tabular-nums">
            <div className="font-bold text-slate-900 dark:text-white">{formatCurrency(r.harga_paket)}</div>
            <div className="text-[10px] text-slate-500">
              HPP {formatCurrency(r.hpp_paket)} ({marginPct.toFixed(1)}%)
            </div>
          </div>
        );
      },
    },
    {
      key: 'items',
      header: 'Komposisi BOM & Substitusi',
      sortable: false,
      filterable: false,
      render: (r) => (
        <div className="space-y-0.5 text-[11px] text-slate-600 dark:text-slate-300">
          {r.items.length === 0
            ? '-'
            : r.items.map((i) => (
                <div key={i.kode_produk} className="flex items-center gap-1 flex-wrap">
                  <span className="font-bold text-slate-800 dark:text-slate-100">{i.jumlah}x</span>
                  <span>{i.nama_produk || i.kode_produk}</span>
                  {(i.substitutes?.length ?? 0) > 0 && (
                    <span className="inline-flex items-center gap-0.5 rounded bg-amber-100 dark:bg-amber-950 text-amber-800 dark:text-amber-300 px-1.5 py-0.2 text-[9px] font-bold">
                      <ArrowRightLeft className="h-2.5 w-2.5" /> {i.substitutes?.length} sub
                    </span>
                  )}
                </div>
              ))}
        </div>
      ),
    },
    {
      key: '_act',
      header: 'Aksi',
      align: 'right',
      sortable: false,
      filterable: false,
      render: (r) => (
        <div className="inline-flex flex-wrap justify-end gap-1" onClick={(e) => e.stopPropagation()}>
          <button
            type="button"
            onClick={() => setAssemblyTarget({ paket: r, mode: 'GENERATE' })}
            title="Generate stok paket (kurangi stok komponen BOM, tambah stok paket)"
            className="inline-flex items-center gap-1 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white px-2.5 py-1 text-[11px] font-bold"
          >
            <PackagePlus className="h-3.5 w-3.5" /> Generate
          </button>
          <button
            type="button"
            disabled={r.stock_paket <= 0}
            onClick={() => setAssemblyTarget({ paket: r, mode: 'DISASSEMBLE' })}
            title="Bongkar stok paket kembali ke komponen BOM"
            className="inline-flex items-center gap-1 rounded-lg bg-amber-100 dark:bg-amber-950 hover:bg-amber-200 disabled:opacity-40 text-amber-900 dark:text-amber-300 px-2.5 py-1 text-[11px] font-bold"
          >
            <PackageMinus className="h-3.5 w-3.5" /> Bongkar
          </button>
          <button
            type="button"
            onClick={() => openEditModal(r)}
            className="rounded-lg bg-indigo-50 dark:bg-indigo-950 px-2.5 py-1 text-[11px] font-bold text-indigo-700 dark:text-indigo-300"
          >
            Edit BOM
          </button>
          <button
            type="button"
            onClick={async () => {
              if (!window.confirm(`Hapus paket bundling "${r.nama_paket}"?`)) return;
              try {
                await backofficeApi.deletePaket(r.kode_paket);
                setFeedback({ type: 'ok', text: `Paket "${r.kode_paket}" dihapus.` });
                refreshAllPaketData();
              } catch (err) {
                setFeedback({
                  type: 'err',
                  text: err instanceof APIError ? err.message : 'Gagal menghapus paket.',
                });
              }
            }}
            className="rounded-lg bg-rose-50 dark:bg-rose-950 px-2 py-1 text-[11px] font-bold text-rose-700 dark:text-rose-300"
          >
            Hapus
          </button>
        </div>
      ),
    },
  ];

  const asmCols: DataGridColumn<PaketAssemblyRow>[] = [
    {
      key: 'assembly_no',
      header: 'No. Dokumen',
      render: (r) => (
        <div className="space-y-0.5">
          <div className="font-mono font-bold text-indigo-700 dark:text-indigo-400">{r.assembly_no}</div>
          <div className="text-[10px] text-slate-400">{r.created_at}</div>
        </div>
      ),
    },
    {
      key: 'assembly_type',
      header: 'Tipe',
      render: (r) => (
        <span
          className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[10px] font-extrabold ${
            r.assembly_type === 'GENERATE'
              ? 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300'
              : 'bg-amber-100 text-amber-900 dark:bg-amber-950 dark:text-amber-300'
          }`}
        >
          {r.assembly_type === 'GENERATE' ? 'GENERATE (+)' : 'BONGKAR (-)'}
        </span>
      ),
    },
    { key: 'kode_cabang', header: 'Cabang', render: (r) => <span className="font-mono font-semibold">{r.kode_cabang}</span> },
    {
      key: 'kode_paket',
      header: 'Paket Bundling',
      render: (r) => (
        <div>
          <div className="font-bold">{r.nama_paket || r.kode_paket}</div>
          <div className="text-[10px] font-mono text-slate-400">{r.kode_paket}</div>
        </div>
      ),
    },
    {
      key: 'qty_paket',
      header: 'Qty Paket',
      align: 'right',
      render: (r) => <span className="font-extrabold tabular-nums">{r.qty_paket} pkt</span>,
    },
    {
      key: 'hpp_per_paket',
      header: 'HPP / Paket',
      isMoney: true,
      align: 'right',
    },
    {
      key: 'items',
      header: 'Komponen Aktual',
      sortable: false,
      filterable: false,
      render: (r) => (
        <div className="space-y-0.5 text-[11px]">
          {r.items.map((it) => (
            <div key={it.item_id} className="flex items-center gap-1 flex-wrap">
              <span className="font-bold tabular-nums">{it.total_qty}x</span>
              <span>{it.actual_nama_produk || it.actual_kode_produk}</span>
              {it.is_substituted && (
                <span className="rounded bg-amber-100 dark:bg-amber-950 text-amber-800 dark:text-amber-300 px-1.5 text-[9px] font-bold">
                  Sub dari {it.primary_kode_produk}
                </span>
              )}
            </div>
          ))}
        </div>
      ),
    },
    { key: 'created_by', header: 'Oleh' },
  ];

  const topToolbar = (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="inline-flex rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-100 dark:bg-slate-800 p-1 text-xs font-bold">
          <button
            type="button"
            onClick={() => setActiveTab('master')}
            className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 transition ${
              activeTab === 'master'
                ? 'bg-white dark:bg-slate-900 text-indigo-700 dark:text-indigo-300 shadow-xs'
                : 'text-slate-600 dark:text-slate-300'
            }`}
          >
            <Layers className="h-3.5 w-3.5" /> Master Paket &amp; BOM ({pktRows.length})
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('history')}
            className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 transition ${
              activeTab === 'history'
                ? 'bg-white dark:bg-slate-900 text-indigo-700 dark:text-indigo-300 shadow-xs'
                : 'text-slate-600 dark:text-slate-300'
            }`}
          >
            <History className="h-3.5 w-3.5" /> Riwayat Generate / Bongkar
          </button>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <select
            value={effectiveBranch}
            onChange={(e) => setSelectedBranch(e.target.value)}
            className="rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 text-xs font-semibold"
          >
            {branchOptions.map((b) => (
              <option key={b.code} value={b.code}>
                Stok Cabang: {b.label}
              </option>
            ))}
          </select>

          {activeTab === 'master' && (
            <button
              type="button"
              onClick={() => {
                setFeedback(null);
                setPktCode('');
                setPktName('');
                setPktHarga(0);
                setPktDiskon(0);
                setPktBundleMode('PRE_ASSEMBLED');
                setPktAllowAddDisc(false);
                setPktAllowSub(true);
                setPktRemark('');
                setPktItems([]);
                setProdSearch('');
                setPktPickCode('');
                setPktPickQty(1);
                setSubPickerByPrimary({});
                setShowPaketModal(true);
              }}
              className="inline-flex items-center gap-1.5 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white px-4 py-2 text-xs font-bold shadow-xs"
            >
              <Plus className="h-4 w-4" /> Tambah Paket BOM
            </button>
          )}
        </div>
      </div>

      {feedback && (
        <div
          className={`rounded-xl px-4 py-2.5 text-xs font-semibold border ${
            feedback.type === 'ok'
              ? 'bg-emerald-50 dark:bg-emerald-950/50 text-emerald-800 dark:text-emerald-300 border-emerald-200 dark:border-emerald-800'
              : 'bg-rose-50 dark:bg-rose-950/50 text-rose-700 dark:text-rose-300 border-rose-200 dark:border-rose-800'
          }`}
        >
          {feedback.text}
        </div>
      )}
    </div>
  );

  return (
    <>
      {activeTab === 'master' ? (
        <FormTemplateMasterDetailListNoDetail
          title="Master Paket Bundling & BOM (frmMasterPaket)"
          subtitle="Struktur BOM (t_paket + t_paket_detail + t_paket_substitute), sinkronisasi SKU & barcode t_produk, serta Generate/Bongkar stok paket."
          rows={pktRows}
          columns={pktCols}
          getRowId={(r) => r.kode_paket}
          loading={paketQ.isLoading}
          onRefresh={() => refreshAllPaketData()}
          filterSlot={topToolbar}
        />
      ) : (
        <FormTemplateMasterDetailListNoDetail
          title="Riwayat Generate & Bongkar Paket (t_paket_assembly)"
          subtitle="Jejak audit dokumen ASM (Generate Stok Paket) & DSM (Bongkar Paket) termasuk substitusi aktual komponen BOM."
          rows={asmRows}
          columns={asmCols}
          getRowId={(r) => String(r.assembly_id)}
          loading={assembliesQ.isLoading}
          onRefresh={() => void assembliesQ.refetch()}
          filterSlot={topToolbar}
        />
      )}

      {showPaketModal && (
        <div className="fixed inset-0 z-50 bg-slate-950/75 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="w-full max-w-3xl rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-2xl overflow-hidden flex flex-col max-h-[92vh]">
            <div className="px-5 py-3.5 bg-slate-900 text-white flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Boxes className="h-4 w-4 text-indigo-400" />
                <span className="font-bold text-sm">Struktur Produk Paket &amp; BOM (t_paket)</span>
              </div>
              <button
                type="button"
                onClick={() => setShowPaketModal(false)}
                className="p-1 rounded hover:bg-slate-800"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="p-5 overflow-y-auto space-y-4 text-xs">
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label className="font-semibold">Kode Paket (SKU Parent) *</label>
                  <input
                    value={pktCode}
                    onChange={(e) => setPktCode(e.target.value.toUpperCase())}
                    placeholder="PKT-100K-01"
                    className="mt-1 w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 font-mono font-bold"
                  />
                </div>
                <div className="sm:col-span-2">
                  <label className="font-semibold">Nama Paket Bundling *</label>
                  <input
                    value={pktName}
                    onChange={(e) => setPktName(e.target.value)}
                    placeholder="Paket 100.000 (Quran A + Goody Bag + Buku B + Stiker)"
                    className="mt-1 w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 font-semibold"
                  />
                </div>

                <div>
                  <label className="font-semibold">Harga Jual Paket (Rp) *</label>
                  <input
                    type="number"
                    min={0}
                    value={pktHarga}
                    onChange={(e) => setPktHarga(Number(e.target.value) || 0)}
                    className="mt-1 w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 text-right font-bold tabular-nums"
                  />
                </div>
                <div>
                  <label className="font-semibold">Diskon Bawaan Paket (%)</label>
                  <input
                    type="number"
                    min={0}
                    max={100}
                    value={pktDiskon}
                    onChange={(e) => setPktDiskon(Number(e.target.value) || 0)}
                    className="mt-1 w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 text-right tabular-nums"
                  />
                </div>
                <div>
                  <label className="font-semibold">Mode Pengelolaan Stok</label>
                  <select
                    value={pktBundleMode}
                    onChange={(e) => setPktBundleMode(e.target.value as 'PRE_ASSEMBLED' | 'VIRTUAL')}
                    className="mt-1 w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 font-semibold"
                  >
                    <option value="PRE_ASSEMBLED">Pre-Assembled (Generate Stok Paket)</option>
                    <option value="VIRTUAL">Virtual Bundle (Potong BOM saat Jual)</option>
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                <label className="flex items-center gap-2 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-800/50 px-3 py-2 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={pktAllowSub}
                    onChange={(e) => setPktAllowSub(e.target.checked)}
                    className="h-4 w-4 rounded border-slate-300 text-indigo-600"
                  />
                  <span>Izinkan Substitusi BOM saat Generate Stok</span>
                </label>
                <label className="flex items-center gap-2 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-800/50 px-3 py-2 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={pktAllowAddDisc}
                    onChange={(e) => setPktAllowAddDisc(e.target.checked)}
                    className="h-4 w-4 rounded border-slate-300 text-indigo-600"
                  />
                  <span>Izinkan Diskon Tambahan (Karyawan / Promo lain)</span>
                </label>
              </div>

              <div>
                <label className="font-semibold">Keterangan</label>
                <input
                  value={pktRemark}
                  onChange={(e) => setPktRemark(e.target.value)}
                  placeholder="Catatan promo / kemasan paket..."
                  className="mt-1 w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2"
                />
              </div>

              <div className="rounded-xl border border-indigo-200 dark:border-indigo-900/70 bg-indigo-50/40 dark:bg-indigo-950/20 p-3.5 space-y-2.5">
                <div className="font-extrabold text-indigo-900 dark:text-indigo-200">
                  Komposisi BOM (Isi Produk Paket)
                </div>

                <div className="relative">
                  <Search className="h-3.5 w-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    value={prodSearch}
                    onChange={(e) => setProdSearch(e.target.value)}
                    placeholder="Filter produk komponen / substitusi (ketik nama, kode, atau barcode)..."
                    className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 pl-8 pr-8 py-1.5 text-xs"
                  />
                  {productsQ.isFetching && (
                    <RefreshCw className="h-3.5 w-3.5 text-indigo-500 animate-spin absolute right-2.5 top-1/2 -translate-y-1/2" />
                  )}
                </div>

                <div className="flex flex-wrap gap-2">
                  <select
                    value={pktPickCode}
                    onChange={(e) => setPktPickCode(e.target.value)}
                    className="flex-1 min-w-[220px] rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-2.5 py-2"
                  >
                    <option value="">-- Pilih Produk Komponen BOM --</option>
                    {productOptions.map((p) => (
                      <option key={p.kode_produk} value={p.kode_produk}>
                        {p.kode_produk} — {p.nama_produk} (HPP {formatCurrency(p.hpp ?? 0)})
                      </option>
                    ))}
                  </select>
                  <input
                    type="number"
                    min={1}
                    value={pktPickQty}
                    onChange={(e) => setPktPickQty(Math.max(1, Number(e.target.value) || 1))}
                    className="w-20 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-2.5 py-2 text-right font-bold"
                  />
                  <button
                    type="button"
                    onClick={() => {
                      if (!pktPickCode) return;
                      if (pktItems.some((it) => it.kode_produk === pktPickCode)) return;
                      const f = productOptions.find((p) => p.kode_produk === pktPickCode);
                      setPktItems((prev) => [
                        ...prev,
                        {
                          kode_produk: pktPickCode,
                          nama_produk: f?.nama_produk || pktPickCode,
                          jumlah: pktPickQty,
                          harga: f?.harga ?? 0,
                          hpp_unit: f?.hpp ?? 0,
                          allow_substitute: true,
                          substitutes: [],
                        },
                      ]);
                      setPktPickCode('');
                      setPktPickQty(1);
                    }}
                    className="rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white px-3.5 py-2 font-bold"
                  >
                    + Tambah BOM
                  </button>
                </div>

                {pktItems.length > 0 && (
                  <div className="space-y-2 pt-1">
                    {pktItems.map((it, idx) => (
                      <div
                        key={it.kode_produk}
                        className="rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 p-3 space-y-2"
                      >
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div className="min-w-0">
                            <span className="font-bold text-slate-900 dark:text-white">{it.nama_produk}</span>{' '}
                            <span className="font-mono text-[10px] text-slate-400">({it.kode_produk})</span>
                            <div className="text-[10px] text-slate-500 tabular-nums">
                              Harga Ecer: {formatCurrency(it.harga)} · HPP: {formatCurrency(it.hpp_unit)}
                            </div>
                          </div>

                          <div className="flex items-center gap-2">
                            <label className="inline-flex items-center gap-1 text-[10px] text-slate-600 dark:text-slate-300">
                              Qty:
                              <input
                                type="number"
                                min={1}
                                value={it.jumlah}
                                onChange={(e) => {
                                  const q = Math.max(1, Number(e.target.value) || 1);
                                  setPktItems((prev) =>
                                    prev.map((row, i) => (i === idx ? { ...row, jumlah: q } : row)),
                                  );
                                }}
                                className="w-14 rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-1.5 py-1 text-right font-bold"
                              />
                            </label>
                            <label className="inline-flex items-center gap-1 text-[10px] font-semibold cursor-pointer">
                              <input
                                type="checkbox"
                                checked={it.allow_substitute}
                                onChange={(e) =>
                                  setPktItems((prev) =>
                                    prev.map((row, i) =>
                                      i === idx ? { ...row, allow_substitute: e.target.checked } : row,
                                    ),
                                  )
                                }
                              />
                              Substitusi
                            </label>
                            <button
                              type="button"
                              onClick={() => setPktItems((prev) => prev.filter((_, i) => i !== idx))}
                              className="p-1 text-rose-500 hover:bg-rose-50 dark:hover:bg-rose-950 rounded"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </button>
                          </div>
                        </div>

                        {it.allow_substitute && (
                          <div className="pl-3 border-l-2 border-amber-300 dark:border-amber-700 space-y-1.5">
                            <div className="text-[10px] font-bold text-amber-700 dark:text-amber-300 flex items-center gap-1">
                              <ArrowRightLeft className="h-3 w-3" />
                              Barang Pengganti / Substitusi Resmi (urut prioritas bila stok utama kosong):
                            </div>

                            {it.substitutes.length > 0 && (
                              <div className="flex flex-wrap gap-1.5">
                                {it.substitutes.map((sub, sIdx) => (
                                  <span
                                    key={sub.substitute_kode_produk}
                                    className="inline-flex items-center gap-1 rounded-lg border border-amber-300 dark:border-amber-800 bg-amber-50 dark:bg-amber-950/40 px-2 py-0.5 text-[10px] font-semibold text-amber-900 dark:text-amber-200"
                                  >
                                    <span className="font-black">#{sIdx + 1}</span>
                                    <span>{sub.substitute_nama_produk || sub.substitute_kode_produk}</span>
                                    <span className="font-mono opacity-75">({sub.substitute_kode_produk})</span>
                                    <button
                                      type="button"
                                      onClick={() =>
                                        setPktItems((prev) =>
                                          prev.map((row, i) =>
                                            i === idx
                                              ? {
                                                  ...row,
                                                  substitutes: row.substitutes
                                                    .filter((_, j) => j !== sIdx)
                                                    .map((x, k) => ({ ...x, priority: k + 1 })),
                                                }
                                              : row,
                                          ),
                                        )
                                      }
                                      className="text-rose-600 hover:text-rose-800"
                                    >
                                      <X className="h-3 w-3" />
                                    </button>
                                  </span>
                                ))}
                              </div>
                            )}

                            <div className="flex gap-1.5">
                              <select
                                value={subPickerByPrimary[it.kode_produk] ?? ''}
                                onChange={(e) =>
                                  setSubPickerByPrimary((prev) => ({ ...prev, [it.kode_produk]: e.target.value }))
                                }
                                className="flex-1 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-2 py-1 text-[11px]"
                              >
                                <option value="">+ Pilih produk pengganti untuk {it.kode_produk}...</option>
                                {productOptions
                                  .filter(
                                    (p) =>
                                      p.kode_produk !== it.kode_produk &&
                                      p.kode_produk !== pktCode &&
                                      !it.substitutes.some((s) => s.substitute_kode_produk === p.kode_produk),
                                  )
                                  .map((p) => (
                                    <option key={p.kode_produk} value={p.kode_produk}>
                                      {p.kode_produk} — {p.nama_produk}
                                    </option>
                                  ))}
                              </select>
                              <button
                                type="button"
                                onClick={() => {
                                  const sc = subPickerByPrimary[it.kode_produk];
                                  if (!sc) return;
                                  const f = productOptions.find((p) => p.kode_produk === sc);
                                  setPktItems((prev) =>
                                    prev.map((row, i) =>
                                      i === idx
                                        ? {
                                            ...row,
                                            substitutes: [
                                              ...row.substitutes,
                                              {
                                                primary_kode_produk: row.kode_produk,
                                                substitute_kode_produk: sc,
                                                substitute_nama_produk: f?.nama_produk || sc,
                                                priority: row.substitutes.length + 1,
                                                qty_ratio: 1,
                                                hpp_unit: f?.hpp ?? 0,
                                                is_active: true,
                                              },
                                            ],
                                          }
                                        : row,
                                    ),
                                  );
                                  setSubPickerByPrimary((prev) => ({ ...prev, [it.kode_produk]: '' }));
                                }}
                                className="rounded-lg bg-amber-500 hover:bg-amber-600 text-slate-950 px-2.5 py-1 text-[11px] font-extrabold"
                              >
                                + Sub
                              </button>
                            </div>
                          </div>
                        )}
                      </div>
                    ))}
                  </div>
                )}

                {pktItems.length > 0 && (
                  <div className="grid grid-cols-3 gap-2 pt-2 border-t border-indigo-200/70 dark:border-indigo-900/60 tabular-nums">
                    <div>
                      <div className="text-[10px] text-slate-500">Total Harga Eceran</div>
                      <div className="font-bold text-slate-800 dark:text-slate-100">
                        {formatCurrency(bomSummary.totalRetail)}
                      </div>
                    </div>
                    <div>
                      <div className="text-[10px] text-slate-500">Estimasi HPP Paket</div>
                      <div className="font-bold text-indigo-700 dark:text-indigo-300">
                        {formatCurrency(bomSummary.totalHpp)}
                      </div>
                    </div>
                    <div>
                      <div className="text-[10px] text-slate-500">Estimasi Gross Margin</div>
                      <div
                        className={`font-extrabold ${
                          bomSummary.marginRp >= 0 ? 'text-emerald-600 dark:text-emerald-400' : 'text-rose-600'
                        }`}
                      >
                        {formatCurrency(bomSummary.marginRp)} ({bomSummary.marginPct.toFixed(1)}%)
                      </div>
                    </div>
                  </div>
                )}
              </div>
            </div>

            <div className="px-5 py-3.5 border-t border-slate-200 dark:border-slate-800 flex items-center justify-between gap-2">
              <div className="text-[10px] text-slate-500">
                Menyimpan paket otomatis membuat/memperbarui SKU &amp; barcode EAN-8 di{' '}
                <code className="font-mono">t_produk</code>.
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setShowPaketModal(false)}
                  className="rounded-xl border border-slate-300 dark:border-slate-700 px-4 py-2 text-xs font-semibold"
                >
                  Batal
                </button>
                <button
                  type="button"
                  disabled={pktSubmitting || !pktCode.trim() || !pktName.trim() || pktItems.length === 0}
                  onClick={async () => {
                    setPktSubmitting(true);
                    setFeedback(null);
                    try {
                      const saved = await backofficeApi.upsertPaketBom({
                        kode_paket: pktCode.trim(),
                        nama_paket: pktName.trim(),
                        harga_paket: pktHarga,
                        diskon_paket: pktDiskon,
                        bundle_mode: pktBundleMode,
                        allow_additional_discount: pktAllowAddDisc,
                        allow_substitute: pktAllowSub,
                        is_active: true,
                        remark: pktRemark.trim(),
                        items: pktItems.map((i, idx) => ({
                          kode_produk: i.kode_produk,
                          jumlah: i.jumlah,
                          harga: i.harga,
                          seq: idx + 1,
                          allow_substitute: i.allow_substitute,
                          substitutes: i.substitutes,
                        })),
                      });
                      setShowPaketModal(false);
                      setFeedback({
                        type: 'ok',
                        text: `Paket BOM "${saved.kode_paket}" tersimpan & tersinkron ke t_produk${saved.kode_barcode ? ` (Barcode EAN-8: ${saved.kode_barcode})` : ''}.`,
                      });
                      refreshAllPaketData();
                    } catch (err) {
                      setFeedback({
                        type: 'err',
                        text: err instanceof APIError ? err.message : 'Gagal menyimpan paket bundling BOM.',
                      });
                    } finally {
                      setPktSubmitting(false);
                    }
                  }}
                  className="rounded-xl bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 text-white px-5 py-2 text-xs font-bold"
                >
                  {pktSubmitting ? 'Menyimpan...' : 'Simpan Paket & Sinkron SKU'}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      <PaketAssemblyModal
        paket={assemblyTarget?.paket ?? null}
        mode={assemblyTarget?.mode ?? 'GENERATE'}
        defaultBranch={effectiveBranch}
        branchOptions={branchOptions}
        onClose={() => setAssemblyTarget(null)}
        onSuccess={(msg) => {
          setFeedback({ type: 'ok', text: msg });
          refreshAllPaketData();
        }}
      />
    </>
  );
}