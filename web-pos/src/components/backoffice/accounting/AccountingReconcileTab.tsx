import { formatAppDate, getAppTodayIso } from '../../../lib/regional';
import { AppDateInput } from '../../ui/AppDateInput';
import { useDynamicLookup } from '../../../hooks/useDynamicLookup';

const DEFAULT_RECON_TYPES = [
  { value: 'EDC_QRIS_SETTLEMENT', label: 'Settlement EDC / QRIS' },
  { value: 'SAFE_DROP_DEPOSIT', label: 'Setoran Safe Drop ke Bank' },
  { value: 'BANK_STATEMENT', label: 'Mutasi Rekening Koran' },
];
import { useMemo, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Landmark, Plus, X } from 'lucide-react';
import { backofficeApi, type AccCOA, type OrgOutletOption } from '../../../lib/backofficeApi';
import { formatCurrency } from '../../../lib/format';

export function AccountingReconcileTab({
  entityId,
  coaList,
  outlets,
}: {
  entityId: number;
  coaList: AccCOA[];
  outlets: OrgOutletOption[];
}) {
  const { options: reconTypes } = useDynamicLookup('RECON_TYPE', DEFAULT_RECON_TYPES);
  const qc = useQueryClient();
  const [modalOpen, setModalOpen] = useState(false);
  const [errMsg, setErrMsg] = useState('');

  const clearingAccs = useMemo(() => coaList.filter((a) => !a.is_header && a.is_reconcilable), [coaList]);
  const bankAccs = useMemo(() => coaList.filter((a) => !a.is_header && a.is_cash_bank), [coaList]);

  const [form, setForm] = useState({
    reconcile_type: 'EDC_QRIS_SETTLEMENT' as 'SAFE_DROP_DEPOSIT' | 'EDC_QRIS_SETTLEMENT' | 'BANK_STATEMENT',
    outlet_id: '',
    clearing_account_id: 0,
    bank_account_id: 0,
    reconcile_date: getAppTodayIso(),
    bank_ref_no: '',
    expected_amount: 0,
    actual_bank_amount: 0,
    mdr_fee_amount: 0,
    variance_reason: '',
    post_immediate: true,
  });

  const recQ = useQuery({
    queryKey: ['acc-reconciliations', entityId],
    queryFn: () => backofficeApi.listAccReconciliations(entityId || undefined),
  });

  const createMut = useMutation({
    mutationFn: () =>
      backofficeApi.createAccReconciliation({
        entity_id: entityId || undefined,
        outlet_id: form.outlet_id ? Number(form.outlet_id) : null,
        reconcile_type: form.reconcile_type,
        clearing_account_id: form.clearing_account_id,
        bank_account_id: form.bank_account_id,
        reconcile_date: form.reconcile_date,
        bank_ref_no: form.bank_ref_no.trim(),
        expected_amount: Number(form.expected_amount) || 0,
        actual_bank_amount: Number(form.actual_bank_amount) || 0,
        mdr_fee_amount: Number(form.mdr_fee_amount) || 0,
        variance_reason: form.variance_reason.trim(),
        post_immediate: form.post_immediate,
      }),
    onSuccess: () => {
      setModalOpen(false);
      setErrMsg('');
      void qc.invalidateQueries({ queryKey: ['acc-reconciliations'] });
      void qc.invalidateQueries({ queryKey: ['acc-journals'] });
    },
    onError: (e: Error) => setErrMsg(e.message),
  });

  const variance = (Number(form.actual_bank_amount) || 0) + (Number(form.mdr_fee_amount) || 0) - (Number(form.expected_amount) || 0);

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between gap-3">
        <div className="flex items-center gap-2 text-xs text-slate-600 dark:text-slate-400">
          <Landmark className="h-4 w-4 text-indigo-600" />
          Catat setoran <strong>Safe Drop</strong> ke bank dan <strong>Settlement EDC/QRIS</strong> beserta potongan <strong>MDR</strong> & jurnal otomatis.
        </div>
        <button
          type="button"
          onClick={() => {
            setErrMsg('');
            setForm({
              reconcile_type: 'EDC_QRIS_SETTLEMENT',
              outlet_id: '',
              clearing_account_id: clearingAccs[0]?.account_id ?? 0,
              bank_account_id: bankAccs[0]?.account_id ?? 0,
              reconcile_date: getAppTodayIso(),
              bank_ref_no: '',
              expected_amount: 0,
              actual_bank_amount: 0,
              mdr_fee_amount: 0,
              variance_reason: '',
              post_immediate: true,
            });
            setModalOpen(true);
          }}
          className="inline-flex items-center gap-1.5 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white px-4 py-2 text-xs font-bold shrink-0"
        >
          <Plus className="h-4 w-4" /> Buat Rekonsiliasi
        </button>
      </div>

      <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-x-auto">
        <table className="w-full text-xs">
          <thead className="bg-slate-50 dark:bg-slate-800/70 border-b border-slate-200 dark:border-slate-800">
            <tr>
              <th className="text-left px-4 py-3 font-bold">No. Rekon</th>
              <th className="text-left px-3 py-3 font-bold">Tanggal</th>
              <th className="text-left px-3 py-3 font-bold">Jenis</th>
              <th className="text-left px-3 py-3 font-bold">Clearing / Bank</th>
              <th className="text-right px-3 py-3 font-bold">Expected</th>
              <th className="text-right px-3 py-3 font-bold">Masuk Bank</th>
              <th className="text-right px-3 py-3 font-bold">Biaya MDR</th>
              <th className="text-right px-3 py-3 font-bold">Selisih</th>
              <th className="text-center px-3 py-3 font-bold">Status</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
            {(recQ.data?.items ?? []).length === 0 ? (
              <tr><td colSpan={9} className="py-8 text-center text-slate-400">Belum ada catatan rekonsiliasi Bank / EDC / Safe Drop.</td></tr>
            ) : (
              (recQ.data?.items ?? []).map((rc) => (
                <tr key={rc.reconciliation_id}>
                  <td className="px-4 py-2.5 font-mono font-bold text-indigo-700 dark:text-indigo-400">{rc.reconcile_no}</td>
                  <td className="px-3 py-2.5 font-mono">{formatAppDate(rc.reconcile_date)}</td>
                  <td className="px-3 py-2.5"><span className="px-2 py-0.5 rounded bg-slate-100 dark:bg-slate-800 text-[10px] font-bold">{rc.reconcile_type}</span></td>
                  <td className="px-3 py-2.5 text-[11px]">{rc.clearing_account_code} / {rc.bank_account_code}</td>
                  <td className="px-3 py-2.5 text-right font-mono tabular-nums">{formatCurrency(rc.expected_amount)}</td>
                  <td className="px-3 py-2.5 text-right font-mono tabular-nums text-emerald-700 dark:text-emerald-400">{formatCurrency(rc.actual_bank_amount)}</td>
                  <td className="px-3 py-2.5 text-right font-mono tabular-nums text-amber-700">{formatCurrency(rc.mdr_fee_amount)}</td>
                  <td className={rc.variance_amount === 0 ? 'px-3 py-2.5 text-right font-mono font-bold tabular-nums text-slate-400' : 'px-3 py-2.5 text-right font-mono font-bold tabular-nums text-rose-600'}>
                    {formatCurrency(rc.variance_amount)}
                  </td>
                  <td className="px-3 py-2.5 text-center">
                    <span className="px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-700 text-[10px] font-bold">{rc.status}</span>
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>

      {modalOpen && (
        <div className="fixed inset-0 z-50 bg-slate-950/60 flex items-center justify-center p-4">
          <div className="w-full max-w-lg rounded-2xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 shadow-2xl overflow-hidden">
            <div className="flex items-center justify-between px-5 py-3.5 border-b border-slate-200 dark:border-slate-800">
              <h3 className="text-sm font-extrabold">Rekonsiliasi Baru (EDC / QRIS / Safe Drop)</h3>
              <button type="button" onClick={() => setModalOpen(false)} className="p-1 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800"><X className="h-4 w-4" /></button>
            </div>
            <div className="p-5 space-y-3 text-xs">
              {errMsg && <div className="rounded-xl bg-rose-50 text-rose-700 px-3 py-2 font-semibold">{errMsg}</div>}
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="font-bold block mb-1">Jenis Rekonsiliasi</label>
                  <select
                    value={form.reconcile_type}
                    onChange={(e) => setForm({ ...form, reconcile_type: e.target.value as 'SAFE_DROP_DEPOSIT' | 'EDC_QRIS_SETTLEMENT' | 'BANK_STATEMENT' })}
                    className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2"
                  >
                    {reconTypes.map((rt) => (<option key={rt.value} value={rt.value}>{rt.label}</option>))}
                  </select>
                </div>
                <div>
                  <label className="font-bold block mb-1">Tanggal</label>
                  <AppDateInput value={formatAppDate(form.reconcile_date)} onChange={(val) => setForm({ ...form, reconcile_date: val })} className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2" />
                </div>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="font-bold block mb-1">Akun Clearing (Asal)</label>
                  <select value={form.clearing_account_id} onChange={(e) => setForm({ ...form, clearing_account_id: Number(e.target.value) })} className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2">
                    {clearingAccs.map((a) => <option key={a.account_id} value={a.account_id}>{a.account_code} - {a.account_name}</option>)}
                  </select>
                </div>
                <div>
                  <label className="font-bold block mb-1">Akun Bank (Tujuan)</label>
                  <select value={form.bank_account_id} onChange={(e) => setForm({ ...form, bank_account_id: Number(e.target.value) })} className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2">
                    {bankAccs.map((a) => <option key={a.account_id} value={a.account_id}>{a.account_code} - {a.account_name}</option>)}
                  </select>
                </div>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="font-bold block mb-1">Outlet (Opsional)</label>
                  <select value={form.outlet_id} onChange={(e) => setForm({ ...form, outlet_id: e.target.value })} className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2">
                    <option value="">Konsolidasi Entity</option>
                    {outlets.map((o) => <option key={o.outlet_id} value={o.outlet_id}>{o.outlet_name}</option>)}
                  </select>
                </div>
                <div>
                  <label className="font-bold block mb-1">No. Referensi Bank / Batch</label>
                  <input value={form.bank_ref_no} onChange={(e) => setForm({ ...form, bank_ref_no: e.target.value })} placeholder="BATCH-BCA-001" className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 font-mono" />
                </div>
              </div>
              <div className="grid grid-cols-3 gap-3">
                <div>
                  <label className="font-bold block mb-1">Expected POS</label>
                  <input type="number" min={0} value={form.expected_amount || ''} onChange={(e) => setForm({ ...form, expected_amount: Number(e.target.value) || 0 })} className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 text-right font-mono" />
                </div>
                <div>
                  <label className="font-bold block mb-1">Net Masuk Bank</label>
                  <input type="number" min={0} value={form.actual_bank_amount || ''} onChange={(e) => setForm({ ...form, actual_bank_amount: Number(e.target.value) || 0 })} className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 text-right font-mono" />
                </div>
                <div>
                  <label className="font-bold block mb-1">Potongan MDR</label>
                  <input type="number" min={0} value={form.mdr_fee_amount || ''} onChange={(e) => setForm({ ...form, mdr_fee_amount: Number(e.target.value) || 0 })} className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 text-right font-mono" />
                </div>
              </div>
              <div className="rounded-xl bg-slate-50 dark:bg-slate-800/60 px-3 py-2 flex justify-between items-center font-bold">
                <span>Selisih (Actual + MDR - Expected):</span>
                <span className={variance === 0 ? 'font-mono text-emerald-600' : 'font-mono text-rose-600'}>{formatCurrency(variance)}</span>
              </div>
              <label className="inline-flex items-center gap-2 font-bold">
                <input type="checkbox" checked={form.post_immediate} onChange={(e) => setForm({ ...form, post_immediate: e.target.checked })} />
                Otomatis buat & POST Jurnal Rekonsiliasi ke Buku Besar
              </label>
            </div>
            <div className="px-5 py-3 border-t border-slate-200 dark:border-slate-800 flex justify-end gap-2 bg-slate-50 dark:bg-slate-800/40">
              <button type="button" onClick={() => setModalOpen(false)} className="rounded-xl border border-slate-300 dark:border-slate-700 px-4 py-2 text-xs font-bold">Batal</button>
              <button
                type="button"
                disabled={createMut.isPending || form.expected_amount <= 0}
                onClick={() => createMut.mutate()}
                className="rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white px-4 py-2 text-xs font-bold disabled:opacity-50"
              >
                {createMut.isPending ? 'Memproses...' : 'Simpan Rekonsiliasi'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}