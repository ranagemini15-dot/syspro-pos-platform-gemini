import { useRef, useState } from 'react';
import {
    AlertTriangle,
    CheckCircle2,
    Download,
    FileCode2,
    FileSpreadsheet,
    Upload,
    X,
} from 'lucide-react';
import type { Product } from '../../types/pos';
import type { StockLocationRow } from '../../lib/backofficeApi';
import { formatCurrency } from '../../lib/format';
import {
    downloadImportTemplateExcel,
    downloadImportTemplateXml,
    parseInventoryImportFile,
    type ImportedInventoryRow,
    type InventoryImportParseResult,
    type InventoryImportTarget,
} from '../../lib/inventoryImportUtils';

interface InventoryImportModalProps {
    open: boolean;
    target: InventoryImportTarget;
    products: Product[];
    stockRows?: StockLocationRow[];
    defaultCabang?: string;
    applying?: boolean;
    onClose: () => void;
    onConfirm: (result: InventoryImportParseResult, validRows: ImportedInventoryRow[]) => Promise<void> | void;
}

const TITLE_MAP: Record<InventoryImportTarget, { title: string; actionLabel: string; hint: string }> = {
    pembelian: {
        title: 'Import Pembelian / Stok Masuk (Excel / XML)',
        actionLabel: 'Masukkan ke Daftar Item Pembelian',
        hint: 'Kolom/Tag: kode_produk (atau kode_barcode), qty, harga_beli. Header XML opsional: no_faktur, kode_cabang, keterangan.',
    },
    'stok-opname': {
        title: 'Import Batch Stok Opname (Excel / XML)',
        actionLabel: 'Proses & Simpan Stok Opname',
        hint: 'Kolom/Tag: kode_cabang, kode_produk (atau kode_barcode), qty_fisik_baru, keterangan.',
    },
    retur: {
        title: 'Import Item Retur Penjualan (Excel / XML)',
        actionLabel: 'Masukkan ke Daftar Item Retur',
        hint: 'Kolom/Tag: kode_produk (atau kode_barcode), jumlah. Header XML opsional: kode_pameran, kode_penjualan, remark.',
    },
};

export function InventoryImportModal({
    open,
    target,
    products,
    stockRows = [],
    defaultCabang = 'PMR-007',
    applying = false,
    onClose,
    onConfirm,
}: InventoryImportModalProps) {
    const fileInputRef = useRef<HTMLInputElement>(null);
    const [parseError, setParseError] = useState<string | null>(null);
    const [parsing, setParsing] = useState(false);
    const [result, setResult] = useState<InventoryImportParseResult | null>(null);
    const [fallbackCabang, setFallbackCabang] = useState(defaultCabang);

    if (!open) return null;

    const meta = TITLE_MAP[target];
    const validRows = (result?.rows ?? []).filter((r) => !r.error);
    const invalidCount = (result?.rows ?? []).length - validRows.length;

    const handleFile = async (file: File | undefined) => {
        if (!file) return;
        setParseError(null);
        setParsing(true);
        try {
            const parsed = await parseInventoryImportFile(file, target, products, stockRows);
            setResult(parsed);
            if (parsed.header.kode_cabang) {
                setFallbackCabang(parsed.header.kode_cabang);
            }
        } catch (err) {
            setResult(null);
            setParseError(err instanceof Error ? err.message : 'Gagal membaca file import.');
        } finally {
            setParsing(false);
            if (fileInputRef.current) fileInputRef.current.value = '';
        }
    };

    const handleResetAndClose = () => {
        setResult(null);
        setParseError(null);
        onClose();
    };

    return (
        <div
            className="fixed inset-0 z-50 bg-slate-950/70 backdrop-blur-xs flex items-center justify-center p-4"
            onClick={handleResetAndClose}
        >
            <div
                className="w-full max-w-3xl rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-2xl overflow-hidden flex flex-col max-h-[90vh]"
                onClick={(e) => e.stopPropagation()}
            >
                <div className="px-5 py-3.5 bg-slate-900 text-white flex items-center justify-between">
                    <span className="font-bold text-sm flex items-center gap-2">
                        <Upload className="h-4 w-4 text-emerald-400" />
                        {meta.title}
                    </span>
                    <button type="button" onClick={handleResetAndClose} className="p-1 rounded hover:bg-slate-800">
                        <X className="h-4 w-4" />
                    </button>
                </div>

                <div className="p-5 overflow-y-auto space-y-4 text-xs">
                    {/* Template Download & Format Info */}
                    <div className="rounded-xl border border-indigo-200 dark:border-indigo-900 bg-indigo-50/60 dark:bg-indigo-950/30 p-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                        <div className="space-y-1">
                            <div className="font-bold text-indigo-900 dark:text-indigo-200">
                                Format Didukung: Excel (.xlsx, .xls), CSV (.csv), dan XML (.xml / SpreadsheetML)
                            </div>
                            <div className="text-[11px] text-indigo-700/90 dark:text-indigo-300/80">{meta.hint}</div>
                        </div>
                        <div className="flex items-center gap-1.5 shrink-0">
                            <button
                                type="button"
                                onClick={() => downloadImportTemplateExcel(target)}
                                className="inline-flex items-center gap-1 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white px-2.5 py-1.5 text-[11px] font-bold"
                            >
                                <Download className="h-3.5 w-3.5" />
                                Template Excel
                            </button>
                            <button
                                type="button"
                                onClick={() => downloadImportTemplateXml(target)}
                                className="inline-flex items-center gap-1 rounded-lg bg-slate-800 hover:bg-slate-700 dark:bg-slate-700 dark:hover:bg-slate-600 text-white px-2.5 py-1.5 text-[11px] font-bold"
                            >
                                <FileCode2 className="h-3.5 w-3.5" />
                                Template XML
                            </button>
                        </div>
                    </div>

                    {/* Dropzone / File Input */}
                    <div
                        onDragOver={(e) => e.preventDefault()}
                        onDrop={(e) => {
                            e.preventDefault();
                            void handleFile(e.dataTransfer.files?.[0]);
                        }}
                        onClick={() => fileInputRef.current?.click()}
                        className="cursor-pointer rounded-xl border-2 border-dashed border-slate-300 dark:border-slate-700 hover:border-indigo-500 dark:hover:border-indigo-400 bg-slate-50/70 dark:bg-slate-800/40 p-6 text-center transition space-y-2"
                    >
                        <input
                            ref={fileInputRef}
                            type="file"
                            accept=".xlsx,.xls,.csv,.xml,application/xml,text/xml"
                            onChange={(e) => void handleFile(e.target.files?.[0])}
                            className="hidden"
                        />
                        <div className="inline-flex items-center justify-center w-11 h-11 rounded-full bg-indigo-100 dark:bg-indigo-950 text-indigo-600 dark:text-indigo-400">
                            <FileSpreadsheet className="h-5 w-5" />
                        </div>
                        <div className="font-bold text-slate-800 dark:text-slate-100">
                            {parsing
                                ? 'Membaca & memvalidasi file...'
                                : result
                                    ? `File terunggah: ${result.fileName} (${result.fileType}) — klik untuk ganti file`
                                    : 'Klik untuk memilih file Excel / XML atau seret file ke area ini'}
                        </div>
                        <div className="text-[11px] text-slate-500">
                            Otomatis mencocokkan kode_produk &amp; kode_barcode dengan katalog t_produk.
                        </div>
                    </div>

                    {parseError && (
                        <div className="rounded-xl px-4 py-2.5 bg-rose-50 dark:bg-rose-950/50 border border-rose-200 dark:border-rose-800 text-rose-700 dark:text-rose-300 font-semibold flex items-center gap-2">
                            <AlertTriangle className="h-4 w-4 shrink-0" />
                            {parseError}
                        </div>
                    )}

                    {/* Cabang Default untuk Batch Stok Opname */}
                    {target === 'stok-opname' && result && (
                        <div className="flex flex-wrap items-center gap-3 rounded-xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700 px-4 py-2.5">
                            <label className="font-semibold text-slate-700 dark:text-slate-200">
                                Cabang Default (jika kosong di file):
                            </label>
                            <input
                                value={fallbackCabang}
                                onChange={(e) => setFallbackCabang(e.target.value)}
                                placeholder="PMR-007 / OUT01"
                                className="w-40 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-2.5 py-1 font-mono"
                            />
                        </div>
                    )}

                    {/* Info Header Dokumen XML (Transfer Issue ti_master) */}
                    {result && (result.header.no_faktur || result.header.tanggal || result.header.keterangan) && (
                        <div className="rounded-xl border border-emerald-200 dark:border-emerald-900 bg-emerald-50/60 dark:bg-emerald-950/30 px-4 py-2.5 grid grid-cols-1 sm:grid-cols-3 gap-2 text-[11px]">
                            <div>
                                <div className="text-slate-500 dark:text-slate-400">No. Dokumen (ptsfr_code)</div>
                                <div className="font-mono font-bold text-slate-900 dark:text-white">
                                    {result.header.no_faktur || '-'}
                                </div>
                            </div>
                            <div>
                                <div className="text-slate-500 dark:text-slate-400">Tanggal Transfer</div>
                                <div className="font-semibold text-slate-800 dark:text-slate-200">
                                    {result.header.tanggal || '-'}
                                </div>
                            </div>
                            <div>
                                <div className="text-slate-500 dark:text-slate-400">Keterangan (ptsfr_remarks)</div>
                                <div className="font-semibold text-slate-800 dark:text-slate-200 truncate">
                                    {result.header.keterangan || '-'}
                                </div>
                            </div>
                        </div>
                    )}


                    {/* Tabel Preview Data Hasil Parse */}
                    {result && (
                        <div className="space-y-2">
                            <div className="flex flex-wrap items-center justify-between gap-2">
                                <div className="flex items-center gap-2 font-semibold">
                                    <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-emerald-100 dark:bg-emerald-950/60 text-emerald-800 dark:text-emerald-300">
                                        <CheckCircle2 className="h-3.5 w-3.5" />
                                        Valid: {validRows.length} baris
                                    </span>
                                    {invalidCount > 0 && (
                                        <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-rose-100 dark:bg-rose-950/60 text-rose-700 dark:text-rose-300">
                                            <AlertTriangle className="h-3.5 w-3.5" />
                                            Dilewati / Error: {invalidCount} baris
                                        </span>
                                    )}
                                </div>
                                {target === 'pembelian' && (
                                    <div className="font-bold text-slate-700 dark:text-slate-200 tabular-nums">
                                        Estimasi Total: {formatCurrency(validRows.reduce((s, r) => s + r.qty * r.harga_beli, 0))}
                                    </div>
                                )}
                            </div>

                            <div className="rounded-xl border border-slate-200 dark:border-slate-700 overflow-hidden max-h-64 overflow-y-auto">
                                <table className="w-full text-xs tabular-nums">
                                    <thead className="bg-slate-100 dark:bg-slate-800 text-[11px] sticky top-0">
                                        <tr>
                                            <th className="py-2 px-2.5 text-left w-10">#</th>
                                            {target === 'stok-opname' && <th className="py-2 px-2.5 text-left">Cabang</th>}
                                            <th className="py-2 px-2.5 text-left">Produk</th>
                                            {target === 'stok-opname' && <th className="py-2 px-2.5 text-right">Sistem</th>}
                                            <th className="py-2 px-2.5 text-right">
                                                {target === 'stok-opname' ? 'Fisik Baru' : 'Qty'}
                                            </th>
                                            {target === 'stok-opname' && <th className="py-2 px-2.5 text-right">Selisih</th>}
                                            {target === 'pembelian' && <th className="py-2 px-2.5 text-right">Harga Beli</th>}
                                            <th className="py-2 px-2.5 text-left">Status</th>
                                        </tr>
                                    </thead>
                                    <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                                        {result.rows.map((r) => {
                                            const diff = r.qty - (r.qty_sistem ?? 0);
                                            return (
                                                <tr
                                                    key={r.rowNumber}
                                                    className={r.error ? 'bg-rose-50/50 dark:bg-rose-950/20' : ''}
                                                >
                                                    <td className="py-1.5 px-2.5 text-slate-400">{r.rowNumber}</td>
                                                    {target === 'stok-opname' && (
                                                        <td className="py-1.5 px-2.5 font-mono">{r.kode_cabang || fallbackCabang}</td>
                                                    )}
                                                    <td className="py-1.5 px-2.5">
                                                        <div className="font-semibold text-slate-900 dark:text-slate-100">
                                                            {r.nama_produk || '-'}
                                                        </div>
                                                        <div className="text-[10px] font-mono text-slate-400">
                                                            {r.kode_produk || '(kosong)'}
                                                            {r.satuan ? ` · ${r.satuan}` : ''}
                                                            {r.kode_isbn ? ` · ISBN ${r.kode_isbn}` : ''}
                                                            {r.kode_barcode ? ` · ${r.kode_barcode}` : ''}
                                                        </div>
                                                    </td>
                                                    {target === 'stok-opname' && (
                                                        <td className="py-1.5 px-2.5 text-right">{r.qty_sistem ?? 0}</td>
                                                    )}
                                                    <td className="py-1.5 px-2.5 text-right font-bold">{r.qty}</td>
                                                    {target === 'stok-opname' && (
                                                        <td
                                                            className={`py-1.5 px-2.5 text-right font-bold ${diff === 0
                                                                ? 'text-slate-500'
                                                                : diff > 0
                                                                    ? 'text-emerald-600 dark:text-emerald-400'
                                                                    : 'text-rose-600 dark:text-rose-400'
                                                                }`}
                                                        >
                                                            {diff > 0 ? `+${diff}` : diff}
                                                        </td>
                                                    )}
                                                    {target === 'pembelian' && (
                                                        <td className="py-1.5 px-2.5 text-right">{formatCurrency(r.harga_beli)}</td>
                                                    )}
                                                    <td className="py-1.5 px-2.5">
                                                        {r.error ? (
                                                            <span className="text-rose-600 dark:text-rose-400 font-semibold">{r.error}</span>
                                                        ) : r.matchedProduct ? (
                                                            <span className="text-emerald-700 dark:text-emerald-400 font-semibold">
                                                                Cocok (t_produk)
                                                            </span>
                                                        ) : (
                                                            <span className="text-amber-600 dark:text-amber-400 font-semibold">
                                                                Kode Manual
                                                            </span>
                                                        )}
                                                    </td>
                                                </tr>
                                            );
                                        })}
                                    </tbody>
                                </table>
                            </div>
                        </div>
                    )}
                </div>

                <div className="px-5 py-3.5 border-t border-slate-200 dark:border-slate-800 flex justify-end gap-2">
                    <button
                        type="button"
                        onClick={handleResetAndClose}
                        className="rounded-xl border border-slate-300 dark:border-slate-700 px-4 py-2 text-xs font-semibold"
                    >
                        Batal
                    </button>
                    <button
                        type="button"
                        disabled={applying || validRows.length === 0}
                        onClick={async () => {
                            if (!result) return;
                            const preparedRows = validRows.map((r) => ({
                                ...r,
                                kode_cabang: r.kode_cabang || fallbackCabang.trim() || defaultCabang,
                            }));
                            await onConfirm(result, preparedRows);
                            setResult(null);
                            setParseError(null);
                        }}
                        className="rounded-xl bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 text-white px-5 py-2 text-xs font-bold"
                    >
                        {applying ? 'Memproses...' : `${meta.actionLabel} (${validRows.length})`}
                    </button>
                </div>
            </div>
        </div>
    );
}