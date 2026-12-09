import { useMemo, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import {
    Check,
    ChevronDown,
    ChevronUp,
    Plus,
    Search,
    Sparkles,
    Tag,
    X,
} from 'lucide-react';
import { useAuthStore } from '../../store/authStore';
import { formatCurrency } from '../../lib/format';
import { ProductImage } from '../common/ProductImage';
import { FsnCornerBadge } from '../common/FsnBadge';
import type { Product } from '../../types/pos';

const API_BASE = (import.meta.env.VITE_API_BASE_URL as string | undefined)?.replace(/\/$/, '') ?? '';

export interface PromoCatalogItem {
    kode_produk: string;
    kode_barcode?: string | null;
    nama_produk: string;
    image_url?: string | null;
    harga: number;
    diskon: number;
    promo_badge: string;
    qty_available?: number | null;
    category?: string | null;
  stock_classification?: string;
    rawProduct?: Product;
}

interface PromoCatalogStripProps {
    kodeCabang?: string;
    cartProductCodes?: string[];
    onAddPromoProduct: (item: PromoCatalogItem) => void;
}

async function fetchPromoCatalog(kodeCabang: string): Promise<PromoCatalogItem[]> {
    const token = useAuthStore.getState().accessToken;
    const headers: Record<string, string> = {};
    if (token) headers.Authorization = `Bearer ${token}`;

    const qs = new URLSearchParams({ limit: '40' });
    if (kodeCabang.trim()) qs.set('kode_cabang', kodeCabang.trim());

    const res = await fetch(`${API_BASE}/api/v1/pos/products/promo?${qs.toString()}`, { headers });
    if (!res.ok) return [];

    const json = await res.json();
    const payload = json.data ?? json;
    const items: Product[] = payload.items ?? [];

    // Jangan fallback ke cfd-signage saat items kosong — kosong berarti memang tidak ada promo aktif
    return items.map((p) => ({
        kode_produk: p.kode_produk,
        kode_barcode: p.kode_barcode,
        nama_produk: p.nama_produk,
        image_url: p.image_url,
        harga: p.harga,
        diskon: p.diskon ?? 0,
        promo_badge:
            p.promo_badge?.trim() ||
            (p.diskon > 0 ? `DISKON ${Math.round(p.diskon)}%` : 'PROMO'),
        qty_available: p.qty_available,
        category: p.category,
    stock_classification: p.stock_classification,
        rawProduct: p,
    }));
}

function getNetPrice(harga: number, diskonPct: number): number {
    if (diskonPct <= 0 || diskonPct > 100) return harga;
    return Math.max(0, Math.round(harga - (harga * diskonPct) / 100));
}

export function PromoCatalogStrip({
    kodeCabang = '',
    cartProductCodes = [],
    onAddPromoProduct,
}: PromoCatalogStripProps) {
    const [collapsed, setCollapsed] = useState(false);
    const [showAllModal, setShowAllModal] = useState(false);
    const [search, setSearch] = useState('');

    const { data: promoItems = [], isLoading } = useQuery({
        queryKey: ['pos-promo-catalog', kodeCabang],
        queryFn: () => fetchPromoCatalog(kodeCabang),
        staleTime: 15_000,
        refetchOnWindowFocus: true,
        refetchInterval: 60_000,
    });

    const cartCodeSet = useMemo(() => new Set(cartProductCodes), [cartProductCodes]);

    const filteredModalItems = useMemo(() => {
        const q = search.trim().toLowerCase();
        if (!q) return promoItems;
        return promoItems.filter(
            (p) =>
                p.nama_produk.toLowerCase().includes(q) ||
                p.kode_produk.toLowerCase().includes(q) ||
                (p.kode_barcode ?? '').toLowerCase().includes(q) ||
                p.promo_badge.toLowerCase().includes(q),
        );
    }, [promoItems, search]);

    if (!isLoading && promoItems.length === 0) return null;

    return (
        <>
            {/* Strip Katalog Promo di bawah panel Keranjang Belanja */}
            <div className="border-t border-slate-800/90 bg-gradient-to-r from-indigo-950/60 via-slate-900/95 to-slate-900/95 px-3.5 py-2.5 shrink-0">
                <div className="flex items-center justify-between gap-2">
                    <button
                        type="button"
                        onClick={() => setCollapsed((v) => !v)}
                        className="inline-flex items-center gap-1.5 text-[11px] font-extrabold tracking-wide uppercase text-amber-400 hover:text-amber-300 transition"
                    >
                        <Sparkles className="h-3.5 w-3.5 shrink-0" />
                        <span>Promo Spesial Hari Ini — Tawarkan ke Pelanggan</span>
                        <span className="ml-1 rounded-full bg-amber-400/15 border border-amber-400/30 px-1.5 py-0.2 text-[10px] font-bold text-amber-300">
                            {promoItems.length}
                        </span>
                        {collapsed ? <ChevronUp className="h-3.5 w-3.5" /> : <ChevronDown className="h-3.5 w-3.5" />}
                    </button>

                    {promoItems.length > 0 && (
                        <button
                            type="button"
                            onClick={() => {
                                setSearch('');
                                setShowAllModal(true);
                            }}
                            className="text-[11px] font-bold text-indigo-300 hover:text-white transition shrink-0"
                        >
                            Lihat Semua ({promoItems.length})
                        </button>
                    )}
                </div>

                {!collapsed && (
                    <div className="mt-2 flex gap-2.5 overflow-x-auto pb-1 scrollbar-thin">
                        {isLoading ? (
                            <div className="text-[11px] text-slate-400 py-2">Memuat daftar barang promo...</div>
                        ) : (
                            promoItems.slice(0, 12).map((item) => {
                                const inCart = cartCodeSet.has(item.kode_produk);
                                const zeroStock =
                                    item.qty_available !== undefined && item.qty_available !== null && item.qty_available <= 0;
                                const netPrice = getNetPrice(item.harga, item.diskon);

                                return (
                                    <button
                                        key={item.kode_produk}
                                        type="button"
                                        onClick={() => onAddPromoProduct(item)}
                                        title={
                                            zeroStock
                                                ? `Klik untuk menambahkan ${item.nama_produk} (Stok sistem: ${item.qty_available})`
                                                : `Klik untuk menambahkan ${item.nama_produk} ke keranjang`
                                        }
                                        className={`group min-w-[235px] max-w-[275px] shrink-0 text-left rounded-xl border px-2.5 py-2 flex items-center gap-2.5 transition cursor-pointer ${inCart
                                                ? 'border-emerald-500/50 bg-emerald-950/30 hover:bg-emerald-950/45'
                                                : 'border-slate-700/80 bg-slate-950/75 hover:border-amber-400/60 hover:bg-slate-900'
                                            }`}
                                    >
                                        <div className="relative shrink-0">
                      {item.image_url ? (
                        <ProductImage
                          src={item.image_url}
                          alt={item.nama_produk}
                          className="w-10 h-10 rounded-lg object-cover border border-slate-700 shrink-0"
                        />
                      ) : (
                        <div className="w-10 h-10 rounded-lg bg-indigo-950/80 border border-indigo-800/60 flex items-center justify-center text-indigo-300 shrink-0">
                          <Tag className="h-4 w-4" />
                        </div>
                      )}
                      <FsnCornerBadge source={item.rawProduct ?? item} size="sm" className="absolute -top-1 -left-1" />
                    </div>

                                        <div className="min-w-0 flex-1">
                                            <div className="text-xs font-bold text-slate-100 truncate group-hover:text-amber-200 transition">
                                                {item.nama_produk}
                                            </div>
                                            <div className="mt-1 flex items-center gap-1.5 flex-wrap">
                                                <span className="text-xs font-extrabold text-emerald-400 tabular-nums">
                                                    {formatCurrency(netPrice)}
                                                </span>
                                                {netPrice < item.harga && (
                                                    <span className="text-[10px] text-slate-500 line-through tabular-nums">
                                                        {formatCurrency(item.harga)}
                                                    </span>
                                                )}
                                                <span className="rounded px-1.5 py-0.5 text-[10px] font-black bg-amber-400 text-slate-950 leading-none">
                                                    {item.promo_badge}
                                                </span>
                                                {zeroStock && (
                                                    <span className="rounded px-1.5 py-0.5 text-[9px] font-bold bg-rose-950 text-rose-300 border border-rose-800 leading-none">
                                                        Stok {item.qty_available}
                                                    </span>
                                                )}
                                            </div>
                                        </div>

                                        <div
                                            className={`w-7 h-7 rounded-lg flex items-center justify-center shrink-0 transition ${inCart
                                                    ? 'bg-emerald-600/25 text-emerald-300 border border-emerald-500/40'
                                                    : 'bg-indigo-600/80 group-hover:bg-amber-400 group-hover:text-slate-950 text-white'
                                                }`}
                                        >
                                            {inCart ? <Check className="h-3.5 w-3.5" /> : <Plus className="h-3.5 w-3.5" />}
                                        </div>
                                    </button>
                                );
                            })
                        )}
                    </div>
                )}
            </div>

            {/* Modal Katalog Lengkap Barang Promo */}
            {showAllModal && (
                <div
                    className="fixed inset-0 z-50 bg-slate-950/75 backdrop-blur-xs flex items-center justify-center p-4"
                    onClick={() => setShowAllModal(false)}
                >
                    <div
                        className="w-full max-w-3xl rounded-2xl border border-slate-700 bg-slate-900 text-slate-100 shadow-2xl overflow-hidden flex flex-col max-h-[85vh]"
                        onClick={(e) => e.stopPropagation()}
                    >
                        <div className="px-5 py-3.5 border-b border-slate-800 flex items-center justify-between">
                            <div className="flex items-center gap-2">
                                <Sparkles className="h-4 w-4 text-amber-400" />
                                <span className="font-bold text-sm text-white">
                                    Katalog Barang Promo Aktif ({promoItems.length} Produk)
                                </span>
                            </div>
                            <button
                                type="button"
                                onClick={() => setShowAllModal(false)}
                                className="p-1 rounded-lg hover:bg-slate-800 text-slate-400 hover:text-white"
                            >
                                <X className="h-4 w-4" />
                            </button>
                        </div>

                        <div className="p-4 border-b border-slate-800 bg-slate-950/50">
                            <div className="relative">
                                <Search className="h-4 w-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                                <input
                                    type="text"
                                    autoFocus
                                    value={search}
                                    onChange={(e) => setSearch(e.target.value)}
                                    placeholder="Cari nama produk, kode, barcode, atau jenis promo (BOGO, 30%)..."
                                    className="w-full rounded-xl border border-slate-700 bg-slate-900 pl-9 pr-3 py-2 text-xs text-white placeholder:text-slate-500 focus:outline-none focus:ring-2 focus:ring-amber-400/60"
                                />
                            </div>
                        </div>

                        <div className="p-4 overflow-y-auto grid grid-cols-1 sm:grid-cols-2 gap-3">
                            {filteredModalItems.length === 0 ? (
                                <div className="col-span-full py-10 text-center text-xs text-slate-400">
                                    Tidak ada barang promo yang cocok dengan &ldquo;{search}&rdquo;.
                                </div>
                            ) : (
                                filteredModalItems.map((item) => {
                                    const inCart = cartCodeSet.has(item.kode_produk);
                                    const zeroStock =
                                        item.qty_available !== undefined && item.qty_available !== null && item.qty_available <= 0;
                                    const netPrice = getNetPrice(item.harga, item.diskon);

                                    return (
                                        <div
                                            key={item.kode_produk}
                                            className={`rounded-xl border p-3 flex items-center gap-3 transition ${inCart
                                                    ? 'border-emerald-500/50 bg-emerald-950/25'
                                                    : 'border-slate-800 bg-slate-950/60 hover:border-slate-700'
                                                }`}
                                        >
                                            <div className="relative shrink-0">
                      {item.image_url ? (
                        <ProductImage
                          src={item.image_url}
                          alt={item.nama_produk}
                          className="w-12 h-12 rounded-lg object-cover border border-slate-700 shrink-0"
                        />
                      ) : (
                        <div className="w-12 h-12 rounded-lg bg-indigo-950/80 border border-indigo-800/60 flex items-center justify-center text-indigo-300 shrink-0">
                          <Tag className="h-5 w-5" />
                        </div>
                      )}
                      <FsnCornerBadge source={item.rawProduct ?? item} size="sm" className="absolute -top-1 -left-1" />
                    </div>

                                            <div className="min-w-0 flex-1">
                                                <div className="text-xs font-bold text-white truncate">{item.nama_produk}</div>
                                                <div className="text-[10px] font-mono text-slate-400 truncate">
                                                    {item.kode_produk}
                                                    {item.kode_barcode ? ` · ${item.kode_barcode}` : ''}
                                                    {item.qty_available !== undefined && item.qty_available !== null
                                                        ? ` · Stok: ${item.qty_available}`
                                                        : ''}
                                                </div>
                                                <div className="mt-1 flex items-center gap-1.5 flex-wrap">
                                                    <span className="text-xs font-extrabold text-emerald-400 tabular-nums">
                                                        {formatCurrency(netPrice)}
                                                    </span>
                                                    {netPrice < item.harga && (
                                                        <span className="text-[10px] text-slate-500 line-through tabular-nums">
                                                            {formatCurrency(item.harga)}
                                                        </span>
                                                    )}
                                                    <span className="rounded px-1.5 py-0.5 text-[10px] font-black bg-amber-400 text-slate-950 leading-none">
                                                        {item.promo_badge}
                                                    </span>
                                                    {zeroStock && (
                                                        <span className="rounded px-1.5 py-0.5 text-[9px] font-bold bg-rose-950 text-rose-300 border border-rose-800 leading-none">
                                                            Stok {item.qty_available}
                                                        </span>
                                                    )}
                                                </div>
                                            </div>

                                            <button
                                                type="button"
                                                onClick={() => onAddPromoProduct(item)}
                                                className="inline-flex items-center gap-1 rounded-lg bg-amber-400 hover:bg-amber-300 text-slate-950 px-3 py-1.5 text-xs font-extrabold shrink-0 transition cursor-pointer"
                                            >
                                                <Plus className="h-3.5 w-3.5" />
                                                {inCart ? '+1' : 'Tambah'}
                                            </button>
                                        </div>
                                    );
                                })
                            )}
                        </div>
                    </div>
                </div>
            )}
        </>
    );
}