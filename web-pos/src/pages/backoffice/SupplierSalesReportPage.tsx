import { AppDateInput } from '../../components/ui/AppDateInput';
import { getAppTodayIso } from '../../lib/regional';
import { lazy, Suspense, useMemo, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { useNavigate } from 'react-router-dom';
import { Building2, Download, Eye, FileCode2, PackageCheck, Printer, Search, X } from 'lucide-react';
import { backofficeApi, type SupplierSalesReportRow } from '../../lib/backofficeApi';
import { formatCurrency } from '../../lib/format';
import { exportToExcel } from '../../lib/exportUtils';
import { downloadERPSalesXml } from '../../lib/erpSalesXmlExport';
import { resolveDocumentLetterhead } from '../../lib/documentPrintStandard';
import { useBrandingStore } from '../../store/brandingStore';
import { DataGridTable } from '../../components/common/DataGridTable';
import { type DataGridColumn, useDataGrid } from '../../hooks/useDataGrid';
import type { PrintableDocument } from '../../components/common/PrintDocumentViewer';
import { buildSupplierSalesHardcopyDocs } from '../../components/backoffice/scm/scmPrintDocs';

const PrintDocumentViewer = lazy(() =>
    import('../../components/common/PrintDocumentViewer').then((m) => ({ default: m.PrintDocumentViewer })),
);

function todayIso(): string {
    return getAppTodayIso();
}

export function SupplierSalesReportPage() {
    const navigate = useNavigate();
    const [tglAwal, setTglAwal] = useState<string>(todayIso());
    const [tglAkhir, setTglAkhir] = useState<string>(todayIso());
    const [kodePameran, setKodePameran] = useState<string>('');
    const [search, setSearch] = useState<string>('');
    const [selectedSupplier, setSelectedSupplier] = useState<SupplierSalesReportRow | null>(null);
    const [checkedSuppliers, setCheckedSuppliers] = useState<Set<string>>(new Set());
    const [exportingXml, setExportingXml] = useState(false);
    const [printingHardcopy, setPrintingHardcopy] = useState(false);
    const [printDocs, setPrintDocs] = useState<PrintableDocument[] | null>(null);
    const branding = useBrandingStore((s) => s.branding);

    const { data: org } = useQuery({
        queryKey: ['bo-org-hierarchy'],
        queryFn: backofficeApi.orgHierarchy,
        staleTime: 60_000,
    });

    const toggleCheckedSupplier = (kode: string) => {
        setCheckedSuppliers((prev) => {
            const next = new Set(prev);
            if (next.has(kode)) next.delete(kode);
            else next.add(kode);
            return next;
        });
    };

    const handleExportERPXml = async (supplierCodes?: string[], labelSuffix?: string) => {
        const codes = supplierCodes && supplierCodes.length > 0 ? supplierCodes : Array.from(checkedSuppliers);
        setExportingXml(true);
        try {
            const res = await backofficeApi.exportSupplierStockSalesItems({
                tgl_awal: tglAwal,
                tgl_akhir: tglAkhir,
                kode_pameran: kodePameran || undefined,
                kode_supliers: codes.length > 0 ? codes : undefined,
                only_sold: true,
            });
            const items = res.items ?? [];
            if (items.length === 0) {
                window.alert('Tidak ada barang terjual (qty > 0) pada periode/lokasi ini untuk diekspor ke XML ERP.');
                return;
            }
            const suffix =
                labelSuffix ||
                (codes.length === 1 ? codes[0] : codes.length > 1 ? `${codes.length}_SUPPLIER` : kodePameran || 'SEMUA_SUPPLIER');
            downloadERPSalesXml(items, `Laporan_Penjualan_Detail_ERP_${suffix}_${tglAwal}_sd_${tglAkhir}`);
        } catch (err) {
            window.alert(err instanceof Error ? err.message : 'Gagal mengekspor XML ERP');
        } finally {
            setExportingXml(false);
        }
    };

    const handlePrintHardcopy = async (supplierCodes?: string[]) => {
        const codes = supplierCodes && supplierCodes.length > 0 ? supplierCodes : Array.from(checkedSuppliers);
        setPrintingHardcopy(true);
        try {
            const res = await backofficeApi.exportSupplierStockSalesItems({
                tgl_awal: tglAwal,
                tgl_akhir: tglAkhir,
                kode_pameran: kodePameran || undefined,
                kode_supliers: codes.length > 0 ? codes : undefined,
                only_sold: false,
            });
            const items = (res.items ?? []).filter((it) => it.qty_terjual > 0 || it.qty_diterima_grn > 0 || it.stok_saat_ini > 0);
            if (items.length === 0) {
                window.alert('Tidak ada rincian barang penjualan/stok untuk dicetak.');
                return;
            }
            const letterhead = resolveDocumentLetterhead(org, branding, {
                outletCode: kodePameran || undefined,
            });
            const docs = buildSupplierSalesHardcopyDocs(
                items,
                `${tglAwal} s/d ${tglAkhir}`,
                kodePameran || 'Semua Lokasi / Pameran',
                letterhead,
            );
            setPrintDocs(docs);
        } catch (err) {
            window.alert(err instanceof Error ? err.message : 'Gagal menyiapkan cetak hardcopy');
        } finally {
            setPrintingHardcopy(false);
        }
    };

    const { data: pameranData } = useQuery({
        queryKey: ['bo-pameran-for-supplier-report'],
        queryFn: () => backofficeApi.listPameran(),
        staleTime: 60_000,
    });

    const { data, isLoading, refetch } = useQuery({
        queryKey: ['bo-supplier-sales-report', tglAwal, tglAkhir, kodePameran, search],
        queryFn: () =>
            backofficeApi.getSupplierSalesReport({
                tgl_awal: tglAwal,
                tgl_akhir: tglAkhir,
                kode_pameran: kodePameran,
                q: search,
            }),
    });

    const { data: detailData, isFetching: detailLoading } = useQuery({
        queryKey: ['bo-supplier-sales-detail', selectedSupplier?.kode_suplier, tglAwal, tglAkhir, kodePameran],
        queryFn: () =>
            backofficeApi.getSupplierSalesDetails(selectedSupplier!.kode_suplier, {
                tgl_awal: tglAwal,
                tgl_akhir: tglAkhir,
                kode_pameran: kodePameran,
            }),
        enabled: Boolean(selectedSupplier),
    });

    const rows = data?.items ?? [];

    const summary = useMemo(() => {
        return rows.reduce(
            (acc, r) => {
                acc.qty += r.total_qty;
                acc.omzetKotor += r.omzet_kotor;
                acc.diskon += r.total_diskon_item;
                acc.omzetBersih += r.omzet_bersih;
                acc.hpp += r.total_hpp;
                return acc;
            },
            { qty: 0, omzetKotor: 0, diskon: 0, omzetBersih: 0, hpp: 0 },
        );
    }, [rows]);

    const columns = useMemo<DataGridColumn<SupplierSalesReportRow>[]>(
        () => [
            {
                key: '_select',
                header: 'Pilih',
                align: 'center',
                width: 54,
                sortable: false,
                filterable: false,
                excludeFromExport: true,
                render: (r) => (
                    <input
                        type="checkbox"
                        checked={checkedSuppliers.has(r.kode_suplier)}
                        onClick={(e) => e.stopPropagation()}
                        onChange={() => toggleCheckedSupplier(r.kode_suplier)}
                        className="h-4 w-4 rounded border-slate-300 text-indigo-600 cursor-pointer"
                    />
                ),
            },
            {
                key: 'nama_suplier',
                header: 'Supplier',
                accessor: (r) => `${r.nama_suplier} ${r.kode_suplier} ${r.kota_suplier ?? ''}`,
                render: (r) => (
                    <div>
                        <div className="font-bold text-slate-900 dark:text-white">{r.nama_suplier}</div>
                        <div className="text-[10px] font-mono text-slate-400">
                            {r.kode_suplier}
                            {r.kota_suplier ? ` · ${r.kota_suplier}` : ''}
                            {r.telepon_suplier ? ` · ${r.telepon_suplier}` : ''}
                        </div>
                    </div>
                ),
            },
            { key: 'jumlah_faktur', header: 'Faktur', align: 'right' },
            { key: 'jumlah_sku', header: 'SKU', align: 'right' },
            {
                key: 'total_qty',
                header: 'Qty',
                align: 'right',
                render: (r) => <span className="font-bold tabular-nums">{r.total_qty}</span>,
            },
            { key: 'omzet_kotor', header: 'Omzet Kotor', isMoney: true, align: 'right' },
            {
                key: 'total_diskon_item',
                header: 'Diskon Item',
                isMoney: true,
                align: 'right',
                render: (r) => (
                    <span className="text-emerald-600 dark:text-emerald-400 tabular-nums">
                        -{formatCurrency(r.total_diskon_item)}
                    </span>
                ),
            },
            {
                key: 'omzet_bersih',
                header: 'Omzet Bersih',
                isMoney: true,
                align: 'right',
                render: (r) => <span className="font-extrabold tabular-nums">{formatCurrency(r.omzet_bersih)}</span>,
            },
            {
                key: 'total_hpp',
                header: 'Total HPP',
                isMoney: true,
                align: 'right',
                render: (r) => (
                    <span className="text-indigo-600 dark:text-indigo-400 font-semibold tabular-nums">
                        {formatCurrency(r.total_hpp)}
                    </span>
                ),
            },
            {
                key: '_detail',
                header: 'Detail',
                align: 'center',
                sortable: false,
                filterable: false,
                render: (r) => (
                    <div className="inline-flex items-center gap-1">
                        <button
                            type="button"
                            onClick={(e) => {
                                e.stopPropagation();
                                void handleExportERPXml([r.kode_suplier], r.kode_suplier);
                            }}
                            disabled={exportingXml}
                            title="Export XML Detail ERP (status_pajak, kode_barang, qty_all, disc_avg) khusus supplier ini"
                            className="inline-flex items-center gap-1 rounded-lg bg-indigo-50 dark:bg-indigo-950/60 px-2 py-1 text-[11px] font-bold text-indigo-700 dark:text-indigo-300 hover:bg-indigo-100"
                        >
                            <FileCode2 className="h-3.5 w-3.5" />
                            XML
                        </button>
                        <button
                            type="button"
                            onClick={(e) => {
                                e.stopPropagation();
                                void handlePrintHardcopy([r.kode_suplier]);
                            }}
                            disabled={printingHardcopy}
                            title="Cetak Hardcopy Laporan Supplier ini"
                            className="inline-flex items-center gap-1 rounded-lg bg-slate-100 dark:bg-slate-800 px-2 py-1 text-[11px] font-bold text-slate-700 dark:text-slate-200 hover:bg-slate-200"
                        >
                            <Printer className="h-3.5 w-3.5" />
                            Print
                        </button>
                        <button
                            type="button"
                            onClick={(e) => {
                                e.stopPropagation();
                                setSelectedSupplier(r);
                            }}
                            className="inline-flex items-center gap-1 rounded-lg border border-slate-300 dark:border-slate-700 px-2.5 py-1 text-[11px] font-semibold hover:bg-indigo-50 dark:hover:bg-indigo-950/40"
                        >
                            <Eye className="h-3.5 w-3.5" />
                            Rincian
                        </button>
                    </div>
                ),
            },
        ],
        [checkedSuppliers, exportingXml, printingHardcopy],
    );

    const supplierGrid = useDataGrid({
        rows,
        columns,
        getRowId: (r) => r.kode_suplier,
        pageSize: 50,
    });

    const handleExportExcel = () => {
        if (rows.length === 0) return;

        exportToExcel({
            title: 'Laporan Penjualan per Supplier',
            subtitle: `Periode ${tglAwal} s/d ${tglAkhir}${kodePameran ? ` • Lokasi ${kodePameran}` : ' • Semua Lokasi'}`,
            fileName: `laporan-penjualan-supplier_${tglAwal}_${tglAkhir}`,
            summaries: [
                { label: 'Supplier Aktif Terjual', value: rows.length },
                { label: 'Total Qty Terjual', value: `${summary.qty.toLocaleString('id-ID')} pcs` },
                { label: 'Omzet Kotor', value: formatCurrency(summary.omzetKotor) },
                { label: 'Diskon Item', value: formatCurrency(summary.diskon) },
                { label: 'Omzet Bersih Item', value: formatCurrency(summary.omzetBersih) },
                { label: 'Total HPP / Pokok', value: formatCurrency(summary.hpp) },
            ],
            rows: rows.map((r) => ({
                kode_suplier: r.kode_suplier,
                nama_suplier: r.nama_suplier,
                kota_suplier: r.kota_suplier || '-',
                telepon_suplier: r.telepon_suplier || '-',
                jumlah_faktur: r.jumlah_faktur,
                jumlah_sku: r.jumlah_sku,
                total_qty: r.total_qty,
                omzet_kotor: r.omzet_kotor,
                total_diskon_item: r.total_diskon_item,
                omzet_bersih: r.omzet_bersih,
                total_hpp: r.total_hpp,
            })),
            columns: [
                { key: 'kode_suplier', header: 'Kode Supplier' },
                { key: 'nama_suplier', header: 'Nama Supplier' },
                { key: 'kota_suplier', header: 'Kota' },
                { key: 'telepon_suplier', header: 'Telepon' },
                { key: 'jumlah_faktur', header: 'Faktur', isNumber: true, align: 'right' as const },
                { key: 'jumlah_sku', header: 'SKU', isNumber: true, align: 'right' as const },
                { key: 'total_qty', header: 'Qty Terjual', isNumber: true, align: 'right' as const },
                { key: 'omzet_kotor', header: 'Omzet Kotor', isMoney: true, align: 'right' as const },
                { key: 'total_diskon_item', header: 'Diskon Item', isMoney: true, align: 'right' as const },
                { key: 'omzet_bersih', header: 'Omzet Bersih', isMoney: true, align: 'right' as const },
                { key: 'total_hpp', header: 'Total HPP', isMoney: true, align: 'right' as const },
            ],
        });
    };

    return (
        <div className="p-6 space-y-5 text-slate-900 dark:text-slate-100">
            <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                    <h1 className="text-xl font-extrabold flex items-center gap-2">
                        <Building2 className="h-5 w-5 text-indigo-500" />
                        Laporan Penjualan per Supplier
                    </h1>
                    <p className="text-xs text-slate-500 dark:text-slate-400">
                        Rekap penjualan barang aktif (non-batal) yang dikelompokkan berdasarkan supplier produk.
                    </p>
                </div>
                <div className="flex items-center gap-2">
                    <button
                        type="button"
                        onClick={() => navigate('/backoffice/scm?tab=supplier-report')}
                        className="inline-flex items-center gap-1.5 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white px-3.5 py-2 text-xs font-bold"
                    >
                        <PackageCheck className="h-3.5 w-3.5" />
                        Konsolidasi GRN + Stok + Penjualan (SCM)
                    </button>
                    <button
                        type="button"
                        onClick={() => void refetch()}
                        className="rounded-xl border border-slate-300 dark:border-slate-700 px-3.5 py-2 text-xs font-bold hover:bg-slate-100 dark:hover:bg-slate-800"
                    >
                        Muat Ulang
                    </button>
                    <button
                        type="button"
                        onClick={() => void handleExportERPXml()}
                        disabled={exportingXml || rows.length === 0}
                        title="Export XML Detail format .NET DataSet (status_pajak, kode_barang, qty_all, disc_avg) untuk import ERP Pusat"
                        className="inline-flex items-center gap-1.5 rounded-xl bg-sky-600 hover:bg-sky-700 disabled:opacity-40 text-white px-3.5 py-2 text-xs font-bold"
                    >
                        <FileCode2 className="h-3.5 w-3.5" />
                        {exportingXml
                            ? 'Menyiapkan...'
                            : checkedSuppliers.size > 0
                                ? `Export XML Detail (${checkedSuppliers.size})`
                                : 'Export XML Detail (ERP)'}
                    </button>
                    <button
                        type="button"
                        onClick={() => void handlePrintHardcopy()}
                        disabled={printingHardcopy || rows.length === 0}
                        title="Cetak Hardcopy Laporan Supplier (1 dokumen per supplier terpilih)"
                        className="inline-flex items-center gap-1.5 rounded-xl bg-slate-800 hover:bg-slate-900 disabled:opacity-40 text-white px-3.5 py-2 text-xs font-bold"
                    >
                        <Printer className="h-3.5 w-3.5" />
                        {printingHardcopy
                            ? 'Menyiapkan...'
                            : checkedSuppliers.size > 0
                                ? `Cetak Hardcopy (${checkedSuppliers.size})`
                                : 'Cetak Hardcopy'}
                    </button>
                    <button
                        type="button"
                        onClick={handleExportExcel}
                        disabled={rows.length === 0}
                        className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 disabled:opacity-40 text-white px-3.5 py-2 text-xs font-bold"
                    >
                        <Download className="h-3.5 w-3.5" />
                        Export Excel (.xlsx)
                    </button>
                </div>
            </div>

            {/* Filter Bar */}
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 text-xs">
                <div>
                    <label className="block font-semibold text-slate-500 mb-1">Tanggal Awal</label>
                    <AppDateInput
                        value={tglAwal}
                        onChange={(val) => setTglAwal(val)}
                        className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-transparent px-3 py-2"
                    />
                </div>
                <div>
                    <label className="block font-semibold text-slate-500 mb-1">Tanggal Akhir</label>
                    <AppDateInput
                        value={tglAkhir}
                        onChange={(val) => setTglAkhir(val)}
                        className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-transparent px-3 py-2"
                    />
                </div>
                <div>
                    <label className="block font-semibold text-slate-500 mb-1">Lokasi / Pameran</label>
                    <select
                        value={kodePameran}
                        onChange={(e) => setKodePameran(e.target.value)}
                        className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2"
                    >
                        <option value="">Semua Lokasi / Pameran</option>
                        {(pameranData?.items ?? []).map((p) => (
                            <option key={p.kode_pameran} value={p.kode_pameran}>
                                {p.kode_pameran} — {p.nama_pameran}
                            </option>
                        ))}
                    </select>
                </div>
                <div>
                    <label className="block font-semibold text-slate-500 mb-1">Cari Supplier</label>
                    <div className="relative">
                        <Search className="h-3.5 w-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                        <input
                            type="text"
                            value={search}
                            onChange={(e) => setSearch(e.target.value)}
                            placeholder="Kode atau nama supplier..."
                            className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-transparent pl-8 pr-3 py-2"
                        />
                    </div>
                </div>
            </div>

            {/* Summary Cards */}
            <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
                <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4">
                    <div className="text-[11px] font-bold uppercase text-slate-400">Supplier Aktif Terjual</div>
                    <div className="mt-1 text-xl font-extrabold tabular-nums">{rows.length}</div>
                </div>
                <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4">
                    <div className="text-[11px] font-bold uppercase text-slate-400">Total Qty Terjual</div>
                    <div className="mt-1 text-xl font-extrabold tabular-nums">{summary.qty.toLocaleString('id-ID')} pcs</div>
                </div>
                <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4">
                    <div className="text-[11px] font-bold uppercase text-slate-400">Omzet Bersih Item</div>
                    <div className="mt-1 text-xl font-extrabold text-emerald-600 dark:text-emerald-400 tabular-nums">
                        {formatCurrency(summary.omzetBersih)}
                    </div>
                </div>
                <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4">
                    <div className="text-[11px] font-bold uppercase text-slate-400">Total HPP / Pokok</div>
                    <div className="mt-1 text-xl font-extrabold text-indigo-600 dark:text-indigo-400 tabular-nums">
                        {formatCurrency(summary.hpp)}
                    </div>
                </div>
            </div>

            {/* Table (Standardized DataGridTable) */}
            <DataGridTable
                rows={supplierGrid.visibleRows}
                exportRows={supplierGrid.sortedRows}
                columns={columns}
                getRowId={(r) => r.kode_suplier}
                loading={isLoading}
                sortKey={supplierGrid.sortKey}
                sortDir={supplierGrid.sortDir}
                onSort={supplierGrid.toggleSort}
                showInlineFilter
                columnFilters={supplierGrid.columnFilters}
                onColumnFilterChange={supplierGrid.setColumnFilter}
                onRowClick={setSelectedSupplier}
                hasMore={supplierGrid.hasMore}
                onLoadMore={supplierGrid.loadMore}
                emptyText="Tidak ada data penjualan supplier pada rentang tanggal ini."
                hideFooterExport
            />

            {/* Detail Modal */}
            {selectedSupplier && (
                <div
                    className="fixed inset-0 z-50 bg-slate-950/75 backdrop-blur-xs flex items-center justify-center p-4"
                    onClick={() => setSelectedSupplier(null)}
                >
                    <div
                        className="w-full max-w-4xl rounded-2xl border border-slate-700 bg-white dark:bg-slate-900 shadow-2xl overflow-hidden flex flex-col max-h-[85vh]"
                        onClick={(e) => e.stopPropagation()}
                    >
                        <div className="px-5 py-3.5 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
                            <div>
                                <h2 className="font-bold text-sm">
                                    Rincian Penjualan: {selectedSupplier.nama_suplier} ({selectedSupplier.kode_suplier})
                                </h2>
                                <p className="text-[11px] text-slate-400">
                                    Periode {tglAwal} s/d {tglAkhir}
                                </p>
                            </div>
                            <button
                                type="button"
                                onClick={() => setSelectedSupplier(null)}
                                className="p-1.5 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800"
                            >
                                <X className="h-4 w-4" />
                            </button>
                        </div>
                        <div className="p-4 overflow-y-auto text-xs">
                            <table className="w-full text-left border-collapse">
                                <thead>
                                    <tr className="border-b border-slate-200 dark:border-slate-800 text-[11px] uppercase text-slate-500">
                                        <th className="py-2 px-2">Tanggal</th>
                                        <th className="py-2 px-2">Faktur</th>
                                        <th className="py-2 px-2">Produk</th>
                                        <th className="py-2 px-2 text-right">Qty</th>
                                        <th className="py-2 px-2 text-right">Harga</th>
                                        <th className="py-2 px-2 text-right">Diskon</th>
                                        <th className="py-2 px-2 text-right">Total</th>
                                        <th className="py-2 px-2 text-right">HPP</th>
                                    </tr>
                                </thead>
                                <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                                    {detailLoading ? (
                                        <tr>
                                            <td colSpan={8} className="py-6 text-center text-slate-400">
                                                Memuat rincian item...
                                            </td>
                                        </tr>
                                    ) : (detailData?.items ?? []).length === 0 ? (
                                        <tr>
                                            <td colSpan={8} className="py-6 text-center text-slate-400">
                                                Tidak ada baris detail.
                                            </td>
                                        </tr>
                                    ) : (
                                        (detailData?.items ?? []).map((d, idx) => (
                                            <tr key={`${d.kode_penjualan}-${d.kode_produk}-${idx}`}>
                                                <td className="py-2 px-2 font-mono">{d.tanggal}</td>
                                                <td className="py-2 px-2 font-mono">{d.kode_penjualan}</td>
                                                <td className="py-2 px-2">
                                                    <div className="font-semibold">{d.nama_produk}</div>
                                                    <div className="text-[10px] font-mono text-slate-400">{d.kode_produk}</div>
                                                </td>
                                                <td className="py-2 px-2 text-right tabular-nums">{d.qty}</td>
                                                <td className="py-2 px-2 text-right tabular-nums">{formatCurrency(d.harga)}</td>
                                                <td className="py-2 px-2 text-right text-emerald-600 tabular-nums">
                                                    -{formatCurrency(d.diskon_angka)}
                                                </td>
                                                <td className="py-2 px-2 text-right font-bold tabular-nums">{formatCurrency(d.total)}</td>
                                                <td className="py-2 px-2 text-right text-indigo-600 tabular-nums">
                                                    {formatCurrency(d.hpp)}
                                                </td>
                                            </tr>
                                        ))
                                    )}
                                </tbody>
                            </table>
                        </div>
                    </div>
                </div>
            )}

            {printDocs && (
                <Suspense fallback={null}>
                    <PrintDocumentViewer
                        open={Boolean(printDocs)}
                        documents={printDocs}
                        defaultPaper="A4_LANDSCAPE"
                        onClose={() => setPrintDocs(null)}
                    />
                </Suspense>
            )}
        </div>
    );
}