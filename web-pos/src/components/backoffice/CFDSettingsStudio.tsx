import { useRef, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import {
  AlertTriangle,
  CheckCircle2,
  Clock,
  ExternalLink,
  Image as ImageIcon,
  Megaphone,
  Monitor,
  Palette,
  Power,
  RefreshCw,
  Sparkles,
} from 'lucide-react';
import { APIError } from '../../lib/api';
import { backofficeApi } from '../../lib/backofficeApi';
import { closeCustomerDisplayWindow, openCustomerDisplayWindow } from '../../lib/cfdDisplay';
import { broadcastCFDClose, notifyCFDSignageUpdated } from '../../lib/cfdMedia';
import { useAuthStore } from '../../store/authStore';
import { CFDTemplateStudioPanel } from './CFDTemplateStudioPanel';
import { CFDMediaPlaylistTab } from './cfd/CFDMediaPlaylistTab';
import { CFDTickerBroadcastTab } from './cfd/CFDTickerBroadcastTab';
import { CFDPreviewFeedbackTab } from './cfd/CFDPreviewFeedbackTab';

type CFDStudioTab = 'media' | 'templates' | 'ticker' | 'preview';

export function CFDSettingsStudio() {
  const { terminalId } = useAuthStore();
  const displayWinRef = useRef<Window | null>(null);

  const [activeTab, setActiveTab] = useState<CFDStudioTab>('media');
  const [feedback, setFeedback] = useState<{ type: 'ok' | 'err' | 'warn'; text: string } | null>(null);
  const [saving, setSaving] = useState(false);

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

  const cfd = cfdQ.data;
  const ads = cfd?.ads ?? [];
  const tickers = cfd?.tickers ?? [];
  const broadcasts = cfd?.broadcasts ?? [];

  const activeIdleCount = ads.filter((a) => a.is_active && a.show_idle).length;
  const activeSideCount = ads.filter((a) => a.is_active && a.show_side).length;
  const activeTickerCount = tickers.filter((t) => t.is_active).length;

  const handleSignageMutated = () => {
    setPreviewKey((k) => k + 1);
    notifyCFDSignageUpdated();
    void cfdQ.refetch();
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
      setFeedback({ type: 'ok', text: 'Preferensi CFD & QR E-Receipt berhasil disimpan.' });
      handleSignageMutated();
    } catch (err) {
      setFeedback({ type: 'err', text: err instanceof APIError ? err.message : 'Gagal menyimpan preferensi CFD.' });
    } finally {
      setSaving(false);
    }
  };

  const handleOpenDisplay = async () => {
    const result = await openCustomerDisplayWindow(terminalId, displayWinRef.current, {
      autoFullscreen: true,
    });

    if (result.launchedViaBridge) {
      displayWinRef.current = null;
      if (result.status.hasSecondDisplay) {
        setFeedback({
          type: 'ok',
          text: result.fullscreenEntered
            ? `Customer Display (${terminalId}) dibuka Full Screen (F11) di layar kedua.`
            : `Customer Display (${terminalId}) dibuka sebagai jendela baru di layar kedua.`,
        });
      } else {
        setFeedback({
          type: 'warn',
          text: result.status.warning || 'Layar kedua belum terdeteksi — CFD dibuka sebagai jendela terpisah.',
        });
      }
      return;
    }

    if (!result.win) {
      setFeedback({
        type: 'err',
        text: result.error || 'Pop-up diblokir browser. Izinkan Pop-ups & Window management pada pengaturan situs.',
      });
      return;
    }

    displayWinRef.current = result.win;
    setFeedback(
      result.status.hasSecondDisplay
        ? {
          type: 'ok',
          text: result.fullscreenEntered
            ? `Customer Display (${terminalId}) aktif Full Screen di layar kedua.`
            : `Customer Display (${terminalId}) dibuka sebagai jendela baru di layar kedua.`,
        }
        : {
          type: 'warn',
          text: result.status.warning || 'Layar kedua belum terdeteksi — CFD dibuka sebagai jendela terpisah.',
        },
    );
  };

  const handleCloseDisplay = async () => {
    await closeCustomerDisplayWindow(displayWinRef.current);
    displayWinRef.current = null;
    broadcastCFDClose(terminalId);
    try {
      await backofficeApi.sendDisplayCommand(terminalId, 'CLOSE_DISPLAY');
    } catch {
      // ignore if offline
    }
    setFeedback({ type: 'ok', text: `Sinyal tutup Customer Display (${terminalId}) telah dikirim.` });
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
            Kelola playlist banner &amp; video promo standby (<code className="font-mono">t_cfd_ads</code>), running
            text ticker (<code className="font-mono">t_cfd_ticker</code>), dan pengumuman broadcast (
            <code className="font-mono">t_broadcast_msg</code>).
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
            onClick={() => void handleOpenDisplay()}
            className="inline-flex items-center gap-1.5 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white px-4 py-2 text-xs font-bold shadow-sm"
          >
            <ExternalLink className="h-3.5 w-3.5" />
            Buka Layar Customer Display
          </button>
          <button
            type="button"
            onClick={() => void handleCloseDisplay()}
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
          className={`rounded-xl border px-4 py-2.5 text-xs font-semibold flex items-center gap-2 ${feedback.type === 'ok'
              ? 'bg-emerald-50 dark:bg-emerald-950/50 border-emerald-200 dark:border-emerald-800 text-emerald-800 dark:text-emerald-300'
              : feedback.type === 'warn'
                ? 'bg-amber-50 dark:bg-amber-950/50 border-amber-300 dark:border-amber-800 text-amber-800 dark:text-amber-200'
                : 'bg-rose-50 dark:bg-rose-950/50 border-rose-200 dark:border-rose-800 text-rose-800 dark:text-rose-300'
            }`}
        >
          {feedback.type === 'warn' ? (
            <AlertTriangle className="h-4 w-4 shrink-0" />
          ) : (
            <CheckCircle2 className="h-4 w-4 shrink-0" />
          )}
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
          {
            key: 'ticker' as const,
            label: `3. Ticker & Broadcast [${tickers.length + broadcasts.length}]`,
            icon: Megaphone,
          },
          { key: 'preview' as const, label: '4. Standby, QR & Live Preview', icon: Monitor },
        ].map((t) => {
          const Icon = t.icon;
          return (
            <button
              key={t.key}
              type="button"
              onClick={() => setActiveTab(t.key)}
              className={`flex-1 min-w-[175px] inline-flex items-center justify-center gap-2 rounded-xl px-3.5 py-2.5 font-bold transition ${activeTab === t.key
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

      {activeTab === 'media' && (
        <CFDMediaPlaylistTab ads={ads} onChanged={handleSignageMutated} onFeedback={(fb) => setFeedback(fb)} />
      )}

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
          onFeedback={(fb) => setFeedback(fb)}
        />
      )}

      {activeTab === 'ticker' && (
        <CFDTickerBroadcastTab
          tickers={tickers}
          broadcasts={broadcasts}
          onChanged={handleSignageMutated}
          onFeedback={(fb) => setFeedback(fb)}
        />
      )}

      {activeTab === 'preview' && (
        <CFDPreviewFeedbackTab
          terminalId={terminalId}
          intervalSec={intervalSec}
          showThankYouQR={showThankYouQR}
          feedbackBaseUrl={feedbackBaseUrl}
          saving={saving}
          previewKey={previewKey}
          onChangeIntervalSec={setIntervalSec}
          onChangeShowThankYouQR={setShowThankYouQR}
          onChangeFeedbackBaseUrl={setFeedbackBaseUrl}
          onSavePrefs={() => void handleSavePrefs()}
          onReloadPreview={() => setPreviewKey((k) => k + 1)}
        />
      )}
    </div>
  );
}

// import { useRef, useState } from 'react';
// import { Link } from 'react-router-dom';
// import { useQuery } from '@tanstack/react-query';
// import {
//   ArrowRight,
//   CheckCircle2,
//   Clock,
//   ExternalLink,
//   Image as ImageIcon,
//   Megaphone,
//   Monitor,
//   Palette,
//   Power,
//   RefreshCw,
//   Sparkles,
//   Tag,
// } from 'lucide-react';
// import { APIError } from '../../lib/api';
// import { backofficeApi } from '../../lib/backofficeApi';
// import { broadcastCFDClose, notifyCFDSignageUpdated } from '../../lib/cfdMedia';
// import { useAuthStore } from '../../store/authStore';
// import { CFDTemplateStudioPanel } from './CFDTemplateStudioPanel';
// import { CFDMediaPlaylistTab } from './cfd/CFDMediaPlaylistTab';
// import { CFDTickerBroadcastTab } from './cfd/CFDTickerBroadcastTab';
// import { CFDPreviewFeedbackTab } from './cfd/CFDPreviewFeedbackTab';

// type CFDStudioTab = 'media' | 'templates' | 'ticker' | 'preview';

// export function CFDSettingsStudio() {
//   const { terminalId } = useAuthStore();
//   const displayWinRef = useRef<Window | null>(null);

//   const [activeTab, setActiveTab] = useState<CFDStudioTab>('media');
//   const [feedback, setFeedback] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);
//   const [saving, setSaving] = useState(false);

//   // Slide Interval & Thank-You QR Prefs Draft
//   const [intervalSec, setIntervalSec] = useState<number>(6);
//   const [showThankYouQR, setShowThankYouQR] = useState<boolean>(true);
//   const [feedbackBaseUrl, setFeedbackBaseUrl] = useState<string>('');
//   const [previewKey, setPreviewKey] = useState<number>(0);

//   const cfdQ = useQuery({
//     queryKey: ['bo-cfd-manage'],
//     queryFn: async () => {
//       const data = await backofficeApi.manageCFDSignage();
//       if (data.idle_interval_sec && data.idle_interval_sec >= 2) {
//         setIntervalSec(data.idle_interval_sec);
//       }
//       setShowThankYouQR(data.show_thankyou_qr !== false);
//       setFeedbackBaseUrl(data.feedback_base_url ?? '');
//       return data;
//     },
//   });

//   const cfd = cfdQ.data;
//   const ads = cfd?.ads ?? [];
//   const tickers = cfd?.tickers ?? [];
//   const broadcasts = cfd?.broadcasts ?? [];
//   const promoShowcases = cfd?.promo_showcases ?? [];

//   const activeIdleCount = ads.filter((a) => a.is_active && a.show_idle).length;
//   const activeSideCount = ads.filter((a) => a.is_active && a.show_side).length;
//   const activeTickerCount = tickers.filter((t) => t.is_active).length;

//   const handleSignageMutated = () => {
//     setPreviewKey((k) => k + 1);
//     notifyCFDSignageUpdated();
//     void cfdQ.refetch();
//   };

//   const handleSavePrefs = async () => {
//     setSaving(true);
//     setFeedback(null);
//     try {
//       await backofficeApi.saveCFDPrefs({
//         idle_interval_sec: Math.max(2, Math.min(60, intervalSec)),
//         show_thankyou_qr: showThankYouQR,
//         feedback_base_url: feedbackBaseUrl.trim(),
//       });
//       setFeedback({ type: 'ok', text: 'Preferensi CFD & QR E-Receipt berhasil disimpan.' });
//       handleSignageMutated();
//     } catch (err) {
//       setFeedback({ type: 'err', text: err instanceof APIError ? err.message : 'Gagal menyimpan preferensi CFD.' });
//     } finally {
//       setSaving(false);
//     }
//   };

//   return (
//     <div className="max-w-7xl space-y-5">
//       {/* Header */}
//       <div className="flex flex-wrap items-center justify-between gap-3">
//         <div>
//           <h1 className="text-xl font-extrabold flex items-center gap-2 text-slate-900 dark:text-white">
//             <Sparkles className="h-5 w-5 text-indigo-600 dark:text-indigo-400" />
//             Smart CFD Signage Studio (frmSettingCFD)
//           </h1>
//           <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
//             Kelola playlist banner &amp; video promo standby (<code className="font-mono">t_cfd_ads</code>), running
//             text ticker (<code className="font-mono">t_cfd_ticker</code>), dan pengumuman broadcast (
//             <code className="font-mono">t_broadcast_msg</code>).
//           </p>
//         </div>
//         <div className="flex flex-wrap items-center gap-2">
//           <button
//             type="button"
//             onClick={() => void cfdQ.refetch()}
//             className="inline-flex items-center gap-1.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 text-xs font-semibold hover:bg-slate-50 dark:hover:bg-slate-700"
//           >
//             <RefreshCw className={`h-3.5 w-3.5 ${cfdQ.isFetching ? 'animate-spin' : ''}`} />
//             Refresh
//           </button>
//           <button
//             type="button"
//             onClick={() => {
//               displayWinRef.current = window.open(
//                 `/display/${encodeURIComponent(terminalId)}`,
//                 `syspro-display-${terminalId}`,
//               );
//             }}
//             className="inline-flex items-center gap-1.5 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white px-4 py-2 text-xs font-bold shadow-sm"
//           >
//             <ExternalLink className="h-3.5 w-3.5" />
//             Buka Layar Customer Display
//           </button>
//           <button
//             type="button"
//             onClick={async () => {
//               try {
//                 if (displayWinRef.current && !displayWinRef.current.closed) {
//                   displayWinRef.current.close();
//                 }
//               } catch {
//                 // ignore
//               }
//               broadcastCFDClose(terminalId);
//               try {
//                 await backofficeApi.sendDisplayCommand(terminalId, 'CLOSE_DISPLAY');
//               } catch {
//                 // ignore if offline
//               }
//               setFeedback({ type: 'ok', text: `Sinyal tutup Customer Display (${terminalId}) telah dikirim.` });
//             }}
//             className="inline-flex items-center gap-1.5 rounded-xl border border-rose-300 dark:border-rose-800 bg-rose-50 dark:bg-rose-950/40 hover:bg-rose-600 hover:text-white text-rose-700 dark:text-rose-300 px-3.5 py-2 text-xs font-bold transition"
//           >
//             <Power className="h-3.5 w-3.5" />
//             Tutup Display
//           </button>
//         </div>
//       </div>

//       {/* KPI Summary Strip */}
//       <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 text-xs">
//         <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 px-4 py-3 flex items-center justify-between">
//           <div>
//             <div className="text-[11px] text-slate-500 dark:text-slate-400">Media Standby (Idle)</div>
//             <div className="text-xl font-extrabold text-indigo-600 dark:text-indigo-400">{activeIdleCount}</div>
//           </div>
//           <Monitor className="h-6 w-6 text-indigo-500/40" />
//         </div>
//         <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 px-4 py-3 flex items-center justify-between">
//           <div>
//             <div className="text-[11px] text-slate-500 dark:text-slate-400">Media Panel Samping</div>
//             <div className="text-xl font-extrabold text-emerald-600 dark:text-emerald-400">{activeSideCount}</div>
//           </div>
//           <ImageIcon className="h-6 w-6 text-emerald-500/40" />
//         </div>
//         <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 px-4 py-3 flex items-center justify-between">
//           <div>
//             <div className="text-[11px] text-slate-500 dark:text-slate-400">Running Ticker Aktif</div>
//             <div className="text-xl font-extrabold text-amber-600 dark:text-amber-400">{activeTickerCount}</div>
//           </div>
//           <Megaphone className="h-6 w-6 text-amber-500/40" />
//         </div>
//         <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 px-4 py-3 flex items-center justify-between">
//           <div>
//             <div className="text-[11px] text-slate-500 dark:text-slate-400">Interval Slide Standby</div>
//             <div className="text-xl font-extrabold text-slate-900 dark:text-white">{intervalSec} dtk</div>
//           </div>
//           <Clock className="h-6 w-6 text-slate-400/50" />
//         </div>
//       </div>

//       {/* Live Omnichannel Feed: Event / Promo / Diskon */}
//       <div className="rounded-2xl border border-indigo-200/80 dark:border-indigo-900/70 bg-gradient-to-r from-indigo-50/80 via-white to-emerald-50/70 dark:from-indigo-950/30 dark:via-slate-900 dark:to-emerald-950/20 px-4 py-3.5 space-y-2.5">
//         <div className="flex flex-wrap items-center justify-between gap-2">
//           <div className="flex items-center gap-2">
//             <div className="h-7 w-7 rounded-xl bg-indigo-600 text-white flex items-center justify-center shrink-0">
//               <Tag className="h-3.5 w-3.5" />
//             </div>
//             <div>
//               <div className="text-xs font-extrabold text-slate-900 dark:text-white flex items-center gap-2">
//                 <span>Feed Otomatis Event / Promo / Diskon di Layar CFD</span>
//                 <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-indigo-100 dark:bg-indigo-950 text-indigo-700 dark:text-indigo-300">
//                   {promoShowcases.length} Tayang Aktif
//                 </span>
//               </div>
//               <p className="text-[11px] text-slate-500 dark:text-slate-400">
//                 Item aktif yang dicentang <b>Tayangkan di Layar CFD</b> otomatis masuk slideshow standby, panel samping
//                 checkout, dan running ticker (item khusus karyawan otomatis disembunyikan).
//               </p>
//             </div>
//           </div>
//           <Link
//             to="/backoffice/promos"
//             className="inline-flex items-center gap-1.5 rounded-xl border border-indigo-300 dark:border-indigo-700 bg-white dark:bg-slate-800 hover:bg-indigo-600 hover:text-white text-indigo-700 dark:text-indigo-300 px-3 py-1.5 text-xs font-bold transition shrink-0"
//           >
//             Kelola di Promo &amp; Event
//             <ArrowRight className="h-3.5 w-3.5" />
//           </Link>
//         </div>

//         {promoShowcases.length > 0 ? (
//           <div className="flex flex-wrap gap-2">
//             {promoShowcases.map((item) => {
//               const src = (item.source_type || '').toUpperCase();
//               const sourceLabel = src === 'EVENT' ? 'EVENT' : src === 'DISCOUNT' ? 'DISKON' : 'PROMO';
//               const sourceColor =
//                 src === 'EVENT'
//                   ? 'bg-amber-100 dark:bg-amber-950 text-amber-800 dark:text-amber-300'
//                   : src === 'DISCOUNT'
//                     ? 'bg-emerald-100 dark:bg-emerald-950 text-emerald-800 dark:text-emerald-300'
//                     : 'bg-indigo-100 dark:bg-indigo-950 text-indigo-800 dark:text-indigo-300';
//               return (
//                 <div
//                   key={`${item.source_type}-${item.source_id}`}
//                   className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white/90 dark:bg-slate-800/80 px-2.5 py-1.5 text-[11px] shadow-xs"
//                 >
//                   <span className={`px-1.5 py-0.5 rounded text-[9px] font-extrabold ${sourceColor}`}>
//                     {sourceLabel}
//                   </span>
//                   <span className="font-bold text-slate-800 dark:text-slate-100">{item.title}</span>
//                   {item.benefit_summary && (
//                     <span className="text-emerald-700 dark:text-emerald-400 font-semibold">
//                       • {item.benefit_summary}
//                     </span>
//                   )}
//                   {item.banner_url && (
//                     <span className="text-[10px] text-slate-400" title="Menggunakan banner gambar">
//                       (Banner)
//                     </span>
//                   )}
//                 </div>
//               );
//             })}
//           </div>
//         ) : (
//           <div className="text-[11px] text-slate-500 dark:text-slate-400 italic">
//             Belum ada Event, Promo, atau Diskon aktif yang dicentang untuk tayang di CFD. Centang{' '}
//             <b>Tayangkan di Layar CFD</b> pada tab Promo, Diskon, atau Event untuk menampilkannya secara otomatis.
//           </div>
//         )}
//       </div>

//       {feedback && (
//         <div
//           className={`rounded-xl border px-4 py-2.5 text-xs font-semibold flex items-center gap-2 ${feedback.type === 'ok'
//               ? 'bg-emerald-50 dark:bg-emerald-950/50 border-emerald-200 dark:border-emerald-800 text-emerald-800 dark:text-emerald-300'
//               : 'bg-rose-50 dark:bg-rose-950/50 border-rose-200 dark:border-rose-800 text-rose-800 dark:text-rose-300'
//             }`}
//         >
//           <CheckCircle2 className="h-4 w-4 shrink-0" />
//           <span>{feedback.text}</span>
//         </div>
//       )}

//       {/* Studio Tabs */}
//       <div className="flex flex-wrap gap-1.5 rounded-2xl border border-slate-200 dark:border-slate-800 bg-slate-100/80 dark:bg-slate-900 p-1.5 text-xs">
//         {[
//           { key: 'media' as const, label: `1. Media Promo [${ads.length}]`, icon: ImageIcon },
//           {
//             key: 'templates' as const,
//             label: `2. Template & Jadwal Tema [${(cfd?.templates ?? []).length}]`,
//             icon: Palette,
//           },
//           {
//             key: 'ticker' as const,
//             label: `3. Ticker & Broadcast [${tickers.length + broadcasts.length}]`,
//             icon: Megaphone,
//           },
//           { key: 'preview' as const, label: '4. Standby, QR & Live Preview', icon: Monitor },
//         ].map((t) => {
//           const Icon = t.icon;
//           return (
//             <button
//               key={t.key}
//               type="button"
//               onClick={() => setActiveTab(t.key)}
//               className={`flex-1 min-w-[175px] inline-flex items-center justify-center gap-2 rounded-xl px-3.5 py-2.5 font-bold transition ${activeTab === t.key
//                   ? 'bg-white dark:bg-slate-800 text-indigo-600 dark:text-indigo-400 shadow-sm ring-1 ring-slate-200 dark:ring-slate-700'
//                   : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
//                 }`}
//             >
//               <Icon className="h-4 w-4" />
//               {t.label}
//             </button>
//           );
//         })}
//       </div>

//       {activeTab === 'media' && (
//         <CFDMediaPlaylistTab ads={ads} onChanged={handleSignageMutated} onFeedback={setFeedback} />
//       )}

//       {activeTab === 'templates' && (
//         <CFDTemplateStudioPanel
//           terminalId={terminalId}
//           templates={cfd?.templates ?? []}
//           schedules={cfd?.schedules ?? []}
//           activeTemplateId={cfd?.active_template?.id}
//           activeScheduleName={cfd?.active_schedule_name}
//           onChanged={() => {
//             setPreviewKey((k) => k + 1);
//             void cfdQ.refetch();
//           }}
//           onFeedback={setFeedback}
//         />
//       )}

//       {activeTab === 'ticker' && (
//         <CFDTickerBroadcastTab
//           tickers={tickers}
//           broadcasts={broadcasts}
//           onChanged={handleSignageMutated}
//           onFeedback={setFeedback}
//         />
//       )}

//       {activeTab === 'preview' && (
//         <CFDPreviewFeedbackTab
//           terminalId={terminalId}
//           intervalSec={intervalSec}
//           showThankYouQR={showThankYouQR}
//           feedbackBaseUrl={feedbackBaseUrl}
//           saving={saving}
//           previewKey={previewKey}
//           onChangeIntervalSec={setIntervalSec}
//           onChangeShowThankYouQR={setShowThankYouQR}
//           onChangeFeedbackBaseUrl={setFeedbackBaseUrl}
//           onSavePrefs={() => void handleSavePrefs()}
//           onReloadPreview={() => setPreviewKey((k) => k + 1)}
//         />
//       )}
//     </div>
//   );
// }