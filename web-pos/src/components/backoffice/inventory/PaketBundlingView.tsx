import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Plus, Trash2, X } from 'lucide-react';
import { backofficeApi, type PaketBundlingRow } from '../../../lib/backofficeApi';
import { APIError } from '../../../lib/api';
import type { DataGridColumn } from '../../../hooks/useDataGrid';
import { FormTemplateMasterDetailListNoDetail } from '../../templates/FormTemplateMasterDetailListNoDetail';

export function PaketBundlingView() {
    const [feedback, setFeedback] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);
    const [showPaketModal, setShowPaketModal] = useState(false);
    const [pktCode, setPktCode] = useState('');
    const [pktName, setPktName] = useState('');
    const [pktHarga, setPktHarga] = useState(0);
    const [pktDiskon, setPktDiskon] = useState(0);
    const [pktRemark, setPktRemark] = useState('');
    const [pktItems, setPktItems] = useState<
        Array<{ kode_produk: string; nama_produk: string; jumlah: number; harga: number }>
    >([]);
    const [pktPickCode, setPktPickCode] = useState('');
    const [pktPickQty, setPktPickQty] = useState(1);
    const [pktSubmitting, setPktSubmitting] = useState(false);

    const paketQ = useQuery({
        queryKey: ['bo-paket'],
        queryFn: backofficeApi.listPaket,
    });

    const productsQ = useQuery({
        queryKey: ['bo-products-picker'],
        queryFn: () => backofficeApi.listProducts({ status_aktif: 'Y', limit: 200 }),
        enabled: showPaketModal,
        staleTime: 60_000,
    });

    const productOptions = productsQ.data?.items ?? [];
    const pktRows = paketQ.data?.items ?? [];

    const pktCols: DataGridColumn<PaketBundlingRow>[] = [
        {
            key: 'kode_paket',
            header: 'Kode Paket',
            render: (r) => <span className="font-mono font-bold text-indigo-700 dark:text-indigo-400">{r.kode_paket}</span>,
        },
        { key: 'nama_paket', header: 'Nama Paket Bundling', render: (r) => <span className="font-bold">{r.nama_paket}</span> },
        { key: 'harga_paket', header: 'Harga Paket', isMoney: true, align: 'right' },
        { key: 'diskon_paket', header: 'Diskon %', align: 'right', render: (r) => `${r.diskon_paket}%` },
        {
            key: 'items',
            header: 'Komposisi Isi',
            sortable: false,
            filterable: false,
            render: (r) => (
                <span className="text-[11px] text-slate-600 dark:text-slate-300">
                    {r.items.length > 0 ? r.items.map((i) => `${i.jumlah}x ${i.nama_produk || i.kode_produk}`).join(', ') : '-'}
                </span>
            ),
        },
        {
            key: '_act',
            header: 'Aksi',
            align: 'right',
            sortable: false,
            filterable: false,
            render: (r) => (
                <div className="inline-flex gap-1.5" onClick={(e) => e.stopPropagation()}>
                    <button
                        type="button"
                        onClick={() => {
                            setPktCode(r.kode_paket);
                            setPktName(r.nama_paket);
                            setPktHarga(r.harga_paket);
                            setPktDiskon(r.diskon_paket);
                            setPktRemark(r.remark);
                            setPktItems(
                                r.items.map((i) => ({
                                    kode_produk: i.kode_produk,
                                    nama_produk: i.nama_produk || i.kode_produk,
                                    jumlah: i.jumlah,
                                    harga: i.harga,
                                })),
                            );
                            setShowPaketModal(true);
                        }}
                        className="rounded-lg bg-indigo-50 dark:bg-indigo-950 px-2.5 py-1 text-[11px] font-bold text-indigo-700 dark:text-indigo-300"
                    >
                        Edit
                    </button>
                    <button
                        type="button"
                        onClick={async () => {
                            if (!window.confirm(`Hapus paket bundling "${r.nama_paket}"?`)) return;
                            await backofficeApi.deletePaket(r.kode_paket);
                            void paketQ.refetch();
                        }}
                        className="rounded-lg bg-rose-50 dark:bg-rose-950 px-2 py-1 text-[11px] font-bold text-rose-700 dark:text-rose-300"
                    >
                        Hapus
                    </button>
                </div>
            ),
        },
    ];

    return (
        <>
            <FormTemplateMasterDetailListNoDetail
                title="Master Paket Bundling (frmMasterPaket)"
                subtitle="Kelola paket kombo / bundling produk dari public.t_paket + public.t_paket_detail."
                rows={pktRows}
                columns={pktCols}
                getRowId={(r) => r.kode_paket}
                loading={paketQ.isLoading}
                onRefresh={() => void paketQ.refetch()}
                filterSlot={
                    <div className="space-y-2">
                        <div className="flex justify-end">
                            <button
                                type="button"
                                onClick={() => {
                                    setFeedback(null);
                                    setPktCode('');
                                    setPktName('');
                                    setPktHarga(0);
                                    setPktDiskon(0);
                                    setPktRemark('');
                                    setPktItems([]);
                                    setShowPaketModal(true);
                                }}
                                className="inline-flex items-center gap-1.5 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white px-4 py-2 text-xs font-bold shadow-xs"
                            >
                                <Plus className="h-4 w-4" /> Tambah Paket Bundling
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

            {showPaketModal && (
                <div className="fixed inset-0 z-50 bg-slate-950/70 backdrop-blur-xs flex items-center justify-center p-4">
                    <div className="w-full max-w-2xl rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-2xl overflow-hidden flex flex-col max-h-[90vh]">
                        <div className="px-5 py-3.5 bg-slate-900 text-white flex items-center justify-between">
                            <span className="font-bold text-sm">Paket Bundling Produk (t_paket)</span>
                            <button type="button" onClick={() => setShowPaketModal(false)} className="p-1 rounded hover:bg-slate-800">
                                <X className="h-4 w-4" />
                            </button>
                        </div>
                        <div className="p-5 overflow-y-auto space-y-3 text-xs">
                            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                                <div>
                                    <label className="font-semibold">Kode Paket *</label>
                                    <input
                                        value={pktCode}
                                        onChange={(e) => setPktCode(e.target.value)}
                                        placeholder="PKT-RAMADHAN-01"
                                        className="mt-1 w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 font-mono"
                                    />
                                </div>
                                <div>
                                    <label className="font-semibold">Nama Paket *</label>
                                    <input
                                        value={pktName}
                                        onChange={(e) => setPktName(e.target.value)}
                                        placeholder="Paket Hemat Mushaf + Buku Anak"
                                        className="mt-1 w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2"
                                    />
                                </div>
                                <div>
                                    <label className="font-semibold">Harga Paket (Rp)</label>
                                    <input
                                        type="number"
                                        value={pktHarga}
                                        onChange={(e) => setPktHarga(Number(e.target.value) || 0)}
                                        className="mt-1 w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 text-right tabular-nums"
                                    />
                                </div>
                                <div>
                                    <label className="font-semibold">Diskon Paket (%)</label>
                                    <input
                                        type="number"
                                        min={0}
                                        max={100}
                                        value={pktDiskon}
                                        onChange={(e) => setPktDiskon(Number(e.target.value) || 0)}
                                        className="mt-1 w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 text-right tabular-nums"
                                    />
                                </div>
                            </div>
                            <div>
                                <label className="font-semibold">Keterangan</label>
                                <input
                                    value={pktRemark}
                                    onChange={(e) => setPktRemark(e.target.value)}
                                    className="mt-1 w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2"
                                />
                            </div>
                            <div className="flex gap-2">
                                <select
                                    value={pktPickCode}
                                    onChange={(e) => setPktPickCode(e.target.value)}
                                    className="flex-1 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-2.5 py-2"
                                >
                                    <option value="">-- Tambah Produk Komponen Paket --</option>
                                    {productOptions.map((p) => (
                                        <option key={p.kode_produk} value={p.kode_produk}>
                                            {p.kode_produk} — {p.nama_produk}
                                        </option>
                                    ))}
                                </select>
                                <input
                                    type="number"
                                    min={1}
                                    value={pktPickQty}
                                    onChange={(e) => setPktPickQty(Math.max(1, Number(e.target.value) || 1))}
                                    className="w-20 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-2.5 py-2 text-right"
                                />
                                <button
                                    type="button"
                                    onClick={() => {
                                        if (!pktPickCode) return;
                                        const f = productOptions.find((p) => p.kode_produk === pktPickCode);
                                        setPktItems((prev) => [
                                            ...prev,
                                            {
                                                kode_produk: pktPickCode,
                                                nama_produk: f?.nama_produk || pktPickCode,
                                                jumlah: pktPickQty,
                                                harga: f?.harga ?? 0,
                                            },
                                        ]);
                                        setPktPickCode('');
                                    }}
                                    className="rounded-lg bg-indigo-600 text-white px-3 py-2 font-bold"
                                >
                                    + Item
                                </button>
                            </div>
                            {pktItems.length > 0 && (
                                <div className="rounded-xl border border-slate-200 dark:border-slate-700 divide-y divide-slate-100 dark:divide-slate-800">
                                    {pktItems.map((it, idx) => (
                                        <div key={`${it.kode_produk}-${idx}`} className="px-3 py-2 flex items-center justify-between">
                                            <div>
                                                <span className="font-bold">{it.jumlah}x</span> {it.nama_produk}{' '}
                                                <span className="font-mono text-slate-400">({it.kode_produk})</span>
                                            </div>
                                            <button
                                                type="button"
                                                onClick={() => setPktItems((prev) => prev.filter((_, i) => i !== idx))}
                                                className="text-rose-500"
                                            >
                                                <Trash2 className="h-3.5 w-3.5" />
                                            </button>
                                        </div>
                                    ))}
                                </div>
                            )}
                        </div>
                        <div className="px-5 py-3.5 border-t border-slate-200 dark:border-slate-800 flex justify-end gap-2">
                            <button
                                type="button"
                                onClick={() => setShowPaketModal(false)}
                                className="rounded-xl border border-slate-300 dark:border-slate-700 px-4 py-2 text-xs font-semibold"
                            >
                                Batal
                            </button>
                            <button
                                type="button"
                                disabled={pktSubmitting || !pktCode.trim() || !pktName.trim()}
                                onClick={async () => {
                                    setPktSubmitting(true);
                                    try {
                                        await backofficeApi.upsertPaket({
                                            kode_paket: pktCode.trim(),
                                            nama_paket: pktName.trim(),
                                            harga_paket: pktHarga,
                                            diskon_paket: pktDiskon,
                                            remark: pktRemark.trim(),
                                            items: pktItems.map((i, idx) => ({
                                                kode_produk: i.kode_produk,
                                                jumlah: i.jumlah,
                                                harga: i.harga,
                                                seq: idx + 1,
                                            })),
                                        });
                                        setShowPaketModal(false);
                                        setFeedback({ type: 'ok', text: `Paket Bundling "${pktCode}" berhasil disimpan.` });
                                        void paketQ.refetch();
                                    } catch (err) {
                                        setFeedback({
                                            type: 'err',
                                            text: err instanceof APIError ? err.message : 'Gagal menyimpan paket.',
                                        });
                                    } finally {
                                        setPktSubmitting(false);
                                    }
                                }}
                                className="rounded-xl bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 text-white px-5 py-2 text-xs font-bold"
                            >
                                {pktSubmitting ? 'Menyimpan...' : 'Simpan Paket'}
                            </button>
                        </div>
                    </div>
                </div>
            )}
        </>
    );
}