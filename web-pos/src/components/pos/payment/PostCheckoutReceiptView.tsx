import { useEffect, useRef, useState } from 'react';
import { QRCodeSVG } from 'qrcode.react';
import {
  AlertTriangle,
  Bluetooth,
  CheckCircle2,
  FileDown,
  Loader2,
  MessageCircle,
  Printer,
  QrCode,
  Share2,
  X,
} from 'lucide-react';
import {
  getCachedHardwareConfig,
  getEReceiptUrl,
  getReceiptShowLogo,
} from '../../../lib/printBridge';
import { downloadReceiptPdf } from '../../../lib/receiptPdf';
import { sendWhatsAppReceiptPdf, getPOSWhatsAppConfig } from '../../../lib/whatsappReceipt';
import type { ReceiptPayload } from '../../../types/pos';
import { ThermalReceiptPreview } from '../../common/ThermalReceiptPreview';

interface PostCheckoutReceiptViewProps {
  receipt: ReceiptPayload;
  receiptHasDeduksi: boolean;
  payrollPeriod: string;
  payrollTenor: number;
  printMessage: string | null;
  waPhone: string;
  onChangeWaPhone: (phone: string) => void;
  onPrint: (forceChannel?: 'bluetooth' | 'bridge') => void;
  onShareReceipt: () => void;
  onCompleted: () => void;
}

const autoDispatchedWaReceipts = new Set<string>();

export function PostCheckoutReceiptView({
  receipt,
  receiptHasDeduksi,
  payrollPeriod,
  payrollTenor,
  printMessage,
  waPhone,
  onChangeWaPhone,
  onPrint,
  onShareReceipt,
  onCompleted,
}: PostCheckoutReceiptViewProps) {
  const [previewSlip, setPreviewSlip] = useState<'admin' | 'employee'>('admin');
  const [waBusy, setWaBusy] = useState(false);
  const [pdfBusy, setPdfBusy] = useState(false);
  const [waStatus, setWaStatus] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  const hw = getCachedHardwareConfig();
  const paperSize = hw?.paper_size || '58mm';
  const showLogo = getReceiptShowLogo();
  const rawLogo = (hw?.logo_url ?? '').trim();
  const apiBase = ((import.meta.env.VITE_API_BASE_URL as string | undefined) ?? '').replace(/\/$/, '');
  const logoUrl = rawLogo.startsWith('/') && apiBase ? `${apiBase}${rawLogo}` : rawLogo;

  const pdfOpts = {
    paperSize,
    logoUrl: showLogo ? logoUrl : '',
    deduksiSlipRole: receiptHasDeduksi ? previewSlip : ('' as const),
    payrollPeriod,
    payrollTenor,
  };

  // Khusus pengiriman WhatsApp pada transaksi Deduksi: selalu kirim Slip 2 (Karyawan), bukan Slip 1 (Admin/TTD)
  const waPdfOpts = {
    ...pdfOpts,
    deduksiSlipRole: receiptHasDeduksi ? ('employee' as const) : ('' as const),
    eReceiptUrl: getEReceiptUrl(receipt.kode_penjualan),
  };

  const mountedRef = useRef(true);
  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, []);

  const [waAutoEnabled, setWaAutoEnabled] = useState<boolean | null>(null);

  // Auto-kirim WA pasca-checkout jika toggle Backoffice ON dan customer/karyawan punya nomor HP
  useEffect(() => {
    const kode = (receipt?.kode_penjualan ?? '').trim();
    if (!kode) return;

    let cancelled = false;
    void getPOSWhatsAppConfig()
      .then((cfg) => {
        if (cancelled) return;
        const canAuto = Boolean(
          cfg &&
            cfg.wa_send_mode === 'gateway' &&
            cfg.gateway_configured &&
            cfg.wa_auto_send_receipt !== false,
        );
        setWaAutoEnabled(canAuto);
        if (!canAuto || autoDispatchedWaReceipts.has(kode)) return;

        const initialPhone = (waPhone ?? '').trim();
        const digits = initialPhone.replace(/\D+/g, '');
        if (digits.length < 9) return;

        autoDispatchedWaReceipts.add(kode);
        setWaBusy(true);
        setWaStatus({
          type: 'ok',
          text: receiptHasDeduksi
            ? `Mengirim otomatis Slip Karyawan (PDF) ke ${initialPhone}...`
            : `Mengirim otomatis struk PDF ke ${initialPhone}...`,
        });

        void sendWhatsAppReceiptPdf(initialPhone, receipt, { ...waPdfOpts, autoSend: true })
          .then((res) => {
            if (cancelled || !mountedRef.current) return;
            if (res.mode === 'gateway-api') {
              setWaStatus({ type: 'ok', text: res.message });
            } else if (res.mode === 'gateway-error') {
              setWaStatus({ type: 'err', text: res.message });
            } else {
              setWaStatus(null);
            }
          })
          .catch((err) => {
            if (cancelled || !mountedRef.current) return;
            setWaStatus({
              type: 'err',
              text: err instanceof Error ? err.message : 'Gagal auto-kirim struk WA.',
            });
          })
          .finally(() => {
            if (!cancelled && mountedRef.current) setWaBusy(false);
          });
      })
      .catch(() => {
        if (!cancelled) setWaAutoEnabled(false);
      });

    return () => {
      cancelled = true;
    };
    // Sengaja hanya bergantung pada kode_penjualan agar tidak terpicu saat kasir mengetik manual
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [receipt.kode_penjualan]);

  const handleSendWaPdf = async () => {
    const cleanPhone = (waPhone ?? '').trim();
    if (!cleanPhone) {
      setWaStatus({
        type: 'err',
        text: 'Masukkan nomor WhatsApp terlebih dahulu sebelum klik Kirim WA.',
      });
      return;
    }
    setWaBusy(true);
    setWaStatus(null);
    try {
      const res = await sendWhatsAppReceiptPdf(cleanPhone, receipt, waPdfOpts);
      setWaStatus({
        type: res.mode === 'gateway-error' ? 'err' : 'ok',
        text: res.message,
      });
    } catch (err) {
      setWaStatus({
        type: 'err',
        text: err instanceof Error ? err.message : 'Gagal membuat atau mengirim PDF struk ke WhatsApp.',
      });
    } finally {
      setWaBusy(false);
    }
  };

  const handleDownloadPdf = async () => {
    setPdfBusy(true);
    setWaStatus(null);
    try {
      const fileName = await downloadReceiptPdf(receipt, pdfOpts);
      setWaStatus({ type: 'ok', text: `Struk PDF 1:1 berhasil diunduh: ${fileName}` });
    } catch (err) {
      setWaStatus({
        type: 'err',
        text: err instanceof Error ? err.message : 'Gagal mengunduh PDF struk.',
      });
    } finally {
      setPdfBusy(false);
    }
  };

  const isPrintError = Boolean(
    printMessage &&
      /\[GAGAL CETAK\]|gagal|error|tidak terhubung|tidak merespons|belum aktif|belum dipilih|timeout|ditolak|failed|offline/i.test(
        printMessage,
      ),
  );
  const isPrintInfo = Boolean(printMessage && /^\[INFO CETAK\]/i.test(printMessage));
  const cleanPrintMessage = printMessage
    ? printMessage.replace(/^\[(?:GAGAL CETAK|INFO CETAK)\]\s*/i, '')
    : null;
  return (
    <div className="fixed inset-0 z-50 bg-slate-950/75 backdrop-blur-sm flex items-center justify-center p-4">
      <div className="w-full max-w-lg rounded-2xl bg-white dark:bg-slate-900 shadow-2xl overflow-hidden border border-slate-200 dark:border-slate-800">
        <div
          className={`px-6 py-4 text-white flex items-center justify-between ${receiptHasDeduksi
              ? 'bg-gradient-to-r from-violet-600 to-indigo-600'
              : 'bg-gradient-to-r from-emerald-600 to-teal-600'
            }`}
        >
          <div className="flex items-center gap-3">
            <CheckCircle2 className="w-7 h-7" />
            <div>
              <h2 className="font-bold text-lg">
                {receiptHasDeduksi ? 'Transaksi Deduksi (Potong Gaji) Berhasil' : 'Transaksi Berhasil'}
              </h2>
              <p className="text-xs text-white/85 font-mono">{receipt.kode_penjualan}</p>
            </div>
          </div>
          <button type="button" onClick={onCompleted} className="rounded-lg p-1.5 hover:bg-white/15">
            <X className="w-5 h-5" />
          </button>
        </div>

        {isPrintError && cleanPrintMessage && (
          <div
            role="alert"
            className="px-5 py-3 bg-rose-50 dark:bg-rose-950/80 border-b border-rose-200 dark:border-rose-800 flex items-start gap-2.5 text-xs text-rose-800 dark:text-rose-200"
          >
            <AlertTriangle className="w-4 h-4 text-rose-600 dark:text-rose-400 shrink-0 mt-0.5" />
            <div className="min-w-0 flex-1 space-y-1.5">
              <div className="font-bold text-rose-900 dark:text-rose-100">
                Cetak Otomatis Gagal — Transaksi Tetap Tersimpan
              </div>
              <p className="leading-snug break-words">{cleanPrintMessage}</p>
              <button
                type="button"
                onClick={() => onPrint('bridge')}
                className="inline-flex items-center gap-1.5 rounded-lg bg-rose-600 hover:bg-rose-700 text-white font-bold px-2.5 py-1 text-[11px] transition"
              >
                <Printer className="w-3.5 h-3.5" />
                Coba Cetak Ulang (Print Bridge)
              </button>
            </div>
          </div>
        )}
        <div className="p-5 max-h-[68vh] overflow-y-auto bg-slate-50 dark:bg-slate-950">
          {receiptHasDeduksi && (
            <div className="mb-3 flex items-center justify-center gap-1.5">
              <button
                type="button"
                onClick={() => setPreviewSlip('admin')}
                className={`rounded-lg px-3 py-1.5 text-xs font-bold transition ${previewSlip === 'admin'
                    ? 'bg-violet-600 text-white shadow-sm'
                    : 'bg-white dark:bg-slate-800 text-slate-600 dark:text-slate-300 border border-slate-200 dark:border-slate-700'
                  }`}
              >
                Slip 1: Admin (TTD)
              </button>
              <button
                type="button"
                onClick={() => setPreviewSlip('employee')}
                className={`rounded-lg px-3 py-1.5 text-xs font-bold transition ${previewSlip === 'employee'
                    ? 'bg-violet-600 text-white shadow-sm'
                    : 'bg-white dark:bg-slate-800 text-slate-600 dark:text-slate-300 border border-slate-200 dark:border-slate-700'
                  }`}
              >
                Slip 2: Karyawan
              </button>
            </div>
          )}

          <ThermalReceiptPreview
            receipt={receipt}
            paperSize={paperSize}
            logoUrl={logoUrl}
            showLogo={showLogo}
            deduksiSlipRole={receiptHasDeduksi ? previewSlip : ''}
            payrollPeriod={payrollPeriod}
            payrollTenor={payrollTenor}
          />

          {!isPrintError && cleanPrintMessage && (
            <p
              className={`mt-3 text-center text-xs rounded-lg py-2 px-3 border ${
                isPrintInfo
                  ? 'text-amber-800 dark:text-amber-200 bg-amber-50 dark:bg-amber-950/40 border-amber-200 dark:border-amber-800'
                  : 'text-emerald-800 dark:text-emerald-200 bg-emerald-50 dark:bg-emerald-950/40 border-emerald-200 dark:border-emerald-800'
              }`}
            >
              {cleanPrintMessage}
            </p>
          )}

          <div className="mt-4 rounded-xl border border-indigo-200 dark:border-indigo-800/80 bg-indigo-50/70 dark:bg-indigo-950/30 p-3 flex items-center gap-3">
            <div className="bg-white p-2 rounded-xl border border-indigo-100 shrink-0">
              <QRCodeSVG value={getEReceiptUrl(receipt.kode_penjualan)} size={72} level="M" />
            </div>
            <div className="min-w-0 flex-1 space-y-1">
              <div className="text-xs font-bold text-indigo-900 dark:text-indigo-200 flex items-center gap-1.5">
                <QrCode className="w-3.5 h-3.5" /> QR E-Receipt &amp; Rating Pelanggan
              </div>
              <p className="text-[11px] text-slate-600 dark:text-slate-300 leading-snug">
                Tunjukkan ke pelanggan untuk scan struk digital &amp; penilaian layanan, atau bagikan langsung.
              </p>
              <button
                type="button"
                onClick={onShareReceipt}
                className="inline-flex items-center gap-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white font-bold px-3 py-1.5 text-[11px] transition"
              >
                <Share2 className="w-3.5 h-3.5" />
                Bagikan / Salin E-Receipt
              </button>
            </div>
          </div>

          <div className="mt-3 rounded-xl border border-emerald-200 dark:border-emerald-800/80 bg-emerald-50/70 dark:bg-emerald-950/30 p-3 space-y-2">
            <div className="flex items-center justify-between text-xs font-bold text-emerald-800 dark:text-emerald-300">
              <span className="inline-flex items-center gap-1.5">
                <MessageCircle className="w-4 h-4" /> Struk Digital WhatsApp PDF (1-Klik)
              </span>
              <span className="text-[10px] font-normal text-emerald-700/80 dark:text-emerald-400">
                {receiptHasDeduksi ? (waAutoEnabled ? 'Auto Slip Karyawan (PDF)' : 'Khusus Slip Karyawan (PDF)') : waAutoEnabled ? 'Auto PDF aktif' : 'Kirim WA Manual'}
              </span>
            </div>
            <div className="flex items-center gap-2">
              <input
                type="tel"
                value={waPhone}
                onChange={(e) => onChangeWaPhone(e.target.value)}
                placeholder="No. WA pelanggan (mis. 081234567890)"
                className="flex-1 min-w-0 rounded-lg border border-emerald-300 dark:border-emerald-700 bg-white dark:bg-slate-900 px-3 py-2 text-xs font-mono focus:outline-none focus:ring-2 focus:ring-emerald-500"
              />
              <button
                type="button"
                disabled={waBusy || pdfBusy}
                onClick={() => void handleDownloadPdf()}
                title="Unduh file PDF struk thermal 1:1"
                className="inline-flex items-center gap-1 rounded-lg border border-emerald-400 dark:border-emerald-700 bg-white dark:bg-slate-900 hover:bg-emerald-50 dark:hover:bg-emerald-950 disabled:opacity-50 text-emerald-700 dark:text-emerald-300 font-bold px-2.5 py-2 text-xs shrink-0 transition"
              >
                {pdfBusy ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <FileDown className="w-3.5 h-3.5" />}
                PDF
              </button>
              <button
                type="button"
                disabled={waBusy || pdfBusy || !waPhone.trim()}
                title={!waPhone.trim() ? 'Isi nomor WhatsApp terlebih dahulu' : 'Kirim struk PDF via WhatsApp'}
                onClick={() => void handleSendWaPdf()}
                className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 text-white font-bold px-3.5 py-2 text-xs shrink-0 transition"
              >
                {waBusy ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                ) : (
                  <MessageCircle className="w-3.5 h-3.5" />
                )}
                {waBusy ? 'Unggah PDF...' : 'Kirim WA'}
              </button>
            </div>
            {waStatus && (
              <p
                className={`text-[11px] leading-snug break-all ${waStatus.type === 'ok'
                    ? 'text-emerald-800 dark:text-emerald-300'
                    : 'text-rose-700 dark:text-rose-300'
                  }`}
              >
                {waStatus.text}
              </p>
            )}
          </div>
        </div>

        <div className="px-4 sm:px-6 py-3.5 bg-white dark:bg-slate-900 border-t border-slate-200 dark:border-slate-800 space-y-2 pb-safe">
          <div className="grid grid-cols-2 gap-2">
            <button
              type="button"
              onClick={() => onPrint('bridge')}
              className="inline-flex items-center justify-center gap-1.5 rounded-xl border border-slate-300 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 text-slate-800 dark:text-slate-100 font-semibold py-2.5 px-3 text-xs sm:text-sm"
            >
              <Printer className="w-4 h-4 shrink-0 text-emerald-600" />
              <span className="truncate">Cetak Ulang (Copy)</span>
            </button>
            <button
              type="button"
              onClick={() => onPrint('bluetooth')}
              className="inline-flex items-center justify-center gap-1.5 rounded-xl border border-sky-300 dark:border-sky-800 bg-sky-50/70 dark:bg-sky-950/40 hover:bg-sky-100 dark:hover:bg-sky-900/50 text-sky-800 dark:text-sky-200 font-semibold py-2.5 px-3 text-xs sm:text-sm"
            >
              <Bluetooth className="w-4 h-4 shrink-0 text-sky-500" />
              <span className="truncate">Cetak Bluetooth</span>
            </button>
          </div>
          <button
            type="button"
            onClick={onCompleted}
            className="w-full rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-bold py-2.5 px-4 text-sm shadow-sm"
          >
            Transaksi Baru (Esc)
          </button>
        </div>
      </div>
    </div>
  );
}
