import { useRef, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import {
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
  const [feedback, setFeedback] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);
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
          className={`rounded-xl border px-4 py-2.5 text-xs font-semibold flex items-center gap-2 ${feedback.type === 'ok'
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
        <CFDMediaPlaylistTab ads={ads} onChanged={handleSignageMutated} onFeedback={setFeedback} />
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
          onFeedback={setFeedback}
        />
      )}

      {activeTab === 'ticker' && (
        <CFDTickerBroadcastTab
          tickers={tickers}
          broadcasts={broadcasts}
          onChanged={handleSignageMutated}
          onFeedback={setFeedback}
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