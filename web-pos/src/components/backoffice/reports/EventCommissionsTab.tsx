import { useMemo } from 'react';
import { CheckCircle2, ChevronRight, Clock } from 'lucide-react';
import type { EventCommissionRow, EventItem } from '../../../lib/backofficeApi';
import { formatCurrency } from '../../../lib/format';
import { DataGridTable } from '../../common/DataGridTable';
import { type DataGridColumn, useDataGrid } from '../../../hooks/useDataGrid';
import type { DrilldownState } from './salesReportHelpers';

interface PicOption {
    sales_id: number;
    nama_pic: string;
    kode_customer: string;
}

interface EventCommissionsTabProps {
    items: EventCommissionRow[];
    isFetching: boolean;
    eventsOptions: EventItem[];
    picsOptions: PicOption[];
    tglAwal: string;
    tglAkhir: string;
    commEventFilter: string;
    commSalesId: number;
    commPicType: string;
    commFeedback: string | null;
    onChangeEventFilter: (val: string) => void;
    onChangeSalesId: (val: number) => void;
    onChangePicType: (val: string) => void;
    onSettleCommission: (row: EventCommissionRow) => void;
    onOpenDrilldown: (next: DrilldownState) => void;
}

function picBadgeClass(picType?: string): string {
    switch ((picType || 'KARYAWAN').toUpperCase()) {
        case 'MITRA_EKSTERNAL':
            return 'bg-amber-100 dark:bg-amber-950 text-amber-800 dark:text-amber-300';
        case 'TOUR_LEADER':
            return 'bg-sky-100 dark:bg-sky-950 text-sky-800 dark:text-sky-300';
        case 'OUTSOURCE_EO':
            return 'bg-purple-100 dark:bg-purple-950 text-purple-800 dark:text-purple-300';
        default:
            return 'bg-emerald-50 dark:bg-emerald-950 text-emerald-700 dark:text-emerald-300';
    }
}

export function EventCommissionsTab({
    items,
    isFetching,
    eventsOptions,
    picsOptions,
    tglAwal,
    tglAkhir,
    commEventFilter,
    commSalesId,
    commPicType,
    commFeedback,
    onChangeEventFilter,
    onChangeSalesId,
    onChangePicType,
    onSettleCommission,
    onOpenDrilldown,
}: EventCommissionsTabProps) {
    const columns = useMemo<DataGridColumn<EventCommissionRow>[]>(
        () => [
            {
                key: 'nama_event',
                header: 'Event',
                accessor: (r) => `${r.nama_event} ${r.kode_event}`,
                render: (r) => (
                    <div>
                        <div className="font-bold flex items-center gap-1.5 flex-wrap text-slate-900 dark:text-white">
                            <span>{r.nama_event}</span>
                            {r.is_active === false && (
                                <span className="px-1.5 py-0.5 rounded bg-rose-100 dark:bg-rose-950 text-rose-700 dark:text-rose-300 text-[9px] font-extrabold">
                                    {r.event_status || 'BATAL'}
                                </span>
                            )}
                            <ChevronRight className="h-3.5 w-3.5 text-amber-500 opacity-60" />
                        </div>
                        <div className="text-[10px] font-mono text-slate-400">{r.kode_event}</div>
                    </div>
                ),
            },
            {
                key: 'event_start_date',
                header: 'Tanggal & Jam Sesi',
                accessor: (r) =>
                    `${r.event_start_date || ''} ${r.event_end_date || ''} ${r.sesi_jam || 'All Day'}`,
                render: (r) => {
                    const tglRange =
                        r.event_start_date && r.event_end_date && r.event_start_date !== r.event_end_date
                            ? `${r.event_start_date} s/d ${r.event_end_date}`
                            : r.event_start_date || '-';
                    const sesiLabel = r.sesi_jam || 'All Day';
                    const isTimedSlot = r.is_all_day === false && sesiLabel !== 'All Day';
                    return (
                        <div className="whitespace-nowrap">
                            <div className="font-mono text-[11px] text-slate-600 dark:text-slate-300">{tglRange}</div>
                            <span
                                className={`mt-0.5 inline-flex items-center gap-1 px-1.5 py-0.5 rounded text-[10px] font-bold ${
                                    isTimedSlot
                                        ? 'bg-amber-100 dark:bg-amber-950 text-amber-800 dark:text-amber-300'
                                        : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300'
                                }`}
                            >
                                <Clock className="h-2.5 w-2.5" />
                                {sesiLabel}
                            </span>
                        </div>
                    );
                },
            },
            {
                key: 'nama_pic',
                header: 'PIC Event & Asal',
                accessor: (r) => `${r.nama_pic} ${r.pic_type ?? ''} ${r.origin_supplier_code ?? ''} ${r.kode_customer ?? ''}`,
                render: (r) => (
                    <div>
                        <div className="font-semibold flex items-center gap-1.5 flex-wrap">
                            <span>{r.nama_pic}</span>
                            {r.pic_type && (
                                <span className={`px-1.5 py-0.5 rounded text-[9px] font-bold ${picBadgeClass(r.pic_type)}`}>
                                    {r.pic_type}
                                </span>
                            )}
                            {r.origin_supplier_code && (
                                <span
                                    title={`Asal Supplier PIC: ${r.origin_supplier_code} (jualan barang ${r.origin_supplier_code} = Omzet Sendiri, barang supplier lain = Kena Komisi)`}
                                    className="px-1.5 py-0.5 rounded font-mono text-[9px] font-bold bg-indigo-100 dark:bg-indigo-950 text-indigo-800 dark:text-indigo-300 border border-indigo-200 dark:border-indigo-800"
                                >
                                    Asal: {r.origin_supplier_code}
                                </span>
                            )}
                        </div>
                        <div className="text-[10px] font-mono text-slate-400">{r.kode_customer || '-'}</div>
                    </div>
                ),
            },
            { key: 'tx_count', header: 'Trx', align: 'right' },
            {
                key: 'total_omzet',
                header: 'Total Omzet',
                isMoney: true,
                align: 'right',
                render: (r) => <span className="font-semibold tabular-nums">{formatCurrency(r.total_omzet)}</span>,
            },
            {
                key: 'own_supplier_omzet',
                header: 'Omzet Sendiri (Non-Komisi)',
                isMoney: true,
                align: 'right',
                accessor: (r) => r.own_supplier_omzet ?? 0,
                render: (r) => (
                    <span
                        title="Penjualan produk dari supplier asal PIC sendiri — tercatat sebagai Omzet Sendiri (Komisi Rp 0)"
                        className={`font-semibold tabular-nums ${
                            (r.own_supplier_omzet ?? 0) > 0
                                ? 'text-emerald-700 dark:text-emerald-400'
                                : 'text-slate-400'
                        }`}
                    >
                        {formatCurrency(r.own_supplier_omzet ?? 0)}
                    </span>
                ),
            },
            {
                key: 'commissionable_omzet',
                header: 'Omzet Lintas (Kena Komisi)',
                isMoney: true,
                align: 'right',
                accessor: (r) => r.commissionable_omzet ?? 0,
                render: (r) => (
                    <span
                        title="Penjualan produk lintas supplier (di luar supplier asal PIC) — menjadi dasar perhitungan komisi"
                        className="font-bold text-sky-700 dark:text-sky-400 tabular-nums"
                    >
                        {formatCurrency(r.commissionable_omzet ?? 0)}
                    </span>
                ),
            },
            {
                key: 'commission_percentage',
                header: 'Komisi %',
                align: 'right',
                render: (r) => <span>{r.commission_percentage}%</span>,
            },
            {
                key: 'commission_amount',
                header: 'Nominal Komisi',
                isMoney: true,
                align: 'right',
                render: (r) => (
                    <span className="font-extrabold text-indigo-700 dark:text-indigo-400 tabular-nums">
                        {formatCurrency(r.commission_amount)}
                    </span>
                ),
            },
            {
                key: 'is_paid',
                header: 'Status',
                align: 'right',
                accessor: (r) => (r.is_paid ? 'Lunas' : 'Belum Bayar'),
                render: (r) =>
                    r.sales_id > 0 ? (
                        <button
                            type="button"
                            onClick={(e) => {
                                e.stopPropagation();
                                onSettleCommission(r);
                            }}
                            className={`inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-[10px] font-bold ${
                                r.is_paid
                                    ? 'bg-emerald-100 dark:bg-emerald-950 text-emerald-700 dark:text-emerald-300'
                                    : 'bg-amber-100 dark:bg-amber-950 text-amber-800 dark:text-amber-300 hover:bg-emerald-100'
                            }`}
                        >
                            <CheckCircle2 className="h-3 w-3" />
                            {r.is_paid ? 'Lunas' : 'Tandai Lunas'}
                        </button>
                    ) : (
                        <span className="text-[10px] text-slate-400">-</span>
                    ),
            },
        ],
        [onSettleCommission],
    );

    const grid = useDataGrid({
        rows: items,
        columns,
        getRowId: (r) => `${r.event_id}-${r.sales_id}`,
        pageSize: 50,
    });

    return (
        <div className="space-y-3">
            {/* Filter Khusus Tab Komisi: Per Event & Per PIC */}
            <div className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-3.5 shadow-sm flex flex-wrap items-center gap-2.5">
                <select
                    value={commEventFilter}
                    onChange={(e) => onChangeEventFilter(e.target.value)}
                    className="flex-1 min-w-[210px] rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 text-xs text-slate-800 dark:text-slate-100 font-semibold"
                >
                    <option value="">Semua Event</option>
                    {eventsOptions.map((ev) => {
                        const start = (ev.event_start_date ?? '').slice(0, 10);
                        const sTime = (ev.event_start_time ?? '').slice(0, 5);
                        const eTime = (ev.event_end_time ?? '').slice(0, 5);
                        const slot = ev.is_all_day === false && sTime && eTime ? ` · ${sTime}–${eTime}` : '';
                        return (
                            <option key={ev.event_id} value={ev.kode_event}>
                                {ev.kode_event} — {ev.nama_event}
                                {start ? ` (${start}${slot})` : ''}
                            </option>
                        );
                    })}
                </select>

                <select
                    value={commSalesId}
                    onChange={(e) => onChangeSalesId(Number(e.target.value) || 0)}
                    className="flex-1 min-w-[200px] rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 text-xs text-slate-800 dark:text-slate-100 font-semibold"
                >
                    <option value={0}>Semua PIC Event</option>
                    {picsOptions.map((pic) => (
                        <option key={pic.sales_id} value={pic.sales_id}>
                            {pic.nama_pic} ({pic.kode_customer})
                        </option>
                    ))}
                </select>

                <select
                    value={commPicType}
                    onChange={(e) => onChangePicType(e.target.value)}
                    className="min-w-[180px] rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 text-xs text-slate-800 dark:text-slate-100 font-semibold"
                >
                    <option value="">Semua Tipe PIC</option>
                    <option value="KARYAWAN">Karyawan (Internal)</option>
                    <option value="EKSTERNAL">Semua Eksternal / Rombongan</option>
                    <option value="MITRA_EKSTERNAL">Mitra Eksternal</option>
                    <option value="TOUR_LEADER">Tour Leader / Guide</option>
                    <option value="OUTSOURCE_EO">Outsource / EO</option>
                </select>

                {(commEventFilter !== '' || commSalesId > 0 || commPicType !== '') && (
                    <button
                        type="button"
                        onClick={() => {
                            onChangeEventFilter('');
                            onChangeSalesId(0);
                            onChangePicType('');
                        }}
                        className="rounded-xl border border-rose-200 dark:border-rose-800 px-3 py-2 text-xs font-bold text-rose-600 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/40"
                    >
                        Reset Filter
                    </button>
                )}
            </div>

            {commFeedback && (
                <div className="rounded-xl bg-emerald-50 dark:bg-emerald-950/50 border border-emerald-200 dark:border-emerald-800 px-4 py-2 text-xs font-semibold text-emerald-800 dark:text-emerald-300">
                    {commFeedback}
                </div>
            )}

            {/* KPI Ringkasan Pemisahan Omzet Asal PIC vs Omzet Lintas Supplier (Dasar Komisi) */}
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
                <div className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-3.5 shadow-xs">
                    <div className="text-[11px] font-semibold text-slate-500 dark:text-slate-400">Total Omzet Event</div>
                    <div className="mt-1 text-lg font-extrabold text-slate-900 dark:text-white tabular-nums">
                        {formatCurrency(items.reduce((s, r) => s + r.total_omzet, 0))}
                    </div>
                    <div className="text-[10px] text-slate-400 mt-0.5">
                        {items.reduce((s, r) => s + r.tx_count, 0)} transaksi • {items.length} baris event/PIC
                    </div>
                </div>
                <div className="rounded-2xl bg-emerald-50/70 dark:bg-emerald-950/30 border border-emerald-200/80 dark:border-emerald-900/60 p-3.5 shadow-xs">
                    <div className="text-[11px] font-semibold text-emerald-800 dark:text-emerald-300">
                        Omzet Asal Sendiri (Non-Komisi)
                    </div>
                    <div className="mt-1 text-lg font-extrabold text-emerald-700 dark:text-emerald-300 tabular-nums">
                        {formatCurrency(items.reduce((s, r) => s + (r.own_supplier_omzet ?? 0), 0))}
                    </div>
                    <div className="text-[10px] text-emerald-700/80 dark:text-emerald-400/80 mt-0.5">
                        Produk dari supplier asal PIC (Komisi Rp 0)
                    </div>
                </div>
                <div className="rounded-2xl bg-sky-50/70 dark:bg-sky-950/30 border border-sky-200/80 dark:border-sky-900/60 p-3.5 shadow-xs">
                    <div className="text-[11px] font-semibold text-sky-800 dark:text-sky-300">
                        Omzet Lintas Supplier (Dasar Komisi)
                    </div>
                    <div className="mt-1 text-lg font-extrabold text-sky-700 dark:text-sky-300 tabular-nums">
                        {formatCurrency(items.reduce((s, r) => s + (r.commissionable_omzet ?? 0), 0))}
                    </div>
                    <div className="text-[10px] text-sky-700/80 dark:text-sky-400/80 mt-0.5">
                        Produk di luar supplier asal PIC (dihitung komisi %)
                    </div>
                </div>
                <div className="rounded-2xl bg-indigo-50/70 dark:bg-indigo-950/30 border border-indigo-200/80 dark:border-indigo-900/60 p-3.5 shadow-xs">
                    <div className="text-[11px] font-semibold text-indigo-800 dark:text-indigo-300">Total Komisi PIC</div>
                    <div className="mt-1 text-lg font-extrabold text-indigo-700 dark:text-indigo-300 tabular-nums">
                        {formatCurrency(items.reduce((s, r) => s + r.commission_amount, 0))}
                    </div>
                    <div className="text-[10px] font-bold text-rose-600 dark:text-rose-400 mt-0.5 tabular-nums">
                        Belum Bayar:{' '}
                        {formatCurrency(items.filter((r) => !r.is_paid).reduce((s, r) => s + r.commission_amount, 0))}
                    </div>
                </div>
            </div>

            <div className="rounded-2xl px-4 py-2.5 bg-amber-50/70 dark:bg-amber-950/30 border border-amber-200/70 dark:border-amber-900/50 flex flex-wrap items-center justify-between gap-2 text-[11px] text-amber-900 dark:text-amber-200">
                <span>
                    <b>Aturan Komisi Lintas-Supplier:</b> Penjualan barang dari <b>supplier asal PIC</b> (mis. Sales{' '}
                    <b>SMA</b> jual <b>SMA</b>) tercatat sebagai <b>Omzet Sendiri (Komisi Rp 0)</b>; penjualan barang{' '}
                    <b>supplier lain</b> (mis. Sales <b>SMA</b> jual <b>SDI</b>) mendapat komisi. Klik baris event untuk drilldown faktur.
                </span>
            </div>

            <DataGridTable
                rows={grid.visibleRows}
                exportRows={grid.sortedRows}
                columns={columns}
                getRowId={(r) => `${r.event_id}-${r.sales_id}`}
                loading={isFetching}
                sortKey={grid.sortKey}
                sortDir={grid.sortDir}
                onSort={grid.toggleSort}
                showInlineFilter
                columnFilters={grid.columnFilters}
                onColumnFilterChange={grid.setColumnFilter}
                onRowClick={(r) => {
                    const sesiLabel = r.sesi_jam || 'All Day';
                    onOpenDrilldown({
                        kind: 'event',
                        kodeEvent: r.kode_event,
                        namaPic: r.nama_pic,
                        expectedOmzet: r.total_omzet,
                        title: `Transaksi Event: ${r.nama_event}`,
                        subtitle: `Kode ${r.kode_event} • ${sesiLabel} • PIC: ${r.nama_pic} • ${tglAwal} s/d ${tglAkhir}`,
                    });
                }}
                hasMore={grid.hasMore}
                onLoadMore={grid.loadMore}
                emptyText="Tidak ada data komisi event yang cocok dengan filter ini."
                hideFooterExport
            />
        </div>
    );
}