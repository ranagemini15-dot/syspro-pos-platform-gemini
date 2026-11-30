import { lazy, Suspense, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { backofficeApi, type StockHistoryRow } from '../../../lib/backofficeApi';
import type { DataGridColumn } from '../../../hooks/useDataGrid';
import { FormTemplateMasterDetailListNoDetail } from '../../templates/FormTemplateMasterDetailListNoDetail';
import type { PrintableDocument } from '../../common/PrintDocumentViewer';

const PrintDocumentViewer = lazy(() =>
    import('../../common/PrintDocumentViewer').then((m) => ({ default: m.PrintDocumentViewer })),
);

export function StockHistoryView() {
    const [printDocs, setPrintDocs] = useState<PrintableDocument[] | null>(null);

    const historyQ = useQuery({
        queryKey: ['bo-stock-history'],
        queryFn: () => backofficeApi.listStockHistory(''),
    });

    const rows = historyQ.data?.items ?? [];
    const cols: DataGridColumn<StockHistoryRow>[] = [
        { key: 'tanggal', header: 'Tanggal' },
        {
            key: 'no_transaksi',
            header: 'No. Transaksi',
            render: (r) => <span className="font-mono font-bold">{r.no_transaksi}</span>,
        },
        { key: 'kode_pameran', header: 'Cabang / Pameran' },
        {
            key: 'kode_produk',
            header: 'Kode Produk',
            render: (r) => <span className="font-mono">{r.kode_produk}</span>,
        },
        { key: 'nama_produk', header: 'Nama Produk' },
        {
            key: 'jumlah',
            header: 'Mutasi Qty',
            align: 'right',
            render: (r) => (
                <span
                    className={
                        r.jumlah < 0
                            ? 'text-rose-600 dark:text-rose-400 font-bold'
                            : 'text-emerald-600 dark:text-emerald-400 font-bold'
                    }
                >
                    {r.jumlah > 0 ? `+${r.jumlah}` : r.jumlah}
                </span>
            ),
        },
        { key: 'keterangan', header: 'Keterangan' },
    ];

    return (
        <>
            <FormTemplateMasterDetailListNoDetail
                title="History Mutasi Stok (frmHistoryStok)"
                subtitle="Log pergerakan stok masuk/keluar otomatis dari Penjualan, Retur, Stok Opname, dan Pembelian (public.t_stok_histori)."
                rows={rows}
                columns={cols}
                getRowId={(r) => `${r.tanggal}-${r.no_transaksi}-${r.kode_produk}-${r.jumlah}`}
                loading={historyQ.isLoading}
                onRefresh={() => void historyQ.refetch()}
                onPrint={(picked) =>
                    setPrintDocs([
                        {
                            id: 'history-stok',
                            title: 'Laporan History Mutasi Stok',
                            columns: [
                                { key: 'tanggal', label: 'Tanggal' },
                                { key: 'no_transaksi', label: 'No. Transaksi' },
                                { key: 'kode_produk', label: 'Produk' },
                                { key: 'jumlah', label: 'Qty', align: 'right' },
                                { key: 'keterangan', label: 'Keterangan' },
                            ],
                            rows: picked.map((x) => ({
                                tanggal: x.tanggal,
                                no_transaksi: x.no_transaksi,
                                kode_produk: `${x.kode_produk} - ${x.nama_produk}`,
                                jumlah: x.jumlah,
                                keterangan: x.keterangan,
                            })),
                        },
                    ])
                }
            />

            {printDocs && (
                <Suspense fallback={null}>
                    <PrintDocumentViewer open={true} documents={printDocs} onClose={() => setPrintDocs(null)} />
                </Suspense>
            )}
        </>
    );
}