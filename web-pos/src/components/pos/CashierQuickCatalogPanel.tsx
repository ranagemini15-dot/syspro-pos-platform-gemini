import { Camera, Minus, Plus, Search, Sparkles } from 'lucide-react';
import { posApi } from '../../lib/api';
import { formatCurrency } from '../../lib/format';
import { ProductImage } from '../common/ProductImage';
import { FsnCornerBadge, FsnLegendStrip } from '../common/FsnBadge';
import { getPromoBadgeClass } from './posEventHelpers';
import type { Product } from '../../types/pos';

export type PosPaketItem = Awaited<ReturnType<typeof posApi.listPaketBundling>>['items'][number];

interface CashierQuickCatalogPanelProps {
    catalogTab: 'produk' | 'paket';
    onChangeCatalogTab: (tab: 'produk' | 'paket') => void;
    catalogQuery: string;
    onChangeCatalogQuery: (q: string) => void;
    catalogCategory: string;
    onChangeCatalogCategory: (cat: string) => void;
    catalogPromoOnly: boolean;
    onToggleCatalogPromoOnly: () => void;
    onResetFilters: () => void;
    catalogCategories: string[];
    catalogPromoCount: number;
    products: Product[];
    isProductsFetching: boolean;
    paketList: PosPaketItem[];
    isPaketLoading: boolean;
    cartQtyByProduct: Map<string, number>;
    onAddProduct: (product: Product) => void;
    onUpdateProductQty: (kodeProduk: string, nextQty: number) => void;
    onAddPaket: (paket: PosPaketItem) => void;
    onOpenCameraScanner: () => void;
}

export function CashierQuickCatalogPanel({
    catalogTab,
    onChangeCatalogTab,
    catalogQuery,
    onChangeCatalogQuery,
    catalogCategory,
    onChangeCatalogCategory,
    catalogPromoOnly,
    onToggleCatalogPromoOnly,
    onResetFilters,
    catalogCategories,
    catalogPromoCount,
    products,
    isProductsFetching,
    paketList,
    isPaketLoading,
    cartQtyByProduct,
    onAddProduct,
    onUpdateProductQty,
    onAddPaket,
    onOpenCameraScanner,
}: CashierQuickCatalogPanelProps) {
    const filteredPaket = paketList.filter(
        (pk) =>
            !catalogQuery.trim() ||
            pk.nama_paket.toLowerCase().includes(catalogQuery.toLowerCase()) ||
            pk.kode_paket.toLowerCase().includes(catalogQuery.toLowerCase()),
    );

    return (
        <section className="w-full md:w-[44%] lg:w-80 xl:w-96 bg-white dark:bg-slate-900 md:border-r border-slate-200 dark:border-slate-800 flex flex-col shrink-0 overflow-hidden">
            <div className="p-3 border-b border-slate-200 dark:border-slate-800 space-y-2">
                <div className="mb-2"><FsnLegendStrip compact /></div>
                            <div className="grid grid-cols-2 gap-1 rounded-xl bg-slate-100 dark:bg-slate-800 p-1 text-[11px] font-bold">
                    <button
                        type="button"
                        onClick={() => onChangeCatalogTab('produk')}
                        className={`py-1.5 rounded-lg transition ${catalogTab === 'produk'
                                ? 'bg-white dark:bg-slate-900 text-indigo-600 dark:text-indigo-400 shadow-xs'
                                : 'text-slate-500 dark:text-slate-400'
                            }`}
                    >
                        Produk
                    </button>
                    <button
                        type="button"
                        onClick={() => onChangeCatalogTab('paket')}
                        className={`py-1.5 rounded-lg transition flex items-center justify-center gap-1 ${catalogTab === 'paket'
                                ? 'bg-white dark:bg-slate-900 text-amber-600 dark:text-amber-400 shadow-xs'
                                : 'text-slate-500 dark:text-slate-400'
                            }`}
                    >
                        <Sparkles className="h-3 w-3" /> Paket Bundling
                    </button>
                </div>

                <div className="flex gap-2">
                    <div className="relative flex-1">
                        <Search className="h-3.5 w-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
                        <input
                            type="text"
                            value={catalogQuery}
                            onChange={(e) => onChangeCatalogQuery(e.target.value)}
                            placeholder={
                                catalogTab === 'paket'
                                    ? 'Cari paket bundling...'
                                    : catalogPromoOnly
                                        ? 'Cari barang promo...'
                                        : 'Cari produk di katalog cepat...'
                            }
                            className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 pl-8 pr-3 py-2 text-xs focus:outline-none focus:ring-2 focus:ring-indigo-500"
                        />
                    </div>
                    <button
                        type="button"
                        onClick={onOpenCameraScanner}
                        className="lg:hidden rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white px-3 py-2 text-xs font-bold flex items-center gap-1 shrink-0"
                    >
                        <Camera className="h-3.5 w-3.5" />
                    </button>
                </div>

                {catalogTab === 'produk' && (catalogCategories.length > 0 || catalogPromoCount > 0) && (
                    <div className="flex gap-1 overflow-x-auto no-scrollbar pb-0.5">
                        <button
                            type="button"
                            onClick={onResetFilters}
                            className={`px-2.5 py-1 rounded-full text-[10px] font-bold whitespace-nowrap transition ${!catalogPromoOnly && catalogCategory === ''
                                    ? 'bg-indigo-600 text-white'
                                    : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 hover:bg-slate-200 dark:hover:bg-slate-700'
                                }`}
                        >
                            Semua
                        </button>
                        <button
                            type="button"
                            onClick={onToggleCatalogPromoOnly}
                            className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[10px] font-extrabold whitespace-nowrap transition ${catalogPromoOnly
                                    ? 'bg-amber-500 text-slate-950 shadow-xs'
                                    : 'bg-amber-100 dark:bg-amber-950/60 text-amber-800 dark:text-amber-300 border border-amber-300/70 dark:border-amber-800/70 hover:bg-amber-200 dark:hover:bg-amber-900/60'
                                }`}
                        >
                            <Sparkles className="h-2.5 w-2.5" />
                            <span>Khusus Promo</span>
                            {catalogPromoCount > 0 && (
                                <span
                                    className={`px-1 rounded-full text-[9px] tabular-nums ${catalogPromoOnly
                                            ? 'bg-slate-950/20 text-slate-950'
                                            : 'bg-amber-500/20 text-amber-900 dark:text-amber-200'
                                        }`}
                                >
                                    {catalogPromoCount}
                                </span>
                            )}
                        </button>
                        {catalogCategories.map((cat) => (
                            <button
                                key={cat}
                                type="button"
                                onClick={() => onChangeCatalogCategory(catalogCategory === cat ? '' : cat)}
                                className={`px-2.5 py-1 rounded-full text-[10px] font-bold whitespace-nowrap transition ${catalogCategory === cat
                                        ? 'bg-indigo-600 text-white'
                                        : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 hover:bg-slate-200 dark:hover:bg-slate-700'
                                    }`}
                            >
                                {cat}
                            </button>
                        ))}
                    </div>
                )}
            </div>

            <div className="flex-1 overflow-y-auto p-2.5">
                {catalogTab === 'paket' ? (
                    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-1 gap-2">
                        {isPaketLoading ? (
                            <div className="col-span-full py-10 text-center text-xs text-slate-400">Memuat paket bundling...</div>
                        ) : filteredPaket.length === 0 ? (
                            <div className="col-span-full py-10 text-center text-xs text-slate-400">
                                Belum ada paket bundling aktif.
                            </div>
                        ) : (
                            filteredPaket.map((pk) => (
                                <button
                                    key={pk.kode_paket}
                                    type="button"
                                    onClick={() => onAddPaket(pk)}
                                    className="w-full rounded-xl border border-amber-200 dark:border-amber-800/80 bg-amber-50/60 dark:bg-amber-950/30 hover:border-amber-400 p-3 text-left transition space-y-1.5"
                                >
                                    <div className="flex items-center justify-between gap-2">
                                        <span className="text-xs font-extrabold text-slate-900 dark:text-white">{pk.nama_paket}</span>
                                        {pk.diskon_paket > 0 && (
                                            <span className="text-[10px] font-extrabold px-1.5 py-0.5 rounded bg-emerald-600 text-white">
                                                -{pk.diskon_paket}%
                                            </span>
                                        )}
                                    </div>
                                    <div className="text-[10px] text-slate-500 dark:text-slate-400">
                                        Isi: {pk.items.map((i) => `${i.jumlah}x ${i.nama_produk || i.kode_produk}`).join(', ') || '-'}
                                    </div>
                                    <div className="text-xs font-extrabold text-amber-700 dark:text-amber-400 tabular-nums">
                                        {formatCurrency(pk.harga_paket)}
                                    </div>
                                </button>
                            ))
                        )}
                    </div>
                ) : (
                    <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-2 gap-2.5 items-stretch">
                        {isProductsFetching && products.length === 0 ? (
                            <div className="col-span-full py-10 text-center text-xs text-slate-400">Memuat katalog...</div>
                        ) : products.length === 0 ? (
                            <div className="col-span-full py-10 text-center text-xs text-slate-400 space-y-2">
                                <div>
                                    {catalogPromoOnly
                                        ? 'Tidak ada barang promo yang cocok dengan filter saat ini.'
                                        : 'Produk tidak ditemukan.'}
                                </div>
                                {catalogPromoOnly && (
                                    <button
                                        type="button"
                                        onClick={onResetFilters}
                                        className="text-indigo-600 dark:text-indigo-400 font-bold hover:underline"
                                    >
                                        Tampilkan Semua Produk
                                    </button>
                                )}
                            </div>
                        ) : (
                            products.map((p) => {
                                const hasStock = p.qty_available !== null && p.qty_available !== undefined;
                                const stockQty = hasStock ? Number(p.qty_available) : null;
                                const inCartQty = cartQtyByProduct.get(p.kode_produk) ?? 0;
                                const stockTone =
                                    stockQty === null
                                        ? ''
                                        : stockQty <= 0
                                            ? 'bg-rose-100 dark:bg-rose-950 text-rose-700 dark:text-rose-300'
                                            : stockQty <= 5
                                                ? 'bg-amber-100 dark:bg-amber-950 text-amber-700 dark:text-amber-300'
                                                : 'bg-emerald-100 dark:bg-emerald-950 text-emerald-700 dark:text-emerald-300';

                                return (
                                    <div
                                        key={p.kode_produk}
                                        role="button"
                                        tabIndex={0}
                                        onClick={() => onAddProduct(p)}
                                        onKeyDown={(e) => {
                                            if (e.key === 'Enter' || e.key === ' ') {
                                                e.preventDefault();
                                                onAddProduct(p);
                                            }
                                        }}
                                        className={`w-full rounded-xl border p-2 text-left transition flex flex-col justify-between gap-2 group cursor-pointer select-none active:scale-[0.98] ${inCartQty > 0
                                                ? 'border-indigo-500 bg-indigo-50/60 dark:bg-indigo-950/40 ring-1 ring-indigo-500/40'
                                                : 'border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-800/60 hover:border-indigo-400 hover:bg-indigo-50/50 dark:hover:bg-indigo-950/40'
                                            }`}
                                    >
                                        <div className="relative w-full h-24 shrink-0 overflow-hidden rounded-lg border border-slate-200/70 dark:border-slate-700/70 bg-white dark:bg-slate-900">
                                            <ProductImage
                                                src={p.image_url}
                                                alt={p.nama_produk}
                                                className="w-full h-full object-cover group-hover:scale-[1.03] transition-transform"
                                            />
                                            <div className="absolute top-1.5 left-1.5 flex items-center gap-1 max-w-[68%]">
                                                <FsnCornerBadge source={p} size="md" className="shrink-0" />
                                                {p.promo_badge ? (
                                                    <span
                                                        className={`truncate text-[9px] font-extrabold px-1.5 py-0.5 rounded-md shadow-xs ${getPromoBadgeClass(p.promo_badge)}`}
                                                    >
                                                        {p.promo_badge}
                                                    </span>
                                                ) : p.diskon > 0 ? (
                                                    <span className="text-[9px] font-extrabold px-1.5 py-0.5 rounded-md bg-emerald-600 text-white shadow-xs shrink-0">
                                                        -{p.diskon}%
                                                    </span>
                                                ) : null}
                                            </div>
                                            {stockQty !== null && (
                                                <span
                                                    className={`absolute top-1.5 right-1.5 text-[9px] font-bold px-1.5 py-0.5 rounded-md shadow-xs tabular-nums ${stockTone}`}
                                                >
                                                    Stok {stockQty}
                                                </span>
                                            )}
                                        </div>
                                        <div className="px-0.5 w-full space-y-1">
                                            <div className="text-xs font-bold leading-snug line-clamp-2 min-h-[2rem]">{p.nama_produk}</div>
                                            <div className="text-[10px] font-mono text-slate-400 truncate">
                                                {p.kode_barcode || p.kode_produk}
                                            </div>
                                            <div className="flex items-center justify-between gap-1 pt-0.5">
                                                <span className="text-xs font-extrabold text-indigo-700 dark:text-indigo-400 tabular-nums">
                                                    {formatCurrency(p.harga)}
                                                </span>
                                                {inCartQty > 0 && (
                                                    <div
                                                        className="inline-flex items-center rounded-lg bg-indigo-600 text-white shadow-xs"
                                                        onClick={(e) => e.stopPropagation()}
                                                    >
                                                        <button
                                                            type="button"
                                                            onClick={() => onUpdateProductQty(p.kode_produk, inCartQty - 1)}
                                                            className="px-1.5 py-1 hover:bg-indigo-700 rounded-l-lg"
                                                            aria-label="Kurangi qty"
                                                        >
                                                            <Minus className="h-3 w-3" />
                                                        </button>
                                                        <span className="px-1.5 text-[11px] font-extrabold tabular-nums">{inCartQty}</span>
                                                        <button
                                                            type="button"
                                                            onClick={() => onAddProduct(p)}
                                                            className="px-1.5 py-1 hover:bg-indigo-700 rounded-r-lg"
                                                            aria-label="Tambah qty"
                                                        >
                                                            <Plus className="h-3 w-3" />
                                                        </button>
                                                    </div>
                                                )}
                                            </div>
                                        </div>
                                    </div>
                                );
                            })
                        )}
                    </div>
                )}
            </div>
        </section>
    );
}