import { formatAppDate } from '../../../lib/regional';
import { useMemo, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Clock,
  Eye,
  Play,
  RefreshCw,
  Sparkles,
  X,
} from 'lucide-react';
import {
  backofficeApi,
  type AccUnpostedItem,
  type AccUnpostedPreviewResult,
  type AccUnpostedTarget,
} from '../../../lib/backofficeApi';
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

const rowKey = (it: { module: string; doc_id: string }) => `${it.module}::${it.doc_id}`;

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
  const qc = useQueryClient();
  const [expanded, setExpanded] = useState(true);
  const [moduleFilter, setModuleFilter] = useState('');
  const [selected, setSelected] = useState<Record<string, AccUnpostedTarget>>({});
  const [previewDoc, setPreviewDoc] = useState<AccUnpostedPreviewResult | null>(null);
  const [notice, setNotice] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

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

  const invalidateAll = () => {
    void qc.invalidateQueries({ queryKey: ['acc-journals'] });
    void qc.invalidateQueries({ queryKey: ['acc-pending-cutoff'] });
    void qc.invalidateQueries({ queryKey: ['acc-unposted-queue'] });
  };

  const previewMut = useMutation({
    mutationFn: (t: AccUnpostedTarget) =>
      backofficeApi.previewAccUnposted({
        entity_id: entityId || undefined,
        module: t.module,
        doc_id: t.doc_id,
      }),
    onSuccess: (res) => {
      setNotice(null);
      setPreviewDoc(res);
    },
    onError: (e: Error) => setNotice({ type: 'err', text: `Gagal memuat preview jurnal: ${e.message}` }),
  });

  const postSelectedMut = useMutation({
    mutationFn: (targets: AccUnpostedTarget[]) =>
      backofficeApi.postSelectedAccUnposted({
        entity_id: entityId || undefined,
        items: targets,
      }),
    onSuccess: (res) => {
      const errDetail = res.results
        .filter((r) => r.status === 'FAILED')
        .map((r) => `${r.doc_no || r.doc_id}: ${r.error}`)
        .slice(0, 2)
        .join(' | ');
      setNotice({
        type: res.failed_count > 0 ? 'err' : 'ok',
        text: `Posting selektif selesai: ${res.posted_count} diposting, ${res.skipped_count} dilewati, ${res.failed_count} gagal.${errDetail ? ` (${errDetail})` : ''}`,
      });
      setSelected({});
      setPreviewDoc(null);
      invalidateAll();
    },
    onError: (e: Error) => setNotice({ type: 'err', text: `Gagal memposting transaksi terpilih: ${e.message}` }),
  });

  const items: AccUnpostedItem[] = queueQ.data?.items ?? [];
  const selectedTargets = useMemo(() => Object.values(selected), [selected]);
  const allVisibleSelected = items.length > 0 && items.every((it) => Boolean(selected[rowKey(it)]));

  const toggleOne = (it: AccUnpostedItem) => {
    const k = rowKey(it);
    setSelected((prev) => {
      const next = { ...prev };
      if (next[k]) delete next[k];
      else next[k] = { module: it.module, doc_id: it.doc_id };
      return next;
    });
  };

  const toggleAllVisible = () => {
    if (allVisibleSelected) {
      setSelected({});
      return;
    }
    const next: Record<string, AccUnpostedTarget> = {};
    for (const it of items) {
      next[rowKey(it)] = { module: it.module, doc_id: it.doc_id };
    }
    setSelected(next);
  };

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

        <div className="flex flex-wrap items-center gap-2">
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
          {selectedTargets.length > 0 && (
            <button
              type="button"
              disabled={postSelectedMut.isPending}
              onClick={() => postSelectedMut.mutate(selectedTargets)}
              className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 text-white px-3 py-1.5 text-[11px] font-bold"
            >
              <CheckCircle2 className="h-3.5 w-3.5" />
              {postSelectedMut.isPending ? 'Memposting...' : `Post Terpilih (${selectedTargets.length})`}
            </button>
          )}
          <button
            type="button"
            disabled={isAutoPosting || postSelectedMut.isPending}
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
          {notice && (
            <div
              className={`rounded-xl border px-3 py-2 text-xs font-semibold flex items-center justify-between gap-2 ${
                notice.type === 'ok'
                  ? 'border-emerald-200 bg-emerald-50 text-emerald-800 dark:border-emerald-900/60 dark:bg-emerald-950/40 dark:text-emerald-200'
                  : 'border-rose-200 bg-rose-50 text-rose-800 dark:border-rose-900/60 dark:bg-rose-950/40 dark:text-rose-200'
              }`}
            >
              <span>{notice.text}</span>
              <button type="button" onClick={() => setNotice(null)} className="opacity-70 hover:opacity-100">
                <X className="h-3.5 w-3.5" />
              </button>
            </div>
          )}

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

          <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-x-auto max-h-72 overflow-y-auto">
            {items.length === 0 ? (
              <div className="py-6 text-center text-xs text-slate-500">
                Tidak ada transaksi unposted pada filter ini. Siap untuk tutup buku / period close.
              </div>
            ) : (
              <table className="w-full text-left border-collapse text-xs">
                <thead className="sticky top-0 bg-slate-50 dark:bg-slate-950 text-[10px] uppercase text-slate-500 border-b border-slate-200 dark:border-slate-800">
                  <tr>
                    <th className="py-2 px-2.5 w-8 text-center">
                      <input
                        type="checkbox"
                        checked={allVisibleSelected}
                        onChange={toggleAllVisible}
                        title="Pilih semua baris yang tampil"
                        className="rounded border-slate-300"
                      />
                    </th>
                    <th className="py-2 px-2.5">Modul</th>
                    <th className="py-2 px-2.5">Tanggal</th>
                    <th className="py-2 px-2.5">No. Dokumen</th>
                    <th className="py-2 px-2.5">Keterangan</th>
                    <th className="py-2 px-2.5 text-right">Nilai</th>
                    <th className="py-2 px-2.5 text-center">Status</th>
                    <th className="py-2 px-2.5 text-right">Aksi</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                  {items.map((it) => {
                    const k = rowKey(it);
                    const checked = Boolean(selected[k]);
                    const meta = MODULE_LABELS[it.module] ?? {
                      label: it.module,
                      cls: 'bg-slate-100 text-slate-700',
                    };
                    return (
                      <tr
                        key={k}
                        className={checked ? 'bg-indigo-50/50 dark:bg-indigo-950/25' : 'hover:bg-slate-50/70 dark:hover:bg-slate-800/40'}
                      >
                        <td className="py-1.5 px-2.5 text-center">
                          <input
                            type="checkbox"
                            checked={checked}
                            onChange={() => toggleOne(it)}
                            className="rounded border-slate-300"
                          />
                        </td>
                        <td className="py-1.5 px-2.5">
                          <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${meta.cls}`}>
                            {meta.label}
                          </span>
                        </td>
                        <td className="py-1.5 px-2.5 font-mono text-[11px] text-slate-600 dark:text-slate-300">
                          {formatAppDate(it.doc_date)}
                        </td>
                        <td className="py-1.5 px-2.5 font-mono font-bold text-slate-900 dark:text-white">
                          {it.doc_no}
                        </td>
                        <td className="py-1.5 px-2.5 text-slate-700 dark:text-slate-300 max-w-xs truncate">
                          {it.description}
                        </td>
                        <td className="py-1.5 px-2.5 text-right font-bold tabular-nums text-slate-900 dark:text-white">
                          {formatCurrency(it.amount)}
                        </td>
                        <td className="py-1.5 px-2.5 text-center">
                          <span className="px-2 py-0.5 rounded bg-amber-100 dark:bg-amber-950/60 text-amber-800 dark:text-amber-300 text-[10px] font-bold">
                            {it.status}
                          </span>
                        </td>
                        <td className="py-1.5 px-2.5 text-right">
                          <div className="inline-flex items-center gap-1">
                            <button
                              type="button"
                              disabled={previewMut.isPending}
                              onClick={() => previewMut.mutate({ module: it.module, doc_id: it.doc_id })}
                              className="inline-flex items-center gap-1 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 hover:bg-slate-50 px-2 py-1 text-[10px] font-bold text-slate-700 dark:text-slate-200"
                              title="Pratinjau simulasi jurnal Debit/Kredit"
                            >
                              <Eye className="h-3 w-3" /> Preview
                            </button>
                            <button
                              type="button"
                              disabled={postSelectedMut.isPending}
                              onClick={() => {
                                if (it.module === 'JOURNAL_DRAFT' && it.journal_id) {
                                  onPostDraft(it.journal_id);
                                } else {
                                  postSelectedMut.mutate([{ module: it.module, doc_id: it.doc_id }]);
                                }
                              }}
                              className="inline-flex items-center gap-1 rounded-lg bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 text-white px-2 py-1 text-[10px] font-bold"
                              title="Posting hanya transaksi ini"
                            >
                              <Play className="h-3 w-3" /> Post
                            </button>
                          </div>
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

      {previewDoc && (
        <div className="fixed inset-0 z-50 bg-slate-950/70 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="w-full max-w-2xl rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-2xl overflow-hidden">
            <div className="flex items-center justify-between px-5 py-3.5 bg-slate-900 text-white">
              <div>
                <h3 className="text-sm font-extrabold">
                  Pratinjau Jurnal — {previewDoc.doc_no}
                </h3>
                <p className="text-[11px] text-slate-400">
                  {previewDoc.description} · Tgl Jurnal: {formatAppDate(previewDoc.journal_date)} ({previewDoc.journal_type})
                </p>
              </div>
              <button type="button" onClick={() => setPreviewDoc(null)} className="text-slate-300 hover:text-white">
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="p-5 space-y-4 text-xs">
              {previewDoc.will_skip ? (
                <div className="rounded-xl border border-amber-200 bg-amber-50 dark:border-amber-900/60 dark:bg-amber-950/30 p-3.5 text-amber-900 dark:text-amber-200 font-semibold">
                  {previewDoc.skip_reason || 'Dokumen ini tidak membentuk baris jurnal (dilewati/exempt).'}
                </div>
              ) : (
                <div className="rounded-xl border border-slate-200 dark:border-slate-800 overflow-x-auto">
                  <table className="w-full text-left border-collapse text-xs">
                    <thead className="bg-slate-50 dark:bg-slate-950 text-[10px] uppercase text-slate-500 border-b border-slate-200 dark:border-slate-800">
                      <tr>
                        <th className="py-2 px-3">Kode Akun</th>
                        <th className="py-2 px-3">Nama Akun COA</th>
                        <th className="py-2 px-3">Keterangan / Memo</th>
                        <th className="py-2 px-3 text-right">Debit</th>
                        <th className="py-2 px-3 text-right">Kredit</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                      {previewDoc.lines.map((l) => (
                        <tr key={l.line_no}>
                          <td className="py-2 px-3 font-mono font-bold text-indigo-700 dark:text-indigo-400">
                            {l.account_code}
                          </td>
                          <td className="py-2 px-3 font-semibold text-slate-900 dark:text-white">
                            {l.account_name}
                          </td>
                          <td className="py-2 px-3 text-slate-600 dark:text-slate-300">{l.memo || '-'}</td>
                          <td className="py-2 px-3 text-right font-mono font-bold tabular-nums text-emerald-700 dark:text-emerald-400">
                            {l.debit > 0 ? formatCurrency(l.debit) : '-'}
                          </td>
                          <td className="py-2 px-3 text-right font-mono font-bold tabular-nums text-rose-700 dark:text-rose-400">
                            {l.credit > 0 ? formatCurrency(l.credit) : '-'}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                    <tfoot className="bg-slate-50 dark:bg-slate-950 border-t border-slate-200 dark:border-slate-800 font-extrabold">
                      <tr>
                        <td colSpan={3} className="py-2 px-3 text-right">
                          TOTAL ({previewDoc.is_balanced ? 'SEIMBANG / BALANCED' : 'TIDAK SEIMBANG'})
                        </td>
                        <td className="py-2 px-3 text-right font-mono tabular-nums">
                          {formatCurrency(previewDoc.total_debit)}
                        </td>
                        <td className="py-2 px-3 text-right font-mono tabular-nums">
                          {formatCurrency(previewDoc.total_credit)}
                        </td>
                      </tr>
                    </tfoot>
                  </table>
                </div>
              )}

              <div className="flex items-center justify-end gap-2 pt-2 border-t border-slate-200 dark:border-slate-800">
                <button
                  type="button"
                  onClick={() => setPreviewDoc(null)}
                  className="rounded-xl border border-slate-300 dark:border-slate-700 px-4 py-2 text-xs font-bold"
                >
                  Tutup
                </button>
                <button
                  type="button"
                  disabled={postSelectedMut.isPending || (!previewDoc.will_skip && !previewDoc.is_balanced)}
                  onClick={() =>
                    postSelectedMut.mutate([{ module: previewDoc.module, doc_id: previewDoc.doc_id }])
                  }
                  className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 text-white px-4 py-2 text-xs font-bold"
                >
                  <CheckCircle2 className="h-4 w-4" />
                  {postSelectedMut.isPending ? 'Memposting...' : 'Post Dokumen Ini'}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}