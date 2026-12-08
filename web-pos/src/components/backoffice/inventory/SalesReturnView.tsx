import { lazy, Suspense, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Eye, Printer, RotateCcw, Search, Trash2, Upload, X } from 'lucide-react';
import { backofficeApi, type ReturRow, type ReturnDetailRow } from '../../../lib/backofficeApi';
import { APIError } from '../../../lib/api';
import type { DataGridColumn } from '../../../hooks/useDataGrid';
import { FormTemplateMasterDetailListNoDetail } from '../../templates/FormTemplateMasterDetailListNoDetail';
import type { ImportedInventoryRow, InventoryImportParseResult } from '../../../lib/inventoryImportUtils';
import { useAuthStore } from '../../../store/authStore';
import { useBrandingStore } from '../../../store/brandingStore';
import { useDocumentPrintStudio } from '../../../hooks/useDocumentPrintStudio';
import { buildSalesReturnPrintableDoc, buildSalesReturnRecapPrintableDoc } from '../../../lib/qaPrintDocs';

const InventoryImportModal = lazy(() =>
    import('../../common/InventoryImportModal').then((m) => ({ default: m.InventoryImportModal })),
);

export function SalesReturnView() {
    const queryClient = useQueryClient();
    const branding = useBrandingStore((s) => s.branding);
    const actorName = useAuthStore((s) => s.user?.user_name || '');
    const { openPrintStudio, PrintStudioPortal } = useDocumentPrintStudio();
    const [feedback, setFeedback] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

    const { data: org } = useQuery({
        queryKey: ['bo-org-hierarchy'],
        queryFn: backofficeApi.orgHierarchy,
        staleTime: 60_000,
    });
    const [showImport, setShowImport] = useState(false);

    const [showCreateReturn, setShowCreateReturn] = useState(false);
    const [retInvoiceNo, setRetInvoiceNo] = useState('');
    const [retKodePameran, setRetKodePameran] = useState('PMR-007');
    const [retRemark, setRetRemark] = useState('');
    const [retItems, setRetItems] = useState<Array<{ kode_produk: string; nama_produk: string; jumlah: number }>>([]);
    const [retManualCode, setRetManualCode] = useState('');
    const [retManualQty, setRetManualQty] = useState(1);
    const [retLoadingInvoice, setRetLoadingInvoice] = useState(false);
    const [retSubmitting, setRetSubmitting] = useState(false);

    const [detailReturnNomor, setDetailReturnNomor] = useState<string | null>(null);
    const [detailReturnItems, setDetailReturnItems] = useState<ReturnDetailRow[]>([]);
    const [detailLoading, setDetailLoading] = useState(false);

    const returnQ = useQuery({
        queryKey: ['bo-returns'],
        queryFn: backofficeApi.listReturns,
    });

    const productsQ = useQuery({
        queryKey: ['bo-products-picker'],
        queryFn: () => backofficeApi.listProducts({ status_aktif: 'Y', limit: 200 }),
        enabled: showCreateReturn || showImport,
        staleTime: 60_000,
    });

    const productOptions = productsQ.data?.items ?? [];

    const handleLoadInvoiceForReturn = async () => {
        const code = retInvoiceNo.trim();
        if (!code) return;
        setRetLoadingInvoice(true);
        setFeedback(null);
        try {
            const res = await backofficeApi.getPenjualanDetails(code);
            if ((res.items ?? []).length === 0) {
                setFeedback({ type: 'err', text: `Detail faktur "${code}" tidak ditemukan.` });
            } else {
                setRetItems(
                    res.items.map((it) => ({
                        kode_produk: it.kode_produk,
                        nama_produk: it.nama_produk || it.kode_produk,
                        jumlah: it.jumlah,
                    })),
                );
            }
        } catch (err) {
            setFeedback({ type: 'err', text: err instanceof APIError ? err.message : 'Gagal memuat item faktur.' });
        } finally {
            setRetLoadingInvoice(false);
        }
    };

    const handleSubmitReturn = async () => {
        const valid = retItems.filter((i) => i.kode_produk.trim() && i.jumlah > 0);
        if (valid.length === 0) {
            setFeedback({ type: 'err', text: 'Tambahkan minimal 1 produk yang diretur.' });
            return;
        }
        setRetSubmitting(true);
        setFeedback(null);
        try {
            const created = await backofficeApi.createReturn({
                kode_pameran: retKodePameran.trim() || 'STORE',
                kode_penjualan: retInvoiceNo.trim(),
                remark: retRemark.trim(),
                items: valid.map((i) => ({ kode_produk: i.kode_produk, jumlah: i.jumlah })),
            });
            setFeedback({
                type: 'ok',
                text: `Retur ${created.nomor_retur} berhasil disimpan. Stok telah dikembalikan & tercatat di History Stok.`,
            });
            setShowCreateReturn(false);
            setRetInvoiceNo('');
            setRetRemark('');
            setRetItems([]);
            void returnQ.refetch();
            void queryClient.invalidateQueries({ queryKey: ['bo-stock-report'] });
            void queryClient.invalidateQueries({ queryKey: ['bo-stock-history'] });
            void queryClient.invalidateQueries({ queryKey: ['bo-stock-intelligence'] });
        } catch (err) {
            setFeedback({ type: 'err', text: err instanceof APIError ? err.message : 'Gagal menyimpan dokumen retur.' });
        } finally {
            setRetSubmitting(false);
        }
    };

    const handleOpenReturnDetail = async (nomor: string) => {
        setDetailReturnNomor(nomor);
        setDetailLoading(true);
        try {
            const res = await backofficeApi.getReturnDetails(nomor);
            setDetailReturnItems(res.items ?? []);
        } catch {
            setDetailReturnItems([]);
        } finally {
            setDetailLoading(false);
        }
    };

    const handlePrintSingleReturn = async (ret: ReturRow) => {
        try {
            const res = await backofficeApi.getReturnDetails(ret.nomor_retur);
            openPrintStudio(
                buildSalesReturnPrintableDoc(ret, res.items ?? [], { org, branding, actorName }),
                { defaultPaper: 'A4_PORTRAIT' },
            );
        } catch (err) {
            setFeedback({ type: 'err', text: err instanceof APIError ? err.message : 'Gagal memuat detail cetak retur.' });
        }
    };

    const handlePrintReturnSelection = async (picked: ReturRow[]) => {
        if (picked.length === 1) {
            await handlePrintSingleReturn(picked[0]);
            return;
        }
        if (picked.length > 1) {
            openPrintStudio(
                buildSalesReturnRecapPrintableDoc(picked, { org, branding, actorName }),
                { defaultPaper: 'A4_LANDSCAPE' },
            );
        }
    };

    const handleConfirmImport = async (parsed: InventoryImportParseResult, validRows: ImportedInventoryRow[]) => {
        if (parsed.header.kode_cabang) setRetKodePameran(parsed.header.kode_cabang);
        if (parsed.header.kode_penjualan) setRetInvoiceNo(parsed.header.kode_penjualan);
        if (parsed.header.keterangan) setRetRemark(parsed.header.keterangan);

        setRetItems((prev) => [
            ...prev,
            ...validRows.map((r) => ({
                kode_produk: r.kode_produk,
                nama_produk: r.nama_produk,
                jumlah: r.qty,
            })),
        ]);
        setShowImport(false);
        setShowCreateReturn(true);
        setFeedback({
            type: 'ok',
            text: `${validRows.length} item retur dimuat dari ${parsed.fileName} (${parsed.fileType}). Lengkapi alasan retur lalu klik Simpan.`,
        });
    };

    const rows = returnQ.data?.items ?? [];
    const cols: DataGridColumn<ReturRow>[] = [
        {
            key: 'nomor_retur',
            header: 'Nomor Retur',
            render: (r) => <span className="font-mono font-bold text-indigo-700 dark:text-indigo-400">{r.nomor_retur}</span>,
        },
        { key: 'tanggal', header: 'Tanggal' },
        { key: 'kode_pameran', header: 'Pameran / Cabang' },
        { key: 'remark', header: 'Alasan / Referensi Faktur' },
        { key: 'user_entry', header: 'User' },
        {
            key: '_detail',
            header: 'Detail',
            align: 'right',
            sortable: false,
            filterable: false,
            render: (r) => (
                <div className="inline-flex items-center gap-1">
                    <button
                        type="button"
                        onClick={(e) => {
                            e.stopPropagation();
                            void handleOpenReturnDetail(r.nomor_retur);
                        }}
                        className="inline-flex items-center gap-1 rounded-lg bg-slate-100 dark:bg-slate-800 hover:bg-indigo-100 dark:hover:bg-indigo-950 px-2.5 py-1 text-[11px] font-bold text-indigo-700 dark:text-indigo-300"
                    >
                        <Eye className="h-3 w-3" /> Item
                    </button>
                    <button
                        type="button"
                        onClick={(e) => {
                            e.stopPropagation();
                            void handlePrintSingleReturn(r);
                        }}
                        title="Cetak Bukti Retur Penjualan Resmi (Kop Surat + TTD)"
                        className="inline-flex items-center gap-1 rounded-lg bg-indigo-50 dark:bg-indigo-950/60 hover:bg-indigo-100 dark:hover:bg-indigo-900 px-2 py-1 text-[11px] font-bold text-indigo-700 dark:text-indigo-300"
                    >
                        <Printer className="h-3 w-3" /> Cetak
                    </button>
                </div>
            ),
        },
    ];

    return (
        <>
            <FormTemplateMasterDetailListNoDetail
                title="Retur Penjualan (frmReturPameran)"
                subtitle="Catat retur barang pelanggan (t_retur_master + t_retur_detail) manual atau via Excel/XML sekaligus mengembalikan stok."
                rows={rows}
                columns={cols}
                getRowId={(r) => r.nomor_retur}
                loading={returnQ.isLoading}
                onRefresh={() => void returnQ.refetch()}
                onPrint={(picked) => void handlePrintReturnSelection(picked)}
                onRowClick={(r) => void handleOpenReturnDetail(r.nomor_retur)}
                filterSlot={
                    <div className="space-y-2">
                        <div className="flex flex-wrap items-center justify-end gap-2">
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
                                    setShowCreateReturn(true);
                                }}
                                className="inline-flex items-center gap-1.5 rounded-xl bg-rose-600 hover:bg-rose-700 text-white px-4 py-2 text-xs font-bold shadow-xs"
                            >
                                <RotateCcw className="h-4 w-4" />
                                Buat Retur Penjualan
                            </button>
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
            />

            {showCreateReturn && (
                <div className="fixed inset-0 z-50 bg-slate-950/70 backdrop-blur-xs flex items-center justify-center p-4">
                    <div className="w-full max-w-2xl rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-2xl overflow-hidden flex flex-col max-h-[90vh]">
                        <div className="px-5 py-3.5 bg-slate-900 text-white flex items-center justify-between">
                            <span className="font-bold text-sm flex items-center gap-2">
                                <RotateCcw className="h-4 w-4 text-rose-400" />
                                Buat Dokumen Retur Penjualan
                            </span>
                            <div className="flex items-center gap-2">
                                <button
                                    type="button"
                                    onClick={() => setShowImport(true)}
                                    className="inline-flex items-center gap-1 rounded-lg bg-emerald-600 hover:bg-emerald-700 px-2.5 py-1 text-[11px] font-bold"
                                >
                                    <Upload className="h-3.5 w-3.5" />
                                    Import Excel/XML
                                </button>
                                <button
                                    type="button"
                                    onClick={() => setShowCreateReturn(false)}
                                    className="p-1 rounded hover:bg-slate-800"
                                >
                                    <X className="h-4 w-4" />
                                </button>
                            </div>
                        </div>
                        <div className="p-5 overflow-y-auto space-y-4 text-xs">
                            <div className="rounded-xl border border-indigo-200 dark:border-indigo-900 bg-indigo-50/60 dark:bg-indigo-950/30 p-3 space-y-2">
                                <label className="font-bold text-indigo-900 dark:text-indigo-200 block">
                                    Tarik Item dari Nomor Faktur Penjualan (Opsional)
                                </label>
                                <div className="flex gap-2">
                                    <input
                                        value={retInvoiceNo}
                                        onChange={(e) => setRetInvoiceNo(e.target.value)}
                                        placeholder="Contoh: PJL-26110001"
                                        className="flex-1 rounded-lg border border-indigo-300 dark:border-indigo-700 bg-white dark:bg-slate-900 px-3 py-2 font-mono"
                                    />
                                    <button
                                        type="button"
                                        disabled={retLoadingInvoice || !retInvoiceNo.trim()}
                                        onClick={() => void handleLoadInvoiceForReturn()}
                                        className="inline-flex items-center gap-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-700 disabled:opacity-50 text-white px-3.5 py-2 font-bold"
                                    >
                                        <Search className="h-3.5 w-3.5" />
                                        {retLoadingInvoice ? 'Memuat...' : 'Muat Item'}
                                    </button>
                                </div>
                            </div>

                            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                                <div>
                                    <label className="font-semibold text-slate-600 dark:text-slate-300">
                                        Lokasi / Pameran Pengembalian Stok
                                    </label>
                                    <input
                                        value={retKodePameran}
                                        onChange={(e) => setRetKodePameran(e.target.value)}
                                        placeholder="PMR-007 / OUT01"
                                        className="mt-1 w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 font-mono"
                                    />
                                </div>
                                <div>
                                    <label className="font-semibold text-slate-600 dark:text-slate-300">Alasan Retur *</label>
                                    <input
                                        value={retRemark}
                                        onChange={(e) => setRetRemark(e.target.value)}
                                        placeholder="Contoh: Salah cetak / Tukar ukuran / Rusak segel"
                                        className="mt-1 w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2"
                                    />
                                </div>
                            </div>

                            <div className="flex gap-2">
                                <select
                                    value={retManualCode}
                                    onChange={(e) => setRetManualCode(e.target.value)}
                                    className="flex-1 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-2.5 py-2"
                                >
                                    <option value="">-- Atau tambah produk retur manual --</option>
                                    {productOptions.map((p) => (
                                        <option key={p.kode_produk} value={p.kode_produk}>
                                            {p.kode_produk} — {p.nama_produk}
                                        </option>
                                    ))}
                                </select>
                                <input
                                    type="number"
                                    min={1}
                                    value={retManualQty}
                                    onChange={(e) => setRetManualQty(Math.max(1, Number(e.target.value) || 1))}
                                    className="w-20 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-2.5 py-2 text-right tabular-nums"
                                />
                                <button
                                    type="button"
                                    onClick={() => {
                                        if (!retManualCode) return;
                                        const found = productOptions.find((p) => p.kode_produk === retManualCode);
                                        setRetItems((prev) => [
                                            ...prev,
                                            {
                                                kode_produk: retManualCode,
                                                nama_produk: found?.nama_produk || retManualCode,
                                                jumlah: retManualQty,
                                            },
                                        ]);
                                        setRetManualCode('');
                                    }}
                                    className="rounded-lg bg-slate-900 dark:bg-indigo-600 text-white px-3 py-2 font-bold"
                                >
                                    + Tambah
                                </button>
                            </div>

                            {retItems.length > 0 && (
                                <div className="rounded-xl border border-slate-200 dark:border-slate-700 overflow-hidden">
                                    <table className="w-full text-xs tabular-nums">
                                        <thead className="bg-slate-100 dark:bg-slate-800 text-[11px]">
                                            <tr>
                                                <th className="py-2 px-3 text-left">Produk</th>
                                                <th className="py-2 px-3 text-right w-28">Qty Retur</th>
                                                <th className="py-2 px-2 w-10"></th>
                                            </tr>
                                        </thead>
                                        <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                                            {retItems.map((it, idx) => (
                                                <tr key={`${it.kode_produk}-${idx}`}>
                                                    <td className="py-2 px-3">
                                                        <div className="font-semibold">{it.nama_produk}</div>
                                                        <div className="text-[10px] font-mono text-slate-400">{it.kode_produk}</div>
                                                    </td>
                                                    <td className="py-2 px-3 text-right">
                                                        <input
                                                            type="number"
                                                            min={1}
                                                            value={it.jumlah}
                                                            onChange={(e) => {
                                                                const v = Math.max(1, Number(e.target.value) || 1);
                                                                setRetItems((prev) => prev.map((x, i) => (i === idx ? { ...x, jumlah: v } : x)));
                                                            }}
                                                            className="w-20 rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-2 py-1 text-right font-bold"
                                                        />
                                                    </td>
                                                    <td className="py-2 px-2 text-right">
                                                        <button
                                                            type="button"
                                                            onClick={() => setRetItems((prev) => prev.filter((_, i) => i !== idx))}
                                                            className="text-rose-500 hover:text-rose-700"
                                                        >
                                                            <Trash2 className="h-3.5 w-3.5" />
                                                        </button>
                                                    </td>
                                                </tr>
                                            ))}
                                        </tbody>
                                    </table>
                                </div>
                            )}
                        </div>
                        <div className="px-5 py-3.5 border-t border-slate-200 dark:border-slate-800 flex justify-end gap-2">
                            <button
                                type="button"
                                onClick={() => setShowCreateReturn(false)}
                                className="rounded-xl border border-slate-300 dark:border-slate-700 px-4 py-2 text-xs font-semibold"
                            >
                                Batal
                            </button>
                            <button
                                type="button"
                                disabled={retSubmitting || retItems.length === 0}
                                onClick={() => void handleSubmitReturn()}
                                className="rounded-xl bg-rose-600 hover:bg-rose-700 disabled:opacity-50 text-white px-5 py-2 text-xs font-bold"
                            >
                                {retSubmitting ? 'Menyimpan...' : 'Simpan Retur & Kembalikan Stok'}
                            </button>
                        </div>
                    </div>
                </div>
            )}

            {detailReturnNomor && (
                <div className="fixed inset-0 z-50 bg-slate-950/70 backdrop-blur-xs flex items-center justify-center p-4">
                    <div className="w-full max-w-lg rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-2xl overflow-hidden">
                        <div className="px-5 py-3.5 bg-slate-900 text-white flex items-center justify-between">
                            <span className="font-bold text-sm font-mono">Detail Retur: {detailReturnNomor}</span>
                            <div className="flex items-center gap-2">
                                <button
                                    type="button"
                                    onClick={() => {
                                        const found = rows.find((x) => x.nomor_retur === detailReturnNomor);
                                        if (found) {
                                            openPrintStudio(
                                                buildSalesReturnPrintableDoc(found, detailReturnItems, { org, branding, actorName }),
                                                { defaultPaper: 'A4_PORTRAIT' },
                                            );
                                        }
                                    }}
                                    className="inline-flex items-center gap-1 rounded-lg bg-indigo-600 hover:bg-indigo-500 px-2.5 py-1 text-[11px] font-bold"
                                >
                                    <Printer className="h-3.5 w-3.5" /> Cetak Bukti Retur
                                </button>
                                <button
                                    type="button"
                                    onClick={() => setDetailReturnNomor(null)}
                                    className="p-1 rounded hover:bg-slate-800"
                                >
                                    <X className="h-4 w-4" />
                                </button>
                            </div>
                        </div>
                        <div className="p-4 max-h-80 overflow-y-auto">
                            {detailLoading ? (
                                <div className="py-8 text-center text-xs text-slate-400">Memuat item retur...</div>
                            ) : detailReturnItems.length === 0 ? (
                                <div className="py-8 text-center text-xs text-slate-400">Tidak ada baris detail retur.</div>
                            ) : (
                                <table className="w-full text-xs tabular-nums">
                                    <thead className="border-b border-slate-200 dark:border-slate-800 text-slate-500">
                                        <tr>
                                            <th className="py-2 text-left">Produk</th>
                                            <th className="py-2 text-right">Qty Retur</th>
                                        </tr>
                                    </thead>
                                    <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                                        {detailReturnItems.map((it) => (
                                            <tr key={`${it.seq}-${it.kode_produk}`}>
                                                <td className="py-2">
                                                    <div className="font-semibold">{it.nama_produk}</div>
                                                    <div className="text-[10px] font-mono text-slate-400">{it.kode_produk}</div>
                                                </td>
                                                <td className="py-2 text-right font-bold text-emerald-600 dark:text-emerald-400">
                                                    +{it.jumlah} pcs
                                                </td>
                                            </tr>
                                        ))}
                                    </tbody>
                                </table>
                            )}
                        </div>
                    </div>
                </div>
            )}

            {showImport && (
                <Suspense fallback={null}>
                    <InventoryImportModal
                        open={true}
                        target="retur"
                        products={productOptions}
                        stockRows={[]}
                        defaultCabang={retKodePameran}
                        applying={false}
                        onClose={() => setShowImport(false)}
                        onConfirm={handleConfirmImport}
                    />
                </Suspense>
            )}
            {PrintStudioPortal}
        </>
    );
}