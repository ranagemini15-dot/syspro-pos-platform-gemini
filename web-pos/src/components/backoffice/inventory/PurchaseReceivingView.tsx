import { lazy, Suspense, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useNavigate } from 'react-router-dom';
import { ArrowRight, PackagePlus, Plus, Printer, Trash2, Upload, X } from 'lucide-react';
import { backofficeApi, type PembelianRow } from '../../../lib/backofficeApi';
import { APIError } from '../../../lib/api';
import { formatCurrency } from '../../../lib/format';
import type { DataGridColumn } from '../../../hooks/useDataGrid';
import { FormTemplateMasterDetailListNoDetail } from '../../templates/FormTemplateMasterDetailListNoDetail';
import type { ImportedInventoryRow, InventoryImportParseResult } from '../../../lib/inventoryImportUtils';
import { useAuthStore } from '../../../store/authStore';
import { useBrandingStore } from '../../../store/brandingStore';
import { useDocumentPrintStudio } from '../../../hooks/useDocumentPrintStudio';
import { buildPurchaseReceivingPrintableDoc } from '../../../lib/qaPrintDocs';

const InventoryImportModal = lazy(() =>
    import('../../common/InventoryImportModal').then((m) => ({ default: m.InventoryImportModal })),
);

interface PurchaseDraftItem {
    kode_produk: string;
    nama_produk: string;
    qty: number;
    harga_beli: number;
    satuan?: string;
    kode_isbn?: string;
    kode_barcode?: string;
}

export function PurchaseReceivingView() {
    const navigate = useNavigate();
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

    const [showPurchaseModal, setShowPurchaseModal] = useState(false);
    const [poNoFaktur, setPoNoFaktur] = useState('');
    const [poCabang, setPoCabang] = useState('OUT01');
    const [poStatus, setPoStatus] = useState('LUNAS');
    const [poKeterangan, setPoKeterangan] = useState('');
    const [poItems, setPoItems] = useState<PurchaseDraftItem[]>([]);
    const [poPickCode, setPoPickCode] = useState('');
    const [poPickQty, setPoPickQty] = useState(10);
    const [poPickHarga, setPoPickHarga] = useState(0);
    const [poSubmitting, setPoSubmitting] = useState(false);

    const purchaseQ = useQuery({
        queryKey: ['bo-purchases'],
        queryFn: backofficeApi.listPurchases,
    });

    const productsQ = useQuery({
        queryKey: ['bo-products-picker'],
        queryFn: () => backofficeApi.listProducts({ status_aktif: 'Y', limit: 200 }),
        enabled: showPurchaseModal || showImport,
        staleTime: 60_000,
    });

    const productOptions = productsQ.data?.items ?? [];

    const handleSubmitPurchase = async () => {
        if (!poCabang.trim() || poItems.length === 0) {
            setFeedback({ type: 'err', text: 'Kode Cabang dan minimal 1 item pembelian wajib diisi.' });
            return;
        }
        setPoSubmitting(true);
        setFeedback(null);
        try {
            const created = await backofficeApi.createPurchase({
                no_faktur_beli: poNoFaktur.trim() || undefined,
                kode_cabang: poCabang.trim(),
                status: poStatus,
                keterangan: poKeterangan.trim(),
                items: poItems.map((i) => ({
                    kode_produk: i.kode_produk,
                    qty: i.qty,
                    harga_beli: i.harga_beli,
                    nama_produk: i.nama_produk,
                    satuan: i.satuan,
                    kode_isbn: i.kode_isbn,
                    kode_barcode: i.kode_barcode,
                    harga_jual: i.harga_beli,
                })),
            });
            setFeedback({
                type: 'ok',
                text: `Pembelian ${created.no_faktur_beli} (${created.total_item} pcs) berhasil disimpan & menambah stok cabang ${created.kode_cabang}.`,
            });
            setShowPurchaseModal(false);
            setPoNoFaktur('');
            setPoKeterangan('');
            setPoItems([]);
            void purchaseQ.refetch();
            void queryClient.invalidateQueries({ queryKey: ['bo-stock-report'] });
            void queryClient.invalidateQueries({ queryKey: ['bo-stock-history'] });
            void queryClient.invalidateQueries({ queryKey: ['bo-stock-intelligence'] });
            void queryClient.invalidateQueries({ queryKey: ['bo-products'] });
            void queryClient.invalidateQueries({ queryKey: ['bo-products-picker'] });
        } catch (err) {
            setFeedback({ type: 'err', text: err instanceof APIError ? err.message : 'Gagal menyimpan transaksi pembelian.' });
        } finally {
            setPoSubmitting(false);
        }
    };

    const handleConfirmImport = async (parsed: InventoryImportParseResult, validRows: ImportedInventoryRow[]) => {
        if (parsed.header.no_faktur) setPoNoFaktur(parsed.header.no_faktur);
        if (parsed.header.kode_cabang) setPoCabang(parsed.header.kode_cabang);
        if (parsed.header.status === 'LUNAS' || parsed.header.status === 'HUTANG') {
            setPoStatus(parsed.header.status);
        }
        if (parsed.header.keterangan) setPoKeterangan(parsed.header.keterangan);

        setPoItems((prev) => [
            ...prev,
            ...validRows.map((r) => ({
                kode_produk: r.kode_produk,
                nama_produk: r.nama_produk,
                qty: r.qty,
                harga_beli: r.harga_beli,
                satuan: r.satuan,
                kode_isbn: r.kode_isbn,
                kode_barcode: r.kode_barcode,
            })),
        ]);
        setShowImport(false);
        setShowPurchaseModal(true);
        setFeedback({
            type: 'ok',
            text: `${validRows.length} item pembelian dimuat dari ${parsed.fileName} (${parsed.fileType}). Periksa detail lalu klik Simpan & Tambah Stok.`,
        });
    };

    const rows = purchaseQ.data?.items ?? [];
    const cols: DataGridColumn<PembelianRow>[] = [
        {
            key: 'no_faktur_beli',
            header: 'No. Faktur Beli',
            render: (r) => <span className="font-mono font-bold">{r.no_faktur_beli}</span>,
        },
        { key: 'tanggal', header: 'Tanggal' },
        { key: 'kode_cabang', header: 'Cabang' },
        { key: 'total_item', header: 'Total Item', align: 'right' },
        { key: 'total_harga', header: 'Total Harga', isMoney: true, align: 'right' },
        { key: 'status', header: 'Status', align: 'center' },
        { key: 'user_entry', header: 'User' },
        {
            key: '_print',
            header: 'Cetak',
            align: 'center',
            sortable: false,
            filterable: false,
            render: (r) => (
                <button
                    type="button"
                    onClick={(e) => {
                        e.stopPropagation();
                        openPrintStudio(
                            buildPurchaseReceivingPrintableDoc([r], { org, branding, actorName }),
                            { defaultPaper: 'A4_PORTRAIT' },
                        );
                    }}
                    title="Cetak Bukti Penerimaan Pembelian Resmi (Kop Surat + TTD)"
                    className="inline-flex items-center gap-1 rounded-lg bg-indigo-50 dark:bg-indigo-950/60 hover:bg-indigo-100 dark:hover:bg-indigo-900 px-2 py-1 text-[11px] font-bold text-indigo-700 dark:text-indigo-300"
                >
                    <Printer className="h-3 w-3" /> Cetak
                </button>
            ),
        },
    ];

    return (
        <>
            <FormTemplateMasterDetailListNoDetail
                title="Pembelian / Penerimaan Stok Masuk"
                subtitle="Catat penerimaan barang masuk ke public.t_pembelian (manual atau import Excel/XML) sekaligus menambah stok cabang & kartu stok."
                rows={rows}
                columns={cols}
                getRowId={(r) => r.no_faktur_beli}
                loading={purchaseQ.isLoading}
                onRefresh={() => void purchaseQ.refetch()}
                onPrint={(picked) =>
                    openPrintStudio(
                        buildPurchaseReceivingPrintableDoc(picked, { org, branding, actorName }),
                        { defaultPaper: picked.length === 1 ? 'A4_PORTRAIT' : 'A4_LANDSCAPE' },
                    )
                }
                filterSlot={
                    <div className="space-y-2">
                        <div className="rounded-xl border border-indigo-200 dark:border-indigo-900/60 bg-indigo-50/70 dark:bg-indigo-950/30 px-4 py-2.5 flex flex-wrap items-center justify-between gap-2 text-xs">
                            <div className="text-indigo-900 dark:text-indigo-200">
                                <span className="font-bold">Ingin alur SCM lengkap?</span> Gunakan{' '}
                                <span className="font-semibold">GRN Multi-Sumber</span> untuk penerimaan dari{' '}
                                <em>Inventory Request, Drop Internal Group, Support Pameran, PO</em> lengkap dengan Import Excel/XML &amp; Cetak Bukti GRN.
                            </div>
                            <button
                                type="button"
                                onClick={() => navigate('/backoffice/scm?tab=grn')}
                                className="inline-flex items-center gap-1 rounded-lg bg-indigo-600 px-3 py-1.5 text-[11px] font-bold text-white hover:bg-indigo-700 shrink-0"
                            >
                                Buka SCM GRN <ArrowRight className="h-3.5 w-3.5" />
                            </button>
                        </div>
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
                                    setShowPurchaseModal(true);
                                }}
                                className="inline-flex items-center gap-1.5 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white px-4 py-2 text-xs font-bold shadow-xs"
                            >
                                <PackagePlus className="h-4 w-4" />
                                Catat Pembelian / Stok Masuk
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

            {showPurchaseModal && (
                <div className="fixed inset-0 z-50 bg-slate-950/70 backdrop-blur-xs flex items-center justify-center p-4">
                    <div className="w-full max-w-2xl rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-2xl overflow-hidden flex flex-col max-h-[90vh]">
                        <div className="px-5 py-3.5 bg-slate-900 text-white flex items-center justify-between">
                            <span className="font-bold text-sm flex items-center gap-2">
                                <PackagePlus className="h-4 w-4 text-emerald-400" />
                                Catat Pembelian / Stok Masuk Baru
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
                                    onClick={() => setShowPurchaseModal(false)}
                                    className="p-1 rounded hover:bg-slate-800"
                                >
                                    <X className="h-4 w-4" />
                                </button>
                            </div>
                        </div>
                        <div className="p-5 overflow-y-auto space-y-4 text-xs">
                            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                                <div>
                                    <label className="font-semibold text-slate-600 dark:text-slate-300">No. Faktur (Opsional)</label>
                                    <input
                                        value={poNoFaktur}
                                        onChange={(e) => setPoNoFaktur(e.target.value)}
                                        placeholder="Auto PO-YYMMDD-XXXX"
                                        className="mt-1 w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 font-mono"
                                    />
                                </div>
                                <div>
                                    <label className="font-semibold text-slate-600 dark:text-slate-300">Kode Cabang Tujuan *</label>
                                    <input
                                        value={poCabang}
                                        onChange={(e) => setPoCabang(e.target.value)}
                                        placeholder="OUT01 / PMR-007"
                                        className="mt-1 w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 font-mono"
                                    />
                                </div>
                                <div>
                                    <label className="font-semibold text-slate-600 dark:text-slate-300">Status</label>
                                    <select
                                        value={poStatus}
                                        onChange={(e) => setPoStatus(e.target.value)}
                                        className="mt-1 w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2"
                                    >
                                        <option value="LUNAS">LUNAS</option>
                                        <option value="HUTANG">HUTANG</option>
                                    </select>
                                </div>
                            </div>

                            <div>
                                <label className="font-semibold text-slate-600 dark:text-slate-300">Keterangan / Supplier</label>
                                <input
                                    value={poKeterangan}
                                    onChange={(e) => setPoKeterangan(e.target.value)}
                                    placeholder="Contoh: Restock gudang pusat batch November"
                                    className="mt-1 w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2"
                                />
                            </div>

                            <div className="rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/50 p-3 space-y-2">
                                <div className="font-bold text-slate-700 dark:text-slate-200">Tambah Item Barang Masuk</div>
                                <div className="grid grid-cols-1 sm:grid-cols-12 gap-2">
                                    <select
                                        value={poPickCode}
                                        onChange={(e) => {
                                            const code = e.target.value;
                                            setPoPickCode(code);
                                            const found = productOptions.find((p) => p.kode_produk === code);
                                            if (found) setPoPickHarga(found.hpp || Math.round(found.harga * 0.6));
                                        }}
                                        className="sm:col-span-6 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-2.5 py-2"
                                    >
                                        <option value="">-- Pilih Produk --</option>
                                        {productOptions.map((p) => (
                                            <option key={p.kode_produk} value={p.kode_produk}>
                                                {p.kode_produk} — {p.nama_produk}
                                            </option>
                                        ))}
                                    </select>
                                    <input
                                        type="number"
                                        min={1}
                                        value={poPickQty}
                                        onChange={(e) => setPoPickQty(Math.max(1, Number(e.target.value) || 1))}
                                        placeholder="Qty"
                                        className="sm:col-span-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-2.5 py-2 text-right tabular-nums"
                                    />
                                    <input
                                        type="number"
                                        min={0}
                                        value={poPickHarga}
                                        onChange={(e) => setPoPickHarga(Math.max(0, Number(e.target.value) || 0))}
                                        placeholder="Harga Beli"
                                        className="sm:col-span-3 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-2.5 py-2 text-right tabular-nums"
                                    />
                                    <button
                                        type="button"
                                        onClick={() => {
                                            if (!poPickCode) return;
                                            const found = productOptions.find((p) => p.kode_produk === poPickCode);
                                            setPoItems((prev) => [
                                                ...prev,
                                                {
                                                    kode_produk: poPickCode,
                                                    nama_produk: found?.nama_produk || poPickCode,
                                                    qty: poPickQty,
                                                    harga_beli: poPickHarga,
                                                    satuan: found?.satuan ?? undefined,
                                                    kode_isbn: found?.kode_isbn ?? undefined,
                                                    kode_barcode: found?.kode_barcode ?? undefined,
                                                },
                                            ]);
                                            setPoPickCode('');
                                        }}
                                        className="sm:col-span-1 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white flex items-center justify-center py-2"
                                    >
                                        <Plus className="h-4 w-4" />
                                    </button>
                                </div>
                            </div>

                            {poItems.length > 0 && (
                                <div className="space-y-1.5">
                                    <div className="flex items-center justify-between text-[11px] text-slate-500">
                                        <span>
                                            Daftar item siap masuk: <b>{poItems.length}</b> baris (
                                            <b>{poItems.reduce((s, i) => s + i.qty, 0)}</b> pcs)
                                        </span>
                                        <button
                                            type="button"
                                            onClick={() => setPoItems([])}
                                            className="text-rose-600 hover:underline font-semibold"
                                        >
                                            Kosongkan Semua
                                        </button>
                                    </div>
                                    <div className="rounded-xl border border-slate-200 dark:border-slate-700 overflow-hidden max-h-60 overflow-y-auto">
                                        <table className="w-full text-xs tabular-nums">
                                            <thead className="bg-slate-100 dark:bg-slate-800 text-[11px] sticky top-0">
                                                <tr>
                                                    <th className="py-2 px-3 text-left">Produk</th>
                                                    <th className="py-2 px-3 text-right w-24">Qty</th>
                                                    <th className="py-2 px-3 text-right w-32">Harga Beli</th>
                                                    <th className="py-2 px-3 text-right">Subtotal</th>
                                                    <th className="py-2 px-2 w-8"></th>
                                                </tr>
                                            </thead>
                                            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                                                {poItems.map((it, idx) => (
                                                    <tr key={`${it.kode_produk}-${idx}`}>
                                                        <td className="py-2 px-3">
                                                            <div className="font-medium">{it.nama_produk}</div>
                                                            <div className="text-[10px] font-mono text-slate-400">
                                                                {it.kode_produk}
                                                                {it.satuan ? ` · ${it.satuan}` : ''}
                                                                {it.kode_isbn ? ` · ISBN ${it.kode_isbn}` : ''}
                                                            </div>
                                                        </td>
                                                        <td className="py-2 px-3 text-right">
                                                            <input
                                                                type="number"
                                                                min={1}
                                                                value={it.qty}
                                                                onChange={(e) => {
                                                                    const v = Math.max(1, Number(e.target.value) || 1);
                                                                    setPoItems((prev) => prev.map((x, i) => (i === idx ? { ...x, qty: v } : x)));
                                                                }}
                                                                className="w-20 rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-2 py-1 text-right font-bold"
                                                            />
                                                        </td>
                                                        <td className="py-2 px-3 text-right">
                                                            <input
                                                                type="number"
                                                                min={0}
                                                                value={it.harga_beli}
                                                                onChange={(e) => {
                                                                    const v = Math.max(0, Number(e.target.value) || 0);
                                                                    setPoItems((prev) => prev.map((x, i) => (i === idx ? { ...x, harga_beli: v } : x)));
                                                                }}
                                                                className="w-28 rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-2 py-1 text-right"
                                                            />
                                                        </td>
                                                        <td className="py-2 px-3 text-right font-bold">
                                                            {formatCurrency(it.qty * it.harga_beli)}
                                                        </td>
                                                        <td className="py-2 px-2 text-right">
                                                            <button
                                                                type="button"
                                                                onClick={() => setPoItems((prev) => prev.filter((_, i) => i !== idx))}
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
                                </div>
                            )}
                        </div>
                        <div className="px-5 py-3.5 border-t border-slate-200 dark:border-slate-800 flex items-center justify-between">
                            <div className="text-xs font-bold text-slate-700 dark:text-slate-200 tabular-nums">
                                Total: {formatCurrency(poItems.reduce((s, i) => s + i.qty * i.harga_beli, 0))}
                            </div>
                            <div className="flex gap-2">
                                <button
                                    type="button"
                                    onClick={() => setShowPurchaseModal(false)}
                                    className="rounded-xl border border-slate-300 dark:border-slate-700 px-4 py-2 text-xs font-semibold"
                                >
                                    Batal
                                </button>
                                <button
                                    type="button"
                                    disabled={poSubmitting || poItems.length === 0}
                                    onClick={() => void handleSubmitPurchase()}
                                    className="rounded-xl bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 text-white px-5 py-2 text-xs font-bold"
                                >
                                    {poSubmitting ? 'Menyimpan...' : 'Simpan & Tambah Stok'}
                                </button>
                            </div>
                        </div>
                    </div>
                </div>
            )}

            {showImport && (
                <Suspense fallback={null}>
                    <InventoryImportModal
                        open={true}
                        target="pembelian"
                        products={productOptions}
                        stockRows={[]}
                        defaultCabang={poCabang}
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