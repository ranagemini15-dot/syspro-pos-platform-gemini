import { useMemo, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import {
  Laptop,
  Monitor,
  PowerOff,
  RefreshCw,
  Search,
  ShieldCheck,
  Wifi,
  WifiOff,
  X,
} from 'lucide-react';
import { APIError, posApi, type ActiveDeviceSession } from '../../../lib/api';
import { useAuthStore } from '../../../store/authStore';

function fmtTime(iso?: string | null): string {
  if (!iso) return '—';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleString('id-ID', {
    day: '2-digit',
    month: 'short',
    year: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
  });
}

export function DeviceSessionsPanel() {
  const currentSessionId = useAuthStore((s) => s.sessionId);
  const [activeOnly, setActiveOnly] = useState(true);
  const [search, setSearch] = useState('');
  const [revokingId, setRevokingId] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  const { data, isFetching, refetch } = useQuery({
    queryKey: ['bo-device-sessions', activeOnly],
    queryFn: () => posApi.listDeviceSessions(activeOnly, 150),
    refetchInterval: 15_000,
  });

  const sessions = data ?? [];

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return sessions;
    return sessions.filter((s) =>
      [s.user_name, s.role_name, s.terminal_id, s.computer_name, s.ip_address, s.status, s.revoked_by ?? '']
        .join(' ')
        .toLowerCase()
        .includes(q),
    );
  }, [sessions, search]);

  const stats = useMemo(() => {
    let active = 0;
    let online = 0;
    let activeCashiers = 0;
    for (const s of sessions) {
      if (s.status === 'ACTIVE') {
        active += 1;
        if (s.is_online) online += 1;
        if (s.role_id === 2) activeCashiers += 1;
      }
    }
    return { total: sessions.length, active, online, activeCashiers };
  }, [sessions]);

  const handleForceLogout = async (row: ActiveDeviceSession) => {
    const ok = window.confirm(
      `Putus sesi (Force Logout) akun "${row.user_name}" di terminal ${row.terminal_id} (${row.computer_name || row.ip_address})?\n\nPerangkat tersebut akan langsung keluar ke layar login.`,
    );
    if (!ok) return;

    setRevokingId(row.session_id);
    setFeedback(null);
    try {
      await posApi.revokeDeviceSession(row.session_id);
      setFeedback({
        type: 'ok',
        text: `Sesi "${row.user_name}" di ${row.terminal_id} (${row.computer_name || row.ip_address}) berhasil diputus.`,
      });
      await refetch();
    } catch (err) {
      setFeedback({
        type: 'err',
        text: err instanceof APIError ? err.message : 'Gagal memutus sesi perangkat.',
      });
    } finally {
      setRevokingId(null);
    }
  };

  return (
    <div className="space-y-4">
      {feedback && (
        <div
          className={`rounded-xl border px-4 py-2.5 text-xs font-semibold flex items-center justify-between gap-2 ${
            feedback.type === 'ok'
              ? 'bg-emerald-50 dark:bg-emerald-950/50 border-emerald-200 dark:border-emerald-800 text-emerald-800 dark:text-emerald-200'
              : 'bg-rose-50 dark:bg-rose-950/50 border-rose-200 dark:border-rose-800 text-rose-800 dark:text-rose-200'
          }`}
        >
          <span>{feedback.text}</span>
          <button type="button" onClick={() => setFeedback(null)}>
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      )}

      {/* KPI Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <div className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-3.5 shadow-sm">
          <div className="text-[11px] font-semibold text-slate-500">Sesi Aktif</div>
          <div className="mt-1 text-2xl font-extrabold text-indigo-600 dark:text-indigo-400">{stats.active}</div>
        </div>
        <div className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-3.5 shadow-sm">
          <div className="text-[11px] font-semibold text-slate-500">Online Real-Time (&lt;3 mnt)</div>
          <div className="mt-1 text-2xl font-extrabold text-emerald-600 dark:text-emerald-400">{stats.online}</div>
        </div>
        <div className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-3.5 shadow-sm">
          <div className="text-[11px] font-semibold text-slate-500">Kasir Terkunci (Single-Device)</div>
          <div className="mt-1 text-2xl font-extrabold text-amber-600 dark:text-amber-400">{stats.activeCashiers}</div>
        </div>
        <div className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-3.5 shadow-sm">
          <div className="text-[11px] font-semibold text-slate-500">Total Ditampilkan</div>
          <div className="mt-1 text-2xl font-extrabold text-slate-800 dark:text-white">{stats.total}</div>
        </div>
      </div>

      {/* Filter Toolbar */}
      <div className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 px-4 py-3 shadow-sm flex flex-wrap items-center justify-between gap-2 text-xs">
        <div className="flex flex-wrap items-center gap-2 flex-1">
          <div className="relative min-w-[220px] flex-1 max-w-sm">
            <Search className="h-3.5 w-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
            <input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Cari username, terminal, nama komputer, IP..."
              className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 dark:text-white pl-8 pr-7 py-1.5 text-xs focus:outline-none focus:ring-2 focus:ring-indigo-500"
            />
            {search && (
              <button
                type="button"
                onClick={() => setSearch('')}
                className="absolute right-2 top-1/2 -translate-y-1/2 text-slate-400"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            )}
          </div>

          <div className="inline-flex rounded-lg border border-slate-200 dark:border-slate-700 p-0.5 bg-slate-50 dark:bg-slate-800">
            <button
              type="button"
              onClick={() => setActiveOnly(true)}
              className={`px-3 py-1 rounded-md font-bold transition ${
                activeOnly
                  ? 'bg-indigo-600 text-white shadow-xs'
                  : 'text-slate-600 dark:text-slate-300 hover:text-slate-900'
              }`}
            >
              Sesi Aktif Saja
            </button>
            <button
              type="button"
              onClick={() => setActiveOnly(false)}
              className={`px-3 py-1 rounded-md font-bold transition ${
                !activeOnly
                  ? 'bg-indigo-600 text-white shadow-xs'
                  : 'text-slate-600 dark:text-slate-300 hover:text-slate-900'
              }`}
            >
              Semua Riwayat
            </button>
          </div>
        </div>

        <button
          type="button"
          onClick={() => void refetch()}
          disabled={isFetching}
          className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 dark:border-slate-700 px-3 py-1.5 font-bold text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800"
        >
          <RefreshCw className={`h-3.5 w-3.5 ${isFetching ? 'animate-spin' : ''}`} />
          Muat Ulang
        </button>
      </div>

      {/* Table */}
      <div className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-sm overflow-hidden">
        <div className="px-4 py-3 bg-slate-50 dark:bg-slate-800/80 border-b border-slate-200 dark:border-slate-800 text-xs font-bold text-slate-600 dark:text-slate-300 flex items-center justify-between gap-2">
          <span>MONITOR SESI TERMINAL &amp; PERANGKAT ({filtered.length})</span>
          <span className="text-[10px] font-medium text-slate-400">
            Kasir (role_id=2) terkunci 1 perangkat • Admin/Developer bebas multi-perangkat
          </span>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-xs">
            <thead className="bg-slate-50/70 dark:bg-slate-800/60 text-[11px] uppercase text-slate-500 dark:text-slate-400 border-b border-slate-200 dark:border-slate-800">
              <tr>
                <th className="py-2.5 pl-4 text-left">User &amp; Role</th>
                <th className="py-2.5 text-left">Terminal &amp; Komputer</th>
                <th className="py-2.5 text-left">IP Address</th>
                <th className="py-2.5 text-left">Login / Terakhir Aktif</th>
                <th className="py-2.5 text-center">Status</th>
                <th className="py-2.5 pr-4 text-right">Aksi</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
              {filtered.length === 0 ? (
                <tr>
                  <td colSpan={6} className="py-10 text-center text-slate-400">
                    Belum ada data sesi perangkat.
                  </td>
                </tr>
              ) : (
                filtered.map((s) => {
                  const isCurrent = Boolean(currentSessionId && s.session_id === currentSessionId);
                  const isActive = s.status === 'ACTIVE';
                  return (
                    <tr key={s.session_id} className="hover:bg-slate-50 dark:hover:bg-slate-800/40 transition">
                      <td className="py-2.5 pl-4">
                        <div className="flex items-center gap-1.5 flex-wrap">
                          <span className="font-bold text-slate-900 dark:text-white">{s.user_name}</span>
                          {isCurrent && (
                            <span className="px-1.5 py-0.5 rounded bg-indigo-100 dark:bg-indigo-950 text-indigo-700 dark:text-indigo-300 text-[10px] font-bold">
                              Sesi Ini
                            </span>
                          )}
                        </div>
                        <div className="mt-0.5 flex items-center gap-1.5">
                          <span className="text-[11px] text-slate-500 dark:text-slate-400">
                            {s.role_name || `Role #${s.role_id}`}
                          </span>
                          {s.role_id === 2 && (
                            <span className="inline-flex items-center gap-0.5 px-1.5 py-0.2 rounded bg-amber-100 dark:bg-amber-950/60 text-amber-800 dark:text-amber-300 text-[9px] font-bold">
                              <ShieldCheck className="h-2.5 w-2.5" /> 1-Device
                            </span>
                          )}
                        </div>
                      </td>
                      <td className="py-2.5">
                        <div className="flex items-center gap-1 font-mono font-bold text-slate-800 dark:text-slate-200">
                          <Monitor className="h-3.5 w-3.5 text-indigo-500 shrink-0" />
                          <span>{s.terminal_id}</span>
                        </div>
                        <div className="mt-0.5 flex items-center gap-1 text-[11px] text-slate-500 dark:text-slate-400">
                          <Laptop className="h-3 w-3 shrink-0" />
                          <span className="font-mono">{s.computer_name || '—'}</span>
                        </div>
                      </td>
                      <td className="py-2.5 font-mono text-[11px] text-slate-600 dark:text-slate-300">
                        {s.ip_address || '—'}
                      </td>
                      <td className="py-2.5 text-[11px] text-slate-600 dark:text-slate-300">
                        <div>Masuk: {fmtTime(s.login_at)}</div>
                        <div className="text-slate-400">Aktif: {fmtTime(s.last_seen_at)}</div>
                        {s.revoke_reason && (
                          <div className="mt-0.5 text-[10px] text-rose-500 dark:text-rose-400">
                            {s.revoke_reason}
                          </div>
                        )}
                      </td>
                      <td className="py-2.5 text-center">
                        {isActive ? (
                          s.is_online ? (
                            <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-emerald-100 dark:bg-emerald-950 text-emerald-800 dark:text-emerald-300 font-bold text-[10px]">
                              <Wifi className="h-3 w-3" /> Online
                            </span>
                          ) : (
                            <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-amber-100 dark:bg-amber-950 text-amber-800 dark:text-amber-300 font-bold text-[10px]">
                              <WifiOff className="h-3 w-3" /> Idle
                            </span>
                          )
                        ) : (
                          <span
                            className={`inline-block px-2.5 py-0.5 rounded-full font-bold text-[10px] ${
                              s.status === 'KICKED'
                                ? 'bg-rose-100 dark:bg-rose-950 text-rose-700 dark:text-rose-300'
                                : 'bg-slate-200 dark:bg-slate-800 text-slate-600 dark:text-slate-400'
                            }`}
                          >
                            {s.status}
                          </span>
                        )}
                      </td>
                      <td className="py-2.5 pr-4 text-right">
                        {isActive && !isCurrent ? (
                          <button
                            type="button"
                            disabled={revokingId === s.session_id}
                            onClick={() => void handleForceLogout(s)}
                            className="inline-flex items-center gap-1 rounded-lg bg-rose-50 hover:bg-rose-100 dark:bg-rose-950/60 dark:hover:bg-rose-900/70 border border-rose-200 dark:border-rose-800 text-rose-700 dark:text-rose-300 px-2.5 py-1 text-[11px] font-bold disabled:opacity-50"
                          >
                            <PowerOff className="h-3 w-3" />
                            {revokingId === s.session_id ? 'Memutus...' : 'Force Logout'}
                          </button>
                        ) : (
                          <span className="text-[10px] text-slate-400">{isCurrent ? 'Aktif (Anda)' : '—'}</span>
                        )}
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}