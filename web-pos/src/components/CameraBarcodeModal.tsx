import { useCallback, useEffect, useRef, useState } from 'react';
import { AlertTriangle, Barcode, Camera, CheckCircle2, Flashlight, RefreshCw, X } from 'lucide-react';
import { decodeEanFromVideo } from '../lib/barcodeDecoder';

interface CameraBarcodeModalProps {
  onDetected: (barcode: string) => void;
  onClose: () => void;
}

interface DetectedBarcodeItem {
  rawValue?: string;
  format?: string;
}

interface BarcodeDetectorLike {
  detect: (source: ImageBitmapSource) => Promise<DetectedBarcodeItem[]>;
}

declare global {
  interface Window {
    BarcodeDetector?: {
      new (options?: { formats?: string[] }): BarcodeDetectorLike;
      getSupportedFormats?: () => Promise<string[]>;
    };
  }
}

export function CameraBarcodeModal({ onDetected, onClose }: CameraBarcodeModalProps) {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const lastScanRef = useRef<{ code: string; ts: number }>({ code: '', ts: 0 });

  const [continuousMode, setContinuousMode] = useState(true);
  const [facingMode, setFacingMode] = useState<'environment' | 'user'>('environment');
  const [torchOn, setTorchOn] = useState(false);
  const [hasTorch, setHasTorch] = useState(false);
  const [status, setStatus] = useState<'starting' | 'scanning' | 'unsupported' | 'denied'>('starting');
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [lastScanned, setLastScanned] = useState<string | null>(null);
  const [manualCode, setManualCode] = useState('');

  const stopCamera = useCallback(() => {
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((t) => t.stop());
      streamRef.current = null;
    }
  }, []);

  const handleCodeFound = useCallback(
    (raw: string) => {
      const clean = raw.trim();
      if (!clean) return;
      const now = Date.now();
      if (lastScanRef.current.code === clean && now - lastScanRef.current.ts < 1600) {
        return;
      }
      lastScanRef.current = { code: clean, ts: now };
      setLastScanned(clean);
      try {
        navigator.vibrate?.(45);
      } catch {
        // ignore vibration unsupported
      }
      onDetected(clean);
      if (!continuousMode) {
        stopCamera();
        onClose();
      }
    },
    [continuousMode, onClose, onDetected, stopCamera],
  );

  useEffect(() => {
    let cancelled = false;
    let scanInterval: number | undefined;

    const start = async () => {
      stopCamera();
      setErrorMsg(null);
      setHasTorch(false);
      setTorchOn(false);

      if (!navigator.mediaDevices?.getUserMedia) {
        setStatus('denied');
        setErrorMsg(
          window.isSecureContext
            ? 'Browser perangkat ini tidak mengizinkan akses kamera.'
            : 'Kamera membutuhkan koneksi HTTPS (misal Cloudflare Tunnel / Tailscale HTTPS) atau localhost.',
        );
        return;
      }

      try {
        const media = await navigator.mediaDevices.getUserMedia({
          audio: false,
          video: {
            facingMode: { ideal: facingMode },
            width: { ideal: 1280 },
            height: { ideal: 720 },
          },
        });

        if (cancelled) {
          media.getTracks().forEach((t) => t.stop());
          return;
        }

        streamRef.current = media;
        const track = media.getVideoTracks()[0];
        if (track && 'getCapabilities' in track) {
          const caps = (track as MediaStreamTrack & { getCapabilities?: () => Record<string, unknown> }).getCapabilities?.();
          if (caps && 'torch' in caps) {
            setHasTorch(true);
          }
        }

        if (videoRef.current) {
          videoRef.current.srcObject = media;
          await videoRef.current.play().catch(() => undefined);
        }

        if (!window.BarcodeDetector) {
          // Pure-TS EAN-8 / EAN-13 scanline fallback for iPhone/iPad Safari & Firefox!
          const fallbackCanvas = document.createElement('canvas');
          setStatus('scanning');
          scanInterval = window.setInterval(() => {
            const vid = videoRef.current;
            if (!vid || vid.readyState < 2) return;
            const decoded = decodeEanFromVideo(vid, fallbackCanvas);
            if (decoded) handleCodeFound(decoded);
          }, 190);
          return;
        }

        const detector = new window.BarcodeDetector({
          formats: ['ean_13', 'ean_8', 'code_128', 'code_39', 'upc_a', 'upc_e', 'qr_code'],
        });

        setStatus('scanning');
        scanInterval = window.setInterval(async () => {
          const vid = videoRef.current;
          if (!vid || vid.readyState < 2) return;
          try {
            const results = await detector.detect(vid);
            if (results && results.length > 0 && results[0].rawValue) {
              handleCodeFound(results[0].rawValue);
            }
          } catch {
            // ignore transient frame error
          }
        }, 160);
      } catch (err) {
        setStatus('denied');
        setErrorMsg(
          err instanceof Error
            ? `Izin kamera ditolak / gagal dibuka: ${err.message}`
            : 'Gagal mengakses kamera perangkat.',
        );
      }
    };

    void start();

    return () => {
      cancelled = true;
      if (scanInterval) window.clearInterval(scanInterval);
      stopCamera();
    };
  }, [facingMode, handleCodeFound, stopCamera]);

  const toggleTorch = async () => {
    const track = streamRef.current?.getVideoTracks()[0];
    if (!track) return;
    const next = !torchOn;
    try {
      await track.applyConstraints({
        advanced: [{ torch: next } as MediaTrackConstraintSet],
      });
      setTorchOn(next);
    } catch {
      // ignore unsupported torch
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-slate-950/85 backdrop-blur-sm flex items-end sm:items-center justify-center p-0 sm:p-4">
      <div className="w-full sm:max-w-md bg-slate-900 text-white rounded-t-3xl sm:rounded-2xl border border-slate-800 overflow-hidden shadow-2xl flex flex-col max-h-[95dvh]">
        {/* Header */}
        <div className="px-4 py-3.5 bg-slate-950 border-b border-slate-800 flex items-center justify-between gap-2">
          <div className="flex items-center gap-2.5">
            <Camera className="h-5 w-5 text-emerald-400" />
            <div>
              <h2 className="text-sm font-bold">Scan Barcode Kamera</h2>
              <p className="text-[11px] text-slate-400">Arahkan kamera ke barcode EAN-8 / EAN-13 / Code 128</p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => {
              stopCamera();
              onClose();
            }}
            className="p-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-300"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Camera Viewport */}
        <div className="relative bg-black aspect-[4/3] w-full overflow-hidden flex items-center justify-center">
          <video ref={videoRef} playsInline muted className="w-full h-full object-cover" />

          {/* Scanning Guide Frame */}
          <div className="pointer-events-none absolute inset-0 flex items-center justify-center p-6">
            <div className="w-full max-w-[260px] h-36 rounded-2xl border-2 border-emerald-400/90 shadow-[0_0_0_9999px_rgba(2,6,23,0.45)] relative">
              <div className="absolute inset-x-3 top-1/2 h-0.5 bg-rose-500/90 shadow-[0_0_8px_#f43f5e] animate-pulse" />
            </div>
          </div>

          {/* Floating Camera Controls */}
          <div className="absolute bottom-3 right-3 flex items-center gap-2">
            {hasTorch && (
              <button
                type="button"
                onClick={() => void toggleTorch()}
                className={`p-2.5 rounded-full backdrop-blur-md border transition ${
                  torchOn
                    ? 'bg-amber-500 text-slate-950 border-amber-400'
                    : 'bg-slate-900/75 text-white border-slate-700'
                }`}
                title="Lampu Flash"
              >
                <Flashlight className="h-4 w-4" />
              </button>
            )}
            <button
              type="button"
              onClick={() => setFacingMode((m) => (m === 'environment' ? 'user' : 'environment'))}
              className="p-2.5 rounded-full bg-slate-900/75 hover:bg-slate-800 text-white border border-slate-700 backdrop-blur-md"
              title="Putar Kamera Depan/Belakang"
            >
              <RefreshCw className="h-4 w-4" />
            </button>
          </div>
        </div>

        {/* Controls & Manual Fallback */}
        <div className="p-4 space-y-3 pb-safe">
          {lastScanned && (
            <div className="rounded-xl bg-emerald-500/15 border border-emerald-500/40 px-3 py-2 text-xs text-emerald-300 flex items-center gap-2">
              <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-400" />
              <span>
                Terbaca: <strong className="font-mono">{lastScanned}</strong> — masuk ke keranjang!
              </span>
            </div>
          )}

          {errorMsg && (
            <div className="rounded-xl bg-amber-500/15 border border-amber-500/40 px-3 py-2 text-xs text-amber-200 flex items-start gap-2">
              <AlertTriangle className="h-4 w-4 shrink-0 text-amber-400 mt-0.5" />
              <span>{errorMsg}</span>
            </div>
          )}

          <label className="flex items-center justify-between rounded-xl bg-slate-800/80 border border-slate-700 px-3 py-2 text-xs cursor-pointer">
            <span className="font-semibold text-slate-200">Mode Scan Beruntun (tanpa tutup kamera)</span>
            <input
              type="checkbox"
              checked={continuousMode}
              onChange={(e) => setContinuousMode(e.target.checked)}
              className="h-4 w-4 rounded border-slate-600 text-emerald-500"
            />
          </label>

          {/* Manual Input Fallback (supports qty*barcode) */}
          <form
            onSubmit={(e) => {
              e.preventDefault();
              if (!manualCode.trim()) return;
              handleCodeFound(manualCode.trim());
              setManualCode('');
            }}
            className="flex gap-2"
          >
            <div className="relative flex-1">
              <Barcode className="h-4 w-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                inputMode="text"
                value={manualCode}
                onChange={(e) => setManualCode(e.target.value)}
                placeholder="Ketik barcode / qty*barcode..."
                className="w-full rounded-xl bg-slate-800 border border-slate-700 pl-9 pr-3 py-2.5 text-xs text-white placeholder:text-slate-400 focus:outline-none focus:border-indigo-500"
              />
            </div>
            <button
              type="submit"
              className="rounded-xl bg-emerald-600 hover:bg-emerald-700 px-4 py-2.5 text-xs font-bold text-white shrink-0"
            >
              Tambah
            </button>
          </form>

          {status === 'scanning' && (
            <p className="text-center text-[11px] text-slate-400">
              Pemindai kamera aktif • Mendukung EAN-8, EAN-13, Code 128, UPC &amp; QR
            </p>
          )}
        </div>
      </div>
    </div>
  );
}
