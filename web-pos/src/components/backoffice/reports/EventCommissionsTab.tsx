import { useMemo } from 'react';
import { ChevronRight, Clock } from 'lucide-react';
import type { EventCommissionRow, EventItem } from '../../../lib/backofficeApi';
import { formatCurrency } from '../../../lib/format';
import { DataGridTable } from '../../common/DataGridTable';
import { type DataGridColumn, useDataGrid } from '../../../hooks/useDataGrid';
import { FeedbackAlert, FilterToolbar, StatCard, StatCardGrid, StatusBadge } from '../../ui';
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
    onlyUnpaid: boolean;
    commFeedback: string | null;
    onChangeEventFilter: (val: string) => void;
    onChangeSalesId: (val: number) => void;
    onChangePicType: (val: string) => void;
    onChangeOnlyUnpaid: (val: boolean) => void;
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
    onlyUnpaid,
    commFeedback,
    onChangeEventFilter,
    onChangeSalesId,
    onChangePicType,
    onChangeOnlyUnpaid,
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
                    <div className="text-right tabular-nums">
                        <div className="font-extrabold text-indigo-700 dark:text-indigo-400">
                            {formatCurrency(r.commission_amount)}
                        </div>
                        {(r.already_paid_tx_count ?? 0) > 0 && (
                            <div
                                className="text-[10px] font-semibold text-emerald-600 dark:text-emerald-400"
                                title="Komisi dari faktur yang sudah pernah dicairkan sebelumnya — terkunci anti-double payout"
                            >
                                Sudah cair: {formatCurrency(r.already_paid_commission ?? 0)} ({r.already_paid_tx_count} trx)
                                {r.settlement_no ? ` · ${r.settlement_no}` : ''}
                            </div>
                        )}
                    </div>
                ),
            },
            {
                key: 'is_paid',
                header: 'Status',
                align: 'right',
                accessor: (r) => (r.is_paid ? 'Lunas' : 'Belum Bayar'),
                render: (r) =>
                    r.sales_id > 0 ? (
                        <StatusBadge
                            status={r.is_paid ? 'PAID' : 'UNPAID'}
                            label={r.is_paid ? (r.settlement_no ? `Lunas · ${r.settlement_no}` : 'Lunas') : 'Cairkan & Kunci'}
                            icon={r.is_paid ? 'lock' : 'success'}
                            onClick={() => onSettleCommission(r)}
                        />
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
            <FilterToolbar
                hasActiveFilter={commEventFilter !== '' || commSalesId > 0 || commPicType !== ''}
                onResetFilter={() => {
                    onChangeEventFilter('');
                    onChangeSalesId(0);
                    onChangePicType('');
                }}
            >
                <select
                    value={commEventFilter}
                    onChange={(e) => onChangeEventFilter(e.target.value)}
                    className="flex-1 min-w-[210px] rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-1.5 text-xs text-slate-800 dark:text-slate-100 font-semibold"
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
                    className="flex-1 min-w-[200px] rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-1.5 text-xs text-slate-800 dark:text-slate-100 font-semibold"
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
                    className="min-w-[180px] rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-1.5 text-xs text-slate-800 dark:text-slate-100 font-semibold"
                >
                    <option value="">Semua Tipe PIC</option>
                    <option value="KARYAWAN">Karyawan (Internal)</option>
                    <option value="EKSTERNAL">Semua Eksternal / Rombongan</option>
                    <option value="MITRA_EKSTERNAL">Mitra Eksternal</option>
                    <option value="TOUR_LEADER">Tour Leader / Guide</option>
                    <option value="OUTSOURCE_EO">Outsource / EO</option>
                </select>

                <label className="inline-flex items-center gap-1.5 rounded-xl border border-emerald-200 dark:border-emerald-800 bg-emerald-50/70 dark:bg-emerald-950/40 px-2.5 py-1.5 text-[11px] font-bold text-emerald-800 dark:text-emerald-300 cursor-pointer select-none">
                    <input
                        type="checkbox"
                        checked={onlyUnpaid}
                        onChange={(e) => onChangeOnlyUnpaid(e.target.checked)}
                        className="rounded border-emerald-300 text-emerald-600 focus:ring-emerald-500"
                    />
                    Hanya Belum Dibayar (Anti-Double)
                </label>
            </FilterToolbar>

            {commFeedback && <FeedbackAlert tone="success">{commFeedback}</FeedbackAlert>}

            {/* KPI Ringkasan Pemisahan Omzet Asal PIC vs Omzet Lintas Supplier (Dasar Komisi) */}
            <StatCardGrid cols={4}>
                <StatCard
                    label="Total Omzet Event"
                    value={formatCurrency(items.reduce((s, r) => s + r.total_omzet, 0))}
                    subtitle={`${items.reduce((s, r) => s + r.tx_count, 0)} transaksi • ${items.length} baris event/PIC`}
                    icon="report"
                />
                <StatCard
                    tone="emerald"
                    label="Omzet Asal Sendiri (Non-Komisi)"
                    value={formatCurrency(items.reduce((s, r) => s + (r.own_supplier_omzet ?? 0), 0))}
                    subtitle="Produk dari supplier asal PIC (Komisi Rp 0)"
                    icon="supplier"
                />
                <StatCard
                    tone="sky"
                    label="Omzet Lintas Supplier (Dasar Komisi)"
                    value={formatCurrency(items.reduce((s, r) => s + (r.commissionable_omzet ?? 0), 0))}
                    subtitle="Produk di luar supplier asal PIC (dihitung komisi %)"
                    icon="pic"
                />
                <StatCard
                    tone="indigo"
                    label="Total Komisi PIC"
                    value={formatCurrency(items.reduce((s, r) => s + r.commission_amount, 0))}
                    subtitle={
                        <span className="font-bold text-rose-600 dark:text-rose-400">
                            Belum Bayar:{' '}
                            {formatCurrency(items.filter((r) => !r.is_paid).reduce((s, r) => s + r.commission_amount, 0))}
                        </span>
                    }
                    icon="finance"
                />
            </StatCardGrid>

            <FeedbackAlert tone="warning" title="Aturan Komisi Lintas-Supplier">
                Penjualan barang dari <b>supplier asal PIC</b> (mis. Sales <b>SMA</b> jual <b>SMA</b>) tercatat sebagai{' '}
                <b>Omzet Sendiri (Komisi Rp 0)</b>; penjualan barang <b>supplier lain</b> (mis. Sales <b>SMA</b> jual{' '}
                <b>SDI</b>) mendapat komisi. Klik baris event untuk drilldown faktur.
            </FeedbackAlert>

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