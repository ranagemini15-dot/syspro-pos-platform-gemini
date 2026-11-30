import { useState } from 'react';
import { Bluetooth, CheckCircle2, Network, Printer, QrCode, Sparkles, Wifi, X } from 'lucide-react';
import {
  connectBluetoothPrinter,
  disconnectBluetoothPrinter,
  getBluetoothConnectionStatus,
  getBluetoothPrinterPref,
  isWebBluetoothSupported,
  printBluetoothTestPage,
  saveBluetoothPrinterPref,
} from '../lib/bluetoothPrinter';
import {
  getCustomPrintBridgeUrl,
  getMobilePrintMode,
  getPrintBridgeCandidates,
  probePrintBridgeHealth,
  setCustomPrintBridgeUrl,
  setMobilePrintMode,
  type MobilePrintMode,
} from '../lib/printBridge';

interface MobilePrintConfigModalProps {
  onClose: () => void;
}

export function MobilePrintConfigModal({ onClose }: MobilePrintConfigModalProps) {
  const [mode, setMode] = useState<MobilePrintMode>(() => getMobilePrintMode());
  const [bridgeUrl, setBridgeUrl] = useState(() => getCustomPrintBridgeUrl());
  const [btPref, setBtPref] = useState(() => getBluetoothPrinterPref());
  const [btStatus, setBtStatus] = useState(() => getBluetoothConnectionStatus());
  const [busy, setBusy] = useState(false);
  const [feedback, setFeedback] = useState<{ ok: boolean; text: string } | null>(null);

  const btSupported = isWebBluetoothSupported();
  const autoCandidates = getPrintBridgeCandidates();

  const handleModeSelect = (next: MobilePrintMode) => {
    setMode(next);
    setMobilePrintMode(next);
  };

  const handlePairBluetooth = async () => {
    setBusy(true);
    setFeedback(null);
    try {
      const res = await connectBluetoothPrinter();
      setBtStatus(getBluetoothConnectionStatus());
      setBtPref(getBluetoothPrinterPref());
      setFeedback({ ok: true, text: `Terhubung ke printer Bluetooth "${res.deviceName}".` });
    } catch (err) {
      setFeedback({
        ok: false,
        text: err instanceof Error ? err.message : 'Gagal menghubungkan printer Bluetooth.',
      });
    } finally {
      setBusy(false);
    }
  };

  const handleTestBluetooth = async () => {
    setBusy(true);
    setFeedback(null);
    try {
      const name = await printBluetoothTestPage();
      setBtStatus(getBluetoothConnectionStatus());
      setFeedback({ ok: true, text: `Test struk terkirim ke "${name}".` });
    } catch (err) {
      setFeedback({
        ok: false,
        text: err instanceof Error ? err.message : 'Test cetak Bluetooth gagal.',
      });
    } finally {
      setBusy(false);
    }
  };

  const handleSaveAndTestBridge = async () => {
    setBusy(true);
    setFeedback(null);
    setCustomPrintBridgeUrl(bridgeUrl);
    const res = await probePrintBridgeHealth(bridgeUrl || undefined);
    setFeedback({ ok: res.ok, text: res.message });
    setBusy(false);
  };

  return (
    <div className="fixed inset-0 z-50 bg-slate-950/80 backdrop-blur-sm flex items-end sm:items-center justify-center p-0 sm:p-4">
      <div className="w-full sm:max-w-lg bg-white dark:bg-slate-900 rounded-t-3xl sm:rounded-2xl shadow-2xl border border-slate-200 dark:border-slate-800 overflow-hidden flex flex-col max-h-[94dvh]">
        <div className="px-5 py-4 bg-slate-900 dark:bg-slate-950 text-white flex items-center justify-between gap-2">
          <div className="flex items-center gap-2.5">
            <Printer className="h-5 w-5 text-emerald-400" />
            <div>
              <h2 className="text-sm font-bold">Pengaturan Cetak Mobile &amp; Tablet</h2>
              <p className="text-[11px] text-slate-400">Print Bridge LAN • Printer Bluetooth • E-Receipt</p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-300"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="p-4 sm:p-5 overflow-y-auto space-y-4 text-xs pb-safe">
          {feedback && (
            <div
              className={`rounded-xl border px-3.5 py-2.5 font-semibold flex items-center gap-2 ${
                feedback.ok
                  ? 'bg-emerald-50 dark:bg-emerald-950/40 border-emerald-200 dark:border-emerald-800 text-emerald-800 dark:text-emerald-300'
                  : 'bg-rose-50 dark:bg-rose-950/40 border-rose-200 dark:border-rose-800 text-rose-700 dark:text-rose-300'
              }`}
            >
              <CheckCircle2 className="h-4 w-4 shrink-0" />
              <span>{feedback.text}</span>
            </div>
          )}

          {/* Default Print Mode Selector */}
          <div>
            <label className="block text-[11px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400 mb-2">
              Prioritas Cetak Saat Transaksi Selesai
            </label>
            <div className="grid grid-cols-2 gap-2">
              {(
                [
                  {
                    id: 'auto',
                    label: 'Otomatis Pintar',
                    sub: 'Bluetooth → Print Bridge LAN → Spooler',
                    icon: Sparkles,
                  },
                  {
                    id: 'bluetooth',
                    label: 'Bluetooth Thermal',
                    sub: 'Printer portable 58mm / 80mm',
                    icon: Bluetooth,
                  },
                  {
                    id: 'bridge',
                    label: 'Print Bridge LAN',
                    sub: 'Cetak ke printer PC Kasir',
                    icon: Wifi,
                  },
                  {
                    id: 'ereceipt',
                    label: 'Hanya E-Receipt',
                    sub: 'Paperless QR / WhatsApp / Share',
                    icon: QrCode,
                  },
                ] as const
              ).map((opt) => {
                const Icon = opt.icon;
                const active = mode === opt.id;
                return (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => handleModeSelect(opt.id)}
                    className={`rounded-xl border p-3 text-left transition ${
                      active
                        ? 'bg-indigo-600 text-white border-indigo-600 shadow-sm'
                        : 'bg-slate-50 dark:bg-slate-800/60 text-slate-800 dark:text-slate-200 border-slate-200 dark:border-slate-700 hover:border-indigo-400'
                    }`}
                  >
                    <div className="flex items-center gap-1.5 font-bold">
                      <Icon className="h-4 w-4 shrink-0" />
                      <span>{opt.label}</span>
                    </div>
                    <div className={`text-[10px] mt-1 ${active ? 'text-indigo-100' : 'text-slate-500 dark:text-slate-400'}`}>
                      {opt.sub}
                    </div>
                  </button>
                );
              })}
            </div>
          </div>

          {/* 1. Bluetooth Thermal Printer */}
          <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-800/40 p-3.5 space-y-3">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2 font-bold text-slate-900 dark:text-white">
                <Bluetooth className="h-4 w-4 text-sky-500" />
                <span>Printer Thermal Bluetooth (ESC/POS)</span>
              </div>
              <span
                className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${
                  btStatus.connected
                    ? 'bg-emerald-100 dark:bg-emerald-950 text-emerald-700 dark:text-emerald-300'
                    : 'bg-slate-200 dark:bg-slate-700 text-slate-600 dark:text-slate-300'
                }`}
              >
                {btStatus.connected ? `Aktif: ${btStatus.deviceName}` : btPref.deviceName ? `Tersimpan: ${btPref.deviceName}` : 'Belum Pair'}
              </span>
            </div>

            {!btSupported && (
              <p className="text-[11px] text-amber-700 dark:text-amber-300 bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-800 rounded-lg p-2">
                Web Bluetooth membutuhkan <b>Google Chrome</b> di Android / Tablet / Desktop dan koneksi aman (HTTPS / localhost).
              </p>
            )}

            <div className="grid grid-cols-2 gap-2">
              <div>
                <label className="block text-[11px] font-semibold text-slate-600 dark:text-slate-400 mb-1">
                  Ukuran Kertas
                </label>
                <select
                  value={btPref.paperSize}
                  onChange={(e) => {
                    const next = saveBluetoothPrinterPref({ paperSize: e.target.value as '58mm' | '80mm' });
                    setBtPref(next);
                  }}
                  className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 font-semibold"
                >
                  <option value="58mm">58mm (Mobile / 32 kolom)</option>
                  <option value="80mm">80mm (Standar / 48 kolom)</option>
                </select>
              </div>
              <div className="flex items-end pb-1">
                <label className="inline-flex items-center gap-2 font-semibold cursor-pointer">
                  <input
                    type="checkbox"
                    checked={btPref.autoCut}
                    onChange={(e) => setBtPref(saveBluetoothPrinterPref({ autoCut: e.target.checked }))}
                    className="h-4 w-4 rounded border-slate-300 text-indigo-600"
                  />
                  Auto-Cut Pisau
                </label>
              </div>
            </div>

            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                disabled={!btSupported || busy}
                onClick={() => void handlePairBluetooth()}
                className="flex-1 rounded-xl bg-sky-600 hover:bg-sky-700 disabled:opacity-50 text-white py-2 px-3 font-bold"
              >
                {btStatus.connected ? 'Ganti Printer BT' : 'Hubungkan Bluetooth'}
              </button>
              <button
                type="button"
                disabled={!btSupported || busy}
                onClick={() => void handleTestBluetooth()}
                className="rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 hover:bg-slate-100 dark:hover:bg-slate-800 py-2 px-3 font-semibold"
              >
                Test Cetak
              </button>
              {btStatus.connected && (
                <button
                  type="button"
                  onClick={() => {
                    disconnectBluetoothPrinter();
                    setBtStatus(getBluetoothConnectionStatus());
                  }}
                  className="rounded-xl border border-rose-200 dark:border-rose-800 text-rose-600 dark:text-rose-400 py-2 px-3 font-semibold"
                >
                  Putus
                </button>
              )}
            </div>
          </div>

          {/* 2. LAN Print Bridge */}
          <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-800/40 p-3.5 space-y-2.5">
            <div className="flex items-center gap-2 font-bold text-slate-900 dark:text-white">
              <Network className="h-4 w-4 text-emerald-500" />
              <span>Print Bridge PC Kasir (via WiFi / LAN)</span>
            </div>
            <p className="text-[11px] text-slate-500 dark:text-slate-400">
              Kosongkan untuk deteksi otomatis ({autoCandidates.join(' → ')}), atau isi alamat PC kasir terdekat:
            </p>
            <div className="flex gap-2">
              <input
                type="url"
                value={bridgeUrl}
                onChange={(e) => setBridgeUrl(e.target.value)}
                placeholder="http://192.168.1.8:9100"
                className="flex-1 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 font-mono"
              />
              <button
                type="button"
                disabled={busy}
                onClick={() => void handleSaveAndTestBridge()}
                className="rounded-xl bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 text-white px-3.5 py-2 font-bold shrink-0"
              >
                Simpan &amp; Cek
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
