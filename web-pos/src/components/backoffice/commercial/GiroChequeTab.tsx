import { useState, type FormEvent } from 'react';
import { useQuery } from '@tanstack/react-query';
import { APIError } from '../../../lib/api';
import { backofficeApi, type FinGiroCheque } from '../../../lib/backofficeApi';
import { formatCurrency } from '../../../lib/format';
import { CrudButton, EmptyState, FeedbackAlert, ModalDialog, StatusBadge } from '../../ui';
import { useCurrentMenuAccess } from '../../common/MenuPermissionScope';

interface Props {
  onPrintGiro: (g: FinGiroCheque) => void;
}

export function GiroChequeTab({ onPrintGiro }: Props) {
  const perms = useCurrentMenuAccess();
  const [createOpen, setCreateOpen] = useState(false);
  const [clearTarget, setClearTarget] = useState<FinGiroCheque | null>(null);
  const [clearForm, setClearForm] = useState({ clearing_date: new Date().toISOString().slice(0, 10), discount_amount: 0, bank_admin_fee: 0 });
  const [form, setForm] = useState({
    instrument_no: '', direction: 'INCOMING_AR' as 'INCOMING_AR' | 'OUTGOING_AP',
    instrument_type: 'GIRO' as 'GIRO' | 'CHEQUE', partner_code: '', partner_name: '',
    bank_name: '', maturity_date: new Date().toISOString().slice(0, 10), amount: 0, ref_doc_no: '', notes: '',
  });
  const [feedback, setFeedback] = useState<{ tone: 'success' | 'error'; text: string } | null>(null);

  const listQ = useQuery({ queryKey: ['com-giros'], queryFn: () => backofficeApi.listGiros() });
  const giros = listQ.data?.items ?? [];

  const handleCreate = async (e: FormEvent) => {
    e.preventDefault();
    setFeedback(null);
    try {
      const g = await backofficeApi.createGiro({ ...form, amount: Number(form.amount) });
      setCreateOpen(false);
      setForm({ ...form, instrument_no: '', partner_code: '', partner_name: '', bank_name: '', amount: 0, ref_doc_no: '', notes: '' });
      setFeedback({ tone: 'success', text: `Giro/Cek ${g.giro_no} berhasil dicatat.` });
      void listQ.refetch();
    } catch (err) {
      setFeedback({ tone: 'error', text: err instanceof APIError ? err.message : 'Gagal menyimpan giro/cek.' });
    }
  };

  const handleClear = async (e: FormEvent) => {
    e.preventDefault();
    if (!clearTarget) return;
    setFeedback(null);
    try {
      const g = await backofficeApi.clearGiro(clearTarget.giro_id, {
        clearing_date: clearForm.clearing_date,
        discount_amount: Number(clearForm.discount_amount) || 0,
        bank_admin_fee: Number(clearForm.bank_admin_fee) || 0,
      });
      setClearTarget(null);
      setFeedback({ tone: 'success', text: `Giro ${g.giro_no} berhasil cair (Net: ${formatCurrency(g.net_clearing_amount)}).` });
      void listQ.refetch();
    } catch (err) {
      setFeedback({ tone: 'error', text: err instanceof APIError ? err.message : 'Gagal mencairkan giro.' });
    }
  };

  const handleBounce = async (g: FinGiroCheque) => {
    const reason = window.prompt(`Alasan giro tolak untuk ${g.giro_no}:`);
    if (!reason) return;
    try {
      await backofficeApi.bounceGiro(g.giro_id, reason);
      setFeedback({ tone: 'success', text: `Giro ${g.giro_no} ditandai BOUNCED (Tolak).` });
      void listQ.refetch();
    } catch (err) {
      setFeedback({ tone: 'error', text: err instanceof APIError ? err.message : 'Gagal menandai giro tolak.' });
    }
  };

  return (
    <div className="space-y-4 text-xs">
      {feedback && <FeedbackAlert tone={feedback.tone} onDismiss={() => setFeedback(null)}>{feedback.text}</FeedbackAlert>}

      <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 space-y-3 shadow-sm">
        <div className="flex items-center justify-between">
          <div>
            <h2 className="font-bold text-sm text-slate-900 dark:text-white">Giro / Cek Mundur &amp; Clearing Bank</h2>
            <p className="text-[11px] text-slate-500">Kelola siklus Received → Deposited → Cleared (potongan &amp; biaya admin bank) atau Bounced.</p>
          </div>
          {perms.isAdmin && perms.canAdd && (
            <CrudButton variant="primary" icon="add" onClick={() => setCreateOpen(true)}>Catat Giro / Cek</CrudButton>
          )}
        </div>

        {giros.length === 0 ? (
          <EmptyState icon="finance" title="Belum ada giro atau cek mundur" description="Klik Catat Giro / Cek untuk mulai melacak jatuh tempo warkat AR/AP." />
        ) : (
          <div className="overflow-x-auto rounded-xl border border-slate-200 dark:border-slate-800">
            <table className="w-full text-[11px]">
              <thead className="bg-slate-50 dark:bg-slate-800 text-left">
                <tr>
                  <th className="px-3 py-2">No. Dok / Warkat</th>
                  <th className="px-3 py-2">Arah</th>
                  <th className="px-3 py-2">Mitra &amp; Bank</th>
                  <th className="px-3 py-2">Jatuh Tempo</th>
                  <th className="px-3 py-2 text-right">Nominal / Net Cair</th>
                  <th className="px-3 py-2 text-center">Status</th>
                  <th className="px-3 py-2 text-right">Aksi</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {giros.map((g) => (
                  <tr key={g.giro_id}>
                    <td className="px-3 py-2 font-mono font-bold">{g.giro_no}<div className="font-normal text-slate-500">{g.instrument_type} {g.instrument_no}</div></td>
                    <td className="px-3 py-2"><StatusBadge tone={g.direction === 'INCOMING_AR' ? 'emerald' : 'amber'} label={g.direction} /></td>
                    <td className="px-3 py-2"><div className="font-semibold">{g.partner_name}</div><div className="text-slate-500">{g.bank_name}</div></td>
                    <td className="px-3 py-2 font-mono">{g.maturity_date}</td>
                    <td className="px-3 py-2 text-right font-mono"><div>{formatCurrency(g.amount)}</div><div className="text-emerald-600 font-bold">{formatCurrency(g.net_clearing_amount)}</div></td>
                    <td className="px-3 py-2 text-center"><StatusBadge status={g.status} label={g.status} /></td>
                    <td className="px-3 py-2 text-right whitespace-nowrap space-x-1">
                      {g.status === 'RECEIVED' && perms.isAdmin && perms.canEdit && <CrudButton variant="indigoSoft" size="xs" onClick={async () => { await backofficeApi.depositGiro(g.giro_id); void listQ.refetch(); }}>Setor</CrudButton>}
                      {(g.status === 'RECEIVED' || g.status === 'DEPOSITED') && perms.isAdmin && perms.canEdit && (
                        <>
                          <CrudButton variant="success" size="xs" onClick={() => { setClearTarget(g); setClearForm({ clearing_date: new Date().toISOString().slice(0, 10), discount_amount: 0, bank_admin_fee: 0 }); }}>Cair</CrudButton>
                          <CrudButton variant="dangerSoft" size="xs" onClick={() => handleBounce(g)}>Tolak</CrudButton>
                        </>
                      )}
                      <CrudButton variant="secondary" size="xs" icon="print" onClick={() => onPrintGiro(g)}>Cetak</CrudButton>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      <ModalDialog open={createOpen} onClose={() => setCreateOpen(false)} title="Catat Giro / Cek Mundur" icon="finance" size="md">
        <form onSubmit={handleCreate} className="space-y-3 text-xs">
          <div className="grid grid-cols-2 gap-2">
            <select value={form.direction} onChange={(e) => setForm({ ...form, direction: e.target.value as 'INCOMING_AR' | 'OUTGOING_AP' })} className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2.5 py-2">
              <option value="INCOMING_AR">Giro Masuk (AR)</option>
              <option value="OUTGOING_AP">Giro Keluar (AP)</option>
            </select>
            <select value={form.instrument_type} onChange={(e) => setForm({ ...form, instrument_type: e.target.value as 'GIRO' | 'CHEQUE' })} className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2.5 py-2">
              <option value="GIRO">GIRO</option>
              <option value="CHEQUE">CHEQUE</option>
            </select>
          </div>
          <div className="grid grid-cols-2 gap-2">
            <input required value={form.instrument_no} onChange={(e) => setForm({ ...form, instrument_no: e.target.value })} placeholder="No. Warkat Giro/Cek" className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2.5 py-2 font-mono" />
            <input required value={form.bank_name} onChange={(e) => setForm({ ...form, bank_name: e.target.value })} placeholder="Nama Bank" className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2.5 py-2" />
          </div>
          <div className="grid grid-cols-2 gap-2">
            <input required value={form.partner_code} onChange={(e) => setForm({ ...form, partner_code: e.target.value })} placeholder="Kode Mitra" className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2.5 py-2 font-mono" />
            <input required value={form.partner_name} onChange={(e) => setForm({ ...form, partner_name: e.target.value })} placeholder="Nama Mitra" className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2.5 py-2" />
          </div>
          <div className="grid grid-cols-2 gap-2">
            <input type="date" required value={form.maturity_date} onChange={(e) => setForm({ ...form, maturity_date: e.target.value })} className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2.5 py-2" />
            <input type="number" min={1} required value={form.amount} onChange={(e) => setForm({ ...form, amount: Number(e.target.value) })} placeholder="Nominal" className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2.5 py-2" />
          </div>
          <input value={form.ref_doc_no} onChange={(e) => setForm({ ...form, ref_doc_no: e.target.value })} placeholder="Ref. Dokumen AR/AP (opsional)" className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2.5 py-2" />
          <div className="flex justify-end gap-2">
            <CrudButton variant="secondary" onClick={() => setCreateOpen(false)}>Batal</CrudButton>
            <CrudButton variant="primary" icon="save" type="submit">Simpan</CrudButton>
          </div>
        </form>
      </ModalDialog>

      <ModalDialog open={clearTarget !== null} onClose={() => setClearTarget(null)} title={`Pencairan Giro ${clearTarget?.giro_no ?? ''}`} icon="check" size="sm">
        <form onSubmit={handleClear} className="space-y-3 text-xs">
          <div className="text-slate-500">Nominal warkat: <strong>{formatCurrency(clearTarget?.amount ?? 0)}</strong></div>
          <input type="date" required value={clearForm.clearing_date} onChange={(e) => setClearForm({ ...clearForm, clearing_date: e.target.value })} className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2.5 py-2" />
          <input type="number" min={0} value={clearForm.discount_amount} onChange={(e) => setClearForm({ ...clearForm, discount_amount: Number(e.target.value) })} placeholder="Potongan Diskon" className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2.5 py-2" />
          <input type="number" min={0} value={clearForm.bank_admin_fee} onChange={(e) => setClearForm({ ...clearForm, bank_admin_fee: Number(e.target.value) })} placeholder="Biaya Admin Bank" className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2.5 py-2" />
          <div className="flex justify-end gap-2">
            <CrudButton variant="secondary" onClick={() => setClearTarget(null)}>Batal</CrudButton>
            <CrudButton variant="success" icon="check" type="submit">Konfirmasi Cair</CrudButton>
          </div>
        </form>
      </ModalDialog>
    </div>
  );
}
