import { useMemo } from 'react';
import { BarChart3, ChevronRight, CreditCard, Percent, Receipt, ShoppingBag, TrendingUp } from 'lucide-react';
import type { SalesReportResult } from '../../../lib/backofficeApi';
import { formatCurrency } from '../../../lib/format';
import { DataGridTable } from '../../common/DataGridTable';
import { type DataGridColumn, useDataGrid } from '../../../hooks/useDataGrid';
import { ProductImage } from '../../common/ProductImage';
import type { DrilldownState } from './salesReportHelpers';

interface SalesProfitTabProps {
    report?: SalesReportResult;
    isLoading: boolean;
    kodePameran: string;
    periodSubtitle: string;
    onOpenDrilldown: (next: DrilldownState) => void;
}

export function SalesProfitTab({
    report,
    isLoading,
    kodePameran,
    periodSubtitle,
    onOpenDrilldown,
}: SalesProfitTabProps) {
    const maxDaily = useMemo(
        () => Math.max(1, ...(report?.daily_trend ?? []).map((d) => d.grand_total)),
        [report?.daily_trend],
    );
    const totalPaymentSum = useMemo(
        () => Math.max(1, (report?.payment_breakdown ?? []).reduce((s, p) => s + p.total_amount, 0)),
        [report?.payment_breakdown],
    );

    type DailyRow = NonNullable<SalesReportResult['daily_trend']>[number];
    type TopProductRow = NonNullable<SalesReportResult['top_products']>[number];

    const dailyColumns = useMemo<DataGridColumn<DailyRow>[]>(
        () => [
            {
                key: 'tanggal',
                header: 'Tanggal',
                render: (d) => {
                    const barW = Math.max(4, Math.round((d.grand_total / maxDaily) * 100));
                    return (
                        <div className="font-mono">
                            <div className="flex items-center gap-1 font-semibold text-slate-800 dark:text-slate-100">
                                <span>{d.tanggal}</span>
                                <ChevronRight className="h-3 w-3 text-indigo-500 opacity-60" />
                            </div>
                            <div className="mt-1 h-1.5 w-24 rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
                                <div className="h-full rounded-full bg-indigo-500" style={{ width: `${barW}%` }} />
                            </div>
                        </div>
                    );
                },
            },
            { key: 'tx_count', header: 'Trx', align: 'right' },
            {
                key: 'total_discount',
                header: 'Diskon',
                isMoney: true,
                align: 'right',
                render: (d) => (
                    <span className="text-emerald-700 dark:text-emerald-400 tabular-nums">
                        {formatCurrency(d.total_discount)}
                    </span>
                ),
            },
            {
                key: 'grand_total',
                header: 'Grand Total',
                isMoney: true,
                align: 'right',
                render: (d) => <span className="font-bold tabular-nums">{formatCurrency(d.grand_total)}</span>,
            },
        ],
        [maxDaily],
    );

    const topProductColumns = useMemo<DataGridColumn<TopProductRow>[]>(
        () => [
            {
                key: 'nama_produk',
                header: 'Produk',
                accessor: (tp) => `${tp.nama_produk} ${tp.kode_produk}`,
                render: (tp) => (
                    <div className="flex items-center gap-2.5">
                        <ProductImage
                            src={tp.image_url}
                            alt={tp.nama_produk}
                            className="w-8 h-8 rounded-lg object-cover border border-slate-200 dark:border-slate-700 shrink-0"
                        />
                        <div className="min-w-0">
                            <div className="font-medium text-slate-900 dark:text-white flex items-center gap-1">
                                <span className="truncate">{tp.nama_produk}</span>
                                <ChevronRight className="h-3 w-3 text-indigo-500 opacity-60 shrink-0" />
                            </div>
                            <div className="text-[10px] font-mono text-slate-400">{tp.kode_produk}</div>
                        </div>
                    </div>
                ),
            },
            {
                key: 'total_qty',
                header: 'Qty Terjual',
                align: 'right',
                render: (tp) => <span className="font-semibold tabular-nums">{tp.total_qty}</span>,
            },
            {
                key: 'total_sales',
                header: 'Total Penjualan',
                isMoney: true,
                align: 'right',
                render: (tp) => <span className="font-bold tabular-nums">{formatCurrency(tp.total_sales)}</span>,
            },
        ],
        [],
    );

    const dailyGrid = useDataGrid({
        rows: report?.daily_trend ?? [],
        columns: dailyColumns,
        getRowId: (d) => d.tanggal,
        pageSize: 50,
    });

    const topProductGrid = useDataGrid({
        rows: report?.top_products ?? [],
        columns: topProductColumns,
        getRowId: (tp) => tp.kode_produk,
        pageSize: 50,
    });

    return (
        <>
            {/* Interactive Summary KPI Cards (Click to Drilldown) */}
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-4 tabular-nums">
                <button
                    type="button"
                    onClick={() =>
                        onOpenDrilldown({
                            kind: 'grand_total',
                            title: 'Rincian Penjualan (Grand Total)',
                            subtitle: periodSubtitle,
                        })
                    }
                    className="group text-left rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 hover:border-indigo-400 dark:hover:border-indigo-500 p-4 shadow-sm hover:shadow-md transition relative overflow-hidden"
                >
                    <div className="flex items-center justify-between text-[11px] font-semibold text-slate-500 dark:text-slate-400">
                        <span>GRAND TOTAL</span>
                        <ChevronRight className="h-4 w-4 text-slate-300 group-hover:text-indigo-500 group-hover:translate-x-0.5 transition" />
                    </div>
                    <div className="text-xl font-extrabold text-slate-900 dark:text-white mt-1">
                        {isLoading ? '...' : formatCurrency(report?.grand_total ?? 0)}
                    </div>
                    <div className="mt-1.5 text-[10px] font-semibold text-indigo-600 dark:text-indigo-400 opacity-80 group-hover:opacity-100">
                        Klik lihat rincian faktur →
                    </div>
                </button>

                <button
                    type="button"
                    onClick={() =>
                        onOpenDrilldown({
                            kind: 'gross_profit',
                            title: 'Analisis Laba Kotor & HPP (COGS)',
                            subtitle: periodSubtitle,
                        })
                    }
                    className="group text-left rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 hover:border-indigo-400 dark:hover:border-indigo-500 p-4 shadow-sm hover:shadow-md transition"
                >
                    <div className="flex items-center justify-between text-[11px] font-semibold text-slate-500 dark:text-slate-400">
                        <span className="flex items-center gap-1">
                            <TrendingUp className="h-3.5 w-3.5 text-indigo-500" /> LABA KOTOR
                        </span>
                        <ChevronRight className="h-4 w-4 text-slate-300 group-hover:text-indigo-500 group-hover:translate-x-0.5 transition" />
                    </div>
                    <div className="text-xl font-extrabold text-indigo-700 dark:text-indigo-400 mt-1">
                        {isLoading ? '...' : formatCurrency(report?.gross_profit ?? 0)}
                    </div>
                    <div className="mt-1 text-[10px] text-emerald-600 dark:text-emerald-400 font-semibold flex items-center justify-between">
                        <span>Margin {(report?.profit_margin_pct ?? 0).toFixed(1)}%</span>
                        <span className="text-slate-400 group-hover:text-indigo-400">Breakdown →</span>
                    </div>
                </button>

                <button
                    type="button"
                    onClick={() =>
                        onOpenDrilldown({
                            kind: 'discount',
                            title: 'Rincian Faktur Berdiskon & Promo',
                            subtitle: periodSubtitle,
                        })
                    }
                    className="group text-left rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 hover:border-emerald-400 dark:hover:border-emerald-500 p-4 shadow-sm hover:shadow-md transition"
                >
                    <div className="flex items-center justify-between text-[11px] font-semibold text-slate-500 dark:text-slate-400">
                        <span className="flex items-center gap-1">
                            <Percent className="h-3.5 w-3.5 text-emerald-500" /> TOTAL DISKON
                        </span>
                        <ChevronRight className="h-4 w-4 text-slate-300 group-hover:text-emerald-500 group-hover:translate-x-0.5 transition" />
                    </div>
                    <div className="text-xl font-extrabold text-emerald-700 dark:text-emerald-400 mt-1">
                        {isLoading ? '...' : formatCurrency(report?.total_discount ?? 0)}
                    </div>
                    <div className="mt-1.5 text-[10px] font-semibold text-emerald-600 dark:text-emerald-400 opacity-80 group-hover:opacity-100">
                        Klik lihat faktur diskon →
                    </div>
                </button>

                <button
                    type="button"
                    onClick={() =>
                        onOpenDrilldown({
                            kind: 'transactions',
                            title: 'Daftar Transaksi & Rekap per Kasir',
                            subtitle: periodSubtitle,
                        })
                    }
                    className="group text-left rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 hover:border-indigo-400 dark:hover:border-indigo-500 p-4 shadow-sm hover:shadow-md transition"
                >
                    <div className="flex items-center justify-between text-[11px] font-semibold text-slate-500 dark:text-slate-400">
                        <span className="flex items-center gap-1">
                            <Receipt className="h-3.5 w-3.5 text-slate-500" /> JUMLAH TRANSAKSI
                        </span>
                        <ChevronRight className="h-4 w-4 text-slate-300 group-hover:text-indigo-500 group-hover:translate-x-0.5 transition" />
                    </div>
                    <div className="text-xl font-extrabold text-slate-900 dark:text-white mt-1">
                        {isLoading ? '...' : (report?.transaction_count ?? 0)}
                    </div>
                    <div className="mt-1.5 text-[10px] font-semibold text-slate-500 dark:text-slate-400 group-hover:text-indigo-500">
                        Klik rekap per kasir →
                    </div>
                </button>

                <button
                    type="button"
                    onClick={() =>
                        onOpenDrilldown({
                            kind: 'avg_basket',
                            title: 'Analisis Nilai Transaksi (Basket Size)',
                            subtitle: periodSubtitle,
                        })
                    }
                    className="group text-left rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 hover:border-sky-400 dark:hover:border-sky-500 p-4 shadow-sm hover:shadow-md transition"
                >
                    <div className="flex items-center justify-between text-[11px] font-semibold text-slate-500 dark:text-slate-400">
                        <span className="flex items-center gap-1">
                            <ShoppingBag className="h-3.5 w-3.5 text-sky-500" /> RATA-RATA / FAKTUR
                        </span>
                        <ChevronRight className="h-4 w-4 text-slate-300 group-hover:text-sky-500 group-hover:translate-x-0.5 transition" />
                    </div>
                    <div className="text-xl font-extrabold text-sky-700 dark:text-sky-400 mt-1">
                        {isLoading ? '...' : formatCurrency(report?.avg_basket_size ?? 0)}
                    </div>
                    <div className="mt-1.5 text-[10px] font-semibold text-sky-600 dark:text-sky-400 opacity-80 group-hover:opacity-100">
                        Klik urutan faktur terbesar →
                    </div>
                </button>
            </div>

            {/* Interactive Payment Breakdown Cards */}
            {(report?.payment_breakdown ?? []).length > 0 && (
                <div className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-4 shadow-sm">
                    <div className="flex items-center justify-between mb-3">
                        <div className="text-xs font-bold text-slate-700 dark:text-slate-200 flex items-center gap-1.5">
                            <CreditCard className="h-3.5 w-3.5 text-indigo-500" />
                            Rekap per Metode Pembayaran
                        </div>
                        <span className="text-[11px] text-slate-400">Klik kartu untuk lihat daftar faktur</span>
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 tabular-nums">
                        {report?.payment_breakdown.map((pb) => {
                            const pct = Math.round((pb.total_amount / totalPaymentSum) * 100);
                            return (
                                <button
                                    key={pb.payment_method}
                                    type="button"
                                    onClick={() =>
                                        onOpenDrilldown({
                                            kind: 'payment',
                                            paymentMethod: pb.payment_method,
                                            expectedTotal: pb.total_amount,
                                            expectedCount: pb.tx_count,
                                            title: `Transaksi Pembayaran: ${pb.payment_method.toUpperCase()}`,
                                            subtitle: `${periodSubtitle} • ${pb.tx_count} trx (${pct}%)`,
                                        })
                                    }
                                    className="group text-left rounded-xl border border-slate-200 dark:border-slate-800 hover:border-indigo-400 dark:hover:border-indigo-500 bg-slate-50/70 dark:bg-slate-800/40 hover:bg-indigo-50/40 dark:hover:bg-indigo-950/30 p-3 transition"
                                >
                                    <div className="flex justify-between items-center text-xs font-bold uppercase text-slate-700 dark:text-slate-200">
                                        <span>{pb.payment_method}</span>
                                        <span className="inline-flex items-center gap-0.5 text-indigo-600 dark:text-indigo-400">
                                            {pct}%
                                            <ChevronRight className="h-3.5 w-3.5 opacity-50 group-hover:opacity-100 group-hover:translate-x-0.5 transition" />
                                        </span>
                                    </div>
                                    <div className="text-sm font-extrabold text-slate-900 dark:text-white mt-1">
                                        {formatCurrency(pb.total_amount)}
                                    </div>
                                    <div className="mt-1.5 h-1.5 w-full rounded-full bg-slate-200 dark:bg-slate-700 overflow-hidden">
                                        <div className="h-full rounded-full bg-indigo-500" style={{ width: `${Math.max(4, pct)}%` }} />
                                    </div>
                                    <div className="text-[10px] text-slate-400 mt-1">{pb.tx_count} transaksi</div>
                                </button>
                            );
                        })}
                    </div>
                </div>
            )}

            <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
                {/* Interactive Daily Trend Table (Standardized DataGridTable) */}
                <div className="min-w-0 space-y-2">
                    <div className="px-1 text-xs font-bold text-slate-600 dark:text-slate-300 flex items-center justify-between">
                        <span className="flex items-center gap-1.5">
                            <BarChart3 className="h-4 w-4 text-indigo-600 dark:text-indigo-400" /> Tren Penjualan Harian
                        </span>
                        <span className="text-[10px] font-medium text-slate-400">Klik tanggal untuk drilldown</span>
                    </div>
                    <DataGridTable
                        rows={dailyGrid.visibleRows}
                        exportRows={dailyGrid.sortedRows}
                        columns={dailyColumns}
                        getRowId={(d) => d.tanggal}
                        loading={isLoading}
                        sortKey={dailyGrid.sortKey}
                        sortDir={dailyGrid.sortDir}
                        onSort={dailyGrid.toggleSort}
                        showInlineFilter
                        columnFilters={dailyGrid.columnFilters}
                        onColumnFilterChange={dailyGrid.setColumnFilter}
                        onRowClick={(d) =>
                            onOpenDrilldown({
                                kind: 'daily',
                                tanggal: d.tanggal,
                                title: `Penjualan Tanggal ${d.tanggal}`,
                                subtitle: `${d.tx_count} transaksi • Grand Total ${formatCurrency(d.grand_total)}${kodePameran ? ` • Lokasi ${kodePameran}` : ''}`,
                            })
                        }
                        hasMore={dailyGrid.hasMore}
                        onLoadMore={dailyGrid.loadMore}
                        emptyText="Belum ada data pada periode ini."
                        hideFooterExport
                    />
                </div>

                {/* Interactive Top Products Table (Standardized DataGridTable) */}
                <div className="min-w-0 space-y-2">
                    <div className="px-1 text-xs font-bold text-slate-600 dark:text-slate-300 flex items-center justify-between">
                        <span>Top 20 Produk Terlaris</span>
                        <span className="text-[10px] font-medium text-slate-400">Klik produk untuk lihat faktur pembeli</span>
                    </div>
                    <DataGridTable
                        rows={topProductGrid.visibleRows}
                        exportRows={topProductGrid.sortedRows}
                        columns={topProductColumns}
                        getRowId={(tp) => tp.kode_produk}
                        loading={isLoading}
                        sortKey={topProductGrid.sortKey}
                        sortDir={topProductGrid.sortDir}
                        onSort={topProductGrid.toggleSort}
                        showInlineFilter
                        columnFilters={topProductGrid.columnFilters}
                        onColumnFilterChange={topProductGrid.setColumnFilter}
                        onRowClick={(tp) =>
                            onOpenDrilldown({
                                kind: 'product',
                                kodeProduk: tp.kode_produk,
                                namaProduk: tp.nama_produk,
                                imageUrl: tp.image_url,
                                totalQty: tp.total_qty,
                                totalSales: tp.total_sales,
                                title: `Faktur Pembeli: ${tp.nama_produk}`,
                                subtitle: `${tp.kode_produk} • ${periodSubtitle}`,
                            })
                        }
                        hasMore={topProductGrid.hasMore}
                        onLoadMore={topProductGrid.loadMore}
                        emptyText="Belum ada data penjualan produk."
                        hideFooterExport
                    />
                </div>
            </div>
        </>
    );
}