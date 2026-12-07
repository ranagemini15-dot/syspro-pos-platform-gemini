import { useMemo, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Package, Plus, Search, Trash2 } from 'lucide-react';
import { backofficeApi } from '../../lib/backofficeApi';

export interface PackageSKUFormRow {
  kode_produk: string;
  nama_produk?: string;
  qty_per_pax: number;
}

interface EventPackageSKUPickerProps {
  kodePaket: string;
  onKodePaketChange: (val: string) => void;
  items: PackageSKUFormRow[];
  onItemsChange: (rows: PackageSKUFormRow[]) => void;
}

export function EventPackageSKUPicker({
  kodePaket,
  onKodePaketChange,
  items,
  onItemsChange,
}: EventPackageSKUPickerProps) {
  const [skuSearch, setSkuSearch] = useState('');

  const paketQ = useQuery({
    queryKey: ['bo-paket-bundling-event-link'],
    queryFn: () => backofficeApi.listPaket(),
    staleTime: 60_000,
  });

  const prodQ = useQuery({
    queryKey: ['bo-products-event-sku-picker', skuSearch],
    queryFn: () => backofficeApi.listProducts({ q: skuSearch.trim(), limit: 15 }),
    enabled: skuSearch.trim().length >= 2,
  });

  const paketList = paketQ.data?.items ?? [];
  const searchResults = useMemo(() => {
    const existing = new Set(items.map((i) => i.kode_produk));
    return (prodQ.data?.items ?? []).filter((p) => !existing.has(p.kode_produk));
  }, [prodQ.data?.items, items]);

  const handleAddSKU = (kodeProduk: string, namaProduk: string) => {
    onItemsChange([...items, { kode_produk: kodeProduk, nama_produk: namaProduk, qty_per_pax: 1 }]);
    setSkuSearch('');
  };

  const handleQtyChange = (kodeProduk: string, qty: number) => {
    onItemsChange(
      items.map((it) => (it.kode_produk === kodeProduk ? { ...it, qty_per_pax: Math.max(0.1, qty) } : it)),
    );
  };

  const handleRemove = (kodeProduk: string) => {
    onItemsChange(items.filter((it) => it.kode_produk !== kodeProduk));
  };

  return (
    <div className="rounded-xl border border-emerald-200/90 dark:border-emerald-900 bg-emerald-50/40 dark:bg-emerald-950/20 p-3 space-y-2.5 text-xs">
      <div className="font-extrabold text-emerald-900 dark:text-emerald-300 flex items-center gap-1.5">
        <Package className="h-3.5 w-3.5" /> Pemetaan Stok Produk (Soft-Book 24 Jam &amp; Hard-Book)
      </div>
      <p className="text-[11px] text-slate-600 dark:text-slate-400">
        Hubungkan paket ini ke SKU produk agar saat WA konfirmasi jadwal dikirim, stok otomatis masuk{' '}
        <code>qty_booked</code> (tidak langsung dijual hingga Hari-H Check-in).
      </p>

      <div>
        <label className="font-bold text-slate-600 dark:text-slate-300 text-[11px]">
          Link Master Paket Bundling (Opsional)
        </label>
        <select
          value={kodePaket}
          onChange={(e) => onKodePaketChange(e.target.value)}
          className="mt-1 w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-2.5 py-1.5 text-xs"
        >
          <option value="">-- Tidak pakai link Paket Bundling (pilih SKU manual di bawah) --</option>
          {paketList.map((pk) => (
            <option key={pk.kode_paket} value={pk.kode_paket}>
              {pk.kode_paket} — {pk.nama_paket}
            </option>
          ))}
        </select>
      </div>

      {/* Pencarian SKU langsung */}
      <div className="space-y-1.5">
        <label className="font-bold text-slate-600 dark:text-slate-300 text-[11px]">
          Komposisi SKU Langsung per Pax ({items.length} SKU)
        </label>
        <div className="relative">
          <Search className="h-3.5 w-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={skuSearch}
            onChange={(e) => setSkuSearch(e.target.value)}
            placeholder="Ketik min. 2 huruf nama/kode produk untuk ditambah..."
            className="w-full pl-8 pr-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800"
          />
        </div>
        {skuSearch.trim().length >= 2 && searchResults.length > 0 && (
          <div className="rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 max-h-36 overflow-y-auto divide-y divide-slate-100 dark:divide-slate-800 shadow-sm">
            {searchResults.map((p) => (
              <button
                key={p.kode_produk}
                type="button"
                onClick={() => handleAddSKU(p.kode_produk, p.nama_produk)}
                className="w-full text-left px-2.5 py-1.5 hover:bg-emerald-50 dark:hover:bg-emerald-950/40 flex items-center justify-between gap-2 text-[11px]"
              >
                <span className="truncate">
                  <strong className="font-mono">{p.kode_produk}</strong> — {p.nama_produk}
                </span>
                <span className="inline-flex items-center gap-0.5 font-bold text-emerald-700 shrink-0">
                  <Plus className="h-3 w-3" /> Tambah
                </span>
              </button>
            ))}
          </div>
        )}

        {items.length > 0 && (
          <div className="space-y-1.5 pt-1">
            {items.map((it) => (
              <div
                key={it.kode_produk}
                className="rounded-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 px-2.5 py-1.5 flex items-center justify-between gap-2 text-[11px]"
              >
                <div className="min-w-0 truncate">
                  <span className="font-mono font-bold text-indigo-700 dark:text-indigo-300">{it.kode_produk}</span>
                  {it.nama_produk ? ` — ${it.nama_produk}` : ''}
                </div>
                <div className="flex items-center gap-1.5 shrink-0">
                  <input
                    type="number"
                    min={0.1}
                    step={0.5}
                    value={it.qty_per_pax}
                    onChange={(e) => handleQtyChange(it.kode_produk, Number(e.target.value) || 1)}
                    className="w-16 rounded border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-1.5 py-0.5 text-right font-bold"
                    title="Qty per pax"
                  />
                  <span className="text-[10px] text-slate-500">/pax</span>
                  <button
                    type="button"
                    onClick={() => handleRemove(it.kode_produk)}
                    className="p-1 rounded hover:bg-rose-100 text-rose-600"
                    title="Hapus SKU"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
