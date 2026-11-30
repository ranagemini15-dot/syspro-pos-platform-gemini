import { useMemo, useRef, useState, type ChangeEvent } from 'react';
import { useQuery } from '@tanstack/react-query';
import {
  ArrowDown,
  ArrowUp,
  CalendarClock,
  CheckCircle2,
  Clock,
  ExternalLink,
  Film,
  Globe,
  GripVertical,
  Image as ImageIcon,
  Megaphone,
  Monitor,
  Palette,
  PlayCircle,
  Plus,
  Power,
  QrCode,
  RefreshCw,
  Save,
  Sparkles,
  Star,
  Trash2,
  Upload,
  Youtube,
} from 'lucide-react';
import { APIError } from '../../lib/api';
import { backofficeApi, type CFDAdRow } from '../../lib/backofficeApi';
import { broadcastCFDClose, notifyCFDSignageUpdated, parseCFDMedia } from '../../lib/cfdMedia';
import { resolveProductImageUrl } from '../common/ProductImage';
import { useAuthStore } from '../../store/authStore';
import { CFDTemplateStudioPanel } from './CFDTemplateStudioPanel';

type CFDStudioTab = 'media' | 'templates' | 'ticker' | 'preview';
type MediaSourceMode = 'upload' | 'url';

function formatScheduleSummary(ad: CFDAdRow): string {
  const parts: string[] = [];
  if (ad.start_date || ad.end_date) {
    parts.push(`${ad.start_date || '...'} s/d ${ad.end_date || '...'}`);
  }
  if (ad.start_time && ad.end_time) {
    parts.push(`${ad.start_time}–${ad.end_time}`);
  }
  return parts.length > 0 ? parts.join(' • ') : 'Tayang 24 Jam / Setiap Hari';
}

/**
 * Studio Manajemen Customer Facing Display (Migrasi Modern frmSettingCFD.vb):
 * - Targeting hierarkis NullMeansAll: GLOBAL / ENTITY / BRANCH / OUTLET
 * - Upload langsung Gambar (PNG/JPG/WEBP/GIF) & Video Promo (MP4/WEBM)
 * - Dukungan URL YouTube (Video, Shorts, Playlist), Vimeo, Google Drive & Direct Video URL (MP4/WebM)
 * - Penjadwalan Tayang (Dayparting jam & rentang tanggal) + Drag & Drop urutan playlist
 * - Manajemen Running Text Ticker (t_cfd_ticker) & Broadcast Pengumuman (t_broadcast_msg)
 * - Pengaturan interval slide, QR E-Receipt & Rating Pelanggan, serta Live Embedded Preview
 */
export function CFDSettingsStudio() {
  const { terminalId } = useAuthStore();
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const displayWinRef = useRef<Window | null>(null);

  const [activeTab, setActiveTab] = useState<CFDStudioTab>('media');
  const [sourceMode, setSourceMode] = useState<MediaSourceMode>('upload');
  const [feedback, setFeedback] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);
  const [uploading, setUploading] = useState(false);
  const [saving, setSaving] = useState(false);

  // Media Ad Upload / URL & Dayparting Schedule Form
  const [slotName, setSlotName] = useState('');
  const [targetLevel, setTargetLevel] = useState<'GLOBAL' | 'ENTITY' | 'BRANCH' | 'OUTLET'>('GLOBAL');
  const [targetId, setTargetId] = useState('ALL');
  const [mediaUrl, setMediaUrl] = useState('');
  const [fileName, setFileName] = useState('');
  const [showIdle, setShowIdle] = useState(true);
  const [showSide, setShowSide] = useState(true);
  const [startDate, setStartDate] = useState('');
  const [endDate, setEndDate] = useState('');
  const [startTime, setStartTime] = useState('');
  const [endTime, setEndTime] = useState('');

  // Inline Schedule Edit & Drag-and-Drop Reorder State
  const [editingSchedId, setEditingSchedId] = useState<number | null>(null);
  const [schedDraft, setSchedDraft] = useState({ start_date: '', end_date: '', start_time: '', end_time: '' });
  const [draggedAdId, setDraggedAdId] = useState<number | null>(null);

  const draftMedia = useMemo(() => parseCFDMedia(mediaUrl, { muted: true, loop: true, controls: true }), [mediaUrl]);

  // Ticker & Broadcast Forms
  const [newTickerMsg, setNewTickerMsg] = useState('');
  const [newBroadcastMsg, setNewBroadcastMsg] = useState('');

  // Slide Interval & Thank-You QR Prefs Draft
  const [intervalSec, setIntervalSec] = useState<number>(6);
  const [showThankYouQR, setShowThankYouQR] = useState<boolean>(true);
  const [feedbackBaseUrl, setFeedbackBaseUrl] = useState<string>('');
  const [previewKey, setPreviewKey] = useState<number>(0);

  const cfdQ = useQuery({
    queryKey: ['bo-cfd-manage'],
    queryFn: async () => {
      const data = await backofficeApi.manageCFDSignage();
      if (data.idle_interval_sec && data.idle_interval_sec >= 2) {
        setIntervalSec(data.idle_interval_sec);
      }
      setShowThankYouQR(data.show_thankyou_qr !== false);
      setFeedbackBaseUrl(data.feedback_base_url ?? '');
      return data;
    },
  });

  const feedbackQ = useQuery({
    queryKey: ['bo-cfd-feedback'],
    queryFn: () => backofficeApi.listCFDFeedback(50),
    enabled: activeTab === 'preview',
  });

  const orgQ = useQuery({
    queryKey: ['bo-org-hierarchy'],
    queryFn: backofficeApi.orgHierarchy,
    staleTime: 120_000,
  });

  const cfd = cfdQ.data;
  const ads = cfd?.ads ?? [];
  const tickers = cfd?.tickers ?? [];
  const broadcasts = cfd?.broadcasts ?? [];

  const activeIdleCount = ads.filter((a) => a.is_active && a.show_idle).length;
  const activeSideCount = ads.filter((a) => a.is_active && a.show_side).length;
  const activeTickerCount = tickers.filter((t) => t.is_active).length;

  const handleUploadMedia = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploading(true);
    setFeedback(null);
    try {
      const res = await backofficeApi.uploadCFDMedia(file);
      setMediaUrl(res.media_url);
      setFileName(res.file_name);
      if (!slotName.trim()) {
        setSlotName(file.name.replace(/\.[^/.]+$/, '').replace(/[_-]+/g, ' '));
      }
      setFeedback({
        type: 'ok',
        text: `Media "${res.file_name}" (${res.media_type === 'video' ? 'Video Promo' : 'Gambar'}) berhasil diunggah. Klik Tambahkan ke Playlist.`,
      });
    } catch (err) {
      setFeedback({ type: 'err', text: err instanceof APIError ? err.message : 'Gagal mengunggah file media CFD.' });
    } finally {
      setUploading(false);
      if (fileInputRef.current) fileInputRef.current.value = '';
    }
  };

  const handleAddAd = async () => {
    if (!slotName.trim() || !mediaUrl.trim()) {
      setFeedback({ type: 'err', text: 'Judul slot promo dan file/URL media wajib diisi.' });
      return;
    }
    setSaving(true);
    setFeedback(null);
    try {
      await backofficeApi.upsertCFDAd({
        slot_name: slotName.trim(),
        target_level: targetLevel,
        target_id: targetLevel === 'GLOBAL' ? 'ALL' : targetId.trim() || 'ALL',
        media_url: mediaUrl.trim(),
        file_name: fileName.trim(),
        is_active: true,
        show_idle: showIdle,
        show_side: showSide,
        start_date: startDate,
        end_date: endDate,
        start_time: startTime,
        end_time: endTime,
      });
      setSlotName('');
      setMediaUrl('');
      setFileName('');
      setStartDate('');
      setEndDate('');
      setStartTime('');
      setEndTime('');
      setFeedback({ type: 'ok', text: 'Media promo CFD berhasil ditambahkan ke playlist!' });
      setPreviewKey((k) => k + 1);
      notifyCFDSignageUpdated();
      void cfdQ.refetch();
    } catch (err) {
      setFeedback({ type: 'err', text: err instanceof APIError ? err.message : 'Gagal menyimpan media CFD.' });
    } finally {
      setSaving(false);
    }
  };

  const handleReorder = async (ordered: CFDAdRow[]) => {
    try {
      await backofficeApi.reorderCFDAds(ordered.map((a) => a.id));
      setFeedback({ type: 'ok', text: 'Urutan playlist CFD berhasil diperbarui.' });
      setPreviewKey((k) => k + 1);
      notifyCFDSignageUpdated();
      void cfdQ.refetch();
    } catch (err) {
      setFeedback({ type: 'err', text: err instanceof APIError ? err.message : 'Gagal menyimpan urutan playlist.' });
    }
  };

  const handleMoveAd = async (index: number, delta: -1 | 1) => {
    const target = index + delta;
    if (target < 0 || target >= ads.length) return;
    const copy = [...ads];
    const [moved] = copy.splice(index, 1);
    copy.splice(target, 0, moved);
    await handleReorder(copy);
  };

  const handleDropOnAd = async (targetIdNum: number) => {
    if (draggedAdId == null || draggedAdId === targetIdNum) {
      setDraggedAdId(null);
      return;
    }
    const fromIdx = ads.findIndex((a) => a.id === draggedAdId);
    const toIdx = ads.findIndex((a) => a.id === targetIdNum);
    setDraggedAdId(null);
    if (fromIdx < 0 || toIdx < 0) return;
    const copy = [...ads];
    const [moved] = copy.splice(fromIdx, 1);
    copy.splice(toIdx, 0, moved);
    await handleReorder(copy);
  };

  const handleUpdateAdField = async (ad: CFDAdRow, patch: Partial<CFDAdRow>) => {
    try {
      await backofficeApi.upsertCFDAd({ ...ad, ...patch });
      setPreviewKey((k) => k + 1);
      notifyCFDSignageUpdated();
      void cfdQ.refetch();
    } catch (err) {
      setFeedback({ type: 'err', text: err instanceof APIError ? err.message : 'Gagal memperbarui status media.' });
    }
  };

  const handleDeleteAd = async (ad: CFDAdRow) => {
    if (!window.confirm(`Hapus media "${ad.slot_name}" dari CFD?`)) return;
    try {
      await backofficeApi.deleteCFDAd(ad.id);
      setFeedback({ type: 'ok', text: `Media "${ad.slot_name}" dihapus.` });
      setPreviewKey((k) => k + 1);
      notifyCFDSignageUpdated();
      void cfdQ.refetch();
    } catch (err) {
      setFeedback({ type: 'err', text: err instanceof APIError ? err.message : 'Gagal menghapus media.' });
    }
  };

  const handleSavePrefs = async () => {
    setSaving(true);
    setFeedback(null);
    try {
      await backofficeApi.saveCFDPrefs({
        idle_interval_sec: Math.max(2, Math.min(60, intervalSec)),
        show_thankyou_qr: showThankYouQR,
        feedback_base_url: feedbackBaseUrl.trim(),
      });
      setFeedback({ type: 'ok', text: `Preferensi CFD & QR E-Receipt berhasil disimpan.` });
      setPreviewKey((k) => k + 1);
      notifyCFDSignageUpdated();
      void cfdQ.refetch();
    } catch (err) {
      setFeedback({ type: 'err', text: err instanceof APIError ? err.message : 'Gagal menyimpan preferensi CFD.' });
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="max-w-7xl space-y-5">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-extrabold flex items-center gap-2 text-slate-900 dark:text-white">
            <Sparkles className="h-5 w-5 text-indigo-600 dark:text-indigo-400" />
            Smart CFD Signage Studio (frmSettingCFD)
          </h1>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
            Kelola playlist banner &amp; video promo standby (<code className="font-mono">t_cfd_ads</code>), running text ticker (<code className="font-mono">t_cfd_ticker</code>), dan pengumuman broadcast (<code className="font-mono">t_broadcast_msg</code>).
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => void cfdQ.refetch()}
            className="inline-flex items-center gap-1.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 text-xs font-semibold hover:bg-slate-50 dark:hover:bg-slate-700"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${cfdQ.isFetching ? 'animate-spin' : ''}`} />
            Refresh
          </button>
          <button
            type="button"
            onClick={() => {
              displayWinRef.current = window.open(
                `/display/${encodeURIComponent(terminalId)}`,
                `syspro-display-${terminalId}`,
              );
            }}
            className="inline-flex items-center gap-1.5 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white px-4 py-2 text-xs font-bold shadow-sm"
          >
            <ExternalLink className="h-3.5 w-3.5" />
            Buka Layar Customer Display
          </button>
          <button
            type="button"
            onClick={async () => {
              try {
                if (displayWinRef.current && !displayWinRef.current.closed) {
                  displayWinRef.current.close();
                }
              } catch {
                // ignore
              }
              broadcastCFDClose(terminalId);
              try {
                await backofficeApi.sendDisplayCommand(terminalId, 'CLOSE_DISPLAY');
              } catch {
                // ignore if offline
              }
              setFeedback({ type: 'ok', text: `Sinyal tutup Customer Display (${terminalId}) telah dikirim.` });
            }}
            className="inline-flex items-center gap-1.5 rounded-xl border border-rose-300 dark:border-rose-800 bg-rose-50 dark:bg-rose-950/40 hover:bg-rose-600 hover:text-white text-rose-700 dark:text-rose-300 px-3.5 py-2 text-xs font-bold transition"
          >
            <Power className="h-3.5 w-3.5" />
            Tutup Display
          </button>
        </div>
      </div>

      {/* KPI Summary Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 text-xs">
        <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 px-4 py-3 flex items-center justify-between">
          <div>
            <div className="text-[11px] text-slate-500 dark:text-slate-400">Media Standby (Idle)</div>
            <div className="text-xl font-extrabold text-indigo-600 dark:text-indigo-400">{activeIdleCount}</div>
          </div>
          <Monitor className="h-6 w-6 text-indigo-500/40" />
        </div>
        <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 px-4 py-3 flex items-center justify-between">
          <div>
            <div className="text-[11px] text-slate-500 dark:text-slate-400">Media Panel Samping</div>
            <div className="text-xl font-extrabold text-emerald-600 dark:text-emerald-400">{activeSideCount}</div>
          </div>
          <ImageIcon className="h-6 w-6 text-emerald-500/40" />
        </div>
        <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 px-4 py-3 flex items-center justify-between">
          <div>
            <div className="text-[11px] text-slate-500 dark:text-slate-400">Running Ticker Aktif</div>
            <div className="text-xl font-extrabold text-amber-600 dark:text-amber-400">{activeTickerCount}</div>
          </div>
          <Megaphone className="h-6 w-6 text-amber-500/40" />
        </div>
        <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 px-4 py-3 flex items-center justify-between">
          <div>
            <div className="text-[11px] text-slate-500 dark:text-slate-400">Interval Slide Standby</div>
            <div className="text-xl font-extrabold text-slate-900 dark:text-white">{intervalSec} dtk</div>
          </div>
          <Clock className="h-6 w-6 text-slate-400/50" />
        </div>
      </div>

      {feedback && (
        <div
          className={`rounded-xl border px-4 py-2.5 text-xs font-semibold flex items-center gap-2 ${
            feedback.type === 'ok'
              ? 'bg-emerald-50 dark:bg-emerald-950/50 border-emerald-200 dark:border-emerald-800 text-emerald-800 dark:text-emerald-300'
              : 'bg-rose-50 dark:bg-rose-950/50 border-rose-200 dark:border-rose-800 text-rose-800 dark:text-rose-300'
          }`}
        >
          <CheckCircle2 className="h-4 w-4 shrink-0" />
          <span>{feedback.text}</span>
        </div>
      )}

      {/* Studio Tabs */}
      <div className="flex flex-wrap gap-1.5 rounded-2xl border border-slate-200 dark:border-slate-800 bg-slate-100/80 dark:bg-slate-900 p-1.5 text-xs">
        {[
          { key: 'media' as const, label: `1. Media Promo [${ads.length}]`, icon: ImageIcon },
          {
            key: 'templates' as const,
            label: `2. Template & Jadwal Tema [${(cfd?.templates ?? []).length}]`,
            icon: Palette,
          },
          { key: 'ticker' as const, label: `3. Ticker & Broadcast [${tickers.length + broadcasts.length}]`, icon: Megaphone },
          { key: 'preview' as const, label: '4. Standby, QR & Live Preview', icon: Monitor },
        ].map((t) => {
          const Icon = t.icon;
          return (
            <button
              key={t.key}
              type="button"
              onClick={() => setActiveTab(t.key)}
              className={`flex-1 min-w-[175px] inline-flex items-center justify-center gap-2 rounded-xl px-3.5 py-2.5 font-bold transition ${
                activeTab === t.key
                  ? 'bg-white dark:bg-slate-800 text-indigo-600 dark:text-indigo-400 shadow-sm ring-1 ring-slate-200 dark:ring-slate-700'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
              }`}
            >
              <Icon className="h-4 w-4" />
              {t.label}
            </button>
          );
        })}
      </div>

      {/* TAB 2: TEMPLATE TEMATIK, LAYOUT EDITOR & JADWAL HARI BESAR */}
      {activeTab === 'templates' && (
        <CFDTemplateStudioPanel
          terminalId={terminalId}
          templates={cfd?.templates ?? []}
          schedules={cfd?.schedules ?? []}
          activeTemplateId={cfd?.active_template?.id}
          activeScheduleName={cfd?.active_schedule_name}
          onChanged={() => {
            setPreviewKey((k) => k + 1);
            void cfdQ.refetch();
          }}
          onFeedback={setFeedback}
        />
      )}

      {/* TAB 1: MEDIA & BANNER PROMO */}
      {activeTab === 'media' && (
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-5 text-xs">
          {/* Upload & Targeting Card */}
          <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-4 shadow-sm h-fit">
            <h2 className="text-sm font-extrabold text-slate-900 dark:text-white border-b border-slate-100 dark:border-slate-800 pb-2">
              Tambah Media Promo CFD
            </h2>

            {/* Source Mode Switcher */}
            <div className="grid grid-cols-2 gap-1.5 rounded-xl bg-slate-100 dark:bg-slate-800 p-1">
              <button
                type="button"
                onClick={() => setSourceMode('upload')}
                className={`flex items-center justify-center gap-1.5 rounded-lg py-1.5 font-bold transition ${
                  sourceMode === 'upload'
                    ? 'bg-white dark:bg-slate-900 text-indigo-600 dark:text-indigo-400 shadow-sm'
                    : 'text-slate-500 hover:text-slate-800 dark:hover:text-slate-200'
                }`}
              >
                <Upload className="h-3.5 w-3.5" /> Upload File
              </button>
              <button
                type="button"
                onClick={() => setSourceMode('url')}
                className={`flex items-center justify-center gap-1.5 rounded-lg py-1.5 font-bold transition ${
                  sourceMode === 'url'
                    ? 'bg-white dark:bg-slate-900 text-rose-600 dark:text-rose-400 shadow-sm'
                    : 'text-slate-500 hover:text-slate-800 dark:hover:text-slate-200'
                }`}
              >
                <Youtube className="h-3.5 w-3.5" /> YouTube / URL
              </button>
            </div>

            {sourceMode === 'upload' ? (
              <div className="space-y-2">
                <label className="font-semibold text-slate-600 dark:text-slate-300">File Gambar / Video Promo</label>
                <input
                  ref={fileInputRef}
                  type="file"
                  accept="image/png,image/jpeg,image/webp,image/gif,image/svg+xml,video/mp4,video/webm"
                  onChange={handleUploadMedia}
                  className="hidden"
                />
                <button
                  type="button"
                  disabled={uploading}
                  onClick={() => fileInputRef.current?.click()}
                  className="w-full rounded-xl border-2 border-dashed border-indigo-300 dark:border-indigo-700 bg-indigo-50/50 dark:bg-indigo-950/30 hover:bg-indigo-50 dark:hover:bg-indigo-950/50 p-4 text-center space-y-1.5 transition"
                >
                  <Upload className="h-6 w-6 text-indigo-600 dark:text-indigo-400 mx-auto" />
                  <div className="font-bold text-indigo-700 dark:text-indigo-300">
                    {uploading ? 'Mengunggah media...' : 'Klik untuk Upload Gambar / Video'}
                  </div>
                  <div className="text-[10px] text-slate-500">PNG, JPG, WEBP, GIF, MP4, WEBM (maks. 30 MB)</div>
                </button>
              </div>
            ) : (
              <div className="space-y-2">
                <label className="font-semibold text-slate-600 dark:text-slate-300">
                  Link YouTube, Vimeo, Google Drive, atau Video/Gambar URL *
                </label>
                <input
                  value={mediaUrl}
                  onChange={(e) => {
                    const val = e.target.value;
                    setMediaUrl(val);
                    const parsed = parseCFDMedia(val);
                    if (!slotName.trim() && parsed.kind === 'youtube') {
                      setSlotName(`Video Promo YouTube (${parsed.videoId})`);
                    } else if (!slotName.trim() && parsed.kind === 'youtube_playlist') {
                      setSlotName('Playlist Video YouTube');
                    }
                  }}
                  placeholder="https://www.youtube.com/watch?v=... atau https://server/promo.mp4"
                  className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 font-mono text-[11px]"
                />
                <div className="text-[10px] text-slate-500 dark:text-slate-400 leading-relaxed">
                  Mendukung: <strong>YouTube</strong> (Watch, Shorts, Live, Playlist), <strong>Vimeo</strong>, <strong>Google Drive</strong>, serta <strong>Direct Video URL</strong> (<code>.mp4</code>/<code>.webm</code> atau tambahkan <code>#video</code> di akhir URL tanpa ekstensi).
                </div>
              </div>
            )}

            {/* Live Draft Preview + Auto-Detected Media Badge */}
            {mediaUrl.trim() && (
              <div className="space-y-1.5">
                <div className="flex items-center justify-between text-[10px]">
                  <span className="font-semibold text-slate-500">Preview Media Terdeteksi</span>
                  <span className="inline-flex items-center gap-1 rounded-full bg-indigo-100 dark:bg-indigo-950 text-indigo-700 dark:text-indigo-300 px-2 py-0.5 font-bold">
                    {draftMedia.kind === 'youtube' || draftMedia.kind === 'youtube_playlist' ? (
                      <Youtube className="h-3 w-3 text-rose-500" />
                    ) : draftMedia.kind === 'video' || draftMedia.kind === 'vimeo' ? (
                      <Film className="h-3 w-3 text-amber-500" />
                    ) : (
                      <Globe className="h-3 w-3 text-indigo-500" />
                    )}
                    {draftMedia.label}
                  </span>
                </div>
                <div className="rounded-xl overflow-hidden border border-slate-200 dark:border-slate-700 bg-slate-950 h-40 flex items-center justify-center">
                  {draftMedia.kind === 'video' ? (
                    <video src={resolveProductImageUrl(mediaUrl)} muted autoPlay loop playsInline className="h-full w-full object-contain" />
                  ) : draftMedia.kind === 'youtube' ||
                    draftMedia.kind === 'youtube_playlist' ||
                    draftMedia.kind === 'vimeo' ||
                    draftMedia.kind === 'iframe' ? (
                    <iframe
                      src={draftMedia.embedUrl}
                      title="Preview Video URL"
                      allow="autoplay; encrypted-media; picture-in-picture"
                      referrerPolicy="strict-origin-when-cross-origin"
                      className="h-full w-full border-0"
                    />
                  ) : (
                    <img src={resolveProductImageUrl(mediaUrl)} alt="Preview" className="h-full w-full object-contain" />
                  )}
                </div>
              </div>
            )}

            <div>
              <label className="font-semibold text-slate-600 dark:text-slate-300">Judul / Nama Slot Promo *</label>
              <input
                value={slotName}
                maxLength={200}
                onChange={(e) => setSlotName(e.target.value)}
                placeholder="Promo Ramadhan Diskon 30%"
                className="mt-1 w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2"
              />
            </div>

            {sourceMode === 'upload' && (
              <div>
                <label className="font-semibold text-slate-600 dark:text-slate-300">Path / URL Media Tersimpan</label>
                <input
                  value={mediaUrl}
                  onChange={(e) => setMediaUrl(e.target.value)}
                  placeholder="/uploads/cfd/... atau https://..."
                  className="mt-1 w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 font-mono text-[11px]"
                />
              </div>
            )}

            {/* Target Level (Legacy frmSettingCFD NullMeansAll) */}
            <div className="grid grid-cols-2 gap-2.5">
              <div>
                <label className="font-semibold text-slate-600 dark:text-slate-300">Level Target</label>
                <select
                  value={targetLevel}
                  onChange={(e) => {
                    const lv = e.target.value as 'GLOBAL' | 'ENTITY' | 'BRANCH' | 'OUTLET';
                    setTargetLevel(lv);
                    setTargetId(lv === 'GLOBAL' ? 'ALL' : '');
                  }}
                  className="mt-1 w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-2.5 py-2"
                >
                  <option value="GLOBAL">GLOBAL (Semua)</option>
                  <option value="ENTITY">ENTITY</option>
                  <option value="BRANCH">BRANCH</option>
                  <option value="OUTLET">OUTLET</option>
                </select>
              </div>
              <div>
                <label className="font-semibold text-slate-600 dark:text-slate-300">Target ID</label>
                {targetLevel === 'GLOBAL' ? (
                  <input
                    disabled
                    value="ALL"
                    className="mt-1 w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-100 dark:bg-slate-800 px-2.5 py-2 font-mono text-slate-500"
                  />
                ) : targetLevel === 'OUTLET' && (orgQ.data?.outlets ?? []).length > 0 ? (
                  <select
                    value={targetId}
                    onChange={(e) => setTargetId(e.target.value)}
                    className="mt-1 w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-2.5 py-2"
                  >
                    <option value="">-- Pilih Outlet --</option>
                    {orgQ.data!.outlets.map((o) => (
                      <option key={o.outlet_id} value={String(o.outlet_id)}>
                        {o.outlet_code} — {o.outlet_name}
                      </option>
                    ))}
                  </select>
                ) : targetLevel === 'BRANCH' && (orgQ.data?.branches ?? []).length > 0 ? (
                  <select
                    value={targetId}
                    onChange={(e) => setTargetId(e.target.value)}
                    className="mt-1 w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-2.5 py-2"
                  >
                    <option value="">-- Pilih Cabang --</option>
                    {orgQ.data!.branches.map((b) => (
                      <option key={b.branch_id} value={String(b.branch_id)}>
                        {b.branch_name}
                      </option>
                    ))}
                  </select>
                ) : targetLevel === 'ENTITY' && (orgQ.data?.entities ?? []).length > 0 ? (
                  <select
                    value={targetId}
                    onChange={(e) => setTargetId(e.target.value)}
                    className="mt-1 w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-2.5 py-2"
                  >
                    <option value="">-- Pilih Entity --</option>
                    {orgQ.data!.entities.map((en) => (
                      <option key={en.entity_id} value={String(en.entity_id)}>
                        {en.entity_name}
                      </option>
                    ))}
                  </select>
                ) : (
                  <input
                    value={targetId}
                    onChange={(e) => setTargetId(e.target.value)}
                    placeholder="ID Target"
                    className="mt-1 w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-2.5 py-2 font-mono"
                  />
                )}
              </div>
            </div>

            {/* Dayparting & Date Scheduling */}
            <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-800/40 p-3 space-y-2.5">
              <div className="flex items-center justify-between gap-2">
                <span className="font-bold text-slate-700 dark:text-slate-200 inline-flex items-center gap-1">
                  <CalendarClock className="h-3.5 w-3.5 text-indigo-500" />
                  Jadwal Tayang (Opsional)
                </span>
                <div className="flex gap-1">
                  {[
                    { label: '24 Jam', st: '', et: '' },
                    { label: 'Pagi', st: '07:00', et: '12:00' },
                    { label: 'Siang', st: '12:00', et: '17:00' },
                    { label: 'Sore', st: '17:00', et: '22:00' },
                  ].map((p) => (
                    <button
                      key={p.label}
                      type="button"
                      onClick={() => {
                        setStartTime(p.st);
                        setEndTime(p.et);
                      }}
                      className={`px-1.5 py-0.5 rounded text-[10px] font-bold border ${
                        startTime === p.st && endTime === p.et
                          ? 'bg-indigo-600 text-white border-indigo-600'
                          : 'bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-700 text-slate-500'
                      }`}
                    >
                      {p.label}
                    </button>
                  ))}
                </div>
              </div>
              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="text-[10px] text-slate-500">Mulai Tanggal</label>
                  <input
                    type="date"
                    value={startDate}
                    onChange={(e) => setStartDate(e.target.value)}
                    className="mt-0.5 w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-2 py-1 text-[11px]"
                  />
                </div>
                <div>
                  <label className="text-[10px] text-slate-500">Sampai Tanggal</label>
                  <input
                    type="date"
                    value={endDate}
                    onChange={(e) => setEndDate(e.target.value)}
                    className="mt-0.5 w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-2 py-1 text-[11px]"
                  />
                </div>
                <div>
                  <label className="text-[10px] text-slate-500">Jam Mulai</label>
                  <input
                    type="time"
                    value={startTime}
                    onChange={(e) => setStartTime(e.target.value)}
                    className="mt-0.5 w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-2 py-1 text-[11px]"
                  />
                </div>
                <div>
                  <label className="text-[10px] text-slate-500">Jam Selesai</label>
                  <input
                    type="time"
                    value={endTime}
                    onChange={(e) => setEndTime(e.target.value)}
                    className="mt-0.5 w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-2 py-1 text-[11px]"
                  />
                </div>
              </div>
            </div>

            <div className="space-y-2 pt-1">
              <label className="flex items-center gap-2 font-semibold cursor-pointer">
                <input
                  type="checkbox"
                  checked={showIdle}
                  onChange={(e) => setShowIdle(e.target.checked)}
                  className="rounded border-slate-300 text-indigo-600"
                />
                Tampilkan pada Layar Standby / Idle (`show_idle`)
              </label>
              <label className="flex items-center gap-2 font-semibold cursor-pointer">
                <input
                  type="checkbox"
                  checked={showSide}
                  onChange={(e) => setShowSide(e.target.checked)}
                  className="rounded border-slate-300 text-indigo-600"
                />
                Tampilkan di Panel Samping saat Transaksi (`show_side`)
              </label>
            </div>

            <button
              type="button"
              disabled={saving || uploading || !slotName.trim() || !mediaUrl.trim()}
              onClick={() => void handleAddAd()}
              className="w-full inline-flex items-center justify-center gap-1.5 rounded-xl bg-indigo-600 hover:bg-indigo-700 disabled:opacity-50 text-white py-2.5 font-bold shadow-sm"
            >
              <Plus className="h-4 w-4" />
              {saving ? 'Menyimpan...' : 'Tambahkan ke Playlist CFD'}
            </button>
          </div>

          {/* Visual Playlist Grid (Drag & Drop Reorderable) */}
          <div className="lg:col-span-2 space-y-3">
            {ads.length > 1 && (
              <div className="rounded-xl bg-indigo-50/70 dark:bg-indigo-950/30 border border-indigo-200/70 dark:border-indigo-800/60 px-3.5 py-2 text-[11px] text-indigo-700 dark:text-indigo-300 flex items-center justify-between gap-2">
                <span className="inline-flex items-center gap-1.5 font-semibold">
                  <GripVertical className="h-3.5 w-3.5" />
                  Seret kartu (Drag &amp; Drop) atau gunakan tombol panah untuk mengatur urutan tayang playlist.
                </span>
                <span className="font-mono font-bold shrink-0">{ads.length} Slide</span>
              </div>
            )}
            {ads.length === 0 ? (
              <div className="rounded-2xl border border-dashed border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 p-12 text-center space-y-2 text-slate-400">
                <ImageIcon className="h-10 w-10 mx-auto opacity-40" />
                <div className="font-bold text-slate-600 dark:text-slate-300">Belum ada media promo di playlist CFD</div>
                <p>Upload gambar banner (16:9 / 4:3), video promo MP4, atau paste link YouTube di panel kiri untuk tampil saat layar Customer Display standby.</p>
              </div>
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                {ads.map((a, idx) => {
                  const parsed = parseCFDMedia(a.media_url);
                  const isYT = parsed.kind === 'youtube' || parsed.kind === 'youtube_playlist';
                  const isVid = parsed.kind === 'video';
                  const isExtEmbed = parsed.kind === 'vimeo' || parsed.kind === 'iframe';
                  const isEditingSched = editingSchedId === a.id;
                  return (
                    <div
                      key={a.id}
                      draggable
                      onDragStart={() => setDraggedAdId(a.id)}
                      onDragOver={(e) => e.preventDefault()}
                      onDrop={() => void handleDropOnAd(a.id)}
                      onDragEnd={() => setDraggedAdId(null)}
                      className={`rounded-2xl border overflow-hidden bg-white dark:bg-slate-900 shadow-sm flex flex-col transition cursor-grab active:cursor-grabbing ${
                        draggedAdId === a.id
                          ? 'ring-2 ring-indigo-500 opacity-75'
                          : a.is_active
                            ? 'border-slate-200 dark:border-slate-800'
                            : 'border-slate-200/60 dark:border-slate-800/60 opacity-65'
                      }`}
                    >
                      <div className="relative h-40 bg-slate-950 flex items-center justify-center overflow-hidden">
                        {isVid ? (
                          <video
                            src={resolveProductImageUrl(a.media_url)}
                            muted
                            loop
                            autoPlay
                            playsInline
                            className="h-full w-full object-contain"
                          />
                        ) : isYT ? (
                          parsed.thumbnailUrl ? (
                            <div className="relative h-full w-full flex items-center justify-center">
                              <img
                                src={parsed.thumbnailUrl}
                                alt={a.slot_name}
                                className="h-full w-full object-cover opacity-85"
                              />
                              <div className="absolute inset-0 flex items-center justify-center bg-black/25">
                                <div className="rounded-full bg-rose-600/95 p-3 text-white shadow-lg">
                                  <PlayCircle className="h-7 w-7" />
                                </div>
                              </div>
                            </div>
                          ) : (
                            <div className="flex flex-col items-center gap-1.5 text-rose-400">
                              <Youtube className="h-10 w-10" />
                              <span className="text-[11px] font-bold">YouTube Playlist</span>
                            </div>
                          )
                        ) : isExtEmbed ? (
                          <div className="flex flex-col items-center gap-1.5 text-sky-400">
                            <PlayCircle className="h-10 w-10" />
                            <span className="text-[11px] font-bold">{parsed.label}</span>
                          </div>
                        ) : (
                          <img
                            src={resolveProductImageUrl(a.media_url)}
                            alt={a.slot_name}
                            className="h-full w-full object-contain"
                          />
                        )}
                        <span className="absolute top-2 left-2 inline-flex items-center gap-1 rounded-full bg-slate-900/85 backdrop-blur px-2.5 py-0.5 text-[10px] font-bold text-white border border-white/10">
                          <span className="text-indigo-300 font-mono">#{idx + 1}</span>
                          {isYT ? (
                            <Youtube className="h-3 w-3 text-rose-400" />
                          ) : isVid || isExtEmbed ? (
                            <Film className="h-3 w-3 text-amber-400" />
                          ) : (
                            <ImageIcon className="h-3 w-3 text-indigo-400" />
                          )}
                          {parsed.label}
                        </span>
                        <div className="absolute top-2 right-2 flex items-center gap-1">
                          <button
                            type="button"
                            disabled={idx === 0}
                            onClick={() => void handleMoveAd(idx, -1)}
                            title="Geser Naik"
                            className="p-1.5 rounded-lg bg-slate-900/85 hover:bg-slate-800 disabled:opacity-30 text-white shadow"
                          >
                            <ArrowUp className="h-3 w-3" />
                          </button>
                          <button
                            type="button"
                            disabled={idx === ads.length - 1}
                            onClick={() => void handleMoveAd(idx, 1)}
                            title="Geser Turun"
                            className="p-1.5 rounded-lg bg-slate-900/85 hover:bg-slate-800 disabled:opacity-30 text-white shadow"
                          >
                            <ArrowDown className="h-3 w-3" />
                          </button>
                          <button
                            type="button"
                            onClick={() => void handleDeleteAd(a)}
                            title="Hapus Media"
                            className="p-1.5 rounded-lg bg-rose-600/90 hover:bg-rose-700 text-white shadow"
                          >
                            <Trash2 className="h-3 w-3" />
                          </button>
                        </div>
                      </div>
                      <div className="p-3.5 space-y-2.5 flex-1 flex flex-col justify-between">
                        <div className="space-y-1">
                          <div className="flex items-center justify-between gap-2">
                            <div className="font-bold text-slate-900 dark:text-white truncate">{a.slot_name}</div>
                            <span className="text-[10px] font-mono text-slate-400 shrink-0">
                              {a.target_level}:{a.target_id}
                            </span>
                          </div>
                          <div className="text-[10px] font-mono text-slate-400 truncate">{a.file_name || a.media_url}</div>
                          <div className="flex items-center justify-between gap-2 pt-0.5">
                            <span className="inline-flex items-center gap-1 text-[10px] font-semibold text-indigo-600 dark:text-indigo-400">
                              <CalendarClock className="h-3 w-3" />
                              {formatScheduleSummary(a)}
                            </span>
                            <button
                              type="button"
                              onClick={() => {
                                if (isEditingSched) {
                                  setEditingSchedId(null);
                                } else {
                                  setEditingSchedId(a.id);
                                  setSchedDraft({
                                    start_date: a.start_date ?? '',
                                    end_date: a.end_date ?? '',
                                    start_time: a.start_time ?? '',
                                    end_time: a.end_time ?? '',
                                  });
                                }
                              }}
                              className="text-[10px] font-bold text-slate-500 hover:text-indigo-600 underline"
                            >
                              {isEditingSched ? 'Tutup' : 'Atur Jadwal'}
                            </button>
                          </div>
                          {isEditingSched && (
                            <div className="mt-2 rounded-xl border border-indigo-200 dark:border-indigo-800 bg-indigo-50/50 dark:bg-indigo-950/30 p-2.5 space-y-2">
                              <div className="grid grid-cols-2 gap-1.5">
                                <input
                                  type="date"
                                  value={schedDraft.start_date}
                                  onChange={(e) => setSchedDraft((s) => ({ ...s, start_date: e.target.value }))}
                                  className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-2 py-1 text-[10px]"
                                />
                                <input
                                  type="date"
                                  value={schedDraft.end_date}
                                  onChange={(e) => setSchedDraft((s) => ({ ...s, end_date: e.target.value }))}
                                  className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-2 py-1 text-[10px]"
                                />
                                <input
                                  type="time"
                                  value={schedDraft.start_time}
                                  onChange={(e) => setSchedDraft((s) => ({ ...s, start_time: e.target.value }))}
                                  className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-2 py-1 text-[10px]"
                                />
                                <input
                                  type="time"
                                  value={schedDraft.end_time}
                                  onChange={(e) => setSchedDraft((s) => ({ ...s, end_time: e.target.value }))}
                                  className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-2 py-1 text-[10px]"
                                />
                              </div>
                              <div className="flex justify-end gap-1.5">
                                <button
                                  type="button"
                                  onClick={() => setSchedDraft({ start_date: '', end_date: '', start_time: '', end_time: '' })}
                                  className="px-2 py-1 rounded-lg border border-slate-300 dark:border-slate-700 text-[10px] font-semibold"
                                >
                                  Reset 24 Jam
                                </button>
                                <button
                                  type="button"
                                  onClick={async () => {
                                    await handleUpdateAdField(a, schedDraft);
                                    setEditingSchedId(null);
                                  }}
                                  className="px-2.5 py-1 rounded-lg bg-indigo-600 text-white text-[10px] font-bold"
                                >
                                  Simpan Jadwal
                                </button>
                              </div>
                            </div>
                          )}
                        </div>
                        <div className="flex flex-wrap items-center gap-1.5 pt-1">
                          <button
                            type="button"
                            onClick={() => void handleUpdateAdField(a, { show_idle: !a.show_idle })}
                            className={`px-2.5 py-1 rounded-lg text-[10px] font-bold border transition ${
                              a.show_idle
                                ? 'bg-indigo-50 dark:bg-indigo-950 border-indigo-300 dark:border-indigo-700 text-indigo-700 dark:text-indigo-300'
                                : 'bg-slate-50 dark:bg-slate-800 border-slate-200 dark:border-slate-700 text-slate-400'
                            }`}
                          >
                            {a.show_idle ? '✓ Standby/Idle' : 'Standby Off'}
                          </button>
                          <button
                            type="button"
                            onClick={() => void handleUpdateAdField(a, { show_side: !a.show_side })}
                            className={`px-2.5 py-1 rounded-lg text-[10px] font-bold border transition ${
                              a.show_side
                                ? 'bg-sky-50 dark:bg-sky-950 border-sky-300 dark:border-sky-700 text-sky-700 dark:text-sky-300'
                                : 'bg-slate-50 dark:bg-slate-800 border-slate-200 dark:border-slate-700 text-slate-400'
                            }`}
                          >
                            {a.show_side ? '✓ Panel Samping' : 'Samping Off'}
                          </button>
                          <button
                            type="button"
                            onClick={() => void handleUpdateAdField(a, { is_active: !a.is_active })}
                            className={`ml-auto px-2.5 py-1 rounded-full text-[10px] font-bold ${
                              a.is_active
                                ? 'bg-emerald-100 dark:bg-emerald-950 text-emerald-700 dark:text-emerald-300'
                                : 'bg-slate-200 dark:bg-slate-800 text-slate-500'
                            }`}
                          >
                            {a.is_active ? 'Aktif' : 'Non-Aktif'}
                          </button>
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      )}

      {/* TAB 2: TICKER & BROADCAST */}
      {activeTab === 'ticker' && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-5 text-xs">
          {/* Running Text Ticker */}
          <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-4 shadow-sm">
            <div>
              <h2 className="text-sm font-extrabold text-slate-900 dark:text-white">Running Text Ticker (`t_cfd_ticker`)</h2>
              <p className="text-[11px] text-slate-500 dark:text-slate-400">
                Teks promo berjalan mulus di baris bawah Customer Display (baik saat standby maupun transaksi).
              </p>
            </div>
            <div className="space-y-2">
              <textarea
                rows={2}
                value={newTickerMsg}
                onChange={(e) => setNewTickerMsg(e.target.value)}
                placeholder="Contoh: Selamat datang di Syaamil Store! Promo Diskon 20% khusus member hari ini..."
                className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2"
              />
              <button
                type="button"
                disabled={!newTickerMsg.trim()}
                onClick={async () => {
                  if (!newTickerMsg.trim()) return;
                  await backofficeApi.upsertCFDTicker({ message: newTickerMsg.trim(), is_active: true });
                  setNewTickerMsg('');
                  setFeedback({ type: 'ok', text: 'Running Text Ticker ditambahkan.' });
                  setPreviewKey((k) => k + 1);
                  notifyCFDSignageUpdated();
                  void cfdQ.refetch();
                }}
                className="inline-flex items-center gap-1.5 rounded-xl bg-indigo-600 hover:bg-indigo-700 disabled:opacity-40 text-white px-4 py-2 font-bold"
              >
                <Plus className="h-3.5 w-3.5" /> Tambah Running Text
              </button>
            </div>
            <div className="divide-y divide-slate-100 dark:divide-slate-800">
              {tickers.length === 0 ? (
                <div className="py-6 text-center text-slate-400">Belum ada running text ticker.</div>
              ) : (
                tickers.map((t) => (
                  <div key={t.id} className="py-2.5 flex items-center justify-between gap-3">
                    <div className="text-slate-700 dark:text-slate-200 leading-snug">{t.message}</div>
                    <div className="flex items-center gap-1.5 shrink-0">
                      <button
                        type="button"
                        onClick={async () => {
                          await backofficeApi.upsertCFDTicker({ id: t.id, message: t.message, is_active: !t.is_active });
                          setPreviewKey((k) => k + 1);
                          notifyCFDSignageUpdated();
                          void cfdQ.refetch();
                        }}
                        className={`px-2.5 py-0.5 rounded-full text-[10px] font-bold ${
                          t.is_active
                            ? 'bg-emerald-100 dark:bg-emerald-950 text-emerald-700 dark:text-emerald-300'
                            : 'bg-slate-200 dark:bg-slate-800 text-slate-500'
                        }`}
                      >
                        {t.is_active ? 'Aktif' : 'Off'}
                      </button>
                      <button
                        type="button"
                        onClick={async () => {
                          await backofficeApi.deleteCFDTicker(t.id);
                          setPreviewKey((k) => k + 1);
                          notifyCFDSignageUpdated();
                          void cfdQ.refetch();
                        }}
                        className="p-1 rounded-lg text-rose-500 hover:bg-rose-50 dark:hover:bg-rose-950"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </div>
                ))
              )}
            </div>
          </div>

          {/* Broadcast Pengumuman */}
          <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-4 shadow-sm">
            <div>
              <h2 className="text-sm font-extrabold text-slate-900 dark:text-white flex items-center gap-1.5">
                <Megaphone className="h-4 w-4 text-amber-500" />
                Pengumuman Broadcast Standby (`t_broadcast_msg`)
              </h2>
              <p className="text-[11px] text-slate-500 dark:text-slate-400">
                Tampil sebagai kartu pengumuman utama di layar Standby Customer Display (misal info event, flash sale, atau pembayaran).
              </p>
            </div>
            <div className="space-y-2">
              <textarea
                rows={2}
                value={newBroadcastMsg}
                onChange={(e) => setNewBroadcastMsg(e.target.value)}
                placeholder="Contoh: Cashback 10% pembayaran QRIS hari ini — tanyakan pada kasir kami!"
                className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2"
              />
              <button
                type="button"
                disabled={!newBroadcastMsg.trim()}
                onClick={async () => {
                  if (!newBroadcastMsg.trim()) return;
                  await backofficeApi.upsertBroadcastMsg({ message_text: newBroadcastMsg.trim(), is_active: true });
                  setNewBroadcastMsg('');
                  setFeedback({ type: 'ok', text: 'Pesan broadcast ditambahkan.' });
                  setPreviewKey((k) => k + 1);
                  notifyCFDSignageUpdated();
                  void cfdQ.refetch();
                }}
                className="inline-flex items-center gap-1.5 rounded-xl bg-amber-600 hover:bg-amber-700 disabled:opacity-40 text-white px-4 py-2 font-bold"
              >
                <Plus className="h-3.5 w-3.5" /> Tambah Broadcast
              </button>
            </div>
            <div className="divide-y divide-slate-100 dark:divide-slate-800">
              {broadcasts.length === 0 ? (
                <div className="py-6 text-center text-slate-400">Belum ada pengumuman broadcast.</div>
              ) : (
                broadcasts.map((b) => (
                  <div key={b.id} className="py-2.5 flex items-center justify-between gap-3">
                    <div className="text-slate-700 dark:text-slate-200 leading-snug">{b.message_text}</div>
                    <div className="flex items-center gap-1.5 shrink-0">
                      <button
                        type="button"
                        onClick={async () => {
                          await backofficeApi.upsertBroadcastMsg({ id: b.id, message_text: b.message_text, is_active: !b.is_active });
                          setPreviewKey((k) => k + 1);
                          notifyCFDSignageUpdated();
                          void cfdQ.refetch();
                        }}
                        className={`px-2.5 py-0.5 rounded-full text-[10px] font-bold ${
                          b.is_active
                            ? 'bg-emerald-100 dark:bg-emerald-950 text-emerald-700 dark:text-emerald-300'
                            : 'bg-slate-200 dark:bg-slate-800 text-slate-500'
                        }`}
                      >
                        {b.is_active ? 'Aktif' : 'Off'}
                      </button>
                      <button
                        type="button"
                        onClick={async () => {
                          await backofficeApi.deleteBroadcastMsg(b.id);
                          setPreviewKey((k) => k + 1);
                          notifyCFDSignageUpdated();
                          void cfdQ.refetch();
                        }}
                        className="p-1 rounded-lg text-rose-500 hover:bg-rose-50 dark:hover:bg-rose-950"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </div>
                ))
              )}
            </div>
          </div>
        </div>
      )}

      {/* TAB 3: STANDBY CONFIG, QR E-RECEIPT & FEEDBACK, LIVE EMBEDDED PREVIEW */}
      {activeTab === 'preview' && (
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
                  onClick={() => setPreviewKey((k) => k + 1)}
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
                    onChange={(e) => setIntervalSec(Math.max(2, Math.min(60, Number(e.target.value) || 6)))}
                    className="mt-1 w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 font-mono font-bold"
                  />
                </div>
                <div>
                  <label className="font-semibold text-slate-600 dark:text-slate-300 block">
                    URL Survei Kustom (Kosongkan = E-Receipt &amp; Rating Bawaan)
                  </label>
                  <input
                    value={feedbackBaseUrl}
                    onChange={(e) => setFeedbackBaseUrl(e.target.value)}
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
                    Setelah pembayaran selesai, pelanggan dapat scan QR untuk melihat struk digital (`/rate/:kode`) dan memberi bintang 1–5.
                  </div>
                </div>
                <input
                  type="checkbox"
                  checked={showThankYouQR}
                  onChange={(e) => setShowThankYouQR(e.target.checked)}
                  className="h-4 w-4 rounded border-slate-300 text-indigo-600"
                />
              </label>

              <div className="flex justify-end">
                <button
                  type="button"
                  disabled={saving}
                  onClick={() => void handleSavePrefs()}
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
                    {(feedbackQ.data?.average_rating ?? 0).toFixed(1)} <span className="text-xs font-semibold">/ 5.0</span>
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
      )}
    </div>
  );
}
