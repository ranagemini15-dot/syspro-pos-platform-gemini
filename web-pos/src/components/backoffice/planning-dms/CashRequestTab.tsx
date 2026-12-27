import { useState, type FormEvent } from 'react';
import { useQuery } from '@tanstack/react-query';
import { APIError } from '../../../lib/api';
import { backofficeApi, type FinCashRequest } from '../../../lib/backofficeApi';
import { formatCurrency } from '../../../lib/format';
import { DocumentCommentPanel } from '../../common/DocumentCommentPanel';
import { CrudButton, EmptyState, FeedbackAlert, ModalDialog, StatusBadge } from '../../ui';
import { useCurrentMenuAccess } from '../../common/MenuPermissionScope';

interface Props {
  onPrintCRQ: (crq: FinCashRequest) => void;
}

export function CashRequestTab({ onPrintCRQ }: Props) {
  const perms = useCurrentMenuAccess();
  const [statusFilter, setStatusFilter] = useState('');
  const [modalOpen, setModalOpen] = useState(false);
  const [selectedCRQ, setSelectedCRQ] = useState<FinCashRequest | null>(null);
  const [feedback, setFeedback] = useState<{ tone: 'success' | 'error'; text: string } | null>(null);
  const [form, setForm] = useState({
    requester_name: '',
    department: '',
    cost_center: '',
    purpose: '',
    amount: 0,
    budget_id: 0,
    notes: '',
  });

  const listQ = useQuery({
    queryKey: ['fin-cash-requests', statusFilter],
    queryFn: () => backofficeApi.listCashRequests(statusFilter || undefined),
  });
  const budgetsQ = useQuery({
    queryKey: ['fin-budgets-crq'],
    queryFn: () => backofficeApi.listFinBudgets(),
  });

  const items = listQ.data?.items ?? [];
  const budgets = budgetsQ.data ?? [];
  const selectedBudget = budgets.find((b) => b.budget_id === form.budget_id);

  const handleCreate = async (e: FormEvent) => {
    e.preventDefault();
    setFeedback(null);
    try {
      const res = await backofficeApi.createCashRequest({
        requester_name: form.requester_name,
        department: form.department,
        cost_center: form.cost_center,
        purpose: form.purpose,
        amount: Number(form.amount),
        budget_id: form.budget_id > 0 ? form.budget_id : undefined,
        notes: form.notes,
      });
      setModalOpen(false);
      setForm({ requester_name: '', department: '', cost_center: '', purpose: '', amount: 0, budget_id: 0, notes: '' });
      setFeedback({ tone: 'success', text: `Cash Request ${res.crq_no} berhasil diajukan (${res.budget_check_status}).` });
      void listQ.refetch();
    } catch (err) {
      setFeedback({ tone: 'error', text: err instanceof APIError ? err.message : 'Gagal membuat Cash Request.' });
    }
  };

  const runAction = async (label: string, fn: () => Promise<FinCashRequest>) => {
    setFeedback(null);
    try {
      const res = await fn();
      setFeedback({ tone: 'success', text: `${label}: ${res.crq_no} sekarang berstatus ${res.status}.` });
      if (selectedCRQ?.crq_id === res.crq_id) setSelectedCRQ(res);
      void listQ.refetch();
    } catch (err) {
      setFeedback({ tone: 'error', text: err instanceof APIError ? err.message : `Gagal ${label.toLowerCase()}.` });
    }
  };

  return (
    <div className="space-y-4 text-xs">
      {feedback && (
        <FeedbackAlert tone={feedback.tone} onDismiss={() => setFeedback(null)}>
          {feedback.text}
        </FeedbackAlert>
      )}

      <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 shadow-sm space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="font-bold text-sm">Cash Request &amp; Budget Hard-Limit Gate</h2>
            <p className="text-[11px] text-slate-500">
              Pengajuan dana operasional dengan validasi plafon anggaran (`t_fin_budget`) otomatis sebelum persetujuan dan pencairan kas.
            </p>
          </div>
          <div className="flex items-center gap-2">
            <select
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value)}
              className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2.5 py-1.5 text-xs"
            >
              <option value="">Semua Status</option>
              <option value="SUBMITTED">SUBMITTED</option>
              <option value="APPROVED">APPROVED</option>
              <option value="DISBURSED">DISBURSED</option>
              <option value="REJECTED">REJECTED</option>
            </select>
            {perms.canAdd && (
              <CrudButton variant="primary" icon="add" onClick={() => setModalOpen(true)}>
                Ajukan Kas Baru
              </CrudButton>
            )}
          </div>
        </div>

        {items.length === 0 ? (
          <EmptyState icon="finance" title="Belum ada Cash Request" description="Klik Ajukan Kas Baru untuk membuat pengajuan kas operasional." />
        ) : (
          <div className="overflow-x-auto rounded-xl border border-slate-200 dark:border-slate-800">
            <table className="w-full text-[11px]">
              <thead className="bg-slate-50 dark:bg-slate-800 text-left">
                <tr>
                  <th className="px-3 py-2">No. CRQ</th>
                  <th className="px-3 py-2">Pemohon / Dept</th>
                  <th className="px-3 py-2">Keperluan</th>
                  <th className="px-3 py-2 text-right">Nominal</th>
                  <th className="px-3 py-2 text-center">Cek Budget</th>
                  <th className="px-3 py-2 text-center">Status</th>
                  <th className="px-3 py-2 text-right">Aksi</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {items.map((c) => {
                  const bTone =
                    c.budget_check_status.startsWith('OVER_BUDGET')
                      ? 'rose'
                      : c.budget_check_status === 'OK' || c.budget_check_status === 'WITHIN_BUDGET'
                        ? 'emerald'
                        : 'neutral';
                  return (
                    <tr key={c.crq_id} className={selectedCRQ?.crq_id === c.crq_id ? 'bg-indigo-50/40 dark:bg-indigo-950/20' : ''}>
                      <td className="px-3 py-2">
                        <button
                          type="button"
                          onClick={() => setSelectedCRQ(c)}
                          className="font-mono font-bold text-indigo-600 dark:text-indigo-400 hover:underline"
                        >
                          {c.crq_no}
                        </button>
                        <div className="text-[10px] text-slate-500">{c.request_date}</div>
                      </td>
                      <td className="px-3 py-2">
                        <div className="font-semibold">{c.requester_name}</div>
                        <div className="text-[10px] text-slate-500">{c.department} {c.cost_center ? `• ${c.cost_center}` : ''}</div>
                      </td>
                      <td className="px-3 py-2 max-w-xs truncate" title={c.purpose}>{c.purpose}</td>
                      <td className="px-3 py-2 text-right font-mono font-bold">{formatCurrency(c.amount)}</td>
                      <td className="px-3 py-2 text-center">
                        <StatusBadge status={c.budget_check_status} label={c.budget_check_status} tone={bTone} />
                        {c.budget_id && (
                          <div className="text-[9px] text-slate-500 font-mono mt-0.5">
                            Sisa: {formatCurrency(c.budget_remaining_snapshot)}
                          </div>
                        )}
                      </td>
                      <td className="px-3 py-2 text-center">
                        <StatusBadge status={c.status} label={c.status} />
                      </td>
                      <td className="px-3 py-2 text-right whitespace-nowrap space-x-1">
                        {c.status === 'SUBMITTED' && perms.isAdmin && perms.canEdit && (
                          <>
                            <CrudButton variant="indigoSoft" size="xs" onClick={() => runAction('Persetujuan', () => backofficeApi.approveCashRequest(c.crq_id))}>
                              Approve
                            </CrudButton>
                            <CrudButton
                              variant="dangerSoft"
                              size="xs"
                              onClick={() => {
                                const reason = window.prompt('Alasan penolakan:') ?? '';
                                if (reason.trim()) void runAction('Penolakan', () => backofficeApi.rejectCashRequest(c.crq_id, reason.trim()));
                              }}
                            >
                              Reject
                            </CrudButton>
                          </>
                        )}
                        {c.status === 'APPROVED' && perms.isAdmin && perms.canEdit && (
                          <CrudButton variant="success" size="xs" onClick={() => runAction('Pencairan', () => backofficeApi.disburseCashRequest(c.crq_id))}>
                            Disburse
                          </CrudButton>
                        )}
                        <CrudButton variant="secondary" size="xs" icon="print" onClick={() => onPrintCRQ(c)}>
                          Voucher
                        </CrudButton>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {selectedCRQ && (
        <DocumentCommentPanel
          docType="CRQ"
          docId={selectedCRQ.crq_id}
          docNo={selectedCRQ.crq_no}
          title={`Diskusi & Audit Cash Request ${selectedCRQ.crq_no}`}
        />
      )}

      <ModalDialog open={modalOpen} onClose={() => setModalOpen(false)} title="Ajukan Cash Request Baru" icon="finance" size="md">
        <form onSubmit={handleCreate} className="space-y-3 text-xs">
          <div className="grid grid-cols-2 gap-2">
            <div>
              <label className="text-[11px] font-semibold">Nama Pemohon</label>
              <input required value={form.requester_name} onChange={(e) => setForm({ ...form, requester_name: e.target.value })} className="mt-1 w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2.5 py-1.5" />
            </div>
            <div>
              <label className="text-[11px] font-semibold">Departemen</label>
              <input value={form.department} onChange={(e) => setForm({ ...form, department: e.target.value })} className="mt-1 w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2.5 py-1.5" />
            </div>
          </div>
          <div className="grid grid-cols-2 gap-2">
            <div>
              <label className="text-[11px] font-semibold">Cost Center (opsional)</label>
              <input value={form.cost_center} onChange={(e) => setForm({ ...form, cost_center: e.target.value })} className="mt-1 w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2.5 py-1.5 font-mono" />
            </div>
            <div>
              <label className="text-[11px] font-semibold">Nominal (Rp)</label>
              <input type="number" min={1} required value={form.amount} onChange={(e) => setForm({ ...form, amount: Number(e.target.value) })} className="mt-1 w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2.5 py-1.5 font-mono" />
            </div>
          </div>
          <div>
            <label className="text-[11px] font-semibold">Tautkan Anggaran (Budget Hard-Limit Gate)</label>
            <select
              value={form.budget_id}
              onChange={(e) => setForm({ ...form, budget_id: Number(e.target.value) })}
              className="mt-1 w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2.5 py-1.5"
            >
              <option value={0}>— Tanpa Validasi Anggaran —</option>
              {budgets.map((b) => (
                <option key={b.budget_id} value={b.budget_id}>
                  {b.budget_no} — {b.budget_name} ({formatCurrency(b.total_budget)}) {b.enforce_hard_limit ? '[HARD LIMIT]' : ''}
                </option>
              ))}
            </select>
            {selectedBudget && (
              <p className="text-[10px] text-slate-500 mt-1">
                Plafon total: {formatCurrency(selectedBudget.total_budget)} • Mode:{' '}
                <strong>{selectedBudget.enforce_hard_limit ? 'Hard-Limit (Tolak jika melebihi sisa)' : 'Peringatan (Warning)'}</strong>
              </p>
            )}
          </div>
          <div>
            <label className="text-[11px] font-semibold">Keperluan</label>
            <textarea required rows={2} value={form.purpose} onChange={(e) => setForm({ ...form, purpose: e.target.value })} className="mt-1 w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2.5 py-1.5" />
          </div>
          <div>
            <label className="text-[11px] font-semibold">Catatan Tambahan</label>
            <input value={form.notes} onChange={(e) => setForm({ ...form, notes: e.target.value })} className="mt-1 w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2.5 py-1.5" />
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <CrudButton variant="secondary" type="button" onClick={() => setModalOpen(false)}>Batal</CrudButton>
            <CrudButton variant="primary" type="submit" icon="save">Ajukan Kas</CrudButton>
          </div>
        </form>
      </ModalDialog>
    </div>
  );
}
