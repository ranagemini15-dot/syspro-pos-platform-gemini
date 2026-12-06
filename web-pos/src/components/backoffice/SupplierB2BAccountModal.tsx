import { useState, type FormEvent } from 'react';
import { useQuery } from '@tanstack/react-query';
import {
  Building2,
  Check,
  Copy,
  KeyRound,
  ShieldCheck,
  UserPlus,
  Users,
  X,
} from 'lucide-react';
import { APIError } from '../../lib/api';
import {
  backofficeApi,
  type SuplierRow,
  type SupplierPortalAccount,
  type SupplierSubRole,
} from '../../lib/backofficeApi';

interface SupplierB2BAccountModalProps {
  supplier: SuplierRow;
  onClose: () => void;
  onChanged: () => void;
}

const SUB_ROLES: Array<{ value: SupplierSubRole; label: string; desc: string }> = [
  { value: 'OWNER', label: 'Owner / Admin B2B', desc: 'Akses penuh portal supplier (stok, penjualan, PO/GRN)' },
  { value: 'SALES_OPS', label: 'Sales & VMI Ops', desc: 'Pantau stok, tren penjualan & restock' },
  { value: 'FINANCE', label: 'Finance & Billing', desc: 'Rekap penjualan, HPP & penagihan' },
  { value: 'WAREHOUSE', label: 'Gudang / Logistik', desc: 'Stok gudang, PO & pengiriman' },
];

export function SupplierB2BAccountModal({ supplier, onClose, onChanged }: SupplierB2BAccountModalProps) {
  const [userName, setUserName] = useState('');
  const [fullName, setFullName] = useState(supplier.kontak_suplier || supplier.nama_suplier);
  const [email, setEmail] = useState(supplier.email_suplier || '');
  const [phone, setPhone] = useState(supplier.telepon_suplier || '');
  const [password, setPassword] = useState('');
  const [subRole, setSubRole] = useState<SupplierSubRole>('OWNER');
  const [saving, setSaving] = useState(false);
  const [feedback, setFeedback] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);
  const [createdCreds, setCreatedCreds] = useState<{ username: string; password: string } | null>(null);
  const [copiedCreds, setCopiedCreds] = useState(false);

  const accountsQ = useQuery({
    queryKey: ['bo-supplier-portal-accounts', supplier.kode_suplier],
    queryFn: () => backofficeApi.listSupplierPortalAccounts(supplier.kode_suplier),
  });

  const handleCreate = async (e: FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setFeedback(null);
    setCreatedCreds(null);
    try {
      await backofficeApi.upsertSupplierPortalAccount(supplier.kode_suplier, {
        user_name: userName.trim(),
        full_name: fullName.trim(),
        email: email.trim(),
        phone: phone.trim(),
        password: password.trim(),
        supplier_sub_role: subRole,
        is_active: true,
      });
      setCreatedCreds({ username: userName.trim(), password: password.trim() });
      setUserName('');
      setPassword('');
      setFeedback({ type: 'ok', text: 'Akun Portal B2B Supplier berhasil dibuat & portal supplier otomatis diaktifkan.' });
      void accountsQ.refetch();
      onChanged();
    } catch (err) {
      setFeedback({
        type: 'err',
        text: err instanceof APIError ? err.message : 'Gagal membuat akun Portal B2B Supplier.',
      });
    } finally {
      setSaving(false);
    }
  };

  const handleToggle = async (acc: SupplierPortalAccount) => {
    setFeedback(null);
    try {
      await backofficeApi.setSupplierPortalAccountStatus(acc.user_id, !acc.is_active);
      setFeedback({
        type: 'ok',
        text: `Akun "${acc.user_name}" ${!acc.is_active ? 'diaktifkan' : 'dinonaktifkan'}.`,
      });
      void accountsQ.refetch();
      onChanged();
    } catch (err) {
      setFeedback({ type: 'err', text: err instanceof APIError ? err.message : 'Gagal mengubah status akun.' });
    }
  };

  const handleResetPwd = async (acc: SupplierPortalAccount) => {
    const nextPwd = window.prompt(`Masukkan password baru untuk akun B2B "${acc.user_name}" (minimal 6 karakter):`);
    if (!nextPwd) return;
    setFeedback(null);
    try {
      await backofficeApi.resetSupplierPortalPassword(acc.user_id, nextPwd.trim());
      setCreatedCreds({ username: acc.user_name, password: nextPwd.trim() });
      setFeedback({ type: 'ok', text: `Password akun "${acc.user_name}" berhasil direset.` });
    } catch (err) {
      setFeedback({ type: 'err', text: err instanceof APIError ? err.message : 'Gagal mereset password.' });
    }
  };

  const loginUrl = typeof window !== 'undefined' ? `${window.location.origin}/supplier/login` : '/supplier/login';

  const copyCredsText = async () => {
    if (!createdCreds) return;
    const text = [
      `Akses Portal Mitra Supplier B2B — ${supplier.nama_suplier}`,
      `URL Login : ${loginUrl}`,
      `Username  : ${createdCreds.username}`,
      `Password  : ${createdCreds.password}`,
      `Catatan   : Gunakan halaman khusus Mitra Supplier di atas (cukup Username & Password).`,
    ].join('\n');
    try {
      await navigator.clipboard.writeText(text);
      setCopiedCreds(true);
      window.setTimeout(() => setCopiedCreds(false), 2500);
    } catch {
      // ignore
    }
  };

  const accounts = accountsQ.data?.items ?? [];

  return (
    <div className="fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-xs flex items-center justify-center p-4">
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl shadow-2xl max-w-2xl w-full max-h-[90vh] overflow-y-auto p-5 space-y-4 text-xs">
        <div className="flex items-start justify-between gap-3 border-b border-slate-200 dark:border-slate-800 pb-3">
          <div className="flex items-center gap-2.5">
            <div className="h-9 w-9 rounded-xl bg-indigo-600 text-white flex items-center justify-center shrink-0">
              <Building2 className="h-5 w-5" />
            </div>
            <div>
              <h2 className="text-sm font-extrabold text-slate-900 dark:text-white">
                Akun B2B Supplier Portal — {supplier.nama_suplier}
              </h2>
              <p className="text-[11px] text-slate-500">
                Kode: <span className="font-mono font-bold">{supplier.kode_suplier}</span> • Isolasi ketat{' '}
                <code>role_id = 10</code> (hanya melihat stok, penjualan &amp; PO/GRN produk miliknya)
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {feedback && (
          <div
            className={`rounded-xl border px-3.5 py-2.5 font-semibold ${
              feedback.type === 'ok'
                ? 'bg-emerald-50 dark:bg-emerald-950/40 border-emerald-200 dark:border-emerald-800 text-emerald-800 dark:text-emerald-300'
                : 'bg-rose-50 dark:bg-rose-950/40 border-rose-200 dark:border-rose-800 text-rose-700 dark:text-rose-300'
            }`}
          >
            {feedback.text}
          </div>
        )}

        {createdCreds && (
          <div className="rounded-xl border border-indigo-200 dark:border-indigo-800 bg-indigo-50/70 dark:bg-indigo-950/40 p-3 flex flex-wrap items-center justify-between gap-2">
            <div>
              <div className="font-bold text-indigo-900 dark:text-indigo-200">
                Kredensial Siap Dibagikan ke Supplier
              </div>
              <div className="font-mono text-[11px] text-slate-700 dark:text-slate-300 mt-0.5">
                URL: {loginUrl} • User: <b>{createdCreds.username}</b> • Pass: <b>{createdCreds.password}</b>
              </div>
            </div>
            <button
              type="button"
              onClick={() => void copyCredsText()}
              className="inline-flex items-center gap-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white px-3 py-1.5 font-bold"
            >
              {copiedCreds ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
              {copiedCreds ? 'Tersalin' : 'Salin Info Login'}
            </button>
          </div>
        )}

        {/* Form Tambah Akun */}
        <form
          onSubmit={handleCreate}
          className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-800/30 p-3.5 space-y-3"
        >
          <div className="font-bold text-slate-800 dark:text-slate-100 flex items-center gap-1.5">
            <UserPlus className="h-3.5 w-3.5 text-indigo-600" />
            Buat Akun Staf Supplier Baru
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
            <div>
              <label className="font-semibold text-slate-600 dark:text-slate-300">Username Login *</label>
              <input
                required
                value={userName}
                onChange={(e) => setUserName(e.target.value.replace(/\s+/g, ''))}
                placeholder={`sup_${supplier.kode_suplier.toLowerCase().replace(/[^a-z0-9]/g, '')}`}
                className="mt-1 w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-2.5 py-1.5 font-mono"
              />
            </div>
            <div>
              <label className="font-semibold text-slate-600 dark:text-slate-300">Nama Lengkap / PIC *</label>
              <input
                required
                value={fullName}
                onChange={(e) => setFullName(e.target.value)}
                className="mt-1 w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-2.5 py-1.5"
              />
            </div>
            <div>
              <label className="font-semibold text-slate-600 dark:text-slate-300">Password Awal * (min. 6 kar.)</label>
              <input
                required
                minLength={6}
                type="password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="Minimal 6 karakter"
                className="mt-1 w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-2.5 py-1.5"
              />
            </div>
            <div>
              <label className="font-semibold text-slate-600 dark:text-slate-300">Sub-Peran Supplier</label>
              <select
                value={subRole}
                onChange={(e) => setSubRole(e.target.value as SupplierSubRole)}
                className="mt-1 w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-2.5 py-1.5"
              >
                {SUB_ROLES.map((r) => (
                  <option key={r.value} value={r.value}>
                    {r.label}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="font-semibold text-slate-600 dark:text-slate-300">Email (opsional)</label>
              <input
                type="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                className="mt-1 w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-2.5 py-1.5"
              />
            </div>
            <div>
              <label className="font-semibold text-slate-600 dark:text-slate-300">No. WhatsApp / HP (opsional)</label>
              <input
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
                className="mt-1 w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-2.5 py-1.5"
              />
            </div>
          </div>
          <div className="flex justify-end">
            <button
              type="submit"
              disabled={saving}
              className="inline-flex items-center gap-1.5 rounded-xl bg-indigo-600 hover:bg-indigo-700 disabled:opacity-50 text-white px-4 py-2 font-bold"
            >
              <UserPlus className="h-3.5 w-3.5" />
              {saving ? 'Menyimpan...' : 'Buat Akun Portal B2B'}
            </button>
          </div>
        </form>

        {/* Daftar Akun Supplier */}
        <div className="space-y-2">
          <div className="font-bold text-slate-700 dark:text-slate-200 flex items-center gap-1.5">
            <Users className="h-3.5 w-3.5 text-emerald-600" />
            Akun Terdaftar untuk {supplier.nama_suplier} ({accounts.length})
          </div>
          {accountsQ.isLoading ? (
            <div className="py-6 text-center text-slate-400">Memuat daftar akun...</div>
          ) : accounts.length === 0 ? (
            <div className="rounded-xl border border-dashed border-slate-200 dark:border-slate-700 p-5 text-center text-slate-400">
              Belum ada akun login B2B untuk supplier ini. Buat akun pertama di form atas.
            </div>
          ) : (
            <div className="divide-y divide-slate-100 dark:divide-slate-800 rounded-xl border border-slate-200 dark:border-slate-800 overflow-hidden">
              {accounts.map((acc) => (
                <div
                  key={acc.user_id}
                  className="p-3 flex flex-wrap items-center justify-between gap-2 bg-white dark:bg-slate-900"
                >
                  <div>
                    <div className="flex items-center gap-2">
                      <span className="font-mono font-bold text-slate-900 dark:text-white">{acc.user_name}</span>
                      <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-indigo-100 dark:bg-indigo-950 text-indigo-700 dark:text-indigo-300">
                        {acc.supplier_sub_role}
                      </span>
                      <span
                        className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${
                          acc.is_active
                            ? 'bg-emerald-100 dark:bg-emerald-950 text-emerald-700 dark:text-emerald-300'
                            : 'bg-rose-100 dark:bg-rose-950 text-rose-700 dark:text-rose-300'
                        }`}
                      >
                        {acc.is_active ? 'Aktif' : 'Nonaktif'}
                      </span>
                    </div>
                    <div className="text-[11px] text-slate-500 mt-0.5">
                      {acc.full_name}
                      {acc.email ? ` • ${acc.email}` : ''}
                      {acc.phone ? ` • ${acc.phone}` : ''}
                    </div>
                  </div>
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => void handleResetPwd(acc)}
                      className="inline-flex items-center gap-1 rounded-lg border border-slate-300 dark:border-slate-700 px-2.5 py-1 text-[11px] font-semibold hover:bg-slate-50 dark:hover:bg-slate-800"
                    >
                      <KeyRound className="h-3 w-3" /> Reset Pass
                    </button>
                    <button
                      type="button"
                      onClick={() => void handleToggle(acc)}
                      className={`rounded-lg px-2.5 py-1 text-[11px] font-bold ${
                        acc.is_active
                          ? 'bg-rose-50 dark:bg-rose-950/50 text-rose-700 dark:text-rose-300 hover:bg-rose-100'
                          : 'bg-emerald-50 dark:bg-emerald-950/50 text-emerald-700 dark:text-emerald-300 hover:bg-emerald-100'
                      }`}
                    >
                      {acc.is_active ? 'Nonaktifkan' : 'Aktifkan'}
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>

        <div className="rounded-xl bg-slate-50 dark:bg-slate-800/40 px-3 py-2 text-[11px] text-slate-500 flex items-center gap-2">
          <ShieldCheck className="h-4 w-4 text-emerald-600 shrink-0" />
          <span>
            Keamanan Multi-Tenant: Akun B2B Supplier ditolak otomatis dari POS Kasir &amp; Backoffice Internal.
          </span>
        </div>
      </div>
    </div>
  );
}
