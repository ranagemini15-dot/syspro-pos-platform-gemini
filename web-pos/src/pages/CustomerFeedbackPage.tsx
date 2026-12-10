import { useEffect, useState, type FormEvent } from 'react';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import {
  ArrowRight,
  Award,
  CalendarCheck2,
  CheckCircle2,
  Crown,
  Gift,
  MessageCircle,
  Phone,
  Receipt,
  Search,
  Send,
  Sparkles,
  Star,
  Store,
  User,
} from 'lucide-react';
import { formatCurrency } from '../lib/format';
import { resolveProductImageUrl } from '../components/common/ProductImage';

interface PublicReceiptItem {
  kode_produk: string;
  nama_produk: string;
  qty: number;
  harga: number;
  diskon_persen: number;
  total: number;
}

interface PublicMemberCardInfo {
  customer_id: number;
  kode_customer: string;
  nama_customer: string;
  telepon_customer: string;
  membership_id: number;
  tier_code: string;
  membership_name: string;
  badge_color: string;
  discount_percentage: number;
  cashback_percentage: number;
  total_spent: number;
  total_points: number;
  points_earned_now: number;
  cashback_balance: number;
  next_tier_name?: string;
  next_tier_min_spend?: number;
  next_tier_gap?: number;
  is_new_member: boolean;
  tier_upgraded: boolean;
  already_claimed: boolean;
  wa_notified: boolean;
}

interface PublicReceiptData {
  kode_penjualan: string;
  tanggal: string;
  store_name: string;
  store_address: string;
  logo_url: string;
  receipt_footer: string;
  subtotal: number;
  diskon: number;
  grand_total: number;
  uang: number;
  kembalian: number;
  items: PublicReceiptItem[];
  customer_name?: string;
  customer_phone?: string;
  member_card?: PublicMemberCardInfo;
  existing_feedback?: {
    rating: number;
    comment: string;
    customer_name?: string;
    customer_phone?: string;
    created_at: string;
    member_card?: PublicMemberCardInfo;
  };
}

const RATING_LABELS: Record<number, string> = {
  1: 'Sangat Kurang',
  2: 'Kurang Memuaskan',
  3: 'Cukup Baik',
  4: 'Memuaskan',
  5: 'Sangat Memuaskan!',
};

const TIER_GRADIENTS: Record<string, string> = {
  slate: 'from-slate-800 via-slate-700 to-slate-900 border-slate-500/40',
  sky: 'from-sky-800 via-cyan-700 to-slate-900 border-sky-400/50',
  amber: 'from-amber-700 via-yellow-600 to-amber-900 border-amber-300/60',
  violet: 'from-violet-800 via-purple-700 to-indigo-950 border-violet-300/60',
  emerald: 'from-emerald-800 via-teal-700 to-emerald-950 border-emerald-400/60',
  rose: 'from-rose-800 via-pink-700 to-rose-950 border-rose-400/50',
  indigo: 'from-indigo-800 via-blue-700 to-slate-900 border-indigo-400/50',
};

/**
 * Portal Struk Digital, Rating Pelanggan, & Auto-Membership Syaamil / Wisata Quran.
 * Rute: /wisata-quran/struk/:kodePenjualan, /e-receipt/:kodePenjualan, /rate/:kodePenjualan
 */
export function CustomerFeedbackPage() {
  const { kodePenjualan = '' } = useParams();
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const terminalId = searchParams.get('terminal') ?? '';

  const [lookupCode, setLookupCode] = useState(kodePenjualan);
  const [receipt, setReceipt] = useState<PublicReceiptData | null>(null);
  const [loading, setLoading] = useState(Boolean(kodePenjualan));
  const [rating, setRating] = useState<number>(5);
  const [hoverRating, setHoverRating] = useState<number>(0);
  const [comment, setComment] = useState('');
  const [customerName, setCustomerName] = useState('');
  const [customerPhone, setCustomerPhone] = useState('');
  const [memberCard, setMemberCard] = useState<PublicMemberCardInfo | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [submitted, setSubmitted] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    setLookupCode(kodePenjualan);
    let active = true;
    const load = async () => {
      if (!kodePenjualan) {
        setReceipt(null);
        setMemberCard(null);
        setSubmitted(false);
        setLoading(false);
        return;
      }
      setLoading(true);
      setError(null);
      try {
        const res = await fetch(`/api/v1/pos/cfd-receipt/${encodeURIComponent(kodePenjualan)}`);
        if (res.ok && active) {
          const json = await res.json();
          const data = (json.data ?? json) as PublicReceiptData;
          setReceipt(data);
          if (data.customer_name) setCustomerName(data.customer_name);
          if (data.customer_phone) setCustomerPhone(data.customer_phone);
          if (data.member_card) setMemberCard(data.member_card);
          if (data.existing_feedback) {
            setRating(data.existing_feedback.rating);
            setComment(data.existing_feedback.comment || '');
            if (data.existing_feedback.customer_name) setCustomerName(data.existing_feedback.customer_name);
            if (data.existing_feedback.customer_phone) setCustomerPhone(data.existing_feedback.customer_phone);
            if (data.existing_feedback.member_card) setMemberCard(data.existing_feedback.member_card);
            setSubmitted(true);
          } else {
            setSubmitted(false);
          }
        } else if (active) {
          setReceipt(null);
        }
      } catch {
        if (active) setReceipt(null);
      } finally {
        if (active) setLoading(false);
      }
    };
    void load();
    return () => {
      active = false;
    };
  }, [kodePenjualan]);

  const handleLookupSubmit = (e: FormEvent) => {
    e.preventDefault();
    const clean = lookupCode.trim();
    if (!clean) return;
    navigate(`/wisata-quran/struk/${encodeURIComponent(clean)}`);
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    const cleanPhone = customerPhone.trim();
    const cleanName = customerName.trim();
    if (cleanPhone && cleanPhone.replace(/\D+/g, '').length < 9) {
      setError('Nomor WhatsApp minimal 9 digit (contoh: 081234567890).');
      return;
    }
    if (cleanPhone && !cleanName) {
      setError('Mohon isi Nama Lengkap agar akun member Anda tercatat dengan benar.');
      return;
    }

    setSubmitting(true);
    setError(null);
    try {
      const res = await fetch('/api/v1/pos/cfd-feedback', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          kode_penjualan: kodePenjualan,
          terminal_id: terminalId,
          rating,
          comment: comment.trim(),
          customer_name: cleanName,
          customer_phone: cleanPhone,
        }),
      });
      if (!res.ok) {
        const errJson = await res.json().catch(() => ({}));
        throw new Error(errJson?.error?.message || 'Gagal mengirim penilaian.');
      }
      const json = await res.json().catch(() => ({}));
      const saved = (json.data ?? json) as { member_card?: PublicMemberCardInfo };
      if (saved?.member_card) {
        setMemberCard(saved.member_card);
      }
      setSubmitted(true);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gagal mengirim penilaian.');
    } finally {
      setSubmitting(false);
    }
  };

  const activeStars = hoverRating || rating;
  const logoSrc = receipt?.logo_url ? resolveProductImageUrl(receipt.logo_url) : '';
  const tierGradient =
    TIER_GRADIENTS[(memberCard?.badge_color ?? 'emerald').toLowerCase()] ?? TIER_GRADIENTS.emerald;

  const progressPct =
    memberCard?.next_tier_min_spend && memberCard.next_tier_min_spend > 0
      ? Math.min(100, Math.round((memberCard.total_spent / memberCard.next_tier_min_spend) * 100))
      : 100;

  return (
    <div className="min-h-screen bg-gradient-to-b from-[#04281f] via-[#064e3b] to-slate-950 text-white">
      {/* Unified Wisata Quran Top Navigation */}
      <header className="sticky top-0 z-30 border-b border-white/10 bg-[#04281f]/85 backdrop-blur-md">
        <div className="mx-auto max-w-2xl px-4 py-3 flex items-center justify-between gap-3">
          <Link to="/wisata-quran" className="flex items-center gap-2.5 min-w-0">
            {logoSrc ? (
              <div className="rounded-lg bg-white px-2 py-1 shadow-sm shrink-0">
                <img src={logoSrc} alt={receipt?.store_name || 'Syaamil'} className="h-6 w-auto object-contain" />
              </div>
            ) : (
              <div className="h-8 w-8 rounded-xl bg-emerald-500/20 border border-emerald-400/40 flex items-center justify-center shrink-0">
                <Store className="h-4 w-4 text-emerald-300" />
              </div>
            )}
            <div className="min-w-0">
              <div className="text-xs sm:text-sm font-extrabold tracking-tight text-white truncate">
                {receipt?.store_name || 'SYAAMIL STORE & WISATA QURAN'}
              </div>
              <div className="text-[10px] text-emerald-200/80 truncate">Portal Struk Digital, Rating &amp; Member</div>
            </div>
          </Link>
          <Link
            to="/wisata-quran"
            className="inline-flex items-center gap-1.5 rounded-xl bg-amber-400 hover:bg-amber-300 text-slate-950 px-3 py-1.5 text-xs font-extrabold shadow-sm shrink-0 transition"
          >
            <CalendarCheck2 className="h-3.5 w-3.5" />
            Wisata Quran
          </Link>
        </div>
      </header>

      <main className="mx-auto max-w-lg px-4 py-6 space-y-5">
        {/* Invoice Lookup Box (when opened without invoice code from LP) */}
        {!kodePenjualan && (
          <form
            onSubmit={handleLookupSubmit}
            className="rounded-3xl bg-white text-slate-900 p-6 shadow-2xl space-y-4 border border-emerald-100"
          >
            <div className="text-center space-y-1">
              <div className="h-12 w-12 rounded-2xl bg-emerald-100 text-emerald-700 flex items-center justify-center mx-auto mb-2">
                <Receipt className="h-6 w-6" />
              </div>
              <h1 className="text-lg font-extrabold text-slate-900">Cek Struk Digital &amp; Klaim Member</h1>
              <p className="text-xs text-slate-500">
                Masukkan nomor faktur dari struk belanja Anda untuk melihat E-Receipt, memberi rating, dan mendapatkan
                Kartu Member otomatis.
              </p>
            </div>
            <div className="flex gap-2">
              <input
                type="text"
                value={lookupCode}
                onChange={(e) => setLookupCode(e.target.value)}
                placeholder="Contoh: PJL-261200124"
                className="flex-1 rounded-xl border border-slate-300 px-3.5 py-2.5 text-xs font-mono font-bold uppercase focus:border-emerald-600 focus:outline-none focus:ring-2 focus:ring-emerald-500/20"
              />
              <button
                type="submit"
                className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-700 hover:bg-emerald-800 text-white px-4 py-2.5 text-xs font-bold shadow-sm transition"
              >
                <Search className="h-3.5 w-3.5" />
                Cari
              </button>
            </div>
          </form>
        )}

        {/* Digital Member Card (shown once enrolled/claimed or already linked) */}
        {memberCard && (
          <div
            className={`rounded-3xl bg-gradient-to-br ${tierGradient} border p-5 shadow-2xl text-white space-y-4 relative overflow-hidden`}
          >
            <div className="flex items-start justify-between gap-3">
              <div>
                <div className="inline-flex items-center gap-1.5 rounded-full bg-white/15 px-2.5 py-0.5 text-[10px] font-bold uppercase tracking-wider text-amber-200">
                  <Crown className="h-3 w-3" />
                  {memberCard.tier_upgraded
                    ? 'Naik Level Member!'
                    : memberCard.is_new_member
                      ? 'Member Baru Aktif'
                      : 'Kartu Member Digital'}
                </div>
                <h2 className="mt-1.5 text-lg font-extrabold tracking-tight">{memberCard.membership_name}</h2>
                <p className="text-xs text-white/80 font-medium">{memberCard.nama_customer}</p>
              </div>
              <div className="text-right">
                <div className="text-[10px] uppercase tracking-wider text-white/70">Kode Member</div>
                <div className="font-mono text-xs font-extrabold bg-black/25 rounded-lg px-2.5 py-1 mt-0.5">
                  {memberCard.kode_customer}
                </div>
              </div>
            </div>

            <div className="grid grid-cols-3 gap-2 text-center">
              <div className="rounded-2xl bg-black/20 p-2.5">
                <div className="text-[10px] text-white/70">Diskon Tier</div>
                <div className="text-sm font-extrabold text-amber-300">{memberCard.discount_percentage}%</div>
              </div>
              <div className="rounded-2xl bg-black/20 p-2.5">
                <div className="text-[10px] text-white/70">Total Belanja</div>
                <div className="text-xs font-extrabold tabular-nums">{formatCurrency(memberCard.total_spent)}</div>
              </div>
              <div className="rounded-2xl bg-black/20 p-2.5">
                <div className="text-[10px] text-white/70">Poin Loyalty</div>
                <div className="text-sm font-extrabold text-emerald-300 tabular-nums">
                  {Math.round(memberCard.total_points)}
                </div>
              </div>
            </div>

            {memberCard.next_tier_name && memberCard.next_tier_min_spend ? (
              <div className="space-y-1.5">
                <div className="flex items-center justify-between text-[11px] text-white/85">
                  <span>Progress ke {memberCard.next_tier_name}</span>
                  <span className="font-bold">{progressPct}%</span>
                </div>
                <div className="h-2 rounded-full bg-black/30 overflow-hidden">
                  <div
                    className="h-full rounded-full bg-gradient-to-r from-amber-300 to-emerald-300 transition-all"
                    style={{ width: `${progressPct}%` }}
                  />
                </div>
                {memberCard.next_tier_gap && memberCard.next_tier_gap > 0 ? (
                  <p className="text-[10px] text-white/75">
                    Tambah akumulasi belanja <strong className="text-white">{formatCurrency(memberCard.next_tier_gap)}</strong> lagi untuk naik otomatis ke{' '}
                    <strong className="text-amber-200">{memberCard.next_tier_name}</strong>.
                  </p>
                ) : null}
              </div>
            ) : null}

            {memberCard.wa_notified && (
              <div className="flex items-center gap-1.5 rounded-xl bg-emerald-400/15 border border-emerald-300/30 px-3 py-1.5 text-[11px] text-emerald-100">
                <MessageCircle className="h-3.5 w-3.5 shrink-0 text-emerald-300" />
                Kartu Member Digital telah dikirim otomatis ke WhatsApp Anda ({memberCard.telepon_customer}).
              </div>
            )}
          </div>
        )}

        {/* Rating + Instant Member Enrollment Card */}
        <div className="rounded-3xl bg-white text-slate-900 p-6 shadow-2xl space-y-4">
          {submitted ? (
            <div className="text-center space-y-3 py-2">
              <div className="h-14 w-14 rounded-full bg-emerald-100 text-emerald-600 flex items-center justify-center mx-auto">
                <CheckCircle2 className="h-8 w-8" />
              </div>
              <h2 className="text-lg font-extrabold text-slate-900">Terima Kasih Atas Penilaian Anda!</h2>
              <div className="flex items-center justify-center gap-1">
                {[1, 2, 3, 4, 5].map((s) => (
                  <Star
                    key={s}
                    className={`h-6 w-6 ${s <= rating ? 'fill-amber-400 text-amber-400' : 'text-slate-200'}`}
                  />
                ))}
              </div>
              {comment && <p className="text-xs text-slate-500 italic">"{comment}"</p>}
              {!memberCard && (
                <p className="text-[11px] text-emerald-700 bg-emerald-50 border border-emerald-200 rounded-xl px-3 py-2">
                  Belum mengklaim member? Klik <strong>Ubah penilaian / Klaim Member</strong> di bawah lalu isi Nama &amp;
                  No. WhatsApp Anda.
                </p>
              )}
              <button
                type="button"
                onClick={() => setSubmitted(false)}
                className="text-xs font-bold text-emerald-700 hover:underline"
              >
                {memberCard ? 'Ubah penilaian' : 'Ubah penilaian / Klaim Member'}
              </button>
            </div>
          ) : (
            <form onSubmit={handleSubmit} className="space-y-4">
              <div className="text-center space-y-1">
                <span className="inline-flex items-center gap-1 rounded-full bg-emerald-50 text-emerald-700 border border-emerald-200 px-2.5 py-0.5 text-[10px] font-bold">
                  <Sparkles className="h-3 w-3" /> Penilaian Layanan &amp; Loyalty
                </span>
                <h2 className="text-base font-extrabold text-slate-900">Bagaimana Pengalaman Belanja Anda?</h2>
                <p className="text-xs text-slate-500">
                  Berikan rating &amp; isi No. WhatsApp untuk tercatat otomatis sebagai Member sesuai besaran belanja Anda.
                </p>
              </div>

              <div className="flex flex-col items-center gap-2 py-1">
                <div className="flex items-center gap-2">
                  {[1, 2, 3, 4, 5].map((star) => (
                    <button
                      key={star}
                      type="button"
                      onMouseEnter={() => setHoverRating(star)}
                      onMouseLeave={() => setHoverRating(0)}
                      onClick={() => setRating(star)}
                      className="p-1 transition-transform hover:scale-110 focus:outline-none"
                    >
                      <Star
                        className={`h-9 w-9 transition-colors ${
                          star <= activeStars ? 'fill-amber-400 text-amber-400' : 'text-slate-300'
                        }`}
                      />
                    </button>
                  ))}
                </div>
                <span className="text-xs font-bold text-amber-600">{RATING_LABELS[activeStars]}</span>
              </div>

              {/* Instant Member Claim Block */}
              <div className="rounded-2xl bg-emerald-50/70 border border-emerald-200/80 p-3.5 space-y-3">
                <div className="flex items-start gap-2">
                  <div className="h-7 w-7 rounded-lg bg-emerald-600 text-white flex items-center justify-center shrink-0 mt-0.5">
                    <Gift className="h-4 w-4" />
                  </div>
                  <div>
                    <div className="text-xs font-extrabold text-emerald-950">
                      Aktifkan Member &amp; Poin Otomatis (Gratis)
                    </div>
                    <p className="text-[11px] text-emerald-800/80 leading-snug">
                      Isi Nama &amp; Nomor WA untuk naik tier otomatis (Basic → Silver → Gold → Platinum) sesuai total
                      belanja Anda.
                    </p>
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  <div>
                    <label className="text-[11px] font-bold text-slate-700 flex items-center gap-1">
                      <User className="h-3 w-3 text-emerald-700" /> Nama Lengkap
                    </label>
                    <input
                      type="text"
                      maxLength={75}
                      value={customerName}
                      onChange={(e) => setCustomerName(e.target.value)}
                      placeholder="Nama Anda"
                      className="mt-1 w-full rounded-xl border border-emerald-300/80 bg-white px-3 py-2 text-xs focus:border-emerald-600 focus:outline-none"
                    />
                  </div>
                  <div>
                    <label className="text-[11px] font-bold text-slate-700 flex items-center gap-1">
                      <Phone className="h-3 w-3 text-emerald-700" /> Nomor WhatsApp
                    </label>
                    <input
                      type="tel"
                      maxLength={20}
                      value={customerPhone}
                      onChange={(e) => setCustomerPhone(e.target.value)}
                      placeholder="0812xxxxxxxx"
                      className="mt-1 w-full rounded-xl border border-emerald-300/80 bg-white px-3 py-2 text-xs font-mono focus:border-emerald-600 focus:outline-none"
                    />
                  </div>
                </div>
              </div>

              <div>
                <label className="text-xs font-semibold text-slate-600">Komentar / Saran (Opsional)</label>
                <textarea
                  rows={2}
                  maxLength={500}
                  value={comment}
                  onChange={(e) => setComment(e.target.value)}
                  placeholder="Pelayanan ramah, antrian cepat, produk lengkap..."
                  className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 text-xs focus:border-emerald-600 focus:outline-none"
                />
              </div>

              {error && (
                <div className="rounded-xl bg-rose-50 border border-rose-200 px-3 py-2 text-xs font-semibold text-rose-700">
                  {error}
                </div>
              )}

              <button
                type="submit"
                disabled={submitting}
                className="w-full inline-flex items-center justify-center gap-2 rounded-xl bg-emerald-700 hover:bg-emerald-800 disabled:opacity-50 text-white py-3 text-sm font-bold shadow-md transition"
              >
                <Send className="h-4 w-4" />
                {submitting
                  ? 'Menyimpan...'
                  : customerPhone.trim()
                    ? 'Kirim Rating & Klaim Member'
                    : 'Kirim Penilaian'}
              </button>
            </form>
          )}
        </div>

        {/* Digital E-Receipt Card */}
        {kodePenjualan && (
          <div className="rounded-3xl bg-white/95 text-slate-900 p-5 shadow-2xl space-y-3 text-xs">
            <div className="flex items-center justify-between border-b border-dashed border-slate-300 pb-3">
              <div className="flex items-center gap-2 font-extrabold text-sm text-emerald-800">
                <Receipt className="h-4 w-4" /> Struk Digital (E-Receipt)
              </div>
              <span className="font-mono text-[11px] font-bold text-slate-500">{kodePenjualan}</span>
            </div>

            {loading ? (
              <div className="py-6 text-center text-slate-400">Memuat rincian struk...</div>
            ) : !receipt ? (
              <div className="py-4 text-center text-slate-500">
                Rincian struk untuk faktur <span className="font-mono font-bold">{kodePenjualan}</span> tidak ditemukan.
              </div>
            ) : (
              <>
                <div className="text-[11px] text-slate-500 flex justify-between">
                  <span>Tanggal Transaksi</span>
                  <span className="font-semibold text-slate-700">{receipt.tanggal}</span>
                </div>

                <div className="divide-y divide-slate-100 border-y border-dashed border-slate-300 py-2 space-y-1.5 tabular-nums">
                  {receipt.items.map((item, idx) => (
                    <div key={`${item.kode_produk}-${idx}`} className="pt-1.5 first:pt-0 flex justify-between gap-3">
                      <div className="min-w-0">
                        <div className="font-semibold text-slate-800">{item.nama_produk}</div>
                        <div className="text-[11px] text-slate-500">
                          {item.qty} x {formatCurrency(item.harga)}
                          {item.diskon_persen > 0 && (
                            <span className="text-emerald-600 ml-1">(-{item.diskon_persen}%)</span>
                          )}
                        </div>
                      </div>
                      <div className="font-bold text-slate-900 shrink-0">{formatCurrency(item.total)}</div>
                    </div>
                  ))}
                </div>

                <div className="space-y-1 tabular-nums">
                  <div className="flex justify-between text-slate-500">
                    <span>Subtotal</span>
                    <span>{formatCurrency(receipt.subtotal)}</span>
                  </div>
                  {receipt.diskon > 0 && (
                    <div className="flex justify-between text-emerald-600 font-semibold">
                      <span>Diskon</span>
                      <span>-{formatCurrency(receipt.diskon)}</span>
                    </div>
                  )}
                  <div className="flex justify-between text-sm font-extrabold text-slate-900 pt-1">
                    <span>Total Bayar</span>
                    <span>{formatCurrency(receipt.grand_total)}</span>
                  </div>
                  <div className="flex justify-between text-slate-500 text-[11px]">
                    <span>Dibayar / Kembalian</span>
                    <span>
                      {formatCurrency(receipt.uang)} / {formatCurrency(receipt.kembalian)}
                    </span>
                  </div>
                </div>

                {receipt.receipt_footer && (
                  <div className="pt-2 border-t border-dashed border-slate-300 text-center text-[11px] text-slate-500">
                    {receipt.receipt_footer}
                  </div>
                )}
              </>
            )}
          </div>
        )}

        {/* Wisata Quran Cross-Promotion Banner */}
        <div className="rounded-3xl border border-amber-300/30 bg-gradient-to-r from-emerald-900/90 to-teal-900/80 p-5 shadow-xl space-y-3">
          <div className="flex items-start gap-3">
            <div className="h-10 w-10 rounded-2xl bg-amber-400/20 border border-amber-300/40 text-amber-300 flex items-center justify-center shrink-0">
              <Award className="h-5 w-5" />
            </div>
            <div className="space-y-1">
              <h3 className="text-sm font-extrabold text-white">Kunjungi Wisata Edukasi Percetakan Al-Qur&apos;an</h3>
              <p className="text-xs text-emerald-100/85 leading-relaxed">
                Ajak sekolah, pesantren, majelis taklim, atau instansi Anda menyaksikan langsung proses pencetakan mushaf
                Al-Qur&apos;an dan nikmati promo galeri eksklusif.
              </p>
            </div>
          </div>
          <Link
            to="/wisata-quran"
            className="w-full inline-flex items-center justify-center gap-2 rounded-xl bg-amber-400 hover:bg-amber-300 text-slate-950 py-2.5 px-4 text-xs font-extrabold shadow transition"
          >
            Lihat Jadwal &amp; Reservasi Wisata Quran
            <ArrowRight className="h-3.5 w-3.5" />
          </Link>
        </div>
      </main>
    </div>
  );
}
