import { useState } from 'react';
import {
  BellRing,
  Bus,
  CalendarClock,
  Check,
  CheckCircle2,
  Clock,
  Gift,
  Hourglass,
  Lock,
  Mail,
  MapPin,
  MessageCircle,
  Phone,
  Printer,
  ShieldCheck,
  Tag,
  UserCheck,
  Users,
  Wallet,
  X,
  XCircle,
} from 'lucide-react';
import { APIError } from '../../lib/api';
import {
  backofficeApi,
  type EventApprovalDecisionResult,
  type EventCalendarItem,
  type PromotionProgramRow,
} from '../../lib/backofficeApi';
import type { PICRow } from '../../lib/backoffice/picApi';
import { formatCurrency } from '../../lib/format';
import { useDocumentPrintStudio } from '../../hooks/useDocumentPrintStudio';
import { useAuthStore } from '../../store/authStore';
import { useBrandingStore } from '../../store/brandingStore';
import { categoryBadgeStyle } from './EventCalendarGrid';
import { buildEventDocumentPack, buildEventGASecurityMemoDoc } from './eventPrintDocs';
import { formatIndonesianDate } from './PublicWisataQuranCalendar';

interface EventBookingApprovalModalProps {
  event: EventCalendarItem;
  pics: PICRow[];
  promoPrograms?: PromotionProgramRow[];
  onOpenReschedule?: () => void;
  onUpdated: () => void;
  onClose: () => void;
}

export function EventBookingApprovalModal({
  event,
  pics,
  promoPrograms = [],
  onOpenReschedule,
  onUpdated,
  onClose,
}: EventBookingApprovalModalProps) {
  const user = useAuthStore((s) => s.user);
  const branding = useBrandingStore((s) => s.branding);
  const { openPrintStudio, PrintStudioPortal } = useDocumentPrintStudio();

  const [picSalesId, setPicSalesId] = useState<string>(event.event_sls_id ? String(event.event_sls_id) : '');
  const [commPct, setCommPct] = useState<string>(String(event.event_sls_comm_prctg ?? 0));
  const [locationName, setLocationName] = useState<string>(event.location_name || 'Galeri & Percetakan Syaamil Quran');
  const [notes, setNotes] = useState<string>(event.approval_notes || '');
  const [selectedPromoIds, setSelectedPromoIds] = useState<number[]>(event.promotion_ids ?? []);
  const [sendWA, setSendWA] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [decisionResult, setDecisionResult] = useState<EventApprovalDecisionResult | null>(null);
  const [checkedInNow, setCheckedInNow] = useState(Boolean(event.checked_in_at));
  const [paymentStatus, setPaymentStatus] = useState<'UNPAID' | 'DP_PAID' | 'PAID'>(
    (event.payment_status as 'UNPAID' | 'DP_PAID' | 'PAID') || 'UNPAID',
  );
  const [dpAmount, setDpAmount] = useState<string>(String(event.dp_amount ?? 0));
  const [paidAmount, setPaidAmount] = useState<string>(String(event.paid_amount ?? 0));
  const [paymentNotes, setPaymentNotes] = useState<string>(event.payment_notes ?? '');
  const [savingPayment, setSavingPayment] = useState(false);
  const [paymentSavedMsg, setPaymentSavedMsg] = useState<string | null>(null);

  const handleSavePayment = async () => {
    setSavingPayment(true);
    setError(null);
    setPaymentSavedMsg(null);
    try {
      await backofficeApi.updateEventPayment(event.event_id, {
        payment_status: paymentStatus,
        dp_amount: Number(dpAmount) || 0,
        paid_amount: Number(paidAmount) || 0,
        payment_notes: paymentNotes.trim(),
      });
      setPaymentSavedMsg('Status pembayaran paket tersimpan.');
      onUpdated();
    } catch (err) {
      setError(err instanceof APIError ? err.message : 'Gagal memperbarui status pembayaran DP/Lunas.');
    } finally {
      setSavingPayment(false);
    }
  };

  const buildPrintablePayload = () => {
    const pickedPic = pics.find((p) => String(p.sales_id) === picSalesId);
    return {
      ...event,
      location_name: locationName.trim() || event.location_name,
      pic_name: pickedPic?.nama_pic || event.pic_name,
      approval_notes: notes.trim() || event.approval_notes,
      promotion_ids: selectedPromoIds,
    };
  };

  const handlePrintGASecurityMemo = () => {
    const doc = buildEventGASecurityMemoDoc(buildPrintablePayload(), {
      branding,
      actorName: user?.user_name || 'SPV Acara',
    });
    openPrintStudio(doc, { defaultPaper: 'A4_PORTRAIT' });
  };

  const handlePrintFullPack = () => {
    const docs = buildEventDocumentPack(buildPrintablePayload(), {
      promoPrograms,
      branding,
      actorName: user?.user_name || 'SPV Acara',
    });
    openPrintStudio(docs, { defaultPaper: 'A4_PORTRAIT' });
  };

  const togglePromoId = (pid: number) => {
    setSelectedPromoIds((prev) => (prev.includes(pid) ? prev.filter((id) => id !== pid) : [...prev, pid]));
  };

  const catBadge = categoryBadgeStyle(event.event_category);
  const isPending = event.approval_status === 'PENDING_CONFIRMATION';
  const isWaitingPayment = event.approval_status === 'WAITING_PAYMENT';
  const isPaymentSubmitted = event.approval_status === 'PAYMENT_SUBMITTED';
  const isApproved = event.approval_status === 'APPROVED' && event.is_active;
  const requiresPaymentOnApprove = (event.estimated_package_total || 0) > 0 && (event.paid_amount || 0) <= 0;

  const handleCheckIn = async () => {
    setBusy(true);
    setError(null);
    try {
      await backofficeApi.checkInEvent(event.event_id);
      setCheckedInNow(true);
      onUpdated();
    } catch (err) {
      setError(err instanceof APIError ? err.message : 'Gagal menandai check-in rombongan.');
    } finally {
      setBusy(false);
    }
  };

  const handleReminderWA = async () => {
    setBusy(true);
    setError(null);
    try {
      const res = await backofficeApi.sendReminderWA(event.event_id);
      setDecisionResult(res);
      if (res.wa_url) {
        window.open(res.wa_url, '_blank', 'noopener,noreferrer');
      }
    } catch (err) {
      setError(err instanceof APIError ? err.message : 'Gagal menyiapkan pengingat WA H-1.');
    } finally {
      setBusy(false);
    }
  };

  const runDecision = async (action: 'APPROVE' | 'REJECT' | 'CANCEL' | 'ASSIGN_PIC') => {
    if ((action === 'REJECT' || action === 'CANCEL') && !notes.trim()) {
      setError('Mohon isi catatan / alasan penolakan atau pembatalan terlebih dahulu.');
      return;
    }
    setBusy(true);
    setError(null);
    try {
      const res = await backofficeApi.decideEventBooking(event.event_id, {
        action,
        event_sls_id: Number(picSalesId) > 0 ? Number(picSalesId) : null,
        event_sls_comm_prctg: Number(commPct) || 0,
        location_name: locationName.trim(),
        notes: notes.trim(),
        send_whatsapp: sendWA,
        promotion_ids: action === 'APPROVE' || action === 'ASSIGN_PIC' ? selectedPromoIds : undefined,
      });
      setDecisionResult(res);
      onUpdated();
    } catch (err) {
      setError(err instanceof APIError ? err.message : 'Gagal memproses keputusan jadwal event.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <>
    <div className="fixed inset-0 z-50 bg-slate-950/75 backdrop-blur-xs flex items-center justify-center p-4">
      <div className="w-full max-w-2xl rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-2xl overflow-hidden flex flex-col max-h-[92vh]">
        <div className="px-5 py-4 bg-slate-900 text-white flex items-center justify-between gap-2">
          <div>
            <div className="flex items-center gap-2 flex-wrap">
              <span className={`px-2 py-0.5 rounded-full text-[10px] font-extrabold border ${catBadge.cls}`}>
                {catBadge.label}
              </span>
              {isPending ? (
                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-amber-400 text-slate-950 text-[10px] font-extrabold">
                  <Hourglass className="h-3 w-3" /> Sedang Dikonfirmasi
                </span>
              ) : isWaitingPayment ? (
                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-amber-500 text-slate-950 text-[10px] font-extrabold">
                  <Clock className="h-3 w-3" /> Menunggu Pembayaran (Booking 24 Jam)
                </span>
              ) : isPaymentSubmitted ? (
                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-indigo-500 text-white text-[10px] font-extrabold">
                  <Wallet className="h-3 w-3" /> Menunggu Verifikasi Keuangan (Timer Di-Pause)
                </span>
              ) : isApproved ? (
                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-emerald-500 text-white text-[10px] font-extrabold">
                  <Lock className="h-3 w-3" /> Terkunci &amp; Terkonfirmasi
                </span>
              ) : (
                <span className="px-2 py-0.5 rounded-full bg-rose-500 text-white text-[10px] font-extrabold">
                  {event.approval_status}
                </span>
              )}
              {event.stock_reservation_status && event.stock_reservation_status !== 'NONE' && (
                <span className="px-2 py-0.5 rounded-full bg-slate-700 text-emerald-300 text-[10px] font-bold">
                  Stok: {event.stock_reservation_status}
                </span>
              )}
            </div>
            <h2 className="font-extrabold text-base mt-1">{event.nama_event}</h2>
            <p className="text-[11px] text-slate-400 font-mono">
              {event.booking_code || event.kode_event} • Sumber: {event.source_channel}
            </p>
          </div>
          <button type="button" onClick={onClose} className="p-1.5 rounded-lg hover:bg-slate-800">
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="p-5 overflow-y-auto space-y-4 text-xs">
          {/* Detail Rombongan & Jadwal */}
          <div className="rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 p-4 grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <span className="text-[10px] font-bold uppercase text-slate-400 block">Tanggal &amp; Sesi</span>
              <div className="font-bold text-slate-900 dark:text-white flex items-center gap-1.5 mt-0.5">
                <Clock className="h-3.5 w-3.5 text-indigo-500" />
                {formatIndonesianDate(event.event_start_date)}
              </div>
              <div className="text-[11px] text-slate-600 dark:text-slate-300 mt-0.5">
                {event.is_all_day
                  ? 'Sepanjang Hari (All Day)'
                  : `${event.slot_code ? `${event.slot_code} • ` : ''}${event.event_start_time} – ${event.event_end_time} WIB`}
              </div>
            </div>

            <div>
              <span className="text-[10px] font-bold uppercase text-slate-400 block">Lembaga &amp; Penanggungjawab</span>
              <div className="font-bold text-slate-900 dark:text-white mt-0.5">
                {event.visitor_org_name || '-'}
                {event.visitor_origin_city && (
                  <span className="text-slate-500 font-normal"> • {event.visitor_origin_city}</span>
                )}
              </div>
              <div className="text-[11px] text-slate-600 dark:text-slate-300 flex items-center gap-2 mt-0.5 flex-wrap">
                <span>{event.visitor_contact_name || '-'}</span>
                {event.visitor_phone && (
                  <span className="inline-flex items-center gap-1 font-mono font-bold text-emerald-700 dark:text-emerald-400">
                    <Phone className="h-3 w-3" /> {event.visitor_phone}
                  </span>
                )}
              </div>
              {event.visitor_email && (
                <div className="text-[11px] text-slate-500 flex items-center gap-1 mt-0.5">
                  <Mail className="h-3 w-3" /> {event.visitor_email}
                </div>
              )}
              <div className="text-[11px] text-slate-500 flex items-center gap-3 mt-0.5 flex-wrap">
                {event.visitor_count > 0 && (
                  <span className="inline-flex items-center gap-1 font-semibold text-slate-700 dark:text-slate-200">
                    <Users className="h-3 w-3 text-indigo-500" /> {event.visitor_count} peserta
                  </span>
                )}
                {event.vehicle_type && (
                  <span className="inline-flex items-center gap-1">
                    <Bus className="h-3 w-3 text-amber-500" /> {event.vehicle_type} ({event.vehicle_count} unit)
                  </span>
                )}
              </div>
            </div>

            {(event.package_name || (event.referral_sources?.length ?? 0) > 0) && (
              <div className="sm:col-span-2 pt-2 border-t border-slate-200 dark:border-slate-800 grid grid-cols-1 sm:grid-cols-2 gap-2 text-[11px]">
                {event.package_name && (
                  <div>
                    <span className="text-[10px] font-bold uppercase text-slate-400 flex items-center gap-1">
                      <Gift className="h-3 w-3 text-emerald-600" /> Paket Mushaf Dipilih
                    </span>
                    <div className="font-bold text-emerald-700 dark:text-emerald-400 mt-0.5">
                      {event.package_name}
                    </div>
                    {event.estimated_package_total > 0 && (
                      <div className="text-slate-600 dark:text-slate-300 tabular-nums">
                        Estimasi Total: <strong>{formatCurrency(event.estimated_package_total)}</strong> ({event.visitor_count} × {formatCurrency(event.package_price_per_pax)})
                      </div>
                    )}
                  </div>
                )}
                {(event.referral_sources?.length ?? 0) > 0 && (
                  <div>
                    <span className="text-[10px] font-bold uppercase text-slate-400 block">
                      Mengetahui Wisata Quran Dari
                    </span>
                    <div className="flex flex-wrap gap-1 mt-1">
                      {event.referral_sources?.map((ref) => (
                        <span
                          key={ref}
                          className="px-2 py-0.5 rounded-full bg-indigo-50 dark:bg-indigo-950 text-indigo-700 dark:text-indigo-300 text-[10px] font-bold"
                        >
                          {ref}
                        </span>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            )}

            {event.event_desc && (
              <div className="sm:col-span-2 pt-2 border-t border-slate-200 dark:border-slate-800 text-[11px] text-slate-600 dark:text-slate-300">
                <strong>Catatan Pemesan:</strong> {event.event_desc}
              </div>
            )}

            {event.reschedule_request_status === 'REQUESTED' && event.reschedule_requested_date && (
              <div className="sm:col-span-2 rounded-xl border border-amber-300 dark:border-amber-700 bg-amber-50 dark:bg-amber-950/40 p-3 flex flex-wrap items-center justify-between gap-2">
                <div>
                  <div className="font-extrabold text-amber-800 dark:text-amber-200 flex items-center gap-1">
                    <CalendarClock className="w-3.5 h-3.5" /> Pengunjung Mengajukan Reschedule Mandiri
                  </div>
                  <div className="text-[11px] text-amber-900 dark:text-amber-300 mt-0.5">
                    Target baru: <strong>{event.reschedule_requested_date} ({event.reschedule_requested_slot})</strong>
                    {event.reschedule_reason ? ` — "${event.reschedule_reason}"` : ''}
                  </div>
                </div>
                {onOpenReschedule && (
                  <button
                    type="button"
                    onClick={onOpenReschedule}
                    className="rounded-lg bg-amber-600 hover:bg-amber-700 text-white px-3 py-1.5 font-bold"
                  >
                    Proses Reschedule →
                  </button>
                )}
              </div>
            )}

            {(event.reschedule_count ?? 0) > 0 && (
              <div className="sm:col-span-2 text-[11px] text-slate-500 dark:text-slate-400">
                Riwayat Reschedule: <strong>{event.reschedule_count}x</strong> (dari {event.rescheduled_from_date}{' '}
                {event.rescheduled_from_slot})
                {event.reschedule_reason ? ` · Alasan: ${event.reschedule_reason}` : ''}
              </div>
            )}
          </div>

          {/* Pelacakan Pembayaran Paket (DP / Lunas) */}
          <div className="rounded-xl border border-emerald-200 dark:border-emerald-900/60 bg-emerald-50/40 dark:bg-emerald-950/20 p-3.5 space-y-2.5">
            <div className="flex items-center justify-between gap-2 flex-wrap">
              <div className="font-extrabold text-emerald-900 dark:text-emerald-200 flex items-center gap-1.5">
                <Wallet className="h-3.5 w-3.5 text-emerald-600" />
                Status Pembayaran Paket (DP / Lunas)
              </div>
              {event.estimated_package_total > 0 && (
                <span className="text-[11px] font-bold text-slate-600 dark:text-slate-300 tabular-nums">
                  Estimasi Tagihan: {formatCurrency(event.estimated_package_total)}
                </span>
              )}
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-4 gap-2">
              <div>
                <label className="block text-[10px] font-bold uppercase text-slate-500 mb-1">Status</label>
                <select
                  value={paymentStatus}
                  onChange={(e) => {
                    const next = e.target.value as 'UNPAID' | 'DP_PAID' | 'PAID';
                    setPaymentStatus(next);
                    if (next === 'PAID' && Number(paidAmount) === 0 && event.estimated_package_total > 0) {
                      setPaidAmount(String(event.estimated_package_total));
                    }
                  }}
                  className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-2.5 py-1.5 font-bold"
                >
                  <option value="UNPAID">Belum Bayar</option>
                  <option value="DP_PAID">DP Masuk</option>
                  <option value="PAID">Lunas</option>
                </select>
              </div>
              <div>
                <label className="block text-[10px] font-bold uppercase text-slate-500 mb-1">Nominal DP (Rp)</label>
                <input
                  type="number"
                  min={0}
                  value={dpAmount}
                  onChange={(e) => setDpAmount(e.target.value)}
                  className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-2.5 py-1.5 tabular-nums"
                />
              </div>
              <div>
                <label className="block text-[10px] font-bold uppercase text-slate-500 mb-1">Total Dibayar (Rp)</label>
                <input
                  type="number"
                  min={0}
                  value={paidAmount}
                  onChange={(e) => setPaidAmount(e.target.value)}
                  className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-2.5 py-1.5 tabular-nums"
                />
              </div>
              <div className="flex items-end">
                <button
                  type="button"
                  disabled={savingPayment}
                  onClick={() => void handleSavePayment()}
                  className="w-full rounded-lg bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 text-white px-3 py-1.5 font-extrabold"
                >
                  {savingPayment ? 'Menyimpan...' : 'Simpan Bayar'}
                </button>
              </div>
            </div>
            <div className="flex items-center gap-2">
              <input
                value={paymentNotes}
                onChange={(e) => setPaymentNotes(e.target.value)}
                placeholder="Catatan transfer / no. bukti DP / rekening..."
                className="flex-1 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-2.5 py-1.5 text-[11px]"
              />
              {paymentSavedMsg && (
                <span className="text-[11px] font-bold text-emerald-700 dark:text-emerald-300 shrink-0">
                  ✓ {paymentSavedMsg}
                </span>
              )}
            </div>
          </div>

          {error && (
            <div className="rounded-xl bg-rose-50 dark:bg-rose-950/50 border border-rose-200 dark:border-rose-800 px-3.5 py-2.5 font-bold text-rose-700 dark:text-rose-300">
              {error}
            </div>
          )}

          {decisionResult && (
            <div className="rounded-xl border-2 border-emerald-400 dark:border-emerald-700 bg-emerald-50 dark:bg-emerald-950/40 p-4 space-y-2.5">
              <div className="font-extrabold text-sm text-emerald-900 dark:text-emerald-200 flex items-center gap-1.5">
                <CheckCircle2 className="h-4 w-4 text-emerald-600" />
                Keputusan Tersimpan — Status: {decisionResult.event.approval_status}
              </div>
              <p className="text-[11px] text-emerald-800 dark:text-emerald-300">
                <strong>WhatsApp ({decisionResult.wa_status}):</strong> {decisionResult.wa_detail}
              </p>
              {decisionResult.wa_url && (
                <div className="flex flex-wrap gap-2 pt-1">
                  <a
                    href={decisionResult.wa_url}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white px-4 py-2 font-extrabold shadow-sm"
                  >
                    <MessageCircle className="h-4 w-4" />
                    Buka &amp; Kirim Pesan WhatsApp Sekarang
                  </a>
                </div>
              )}
            </div>
          )}

          {/* Form Penugasan PIC & Keputusan SPV Event */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block font-bold text-slate-700 dark:text-slate-300 mb-1">
                PIC Pendamping (t_sales)
              </label>
              <select
                value={picSalesId}
                onChange={(e) => {
                  const val = e.target.value;
                  setPicSalesId(val);
                  const picked = pics.find((p) => String(p.sales_id) === val);
                  if (picked && Number(commPct) === 0 && picked.default_commission_pct) {
                    setCommPct(String(picked.default_commission_pct));
                  }
                }}
                className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2"
              >
                <option value="">-- Pilih PIC Pendamping --</option>
                {pics.map((p) => (
                  <option key={p.sales_id} value={p.sales_id}>
                    {p.nama_pic} ({p.pic_type})
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block font-bold text-slate-700 dark:text-slate-300 mb-1 flex items-center gap-1">
                <MapPin className="h-3.5 w-3.5 text-indigo-500" /> Lokasi / Titik Kumpul
              </label>
              <input
                value={locationName}
                onChange={(e) => setLocationName(e.target.value)}
                placeholder="Galeri & Percetakan Syaamil Quran"
                className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2"
              />
            </div>
          </div>

          {promoPrograms.length > 0 && (
            <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-800/40 p-3 space-y-2">
              <div className="flex items-center justify-between gap-2">
                <span className="font-bold text-slate-700 dark:text-slate-200 flex items-center gap-1.5">
                  <Tag className="h-3.5 w-3.5 text-indigo-500" /> Promo Terikat Event ({selectedPromoIds.length} dipilih)
                </span>
                <span className="text-[10px] text-slate-400">Otomatis aktif di Kasir POS saat event dipilih</span>
              </div>
              <div className="max-h-28 overflow-y-auto flex flex-wrap gap-1.5">
                {promoPrograms.map((p) => {
                  const checked = selectedPromoIds.includes(p.promotion_id);
                  return (
                    <button
                      key={p.promotion_id}
                      type="button"
                      onClick={() => togglePromoId(p.promotion_id)}
                      className={`inline-flex items-center gap-1 rounded-lg px-2.5 py-1 border text-[11px] font-bold transition ${
                        checked
                          ? 'bg-indigo-600 text-white border-indigo-600'
                          : 'bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300 hover:border-indigo-400'
                      }`}
                    >
                      {checked && <Check className="h-3 w-3 shrink-0" />}
                      <span>#{p.promotion_id} {p.promotion_name}</span>
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          <div>
            <label className="block font-bold text-slate-700 dark:text-slate-300 mb-1">
              Catatan Konfirmasi SPV Event / Alasan (dikirim di pesan WA)
            </label>
            <textarea
              rows={2}
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="Contoh: Mohon tiba 15 menit sebelum sesi dimulai di lobi utama..."
              className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2"
            />
          </div>

          <label className="inline-flex items-center gap-2 font-bold text-slate-700 dark:text-slate-200 cursor-pointer">
            <input
              type="checkbox"
              checked={sendWA}
              onChange={(e) => setSendWA(e.target.checked)}
              className="rounded border-slate-300 text-emerald-600"
            />
            Kirim Notifikasi WhatsApp Otomatis (via WA Gateway / Link wa.me) ke {event.visitor_phone || 'Pemesan'}
          </label>
        </div>

        <div className="px-5 py-3.5 bg-slate-50 dark:bg-slate-950 border-t border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-2 text-xs">
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={handlePrintFullPack}
              title="Cetak Paket Lengkap: Hal. 1 Dokumen Atasan + Hal. 2 Surat Permohonan GA & Security"
              className="inline-flex items-center gap-1 rounded-xl bg-slate-900 hover:bg-slate-800 dark:bg-indigo-600 dark:hover:bg-indigo-500 text-white px-3 py-2 font-bold"
            >
              <Printer className="h-3.5 w-3.5" /> Cetak Paket (Atasan + GA)
            </button>
            <button
              type="button"
              onClick={handlePrintGASecurityMemo}
              title="Cetak Surat Permohonan Penyiapan Lokasi, Area Parkir & Keamanan ke General Affairs (GA)"
              className="inline-flex items-center gap-1 rounded-xl border border-amber-300 dark:border-amber-700 bg-amber-50 dark:bg-amber-950/50 text-amber-800 dark:text-amber-200 hover:bg-amber-100 px-3 py-2 font-bold"
            >
              <ShieldCheck className="h-3.5 w-3.5" /> Permohonan GA
            </button>
            <button
              type="button"
              disabled={busy}
              onClick={() => void runDecision('ASSIGN_PIC')}
              className="rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 hover:bg-slate-100 dark:hover:bg-slate-700 px-3 py-2 font-bold"
            >
              Simpan PIC &amp; Promo
            </button>
            {onOpenReschedule && (
              <button
                type="button"
                disabled={busy}
                onClick={onOpenReschedule}
                className="inline-flex items-center gap-1 rounded-xl border border-amber-300 dark:border-amber-700 bg-amber-50 dark:bg-amber-950/40 text-amber-800 dark:text-amber-300 hover:bg-amber-100 px-3 py-2 font-bold"
              >
                <CalendarClock className="h-3.5 w-3.5" /> Reschedule
              </button>
            )}
            {isApproved && event.visitor_phone && (
              <button
                type="button"
                disabled={busy}
                onClick={() => void handleReminderWA()}
                className="inline-flex items-center gap-1 rounded-xl border border-sky-300 dark:border-sky-800 bg-sky-50 dark:bg-sky-950/40 text-sky-800 dark:text-sky-300 hover:bg-sky-100 px-3 py-2 font-bold"
              >
                <BellRing className="h-3.5 w-3.5" /> WA Pengingat H-1
              </button>
            )}
            {isApproved && (
              <button
                type="button"
                disabled={busy || checkedInNow}
                onClick={() => void handleCheckIn()}
                className={`inline-flex items-center gap-1 rounded-xl border px-3 py-2 font-bold ${
                  checkedInNow
                    ? 'border-emerald-300 bg-emerald-100 text-emerald-800 dark:border-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300'
                    : 'border-emerald-300 bg-white dark:bg-slate-800 text-emerald-700 hover:bg-emerald-50'
                }`}
              >
                <UserCheck className="h-3.5 w-3.5" /> {checkedInNow ? 'Sudah Hadir (Check-In)' : 'Tandai Hadir'}
              </button>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {isPending && (
              <button
                type="button"
                disabled={busy}
                onClick={() => void runDecision('REJECT')}
                className="inline-flex items-center gap-1 rounded-xl border border-rose-300 dark:border-rose-800 bg-rose-50 dark:bg-rose-950/40 text-rose-700 dark:text-rose-300 hover:bg-rose-100 px-3.5 py-2 font-bold"
              >
                <XCircle className="h-4 w-4" /> Tolak Jadwal
              </button>
            )}
            {(isApproved || isWaitingPayment || isPaymentSubmitted) && (
              <button
                type="button"
                disabled={busy}
                onClick={() => void runDecision('CANCEL')}
                className="inline-flex items-center gap-1 rounded-xl border border-rose-300 dark:border-rose-800 bg-rose-50 dark:bg-rose-950/40 text-rose-700 dark:text-rose-300 hover:bg-rose-100 px-3.5 py-2 font-bold"
              >
                <XCircle className="h-4 w-4" /> Batalkan &amp; Lepas Stok/Slot
              </button>
            )}
            {!isApproved && !isWaitingPayment && !isPaymentSubmitted && (
              <button
                type="button"
                disabled={busy}
                onClick={() => void runDecision('APPROVE')}
                className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 text-white px-4 py-2 font-extrabold shadow-sm"
              >
                <ShieldCheck className="h-4 w-4" />
                {busy
                  ? 'Memproses...'
                  : requiresPaymentOnApprove
                    ? 'Konfirmasi Jadwal, Soft-Book Stok (24j) & Kirim WA'
                    : 'Setujui, Kunci Jadwal & Kirim WA'}
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
    {PrintStudioPortal}
    </>
  );
}
