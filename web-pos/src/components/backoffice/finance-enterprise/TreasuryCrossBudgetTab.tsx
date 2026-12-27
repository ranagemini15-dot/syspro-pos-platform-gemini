import { useState, type FormEvent } from 'react';
import { useQuery } from '@tanstack/react-query';
import { APIError } from '../../../lib/api';
import { backofficeApi, type FinCashAdvance } from '../../../lib/backofficeApi';
import { formatCurrency } from '../../../lib/format';
import { DocumentCommentPanel } from '../../common/DocumentCommentPanel';
import { CrudButton, EmptyState, FeedbackAlert, ModalDialog, StatusBadge } from '../../ui';
import { useCurrentMenuAccess } from '../../common/MenuPermissionScope';

interface Props {
  onPrintAdvance: (adv: FinCashAdvance) => void;
}

export function TreasuryCrossBudgetTab({ onPrintAdvance }: Props) {
  const perms = useCurrentMenuAccess();
  const [feedback, setFeedback] = useState<{ tone: 'success' | 'error'; text: string } | null>(null);
  const [advOpen, setAdvOpen] = useState(false);
  const [cbgOpen, setCbgOpen] = useState(false);
  const [selectedAdv, setSelectedAdv] = useState<FinCashAdvance | null>(null);
  const [advForm, setAdvForm] = useState({ adv_type: 'CASH_ADVANCE', holder_name: '', department: '', purpose: '', amount_requested: 0 });
  const [cbgForm, setCbgForm] = useState({ budget_id: 0, from_line_id: 0, to_line_id: 0, transfer_amount: 0, reason: '' });

  const advQ = useQuery({ queryKey: ['fin-cash-advances'], queryFn: () => backofficeApi.listCashAdvances() });
  const cbgQ = useQuery({ queryKey: ['fin-cross-budgets'], queryFn: () => backofficeApi.listCrossBudgets() });
  const budgetsQ = useQuery({ queryKey: ['fin-budgets-cbg'], queryFn: () => backofficeApi.listFinBudgets() });
  const budDetailQ = useQuery({
    queryKey: ['fin-budget-detail-cbg', cbgForm.budget_id],
    queryFn: () => backofficeApi.getFinBudgetDetail(cbgForm.budget_id),
    enabled: cbgForm.budget_id > 0,
  });

  const advances = advQ.data?.items ?? [];
  const cbgs = cbgQ.data?.items ?? [];
  const budgets = budgetsQ.data ?? [];
  const budLines = budDetailQ.data?.lines ?? [];

  const handleCreateAdv = async (e: FormEvent) => {
    e.preventDefault();
    setFeedback(null);
    try {
      const res = await backofficeApi.createCashAdvance({ ...advForm, amount_requested: Number(advForm.amount_requested) });
      setAdvOpen(false);
      setAdvForm({ adv_type: 'CASH_ADVANCE', holder_name: '', department: '', purpose: '', amount_requested: 0 });
      setFeedback({ tone: 'success', text: `Pengajuan ${res.adv_no} berhasil dikirim.` });
      void advQ.refetch();
    } catch (err) {
      setFeedback({ tone: 'error', text: err instanceof APIError ? err.message : 'Gagal membuat cash advance.' });
    }
  };

  const handleCreateCbg = async (e: FormEvent) => {
    e.preventDefault();
    setFeedback(null);
    try {
      const res = await backofficeApi.createCrossBudget({ ...cbgForm, transfer_amount: Number(cbgForm.transfer_amount) });
      setCbgOpen(false);
      setFeedback({ tone: 'success', text: `Pengajuan Cross-Budget ${res.cbg_no} berhasil dikirim.` });
      void cbgQ.refetch();
    } catch (err) {
      setFeedback({ tone: 'error', text: err instanceof APIError ? err.message : 'Gagal membuat cross-budget.' });
    }
  };

  return (
    <div className="space-y-4 text-xs">
      {feedback && <FeedbackAlert tone={feedback.tone} onDismiss={() => setFeedback(null)}>{feedback.text}</FeedbackAlert>}

      <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 shadow-sm space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="font-bold text-sm">Bon Sementara, Petty Cash &amp; Dropping Kas (ADV)</h2>
            <p className="text-[11px] text-slate-500">Siklus lengkap: Submitted → Approved → Disbursed → Settled (auto-hitung refund / reimburse).</p>
          </div>
          {perms.canAdd && <CrudButton variant="primary" icon="add" onClick={() => setAdvOpen(true)}>Ajukan Bon Sementara</CrudButton>}
        </div>
        {advances.length === 0 ? (
          <EmptyState icon="finance" title="Belum ada Cash Advance" description="Klik Ajukan Bon Sementara untuk memulai." />
        ) : (
          <div className="overflow-x-auto rounded-xl border border-slate-200 dark:border-slate-800">
            <table className="w-full text-[11px]">
              <thead className="bg-slate-50 dark:bg-slate-800 text-left">
                <tr><th className="px-3 py-2">No.</th><th className="px-3 py-2">Pemegang / Jenis</th><th className="px-3 py-2 text-right">Diminta / Realisasi</th><th className="px-3 py-2 text-center">Status</th><th className="px-3 py-2 text-right">Aksi</th></tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {advances.map((a) => (
                  <tr key={a.adv_id}>
                    <td className="px-3 py-2"><button type="button" onClick={() => setSelectedAdv(a)} className="font-mono font-bold text-indigo-600 hover:underline">{a.adv_no}</button><div className="text-[10px] text-slate-500">{a.request_date}</div></td>
                    <td className="px-3 py-2"><div className="font-semibold">{a.holder_name}</div><div className="text-[10px] text-slate-500">{a.adv_type} • {a.purpose}</div></td>
                    <td className="px-3 py-2 text-right font-mono">{formatCurrency(a.amount_requested)}<div className="text-[10px] text-slate-500">Real: {formatCurrency(a.amount_realized)} | Ref: {formatCurrency(a.amount_refunded)}</div></td>
                    <td className="px-3 py-2 text-center"><StatusBadge status={a.status} label={a.status} /></td>
                    <td className="px-3 py-2 text-right whitespace-nowrap space-x-1">
                      {a.status === 'SUBMITTED' && perms.isAdmin && perms.canEdit && <CrudButton variant="indigoSoft" size="xs" onClick={async () => { await backofficeApi.approveCashAdvance(a.adv_id); void advQ.refetch(); }}>Approve</CrudButton>}
                      {a.status === 'APPROVED' && perms.isAdmin && perms.canEdit && <CrudButton variant="warningSoft" size="xs" onClick={async () => { await backofficeApi.disburseCashAdvance(a.adv_id); void advQ.refetch(); }}>Disburse</CrudButton>}
                      {a.status === 'DISBURSED' && perms.isAdmin && perms.canEdit && <CrudButton variant="success" size="xs" onClick={async () => {
                        const raw = window.prompt(`Total realisasi untuk ${a.adv_no} (cair ${a.amount_disbursed}):`, String(a.amount_disbursed));
                        if (raw === null) return;
                        await backofficeApi.settleCashAdvance(a.adv_id, { amount_realized: Number(raw) });
                        void advQ.refetch();
                      }}>Settle</CrudButton>}
                      <CrudButton variant="secondary" size="xs" icon="print" onClick={() => onPrintAdvance(a)}>Voucher</CrudButton>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {selectedAdv && <DocumentCommentPanel docType="ADV" docId={selectedAdv.adv_id} docNo={selectedAdv.adv_no} title={`Catatan Cash Advance ${selectedAdv.adv_no}`} />}

      <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 shadow-sm space-y-3">
        <div className="flex items-center justify-between">
          <div>
            <h2 className="font-bold text-sm">Cross-Budget Reallocation (CBG)</h2>
            <p className="text-[11px] text-slate-500">Pemindahan pagu antar akun anggaran pada satu tahun fiskal secara atomik saat disetujui.</p>
          </div>
          {perms.canAdd && <CrudButton variant="secondary" icon="add" onClick={() => setCbgOpen(true)}>Ajukan Realokasi</CrudButton>}
        </div>
        {cbgs.length === 0 ? (
          <p className="text-[11px] text-slate-400">Belum ada pengajuan cross-budget.</p>
        ) : (
          <div className="overflow-x-auto rounded-xl border border-slate-200 dark:border-slate-800">
            <table className="w-full text-[11px]">
              <thead className="bg-slate-50 dark:bg-slate-800 text-left"><tr><th className="px-3 py-1.5">No.</th><th className="px-3 py-1.5">Dari → Ke</th><th className="px-3 py-1.5 text-right">Nominal</th><th className="px-3 py-1.5 text-center">Status</th><th className="px-3 py-1.5 text-right">Aksi</th></tr></thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {cbgs.map((c) => (
                  <tr key={c.cbg_id}>
                    <td className="px-3 py-1.5 font-mono font-bold">{c.cbg_no}<div className="font-sans font-normal text-slate-500">{c.budget_no}</div></td>
                    <td className="px-3 py-1.5 font-mono">{c.from_account_code} → {c.to_account_code}<div className="font-sans text-[10px] text-slate-500">{c.reason}</div></td>
                    <td className="px-3 py-1.5 text-right font-mono font-bold">{formatCurrency(c.transfer_amount)}</td>
                    <td className="px-3 py-1.5 text-center"><StatusBadge status={c.status} label={c.status} /></td>
                    <td className="px-3 py-1.5 text-right">{c.status === 'SUBMITTED' && perms.isAdmin && perms.canEdit && <CrudButton variant="success" size="xs" onClick={async () => { await backofficeApi.approveCrossBudget(c.cbg_id); void cbgQ.refetch(); }}>Approve</CrudButton>}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      <ModalDialog open={advOpen} onClose={() => setAdvOpen(false)} title="Ajukan Bon Sementara / Dropping" icon="finance" size="md">
        <form onSubmit={handleCreateAdv} className="space-y-3 text-xs">
          <div className="grid grid-cols-2 gap-2">
            <select value={advForm.adv_type} onChange={(e) => setAdvForm({ ...advForm, adv_type: e.target.value })} className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2.5 py-1.5">
              <option value="CASH_ADVANCE">Bon Sementara (Cash Advance)</option>
              <option value="PETTY_CASH">Pengisian Petty Cash</option>
              <option value="DROPPING">Dropping Kas Entitas/Cabang</option>
            </select>
            <input required value={advForm.holder_name} onChange={(e) => setAdvForm({ ...advForm, holder_name: e.target.value })} placeholder="Nama Pemegang / PIC" className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2.5 py-1.5" />
          </div>
          <div className="grid grid-cols-2 gap-2">
            <input value={advForm.department} onChange={(e) => setAdvForm({ ...advForm, department: e.target.value })} placeholder="Departemen" className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2.5 py-1.5" />
            <input type="number" min={1} required value={advForm.amount_requested} onChange={(e) => setAdvForm({ ...advForm, amount_requested: Number(e.target.value) })} placeholder="Nominal (Rp)" className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2.5 py-1.5 font-mono" />
          </div>
          <textarea required rows={2} value={advForm.purpose} onChange={(e) => setAdvForm({ ...advForm, purpose: e.target.value })} placeholder="Keperluan" className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2.5 py-1.5" />
          <div className="flex justify-end gap-2"><CrudButton variant="secondary" type="button" onClick={() => setAdvOpen(false)}>Batal</CrudButton><CrudButton variant="primary" type="submit" icon="save">Ajukan</CrudButton></div>
        </form>
      </ModalDialog>

      <ModalDialog open={cbgOpen} onClose={() => setCbgOpen(false)} title="Ajukan Realokasi Cross-Budget" icon="sliders" size="md">
        <form onSubmit={handleCreateCbg} className="space-y-3 text-xs">
          <select required value={cbgForm.budget_id} onChange={(e) => setCbgForm({ ...cbgForm, budget_id: Number(e.target.value), from_line_id: 0, to_line_id: 0 })} className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2.5 py-1.5">
            <option value={0}>— Pilih Anggaran —</option>
            {budgets.map((b) => <option key={b.budget_id} value={b.budget_id}>{b.budget_no} — {b.budget_name}</option>)}
          </select>
          <div className="grid grid-cols-2 gap-2">
            <select required value={cbgForm.from_line_id} onChange={(e) => setCbgForm({ ...cbgForm, from_line_id: Number(e.target.value) })} className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2.5 py-1.5">
              <option value={0}>— Akun Asal —</option>
              {budLines.map((l) => <option key={l.line_id} value={l.line_id}>{l.account_code} ({formatCurrency(l.annual_total)})</option>)}
            </select>
            <select required value={cbgForm.to_line_id} onChange={(e) => setCbgForm({ ...cbgForm, to_line_id: Number(e.target.value) })} className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2.5 py-1.5">
              <option value={0}>— Akun Tujuan —</option>
              {budLines.map((l) => <option key={l.line_id} value={l.line_id}>{l.account_code} ({formatCurrency(l.annual_total)})</option>)}
            </select>
          </div>
          <input type="number" min={1} required value={cbgForm.transfer_amount} onChange={(e) => setCbgForm({ ...cbgForm, transfer_amount: Number(e.target.value) })} placeholder="Nominal Transfer" className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2.5 py-1.5 font-mono" />
          <textarea required rows={2} value={cbgForm.reason} onChange={(e) => setCbgForm({ ...cbgForm, reason: e.target.value })} placeholder="Alasan realokasi" className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2.5 py-1.5" />
          <div className="flex justify-end gap-2"><CrudButton variant="secondary" type="button" onClick={() => setCbgOpen(false)}>Batal</CrudButton><CrudButton variant="primary" type="submit" icon="save">Ajukan Realokasi</CrudButton></div>
        </form>
      </ModalDialog>
    </div>
  );
}
