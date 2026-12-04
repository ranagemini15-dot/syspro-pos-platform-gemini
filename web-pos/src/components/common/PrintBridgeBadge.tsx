import { useCallback, useEffect, useState } from 'react';
import { AlertTriangle, CheckCircle2, Download, Printer, RefreshCw, X } from 'lucide-react';
import {
  FALLBACK_LATEST_BRIDGE_VERSION,
  formatShortBridgeVersion,
  probePrintBridgeStatus,
  triggerInstallerZipDownload,
  type BridgeHealthStatus,
} from '../../lib/printBridgeVersion';

interface PrintBridgeBadgeProps {
  className?: string;
  compact?: boolean;
}

export function PrintBridgeBadge({ className = '', compact = false }: PrintBridgeBadgeProps) {
  const [info, setInfo] = useState<BridgeHealthStatus>({
    state: 'checking',
    activeUrl: 'http://127.0.0.1:9100',
    service: '',
    installedVersion: '',
    latestVersion: FALLBACK_LATEST_BRIDGE_VERSION,
    isLegacyNode: false,
    hasUpdate: false,
    isMac: false,
    downloadUrl: '/downloads/SYSPro-PrintBridge-Setup.zip',
    downloadFileName: 'SYSPro-PrintBridge-Setup.zip',
  });
  const [guideOpen, setGuideOpen] = useState(false);

  const checkNow = useCallback(async (forceManifest = false) => {
    const res = await probePrintBridgeStatus(undefined, forceManifest);
    setInfo(res);
  }, []);

  useEffect(() => {
    void checkNow(true);
    const timer = window.setInterval(() => {
      void checkNow(false);
    }, 5000);
    return () => window.clearInterval(timer);
  }, [checkNow]);

  const installedShort = formatShortBridgeVersion(info.installedVersion);
  const latestShort = formatShortBridgeVersion(info.latestVersion);
  const needsAction = info.state === 'off' || (info.state === 'on' && info.hasUpdate);

  const handleBadgeClick = () => {
    if (needsAction) {
      triggerInstallerZipDownload(info.downloadUrl, info.downloadFileName);
      setGuideOpen(true);
    } else {
      void checkNow(true);
    }
  };

  const pillColor =
    info.state === 'on' && !info.hasUpdate
      ? 'bg-emerald-950/70 text-emerald-300 border-emerald-700/80 hover:bg-emerald-900/70'
      : info.state === 'on' && info.hasUpdate
        ? 'bg-amber-950/80 text-amber-300 border-amber-500/90 hover:bg-amber-900/80 ring-1 ring-amber-400/40'
        : info.state === 'off'
          ? 'bg-rose-950/70 text-rose-300 border-rose-700/80 hover:bg-rose-900/70'
          : 'bg-slate-800/80 text-slate-300 border-slate-700';

  const dotColor =
    info.state === 'on' && !info.hasUpdate
      ? 'bg-emerald-400'
      : info.state === 'on' && info.hasUpdate
        ? 'bg-amber-400 animate-pulse'
        : info.state === 'off'
          ? 'bg-rose-400'
          : 'bg-slate-400';

  const labelText =
    info.state === 'checking'
      ? 'Bridge: ...'
      : info.state === 'off'
        ? `Bridge: OFF · Install ${latestShort}`
        : info.hasUpdate
          ? `Bridge: ON ${installedShort || 'Lama'} · Update ${latestShort}`
          : `Bridge: ON ${installedShort || latestShort}`;

  return (
    <>
      <button
        type="button"
        onClick={handleBadgeClick}
        title={
          info.state === 'on' && info.hasUpdate
            ? `Update tersedia (${info.latestVersion}). Klik untuk mengunduh ${info.downloadFileName}`
            : info.state === 'off'
              ? `Print Bridge tidak aktif. Klik untuk mengunduh ${info.downloadFileName}`
              : `Print Bridge aktif (${info.installedVersion || info.latestVersion}) di ${info.activeUrl}. Klik untuk cek ulang.`
        }
        className={`inline-flex items-center gap-1.5 rounded-full border font-extrabold transition cursor-pointer ${compact ? 'px-2.5 py-0.5 text-[10px]' : 'px-3 py-1 text-xs'} ${pillColor} ${className}`}
      >
        <span className={`${compact ? 'h-1.5 w-1.5' : 'h-2 w-2'} rounded-full shrink-0 ${dotColor}`} />
        {needsAction ? <Download className={`${compact ? 'h-3 w-3' : 'h-3.5 w-3.5'} shrink-0`} /> : <Printer className={`${compact ? 'h-3 w-3' : 'h-3.5 w-3.5'} shrink-0`} />}
        <span className="whitespace-nowrap">{labelText}</span>
      </button>

      {guideOpen && (
        <div
          className="fixed inset-0 z-50 bg-slate-950/70 backdrop-blur-xs flex items-center justify-center p-4"
          onClick={() => setGuideOpen(false)}
        >
          <div
            className="w-full max-w-md rounded-2xl border border-slate-700 bg-slate-900 text-slate-100 shadow-2xl p-5 space-y-4 text-xs"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-center gap-2">
                {info.state === 'on' && info.hasUpdate ? (
                  <AlertTriangle className="h-5 w-5 text-amber-400 shrink-0" />
                ) : info.state === 'on' ? (
                  <CheckCircle2 className="h-5 w-5 text-emerald-400 shrink-0" />
                ) : (
                  <Download className="h-5 w-5 text-indigo-400 shrink-0" />
                )}
                <div>
                  <h3 className="text-sm font-extrabold text-white">
                    {info.state === 'on' && !info.hasUpdate
                      ? `Print Bridge Sudah Terbaru (${latestShort})`
                      : `Update Print Bridge ${latestShort}`}
                  </h3>
                  <p className="text-[11px] text-slate-400">
                    File <code className="font-mono text-amber-300">{info.downloadFileName}</code> sedang diunduh.
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setGuideOpen(false)}
                className="rounded-lg p-1 text-slate-400 hover:bg-slate-800 hover:text-white"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            {info.state === 'on' && !info.hasUpdate ? (
              <div className="rounded-xl border border-emerald-700/70 bg-emerald-950/50 p-3 text-emerald-200 font-semibold">
                Print Bridge versi terbaru ({info.installedVersion}) sudah aktif dan siap digunakan.
              </div>
            ) : (
              <ol className="space-y-2 rounded-xl border border-slate-800 bg-slate-950/60 p-3.5 text-slate-200 list-decimal list-inside">
                <li>
                  Buka folder <strong>Downloads</strong>, klik kanan{' '}
                  <code className="font-mono text-amber-300">{info.downloadFileName}</code> lalu pilih{' '}
                  <strong>Extract All...</strong>
                </li>
                <li>
                  {info.isMac ? (
                    <>
                      Klik kanan <code className="font-mono text-emerald-300">Install-SYSPro-PrintBridge.command</code>{' '}
                      lalu pilih <strong>Open</strong>.
                    </>
                  ) : (
                    <>
                      Klik ganda <code className="font-mono text-emerald-300">SYSPro-PrintBridge-Setup.exe</code> (jika
                      muncul Windows SmartScreen, klik <strong>More info</strong> → <strong>Run anyway</strong>).
                    </>
                  )}
                </li>
                <li>
                  Installer <strong>otomatis meng-uninstall versi lama</strong> dan memasang{' '}
                  <strong>{info.latestVersion}</strong>. Setelah muncul pop-up <em>BERHASIL</em>, badge akan otomatis
                  berubah hijau menjadi <strong>Bridge: ON {latestShort}</strong>.
                </li>
              </ol>
            )}

            <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
              <button
                type="button"
                onClick={() => triggerInstallerZipDownload(info.downloadUrl, info.downloadFileName)}
                className="inline-flex items-center gap-1.5 rounded-xl bg-amber-500 hover:bg-amber-600 text-slate-950 px-3.5 py-2 font-extrabold"
              >
                <Download className="h-3.5 w-3.5" /> Unduh Ulang (.ZIP)
              </button>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => void checkNow(true)}
                  className="inline-flex items-center gap-1 rounded-xl border border-slate-700 px-3 py-2 font-semibold hover:bg-slate-800"
                >
                  <RefreshCw className="h-3.5 w-3.5" /> Cek Versi
                </button>
                <button
                  type="button"
                  onClick={() => setGuideOpen(false)}
                  className="rounded-xl bg-slate-800 hover:bg-slate-700 px-3.5 py-2 font-bold"
                >
                  Tutup
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </>
  );
}