import { useMemo, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import {
    AlertTriangle,
    Ban,
    ChevronRight,
    Download,
    KeyRound,
    Percent,
    RefreshCw,
    Search,
    ShieldAlert,
    Wallet,
} from 'lucide-react';
import { backofficeApi, type FraudAlertItem } from '../../lib/backofficeApi';
import { formatCurrency } from '../../lib/format';
import { exportToExcel } from '../../lib/exportUtils';
import { DataGridTable } from '../common/DataGridTable';
import { type DataGridColumn, useDataGrid } from '../../hooks/useDataGrid';

type CategoryFilter = 'ALL' | 'VOID' | 'SHIFT_VARIANCE' | 'CASH_DRAWER_NO_SALE' | 'DISCOUNT_OVERRIDE';

interface FraudAlertsPanelProps {
    tglAwal: string;
    tglAkhir: string;
    kodePameran: string;
    onInspectInvoice?: (kodePenjualan: string, title: string, subtitle: string) => void;
}

export function FraudAlertsPanel({
    tglAwal,
    tglAkhir,
    kodePameran,
    onInspectInvoice,
}: FraudAlertsPanelProps) {
    const [catFilter, setCatFilter] = useState<CategoryFilter>('ALL');
    const [cashierFilter, setCashierFilter] = useState('');
    const [search, setSearch] = useState('');

    const { data, isFetching, refetch } = useQuery({
        queryKey: ['bo-fraud-alerts', tglAwal, tglAkhir, kodePameran],
        queryFn: () =>
            backofficeApi.fraudAlerts({
                tgl_awal: tglAwal,
                tgl_akhir: tglAkhir,
                kode_pameran: kodePameran,
            }),
        staleTime: 30_000,
    });

    const filteredItems = useMemo(() => {
        const items = data?.items ?? [];
        const q = search.trim().toLowerCase();
        return items.filter((it) => {
            if (catFilter === 'VOID' && it.category !== 'VOID') return false;
            if (catFilter === 'SHIFT_VARIANCE' && it.category !== 'SHIFT_VARIANCE') return false;
            if (catFilter === 'CASH_DRAWER_NO_SALE' && it.category !== 'CASH_DRAWER_NO_SALE') return false;
            if (
                catFilter === 'DISCOUNT_OVERRIDE' &&
                it.category !== 'EXTREME_DISCOUNT' &&
                it.category !== 'PRICE_OVERRIDE' &&
                it.category !== 'MANUAL_DISCOUNT'
            ) {
                return false;
            }
            if (cashierFilter && it.cashier.toLowerCase() !== cashierFilter.toLowerCase()) return false;
            if (!q) return true;
            return (
                it.title.toLowerCase().includes(q) ||
                it.description.toLowerCase().includes(q) ||
                it.cashier.toLowerCase().includes(q) ||
                it.reference_no.toLowerCase().includes(q) ||
                it.location.toLowerCase().includes(q)
            );
        });
    }, [data?.items, catFilter, cashierFilter, search]);

    const handleExportExcel = () => {
        if (filteredItems.length === 0) return;
        exportToExcel({
            title: 'Laporan Audit Anti-Fraud & Anomali Kasir',
            subtitle: `Periode ${tglAwal} s/d ${tglAkhir}${kodePameran ? ` • Lokasi ${kodePameran}` : ''}`,
            fileName: `audit-anti-fraud_${tglAwal}_${tglAkhir}`,
            rows: filteredItems.map((it) => ({
                waktu: it.timestamp,
                risiko: it.severity,
                kategori: it.category,
                kasir: it.cashier,
                lokasi: it.location,
                referensi: it.reference_no,
                nominal: it.amount,
                judul: it.title,
                keterangan: it.description,
            })),
            columns: [
                { key: 'waktu', header: 'Waktu' },
                { key: 'risiko', header: 'Risiko' },
                { key: 'kategori', header: 'Kategori' },
                { key: 'kasir', header: 'Kasir' },
                { key: 'lokasi', header: 'Lokasi / Terminal' },
                { key: 'referensi', header: 'Referensi' },
                { key: 'nominal', header: 'Nominal (Rp)', isMoney: true, align: 'right' },
                { key: 'judul', header: 'Kejadian' },
                { key: 'keterangan', header: 'Rincian' },
            ],
        });
    };

    const severityBadge = (sev: FraudAlertItem['severity']) => {
        if (sev === 'HIGH') {
            return <span className="px-2 py-0.5 rounded-full text-[10px] font-extrabold bg-rose-600 text-white">HIGH</span>;
        }
        if (sev === 'MEDIUM') {
            return (
                <span className="px-2 py-0.5 rounded-full text-[10px] font-extrabold bg-amber-100 dark:bg-amber-950 text-amber-800 dark:text-amber-300">
                    MEDIUM
                </span>
            );
        }
        return (
            <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300">
                LOW
            </span>
        );
    };

    const categoryLabel = (cat: string) => {
        switch (cat) {
            case 'VOID':
                return 'Void Faktur';
            case 'SHIFT_VARIANCE':
                return 'Selisih Shift';
            case 'CASH_DRAWER_NO_SALE':
                return 'Laci No-Sale';
            case 'EXTREME_DISCOUNT':
                return 'Diskon Ekstrem';
            case 'PRICE_OVERRIDE':
                return 'Override Harga';
            case 'MANUAL_DISCOUNT':
                return 'Diskon Manual';
            case 'COMPLIMENTARY_GIFT':
                return 'Hadiah Kasir (Complimentary)';
            default:
                return cat;
        }
    };

    const s = data?.summary;

    type CashierRiskRow = NonNullable<typeof data>['cashiers'][number];

    const cashierColumns = useMemo<DataGridColumn<CashierRiskRow>[]>(
        () => [
            {
                key: 'cashier',
                header: 'Kasir',
                render: (c) => <span className="font-bold text-slate-900 dark:text-white">{c.cashier}</span>,
            },
            {
                key: 'risk_score',
                header: 'Level Risiko',
                align: 'center',
                accessor: (c) => `${c.risk_level} ${c.risk_score}`,
                render: (c) => (
                    <span>
                        {severityBadge(c.risk_level)}{' '}
                        <span className="text-[10px] font-mono text-slate-400 ml-1">({c.risk_score})</span>
                    </span>
                ),
            },
            {
                key: 'void_count',
                header: 'Void',
                align: 'right',
                render: (c) =>
                    c.void_count > 0 ? (
                        <span className="font-bold text-rose-600 dark:text-rose-400 tabular-nums">
                            {c.void_count}× ({formatCurrency(c.void_total)})
                        </span>
                    ) : (
                        <span className="text-slate-400">-</span>
                    ),
            },
            {
                key: 'shift_variance_count',
                header: 'Selisih Shift',
                align: 'right',
                render: (c) =>
                    c.shift_variance_count > 0 ? (
                        <span
                            className={`font-bold tabular-nums ${
                                c.shift_variance_total < 0
                                    ? 'text-rose-600 dark:text-rose-400'
                                    : 'text-amber-600 dark:text-amber-400'
                            }`}
                        >
                            {c.shift_variance_count}× ({formatCurrency(c.shift_variance_total)})
                        </span>
                    ) : (
                        <span className="text-slate-400">-</span>
                    ),
            },
            {
                key: 'drawer_no_sale_count',
                header: 'Laci No-Sale',
                align: 'right',
                render: (c) => (
                    <span className="font-semibold tabular-nums">
                        {c.drawer_no_sale_count > 0 ? `${c.drawer_no_sale_count}×` : '-'}
                    </span>
                ),
            },
            {
                key: 'override_action_count',
                header: 'Diskon/Override',
                align: 'right',
                accessor: (c) => c.extreme_discount_count + c.override_action_count,
                render: (c) => (
                    <span className="font-semibold tabular-nums">
                        {c.extreme_discount_count + c.override_action_count > 0
                            ? `${c.extreme_discount_count + c.override_action_count}×`
                            : '-'}
                    </span>
                ),
            },
        ],
        [],
    );

    const incidentColumns = useMemo<DataGridColumn<FraudAlertItem>[]>(
        () => [
            {
                key: 'timestamp',
                header: 'Waktu & Risiko',
                accessor: (it) => `${it.severity} ${it.timestamp}`,
                render: (it) => (
                    <div className="flex items-center gap-1.5 whitespace-nowrap">
                        {severityBadge(it.severity)}
                        <span className="font-mono text-[11px] text-slate-500">{it.timestamp}</span>
                    </div>
                ),
            },
            {
                key: 'category',
                header: 'Kategori',
                accessor: (it) => categoryLabel(it.category),
                render: (it) => (
                    <span className="whitespace-nowrap font-bold text-slate-700 dark:text-slate-200">
                        {categoryLabel(it.category)}
                    </span>
                ),
            },
            {
                key: 'cashier',
                header: 'Kasir / Lokasi',
                accessor: (it) => `${it.cashier} ${it.location}`,
                render: (it) => (
                    <div>
                        <div className="font-bold text-slate-900 dark:text-white">{it.cashier}</div>
                        <div className="text-[10px] font-mono text-slate-400">{it.location}</div>
                    </div>
                ),
            },
            {
                key: 'title',
                header: 'Rincian Kejadian',
                accessor: (it) => `${it.title} ${it.description} ${it.kode_penjualan ?? ''}`,
                render: (it) => {
                    const canDrill = Boolean(it.kode_penjualan && onInspectInvoice);
                    return (
                        <div>
                            <div className="font-semibold text-slate-900 dark:text-white flex items-center gap-1">
                                <span>{it.title}</span>
                                {canDrill && <ChevronRight className="h-3.5 w-3.5 text-rose-500 opacity-60 shrink-0" />}
                            </div>
                            <div className="text-[11px] text-slate-500 dark:text-slate-400">{it.description}</div>
                        </div>
                    );
                },
            },
            {
                key: 'amount',
                header: 'Nominal',
                isMoney: true,
                align: 'right',
                render: (it) =>
                    it.amount !== 0 ? (
                        <span
                            className={`font-extrabold whitespace-nowrap tabular-nums ${
                                it.amount < 0 || it.category === 'VOID'
                                    ? 'text-rose-600 dark:text-rose-400'
                                    : 'text-amber-700 dark:text-amber-400'
                            }`}
                        >
                            {formatCurrency(it.amount)}
                        </span>
                    ) : (
                        <span className="text-slate-400 inline-flex items-center gap-1 text-[10px]">
                            <AlertTriangle className="h-3 w-3" /> Log
                        </span>
                    ),
            },
        ],
        [onInspectInvoice],
    );

    const cashierGrid = useDataGrid({
        rows: data?.cashiers ?? [],
        columns: cashierColumns,
        getRowId: (c) => c.cashier,
        pageSize: 50,
    });

    const incidentGrid = useDataGrid({
        rows: filteredItems,
        columns: incidentColumns,
        getRowId: (it) => it.id,
        pageSize: 60,
    });

    return (
        <div className="space-y-4">
            {/* 4 KPI Filter Cards */}
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 tabular-nums">
                <button
                    type="button"
                    onClick={() => setCatFilter(catFilter === 'VOID' ? 'ALL' : 'VOID')}
                    className={`text-left rounded-2xl border p-4 transition ${catFilter === 'VOID'
                            ? 'border-rose-500 bg-rose-50/70 dark:bg-rose-950/30 ring-1 ring-rose-500/40'
                            : 'border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 hover:border-rose-400'
                        }`}
                >
                    <div className="flex items-center justify-between text-[11px] font-bold text-rose-600 dark:text-rose-400">
                        <span>TRANSAKSI VOID</span>
                        <Ban className="h-4 w-4" />
                    </div>
                    <div className="text-xl font-extrabold text-slate-900 dark:text-white mt-1">
                        {formatCurrency(s?.void_total_amount ?? 0)}
                    </div>
                    <div className="text-[10px] text-slate-500 mt-1">{s?.void_count ?? 0} faktur dibatalkan</div>
                </button>

                <button
                    type="button"
                    onClick={() => setCatFilter(catFilter === 'SHIFT_VARIANCE' ? 'ALL' : 'SHIFT_VARIANCE')}
                    className={`text-left rounded-2xl border p-4 transition ${catFilter === 'SHIFT_VARIANCE'
                            ? 'border-amber-500 bg-amber-50/70 dark:bg-amber-950/30 ring-1 ring-amber-500/40'
                            : 'border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 hover:border-amber-400'
                        }`}
                >
                    <div className="flex items-center justify-between text-[11px] font-bold text-amber-700 dark:text-amber-400">
                        <span>SELISIH KAS SHIFT</span>
                        <Wallet className="h-4 w-4" />
                    </div>
                    <div className="text-xl font-extrabold text-slate-900 dark:text-white mt-1">
                        {formatCurrency(s?.shift_shortage_total ?? 0)}
                    </div>
                    <div className="text-[10px] text-slate-500 mt-1">
                        {s?.shift_variance_count ?? 0} shift berselisih (total tekor/short)
                    </div>
                </button>

                <button
                    type="button"
                    onClick={() => setCatFilter(catFilter === 'CASH_DRAWER_NO_SALE' ? 'ALL' : 'CASH_DRAWER_NO_SALE')}
                    className={`text-left rounded-2xl border p-4 transition ${catFilter === 'CASH_DRAWER_NO_SALE'
                            ? 'border-indigo-500 bg-indigo-50/70 dark:bg-indigo-950/30 ring-1 ring-indigo-500/40'
                            : 'border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 hover:border-indigo-400'
                        }`}
                >
                    <div className="flex items-center justify-between text-[11px] font-bold text-indigo-600 dark:text-indigo-400">
                        <span>BUKA LACI NO-SALE</span>
                        <KeyRound className="h-4 w-4" />
                    </div>
                    <div className="text-xl font-extrabold text-slate-900 dark:text-white mt-1">
                        {s?.drawer_no_sale_count ?? 0}×
                    </div>
                    <div className="text-[10px] text-slate-500 mt-1">Buka laci manual di luar checkout</div>
                </button>

                <button
                    type="button"
                    onClick={() => setCatFilter(catFilter === 'DISCOUNT_OVERRIDE' ? 'ALL' : 'DISCOUNT_OVERRIDE')}
                    className={`text-left rounded-2xl border p-4 transition ${catFilter === 'DISCOUNT_OVERRIDE'
                            ? 'border-purple-500 bg-purple-50/70 dark:bg-purple-950/30 ring-1 ring-purple-500/40'
                            : 'border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 hover:border-purple-400'
                        }`}
                >
                    <div className="flex items-center justify-between text-[11px] font-bold text-purple-600 dark:text-purple-400">
                        <span>DISKON EKSTREM / OVERRIDE</span>
                        <Percent className="h-4 w-4" />
                    </div>
                    <div className="text-xl font-extrabold text-slate-900 dark:text-white mt-1">
                        {(s?.extreme_discount_count ?? 0) + (s?.override_action_count ?? 0)}×
                    </div>
                    <div className="text-[10px] text-slate-500 mt-1">
                        Diskon ≥30%: {s?.extreme_discount_count ?? 0} · Override/Manual: {s?.override_action_count ?? 0}
                    </div>
                </button>
            </div>

            {/* Cashier Risk Table (Standardized DataGridTable) */}
            {(data?.cashiers ?? []).length > 0 && (
                <div className="space-y-2">
                    <div className="px-1 flex items-center justify-between text-xs font-bold text-slate-700 dark:text-slate-200">
                        <span className="flex items-center gap-1.5">
                            <ShieldAlert className="h-4 w-4 text-rose-500" />
                            Skor Risiko per Kasir (Klik nama kasir untuk filter kejadian)
                        </span>
                        {cashierFilter && (
                            <button
                                type="button"
                                onClick={() => setCashierFilter('')}
                                className="text-[11px] font-bold text-indigo-600 dark:text-indigo-400 hover:underline"
                            >
                                Reset Filter Kasir ({cashierFilter})
                            </button>
                        )}
                    </div>
                    <DataGridTable
                        rows={cashierGrid.visibleRows}
                        exportRows={cashierGrid.sortedRows}
                        columns={cashierColumns}
                        getRowId={(c) => c.cashier}
                        sortKey={cashierGrid.sortKey}
                        sortDir={cashierGrid.sortDir}
                        onSort={cashierGrid.toggleSort}
                        showInlineFilter
                        columnFilters={cashierGrid.columnFilters}
                        onColumnFilterChange={cashierGrid.setColumnFilter}
                        activeRowId={cashierFilter || null}
                        onRowClick={(c) =>
                            setCashierFilter(cashierFilter.toLowerCase() === c.cashier.toLowerCase() ? '' : c.cashier)
                        }
                        hasMore={cashierGrid.hasMore}
                        onLoadMore={cashierGrid.loadMore}
                        hideFooterExport
                    />
                </div>
            )}

            {/* Filter & Export Bar */}
            <div className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-3 flex flex-wrap items-center justify-between gap-2 text-xs">
                <div className="flex flex-wrap items-center gap-1.5">
                    {(
                        [
                            ['ALL', 'Semua Kejadian'],
                            ['VOID', 'Void'],
                            ['SHIFT_VARIANCE', 'Selisih Shift'],
                            ['CASH_DRAWER_NO_SALE', 'Laci No-Sale'],
                            ['DISCOUNT_OVERRIDE', 'Diskon & Override'],
                        ] as const
                    ).map(([key, label]) => (
                        <button
                            key={key}
                            type="button"
                            onClick={() => setCatFilter(key)}
                            className={`px-2.5 py-1.5 rounded-lg text-[11px] font-bold transition ${catFilter === key
                                    ? 'bg-rose-600 text-white shadow-xs'
                                    : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300'
                                }`}
                        >
                            {label}
                        </button>
                    ))}
                </div>

                <div className="flex items-center gap-2 flex-1 sm:flex-initial">
                    <div className="relative flex-1 sm:w-56">
                        <Search className="h-3.5 w-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
                        <input
                            type="text"
                            value={search}
                            onChange={(e) => setSearch(e.target.value)}
                            placeholder="Cari faktur, kasir, keterangan..."
                            className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 pl-8 pr-3 py-1.5 text-xs"
                        />
                    </div>
                    <button
                        type="button"
                        onClick={() => void refetch()}
                        className="p-2 rounded-xl border border-slate-300 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800"
                        title="Refresh"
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

            {/* Incident Timeline Table (Standardized DataGridTable) */}
            <DataGridTable
                rows={incidentGrid.visibleRows}
                exportRows={incidentGrid.sortedRows}
                columns={incidentColumns}
                getRowId={(it) => it.id}
                loading={isFetching && !data}
                sortKey={incidentGrid.sortKey}
                sortDir={incidentGrid.sortDir}
                onSort={incidentGrid.toggleSort}
                showInlineFilter
                columnFilters={incidentGrid.columnFilters}
                onColumnFilterChange={incidentGrid.setColumnFilter}
                onRowClick={(it) => {
                    if (it.kode_penjualan && onInspectInvoice) {
                        onInspectInvoice(
                            it.kode_penjualan,
                            `Audit ${categoryLabel(it.category)}: ${it.kode_penjualan}`,
                            `${it.timestamp} • Kasir: ${it.cashier} • ${it.description}`,
                        );
                    }
                }}
                hasMore={incidentGrid.hasMore}
                onLoadMore={incidentGrid.loadMore}
                emptyText="Tidak ditemukan anomali pada filter periode ini."
                hideFooterExport
            />
        </div>
    );
}