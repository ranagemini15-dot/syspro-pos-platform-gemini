import { useEffect, useState, type ReactNode } from 'react';
import { useNavigate } from 'react-router-dom';
import { ArrowLeft, KeyRound, Loader2, LogOut, ShieldAlert } from 'lucide-react';
import { resolveDeviceIdentity } from '../../lib/deviceIdentity';
import {
  canRoleAccessBackoffice,
  isDeveloperRole,
  resolveSessionRoleId,
} from '../../lib/roleAccess';
import { terminalAllowlistApi, type RegisteredTerminalDevice } from '../../lib/terminalAllowlistApi';
import { useAuthStore } from '../../store/authStore';
import { DeviceEnrollmentModal } from '../auth/DeviceEnrollmentModal';

/**
 * Lapis 1 POS Portal Guard:
 * - Hanya Developer (role_id = 99) yang exempt (break-glass).
 * - Seluruh role operasional termasuk Kasir (2), Supervisor (3), Manajer Toko (5), dan Administrator (1)
 *   yang masuk ke `/pos` pada mode STRICT wajib memakai terminal terdaftar; jika belum terdaftar,
 *   langsung menampilkan modal aktivasi perangkat (PIN Supervisor / Kode Aktivasi 6-Karakter)
 *   tanpa mengganggu akses Backoffice dari perangkat mana saja.
 */
export function POSDeviceAllowlistGuard({ children }: { children: ReactNode }) {
  const navigate = useNavigate();
  const user = useAuthStore((s) => s.user);
  const role = useAuthStore((s) => s.role);
  const scopes = useAuthStore((s) => s.scopes);
  const menus = useAuthStore((s) => s.menus);
  const terminalId = useAuthStore((s) => s.terminalId);
  const setTerminalId = useAuthStore((s) => s.setTerminalId);
  const logout = useAuthStore((s) => s.logout);

  const roleId = resolveSessionRoleId(user?.role_id, role?.role_id, scopes);
  const isExempt = isDeveloperRole(roleId);
  const canGoBackoffice = canRoleAccessBackoffice(roleId, role, menus?.length ?? 0);

  const [checking, setChecking] = useState(!isExempt);
  const [blockedReason, setBlockedReason] = useState<string | null>(null);
  const [modalOpen, setModalOpen] = useState(false);

  useEffect(() => {
    if (isExempt) {
      setChecking(false);
      setBlockedReason(null);
      return;
    }

    let alive = true;
    const verify = async () => {
      setChecking(true);
      try {
        const identity = await resolveDeviceIdentity();
        const status = await terminalAllowlistApi.checkDevice(identity.device_id);
        if (!alive) return;

        if (status.mode === 'STRICT' && !status.allowed) {
          const msg =
            status.device_status === 'REVOKED'
              ? 'Izin perangkat ini telah dicabut oleh Administrator. Hubungi Admin untuk mengaktifkan ulang atau menghapus perangkat lama.'
              : 'Perangkat ini belum terdaftar sebagai terminal kasir resmi. Daftarkan terminal dengan PIN Supervisor atau Kode Aktivasi untuk membuka POS.';
          setBlockedReason(msg);
          setModalOpen(true);
        } else {
          if (
            status.terminal?.terminal_code &&
            (!terminalId || terminalId === 'WEB-POS-01')
          ) {
            setTerminalId(status.terminal.terminal_code);
          }
          setBlockedReason(null);
          setModalOpen(false);
        }
      } catch {
        // Jika endpoint gagal dijangkau (misal offline PWA), jangan blokir tampilan lokal
        if (alive) setBlockedReason(null);
      } finally {
        if (alive) setChecking(false);
      }
    };

    void verify();
    return () => {
      alive = false;
    };
  }, [isExempt, terminalId, setTerminalId]);

  const handleEnrolled = (registered: RegisteredTerminalDevice) => {
    if (registered.terminal_code) {
      setTerminalId(registered.terminal_code);
    }
    setModalOpen(false);
    setBlockedReason(null);
  };

  if (checking) {
    return (
      <div className="min-h-screen flex flex-col items-center justify-center gap-3 bg-slate-950 text-slate-200 p-6">
        <Loader2 className="h-7 w-7 animate-spin text-indigo-400" />
        <p className="text-xs font-semibold text-slate-400">
          Memverifikasi izin terminal POS (Device Allowlist)...
        </p>
      </div>
    );
  }

  if (blockedReason) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-slate-950 text-slate-100 p-6">
        <div className="w-full max-w-md rounded-2xl border border-rose-800/70 bg-slate-900 p-6 space-y-4 shadow-2xl">
          <div className="flex items-start gap-3">
            <div className="rounded-xl bg-rose-950 p-2.5 text-rose-400 shrink-0">
              <ShieldAlert className="h-6 w-6" />
            </div>
            <div>
              <h1 className="text-base font-extrabold text-white">
                Terminal Belum Terdaftar untuk Akses POS
              </h1>
              <p className="text-xs text-slate-400 mt-1 leading-relaxed">{blockedReason}</p>
            </div>
          </div>

          <div className="flex flex-col gap-2 pt-2">
            <button
              type="button"
              onClick={() => setModalOpen(true)}
              className="w-full rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white py-2.5 text-xs font-bold inline-flex items-center justify-center gap-2"
            >
              <KeyRound className="h-4 w-4" />
              Aktivasi Perangkat Sekarang
            </button>
            {canGoBackoffice ? (
              <button
                type="button"
                onClick={() => navigate('/backoffice', { replace: true })}
                className="w-full rounded-xl border border-slate-700 hover:bg-slate-800 text-slate-200 py-2.5 text-xs font-bold inline-flex items-center justify-center gap-2"
              >
                <ArrowLeft className="h-4 w-4" />
                Kembali ke Backoffice
              </button>
            ) : (
              <button
                type="button"
                onClick={() => {
                  logout();
                  navigate('/login', { replace: true });
                }}
                className="w-full rounded-xl border border-slate-700 hover:bg-slate-800 text-slate-300 py-2.5 text-xs font-bold inline-flex items-center justify-center gap-2"
              >
                <LogOut className="h-4 w-4" />
                Keluar / Kembali ke Login
              </button>
            )}
          </div>
        </div>

        {modalOpen && (
          <DeviceEnrollmentModal
            reasonMessage={blockedReason}
            defaultTerminalCode={terminalId}
            onClose={() => setModalOpen(false)}
            onEnrolled={handleEnrolled}
          />
        )}
      </div>
    );
  }

  return <>{children}</>;
}
