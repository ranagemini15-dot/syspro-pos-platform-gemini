import { useMemo, useState } from 'react';
import { ChevronRight } from 'lucide-react';
import type { DeduksiReportRow } from '../../../lib/backofficeApi';
import { formatCurrency } from '../../../lib/format';
import { DataGridTable } from '../../common/DataGridTable';
import { type DataGridColumn, useDataGrid } from '../../../hooks/useDataGrid';
import { ConfirmDialog, CrudButton, FeedbackAlert, StatusBadge } from '../../ui';
import type { DrilldownState } from './salesReportHelpers';

interface DeduksiReportTabProps {
    items: DeduksiReportRow[];
    isFetching: boolean;
    tglAwal: string;
    tglAkhir: string;
    onlyUnreported: boolean;
    onChangeOnlyUnreported: (val: boolean) => void;
    onLockBatch?: () => Promise<void>;
    lockingBatch?: boolean;
    lockFeedback?: string | null;
    onOpenDrilldown: (next: DrilldownState) => void;
}

export function DeduksiReportTab({
    items,
    isFetching,
    tglAwal,
    tglAkhir,
    onlyUnreported,
    onChangeOnlyUnreported,
    onLockBatch,
    lockingBatch = false,
    lockFeedback,
    onOpenDrilldown,
}: DeduksiReportTabProps) {
    const [confirmLock, setConfirmLock] = useState(false);
    const unreportedItems = useMemo(() => items.filter((r) => !r.reported_batch), [items]);
    const unreportedTotal = useMemo(() => unreportedItems.reduce((s, r) => s + r.amount, 0), [unreportedItems]);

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
                key: 'reported_batch',
                header: 'Status Pelaporan HRD',
                accessor: (r) => r.reported_batch || 'BELUM',
                render: (r) =>
                    r.reported_batch ? (
                        <StatusBadge
                            tone="emerald"
                            icon="lock"
                            label={r.reported_batch}
                            title={r.reported_at ? `Dikunci pada ${r.reported_at} WIB (tidak akan terpotong 2x)` : undefined}
                        />
                    ) : (
                        <StatusBadge tone="amber" label="Belum Dilaporkan" />
                    ),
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
            {lockFeedback && <FeedbackAlert tone="success">{lockFeedback}</FeedbackAlert>}

            <div className="rounded-2xl px-4 py-3 bg-violet-50/70 dark:bg-violet-950/30 border border-violet-200/70 dark:border-violet-900/50 flex flex-wrap items-center justify-between gap-2 text-xs font-bold text-violet-900 dark:text-violet-200">
                <div className="flex flex-wrap items-center gap-3">
                    <span>Rekap Potong Gaji Karyawan (Deduksi)</span>
                    <label className="inline-flex items-center gap-1.5 rounded-lg bg-white/80 dark:bg-slate-900/70 border border-violet-200 dark:border-violet-800 px-2.5 py-1 text-[11px] font-bold cursor-pointer select-none">
                        <input
                            type="checkbox"
                            checked={onlyUnreported}
                            onChange={(e) => onChangeOnlyUnreported(e.target.checked)}
                            className="rounded border-violet-300 text-violet-600 focus:ring-violet-500"
                        />
                        Hanya Belum Dilaporkan HRD (Anti-Double)
                    </label>
                </div>
                <div className="flex flex-wrap items-center gap-2.5">
                    <span className="tabular-nums">
                        Total Ditampilkan: {formatCurrency(items.reduce((s, r) => s + r.amount, 0))}
                    </span>
                    {onLockBatch && (
                        <CrudButton
                            variant="primary"
                            size="xs"
                            icon="lock"
                            disabled={unreportedItems.length === 0}
                            loading={lockingBatch}
                            onClick={() => setConfirmLock(true)}
                            title="Kunci faktur deduksi periode ini dengan nomor batch DED agar tidak terpotong dua kali di periode berikutnya"
                        >
                            Kunci Batch HRD ({unreportedItems.length})
                        </CrudButton>
                    )}
                </div>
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
                emptyText={
                    onlyUnreported
                        ? 'Tidak ada faktur Deduksi baru (belum dilaporkan) pada periode ini.'
                        : 'Belum ada transaksi Deduksi pada periode ini.'
                }
                hideFooterExport
            />

            <ConfirmDialog
                open={confirmLock}
                onClose={() => setConfirmLock(false)}
                onConfirm={async () => {
                    if (onLockBatch) await onLockBatch();
                    setConfirmLock(false);
                }}
                title="Kunci Batch Pelaporan Deduksi HRD?"
                tone="primary"
                confirmLabel="Ya, Kunci Batch HRD"
                loading={lockingBatch}
                message={
                    <div className="space-y-2">
                        <p>
                            Sebanyak <strong>{unreportedItems.length} faktur deduksi</strong> pada periode{' '}
                            <strong>
                                {tglAwal} s/d {tglAkhir}
                            </strong>{' '}
                            senilai <strong>{formatCurrency(unreportedTotal)}</strong> akan dikunci dengan nomor batch
                            resmi <code>DED-YYMM-XXXXX</code>.
                        </p>
                        <p className="text-[11px] text-slate-500">
                            Faktur yang sudah dikunci tidak akan masuk ulang pada pengajuan payroll berikutnya (0%
                            potong gaji ganda).
                        </p>
                    </div>
                }
            />
        </div>
    );
}
