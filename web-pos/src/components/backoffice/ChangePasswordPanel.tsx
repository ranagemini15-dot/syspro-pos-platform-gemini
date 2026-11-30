import { useMemo, useState, type FormEvent } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  CheckCircle2,
  Eye,
  EyeOff,
  Hash,
  KeyRound,
  Lock,
  LogOut,
  ShieldCheck,
  User,
  XCircle,
} from 'lucide-react';
import { backofficeApi } from '../../lib/backofficeApi';
import { APIError } from '../../lib/api';
import { useAuthStore } from '../../store/authStore';

function evaluatePasswordStrength(pw: string): { score: number; label: string; color: string } {
  if (!pw) return { score: 0, label: 'Belum diisi', color: 'bg-slate-200 dark:bg-slate-700' };
  let score = 0;
  if (pw.length >= 6) score += 1;
  if (pw.length >= 10) score += 1;
  if (/[A-Z]/.test(pw) && /[a-z]/.test(pw)) score += 1;
  if (/[0-9]/.test(pw)) score += 1;
  if (/[^A-Za-z0-9]/.test(pw)) score += 1;

  if (score <= 1) return { score: 1, label: 'Lemah', color: 'bg-rose-500' };
  if (score === 2) return { score: 2, label: 'Cukup', color: 'bg-amber-500' };
  if (score === 3) return { score: 3, label: 'Kuat', color: 'bg-emerald-500' };
  return { score: 4, label: 'Sangat Kuat', color: 'bg-indigo-600' };
}

/**
 * Modern frmChangePassword panel (Password bcrypt + Quick-Login 6-digit PIN):
 * - Accessible to all logged-in roles (Cashier 2, Administrator 1, Developer 99)
 * - Supports show/hide toggles, live strength indicator, duplicate check & optional auto-logout
 * - Every change is automatically audited in public.t_system_log (frmSystemLog)
 */
export function ChangePasswordPanel() {
  const navigate = useNavigate();
  const { user, role, terminalId, logout } = useAuthStore();

  const [tab, setTab] = useState<'password' | 'pin'>('password');

  // Password tab state
  const [oldPassword, setOldPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showOld, setShowOld] = useState(false);
  const [showNew, setShowNew] = useState(false);
  const [showConfirm, setShowConfirm] = useState(false);
  const [logoutAfterSave, setLogoutAfterSave] = useState(false);

  // PIN tab state
  const [pinPassword, setPinPassword] = useState('');
  const [showPinPw, setShowPinPw] = useState(false);
  const [newPin, setNewPin] = useState('');
  const [confirmPin, setConfirmPin] = useState('');

  const [saving, setSaving] = useState(false);
  const [feedback, setFeedback] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  const strength = useMemo(() => evaluatePasswordStrength(newPassword), [newPassword]);
  const passwordsMatch = Boolean(newPassword && confirmPassword && newPassword === confirmPassword);
  const sameAsOld = Boolean(oldPassword && newPassword && oldPassword === newPassword);

  const handlePasswordSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setFeedback(null);

    if (newPassword.trim().length < 4) {
      setFeedback({ type: 'err', text: 'Password baru minimal 4 karakter.' });
      return;
    }
    if (oldPassword.trim() === newPassword.trim()) {
      setFeedback({ type: 'err', text: 'Password baru tidak boleh sama dengan password lama.' });
      return;
    }
    if (newPassword !== confirmPassword) {
      setFeedback({ type: 'err', text: 'Maaf, password baru dan pengulangannya tidak sama.' });
      return;
    }

    setSaving(true);
    try {
      const res = await backofficeApi.changePassword({
        old_password: oldPassword,
        new_password: newPassword,
      });
      setOldPassword('');
      setNewPassword('');
      setConfirmPassword('');
      setFeedback({
        type: 'ok',
        text: res.message || 'Perubahan password berhasil disimpan dengan enkripsi bcrypt.',
      });
      if (logoutAfterSave) {
        window.setTimeout(() => {
          logout();
          navigate('/login', { replace: true });
        }, 1200);
      }
    } catch (err) {
      setFeedback({
        type: 'err',
        text: err instanceof APIError ? err.message : 'Gagal mengubah password.',
      });
    } finally {
      setSaving(false);
    }
  };

  const handlePinSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setFeedback(null);

    if (!/^\d{6}$/.test(newPin)) {
      setFeedback({ type: 'err', text: 'PIN Kasir harus tepat 6 digit angka (0–9).' });
      return;
    }
    if (newPin !== confirmPin) {
      setFeedback({ type: 'err', text: 'Konfirmasi PIN 6 digit tidak cocok.' });
      return;
    }

    setSaving(true);
    try {
      const res = await backofficeApi.changePin({
        current_password: pinPassword,
        new_pin_code: newPin,
      });
      setPinPassword('');
      setNewPin('');
      setConfirmPin('');
      setFeedback({
        type: 'ok',
        text: res.message || 'PIN 6 digit login cepat berhasil diperbarui.',
      });
    } catch (err) {
      setFeedback({
        type: 'err',
        text: err instanceof APIError ? err.message : 'Gagal mengubah PIN 6 digit.',
      });
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="max-w-2xl space-y-4">
      <div>
        <h1 className="text-xl font-extrabold flex items-center gap-2 text-slate-900 dark:text-white">
          <KeyRound className="h-5 w-5 text-indigo-600 dark:text-indigo-400" />
          Keamanan Akun — Ganti Password &amp; PIN (frmChangePassword)
        </h1>
        <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
          Perbarui password akun (enkripsi bcrypt) maupun PIN 6 digit untuk login cepat layar kasir POS.
        </p>
      </div>

      {/* Logged-in Account Identity Card */}
      <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 flex flex-wrap items-center justify-between gap-3 shadow-sm text-xs">
        <div className="flex items-center gap-3 min-w-0">
          <div className="h-10 w-10 rounded-xl bg-indigo-100 dark:bg-indigo-950 text-indigo-700 dark:text-indigo-300 flex items-center justify-center shrink-0">
            <User className="h-5 w-5" />
          </div>
          <div className="min-w-0">
            <div className="font-bold text-sm text-slate-900 dark:text-white truncate">
              {user?.user_name || '-'}
            </div>
            <div className="text-[11px] text-slate-500 dark:text-slate-400">
              {role?.role_name || `Role #${user?.role_id ?? '-'}`} (role_id: {user?.role_id ?? '-'}) • Scope:{' '}
              <span className="font-mono font-semibold">{user?.user_scope_level || 'OUTLET'}</span>
            </div>
          </div>
        </div>
        <span className="rounded-full bg-emerald-50 dark:bg-emerald-950/50 border border-emerald-200 dark:border-emerald-800 px-3 py-1 text-[11px] font-bold text-emerald-700 dark:text-emerald-300 font-mono">
          Terminal: {terminalId}
        </span>
      </div>

      {/* Mode Switcher Tabs */}
      <div className="grid grid-cols-2 gap-1.5 rounded-2xl bg-slate-200/70 dark:bg-slate-800/80 p-1 text-xs font-bold">
        <button
          type="button"
          onClick={() => {
            setTab('password');
            setFeedback(null);
          }}
          className={`rounded-xl py-2.5 flex items-center justify-center gap-1.5 transition ${
            tab === 'password'
              ? 'bg-white dark:bg-slate-900 text-indigo-700 dark:text-indigo-300 shadow-sm'
              : 'text-slate-600 dark:text-slate-400'
          }`}
        >
          <Lock className="h-3.5 w-3.5" /> Ganti Password Login
        </button>
        <button
          type="button"
          onClick={() => {
            setTab('pin');
            setFeedback(null);
          }}
          className={`rounded-xl py-2.5 flex items-center justify-center gap-1.5 transition ${
            tab === 'pin'
              ? 'bg-white dark:bg-slate-900 text-indigo-700 dark:text-indigo-300 shadow-sm'
              : 'text-slate-600 dark:text-slate-400'
          }`}
        >
          <Hash className="h-3.5 w-3.5" /> Ubah PIN Kasir (6 Digit)
        </button>
      </div>

      {feedback && (
        <div
          className={`rounded-xl px-4 py-3 text-xs font-semibold border flex items-center gap-2 ${
            feedback.type === 'ok'
              ? 'bg-emerald-50 dark:bg-emerald-950/40 text-emerald-800 dark:text-emerald-300 border-emerald-200 dark:border-emerald-800'
              : 'bg-rose-50 dark:bg-rose-950/40 text-rose-700 dark:text-rose-300 border-rose-200 dark:border-rose-800'
          }`}
        >
          {feedback.type === 'ok' ? (
            <CheckCircle2 className="h-4 w-4 shrink-0" />
          ) : (
            <XCircle className="h-4 w-4 shrink-0" />
          )}
          <span>{feedback.text}</span>
        </div>
      )}

      {tab === 'password' ? (
        <form
          onSubmit={handlePasswordSubmit}
          className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 sm:p-6 space-y-4 text-xs shadow-sm"
        >
          <div>
            <label className="font-semibold text-slate-700 dark:text-slate-200">Password Lama *</label>
            <div className="relative mt-1">
              <input
                required
                type={showOld ? 'text' : 'password'}
                autoComplete="current-password"
                value={oldPassword}
                onChange={(e) => setOldPassword(e.target.value)}
                placeholder="Masukkan password saat ini"
                className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 pl-3.5 pr-10 py-2.5 text-sm focus:border-indigo-500 focus:ring-2 focus:ring-indigo-200 dark:focus:ring-indigo-900 outline-none"
              />
              <button
                type="button"
                onClick={() => setShowOld((v) => !v)}
                className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600"
              >
                {showOld ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
              </button>
            </div>
          </div>

          <div>
            <label className="font-semibold text-slate-700 dark:text-slate-200">
              Password Baru (minimal 4 karakter, disarankan ≥ 8) *
            </label>
            <div className="relative mt-1">
              <input
                required
                minLength={4}
                type={showNew ? 'text' : 'password'}
                autoComplete="new-password"
                value={newPassword}
                onChange={(e) => setNewPassword(e.target.value)}
                placeholder="Masukkan password baru"
                className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 pl-3.5 pr-10 py-2.5 text-sm focus:border-indigo-500 focus:ring-2 focus:ring-indigo-200 dark:focus:ring-indigo-900 outline-none"
              />
              <button
                type="button"
                onClick={() => setShowNew((v) => !v)}
                className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600"
              >
                {showNew ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
              </button>
            </div>

            {/* Password Strength Meter */}
            {newPassword && (
              <div className="mt-2 space-y-1.5">
                <div className="flex items-center justify-between text-[11px]">
                  <span className="text-slate-500">Kekuatan Password:</span>
                  <span className="font-bold text-slate-800 dark:text-slate-200">{strength.label}</span>
                </div>
                <div className="grid grid-cols-4 gap-1.5 h-1.5">
                  {[1, 2, 3, 4].map((step) => (
                    <div
                      key={step}
                      className={`rounded-full transition-colors ${
                        step <= strength.score ? strength.color : 'bg-slate-200 dark:bg-slate-800'
                      }`}
                    />
                  ))}
                </div>
                {sameAsOld && (
                  <p className="text-[11px] text-rose-600 dark:text-rose-400 font-semibold">
                    Password baru harus berbeda dengan password lama.
                  </p>
                )}
              </div>
            )}
          </div>

          <div>
            <label className="font-semibold text-slate-700 dark:text-slate-200">Ulangi Password Baru *</label>
            <div className="relative mt-1">
              <input
                required
                type={showConfirm ? 'text' : 'password'}
                autoComplete="new-password"
                value={confirmPassword}
                onChange={(e) => setConfirmPassword(e.target.value)}
                placeholder="Ketik ulang password baru"
                className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 pl-3.5 pr-10 py-2.5 text-sm focus:border-indigo-500 focus:ring-2 focus:ring-indigo-200 dark:focus:ring-indigo-900 outline-none"
              />
              <button
                type="button"
                onClick={() => setShowConfirm((v) => !v)}
                className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600"
              >
                {showConfirm ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
              </button>
            </div>
            {confirmPassword && (
              <p
                className={`mt-1 text-[11px] font-semibold ${
                  passwordsMatch ? 'text-emerald-600 dark:text-emerald-400' : 'text-rose-600 dark:text-rose-400'
                }`}
              >
                {passwordsMatch ? '✓ Konfirmasi password cocok.' : '✕ Pengulangan password belum sama.'}
              </p>
            )}
          </div>

          <label className="flex items-center justify-between gap-3 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-800/40 px-3.5 py-2.5 cursor-pointer">
            <span className="flex items-center gap-2 font-semibold text-slate-700 dark:text-slate-200">
              <LogOut className="h-4 w-4 text-slate-400" />
              Keluar (Logout) otomatis setelah password berubah untuk login ulang
            </span>
            <input
              type="checkbox"
              checked={logoutAfterSave}
              onChange={(e) => setLogoutAfterSave(e.target.checked)}
              className="h-4 w-4 rounded border-slate-300 text-indigo-600"
            />
          </label>

          <button
            type="submit"
            disabled={saving || sameAsOld}
            className="w-full sm:w-auto inline-flex items-center justify-center gap-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 disabled:opacity-50 text-white px-6 py-2.5 text-xs font-bold shadow-sm transition"
          >
            <ShieldCheck className="h-4 w-4" />
            {saving ? 'Menyimpan...' : 'Simpan Password Baru'}
          </button>
        </form>
      ) : (
        <form
          onSubmit={handlePinSubmit}
          className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 sm:p-6 space-y-4 text-xs shadow-sm"
        >
          <div className="rounded-xl bg-indigo-50/80 dark:bg-indigo-950/40 border border-indigo-200 dark:border-indigo-800/70 p-3 text-[11px] text-indigo-900 dark:text-indigo-200">
            PIN 6 digit digunakan untuk <b>Login Cepat Kasir</b> dan <b>Otorisasi Supervisor</b> (Void / Override Harga / Diskon). Sistem otomatis mencegah PIN ganda dengan user aktif lain.
          </div>

          <div>
            <label className="font-semibold text-slate-700 dark:text-slate-200">
              Verifikasi Password Akun Saat Ini *
            </label>
            <div className="relative mt-1">
              <input
                required
                type={showPinPw ? 'text' : 'password'}
                autoComplete="current-password"
                value={pinPassword}
                onChange={(e) => setPinPassword(e.target.value)}
                placeholder="Masukkan password akun untuk verifikasi"
                className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 pl-3.5 pr-10 py-2.5 text-sm focus:border-indigo-500 outline-none"
              />
              <button
                type="button"
                onClick={() => setShowPinPw((v) => !v)}
                className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600"
              >
                {showPinPw ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
              </button>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="font-semibold text-slate-700 dark:text-slate-200">PIN Baru (6 Angka) *</label>
              <input
                required
                type="password"
                inputMode="numeric"
                maxLength={6}
                value={newPin}
                onChange={(e) => setNewPin(e.target.value.replace(/\D/g, '').slice(0, 6))}
                placeholder="••••••"
                className="mt-1 w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3.5 py-2.5 text-center text-lg font-mono tracking-[0.4em] focus:border-indigo-500 outline-none"
              />
            </div>
            <div>
              <label className="font-semibold text-slate-700 dark:text-slate-200">Ulangi PIN Baru *</label>
              <input
                required
                type="password"
                inputMode="numeric"
                maxLength={6}
                value={confirmPin}
                onChange={(e) => setConfirmPin(e.target.value.replace(/\D/g, '').slice(0, 6))}
                placeholder="••••••"
                className="mt-1 w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3.5 py-2.5 text-center text-lg font-mono tracking-[0.4em] focus:border-indigo-500 outline-none"
              />
            </div>
          </div>

          <button
            type="submit"
            disabled={saving || newPin.length !== 6}
            className="w-full sm:w-auto inline-flex items-center justify-center gap-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 text-white px-6 py-2.5 text-xs font-bold shadow-sm transition"
          >
            <Hash className="h-4 w-4" />
            {saving ? 'Menyimpan...' : 'Simpan PIN 6 Digit'}
          </button>
        </form>
      )}
    </div>
  );
}
