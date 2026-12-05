import { useEffect, useState, type FormEvent } from 'react';
import { CalendarDays, Crown, Save } from 'lucide-react';
import { APIError } from '../../lib/api';
import { eventCalendarApi, type LPCMSConfig } from '../../lib/backoffice/eventCalendarApi';

export const WEEKDAY_OPTIONS = [
  { code: 'MON', short: 'Sen', full: 'Senin' },
  { code: 'TUE', short: 'Sel', full: 'Selasa' },
  { code: 'WED', short: 'Rab', full: 'Rabu' },
  { code: 'THU', short: 'Kam', full: 'Kamis' },
  { code: 'FRI', short: 'Jum', full: 'Jumat' },
  { code: 'SAT', short: 'Sab', full: 'Sabtu' },
  { code: 'SUN', short: 'Min', full: 'Minggu' },
];

interface SchedulePolicyPanelProps {
  onFeedback: (err: string | null, ok: string | null) => void;
}

export function SchedulePolicyPanel({ onFeedback }: SchedulePolicyPanelProps) {
  const [cms, setCms] = useState<LPCMSConfig | null>(null);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    let active = true;
    eventCalendarApi
      .getLPCMS('wisata-quran')
      .then((res) => {
        if (active) setCms(res);
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, []);

  if (!cms) return null;

  const opDays = cms.operational_days && cms.operational_days.length > 0 ? cms.operational_days : ['WED', 'THU'];
  const vipDays =
    cms.vip_allowed_days && cms.vip_allowed_days.length > 0
      ? cms.vip_allowed_days
      : ['MON', 'TUE', 'WED', 'THU', 'FRI', 'SAT', 'SUN'];

  const toggleDay = (field: 'operational_days' | 'vip_allowed_days', code: string) => {
    const cur = field === 'operational_days' ? opDays : vipDays;
    const exists = cur.includes(code);
    const next = exists ? cur.filter((d) => d !== code) : [...cur, code];
    if (next.length === 0) return;
    setCms({ ...cms, [field]: next });
  };

  const handleSave = async (e: FormEvent) => {
    e.preventDefault();
    setSaving(true);
    onFeedback(null, null);
    try {
      const saved = await eventCalendarApi.upsertLPCMS({ ...cms, slug: 'wisata-quran' });
      setCms(saved);
      onFeedback(
        null,
        `Jadwal hari operasional (${opDays.length} hari/pekan) & aturan Reservasi VIP berhasil disimpan dan langsung aktif di /wisata-quran!`,
      );
    } catch (err) {
      onFeedback(err instanceof APIError ? err.message : 'Gagal menyimpan pengaturan jadwal operasional.', null);
    } finally {
      setSaving(false);
    }
  };

  return (
    <form
      onSubmit={handleSave}
      className="rounded-2xl border border-indigo-200 dark:border-indigo-900 bg-white dark:bg-slate-900 p-5 shadow-sm space-y-4 text-xs"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <CalendarDays className="h-5 w-5 text-indigo-600" />
          <div>
            <h3 className="font-extrabold text-sm text-slate-900 dark:text-white">
              Pengaturan Hari Operasional Mingguan &amp; Mode Reservasi VIP (Dinamis)
            </h3>
            <p className="text-[11px] text-slate-500">
              Atur kapan kunjungan reguler dibuka (mis. 2 hari Rabu–Kamis, 3 hari + Sabtu, atau 5 hari penuh) serta kebijakan Reservasi VIP bebas pilih hari &amp; jam.
            </p>
          </div>
        </div>
        <button
          type="submit"
          disabled={saving}
          className="inline-flex items-center gap-1.5 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white px-4 py-2 font-bold shadow-sm disabled:opacity-50"
        >
          <Save className="h-3.5 w-3.5" /> {saving ? 'Menyimpan...' : 'Simpan Pola Jadwal'}
        </button>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        {/* Regular Operational Days */}
        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-800/40 p-4 space-y-3">
          <div className="font-extrabold text-slate-800 dark:text-white">
            1. Hari Buka Kunjungan Reguler ({opDays.length} hari / pekan)
          </div>
          <div className="flex flex-wrap gap-1.5">
            {WEEKDAY_OPTIONS.map((w) => {
              const on = opDays.includes(w.code);
              return (
                <button
                  key={w.code}
                  type="button"
                  onClick={() => toggleDay('operational_days', w.code)}
                  className={`px-3 py-1.5 rounded-xl font-bold border transition ${
                    on
                      ? 'bg-emerald-600 border-emerald-600 text-white shadow-xs'
                      : 'bg-white dark:bg-slate-900 border-slate-300 dark:border-slate-700 text-slate-500 hover:border-emerald-400'
                  }`}
                >
                  {w.full}
                </button>
              );
            })}
          </div>
          <div className="flex flex-wrap items-center gap-1.5 pt-1 text-[11px]">
            <span className="text-slate-500 font-semibold">Preset Cepat:</span>
            <button
              type="button"
              onClick={() => setCms({ ...cms, operational_days: ['WED', 'THU'] })}
              className="px-2 py-0.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 hover:border-emerald-500 font-semibold"
            >
              2 Hari (Rab &amp; Kam)
            </button>
            <button
              type="button"
              onClick={() => setCms({ ...cms, operational_days: ['WED', 'THU', 'SAT'] })}
              className="px-2 py-0.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 hover:border-emerald-500 font-semibold"
            >
              3 Hari (Rab, Kam, Sab)
            </button>
            <button
              type="button"
              onClick={() => setCms({ ...cms, operational_days: ['MON', 'TUE', 'WED', 'THU', 'FRI'] })}
              className="px-2 py-0.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 hover:border-emerald-500 font-semibold"
            >
              5 Hari (Sen–Jum)
            </button>
            <button
              type="button"
              onClick={() => setCms({ ...cms, operational_days: ['MON', 'TUE', 'WED', 'THU', 'FRI', 'SAT', 'SUN'] })}
              className="px-2 py-0.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 hover:border-emerald-500 font-semibold"
            >
              Full 7 Hari
            </button>
          </div>
        </div>

        {/* VIP Custom Schedule Policy */}
        <div className="rounded-xl border border-amber-300 dark:border-amber-800 bg-amber-50/50 dark:bg-amber-950/20 p-4 space-y-3">
          <div className="flex items-center justify-between gap-2">
            <div className="font-extrabold text-amber-950 dark:text-amber-200 flex items-center gap-1.5">
              <Crown className="h-4 w-4 text-amber-600" /> 2. Mode Reservasi VIP (Hari &amp; Jam Diatur User)
            </div>
            <label className="inline-flex items-center gap-1.5 font-bold text-amber-900 dark:text-amber-300 cursor-pointer">
              <input
                type="checkbox"
                checked={cms.allow_vip_booking ?? true}
                onChange={(e) => setCms({ ...cms, allow_vip_booking: e.target.checked })}
              />
              Aktifkan VIP
            </label>
          </div>

          <div className="flex flex-wrap gap-1">
            {WEEKDAY_OPTIONS.map((w) => {
              const on = vipDays.includes(w.code);
              return (
                <button
                  key={`vip-${w.code}`}
                  type="button"
                  onClick={() => toggleDay('vip_allowed_days', w.code)}
                  className={`px-2.5 py-1 rounded-lg font-bold border text-[11px] transition ${
                    on
                      ? 'bg-amber-500 border-amber-500 text-slate-950'
                      : 'bg-white dark:bg-slate-900 border-slate-300 dark:border-slate-700 text-slate-400'
                  }`}
                >
                  {w.short}
                </button>
              );
            })}
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
            <div>
              <label className="text-[10px] font-bold text-slate-600 dark:text-slate-300">Jam Awal VIP</label>
              <input
                type="time"
                value={cms.vip_earliest_time || '08:00'}
                onChange={(e) => setCms({ ...cms, vip_earliest_time: e.target.value })}
                className="mt-0.5 w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-2 py-1"
              />
            </div>
            <div>
              <label className="text-[10px] font-bold text-slate-600 dark:text-slate-300">Jam Akhir VIP</label>
              <input
                type="time"
                value={cms.vip_latest_time || '21:00'}
                onChange={(e) => setCms({ ...cms, vip_latest_time: e.target.value })}
                className="mt-0.5 w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-2 py-1"
              />
            </div>
            <div>
              <label className="text-[10px] font-bold text-slate-600 dark:text-slate-300">Min. Pax VIP</label>
              <input
                type="number"
                min={1}
                value={cms.vip_min_participants ?? 10}
                onChange={(e) => setCms({ ...cms, vip_min_participants: Number(e.target.value) || 1 })}
                className="mt-0.5 w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-2 py-1 font-bold text-right"
              />
            </div>
            <div>
              <label className="text-[10px] font-bold text-slate-600 dark:text-slate-300">Maks. Pax VIP</label>
              <input
                type="number"
                min={1}
                value={cms.vip_max_participants ?? 150}
                onChange={(e) => setCms({ ...cms, vip_max_participants: Number(e.target.value) || 150 })}
                className="mt-0.5 w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-2 py-1 font-bold text-right"
              />
            </div>
          </div>
        </div>
      </div>
    </form>
  );
}
