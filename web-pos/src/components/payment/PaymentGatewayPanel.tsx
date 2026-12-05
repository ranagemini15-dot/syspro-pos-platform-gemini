import { useEffect, useRef, useState } from 'react';
import {
  CheckCircle2,
  Clock,
  Copy,
  ExternalLink,
  FlaskConical,
  Loader2,
  RefreshCw,
  ShieldAlert,
  Sparkles,
  XCircle,
} from 'lucide-react';
import { QRCodeSVG } from 'qrcode.react';
import { APIError } from '../../lib/api';
import { formatCurrency } from '../../lib/format';
import {
  paymentGatewayApi,
  type GatewayCapableMethod,
  type PaymentGatewayIntent,
  type PaymentGatewayRouting,
} from '../../lib/paymentGatewayApi';

interface PaymentGatewayPanelProps {
  routing: PaymentGatewayRouting;
  paymentMethod: GatewayCapableMethod;
  methodLabel: string;
  amount: number;
  kodeCabang: string;
  terminalId: string;
  customerName?: string;
  customerPhone?: string;
  intent: PaymentGatewayIntent | null;
  onIntentChange: (intent: PaymentGatewayIntent | null) => void;
  onPaid: (intent: PaymentGatewayIntent) => void;
  onSupervisorLocalFallback: () => void;
}

const EWALLET_CHANNELS = [
  { id: '', label: 'Semua E-Wallet (Otomatis)' },
  { id: 'gopay', label: 'GoPay' },
  { id: 'shopeepay', label: 'ShopeePay' },
  { id: 'ovo', label: 'OVO' },
  { id: 'dana', label: 'DANA' },
];

export function PaymentGatewayPanel({
  routing,
  paymentMethod,
  methodLabel,
  amount,
  kodeCabang,
  terminalId,
  customerName,
  customerPhone,
  intent,
  onIntentChange,
  onPaid,
  onSupervisorLocalFallback,
}: PaymentGatewayPanelProps) {
  const [channel, setChannel] = useState('');
  const [creating, setCreating] = useState(false);
  const [checking, setChecking] = useState(false);
  const [simulating, setSimulating] = useState(false);
  const [cancelling, setCancelling] = useState(false);
  const [localErr, setLocalErr] = useState<string | null>(null);
  const [copiedMsg, setCopiedMsg] = useState<string | null>(null);
  const [nowMs, setNowMs] = useState(() => Date.now());

  const [showFallbackPin, setShowFallbackPin] = useState(false);
  const [supPin, setSupPin] = useState('');
  const [verifyingPin, setVerifyingPin] = useState(false);

  const notifiedPaidRef = useRef<string | null>(null);

  const notifyIfPaid = (updated: PaymentGatewayIntent) => {
    if (updated.status === 'PAID' && notifiedPaidRef.current !== updated.reference_id) {
      notifiedPaidRef.current = updated.reference_id;
      onPaid(updated);
    }
  };

  useEffect(() => {
    if (!intent || intent.status !== 'PENDING') return;
    const t = window.setInterval(() => setNowMs(Date.now()), 1000);
    return () => window.clearInterval(t);
  }, [intent]);

  useEffect(() => {
    if (!intent || intent.status !== 'PENDING') return;
    let active = true;
    const poll = async () => {
      try {
        const latest = await paymentGatewayApi.checkIntentStatus(intent.reference_id);
        if (!active) return;
        if (latest.status !== intent.status || latest.provider_tx_id !== intent.provider_tx_id) {
          onIntentChange(latest);
          notifyIfPaid(latest);
        }
      } catch {
        // tahan error polling jaringan sementara
      }
    };
    const id = window.setInterval(() => void poll(), 3000);
    return () => {
      active = false;
      window.clearInterval(id);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [intent?.reference_id, intent?.status]);

  const handleCreateCharge = async () => {
    setLocalErr(null);
    setCreating(true);
    try {
      const created = await paymentGatewayApi.createIntent({
        kode_cabang: kodeCabang,
        terminal_id: terminalId,
        payment_method: paymentMethod,
        channel: paymentMethod === 'ewallet' ? channel : '',
        amount,
        customer_name: customerName || '',
        customer_phone: customerPhone || '',
      });
      onIntentChange(created);
      notifyIfPaid(created);
    } catch (err) {
      setLocalErr(err instanceof APIError ? err.message : 'Gagal membuat tagihan Payment Gateway.');
    } finally {
      setCreating(false);
    }
  };

  const handleManualCheck = async () => {
    if (!intent) return;
    setLocalErr(null);
    setChecking(true);
    try {
      const latest = await paymentGatewayApi.checkIntentStatus(intent.reference_id);
      onIntentChange(latest);
      notifyIfPaid(latest);
    } catch (err) {
      setLocalErr(err instanceof APIError ? err.message : 'Gagal mengecek status pembayaran.');
    } finally {
      setChecking(false);
    }
  };

  const handleSimulatePaid = async () => {
    if (!intent) return;
    setLocalErr(null);
    setSimulating(true);
    try {
      const updated = await paymentGatewayApi.simulatePaid(intent.reference_id);
      onIntentChange(updated);
      notifyIfPaid(updated);
    } catch (err) {
      setLocalErr(err instanceof APIError ? err.message : 'Gagal menjalankan simulasi bayar.');
    } finally {
      setSimulating(false);
    }
  };

  const handleCancelIntent = async () => {
    if (!intent) return;
    setLocalErr(null);
    setCancelling(true);
    try {
      await paymentGatewayApi.cancelIntent(intent.reference_id);
      onIntentChange(null);
    } catch (err) {
      setLocalErr(err instanceof APIError ? err.message : 'Gagal membatalkan tagihan gateway.');
    } finally {
      setCancelling(false);
    }
  };

  const handleAuthorizeLocalFallback = async () => {
    if (supPin.trim().length < 4) {
      setLocalErr('Masukkan PIN Supervisor untuk beralih ke mode lokal.');
      return;
    }
    setLocalErr(null);
    setVerifyingPin(true);
    try {
      await paymentGatewayApi.verifySupervisorPin(supPin.trim());
      if (intent && intent.status === 'PENDING') {
        void paymentGatewayApi.cancelIntent(intent.reference_id).catch(() => {});
      }
      setShowFallbackPin(false);
      setSupPin('');
      onSupervisorLocalFallback();
    } catch (err) {
      setLocalErr(err instanceof APIError ? err.message : 'PIN Supervisor tidak valid.');
    } finally {
      setVerifyingPin(false);
    }
  };

  const copyText = async (val: string, label: string) => {
    try {
      await navigator.clipboard.writeText(val);
      setCopiedMsg(`${label} disalin`);
      window.setTimeout(() => setCopiedMsg(null), 2000);
    } catch {
      // ignore clipboard denial
    }
  };

  const remainingSec = intent?.expires_at
    ? Math.max(0, Math.floor((new Date(intent.expires_at).getTime() - nowMs) / 1000))
    : null;
  const countdownLabel =
    remainingSec !== null
      ? `${String(Math.floor(remainingSec / 60)).padStart(2, '0')}:${String(remainingSec % 60).padStart(2, '0')}`
      : null;

  const qrValue = intent?.qr_string || intent?.payment_url || '';
  const canSimulate = Boolean(
    intent &&
      intent.status === 'PENDING' &&
      (intent.provider === 'SIMULATOR' || intent.environment === 'SANDBOX'),
  );

  return (
    <div className="rounded-2xl border border-indigo-200 dark:border-indigo-800/80 bg-indigo-50/60 dark:bg-indigo-950/30 p-4 space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <Sparkles className="h-4 w-4 text-indigo-600 dark:text-indigo-400" />
          <span className="text-xs font-extrabold text-indigo-900 dark:text-indigo-200">
            Payment Gateway · {methodLabel}
          </span>
        </div>
        <div className="flex items-center gap-1.5">
          <span className="rounded-full bg-indigo-600 text-white px-2 py-0.5 text-[10px] font-bold">
            {routing.provider}
          </span>
          <span
            className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${
              routing.environment === 'PRODUCTION'
                ? 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300'
                : 'bg-amber-100 text-amber-800 dark:bg-amber-950 dark:text-amber-300'
            }`}
          >
            {routing.environment}
          </span>
        </div>
      </div>

      {localErr && (
        <div className="rounded-xl border border-rose-300 dark:border-rose-800 bg-rose-50 dark:bg-rose-950/60 px-3 py-2 text-xs font-semibold text-rose-700 dark:text-rose-300">
          {localErr}
        </div>
      )}

      {!intent && (
        <div className="space-y-3">
          <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
            Metode <b>{methodLabel}</b> menggunakan prosedur <b>Payment Gateway ({routing.provider})</b>.
            Klik tombol di bawah untuk membuat tagihan resmi sebesar{' '}
            <b className="text-slate-900 dark:text-white">{formatCurrency(amount)}</b> dan menampilkannya
            ke layar pelanggan.
          </p>

          {paymentMethod === 'ewallet' && (
            <div>
              <label className="block text-[11px] font-bold text-slate-600 dark:text-slate-300 mb-1">
                Channel E-Wallet
              </label>
              <select
                value={channel}
                onChange={(e) => setChannel(e.target.value)}
                className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 text-xs font-semibold text-slate-800 dark:text-slate-100"
              >
                {EWALLET_CHANNELS.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.label}
                  </option>
                ))}
              </select>
            </div>
          )}

          <button
            type="button"
            disabled={creating || amount <= 0}
            onClick={() => void handleCreateCharge()}
            className="w-full inline-flex items-center justify-center gap-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 disabled:opacity-50 text-white px-4 py-2.5 text-xs font-extrabold shadow-sm transition"
          >
            {creating ? <Loader2 className="h-4 w-4 animate-spin" /> : <Sparkles className="h-4 w-4" />}
            {creating ? 'Menghubungi Payment Gateway...' : `Buat Tagihan Gateway (${formatCurrency(amount)})`}
          </button>
        </div>
      )}

      {intent && intent.status === 'PENDING' && (
        <div className="space-y-3">
          <div className="flex flex-col sm:flex-row items-center gap-4 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-3">
            {qrValue && (
              <div className="rounded-xl bg-white p-2 border border-slate-200 shrink-0 shadow-xs">
                <QRCodeSVG value={qrValue} size={184} level="M" includeMargin />
              </div>
            )}
            <div className="flex-1 min-w-0 space-y-2 text-xs w-full">
              <div className="flex items-center justify-between gap-2">
                <span className="inline-flex items-center gap-1.5 rounded-full bg-amber-100 dark:bg-amber-950/70 text-amber-800 dark:text-amber-300 px-2.5 py-0.5 text-[11px] font-extrabold">
                  <Loader2 className="h-3 w-3 animate-spin" />
                  MENUNGGU PEMBAYARAN
                </span>
                {countdownLabel && (
                  <span className="inline-flex items-center gap-1 font-mono text-[11px] font-bold text-slate-600 dark:text-slate-300">
                    <Clock className="h-3 w-3" />
                    {countdownLabel}
                  </span>
                )}
              </div>

              <div className="text-lg font-extrabold text-indigo-700 dark:text-indigo-400 tabular-nums">
                {formatCurrency(intent.amount)}
              </div>

              <div className="space-y-1 text-[11px] text-slate-600 dark:text-slate-400">
                <div className="flex items-center gap-1.5">
                  <span className="font-semibold">Ref:</span>
                  <code className="font-mono text-slate-800 dark:text-slate-200 truncate">{intent.reference_id}</code>
                  <button
                    type="button"
                    onClick={() => void copyText(intent.reference_id, 'Ref')}
                    className="text-indigo-600 hover:text-indigo-800"
                    title="Salin Reference ID"
                  >
                    <Copy className="h-3 w-3" />
                  </button>
                </div>
                {intent.va_number && (
                  <div>
                    <span className="font-semibold">Kode / VA:</span>{' '}
                    <code className="font-mono font-bold text-slate-800 dark:text-slate-200">{intent.va_number}</code>
                  </div>
                )}
                <p className="text-[10px] text-emerald-700 dark:text-emerald-400 font-semibold">
                  QR / instruksi otomatis tampil di Customer Display ({terminalId}). Status dicek otomatis setiap 3 detik.
                </p>
              </div>

              {intent.payment_url && (
                <div className="flex flex-wrap gap-2 pt-1">
                  <a
                    href={intent.payment_url}
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex items-center gap-1 rounded-lg bg-slate-900 dark:bg-slate-700 text-white px-2.5 py-1.5 text-[11px] font-bold hover:opacity-90"
                  >
                    <ExternalLink className="h-3 w-3" />
                    Buka Halaman Bayar
                  </a>
                  <button
                    type="button"
                    onClick={() => void copyText(intent.payment_url!, 'Link bayar')}
                    className="inline-flex items-center gap-1 rounded-lg border border-slate-300 dark:border-slate-700 px-2.5 py-1.5 text-[11px] font-bold text-slate-700 dark:text-slate-200"
                  >
                    <Copy className="h-3 w-3" />
                    Salin Link
                  </button>
                </div>
              )}
              {copiedMsg && <div className="text-[10px] font-bold text-emerald-600">{copiedMsg}</div>}
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              disabled={checking}
              onClick={() => void handleManualCheck()}
              className="inline-flex items-center gap-1.5 rounded-xl bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 px-3 py-2 text-xs font-bold text-slate-700 dark:text-slate-200 hover:bg-slate-50"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${checking ? 'animate-spin' : ''}`} />
              Cek Status
            </button>

            {canSimulate && (
              <button
                type="button"
                disabled={simulating}
                onClick={() => void handleSimulatePaid()}
                className="inline-flex items-center gap-1.5 rounded-xl bg-amber-500 hover:bg-amber-600 text-white px-3 py-2 text-xs font-extrabold shadow-xs"
              >
                {simulating ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <FlaskConical className="h-3.5 w-3.5" />}
                Simulasi Bayar Lunas (Sandbox)
              </button>
            )}

            <button
              type="button"
              disabled={cancelling}
              onClick={() => void handleCancelIntent()}
              className="ml-auto inline-flex items-center gap-1 rounded-xl border border-rose-300 dark:border-rose-800 text-rose-700 dark:text-rose-300 px-3 py-2 text-xs font-bold hover:bg-rose-50 dark:hover:bg-rose-950/40"
            >
              <XCircle className="h-3.5 w-3.5" />
              Batalkan
            </button>
          </div>
        </div>
      )}

      {intent && intent.status === 'PAID' && (
        <div className="rounded-xl border border-emerald-300 dark:border-emerald-800 bg-emerald-50 dark:bg-emerald-950/50 p-3 flex items-start gap-2.5">
          <CheckCircle2 className="h-5 w-5 text-emerald-600 dark:text-emerald-400 shrink-0 mt-0.5" />
          <div className="text-xs space-y-0.5">
            <div className="font-extrabold text-emerald-900 dark:text-emerald-200">
              Pembayaran Terverifikasi LUNAS ({intent.provider})
            </div>
            <div className="text-emerald-800 dark:text-emerald-300 font-mono text-[11px]">
              Ref: {intent.reference_id}
              {intent.provider_tx_id ? ` · Tx: ${intent.provider_tx_id}` : ''}
            </div>
            <div className="text-[11px] text-emerald-700 dark:text-emerald-400">
              {routing.auto_finalize
                ? 'Menyimpan faktur transaksi secara otomatis...'
                : 'Klik tombol Selesaikan Pembayaran untuk mencetak faktur.'}
            </div>
          </div>
        </div>
      )}

      {intent && (intent.status === 'EXPIRED' || intent.status === 'CANCELLED' || intent.status === 'FAILED') && (
        <div className="rounded-xl border border-rose-200 dark:border-rose-800 bg-rose-50 dark:bg-rose-950/40 p-3 flex items-center justify-between gap-2 text-xs">
          <span className="font-bold text-rose-800 dark:text-rose-300">
            Tagihan {intent.reference_id} berstatus {intent.status}.
          </span>
          <button
            type="button"
            onClick={() => onIntentChange(null)}
            className="rounded-lg bg-indigo-600 text-white px-3 py-1.5 text-[11px] font-bold"
          >
            Buat Tagihan Baru
          </button>
        </div>
      )}

      {routing.allow_supervisor_local_fallback && intent?.status !== 'PAID' && (
        <div className="pt-2 border-t border-indigo-200/70 dark:border-indigo-800/60">
          {!showFallbackPin ? (
            <button
              type="button"
              onClick={() => setShowFallbackPin(true)}
              className="inline-flex items-center gap-1.5 text-[11px] font-bold text-slate-600 dark:text-slate-400 hover:text-indigo-700 dark:hover:text-indigo-300"
            >
              <ShieldAlert className="h-3.5 w-3.5 text-amber-500" />
              Gateway gangguan? Alihkan ke Mode Lokal (PIN Supervisor)
            </button>
          ) : (
            <div className="flex flex-wrap items-center gap-2">
              <input
                type="password"
                inputMode="numeric"
                maxLength={6}
                value={supPin}
                onChange={(e) => setSupPin(e.target.value.replace(/\D/g, '').slice(0, 6))}
                placeholder="PIN 6-Digit Supervisor"
                className="w-44 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-2.5 py-1.5 text-xs font-mono"
              />
              <button
                type="button"
                disabled={verifyingPin}
                onClick={() => void handleAuthorizeLocalFallback()}
                className="rounded-lg bg-amber-600 hover:bg-amber-700 text-white px-3 py-1.5 text-[11px] font-bold"
              >
                {verifyingPin ? 'Memeriksa...' : 'Otorisasi Lokal'}
              </button>
              <button
                type="button"
                onClick={() => {
                  setShowFallbackPin(false);
                  setSupPin('');
                }}
                className="text-[11px] font-semibold text-slate-500 hover:text-slate-700"
              >
                Batal
              </button>
            </div>
          )}
        </div>
      )}
    </div>
  );
}