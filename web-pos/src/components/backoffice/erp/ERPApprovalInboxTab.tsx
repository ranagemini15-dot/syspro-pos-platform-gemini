import { useState, type FormEvent } from 'react';
import { useQuery } from '@tanstack/react-query';
import { CheckCircle2, Eye, GitBranch, Loader2, Plus, RefreshCw, RotateCcw, XCircle } from 'lucide-react';
import { APIError } from '../../../lib/api';
import { backofficeApi, type ERPApprovalRequest } from '../../../lib/backofficeApi';
import { formatCurrency, formatDateTime } from '../../../lib/format';
import { DocumentFlowDrawer } from '../../common/DocumentFlowDrawer';
import { useCurrentMenuAccess } from '../../common/MenuPermissionScope';

const STATUS_BADGE: Record<string, string> = {
  PENDING: 'bg-amber-100 text-amber-800 dark:bg-amber-900/40 dark:text-amber-200',
  APPROVED: 'bg-emerald-100 text-emerald-800 dark:bg-emerald-900/40 dark:text-emerald-200',
  REJECTED: 'bg-rose-100 text-rose-800 dark:bg-rose-900/40 dark:text-rose-200',
  REVISION: 'bg-sky-100 text-sky-800 dark:bg-sky-900/40 dark:text-sky-200',
  CANCELLED: 'bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-300',
};

export function ERPApprovalInboxTab() {
  const perms = useCurrentMenuAccess();
  const [statusFilter, setStatusFilter] = useState('PENDING');
  const [docTypeFilter, setDocTypeFilter] = useState('');
  const [search, setSearch] = useState('');
  const [selectedId, setSelectedId] = useState<number | null>(null);
  const [comment, setComment] = useState('');
  const [acting, setActing] = useState(false);
  const [feedback, setFeedback] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);
  const [flowTarget, setFlowTarget] = useState<{ docType: string; docId: string; docNo: string } | null>(null);

  // Quick submit modal
  const [submitOpen, setSubmitOpen] = useState(false);
  const [subDocType, setSubDocType] = useState('PR');
  const [subDocNo, setSubDocNo] = useState('');
  const [subTitle, setSubTitle] = useState('');
  const [subAmount, setSubAmount] = useState(0);
  const [subNotes, setSubNotes] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const listQ = useQuery({
    queryKey: ['erp-approvals', statusFilter, docTypeFilter, search],
    queryFn: () =>
      backofficeApi.listERPApprovals({
        status: statusFilter || undefined,
        doc_type: docTypeFilter || undefined,
        q: search || undefined,
        limit: 100,
      }),
  });

  const detailQ = useQuery({
    queryKey: ['erp-approval-detail', selectedId],
    queryFn: () => backofficeApi.getERPApprovalDetail(selectedId!),
    enabled: selectedId !== null,
  });

  const handleAction = async (action: 'APPROVE' | 'REJECT' | 'REQUEST_REVISION' | 'CANCEL') => {
    if (!selectedId) return;
    setActing(true);
    setFeedback(null);
    try {
      const updated = await backofficeApi.actOnERPApproval(selectedId, { action, comment: comment.trim() });
      setFeedback({ type: 'ok', text: `Permintaan ${updated.request_no} diperbarui → ${updated.status} (tahap ${updated.current_step}/${updated.total_steps}).` });
      setComment('');
      void listQ.refetch();
      void detailQ.refetch();
    } catch (err) {
      setFeedback({ type: 'err', text: err instanceof APIError ? err.message : 'Gagal memproses keputusan approval.' });
    } finally {
      setActing(false);
    }
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    setFeedback(null);
    try {
      const saved = await backofficeApi.submitERPApproval({
        doc_type: subDocType,
        doc_id: subDocNo.trim(),
        doc_no: subDocNo.trim(),
        doc_title: subTitle.trim(),
        doc_amount: Number(subAmount) || 0,
        notes: subNotes.trim() || undefined,
      });
      setFeedback({ type: 'ok', text: `Pengajuan ${saved.request_no} berhasil dibuat (${saved.status}).` });
      setSubmitOpen(false);
      setSubDocNo('');
      setSubTitle('');
      setSubAmount(0);
      setSubNotes('');
      void listQ.refetch();
    } catch (err) {
      setFeedback({ type: 'err', text: err instanceof APIError ? err.message : 'Gagal membuat pengajuan approval.' });
    } finally {
      setSubmitting(false);
    }
  };

  const detail: ERPApprovalRequest | undefined = detailQ.data;

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 text-xs">
        <div className="flex flex-wrap items-center gap-2">
          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
            className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-1.5"
          >
            <option value="">Semua Status</option>
            <option value="PENDING">PENDING</option>
            <option value="APPROVED">APPROVED</option>
            <option value="REJECTED">REJECTED</option>
            <option value="REVISION">REVISION</option>
            <option value="CANCELLED">CANCELLED</option>
          </select>
          <select
            value={docTypeFilter}
            onChange={(e) => setDocTypeFilter(e.target.value)}
            className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-1.5"
          >
            <option value="">Semua Dokumen</option>
            {['PR', 'RFQ', 'PO', 'RTV', 'SQ', 'SO', 'DO', 'CN', 'DN', 'AR_INV', 'AP_BILL', 'CASH_VOUCHER', 'OPNAME'].map((dt) => (
              <option key={dt} value={dt}>{dt}</option>
            ))}
          </select>
          <input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Cari no. pengajuan / dokumen / pengaju..."
            className="w-60 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-1.5"
          />
          <button
            type="button"
            onClick={() => void listQ.refetch()}
            className="inline-flex items-center gap-1 rounded-lg border border-slate-200 dark:border-slate-700 px-3 py-1.5 font-semibold"
          >
            <RefreshCw className="h-3.5 w-3.5" />
            Muat Ulang
          </button>
        </div>
        {perms.canAdd && (
          <button
            type="button"
            onClick={() => setSubmitOpen((v) => !v)}
            className="inline-flex items-center gap-1.5 rounded-xl bg-indigo-600 hover:bg-indigo-700 px-3.5 py-2 font-bold text-white"
          >
            <Plus className="h-3.5 w-3.5" />
            Ajukan Approval Baru
          </button>
        )}
      </div>

      {feedback && (
        <div
          className={`rounded-xl border px-4 py-2.5 text-xs font-medium ${
            feedback.type === 'ok'
              ? 'border-emerald-200 bg-emerald-50 text-emerald-800 dark:border-emerald-800 dark:bg-emerald-950/40 dark:text-emerald-200'
              : 'border-rose-200 bg-rose-50 text-rose-800 dark:border-rose-800 dark:bg-rose-950/40 dark:text-rose-200'
          }`}
        >
          {feedback.text}
        </div>
      )}

      {submitOpen && (
        <form
          onSubmit={handleSubmit}
          className="rounded-2xl border border-indigo-200 dark:border-indigo-800 bg-white dark:bg-slate-900 p-4 space-y-3 text-xs"
        >
          <div className="font-bold text-slate-900 dark:text-white">Ajukan Permintaan Approval (Uji / Manual)</div>
          <div className="grid grid-cols-1 md:grid-cols-4 gap-3">
            <select
              value={subDocType}
              onChange={(e) => setSubDocType(e.target.value)}
              className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2"
            >
              {['PR', 'RFQ', 'PO', 'RTV', 'SQ', 'SO', 'DO', 'CN', 'DN', 'AR_INV', 'AP_BILL', 'CASH_VOUCHER', 'OPNAME'].map((dt) => (
                <option key={dt} value={dt}>{dt}</option>
              ))}
            </select>
            <input
              required
              value={subDocNo}
              onChange={(e) => setSubDocNo(e.target.value)}
              placeholder="No. Dokumen (mis. PO-2612-00001)"
              className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 font-mono"
            />
            <input
              required
              value={subTitle}
              onChange={(e) => setSubTitle(e.target.value)}
              placeholder="Judul / Perihal Pengajuan"
              className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2"
            />
            <input
              type="number"
              min={0}
              value={subAmount}
              onChange={(e) => setSubAmount(Number(e.target.value))}
              placeholder="Nominal (Rp)"
              className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 font-mono"
            />
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <input
              value={subNotes}
              onChange={(e) => setSubNotes(e.target.value)}
              placeholder="Catatan pengajuan..."
              className="flex-1 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2"
            />
            <button
              type="submit"
              disabled={submitting}
              className="inline-flex items-center gap-1.5 rounded-xl bg-indigo-600 hover:bg-indigo-700 px-4 py-2 font-bold text-white disabled:opacity-50"
            >
              {submitting && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
              Kirim ke Inbox
            </button>
          </div>
        </form>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
        <div className="lg:col-span-2 rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="border-b border-slate-200 dark:border-slate-800 text-[11px] uppercase text-slate-500">
              <tr>
                <th className="py-2 pr-3">No. Pengajuan / Dokumen</th>
                <th className="py-2 pr-3">Perihal</th>
                <th className="py-2 pr-3 text-right">Nominal</th>
                <th className="py-2 pr-3">Tahap</th>
                <th className="py-2 pr-3">Status</th>
                <th className="py-2 text-right">Aksi</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800/70">
              {(listQ.data ?? []).map((item) => (
                <tr
                  key={item.request_id}
                  className={`hover:bg-slate-50 dark:hover:bg-slate-800/40 ${selectedId === item.request_id ? 'bg-indigo-50/50 dark:bg-indigo-950/20' : ''}`}
                >
                  <td className="py-2 pr-3">
                    <div className="font-mono font-bold text-indigo-600 dark:text-indigo-400">{item.request_no}</div>
                    <div className="font-mono text-[10px] text-slate-500">
                      {item.doc_type} • {item.doc_no}
                    </div>
                  </td>
                  <td className="py-2 pr-3">
                    <div className="font-semibold text-slate-800 dark:text-slate-100">{item.doc_title}</div>
                    <div className="text-[10px] text-slate-400">
                      {item.requested_by} • {formatDateTime(item.requested_at)}
                    </div>
                  </td>
                  <td className="py-2 pr-3 text-right font-mono font-semibold">{formatCurrency(item.doc_amount)}</td>
                  <td className="py-2 pr-3 font-mono">{item.current_step}/{item.total_steps}</td>
                  <td className="py-2 pr-3">
                    <span className={`rounded-md px-2 py-0.5 text-[10px] font-bold ${STATUS_BADGE[item.status] ?? ''}`}>
                      {item.status}
                    </span>
                  </td>
                  <td className="py-2 text-right">
                    <div className="inline-flex items-center gap-1">
                      <button
                        type="button"
                        onClick={() => setSelectedId(item.request_id)}
                        className="rounded-lg border border-slate-200 dark:border-slate-700 p-1.5 hover:bg-slate-100 dark:hover:bg-slate-800"
                        title="Tinjau"
                      >
                        <Eye className="h-3.5 w-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => setFlowTarget({ docType: item.doc_type, docId: item.doc_id, docNo: item.doc_no })}
                        className="rounded-lg border border-slate-200 dark:border-slate-700 p-1.5 hover:bg-slate-100 dark:hover:bg-slate-800"
                        title="Alur Dokumen & Lampiran"
                      >
                        <GitBranch className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </td>
                </tr>
              ))}
              {!listQ.isLoading && (listQ.data ?? []).length === 0 && (
                <tr>
                  <td colSpan={6} className="py-8 text-center text-slate-400">
                    Tidak ada permintaan approval untuk filter saat ini.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>

        {/* Detail & Decision Panel */}
        <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 space-y-3 text-xs">
          {!detail ? (
            <div className="py-10 text-center text-slate-400">
              Pilih satu item approval untuk meninjau detail &amp; mengambil keputusan.
            </div>
          ) : (
            <>
              <div className="flex items-start justify-between gap-2 border-b border-slate-100 dark:border-slate-800 pb-2.5">
                <div>
                  <div className="font-mono font-bold text-indigo-600">{detail.request_no}</div>
                  <div className="font-bold text-slate-900 dark:text-white">{detail.doc_title}</div>
                  <div className="font-mono text-[11px] text-slate-500">
                    {detail.doc_type} • {detail.doc_no} • {formatCurrency(detail.doc_amount)}
                  </div>
                </div>
                <span className={`rounded-md px-2 py-0.5 text-[10px] font-bold ${STATUS_BADGE[detail.status] ?? ''}`}>
                  {detail.status}
                </span>
              </div>

              {detail.notes && (
                <div className="rounded-lg bg-slate-50 dark:bg-slate-950 p-2.5 text-slate-600 dark:text-slate-300">
                  {detail.notes}
                </div>
              )}

              {detail.status === 'PENDING' && perms.canEdit && (
                <div className="space-y-2 border-t border-slate-100 dark:border-slate-800 pt-2.5">
                  <textarea
                    rows={2}
                    value={comment}
                    onChange={(e) => setComment(e.target.value)}
                    placeholder="Komentar / alasan (wajib untuk Tolak / Revisi)..."
                    className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2"
                  />
                  <div className="grid grid-cols-3 gap-1.5">
                    <button
                      type="button"
                      disabled={acting}
                      onClick={() => void handleAction('APPROVE')}
                      className="inline-flex items-center justify-center gap-1 rounded-lg bg-emerald-600 hover:bg-emerald-700 py-1.5 font-bold text-white disabled:opacity-50"
                    >
                      <CheckCircle2 className="h-3.5 w-3.5" /> Setujui
                    </button>
                    <button
                      type="button"
                      disabled={acting}
                      onClick={() => void handleAction('REQUEST_REVISION')}
                      className="inline-flex items-center justify-center gap-1 rounded-lg bg-sky-600 hover:bg-sky-700 py-1.5 font-bold text-white disabled:opacity-50"
                    >
                      <RotateCcw className="h-3.5 w-3.5" /> Revisi
                    </button>
                    <button
                      type="button"
                      disabled={acting}
                      onClick={() => void handleAction('REJECT')}
                      className="inline-flex items-center justify-center gap-1 rounded-lg bg-rose-600 hover:bg-rose-700 py-1.5 font-bold text-white disabled:opacity-50"
                    >
                      <XCircle className="h-3.5 w-3.5" /> Tolak
                    </button>
                  </div>
                </div>
              )}

              <div className="space-y-1.5 border-t border-slate-100 dark:border-slate-800 pt-2.5">
                <div className="text-[10px] font-bold uppercase text-slate-400">Riwayat Keputusan</div>
                {(detail.logs ?? []).map((lg) => (
                  <div key={lg.log_id} className="rounded-lg bg-slate-50 dark:bg-slate-950 px-2.5 py-1.5">
                    <div className="flex items-center justify-between">
                      <span className="font-bold text-slate-700 dark:text-slate-200">{lg.action} (T{lg.step_order})</span>
                      <span className="text-[10px] text-slate-400">{formatDateTime(lg.acted_at)}</span>
                    </div>
                    <div className="text-[11px] text-slate-500">oleh {lg.actor_username}</div>
                    {lg.comment && <div className="text-[11px] text-slate-700 dark:text-slate-300 mt-0.5">{lg.comment}</div>}
                  </div>
                ))}
              </div>
            </>
          )}
        </div>
      </div>

      <DocumentFlowDrawer
        open={flowTarget !== null}
        docType={flowTarget?.docType ?? ''}
        docId={flowTarget?.docId ?? ''}
        docNo={flowTarget?.docNo}
        onClose={() => setFlowTarget(null)}
      />
    </div>
  );
}
