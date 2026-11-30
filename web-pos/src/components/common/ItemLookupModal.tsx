import { useMemo, useState } from 'react';
import { Package, Search, X } from 'lucide-react';
import type { Product } from '../../types/pos';

interface ItemLookupModalProps {
  open: boolean;
  items: Product[];
  onSelect: (item: Product) => void;
  onClose: () => void;
}

const fmt = new Intl.NumberFormat('id-ID', { maximumFractionDigits: 0 });

/**
 * Dedicated Inventory / Product lookup modal showing SKU, Barcode, UOM, Stock, and Price per README §7.
 */
export function ItemLookupModal({ open, items, onSelect, onClose }: ItemLookupModalProps) {
  const [q, setQ] = useState('');

  const filtered = useMemo(() => {
    const query = q.trim().toLowerCase();
    if (!query) return items.slice(0, 100);
    return items
      .filter(
        (p) =>
          p.kode_produk.toLowerCase().includes(query) ||
          (p.kode_barcode ?? '').toLowerCase().includes(query) ||
          p.nama_produk.toLowerCase().includes(query),
      )
      .slice(0, 100);
  }, [items, q]);

  if (!open) return null;

  return (
    <div className="fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-xs flex items-center justify-center p-4">
      <div className="w-full max-w-3xl rounded-2xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 shadow-2xl overflow-hidden">
        <div className="flex items-center justify-between px-5 py-3.5 border-b border-slate-200 dark:border-slate-800">
          <div className="flex items-center gap-2 font-bold text-slate-900 dark:text-slate-100 text-sm">
            <Package className="h-4 w-4 text-indigo-600" />
            Lookup Barang / Part Number
          </div>
          <button type="button" onClick={onClose} className="p-1 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800">
            <X className="h-4 w-4 text-slate-500" />
          </button>
        </div>

        <div className="p-3.5 border-b border-slate-100 dark:border-slate-800">
          <div className="relative">
            <Search className="h-4 w-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              autoFocus
              type="text"
              value={q}
              onChange={(e) => setQ(e.target.value)}
              placeholder="Cari kode produk, barcode, atau nama barang..."
              className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 pl-9 pr-3 py-2 text-sm text-slate-900 dark:text-slate-100"
            />
          </div>
        </div>

        <div className="max-h-96 overflow-y-auto">
          <table className="w-full text-xs">
            <thead className="sticky top-0 bg-slate-50 dark:bg-slate-800 text-slate-500 dark:text-slate-400">
              <tr>
                <th className="px-3 py-2 text-left">Kode / Barcode</th>
                <th className="px-3 py-2 text-left">Nama Barang</th>
                <th className="px-3 py-2 text-center">Satuan</th>
                <th className="px-3 py-2 text-right">Stok</th>
                <th className="px-3 py-2 text-right">Harga</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
              {filtered.length === 0 ? (
                <tr>
                  <td colSpan={5} className="py-10 text-center text-slate-400">
                    Barang tidak ditemukan.
                  </td>
                </tr>
              ) : (
                filtered.map((p) => (
                  <tr
                    key={p.kode_produk}
                    onClick={() => {
                      onSelect(p);
                      onClose();
                    }}
                    className="cursor-pointer hover:bg-indigo-50/70 dark:hover:bg-indigo-950/50 text-slate-800 dark:text-slate-200"
                  >
                    <td className="px-3 py-2 font-mono">
                      <div className="font-bold text-indigo-700 dark:text-indigo-400">{p.kode_produk}</div>
                      {p.kode_barcode && <div className="text-[11px] text-slate-400">{p.kode_barcode}</div>}
                    </td>
                    <td className="px-3 py-2 font-medium">{p.nama_produk}</td>
                    <td className="px-3 py-2 text-center">{p.satuan || 'PCS'}</td>
                    <td className="px-3 py-2 text-right tabular-nums">{p.qty_available ?? p.qty_fisik ?? '-'}</td>
                    <td className="px-3 py-2 text-right tabular-nums font-bold">Rp {fmt.format(p.harga)}</td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
