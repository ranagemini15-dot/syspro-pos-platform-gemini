import { AppDateInput } from '../ui/AppDateInput';
import { useState, type FormEvent } from 'react';
import { CalendarClock, CheckCircle2, ExternalLink, MessageCircle, X } from 'lucide-react';
import { APIError } from '../../lib/api';
import {
  eventCalendarApi,
  type EventApprovalDecisionResult,
  type EventCalendarItem,
  type EventSlotTemplate,
} from '../../lib/backoffice/eventCalendarApi';

interface EventRescheduleModalProps {
  event: EventCalendarItem;
  slots: EventSlotTemplate[];
  onDone: (res: EventApprovalDecisionResult) => void;
  onClose: () => void;
}

export function EventRescheduleModal({ event, slots, onDone, onClose }: EventRescheduleModalProps) {
  const [newDate, setNewDate] = useState(
    event.reschedule_request_status === 'REQUESTED' && event.reschedule_requested_date
      ? event.reschedule_requested_date
      : event.event_start_date,
  );
  const [newSlot, setNewSlot] = useState(
    event.reschedule_request_status === 'REQUESTED' && event.reschedule_requested_slot
      ? event.reschedule_requested_slot
      : event.slot_code || slots[0]?.slot_code || 'SESI_1',
  );
  const [reason, setReason] = useState(event.reschedule_reason || '');
  const [sendWA, setSendWA] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<EventApprovalDecisionResult | null>(null);

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    setSaving(true);
    try {
      const res = await eventCalendarApi.rescheduleEvent(event.event_id, {
        new_date: newDate,
        new_slot_code: newSlot,
        reason: reason.trim(),
        send_whatsapp: sendWA,
      });
      setResult(res);
      onDone(res);
    } catch (err) {
      setError(err instanceof APIError ? err.message : 'Gagal menjadwalkan ulang event.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 backdrop-blur-sm p-4">
      <div className="w-full max-w-lg rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 shadow-2xl overflow-hidden">
        <div className="flex items-center justify-between px-5 py-4 bg-gradient-to-r from-amber-500 to-orange-600 text-white">
          <div className="flex items-center gap-2">
            <CalendarClock className="w-5 h-5" />
            <div>
              <h3 className="font-bold text-sm">Reschedule Jadwal Event</h3>
              <p className="text-[11px] text-amber-100">
                {event.booking_code || event.kode_event} · {event.visitor_org_name || event.nama_event}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1 hover:bg-white/20 transition"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {result ? (
          <div className="p-5 space-y-4">
            <div className="rounded-xl border border-emerald-200 dark:border-emerald-800 bg-emerald-50 dark:bg-emerald-950/30 p-4 space-y-2">
              <div className="flex items-center gap-2 text-emerald-700 dark:text-emerald-300 font-bold text-sm">
                <CheckCircle2 className="w-5 h-5" /> Jadwal Berhasil Di-Reschedule & Slot Baru Dikunci
              </div>
              <p className="text-xs text-slate-600 dark:text-slate-300">
                Jadwal baru: <strong>{result.event.event_start_date}</strong> ·{' '}
                <strong>
                  {result.event.slot_code} ({result.event.event_start_time}–{result.event.event_end_time} WIB)
                </strong>
              </p>
              <p className="text-[11px] text-slate-500 dark:text-slate-400">{result.wa_detail}</p>
            </div>

            {result.wa_url && (
              <a
                href={result.wa_url}
                target="_blank"
                rel="noreferrer"
                className="w-full inline-flex items-center justify-center gap-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white py-2.5 px-4 text-xs font-bold shadow-sm transition"
              >
                <MessageCircle className="w-4 h-4" /> Kirim Notifikasi Reschedule via WhatsApp
                <ExternalLink className="w-3.5 h-3.5" />
              </a>
            )}

            <button
              type="button"
              onClick={onClose}
              className="w-full rounded-xl border border-slate-300 dark:border-slate-700 py-2 text-xs font-semibold hover:bg-slate-50 dark:hover:bg-slate-800"
            >
              Tutup
            </button>
          </div>
        ) : (
          <form onSubmit={handleSubmit} className="p-5 space-y-4 text-xs">
            <div className="rounded-xl bg-slate-50 dark:bg-slate-800/70 border border-slate-200 dark:border-slate-700 p-3 space-y-1">
              <div className="text-[11px] text-slate-500">Jadwal Saat Ini</div>
              <div className="font-bold text-slate-900 dark:text-white">
                {event.event_start_date} · {event.slot_code || 'All Day'}
                {event.event_start_time ? ` (${event.event_start_time}–${event.event_end_time} WIB)` : ''}
              </div>
              {event.reschedule_request_status === 'REQUESTED' && event.reschedule_requested_date && (
                <div className="mt-2 rounded-lg bg-amber-100 dark:bg-amber-950/60 border border-amber-300 dark:border-amber-800 px-2.5 py-1.5 text-amber-900 dark:text-amber-200 font-semibold">
                  Permintaan Pengunjung: {event.reschedule_requested_date} ({event.reschedule_requested_slot})
                  {event.reschedule_reason ? ` — "${event.reschedule_reason}"` : ''}
                </div>
              )}
            </div>

            {error && (
              <div className="rounded-xl border border-rose-200 dark:border-rose-800 bg-rose-50 dark:bg-rose-950/30 px-3 py-2 text-rose-700 dark:text-rose-300 font-medium">
                {error}
              </div>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="font-semibold text-slate-700 dark:text-slate-300">Tanggal Baru *</label>
                <AppDateInput
                  required
                  value={newDate}
                  onChange={(val) => setNewDate(val)}
                  className="mt-1 w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2"
                />
              </div>
              <div>
                <label className="font-semibold text-slate-700 dark:text-slate-300">Sesi Baru *</label>
                <select
                  required
                  value={newSlot}
                  onChange={(e) => setNewSlot(e.target.value)}
                  className="mt-1 w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2"
                >
                  {slots.map((sl) => (
                    <option key={sl.slot_code} value={sl.slot_code}>
                      {sl.slot_code} — {sl.slot_label} ({sl.start_time}–{sl.end_time})
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div>
              <label className="font-semibold text-slate-700 dark:text-slate-300">Alasan / Catatan Reschedule</label>
              <textarea
                rows={2}
                value={reason}
                onChange={(e) => setReason(e.target.value)}
                placeholder="Mis. Penyesuaian jadwal bus sekolah / konfirmasi perubahan dengan ketua rombongan"
                className="mt-1 w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2"
              />
            </div>

            <label className="inline-flex items-center gap-2 font-semibold text-slate-700 dark:text-slate-300">
              <input type="checkbox" checked={sendWA} onChange={(e) => setSendWA(e.target.checked)} />
              Siapkan pesan WhatsApp konfirmasi jadwal baru
            </label>

            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={onClose}
                className="rounded-xl border border-slate-300 dark:border-slate-700 px-4 py-2 font-semibold"
              >
                Batal
              </button>
              <button
                type="submit"
                disabled={saving}
                className="rounded-xl bg-amber-600 hover:bg-amber-700 text-white px-4 py-2 font-bold shadow-sm disabled:opacity-50"
              >
                {saving ? 'Memindahkan...' : 'Simpan & Kunci Jadwal Baru'}
              </button>
            </div>
          </form>
        )}
      </div>
    </div>
  );
}
