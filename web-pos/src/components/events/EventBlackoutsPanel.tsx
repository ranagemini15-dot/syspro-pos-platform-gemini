import { AppDateInput } from '../ui/AppDateInput';
import { useState, type FormEvent } from 'react';
import { CalendarOff, Plus, Trash2 } from 'lucide-react';
import { APIError } from '../../lib/api';
import {
  eventCalendarApi,
  type EventBlackoutDate,
  type EventSlotTemplate,
} from '../../lib/backoffice/eventCalendarApi';

interface EventBlackoutsPanelProps {
  blackouts: EventBlackoutDate[];
  slots: EventSlotTemplate[];
  onChanged: () => void;
  onFeedback: (err: string | null, ok: string | null) => void;
}

export function EventBlackoutsPanel({ blackouts, slots, onChanged, onFeedback }: EventBlackoutsPanelProps) {
  const [date, setDate] = useState('');
  const [slotCode, setSlotCode] = useState('');
  const [reason, setReason] = useState('');
  const [saving, setSaving] = useState(false);

  const handleAdd = async (e: FormEvent) => {
    e.preventDefault();
    if (!date || !reason.trim()) return;
    setSaving(true);
    onFeedback(null, null);
    try {
      await eventCalendarApi.upsertBlackout({
        event_category: 'WISATA_QURAN',
        blackout_date: date,
        slot_code: slotCode,
        reason: reason.trim(),
        is_active: true,
      });
      setDate('');
      setSlotCode('');
      setReason('');
      onFeedback(null, 'Tanggal/sesi blackout berhasil ditambahkan dan langsung menutup slot di LP Publik.');
      onChanged();
    } catch (err) {
      onFeedback(err instanceof APIError ? err.message : 'Gagal menambah blackout date.', null);
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async (id: number) => {
    onFeedback(null, null);
    try {
      await eventCalendarApi.deleteBlackout(id);
      onFeedback(null, 'Tanggal blackout dibuka kembali.');
      onChanged();
    } catch (err) {
      onFeedback(err instanceof APIError ? err.message : 'Gagal menghapus blackout date.', null);
    }
  };

  return (
    <div className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-5 shadow-sm space-y-4">
      <div className="flex items-center gap-2">
        <CalendarOff className="w-5 h-5 text-rose-600" />
        <div>
          <h3 className="font-bold text-sm text-slate-900 dark:text-white">
            Tanggal Tutup / Blackout Dates (Libur Nasional, Maintenance Mesin, Event VIP)
          </h3>
          <p className="text-xs text-slate-500">
            Tanggal atau sesi yang diblokir otomatis berstatus <strong>Tutup</strong> di Landing Page Publik & menolak reservasi baru.
          </p>
        </div>
      </div>

      <form onSubmit={handleAdd} className="grid grid-cols-1 md:grid-cols-12 gap-2.5 text-xs">
        <div className="md:col-span-3">
          <label className="font-semibold text-slate-600 dark:text-slate-300">Tanggal *</label>
          <AppDateInput
            required
            value={date}
            onChange={(val) => setDate(val)}
            className="mt-1 w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2"
          />
        </div>
        <div className="md:col-span-3">
          <label className="font-semibold text-slate-600 dark:text-slate-300">Cakupan Sesi</label>
          <select
            value={slotCode}
            onChange={(e) => setSlotCode(e.target.value)}
            className="mt-1 w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2"
          >
            <option value="">Seharian Penuh (Semua Sesi)</option>
            {slots.map((sl) => (
              <option key={sl.slot_code} value={sl.slot_code}>
                Khusus {sl.slot_code} ({sl.start_time}–{sl.end_time})
              </option>
            ))}
          </select>
        </div>
        <div className="md:col-span-4">
          <label className="font-semibold text-slate-600 dark:text-slate-300">Alasan Tutup *</label>
          <input
            required
            value={reason}
            onChange={(e) => setReason(e.target.value)}
            placeholder="Mis. Libur Hari Raya / Maintenance Mesin Cetak"
            className="mt-1 w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2"
          />
        </div>
        <div className="md:col-span-2 flex items-end">
          <button
            type="submit"
            disabled={saving}
            className="w-full inline-flex items-center justify-center gap-1.5 rounded-xl bg-rose-600 hover:bg-rose-700 text-white py-2 px-3 font-bold shadow-sm disabled:opacity-50"
          >
            <Plus className="w-4 h-4" /> Blokir
          </button>
        </div>
      </form>

      {blackouts.length === 0 ? (
        <div className="rounded-xl border border-dashed border-slate-200 dark:border-slate-800 p-4 text-center text-xs text-slate-400">
          Belum ada tanggal blackout aktif. Semua sesi terbuka sesuai template jadwal.
        </div>
      ) : (
        <div className="divide-y divide-slate-100 dark:divide-slate-800 rounded-xl border border-slate-200 dark:border-slate-800 overflow-hidden">
          {blackouts.map((b) => (
            <div
              key={b.blackout_id}
              className="flex items-center justify-between gap-3 px-3.5 py-2.5 text-xs bg-rose-50/40 dark:bg-rose-950/15"
            >
              <div className="flex flex-wrap items-center gap-2">
                <span className="font-mono font-bold text-rose-700 dark:text-rose-300">{b.blackout_date}</span>
                <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-rose-100 dark:bg-rose-900/50 text-rose-800 dark:text-rose-200">
                  {b.slot_code ? b.slot_code : 'SEHARIAN PENUH'}
                </span>
                <span className="text-slate-700 dark:text-slate-300 font-medium">{b.reason}</span>
              </div>
              <button
                type="button"
                onClick={() => handleDelete(b.blackout_id)}
                className="inline-flex items-center gap-1 rounded-lg px-2 py-1 text-rose-600 hover:bg-rose-100 dark:hover:bg-rose-900/40 font-semibold"
              >
                <Trash2 className="w-3.5 h-3.5" /> Buka
              </button>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
