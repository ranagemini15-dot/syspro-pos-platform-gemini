import { useMemo } from 'react';
import { ChevronRight } from 'lucide-react';
import type { DeduksiReportRow } from '../../../lib/backofficeApi';
import { formatCurrency } from '../../../lib/format';
import { DataGridTable } from '../../common/DataGridTable';
import { type DataGridColumn, useDataGrid } from '../../../hooks/useDataGrid';
import type { DrilldownState } from './salesReportHelpers';

interface DeduksiReportTabProps {
    items: DeduksiReportRow[];
    isFetching: boolean;
    onOpenDrilldown: (next: DrilldownState) => void;
}

export function DeduksiReportTab({ items, isFetching, onOpenDrilldown }: DeduksiReportTabProps) {
    const columns = useMemo<DataGridColumn<DeduksiReportRow>[]>(
        () => [
            {
                key: 'kode_penjualan',
                header: 'No. Faktur',
                render: (r) => (
                    <span className="font-mono font-bold text-violet-700 dark:text-violet-300 inline-flex items-center gap-1">
                        <span>{r.kode_penjualan}</span>
                        <ChevronRight className="h-3.5 w-3.5 opacity-60" />
                    </span>
                ),
            },
            {
                key: 'tanggal',
                header: 'Tanggal',
                render: (r) => <span className="font-mono">{r.tanggal}</span>,
            },
            {
                key: 'cust_name',
                header: 'NIK / Karyawan',
                accessor: (r) => `${r.cust_name} ${r.cust_kode}`,
                render: (r) => (
                    <div>
                        <div className="font-bold text-slate-900 dark:text-white">{r.cust_name}</div>
                        <div className="text-[10px] font-mono text-slate-400">{r.cust_kode}</div>
                    </div>
                ),
            },
            {
                key: 'keterangan',
                header: 'Detail Periode & Tenor',
                accessor: (r) => r.keterangan || '-',
            },
            {
                key: 'amount',
                header: 'Nominal Deduksi',
                isMoney: true,
                align: 'right',
                render: (r) => <span className="font-extrabold tabular-nums">{formatCurrency(r.amount)}</span>,
            },
        ],
        [],
    );

    const grid = useDataGrid({
        rows: items,
        columns,
        getRowId: (r) => r.kode_penjualan,
        pageSize: 50,
    });

    return (
        <div className="space-y-2.5">
            <div className="rounded-2xl px-4 py-3 bg-violet-50/70 dark:bg-violet-950/30 border border-violet-200/70 dark:border-violet-900/50 flex flex-wrap items-center justify-between gap-2 text-xs font-bold text-violet-900 dark:text-violet-200">
                <span>Rekap Potong Gaji Karyawan (Deduksi) — Klik baris untuk lihat item belanja</span>
                <span className="tabular-nums">
                    Total Potongan: {formatCurrency(items.reduce((s, r) => s + r.amount, 0))}
                </span>
            </div>
            <DataGridTable
                rows={grid.visibleRows}
                exportRows={grid.sortedRows}
                columns={columns}
                getRowId={(r) => r.kode_penjualan}
                loading={isFetching}
                sortKey={grid.sortKey}
                sortDir={grid.sortDir}
                onSort={grid.toggleSort}
                showInlineFilter
                columnFilters={grid.columnFilters}
                onColumnFilterChange={grid.setColumnFilter}
                onRowClick={(r) =>
                    onOpenDrilldown({
                        kind: 'invoice_direct',
                        kodePenjualan: r.kode_penjualan,
                        title: `Detail Faktur Deduksi ${r.kode_penjualan}`,
                        subtitle: `${r.cust_name} (${r.cust_kode}) • ${r.tanggal} • Potongan ${formatCurrency(r.amount)}`,
                    })
                }
                hasMore={grid.hasMore}
                onLoadMore={grid.loadMore}
                emptyText="Belum ada transaksi Deduksi pada periode ini."
                hideFooterExport
            />
        </div>
    );
}