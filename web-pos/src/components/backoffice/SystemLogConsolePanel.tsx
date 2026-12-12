import { AppDateInput } from '../ui/AppDateInput';
import { getAppTodayIso } from '../../lib/regional';
import { useEffect, useMemo, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import {
  Activity,
  AlertOctagon,
  AlertTriangle,
  CheckCircle2,
  Copy,
  Database,
  FlaskConical,
  RefreshCw,
  ScrollText,
  Search,
  ShieldAlert,
  Terminal,
  Trash2,
  Zap,
} from 'lucide-react';
import { backofficeApi, type SystemLogRow } from '../../lib/backofficeApi';
import { APIError } from '../../lib/api';
import { exportDataGridToExcel, exportDataGridToPDF } from '../../lib/exportUtils';
import type { DataGridColumn } from '../../hooks/useDataGrid';
import { DataGridTable } from '../common/DataGridTable';
import { ExportButtons } from '../common/ExportButtons';

const todayStr = () => getAppTodayIso();
const daysAgoStr = (days: number) => {
  const d = new Date();
  d.setDate(d.getDate() - days);
  return d.toISOString().slice(0, 10);
};

const CATEGORY_TABS = [
  { id: 'ALL', label: 'Semua' },
  { id: 'ERRORS_ALL', label: 'Error / Critical' },
  { id: 'SECURITY', label: 'Security' },
  { id: 'AUTH', label: 'Auth / Login' },
  { id: 'TRANSACTION', label: 'Transaksi' },
  { id: 'SESSION', label: 'Shift / Kas' },
  { id: 'INVENTORY', label: 'Inventory' },
  { id: 'SETTINGS', label: 'Settings' },
  { id: 'SLOW_API', label: 'Slow API' },
  { id: 'SYSTEM', label: 'System' },
];

function categoryBadgeClass(cat: string): string {
  switch ((cat || '').toUpperCase()) {
    case 'CRITICAL':
    case 'ERROR':
    case 'CLIENT_ERROR':
      return 'bg-rose-100 dark:bg-rose-950/70 text-rose-700 dark:text-rose-300 border-rose-200 dark:border-rose-800';
    case 'SECURITY':
      return 'bg-fuchsia-100 dark:bg-fuchsia-950/70 text-fuchsia-700 dark:text-fuchsia-300 border-fuchsia-200 dark:border-fuchsia-800';
    case 'WARNING':
    case 'SLOW_API':
      return 'bg-amber-100 dark:bg-amber-950/70 text-amber-800 dark:text-amber-300 border-amber-200 dark:border-amber-800';
    case 'TRANSACTION':
    case 'SESSION':
      return 'bg-emerald-100 dark:bg-emerald-950/70 text-emerald-700 dark:text-emerald-300 border-emerald-200 dark:border-emerald-800';
    case 'AUTH':
      return 'bg-sky-100 dark:bg-sky-950/70 text-sky-700 dark:text-sky-300 border-sky-200 dark:border-sky-800';
    case 'SYSTEM':
      return 'bg-purple-100 dark:bg-purple-950/70 text-purple-700 dark:text-purple-300 border-purple-200 dark:border-purple-800';
    default:
      return 'bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 border-slate-200 dark:border-slate-700';
  }
}

/**
 * Modern Developer Maintenance Console migrating & optimizing legacy frmSystemLog.vb:
 * - Date range filter (default 7 days like legacy dtFrom/dtTo) + Category pills + Live search
 * - Live PostgreSQL diagnostics (table size, active connections, index count, error KPIs)
 * - Auto-refresh live tail (10s) + Synthetic Test Log emitter (Info / Error)
 * - Row Detail & Stack Trace Inspector (legacy gvLog_FocusedRowChanged -> memStackTrace) + 1-click Copy
 * - Retention cleanup (> 30 days) & Purge All (legacy btnClear_Click) — strictly role_id = 99
 */
export function SystemLogConsolePanel() {
  const [startDate, setStartDate] = useState(() => daysAgoStr(7));
  const [endDate, setEndDate] = useState(() => todayStr());
  const [category, setCategory] = useState('ALL');
  const [search, setSearch] = useState('');
  const [debouncedSearch, setDebouncedSearch] = useState('');
  const [autoRefresh, setAutoRefresh] = useState(true);
  const [selectedLog, setSelectedLog] = useState<SystemLogRow | null>(null);
  const [busyAction, setBusyAction] = useState(false);
  const [feedback, setFeedback] = useState<{ ok: boolean; text: string } | null>(null);

  useEffect(() => {
    const t = window.setTimeout(() => setDebouncedSearch(search.trim()), 250);
    return () => window.clearTimeout(t);
  }, [search]);

  const logsQ = useQuery({
    queryKey: ['bo-system-logs', startDate, endDate, category, debouncedSearch],
    queryFn: () =>
      backofficeApi.listSystemLogs({
        start_date: startDate,
        end_date: endDate,
        category,
        search: debouncedSearch,
        limit: 300,
      }),
    refetchInterval: autoRefresh ? 10_000 : false,
  });

  const rows = logsQ.data?.items ?? [];
  const summary = logsQ.data?.summary;

  // Auto-select first row so stack trace inspector stays populated like legacy gvLog_FocusedRowChanged
  useEffect(() => {
    if (rows.length === 0) {
      setSelectedLog(null);
      return;
    }
    if (!selectedLog || !rows.some((r) => r.log_id === selectedLog.log_id)) {
      setSelectedLog(rows[0]);
    }
  }, [rows, selectedLog]);

  const handleEmitTestLog = async (kind: 'info' | 'error') => {
    setBusyAction(true);
    setFeedback(null);
    try {
      const res = await backofficeApi.emitTestSystemLog(kind);
      setFeedback({ ok: true, text: res.message || 'Log uji berhasil ditulis ke public.t_system_log.' });
      void logsQ.refetch();
    } catch (err) {
      setFeedback({ ok: false, text: err instanceof APIError ? err.message : 'Gagal menulis log uji.' });
    } finally {
      setBusyAction(false);
    }
  };

  const handlePurge = async (purgeAll: boolean) => {
    const promptMsg = purgeAll
      ? 'Anda yakin ingin mengosongkan SEMUA data di public.t_system_log?'
      : 'Hapus seluruh log sistem yang berumur lebih dari 30 hari?';
    if (!window.confirm(promptMsg)) return;

    setBusyAction(true);
    setFeedback(null);
    try {
      const res = await backofficeApi.purgeSystemLogs(purgeAll ? { all: true } : { older_than_days: 30 });
      setFeedback({
        ok: true,
        text: `${res.deleted_rows} baris log berhasil dibersihkan dari public.t_system_log.`,
      });
      void logsQ.refetch();
    } catch (err) {
      setFeedback({ ok: false, text: err instanceof APIError ? err.message : 'Gagal membersihkan log.' });
    } finally {
      setBusyAction(false);
    }
  };

  const handleCopyDetail = async () => {
    if (!selectedLog) return;
    const text = [
      `LOG ID       : #${selectedLog.log_id}`,
      `WAKTU        : ${selectedLog.log_time}`,
      `KATEGORI     : ${selectedLog.event_category}`,
      `USER         : ${selectedLog.username}`,
      `MACHINE / IP : ${selectedLog.machine_name || '-'}`,
      `MODUL        : ${selectedLog.module_name}`,
      `APP VERSION  : ${selectedLog.app_version || '-'}`,
      `DESKRIPSI    : ${selectedLog.description || '-'}`,
      selectedLog.error_message ? `\nERROR MESSAGE:\n${selectedLog.error_message}` : '',
      selectedLog.stack_trace ? `\nSTACK TRACE / DIAGNOSTIC:\n${selectedLog.stack_trace}` : '',
    ]
      .filter(Boolean)
      .join('\n');
    try {
      await navigator.clipboard.writeText(text);
      setFeedback({ ok: true, text: `Detail Log #${selectedLog.log_id} disalin ke clipboard.` });
    } catch {
      setFeedback({ ok: false, text: 'Gagal menyalin ke clipboard.' });
    }
  };

  const cols: DataGridColumn<SystemLogRow>[] = useMemo(
    () => [
      {
        key: 'log_time',
        header: 'Waktu',
        width: 145,
        render: (r) => <span className="font-mono text-[11px] whitespace-nowrap">{r.log_time}</span>,
      },
      {
        key: 'event_category',
        header: 'Kategori',
        width: 110,
        render: (r) => (
          <span
            className={`inline-flex items-center px-2 py-0.5 rounded-full text-[10px] font-extrabold border ${categoryBadgeClass(r.event_category)}`}
          >
            {r.event_category || 'INFO'}
          </span>
        ),
      },
      {
        key: 'username',
        header: 'User',
        width: 100,
        render: (r) => <span className="font-semibold">{r.username || '-'}</span>,
      },
      {
        key: 'module_name',
        header: 'Modul / Sumber',
        width: 190,
        render: (r) => (
          <div className="min-w-0">
            <div className="font-semibold text-slate-800 dark:text-slate-100 truncate">{r.module_name}</div>
            {r.machine_name && <div className="text-[10px] font-mono text-slate-400 truncate">{r.machine_name}</div>}
          </div>
        ),
      },
      {
        key: 'description',
        header: 'Operasi / Deskripsi',
        render: (r) => (
          <div className="max-w-[340px]">
            <div className="truncate font-mono text-[11px]">{r.description || '-'}</div>
            {r.error_message && (
              <div className="truncate text-[11px] font-semibold text-rose-600 dark:text-rose-400 mt-0.5">
                {r.error_message}
              </div>
            )}
          </div>
        ),
      },
    ],
    [],
  );

  return (
    <div className="space-y-4">
      {/* Header & Top Actions */}
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-xl font-extrabold flex items-center gap-2 text-slate-900 dark:text-white">
            <ScrollText className="h-5 w-5 text-purple-600 dark:text-purple-400" />
            System Log &amp; Diagnostik Operasional (frmSystemLog)
          </h1>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
            Pencatatan asinkron otomatis ke <code className="font-mono">public.t_system_log</code> untuk transaksi POS,
            autentikasi, error API/panic, slow query (&gt;800ms), dan perubahan konfigurasi — khusus Developer (role_id = 99).
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            disabled={busyAction}
            onClick={() => void handleEmitTestLog('info')}
            className="inline-flex items-center gap-1.5 rounded-xl border border-indigo-200 dark:border-indigo-800 bg-indigo-50 dark:bg-indigo-950/50 hover:bg-indigo-100 text-indigo-700 dark:text-indigo-300 px-3 py-1.5 text-xs font-bold"
          >
            <FlaskConical className="h-3.5 w-3.5" /> Tes Catat Log
          </button>
          <button
            type="button"
            disabled={busyAction}
            onClick={() => void handleEmitTestLog('error')}
            className="inline-flex items-center gap-1.5 rounded-xl border border-rose-200 dark:border-rose-800 bg-rose-50 dark:bg-rose-950/50 hover:bg-rose-100 text-rose-700 dark:text-rose-300 px-3 py-1.5 text-xs font-bold"
          >
            <AlertOctagon className="h-3.5 w-3.5" /> Simulasi Error
          </button>
          <ExportButtons
            size="sm"
            disabled={rows.length === 0}
            onExportExcel={() =>
              exportDataGridToExcel(rows, cols, {
                title: 'System Log & Diagnostik (frmSystemLog)',
                subtitle: `Periode ${startDate} s/d ${endDate} • Kategori: ${category}`,
                fileName: `system-log_${startDate}_${endDate}`,
              })
            }
            onExportPdf={() =>
              exportDataGridToPDF(rows, cols, {
                title: 'System Log & Diagnostik (frmSystemLog)',
                subtitle: `Periode ${startDate} s/d ${endDate} • Kategori: ${category}`,
                fileName: `system-log_${startDate}_${endDate}`,
              })
            }
          />
        </div>
      </div>

      {feedback && (
        <div
          className={`rounded-xl border px-4 py-2.5 text-xs font-semibold flex items-center gap-2 ${
            feedback.ok
              ? 'bg-emerald-50 dark:bg-emerald-950/40 border-emerald-200 dark:border-emerald-800 text-emerald-800 dark:text-emerald-300'
              : 'bg-rose-50 dark:bg-rose-950/40 border-rose-200 dark:border-rose-800 text-rose-700 dark:text-rose-300'
          }`}
        >
          <CheckCircle2 className="h-4 w-4 shrink-0" />
          <span>{feedback.text}</span>
        </div>
      )}

      {/* KPI & Live PostgreSQL Health Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-5 gap-3 tabular-nums">
        <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-3.5 shadow-sm">
          <div className="flex items-center justify-between text-[11px] font-bold text-slate-500">
            <span>LOG RENTANG INI</span>
            <Activity className="h-4 w-4 text-indigo-500" />
          </div>
          <div className="text-2xl font-extrabold mt-1">{summary?.total_in_range ?? rows.length}</div>
          <div className="text-[10px] text-slate-400">Total DB: {summary?.total_all_rows ?? 0} baris</div>
        </div>

        <div className="rounded-2xl border border-rose-200 dark:border-rose-900/70 bg-white dark:bg-slate-900 p-3.5 shadow-sm">
          <div className="flex items-center justify-between text-[11px] font-bold text-rose-600 dark:text-rose-400">
            <span>ERROR / CRITICAL</span>
            <AlertOctagon className="h-4 w-4 text-rose-500" />
          </div>
          <div className="text-2xl font-extrabold text-rose-600 dark:text-rose-400 mt-1">
            {summary?.error_count ?? 0}
          </div>
          <div className="text-[10px] text-slate-400">Warning / Slow: {summary?.warning_count ?? 0}</div>
        </div>

        <div className="rounded-2xl border border-emerald-200 dark:border-emerald-900/70 bg-white dark:bg-slate-900 p-3.5 shadow-sm">
          <div className="flex items-center justify-between text-[11px] font-bold text-emerald-600 dark:text-emerald-400">
            <span>TRANSAKSI &amp; OPS</span>
            <Zap className="h-4 w-4 text-emerald-500" />
          </div>
          <div className="text-2xl font-extrabold text-emerald-700 dark:text-emerald-300 mt-1">
            {summary?.transaction_count ?? 0}
          </div>
          <div className="text-[10px] text-slate-400">POS, Shift &amp; Inventory</div>
        </div>

        <div className="rounded-2xl border border-sky-200 dark:border-sky-900/70 bg-white dark:bg-slate-900 p-3.5 shadow-sm">
          <div className="flex items-center justify-between text-[11px] font-bold text-sky-600 dark:text-sky-400">
            <span>AUTH &amp; SECURITY</span>
            <ShieldAlert className="h-4 w-4 text-sky-500" />
          </div>
          <div className="text-2xl font-extrabold text-sky-700 dark:text-sky-300 mt-1">
            {summary?.auth_security_count ?? 0}
          </div>
          <div className="text-[10px] text-slate-400">Login, PIN &amp; 401/403</div>
        </div>

        <div className="col-span-2 lg:col-span-1 rounded-2xl border border-purple-200 dark:border-purple-900/70 bg-white dark:bg-slate-900 p-3.5 shadow-sm">
          <div className="flex items-center justify-between text-[11px] font-bold text-purple-600 dark:text-purple-400">
            <span>KESEHATAN DB</span>
            <Database className="h-4 w-4 text-purple-500" />
          </div>
          <div className="text-lg font-extrabold text-purple-700 dark:text-purple-300 mt-1">
            {summary?.table_size_pretty || '-'}
          </div>
          <div className="text-[10px] text-slate-400">
            {summary?.indexes_count ?? 0} index • {summary?.db_active_connections ?? 0} koneksi aktif
          </div>
        </div>
      </div>

      {/* Filter & Maintenance Bar */}
      <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-3.5 space-y-3 shadow-sm text-xs">
        <div className="flex flex-wrap items-center justify-between gap-2.5">
          <div className="flex flex-wrap items-center gap-2">
            <div className="inline-flex rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 p-0.5 text-[11px] font-bold">
              {[
                { label: 'Hari Ini', s: todayStr(), e: todayStr() },
                { label: '7 Hari', s: daysAgoStr(7), e: todayStr() },
                { label: '30 Hari', s: daysAgoStr(30), e: todayStr() },
              ].map((p) => (
                <button
                  key={p.label}
                  type="button"
                  onClick={() => {
                    setStartDate(p.s);
                    setEndDate(p.e);
                  }}
                  className={`px-2.5 py-1 rounded-lg transition ${
                    startDate === p.s && endDate === p.e
                      ? 'bg-purple-600 text-white shadow-xs'
                      : 'text-slate-600 dark:text-slate-300'
                  }`}
                >
                  {p.label}
                </button>
              ))}
            </div>
            <AppDateInput
              value={startDate}
              onChange={(val) => setStartDate(val)}
              className="rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-2.5 py-1.5 text-xs"
            />
            <span className="text-slate-400">s/d</span>
            <AppDateInput
              value={endDate}
              onChange={(val) => setEndDate(val)}
              className="rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-2.5 py-1.5 text-xs"
            />
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <div className="relative flex-1 sm:flex-none">
              <Search className="h-3.5 w-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Cari user, modul, error, IP..."
                className="w-full sm:w-56 rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 pl-8 pr-3 py-1.5 text-xs focus:outline-none focus:ring-2 focus:ring-purple-500"
              />
            </div>

            <label className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 dark:border-slate-700 px-2.5 py-1.5 cursor-pointer font-semibold">
              <input
                type="checkbox"
                checked={autoRefresh}
                onChange={(e) => setAutoRefresh(e.target.checked)}
                className="rounded text-purple-600"
              />
              <span>Live (10s)</span>
            </label>

            <button
              type="button"
              onClick={() => void logsQ.refetch()}
              className="inline-flex items-center gap-1 rounded-xl border border-slate-300 dark:border-slate-700 px-3 py-1.5 font-semibold hover:bg-slate-50 dark:hover:bg-slate-800"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${logsQ.isFetching ? 'animate-spin' : ''}`} />
              Refresh
            </button>

            <button
              type="button"
              disabled={busyAction}
              onClick={() => void handlePurge(false)}
              className="inline-flex items-center gap-1 rounded-xl border border-amber-300 dark:border-amber-800 bg-amber-50 dark:bg-amber-950/40 text-amber-800 dark:text-amber-300 px-2.5 py-1.5 font-semibold"
              title="Hapus log berusia > 30 hari"
            >
              <Trash2 className="h-3.5 w-3.5" /> &gt;30 Hari
            </button>

            <button
              type="button"
              disabled={busyAction}
              onClick={() => void handlePurge(true)}
              className="inline-flex items-center gap-1 rounded-xl border border-rose-300 dark:border-rose-800 bg-rose-50 dark:bg-rose-950/40 text-rose-700 dark:text-rose-300 px-2.5 py-1.5 font-bold"
              title="Kosongkan semua log (legacy btnClear)"
            >
              <Trash2 className="h-3.5 w-3.5" /> Purge All
            </button>
          </div>
        </div>

        {/* Category Filter Pills */}
        <div className="flex flex-wrap gap-1.5 pt-1 border-t border-slate-100 dark:border-slate-800">
          {CATEGORY_TABS.map((t) => {
            const active = category === t.id;
            return (
              <button
                key={t.id}
                type="button"
                onClick={() => setCategory(t.id)}
                className={`px-2.5 py-1 rounded-full text-[11px] font-bold transition ${
                  active
                    ? 'bg-purple-600 text-white shadow-xs'
                    : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 hover:bg-slate-200 dark:hover:bg-slate-700'
                }`}
              >
                {t.label}
              </button>
            );
          })}
        </div>
      </div>

      {/* Master Grid + Stack Trace / Detail Inspector (Legacy frmSystemLog split view) */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-4">
        <div className="xl:col-span-8">
          <DataGridTable
            rows={rows}
            columns={cols}
            getRowId={(r) => r.log_id}
            loading={logsQ.isLoading}
            activeRowId={selectedLog?.log_id ?? null}
            onRowClick={(r) => setSelectedLog(r)}
            showInlineFilter={false}
            hideFooterExport
            maxHeight={520}
            emptyText="Belum ada log sistem pada filter/rentang tanggal ini. Klik 'Tes Catat Log' atau lakukan aktivitas di POS/Backoffice."
          />
        </div>

        <div className="xl:col-span-4 rounded-2xl border border-slate-200 dark:border-slate-800 bg-slate-950 text-slate-100 shadow-sm flex flex-col overflow-hidden min-h-[340px] max-h-[580px]">
          <div className="px-4 py-3 bg-slate-900 border-b border-slate-800 flex items-center justify-between gap-2">
            <div className="flex items-center gap-2 text-xs font-bold text-purple-300">
              <Terminal className="h-4 w-4" />
              <span>Inspector Detail &amp; Stack Trace</span>
            </div>
            {selectedLog && (
              <button
                type="button"
                onClick={() => void handleCopyDetail()}
                className="inline-flex items-center gap-1 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 px-2.5 py-1 text-[11px] font-semibold"
              >
                <Copy className="h-3 w-3" /> Salin
              </button>
            )}
          </div>

          {selectedLog ? (
            <div className="p-4 overflow-y-auto space-y-3 text-xs flex-1">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="font-mono font-bold text-slate-400">LOG #{selectedLog.log_id}</span>
                <span
                  className={`px-2 py-0.5 rounded-full text-[10px] font-extrabold border ${categoryBadgeClass(selectedLog.event_category)}`}
                >
                  {selectedLog.event_category}
                </span>
              </div>

              <dl className="grid grid-cols-2 gap-2 text-[11px] bg-slate-900/70 rounded-xl p-3 border border-slate-800">
                <div>
                  <dt className="text-slate-400">Waktu</dt>
                  <dd className="font-mono font-semibold text-white">{selectedLog.log_time}</dd>
                </div>
                <div>
                  <dt className="text-slate-400">User</dt>
                  <dd className="font-semibold text-white">{selectedLog.username || '-'}</dd>
                </div>
                <div>
                  <dt className="text-slate-400">Machine / IP</dt>
                  <dd className="font-mono text-slate-200 truncate">{selectedLog.machine_name || '-'}</dd>
                </div>
                <div>
                  <dt className="text-slate-400">App Version</dt>
                  <dd className="font-mono text-slate-200">{selectedLog.app_version || '-'}</dd>
                </div>
                <div className="col-span-2">
                  <dt className="text-slate-400">Modul</dt>
                  <dd className="font-semibold text-indigo-300">{selectedLog.module_name}</dd>
                </div>
              </dl>

              <div>
                <div className="text-[10px] font-bold uppercase tracking-wider text-slate-400 mb-1">
                  Deskripsi Operasi
                </div>
                <div className="rounded-xl bg-slate-900 border border-slate-800 p-2.5 font-mono text-[11px] text-slate-200 break-words">
                  {selectedLog.description || '-'}
                </div>
              </div>

              {selectedLog.error_message && (
                <div>
                  <div className="text-[10px] font-bold uppercase tracking-wider text-rose-400 mb-1 flex items-center gap-1">
                    <AlertTriangle className="h-3 w-3" /> Error Message
                  </div>
                  <pre className="rounded-xl bg-rose-950/50 border border-rose-800/70 p-2.5 font-mono text-[11px] text-rose-200 whitespace-pre-wrap break-words">
                    {selectedLog.error_message}
                  </pre>
                </div>
              )}

              <div>
                <div className="text-[10px] font-bold uppercase tracking-wider text-slate-400 mb-1">
                  Stack Trace / Context
                </div>
                <pre className="rounded-xl bg-black/50 border border-slate-800 p-2.5 font-mono text-[10px] text-emerald-300/90 whitespace-pre-wrap break-words max-h-56 overflow-y-auto">
                  {selectedLog.stack_trace || '(Tidak ada stack trace untuk event operasional normal)'}
                </pre>
              </div>
            </div>
          ) : (
            <div className="flex-1 flex items-center justify-center p-6 text-center text-xs text-slate-500">
              Pilih salah satu baris log di tabel sebelah kiri untuk melihat detail &amp; stack trace lengkap.
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
