import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { CheckCircle2, ChevronDown, ChevronUp, Clock, RefreshCw, Sparkles } from 'lucide-react';
import { backofficeApi, type AccUnpostedItem } from '../../../lib/backofficeApi';
import { formatCurrency } from '../../../lib/format';

const MODULE_LABELS: Record<string, { label: string; cls: string }> = {
  JOURNAL_DRAFT: { label: 'Jurnal DRAFT', cls: 'bg-amber-100 text-amber-800 dark:bg-amber-950/60 dark:text-amber-300' },
  POS_SALE: { label: 'Penjualan POS', cls: 'bg-sky-100 text-sky-800 dark:bg-sky-950/60 dark:text-sky-300' },
  GOODS_ISSUE: { label: 'Goods Issue', cls: 'bg-violet-100 text-violet-800 dark:bg-violet-950/60 dark:text-violet-300' },
  SHIFT_EOD: { label: 'EOD & Safe Drop', cls: 'bg-teal-100 text-teal-800 dark:bg-teal-950/60 dark:text-teal-300' },
  PURCHASE_GRN: { label: 'Pembelian / GRN', cls: 'bg-indigo-100 text-indigo-800 dark:bg-indigo-950/60 dark:text-indigo-300' },
  SUPPLIER_SETTLEMENT: { label: 'Konsinyasi / Supplier', cls: 'bg-fuchsia-100 text-fuchsia-800 dark:bg-fuchsia-950/60 dark:text-fuchsia-300' },
  EVENT_DP: { label: 'DP Event', cls: 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300' },
  PIC_COMMISSION: { label: 'Komisi PIC', cls: 'bg-orange-100 text-orange-800 dark:bg-orange-950/60 dark:text-orange-300' },
};

export function AccountingUnpostedPanel({
  entityId,
  onAutoPost,
  isAutoPosting,
  onPostDraft,
}: {
  entityId: number;
  onAutoPost: () => void;
  isAutoPosting: boolean;
  onPostDraft: (journalId: number) => void;
}) {
  const [expanded, setExpanded] = useState(true);
  const [moduleFilter, setModuleFilter] = useState('');

  const cutOffQ = useQuery({
    queryKey: ['acc-pending-cutoff', entityId],
    queryFn: () => backofficeApi.getAccPendingCutOff(entityId || undefined),
  });

  const queueQ = useQuery({
    queryKey: ['acc-unposted-queue', entityId, moduleFilter],
    queryFn: () =>
      backofficeApi.listAccUnposted({
        entity_id: entityId || undefined,
        module: moduleFilter || undefined,
        limit: 100,
      }),
    enabled: expanded,
  });

  const s = cutOffQ.data;
  const totalPending =
    (s?.draft_journals_count ?? 0) +
    (s?.pending_sales_count ?? 0) +
    (s?.pending_goods_issue_count ?? 0) +
    (s?.pending_eod_count ?? 0) +
    (s?.pending_grn_count ?? 0) +
    (s?.pending_settlement_count ?? 0) +
    (s?.pending_event_dp_count ?? 0) +
    (s?.pending_commission_count ?? 0);

  const pills = [
    { key: 'JOURNAL_DRAFT', label: 'Draft Jurnal', count: s?.draft_journals_count ?? 0 },
    { key: 'POS_SALE', label: 'POS Sale', count: s?.pending_sales_count ?? 0 },
    { key: 'GOODS_ISSUE', label: 'Goods Issue', count: s?.pending_goods_issue_count ?? 0 },
    { key: 'SHIFT_EOD', label: 'EOD Shift', count: s?.pending_eod_count ?? 0 },
    { key: 'PURCHASE_GRN', label: 'GRN Beli', count: s?.pending_grn_count ?? 0 },
    { key: 'SUPPLIER_SETTLEMENT', label: 'Konsinyasi', count: s?.pending_settlement_count ?? 0 },
    { key: 'EVENT_DP', label: 'DP Event', count: s?.pending_event_dp_count ?? 0 },
    { key: 'PIC_COMMISSION', label: 'Komisi PIC', count: s?.pending_commission_count ?? 0 },
  ];

  const items: AccUnpostedItem[] = queueQ.data?.items ?? [];

  return (
    <div className="rounded-2xl border border-amber-200 dark:border-amber-900/60 bg-amber-50/40 dark:bg-amber-950/15 overflow-hidden">
      <div className="flex flex-wrap items-center justify-between gap-2 px-4 py-3 border-b border-amber-200/70 dark:border-amber-900/50">
        <button
          type="button"
          onClick={() => setExpanded((v) => !v)}
          className="inline-flex items-center gap-2 text-xs font-extrabold text-amber-900 dark:text-amber-200"
        >
          <Clock className="h-4 w-4 text-amber-600 dark:text-amber-400" />
          <span>Antrean Unposted Transactions (PENDING &amp; DRAFT)</span>
          <span className="px-2 py-0.5 rounded-full bg-amber-200/80 dark:bg-amber-900/80 text-amber-950 dark:text-amber-100 tabular-nums">
            {totalPending}
          </span>
          {expanded ? <ChevronUp className="h-4 w-4" /> : <ChevronDown className="h-4 w-4" />}
        </button>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => {
              void cutOffQ.refetch();
              void queueQ.refetch();
            }}
            className="inline-flex items-center gap-1 rounded-xl border border-amber-300 dark:border-amber-800 bg-white dark:bg-slate-900 px-2.5 py-1.5 text-[11px] font-bold text-slate-700 dark:text-slate-200 hover:bg-amber-50"
          >
            <RefreshCw className="h-3.5 w-3.5" /> Refresh
          </button>
          <button
            type="button"
            disabled={isAutoPosting}
            onClick={onAutoPost}
            className="inline-flex items-center gap-1.5 rounded-xl bg-indigo-600 hover:bg-indigo-700 disabled:opacity-50 text-white px-3 py-1.5 text-[11px] font-bold"
          >
            <Sparkles className="h-3.5 w-3.5" />
            {isAutoPosting ? 'Memposting...' : 'Auto-Post Semua Pending'}
          </button>
        </div>
      </div>

      {expanded && (
        <div className="p-3 space-y-3">
          <div className="flex flex-wrap items-center gap-1.5">
            <button
              type="button"
              onClick={() => setModuleFilter('')}
              className={`px-2.5 py-1 rounded-lg text-[11px] font-bold transition ${
                moduleFilter === ''
                  ? 'bg-slate-900 text-white dark:bg-white dark:text-slate-900'
                  : 'bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300'
              }`}
            >
              Semua ({totalPending})
            </button>
            {pills.map((p) => (
              <button
                key={p.key}
                type="button"
                onClick={() => setModuleFilter(p.key === moduleFilter ? '' : p.key)}
                className={`px-2.5 py-1 rounded-lg text-[11px] font-bold transition tabular-nums ${
                  moduleFilter === p.key
                    ? 'bg-indigo-600 text-white'
                    : 'bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300'
                }`}
              >
                {p.label}: {p.count}
              </button>
            ))}
          </div>

          <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-x-auto max-h-64 overflow-y-auto">
            {items.length === 0 ? (
              <div className="py-6 text-center text-xs text-slate-500">
                Tidak ada transaksi unposted pada filter ini. Siap untuk tutup buku / period close.
              </div>
            ) : (
              <table className="w-full text-left border-collapse text-xs">
                <thead className="sticky top-0 bg-slate-50 dark:bg-slate-950 text-[10px] uppercase text-slate-500 border-b border-slate-200 dark:border-slate-800">
                  <tr>
                    <th className="py-2 px-3">Modul</th>
                    <th className="py-2 px-3">Tanggal</th>
                    <th className="py-2 px-3">No. Dokumen</th>
                    <th className="py-2 px-3">Keterangan</th>
                    <th className="py-2 px-3 text-right">Nilai</th>
                    <th className="py-2 px-3 text-center">Status</th>
                    <th className="py-2 px-3 text-right">Aksi</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                  {items.map((it) => {
                    const meta = MODULE_LABELS[it.module] ?? {
                      label: it.module,
                      cls: 'bg-slate-100 text-slate-700',
                    };
                    return (
                      <tr key={`${it.module}-${it.doc_id}`} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40">
                        <td className="py-1.5 px-3">
                          <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${meta.cls}`}>
                            {meta.label}
                          </span>
                        </td>
                        <td className="py-1.5 px-3 font-mono text-[11px] text-slate-600 dark:text-slate-300">
                          {it.doc_date}
                        </td>
                        <td className="py-1.5 px-3 font-mono font-bold text-slate-900 dark:text-white">
                          {it.doc_no}
                        </td>
                        <td className="py-1.5 px-3 text-slate-700 dark:text-slate-300 max-w-xs truncate">
                          {it.description}
                        </td>
                        <td className="py-1.5 px-3 text-right font-bold tabular-nums text-slate-900 dark:text-white">
                          {formatCurrency(it.amount)}
                        </td>
                        <td className="py-1.5 px-3 text-center">
                          <span className="px-2 py-0.5 rounded bg-amber-100 dark:bg-amber-950/60 text-amber-800 dark:text-amber-300 text-[10px] font-bold">
                            {it.status}
                          </span>
                        </td>
                        <td className="py-1.5 px-3 text-right">
                          {it.module === 'JOURNAL_DRAFT' && it.journal_id ? (
                            <button
                              type="button"
                              onClick={() => onPostDraft(it.journal_id!)}
                              className="inline-flex items-center gap-1 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white px-2 py-1 text-[10px] font-bold"
                            >
                              <CheckCircle2 className="h-3 w-3" /> Post Draft
                            </button>
                          ) : (
                            <span className="text-[10px] text-slate-400">Siap Auto-Post</span>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            )}
          </div>
        </div>
      )}
    </div>
  );
}