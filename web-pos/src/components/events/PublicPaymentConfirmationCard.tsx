import { AppDateInput } from '../ui/AppDateInput';
import { getAppTodayIso } from '../../lib/regional';
import { useEffect, useMemo, useState, type FormEvent } from 'react';
import {
  AlertTriangle,
  Building2,
  Check,
  CheckCircle2,
  Clock,
  Copy,
  CreditCard,
  FileCheck2,
  PackageCheck,
  PauseCircle,
  Upload,
  Wallet,
  XCircle,
} from 'lucide-react';
import { APIError } from '../../lib/api';
import {
  publicWisataQuranApi,
  resolvePublicMediaUrl,
  type PublicBookingStatusResult,
} from '../../lib/backoffice/eventCalendarApi';
import { formatCurrency } from '../../lib/format';

interface PublicPaymentConfirmationCardProps {
  booking: PublicBookingStatusResult;
  onUpdated: () => void;
}

function formatCountdown(ms: number): string {
  if (ms <= 0) return '00j 00m 00d';
  const totalSec = Math.floor(ms / 1000);
  const h = Math.floor(totalSec / 3600);
  const m = Math.floor((totalSec % 3600) / 60);
  const s = totalSec % 60;
  return `${String(h).padStart(2, '0')}j ${String(m).padStart(2, '0')}m ${String(s).padStart(2, '0')}d`;
}

function todayWIB(): string {
  try {
    return new Intl.DateTimeFormat('en-CA', {
      timeZone: 'Asia/Jakarta',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    }).format(new Date());
  } catch {
    return getAppTodayIso();
  }
}

export function PublicPaymentConfirmationCard({ booking, onUpdated }: PublicPaymentConfirmationCardProps) {
  const estTotal = booking.estimated_package_total || 0;
  const paidAmt = booking.paid_amount || 0;
  const remainingAmt = Math.max(0, estTotal - paidAmt);

  const isWaitingPayment = booking.approval_status === 'WAITING_PAYMENT';
  const isPaymentSubmitted = booking.approval_status === 'PAYMENT_SUBMITTED';
  const isApprovedDP = booking.approval_status === 'APPROVED' && booking.payment_status === 'DP_PAID' && remainingAmt > 0;
  const isApprovedUnpaid =
    booking.approval_status === 'APPROVED' &&
    booking.payment_status !== 'PAID' &&
    booking.payment_status !== 'DP_PAID' &&
    remainingAmt > 0;
  const isPaidFull = booking.payment_status === 'PAID' || (estTotal > 0 && paidAmt >= estTotal);
  const canSubmitPayment = isWaitingPayment || isPaymentSubmitted || isApprovedDP || isApprovedUnpaid;

  const [nowMs, setNowMs] = useState(() => Date.now());
  const [formOpen, setFormOpen] = useState(false);
  const [copiedAcc, setCopiedAcc] = useState<string | null>(null);

  const defaultType: 'FULL' | 'DP' | 'SETTLEMENT' = isApprovedDP ? 'SETTLEMENT' : 'FULL';
  const [paymentType, setPaymentType] = useState<'FULL' | 'DP' | 'SETTLEMENT'>(defaultType);
  const [amount, setAmount] = useState<string>(String(remainingAmt > 0 ? remainingAmt : estTotal));
  const [selectedBankId, setSelectedBankId] = useState<string>(
    booking.bank_accounts?.[0]?.bank_id ? String(booking.bank_accounts[0].bank_id) : '',
  );
  const [senderBank, setSenderBank] = useState('');
  const [senderName, setSenderName] = useState(booking.visitor_contact_name || '');
  const [transferDate, setTransferDate] = useState(todayWIB);
  const [referenceNo, setReferenceNo] = useState('');
  const [payerNotes, setPayerNotes] = useState('');
  const [proofFile, setProofFile] = useState<File | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);

  useEffect(() => {
    if (!booking.payment_deadline_at || booking.payment_timer_paused) return;
    const id = window.setInterval(() => setNowMs(Date.now()), 1000);
    return () => window.clearInterval(id);
  }, [booking.payment_deadline_at, booking.payment_timer_paused]);

  useEffect(() => {
    if (paymentType === 'FULL') {
      setAmount(String(estTotal > 0 ? estTotal : ''));
    } else if (paymentType === 'SETTLEMENT') {
      setAmount(String(remainingAmt > 0 ? remainingAmt : ''));
    } else if (paymentType === 'DP') {
      const suggested = Math.round((estTotal * 0.3) / 1000) * 1000;
      setAmount(String(suggested > 0 ? suggested : ''));
    }
  }, [paymentType, estTotal, remainingAmt]);

  const deadlineMs = useMemo(() => {
    if (!booking.payment_deadline_at) return null;
    const t = new Date(booking.payment_deadline_at).getTime();
    return Number.isNaN(t) ? null : t;
  }, [booking.payment_deadline_at]);

  const remainingMs = deadlineMs !== null ? Math.max(0, deadlineMs - nowMs) : null;
  const confirmations = booking.payment_confirmations ?? [];
  const hasPendingConf = confirmations.some((c) => c.verification_status === 'PENDING_FINANCE');
  const latestRejected = confirmations.find((c) => c.verification_status === 'REJECTED');

  if (estTotal <= 0 && confirmations.length === 0) {
    return null;
  }

  const handleCopyAcc = async (acc: string) => {
    try {
      await navigator.clipboard.writeText(acc);
      setCopiedAcc(acc);
      window.setTimeout(() => setCopiedAcc(null), 2000);
    } catch {
      // ignore
    }
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    setSuccessMsg(null);
    const numAmt = Number(amount);
    if (!Number.isFinite(numAmt) || numAmt <= 0) {
      setError('Nominal transfer harus lebih dari Rp 0.');
      return;
    }
    if (!senderName.trim()) {
      setError('Nama pemilik rekening pengirim wajib diisi.');
      return;
    }
    setSubmitting(true);
    try {
      let proofUrl = '';
      if (proofFile) {
        const uploaded = await publicWisataQuranApi.uploadPaymentProof(booking.booking_code, proofFile);
        proofUrl = uploaded.proof_url;
      }
      const pickedBank = (booking.bank_accounts ?? []).find((b) => String(b.bank_id) === selectedBankId);
      await publicWisataQuranApi.submitPaymentConfirmation(booking.booking_code, {
        payment_type: paymentType,
        payment_channel: 'BANK_TRANSFER',
        amount: numAmt,
        destination_bank_id: pickedBank ? pickedBank.bank_id : null,
        destination_bank: pickedBank ? `${pickedBank.bank_name} a.n. ${pickedBank.bank_account_name}` : undefined,
        destination_account: pickedBank?.bank_account_number,
        sender_bank: senderBank.trim(),
        sender_name: senderName.trim(),
        transfer_date: transferDate,
        reference_no: referenceNo.trim(),
        proof_file_url: proofUrl,
        payer_notes: payerNotes.trim(),
      });
      setSuccessMsg(
        'Konfirmasi pembayaran berhasil dikirim! Timer auto-batal 24 jam dijeda sementara hingga Tim Keuangan selesai memverifikasi mutasi Anda.',
      );
      setFormOpen(false);
      setProofFile(null);
      setReferenceNo('');
      setPayerNotes('');
      onUpdated();
    } catch (err) {
      setError(err instanceof APIError ? err.message : 'Gagal mengirim konfirmasi pembayaran.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="rounded-2xl border-2 border-indigo-200 bg-white p-5 sm:p-6 shadow-sm space-y-4">
      <div className="flex flex-wrap items-start justify-between gap-3 border-b border-slate-100 pb-3">
        <div className="flex items-start gap-2.5">
          <div className="p-2 rounded-xl bg-indigo-600 text-white shrink-0">
            <Wallet className="h-5 w-5" />
          </div>
          <div>
            <h2 className="font-extrabold text-sm sm:text-base text-slate-900">
              Pembayaran Paket &amp; Konfirmasi Transfer
            </h2>
            <p className="text-[11px] text-slate-600 mt-0.5">
              Pembayaran via transfer bank dapat dilakukan secara <strong>Bayar Penuh</strong> atau{' '}
              <strong>Down Payment (DP)</strong>.
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          {booking.stock_reservation_status && booking.stock_reservation_status !== 'NONE' && (
            <span
              className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[11px] font-bold border ${
                booking.stock_reservation_status === 'HARD_BOOKED' || booking.stock_reservation_status === 'FULFILLED'
                  ? 'bg-emerald-50 text-emerald-800 border-emerald-200'
                  : booking.stock_reservation_status === 'SOFT_HOLD'
                    ? 'bg-amber-50 text-amber-800 border-amber-200'
                    : 'bg-slate-100 text-slate-600 border-slate-200'
              }`}
            >
              <PackageCheck className="h-3.5 w-3.5" />
              {booking.stock_reservation_status === 'SOFT_HOLD'
                ? 'Stok Di-Booking 24 Jam'
                : booking.stock_reservation_status === 'HARD_BOOKED'
                  ? 'Stok Paket Terkunci'
                  : booking.stock_reservation_status === 'FULFILLED'
                    ? 'Paket Diserahkan'
                    : 'Stok Dilepas'}
            </span>
          )}
          <span
            className={`px-2.5 py-1 rounded-full text-[11px] font-extrabold border ${
              isPaidFull
                ? 'bg-emerald-100 text-emerald-800 border-emerald-300'
                : booking.payment_status === 'DP_PAID'
                  ? 'bg-sky-100 text-sky-800 border-sky-300'
                  : hasPendingConf || isPaymentSubmitted
                    ? 'bg-indigo-100 text-indigo-800 border-indigo-300'
                    : 'bg-amber-100 text-amber-800 border-amber-300'
            }`}
          >
            {isPaidFull
              ? 'LUNAS'
              : booking.payment_status === 'DP_PAID'
                ? 'DP TERVERIFIKASI'
                : hasPendingConf || isPaymentSubmitted
                  ? 'MENUNGGU CEK KEUANGAN'
                  : 'BELUM BAYAR'}
          </span>
        </div>
      </div>

      {/* Ringkasan Tagihan */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 text-xs">
        <div className="rounded-xl bg-slate-50 border border-slate-200/80 p-3">
          <div className="text-[11px] text-slate-500">Total Tagihan Paket</div>
          <div className="text-base font-black text-slate-900 mt-0.5">{formatCurrency(estTotal)}</div>
          <div className="text-[10px] text-slate-500">
            {booking.visitor_count} pax × {formatCurrency(booking.package_price_per_pax || 0)}
          </div>
        </div>
        <div className="rounded-xl bg-emerald-50/70 border border-emerald-200 p-3">
          <div className="text-[11px] text-emerald-700">Sudah Diverifikasi Keuangan</div>
          <div className="text-base font-black text-emerald-800 mt-0.5">{formatCurrency(paidAmt)}</div>
          <div className="text-[10px] text-emerald-700">
            {paidAmt > 0 ? 'Tercatat di sub-ledger keuangan' : 'Belum ada mutasi terverifikasi'}
          </div>
        </div>
        <div className="rounded-xl bg-indigo-50/70 border border-indigo-200 p-3">
          <div className="text-[11px] text-indigo-700">Sisa Tagihan</div>
          <div className="text-base font-black text-indigo-900 mt-0.5">{formatCurrency(remainingAmt)}</div>
          <div className="text-[10px] text-indigo-700">
            {remainingAmt === 0 ? 'Tidak ada sisa tagihan' : 'Bisa bayar penuh atau DP terlebih dulu'}
          </div>
        </div>
      </div>

      {/* Status Timer 24 Jam (Running vs Paused) */}
      {isWaitingPayment && !booking.payment_timer_paused && remainingMs !== null && (
        <div
          className={`rounded-xl border px-4 py-3 flex flex-wrap items-center justify-between gap-3 ${
            remainingMs < 6 * 3600 * 1000
              ? 'bg-rose-50 border-rose-300 text-rose-900'
              : 'bg-amber-50 border-amber-300 text-amber-950'
          }`}
        >
          <div className="flex items-start gap-2.5 text-xs">
            <Clock className="h-4 w-4 mt-0.5 shrink-0" />
            <div>
              <div className="font-extrabold">Status Masih Booking — Batas Konfirmasi Pembayaran 24 Jam</div>
              <p className="text-[11px] opacity-90 mt-0.5">
                Reservasi dan booking stok akan <strong>otomatis batal</strong> jika melewati batas 24 jam tanpa
                konfirmasi pembayaran. Timer akan <strong>dijeda otomatis</strong> begitu Anda mengirim bukti transfer.
              </p>
            </div>
          </div>
          <div className="font-mono text-sm sm:text-base font-black px-3 py-1.5 rounded-xl bg-white border border-current/20 shadow-2xs shrink-0">
            {formatCountdown(remainingMs)}
          </div>
        </div>
      )}

      {(isPaymentSubmitted || booking.payment_timer_paused) && (
        <div className="rounded-xl border border-indigo-300 bg-indigo-50 px-4 py-3 flex items-start gap-2.5 text-xs text-indigo-950">
          <PauseCircle className="h-5 w-5 text-indigo-600 shrink-0 mt-0.5" />
          <div>
            <div className="font-extrabold">Timer Auto-Batal 24 Jam Dijeda (Menunggu Pemeriksaan Keuangan)</div>
            <p className="text-[11px] text-indigo-900/90 mt-0.5">
              Bukti transfer Anda telah diterima. Status reservasi masih <strong>booking aman</strong> dan tidak akan
              dibatalkan otomatis selama Tim Keuangan memeriksa mutasi rekening.
            </p>
          </div>
        </div>
      )}

      {latestRejected && isWaitingPayment && (
        <div className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 flex items-start gap-2.5 text-xs text-rose-900">
          <AlertTriangle className="h-4 w-4 text-rose-600 shrink-0 mt-0.5" />
          <div>
            <div className="font-extrabold">Konfirmasi Pembayaran Sebelumnya Ditolak Keuangan</div>
            <p className="text-[11px] mt-0.5">
              Alasan: <strong>{latestRejected.rejection_reason}</strong>. Silakan unggah ulang bukti transfer yang valid
              sebelum batas 24 jam berakhir.
            </p>
          </div>
        </div>
      )}

      {/* Rekening Tujuan Transfer */}
      {canSubmitPayment && (booking.bank_accounts?.length ?? 0) > 0 && (
        <div className="rounded-xl bg-slate-50 border border-slate-200 p-3.5 space-y-2">
          <div className="text-[11px] font-extrabold uppercase tracking-wider text-slate-600 flex items-center gap-1.5">
            <Building2 className="h-3.5 w-3.5 text-indigo-600" /> Rekening Tujuan Transfer Resmi
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
            {(booking.bank_accounts ?? []).map((b) => (
              <div
                key={b.bank_id}
                className="rounded-xl bg-white border border-slate-200 px-3 py-2 flex items-center justify-between gap-2 text-xs"
              >
                <div className="min-w-0">
                  <div className="font-extrabold text-slate-900 truncate">{b.bank_name}</div>
                  <div className="font-mono font-bold text-indigo-700">{b.bank_account_number}</div>
                  <div className="text-[10px] text-slate-500 truncate">a.n. {b.bank_account_name}</div>
                </div>
                <button
                  type="button"
                  onClick={() => void handleCopyAcc(b.bank_account_number)}
                  className="inline-flex items-center gap-1 rounded-lg border border-slate-200 hover:bg-slate-100 px-2 py-1 text-[11px] font-bold text-slate-700 shrink-0"
                >
                  {copiedAcc === b.bank_account_number ? (
                    <>
                      <Check className="h-3 w-3 text-emerald-600" /> Disalin
                    </>
                  ) : (
                    <>
                      <Copy className="h-3 w-3" /> Salin
                    </>
                  )}
                </button>
              </div>
            ))}
          </div>
        </div>
      )}

      {successMsg && (
        <div className="rounded-xl border border-emerald-300 bg-emerald-50 px-4 py-3 text-xs text-emerald-900 flex items-start gap-2">
          <CheckCircle2 className="h-4 w-4 text-emerald-600 shrink-0 mt-0.5" />
          <span>{successMsg}</span>
        </div>
      )}

      {error && (
        <div className="rounded-xl border border-rose-300 bg-rose-50 px-4 py-3 text-xs text-rose-900 flex items-start gap-2">
          <XCircle className="h-4 w-4 text-rose-600 shrink-0 mt-0.5" />
          <span>{error}</span>
        </div>
      )}

      {/* Tombol CTA Utama Konfirmasi Pembayaran */}
      {canSubmitPayment && !formOpen && (
        <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
          <button
            type="button"
            onClick={() => {
              setPaymentType(isApprovedDP ? 'SETTLEMENT' : 'FULL');
              setFormOpen(true);
            }}
            className="inline-flex items-center gap-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white px-5 py-2.5 text-xs sm:text-sm font-extrabold shadow-sm transition"
          >
            <CreditCard className="h-4 w-4" />
            {isApprovedDP
              ? 'Konfirmasi Pelunasan Pembayaran'
              : hasPendingConf
                ? 'Kirim Tambahan / Revisi Bukti Pembayaran'
                : 'Konfirmasi Pembayaran'}
          </button>
          <span className="text-[11px] text-slate-500">
            Format bukti transfer: JPG, PNG, WEBP, atau PDF (maks. 8 MB)
          </span>
        </div>
      )}

      {/* Form Konfirmasi Pembayaran */}
      {formOpen && canSubmitPayment && (
        <form onSubmit={handleSubmit} className="rounded-xl border border-indigo-200 bg-indigo-50/40 p-4 space-y-3.5">
          <div className="flex items-center justify-between">
            <h3 className="text-xs sm:text-sm font-extrabold text-indigo-950">Formulir Konfirmasi Pembayaran Transfer</h3>
            <button
              type="button"
              onClick={() => setFormOpen(false)}
              className="text-xs font-bold text-slate-500 hover:text-slate-800"
            >
              Tutup
            </button>
          </div>

          {/* Pilihan Jenis Bayar: Bayar Penuh vs Down Payment */}
          <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
            {!isApprovedDP && (
              <>
                <button
                  type="button"
                  onClick={() => setPaymentType('FULL')}
                  className={`rounded-xl border px-3 py-2 text-left text-xs transition ${
                    paymentType === 'FULL'
                      ? 'bg-indigo-600 text-white border-indigo-700 shadow-xs'
                      : 'bg-white text-slate-700 border-slate-200 hover:border-indigo-300'
                  }`}
                >
                  <div className="font-extrabold">Bayar Penuh (Lunas)</div>
                  <div className={`text-[10px] ${paymentType === 'FULL' ? 'text-indigo-100' : 'text-slate-500'}`}>
                    {formatCurrency(estTotal)}
                  </div>
                </button>
                <button
                  type="button"
                  onClick={() => setPaymentType('DP')}
                  className={`rounded-xl border px-3 py-2 text-left text-xs transition ${
                    paymentType === 'DP'
                      ? 'bg-indigo-600 text-white border-indigo-700 shadow-xs'
                      : 'bg-white text-slate-700 border-slate-200 hover:border-indigo-300'
                  }`}
                >
                  <div className="font-extrabold">Down Payment (DP)</div>
                  <div className={`text-[10px] ${paymentType === 'DP' ? 'text-indigo-100' : 'text-slate-500'}`}>
                    Uang muka bertahap
                  </div>
                </button>
              </>
            )}
            {isApprovedDP && (
              <button
                type="button"
                onClick={() => setPaymentType('SETTLEMENT')}
                className="rounded-xl border bg-indigo-600 text-white border-indigo-700 px-3 py-2 text-left text-xs col-span-2 sm:col-span-3"
              >
                <div className="font-extrabold">Pelunasan Sisa Tagihan</div>
                <div className="text-[10px] text-indigo-100">Sisa tagihan: {formatCurrency(remainingAmt)}</div>
              </button>
            )}
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
            <label className="block space-y-1">
              <span className="font-bold text-slate-700">Nominal Ditransfer (Rp) *</span>
              <input
                type="number"
                min={1}
                required
                value={amount}
                onChange={(e) => setAmount(e.target.value)}
                className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 font-mono font-bold text-slate-900 focus:border-indigo-500 focus:outline-none"
              />
              {paymentType === 'DP' && estTotal > 0 && (
                <div className="flex items-center gap-1.5 pt-0.5">
                  {[0.3, 0.5].map((pct) => (
                    <button
                      key={pct}
                      type="button"
                      onClick={() => setAmount(String(Math.round((estTotal * pct) / 1000) * 1000))}
                      className="rounded-md bg-white border border-indigo-200 px-2 py-0.5 text-[10px] font-bold text-indigo-700 hover:bg-indigo-100"
                    >
                      DP {Math.round(pct * 100)}%
                    </button>
                  ))}
                </div>
              )}
            </label>

            <label className="block space-y-1">
              <span className="font-bold text-slate-700">Tanggal Transfer *</span>
              <AppDateInput
                required
                value={transferDate}
                onChange={(val) => setTransferDate(val)}
                className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-slate-900 focus:border-indigo-500 focus:outline-none"
              />
            </label>

            {(booking.bank_accounts?.length ?? 0) > 0 && (
              <label className="block space-y-1 sm:col-span-2">
                <span className="font-bold text-slate-700">Rekening Tujuan Transfer</span>
                <select
                  value={selectedBankId}
                  onChange={(e) => setSelectedBankId(e.target.value)}
                  className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-slate-900 focus:border-indigo-500 focus:outline-none"
                >
                  {(booking.bank_accounts ?? []).map((b) => (
                    <option key={b.bank_id} value={String(b.bank_id)}>
                      {b.bank_name} — {b.bank_account_number} (a.n. {b.bank_account_name})
                    </option>
                  ))}
                </select>
              </label>
            )}

            <label className="block space-y-1">
              <span className="font-bold text-slate-700">Nama Pemilik Rekening Pengirim *</span>
              <input
                type="text"
                required
                placeholder="Nama sesuai mutasi / struk transfer"
                value={senderName}
                onChange={(e) => setSenderName(e.target.value)}
                className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-slate-900 focus:border-indigo-500 focus:outline-none"
              />
            </label>

            <label className="block space-y-1">
              <span className="font-bold text-slate-700">Bank Pengirim</span>
              <input
                type="text"
                placeholder="Mis. BSI / BCA / Mandiri / BRI"
                value={senderBank}
                onChange={(e) => setSenderBank(e.target.value)}
                className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-slate-900 focus:border-indigo-500 focus:outline-none"
              />
            </label>

            <label className="block space-y-1">
              <span className="font-bold text-slate-700">Nomor Referensi / Berita Transfer</span>
              <input
                type="text"
                placeholder="Opsional"
                value={referenceNo}
                onChange={(e) => setReferenceNo(e.target.value)}
                className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-slate-900 focus:border-indigo-500 focus:outline-none"
              />
            </label>

            <label className="block space-y-1">
              <span className="font-bold text-slate-700">Unggah Bukti Transfer (JPG/PNG/PDF)</span>
              <div className="flex items-center gap-2">
                <label className="inline-flex items-center gap-1.5 rounded-xl border border-dashed border-indigo-400 bg-white hover:bg-indigo-50 px-3 py-2 text-xs font-bold text-indigo-700 cursor-pointer w-full">
                  <Upload className="h-4 w-4 shrink-0" />
                  <span className="truncate">{proofFile ? proofFile.name : 'Pilih file bukti transfer...'}</span>
                  <input
                    type="file"
                    accept=".jpg,.jpeg,.png,.webp,.pdf"
                    className="hidden"
                    onChange={(e) => setProofFile(e.target.files?.[0] ?? null)}
                  />
                </label>
              </div>
            </label>

            <label className="block space-y-1 sm:col-span-2">
              <span className="font-bold text-slate-700">Catatan Tambahan</span>
              <input
                type="text"
                placeholder="Opsional, mis. DP 30% untuk 50 pax paket mushaf"
                value={payerNotes}
                onChange={(e) => setPayerNotes(e.target.value)}
                className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-slate-900 focus:border-indigo-500 focus:outline-none"
              />
            </label>
          </div>

          <div className="flex flex-wrap items-center justify-end gap-2 pt-1">
            <button
              type="button"
              onClick={() => setFormOpen(false)}
              className="rounded-xl border border-slate-300 bg-white px-4 py-2 text-xs font-bold text-slate-700 hover:bg-slate-50"
            >
              Batal
            </button>
            <button
              type="submit"
              disabled={submitting}
              className="inline-flex items-center gap-1.5 rounded-xl bg-indigo-600 hover:bg-indigo-700 disabled:opacity-60 text-white px-5 py-2 text-xs font-extrabold shadow-xs"
            >
              <FileCheck2 className="h-4 w-4" />
              {submitting ? 'Mengirim Konfirmasi...' : 'Kirim Konfirmasi Pembayaran'}
            </button>
          </div>
        </form>
      )}

      {/* Riwayat Konfirmasi Pembayaran */}
      {confirmations.length > 0 && (
        <div className="space-y-2 pt-2 border-t border-slate-100">
          <div className="text-[11px] font-extrabold uppercase tracking-wider text-slate-500">
            Riwayat Konfirmasi Pembayaran Anda ({confirmations.length})
          </div>
          <div className="space-y-2">
            {confirmations.map((c) => (
              <div
                key={c.confirmation_id}
                className="rounded-xl border border-slate-200 bg-slate-50/70 px-3.5 py-2.5 flex flex-wrap items-center justify-between gap-2 text-xs"
              >
                <div className="space-y-0.5 min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-extrabold text-slate-900">{formatCurrency(c.amount)}</span>
                    <span className="px-2 py-0.5 rounded-md bg-white border border-slate-200 text-[10px] font-bold text-slate-700">
                      {c.payment_type === 'DP' ? 'Down Payment' : c.payment_type === 'SETTLEMENT' ? 'Pelunasan' : 'Bayar Penuh'}
                    </span>
                    <span className="text-[11px] text-slate-500">
                      {c.transfer_date} • {c.sender_name} {c.sender_bank ? `(${c.sender_bank})` : ''}
                    </span>
                  </div>
                  {c.rejection_reason && (
                    <div className="text-[11px] text-rose-700 font-semibold">Alasan ditolak: {c.rejection_reason}</div>
                  )}
                  {c.finance_notes && c.verification_status === 'VERIFIED' && (
                    <div className="text-[11px] text-emerald-700">Catatan Keuangan: {c.finance_notes}</div>
                  )}
                </div>

                <div className="flex items-center gap-2 shrink-0">
                  {c.proof_file_url && (
                    <a
                      href={resolvePublicMediaUrl(c.proof_file_url)}
                      target="_blank"
                      rel="noreferrer"
                      className="text-[11px] font-bold text-indigo-700 hover:underline"
                    >
                      Lihat Bukti
                    </a>
                  )}
                  <span
                    className={`px-2.5 py-0.5 rounded-full text-[10px] font-extrabold border ${
                      c.verification_status === 'VERIFIED'
                        ? 'bg-emerald-100 text-emerald-800 border-emerald-300'
                        : c.verification_status === 'REJECTED'
                          ? 'bg-rose-100 text-rose-800 border-rose-300'
                          : 'bg-amber-100 text-amber-800 border-amber-300'
                    }`}
                  >
                    {c.verification_status === 'VERIFIED'
                      ? 'Terverifikasi'
                      : c.verification_status === 'REJECTED'
                        ? 'Ditolak'
                        : 'Dicek Keuangan'}
                  </span>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
