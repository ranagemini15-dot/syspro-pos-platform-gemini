import { formatAppDateTime } from '../../lib/regional';
import { useEffect, useState, type FormEvent } from 'react';
import { useQuery } from '@tanstack/react-query';
import {
  CheckCircle2,
  Clock,
  Database,
  Play,
  RefreshCw,
  Save,
  ShieldCheck,
  Zap,
} from 'lucide-react';
import {
  backofficeApi,
  type HRISSyncSummaryResult,
  type HRISTestConnectionResult,
} from '../../lib/backofficeApi';
import { APIError } from '../../lib/api';

interface Props {
  onSyncCompleted?: () => void;
}

export function HRISAutoSyncTab({ onSyncCompleted }: Props) {
  const cfgQ = useQuery({
    queryKey: ['bo-hris-config'],
    queryFn: () => backofficeApi.getHRISConfig(),
  });

  const [form, setForm] = useState({
    enabled: false,
    source_system: 'HRIS-VSU',
    db_host: 'server.syaamilgroup.id',
    db_port: '5432',
    db_name: 'vsu_20260305',
    db_user: 'postgres',
    db_password: '',
    db_sslmode: 'disable',
    entity_ids: '',
    sync_interval_minutes: 30,
  });
  const [hasSavedPwd, setHasSavedPwd] = useState(false);

  const [saving, setSaving] = useState(false);
  const [testing, setTesting] = useState(false);
  const [syncingMode, setSyncingMode] = useState<'full_snapshot' | 'incremental' | null>(null);
  const [feedback, setFeedback] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);
  const [testResult, setTestResult] = useState<HRISTestConnectionResult | null>(null);
  const [syncResult, setSyncResult] = useState<HRISSyncSummaryResult | null>(null);

  useEffect(() => {
    const d = cfgQ.data;
    if (!d) return;
    setHasSavedPwd(Boolean(d.has_password));
    setForm((prev) => ({
      enabled: d.enabled,
      source_system: d.source_system || 'HRIS-VSU',
      db_host: d.db_host || prev.db_host,
      db_port: d.db_port || '5432',
      db_name: d.db_name || prev.db_name,
      db_user: d.db_user || prev.db_user,
      db_password: '',
      db_sslmode: d.db_sslmode || 'disable',
      entity_ids: d.entity_ids || '',
      sync_interval_minutes: d.sync_interval_minutes || 30,
    }));
  }, [cfgQ.data]);

  const handleSave = async (e: FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setFeedback(null);
    try {
      const saved = await backofficeApi.saveHRISConfig({
        ...form,
        db_password: form.db_password || undefined,
      });
      setHasSavedPwd(saved.has_password);
      setForm((prev) => ({ ...prev, db_password: '' }));
      setFeedback({
        type: 'ok',
        text: saved.enabled
          ? `Konfigurasi tersimpan! Auto-Sync HRIS aktif berjalan otomatis setiap ${saved.sync_interval_minutes} menit.`
          : 'Konfigurasi koneksi HRIS berhasil disimpan (password terenkripsi AES-256).',
      });
      void cfgQ.refetch();
    } catch (err) {
      setFeedback({ type: 'err', text: err instanceof APIError ? err.message : 'Gagal menyimpan konfigurasi HRIS.' });
    } finally {
      setSaving(false);
    }
  };

  const handleTest = async () => {
    setTesting(true);
    setFeedback(null);
    setTestResult(null);
    try {
      const res = await backofficeApi.testHRISConnection({
        ...form,
        db_password: form.db_password || undefined,
      });
      setTestResult(res);
      setFeedback({ type: 'ok', text: res.message });
    } catch (err) {
      setFeedback({ type: 'err', text: err instanceof APIError ? err.message : 'Test koneksi HRIS gagal.' });
    } finally {
      setTesting(false);
    }
  };

  const handleSyncNow = async (mode: 'full_snapshot' | 'incremental') => {
    setSyncingMode(mode);
    setFeedback(null);
    setSyncResult(null);
    try {
      // Save current form first if host/db edited so sync uses latest values
      await backofficeApi.saveHRISConfig({
        ...form,
        db_password: form.db_password || undefined,
      });
      const res = await backofficeApi.runHRISSyncNow(mode);
      setSyncResult(res);
      setForm((prev) => ({ ...prev, db_password: '' }));
      setFeedback({
        type: 'ok',
        text: `Sinkronisasi ${mode} selesai: ${res.total_received} diproses (${res.total_inserted} baru, ${res.total_updated} diperbarui, ${res.total_deactivated} karyawan keluar dicabut).`,
      });
      void cfgQ.refetch();
      onSyncCompleted?.();
    } catch (err) {
      setFeedback({ type: 'err', text: err instanceof APIError ? err.message : 'Gagal menjalankan sinkronisasi HRIS.' });
    } finally {
      setSyncingMode(null);
    }
  };

  const cfg = cfgQ.data;

  return (
    <div className="space-y-4 text-xs">
      {/* Status Banner */}
      <div className="rounded-2xl border border-indigo-200 dark:border-indigo-900 bg-indigo-50/60 dark:bg-indigo-950/30 p-4 flex flex-wrap items-center justify-between gap-3">
        <div className="space-y-1">
          <div className="font-bold text-indigo-900 dark:text-indigo-200 flex items-center gap-1.5">
            <ShieldCheck className="h-4 w-4 text-indigo-600 dark:text-indigo-400" />
            Sinkronisasi Otomatis Tanpa File Manual (.env.hris-sync)
          </div>
          <p className="text-[11px] text-indigo-800/90 dark:text-indigo-300/90">
            Hanya karyawan <strong>ACTIVE</strong> dari <code className="font-mono">public.emp_mstr</code> yang dicatat sebagai pelanggan karyawan. Karyawan keluar (<em>resign/inactive</em>) otomatis dicabut status karyawannya (<code className="font-mono">is_employee = N</code>) tanpa menghapus riwayat faktur.
          </p>
        </div>
        {cfg?.last_sync_at && (
          <div className="rounded-xl bg-white dark:bg-slate-900 border border-indigo-200 dark:border-indigo-800 px-3 py-2 text-[11px] shrink-0">
            <div className="flex items-center gap-1.5 font-bold text-slate-700 dark:text-slate-200">
              <Clock className="h-3.5 w-3.5 text-indigo-500" />
              Sinkron Terakhir: {formatAppDateTime(cfg.last_sync_at, false)}
            </div>
            <div className={`mt-0.5 font-mono ${cfg.last_sync_status === 'OK' ? 'text-emerald-600 dark:text-emerald-400' : 'text-rose-600 dark:text-rose-400'}`}>
              {cfg.last_sync_message || cfg.last_sync_status}
            </div>
          </div>
        )}
      </div>

      {feedback && (
        <div
          className={`rounded-xl px-4 py-2.5 font-semibold border ${
            feedback.type === 'ok'
              ? 'bg-emerald-50 dark:bg-emerald-950/50 text-emerald-800 dark:text-emerald-300 border-emerald-200 dark:border-emerald-800'
              : 'bg-rose-50 dark:bg-rose-950/50 text-rose-700 dark:text-rose-300 border-rose-200 dark:border-rose-800'
          }`}
        >
          {feedback.text}
        </div>
      )}

      <form onSubmit={handleSave} className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-slate-200 dark:border-slate-800">
          <div className="font-bold text-slate-900 dark:text-white flex items-center gap-2">
            <Database className="h-4 w-4 text-indigo-500" />
            Konfigurasi Sumber Database HRIS (Read-Only)
          </div>
          <label className="inline-flex items-center gap-2 cursor-pointer select-none">
            <input
              type="checkbox"
              checked={form.enabled}
              onChange={(e) => setForm({ ...form, enabled: e.target.checked })}
              className="h-4 w-4 rounded border-slate-300 text-indigo-600 focus:ring-indigo-500"
            />
            <span className="font-bold text-slate-700 dark:text-slate-200">
              Aktifkan Auto-Sync Terjadwal
            </span>
          </label>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-3.5">
          <div>
            <label className="font-semibold text-slate-700 dark:text-slate-300">Host Server HRIS *</label>
            <input
              required
              value={form.db_host}
              onChange={(e) => setForm({ ...form, db_host: e.target.value })}
              placeholder="server.syaamilgroup.id"
              className="mt-1 w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 font-mono"
            />
          </div>
          <div>
            <label className="font-semibold text-slate-700 dark:text-slate-300">Port *</label>
            <input
              required
              value={form.db_port}
              onChange={(e) => setForm({ ...form, db_port: e.target.value })}
              placeholder="5432"
              className="mt-1 w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 font-mono"
            />
          </div>
          <div>
            <label className="font-semibold text-slate-700 dark:text-slate-300">Nama Database HRIS *</label>
            <input
              required
              value={form.db_name}
              onChange={(e) => setForm({ ...form, db_name: e.target.value })}
              placeholder="vsu_20260305"
              className="mt-1 w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 font-mono"
            />
          </div>

          <div>
            <label className="font-semibold text-slate-700 dark:text-slate-300">Username DB (Read-Only) *</label>
            <input
              required
              value={form.db_user}
              onChange={(e) => setForm({ ...form, db_user: e.target.value })}
              placeholder="postgres"
              className="mt-1 w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 font-mono"
            />
          </div>
          <div>
            <label className="font-semibold text-slate-700 dark:text-slate-300">
              Password DB {hasSavedPwd && <span className="text-emerald-600 dark:text-emerald-400 font-normal">(Terenkripsi tersimpan)</span>}
            </label>
            <input
              type="password"
              value={form.db_password}
              onChange={(e) => setForm({ ...form, db_password: e.target.value })}
              placeholder={hasSavedPwd ? 'Kosongkan jika tidak mengubah password' : 'Masukkan password DB HRIS'}
              className="mt-1 w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 font-mono"
            />
          </div>
          <div>
            <label className="font-semibold text-slate-700 dark:text-slate-300">Interval Auto-Sync</label>
            <select
              value={form.sync_interval_minutes}
              onChange={(e) => setForm({ ...form, sync_interval_minutes: Number(e.target.value) })}
              className="mt-1 w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2"
            >
              <option value={15}>Setiap 15 menit</option>
              <option value={30}>Setiap 30 menit (Disarankan)</option>
              <option value={60}>Setiap 1 jam</option>
              <option value={180}>Setiap 3 jam</option>
              <option value={720}>Setiap 12 jam</option>
              <option value={1440}>Setiap 24 jam</option>
            </select>
          </div>

          <div>
            <label className="font-semibold text-slate-700 dark:text-slate-300">Label Sumber (sync_source)</label>
            <input
              value={form.source_system}
              onChange={(e) => setForm({ ...form, source_system: e.target.value })}
              placeholder="HRIS-VSU"
              className="mt-1 w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 font-mono"
            />
          </div>
          <div>
            <label className="font-semibold text-slate-700 dark:text-slate-300">Filter emp_en_id (Opsional)</label>
            <input
              value={form.entity_ids}
              onChange={(e) => setForm({ ...form, entity_ids: e.target.value })}
              placeholder="Kosong = semua entitas (cth: 1,13,53)"
              className="mt-1 w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 font-mono"
            />
          </div>
          <div>
            <label className="font-semibold text-slate-700 dark:text-slate-300">SSL Mode</label>
            <select
              value={form.db_sslmode}
              onChange={(e) => setForm({ ...form, db_sslmode: e.target.value })}
              className="mt-1 w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 font-mono"
            >
              <option value="disable">disable</option>
              <option value="require">require</option>
              <option value="prefer">prefer</option>
            </select>
          </div>
        </div>

        <div className="pt-2 flex flex-wrap items-center justify-between gap-2 border-t border-slate-200 dark:border-slate-800">
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="submit"
              disabled={saving}
              className="inline-flex items-center gap-1.5 rounded-xl bg-indigo-600 hover:bg-indigo-700 disabled:opacity-50 text-white px-4 py-2 font-bold shadow-sm"
            >
              <Save className="h-3.5 w-3.5" />
              {saving ? 'Menyimpan...' : 'Simpan Konfigurasi'}
            </button>
            <button
              type="button"
              disabled={testing}
              onClick={() => void handleTest()}
              className="inline-flex items-center gap-1.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 hover:bg-slate-50 dark:hover:bg-slate-700 px-3.5 py-2 font-semibold"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${testing ? 'animate-spin' : ''}`} />
              {testing ? 'Menguji...' : 'Test Koneksi HRIS'}
            </button>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              disabled={syncingMode !== null}
              onClick={() => void handleSyncNow('incremental')}
              className="inline-flex items-center gap-1.5 rounded-xl border border-emerald-300 dark:border-emerald-700 bg-emerald-50 dark:bg-emerald-950/40 hover:bg-emerald-100 text-emerald-800 dark:text-emerald-300 px-3.5 py-2 font-bold disabled:opacity-50"
            >
              <Zap className="h-3.5 w-3.5" />
              {syncingMode === 'incremental' ? 'Menyinkronkan...' : 'Sync Cepat (Incremental)'}
            </button>
            <button
              type="button"
              disabled={syncingMode !== null}
              onClick={() => void handleSyncNow('full_snapshot')}
              className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 text-white px-4 py-2 font-bold shadow-sm"
            >
              <Play className="h-3.5 w-3.5" />
              {syncingMode === 'full_snapshot' ? 'Menyinkronkan...' : 'Sync Penuh Sekarang (Aktif & Cabut Resign)'}
            </button>
          </div>
        </div>
      </form>

      {testResult && (
        <div className="rounded-2xl border border-emerald-200 dark:border-emerald-800 bg-emerald-50/60 dark:bg-emerald-950/30 p-4 space-y-2">
          <div className="font-bold text-emerald-800 dark:text-emerald-300 flex items-center gap-1.5">
            <CheckCircle2 className="h-4 w-4" />
            Preview Karyawan Aktif ({testResult.active_count} aktif, {testResult.inactive_count} non-aktif diabaikan)
          </div>
          {testResult.sample_active && testResult.sample_active.length > 0 && (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2">
              {testResult.sample_active.map((emp) => (
                <div key={emp.nik} className="rounded-lg bg-white dark:bg-slate-900 border border-emerald-200/70 dark:border-emerald-900 p-2.5">
                  <div className="font-mono font-bold text-indigo-600 dark:text-indigo-400">{emp.nik}</div>
                  <div className="font-semibold text-slate-900 dark:text-white">{emp.full_name}</div>
                  <div className="text-[11px] text-slate-500">{emp.department || '-'} • {emp.phone || '-'}</div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {syncResult && (
        <div className="grid grid-cols-2 sm:grid-cols-5 gap-2.5">
          <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-3">
            <div className="text-[10px] text-slate-500">Diterima (Aktif)</div>
            <div className="text-lg font-extrabold font-mono text-slate-900 dark:text-white">{syncResult.total_received}</div>
          </div>
          <div className="rounded-xl border border-emerald-200 dark:border-emerald-800 bg-emerald-50/50 dark:bg-emerald-950/30 p-3">
            <div className="text-[10px] text-emerald-700 dark:text-emerald-300">Karyawan Baru</div>
            <div className="text-lg font-extrabold font-mono text-emerald-700 dark:text-emerald-300">+{syncResult.total_inserted}</div>
          </div>
          <div className="rounded-xl border border-sky-200 dark:border-sky-800 bg-sky-50/50 dark:bg-sky-950/30 p-3">
            <div className="text-[10px] text-sky-700 dark:text-sky-300">Diperbarui</div>
            <div className="text-lg font-extrabold font-mono text-sky-700 dark:text-sky-300">{syncResult.total_updated}</div>
          </div>
          <div className="rounded-xl border border-amber-200 dark:border-amber-800 bg-amber-50/50 dark:bg-amber-950/30 p-3">
            <div className="text-[10px] text-amber-700 dark:text-amber-300">Migrasi CST → NIK</div>
            <div className="text-lg font-extrabold font-mono text-amber-700 dark:text-amber-300">{syncResult.total_migrated_cst}</div>
          </div>
          <div className="rounded-xl border border-rose-200 dark:border-rose-800 bg-rose-50/50 dark:bg-rose-950/30 p-3">
            <div className="text-[10px] text-rose-700 dark:text-rose-300">Keluar Dicabut</div>
            <div className="text-lg font-extrabold font-mono text-rose-700 dark:text-rose-300">{syncResult.total_deactivated}</div>
          </div>
        </div>
      )}
    </div>
  );
}
