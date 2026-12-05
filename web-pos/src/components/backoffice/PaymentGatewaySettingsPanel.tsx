import { useEffect, useState, type FormEvent } from 'react';
import { useQuery } from '@tanstack/react-query';
import {
  CheckCircle2,
  Copy,
  CreditCard,
  History,
  KeyRound,
  Loader2,
  PlugZap,
  QrCode,
  RefreshCw,
  Save,
  ShieldCheck,
  Smartphone,
  Wallet,
} from 'lucide-react';
import { APIError } from '../../lib/api';
import { formatCurrency, formatDateTime } from '../../lib/format';
import {
  paymentGatewayApi,
  type GatewayCapableMethod,
  type PaymentGatewayConfigInput,
  type PaymentGatewayEnvironment,
  type PaymentGatewayMode,
  type PaymentGatewayProvider,
} from '../../lib/paymentGatewayApi';

const METHOD_META: Array<{
  key: GatewayCapableMethod;
  label: string;
  localDesc: string;
  gatewayDesc: string;
  icon: typeof QrCode;
}> = [
  {
    key: 'qris',
    label: 'QRIS',
    localDesc: 'QRIS Dinamis Lokal (EMVCo CRC16-CCITT dari Master Bank, cek manual)',
    gatewayDesc: 'QRIS Resmi Payment Gateway (Auto-Verify Webhook + Customer Display)',
    icon: QrCode,
  },
  {
    key: 'credit_card',
    label: 'Kartu Kredit (CC)',
    localDesc: 'Mesin EDC Fisik Lokal (pilih bank + input nomor approval/referensi)',
    gatewayDesc: 'Prosedur Payment Gateway (Midtrans Snap / Xendit Invoice + Auto-Verify)',
    icon: CreditCard,
  },
  {
    key: 'debit_card',
    label: 'Kartu Debit',
    localDesc: 'Mesin EDC Fisik Lokal (pilih bank + input nomor approval/referensi)',
    gatewayDesc: 'Prosedur Payment Gateway (Direct Debit / Checkout Gateway + Auto-Verify)',
    icon: Wallet,
  },
  {
    key: 'ewallet',
    label: 'E-Wallet',
    localDesc: 'Transaksi E-Wallet Lokal / Manual (catat referensi manual)',
    gatewayDesc: 'GoPay / OVO / DANA / ShopeePay Resmi Payment Gateway + Auto-Verify',
    icon: Smartphone,
  },
];

export function PaymentGatewaySettingsPanel() {
  const [tab, setTab] = useState<'config' | 'logs'>('config');
  const [selectedOutletId, setSelectedOutletId] = useState<number>(0);

  const [isEnabled, setIsEnabled] = useState(false);
  const [provider, setProvider] = useState<PaymentGatewayProvider>('SIMULATOR');
  const [environment, setEnvironment] = useState<PaymentGatewayEnvironment>('SANDBOX');
  const [merchantId, setMerchantId] = useState('');
  const [clientKey, setClientKey] = useState('');
  const [serverKey, setServerKey] = useState('');
  const [webhookSecret, setWebhookSecret] = useState('');
  const [channelModes, setChannelModes] = useState<Record<GatewayCapableMethod, PaymentGatewayMode>>({
    qris: 'LOCAL',
    credit_card: 'LOCAL',
    debit_card: 'LOCAL',
    ewallet: 'LOCAL',
  });
  const [expiryMinutes, setExpiryMinutes] = useState(15);
  const [autoFinalize, setAutoFinalize] = useState(true);
  const [allowFallback, setAllowFallback] = useState(true);

  const [saving, setSaving] = useState(false);
  const [testing, setTesting] = useState(false);
  const [feedback, setFeedback] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  const [statusFilter, setStatusFilter] = useState('');

  const outletsQ = useQuery({
    queryKey: ['pg-outlets'],
    queryFn: paymentGatewayApi.listOutlets,
    staleTime: 60_000,
  });

  const configQ = useQuery({
    queryKey: ['pg-admin-config', selectedOutletId],
    queryFn: () => paymentGatewayApi.getAdminConfig(selectedOutletId > 0 ? selectedOutletId : null),
  });

  const txQ = useQuery({
    queryKey: ['pg-admin-tx', statusFilter],
    queryFn: () => paymentGatewayApi.listTransactions({ status: statusFilter, limit: 100 }),
    enabled: tab === 'logs',
  });

  useEffect(() => {
    const d = configQ.data;
    if (!d) return;
    setIsEnabled(Boolean(d.is_enabled));
    setProvider(d.provider || 'SIMULATOR');
    setEnvironment(d.environment || 'SANDBOX');
    setMerchantId(d.merchant_id || '');
    setClientKey(d.client_key || '');
    setServerKey('');
    setWebhookSecret('');
    setChannelModes({
      qris: d.channel_modes?.qris === 'GATEWAY' ? 'GATEWAY' : 'LOCAL',
      credit_card: d.channel_modes?.credit_card === 'GATEWAY' ? 'GATEWAY' : 'LOCAL',
      debit_card: d.channel_modes?.debit_card === 'GATEWAY' ? 'GATEWAY' : 'LOCAL',
      ewallet: d.channel_modes?.ewallet === 'GATEWAY' ? 'GATEWAY' : 'LOCAL',
    });
    setExpiryMinutes(d.expiry_minutes || 15);
    setAutoFinalize(d.auto_finalize !== false);
    setAllowFallback(d.allow_supervisor_local_fallback !== false);
  }, [configQ.data]);

  const buildPayload = (): PaymentGatewayConfigInput => ({
    outlet_id: selectedOutletId > 0 ? selectedOutletId : null,
    is_enabled: isEnabled,
    provider,
    environment,
    merchant_id: merchantId.trim(),
    client_key: clientKey.trim(),
    server_key: serverKey.trim() || undefined,
    webhook_secret: webhookSecret.trim() || undefined,
    channel_modes: channelModes,
    expiry_minutes: Math.max(1, Math.min(1440, Number(expiryMinutes) || 15)),
    auto_finalize: autoFinalize,
    allow_supervisor_local_fallback: allowFallback,
  });

  const handleSave = async (e: FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setFeedback(null);
    try {
      await paymentGatewayApi.saveAdminConfig(buildPayload());
      setServerKey('');
      setWebhookSecret('');
      await configQ.refetch();
      setFeedback({
        type: 'ok',
        text: 'Konfigurasi Payment Gateway & Dual-Mode Routing berhasil disimpan. Layar Kasir POS otomatis menyesuaikan.',
      });
    } catch (err) {
      setFeedback({
        type: 'err',
        text: err instanceof APIError ? err.message : 'Gagal menyimpan konfigurasi Payment Gateway.',
      });
    } finally {
      setSaving(false);
    }
  };

  const handleTestConnection = async () => {
    setTesting(true);
    setFeedback(null);
    try {
      const res = await paymentGatewayApi.testConnection(buildPayload());
      setFeedback({ type: 'ok', text: res.message || 'Koneksi Payment Gateway berhasil diverifikasi.' });
    } catch (err) {
      setFeedback({
        type: 'err',
        text: err instanceof APIError ? err.message : 'Tes koneksi Payment Gateway gagal.',
      });
    } finally {
      setTesting(false);
    }
  };

  const webhookFullUrl =
    typeof window !== 'undefined'
      ? `${window.location.origin}/api/v1/webhooks/payment/${provider.toLowerCase()}`
      : `/api/v1/webhooks/payment/${provider.toLowerCase()}`;

  const setAllModes = (mode: PaymentGatewayMode) => {
    setChannelModes({
      qris: mode,
      credit_card: mode,
      debit_card: mode,
      ewallet: mode,
    });
  };

  return (
    <div className="max-w-5xl space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-extrabold text-slate-900 dark:text-white flex items-center gap-2">
            <PlugZap className="h-5 w-5 text-indigo-600 dark:text-indigo-400" />
            Integrasi Payment Gateway (Dual-Mode Lokal vs. Gateway)
          </h1>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
            Atur apakah QRIS, Kartu Kredit, Kartu Debit, dan E-Wallet dijalankan via prosedur Lokal (EDC/QRIS lokal) atau via Payment Gateway (Midtrans / Xendit / Sandbox Simulator).
          </p>
        </div>

        <div className="inline-flex rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 p-1 text-xs font-bold">
          <button
            type="button"
            onClick={() => setTab('config')}
            className={`px-3 py-1.5 rounded-lg transition ${
              tab === 'config'
                ? 'bg-indigo-600 text-white'
                : 'text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
            }`}
          >
            Konfigurasi &amp; Routing
          </button>
          <button
            type="button"
            onClick={() => setTab('logs')}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg transition ${
              tab === 'logs'
                ? 'bg-indigo-600 text-white'
                : 'text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
            }`}
          >
            <History className="h-3.5 w-3.5" />
            Log Transaksi Gateway
          </button>
        </div>
      </div>

      {feedback && (
        <div
          className={`rounded-xl border px-4 py-2.5 text-xs font-semibold ${
            feedback.type === 'ok'
              ? 'bg-emerald-50 dark:bg-emerald-950/50 border-emerald-200 dark:border-emerald-800 text-emerald-800 dark:text-emerald-300'
              : 'bg-rose-50 dark:bg-rose-950/50 border-rose-200 dark:border-rose-800 text-rose-800 dark:text-rose-300'
          }`}
        >
          {feedback.text}
        </div>
      )}

      {tab === 'config' && (
        <form onSubmit={handleSave} className="space-y-5">
          <div className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-5 space-y-4">
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4 items-center">
              <div>
                <label className="block text-xs font-bold text-slate-700 dark:text-slate-200 mb-1">
                  Cakupan Konfigurasi (Multi-Tenant / Per Outlet)
                </label>
                <select
                  value={selectedOutletId}
                  onChange={(e) => setSelectedOutletId(Number(e.target.value))}
                  className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-xs font-semibold"
                >
                  <option value={0}>Default Tenant (Berlaku untuk Semua Outlet)</option>
                  {(outletsQ.data?.items ?? []).map((o) => (
                    <option key={o.outlet_id} value={o.outlet_id}>
                      Outlet Khusus: {o.outlet_code} — {o.outlet_name}
                    </option>
                  ))}
                </select>
              </div>

              <label className="flex items-center justify-between gap-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/50 p-3 cursor-pointer">
                <div>
                  <div className="text-xs font-extrabold text-slate-900 dark:text-white">
                    Aktifkan Integrasi Payment Gateway
                  </div>
                  <div className="text-[11px] text-slate-500 dark:text-slate-400">
                    Jika nonaktif, semua metode otomatis berjalan di mode LOKAL.
                  </div>
                </div>
                <input
                  type="checkbox"
                  checked={isEnabled}
                  onChange={(e) => setIsEnabled(e.target.checked)}
                  className="h-5 w-5 accent-indigo-600"
                />
              </label>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-3 gap-4 pt-2 border-t border-slate-100 dark:border-slate-800">
              <div>
                <label className="block text-xs font-bold text-slate-700 dark:text-slate-200 mb-1">
                  Provider Payment Gateway
                </label>
                <select
                  value={provider}
                  onChange={(e) => setProvider(e.target.value as PaymentGatewayProvider)}
                  className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-xs font-bold"
                >
                  <option value="SIMULATOR">Sandbox Simulator (Internal DEV/UAT)</option>
                  <option value="MIDTRANS">Midtrans (Core API QRIS + Snap)</option>
                  <option value="XENDIT">Xendit (QR Codes + Invoices)</option>
                </select>
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-700 dark:text-slate-200 mb-1">
                  Environment
                </label>
                <select
                  value={environment}
                  onChange={(e) => setEnvironment(e.target.value as PaymentGatewayEnvironment)}
                  className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-xs font-bold"
                >
                  <option value="SANDBOX">SANDBOX (Uji Coba)</option>
                  <option value="PRODUCTION">PRODUCTION (Live)</option>
                </select>
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-700 dark:text-slate-200 mb-1">
                  Masa Berlaku Tagihan (Menit)
                </label>
                <input
                  type="number"
                  min={1}
                  max={1440}
                  value={expiryMinutes}
                  onChange={(e) => setExpiryMinutes(Number(e.target.value))}
                  className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-xs font-mono"
                />
              </div>
            </div>

            {provider !== 'SIMULATOR' && (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4 pt-3 border-t border-slate-100 dark:border-slate-800">
                <div>
                  <label className="block text-xs font-bold text-slate-700 dark:text-slate-200 mb-1">
                    Merchant ID (Opsional)
                  </label>
                  <input
                    type="text"
                    value={merchantId}
                    onChange={(e) => setMerchantId(e.target.value)}
                    placeholder={provider === 'MIDTRANS' ? 'G123456789' : 'Merchant ID'}
                    className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-xs font-mono"
                  />
                </div>

                <div>
                  <label className="block text-xs font-bold text-slate-700 dark:text-slate-200 mb-1">
                    Client Key / Public Key
                  </label>
                  <input
                    type="text"
                    value={clientKey}
                    onChange={(e) => setClientKey(e.target.value)}
                    placeholder={provider === 'MIDTRANS' ? 'SB-Mid-client-...' : 'xnd_public_...'}
                    className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-xs font-mono"
                  />
                </div>

                <div>
                  <label className="flex items-center justify-between text-xs font-bold text-slate-700 dark:text-slate-200 mb-1">
                    <span className="inline-flex items-center gap-1">
                      <KeyRound className="h-3.5 w-3.5 text-amber-500" />
                      {provider === 'MIDTRANS' ? 'Server Key Midtrans' : 'Secret API Key Xendit'}
                    </span>
                    {configQ.data?.has_server_key && (
                      <span className="text-[10px] font-bold text-emerald-600 dark:text-emerald-400">
                        Tersimpan Terenkripsi
                      </span>
                    )}
                  </label>
                  <input
                    type="password"
                    value={serverKey}
                    onChange={(e) => setServerKey(e.target.value)}
                    placeholder={
                      configQ.data?.has_server_key
                        ? 'Kosongkan untuk mempertahankan key tersimpan'
                        : provider === 'MIDTRANS'
                          ? 'SB-Mid-server-...'
                          : 'xnd_development_...'
                    }
                    className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-xs font-mono"
                  />
                </div>

                <div>
                  <label className="flex items-center justify-between text-xs font-bold text-slate-700 dark:text-slate-200 mb-1">
                    <span>
                      {provider === 'XENDIT' ? 'Callback Verification Token (Wajib)' : 'Webhook Secret (Opsional)'}
                    </span>
                    {configQ.data?.has_webhook_secret && (
                      <span className="text-[10px] font-bold text-emerald-600 dark:text-emerald-400">
                        Tersimpan Terenkripsi
                      </span>
                    )}
                  </label>
                  <input
                    type="password"
                    value={webhookSecret}
                    onChange={(e) => setWebhookSecret(e.target.value)}
                    placeholder={
                      configQ.data?.has_webhook_secret
                        ? 'Kosongkan untuk mempertahankan token tersimpan'
                        : 'Tempel Verification Token dari dashboard gateway'
                    }
                    className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-xs font-mono"
                  />
                </div>
              </div>
            )}

            <div className="rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 px-3 py-2.5 flex flex-wrap items-center justify-between gap-2 text-xs">
              <div className="min-w-0">
                <span className="font-bold text-slate-600 dark:text-slate-300 mr-2">Webhook Callback URL:</span>
                <code className="font-mono text-indigo-700 dark:text-indigo-400 break-all">{webhookFullUrl}</code>
              </div>
              <button
                type="button"
                onClick={() => void navigator.clipboard.writeText(webhookFullUrl)}
                className="inline-flex items-center gap-1 rounded-lg border border-slate-300 dark:border-slate-700 px-2.5 py-1 text-[11px] font-bold"
              >
                <Copy className="h-3 w-3" />
                Salin URL
              </button>
            </div>
          </div>

          <div className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-5 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h2 className="text-sm font-extrabold text-slate-900 dark:text-white">
                  Aturan Routing per Metode Pembayaran (Lokal vs. Payment Gateway)
                </h2>
                <p className="text-[11px] text-slate-500 dark:text-slate-400">
                  Metode <b>Tunai</b> dan <b>Deduksi Gaji</b> selalu menggunakan prosedur Lokal.
                </p>
              </div>
              <div className="flex items-center gap-2 text-[11px] font-bold">
                <button
                  type="button"
                  onClick={() => setAllModes('LOCAL')}
                  className="rounded-lg border border-slate-300 dark:border-slate-700 px-2.5 py-1 hover:bg-slate-100 dark:hover:bg-slate-800"
                >
                  Semua Lokal
                </button>
                <button
                  type="button"
                  onClick={() => setAllModes('GATEWAY')}
                  className="rounded-lg border border-indigo-300 dark:border-indigo-700 text-indigo-700 dark:text-indigo-300 px-2.5 py-1 hover:bg-indigo-50 dark:hover:bg-indigo-950/40"
                >
                  Semua Gateway
                </button>
              </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              {METHOD_META.map((m) => {
                const Icon = m.icon;
                const mode = channelModes[m.key];
                const effectiveGateway = isEnabled && mode === 'GATEWAY';
                return (
                  <div
                    key={m.key}
                    className={`rounded-xl border p-3.5 space-y-2.5 transition ${
                      effectiveGateway
                        ? 'border-indigo-300 dark:border-indigo-700 bg-indigo-50/40 dark:bg-indigo-950/20'
                        : 'border-slate-200 dark:border-slate-800 bg-slate-50/50 dark:bg-slate-950/40'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-2 font-extrabold text-xs text-slate-900 dark:text-white">
                        <Icon className="h-4 w-4 text-indigo-600 dark:text-indigo-400" />
                        {m.label}
                      </div>
                      <div className="inline-flex rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 p-0.5 text-[11px] font-bold">
                        <button
                          type="button"
                          onClick={() => setChannelModes((prev) => ({ ...prev, [m.key]: 'LOCAL' }))}
                          className={`px-2.5 py-1 rounded-md transition ${
                            mode === 'LOCAL'
                              ? 'bg-slate-800 text-white dark:bg-slate-200 dark:text-slate-900'
                              : 'text-slate-500'
                          }`}
                        >
                          LOKAL
                        </button>
                        <button
                          type="button"
                          onClick={() => setChannelModes((prev) => ({ ...prev, [m.key]: 'GATEWAY' }))}
                          className={`px-2.5 py-1 rounded-md transition ${
                            mode === 'GATEWAY'
                              ? 'bg-indigo-600 text-white'
                              : 'text-slate-500'
                          }`}
                        >
                          GATEWAY
                        </button>
                      </div>
                    </div>
                    <p className="text-[11px] text-slate-600 dark:text-slate-400 leading-snug">
                      {effectiveGateway ? m.gatewayDesc : m.localDesc}
                    </p>
                  </div>
                );
              })}
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-3 pt-2 border-t border-slate-100 dark:border-slate-800">
              <label className="flex items-start gap-2.5 text-xs cursor-pointer">
                <input
                  type="checkbox"
                  checked={autoFinalize}
                  onChange={(e) => setAutoFinalize(e.target.checked)}
                  className="mt-0.5 h-4 w-4 accent-indigo-600"
                />
                <span>
                  <b className="block text-slate-900 dark:text-white">Otomatis Selesaikan Faktur saat PAID</b>
                  <span className="text-[11px] text-slate-500">
                    Begitu webhook/polling mengonfirmasi LUNAS, faktur langsung tersimpan &amp; struk tercetak.
                  </span>
                </span>
              </label>

              <label className="flex items-start gap-2.5 text-xs cursor-pointer">
                <input
                  type="checkbox"
                  checked={allowFallback}
                  onChange={(e) => setAllowFallback(e.target.checked)}
                  className="mt-0.5 h-4 w-4 accent-indigo-600"
                />
                <span>
                  <b className="block text-slate-900 dark:text-white">Izinkan Fallback Mode Lokal Darurat (PIN Supervisor)</b>
                  <span className="text-[11px] text-slate-500">
                    Jika gateway sedang gangguan, Supervisor dapat memasukkan PIN untuk memakai QRIS/EDC lokal.
                  </span>
                </span>
              </label>
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-end gap-2.5">
            <button
              type="button"
              disabled={testing}
              onClick={() => void handleTestConnection()}
              className="inline-flex items-center gap-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-4 py-2.5 text-xs font-bold text-slate-700 dark:text-slate-200 hover:bg-slate-50"
            >
              {testing ? <Loader2 className="h-4 w-4 animate-spin" /> : <ShieldCheck className="h-4 w-4 text-emerald-600" />}
              Tes Koneksi Provider
            </button>
            <button
              type="submit"
              disabled={saving}
              className="inline-flex items-center gap-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 disabled:opacity-50 text-white px-5 py-2.5 text-xs font-extrabold shadow-sm"
            >
              {saving ? <Loader2 className="h-4 w-4 animate-spin" /> : <Save className="h-4 w-4" />}
              Simpan Konfigurasi
            </button>
          </div>
        </form>
      )}

      {tab === 'logs' && (
        <div className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-5 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <select
                value={statusFilter}
                onChange={(e) => setStatusFilter(e.target.value)}
                className="rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-1.5 text-xs font-semibold"
              >
                <option value="">Semua Status</option>
                <option value="PAID">PAID (Lunas)</option>
                <option value="PENDING">PENDING</option>
                <option value="EXPIRED">EXPIRED</option>
                <option value="CANCELLED">CANCELLED</option>
              </select>
              <button
                type="button"
                onClick={() => void txQ.refetch()}
                className="inline-flex items-center gap-1 rounded-xl border border-slate-300 dark:border-slate-700 px-3 py-1.5 text-xs font-bold"
              >
                <RefreshCw className={`h-3.5 w-3.5 ${txQ.isFetching ? 'animate-spin' : ''}`} />
                Segarkan
              </button>
            </div>
            <div className="text-xs text-slate-500">
              Total: <b>{txQ.data?.count ?? 0}</b> transaksi gateway
            </div>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-xs text-left border-collapse tabular-nums">
              <thead>
                <tr className="border-b border-slate-200 dark:border-slate-800 text-[11px] uppercase text-slate-500">
                  <th className="py-2 pr-3">Waktu</th>
                  <th className="py-2 pr-3">Reference ID</th>
                  <th className="py-2 pr-3">Cabang / Terminal</th>
                  <th className="py-2 pr-3">Provider &amp; Metode</th>
                  <th className="py-2 pr-3 text-right">Nominal</th>
                  <th className="py-2 pr-3">Status</th>
                  <th className="py-2">Faktur POS</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {(txQ.data?.items ?? []).length === 0 ? (
                  <tr>
                    <td colSpan={7} className="py-8 text-center text-slate-400">
                      Belum ada riwayat transaksi Payment Gateway.
                    </td>
                  </tr>
                ) : (
                  (txQ.data?.items ?? []).map((tx) => (
                    <tr key={tx.intent_id} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40">
                      <td className="py-2.5 pr-3 whitespace-nowrap">{formatDateTime(tx.created_at)}</td>
                      <td className="py-2.5 pr-3 font-mono font-bold text-slate-800 dark:text-slate-200">
                        {tx.reference_id}
                      </td>
                      <td className="py-2.5 pr-3">
                        {tx.kode_cabang || '-'} · <span className="font-mono text-[11px]">{tx.terminal_id || '-'}</span>
                      </td>
                      <td className="py-2.5 pr-3">
                        <span className="font-bold">{tx.provider}</span> ({tx.payment_method.toUpperCase()})
                      </td>
                      <td className="py-2.5 pr-3 text-right font-bold">{formatCurrency(tx.amount)}</td>
                      <td className="py-2.5 pr-3">
                        <span
                          className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[10px] font-extrabold ${
                            tx.status === 'PAID'
                              ? 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300'
                              : tx.status === 'PENDING'
                                ? 'bg-amber-100 text-amber-800 dark:bg-amber-950 dark:text-amber-300'
                                : 'bg-slate-200 text-slate-700 dark:bg-slate-800 dark:text-slate-300'
                          }`}
                        >
                          {tx.status === 'PAID' && <CheckCircle2 className="h-3 w-3" />}
                          {tx.status}
                        </span>
                      </td>
                      <td className="py-2.5 font-mono font-bold text-indigo-700 dark:text-indigo-400">
                        {tx.kode_penjualan || <span className="text-slate-400 font-normal">Belum tertaut</span>}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
}