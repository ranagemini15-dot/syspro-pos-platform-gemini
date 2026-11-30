import { useEffect, useMemo, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { ArrowLeft, Calendar, ChevronRight, Download, Package, Search, X } from 'lucide-react';
import { backofficeApi, type SalesReportResult } from '../../../lib/backofficeApi';
import { formatCurrency } from '../../../lib/format';
import { exportToExcel } from '../../../lib/exportUtils';
import { ProductImage } from '../../common/ProductImage';
import {
    matchesPaymentMethod,
    readNum,
    readStr,
    type DetailRow,
    type DrilldownState,
    type TxRow,
} from './salesReportHelpers';

interface SalesReportDrilldownDrawerProps {
    drilldown: DrilldownState;
    tglAwal: string;
    tglAkhir: string;
    kodePameran: string;
    report?: SalesReportResult;
    onClose: () => void;
}

export function SalesReportDrilldownDrawer({
    drilldown,
    tglAwal,
    tglAkhir,
    kodePameran,
    report,
    onClose,
}: SalesReportDrilldownDrawerProps) {
    const [drillSearch, setDrillSearch] = useState('');
    const [drillShowAllPaymentFallback, setDrillShowAllPaymentFallback] = useState(false);
    const [selectedInvoice, setSelectedInvoice] = useState<{
        kode_penjualan: string;
        subtitle?: string;
        row?: TxRow;
    } | null>(() =>
        drilldown.kind === 'invoice_direct'
            ? { kode_penjualan: drilldown.kodePenjualan, subtitle: drilldown.subtitle }
            : null,
    );

    useEffect(() => {
        setDrillSearch('');
        setDrillShowAllPaymentFallback(false);
        if (drilldown.kind === 'invoice_direct') {
            setSelectedInvoice({ kode_penjualan: drilldown.kodePenjualan, subtitle: drilldown.subtitle });
        } else {
            setSelectedInvoice(null);
        }
    }, [drilldown]);

    useEffect(() => {
        const onKeyDown = (e: KeyboardEvent) => {
            if (e.key === 'Escape') {
                if (selectedInvoice && drilldown.kind !== 'invoice_direct') {
                    setSelectedInvoice(null);
                } else {
                    onClose();
                }
            }
        };
        window.addEventListener('keydown', onKeyDown);
        return () => window.removeEventListener('keydown', onKeyDown);
    }, [drilldown.kind, selectedInvoice, onClose]);

    const needsTxQuery = drilldown.kind !== 'invoice_direct';
    const drillStartDate = drilldown.kind === 'daily' ? drilldown.tanggal : tglAwal;
    const drillEndDate = drilldown.kind === 'daily' ? drilldown.tanggal : tglAkhir;
    const drillLokasi = drilldown.kind === 'event' ? '' : kodePameran;
    const drillKodeProduk = drilldown.kind === 'product' ? drilldown.kodeProduk : '';

    const { data: drillTxData, isFetching: drillTxLoading } = useQuery({
        queryKey: ['bo-report-drilldown-tx', drillStartDate, drillEndDate, drillLokasi, drillKodeProduk],
        queryFn: () =>
            backofficeApi.listPenjualanPameran({
                tgl_awal: drillStartDate,
                tgl_akhir: drillEndDate,
                kode_pameran: drillLokasi,
                kode_produk: drillKodeProduk || undefined,
                status: 'N',
                limit: 200,
                offset: 0,
            }),
        enabled: needsTxQuery,
        staleTime: 30_000,
    });

    const { data: invoiceDetailData, isFetching: invoiceDetailLoading } = useQuery({
        queryKey: ['bo-report-drilldown-detail', selectedInvoice?.kode_penjualan],
        queryFn: () => backofficeApi.getPenjualanDetails(selectedInvoice!.kode_penjualan),
        enabled: Boolean(selectedInvoice?.kode_penjualan),
        staleTime: 60_000,
    });

    const drillFilteredRows = useMemo(() => {
        const raw: TxRow[] = drillTxData?.items ?? [];
        let list = [...raw];
        if (drilldown.kind === 'discount') {
            list = list.filter((r) => readNum(r, 'diskon') > 0);
            list.sort((a, b) => readNum(b, 'diskon') - readNum(a, 'diskon'));
        } else if (drilldown.kind === 'avg_basket') {
            list.sort((a, b) => readNum(b, 'grand_total') - readNum(a, 'grand_total'));
        } else if (drilldown.kind === 'payment' && !drillShowAllPaymentFallback) {
            list = list.filter((r) => matchesPaymentMethod(readStr(r, 'kode_payment_name'), drilldown.paymentMethod));
        } else if (drilldown.kind === 'event') {
            const targetCode = drilldown.kodeEvent.trim().toLowerCase();
            list = list.filter((r) => readStr(r, 'event_code').trim().toLowerCase() === targetCode);
        }

        const q = drillSearch.trim().toLowerCase();
        if (!q) return list;
        return list.filter((r) => {
            return (
                readStr(r, 'kode_penjualan').toLowerCase().includes(q) ||
                readStr(r, 'cust_name').toLowerCase().includes(q) ||
                readStr(r, 'cust_kode').toLowerCase().includes(q) ||
                readStr(r, 'user_entry').toLowerCase().includes(q) ||
                readStr(r, 'kode_payment_name').toLowerCase().includes(q) ||
                readStr(r, 'nama_event').toLowerCase().includes(q) ||
                readStr(r, 'promotion_name').toLowerCase().includes(q)
            );
        });
    }, [drillTxData?.items, drilldown, drillSearch, drillShowAllPaymentFallback]);

    const cashierSummary = useMemo(() => {
        if (drilldown.kind !== 'transactions') return [];
        const map = new Map<string, { kasir: string; count: number; total: number }>();
        for (const r of drillFilteredRows) {
            const kasir = readStr(r, 'user_entry', 'Unknown') || 'Unknown';
            const cur = map.get(kasir) ?? { kasir, count: 0, total: 0 };
            cur.count += 1;
            cur.total += readNum(r, 'grand_total');
            map.set(kasir, cur);
        }
        return Array.from(map.values()).sort((a, b) => b.total - a.total);
    }, [drilldown.kind, drillFilteredRows]);

    const basketStats = useMemo(() => {
        if (drilldown.kind !== 'avg_basket' || drillFilteredRows.length === 0) return null;
        const totals = drillFilteredRows.map((r) => readNum(r, 'grand_total')).sort((a, b) => a - b);
        const sum = totals.reduce((s, v) => s + v, 0);
        const mid = Math.floor(totals.length / 2);
        const median = totals.length % 2 === 0 ? (totals[mid - 1] + totals[mid]) / 2 : totals[mid];
        return {
            min: totals[0],
            max: totals[totals.length - 1],
            avg: sum / totals.length,
            median,
        };
    }, [drilldown.kind, drillFilteredRows]);

    const handleExportDrilldownExcel = () => {
        if (drillFilteredRows.length === 0) return;
        const productSuffix = drilldown.kind === 'product' ? `_${drilldown.kodeProduk}` : '';
        exportToExcel({
            title: drilldown.title,
            subtitle: drilldown.subtitle,
            fileName: `drilldown-${drilldown.kind}${productSuffix}_${drillStartDate}_${drillEndDate}`,
            summaries: [
                ...(drilldown.kind === 'product'
                    ? [
                        { label: 'Produk', value: `${drilldown.kodeProduk} - ${drilldown.namaProduk}` },
                        { label: 'Qty Terjual', value: `${drilldown.totalQty} pcs` },
                        { label: 'Omzet Produk', value: formatCurrency(drilldown.totalSales) },
                    ]
                    : []),
                { label: 'Jumlah Faktur', value: drillFilteredRows.length },
                {
                    label: 'Total Diskon',
                    value: formatCurrency(drillFilteredRows.reduce((s, r) => s + readNum(r, 'diskon'), 0)),
                },
                {
                    label: 'Grand Total Faktur',
                    value: formatCurrency(drillFilteredRows.reduce((s, r) => s + readNum(r, 'grand_total'), 0)),
                },
            ],
            rows: drillFilteredRows.map((r) => ({
                kode_penjualan: readStr(r, 'kode_penjualan'),
                tanggal: readStr(r, 'tanggal').slice(0, 10),
                lokasi: readStr(r, 'nama_pameran') || readStr(r, 'kode_pameran') || '-',
                pelanggan: readStr(r, 'cust_name') || 'Umum',
                metode: readStr(r, 'kode_payment_name') || '-',
                kasir: readStr(r, 'user_entry') || '-',
                total: readNum(r, 'total'),
                diskon: readNum(r, 'diskon'),
                grand_total: readNum(r, 'grand_total'),
            })),
            columns: [
                { key: 'kode_penjualan', header: 'No. Faktur' },
                { key: 'tanggal', header: 'Tanggal' },
                { key: 'lokasi', header: 'Lokasi' },
                { key: 'pelanggan', header: 'Pelanggan' },
                { key: 'metode', header: 'Pembayaran' },
                { key: 'kasir', header: 'Kasir' },
                { key: 'total', header: 'Gross', isMoney: true, align: 'right' },
                { key: 'diskon', header: 'Diskon', isMoney: true, align: 'right' },
                { key: 'grand_total', header: 'Grand Total', isMoney: true, align: 'right' },
            ],
        });
    };

    return (
        <div className="fixed inset-0 z-50 bg-slate-950/65 backdrop-blur-xs flex justify-end" onClick={onClose}>
            <div
                className="w-full max-w-3xl bg-white dark:bg-slate-900 h-full shadow-2xl border-l border-slate-200 dark:border-slate-800 flex flex-col overflow-hidden"
                onClick={(e) => e.stopPropagation()}
            >
                {/* Drawer Header */}
                <div className="px-5 py-4 bg-slate-900 text-white flex items-start justify-between gap-3 shrink-0">
                    <div className="min-w-0">
                        <div className="flex items-center gap-2">
                            {selectedInvoice && drilldown.kind !== 'invoice_direct' && (
                                <button
                                    type="button"
                                    onClick={() => setSelectedInvoice(null)}
                                    className="inline-flex items-center gap-1 rounded-lg bg-slate-800 hover:bg-slate-700 px-2 py-1 text-[11px] font-bold text-indigo-300"
                                >
                                    <ArrowLeft className="h-3.5 w-3.5" /> Kembali
                                </button>
                            )}
                            <h2 className="text-sm sm:text-base font-extrabold truncate">
                                {selectedInvoice ? `Detail Faktur: ${selectedInvoice.kode_penjualan}` : drilldown.title}
                            </h2>
                        </div>
                        <p className="text-[11px] text-slate-400 mt-0.5 truncate">
                            {selectedInvoice?.subtitle || drilldown.subtitle}
                        </p>
                    </div>
                    <div className="flex items-center gap-2 shrink-0">
                        {!selectedInvoice && needsTxQuery && drillFilteredRows.length > 0 && (
                            <button
                                type="button"
                                onClick={handleExportDrilldownExcel}
                                className="inline-flex items-center gap-1 rounded-lg bg-emerald-600 hover:bg-emerald-700 px-2.5 py-1.5 text-[11px] font-bold text-white"
                            >
                                <Download className="h-3.5 w-3.5" /> Excel
                            </button>
                        )}
                        <button
                            type="button"
                            onClick={onClose}
                            className="p-1.5 rounded-lg hover:bg-slate-800 text-slate-300 hover:text-white"
                            aria-label="Tutup Drilldown"
                        >
                            <X className="h-4 w-4" />
                        </button>
                    </div>
                </div>

                {/* Drawer Body */}
                <div className="flex-1 overflow-y-auto p-5 space-y-4 text-xs">
                    {/* LEVEL 2: Invoice Line-Item Detail View */}
                    {selectedInvoice ? (
                        <div className="space-y-4">
                            {selectedInvoice.row && (
                                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 tabular-nums">
                                    <div className="rounded-xl bg-slate-50 dark:bg-slate-800/70 border border-slate-200 dark:border-slate-700 p-3">
                                        <div className="text-[10px] text-slate-400">Pelanggan</div>
                                        <div className="font-bold text-slate-900 dark:text-white truncate mt-0.5">
                                            {readStr(selectedInvoice.row, 'cust_name') || 'Umum'}
                                        </div>
                                    </div>
                                    <div className="rounded-xl bg-slate-50 dark:bg-slate-800/70 border border-slate-200 dark:border-slate-700 p-3">
                                        <div className="text-[10px] text-slate-400">Pembayaran / Kasir</div>
                                        <div className="font-bold text-slate-900 dark:text-white truncate mt-0.5 uppercase">
                                            {readStr(selectedInvoice.row, 'kode_payment_name') || '-'} ·{' '}
                                            {readStr(selectedInvoice.row, 'user_entry') || '-'}
                                        </div>
                                    </div>
                                    <div className="rounded-xl bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800 p-3">
                                        <div className="text-[10px] text-emerald-700 dark:text-emerald-400">Diskon</div>
                                        <div className="font-extrabold text-emerald-700 dark:text-emerald-300 mt-0.5">
                                            {formatCurrency(readNum(selectedInvoice.row, 'diskon'))}
                                        </div>
                                    </div>
                                    <div className="rounded-xl bg-indigo-50 dark:bg-indigo-950/40 border border-indigo-200 dark:border-indigo-800 p-3">
                                        <div className="text-[10px] text-indigo-700 dark:text-indigo-300">Grand Total</div>
                                        <div className="font-extrabold text-indigo-700 dark:text-indigo-300 mt-0.5">
                                            {formatCurrency(readNum(selectedInvoice.row, 'grand_total'))}
                                        </div>
                                    </div>
                                </div>
                            )}

                            <div className="rounded-xl border border-slate-200 dark:border-slate-800 overflow-hidden">
                                <div className="px-4 py-2.5 bg-slate-50 dark:bg-slate-800/80 border-b border-slate-200 dark:border-slate-800 font-bold text-slate-700 dark:text-slate-200 flex items-center justify-between">
                                    <span>Rincian Produk pada Faktur</span>
                                    <span className="text-[11px] font-mono text-slate-400">
                                        {invoiceDetailData?.items?.length ?? 0} item
                                    </span>
                                </div>
                                {invoiceDetailLoading ? (
                                    <div className="py-10 text-center text-slate-400">Memuat rincian item faktur...</div>
                                ) : (invoiceDetailData?.items ?? []).length === 0 ? (
                                    <div className="py-10 text-center text-slate-400">Detail item faktur tidak ditemukan.</div>
                                ) : (
                                    <table className="w-full text-xs tabular-nums">
                                        <thead className="bg-slate-50/70 dark:bg-slate-800/40 text-[11px] uppercase text-slate-500 border-b border-slate-200 dark:border-slate-800">
                                            <tr>
                                                <th className="py-2 pl-4 text-left">Produk</th>
                                                <th className="py-2 text-right">Qty</th>
                                                <th className="py-2 text-right">Harga</th>
                                                <th className="py-2 text-right">Diskon</th>
                                                <th className="py-2 pr-4 text-right">Subtotal</th>
                                            </tr>
                                        </thead>
                                        <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                                            {(invoiceDetailData?.items ?? []).map((it: DetailRow, idx: number) => {
                                                const itemCode = readStr(it, 'kode_produk');
                                                const qty = readNum(it, 'jumlah');
                                                const harga = readNum(it, 'harga');
                                                const discPct = readNum(it, 'diskon_persen') || readNum(it, 'diskon');
                                                const total = readNum(it, 'total', qty * harga);
                                                const isTargetProduct =
                                                    drilldown.kind === 'product' &&
                                                    itemCode.trim().toLowerCase() === drilldown.kodeProduk.trim().toLowerCase();

                                                return (
                                                    <tr
                                                        key={`${itemCode}-${idx}`}
                                                        className={isTargetProduct ? 'bg-indigo-50/80 dark:bg-indigo-950/45' : ''}
                                                    >
                                                        <td className="py-2.5 pl-4">
                                                            <div className="font-semibold text-slate-900 dark:text-white flex items-center gap-1.5 flex-wrap">
                                                                <span>{readStr(it, 'nama_produk') || itemCode}</span>
                                                                {isTargetProduct && (
                                                                    <span className="text-[9px] font-extrabold px-1.5 py-0.5 rounded-full bg-indigo-600 text-white">
                                                                        PRODUK TARGET
                                                                    </span>
                                                                )}
                                                            </div>
                                                            <div className="text-[10px] font-mono text-slate-400">{itemCode}</div>
                                                        </td>
                                                        <td className="py-2.5 text-right font-bold">{qty}</td>
                                                        <td className="py-2.5 text-right">{formatCurrency(harga)}</td>
                                                        <td className="py-2.5 text-right text-emerald-600 dark:text-emerald-400">
                                                            {discPct > 0 ? `${discPct}%` : '-'}
                                                        </td>
                                                        <td className="py-2.5 pr-4 text-right font-extrabold">{formatCurrency(total)}</td>
                                                    </tr>
                                                );
                                            })}
                                        </tbody>
                                    </table>
                                )}
                            </div>
                        </div>
                    ) : (
                        /* LEVEL 1: Transaction-based Drilldowns */
                        <div className="space-y-4">
                            {drilldown.kind === 'product' && (
                                <div className="space-y-3">
                                    <div className="rounded-2xl border border-indigo-200 dark:border-indigo-900 bg-indigo-50/50 dark:bg-indigo-950/25 p-4 flex items-center gap-4">
                                        <ProductImage
                                            src={drilldown.imageUrl}
                                            alt={drilldown.namaProduk}
                                            className="w-14 h-14 rounded-xl object-cover border border-slate-200 dark:border-slate-700 shrink-0"
                                        />
                                        <div className="min-w-0 flex-1">
                                            <div className="text-sm font-extrabold text-slate-900 dark:text-white truncate">
                                                {drilldown.namaProduk}
                                            </div>
                                            <div className="text-[11px] font-mono text-slate-500 mt-0.5 flex items-center gap-1.5">
                                                <Package className="h-3.5 w-3.5 text-indigo-500" />
                                                <span>{drilldown.kodeProduk}</span>
                                            </div>
                                        </div>
                                    </div>

                                    <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 tabular-nums">
                                        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-2.5">
                                            <div className="text-[10px] text-slate-400">Qty Terjual</div>
                                            <div className="text-sm font-extrabold text-slate-900 dark:text-white mt-0.5">
                                                {drilldown.totalQty} pcs
                                            </div>
                                        </div>
                                        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-2.5">
                                            <div className="text-[10px] text-slate-400">Total Omzet Produk</div>
                                            <div className="text-sm font-extrabold text-indigo-700 dark:text-indigo-400 mt-0.5">
                                                {formatCurrency(drilldown.totalSales)}
                                            </div>
                                        </div>
                                        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-2.5">
                                            <div className="text-[10px] text-slate-400">Harga Efektif / pcs</div>
                                            <div className="text-sm font-extrabold text-emerald-700 dark:text-emerald-400 mt-0.5">
                                                {formatCurrency(drilldown.totalQty > 0 ? drilldown.totalSales / drilldown.totalQty : 0)}
                                            </div>
                                        </div>
                                        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-2.5">
                                            <div className="text-[10px] text-slate-400">Kontribusi Omzet</div>
                                            <div className="text-sm font-extrabold text-sky-700 dark:text-sky-400 mt-0.5">
                                                {report && report.grand_total > 0
                                                    ? `${((drilldown.totalSales / report.grand_total) * 100).toFixed(1)}%`
                                                    : '0%'}
                                            </div>
                                        </div>
                                    </div>
                                </div>
                            )}

                            {drilldown.kind === 'gross_profit' && report && (
                                <div className="rounded-2xl border border-indigo-200 dark:border-indigo-900 bg-indigo-50/50 dark:bg-indigo-950/25 p-4 space-y-3 tabular-nums">
                                    <div className="font-bold text-indigo-900 dark:text-indigo-200">
                                        Struktur Profitabilitas Periode
                                    </div>
                                    <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
                                        <div className="rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-2.5">
                                            <div className="text-[10px] text-slate-400">Penjualan Gross</div>
                                            <div className="font-extrabold">{formatCurrency(report.total_gross ?? 0)}</div>
                                        </div>
                                        <div className="rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-2.5">
                                            <div className="text-[10px] text-slate-400">Total Diskon</div>
                                            <div className="font-extrabold text-emerald-600">
                                                -{formatCurrency(report.total_discount ?? 0)}
                                            </div>
                                        </div>
                                        <div className="rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-2.5">
                                            <div className="text-[10px] text-slate-400">Total HPP (COGS)</div>
                                            <div className="font-extrabold text-rose-600">
                                                -{formatCurrency(report.total_cogs ?? 0)}
                                            </div>
                                        </div>
                                        <div className="rounded-xl bg-indigo-600 text-white p-2.5">
                                            <div className="text-[10px] text-indigo-200">
                                                Laba Kotor ({(report.profit_margin_pct ?? 0).toFixed(1)}%)
                                            </div>
                                            <div className="font-extrabold">{formatCurrency(report.gross_profit ?? 0)}</div>
                                        </div>
                                    </div>
                                    <div className="space-y-1">
                                        <div className="flex justify-between text-[10px] font-semibold text-slate-500">
                                            <span>HPP ({(100 - (report.profit_margin_pct ?? 0)).toFixed(1)}%)</span>
                                            <span>Laba Kotor ({(report.profit_margin_pct ?? 0).toFixed(1)}%)</span>
                                        </div>
                                        <div className="h-2.5 w-full rounded-full bg-rose-400/70 overflow-hidden flex justify-end">
                                            <div
                                                className="h-full bg-emerald-500"
                                                style={{ width: `${Math.max(0, Math.min(100, report.profit_margin_pct ?? 0))}%` }}
                                            />
                                        </div>
                                    </div>
                                </div>
                            )}

                            {drilldown.kind === 'avg_basket' && basketStats && (
                                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 tabular-nums">
                                    <div className="rounded-xl bg-sky-50 dark:bg-sky-950/40 border border-sky-200 dark:border-sky-800 p-3">
                                        <div className="text-[10px] text-sky-600 dark:text-sky-400">Rata-rata</div>
                                        <div className="text-sm font-extrabold">{formatCurrency(basketStats.avg)}</div>
                                    </div>
                                    <div className="rounded-xl bg-slate-50 dark:bg-slate-800/70 border border-slate-200 dark:border-slate-700 p-3">
                                        <div className="text-[10px] text-slate-400">Median</div>
                                        <div className="text-sm font-extrabold">{formatCurrency(basketStats.median)}</div>
                                    </div>
                                    <div className="rounded-xl bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800 p-3">
                                        <div className="text-[10px] text-emerald-600 dark:text-emerald-400">Faktur Tertinggi</div>
                                        <div className="text-sm font-extrabold">{formatCurrency(basketStats.max)}</div>
                                    </div>
                                    <div className="rounded-xl bg-slate-50 dark:bg-slate-800/70 border border-slate-200 dark:border-slate-700 p-3">
                                        <div className="text-[10px] text-slate-400">Faktur Terendah</div>
                                        <div className="text-sm font-extrabold">{formatCurrency(basketStats.min)}</div>
                                    </div>
                                </div>
                            )}

                            {drilldown.kind === 'transactions' && cashierSummary.length > 0 && (
                                <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-800/40 p-3 space-y-2">
                                    <div className="font-bold text-slate-700 dark:text-slate-200">Rekap Produktivitas per Kasir</div>
                                    <div className="flex flex-wrap gap-2">
                                        {cashierSummary.map((c) => (
                                            <button
                                                key={c.kasir}
                                                type="button"
                                                onClick={() => setDrillSearch(drillSearch === c.kasir ? '' : c.kasir)}
                                                className={`rounded-lg border px-2.5 py-1.5 text-[11px] font-semibold transition tabular-nums ${drillSearch === c.kasir
                                                        ? 'bg-indigo-600 text-white border-indigo-600'
                                                        : 'bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-700 hover:border-indigo-400'
                                                    }`}
                                            >
                                                <span className="font-bold">{c.kasir}</span>: {c.count} trx · {formatCurrency(c.total)}
                                            </button>
                                        ))}
                                    </div>
                                </div>
                            )}

                            {/* Summary Strip & Search */}
                            <div className="flex flex-wrap items-center justify-between gap-2">
                                <div className="relative flex-1 min-w-[200px]">
                                    <Search className="h-3.5 w-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                                    <input
                                        type="text"
                                        value={drillSearch}
                                        onChange={(e) => setDrillSearch(e.target.value)}
                                        placeholder="Filter no. faktur, pelanggan, kasir, promo..."
                                        className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 pl-8 pr-3 py-2 text-xs focus:outline-none focus:ring-2 focus:ring-indigo-500"
                                    />
                                </div>
                                <div className="flex items-center gap-2 text-[11px] font-bold tabular-nums">
                                    <span className="px-2.5 py-1.5 rounded-lg bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200">
                                        {drillFilteredRows.length} Faktur
                                    </span>
                                    <span className="px-2.5 py-1.5 rounded-lg bg-indigo-50 dark:bg-indigo-950/60 text-indigo-700 dark:text-indigo-300">
                                        Total: {formatCurrency(drillFilteredRows.reduce((s, r) => s + readNum(r, 'grand_total'), 0))}
                                    </span>
                                </div>
                            </div>

                            {drilldown.kind === 'payment' &&
                                !drillTxLoading &&
                                drillFilteredRows.length === 0 &&
                                (drillTxData?.items?.length ?? 0) > 0 && (
                                    <div className="rounded-xl border border-amber-200 dark:border-amber-800 bg-amber-50 dark:bg-amber-950/30 p-3 flex items-center justify-between gap-2 text-amber-800 dark:text-amber-300">
                                        <span>
                                            Label metode pembayaran di header faktur berbeda dari <b>{drilldown.paymentMethod}</b> (mis.
                                            split payment).
                                        </span>
                                        <button
                                            type="button"
                                            onClick={() => setDrillShowAllPaymentFallback(true)}
                                            className="rounded-lg bg-amber-500 text-slate-950 px-2.5 py-1 font-bold shrink-0"
                                        >
                                            Tampilkan Semua
                                        </button>
                                    </div>
                                )}

                            {/* Invoice List Table */}
                            <div className="rounded-xl border border-slate-200 dark:border-slate-800 overflow-hidden">
                                <div className="overflow-x-auto">
                                    <table className="w-full text-xs tabular-nums">
                                        <thead className="bg-slate-50 dark:bg-slate-800/80 text-[11px] uppercase text-slate-500 border-b border-slate-200 dark:border-slate-800">
                                            <tr>
                                                <th className="py-2.5 pl-4 text-left">No. Faktur</th>
                                                <th className="py-2.5 text-left">Pelanggan / Kasir</th>
                                                <th className="py-2.5 text-left">Bayar</th>
                                                <th className="py-2.5 text-right">Diskon</th>
                                                <th className="py-2.5 pr-4 text-right">Grand Total</th>
                                            </tr>
                                        </thead>
                                        <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                                            {drillTxLoading ? (
                                                <tr>
                                                    <td colSpan={5} className="py-10 text-center text-slate-400">
                                                        Memuat daftar transaksi...
                                                    </td>
                                                </tr>
                                            ) : drillFilteredRows.length === 0 ? (
                                                <tr>
                                                    <td colSpan={5} className="py-10 text-center text-slate-400">
                                                        Tidak ada transaksi yang cocok dengan filter ini.
                                                    </td>
                                                </tr>
                                            ) : (
                                                drillFilteredRows.map((r) => {
                                                    const kode = readStr(r, 'kode_penjualan');
                                                    const tgl = readStr(r, 'tanggal').slice(0, 10);
                                                    const cust = readStr(r, 'cust_name') || 'Umum';
                                                    const kasir = readStr(r, 'user_entry') || '-';
                                                    const pay = readStr(r, 'kode_payment_name') || '-';
                                                    const promo = readStr(r, 'promotion_name');
                                                    const disc = readNum(r, 'diskon');
                                                    const gt = readNum(r, 'grand_total');
                                                    const gross = readNum(r, 'total');
                                                    const discPct = gross > 0 && disc > 0 ? Math.round((disc / gross) * 100) : 0;

                                                    return (
                                                        <tr
                                                            key={kode}
                                                            onClick={() =>
                                                                setSelectedInvoice({
                                                                    kode_penjualan: kode,
                                                                    subtitle: `${tgl} • ${cust} • Kasir: ${kasir}`,
                                                                    row: r,
                                                                })
                                                            }
                                                            className="cursor-pointer hover:bg-indigo-50/60 dark:hover:bg-indigo-950/30 transition group"
                                                        >
                                                            <td className="py-2.5 pl-4">
                                                                <div className="font-mono font-bold text-indigo-700 dark:text-indigo-400 flex items-center gap-1">
                                                                    <span>{kode}</span>
                                                                    <ChevronRight className="h-3.5 w-3.5 opacity-0 group-hover:opacity-100 transition" />
                                                                </div>
                                                                <div className="text-[10px] text-slate-400 flex items-center gap-1">
                                                                    <Calendar className="h-2.5 w-2.5" /> {tgl}
                                                                </div>
                                                            </td>
                                                            <td className="py-2.5">
                                                                <div className="font-semibold text-slate-900 dark:text-white">{cust}</div>
                                                                <div className="text-[10px] text-slate-400">
                                                                    Kasir: {kasir}
                                                                    {promo && promo !== '-' ? ` · ${promo}` : ''}
                                                                </div>
                                                            </td>
                                                            <td className="py-2.5 uppercase font-semibold text-slate-600 dark:text-slate-300">
                                                                {pay}
                                                            </td>
                                                            <td className="py-2.5 text-right text-emerald-700 dark:text-emerald-400 font-semibold">
                                                                {disc > 0 ? (
                                                                    <>
                                                                        -{formatCurrency(disc)}
                                                                        {discPct > 0 && <div className="text-[9px] opacity-80">({discPct}%)</div>}
                                                                    </>
                                                                ) : (
                                                                    <span className="text-slate-400">-</span>
                                                                )}
                                                            </td>
                                                            <td className="py-2.5 pr-4 text-right font-extrabold text-slate-900 dark:text-white">
                                                                {formatCurrency(gt)}
                                                            </td>
                                                        </tr>
                                                    );
                                                })
                                            )}
                                        </tbody>
                                    </table>
                                </div>
                            </div>

                            {(drillTxData?.total_count ?? 0) > 200 && (
                                <div className="text-[11px] text-slate-400 text-center">
                                    Menampilkan 200 transaksi terbaru dari total {drillTxData?.total_count} transaksi pada periode ini.
                                    Persempit rentang tanggal untuk melihat detail lebih spesifik.
                                </div>
                            )}
                        </div>
                    )}
                </div>
            </div>
        </div>
    );
}