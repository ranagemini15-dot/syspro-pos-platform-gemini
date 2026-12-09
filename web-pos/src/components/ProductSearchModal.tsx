import { useEffect, useState } from 'react';
import { Package, Search, X } from 'lucide-react';
import { posApi } from '../lib/api';
import { formatCurrency } from '../lib/format';
import { ProductImage } from './common/ProductImage';
import { FsnCornerBadge, FsnLegendStrip } from './common/FsnBadge';
import type { Product } from '../types/pos';

interface ProductSearchModalProps {
  kodeCabang: string;
  onSelect: (product: Product) => void;
  onClose: () => void;
}

export function ProductSearchModal({ kodeCabang, onSelect, onClose }: ProductSearchModalProps) {
  const [query, setQuery] = useState('');
  const [items, setItems] = useState<Product[]>([]);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    const timer = window.setTimeout(async () => {
      setLoading(true);
      try {
        const res = await posApi.searchProducts(query, kodeCabang, 40);
        setItems(res.items ?? []);
      } catch {
        setItems([]);
      } finally {
        setLoading(false);
      }
    }, 180);
    return () => window.clearTimeout(timer);
  }, [query, kodeCabang]);

  useEffect(() => {
    const onEsc = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onEsc);
    return () => window.removeEventListener('keydown', onEsc);
  }, [onClose]);

  return (
    <div className="fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-sm flex items-end sm:items-center justify-center p-0 sm:p-4">
      <div className="w-full max-w-3xl bg-white dark:bg-slate-900 rounded-t-3xl sm:rounded-2xl shadow-2xl border border-slate-200 dark:border-slate-800 overflow-hidden flex flex-col max-h-[92dvh] sm:max-h-[82vh]">
        <div className="px-5 py-4 bg-slate-900 text-white flex items-center justify-between">
          <div className="flex items-center gap-2">
            <Package className="h-5 w-5 text-indigo-400" />
            <h2 className="font-semibold">Cari Produk (F3)</h2>
          </div>
          <button onClick={onClose} className="p-1.5 rounded-lg hover:bg-slate-800 text-slate-300">
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="p-4 border-b border-slate-200 bg-slate-50">
          <div className="relative">
            <Search className="h-4 w-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              autoFocus
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Ketik nama produk, kode barcode, ISBN, atau kode produk..."
              className="w-full rounded-xl border border-slate-300 bg-white pl-10 pr-4 py-2.5 text-sm focus:border-indigo-500 focus:ring-2 focus:ring-indigo-200 outline-none"
            />
          </div>
        </div>

        <div className="px-5 py-1.5 border-b border-slate-100 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/40"><FsnLegendStrip compact /></div>
        <div className="overflow-y-auto flex-1 divide-y divide-slate-100">
          {loading ? (
            <div className="p-8 text-center text-sm text-slate-400">Mencari katalog produk...</div>
          ) : items.length === 0 ? (
            <div className="p-8 text-center text-sm text-slate-400">Produk tidak ditemukan.</div>
          ) : (
            items.map((prod) => (
              <button
                key={prod.kode_produk}
                type="button"
                onClick={() => {
                  onSelect(prod);
                  onClose();
                }}
                className="w-full px-5 py-3 text-left hover:bg-indigo-50/70 dark:hover:bg-slate-800/80 transition flex items-center justify-between gap-4"
              >
                <div className="flex items-center gap-3 min-w-0">
                  <div className="relative shrink-0">
                    <ProductImage
                      src={prod.image_url}
                      alt={prod.nama_produk}
                      className="w-11 h-11 rounded-lg object-cover border border-slate-200 dark:border-slate-700 shrink-0"
                    />
                    <FsnCornerBadge source={prod} size="sm" className="absolute -top-1 -left-1" />
                  </div>
                  <div className="min-w-0">
                    <div className="font-medium text-slate-900 dark:text-white truncate flex items-center gap-2">
                      <span className="truncate">{prod.nama_produk}</span>
                      {prod.promo_badge && (
                        <span className="text-[10px] font-extrabold px-1.5 py-0.5 rounded bg-amber-100 dark:bg-amber-950 text-amber-800 dark:text-amber-300 shrink-0">
                          {prod.promo_badge}
                        </span>
                      )}
                    </div>
                    <div className="text-xs text-slate-500 dark:text-slate-400 flex items-center gap-2 mt-0.5 font-mono">
                      <span>{prod.kode_produk}</span>
                      {prod.kode_barcode && <span>• BC: {prod.kode_barcode}</span>}
                      {prod.category && <span className="font-sans text-indigo-600 dark:text-indigo-400">• {prod.category}</span>}
                    </div>
                  </div>
                </div>
                <div className="text-right shrink-0 tabular-nums">
                  <div className="font-bold text-slate-900">{formatCurrency(prod.harga)}</div>
                  <div className="text-xs flex items-center justify-end gap-2">
                    {prod.diskon > 0 && (
                      <span className="px-1.5 py-0.5 rounded bg-emerald-100 text-emerald-700 font-semibold">
                        -{prod.diskon}%
                      </span>
                    )}
                    {prod.qty_available !== undefined && prod.qty_available !== null && (
                      <span className={prod.qty_available > 0 ? 'text-slate-500' : 'text-rose-600 font-semibold'}>
                        Stok: {prod.qty_available}
                      </span>
                    )}
                  </div>
                </div>
              </button>
            ))
          )}
        </div>
      </div>
    </div>
  );
}
