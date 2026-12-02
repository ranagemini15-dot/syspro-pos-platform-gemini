import { useState, type FormEvent } from 'react';
import { ShieldAlert, X } from 'lucide-react';
import { APIError, posApi } from '../lib/api';

interface SupervisorPinModalProps {
  title: string;
  requiredPermission: string;
  onAuthorized: (supervisorUserName: string, pinCode?: string) => void;
  onClose: () => void;
}

export function SupervisorPinModal({
  title,
  requiredPermission,
  onAuthorized,
  onClose,
}: SupervisorPinModalProps) {
  const [pinCode, setPinCode] = useState('');
  const [supervisorUserName, setSupervisorUserName] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    setLoading(true);
    try {
      const res = await posApi.verifyPin(pinCode, requiredPermission, supervisorUserName);
      if (res.authorized) {
        onAuthorized(res.supervisor.user_name, pinCode);
      }
    } catch (err) {
      setError(err instanceof APIError ? err.message : 'Verifikasi PIN gagal.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-slate-950/70 backdrop-blur-sm flex items-center justify-center p-4">
      <div className="w-full max-w-sm bg-white rounded-2xl shadow-2xl border border-slate-200 overflow-hidden">
        <div className="px-5 py-4 bg-amber-600 text-white flex items-center justify-between">
          <div className="flex items-center gap-2">
            <ShieldAlert className="h-5 w-5" />
            <h2 className="font-semibold text-sm">{title}</h2>
          </div>
          <button onClick={onClose} className="p-1 rounded hover:bg-amber-700">
            <X className="h-4 w-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-5 space-y-4">
          {error && (
            <div className="rounded-xl bg-rose-50 border border-rose-200 px-3 py-2 text-xs text-rose-700">
              {error}
            </div>
          )}

          <div>
            <label className="block text-xs font-semibold text-slate-600 mb-1">
              Username Supervisor (Opsional)
            </label>
            <input
              type="text"
              value={supervisorUserName}
              onChange={(e) => setSupervisorUserName(e.target.value)}
              placeholder="Kosongkan untuk auto-detect PIN"
              className="w-full rounded-xl border border-slate-300 px-3.5 py-2 text-sm focus:border-amber-500 outline-none"
            />
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-600 mb-1">
              PIN Otorisasi Supervisor
            </label>
            <input
              type="password"
              autoFocus
              required
              value={pinCode}
              onChange={(e) => setPinCode(e.target.value)}
              placeholder="••••••"
              className="w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-center text-xl tracking-[0.4em] font-mono focus:border-amber-500 outline-none"
            />
          </div>

          <p className="text-[11px] text-slate-400">
            Hak akses dibutuhkan: <code className="font-mono text-slate-600">{requiredPermission}</code>
          </p>

          <div className="flex gap-2">
            <button
              type="button"
              onClick={onClose}
              className="flex-1 rounded-xl border border-slate-300 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50"
            >
              Batal
            </button>
            <button
              type="submit"
              disabled={loading}
              className="flex-1 rounded-xl bg-amber-600 hover:bg-amber-700 text-white py-2 text-sm font-semibold"
            >
              {loading ? 'Memeriksa...' : 'Verifikasi'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
