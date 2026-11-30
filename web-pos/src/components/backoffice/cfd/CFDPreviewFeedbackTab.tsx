import { useQuery } from '@tanstack/react-query';
import { QrCode, RefreshCw, Save, Star } from 'lucide-react';
import { backofficeApi } from '../../../lib/backofficeApi';

interface CFDPreviewFeedbackTabProps {
    terminalId: string;
    intervalSec: number;
    showThankYouQR: boolean;
    feedbackBaseUrl: string;
    saving: boolean;
    previewKey: number;
    onChangeIntervalSec: (val: number) => void;
    onChangeShowThankYouQR: (val: boolean) => void;
    onChangeFeedbackBaseUrl: (val: string) => void;
    onSavePrefs: () => void;
    onReloadPreview: () => void;
}

export function CFDPreviewFeedbackTab({
    terminalId,
    intervalSec,
    showThankYouQR,
    feedbackBaseUrl,
    saving,
    previewKey,
    onChangeIntervalSec,
    onChangeShowThankYouQR,
    onChangeFeedbackBaseUrl,
    onSavePrefs,
    onReloadPreview,
}: CFDPreviewFeedbackTabProps) {
    const feedbackQ = useQuery({
        queryKey: ['bo-cfd-feedback'],
        queryFn: () => backofficeApi.listCFDFeedback(50),
    });

    return (
        <div className="space-y-5 text-xs">
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
                {/* CFD Display & Thank-You QR Preferences */}
                <div className="lg:col-span-7 rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-4 shadow-sm">
                    <div className="flex items-center justify-between gap-2">
                        <h2 className="text-sm font-extrabold text-slate-900 dark:text-white flex items-center gap-1.5">
                            <QrCode className="h-4 w-4 text-indigo-600" />
                            Pengaturan Standby, QR E-Receipt &amp; Rating Pelanggan
                        </h2>
                        <button
                            type="button"
                            onClick={onReloadPreview}
                            className="inline-flex items-center gap-1.5 rounded-xl border border-slate-300 dark:border-slate-700 px-3 py-1.5 font-semibold hover:bg-slate-100 dark:hover:bg-slate-800"
                        >
                            <RefreshCw className="h-3.5 w-3.5" /> Muat Ulang Preview
                        </button>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                        <div>
                            <label className="font-semibold text-slate-600 dark:text-slate-300 block">
                                Interval Rotasi Slide Standby (Detik)
                            </label>
                            <input
                                type="number"
                                min={2}
                                max={60}
                                value={intervalSec}
                                onChange={(e) => onChangeIntervalSec(Math.max(2, Math.min(60, Number(e.target.value) || 6)))}
                                className="mt-1 w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 font-mono font-bold"
                            />
                        </div>
                        <div>
                            <label className="font-semibold text-slate-600 dark:text-slate-300 block">
                                URL Survei Kustom (Kosongkan = E-Receipt &amp; Rating Bawaan)
                            </label>
                            <input
                                value={feedbackBaseUrl}
                                onChange={(e) => onChangeFeedbackBaseUrl(e.target.value)}
                                placeholder="Opsional: https://forms.gle/... atau kosongkan"
                                className="mt-1 w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 font-mono text-[11px]"
                            />
                        </div>
                    </div>

                    <label className="flex items-center justify-between gap-4 rounded-xl border border-slate-200 dark:border-slate-800 p-3 cursor-pointer">
                        <div>
                            <div className="font-bold text-slate-900 dark:text-white">
                                Tampilkan QR Struk Digital &amp; Rating di Layar Terima Kasih
                            </div>
                            <div className="text-[11px] text-slate-500 dark:text-slate-400">
                                Setelah pembayaran selesai, pelanggan dapat scan QR untuk melihat struk digital (`/rate/:kode`) dan
                                memberi bintang 1–5.
                            </div>
                        </div>
                        <input
                            type="checkbox"
                            checked={showThankYouQR}
                            onChange={(e) => onChangeShowThankYouQR(e.target.checked)}
                            className="h-4 w-4 rounded border-slate-300 text-indigo-600"
                        />
                    </label>

                    <div className="flex justify-end">
                        <button
                            type="button"
                            disabled={saving}
                            onClick={onSavePrefs}
                            className="inline-flex items-center gap-1.5 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white px-4 py-2 font-bold shadow-sm"
                        >
                            <Save className="h-3.5 w-3.5" /> Simpan Pengaturan CFD
                        </button>
                    </div>
                </div>

                {/* Live Customer Satisfaction Rating Summary */}
                <div className="lg:col-span-5 rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-3 shadow-sm flex flex-col">
                    <div className="flex items-center justify-between">
                        <h2 className="text-sm font-extrabold text-slate-900 dark:text-white flex items-center gap-1.5">
                            <Star className="h-4 w-4 fill-amber-400 text-amber-400" />
                            Skor Kepuasan Pelanggan (QR Feedback)
                        </h2>
                        <button
                            type="button"
                            onClick={() => void feedbackQ.refetch()}
                            className="text-[11px] font-semibold text-indigo-600 hover:underline"
                        >
                            Refresh
                        </button>
                    </div>

                    <div className="rounded-xl bg-amber-50/70 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-800/60 px-4 py-3 flex items-center justify-between">
                        <div>
                            <div className="text-[11px] text-amber-700 dark:text-amber-300 font-semibold">Rata-rata Rating</div>
                            <div className="text-2xl font-extrabold text-amber-600 dark:text-amber-300 tabular-nums">
                                {(feedbackQ.data?.average_rating ?? 0).toFixed(1)}{' '}
                                <span className="text-xs font-semibold">/ 5.0</span>
                            </div>
                        </div>
                        <div className="text-right">
                            <div className="text-[11px] text-slate-500">Total Ulasan</div>
                            <div className="text-lg font-extrabold text-slate-800 dark:text-slate-100 tabular-nums">
                                {feedbackQ.data?.total_count ?? 0}
                            </div>
                        </div>
                    </div>

                    <div className="flex-1 max-h-40 overflow-y-auto divide-y divide-slate-100 dark:divide-slate-800">
                        {(feedbackQ.data?.items ?? []).length === 0 ? (
                            <div className="py-6 text-center text-slate-400">
                                Belum ada rating pelanggan. Pelanggan bisa scan QR di layar Terima Kasih untuk menilai.
                            </div>
                        ) : (
                            (feedbackQ.data?.items ?? []).slice(0, 6).map((fb) => (
                                <div key={fb.id} className="py-2 space-y-0.5">
                                    <div className="flex items-center justify-between gap-2">
                                        <span className="inline-flex items-center gap-0.5 text-amber-500 font-bold">
                                            {'★'.repeat(fb.rating)}
                                            <span className="text-slate-300">{'★'.repeat(5 - fb.rating)}</span>
                                        </span>
                                        <span className="font-mono text-[10px] text-slate-400">
                                            {fb.kode_penjualan || 'Umum'} • {fb.created_at}
                                        </span>
                                    </div>
                                    {fb.comment && <p className="text-[11px] text-slate-600 dark:text-slate-300">{fb.comment}</p>}
                                </div>
                            ))
                        )}
                    </div>
                </div>
            </div>

            <div className="rounded-2xl border border-slate-800 bg-slate-950 overflow-hidden shadow-xl">
                <div className="px-4 py-2 bg-slate-900 border-b border-slate-800 flex items-center justify-between text-[11px] text-slate-400 font-mono">
                    <span>LIVE PREVIEW — /display/{terminalId} (Mode Standby)</span>
                    <span>16:9 Customer Monitor • Offline Cache Aktif</span>
                </div>
                <iframe
                    key={previewKey}
                    src={`/display/${encodeURIComponent(terminalId)}`}
                    title="Live Customer Display Preview"
                    className="w-full h-[540px] border-0 bg-slate-950"
                />
            </div>
        </div>
    );
}