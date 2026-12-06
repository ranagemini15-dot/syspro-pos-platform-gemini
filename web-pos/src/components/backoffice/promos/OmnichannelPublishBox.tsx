import { useState } from 'react';
import { AlertTriangle, Globe2, Monitor, RotateCcw, Upload } from 'lucide-react';
import { eventCalendarApi, resolvePublicMediaUrl } from '../../../lib/backoffice/eventCalendarApi';
import { applyMediaFitMode, parseMediaFitMode, type MediaFitMode } from '../../../lib/mediaFit';
import { MediaFitSelector } from '../../common/MediaFitSelector';
import { APIError } from '../../../lib/api';

export interface OmnichannelPublishValues {
    is_public_published: boolean;
    show_on_cfd: boolean;
    public_badge: string;
    public_summary: string;
    public_banner_url: string;
    public_cta_label?: string;
}

interface OmnichannelPublishBoxProps {
    entityLabel: string;
    isPublicPublished: boolean;
    showOnCFD: boolean;
    publicBadge: string;
    publicSummary: string;
    publicBannerUrl: string;
    showCtaField?: boolean;
    publicCtaLabel?: string;
    badgePlaceholder?: string;
    summaryPlaceholder?: string;
    isEmployeeRestricted?: boolean;
    isItemActive?: boolean;
    onChange: (patch: Partial<OmnichannelPublishValues>) => void;
    onFeedback?: (err: string | null, ok: string | null) => void;
}

export function OmnichannelPublishBox({
    entityLabel,
    isPublicPublished,
    showOnCFD,
    publicBadge,
    publicSummary,
    publicBannerUrl,
    showCtaField = false,
    publicCtaLabel = '',
    badgePlaceholder = 'Mis. PROMO SPESIAL / DISKON 20%',
    summaryPlaceholder,
    isEmployeeRestricted = false,
    isItemActive = true,
    onChange,
    onFeedback,
}: OmnichannelPublishBoxProps) {
    const [uploadingBanner, setUploadingBanner] = useState(false);
    const [uploadError, setUploadError] = useState<string | null>(null);
    const [preferredFit, setPreferredFit] = useState<MediaFitMode>('cover');
    const anyPublished = isPublicPublished || showOnCFD;
    const activeFitMode = publicBannerUrl ? parseMediaFitMode(publicBannerUrl, preferredFit) : preferredFit;

    const handleChangeFit = (nextFit: MediaFitMode) => {
        setPreferredFit(nextFit);
        if (publicBannerUrl.trim()) {
            onChange({ public_banner_url: applyMediaFitMode(publicBannerUrl, nextFit) });
        }
    };

    const handleUploadBanner = async (file: File | null) => {
        if (!file) return;
        setUploadingBanner(true);
        setUploadError(null);
        onFeedback?.(null, null);
        try {
            const res = await eventCalendarApi.uploadLPCMSMedia(file);
            if (!res?.media_url) {
                throw new Error('Server tidak mengembalikan URL banner.');
            }
            onChange({ public_banner_url: applyMediaFitMode(res.media_url, preferredFit) });
            onFeedback?.(null, `Banner ${entityLabel.toLowerCase()} berhasil diunggah.`);
        } catch (err) {
            const msg =
                err instanceof APIError
                    ? err.message
                    : err instanceof Error
                        ? err.message
                        : `Gagal mengunggah banner ${entityLabel.toLowerCase()}.`;
            setUploadError(msg);
            onFeedback?.(msg, null);
        } finally {
            setUploadingBanner(false);
        }
    };

    return (
        <div className="rounded-xl border border-slate-200 dark:border-slate-700/80 bg-slate-50/60 dark:bg-slate-800/30 p-3 space-y-2.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="text-[11px] font-bold text-slate-700 dark:text-slate-200">
                    Publikasi Iklan Omnichannel
                </span>
                <span className="text-[10px] text-slate-400">Landing Page &amp; Customer Facing Display</span>
            </div>

            <div className="flex flex-wrap gap-x-4 gap-y-2">
                <label className="inline-flex items-center gap-1.5 font-semibold text-emerald-700 dark:text-emerald-400 cursor-pointer">
                    <input
                        type="checkbox"
                        checked={isPublicPublished}
                        onChange={(e) => onChange({ is_public_published: e.target.checked })}
                    />
                    <Globe2 className="w-3.5 h-3.5 shrink-0" />
                    Tampilkan di LP Publik (/wisata-quran)
                </label>

                <label className="inline-flex items-center gap-1.5 font-semibold text-indigo-700 dark:text-indigo-400 cursor-pointer">
                    <input
                        type="checkbox"
                        checked={showOnCFD}
                        onChange={(e) => onChange({ show_on_cfd: e.target.checked })}
                    />
                    <Monitor className="w-3.5 h-3.5 shrink-0" />
                    Tayangkan di Layar CFD
                </label>
            </div>

            {!isItemActive && anyPublished && (
                <div className="rounded-lg border border-amber-300 dark:border-amber-800 bg-amber-50 dark:bg-amber-950/40 px-2.5 py-2 text-[11px] text-amber-800 dark:text-amber-300 flex items-start gap-2">
                    <AlertTriangle className="w-3.5 h-3.5 shrink-0 mt-0.5" />
                    <span>
                        Status {entityLabel} sedang <b>Nonaktif</b>. Syarat agar tayang di LP Publik maupun Layar CFD
                        adalah status harus <b>Aktif</b> (dan masuk periode jadwal berlaku).
                    </span>
                </div>
            )}

            {isEmployeeRestricted && anyPublished && (
                <div className="rounded-lg border border-amber-300 dark:border-amber-800 bg-amber-50 dark:bg-amber-950/40 px-2.5 py-2 text-[11px] text-amber-800 dark:text-amber-300 flex items-start gap-2">
                    <AlertTriangle className="w-3.5 h-3.5 shrink-0 mt-0.5" />
                    <span>
                        Aturan ini ditandai <b>Khusus Karyawan</b>. Demi keamanan internal, sistem otomatis menyembunyikan
                        item khusus karyawan dari LP Publik maupun Layar CFD.
                    </span>
                </div>
            )}

            {anyPublished && (
                <div className="rounded-xl border border-indigo-200/80 dark:border-indigo-900/70 bg-gradient-to-br from-emerald-50/70 via-white to-indigo-50/70 dark:from-emerald-950/20 dark:via-slate-900/60 dark:to-indigo-950/25 p-3 space-y-2.5">
                    <div className="text-[11px] font-bold text-indigo-800 dark:text-indigo-300 flex items-center gap-1.5">
                        {isPublicPublished && <Globe2 className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />}
                        {showOnCFD && <Monitor className="w-3.5 h-3.5 text-indigo-600 dark:text-indigo-400" />}
                        <span>
                            Tampilan Kartu Iklan {entityLabel} (
                            {isPublicPublished && showOnCFD
                                ? 'LP Publik & CFD'
                                : isPublicPublished
                                    ? 'LP Publik'
                                    : 'Layar CFD'}
                            )
                        </span>
                    </div>

                    <div className={showCtaField ? 'grid grid-cols-2 gap-2' : ''}>
                        <div>
                            <label className="font-semibold text-slate-600 dark:text-slate-300">Badge Label</label>
                            <input
                                value={publicBadge}
                                onChange={(e) => onChange({ public_badge: e.target.value })}
                                placeholder={badgePlaceholder}
                                className="mt-1 w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-2.5 py-1.5"
                            />
                        </div>
                        {showCtaField && (
                            <div>
                                <label className="font-semibold text-slate-600 dark:text-slate-300">Teks Label CTA</label>
                                <input
                                    value={publicCtaLabel}
                                    onChange={(e) => onChange({ public_cta_label: e.target.value })}
                                    placeholder="Berlaku Saat Berkunjung"
                                    className="mt-1 w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-2.5 py-1.5"
                                />
                            </div>
                        )}
                    </div>

                    <div>
                        <label className="font-semibold text-slate-600 dark:text-slate-300">
                            Ringkasan Pemasaran (opsional)
                        </label>
                        <textarea
                            rows={2}
                            value={publicSummary}
                            onChange={(e) => onChange({ public_summary: e.target.value })}
                            placeholder={
                                summaryPlaceholder ||
                                'Kosongkan untuk memakai deskripsi/benefit otomatis. Tampil di kartu LP Publik & poster CFD.'
                            }
                            className="mt-1 w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-2.5 py-1.5"
                        />
                    </div>

                    <div className="space-y-1.5">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                            <label className="font-semibold text-slate-600 dark:text-slate-300">
                                Banner Poster (opsional — jika kosong, CFD otomatis membuat kartu poster gradien)
                            </label>
                            <button
                                type="button"
                                disabled={!publicBannerUrl}
                                onClick={() => {
                                    setPreferredFit('cover');
                                    setUploadError(null);
                                    onChange({ public_banner_url: '' });
                                }}
                                title="Hapus banner dan kembalikan ke kartu poster default"
                                className="inline-flex items-center gap-1 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 hover:bg-slate-100 dark:hover:bg-slate-700 disabled:opacity-40 disabled:cursor-not-allowed px-2 py-1 text-[10px] font-semibold text-slate-600 dark:text-slate-300 transition shrink-0"
                            >
                                <RotateCcw className="w-3 h-3" /> Reset Default
                            </button>
                        </div>
                        <div className="flex items-center gap-2">
                            <input
                                value={publicBannerUrl}
                                onChange={(e) => onChange({ public_banner_url: e.target.value })}
                                placeholder="URL gambar banner (/uploads/landing-page/...)"
                                className="flex-1 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-2.5 py-1.5"
                            />
                            <label className="inline-flex items-center gap-1 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white px-2.5 py-1.5 font-semibold cursor-pointer shrink-0">
                                <Upload className="w-3.5 h-3.5" />
                                {uploadingBanner ? 'Upload...' : 'Upload'}
                                <input
                                    type="file"
                                    accept="image/*"
                                    className="hidden"
                                    onChange={(e) => {
                                        void handleUploadBanner(e.target.files?.[0] ?? null);
                                        e.target.value = '';
                                    }}
                                />
                            </label>
                        </div>
                        {uploadError && (
                            <div className="text-[11px] font-semibold text-rose-600 dark:text-rose-400">
                                {uploadError}
                            </div>
                        )}
                        <MediaFitSelector
                            preset="promo_banner"
                            fitMode={activeFitMode}
                            onChangeFit={handleChangeFit}
                            previewUrl={publicBannerUrl ? resolvePublicMediaUrl(publicBannerUrl) : undefined}
                            previewHeightClass="h-32"
                        />
                    </div>
                </div>
            )}
        </div>
    );
}
