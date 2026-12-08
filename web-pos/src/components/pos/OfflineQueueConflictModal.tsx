import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Clock,
  Copy,
  RefreshCw,
  RotateCcw,
  Trash2,
  Wifi,
  WifiOff,
  X,
} from 'lucide-react';
import { formatCurrency } from '../../lib/format';
import {
  getOfflineQueueAsync,
  removeOfflineTransactionAsync,
  retryConflictTransactions,
  retrySingleOfflineTransaction,
  subscribeOfflineQueue,
  syncOfflineQueue,
  type QueuedOfflineTransaction,
} from '../../lib/offlineQueue';

type FilterTab = 'all' | 'conflict' | 'pending';

interface OfflineQueueConflictModalProps {
  open: boolean;
  isOnline: boolean;
  onClose: () => void;
  onNotify?: (type: 'info' | 'error' | 'success', text: string) => void;
  onRequestDiscardAuth?: (onAuthorized: () => void) => void;
}

function summarizePayload(item: QueuedOfflineTransaction) {
  const p = item.payload as Record<string, unknown>;
  const rawItems = Array.isArray(p.items) ? (p.items as Array<Record<string, unknown>>) : [];
  const rawPayments = Array.isArray(p.payments) ? (p.payments as Array<Record<string, unknown>>) : [];

  const totalQty = rawItems.reduce((sum, it) => sum + Number(it.qty ?? it.jumlah ?? 0), 0);
  const paymentSum = rawPayments.reduce((sum, leg) => sum + Number(leg.amount ?? 0), 0);
  const uang = Number(p.uang ?? 0);
  const estimatedTotal = paymentSum > 0 ? paymentSum : uang;

  const paymentMethod =
    rawPayments.length > 1
      ? `Split (${rawPayments.map((l) => String(l.payment_method ?? 'cash')).join(' + ')})`
      : String(rawPayments[0]?.payment_method ?? p.payment_method ?? 'cash');

  const customerLabel = String(p.cust_name || p.cust_kode || 'Pelanggan Umum');
  const locationLabel = String(p.kode_pameran || p.kode_cabang || '-');

  return {
    items: rawItems,
    totalQty,
    estimatedTotal,
    paymentMethod,
    customerLabel,
    locationLabel,
  };
}

function formatDateTime(iso?: string): string {
  if (!iso) return '-';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleString('id-ID', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
  });
}

export function OfflineQueueConflictModal({
  open,
  isOnline,
  onClose,
  onNotify,
  onRequestDiscardAuth,
}: OfflineQueueConflictModalProps) {
  const [items, setItems] = useState<QueuedOfflineTransaction[]>([]);
  const [loading, setLoading] = useState(false);
  const [tab, setTab] = useState<FilterTab>('all');
  const [syncingAll, setSyncingAll] = useState(false);
  const [busyKey, setBusyKey] = useState<string | null>(null);
  const [copiedKey, setCopiedKey] = useState<string | null>(null);
  const [expandedKey, setExpandedKey] = useState<string | null>(null);

  const refreshQueue = useCallback(async () => {
    setLoading(true);
    try {
      const list = await getOfflineQueueAsync();
      setItems(list);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (!open) return;
    void refreshQueue();
    const unsub = subscribeOfflineQueue(() => {
      void refreshQueue();
    });
    return unsub;
  }, [open, refreshQueue]);

  const counts = useMemo(() => {
    let conflict = 0;
    let pending = 0;
    for (const it of items) {
      if (it.status === 'conflict') conflict++;
      else pending++;
    }
    return { all: items.length, conflict, pending };
  }, [items]);

  useEffect(() => {
    if (open && counts.conflict > 0 && tab === 'all') {
      setTab('conflict');
    }
  }, [open, counts.conflict, tab]);

  const filteredItems = useMemo(() => {
    if (tab === 'conflict') return items.filter((it) => it.status === 'conflict');
    if (tab === 'pending') return items.filter((it) => it.status !== 'conflict');
    return items;
  }, [items, tab]);

  if (!open) return null;

  const handleSyncAll = async (includeConflicts: boolean) => {
    if (!isOnline) {
      onNotify?.('error', 'Perangkat masih offline. Sambungkan internet sebelum sinkronisasi.');
      return;
    }
    setSyncingAll(true);
    try {
      if (includeConflicts) {
        await retryConflictTransactions();
      }
      const res = await syncOfflineQueue({ includeConflicts });
      await refreshQueue();
      if (res.synced > 0 && res.conflicts === 0 && res.failed === 0) {
        onNotify?.('success', `${res.synced} transaksi offline berhasil disinkronkan ke server.`);
      } else if (res.conflicts > 0) {
        onNotify?.(
          'error',
          `Tersinkron: ${res.synced}, konflik bisnis: ${res.conflicts}, tertunda: ${res.failed}. Periksa detail error.`,
        );
      } else if (res.failed > 0) {
        onNotify?.('info', `Tersinkron: ${res.synced}, masih tertunda karena jaringan/server: ${res.failed}.`);
      } else {
        onNotify?.('info', 'Tidak ada antrean yang perlu disinkronkan.');
      }
    } finally {
      setSyncingAll(false);
    }
  };

  const handleRetryOne = async (key: string) => {
    if (!isOnline) {
      onNotify?.('error', 'Perangkat masih offline. Sambungkan internet terlebih dahulu.');
      return;
    }
    setBusyKey(key);
    try {
      const res = await retrySingleOfflineTransaction(key);
      await refreshQueue();
      if (res.ok) {
        onNotify?.('success', `Transaksi ${key.slice(0, 8)} berhasil disinkronkan ke server.`);
      } else {
        onNotify?.('error', res.error || 'Sinkronisasi transaksi gagal.');
      }
    } finally {
      setBusyKey(null);
    }
  };

  const handleDiscard = (item: QueuedOfflineTransaction) => {
    const executeRemove = async () => {
      setBusyKey(item.idempotency_key);
      try {
        await removeOfflineTransactionAsync(item.idempotency_key);
        await refreshQueue();
        onNotify?.('info', `Antrean ${item.idempotency_key.slice(0, 8)} telah dihapus dari penyimpanan lokal.`);
      } finally {
        setBusyKey(null);
      }
    };

    if (onRequestDiscardAuth) {
      onRequestDiscardAuth(() => {
        void executeRemove();
      });
      return;
    }

    if (window.confirm(`Hapus transaksi antrean ${item.idempotency_key.slice(0, 12)} secara permanen dari perangkat ini?`)) {
      void executeRemove();
    }
  };

  const handleCopyKey = async (item: QueuedOfflineTransaction) => {
    try {
      await navigator.clipboard.writeText(
        JSON.stringify(
          {
            idempotency_key: item.idempotency_key,
            status: item.status,
            last_error: item.last_error,
            payload: item.payload,
          },
          null,
          2,
        ),
      );
      setCopiedKey(item.idempotency_key);
      window.setTimeout(() => setCopiedKey((cur) => (cur === item.idempotency_key ? null : cur)), 2000);
    } catch {
      onNotify?.('error', 'Gagal menyalin data transaksi ke Clipboard.');
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-slate-950/75 backdrop-blur-sm flex items-center justify-center p-3 sm:p-4"
      onClick={() => !syncingAll && !busyKey && onClose()}
    >
      <div
        className="w-full max-w-3xl max-h-[88vh] flex flex-col rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 shadow-2xl overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="px-5 py-4 border-b border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-800/70 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <div
              className={`h-10 w-10 rounded-xl flex items-center justify-center shrink-0 ${
                counts.conflict > 0
                  ? 'bg-rose-600 text-white'
                  : isOnline
                    ? 'bg-indigo-600 text-white'
                    : 'bg-amber-500 text-slate-950'
              }`}
            >
              {counts.conflict > 0 ? (
                <AlertTriangle className="h-5 w-5" />
              ) : isOnline ? (
                <Wifi className="h-5 w-5" />
              ) : (
                <WifiOff className="h-5 w-5" />
              )}
            </div>
            <div>
              <h2 className="text-sm font-extrabold text-slate-900 dark:text-white">
                Antrean Transaksi Offline &amp; Penyelesaian Konflik (IndexedDB)
              </h2>
              <p className="text-[11px] text-slate-500 dark:text-slate-400">
                Status jaringan:{' '}
                <span className={isOnline ? 'font-bold text-emerald-600 dark:text-emerald-400' : 'font-bold text-amber-600'}>
                  {isOnline ? 'ONLINE' : 'OFFLINE'}
                </span>{' '}
                | Total: {counts.all} | Konflik: {counts.conflict} | Menunggu: {counts.pending}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              disabled={!isOnline || syncingAll || counts.pending === 0}
              onClick={() => void handleSyncAll(false)}
              className="rounded-xl bg-indigo-600 hover:bg-indigo-700 disabled:opacity-45 text-white px-3 py-1.5 text-xs font-bold inline-flex items-center gap-1.5"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${syncingAll ? 'animate-spin' : ''}`} />
              Sync Antrean
            </button>
            {counts.conflict > 0 && (
              <button
                type="button"
                disabled={!isOnline || syncingAll}
                onClick={() => void handleSyncAll(true)}
                className="rounded-xl bg-rose-600 hover:bg-rose-700 disabled:opacity-45 text-white px-3 py-1.5 text-xs font-bold inline-flex items-center gap-1.5"
              >
                <RotateCcw className="h-3.5 w-3.5" />
                Ulangi Semua Konflik
              </button>
            )}
            <button
              type="button"
              disabled={syncingAll || Boolean(busyKey)}
              onClick={onClose}
              className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-200 dark:hover:bg-slate-700"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>

        {/* Filter Tabs */}
        <div className="px-5 py-2.5 border-b border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-2 text-xs">
          <div className="flex items-center gap-1.5">
            {([
              ['all', `Semua (${counts.all})`],
              ['conflict', `Konflik 4xx (${counts.conflict})`],
              ['pending', `Menunggu / Retry (${counts.pending})`],
            ] as const).map(([key, label]) => (
              <button
                key={key}
                type="button"
                onClick={() => setTab(key)}
                className={`rounded-lg px-3 py-1 font-bold transition ${
                  tab === key
                    ? key === 'conflict'
                      ? 'bg-rose-600 text-white'
                      : 'bg-slate-900 dark:bg-indigo-600 text-white'
                    : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 hover:bg-slate-200 dark:hover:bg-slate-700'
                }`}
              >
                {label}
              </button>
            ))}
          </div>
          <span className="text-[11px] text-slate-500 dark:text-slate-400">
            Menghapus antrean konflik memerlukan otorisasi Supervisor.
          </span>
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto p-4 space-y-3">
          {loading && items.length === 0 ? (
            <div className="py-12 text-center text-xs text-slate-500">Memuat antrean IndexedDB...</div>
          ) : filteredItems.length === 0 ? (
            <div className="py-12 text-center space-y-2">
              <CheckCircle2 className="h-9 w-9 text-emerald-500 mx-auto" />
              <div className="text-sm font-bold text-slate-800 dark:text-slate-100">
                {tab === 'conflict' ? 'Tidak ada konflik sinkronisasi.' : 'Antrean transaksi offline kosong.'}
              </div>
              <p className="text-xs text-slate-500">
                Seluruh transaksi pada perangkat ini sudah tersinkron dengan server.
              </p>
            </div>
          ) : (
            filteredItems.map((item) => {
              const info = summarizePayload(item);
              const isConflict = item.status === 'conflict';
              const isRetrying = item.status === 'retrying';
              const isBusy = busyKey === item.idempotency_key || syncingAll;
              const isExpanded = expandedKey === item.idempotency_key;

              return (
                <div
                  key={item.idempotency_key}
                  className={`rounded-xl border p-3.5 text-xs space-y-2.5 ${
                    isConflict
                      ? 'border-rose-300 dark:border-rose-800 bg-rose-50/40 dark:bg-rose-950/20'
                      : 'border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900'
                  }`}
                >
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div className="space-y-1 min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <span
                          className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[10px] font-extrabold ${
                            isConflict
                              ? 'bg-rose-600 text-white'
                              : isRetrying
                                ? 'bg-amber-100 text-amber-800 dark:bg-amber-950/70 dark:text-amber-300'
                                : 'bg-indigo-100 text-indigo-800 dark:bg-indigo-950/70 dark:text-indigo-300'
                          }`}
                        >
                          {isConflict ? (
                            <>
                              <AlertTriangle className="h-3 w-3" /> KONFLIK BISNIS
                            </>
                          ) : isRetrying ? (
                            <>
                              <Clock className="h-3 w-3" /> RETRYING ({item.attempts ?? 1}x)
                            </>
                          ) : (
                            <>
                              <Clock className="h-3 w-3" /> PENDING
                            </>
                          )}
                        </span>
                        <span className="font-mono text-[11px] font-bold text-slate-700 dark:text-slate-200">
                          Key: {item.idempotency_key.slice(0, 14)}...
                        </span>
                        <span className="text-[11px] text-slate-500">
                          {formatDateTime(item.created_at)}
                        </span>
                      </div>
                      <div className="text-slate-600 dark:text-slate-300">
                        <span className="font-bold">{info.customerLabel}</span> | Lokasi:{' '}
                        <span className="font-mono">{info.locationLabel}</span> | Bayar:{' '}
                        <span className="font-semibold uppercase">{info.paymentMethod}</span> |{' '}
                        <span className="font-bold">
                          {info.items.length} SKU ({info.totalQty} pcs)
                        </span>
                      </div>
                    </div>

                    <div className="text-right shrink-0 tabular-nums">
                      <div className="text-[10px] uppercase text-slate-400">Estimasi Nominal</div>
                      <div className="text-sm font-extrabold text-slate-900 dark:text-white">
                        {formatCurrency(info.estimatedTotal)}
                      </div>
                    </div>
                  </div>

                  {item.last_error && (
                    <div className="rounded-lg border border-rose-200 dark:border-rose-900 bg-rose-100/70 dark:bg-rose-950/50 px-3 py-2 text-[11px] text-rose-800 dark:text-rose-200">
                      <span className="font-extrabold">Pesan Server ({item.attempts ?? 1}x percobaan): </span>
                      <span>{item.last_error}</span>
                    </div>
                  )}

                  {isExpanded && info.items.length > 0 && (
                    <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950/50 p-2.5">
                      <div className="text-[10px] font-bold uppercase text-slate-500 mb-1.5">
                        Rincian Item dalam Payload
                      </div>
                      <div className="space-y-1">
                        {info.items.map((it, idx) => (
                          <div
                            key={`${String(it.kode_produk ?? idx)}-${idx}`}
                            className="flex items-center justify-between gap-2 text-[11px] tabular-nums"
                          >
                            <span className="font-mono text-slate-700 dark:text-slate-300 truncate">
                              {String(it.kode_produk ?? '-')}
                              {Boolean(it.is_complimentary) ? ' [HADIAH]' : ''}
                            </span>
                            <span className="font-bold text-slate-800 dark:text-slate-100 shrink-0">
                              {Number(it.qty ?? it.jumlah ?? 0)} pcs
                            </span>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}

                  <div className="flex flex-wrap items-center justify-between gap-2 pt-1 border-t border-slate-200/70 dark:border-slate-800">
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => setExpandedKey(isExpanded ? null : item.idempotency_key)}
                        className="text-[11px] font-bold text-indigo-600 dark:text-indigo-400 hover:underline"
                      >
                        {isExpanded ? 'Sembunyikan SKU' : `Lihat ${info.items.length} SKU`}
                      </button>
                      <button
                        type="button"
                        onClick={() => void handleCopyKey(item)}
                        className="inline-flex items-center gap-1 text-[11px] font-semibold text-slate-500 hover:text-slate-800 dark:hover:text-slate-200"
                      >
                        <Copy className="h-3 w-3" />
                        {copiedKey === item.idempotency_key ? 'Tersalin!' : 'Salin JSON Debug'}
                      </button>
                    </div>

                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        disabled={!isOnline || isBusy}
                        onClick={() => void handleRetryOne(item.idempotency_key)}
                        className="rounded-lg bg-emerald-600 hover:bg-emerald-700 disabled:opacity-45 text-white px-3 py-1.5 text-[11px] font-extrabold inline-flex items-center gap-1"
                      >
                        <RefreshCw className={`h-3 w-3 ${busyKey === item.idempotency_key ? 'animate-spin' : ''}`} />
                        Coba Sync Item
                      </button>
                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() => handleDiscard(item)}
                        className="rounded-lg border border-rose-300 dark:border-rose-800 text-rose-600 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/50 disabled:opacity-45 px-2.5 py-1.5 text-[11px] font-bold inline-flex items-center gap-1"
                      >
                        <Trash2 className="h-3 w-3" />
                        Buang (PIN SPV)
                      </button>
                    </div>
                  </div>
                </div>
              );
            })
          )}
        </div>
      </div>
    </div>
  );
}