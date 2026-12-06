import { useEffect, useState, type FormEvent } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Eye, EyeOff, Headphones, Mail, MessageSquare, Save, Send, ShieldAlert } from 'lucide-react';
import { APIError, type CommunicationSettingsConfig } from '../../lib/api';
import { backofficeApi } from '../../lib/backofficeApi';
import { clearSupportContactsCache } from '../../lib/whatsappSupport';

const EMPTY_COMM: CommunicationSettingsConfig = {
  smtp_host: '',
  smtp_port: 587,
  smtp_user: '',
  smtp_pass: '',
  sender_name: 'SYSPro POS',
  is_ssl: true,
  wa_api_url: '',
  wa_api_token: '',
  wa_default_number: '',
  telegram_bot_token: '',
  telegram_chat_id: '',
  support_whatsapp_enabled: true,
  support_whatsapp_supervisor_default: '',
  support_whatsapp_helpdesk_number: '',
};

/**
 * Form Pengaturan Komunikasi (Email SMTP, WhatsApp Gateway, Telegram Bot)
 * Dimigrasikan dari tabCommunication pada legacy frmSettingHardware.vb ke form mandiri.
 * Role Isolation (README §3): Hanya Administrator (role_id = 1) & Developer (role_id = 99).
 */
export function CommunicationSettingsPanel() {
  const [form, setForm] = useState<CommunicationSettingsConfig>(EMPTY_COMM);
  const [showPass, setShowPass] = useState(false);
  const [testToEmail, setTestToEmail] = useState('');
  const [saving, setSaving] = useState(false);
  const [testingEmail, setTestingEmail] = useState(false);
  const [feedback, setFeedback] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  const commQ = useQuery({
    queryKey: ['bo-comm-settings'],
    queryFn: backofficeApi.getCommunicationSettings,
  });

  useEffect(() => {
    if (commQ.data) {
      setForm(commQ.data);
    }
  }, [commQ.data]);

  const handleSave = async (e: FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setFeedback(null);
    try {
      const saved = await backofficeApi.saveCommunicationSettings(form);
      setForm(saved);
      clearSupportContactsCache();
      void commQ.refetch();
      setFeedback({ type: 'ok', text: 'Pengaturan Komunikasi (Email SMTP, WhatsApp Gateway, Telegram & Support WA) berhasil disimpan!' });
    } catch (err) {
      setFeedback({ type: 'err', text: err instanceof APIError ? err.message : 'Gagal menyimpan pengaturan komunikasi.' });
    } finally {
      setSaving(false);
    }
  };

  const handleTestEmail = async () => {
    setTestingEmail(true);
    setFeedback(null);
    try {
      const res = await backofficeApi.testCommunicationEmail({
        smtp_host: form.smtp_host,
        smtp_port: form.smtp_port,
        smtp_user: form.smtp_user,
        smtp_pass: form.smtp_pass,
        sender_name: form.sender_name,
        to_email: testToEmail.trim() || form.smtp_user,
      });
      setFeedback({ type: 'ok', text: `Email test berhasil dikirim ke ${res.to}!` });
    } catch (err) {
      setFeedback({ type: 'err', text: err instanceof APIError ? err.message : 'Gagal mengirim email test.' });
    } finally {
      setTestingEmail(false);
    }
  };

  return (
    <div className="max-w-5xl space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-extrabold flex items-center gap-2 text-slate-900 dark:text-white">
            <Mail className="h-5 w-5 text-indigo-600 dark:text-indigo-400" />
            Pengaturan Komunikasi — Email, WhatsApp &amp; Telegram (frmSettingCommunication)
          </h1>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
            Konfigurasi server SMTP (<code className="font-mono">public.t_email_config</code>) serta gateway notifikasi WhatsApp &amp; Telegram (<code className="font-mono">public.t_app_config</code>).
          </p>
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

      <form onSubmit={handleSave} className="space-y-4 text-xs">
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          {/* Card 1: Email SMTP (t_email_config) */}
          <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-3.5 shadow-sm">
            <h2 className="text-sm font-extrabold flex items-center gap-2 text-slate-900 dark:text-white border-b border-slate-100 dark:border-slate-800 pb-2">
              <Mail className="h-4 w-4 text-indigo-600" />
              1. Konfigurasi Email SMTP (`t_email_config`)
            </h2>

            <div className="grid grid-cols-3 gap-3">
              <div className="col-span-2">
                <label className="font-semibold text-slate-600 dark:text-slate-300">SMTP Host</label>
                <input
                  value={form.smtp_host}
                  onChange={(e) => setForm((f) => ({ ...f, smtp_host: e.target.value }))}
                  placeholder="smtp.gmail.com"
                  className="mt-1 w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 font-mono"
                />
              </div>
              <div>
                <label className="font-semibold text-slate-600 dark:text-slate-300">Port</label>
                <input
                  type="number"
                  value={form.smtp_port}
                  onChange={(e) => setForm((f) => ({ ...f, smtp_port: Number(e.target.value) || 587 }))}
                  placeholder="587"
                  className="mt-1 w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 font-mono"
                />
              </div>
            </div>

            <div>
              <label className="font-semibold text-slate-600 dark:text-slate-300">Email Pengirim (`smtp_user`)</label>
              <input
                type="email"
                value={form.smtp_user}
                onChange={(e) => setForm((f) => ({ ...f, smtp_user: e.target.value }))}
                placeholder="notifikasi@syaamil.id"
                className="mt-1 w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2"
              />
            </div>

            <div>
              <label className="font-semibold text-slate-600 dark:text-slate-300">Password / App Password (`smtp_pass`)</label>
              <div className="relative mt-1">
                <input
                  type={showPass ? 'text' : 'password'}
                  value={form.smtp_pass}
                  onChange={(e) => setForm((f) => ({ ...f, smtp_pass: e.target.value }))}
                  placeholder="••••••••••••"
                  className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 pr-9"
                />
                <button
                  type="button"
                  onClick={() => setShowPass((v) => !v)}
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700 dark:hover:text-slate-200"
                >
                  {showPass ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                </button>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 items-center">
              <div>
                <label className="font-semibold text-slate-600 dark:text-slate-300">Nama Pengirim (`sender_name`)</label>
                <input
                  value={form.sender_name}
                  onChange={(e) => setForm((f) => ({ ...f, sender_name: e.target.value }))}
                  placeholder="SYSPro Store Official"
                  className="mt-1 w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2"
                />
              </div>
              <label className="inline-flex items-center gap-2 font-semibold cursor-pointer pt-4">
                <input
                  type="checkbox"
                  checked={form.is_ssl}
                  onChange={(e) => setForm((f) => ({ ...f, is_ssl: e.target.checked }))}
                  className="rounded border-slate-300 text-indigo-600"
                />
                Aktifkan SSL / TLS (`is_ssl`)
              </label>
            </div>

            <div className="pt-2 border-t border-slate-100 dark:border-slate-800 flex flex-wrap gap-2">
              <input
                type="email"
                value={testToEmail}
                onChange={(e) => setTestToEmail(e.target.value)}
                placeholder="Email tujuan test (kosong = email pengirim)"
                className="flex-1 min-w-[180px] rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-3 py-1.5"
              />
              <button
                type="button"
                disabled={testingEmail || !form.smtp_host || !form.smtp_user}
                onClick={() => void handleTestEmail()}
                className="inline-flex items-center gap-1.5 rounded-xl border border-indigo-300 dark:border-indigo-700 text-indigo-700 dark:text-indigo-300 hover:bg-indigo-50 dark:hover:bg-indigo-950 disabled:opacity-40 px-3.5 py-1.5 font-bold"
              >
                <Send className="h-3.5 w-3.5" />
                {testingEmail ? 'Mengirim...' : 'Tes Kirim Email'}
              </button>
            </div>
          </div>

          {/* Card 2 & 3: WhatsApp Gateway + Telegram Bot */}
          <div className="space-y-4">
            <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-3 shadow-sm">
              <h2 className="text-sm font-extrabold flex items-center gap-2 text-emerald-700 dark:text-emerald-400 border-b border-slate-100 dark:border-slate-800 pb-2">
                <MessageSquare className="h-4 w-4" />
                2. WhatsApp Gateway API (`WA_API_*`)
              </h2>
              <div>
                <label className="font-semibold text-slate-600 dark:text-slate-300">WhatsApp API URL (`WA_API_URL`)</label>
                <input
                  value={form.wa_api_url}
                  onChange={(e) => setForm((f) => ({ ...f, wa_api_url: e.target.value }))}
                  placeholder="https://api.fonnte.com/send"
                  className="mt-1 w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 font-mono"
                />
              </div>
              <div>
                <label className="font-semibold text-slate-600 dark:text-slate-300">API Token (`WA_API_TOKEN`)</label>
                <input
                  type={showPass ? 'text' : 'password'}
                  value={form.wa_api_token}
                  onChange={(e) => setForm((f) => ({ ...f, wa_api_token: e.target.value }))}
                  placeholder="Token gateway WhatsApp"
                  className="mt-1 w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 font-mono"
                />
              </div>
              <div>
                <label className="font-semibold text-slate-600 dark:text-slate-300">Nomor Default Pengirim / Admin (`WA_DEFAULT_NUMBER`)</label>
                <input
                  value={form.wa_default_number}
                  onChange={(e) => setForm((f) => ({ ...f, wa_default_number: e.target.value }))}
                  placeholder="62812xxxxxxx"
                  className="mt-1 w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 font-mono"
                />
              </div>
            </div>

            <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-3 shadow-sm">
              <h2 className="text-sm font-extrabold flex items-center gap-2 text-sky-700 dark:text-sky-400 border-b border-slate-100 dark:border-slate-800 pb-2">
                <Send className="h-4 w-4" />
                3. Telegram Bot Notifikasi (`TELEGRAM_*`)
              </h2>
              <div>
                <label className="font-semibold text-slate-600 dark:text-slate-300">Telegram Bot Token (`TELEGRAM_BOT_TOKEN`)</label>
                <input
                  type={showPass ? 'text' : 'password'}
                  value={form.telegram_bot_token}
                  onChange={(e) => setForm((f) => ({ ...f, telegram_bot_token: e.target.value }))}
                  placeholder="123456:ABC-DEF..."
                  className="mt-1 w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 font-mono"
                />
              </div>
              <div>
                <label className="font-semibold text-slate-600 dark:text-slate-300">Chat ID Grup / Admin (`TELEGRAM_CHAT_ID`)</label>
                <input
                  value={form.telegram_chat_id}
                  onChange={(e) => setForm((f) => ({ ...f, telegram_chat_id: e.target.value }))}
                  placeholder="-1001234567890"
                  className="mt-1 w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 font-mono"
                />
              </div>
            </div>
          </div>
        </div>

        {/* Card 4: Support & Eskalasi WhatsApp Kontekstual */}
        <div className="rounded-2xl border border-emerald-200 dark:border-emerald-800/80 bg-white dark:bg-slate-900 p-5 space-y-3.5 shadow-sm">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 dark:border-slate-800 pb-2.5">
            <h2 className="text-sm font-extrabold flex items-center gap-2 text-emerald-700 dark:text-emerald-400">
              <Headphones className="h-4 w-4" />
              4. Support &amp; Eskalasi WhatsApp Kontekstual (`support.whatsapp_*`)
            </h2>
            <label className="inline-flex items-center gap-2 font-bold text-slate-700 dark:text-slate-200 cursor-pointer">
              <input
                type="checkbox"
                checked={form.support_whatsapp_enabled !== false}
                onChange={(e) => setForm((f) => ({ ...f, support_whatsapp_enabled: e.target.checked }))}
                className="rounded border-slate-300 text-emerald-600"
              />
              Aktifkan Tombol Bantuan WhatsApp
            </label>
          </div>

          <p className="text-[11px] text-slate-500 dark:text-slate-400 leading-relaxed">
            Menampilkan tombol <strong>Click-to-Chat WhatsApp</strong> ber-template otomatis di Pusat Bantuan (<code>/help</code>),
            modal error kritis (<code>403 DEVICE_NOT_REGISTERED</code> &amp; <code>409 CASHIER_ALREADY_ONLINE</code>), serta dropdown profil user.
            Awalan <code>08...</code> otomatis dinormalisasi ke format internasional <code>628...</code>.
          </p>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
            <div>
              <label className="font-semibold text-slate-600 dark:text-slate-300">
                Nomor WA Supervisor Default (`support.whatsapp_supervisor_default`)
              </label>
              <input
                value={form.support_whatsapp_supervisor_default ?? ''}
                onChange={(e) => setForm((f) => ({ ...f, support_whatsapp_supervisor_default: e.target.value }))}
                placeholder="6281234567890 (atau 081234567890)"
                className="mt-1 w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 font-mono"
              />
              <p className="text-[10px] text-slate-400 mt-1">
                Digunakan sebagai cadangan apabila profil Outlet (<code>t_org_outlet.phone</code>) belum mengisi nomor PIC cabang.
              </p>
            </div>
            <div>
              <label className="font-semibold text-slate-600 dark:text-slate-300">
                Nomor WA Helpdesk IT (`support.whatsapp_helpdesk_number`)
              </label>
              <input
                value={form.support_whatsapp_helpdesk_number ?? ''}
                onChange={(e) => setForm((f) => ({ ...f, support_whatsapp_helpdesk_number: e.target.value }))}
                placeholder="6281298765432 (atau 081298765432)"
                className="mt-1 w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 font-mono"
              />
              <p className="text-[10px] text-slate-400 mt-1">
                Tujuan eskalasi kendala Print Bridge, jaringan/server, Payment Gateway, atau gangguan hardware.
              </p>
            </div>
          </div>

          <div className="rounded-xl border border-amber-200 dark:border-amber-800/70 bg-amber-50/70 dark:bg-amber-950/30 px-3.5 py-2.5 text-[11px] text-amber-900 dark:text-amber-200 flex items-start gap-2">
            <ShieldAlert className="h-4 w-4 text-amber-600 dark:text-amber-400 shrink-0 mt-0.5" />
            <span>
              <strong>SOP Keamanan:</strong> Supervisor dilarang mengirim PIN 6-digit pribadinya via WhatsApp. Untuk aktivasi
              perangkat jarak jauh, buat <strong>Kode Aktivasi 6-Karakter sekali pakai</strong> di <em>Device Allowlist</em>; untuk
              memutus sesi kasir jarak jauh, gunakan <strong>Force Logout</strong> di <em>Sesi Online &amp; Terminal</em>.
            </span>
          </div>
        </div>

        <div className="flex justify-end">
          <button
            type="submit"
            disabled={saving || commQ.isLoading}
            className="inline-flex items-center gap-1.5 rounded-xl bg-indigo-600 hover:bg-indigo-700 disabled:opacity-50 text-white px-6 py-2.5 text-xs font-bold shadow-sm"
          >
            <Save className="h-4 w-4" />
            {saving ? 'Menyimpan...' : 'Simpan Pengaturan Komunikasi'}
          </button>
        </div>
      </form>
    </div>
  );
}
