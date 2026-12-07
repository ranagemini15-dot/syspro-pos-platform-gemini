import { useMemo, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import {
  AlertTriangle,
  Barcode,
  Calculator,
  CheckCircle2,
  Edit3,
  Package,
  Plus,
  Search,
  Trash2,
  X,
} from 'lucide-react';
import { backofficeApi, type PaketBundlingRow } from '../../../lib/backofficeApi';
import { APIError } from '../../../lib/api';
import { formatCurrency } from '../../../lib/format';
import type { DataGridColumn } from '../../../hooks/useDataGrid';
import { FormTemplateMasterDetailListNoDetail } from '../../templates/FormTemplateMasterDetailListNoDetail';

interface FormItemRow {
  kode_produk: string;
  nama_produk: string;
  jumlah: number;
  harga: number;
  hpp: number;
  qty_available?: number;
}

export function PaketBundlingView() {
  const [feedback, setFeedback] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);
  const [modalError, setModalError] = useState<string | null>(null);
  const [showPaketModal, setShowPaketModal] = useState(false);
  const [isEditMode, setIsEditMode] = useState(false);

  const [pktCode, setPktCode] = useState('');
  const [pktName, setPktName] = useState('');
  const [pktSatuan, setPktSatuan] = useState('PKT');
  const [pktBarcode, setPktBarcode] = useState('');
  const [pktSyncProduk, setPktSyncProduk] = useState(true);
  const [pktEventCode, setPktEventCode] = useState('');
  const [pktHarga, setPktHarga] = useState(0);
  const [pktDiskon, setPktDiskon] = useState(0);
  const [pktRemark, setPktRemark] = useState('');
  const [pktItems, setPktItems] = useState<FormItemRow[]>([]);
  const [skuSearch, setSkuSearch] = useState('');
  const [pktSubmitting, setPktSubmitting] = useState(false);

  const paketQ = useQuery({
    queryKey: ['bo-paket'],
    queryFn: backofficeApi.listPaket,
  });

  const eventsQ = useQuery({
    queryKey: ['bo-paket-events-list'],
    queryFn: () => backofficeApi.listEventCalendar({}),
    enabled: showPaketModal,
    staleTime: 60_000,
  });

  const productsSearchQ = useQuery({
    queryKey: ['bo-paket-sku-search', skuSearch],
    queryFn: () => backofficeApi.listProducts({ q: skuSearch.trim(), status_aktif: 'Y', limit: 25 }),
    enabled: showPaketModal,
    staleTime: 30_000,
  });

  const pktRows = paketQ.data?.items ?? [];
  const searchResults = productsSearchQ.data?.items ?? [];
  const activeEvents = useMemo(
    () => (eventsQ.data?.items ?? []).filter((e) => e.is_active && e.approval_status !== 'CANCELLED').slice(0, 50),
    [eventsQ.data?.items],
  );

  // Live bundle economics calculator inside modal
  const calc = useMemo(() => {
    let normalTotal = 0;
    let hppTotal = 0;
    let minPacks: number | null = null;
    for (const it of pktItems) {
      normalTotal += (it.jumlah || 0) * (it.harga || 0);
      hppTotal += (it.jumlah || 0) * (it.hpp || 0);
      if (it.qty_available != null && it.jumlah > 0) {
        const cap = Math.floor(it.qty_available / it.jumlah);
        if (minPacks === null || cap < minPacks) minPacks = cap;
      }
    }
    const netPrice = Math.max(0, pktHarga * (1 - (pktDiskon || 0) / 100));
    const savingsRp = Math.max(0, normalTotal - netPrice);
    const savingsPct = normalTotal > 0 ? (savingsRp / normalTotal) * 100 : 0;
    const marginRp = netPrice - hppTotal;
    const marginPct = netPrice > 0 && hppTotal > 0 ? (marginRp / netPrice) * 100 : null;
    return { normalTotal, hppTotal, netPrice, savingsRp, savingsPct, marginRp, marginPct, minPacks };
  }, [pktItems, pktHarga, pktDiskon]);

  const openCreateModal = () => {
    setFeedback(null);
    setModalError(null);
    setIsEditMode(false);
    setPktCode('');
    setPktName('');
    setPktSatuan('PKT');
    setPktBarcode('');
    setPktSyncProduk(true);
    setPktEventCode('');
    setPktHarga(0);
    setPktDiskon(0);
    setPktRemark('');
    setPktItems([]);
    setSkuSearch('');
    setShowPaketModal(true);
  };

  const openEditModal = (r: PaketBundlingRow) => {
    setFeedback(null);
    setModalError(null);
    setIsEditMode(true);
    setPktCode(r.kode_paket);
    setPktName(r.nama_paket);
    setPktSatuan(r.satuan_paket || 'PKT');
    setPktBarcode(r.kode_barcode || '');
    setPktSyncProduk(r.synced_to_produk ?? true);
    setPktEventCode(r.kode_event || '');
    setPktHarga(r.harga_paket || 0);
    setPktDiskon(r.diskon_paket || 0);
    setPktRemark(r.remark || '');
    setPktItems(
      (r.items ?? [])
        .filter((i) => i.kode_produk && i.jumlah > 0)
        .map((i) => ({
          kode_produk: i.kode_produk,
          nama_produk: i.nama_produk || i.kode_produk,
          jumlah: i.jumlah,
          harga: i.harga || 0,
          hpp: i.hpp || 0,
          qty_available: i.qty_available,
        })),
    );
    setSkuSearch('');
    setShowPaketModal(true);
  };

  const handleAddProduct = (p: (typeof searchResults)[number]) => {
    setPktItems((prev) => {
      const idx = prev.findIndex((i) => i.kode_produk === p.kode_produk);
      if (idx >= 0) {
        return prev.map((it, i) => (i === idx ? { ...it, jumlah: it.jumlah + 1 } : it));
      }
      return [
        ...prev,
        {
          kode_produk: p.kode_produk,
          nama_produk: p.nama_produk || p.kode_produk,
          jumlah: 1,
          harga: p.harga ?? 0,
          hpp: p.hpp ?? 0,
          qty_available: p.qty_available ?? undefined,
        },
      ];
    });
  };

  const handleDeletePaket = async (r: PaketBundlingRow) => {
    if (!window.confirm(`Hapus paket bundling "${r.nama_paket}" (${r.kode_paket})?`)) return;
    setFeedback(null);
    try {
      await backofficeApi.deletePaket(r.kode_paket);
      setFeedback({ type: 'ok', text: `Paket Bundling "${r.kode_paket}" berhasil dinonaktifkan.` });
      void paketQ.refetch();
    } catch (err) {
      setFeedback({
        type: 'err',
        text: err instanceof APIError ? err.message : 'Gagal menghapus paket bundling.',
      });
    }
  };

  const handleSavePaket = async () => {
    setModalError(null);
    if (!pktName.trim()) {
      setModalError('Nama Paket wajib diisi.');
      return;
    }
    if (pktItems.length === 0) {
      setModalError('Tambahkan minimal 1 produk komponen ke dalam paket bundling.');
      return;
    }
    setPktSubmitting(true);
    try {
      const saved = await backofficeApi.upsertPaket({
        kode_paket: pktCode.trim() || undefined,
        nama_paket: pktName.trim(),
        satuan_paket: pktSatuan.trim() || 'PKT',
        harga_paket: pktHarga,
        diskon_paket: pktDiskon,
        kode_event: pktEventCode.trim(),
        remark: pktRemark.trim(),
        kode_barcode: pktBarcode.trim(),
        sync_to_produk: pktSyncProduk,
        items: pktItems.map((i, idx) => ({
          kode_produk: i.kode_produk,
          jumlah: i.jumlah,
          harga: i.harga,
          seq: idx + 1,
        })),
      });
      setShowPaketModal(false);
      setFeedback({
        type: 'ok',
        text: `Paket Bundling "${saved.kode_paket} — ${saved.nama_paket}" berhasil disimpan${saved.synced_to_produk ? ` & siap scan POS (Barcode: ${saved.kode_barcode || saved.kode_paket})` : ''}.`,
      });
      void paketQ.refetch();
    } catch (err) {
      setModalError(err instanceof APIError ? err.message : 'Gagal menyimpan paket bundling.');
    } finally {
      setPktSubmitting(false);
    }
  };

  const pktCols: DataGridColumn<PaketBundlingRow>[] = [
    {
      key: 'kode_paket',
      header: 'Kode & Barcode POS',
      render: (r) => (
        <div className="space-y-0.5">
          <div className="font-mono font-bold text-indigo-700 dark:text-indigo-400">{r.kode_paket}</div>
          <div className="flex items-center gap-1 text-[10px]">
            {r.synced_to_produk ? (
              <span className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded bg-emerald-50 dark:bg-emerald-950/50 text-emerald-700 dark:text-emerald-300 font-mono font-bold border border-emerald-200 dark:border-emerald-800">
                <Barcode className="h-3 w-3" /> {r.kode_barcode || r.kode_paket}
              </span>
            ) : (
              <span className="px-1.5 py-0.5 rounded bg-slate-100 dark:bg-slate-800 text-slate-500 font-semibold">
                Belum sinkron POS
              </span>
            )}
          </div>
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
            Satuan: {r.satuan_paket || 'PKT'}
            {r.kode_event ? ` • Event: ${r.kode_event}` : ''}
            {r.remark ? ` • ${r.remark}` : ''}
          </div>
        </div>
      ),
    },
    {
      key: 'harga_paket',
      header: 'Harga Paket',
      align: 'right',
      render: (r) => {
        const normal = r.total_harga_normal ?? 0;
        const net = r.harga_paket * (1 - (r.diskon_paket || 0) / 100);
        const save = Math.max(0, normal - net);
        return (
          <div className="text-right tabular-nums">
            <div className="font-extrabold text-slate-900 dark:text-white">{formatCurrency(r.harga_paket)}</div>
            {normal > 0 && (
              <div className="text-[10px] text-slate-500">
                Normal: <span className="line-through">{formatCurrency(normal)}</span>
                {save > 0 && (
                  <span className="ml-1 text-emerald-600 dark:text-emerald-400 font-bold">
                    (Hemat {formatCurrency(save)})
                  </span>
                )}
              </div>
            )}
          </div>
        );
      },
    },
    {
      key: 'diskon_paket',
      header: 'Diskon',
      align: 'right',
      render: (r) => <span className="font-bold">{r.diskon_paket || 0}%</span>,
    },
    {
      key: 'available_pack_stock',
      header: 'Kapasitas Stok',
      align: 'right',
      sortable: false,
      filterable: false,
      render: (r) =>
        r.available_pack_stock != null ? (
          <span
            className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-extrabold ${
              r.available_pack_stock > 0
                ? 'bg-emerald-50 dark:bg-emerald-950/50 text-emerald-700 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800'
                : 'bg-rose-50 dark:bg-rose-950/50 text-rose-700 dark:text-rose-300 border border-rose-200 dark:border-rose-800'
            }`}
          >
            {r.available_pack_stock} paket
          </span>
        ) : (
          <span className="text-slate-400">-</span>
        ),
    },
    {
      key: 'items',
      header: 'Komposisi Isi',
      sortable: false,
      filterable: false,
      render: (r) => (
        <div className="flex flex-wrap gap-1 max-w-xs">
          {r.items.length > 0 ? (
            r.items.map((i) => (
              <span
                key={`${r.kode_paket}-${i.kode_produk}-${i.seq}`}
                className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-slate-100 dark:bg-slate-800 text-[10px] text-slate-700 dark:text-slate-200"
              >
                <strong>{i.jumlah}×</strong> {i.nama_produk || i.kode_produk}
              </span>
            ))
          ) : (
            <span className="text-rose-500 text-[11px] font-semibold">Belum ada komponen</span>
          )}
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
        <div className="inline-flex gap-1.5" onClick={(e) => e.stopPropagation()}>
          <button
            type="button"
            onClick={() => openEditModal(r)}
            className="inline-flex items-center gap-1 rounded-lg bg-indigo-50 hover:bg-indigo-100 dark:bg-indigo-950 px-2.5 py-1 text-[11px] font-bold text-indigo-700 dark:text-indigo-300"
          >
            <Edit3 className="h-3 w-3" /> Edit
          </button>
          <button
            type="button"
            onClick={() => void handleDeletePaket(r)}
            className="inline-flex items-center gap-1 rounded-lg bg-rose-50 hover:bg-rose-100 dark:bg-rose-950 px-2 py-1 text-[11px] font-bold text-rose-700 dark:text-rose-300"
          >
            <Trash2 className="h-3 w-3" /> Hapus
          </button>
        </div>
      ),
    },
  ];

  return (
    <>
      <FormTemplateMasterDetailListNoDetail
        title="Master Paket Bundling (frmMasterPaket)"
        subtitle="Kelola paket kombo/bundling (public.t_paket + t_paket_detail), kapasitas stok komponen, dan sinkronisasi barcode Kasir POS."
        rows={pktRows}
        columns={pktCols}
        getRowId={(r) => r.kode_paket}
        loading={paketQ.isLoading}
        onRefresh={() => void paketQ.refetch()}
        filterSlot={
          <div className="space-y-2">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="text-[11px] text-slate-500">
                Total <strong>{pktRows.length}</strong> paket bundling aktif. Paket yang disinkronkan ke Master Produk
                langsung dapat di-scan pada layar Kasir POS &amp; dihubungkan ke Paket Wisata Qur&apos;an.
              </div>
              <button
                type="button"
                onClick={openCreateModal}
                className="inline-flex items-center gap-1.5 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white px-4 py-2 text-xs font-bold shadow-xs"
              >
                <Plus className="h-4 w-4" /> Tambah Paket Bundling
              </button>
            </div>
            {feedback && (
              <div
                className={`rounded-xl px-4 py-2.5 text-xs font-semibold border flex items-center gap-2 ${
                  feedback.type === 'ok'
                    ? 'bg-emerald-50 dark:bg-emerald-950/50 text-emerald-800 dark:text-emerald-300 border-emerald-200 dark:border-emerald-800'
                    : 'bg-rose-50 dark:bg-rose-950/50 text-rose-700 dark:text-rose-300 border-rose-200 dark:border-rose-800'
                }`}
              >
                {feedback.type === 'ok' ? (
                  <CheckCircle2 className="h-4 w-4 shrink-0" />
                ) : (
                  <AlertTriangle className="h-4 w-4 shrink-0" />
                )}
                <span>{feedback.text}</span>
              </div>
            )}
          </div>
        }
      />

      {showPaketModal && (
        <div className="fixed inset-0 z-50 bg-slate-950/70 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="w-full max-w-3xl rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-2xl overflow-hidden flex flex-col max-h-[92vh]">
            <div
              className={`px-5 py-3.5 text-white flex items-center justify-between ${
                isEditMode ? 'bg-amber-600' : 'bg-slate-900'
              }`}
            >
              <div className="flex items-center gap-2">
                <Package className="h-4 w-4" />
                <span className="font-extrabold text-sm">
                  {isEditMode ? `Edit Paket Bundling: ${pktCode}` : 'Tambah Paket Bundling Baru (t_paket)'}
                </span>
              </div>
              <button
                type="button"
                onClick={() => setShowPaketModal(false)}
                className="p-1 rounded hover:bg-black/20"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="p-5 overflow-y-auto space-y-4 text-xs">
              {modalError && (
                <div className="rounded-xl border border-rose-300 bg-rose-50 dark:bg-rose-950/50 px-3.5 py-2.5 text-rose-700 dark:text-rose-300 font-semibold flex items-center gap-2">
                  <AlertTriangle className="h-4 w-4 shrink-0" />
                  <span>{modalError}</span>
                </div>
              )}

              {/* Identitas Paket */}
              <div className="grid grid-cols-1 sm:grid-cols-12 gap-3">
                <div className="sm:col-span-4">
                  <label className="font-bold text-slate-700 dark:text-slate-300">
                    Kode Paket {isEditMode ? '(Terkunci)' : '(Kosong = Auto)'}
                  </label>
                  <input
                    value={pktCode}
                    disabled={isEditMode}
                    onChange={(e) => setPktCode(e.target.value.toUpperCase())}
                    placeholder="Otomatis: PKT-261200001"
                    className="mt-1 w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 disabled:bg-slate-100 dark:disabled:bg-slate-800/60 px-3 py-2 font-mono font-bold"
                  />
                </div>
                <div className="sm:col-span-6">
                  <label className="font-bold text-slate-700 dark:text-slate-300">Nama Paket Bundling *</label>
                  <input
                    value={pktName}
                    onChange={(e) => setPktName(e.target.value)}
                    placeholder="Mis. Paket Wisata Quran 50.000 / Bundling Ramadhan"
                    className="mt-1 w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 font-semibold"
                  />
                </div>
                <div className="sm:col-span-2">
                  <label className="font-bold text-slate-700 dark:text-slate-300">Satuan</label>
                  <input
                    value={pktSatuan}
                    onChange={(e) => setPktSatuan(e.target.value.toUpperCase())}
                    placeholder="PKT"
                    className="mt-1 w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-2.5 py-2 font-mono font-bold"
                  />
                </div>

                <div className="sm:col-span-4">
                  <div className="flex items-center justify-between">
                    <label className="font-bold text-slate-700 dark:text-slate-300">Harga Jual Paket (Rp) *</label>
                    {calc.normalTotal > 0 && (
                      <button
                        type="button"
                        onClick={() => setPktHarga(Math.round(calc.normalTotal))}
                        className="text-[10px] font-bold text-indigo-600 hover:underline flex items-center gap-0.5"
                        title="Samakan dengan total harga normal komponen"
                      >
                        <Calculator className="h-3 w-3" /> = Normal
                      </button>
                    )}
                  </div>
                  <input
                    type="number"
                    min={0}
                    step={500}
                    value={pktHarga}
                    onChange={(e) => setPktHarga(Math.max(0, Number(e.target.value) || 0))}
                    className="mt-1 w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 text-right font-mono font-extrabold tabular-nums"
                  />
                </div>

                <div className="sm:col-span-2">
                  <label className="font-bold text-slate-700 dark:text-slate-300">Diskon (%)</label>
                  <input
                    type="number"
                    min={0}
                    max={100}
                    step={0.5}
                    value={pktDiskon}
                    onChange={(e) => setPktDiskon(Math.min(100, Math.max(0, Number(e.target.value) || 0)))}
                    className="mt-1 w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-2.5 py-2 text-right font-mono font-bold tabular-nums"
                  />
                </div>

                <div className="sm:col-span-3">
                  <label className="font-bold text-slate-700 dark:text-slate-300">Barcode POS</label>
                  <input
                    value={pktBarcode}
                    onChange={(e) => setPktBarcode(e.target.value)}
                    placeholder="Kosong = Kode Paket"
                    className="mt-1 w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 font-mono"
                  />
                </div>

                <div className="sm:col-span-3">
                  <label className="font-bold text-slate-700 dark:text-slate-300">Event Terkait (Opsional)</label>
                  <select
                    value={pktEventCode}
                    onChange={(e) => setPktEventCode(e.target.value)}
                    className="mt-1 w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-2 py-2"
                  >
                    <option value="">-- Umum / Semua Event --</option>
                    {activeEvents.map((ev) => (
                      <option key={ev.event_id} value={ev.kode_event}>
                        {ev.kode_event} — {ev.nama_event}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="sm:col-span-7">
                  <label className="font-bold text-slate-700 dark:text-slate-300">Keterangan / Catatan</label>
                  <input
                    value={pktRemark}
                    onChange={(e) => setPktRemark(e.target.value)}
                    placeholder="Catatan internal atau deskripsi bundling..."
                    className="mt-1 w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2"
                  />
                </div>
                <div className="sm:col-span-5 flex items-end pb-1">
                  <label className="inline-flex items-center gap-2 font-bold text-emerald-700 dark:text-emerald-400 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={pktSyncProduk}
                      onChange={(e) => setPktSyncProduk(e.target.checked)}
                      className="rounded border-slate-300"
                    />
                    Sinkronkan ke Master Produk POS (siap scan)
                  </label>
                </div>
              </div>

              {/* Searchable Product Component Picker (seluruh 682 SKU) */}
              <div className="rounded-xl border border-indigo-200 dark:border-indigo-900 bg-indigo-50/40 dark:bg-indigo-950/20 p-3.5 space-y-2.5">
                <div className="font-extrabold text-indigo-950 dark:text-indigo-200 flex items-center justify-between">
                  <span>Komposisi Produk Komponen ({pktItems.length} SKU)</span>
                  <span className="text-[10px] font-semibold text-slate-500">
                    Cari dari seluruh Master Produk aktif (kode / barcode / nama)
                  </span>
                </div>

                <div className="relative">
                  <Search className="h-4 w-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    value={skuSearch}
                    onChange={(e) => setSkuSearch(e.target.value)}
                    placeholder="Ketik nama produk, kode SKU, atau barcode untuk menambah komponen..."
                    className="w-full pl-9 pr-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900"
                  />
                </div>

                <div className="rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 max-h-40 overflow-y-auto divide-y divide-slate-100 dark:divide-slate-800">
                  {productsSearchQ.isLoading ? (
                    <div className="p-3 text-center text-slate-400">Mencari produk...</div>
                  ) : searchResults.length === 0 ? (
                    <div className="p-3 text-center text-slate-400">Produk tidak ditemukan.</div>
                  ) : (
                    searchResults.map((p) => {
                      const inList = pktItems.find((i) => i.kode_produk === p.kode_produk);
                      return (
                        <button
                          key={p.kode_produk}
                          type="button"
                          onClick={() => handleAddProduct(p)}
                          className="w-full text-left px-3 py-1.5 hover:bg-indigo-50 dark:hover:bg-indigo-950/40 flex items-center justify-between gap-2 text-[11px]"
                        >
                          <div className="min-w-0 truncate">
                            <span className="font-mono font-bold text-indigo-700 dark:text-indigo-300">
                              {p.kode_produk}
                            </span>{' '}
                            — <span className="font-semibold text-slate-900 dark:text-white">{p.nama_produk}</span>
                          </div>
                          <div className="flex items-center gap-2 shrink-0">
                            <span className="font-mono text-slate-500">{formatCurrency(p.harga ?? 0)}</span>
                            <span className="px-2 py-0.5 rounded bg-indigo-600 text-white font-bold text-[10px]">
                              {inList ? `+1 (${inList.jumlah}×)` : '+ Tambah'}
                            </span>
                          </div>
                        </button>
                      );
                    })
                  )}
                </div>

                {/* Daftar Item Komponen Editable Inline */}
                {pktItems.length > 0 && (
                  <div className="rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 overflow-hidden">
                    <table className="w-full text-[11px]">
                      <thead className="bg-slate-50 dark:bg-slate-800 text-slate-600 dark:text-slate-300">
                        <tr>
                          <th className="text-left px-3 py-2">Produk Komponen</th>
                          <th className="text-right px-2 py-2 w-20">Qty</th>
                          <th className="text-right px-2 py-2 w-28">Harga Satuan</th>
                          <th className="text-right px-2 py-2 w-24">Subtotal</th>
                          <th className="w-9 px-2 py-2"></th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                        {pktItems.map((it, idx) => (
                          <tr key={it.kode_produk}>
                            <td className="px-3 py-2">
                              <div className="font-bold text-slate-900 dark:text-white">{it.nama_produk}</div>
                              <div className="text-[10px] text-slate-500 font-mono">
                                {it.kode_produk}
                                {it.qty_available != null ? ` • Stok tersedia: ${it.qty_available}` : ''}
                              </div>
                            </td>
                            <td className="px-2 py-2">
                              <input
                                type="number"
                                min={1}
                                step={1}
                                value={it.jumlah}
                                onChange={(e) => {
                                  const nextQty = Math.max(1, Number(e.target.value) || 1);
                                  setPktItems((prev) =>
                                    prev.map((row, i) => (i === idx ? { ...row, jumlah: nextQty } : row)),
                                  );
                                }}
                                className="w-full rounded border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-2 py-1 text-right font-mono font-bold"
                              />
                            </td>
                            <td className="px-2 py-2">
                              <input
                                type="number"
                                min={0}
                                step={500}
                                value={it.harga}
                                onChange={(e) => {
                                  const nextHarga = Math.max(0, Number(e.target.value) || 0);
                                  setPktItems((prev) =>
                                    prev.map((row, i) => (i === idx ? { ...row, harga: nextHarga } : row)),
                                  );
                                }}
                                className="w-full rounded border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-2 py-1 text-right font-mono"
                              />
                            </td>
                            <td className="px-2 py-2 text-right font-mono font-bold text-slate-800 dark:text-slate-200">
                              {formatCurrency(it.jumlah * it.harga)}
                            </td>
                            <td className="px-2 py-2 text-center">
                              <button
                                type="button"
                                onClick={() => setPktItems((prev) => prev.filter((_, i) => i !== idx))}
                                className="p-1 rounded hover:bg-rose-100 text-rose-500"
                                title="Hapus komponen"
                              >
                                <Trash2 className="h-3.5 w-3.5" />
                              </button>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>

              {/* Live Economics & Stock Summary Strip */}
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 text-[11px]">
                <div className="rounded-xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700 p-2.5">
                  <div className="text-slate-500">Total Harga Normal</div>
                  <div className="font-mono font-black text-sm text-slate-900 dark:text-white">
                    {formatCurrency(calc.normalTotal)}
                  </div>
                </div>
                <div className="rounded-xl bg-emerald-50 dark:bg-emerald-950/30 border border-emerald-200 dark:border-emerald-800 p-2.5">
                  <div className="text-emerald-700 dark:text-emerald-300">Harga Nett &amp; Hemat</div>
                  <div className="font-mono font-black text-sm text-emerald-800 dark:text-emerald-200">
                    {formatCurrency(calc.netPrice)}
                  </div>
                  <div className="text-[10px] text-emerald-700 dark:text-emerald-400">
                    Hemat {formatCurrency(calc.savingsRp)} ({calc.savingsPct.toFixed(1)}%)
                  </div>
                </div>
                <div className="rounded-xl bg-indigo-50 dark:bg-indigo-950/30 border border-indigo-200 dark:border-indigo-800 p-2.5">
                  <div className="text-indigo-700 dark:text-indigo-300">Est. HPP &amp; Margin</div>
                  <div className="font-mono font-black text-sm text-indigo-900 dark:text-indigo-200">
                    {formatCurrency(calc.hppTotal)}
                  </div>
                  <div className="text-[10px] text-indigo-700 dark:text-indigo-400">
                    {calc.marginPct != null ? `Margin ${calc.marginPct.toFixed(1)}%` : 'Sebagian HPP belum diisi'}
                  </div>
                </div>
                <div className="rounded-xl bg-amber-50 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-800 p-2.5">
                  <div className="text-amber-800 dark:text-amber-300">Kapasitas Stok Paket</div>
                  <div className="font-mono font-black text-sm text-amber-950 dark:text-amber-200">
                    {calc.minPacks != null ? `${calc.minPacks} paket` : '-'}
                  </div>
                  <div className="text-[10px] text-amber-700 dark:text-amber-400">Dari stok tersedia komponen</div>
                </div>
              </div>
            </div>

            <div className="px-5 py-3.5 border-t border-slate-200 dark:border-slate-800 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setShowPaketModal(false)}
                className="rounded-xl border border-slate-300 dark:border-slate-700 px-4 py-2 text-xs font-semibold"
              >
                Batal
              </button>
              <button
                type="button"
                disabled={pktSubmitting || !pktName.trim() || pktItems.length === 0}
                onClick={() => void handleSavePaket()}
                className="rounded-xl bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 text-white px-5 py-2 text-xs font-extrabold shadow-xs"
              >
                {pktSubmitting ? 'Menyimpan...' : isEditMode ? 'Simpan Perubahan Paket' : 'Simpan Paket Bundling'}
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
