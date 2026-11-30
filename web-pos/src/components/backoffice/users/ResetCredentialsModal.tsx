import { useMemo, useState, type FormEvent } from 'react';
import { Dices, Eye, EyeOff, Lock, X } from 'lucide-react';
import { backofficeApi, type BackofficeUserRow } from '../../../lib/backofficeApi';
import { APIError } from '../../../lib/api';
import { generateRandomPin, getPasswordStrength } from './usersRbacHelpers';

interface ResetCredentialsModalProps {
    target: BackofficeUserRow;
    onClose: () => void;
    onSaved: (message: string) => void;
}

export function ResetCredentialsModal({ target, onClose, onSaved }: ResetCredentialsModalProps) {
    const [resetPassword, setResetPassword] = useState('');
    const [resetConfirm, setResetConfirm] = useState('');
    const [resetShowPw, setResetShowPw] = useState(false);
    const [resetPin, setResetPin] = useState('');
    const [resetClearPin, setResetClearPin] = useState(false);
    const [resetting, setResetting] = useState(false);
    const [error, setError] = useState<string | null>(null);

    const resetPwStrength = useMemo(() => getPasswordStrength(resetPassword), [resetPassword]);

    const handleResetCredentials = async (e: FormEvent) => {
        e.preventDefault();
        setError(null);

        if (!resetPassword && !resetPin && !resetClearPin) {
            setError('Isi password baru, PIN 6 digit baru, atau centang Hapus PIN.');
            return;
        }
        if (resetPassword && resetPassword.length < 4) {
            setError('Password baru minimal 4 karakter.');
            return;
        }
        if (resetPassword && resetPassword !== resetConfirm) {
            setError('Konfirmasi password baru tidak sama.');
            return;
        }
        if (!resetClearPin && resetPin && resetPin.length !== 6) {
            setError('PIN baru harus tepat 6 digit angka.');
            return;
        }

        setResetting(true);
        try {
            await backofficeApi.resetUserCredentials(target.user_id, {
                password: resetPassword || undefined,
                pin_code: resetClearPin ? undefined : resetPin || undefined,
                clear_pin: resetClearPin,
            });
            onSaved(`Kredensial "${target.user_name}" berhasil diperbarui.`);
        } catch (err) {
            setError(err instanceof APIError ? err.message : 'Gagal mereset kredensial user.');
        } finally {
            setResetting(false);
        }
    };

    return (
        <div className="fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-xs flex items-center justify-center p-4">
            <form
                onSubmit={handleResetCredentials}
                className="w-full max-w-md rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 shadow-2xl overflow-hidden text-xs"
            >
                <div className="px-5 py-4 bg-slate-50 dark:bg-slate-800/80 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
                    <div className="flex items-center gap-2">
                        <Lock className="h-4 w-4 text-amber-600 dark:text-amber-400" />
                        <div>
                            <h3 className="font-bold text-sm text-slate-900 dark:text-white">Reset Kredensial Cepat</h3>
                            <p className="text-[11px] text-slate-500 dark:text-slate-400">
                                User: <strong>{target.user_name}</strong> ({target.full_name || '-'})
                            </p>
                        </div>
                    </div>
                    <button
                        type="button"
                        onClick={onClose}
                        className="p-1 rounded-lg hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-500"
                    >
                        <X className="h-4 w-4" />
                    </button>
                </div>

                <div className="p-5 space-y-4">
                    {error && (
                        <div className="rounded-xl bg-rose-50 dark:bg-rose-950/50 border border-rose-200 dark:border-rose-800 px-3 py-2 text-xs font-semibold text-rose-700 dark:text-rose-200">
                            {error}
                        </div>
                    )}

                    <div>
                        <label className="font-semibold text-slate-600 dark:text-slate-300">
                            Password Baru (opsional — kosongkan jika tidak ubah)
                        </label>
                        <div className="relative mt-1">
                            <input
                                type={resetShowPw ? 'text' : 'password'}
                                value={resetPassword}
                                onChange={(e) => setResetPassword(e.target.value)}
                                placeholder="Minimal 4 karakter"
                                className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 dark:text-white px-3 py-2 pr-9"
                            />
                            <button
                                type="button"
                                onClick={() => setResetShowPw((v) => !v)}
                                className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700 dark:hover:text-slate-200"
                            >
                                {resetShowPw ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                            </button>
                        </div>
                        {resetPassword && (
                            <div className="mt-1.5 flex items-center gap-2">
                                <div className="flex-1 grid grid-cols-4 gap-1 h-1.5">
                                    {[1, 2, 3, 4].map((step) => (
                                        <div
                                            key={step}
                                            className={`rounded-full ${step <= resetPwStrength.score ? resetPwStrength.color : 'bg-slate-200 dark:bg-slate-700'
                                                }`}
                                        />
                                    ))}
                                </div>
                                <span className="text-[10px] font-bold text-slate-500">{resetPwStrength.label}</span>
                            </div>
                        )}
                    </div>

                    {resetPassword && (
                        <div>
                            <label className="font-semibold text-slate-600 dark:text-slate-300">Konfirmasi Password Baru</label>
                            <input
                                type={resetShowPw ? 'text' : 'password'}
                                value={resetConfirm}
                                onChange={(e) => setResetConfirm(e.target.value)}
                                placeholder="Ulangi password baru"
                                className="mt-1 w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 dark:text-white px-3 py-2"
                            />
                        </div>
                    )}

                    <div className="pt-1 border-t border-slate-100 dark:border-slate-800">
                        <div className="flex items-center justify-between">
                            <label className="font-semibold text-slate-600 dark:text-slate-300">
                                PIN 6 Digit Baru (opsional)
                            </label>
                            <button
                                type="button"
                                disabled={resetClearPin}
                                onClick={() => {
                                    setResetClearPin(false);
                                    setResetPin(generateRandomPin());
                                }}
                                className="inline-flex items-center gap-1 text-[10px] font-bold text-indigo-600 dark:text-indigo-400 hover:underline disabled:opacity-40"
                            >
                                <Dices className="h-3 w-3" /> Acak PIN
                            </button>
                        </div>
                        <input
                            maxLength={6}
                            disabled={resetClearPin}
                            inputMode="numeric"
                            value={resetPin}
                            onChange={(e) => setResetPin(e.target.value.replace(/\D/g, '').slice(0, 6))}
                            placeholder={target.has_pin ? 'PIN saat ini aktif — isi 6 digit untuk ganti' : 'Isi 6 digit angka'}
                            className="mt-1 w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 dark:text-white disabled:bg-slate-100 dark:disabled:bg-slate-800/50 px-3 py-2 font-mono tracking-widest"
                        />
                        {target.has_pin && (
                            <label className="mt-2 inline-flex items-center gap-1.5 text-[11px] font-medium text-rose-600 dark:text-rose-400 cursor-pointer">
                                <input
                                    type="checkbox"
                                    checked={resetClearPin}
                                    onChange={(e) => {
                                        setResetClearPin(e.target.checked);
                                        if (e.target.checked) setResetPin('');
                                    }}
                                    className="rounded border-rose-300 text-rose-600"
                                />
                                Hapus PIN tersimpan saat ini
                            </label>
                        )}
                    </div>
                </div>

                <div className="px-5 py-3.5 bg-slate-50 dark:bg-slate-800/60 border-t border-slate-200 dark:border-slate-800 flex justify-end gap-2">
                    <button
                        type="button"
                        onClick={onClose}
                        className="px-4 py-2 rounded-xl border border-slate-300 dark:border-slate-700 font-semibold text-slate-700 dark:text-slate-200"
                    >
                        Batal
                    </button>
                    <button
                        type="submit"
                        disabled={resetting}
                        className="px-4 py-2 rounded-xl bg-amber-600 hover:bg-amber-700 disabled:opacity-50 text-white font-bold shadow-sm"
                    >
                        {resetting ? 'Menyimpan...' : 'Simpan Kredensial'}
                    </button>
                </div>
            </form>
        </div>
    );
}