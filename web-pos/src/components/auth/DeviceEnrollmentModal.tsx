import { useEffect, useState, type FormEvent } from 'react';
import {
  CheckCircle2,
  KeyRound,
  Loader2,
  MessageCircle,
  Monitor,
  ShieldAlert,
  ShieldCheck,
  X,
} from 'lucide-react';
import { APIError } from '../../lib/api';
import { resolveDeviceIdentity } from '../../lib/deviceIdentity';
import {
  terminalAllowlistApi,
  type DeviceCheckResult,
  type RegisteredTerminalDevice,
} from '../../lib/terminalAllowlistApi';
import {
  buildDeviceActivationRequestMessage,
  fetchPublicSupportContacts,
  openWhatsAppChat,
  type PublicSupportContacts,
} from '../../lib/whatsappSupport';
import { useAuthStore } from '../../store/authStore';

interface DeviceEnrollmentModalProps {
  reasonMessage: string;
  defaultTerminalCode?: string;
  onClose: () => void;
  onEnrolled: (device: RegisteredTerminalDevice) => void;
}

export function DeviceEnrollmentModal({
  reasonMessage,
  defaultTerminalCode,
  onClose,
  onEnrolled,
}: DeviceEnrollmentModalProps) {
  const authUser = useAuthStore((s) => s.user);
  const authRole = useAuthStore((s) => s.role);
  const activeOutlet = useAuthStore((s) => s.activeOutlet);

  const [tab, setTab] = useState<'pin' | 'code'>('pin');
  const [loadingStatus, setLoadingStatus] = useState(true);
  const [deviceId, setDeviceId] = useState('');
  const [computerName, setComputerName] = useState('');
  const [checkInfo, setCheckInfo] = useState<DeviceCheckResult | null>(null);
  const [supportContacts, setSupportContacts] = useState<PublicSupportContacts | null>(null);

  // Form PIN Supervisor
  const [outletId, setOutletId] = useState<number>(0);
  const [terminalName, setTerminalName] = useState('');
  const [terminalCode, setTerminalCode] = useState(defaultTerminalCode || '');
  const [supervisorPin, setSupervisorPin] = useState('');
  const [supervisorUser, setSupervisorUser] = useState('');

  // Form Kode Aktivasi 6-Karakter
  const [pairingCode, setPairingCode] = useState('');
  const [codeTerminalName, setCodeTerminalName] = useState('');

  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    const init = async () => {
      setLoadingStatus(true);
      try {
        const identity = await resolveDeviceIdentity();
        if (!active) return;
        setDeviceId(identity.device_id);
        setComputerName(identity.computer_name);
        setTerminalName(`Kasir ${identity.computer_name}`);
        setCodeTerminalName(`Kasir ${identity.computer_name}`);

        const status = await terminalAllowlistApi.checkDevice(identity.device_id);
        if (!active) return;
        setCheckInfo(status);
        if (status.outlets && status.outlets.length > 0) {
          setOutletId(status.outlets[0].outlet_id);
        }
      } catch {
        // biarkan user tetap dapat mencoba enroll
      } finally {
        if (active) setLoadingStatus(false);
      }
    };
    void init();
    return () => {
      active = false;
    };
  }, []);

  const isRevoked = checkInfo?.device_status === 'REVOKED';

  useEffect(() => {
    let alive = true;
    const targetOutlet = outletId > 0 ? outletId : activeOutlet?.outlet_id ?? 0;
    void fetchPublicSupportContacts(targetOutlet).then((res) => {
      if (alive) setSupportContacts(res);
    });
    return () => {
      alive = false;
    };
  }, [outletId, activeOutlet?.outlet_id]);

  const supervisorWaNumber =
    supportContacts?.enabled ? supportContacts.supervisor_number || supportContacts.helpdesk_number : '';

  const handleRequestViaWhatsApp = () => {
    if (!supervisorWaNumber) return;
    const selectedOutletObj = checkInfo?.outlets?.find((o) => o.outlet_id === outletId);
    const outletLabel = selectedOutletObj
      ? `${selectedOutletObj.outlet_code} — ${selectedOutletObj.outlet_name}`
      : activeOutlet
        ? `${activeOutlet.outlet_code} — ${activeOutlet.outlet_name}`
        : supportContacts?.outlet_name || '';
    const msg = buildDeviceActivationRequestMessage({
      userName: authUser?.user_name,
      roleName: authRole?.role_name,
      computerName,
      deviceId,
      outletLabel,
      isRevoked,
    });
    openWhatsAppChat(supervisorWaNumber, msg);
  };

  const handleSubmitPIN = async (e: FormEvent) => {
    e.preventDefault();
    if (!deviceId) {
      setError('Identitas perangkat belum terbaca. Muat ulang halaman.');
      return;
    }
    if (outletId <= 0) {
      setError('Pilih outlet/cabang tujuan terlebih dahulu.');
      return;
    }
    if (supervisorPin.trim().length < 6) {
      setError('Masukkan PIN 6-digit Supervisor.');
      return;
    }
    setError(null);
    setSubmitting(true);
    try {
      const reg = await terminalAllowlistApi.enrollBySupervisorPIN({
        device_id: deviceId,
        terminal_code: terminalCode.trim() || undefined,
        terminal_name: terminalName.trim() || `Kasir ${computerName}`,
        outlet_id: outletId,
        computer_name: computerName,
        supervisor_pin: supervisorPin.trim(),
        supervisor_user_name: supervisorUser.trim() || undefined,
      });
      onEnrolled(reg);
    } catch (err) {
      setError(err instanceof APIError ? err.message : 'Gagal mendaftarkan perangkat dengan PIN Supervisor.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleSubmitCode = async (e: FormEvent) => {
    e.preventDefault();
    if (!deviceId) {
      setError('Identitas perangkat belum terbaca. Muat ulang halaman.');
      return;
    }
    if (pairingCode.replace(/[^a-zA-Z0-9]/g, '').length < 6) {
      setError('Masukkan kode aktivasi 6 karakter dari Admin/Supervisor (contoh: ABC-123).');
      return;
    }
    setError(null);
    setSubmitting(true);
    try {
      const reg = await terminalAllowlistApi.enrollByPairingCode({
        device_id: deviceId,
        pairing_code: pairingCode.trim().toUpperCase(),
        terminal_name: codeTerminalName.trim() || `Kasir ${computerName}`,
        computer_name: computerName,
      });
      onEnrolled(reg);
    } catch (err) {
      setError(err instanceof APIError ? err.message : 'Kode aktivasi tidak valid atau kedaluwarsa.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-slate-950/80 backdrop-blur-xs flex items-center justify-center p-4"
      onClick={() => !submitting && onClose()}
    >
      <div
        className="w-full max-w-lg rounded-2xl border border-rose-300 dark:border-rose-800 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-2xl overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="bg-rose-500/15 dark:bg-rose-950/60 px-5 py-4 border-b border-rose-200 dark:border-rose-800 flex items-start justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <ShieldAlert className="h-5 w-5 text-rose-600 dark:text-rose-400 shrink-0" />
            <div>
              <h2 className="text-sm font-extrabold text-slate-900 dark:text-white">
                {isRevoked ? 'Izin Perangkat Telah Dicabut' : 'Perangkat Belum Terdaftar sebagai Terminal Kasir'}
              </h2>
              <p className="text-[11px] text-slate-600 dark:text-slate-300 mt-0.5">
                {reasonMessage}
              </p>
            </div>
          </div>
          <button
            type="button"
            disabled={submitting}
            onClick={onClose}
            className="rounded-lg p-1 text-slate-500 hover:bg-slate-200/70 dark:hover:bg-slate-800"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="p-5 space-y-4 text-xs">
          {/* Device Fingerprint Info */}
          <div className="rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950/60 p-3 space-y-1">
            <div className="flex items-center justify-between gap-2">
              <span className="text-slate-500 inline-flex items-center gap-1.5">
                <Monitor className="h-3.5 w-3.5" />
                Komputer / Perangkat
              </span>
              <span className="font-bold text-slate-900 dark:text-white">{computerName || 'Mendeteksi...'}</span>
            </div>
            <div className="flex items-center justify-between gap-2">
              <span className="text-slate-500">Device ID</span>
              <code className="font-mono text-[11px] text-indigo-600 dark:text-indigo-400 truncate max-w-[260px]">
                {deviceId || '-'}
              </code>
            </div>
          </div>

          {loadingStatus ? (
            <div className="py-6 flex items-center justify-center gap-2 text-slate-500">
              <Loader2 className="h-4 w-4 animate-spin" />
              Memeriksa status registrasi perangkat...
            </div>
          ) : isRevoked ? (
            <div className="space-y-4">
              <div className="rounded-xl border border-rose-200 dark:border-rose-800 bg-rose-50 dark:bg-rose-950/40 p-3.5 text-rose-800 dark:text-rose-200 leading-relaxed">
                Perangkat ini berstatus <b>REVOKED</b>. Hubungi Admin/Supervisor untuk mengaktifkan kembali perangkat di Backoffice (<b>Pengaturan → Master Terminal → Device Allowlist</b>).
              </div>
              <div className="flex flex-wrap items-center justify-end gap-2">
                {supervisorWaNumber && (
                  <button
                    type="button"
                    onClick={handleRequestViaWhatsApp}
                    className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white px-4 py-2 font-bold"
                  >
                    <MessageCircle className="h-4 w-4" />
                    Hubungi Supervisor via WA
                  </button>
                )}
                <button
                  type="button"
                  onClick={onClose}
                  className="rounded-xl bg-slate-800 dark:bg-slate-200 text-white dark:text-slate-900 px-4 py-2 font-bold"
                >
                  Tutup
                </button>
              </div>
            </div>
          ) : (
            <>
              {/* Tab Switcher */}
              <div className="grid grid-cols-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-100 dark:bg-slate-950 p-1 font-bold">
                <button
                  type="button"
                  onClick={() => {
                    setTab('pin');
                    setError(null);
                  }}
                  className={`py-2 rounded-lg transition inline-flex items-center justify-center gap-1.5 ${
                    tab === 'pin'
                      ? 'bg-white dark:bg-slate-800 text-indigo-700 dark:text-indigo-300 shadow-xs'
                      : 'text-slate-500'
                  }`}
                >
                  <ShieldCheck className="h-3.5 w-3.5" />
                  PIN Supervisor (Di Lokasi)
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setTab('code');
                    setError(null);
                  }}
                  className={`py-2 rounded-lg transition inline-flex items-center justify-center gap-1.5 ${
                    tab === 'code'
                      ? 'bg-white dark:bg-slate-800 text-indigo-700 dark:text-indigo-300 shadow-xs'
                      : 'text-slate-500'
                  }`}
                >
                  <KeyRound className="h-3.5 w-3.5" />
                  Kode Aktivasi 6-Karakter
                </button>
              </div>

              {error && (
                <div className="rounded-xl border border-rose-300 dark:border-rose-800 bg-rose-50 dark:bg-rose-950/60 px-3 py-2 font-semibold text-rose-700 dark:text-rose-300">
                  {error}
                </div>
              )}

              {tab === 'pin' ? (
                <form onSubmit={handleSubmitPIN} className="space-y-3">
                  <div>
                    <label className="block font-bold text-slate-700 dark:text-slate-200 mb-1">
                      Outlet / Cabang Penempatan
                    </label>
                    <select
                      value={outletId}
                      onChange={(e) => setOutletId(Number(e.target.value))}
                      className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 font-semibold"
                    >
                      {(checkInfo?.outlets ?? []).map((o) => (
                        <option key={o.outlet_id} value={o.outlet_id}>
                          {o.outlet_code} — {o.outlet_name}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <label className="block font-bold text-slate-700 dark:text-slate-200 mb-1">
                        Nama Terminal / Meja Kasir
                      </label>
                      <input
                        type="text"
                        required
                        value={terminalName}
                        onChange={(e) => setTerminalName(e.target.value)}
                        placeholder="Misal: Kasir Meja 02"
                        className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2"
                      />
                    </div>
                    <div>
                      <label className="block font-bold text-slate-700 dark:text-slate-200 mb-1">
                        Kode Terminal (Opsional)
                      </label>
                      <input
                        type="text"
                        value={terminalCode}
                        onChange={(e) => setTerminalCode(e.target.value.toUpperCase())}
                        placeholder="Otomatis mis. KASIR-PMR"
                        className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 font-mono"
                      />
                    </div>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1 border-t border-slate-200 dark:border-slate-800">
                    <div>
                      <label className="block font-bold text-slate-700 dark:text-slate-200 mb-1">
                        PIN 6-Digit Supervisor *
                      </label>
                      <input
                        type="password"
                        inputMode="numeric"
                        maxLength={6}
                        required
                        value={supervisorPin}
                        onChange={(e) => setSupervisorPin(e.target.value.replace(/\D/g, '').slice(0, 6))}
                        placeholder="••••••"
                        className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 font-mono tracking-widest text-center font-bold"
                      />
                    </div>
                    <div>
                      <label className="block font-bold text-slate-700 dark:text-slate-200 mb-1">
                        Username SPV (Opsional)
                      </label>
                      <input
                        type="text"
                        value={supervisorUser}
                        onChange={(e) => setSupervisorUser(e.target.value)}
                        placeholder="Kosongkan jika PIN unik"
                        className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2"
                      />
                    </div>
                  </div>

                  <div className="flex items-center justify-end gap-2 pt-2">
                    <button
                      type="button"
                      disabled={submitting}
                      onClick={onClose}
                      className="rounded-xl border border-slate-300 dark:border-slate-700 px-4 py-2 font-bold"
                    >
                      Batal
                    </button>
                    <button
                      type="submit"
                      disabled={submitting || supervisorPin.length !== 6}
                      className="inline-flex items-center gap-1.5 rounded-xl bg-indigo-600 hover:bg-indigo-700 disabled:opacity-50 text-white px-4 py-2 font-extrabold"
                    >
                      {submitting ? <Loader2 className="h-4 w-4 animate-spin" /> : <CheckCircle2 className="h-4 w-4" />}
                      Daftarkan &amp; Lanjut Login
                    </button>
                  </div>
                </form>
              ) : (
                <form onSubmit={handleSubmitCode} className="space-y-3">
                  <div>
                    <label className="block font-bold text-slate-700 dark:text-slate-200 mb-1">
                      Kode Aktivasi 6-Karakter dari Admin / Backoffice *
                    </label>
                    <input
                      type="text"
                      required
                      maxLength={10}
                      value={pairingCode}
                      onChange={(e) => setPairingCode(e.target.value.toUpperCase())}
                      placeholder="Contoh: A7K-92P"
                      className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2.5 font-mono text-base font-extrabold tracking-widest text-center uppercase"
                    />
                  </div>
                  <div>
                    <label className="block font-bold text-slate-700 dark:text-slate-200 mb-1">
                      Nama Terminal / Perangkat
                    </label>
                    <input
                      type="text"
                      value={codeTerminalName}
                      onChange={(e) => setCodeTerminalName(e.target.value)}
                      placeholder="Misal: Tablet Pameran Booth 01"
                      className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2"
                    />
                  </div>

                  <div className="flex items-center justify-end gap-2 pt-2">
                    <button
                      type="button"
                      disabled={submitting}
                      onClick={onClose}
                      className="rounded-xl border border-slate-300 dark:border-slate-700 px-4 py-2 font-bold"
                    >
                      Batal
                    </button>
                    <button
                      type="submit"
                      disabled={submitting || pairingCode.trim().length < 6}
                      className="inline-flex items-center gap-1.5 rounded-xl bg-indigo-600 hover:bg-indigo-700 disabled:opacity-50 text-white px-4 py-2 font-extrabold"
                    >
                      {submitting ? <Loader2 className="h-4 w-4 animate-spin" /> : <CheckCircle2 className="h-4 w-4" />}
                      Aktivasi &amp; Lanjut Login
                    </button>
                  </div>
                </form>
              )}

              {supervisorWaNumber && (
                <div className="pt-3 border-t border-slate-200 dark:border-slate-800 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                  <span className="text-[11px] text-slate-500 dark:text-slate-400">
                    Supervisor tidak di lokasi? Minta Kode Aktivasi 6-Karakter via WhatsApp:
                  </span>
                  <button
                    type="button"
                    onClick={handleRequestViaWhatsApp}
                    className="inline-flex items-center justify-center gap-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white px-3.5 py-2 text-[11px] font-extrabold shrink-0"
                  >
                    <MessageCircle className="h-3.5 w-3.5" />
                    Minta Kode Aktivasi ke Supervisor (WA)
                  </button>
                </div>
              )}
            </>
          )}
        </div>
      </div>
    </div>
  );
}