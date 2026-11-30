import { useMemo, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import {
    AlertTriangle,
    Download,
    Flame,
    PackageX,
    RefreshCw,
    Search,
    Sparkles,
    TrendingDown,
    X,
} from 'lucide-react';
import { backofficeApi, type StockIntelligenceItem } from '../../lib/backofficeApi';
import { APIError } from '../../lib/api';
import { formatCurrency } from '../../lib/format';
import { exportToExcel } from '../../lib/exportUtils';
import { ProductImage } from '../common/ProductImage';

type StatusFilter = 'ALL' | 'RESTOCK_ACTION' | 'DEAD_STOCK' | 'SLOW_MOVING' | 'HEALTHY';

const todayStr = () => new Date().toISOString().slice(0, 10);
const addDaysStr = (days: number) => {
    const d = new Date();
    d.setDate(d.getDate() + days);
    return d.toISOString().slice(0, 10);
};

export function StockIntelligencePanel({ kodeCabang = '' }: { kodeCabang?: string }) {
    const queryClient = useQueryClient();
    const [lookbackDays, setLookbackDays] = useState(30);
    const [targetCoverDays, setTargetCoverDays] = useState(21);
    const [filter, setFilter] = useState<StatusFilter>('RESTOCK_ACTION');
    const [search, setSearch] = useState('');
    const [feedback, setFeedback] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

    // 1-Klik Clearance Promo Modal State
    const [promoTarget, setPromoTarget] = useState<StockIntelligenceItem | null>(null);
    const [promoName, setPromoName] = useState('');
    const [promoPct, setPromoPct] = useState(20);
    const [promoEndDate, setPromoEndDate] = useState(addDaysStr(14));
    const [promoSubmitting, setPromoSubmitting] = useState(false);

    const { data, isFetching, refetch } = useQuery({
        queryKey: ['bo-stock-intelligence', kodeCabang, lookbackDays, targetCoverDays],
        queryFn: () =>
            backofficeApi.stockIntelligence({
                kode_cabang: kodeCabang,
                lookback_days: lookbackDays,
                target_cover_days: targetCoverDays,
            }),
        staleTime: 60_000,
    });

    const filteredItems = useMemo(() => {
        const items = data?.items ?? [];
        const q = search.trim().toLowerCase();
        return items.filter((it) => {
            if (
                filter === 'RESTOCK_ACTION' &&
                it.status !== 'OUT_OF_STOCK' &&
                it.status !== 'CRITICAL' &&
                it.status !== 'RESTOCK'
            ) {
                return false;
            }
            if (filter === 'DEAD_STOCK' && it.status !== 'DEAD_STOCK') return false;
            if (filter === 'SLOW_MOVING' && it.status !== 'SLOW_MOVING') return false;
            if (filter === 'HEALTHY' && it.status !== 'HEALTHY') return false;

            if (!q) return true;
            return (
                it.nama_produk.toLowerCase().includes(q) ||
                it.kode_produk.toLowerCase().includes(q) ||
                (it.kode_barcode ?? '').toLowerCase().includes(q) ||
                (it.category ?? '').toLowerCase().includes(q)
            );
        });
    }, [data?.items, filter, search]);

    const handleOpenClearancePromo = (item: StockIntelligenceItem) => {
        setFeedback(null);
        setPromoTarget(item);
        setPromoName(`Clearance ${item.nama_produk.slice(0, 45)}`);
        setPromoPct(item.status === 'DEAD_STOCK' ? 25 : 15);
        setPromoEndDate(addDaysStr(14));
    };

    const handleCreateClearancePromo = async () => {
        if (!promoTarget) return;
        setPromoSubmitting(true);
        setFeedback(null);
        try {
            await backofficeApi.createPromo({
                discount_name: promoName.trim() || `Clearance ${promoTarget.nama_produk}`,
                discount_type: 'percentage',
                discount_value: Math.max(1, Math.min(90, promoPct)),
                min_quantity: 1,
                applies_to: 'product',
                target_id: promoTarget.kode_produk,
                customer_group: 'all',
                discount_start_date: todayStr(),
                discount_end_date: promoEndDate,
                is_active: true,
            });
            setFeedback({
                type: 'ok',
                text: `Promo Clearance ${promoPct}% untuk "${promoTarget.nama_produk}" aktif hingga ${promoEndDate} & otomatis muncul di Strip Promo POS Kasir.`,
            });
            setPromoTarget(null);
            void queryClient.invalidateQueries({ queryKey: ['bo-promos'] });
            void queryClient.invalidateQueries({ queryKey: ['pos-promo-catalog'] });
        } catch (err) {
            setFeedback({
                type: 'err',
                text: err instanceof APIError ? err.message : 'Gagal membuat promo clearance.',
            });
        } finally {
            setPromoSubmitting(false);
        }
    };

    const handleExportExcel = () => {
        if (filteredItems.length === 0) return;
        exportToExcel({
            title: `Smart Restock & Dead-Stock (${filter})`,
            subtitle: `Analisis ${lookbackDays} hari terakhir • Target Cover Stok ${targetCoverDays} hari`,
            fileName: `stock-intelligence_${filter.toLowerCase()}_${todayStr()}`,
            rows: filteredItems.map((it) => ({
                kode_produk: it.kode_produk,
                kode_barcode: it.kode_barcode ?? '',
                nama_produk: it.nama_produk,
                kategori: it.category ?? '-',
                status: it.status,
                stok_tersedia: it.qty_available,
                terjual_periode: it.sold_qty_period,
                rata_per_hari: it.avg_daily_sales,
                doi_hari: it.days_of_inventory >= 9999 ? '∞' : it.days_of_inventory,
                saran_restock: it.suggested_restock,
                nilai_stok_hpp: it.stock_value_hpp,
                terakhir_terjual: it.last_sold_date ?? 'Belum pernah',
            })),
            columns: [
                { key: 'kode_produk', header: 'Kode Produk' },
                { key: 'kode_barcode', header: 'Barcode' },
                { key: 'nama_produk', header: 'Nama Produk' },
                { key: 'kategori', header: 'Kategori' },
                { key: 'status', header: 'Status' },
                { key: 'stok_tersedia', header: 'Stok Tersedia', isNumber: true, align: 'right' },
                { key: 'terjual_periode', header: `Terjual (${lookbackDays}h)`, isNumber: true, align: 'right' },
                { key: 'rata_per_hari', header: 'Rata/Hari', isNumber: true, align: 'right' },
                { key: 'doi_hari', header: 'DOI (Hari)', align: 'right' },
                { key: 'saran_restock', header: 'Saran Restock', isNumber: true, align: 'right' },
                { key: 'nilai_stok_hpp', header: 'Modal Mengendap (HPP)', isMoney: true, align: 'right' },
                { key: 'terakhir_terjual', header: 'Terakhir Terjual' },
            ],
        });
    };

    const s = data?.summary;

    const badgeForStatus = (st: StockIntelligenceItem['status']) => {
        switch (st) {
            case 'OUT_OF_STOCK':
                return <span className="px-2 py-0.5 rounded-full text-[10px] font-extrabold bg-rose-600 text-white">HABIS (LARIS)</span>;
            case 'CRITICAL':
                return <span className="px-2 py-0.5 rounded-full text-[10px] font-extrabold bg-rose-100 dark:bg-rose-950 text-rose-700 dark:text-rose-300">KRITIS ≤7h</span>;
            case 'RESTOCK':
                return <span className="px-2 py-0.5 rounded-full text-[10px] font-extrabold bg-amber-100 dark:bg-amber-950 text-amber-800 dark:text-amber-300">RESTOCK ≤14h</span>;
            case 'DEAD_STOCK':
                return <span className="px-2 py-0.5 rounded-full text-[10px] font-extrabold bg-purple-100 dark:bg-purple-950 text-purple-700 dark:text-purple-300">DEAD-STOCK</span>;
            case 'SLOW_MOVING':
                return <span className="px-2 py-0.5 rounded-full text-[10px] font-extrabold bg-sky-100 dark:bg-sky-950 text-sky-700 dark:text-sky-300">SLOW ≥90h</span>;
            default:
                return <span className="px-2 py-0.5 rounded-full text-[10px] font-extrabold bg-emerald-100 dark:bg-emerald-950 text-emerald-700 dark:text-emerald-300">SEHAT</span>;
        }
    };

    return (
        <div className="space-y-4">
            {/* KPI Cards (Klik untuk langsung filter) */}
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 tabular-nums">
                <button
                    type="button"
                    onClick={() => setFilter('RESTOCK_ACTION')}
                    className={`text-left rounded-2xl border p-4 transition ${filter === 'RESTOCK_ACTION'
                            ? 'border-rose-500 bg-rose-50/70 dark:bg-rose-950/30 ring-1 ring-rose-500/40'
                            : 'border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 hover:border-rose-400'
                        }`}
                >
                    <div className="flex items-center justify-between text-[11px] font-bold text-rose-600 dark:text-rose-400">
                        <span>PERLU RESTOCK (DOI ≤ 14H)</span>
                        <Flame className="h-4 w-4" />
                    </div>
                    <div className="text-2xl font-extrabold text-slate-900 dark:text-white mt-1">
                        {(s?.out_of_stock_count ?? 0) + (s?.critical_restock_count ?? 0) + (s?.restock_soon_count ?? 0)} SKU
                    </div>
                    <div className="text-[10px] text-slate-500 mt-1">
                        Habis: <b>{s?.out_of_stock_count ?? 0}</b> · Kritis ≤7h: <b>{s?.critical_restock_count ?? 0}</b>
                    </div>
                </button>

                <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4">
                    <div className="flex items-center justify-between text-[11px] font-bold text-indigo-600 dark:text-indigo-400">
                        <span>ESTIMASI BUDGET RESTOCK</span>
                        <AlertTriangle className="h-4 w-4" />
                    </div>
                    <div className="text-2xl font-extrabold text-indigo-700 dark:text-indigo-400 mt-1">
                        {formatCurrency(s?.total_restock_cost_hpp ?? 0)}
                    </div>
                    <div className="text-[10px] text-slate-500 mt-1">
                        Saran beli: <b>{s?.total_restock_units ?? 0} pcs</b> (cover {targetCoverDays} hari)
                    </div>
                </div>

                <button
                    type="button"
                    onClick={() => setFilter('DEAD_STOCK')}
                    className={`text-left rounded-2xl border p-4 transition ${filter === 'DEAD_STOCK'
                            ? 'border-purple-500 bg-purple-50/70 dark:bg-purple-950/30 ring-1 ring-purple-500/40'
                            : 'border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 hover:border-purple-400'
                        }`}
                >
                    <div className="flex items-center justify-between text-[11px] font-bold text-purple-600 dark:text-purple-400">
                        <span>DEAD-STOCK (0 TERJUAL / {lookbackDays}H)</span>
                        <PackageX className="h-4 w-4" />
                    </div>
                    <div className="text-2xl font-extrabold text-slate-900 dark:text-white mt-1">
                        {s?.dead_stock_count ?? 0} SKU
                    </div>
                    <div className="text-[10px] text-purple-700 dark:text-purple-300 font-semibold mt-1">
                        Modal mengendap: {formatCurrency(s?.dead_stock_value_hpp ?? 0)}
                    </div>
                </button>

                <button
                    type="button"
                    onClick={() => setFilter('SLOW_MOVING')}
                    className={`text-left rounded-2xl border p-4 transition ${filter === 'SLOW_MOVING'
                            ? 'border-sky-500 bg-sky-50/70 dark:bg-sky-950/30 ring-1 ring-sky-500/40'
                            : 'border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 hover:border-sky-400'
                        }`}
                >
                    <div className="flex items-center justify-between text-[11px] font-bold text-sky-600 dark:text-sky-400">
                        <span>SLOW-MOVING (DOI ≥ 90H)</span>
                        <TrendingDown className="h-4 w-4" />
                    </div>
                    <div className="text-2xl font-extrabold text-slate-900 dark:text-white mt-1">
                        {s?.slow_moving_count ?? 0} SKU
                    </div>
                    <div className="text-[10px] text-slate-500 mt-1">Kandidat bundling / diskon ringan</div>
                </button>
            </div>

            {feedback && (
                <div
                    className={`rounded-xl px-4 py-2.5 text-xs font-semibold border ${feedback.type === 'ok'
                            ? 'bg-emerald-50 dark:bg-emerald-950/50 text-emerald-800 dark:text-emerald-300 border-emerald-200 dark:border-emerald-800'
                            : 'bg-rose-50 dark:bg-rose-950/50 text-rose-700 dark:text-rose-300 border-rose-200 dark:border-rose-800'
                        }`}
                >
                    {feedback.text}
                </div>
            )}

            {/* Control Bar */}
            <div className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-3.5 flex flex-wrap items-center justify-between gap-2.5 text-xs">
                <div className="flex flex-wrap items-center gap-2">
                    <div className="inline-flex rounded-xl bg-slate-100 dark:bg-slate-800 p-0.5 font-bold">
                        {(
                            [
                                ['RESTOCK_ACTION', 'Perlu Restock'],
                                ['DEAD_STOCK', 'Dead-Stock'],
                                ['SLOW_MOVING', 'Slow-Moving'],
                                ['HEALTHY', 'Sehat'],
                                ['ALL', 'Semua'],
                            ] as const
                        ).map(([key, label]) => (
                            <button
                                key={key}
                                type="button"
                                onClick={() => setFilter(key)}
                                className={`px-2.5 py-1.5 rounded-lg text-[11px] transition ${filter === key ? 'bg-indigo-600 text-white shadow-xs' : 'text-slate-600 dark:text-slate-300'
                                    }`}
                            >
                                {label}
                            </button>
                        ))}
                    </div>

                    <select
                        value={lookbackDays}
                        onChange={(e) => setLookbackDays(Number(e.target.value))}
                        className="rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-2.5 py-1.5 text-xs font-semibold"
                    >
                        <option value={14}>Histori 14 Hari</option>
                        <option value={30}>Histori 30 Hari</option>
                        <option value={60}>Histori 60 Hari</option>
                        <option value={90}>Histori 90 Hari</option>
                    </select>

                    <select
                        value={targetCoverDays}
                        onChange={(e) => setTargetCoverDays(Number(e.target.value))}
                        className="rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-2.5 py-1.5 text-xs font-semibold"
                    >
                        <option value={14}>Target Cover 14 Hari</option>
                        <option value={21}>Target Cover 21 Hari</option>
                        <option value={30}>Target Cover 30 Hari</option>
                    </select>
                </div>

                <div className="flex items-center gap-2 flex-1 sm:flex-initial">
                    <div className="relative flex-1 sm:w-56">
                        <Search className="h-3.5 w-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
                        <input
                            type="text"
                            value={search}
                            onChange={(e) => setSearch(e.target.value)}
                            placeholder="Cari produk / kategori..."
                            className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 pl-8 pr-3 py-1.5 text-xs"
                        />
                    </div>
                    <button
                        type="button"
                        onClick={() => void refetch()}
                        className="p-2 rounded-xl border border-slate-300 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800"
                        title="Refresh Analisis"
                    >
                        <RefreshCw className={`h-3.5 w-3.5 ${isFetching ? 'animate-spin' : ''}`} />
                    </button>
                    <button
                        type="button"
                        disabled={filteredItems.length === 0}
                        onClick={handleExportExcel}
                        className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 disabled:opacity-40 text-white px-3 py-1.5 text-xs font-bold"
                    >
                        <Download className="h-3.5 w-3.5" /> Excel
                    </button>
                </div>
            </div>

            {/* Table */}
            <div className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-sm overflow-hidden">
                <div className="overflow-x-auto">
                    <table className="w-full text-xs tabular-nums">
                        <thead className="bg-slate-50 dark:bg-slate-800/80 text-[11px] uppercase text-slate-500 border-b border-slate-200 dark:border-slate-800">
                            <tr>
                                <th className="py-2.5 pl-4 text-left">Produk</th>
                                <th className="py-2.5 text-center">Status</th>
                                <th className="py-2.5 text-right">Stok</th>
                                <th className="py-2.5 text-right">Terjual ({lookbackDays}h)</th>
                                <th className="py-2.5 text-right">DOI (Hari)</th>
                                <th className="py-2.5 text-right">Saran Restock</th>
                                <th className="py-2.5 text-right">Modal HPP</th>
                                <th className="py-2.5 pr-4 text-right">Aksi Cepat</th>
                            </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                            {isFetching && !data ? (
                                <tr>
                                    <td colSpan={8} className="py-10 text-center text-slate-400">
                                        Menganalisis kecepatan jual &amp; stok...
                                    </td>
                                </tr>
                            ) : filteredItems.length === 0 ? (
                                <tr>
                                    <td colSpan={8} className="py-10 text-center text-slate-400">
                                        Tidak ada SKU pada kategori ini.
                                    </td>
                                </tr>
                            ) : (
                                filteredItems.slice(0, 150).map((it) => (
                                    <tr key={it.kode_produk} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40">
                                        <td className="py-2.5 pl-4">
                                            <div className="flex items-center gap-2.5">
                                                <ProductImage
                                                    src={it.image_url}
                                                    alt={it.nama_produk}
                                                    className="w-9 h-9 rounded-lg object-cover border border-slate-200 dark:border-slate-700 shrink-0"
                                                />
                                                <div className="min-w-0">
                                                    <div className="font-semibold text-slate-900 dark:text-white truncate max-w-[240px]">
                                                        {it.nama_produk}
                                                    </div>
                                                    <div className="text-[10px] font-mono text-slate-400">
                                                        {it.kode_produk}
                                                        {it.last_sold_date ? ` · Terakhir laku ${it.last_sold_date}` : ' · Belum pernah terjual'}
                                                    </div>
                                                </div>
                                            </div>
                                        </td>
                                        <td className="py-2.5 text-center">{badgeForStatus(it.status)}</td>
                                        <td className="py-2.5 text-right font-bold">{it.qty_available}</td>
                                        <td className="py-2.5 text-right">
                                            <div className="font-semibold">{it.sold_qty_period} pcs</div>
                                            <div className="text-[10px] text-slate-400">{it.avg_daily_sales}/hari</div>
                                        </td>
                                        <td className="py-2.5 text-right font-bold">
                                            {it.days_of_inventory >= 9999 ? (
                                                <span className="text-purple-600 dark:text-purple-400">∞</span>
                                            ) : (
                                                <span
                                                    className={
                                                        it.days_of_inventory <= 7
                                                            ? 'text-rose-600 dark:text-rose-400'
                                                            : it.days_of_inventory <= 14
                                                                ? 'text-amber-600 dark:text-amber-400'
                                                                : 'text-slate-700 dark:text-slate-200'
                                                    }
                                                >
                                                    {it.days_of_inventory} h
                                                </span>
                                            )}
                                        </td>
                                        <td className="py-2.5 text-right">
                                            {it.suggested_restock > 0 ? (
                                                <span className="font-extrabold text-indigo-700 dark:text-indigo-400">
                                                    +{it.suggested_restock} pcs
                                                </span>
                                            ) : (
                                                <span className="text-slate-400">-</span>
                                            )}
                                        </td>
                                        <td className="py-2.5 text-right font-semibold">{formatCurrency(it.stock_value_hpp)}</td>
                                        <td className="py-2.5 pr-4 text-right">
                                            {(it.status === 'DEAD_STOCK' || it.status === 'SLOW_MOVING') && (
                                                <button
                                                    type="button"
                                                    onClick={() => handleOpenClearancePromo(it)}
                                                    className="inline-flex items-center gap-1 rounded-lg bg-amber-400 hover:bg-amber-300 text-slate-950 px-2.5 py-1 text-[11px] font-extrabold transition"
                                                >
                                                    <Sparkles className="h-3 w-3" /> Promo
                                                </button>
                                            )}
                                        </td>
                                    </tr>
                                ))
                            )}
                        </tbody>
                    </table>
                </div>
            </div>

            {/* Modal 1-Klik Buat Promo Clearance */}
            {promoTarget && (
                <div
                    className="fixed inset-0 z-50 bg-slate-950/70 backdrop-blur-xs flex items-center justify-center p-4"
                    onClick={() => setPromoTarget(null)}
                >
                    <div
                        className="w-full max-w-md rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-2xl overflow-hidden"
                        onClick={(e) => e.stopPropagation()}
                    >
                        <div className="px-5 py-3.5 bg-slate-900 text-white flex items-center justify-between">
                            <span className="font-bold text-sm flex items-center gap-2">
                                <Sparkles className="h-4 w-4 text-amber-400" />
                                Buat Promo Clearance Cepat
                            </span>
                            <button type="button" onClick={() => setPromoTarget(null)} className="p-1 rounded hover:bg-slate-800">
                                <X className="h-4 w-4" />
                            </button>
                        </div>
                        <div className="p-5 space-y-3.5 text-xs">
                            <div className="rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 p-3">
                                <div className="font-bold text-slate-900 dark:text-white">{promoTarget.nama_produk}</div>
                                <div className="text-[11px] text-slate-400 mt-0.5 tabular-nums">
                                    {promoTarget.kode_produk} · Stok: <b>{promoTarget.qty_available} pcs</b> · Harga:{' '}
                                    <b>{formatCurrency(promoTarget.harga)}</b>
                                </div>
                            </div>
                            <div>
                                <label className="font-semibold text-slate-600 dark:text-slate-300">Nama Promo</label>
                                <input
                                    value={promoName}
                                    onChange={(e) => setPromoName(e.target.value)}
                                    className="mt-1 w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2"
                                />
                            </div>
                            <div className="grid grid-cols-2 gap-3">
                                <div>
                                    <label className="font-semibold text-slate-600 dark:text-slate-300">Diskon (%)</label>
                                    <input
                                        type="number"
                                        min={1}
                                        max={90}
                                        value={promoPct}
                                        onChange={(e) => setPromoPct(Math.max(1, Math.min(90, Number(e.target.value) || 1)))}
                                        className="mt-1 w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 text-right font-extrabold tabular-nums"
                                    />
                                </div>
                                <div>
                                    <label className="font-semibold text-slate-600 dark:text-slate-300">Berlaku Sampai</label>
                                    <input
                                        type="date"
                                        value={promoEndDate}
                                        onChange={(e) => setPromoEndDate(e.target.value)}
                                        className="mt-1 w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2"
                                    />
                                </div>
                            </div>
                            <div className="rounded-xl bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800 px-3 py-2 text-emerald-800 dark:text-emerald-300 font-semibold tabular-nums">
                                Harga setelah diskon:{' '}
                                <b>{formatCurrency(Math.round(promoTarget.harga * (1 - promoPct / 100)))}</b> (HPP:{' '}
                                {formatCurrency(promoTarget.hpp)})
                            </div>
                        </div>
                        <div className="px-5 py-3.5 border-t border-slate-200 dark:border-slate-800 flex justify-end gap-2">
                            <button
                                type="button"
                                onClick={() => setPromoTarget(null)}
                                className="rounded-xl border border-slate-300 dark:border-slate-700 px-4 py-2 text-xs font-semibold"
                            >
                                Batal
                            </button>
                            <button
                                type="button"
                                disabled={promoSubmitting}
                                onClick={() => void handleCreateClearancePromo()}
                                className="rounded-xl bg-amber-400 hover:bg-amber-300 disabled:opacity-50 text-slate-950 px-5 py-2 text-xs font-extrabold"
                            >
                                {promoSubmitting ? 'Mengaktifkan...' : 'Aktifkan Promo Sekarang'}
                            </button>
                        </div>
                    </div>
                </div>
            )}
        </div>
    );
}