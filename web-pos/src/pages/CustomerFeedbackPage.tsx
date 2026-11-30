import { useEffect, useState, type FormEvent } from 'react';
import { useParams, useSearchParams } from 'react-router-dom';
import { CheckCircle2, Receipt, Send, Star, Store } from 'lucide-react';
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
  existing_feedback?: {
    rating: number;
    comment: string;
    created_at: string;
  };
}

const RATING_LABELS: Record<number, string> = {
  1: 'Sangat Kurang',
  2: 'Kurang Memuaskan',
  3: 'Cukup Baik',
  4: 'Memuaskan',
  5: 'Sangat Memuaskan!',
};

/**
 * Public Mobile E-Receipt & Customer Satisfaction Rating Page (/rate/:kodePenjualan).
 * Opened by scanning the QR code on the Customer Display Thank You screen.
 */
export function CustomerFeedbackPage() {
  const { kodePenjualan = '' } = useParams();
  const [searchParams] = useSearchParams();
  const terminalId = searchParams.get('terminal') ?? '';

  const [receipt, setReceipt] = useState<PublicReceiptData | null>(null);
  const [loading, setLoading] = useState(true);
  const [rating, setRating] = useState<number>(5);
  const [hoverRating, setHoverRating] = useState<number>(0);
  const [comment, setComment] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [submitted, setSubmitted] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    const load = async () => {
      if (!kodePenjualan) {
        setLoading(false);
        return;
      }
      try {
        const res = await fetch(`/api/v1/pos/cfd-receipt/${encodeURIComponent(kodePenjualan)}`);
        if (res.ok && active) {
          const json = await res.json();
          const data = (json.data ?? json) as PublicReceiptData;
          setReceipt(data);
          if (data.existing_feedback) {
            setRating(data.existing_feedback.rating);
            setComment(data.existing_feedback.comment || '');
            setSubmitted(true);
          }
        }
      } catch {
        // Still allow rating submission even if receipt details unavailable
      } finally {
        if (active) setLoading(false);
      }
    };
    void load();
    return () => {
      active = false;
    };
  }, [kodePenjualan]);

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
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
        }),
      });
      if (!res.ok) {
        const errJson = await res.json().catch(() => ({}));
        throw new Error(errJson?.error?.message || 'Gagal mengirim penilaian.');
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

  return (
    <div className="min-h-screen bg-gradient-to-b from-slate-950 via-indigo-950 to-slate-950 text-white py-6 px-4 flex justify-center">
      <div className="w-full max-w-md space-y-5">
        {/* Store Header */}
        <div className="text-center space-y-2 pt-2">
          {logoSrc ? (
            <div className="inline-flex rounded-2xl bg-white px-4 py-2.5 shadow-lg">
              <img src={logoSrc} alt={receipt?.store_name} className="max-h-10 max-w-[160px] object-contain" />
            </div>
          ) : (
            <div className="h-12 w-12 rounded-2xl bg-indigo-600 flex items-center justify-center mx-auto shadow-lg">
              <Store className="h-6 w-6 text-white" />
            </div>
          )}
          <h1 className="text-xl font-extrabold tracking-tight">{receipt?.store_name || 'SYAAMIL STORE'}</h1>
          {receipt?.store_address && <p className="text-xs text-slate-300">{receipt.store_address}</p>}
        </div>

        {/* Rating Card */}
        <div className="rounded-3xl bg-white text-slate-900 p-6 shadow-2xl space-y-4">
          {submitted ? (
            <div className="text-center space-y-3 py-2">
              <div className="h-14 w-14 rounded-full bg-emerald-100 text-emerald-600 flex items-center justify-center mx-auto">
                <CheckCircle2 className="h-8 w-8" />
              </div>
              <h2 className="text-lg font-extrabold">Terima Kasih Atas Penilaian Anda!</h2>
              <div className="flex items-center justify-center gap-1">
                {[1, 2, 3, 4, 5].map((s) => (
                  <Star
                    key={s}
                    className={`h-6 w-6 ${s <= rating ? 'fill-amber-400 text-amber-400' : 'text-slate-200'}`}
                  />
                ))}
              </div>
              {comment && <p className="text-xs text-slate-500 italic">"{comment}"</p>}
              <button
                type="button"
                onClick={() => setSubmitted(false)}
                className="text-xs font-semibold text-indigo-600 hover:underline"
              >
                Ubah penilaian
              </button>
            </div>
          ) : (
            <form onSubmit={handleSubmit} className="space-y-4">
              <div className="text-center space-y-1">
                <h2 className="text-base font-extrabold">Bagaimana Pengalaman Belanja Anda?</h2>
                <p className="text-xs text-slate-500">Masukan Anda membantu kami melayani lebih baik.</p>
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

              <div>
                <label className="text-xs font-semibold text-slate-600">Komentar / Saran (Opsional)</label>
                <textarea
                  rows={3}
                  maxLength={500}
                  value={comment}
                  onChange={(e) => setComment(e.target.value)}
                  placeholder="Pelayanan ramah, antrian cepat, produk lengkap..."
                  className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 text-xs focus:border-indigo-500 focus:outline-none"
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
                className="w-full inline-flex items-center justify-center gap-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 disabled:opacity-50 text-white py-3 text-sm font-bold shadow"
              >
                <Send className="h-4 w-4" />
                {submitting ? 'Mengirim...' : 'Kirim Penilaian'}
              </button>
            </form>
          )}
        </div>

        {/* Digital E-Receipt Card */}
        <div className="rounded-3xl bg-white/95 text-slate-900 p-5 shadow-2xl space-y-3 text-xs">
          <div className="flex items-center justify-between border-b border-dashed border-slate-300 pb-3">
            <div className="flex items-center gap-2 font-extrabold text-sm text-indigo-700">
              <Receipt className="h-4 w-4" /> Struk Digital (E-Receipt)
            </div>
            <span className="font-mono text-[11px] font-bold text-slate-500">{kodePenjualan || '-'}</span>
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
                        {item.qty} × {formatCurrency(item.harga)}
                        {item.diskon_persen > 0 && <span className="text-emerald-600 ml-1">(-{item.diskon_persen}%)</span>}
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
      </div>
    </div>
  );
}
