import { formatAppDateTime } from '../../lib/regional';
import { useMemo, useState, type FormEvent } from 'react';
import { useQuery } from '@tanstack/react-query';
import {
  Activity,
  Check,
  Copy,
  Database,
  KeyRound,
  Link2,
  Plus,
  RefreshCw,
  ShieldCheck,
  Webhook,
  X,
} from 'lucide-react';
import {
  backofficeApi,
  type IntegrationClientCreateResult,
  type IntegrationClientRow,
  type IntegrationLogRow,
} from '../../lib/backofficeApi';
import { APIError } from '../../lib/api';
import { DataGridTable } from '../common/DataGridTable';
import { type DataGridColumn, useDataGrid } from '../../hooks/useDataGrid';
import { HRISAutoSyncTab } from './HRISAutoSyncTab';

/**
 * Multi-Tenant Open Integration Hub & HRIS Management Panel (role_id IN (1, 99)).
 * Manages external API Keys (t_integration_clients) and inbound/outbound sync logs (t_integration_logs).
 */
export function IntegrationHubPanel() {
  const [tab, setTab] = useState<'hris' | 'clients' | 'logs'>('hris');
  const [formOpen, setFormOpen] = useState(false);
  const [saving, setSaving] = useState(false);
  const [feedback, setFeedback] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);
  const [createdKey, setCreatedKey] = useState<IntegrationClientCreateResult | null>(null);
  const [copiedKey, setCopiedKey] = useState(false);

  const [form, setForm] = useState({
    client_code: '',
    client_name: '',
    system_type: 'HRIS',
    scopes: 'hris:write',
    webhook_url: '',
    webhook_secret: '',
  });

  const clientsQ = useQuery({
    queryKey: ['bo-integration-clients'],
    queryFn: () => backofficeApi.listIntegrationClients(),
  });

  const logsQ = useQuery({
    queryKey: ['bo-integration-logs'],
    queryFn: () => backofficeApi.listIntegrationLogs({ limit: 100 }),
    enabled: tab === 'logs',
  });

  const handleCreate = async (e: FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setFeedback(null);
    setCreatedKey(null);
    try {
      const scopes = form.scopes
        .split(',')
        .map((s) => s.trim())
        .filter(Boolean);
      const res = await backofficeApi.createIntegrationClient({
        client_code: form.client_code.trim().toUpperCase(),
        client_name: form.client_name.trim(),
        system_type: form.system_type,
        scopes: scopes.length > 0 ? scopes : ['hris:write'],
        webhook_url: form.webhook_url.trim() || undefined,
        webhook_secret: form.webhook_secret.trim() || undefined,
      });
      setCreatedKey(res);
      setFormOpen(false);
      setForm({
        client_code: '',
        client_name: '',
        system_type: 'HRIS',
        scopes: 'hris:write',
        webhook_url: '',
        webhook_secret: '',
      });
      setFeedback({ type: 'ok', text: `Klien "${res.client.client_code}" berhasil dibuat. Salin API Key sekarang.` });
      void clientsQ.refetch();
    } catch (err) {
      setFeedback({
        type: 'err',
        text: err instanceof APIError ? err.message : 'Gagal membuat klien integrasi.',
      });
    } finally {
      setSaving(false);
    }
  };

  const handleToggle = async (client: IntegrationClientRow) => {
    setFeedback(null);
    try {
      await backofficeApi.toggleIntegrationClient(client.client_id, !client.is_active);
      setFeedback({
        type: 'ok',
        text: `Klien "${client.client_code}" diubah menjadi ${!client.is_active ? 'Aktif' : 'Nonaktif'}.`,
      });
      void clientsQ.refetch();
    } catch (err) {
      setFeedback({
        type: 'err',
        text: err instanceof APIError ? err.message : 'Gagal mengubah status klien.',
      });
    }
  };

  const copyApiKey = async (key: string) => {
    try {
      await navigator.clipboard.writeText(key);
      setCopiedKey(true);
      window.setTimeout(() => setCopiedKey(false), 2000);
    } catch {
      // ignore clipboard errors
    }
  };

  const clients = clientsQ.data?.items ?? [];
  const logs = logsQ.data?.items ?? [];

  const clientColumns = useMemo<DataGridColumn<IntegrationClientRow>[]>(
    () => [
      {
        key: 'client_code',
        header: 'Klien',
        accessor: (c) => `${c.client_code} ${c.client_name}`,
        render: (c) => (
          <div>
            <div className="font-mono font-bold text-indigo-600 dark:text-indigo-400">{c.client_code}</div>
            <div className="text-slate-600 dark:text-slate-300">{c.client_name}</div>
          </div>
        ),
      },
      {
        key: 'system_type',
        header: 'Tipe & Scope',
        accessor: (c) => `${c.system_type} ${c.scopes.join(', ')}`,
        render: (c) => (
          <div>
            <span className="inline-block rounded bg-slate-100 dark:bg-slate-800 px-1.5 py-0.5 font-bold text-[10px] mr-1">
              {c.system_type}
            </span>
            <span className="font-mono text-[11px] text-slate-500">{c.scopes.join(', ')}</span>
          </div>
        ),
      },
      {
        key: 'api_key_prefix',
        header: 'Prefix Key',
        render: (c) => <span className="font-mono text-[11px]">syspro_live_{c.api_key_prefix}_***</span>,
      },
      {
        key: 'webhook_url',
        header: 'Webhook Deduksi',
        accessor: (c) => (c.has_webhook ? c.webhook_url || '' : '-'),
        render: (c) =>
          c.has_webhook ? (
            <span className="inline-flex items-center gap-1 text-emerald-700 dark:text-emerald-400 font-mono text-[11px] truncate max-w-[220px]">
              <Webhook className="h-3 w-3 shrink-0" />
              {c.webhook_url}
            </span>
          ) : (
            <span className="text-slate-400">-</span>
          ),
      },
      {
        key: 'last_used_at',
        header: 'Terakhir Dipakai',
        accessor: (c) => (c.last_used_at ? formatAppDateTime(c.last_used_at, false) : 'Belum pernah'),
        render: (c) => (
          <span className="font-mono text-[11px] text-slate-500">
            {c.last_used_at ? formatAppDateTime(c.last_used_at, false) : 'Belum pernah'}
          </span>
        ),
      },
      {
        key: 'is_active',
        header: 'Status',
        align: 'right',
        accessor: (c) => (c.is_active ? 'Aktif' : 'Nonaktif'),
        render: (c) => (
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              void handleToggle(c);
            }}
            className={`rounded-full px-2.5 py-1 text-[10px] font-bold border transition ${
              c.is_active
                ? 'bg-emerald-50 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300 border-emerald-300 dark:border-emerald-700 hover:bg-emerald-100'
                : 'bg-slate-100 dark:bg-slate-800 text-slate-500 border-slate-300 dark:border-slate-700 hover:bg-slate-200'
            }`}
          >
            {c.is_active ? 'Aktif' : 'Nonaktif'}
          </button>
        ),
      },
    ],
    [],
  );

  const logColumns = useMemo<DataGridColumn<IntegrationLogRow>[]>(
    () => [
      {
        key: 'created_at',
        header: 'Waktu',
        accessor: (l) => formatAppDateTime(l.created_at, false),
        render: (l) => (
          <span className="font-mono text-[11px] whitespace-nowrap">
            {formatAppDateTime(l.created_at, false)}
          </span>
        ),
      },
      {
        key: 'client_code',
        header: 'Arah & Klien',
        accessor: (l) => `${l.direction} ${l.client_code}`,
        render: (l) => (
          <div>
            <span
              className={`inline-block rounded px-1.5 py-0.5 text-[10px] font-bold mr-1.5 ${
                l.direction === 'INBOUND'
                  ? 'bg-sky-100 dark:bg-sky-950 text-sky-700 dark:text-sky-300'
                  : 'bg-violet-100 dark:bg-violet-950 text-violet-700 dark:text-violet-300'
              }`}
            >
              {l.direction}
            </span>
            <span className="font-mono font-semibold">{l.client_code}</span>
          </div>
        ),
      },
      {
        key: 'endpoint',
        header: 'Endpoint',
        render: (l) => <span className="font-mono text-[11px] text-slate-600 dark:text-slate-300">{l.endpoint}</span>,
      },
      {
        key: 'http_status',
        header: 'HTTP',
        align: 'center',
        render: (l) => (
          <span
            className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${
              l.http_status >= 200 && l.http_status < 300
                ? 'bg-emerald-100 dark:bg-emerald-950 text-emerald-700 dark:text-emerald-300'
                : 'bg-rose-100 dark:bg-rose-950 text-rose-700 dark:text-rose-300'
            }`}
          >
            {l.http_status}
          </span>
        ),
      },
      {
        key: 'total_received',
        header: 'Ringkasan Baris',
        accessor: (l) =>
          `Rcv:${l.total_received} Ins:${l.total_inserted} Upd:${l.total_updated} Off:${l.total_deactivated}`,
        render: (l) => (
          <span className="font-mono text-[11px]">
            Rcv:{l.total_received} Ins:{l.total_inserted} Upd:{l.total_updated} Off:{l.total_deactivated}
          </span>
        ),
      },
      {
        key: 'error_message',
        header: 'Idempotency / Error',
        accessor: (l) => l.error_message || l.idempotency_key || '-',
        render: (l) => (
          <span className="font-mono text-[11px] text-slate-500 truncate block max-w-[200px]">
            {l.error_message || l.idempotency_key || '-'}
          </span>
        ),
      },
    ],
    [],
  );

  const clientGrid = useDataGrid({
    rows: clients,
    columns: clientColumns,
    getRowId: (c) => c.client_id,
    pageSize: 50,
  });

  const logGrid = useDataGrid({
    rows: logs,
    columns: logColumns,
    getRowId: (l) => l.log_id,
    pageSize: 50,
  });

  return (
    <div className="space-y-4">
      <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 flex flex-wrap items-start justify-between gap-4">
        <div className="space-y-1">
          <div className="flex items-center gap-2">
            <div className="h-9 w-9 rounded-xl bg-indigo-600 text-white flex items-center justify-center shadow">
              <Link2 className="h-4 w-4" />
            </div>
            <div>
              <h1 className="text-base font-extrabold text-slate-900 dark:text-white">
                Open Integration Hub &amp; HRIS Gateway
              </h1>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Kelola kredensial <code className="font-mono">X-API-Key</code> per tenant, sinkronisasi karyawan HRIS, dan webhook Deduksi Potong Gaji.
              </p>
            </div>
          </div>
          <div className="pt-1 flex flex-wrap items-center gap-2 text-[11px] font-mono text-slate-500 dark:text-slate-400">
            <span className="rounded-lg bg-slate-100 dark:bg-slate-800 px-2 py-0.5">
              POST /api/v1/integrations/hris/employees/sync
            </span>
            <span className="inline-flex items-center gap-1 rounded-lg bg-emerald-50 dark:bg-emerald-950/50 text-emerald-700 dark:text-emerald-300 px-2 py-0.5 font-sans font-semibold">
              <ShieldCheck className="h-3 w-3" /> Terisolasi per tenant_id
            </span>
          </div>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => {
              void clientsQ.refetch();
              if (tab === 'logs') void logsQ.refetch();
            }}
            className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 hover:bg-slate-50 dark:hover:bg-slate-700 px-3 py-2 text-xs font-semibold"
          >
            <RefreshCw className="h-3.5 w-3.5" />
            Refresh
          </button>
          <button
            type="button"
            onClick={() => {
              setTab('clients');
              setFormOpen(true);
              setFeedback(null);
            }}
            className="inline-flex items-center gap-1.5 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white px-3.5 py-2 text-xs font-bold shadow-sm"
          >
            <Plus className="h-3.5 w-3.5" />
            Buat Klien API Key
          </button>
        </div>
      </div>

      {createdKey && (
        <div className="rounded-2xl border-2 border-amber-400 dark:border-amber-600 bg-amber-50 dark:bg-amber-950/40 p-4 space-y-2">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2 text-xs font-extrabold text-amber-900 dark:text-amber-200">
              <KeyRound className="h-4 w-4" />
              API Key Baru ({createdKey.client.client_code}) — Simpan Sekarang (Hanya Ditampilkan Sekali!)
            </div>
            <button
              type="button"
              onClick={() => setCreatedKey(null)}
              className="p-1 rounded hover:bg-amber-200/50 text-amber-800 dark:text-amber-200"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
          <div className="flex items-center gap-2">
            <code className="flex-1 rounded-xl bg-white dark:bg-slate-950 border border-amber-300 dark:border-amber-800 px-3 py-2 font-mono text-xs text-slate-900 dark:text-amber-100 select-all break-all">
              {createdKey.api_key}
            </code>
            <button
              type="button"
              onClick={() => void copyApiKey(createdKey.api_key)}
              className="inline-flex items-center gap-1.5 rounded-xl bg-amber-600 hover:bg-amber-700 text-white px-3 py-2 text-xs font-bold shrink-0"
            >
              {copiedKey ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
              {copiedKey ? 'Tersalin' : 'Salin Key'}
            </button>
          </div>
        </div>
      )}

      {feedback && (
        <div
          className={`rounded-xl px-4 py-2.5 text-xs font-semibold border ${feedback.type === 'ok'
              ? 'bg-emerald-50 dark:bg-emerald-950/50 text-emerald-800 dark:text-emerald-300 border-emerald-200 dark:border-emerald-800'
              : 'bg-rose-50 dark:bg-rose-950/50 text-rose-700 dark:text-rose-300 border-rose-200 dark:border-rose-800'
            }`}
        >
          {feedback.text}
        </div>
      )}

      {/* Tabs */}
      <div className="flex items-center gap-2 border-b border-slate-200 dark:border-slate-800">
        <button
          type="button"
          onClick={() => setTab('hris')}
          className={`px-4 py-2 text-xs font-bold border-b-2 transition inline-flex items-center gap-1.5 ${tab === 'hris'
              ? 'border-indigo-600 text-indigo-600 dark:text-indigo-400'
              : 'border-transparent text-slate-500 hover:text-slate-700'
            }`}
        >
          <Database className="h-3.5 w-3.5" />
          Sinkronisasi HRIS Otomatis
        </button>
        <button
          type="button"
          onClick={() => setTab('clients')}
          className={`px-4 py-2 text-xs font-bold border-b-2 transition inline-flex items-center gap-1.5 ${tab === 'clients'
              ? 'border-indigo-600 text-indigo-600 dark:text-indigo-400'
              : 'border-transparent text-slate-500 hover:text-slate-700'
            }`}
        >
          <KeyRound className="h-3.5 w-3.5" />
          Klien &amp; API Key ({clients.length})
        </button>
        <button
          type="button"
          onClick={() => setTab('logs')}
          className={`px-4 py-2 text-xs font-bold border-b-2 transition inline-flex items-center gap-1.5 ${tab === 'logs'
              ? 'border-indigo-600 text-indigo-600 dark:text-indigo-400'
              : 'border-transparent text-slate-500 hover:text-slate-700'
            }`}
        >
          <Activity className="h-3.5 w-3.5" />
          Audit Log Integrasi
        </button>
      </div>

      {formOpen && (
        <form
          onSubmit={handleCreate}
          className="rounded-2xl border border-indigo-200 dark:border-indigo-800 bg-white dark:bg-slate-900 p-4 space-y-3 text-xs"
        >
          <div className="flex items-center justify-between">
            <span className="font-bold text-slate-900 dark:text-white">Daftarkan Klien Integrasi Baru</span>
            <button type="button" onClick={() => setFormOpen(false)} className="text-slate-400 hover:text-slate-600">
              <X className="h-4 w-4" />
            </button>
          </div>
          <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
            <div>
              <label className="font-semibold">Kode Klien *</label>
              <input
                required
                value={form.client_code}
                onChange={(e) => setForm({ ...form, client_code: e.target.value })}
                placeholder="HRIS-CORP"
                className="mt-1 w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 font-mono uppercase"
              />
            </div>
            <div>
              <label className="font-semibold">Nama Klien *</label>
              <input
                required
                value={form.client_name}
                onChange={(e) => setForm({ ...form, client_name: e.target.value })}
                placeholder="HRIS Korporat Syaamil"
                className="mt-1 w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2"
              />
            </div>
            <div>
              <label className="font-semibold">Tipe Sistem</label>
              <select
                value={form.system_type}
                onChange={(e) => setForm({ ...form, system_type: e.target.value })}
                className="mt-1 w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2"
              >
                <option value="HRIS">HRIS</option>
                <option value="ERP">ERP</option>
                <option value="ECOMMERCE">E-Commerce</option>
                <option value="WEBHOOK">Webhook Only</option>
              </select>
            </div>
            <div>
              <label className="font-semibold">Scopes (pisahkan koma)</label>
              <input
                value={form.scopes}
                onChange={(e) => setForm({ ...form, scopes: e.target.value })}
                placeholder="hris:write"
                className="mt-1 w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 font-mono"
              />
            </div>
            <div>
              <label className="font-semibold">Webhook URL (Opsional — Deduksi HRD)</label>
              <input
                type="url"
                value={form.webhook_url}
                onChange={(e) => setForm({ ...form, webhook_url: e.target.value })}
                placeholder="https://hris.example.com/webhooks/pos-deduksi"
                className="mt-1 w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 font-mono"
              />
            </div>
            <div>
              <label className="font-semibold">Webhook Secret (HMAC-SHA256)</label>
              <input
                type="password"
                value={form.webhook_secret}
                onChange={(e) => setForm({ ...form, webhook_secret: e.target.value })}
                placeholder="Rahasia penandatanganan HMAC"
                className="mt-1 w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 font-mono"
              />
            </div>
          </div>
          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setFormOpen(false)}
              className="rounded-xl border border-slate-300 dark:border-slate-700 px-3 py-1.5 font-semibold"
            >
              Batal
            </button>
            <button
              type="submit"
              disabled={saving}
              className="rounded-xl bg-indigo-600 hover:bg-indigo-700 disabled:opacity-50 text-white px-4 py-1.5 font-bold"
            >
              {saving ? 'Menyimpan...' : 'Simpan & Generate API Key'}
            </button>
          </div>
        </form>
      )}

      {tab === 'hris' ? (
        <HRISAutoSyncTab onSyncCompleted={() => void logsQ.refetch()} />
      ) : tab === 'clients' ? (
        <DataGridTable
          rows={clientGrid.visibleRows}
          exportRows={clientGrid.sortedRows}
          columns={clientColumns}
          getRowId={(c) => c.client_id}
          loading={clientsQ.isLoading}
          sortKey={clientGrid.sortKey}
          sortDir={clientGrid.sortDir}
          onSort={clientGrid.toggleSort}
          showInlineFilter
          columnFilters={clientGrid.columnFilters}
          onColumnFilterChange={clientGrid.setColumnFilter}
          hasMore={clientGrid.hasMore}
          onLoadMore={clientGrid.loadMore}
          emptyText="Belum ada klien integrasi terdaftar untuk tenant ini."
          hideFooterExport
        />
      ) : (
        <DataGridTable
          rows={logGrid.visibleRows}
          exportRows={logGrid.sortedRows}
          columns={logColumns}
          getRowId={(l) => l.log_id}
          loading={logsQ.isLoading}
          sortKey={logGrid.sortKey}
          sortDir={logGrid.sortDir}
          onSort={logGrid.toggleSort}
          showInlineFilter
          columnFilters={logGrid.columnFilters}
          onColumnFilterChange={logGrid.setColumnFilter}
          hasMore={logGrid.hasMore}
          onLoadMore={logGrid.loadMore}
          emptyText="Belum ada riwayat sinkronisasi atau webhook."
          hideFooterExport
        />
      )}
    </div>
  );
}
