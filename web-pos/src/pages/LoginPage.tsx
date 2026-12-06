import { DeviceEnrollmentModal } from '../components/auth/DeviceEnrollmentModal';
import type { RegisteredTerminalDevice } from '../lib/terminalAllowlistApi';
import { useCallback, useEffect, useRef, useState, type FormEvent } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  AlertTriangle,
  Delete,
  Eye,
  EyeOff,
  Hash,
  KeyRound,
  Laptop,
  MessageCircle,
  Monitor,
  ShieldAlert,
  ShieldCheck,
  User,
  X,
} from 'lucide-react';
import { APIError, posApi, type ActiveDeviceSession } from '../lib/api';
import { formatAppVersion, WEB_APP_VERSION } from '../lib/appVersion';
import {
  buildSessionTakeoverRequestMessage,
  fetchPublicSupportContacts,
  openWhatsAppChat,
  type PublicSupportContacts,
} from '../lib/whatsappSupport';
import {
  consumeSessionRevokedNotice,
  detectBrowserOSLabel,
  resolveDeviceIdentity,
} from '../lib/deviceIdentity';
import { resolvePostLoginRoute, resolveSessionRoleId } from '../lib/roleAccess';
import { useAuthStore } from '../store/authStore';
import { useBrandingStore } from '../store/brandingStore';
import { useThemeStore } from '../store/themeStore';
import { TenantBrandLogo } from '../components/common/TenantBrandLogo';
import { PWAInstallBanner } from '../components/PWAInstallBanner';

type LoginMode = 'pin' | 'standard';

type PendingTakeoverAuth =
  | { mode: 'pin'; pin: string }
  | { mode: 'standard'; userName: string; password: string };

interface SessionConflictState {
  message: string;
  activeSession?: ActiveDeviceSession;
  pending: PendingTakeoverAuth;
}

const REMEMBER_USER_KEY = 'syspro-pos-remember-username';

function formatDateTimeID(iso?: string): string {
  if (!iso) return '-';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleString('id-ID', {
    day: '2-digit',
    month: 'short',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
  });
}

export function LoginPage() {
  const navigate = useNavigate();
  const setSession = useAuthStore((s) => s.setSession);
  const branding = useBrandingStore((s) => s.branding);
  const loadPublicBranding = useBrandingStore((s) => s.loadPublicBranding);
  const applyToDom = useThemeStore((s) => s.applyToDom);
  const savedTerminal = useAuthStore((s) => s.terminalId);

  const [mode, setMode] = useState<LoginMode>('pin');
  const [pinCode, setPinCode] = useState('');
  const [userName, setUserName] = useState(() => localStorage.getItem(REMEMBER_USER_KEY) ?? '');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [rememberMe, setRememberMe] = useState(() => Boolean(localStorage.getItem(REMEMBER_USER_KEY)));
  const [terminalId, setTerminalId] = useState(savedTerminal || 'WEB-POS-01');
  const [computerLabel, setComputerLabel] = useState(() => detectBrowserOSLabel());
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [sessionNotice, setSessionNotice] = useState<string | null>(null);

  // Modal konflik sesi kasir (role_id = 2) -> Otorisasi PIN Supervisor untuk ambil alih
  const [conflict, setConflict] = useState<SessionConflictState | null>(null);
  const [enrollGate, setEnrollGate] = useState<{ message: string; pending: PendingTakeoverAuth } | null>(null);
  const [supervisorPin, setSupervisorPin] = useState('');
  const [supervisorUser, setSupervisorUser] = useState('');
  const [takeoverLoading, setTakeoverLoading] = useState(false);
  const [takeoverError, setTakeoverError] = useState<string | null>(null);
  const [supportContacts, setSupportContacts] = useState<PublicSupportContacts | null>(null);

  useEffect(() => {
    if (!conflict) return;
    let alive = true;
    void fetchPublicSupportContacts().then((res) => {
      if (alive) setSupportContacts(res);
    });
    return () => {
      alive = false;
    };
  }, [conflict]);

  const conflictWaNumber = supportContacts?.enabled
    ? supportContacts.supervisor_number || supportContacts.helpdesk_number
    : '';

  const handleRequestTakeoverViaWA = () => {
    if (!conflict || !conflictWaNumber) return;
    const msg = buildSessionTakeoverRequestMessage({
      userName:
        conflict.activeSession?.user_name ||
        (conflict.pending.mode === 'standard' ? conflict.pending.userName : 'Kasir'),
      activeTerminal: conflict.activeSession?.terminal_id,
      activeComputer: conflict.activeSession?.computer_name,
      newTerminal: terminalId,
      newComputer: computerLabel,
    });
    openWhatsAppChat(conflictWaNumber, msg);
  };

  const pinInputRef = useRef<HTMLInputElement>(null);
  const userInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    applyToDom();
    void loadPublicBranding();
    const notice = consumeSessionRevokedNotice();
    if (notice) setSessionNotice(notice);
    void resolveDeviceIdentity(true).then((id) => {
      if (id.computer_name) setComputerLabel(id.computer_name);
    });
  }, [applyToDom, loadPublicBranding]);

  useEffect(() => {
    setError(null);
    if (mode === 'pin') {
      setPinCode('');
      pinInputRef.current?.focus();
    } else {
      userInputRef.current?.focus();
    }
  }, [mode]);

  const completeLoginSuccess = useCallback(
    (result: Awaited<ReturnType<typeof posApi.login>>, cleanTerminal: string, savedUser?: string) => {
      if (savedUser !== undefined) {
        if (rememberMe) {
          localStorage.setItem(REMEMBER_USER_KEY, savedUser);
        } else {
          localStorage.removeItem(REMEMBER_USER_KEY);
        }
      }
      setSession(result, cleanTerminal);
      const rId = resolveSessionRoleId(result.user?.role_id, result.role?.role_id, result.scopes);
      navigate(resolvePostLoginRoute(rId, result.role, result.menus?.length ?? 0), { replace: true });
    },
    [rememberMe, setSession, navigate],
  );

  const submitPinLogin = useCallback(
    async (sixDigitPin: string) => {
      if (loading) return;
      setError(null);
      setSessionNotice(null);
      setLoading(true);
      try {
        const cleanTerminal = terminalId.trim() || 'WEB-POS-01';
        const identity = await resolveDeviceIdentity();
        const result = await posApi.loginWithPin(sixDigitPin, cleanTerminal, {
          device_id: identity.device_id,
          computer_name: identity.computer_name,
        });
        completeLoginSuccess(result, cleanTerminal);
      } catch (err) {
        if (err instanceof APIError && err.code === 'CASHIER_ALREADY_ONLINE') {
          setConflict({
            message: err.message,
            activeSession: err.activeSession,
            pending: { mode: 'pin', pin: sixDigitPin },
          });
          setSupervisorPin('');
          setSupervisorUser('');
          setTakeoverError(null);
        } else if (err instanceof APIError && err.code === 'DEVICE_NOT_REGISTERED') {
          setEnrollGate({
            message: err.message,
            pending: { mode: 'pin', pin: sixDigitPin },
          });
        } else if (err instanceof APIError) {
          setError(err.code === 'INVALID_PIN' ? 'PIN tidak ditemukan atau user non-aktif.' : err.message);
        } else {
          setError('Gagal terhubung ke server SYSPro POS API.');
        }
        setPinCode('');
        window.setTimeout(() => pinInputRef.current?.focus(), 50);
      } finally {
        setLoading(false);
      }
    },
    [loading, terminalId, completeLoginSuccess],
  );

  const handlePinChange = (raw: string) => {
    const digitsOnly = raw.replace(/\D/g, '').slice(0, 6);
    setPinCode(digitsOnly);
    if (digitsOnly.length === 6) {
      void submitPinLogin(digitsOnly);
    }
  };

  const handleNumpadDigit = (digit: string) => {
    if (loading || pinCode.length >= 6) return;
    handlePinChange(pinCode + digit);
  };

  const handleNumpadBackspace = () => {
    if (loading) return;
    setPinCode((prev) => prev.slice(0, -1));
    pinInputRef.current?.focus();
  };

  const handleNumpadClear = () => {
    if (loading) return;
    setPinCode('');
    setError(null);
    pinInputRef.current?.focus();
  };

  const handleStandardSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    setSessionNotice(null);
    setLoading(true);
    try {
      const cleanUser = userName.trim();
      const cleanTerminal = terminalId.trim() || 'WEB-POS-01';
      const identity = await resolveDeviceIdentity();
      const result = await posApi.login(cleanUser, password, cleanTerminal, {
        device_id: identity.device_id,
        computer_name: identity.computer_name,
      });
      completeLoginSuccess(result, cleanTerminal, cleanUser);
    } catch (err) {
      if (err instanceof APIError && err.code === 'CASHIER_ALREADY_ONLINE') {
        setConflict({
          message: err.message,
          activeSession: err.activeSession,
          pending: { mode: 'standard', userName: userName.trim(), password },
        });
        setSupervisorPin('');
        setSupervisorUser('');
        setTakeoverError(null);
      } else if (err instanceof APIError && err.code === 'DEVICE_NOT_REGISTERED') {
        setEnrollGate({
          message: err.message,
          pending: { mode: 'standard', userName: userName.trim(), password },
        });
      } else if (err instanceof APIError) {
        setError(err.message);
      } else {
        setError('Gagal terhubung ke server SYSPro POS API.');
      }
    } finally {
      setLoading(false);
    }
  };

  const handleDeviceEnrolled = async (registered: RegisteredTerminalDevice) => {
    const pending = enrollGate?.pending;
    setEnrollGate(null);
    const nextTerminal = registered.terminal_code || terminalId.trim() || 'WEB-POS-01';
    setTerminalId(nextTerminal);
    if (!pending) return;

    setLoading(true);
    setError(null);
    try {
      const identity = await resolveDeviceIdentity();
      const opts = {
        device_id: identity.device_id,
        computer_name: identity.computer_name,
      };
      const result =
        pending.mode === 'pin'
          ? await posApi.loginWithPin(pending.pin, nextTerminal, opts)
          : await posApi.login(pending.userName, pending.password, nextTerminal, opts);
      const savedUser = pending.mode === 'standard' ? pending.userName : undefined;
      completeLoginSuccess(result, nextTerminal, savedUser);
    } catch (err) {
      if (err instanceof APIError && err.code === 'CASHIER_ALREADY_ONLINE') {
        setConflict({
          message: err.message,
          activeSession: err.activeSession,
          pending,
        });
        setSupervisorPin('');
        setSupervisorUser('');
        setTakeoverError(null);
      } else if (err instanceof APIError) {
        setError(err.message);
      } else {
        setError('Perangkat berhasil didaftarkan. Silakan login kembali.');
      }
    } finally {
      setLoading(false);
    }
  };
  const handleSupervisorTakeover = async (e: FormEvent) => {
    e.preventDefault();
    if (!conflict) return;
    const cleanPin = supervisorPin.replace(/\D/g, '');
    if (cleanPin.length !== 6) {
      setTakeoverError('Masukkan tepat 6 digit PIN Supervisor/Admin.');
      return;
    }

    setTakeoverError(null);
    setTakeoverLoading(true);
    try {
      const cleanTerminal = terminalId.trim() || 'WEB-POS-01';
      const identity = await resolveDeviceIdentity();
      const opts = {
        device_id: identity.device_id,
        computer_name: identity.computer_name,
        force_takeover: true,
        supervisor_pin: cleanPin,
        supervisor_user_name: supervisorUser.trim(),
      };

      const result =
        conflict.pending.mode === 'pin'
          ? await posApi.loginWithPin(conflict.pending.pin, cleanTerminal, opts)
          : await posApi.login(conflict.pending.userName, conflict.pending.password, cleanTerminal, opts);

      const savedUser = conflict.pending.mode === 'standard' ? conflict.pending.userName : undefined;
      setConflict(null);
      completeLoginSuccess(result, cleanTerminal, savedUser);
    } catch (err) {
      if (err instanceof APIError) {
        setTakeoverError(
          err.code === 'INVALID_PIN'
            ? 'PIN Supervisor tidak valid.'
            : err.code === 'FORBIDDEN'
              ? err.message
              : err.message,
        );
      } else {
        setTakeoverError('Gagal menghubungi server untuk mengambil alih sesi.');
      }
    } finally {
      setTakeoverLoading(false);
    }
  };

  return (
    <div className="min-h-[100dvh] bg-slate-950 flex items-center justify-center p-3 sm:p-4 pt-safe pb-safe">
      <div className="w-full max-w-md bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 rounded-2xl shadow-2xl border border-slate-200 dark:border-slate-800 overflow-hidden">
        {/* Header */}
        <div className="bg-slate-900 dark:bg-slate-950 px-5 sm:px-7 py-4 sm:py-5 text-white border-b border-slate-800">
          <div className="flex items-center gap-3">
            <TenantBrandLogo size="lg" className="shadow-lg" />
            <div className="min-w-0">
              <h1 className="text-lg sm:text-xl font-bold tracking-tight truncate">
                {branding.app_title || 'Syaamil Group'}
              </h1>
              <p className="text-xs text-slate-300 truncate">
                {branding.app_subtitle || 'Mobile POS, Tablet Kasir & Backoffice WFA'}
              </p>
            </div>
          </div>

          <div className="mt-4 grid grid-cols-2 gap-1.5 rounded-xl bg-slate-800 p-1">
            <button
              type="button"
              onClick={() => setMode('pin')}
              className={`rounded-lg py-2 text-xs font-semibold flex items-center justify-center gap-1.5 transition ${
                mode === 'pin' ? 'bg-indigo-500 text-white shadow' : 'text-slate-300 hover:text-white'
              }`}
            >
              <Hash className="h-3.5 w-3.5" />
              Login PIN (6 Angka)
            </button>
            <button
              type="button"
              onClick={() => setMode('standard')}
              className={`rounded-lg py-2 text-xs font-semibold flex items-center justify-center gap-1.5 transition ${
                mode === 'standard' ? 'bg-indigo-500 text-white shadow' : 'text-slate-300 hover:text-white'
              }`}
            >
              <User className="h-3.5 w-3.5" />
              Username &amp; Password
            </button>
          </div>
        </div>

        <div className="p-5 sm:p-7 space-y-4 sm:space-y-5">
          <PWAInstallBanner />

          {sessionNotice && (
            <div className="rounded-xl bg-amber-50 border border-amber-300 px-4 py-3 text-xs text-amber-900 flex items-start gap-2.5">
              <AlertTriangle className="h-4 w-4 text-amber-600 shrink-0 mt-0.5" />
              <div className="flex-1 leading-relaxed font-medium">{sessionNotice}</div>
              <button
                type="button"
                onClick={() => setSessionNotice(null)}
                className="text-amber-700 hover:text-amber-950"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            </div>
          )}

          {error && (
            <div className="rounded-xl bg-rose-50 border border-rose-200 px-4 py-3 text-sm text-rose-700">
              {error}
            </div>
          )}

          {mode === 'pin' ? (
            <div className="space-y-4">
              <div className="text-center">
                <label className="block text-xs font-semibold uppercase tracking-wider text-slate-500 mb-2">
                  Masukkan 6 Digit PIN Kasir / Admin
                </label>

                <div className="flex items-center justify-center gap-3 mb-3">
                  {[0, 1, 2, 3, 4, 5].map((idx) => {
                    const filled = idx < pinCode.length;
                    return (
                      <div
                        key={idx}
                        className={`h-4 w-4 rounded-full border-2 transition-all ${
                          filled ? 'bg-indigo-600 border-indigo-600 scale-110' : 'bg-slate-100 border-slate-300'
                        }`}
                      />
                    );
                  })}
                </div>

                <input
                  ref={pinInputRef}
                  type="password"
                  inputMode="numeric"
                  maxLength={6}
                  autoFocus
                  disabled={loading}
                  value={pinCode}
                  onChange={(e) => handlePinChange(e.target.value)}
                  placeholder="••••••"
                  className="w-full rounded-xl border border-slate-300 px-4 py-2.5 text-center text-lg font-mono tracking-[0.5em] focus:border-indigo-500 focus:ring-2 focus:ring-indigo-200 outline-none"
                />
              </div>

              <div className="grid grid-cols-3 gap-2">
                {['1', '2', '3', '4', '5', '6', '7', '8', '9'].map((digit) => (
                  <button
                    key={digit}
                    type="button"
                    disabled={loading}
                    onClick={() => handleNumpadDigit(digit)}
                    className="h-12 rounded-xl bg-slate-100 hover:bg-indigo-50 active:bg-indigo-100 border border-slate-200 text-lg font-bold text-slate-800 transition"
                  >
                    {digit}
                  </button>
                ))}
                <button
                  type="button"
                  disabled={loading}
                  onClick={handleNumpadClear}
                  className="h-12 rounded-xl bg-rose-50 hover:bg-rose-100 border border-rose-200 text-xs font-bold text-rose-700 transition"
                >
                  Clear
                </button>
                <button
                  type="button"
                  disabled={loading}
                  onClick={() => handleNumpadDigit('0')}
                  className="h-12 rounded-xl bg-slate-100 hover:bg-indigo-50 active:bg-indigo-100 border border-slate-200 text-lg font-bold text-slate-800 transition"
                >
                  0
                </button>
                <button
                  type="button"
                  disabled={loading}
                  onClick={handleNumpadBackspace}
                  className="h-12 rounded-xl bg-slate-100 hover:bg-slate-200 border border-slate-200 text-slate-700 flex items-center justify-center transition"
                  title="Hapus 1 digit"
                >
                  <Delete className="h-5 w-5" />
                </button>
              </div>

              {loading && (
                <p className="text-center text-xs font-semibold text-indigo-600 animate-pulse">
                  Memverifikasi PIN...
                </p>
              )}
            </div>
          ) : (
            <form onSubmit={handleStandardSubmit} className="space-y-4">
              <div>
                <label className="block text-xs font-semibold uppercase tracking-wider text-slate-600 mb-1.5">
                  Username / Kode User
                </label>
                <div className="relative">
                  <User className="h-4 w-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                  <input
                    ref={userInputRef}
                    type="text"
                    required
                    value={userName}
                    onChange={(e) => setUserName(e.target.value)}
                    placeholder="Contoh: admin"
                    className="w-full rounded-xl border border-slate-300 pl-10 pr-4 py-2.5 text-sm focus:border-indigo-500 focus:ring-2 focus:ring-indigo-200 outline-none"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold uppercase tracking-wider text-slate-600 mb-1.5">
                  Password
                </label>
                <div className="relative">
                  <KeyRound className="h-4 w-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                  <input
                    type={showPassword ? 'text' : 'password'}
                    required
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="••••••••"
                    className="w-full rounded-xl border border-slate-300 pl-10 pr-10 py-2.5 text-sm focus:border-indigo-500 focus:ring-2 focus:ring-indigo-200 outline-none"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword((v) => !v)}
                    className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700"
                    title={showPassword ? 'Sembunyikan password' : 'Lihat password'}
                  >
                    {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                  </button>
                </div>
              </div>

              <label className="inline-flex items-center gap-2 text-xs text-slate-600 cursor-pointer">
                <input
                  type="checkbox"
                  checked={rememberMe}
                  onChange={(e) => setRememberMe(e.target.checked)}
                  className="rounded border-slate-300 text-indigo-600 focus:ring-indigo-500"
                />
                Ingat username di terminal ini
              </label>

              <button
                type="submit"
                disabled={loading}
                className="w-full rounded-xl bg-indigo-600 hover:bg-indigo-700 disabled:opacity-60 text-white font-semibold py-3 text-sm shadow-md transition flex items-center justify-center gap-2"
              >
                <ShieldCheck className="h-4 w-4" />
                {loading ? 'Memverifikasi Kredensial...' : 'Masuk ke Layar Kasir'}
              </button>
            </form>
          )}

          {/* Terminal ID & Detected Computer Hostname */}
          <div className="pt-3 border-t border-slate-100 space-y-1.5">
            <label className="block text-[11px] font-semibold uppercase tracking-wider text-slate-400">
              Terminal ID (Room Customer Display)
            </label>
            <div className="relative">
              <Monitor className="h-3.5 w-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={terminalId}
                onChange={(e) => setTerminalId(e.target.value)}
                placeholder="WEB-POS-01"
                className="w-full rounded-lg border border-slate-200 bg-slate-50 pl-9 pr-3 py-1.5 text-xs font-mono text-slate-700 focus:bg-white focus:border-indigo-400 outline-none"
              />
            </div>
            <div className="flex items-center justify-between gap-2 text-[10px] text-slate-400">
              <div className="flex items-center gap-1.5 min-w-0">
                <Laptop className="h-3 w-3 shrink-0" />
                <span className="truncate">
                  Perangkat terdeteksi: <strong className="text-slate-600 font-mono">{computerLabel}</strong>
                </span>
              </div>
              <span className="font-mono font-semibold text-slate-400 shrink-0">
                {formatAppVersion(WEB_APP_VERSION)}
              </span>
            </div>
          </div>
        </div>
      </div>

      {/* Modal Konflik Sesi Kasir (Single Device Lock + Supervisor PIN Takeover) */}
      {enrollGate && (
        <DeviceEnrollmentModal
          reasonMessage={enrollGate.message}
          defaultTerminalCode={terminalId}
          onClose={() => setEnrollGate(null)}
          onEnrolled={(dev) => void handleDeviceEnrolled(dev)}
        />
      )}
      {conflict && (
        <div
          className="fixed inset-0 z-50 bg-slate-950/75 backdrop-blur-xs flex items-center justify-center p-4"
          onClick={() => !takeoverLoading && setConflict(null)}
        >
          <div
            className="w-full max-w-md rounded-2xl border border-amber-300 dark:border-amber-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-2xl overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="bg-amber-500/15 dark:bg-amber-950/60 px-5 py-4 border-b border-amber-200 dark:border-amber-800 flex items-start justify-between gap-3">
              <div className="flex items-center gap-2.5">
                <ShieldAlert className="h-5 w-5 text-amber-600 dark:text-amber-400 shrink-0" />
                <div>
                  <h2 className="text-sm font-extrabold text-slate-900 dark:text-white">
                    Akun Kasir Sedang Aktif di Perangkat Lain
                  </h2>
                  <p className="text-[11px] text-slate-600 dark:text-slate-300">
                    1 akun kasir hanya diizinkan aktif pada 1 komputer/terminal.
                  </p>
                </div>
              </div>
              <button
                type="button"
                disabled={takeoverLoading}
                onClick={() => setConflict(null)}
                className="rounded-lg p-1 text-slate-500 hover:bg-slate-200/70 dark:hover:bg-slate-800"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <form onSubmit={handleSupervisorTakeover} className="p-5 space-y-4 text-xs">
              {conflict.activeSession ? (
                <div className="rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950/60 p-3.5 space-y-1.5">
                  <div className="flex items-center justify-between">
                    <span className="text-slate-500">Username Kasir</span>
                    <span className="font-bold text-slate-900 dark:text-white">{conflict.activeSession.user_name}</span>
                  </div>
                  <div className="flex items-center justify-between">
                    <span className="text-slate-500">Terminal Aktif</span>
                    <span className="font-mono font-bold text-indigo-600 dark:text-indigo-400">
                      {conflict.activeSession.terminal_id}
                    </span>
                  </div>
                  <div className="flex items-center justify-between">
                    <span className="text-slate-500">Komputer / Perangkat</span>
                    <span className="font-mono font-semibold text-slate-800 dark:text-slate-200">
                      {conflict.activeSession.computer_name || '-'}
                    </span>
                  </div>
                  <div className="flex items-center justify-between">
                    <span className="text-slate-500">IP Address</span>
                    <span className="font-mono text-slate-700 dark:text-slate-300">
                      {conflict.activeSession.ip_address || '-'}
                    </span>
                  </div>
                  <div className="flex items-center justify-between">
                    <span className="text-slate-500">Terakhir Aktif</span>
                    <span className="font-medium text-slate-700 dark:text-slate-300">
                      {formatDateTimeID(conflict.activeSession.last_seen_at)}{' '}
                      <span
                        className={`ml-1 px-1.5 py-0.5 rounded-full text-[10px] font-bold ${
                          conflict.activeSession.is_online
                            ? 'bg-emerald-100 text-emerald-700'
                            : 'bg-amber-100 text-amber-700'
                        }`}
                      >
                        {conflict.activeSession.is_online ? 'Online' : 'Idle'}
                      </span>
                    </span>
                  </div>
                </div>
              ) : (
                <div className="rounded-xl bg-amber-50 border border-amber-200 p-3 text-amber-900">
                  {conflict.message}
                </div>
              )}

              <p className="text-[11px] text-slate-600 dark:text-slate-400 leading-relaxed">
                Silakan <strong>Log Off</strong> di perangkat lama terlebih dahulu. Jika perangkat lama mati/hang dan
                harus pindah terminal, masukkan <strong>PIN 6-digit Supervisor / Admin</strong> di bawah ini untuk
                mengambil alih sesi secara aman:
              </p>

              {takeoverError && (
                <div className="rounded-lg bg-rose-50 border border-rose-200 px-3 py-2 text-rose-700 font-semibold">
                  {takeoverError}
                </div>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                <div>
                  <label className="block text-[10px] font-bold uppercase tracking-wider text-slate-500 mb-1">
                    PIN 6-Digit Supervisor *
                  </label>
                  <input
                    type="password"
                    inputMode="numeric"
                    maxLength={6}
                    autoFocus
                    required
                    disabled={takeoverLoading}
                    value={supervisorPin}
                    onChange={(e) => setSupervisorPin(e.target.value.replace(/\D/g, '').slice(0, 6))}
                    placeholder="••••••"
                    className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 text-center font-mono text-sm tracking-[0.35em] focus:border-amber-500 outline-none"
                  />
                </div>
                <div>
                  <label className="block text-[10px] font-bold uppercase tracking-wider text-slate-500 mb-1">
                    Username Supervisor (Opsional)
                  </label>
                  <input
                    type="text"
                    disabled={takeoverLoading}
                    value={supervisorUser}
                    onChange={(e) => setSupervisorUser(e.target.value)}
                    placeholder="Kosongkan jika PIN unik"
                    className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 text-xs focus:border-amber-500 outline-none"
                  />
                </div>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-slate-100 dark:border-slate-800">
                {conflictWaNumber ? (
                  <button
                    type="button"
                    disabled={takeoverLoading}
                    onClick={handleRequestTakeoverViaWA}
                    className="rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white px-3 py-2 text-[11px] font-bold inline-flex items-center gap-1.5"
                  >
                    <MessageCircle className="h-3.5 w-3.5" />
                    Hubungi Supervisor (WA)
                  </button>
                ) : (
                  <span />
                )}
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    disabled={takeoverLoading}
                    onClick={() => setConflict(null)}
                    className="rounded-xl border border-slate-300 dark:border-slate-700 px-4 py-2 font-bold text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800"
                  >
                    Batal
                  </button>
                  <button
                    type="submit"
                    disabled={takeoverLoading || supervisorPin.length !== 6}
                    className="rounded-xl bg-amber-500 hover:bg-amber-600 disabled:opacity-50 text-slate-950 px-4 py-2 font-extrabold inline-flex items-center gap-1.5"
                  >
                    <ShieldCheck className="h-4 w-4" />
                    {takeoverLoading ? 'Mengambil Alih...' : 'Otorisasi & Pindah Terminal'}
                  </button>
                </div>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}