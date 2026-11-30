import { useEffect, useState } from 'react';
import { Award, CheckCircle2, Phone, Search, UserPlus, Users, X } from 'lucide-react';
import { APIError, posApi } from '../lib/api';
import { formatCurrency } from '../lib/format';
import type { Customer } from '../types/pos';

interface CustomerSearchModalProps {
  initialTab?: 'search' | 'register';
  onSelect: (customer: Customer | null) => void;
  onClose: () => void;
}

function normalizePhonePreview(raw: string): string {
  const digits = raw.replace(/[^0-9]/g, '');
  if (digits.startsWith('08')) return '62' + digits.slice(1);
  return digits;
}

/**
 * CRM Member Lookup & Quick-Add Modal (grounded in legacy frmMemberBrowse + frmMemberQuickAdd):
 * - Kasir asks: "Ibu/Bapak sudah jadi member?" -> searches by phone number (auto matches 08... & 628...)
 * - Displays active membership tier (Basic/Silver/Gold/Platinum/Employee), discount %, points & cashback
 * - If not found, 1-click "Daftarkan sebagai Member Baru" pre-fills the phone number and registers
 *   into public.t_customer + public.t_customer_membership (Basic) for CRM!
 */
export function CustomerSearchModal({
  initialTab = 'search',
  onSelect,
  onClose,
}: CustomerSearchModalProps) {
  const [tab, setTab] = useState<'search' | 'register'>(initialTab);
  const [query, setQuery] = useState('');
  const [items, setItems] = useState<Customer[]>([]);
  const [loading, setLoading] = useState(false);

  // Quick-Add CRM Member Form State
  const [nama, setNama] = useState('');
  const [telepon, setTelepon] = useState('');
  const [alamat, setAlamat] = useState('');
  const [isMember, setIsMember] = useState(true);
  const [isInstitution, setIsInstitution] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  useEffect(() => {
    if (tab !== 'search') return;
    const timer = window.setTimeout(async () => {
      setLoading(true);
      try {
        const res = await posApi.searchCustomers(query, 30);
        setItems(res.items ?? []);
      } catch {
        setItems([]);
      } finally {
        setLoading(false);
      }
    }, 180);
    return () => window.clearTimeout(timer);
  }, [query, tab]);

  useEffect(() => {
    const onEsc = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !submitting) onClose();
    };
    window.addEventListener('keydown', onEsc);
    return () => window.removeEventListener('keydown', onEsc);
  }, [onClose, submitting]);

  const queryLooksLikePhone = /^[+0-9\s-]{6,}$/.test(query.trim());

  const openQuickAddWithQuery = () => {
    setFormError(null);
    if (queryLooksLikePhone) {
      setTelepon(query.trim());
    } else if (query.trim()) {
      setNama(query.trim());
    }
    setTab('register');
  };

  const handleQuickAddSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);
    if (!nama.trim()) {
      setFormError('Nama pelanggan wajib diisi.');
      return;
    }
    const cleanPhone = normalizePhonePreview(telepon);
    if (!cleanPhone.startsWith('62') || cleanPhone.length < 10 || cleanPhone.length > 15) {
      setFormError('Nomor telepon harus 10–15 digit nomor Indonesia (contoh: 081234567890 atau 6281234567890).');
      return;
    }

    setSubmitting(true);
    try {
      const created = await posApi.quickAddMember({
        nama_customer: nama.trim(),
        telepon_customer: cleanPhone,
        alamat_customer: alamat.trim(),
        is_member: isMember,
        is_institution: isInstitution,
      });
      onSelect(created);
      onClose();
    } catch (err) {
      setFormError(err instanceof APIError ? err.message : 'Gagal mendaftarkan member baru.');
    } finally {
      setSubmitting(false);
    }
  };

  const formattedPreview = normalizePhonePreview(telepon);

  return (
    <div className="fixed inset-0 z-50 bg-slate-950/70 backdrop-blur-sm flex items-end sm:items-center justify-center p-0 sm:p-4">
      <div className="w-full max-w-2xl bg-white dark:bg-slate-900 rounded-t-3xl sm:rounded-2xl shadow-2xl border border-slate-200 dark:border-slate-800 overflow-hidden flex flex-col max-h-[94dvh] sm:max-h-[86vh]">
        {/* Header */}
        <div className="px-5 py-4 bg-slate-900 dark:bg-slate-950 text-white flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <Users className="h-5 w-5 text-emerald-400" />
            <div>
              <h2 className="font-bold text-base">CRM Member &amp; Pelanggan (F6)</h2>
              <p className="text-[11px] text-slate-400">
                &ldquo;Ibu/Bapak sudah jadi member?&rdquo; — Cari No. HP / WA atau daftarkan langsung sebagai Member
              </p>
            </div>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => {
                onSelect(null);
                onClose();
              }}
              className="text-xs px-2.5 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 font-semibold"
            >
              Reset Umum
            </button>
            <button
              type="button"
              onClick={onClose}
              className="p-1.5 rounded-lg hover:bg-slate-800 text-slate-300"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>

        {/* Tabs */}
        <div className="grid grid-cols-2 border-b border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950/60 p-1.5 gap-1.5">
          <button
            type="button"
            onClick={() => setTab('search')}
            className={`inline-flex items-center justify-center gap-2 rounded-xl py-2 text-xs font-bold transition ${
              tab === 'search'
                ? 'bg-white dark:bg-slate-800 text-indigo-700 dark:text-indigo-300 shadow-sm border border-slate-200 dark:border-slate-700'
                : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
            }`}
          >
            <Phone className="h-3.5 w-3.5" />
            Cari No. Telepon / Member
          </button>
          <button
            type="button"
            onClick={() => {
              setFormError(null);
              setTab('register');
            }}
            className={`inline-flex items-center justify-center gap-2 rounded-xl py-2 text-xs font-bold transition ${
              tab === 'register'
                ? 'bg-emerald-600 text-white shadow-sm'
                : 'text-emerald-700 dark:text-emerald-400 hover:bg-emerald-50 dark:hover:bg-emerald-950/40'
            }`}
          >
            <UserPlus className="h-3.5 w-3.5" />
            Daftar Member Baru (Quick Add)
          </button>
        </div>

        {/* TAB 1: SEARCH BY PHONE / NAME / CODE */}
        {tab === 'search' ? (
          <>
            <div className="p-4 border-b border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/40 space-y-2">
              <div className="relative">
                <Search className="h-4 w-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  autoFocus
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  placeholder="Ketik No. HP / WA (08... atau 628...), Nama, atau Kode Member..."
                  className="w-full rounded-xl border-2 border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 pl-10 pr-4 py-2.5 text-sm text-slate-900 dark:text-white focus:border-emerald-500 focus:ring-2 focus:ring-emerald-200 dark:focus:ring-emerald-900 outline-none"
                />
              </div>
              <div className="flex items-center justify-between text-[11px] text-slate-500 dark:text-slate-400">
                <span>Pencarian otomatis mencocokkan format 08... dan 628...</span>
                {query.trim().length > 0 && (
                  <button
                    type="button"
                    onClick={openQuickAddWithQuery}
                    className="inline-flex items-center gap-1 font-bold text-emerald-700 dark:text-emerald-400 hover:underline"
                  >
                    <UserPlus className="h-3 w-3" />
                    Belum terdaftar? Daftarkan sekarang
                  </button>
                )}
              </div>
            </div>

            <div className="overflow-y-auto flex-1 divide-y divide-slate-100 dark:divide-slate-800">
              {loading ? (
                <div className="p-8 text-center text-sm text-slate-400">Mencari data pelanggan...</div>
              ) : items.length === 0 ? (
                <div className="p-8 text-center space-y-3">
                  <div className="text-sm text-slate-500 dark:text-slate-400">
                    Pelanggan dengan kata kunci <span className="font-mono font-bold text-slate-800 dark:text-white">{query}</span> belum terdaftar.
                  </div>
                  <button
                    type="button"
                    onClick={openQuickAddWithQuery}
                    className="inline-flex items-center gap-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-xs px-4 py-2.5 shadow-sm transition"
                  >
                    <UserPlus className="h-4 w-4" />
                    Daftarkan {queryLooksLikePhone ? `(${query.trim()})` : 'Pelanggan'} sebagai Member Baru
                  </button>
                </div>
              ) : (
                items.map((cust) => (
                  <button
                    key={cust.customer_id}
                    type="button"
                    onClick={() => {
                      onSelect(cust);
                      onClose();
                    }}
                    className="w-full px-5 py-3 text-left hover:bg-emerald-50/70 dark:hover:bg-emerald-950/30 transition flex items-center justify-between gap-4"
                  >
                    <div className="min-w-0">
                      <div className="font-semibold text-slate-900 dark:text-white flex flex-wrap items-center gap-1.5">
                        <span>{cust.nama_customer}</span>
                        {(cust.is_member || cust.membership_active) && (
                          <span className="inline-flex items-center gap-1 text-[10px] font-bold px-2 py-0.5 rounded-full bg-emerald-100 dark:bg-emerald-950 text-emerald-700 dark:text-emerald-300">
                            <Award className="h-3 w-3" />
                            {cust.membership_name || 'Member'}
                            {cust.membership_discount && cust.membership_discount > 0
                              ? ` (${cust.membership_discount}%)`
                              : ''}
                          </span>
                        )}
                        {cust.is_employee && (
                          <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-violet-100 dark:bg-violet-950 text-violet-700 dark:text-violet-300">
                            Karyawan
                          </span>
                        )}
                      </div>
                      <div className="text-xs text-slate-500 dark:text-slate-400 mt-0.5 font-mono flex items-center gap-2">
                        <span>{cust.kode_customer}</span>
                        {cust.telepon_customer && (
                          <span className="inline-flex items-center gap-1 text-indigo-700 dark:text-indigo-400 font-semibold">
                            • <Phone className="h-3 w-3" /> {cust.telepon_customer}
                          </span>
                        )}
                      </div>
                    </div>
                    <div className="text-right text-xs tabular-nums text-slate-600 dark:text-slate-300 shrink-0">
                      <div>
                        Poin: <span className="font-bold text-slate-900 dark:text-white">{cust.total_points}</span>
                      </div>
                      {cust.cashback_balance > 0 && (
                        <div className="text-emerald-700 dark:text-emerald-400 text-[11px]">
                          Cashback: {formatCurrency(cust.cashback_balance)}
                        </div>
                      )}
                    </div>
                  </button>
                ))
              )}
            </div>
          </>
        ) : (
          /* TAB 2: QUICK ADD PELANGGAN AS MEMBER (frmMemberQuickAdd.vb) */
          <form onSubmit={handleQuickAddSubmit} className="p-5 space-y-4 overflow-y-auto">
            <div className="rounded-xl bg-emerald-50 dark:bg-emerald-950/30 border border-emerald-200 dark:border-emerald-800 px-4 py-3 text-xs text-emerald-900 dark:text-emerald-200 flex items-start gap-2.5">
              <CheckCircle2 className="h-4 w-4 text-emerald-600 dark:text-emerald-400 shrink-0 mt-0.5" />
              <div>
                <div className="font-bold">Pendaftaran Cepat Pelanggan / Member (CRM &amp; Loyalty)</div>
                <p className="text-[11px] text-emerald-700 dark:text-emerald-300 mt-0.5">
                  Otomatis menyimpan ke <span className="font-mono">public.t_customer</span> dengan kode{' '}
                  <span className="font-mono">CST-yyMMxxxxx</span> dan mengaktifkan keanggotaan{' '}
                  <b>Basic</b> di <span className="font-mono">t_customer_membership</span> agar transaksi langsung mengumpulkan poin.
                </p>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">
                  Nama Pelanggan / Member *
                </label>
                <input
                  type="text"
                  autoFocus
                  required
                  value={nama}
                  onChange={(e) => setNama(e.target.value)}
                  placeholder="Contoh: Ibu Siti Aminah"
                  className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3.5 py-2.5 text-sm text-slate-900 dark:text-white focus:border-emerald-500 focus:ring-2 focus:ring-emerald-200 outline-none"
                />
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">
                  No. Telepon / WhatsApp *
                </label>
                <input
                  type="tel"
                  required
                  value={telepon}
                  onChange={(e) => setTelepon(e.target.value)}
                  placeholder="Contoh: 081234567890"
                  maxLength={18}
                  className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3.5 py-2.5 text-sm font-mono text-slate-900 dark:text-white focus:border-emerald-500 focus:ring-2 focus:ring-emerald-200 outline-none"
                />
                {telepon.trim() && (
                  <p className="text-[10px] font-mono text-slate-500 dark:text-slate-400 mt-1">
                    Format simpan CRM: <span className="font-bold text-emerald-700 dark:text-emerald-400">{formattedPreview || '-'}</span>
                  </p>
                )}
              </div>
            </div>

            <div>
              <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">
                Alamat / Kota (Opsional)
              </label>
              <input
                type="text"
                value={alamat}
                onChange={(e) => setAlamat(e.target.value)}
                placeholder="Contoh: Bandung / Jl. Babakan Sari No. 71"
                className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3.5 py-2.5 text-sm text-slate-900 dark:text-white focus:border-emerald-500 focus:ring-2 focus:ring-emerald-200 outline-none"
              />
            </div>

            <div className="flex flex-wrap gap-6 text-xs">
              <label className="inline-flex items-center gap-2 font-semibold text-slate-700 dark:text-slate-200 cursor-pointer">
                <input
                  type="checkbox"
                  checked={isMember}
                  onChange={(e) => setIsMember(e.target.checked)}
                  className="rounded border-slate-300 text-emerald-600"
                />
                Aktifkan sebagai Member (Loyalty &amp; Poin)
              </label>
              <label className="inline-flex items-center gap-2 font-semibold text-slate-700 dark:text-slate-200 cursor-pointer">
                <input
                  type="checkbox"
                  checked={isInstitution}
                  onChange={(e) => setIsInstitution(e.target.checked)}
                  className="rounded border-slate-300 text-indigo-600"
                />
                Pelanggan Instansi / Sekolah / Komunitas
              </label>
            </div>

            {formError && (
              <div className="rounded-xl bg-rose-50 dark:bg-rose-950/50 border border-rose-200 dark:border-rose-800 px-3.5 py-2.5 text-xs text-rose-700 dark:text-rose-300 font-semibold">
                {formError}
              </div>
            )}

            <div className="flex items-center justify-end gap-2.5 pt-2 border-t border-slate-200 dark:border-slate-800">
              <button
                type="button"
                onClick={() => setTab('search')}
                disabled={submitting}
                className="rounded-xl border border-slate-300 dark:border-slate-700 px-4 py-2 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800"
              >
                Kembali ke Pencarian
              </button>
              <button
                type="submit"
                disabled={submitting}
                className="inline-flex items-center gap-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 text-white px-5 py-2 text-xs font-bold shadow-sm transition"
              >
                <UserPlus className="h-4 w-4" />
                {submitting ? 'Menyimpan...' : 'Simpan & Gunakan Member Ini'}
              </button>
            </div>
          </form>
        )}
      </div>
    </div>
  );
}
