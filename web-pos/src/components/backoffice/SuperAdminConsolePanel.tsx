import { useMemo, useState, type FormEvent, type KeyboardEvent } from 'react';
import { Link } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import {
  AlertTriangle,
  ArrowUpRight,
  CheckCircle2,
  Database,
  Eraser,
  ListTree,
  Lock,
  Play,
  Plus,
  RefreshCw,
  Rocket,
  ScrollText,
  ShieldAlert,
  ShieldCheck,
  Terminal,
  Trash2,
  Users,
  X,
} from 'lucide-react';
import { backofficeApi, type AppVersionRow, type QueryConsoleResult } from '../../lib/backofficeApi';
import { APIError } from '../../lib/api';
import { exportToExcel } from '../../lib/exportUtils';
import { DataGridTable } from '../common/DataGridTable';
import { type DataGridColumn, useDataGrid } from '../../hooks/useDataGrid';

export type SuperAdminSection = 'super-console' | 'updater' | 'query-console' | 'reset-transactions' | 'backup' | 'restore';

const SQL_PRESETS: Array<{ label: string; sql: string }> = [
  {
    label: '10 Ukuran Tabel Terbesar',
    sql: `SELECT relname AS table_name,
       pg_size_pretty(pg_total_relation_size(relid)) AS total_size,
       n_live_tup AS est_rows
FROM pg_stat_user_tables
ORDER BY pg_total_relation_size(relid) DESC
LIMIT 10;`,
  },
  {
    label: 'Koneksi Database Aktif',
    sql: `SELECT pid, usename, application_name, client_addr, state,
       TO_CHAR(state_change AT TIME ZONE 'Asia/Jakarta', 'HH24:MI:SS') AS changed_at,
       LEFT(query, 100) AS current_query
FROM pg_stat_activity
WHERE datname = current_database()
ORDER BY state_change DESC NULLS LAST;`,
  },
  {
    label: 'Daftar Role & Jumlah User',
    sql: `SELECT r.role_id, r.role_name, COUNT(u.user_id) AS total_users
FROM public.t_user_role r
LEFT JOIN public.t_user u ON u.role_id = r.role_id
GROUP BY r.role_id, r.role_name
ORDER BY r.role_id ASC;`,
  },
  {
    label: '15 System Log Terbaru',
    sql: `SELECT log_id, TO_CHAR(log_date, 'YYYY-MM-DD HH24:MI:SS') AS log_date,
       event_category, username, module_name, LEFT(description, 120) AS description
FROM public.t_system_log
ORDER BY log_id DESC
LIMIT 15;`,
  },
];

function detectDangerousSQL(sql: string): boolean {
  const cleaned = sql.replace(/--.*$/gm, '').replace(/\/\*[\s\S]*?\*\//g, '').trim();
  if (!cleaned) return false;
  const firstWord = (cleaned.split(/\s+/)[0] || '').toUpperCase();
  if (!['SELECT', 'SHOW', 'EXPLAIN', 'VALUES', 'TABLE', 'WITH'].includes(firstWord)) {
    return true;
  }
  return /\b(INSERT|UPDATE|DELETE|TRUNCATE|DROP|ALTER|CREATE)\b/i.test(cleaned);
}

/**
 * Porting penuh Super Admin Console dari frmMDI.vb (#Region "9. Developer Tools"):
 * - Hub Utama SUPER ADMIN CONSOLE (7 modul Developer Mode)
 * - Manajemen Updater (frmEntryUpdate -> public.t_app_version)
 * - SQL Query Console (frmQueryConsole -> SELECT read-only tx & DML dengan konfirmasi + audit SQL_READ/SQL_EXECUTE_DANGER)
 * - RESET TRANSACTION DATA (PerformResetData -> verifikasi password Super Admin asli + frasa konfirmasi)
 */
export function SuperAdminConsolePanel({ mode }: { mode: SuperAdminSection }) {
  const [feedback, setFeedback] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  // --- Updater State (frmEntryUpdate) ---
  const [verNumber, setVerNumber] = useState('2.1.0.0');
  const [dlUrl, setDlUrl] = useState('https://apisygma.sygmacorp.com/update_syspro/exapos/Retail.zip');
  const [relNote, setRelNote] = useState('');
  const [isMandatory, setIsMandatory] = useState(false);
  const [savingVer, setSavingVer] = useState(false);

  // --- SQL Query Console State (frmQueryConsole) ---
  const [sqlText, setSqlText] = useState(SQL_PRESETS[0].sql);
  const [maxRows, setMaxRows] = useState(200);
  const [runningSql, setRunningSql] = useState(false);
  const [sqlResult, setSqlResult] = useState<QueryConsoleResult | null>(null);
  const [confirmDmlOpen, setConfirmDmlOpen] = useState(false);

  // --- Reset Transaction Data State (ACTION_RESET) ---
  const [resetPhrase, setResetPhrase] = useState('');
  const [resetPassword, setResetPassword] = useState('');
  const [resetExecuting, setResetExecuting] = useState(false);

  const versionsQ = useQuery({
    queryKey: ['bo-dev-app-versions'],
    queryFn: backofficeApi.listAppVersions,
    enabled: mode === 'updater' || mode === 'super-console',
  });

  const resetPreviewQ = useQuery({
    queryKey: ['bo-dev-reset-preview'],
    queryFn: backofficeApi.previewResetTransactions,
    enabled: mode === 'reset-transactions' || mode === 'super-console',
  });

  const isWriteQuery = useMemo(() => detectDangerousSQL(sqlText), [sqlText]);

  const handlePublishVersion = async (e: FormEvent) => {
    e.preventDefault();
    setFeedback(null);
    setSavingVer(true);
    try {
      const created = await backofficeApi.createAppVersion({
        version_number: verNumber.trim(),
        download_url: dlUrl.trim(),
        release_note: relNote.trim(),
        is_mandatory: isMandatory,
        is_active: true,
      });
      setFeedback({ type: 'ok', text: `Versi ${created.version_number} berhasil dirilis ke public.t_app_version.` });
      setRelNote('');
      void versionsQ.refetch();
    } catch (err) {
      setFeedback({ type: 'err', text: err instanceof APIError ? err.message : 'Gagal merilis versi aplikasi.' });
    } finally {
      setSavingVer(false);
    }
  };

  const runSqlNow = async (allowWrite: boolean) => {
    if (!sqlText.trim()) return;
    setFeedback(null);
    setRunningSql(true);
    setConfirmDmlOpen(false);
    try {
      const res = await backofficeApi.executeQueryConsole({
        sql: sqlText,
        allow_write: allowWrite,
        max_rows: maxRows,
      });
      setSqlResult(res);
      if (res.mode === 'WRITE') {
        setFeedback({
          type: 'ok',
          text: `Perintah SQL berhasil dieksekusi (${res.command_tag}, baris terdampak: ${res.affected_rows}, ${res.duration_ms} ms). Tercatat di t_system_log (SQL_EXECUTE_DANGER).`,
        });
      }
    } catch (err) {
      setFeedback({ type: 'err', text: err instanceof APIError ? err.message : 'SQL Error saat mengeksekusi query.' });
    } finally {
      setRunningSql(false);
    }
  };

  const handleTriggerExecuteSql = () => {
    if (!sqlText.trim()) return;
    if (isWriteQuery) {
      setConfirmDmlOpen(true);
      return;
    }
    void runSqlNow(false);
  };

  const handleEditorKeyDown = (e: KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === 'F5' || ((e.ctrlKey || e.metaKey) && e.key === 'Enter')) {
      e.preventDefault();
      handleTriggerExecuteSql();
    }
  };

  const handleExportSqlResult = () => {
    if (!sqlResult || sqlResult.columns.length === 0 || sqlResult.rows.length === 0) return;
    const mapped = sqlResult.rows.map((row) => {
      const obj: Record<string, unknown> = {};
      sqlResult.columns.forEach((col, i) => {
        obj[col] = row[i] === null || row[i] === undefined ? '' : String(row[i]);
      });
      return obj;
    });
    exportToExcel({
      title: 'Hasil SQL Query Console',
      fileName: 'sql-query-result',
      rows: mapped,
      columns: sqlResult.columns.map((c) => ({ key: c, header: c })),
    });
  };

  const handleResetTransactions = async (e: FormEvent) => {
    e.preventDefault();
    setFeedback(null);
    if (resetPhrase.trim() !== 'RESET TRANSAKSI') {
      setFeedback({ type: 'err', text: 'Ketik tepat frasa konfirmasi: RESET TRANSAKSI' });
      return;
    }
    if (!resetPassword) {
      setFeedback({ type: 'err', text: 'Masukkan password Super Admin Anda untuk verifikasi keamanan.' });
      return;
    }
    setResetExecuting(true);
    try {
      const res = await backofficeApi.resetTransactions({
        password: resetPassword,
        confirm_phrase: resetPhrase.trim(),
      });
      setFeedback({
        type: 'ok',
        text: `${res.message} (Tabel: ${res.truncated_tables.join(', ') || 'tidak ada baris'})`,
      });
      setResetPhrase('');
      setResetPassword('');
      void resetPreviewQ.refetch();
    } catch (err) {
      setFeedback({ type: 'err', text: err instanceof APIError ? err.message : 'Gagal menjalankan reset transaksi.' });
    } finally {
      setResetExecuting(false);
    }
  };

  const consoleTools = [
    {
      title: 'Manajemen Updater',
      legacy: 'frmEntryUpdate',
      desc: 'Kelola rilis versi aplikasi, catatan pembaruan, dan paket update di public.t_app_version.',
      to: '/backoffice/settings/updater',
      icon: Rocket,
      badge: `${versionsQ.data?.count ?? 0} versi`,
      tone: 'indigo',
    },
    {
      title: 'Manajemen Menu',
      legacy: 'frmMasterMenu',
      desc: 'Atur pohon navigasi t_menu, urutan, ikon, dan pemetaan rute Web/Mobile.',
      to: '/backoffice/menus',
      icon: ListTree,
      badge: 't_menu',
      tone: 'indigo',
    },
    {
      title: 'Matrix Hak Akses',
      legacy: 'frmSettingAkses',
      desc: 'Buat role baru (Gudang/Supervisor/Finance) & atur matriks CRUD menu per role.',
      to: '/backoffice/role-access',
      icon: ShieldCheck,
      badge: 't_role_menu_access',
      tone: 'indigo',
    },
    {
      title: 'Manajemen User',
      legacy: 'frmMasterUser',
      desc: 'Kelola pengguna, PIN 6 digit kasir, reset kredensial, dan scope hierarki NullMeansAll.',
      to: '/backoffice/users',
      icon: Users,
      badge: 't_user',
      tone: 'indigo',
    },
    {
      title: 'System Error Logs',
      legacy: 'frmSystemLog',
      desc: 'Monitor telemetri real-time, error API/SQL, ukuran tabel log, dan pembersihan terindeks.',
      to: '/backoffice/settings/system-log',
      icon: ScrollText,
      badge: 't_system_log',
      tone: 'indigo',
    },
    {
      title: 'SQL Query Console',
      legacy: 'frmQueryConsole',
      desc: 'Eksekusi query diagnostik PostgreSQL langsung dari browser dengan proteksi transaksi & audit.',
      to: '/backoffice/settings/query-console',
      icon: Terminal,
      badge: 'F5 Execute',
      tone: 'amber',
    },
    {
      title: 'RESET TRANSACTION DATA',
      legacy: 'ACTION_RESET',
      desc: 'Bersihkan tabel transaksi uji coba (Data Master Produk, User, Menu & Customer tetap AMAN).',
      to: '/backoffice/settings/reset-transactions',
      icon: Trash2,
      badge: 'Danger Zone',
      tone: 'rose',
    },
  ];

  const versionColumns = useMemo<DataGridColumn<AppVersionRow>[]>(
    () => [
      {
        key: 'version_number',
        header: 'Versi',
        render: (v) => (
          <span className="font-mono font-bold text-indigo-600 dark:text-indigo-400">{v.version_number}</span>
        ),
      },
      {
        key: 'release_date',
        header: 'Tanggal Rilis',
        accessor: (v) => `${v.release_date || '-'} ${v.created_by || ''}`,
        render: (v) => (
          <div className="text-slate-600 dark:text-slate-300 whitespace-nowrap">
            <div>{v.release_date || '-'}</div>
            <div className="text-[10px] text-slate-400">oleh {v.created_by || '-'}</div>
          </div>
        ),
      },
      {
        key: 'release_note',
        header: 'Catatan & Paket',
        accessor: (v) => `${v.release_note || ''} ${v.download_url || ''}`,
        render: (v) => (
          <div className="max-w-xs">
            <div className="text-slate-800 dark:text-slate-200 whitespace-pre-line">{v.release_note || '-'}</div>
            <div className="text-[10px] font-mono text-slate-400 truncate" title={v.download_url}>
              {v.download_url}
            </div>
          </div>
        ),
      },
      {
        key: 'is_mandatory',
        header: 'Mandatory',
        align: 'center',
        accessor: (v) => (v.is_mandatory ? 'Wajib' : 'Opsional'),
        render: (v) => (
          <button
            type="button"
            onClick={async (e) => {
              e.stopPropagation();
              await backofficeApi.updateAppVersionFlags(v.id, { is_mandatory: !v.is_mandatory });
              void versionsQ.refetch();
            }}
            className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${
              v.is_mandatory
                ? 'bg-rose-100 dark:bg-rose-950 text-rose-700 dark:text-rose-300'
                : 'bg-slate-100 dark:bg-slate-800 text-slate-500'
            }`}
          >
            {v.is_mandatory ? 'Wajib' : 'Opsional'}
          </button>
        ),
      },
      {
        key: 'is_active',
        header: 'Status',
        align: 'center',
        accessor: (v) => (v.is_active ? 'Aktif' : 'Arsip'),
        render: (v) => (
          <button
            type="button"
            onClick={async (e) => {
              e.stopPropagation();
              await backofficeApi.updateAppVersionFlags(v.id, { is_active: !v.is_active });
              void versionsQ.refetch();
            }}
            className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${
              v.is_active
                ? 'bg-emerald-100 dark:bg-emerald-950 text-emerald-700 dark:text-emerald-300'
                : 'bg-slate-200 dark:bg-slate-800 text-slate-500'
            }`}
          >
            {v.is_active ? 'Aktif' : 'Arsip'}
          </button>
        ),
      },
    ],
    [versionsQ],
  );

  const versionGrid = useDataGrid({
    rows: versionsQ.data?.items ?? [],
    columns: versionColumns,
    getRowId: (v) => v.id,
    pageSize: 50,
  });

  type SqlGridRow = { _idx: number; values: unknown[] };
  const sqlGridRows = useMemo<SqlGridRow[]>(
    () => (sqlResult?.rows ?? []).map((values, idx) => ({ _idx: idx + 1, values })),
    [sqlResult],
  );
  const sqlGridColumns = useMemo<DataGridColumn<SqlGridRow>[]>(() => {
    const cols = sqlResult?.columns ?? [];
    if (cols.length === 0) return [];
    return [
      {
        key: '_idx',
        header: '#',
        render: (r) => <span className="font-mono text-slate-400">{r._idx}</span>,
      },
      ...cols.map((col, cIdx) => ({
        key: `col_${cIdx}_${col}`,
        header: col,
        accessor: (r: SqlGridRow) => {
          const cell = r.values[cIdx];
          if (cell === null || cell === undefined) return 'NULL';
          return typeof cell === 'object' ? JSON.stringify(cell) : String(cell);
        },
        render: (r: SqlGridRow) => {
          const cell = r.values[cIdx];
          return (
            <span className="font-mono text-[11px] block max-w-xs truncate">
              {cell === null || cell === undefined ? (
                <span className="italic text-slate-400">NULL</span>
              ) : typeof cell === 'object' ? (
                JSON.stringify(cell)
              ) : (
                String(cell)
              )}
            </span>
          );
        },
      })),
    ];
  }, [sqlResult?.columns]);

  const sqlGrid = useDataGrid({
    rows: sqlGridRows,
    columns: sqlGridColumns,
    getRowId: (r) => r._idx,
    pageSize: 100,
  });

  return (
    <div className="space-y-5">
      {/* Red Developer Maintenance Banner matching frmMDI.vb ApplyDeveloperModeState() */}
      <div className="rounded-2xl bg-gradient-to-r from-rose-600 via-red-600 to-purple-800 text-white px-5 py-4 shadow-md flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <div className="h-10 w-10 rounded-xl bg-white/15 backdrop-blur-xs flex items-center justify-center shrink-0">
            <Terminal className="h-5 w-5 text-white" />
          </div>
          <div>
            <div className="flex items-center gap-2 flex-wrap">
              <span className="text-[10px] font-extrabold uppercase tracking-widest px-2 py-0.5 rounded bg-black/30">
                MODE: SUPER DEVELOPER (Maintenance)
              </span>
              <span className="text-[11px] text-rose-100 font-mono">role_id = 99</span>
            </div>
            <h1 className="text-lg sm:text-xl font-extrabold mt-0.5">SUPER ADMIN CONSOLE</h1>
          </div>
        </div>
        {mode !== 'super-console' && (
          <Link
            to="/backoffice/settings/super-console"
            className="px-3.5 py-2 rounded-xl bg-white/15 hover:bg-white/25 text-white text-xs font-bold transition"
          >
            ← Semua Modul Console
          </Link>
        )}
      </div>

      {feedback && (
        <div
          className={`rounded-xl px-4 py-3 text-xs font-semibold flex items-center justify-between gap-2 border ${
            feedback.type === 'ok'
              ? 'bg-emerald-50 dark:bg-emerald-950/50 border-emerald-200 dark:border-emerald-800 text-emerald-800 dark:text-emerald-200'
              : 'bg-rose-50 dark:bg-rose-950/50 border-rose-200 dark:border-rose-800 text-rose-700 dark:text-rose-200'
          }`}
        >
          <span>{feedback.text}</span>
          <button type="button" onClick={() => setFeedback(null)}>
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      )}

      {/* 1. HUB OVERVIEW (super-console / backup / restore) */}
      {(mode === 'super-console' || mode === 'backup' || mode === 'restore') && (
        <div className="space-y-5">
          {(mode === 'backup' || mode === 'restore') && (
            <div className="rounded-2xl border border-indigo-200 dark:border-indigo-800 bg-indigo-50/70 dark:bg-indigo-950/40 p-5 text-xs space-y-2">
              <div className="font-bold text-sm text-indigo-900 dark:text-indigo-200 flex items-center gap-2">
                <Database className="h-4 w-4" />
                {mode === 'backup' ? 'Backup Database PostgreSQL (frmBackupDB)' : 'Restore Database PostgreSQL (frmRestoreDB)'}
              </div>
              <p className="text-slate-600 dark:text-slate-300">
                Database aktif: <code className="font-mono font-bold">db_syaamil_store_20240308_20260520</code> pada{' '}
                <code className="font-mono">localhost:5434</code>. Gunakan perintah standar PostgreSQL 16 berikut di server:
              </p>
              <pre className="rounded-xl bg-slate-950 text-emerald-300 p-3 font-mono text-[11px] overflow-x-auto">
                {mode === 'backup'
                  ? `pg_dump -h localhost -p 5434 -U postgres -Fc -f "backup_syspro_$(Get-Date -Format yyyyMMdd_HHmm).backup" db_syaamil_store_20240308_20260520`
                  : `pg_restore -h localhost -p 5434 -U postgres -d db_syaamil_store_20240308_20260520 --clean --if-exists "nama_file.backup"`}
              </pre>
            </div>
          )}

          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
            {consoleTools.map((tool) => {
              const Icon = tool.icon;
              const borderCls =
                tool.tone === 'rose'
                  ? 'border-rose-200 dark:border-rose-800/80 hover:border-rose-400'
                  : tool.tone === 'amber'
                    ? 'border-amber-200 dark:border-amber-800/80 hover:border-amber-400'
                    : 'border-slate-200 dark:border-slate-800 hover:border-indigo-400';
              return (
                <Link
                  key={tool.to}
                  to={tool.to}
                  className={`group rounded-2xl bg-white dark:bg-slate-900 border ${borderCls} p-5 shadow-sm transition flex flex-col justify-between gap-3`}
                >
                  <div className="space-y-2">
                    <div className="flex items-center justify-between gap-2">
                      <div
                        className={`h-9 w-9 rounded-xl flex items-center justify-center ${
                          tool.tone === 'rose'
                            ? 'bg-rose-100 dark:bg-rose-950 text-rose-600 dark:text-rose-400'
                            : tool.tone === 'amber'
                              ? 'bg-amber-100 dark:bg-amber-950 text-amber-700 dark:text-amber-400'
                              : 'bg-indigo-100 dark:bg-indigo-950 text-indigo-600 dark:text-indigo-400'
                        }`}
                      >
                        <Icon className="h-4 w-4" />
                      </div>
                      <span className="font-mono text-[10px] font-bold px-2 py-0.5 rounded-full bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300">
                        {tool.legacy}
                      </span>
                    </div>
                    <h3 className="font-extrabold text-sm text-slate-900 dark:text-white group-hover:text-indigo-600 dark:group-hover:text-indigo-400 flex items-center gap-1">
                      {tool.title}
                      <ArrowUpRight className="h-3.5 w-3.5 opacity-0 group-hover:opacity-100 transition" />
                    </h3>
                    <p className="text-xs text-slate-500 dark:text-slate-400 leading-relaxed">{tool.desc}</p>
                  </div>
                  <div className="text-[11px] font-bold text-indigo-600 dark:text-indigo-400">{tool.badge}</div>
                </Link>
              );
            })}
          </div>
        </div>
      )}

      {/* 2. MANAJEMEN UPDATER (frmEntryUpdate -> public.t_app_version) */}
      {mode === 'updater' && (
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-5 text-xs">
          <form
            onSubmit={handlePublishVersion}
            className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-5 shadow-sm space-y-4 h-fit"
          >
            <div className="flex items-center gap-2 font-extrabold text-sm text-slate-900 dark:text-white">
              <Rocket className="h-4 w-4 text-indigo-600 dark:text-indigo-400" />
              Rilis Versi Baru (`frmEntryUpdate`)
            </div>
            <div>
              <label className="font-semibold text-slate-600 dark:text-slate-300">Nomor Versi *</label>
              <input
                required
                maxLength={20}
                value={verNumber}
                onChange={(e) => setVerNumber(e.target.value)}
                placeholder="2.1.0.0"
                className="mt-1 w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 dark:text-white px-3 py-2 font-mono"
              />
            </div>
            <div>
              <label className="font-semibold text-slate-600 dark:text-slate-300">Download URL Paket *</label>
              <input
                required
                value={dlUrl}
                onChange={(e) => setDlUrl(e.target.value)}
                placeholder="https://..."
                className="mt-1 w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 dark:text-white px-3 py-2 font-mono text-[11px]"
              />
            </div>
            <div>
              <label className="font-semibold text-slate-600 dark:text-slate-300">Catatan Rilis (Release Note)</label>
              <textarea
                rows={3}
                value={relNote}
                onChange={(e) => setRelNote(e.target.value)}
                placeholder="Perbaikan performa kasir, penambahan fitur..."
                className="mt-1 w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 dark:text-white px-3 py-2"
              />
            </div>
            <label className="inline-flex items-center gap-2 font-semibold text-slate-700 dark:text-slate-200 cursor-pointer">
              <input
                type="checkbox"
                checked={isMandatory}
                onChange={(e) => setIsMandatory(e.target.checked)}
                className="rounded border-slate-300 text-rose-600"
              />
              Wajib Update (Mandatory Release)
            </label>
            <button
              type="submit"
              disabled={savingVer}
              className="w-full py-2.5 rounded-xl bg-indigo-600 hover:bg-indigo-700 disabled:opacity-50 text-white font-bold flex items-center justify-center gap-1.5 shadow-sm"
            >
              <Plus className="h-4 w-4" />
              {savingVer ? 'Menyimpan Rilis...' : 'Rilis Versi Ini'}
            </button>
          </form>

          <div className="lg:col-span-2 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-sm overflow-hidden">
            <div className="px-4 py-3 bg-slate-50 dark:bg-slate-800/80 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
              <span className="font-bold text-slate-700 dark:text-slate-200">
                RIWAYAT RILIS (`public.t_app_version` — {versionsQ.data?.count ?? 0})
              </span>
              <button
                type="button"
                onClick={() => void versionsQ.refetch()}
                className="p-1.5 rounded-lg hover:bg-slate-200 dark:hover:bg-slate-700"
              >
                <RefreshCw className={`h-3.5 w-3.5 ${versionsQ.isFetching ? 'animate-spin' : ''}`} />
              </button>
            </div>
            <DataGridTable
              rows={versionGrid.visibleRows}
              exportRows={versionGrid.sortedRows}
              columns={versionColumns}
              getRowId={(v) => v.id}
              loading={versionsQ.isLoading}
              sortKey={versionGrid.sortKey}
              sortDir={versionGrid.sortDir}
              onSort={versionGrid.toggleSort}
              showInlineFilter
              columnFilters={versionGrid.columnFilters}
              onColumnFilterChange={versionGrid.setColumnFilter}
              hasMore={versionGrid.hasMore}
              onLoadMore={versionGrid.loadMore}
              emptyText="Belum ada riwayat rilis aplikasi."
              hideFooterExport
            />
          </div>
        </div>
      )}

      {/* 3. SQL QUERY CONSOLE (frmQueryConsole.vb) */}
      {mode === 'query-console' && (
        <div className="space-y-4 text-xs">
          <div className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-5 shadow-sm space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2 font-extrabold text-sm text-slate-900 dark:text-white">
                <Terminal className="h-4 w-4 text-amber-600 dark:text-amber-400" />
                SQL Query Console (`frmQueryConsole`)
              </div>
              <div className="flex flex-wrap items-center gap-1.5">
                {SQL_PRESETS.map((p) => (
                  <button
                    key={p.label}
                    type="button"
                    onClick={() => setSqlText(p.sql)}
                    className="px-2.5 py-1 rounded-lg bg-slate-100 dark:bg-slate-800 hover:bg-indigo-50 dark:hover:bg-indigo-950/60 text-slate-700 dark:text-slate-300 text-[11px] font-semibold"
                  >
                    {p.label}
                  </button>
                ))}
              </div>
            </div>

            <textarea
              rows={7}
              value={sqlText}
              onChange={(e) => setSqlText(e.target.value)}
              onKeyDown={handleEditorKeyDown}
              spellCheck={false}
              placeholder="SELECT * FROM public.t_produk LIMIT 20;"
              className="w-full rounded-xl bg-slate-950 text-emerald-300 border border-slate-800 p-3.5 font-mono text-xs leading-relaxed focus:outline-none focus:border-indigo-500"
            />

            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex flex-wrap items-center gap-3">
                <span
                  className={`px-2.5 py-1 rounded-full text-[10px] font-extrabold ${
                    isWriteQuery
                      ? 'bg-rose-100 dark:bg-rose-950 text-rose-700 dark:text-rose-300'
                      : 'bg-emerald-100 dark:bg-emerald-950 text-emerald-700 dark:text-emerald-300'
                  }`}
                >
                  {isWriteQuery ? 'MODE TULIS (DML — Butuh Konfirmasi & Audit)' : 'MODE BACA AMAN (Read-Only Tx)'}
                </span>
                <label className="inline-flex items-center gap-1.5 text-slate-600 dark:text-slate-300 font-semibold">
                  Batas Baris:
                  <select
                    value={maxRows}
                    onChange={(e) => setMaxRows(Number(e.target.value))}
                    className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-2 py-1"
                  >
                    <option value={100}>100</option>
                    <option value={200}>200</option>
                    <option value={500}>500</option>
                    <option value={1000}>1000</option>
                  </select>
                </label>
              </div>

              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => {
                    setSqlText('');
                    setSqlResult(null);
                  }}
                  className="px-3.5 py-2 rounded-xl border border-slate-300 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 font-semibold inline-flex items-center gap-1.5"
                >
                  <Eraser className="h-3.5 w-3.5" /> Bersihkan
                </button>
                <button
                  type="button"
                  disabled={runningSql || !sqlText.trim()}
                  onClick={handleTriggerExecuteSql}
                  className="px-5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 text-white font-bold inline-flex items-center gap-1.5 shadow-sm"
                >
                  <Play className="h-3.5 w-3.5" />
                  {runningSql ? 'Executing...' : 'Execute (F5)'}
                </button>
              </div>
            </div>
          </div>

          {sqlResult && (
            <div className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-sm overflow-hidden">
              <div className="px-4 py-3 bg-slate-50 dark:bg-slate-800/80 border-b border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2 font-bold text-slate-700 dark:text-slate-200">
                  <CheckCircle2 className="h-4 w-4 text-emerald-500" />
                  <span>
                    {sqlResult.mode === 'READ'
                      ? `Success • Rows retrieved: ${sqlResult.row_count}${sqlResult.truncated ? ' (dibatasi)' : ''}`
                      : `Execution Successful • ${sqlResult.command_tag} (Affected: ${sqlResult.affected_rows})`}
                  </span>
                  <span className="font-mono text-[11px] text-slate-400">({sqlResult.duration_ms} ms)</span>
                </div>
                {sqlResult.columns.length > 0 && sqlResult.rows.length > 0 && (
                  <button
                    type="button"
                    onClick={handleExportSqlResult}
                    className="px-3 py-1 rounded-lg bg-indigo-50 dark:bg-indigo-950 text-indigo-700 dark:text-indigo-300 font-bold text-[11px]"
                  >
                    Export Excel
                  </button>
                )}
              </div>

              {sqlResult.columns.length > 0 && (
                <DataGridTable
                  rows={sqlGrid.visibleRows}
                  exportRows={sqlGrid.sortedRows}
                  columns={sqlGridColumns}
                  getRowId={(r) => r._idx}
                  sortKey={sqlGrid.sortKey}
                  sortDir={sqlGrid.sortDir}
                  onSort={sqlGrid.toggleSort}
                  showInlineFilter
                  columnFilters={sqlGrid.columnFilters}
                  onColumnFilterChange={sqlGrid.setColumnFilter}
                  maxHeight={460}
                  hasMore={sqlGrid.hasMore}
                  onLoadMore={sqlGrid.loadMore}
                  emptyText="Query tidak mengembalikan baris."
                  hideFooterExport
                />
              )}
            </div>
          )}
        </div>
      )}

      {/* 4. RESET TRANSACTION DATA (frmMDI.vb PerformResetData) */}
      {mode === 'reset-transactions' && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-5 text-xs">
          <div className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-5 shadow-sm space-y-4">
            <div className="flex items-center justify-between">
              <h2 className="font-extrabold text-sm text-slate-900 dark:text-white">
                Inspeksi Baris Tabel Saat Ini
              </h2>
              <button
                type="button"
                onClick={() => void resetPreviewQ.refetch()}
                className="p-1.5 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800"
              >
                <RefreshCw className={`h-3.5 w-3.5 ${resetPreviewQ.isFetching ? 'animate-spin' : ''}`} />
              </button>
            </div>

            <div>
              <div className="text-[11px] font-bold uppercase text-rose-600 dark:text-rose-400 mb-2">
                Tabel Transaksi yang Akan Di-TRUNCATE (`PerformResetData`)
              </div>
              <div className="space-y-1.5">
                {(resetPreviewQ.data?.transaction_tables ?? []).map((t) => (
                  <div
                    key={t.table_name}
                    className="flex items-center justify-between rounded-xl bg-rose-50/70 dark:bg-rose-950/30 border border-rose-200/70 dark:border-rose-900/60 px-3 py-2"
                  >
                    <span className="font-mono font-semibold text-slate-800 dark:text-slate-200">{t.table_name}</span>
                    <span className="font-mono font-bold text-rose-700 dark:text-rose-300">
                      {t.exists ? `${t.row_count.toLocaleString('id-ID')} baris` : 'tidak ada tabel'}
                    </span>
                  </div>
                ))}
              </div>
            </div>

            <div>
              <div className="text-[11px] font-bold uppercase text-emerald-600 dark:text-emerald-400 mb-2">
                Data Master yang Dijamin TETAP AMAN (Tidak Disentuh)
              </div>
              <div className="grid grid-cols-2 gap-1.5">
                {(resetPreviewQ.data?.protected_tables ?? []).map((t) => (
                  <div
                    key={t.table_name}
                    className="flex items-center justify-between rounded-xl bg-emerald-50/60 dark:bg-emerald-950/30 border border-emerald-200/70 dark:border-emerald-900/60 px-3 py-2"
                  >
                    <span className="font-mono text-slate-700 dark:text-slate-300">{t.table_name}</span>
                    <span className="font-mono font-bold text-emerald-700 dark:text-emerald-300">
                      {t.row_count.toLocaleString('id-ID')}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          </div>

          <form
            onSubmit={handleResetTransactions}
            className="rounded-2xl bg-white dark:bg-slate-900 border-2 border-rose-300 dark:border-rose-800 p-5 shadow-sm space-y-4 h-fit"
          >
            <div className="flex items-start gap-2.5 text-rose-700 dark:text-rose-300">
              <ShieldAlert className="h-5 w-5 shrink-0 mt-0.5" />
              <div>
                <h2 className="font-extrabold text-sm">Konfirmasi Keamanan Ganda — RESET TRANSACTION DATA</h2>
                <p className="text-[11px] text-slate-600 dark:text-slate-400 mt-1">
                  Tindakan ini menjalankan <code className="font-mono">TRUNCATE ... RESTART IDENTITY CASCADE</code> pada tabel transaksi penjualan &amp; kartu stok di atas dan dicatat permanen di <code className="font-mono">t_system_log</code>.
                </p>
              </div>
            </div>

            <div>
              <label className="font-semibold text-slate-700 dark:text-slate-200">
                1. Ketik frasa konfirmasi <code className="font-mono font-bold text-rose-600">RESET TRANSAKSI</code> *
              </label>
              <input
                required
                value={resetPhrase}
                onChange={(e) => setResetPhrase(e.target.value)}
                placeholder="RESET TRANSAKSI"
                className="mt-1 w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 dark:text-white px-3 py-2 font-mono"
              />
            </div>

            <div>
              <label className="font-semibold text-slate-700 dark:text-slate-200 flex items-center gap-1">
                <Lock className="h-3.5 w-3.5 text-rose-500" />
                2. Password Akun Super Admin Anda *
              </label>
              <input
                required
                type="password"
                value={resetPassword}
                onChange={(e) => setResetPassword(e.target.value)}
                placeholder="Masukkan password login Super Admin"
                className="mt-1 w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 dark:text-white px-3 py-2"
              />
            </div>

            <button
              type="submit"
              disabled={resetExecuting || resetPhrase.trim() !== 'RESET TRANSAKSI' || !resetPassword}
              className="w-full py-2.5 rounded-xl bg-rose-600 hover:bg-rose-700 disabled:opacity-40 text-white font-extrabold flex items-center justify-center gap-2 shadow"
            >
              <Trash2 className="h-4 w-4" />
              {resetExecuting ? 'Mengeksekusi Reset...' : 'EKSEKUSI RESET DATA TRANSAKSI'}
            </button>
          </form>
        </div>
      )}

      {/* DML Security Confirmation Modal (matching frmQueryConsole.vb safety dialog) */}
      {confirmDmlOpen && (
        <div className="fixed inset-0 z-50 bg-slate-950/65 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="w-full max-w-md rounded-2xl bg-white dark:bg-slate-900 border border-rose-300 dark:border-rose-800 p-5 shadow-2xl space-y-4 text-xs">
            <div className="flex items-start gap-3 text-rose-700 dark:text-rose-300">
              <AlertTriangle className="h-5 w-5 shrink-0 mt-0.5" />
              <div>
                <h3 className="font-extrabold text-sm">PERINGATAN KEAMANAN DEVELOPER!</h3>
                <p className="mt-1 text-slate-600 dark:text-slate-300 leading-relaxed">
                  Query ini mengandung perintah modifikasi data (<code className="font-mono">INSERT / UPDATE / DELETE / DDL</code>).
                  Seluruh teks SQL akan dicatat ke <code className="font-mono">t_system_log</code> dengan kategori{' '}
                  <strong className="font-mono">SQL_EXECUTE_DANGER</strong>. Lanjutkan eksekusi?
                </p>
              </div>
            </div>
            <div className="flex justify-end gap-2 pt-1">
              <button
                type="button"
                onClick={() => setConfirmDmlOpen(false)}
                className="px-4 py-2 rounded-xl border border-slate-300 dark:border-slate-700 font-semibold"
              >
                Batal
              </button>
              <button
                type="button"
                onClick={() => void runSqlNow(true)}
                className="px-4 py-2 rounded-xl bg-rose-600 hover:bg-rose-700 text-white font-bold"
              >
                Ya, Eksekusi Query
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
