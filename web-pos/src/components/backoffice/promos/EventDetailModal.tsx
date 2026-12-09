import { useState } from 'react';
import { Link } from 'react-router-dom';
import {
  Bus,
  Calendar,
  CalendarDays,
  Check,
  CheckCircle2,
  Clock,
  Copy,
  Pencil,
  ExternalLink,
  Gift,
  Globe2,
  MapPin,
  MessageCircle,
  Monitor,
  Printer,
  ShieldCheck,
  Tag,
  UserCheck,
  Users,
  X,
} from 'lucide-react';
import type { EventItem, PromotionProgramRow } from '../../../lib/backofficeApi';
import { formatCurrency } from '../../../lib/format';
import { useDocumentPrintStudio } from '../../../hooks/useDocumentPrintStudio';
import { useAuthStore } from '../../../store/authStore';
import { useBrandingStore } from '../../../store/brandingStore';
import { categoryBadgeStyle, isVisitEventCategory } from '../../events/EventCalendarGrid';
import {
  buildEventDocumentPack,
  buildEventGASecurityMemoDoc,
  buildEventManagementBriefDoc,
} from '../../events/eventPrintDocs';
import { dateOnly, isEventOngoing, timeHHMM } from './promoHelpers';

interface EventDetailModalProps {
  event: EventItem;
  promoPrograms: PromotionProgramRow[];
  onEdit: (ev: EventItem) => void;
  onToggleActive: (ev: EventItem) => void;
  onClose: () => void;
}

export function EventDetailModal({
  event,
  promoPrograms,
  onEdit,
  onToggleActive,
  onClose,
}: EventDetailModalProps) {
  const user = useAuthStore((s) => s.user);
  const branding = useBrandingStore((s) => s.branding);
  const { openPrintStudio, PrintStudioPortal } = useDocumentPrintStudio();
  const [copiedLink, setCopiedLink] = useState(false);

  const catBadge = categoryBadgeStyle(event.event_category);
  const isFromPublicLP = (event.source_channel ?? '').toUpperCase() === 'PUBLIC_LP';
  const isVisit =
    isVisitEventCategory(event.event_category) ||
    Boolean(event.visitor_org_name || event.visitor_contact_name || (event.visitor_count ?? 0) > 0);
  const activeFlag = event.is_active !== false && !event.event_closed_at;
  const ongoing = isEventOngoing(event) && activeFlag;

  const startDate = dateOnly(event.event_start_date) || '-';
  const endDate = dateOnly(event.event_end_date) || startDate;
  const dateRange = startDate === endDate ? startDate : `${startDate} s/d ${endDate}`;
  const sTime = timeHHMM(event.event_start_time);
  const eTime = timeHHMM(event.event_end_time);
  const timeLabel =
    event.is_all_day === false && sTime && eTime
      ? `${event.slot_code ? `${event.slot_code} • ` : ''}Jam ${sTime}–${eTime} WIB`
      : 'All Day (Sepanjang Hari)';

  const linkedPromos = (event.promotion_ids ?? []).map((pid) => {
    const found = promoPrograms.find((p) => p.promotion_id === pid);
    return {
      id: pid,
      name: found?.promotion_name ?? `Promo #${pid}`,
      typeName: found?.promotion_type_name ?? '',
    };
  });

  const bookingCode = (event.booking_code || event.kode_event || '').trim();
  const publicStatusPath =
    isVisit && bookingCode ? `/wisata-quran/reserv-${encodeURIComponent(bookingCode)}` : '';
  const publicStatusUrl =
    publicStatusPath && typeof window !== 'undefined'
      ? `${window.location.origin}${publicStatusPath}`
      : publicStatusPath;

  const waDigits = (event.visitor_phone ?? '').replace(/\D/g, '').replace(/^0/, '62');
  const waHref = waDigits ? `https://wa.me/${waDigits}` : '';

  const handleCopyPublicLink = async () => {
    if (!publicStatusUrl) return;
    try {
      await navigator.clipboard.writeText(publicStatusUrl);
      setCopiedLink(true);
      window.setTimeout(() => setCopiedLink(false), 2200);
    } catch {
      // ignore clipboard errors
    }
  };

  const handlePrintManagementBrief = () => {
    const doc = buildEventManagementBriefDoc(event, {
      promoPrograms,
      branding,
      actorName: user?.user_name || 'SPV Acara',
    });
    openPrintStudio(doc, { defaultPaper: 'A4_PORTRAIT' });
  };

  const handlePrintGASecurityMemo = () => {
    const doc = buildEventGASecurityMemoDoc(event, {
      branding,
      actorName: user?.user_name || 'SPV Acara',
    });
    openPrintStudio(doc, { defaultPaper: 'A4_PORTRAIT' });
  };

  const handlePrintFullPack = () => {
    const docs = buildEventDocumentPack(event, {
      promoPrograms,
      branding,
      actorName: user?.user_name || 'SPV Acara',
    });
    openPrintStudio(docs, { defaultPaper: 'A4_PORTRAIT' });
  };

  return (
    <>
      <div
        className="fixed inset-0 z-50 bg-slate-950/75 backdrop-blur-xs flex items-center justify-center p-4"
        onClick={onClose}
      >
        <div
          className="w-full max-w-2xl rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-2xl overflow-hidden flex flex-col max-h-[92vh]"
          onClick={(e) => e.stopPropagation()}
        >
          {/* Header */}
          <div className="px-5 py-4 bg-slate-900 text-white flex items-start justify-between gap-3">
            <div className="min-w-0">
              <div className="flex items-center gap-1.5 flex-wrap">
                <span className={`px-2 py-0.5 rounded-full text-[10px] font-extrabold border ${catBadge.cls}`}>
                  {catBadge.label}
                </span>
                <span
                  className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${
                    isFromPublicLP
                      ? 'bg-teal-500/20 text-teal-200 border border-teal-400/40'
                      : 'bg-slate-700 text-slate-200'
                  }`}
                >
                  {isFromPublicLP ? 'Dari Kalender Publik (LP)' : 'Input Backoffice'}
                </span>
                {event.booking_tier === 'VIP' && (
                  <span className="px-2 py-0.5 rounded-full text-[10px] font-black bg-amber-400 text-slate-950">
                    VIP
                  </span>
                )}
                {event.is_live_now && (
                  <span className="px-2 py-0.5 rounded-full text-[10px] font-black bg-emerald-500 text-white">
                    LIVE
                  </span>
                )}
                <span
                  className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${
                    !activeFlag
                      ? 'bg-rose-500/25 text-rose-200'
                      : ongoing
                        ? 'bg-emerald-500/25 text-emerald-200'
                        : 'bg-slate-600 text-slate-200'
                  }`}
                >
                  {!activeFlag ? 'Nonaktif / Batal' : ongoing ? 'Aktif' : 'Berakhir'}
                </span>
              </div>
              <h3 className="text-base font-extrabold mt-1.5 leading-snug">{event.nama_event}</h3>
              <div className="text-[11px] font-mono text-indigo-300 mt-0.5">
                {bookingCode || event.kode_event}
                {event.approval_status && (
                  <span className="font-sans text-slate-300"> • Status Approval: {event.approval_status}</span>
                )}
              </div>
            </div>
            <button
              type="button"
              onClick={onClose}
              className="p-1.5 rounded-lg hover:bg-slate-800 text-slate-300 shrink-0"
              aria-label="Tutup modal detail"
            >
              <X className="h-5 w-5" />
            </button>
          </div>

          {/* Body */}
          <div className="p-5 overflow-y-auto space-y-4 text-xs">
            {/* Core Schedule, Location & PIC */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-800/40 p-3 space-y-1">
                <div className="text-[10px] font-bold uppercase tracking-wider text-slate-500 flex items-center gap-1">
                  <Calendar className="h-3.5 w-3.5 text-indigo-500" /> Tanggal &amp; Sesi
                </div>
                <div className="font-bold text-slate-900 dark:text-white">{dateRange}</div>
                <div className="text-[11px] text-amber-700 dark:text-amber-400 font-semibold flex items-center gap-1">
                  <Clock className="h-3 w-3" /> {timeLabel}
                </div>
              </div>

              <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-800/40 p-3 space-y-1">
                <div className="text-[10px] font-bold uppercase tracking-wider text-slate-500 flex items-center gap-1">
                  <UserCheck className="h-3.5 w-3.5 text-emerald-500" /> PIC &amp; Komisi
                </div>
                <div className="font-bold text-slate-900 dark:text-white">
                  {event.pic_name || <span className="text-slate-400 font-normal">Belum ada PIC default</span>}
                </div>
                <div className="text-[11px] text-slate-600 dark:text-slate-400">
                  Komisi Event: <strong className="text-indigo-600 dark:text-indigo-400">{event.event_sls_comm_prctg ?? 0}%</strong>
                  {event.pic_type ? ` • ${event.pic_type}` : ''}
                </div>
              </div>
            </div>

            {event.location_name && (
              <div className="rounded-xl border border-slate-200 dark:border-slate-800 px-3.5 py-2.5 flex items-center gap-2 text-slate-700 dark:text-slate-200">
                <MapPin className="h-4 w-4 text-rose-500 shrink-0" />
                <div>
                  <span className="text-[10px] font-bold uppercase tracking-wider text-slate-500 block">
                    Lokasi / Venue
                  </span>
                  <span className="font-semibold">{event.location_name}</span>
                </div>
              </div>
            )}

            {/* Adaptive Visit Block (only for Kunjungan / Wisata Quran or events with visitor data) */}
            {isVisit && (
              <div className="rounded-xl border border-emerald-200 dark:border-emerald-800/60 bg-emerald-50/50 dark:bg-emerald-950/20 p-3.5 space-y-3">
                <div className="flex items-center justify-between gap-2 flex-wrap">
                  <div className="text-[11px] font-extrabold uppercase tracking-wider text-emerald-800 dark:text-emerald-300 flex items-center gap-1.5">
                    <Users className="h-3.5 w-3.5" /> Detail Kunjungan &amp; Rombongan
                  </div>
                  <div className="flex items-center gap-1.5">
                    {event.checked_in_at && (
                      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-emerald-600 text-white text-[10px] font-bold">
                        <CheckCircle2 className="h-3 w-3" /> Sudah Check-In
                      </span>
                    )}
                    <Link
                      to="/backoffice/event-calendar"
                      onClick={onClose}
                      className="inline-flex items-center gap-1 rounded-lg bg-emerald-700 hover:bg-emerald-800 text-white px-2.5 py-1 text-[10px] font-bold"
                    >
                      <CalendarDays className="h-3 w-3" /> Kelola di Kalender Event
                    </Link>
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  <div className="rounded-lg bg-white/90 dark:bg-slate-900/80 border border-emerald-100 dark:border-slate-800 p-2.5">
                    <span className="text-[10px] text-slate-500 block">Lembaga &amp; Asal Kota</span>
                    <strong className="text-slate-900 dark:text-white">
                      {event.visitor_org_name || '-'}
                      {event.visitor_origin_city ? ` (${event.visitor_origin_city})` : ''}
                    </strong>
                    {event.visitor_contact_name && (
                      <div className="text-[11px] text-slate-500 mt-0.5">PIC Tamu: {event.visitor_contact_name}</div>
                    )}
                  </div>

                  <div className="rounded-lg bg-white/90 dark:bg-slate-900/80 border border-emerald-100 dark:border-slate-800 p-2.5">
                    <span className="text-[10px] text-slate-500 block">Peserta &amp; Armada</span>
                    <strong className="text-slate-900 dark:text-white inline-flex items-center gap-1.5">
                      <Bus className="h-3.5 w-3.5 text-emerald-600" />
                      {event.visitor_count ?? 0} orang • {event.vehicle_type || 'Kendaraan'} ({event.vehicle_count ?? 0} unit)
                    </strong>
                    {waHref && (
                      <div className="mt-1">
                        <a
                          href={waHref}
                          target="_blank"
                          rel="noreferrer"
                          className="inline-flex items-center gap-1 text-[11px] font-bold text-emerald-700 dark:text-emerald-400 hover:underline"
                        >
                          <MessageCircle className="h-3 w-3" /> {event.visitor_phone}
                        </a>
                      </div>
                    )}
                  </div>
                </div>

                {event.package_name && (
                  <div className="rounded-lg bg-white/90 dark:bg-slate-900/80 border border-emerald-100 dark:border-slate-800 px-3 py-2 flex items-center justify-between gap-2">
                    <span className="inline-flex items-center gap-1.5 font-semibold text-slate-700 dark:text-slate-200">
                      <Gift className="h-3.5 w-3.5 text-emerald-600" /> Paket: {event.package_name}
                    </span>
                    {(event.estimated_package_total ?? 0) > 0 && (
                      <strong className="text-emerald-700 dark:text-emerald-400">
                        Est. {formatCurrency(event.estimated_package_total ?? 0)}
                      </strong>
                    )}
                  </div>
                )}

                {publicStatusUrl && (
                  <div className="rounded-lg bg-white/90 dark:bg-slate-900/80 border border-emerald-200 dark:border-slate-700 px-3 py-2 flex flex-wrap items-center justify-between gap-2">
                    <div className="min-w-0 flex-1">
                      <span className="text-[10px] font-bold uppercase tracking-wider text-emerald-700 dark:text-emerald-400 block">
                        Tautan Status Publik Peserta (Tanpa Login)
                      </span>
                      <span className="font-mono text-[11px] text-slate-700 dark:text-slate-300 truncate block">
                        {publicStatusUrl}
                      </span>
                    </div>
                    <div className="flex items-center gap-1.5 shrink-0">
                      <button
                        type="button"
                        onClick={() => void handleCopyPublicLink()}
                        className="inline-flex items-center gap-1 rounded-lg border border-slate-300 dark:border-slate-700 px-2.5 py-1 text-[11px] font-bold hover:bg-slate-100 dark:hover:bg-slate-800"
                      >
                        {copiedLink ? <Check className="h-3 w-3 text-emerald-600" /> : <Copy className="h-3 w-3" />}
                        {copiedLink ? 'Tersalin' : 'Salin'}
                      </button>
                      <a
                        href={publicStatusPath}
                        target="_blank"
                        rel="noreferrer"
                        className="inline-flex items-center gap-1 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white px-2.5 py-1 text-[11px] font-bold"
                      >
                        <ExternalLink className="h-3 w-3" /> Buka
                      </a>
                    </div>
                  </div>
                )}
              </div>
            )}

            {/* Linked Promos */}
            <div className="rounded-xl border border-slate-200 dark:border-slate-800 p-3.5 space-y-2">
              <div className="text-[11px] font-extrabold uppercase tracking-wider text-slate-600 dark:text-slate-300 flex items-center gap-1.5">
                <Tag className="h-3.5 w-3.5 text-indigo-500" /> Promo Terikat ({linkedPromos.length})
              </div>
              {linkedPromos.length === 0 ? (
                <div className="text-slate-400 italic">
                  Belum ada program promo yang ditautkan ke event ini. Klik <b>Edit Event</b> untuk menautkan promo.
                </div>
              ) : (
                <div className="flex flex-wrap gap-1.5">
                  {linkedPromos.map((p) => (
                    <span
                      key={p.id}
                      className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-indigo-50 dark:bg-indigo-950/70 border border-indigo-200 dark:border-indigo-800 text-indigo-700 dark:text-indigo-300 text-[11px] font-bold"
                    >
                      #{p.id} — {p.name}
                    </span>
                  ))}
                </div>
              )}
            </div>

            {/* Description & Omnichannel Flags */}
            {(event.event_desc || event.approval_notes || event.cancel_reason || event.is_public_published || event.show_on_cfd) && (
              <div className="rounded-xl border border-slate-200 dark:border-slate-800 p-3.5 space-y-2">
                {event.event_desc && (
                  <div>
                    <span className="text-[10px] font-bold uppercase text-slate-500 block">Deskripsi / Catatan</span>
                    <p className="text-slate-700 dark:text-slate-200 mt-0.5 leading-relaxed">{event.event_desc}</p>
                  </div>
                )}
                {event.approval_notes && (
                  <div className="rounded-lg bg-indigo-50/70 dark:bg-indigo-950/30 border border-indigo-200 dark:border-indigo-800 px-3 py-2 text-indigo-900 dark:text-indigo-200">
                    <strong>Catatan SPV:</strong> {event.approval_notes}
                  </div>
                )}
                {!activeFlag && event.cancel_reason && (
                  <div className="rounded-lg bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-800 px-3 py-2 text-rose-800 dark:text-rose-200">
                    <strong>Alasan Nonaktif / Pembatalan:</strong> {event.cancel_reason}
                  </div>
                )}
                <div className="flex flex-wrap gap-2 pt-1">
                  {event.is_public_published && (
                    <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-teal-50 dark:bg-teal-950 text-teal-700 dark:text-teal-300 border border-teal-200 dark:border-teal-800 text-[10px] font-bold">
                      <Globe2 className="h-3 w-3" /> Tayang di Landing Page Publik
                    </span>
                  )}
                  {event.show_on_cfd && (
                    <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-indigo-50 dark:bg-indigo-950 text-indigo-700 dark:text-indigo-300 border border-indigo-200 dark:border-indigo-800 text-[10px] font-bold">
                      <Monitor className="h-3 w-3" /> Tayang di Customer Display (CFD)
                    </span>
                  )}
                </div>
              </div>
            )}
          </div>

          {/* Footer Actions */}
          <div className="px-5 py-3.5 border-t border-slate-200 dark:border-slate-800 bg-slate-50/80 dark:bg-slate-900/90 flex flex-wrap items-center justify-between gap-2 text-xs">
            <div className="flex flex-wrap items-center gap-1.5">
              <button
                type="button"
                onClick={handlePrintFullPack}
                title="Cetak 2 dokumen sekaligus: Hal. 1 Dokumen Atasan + Hal. 2 Surat Permohonan GA & Security"
                className="inline-flex items-center gap-1.5 rounded-xl bg-slate-900 hover:bg-slate-800 dark:bg-emerald-700 dark:hover:bg-emerald-600 text-white px-3 py-2 font-bold"
              >
                <Printer className="h-3.5 w-3.5" /> Paket (Atasan + GA)
              </button>
              <button
                type="button"
                onClick={handlePrintManagementBrief}
                title="Cetak Dokumen Rencana & Pemberitahuan Acara untuk Atasan / Pimpinan"
                className="inline-flex items-center gap-1 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 hover:bg-slate-100 dark:hover:bg-slate-700 px-2.5 py-2 font-bold text-slate-700 dark:text-slate-200"
              >
                Dok. Atasan
              </button>
              <button
                type="button"
                onClick={handlePrintGASecurityMemo}
                title="Cetak Surat Permohonan Penyiapan Lokasi, Area Parkir & Keamanan ke General Affairs (GA)"
                className="inline-flex items-center gap-1 rounded-xl border border-amber-300 dark:border-amber-700 bg-amber-50 dark:bg-amber-950/50 hover:bg-amber-100 text-amber-800 dark:text-amber-200 px-2.5 py-2 font-bold"
              >
                <ShieldCheck className="h-3.5 w-3.5" /> Permohonan GA
              </button>
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => {
                  onClose();
                  onToggleActive(event);
                }}
                className={`rounded-xl px-3 py-2 font-bold border transition ${
                  activeFlag
                    ? 'border-rose-300 dark:border-rose-800 text-rose-700 dark:text-rose-300 hover:bg-rose-50 dark:hover:bg-rose-950/40'
                    : 'border-emerald-300 dark:border-emerald-800 text-emerald-700 dark:text-emerald-300 hover:bg-emerald-50 dark:hover:bg-emerald-950/40'
                }`}
              >
                {activeFlag ? 'Nonaktifkan' : 'Aktifkan Kembali'}
              </button>
              <button
                type="button"
                onClick={() => {
                  onClose();
                  onEdit(event);
                }}
                className="inline-flex items-center gap-1.5 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white px-4 py-2 font-bold shadow-xs"
              >
                <Pencil className="h-3.5 w-3.5" /> Edit Event
              </button>
            </div>
          </div>
        </div>
      </div>
      {PrintStudioPortal}
    </>
  );
}
