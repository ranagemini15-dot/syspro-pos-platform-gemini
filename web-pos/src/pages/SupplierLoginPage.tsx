import { useEffect, useState, type FormEvent } from 'react';
import { useNavigate } from 'react-router-dom';
import { Eye, EyeOff, KeyRound, Lock, ShieldCheck, User } from 'lucide-react';
import { APIError, posApi } from '../lib/api';
import { isSupplierRole, resolveSessionRoleId } from '../lib/roleAccess';
import { useAuthStore } from '../store/authStore';
import { useBrandingStore } from '../store/brandingStore';
import { TenantBrandLogo } from '../components/common/TenantBrandLogo';

const SUPPLIER_REMEMBER_KEY = 'syspro-b2b-supplier-username';

export function SupplierLoginPage() {
  const navigate = useNavigate();
  const { accessToken, user, role, scopes, setSession } = useAuthStore();
  const branding = useBrandingStore((s) => s.branding);
  const loadPublicBranding = useBrandingStore((s) => s.loadPublicBranding);

  const [userName, setUserName] = useState(() => localStorage.getItem(SUPPLIER_REMEMBER_KEY) ?? '');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    void loadPublicBranding();
  }, [loadPublicBranding]);

  // If already signed in as B2B Supplier, go straight to /supplier
  useEffect(() => {
    if (!accessToken) return;
    const roleId = resolveSessionRoleId(user?.role_id, role?.role_id, scopes);
    if (isSupplierRole(roleId)) {
      navigate('/supplier', { replace: true });
    }
  }, [accessToken, user?.role_id, role?.role_id, scopes, navigate]);

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    const cleanUser = userName.trim();
    if (!cleanUser || !password) {
      setError('Username dan password wajib diisi.');
      return;
    }

    setError(null);
    setLoading(true);
    try {
      const result = await posApi.login(cleanUser, password, 'SUPPLIER-PORTAL');
      const roleId = resolveSessionRoleId(result.user?.role_id, result.role?.role_id, result.scopes);
      if (!isSupplierRole(roleId)) {
        setError('Akun ini tidak terdaftar sebagai mitra B2B Supplier.');
        return;
      }
      localStorage.setItem(SUPPLIER_REMEMBER_KEY, cleanUser);
      setSession(result, 'SUPPLIER-PORTAL');
      navigate('/supplier', { replace: true });
    } catch (err) {
      if (err instanceof APIError) {
        setError(err.message);
      } else {
        setError('Tidak dapat terhubung ke server. Silakan coba beberapa saat lagi.');
      }
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen bg-gradient-to-br from-slate-950 via-slate-900 to-indigo-950 text-slate-100 flex items-center justify-center p-4">
      <div className="w-full max-w-md space-y-6">
        <div className="text-center space-y-3">
          <div className="inline-flex items-center justify-center">
            <TenantBrandLogo
              src={branding?.logo_url}
              alt={branding?.brand_name || 'Portal Mitra Supplier'}
              size="lg"
            />
          </div>
          <div>
            <div className="inline-flex items-center gap-1.5 rounded-full bg-indigo-500/15 border border-indigo-400/30 px-3 py-1 text-[11px] font-bold text-indigo-300 mb-2">
              <ShieldCheck className="h-3.5 w-3.5 text-emerald-400" />
              B2B Partner Access
            </div>
            <h1 className="text-2xl font-extrabold tracking-tight text-white">
              Portal Mitra Supplier
            </h1>
            <p className="text-xs text-slate-400 mt-1">
              Masuk untuk memantau stok, laporan penjualan, PO, &amp; e-Surat Jalan Anda.
            </p>
          </div>
        </div>

        <form
          onSubmit={handleSubmit}
          className="rounded-2xl bg-slate-900/90 border border-slate-800 shadow-2xl p-6 space-y-4 backdrop-blur-md"
        >
          {error && (
            <div className="rounded-xl bg-rose-950/60 border border-rose-800/80 px-3.5 py-2.5 text-xs font-semibold text-rose-200">
              {error}
            </div>
          )}

          <div className="space-y-1.5">
            <label htmlFor="sup-username" className="block text-xs font-bold text-slate-300">
              Username
            </label>
            <div className="relative">
              <User className="h-4 w-4 text-slate-500 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                id="sup-username"
                type="text"
                autoComplete="username"
                autoFocus
                required
                value={userName}
                onChange={(e) => setUserName(e.target.value)}
                placeholder="Masukkan username supplier"
                className="w-full rounded-xl border border-slate-700 bg-slate-950/90 pl-10 pr-3.5 py-2.5 text-sm text-white placeholder:text-slate-500 focus:border-indigo-500 focus:ring-2 focus:ring-indigo-500/30 outline-none transition"
              />
            </div>
          </div>

          <div className="space-y-1.5">
            <label htmlFor="sup-password" className="block text-xs font-bold text-slate-300">
              Password
            </label>
            <div className="relative">
              <KeyRound className="h-4 w-4 text-slate-500 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                id="sup-password"
                type={showPassword ? 'text' : 'password'}
                autoComplete="current-password"
                required
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="Masukkan password"
                className="w-full rounded-xl border border-slate-700 bg-slate-950/90 pl-10 pr-10 py-2.5 text-sm text-white placeholder:text-slate-500 focus:border-indigo-500 focus:ring-2 focus:ring-indigo-500/30 outline-none transition"
              />
              <button
                type="button"
                tabIndex={-1}
                onClick={() => setShowPassword((v) => !v)}
                className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-200"
                aria-label={showPassword ? 'Sembunyikan password' : 'Tampilkan password'}
              >
                {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
              </button>
            </div>
          </div>

          <button
            type="submit"
            disabled={loading}
            className="w-full inline-flex items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-indigo-600 to-emerald-600 hover:from-indigo-500 hover:to-emerald-500 disabled:opacity-50 text-white py-2.5 text-sm font-extrabold shadow-lg shadow-indigo-900/40 transition"
          >
            <Lock className="h-4 w-4" />
            {loading ? 'Memverifikasi...' : 'Masuk Portal Supplier'}
          </button>
        </form>

        <p className="text-center text-[11px] text-slate-500">
          Lupa akses atau perlu aktivasi akun mitra? Hubungi tim Purchasing / Admin kami.
        </p>
      </div>
    </div>
  );
}
