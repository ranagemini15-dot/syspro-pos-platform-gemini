import { lazy, Suspense, useEffect, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { ClipboardCheck, Sparkles, Upload, X } from 'lucide-react';
import { backofficeApi, type StockLocationRow } from '../../../lib/backofficeApi';
import { APIError } from '../../../lib/api';
import { formatCurrency } from '../../../lib/format';
import type { DataGridColumn } from '../../../hooks/useDataGrid';
import { FormTemplateMasterDetailListNoDetail } from '../../templates/FormTemplateMasterDetailListNoDetail';
import type { PrintableDocument } from '../../common/PrintDocumentViewer';
import type { ImportedInventoryRow, InventoryImportParseResult } from '../../../lib/inventoryImportUtils';

const InventoryImportModal = lazy(() =>
    import('../../common/InventoryImportModal').then((m) => ({ default: m.InventoryImportModal })),
);
const StockIntelligencePanel = lazy(() =>
    import('../StockIntelligencePanel').then((m) => ({ default: m.StockIntelligencePanel })),
);
const PrintDocumentViewer = lazy(() =>
    import('../../common/PrintDocumentViewer').then((m) => ({ default: m.PrintDocumentViewer })),
);

export function StockLocationOpnameView({ view }: { view: 'stok' | 'stok-opname' }) {
    const queryClient = useQueryClient();
    const [stockTab, setStockTab] = useState<'posisi' | 'intelligence'>('posisi');
    const [printDocs, setPrintDocs] = useState<PrintableDocument[] | null>(null);
    const [feedback, setFeedback] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

    const [showImport, setShowImport] = useState(false);
    const [importApplying, setImportApplying] = useState(false);

    const [showOpnameModal, setShowOpnameModal] = useState(false);
    const [opnCabang, setOpnCabang] = useState('PMR-007');
    const [opnKodeProduk, setOpnKodeProduk] = useState('');
    const [opnNamaProduk, setOpnNamaProduk] = useState('');
    const [opnQtySistem, setOpnQtySistem] = useState<number>(0);
    const [opnQtyBaru, setOpnQtyBaru] = useState<string>('0');
    const [opnKeterangan, setOpnKeterangan] = useState('');
    const [opnSubmitting, setOpnSubmitting] = useState(false);

    useEffect(() => {
        if (view === 'stok-opname') setStockTab('posisi');
    }, [view]);

    const stockQ = useQuery({
        queryKey: ['bo-stock-report'],
        queryFn: () => backofficeApi.listStockReport(''),
    });

    const productsQ = useQuery({
        queryKey: ['bo-products-picker'],
        queryFn: () => backofficeApi.listProducts({ status_aktif: 'Y', limit: 200 }),
        enabled: showOpnameModal || showImport,
        staleTime: 60_000,
    });

    const productOptions = productsQ.data?.items ?? [];

    const openOpnameForRow = (r: StockLocationRow) => {
        setFeedback(null);
        setOpnCabang(r.kode_cabang || 'PMR-007');
        setOpnKodeProduk(r.kode_produk);
        setOpnNamaProduk(r.nama_produk);
        setOpnQtySistem(r.qty_fisik);
        setOpnQtyBaru(String(r.qty_fisik));
        setOpnKeterangan('');
        setShowOpnameModal(true);
    };

    const handleSubmitOpname = async () => {
        const qtyNum = Math.max(0, Math.floor(Number(opnQtyBaru) || 0));
        if (!opnCabang.trim() || !opnKodeProduk.trim()) {
            setFeedback({ type: 'err', text: 'Cabang/Lokasi dan Kode Produk wajib diisi.' });
            return;
        }
        setOpnSubmitting(true);
        setFeedback(null);
        try {
            const res = await backofficeApi.recordStockOpname({
                kode_cabang: opnCabang.trim(),
                kode_produk: opnKodeProduk.trim(),
                qty_fisik_baru: qtyNum,
                keterangan: opnKeterangan.trim(),
            });
            const sign = res.selisih > 0 ? `+${res.selisih}` : String(res.selisih);
            setFeedback({
                type: 'ok',
                text: `Stok Opname ${res.no_transaksi} tersimpan (${res.kode_produk}: ${res.qty_sistem} → ${res.qty_fisik_baru}, selisih ${sign} pcs).`,
            });
            setShowOpnameModal(false);
            void stockQ.refetch();
            void queryClient.invalidateQueries({ queryKey: ['bo-stock-history'] });
            void queryClient.invalidateQueries({ queryKey: ['bo-stock-intelligence'] });
        } catch (err) {
            setFeedback({ type: 'err', text: err instanceof APIError ? err.message : 'Gagal menyimpan stok opname.' });
        } finally {
            setOpnSubmitting(false);
        }
    };

    const handleConfirmImport = async (parsed: InventoryImportParseResult, validRows: ImportedInventoryRow[]) => {
        setImportApplying(true);
        let okCount = 0;
        const failed: string[] = [];
        try {
            for (const row of validRows) {
                try {
                    await backofficeApi.recordStockOpname({
                        kode_cabang: row.kode_cabang || 'PMR-007',
                        kode_produk: row.kode_produk,
                        qty_fisik_baru: row.qty,
                        keterangan:
                            row.keterangan || parsed.header.keterangan || `Import ${parsed.fileType}: ${parsed.fileName}`,
                    });
                    okCount++;
                } catch (err) {
                    failed.push(`${row.kode_produk} (${err instanceof APIError ? err.message : 'gagal'})`);
                }
            }
            setShowImport(false);
            void stockQ.refetch();
            void queryClient.invalidateQueries({ queryKey: ['bo-stock-history'] });
            void queryClient.invalidateQueries({ queryKey: ['bo-stock-intelligence'] });
            setFeedback({
                type: failed.length === 0 ? 'ok' : 'err',
                text:
                    failed.length === 0
                        ? `Batch Stok Opname selesai: ${okCount} SKU berhasil diperbarui dari ${parsed.fileName}.`
                        : `Stok Opname selesai sebagian: ${okCount} berhasil, ${failed.length} gagal (${failed.slice(0, 3).join(', ')}).`,
            });
        } finally {
            setImportApplying(false);
        }
    };

    if (view === 'stok' && stockTab === 'intelligence') {
        return (
            <div className="space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-3">
                    <div>
                        <h1 className="text-xl font-bold text-slate-900 dark:text-white flex items-center gap-2">
                            <Sparkles className="h-5 w-5 text-amber-500" />
                            Smart Restock (DOI) &amp; Dead-Stock
                        </h1>
                        <p className="text-xs text-slate-500 dark:text-slate-400">
                            Prioritas restock otomatis berbasis kecepatan jual harian &amp; 1-klik promo clearance barang mati.
                        </p>
                    </div>
                    <div className="inline-flex rounded-xl bg-slate-100 dark:bg-slate-800 p-1 text-xs font-bold">
                        <button
                            type="button"
                            onClick={() => setStockTab('posisi')}
                            className="px-3 py-1.5 rounded-lg text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white transition"
                        >
                            Posisi Stok
                        </button>
                        <button
                            type="button"
                            onClick={() => setStockTab('intelligence')}
                            className="px-3 py-1.5 rounded-lg bg-indigo-600 text-white shadow-xs"
                        >
                            Smart Restock &amp; Dead-Stock
                        </button>
                    </div>
                </div>
                <Suspense fallback={<div className="py-12 text-center text-xs text-slate-400">Memuat analitik stok...</div>}>
                    <StockIntelligencePanel />
                </Suspense>
            </div>
        );
    }

    const rows = stockQ.data?.items ?? [];
    const lowCount = rows.filter((r) => r.qty_available > 0 && r.qty_available <= 5).length;
    const zeroCount = rows.filter((r) => r.qty_available <= 0).length;

    const cols: DataGridColumn<StockLocationRow>[] = [
        {
            key: 'kode_cabang',
            header: 'Cabang / Lokasi',
            render: (r) => <span className="font-mono font-bold">{r.kode_cabang}</span>,
        },
        { key: 'kode_produk', header: 'Kode Produk', render: (r) => <span className="font-mono">{r.kode_produk}</span> },
        { key: 'kode_barcode', header: 'Barcode', accessor: (r) => r.kode_barcode ?? '-' },
        { key: 'nama_produk', header: 'Nama Produk' },
        { key: 'qty_fisik', header: 'Qty Fisik', align: 'right' },
        { key: 'qty_booked', header: 'Booked', align: 'right' },
        {
            key: 'qty_available',
            header: 'Tersedia',
            align: 'right',
            render: (r) => (
                <span
                    className={`px-2 py-0.5 rounded-full text-[11px] font-bold ${r.qty_available <= 0
                            ? 'bg-rose-100 dark:bg-rose-950 text-rose-700 dark:text-rose-300'
                            : r.qty_available <= 5
                                ? 'bg-amber-100 dark:bg-amber-950 text-amber-700 dark:text-amber-300'
                                : 'bg-emerald-100 dark:bg-emerald-950 text-emerald-700 dark:text-emerald-300'
                        }`}
                >
                    {r.qty_available}
                </span>
            ),
        },
        { key: 'harga', header: 'Harga Jual', isMoney: true, align: 'right' },
        ...(view === 'stok-opname'
            ? [
                {
                    key: '_opname',
                    header: 'Opname',
                    align: 'right' as const,
                    sortable: false,
                    filterable: false,
                    render: (r: StockLocationRow) => (
                        <button
                            type="button"
                            onClick={(e) => {
                                e.stopPropagation();
                                openOpnameForRow(r);
                            }}
                            className="inline-flex items-center gap-1 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white px-2.5 py-1 text-[11px] font-bold"
                        >
                            <ClipboardCheck className="h-3 w-3" /> Sesuaikan
                        </button>
                    ),
                },
            ]
            : []),
    ];

    const title = view === 'stok' ? 'Laporan Stok Lokasi (frmReportStok)' : 'Stok Opname & Audit Fisik';
    const opnVariance = Math.floor(Number(opnQtyBaru) || 0) - opnQtySistem;

    return (
        <>
            <FormTemplateMasterDetailListNoDetail
                title={title}
                subtitle="Posisi stok aktual per lokasi dari public.t_stok_lokasi + fallback public.t_stok_pameran."
                rows={rows}
                columns={cols}
                getRowId={(r) => `${r.kode_cabang}-${r.kode_produk}`}
                loading={stockQ.isLoading}
                onRefresh={() => void stockQ.refetch()}
                filterSlot={
                    <div className="space-y-2">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                            <div className="flex flex-wrap items-center gap-2 text-xs font-semibold tabular-nums">
                                <span className="px-2.5 py-1 rounded-lg bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200">
                                    Total SKU: <b>{rows.length}</b>
                                </span>
                                <span className="px-2.5 py-1 rounded-lg bg-amber-100 dark:bg-amber-950/60 text-amber-800 dark:text-amber-300">
                                    Stok Tipis (1–5): <b>{lowCount}</b>
                                </span>
                                <span className="px-2.5 py-1 rounded-lg bg-rose-100 dark:bg-rose-950/60 text-rose-800 dark:text-rose-300">
                                    Stok Kosong (0): <b>{zeroCount}</b>
                                </span>
                            </div>

                            {view === 'stok' && (
                                <button
                                    type="button"
                                    onClick={() => setStockTab('intelligence')}
                                    className="inline-flex items-center gap-1.5 rounded-xl bg-amber-400 hover:bg-amber-300 text-slate-950 px-3.5 py-2 text-xs font-extrabold shadow-xs transition"
                                >
                                    <Sparkles className="h-3.5 w-3.5" />
                                    Smart Restock (DOI) &amp; Dead-Stock →
                                </button>
                            )}

                            {view === 'stok-opname' && (
                                <div className="flex flex-wrap items-center gap-2">
                                    <button
                                        type="button"
                                        onClick={() => {
                                            setFeedback(null);
                                            setShowImport(true);
                                        }}
                                        className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white px-4 py-2 text-xs font-bold shadow-xs"
                                    >
                                        <Upload className="h-4 w-4" />
                                        Import Excel / XML
                                    </button>
                                    <button
                                        type="button"
                                        onClick={() => {
                                            setFeedback(null);
                                            setOpnCabang(rows[0]?.kode_cabang || 'PMR-007');
                                            setOpnKodeProduk('');
                                            setOpnNamaProduk('');
                                            setOpnQtySistem(0);
                                            setOpnQtyBaru('0');
                                            setOpnKeterangan('');
                                            setShowOpnameModal(true);
                                        }}
                                        className="inline-flex items-center gap-1.5 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white px-4 py-2 text-xs font-bold shadow-xs"
                                    >
                                        <ClipboardCheck className="h-4 w-4" />
                                        Input Stok Opname Manual
                                    </button>
                                </div>
                            )}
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
                    </div>
                }
                onPrint={(picked) =>
                    setPrintDocs([
                        {
                            id: 'laporan-stok',
                            title,
                            columns: [
                                { key: 'cabang', label: 'Cabang' },
                                { key: 'kode', label: 'Kode' },
                                { key: 'nama', label: 'Nama Produk' },
                                { key: 'fisik', label: 'Fisik', align: 'right' },
                                { key: 'tersedia', label: 'Tersedia', align: 'right' },
                                { key: 'harga', label: 'Harga', align: 'right' },
                            ],
                            rows: picked.map((x) => ({
                                cabang: x.kode_cabang,
                                kode: x.kode_produk,
                                nama: x.nama_produk,
                                fisik: x.qty_fisik,
                                tersedia: x.qty_available,
                                harga: formatCurrency(x.harga),
                            })),
                        },
                    ])
                }
            />

            {showOpnameModal && (
                <div className="fixed inset-0 z-50 bg-slate-950/70 backdrop-blur-xs flex items-center justify-center p-4">
                    <div className="w-full max-w-md rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-2xl overflow-hidden">
                        <div className="px-5 py-3.5 bg-slate-900 text-white flex items-center justify-between">
                            <span className="font-bold text-sm flex items-center gap-2">
                                <ClipboardCheck className="h-4 w-4 text-indigo-400" />
                                Penyesuaian Stok Opname
                            </span>
                            <button type="button" onClick={() => setShowOpnameModal(false)} className="p-1 rounded hover:bg-slate-800">
                                <X className="h-4 w-4" />
                            </button>
                        </div>
                        <div className="p-5 space-y-3.5 text-xs">
                            <div>
                                <label className="font-semibold text-slate-600 dark:text-slate-300">Cabang / Lokasi *</label>
                                <input
                                    value={opnCabang}
                                    onChange={(e) => setOpnCabang(e.target.value)}
                                    className="mt-1 w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 font-mono"
                                />
                            </div>
                            <div>
                                <label className="font-semibold text-slate-600 dark:text-slate-300">Produk *</label>
                                {opnNamaProduk ? (
                                    <div className="mt-1 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-3 py-2">
                                        <div className="font-bold text-slate-900 dark:text-white">{opnNamaProduk}</div>
                                        <div className="text-[10px] font-mono text-slate-400">{opnKodeProduk}</div>
                                    </div>
                                ) : (
                                    <select
                                        value={opnKodeProduk}
                                        onChange={(e) => {
                                            const code = e.target.value;
                                            setOpnKodeProduk(code);
                                            const found = rows.find((r) => r.kode_produk === code);
                                            if (found) {
                                                setOpnQtySistem(found.qty_fisik);
                                                setOpnQtyBaru(String(found.qty_fisik));
                                            }
                                        }}
                                        className="mt-1 w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2"
                                    >
                                        <option value="">-- Pilih Produk --</option>
                                        {productOptions.map((p) => (
                                            <option key={p.kode_produk} value={p.kode_produk}>
                                                {p.kode_produk} — {p.nama_produk}
                                            </option>
                                        ))}
                                    </select>
                                )}
                            </div>

                            <div className="grid grid-cols-3 gap-2 tabular-nums">
                                <div className="rounded-xl bg-slate-50 dark:bg-slate-800 p-2.5 text-center border border-slate-200 dark:border-slate-700">
                                    <div className="text-[10px] text-slate-400">Qty Sistem</div>
                                    <div className="text-base font-extrabold">{opnQtySistem}</div>
                                </div>
                                <div className="rounded-xl bg-indigo-50 dark:bg-indigo-950/40 p-2 text-center border border-indigo-200 dark:border-indigo-800">
                                    <div className="text-[10px] text-indigo-600 dark:text-indigo-300">Qty Fisik Baru</div>
                                    <input
                                        type="number"
                                        min={0}
                                        value={opnQtyBaru}
                                        onChange={(e) => setOpnQtyBaru(e.target.value)}
                                        className="w-full bg-transparent text-center text-base font-extrabold focus:outline-none"
                                    />
                                </div>
                                <div className="rounded-xl bg-slate-50 dark:bg-slate-800 p-2.5 text-center border border-slate-200 dark:border-slate-700">
                                    <div className="text-[10px] text-slate-400">Selisih</div>
                                    <div
                                        className={`text-base font-extrabold ${opnVariance === 0
                                                ? 'text-slate-600'
                                                : opnVariance > 0
                                                    ? 'text-emerald-600 dark:text-emerald-400'
                                                    : 'text-rose-600 dark:text-rose-400'
                                            }`}
                                    >
                                        {opnVariance > 0 ? `+${opnVariance}` : opnVariance}
                                    </div>
                                </div>
                            </div>

                            <div>
                                <label className="font-semibold text-slate-600 dark:text-slate-300">Catatan Audit Opname</label>
                                <input
                                    value={opnKeterangan}
                                    onChange={(e) => setOpnKeterangan(e.target.value)}
                                    placeholder="Contoh: Hasil hitung fisik rak display akhir bulan"
                                    className="mt-1 w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2"
                                />
                            </div>
                        </div>
                        <div className="px-5 py-3.5 border-t border-slate-200 dark:border-slate-800 flex justify-end gap-2">
                            <button
                                type="button"
                                onClick={() => setShowOpnameModal(false)}
                                className="rounded-xl border border-slate-300 dark:border-slate-700 px-4 py-2 text-xs font-semibold"
                            >
                                Batal
                            </button>
                            <button
                                type="button"
                                disabled={opnSubmitting || !opnKodeProduk}
                                onClick={() => void handleSubmitOpname()}
                                className="rounded-xl bg-indigo-600 hover:bg-indigo-700 disabled:opacity-50 text-white px-5 py-2 text-xs font-bold"
                            >
                                {opnSubmitting ? 'Menyimpan...' : 'Simpan Opname & Log Mutasi'}
                            </button>
                        </div>
                    </div>
                </div>
            )}

            {showImport && (
                <Suspense fallback={null}>
                    <InventoryImportModal
                        open={true}
                        target="stok-opname"
                        products={productOptions}
                        stockRows={rows}
                        defaultCabang={rows[0]?.kode_cabang || 'PMR-007'}
                        applying={importApplying}
                        onClose={() => setShowImport(false)}
                        onConfirm={handleConfirmImport}
                    />
                </Suspense>
            )}

            {printDocs && (
                <Suspense fallback={null}>
                    <PrintDocumentViewer open={true} documents={printDocs} onClose={() => setPrintDocs(null)} />
                </Suspense>
            )}
        </>
    );
}