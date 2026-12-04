import { useCallback, useEffect, useRef, useState, type FormEvent } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  Delete,
  Eye,
  EyeOff,
  Hash,
  KeyRound,
  Monitor,
  ShieldCheck,
  User,
} from 'lucide-react';
import { APIError, posApi } from '../lib/api';
import { resolvePostLoginRoute, resolveSessionRoleId } from '../lib/roleAccess';
import { useAuthStore } from '../store/authStore';
import { useBrandingStore } from '../store/brandingStore';
import { useThemeStore } from '../store/themeStore';
import { TenantBrandLogo } from '../components/common/TenantBrandLogo';
import { PWAInstallBanner } from '../components/PWAInstallBanner';

type LoginMode = 'pin' | 'standard';

const REMEMBER_USER_KEY = 'syspro-pos-remember-username';

export function LoginPage() {
  const navigate = useNavigate();
  const setSession = useAuthStore((s) => s.setSession);
  const branding = useBrandingStore((s) => s.branding);
  const loadPublicBranding = useBrandingStore((s) => s.loadPublicBranding);
  const applyToDom = useThemeStore((s) => s.applyToDom);

  useEffect(() => {
    applyToDom();
    void loadPublicBranding();
  }, [applyToDom, loadPublicBranding]);
  const savedTerminal = useAuthStore((s) => s.terminalId);

  // Porting frmLogin.vb: default login mode is 6-digit PIN with quick toggle to Standard Username/Password.
  const [mode, setMode] = useState<LoginMode>('pin');
  const [pinCode, setPinCode] = useState('');
  const [userName, setUserName] = useState(() => localStorage.getItem(REMEMBER_USER_KEY) ?? '');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [rememberMe, setRememberMe] = useState(() => Boolean(localStorage.getItem(REMEMBER_USER_KEY)));
  const [terminalId, setTerminalId] = useState(savedTerminal || 'WEB-POS-01');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const pinInputRef = useRef<HTMLInputElement>(null);
  const userInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    setError(null);
    if (mode === 'pin') {
      setPinCode('');
      pinInputRef.current?.focus();
    } else {
      userInputRef.current?.focus();
    }
  }, [mode]);

  const submitPinLogin = useCallback(
    async (sixDigitPin: string) => {
      if (loading) return;
      setError(null);
      setLoading(true);
      try {
        const result = await posApi.loginWithPin(sixDigitPin, terminalId.trim() || 'WEB-POS-01');
        setSession(result, terminalId.trim() || 'WEB-POS-01');
        const rId = resolveSessionRoleId(result.user?.role_id, result.role?.role_id, result.scopes);
        navigate(resolvePostLoginRoute(rId, result.role, result.menus?.length ?? 0), { replace: true });
      } catch (err) {
        if (err instanceof APIError) {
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
    [loading, terminalId, setSession, navigate],
  );

  // Auto-submit immediately when 6 numeric digits are entered (matches frmLogin.vb txt_pin_EditValueChanged).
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
    setLoading(true);
    try {
      const cleanUser = userName.trim();
      const result = await posApi.login(cleanUser, password, terminalId.trim() || 'WEB-POS-01');
      if (rememberMe) {
        localStorage.setItem(REMEMBER_USER_KEY, cleanUser);
      } else {
        localStorage.removeItem(REMEMBER_USER_KEY);
      }
      setSession(result, terminalId.trim() || 'WEB-POS-01');
      const rId = resolveSessionRoleId(result.user?.role_id, result.role?.role_id, result.scopes);
      navigate(resolvePostLoginRoute(rId, result.role, result.menus?.length ?? 0), { replace: true });
    } catch (err) {
      if (err instanceof APIError) {
        setError(err.message);
      } else {
        setError('Gagal terhubung ke server SYSPro POS API.');
      }
    } finally {
      setLoading(false);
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

          {/* Mode Toggle Switch (PIN 6 Digit vs Username & Password — frmLogin.vb) */}
          <div className="mt-4 grid grid-cols-2 gap-1.5 rounded-xl bg-slate-800 p-1">
            <button
              type="button"
              onClick={() => setMode('pin')}
              className={`rounded-lg py-2 text-xs font-semibold flex items-center justify-center gap-1.5 transition ${
                mode === 'pin'
                  ? 'bg-indigo-500 text-white shadow'
                  : 'text-slate-300 hover:text-white'
              }`}
            >
              <Hash className="h-3.5 w-3.5" />
              Login PIN (6 Angka)
            </button>
            <button
              type="button"
              onClick={() => setMode('standard')}
              className={`rounded-lg py-2 text-xs font-semibold flex items-center justify-center gap-1.5 transition ${
                mode === 'standard'
                  ? 'bg-indigo-500 text-white shadow'
                  : 'text-slate-300 hover:text-white'
              }`}
            >
              <User className="h-3.5 w-3.5" />
              Username &amp; Password
            </button>
          </div>
        </div>

        <div className="p-5 sm:p-7 space-y-4 sm:space-y-5">
          <PWAInstallBanner />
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

                {/* Visual 6-dot PIN indicators */}
                <div className="flex items-center justify-center gap-3 mb-3">
                  {[0, 1, 2, 3, 4, 5].map((idx) => {
                    const filled = idx < pinCode.length;
                    return (
                      <div
                        key={idx}
                        className={`h-4 w-4 rounded-full border-2 transition-all ${
                          filled
                            ? 'bg-indigo-600 border-indigo-600 scale-110'
                            : 'bg-slate-100 border-slate-300'
                        }`}
                      />
                    );
                  })}
                </div>

                {/* Keyboard-accessible numeric PIN input */}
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

              {/* Touch-Friendly Numpad */}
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

          {/* Terminal ID (shared across PIN & Standard modes) */}
          <div className="pt-3 border-t border-slate-100">
            <label className="block text-[11px] font-semibold uppercase tracking-wider text-slate-400 mb-1">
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
          </div>
        </div>
      </div>
    </div>
  );
}
